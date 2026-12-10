import { SOL_MINT, USDC_MINT } from '../src/accounts.mjs'
import { assessCandleWindow, CANDLE_RESOLUTIONS, DAY_SECONDS } from '../src/candles.mjs'

const API = 'https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools'
const MAX_PAGE = 1000
const MAX_CACHED_WINDOWS = 12
const latestWindows = new Map()

export class CandleProviderError extends Error {
  constructor(message, status = 502) {
    super(message)
    this.status = status
  }
}

async function readPage(pool, apiKey, resolutionSeconds, limit, before, signal) {
  const query = new URLSearchParams({
    aggregate: resolutionSeconds / 60,
    currency: 'token',
    token: 'base',
    include_empty_intervals: 'true',
    limit,
    before_timestamp: before,
  })
  const response = await fetch(`${API}/${encodeURIComponent(pool)}/ohlcv/minute?${query}`, {
    headers: { accept: 'application/json', 'x-cg-pro-api-key': apiKey },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  })
  if (response.status === 401 || response.status === 403) {
    throw new CandleProviderError('CoinGecko rejected the server’s Analyst API credentials.', 503)
  }
  if (response.status === 429) {
    throw new CandleProviderError('CoinGecko’s request limit was reached. Try again later.', 429)
  }
  if (response.status === 404) return []
  if (!response.ok) throw new CandleProviderError('CoinGecko did not return historical prices.')
  const body = await response.json()
  const rows = body.data?.attributes?.ohlcv_list
  if (!Array.isArray(rows) || rows.length > limit) {
    throw new CandleProviderError('CoinGecko returned an invalid OHLCV page.')
  }
  if (rows.length && (body.meta?.base?.address !== SOL_MINT || body.meta?.quote?.address !== USDC_MINT)) {
    throw new CandleProviderError('CoinGecko did not return SOL priced in USDC for this Whirlpool.', 422)
  }
  return rows
}

export async function fetchPoolCandleSeries({ pool, apiKey, resolutionSeconds, startTime, endTime, signal }) {
  let before = endTime - 1
  const candles = []
  while (before >= startTime) {
    const intervalsRemaining = Math.floor((before - startTime) / resolutionSeconds) + 1
    const rows = await readPage(pool, apiKey, resolutionSeconds, Math.min(MAX_PAGE, intervalsRemaining), before, signal)
    if (!rows.length) break
    let oldest = before
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 6 || !row.every(Number.isFinite)
          || !Number.isSafeInteger(row[0]) || row[0] % resolutionSeconds !== 0 || row[0] > before) {
        throw new CandleProviderError('CoinGecko returned an invalid or incomplete OHLCV interval.')
      }
      oldest = Math.min(oldest, row[0])
      if (row[0] >= startTime) candles.push(row)
    }
    before = oldest - 1
  }
  candles.sort(([a], [b]) => a - b)
  return {
    pool, baseMint: SOL_MINT, quoteMint: USDC_MINT, resolutionSeconds, startTime, endTime, candles,
    source: 'CoinGecko Analyst',
    sourceUrl: 'https://docs.coingecko.com/reference/pool-ohlcv-contract-address',
    fetchedAt: new Date().toISOString(),
  }
}

async function readLatest({ pool, horizonDays, apiKey, now }) {
  const signal = AbortSignal.timeout(38_000)
  let best
  let failure
  for (const resolutionSeconds of CANDLE_RESOLUTIONS) {
    const endTime = Math.floor(now / resolutionSeconds) * resolutionSeconds
    const startTime = endTime - horizonDays * DAY_SECONDS
    try {
      const series = await fetchPoolCandleSeries({ pool, apiKey, resolutionSeconds, startTime, endTime, signal })
      const { usable, coverage } = assessCandleWindow(series, pool)
      if (usable) return { ...series, window: 'latest' }
      const fraction = coverage?.fraction ?? -1
      if (!best || fraction > best.fraction) best = { series, fraction }
    } catch (error) {
      if ([422, 429, 503].includes(error.status)) throw error
      failure = error
      if (signal.aborted) break
    }
  }
  if (best) return { ...best.series, window: 'latest' }
  throw failure ?? new CandleProviderError('CoinGecko could not provide this candle window.')
}

export function fetchLatestCandleWindow({ pool, horizonDays, apiKey, now = Date.now() / 1000 }) {
  const minute = Math.floor(now / 60)
  const key = `${pool}/${horizonDays}/${minute}`
  if (!latestWindows.has(key)) {
    const request = readLatest({ pool, horizonDays, apiKey, now }).catch((error) => {
      latestWindows.delete(key)
      throw error
    })
    latestWindows.set(key, request)
    if (latestWindows.size > MAX_CACHED_WINDOWS) latestWindows.delete(latestWindows.keys().next().value)
  }
  return latestWindows.get(key)
}
