import { setTimeout as delay } from 'node:timers/promises'
import { sharedHistoryCache } from './history-cache.mjs'
import { SOL_MINT, USDC_MINT } from '../src/accounts.mjs'
import { assessCandleWindow, CANDLE_RESOLUTIONS, DAY_SECONDS, rankCandleWindows } from '../src/candles.mjs'

const API = 'https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools'
const MAX_PAGE = 1000
const MAX_CACHED_WINDOWS = 12
const latestWindows = new Map()
const HISTORY_SECONDS = 90 * DAY_SECONDS
const HISTORY_TTL_MS = DAY_SECONDS * 1000
const MAX_CACHED_HISTORIES = 9
const LATEST_TIMEOUTS = [24_000, 12_000, 8_000]
const SCAN_TIMEOUTS = [135_000, 30_000, 18_000]
const histories = new Map()
let activeHistoryScan

export class CandleProviderError extends Error {
  constructor(message, status = 502) {
    super(message)
    this.status = status
  }
}

const terminalProviderError = (error) => [422, 429, 503].includes(error.status)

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

export async function fetchPoolCandleSeries({ pool, apiKey, resolutionSeconds, startTime, endTime, signal, beforePage }) {
  let before = endTime - 1
  const candles = []
  while (before >= startTime) {
    const intervalsRemaining = Math.floor((before - startTime) / resolutionSeconds) + 1
    await beforePage?.()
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
  let best
  let failure
  for (const [index, resolutionSeconds] of CANDLE_RESOLUTIONS.entries()) {
    const signal = AbortSignal.timeout(LATEST_TIMEOUTS[index])
    const endTime = Math.floor(now / resolutionSeconds) * resolutionSeconds
    const startTime = endTime - horizonDays * DAY_SECONDS
    try {
      const series = await fetchPoolCandleSeries({ pool, apiKey, resolutionSeconds, startTime, endTime, signal })
      const { usable, coverage } = assessCandleWindow(series, pool)
      if (usable) return { ...series, window: 'latest' }
      const fraction = coverage?.fraction ?? -1
      if (!best || fraction > best.fraction) best = { series, fraction }
    } catch (error) {
      if (terminalProviderError(error)) throw error
      failure = signal.aborted ? new CandleProviderError('CoinGecko’s latest window timed out. Try again later.', 504) : error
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

async function checkScanBudget(apiKey, signal, expectedPages, timeout) {
  const response = await fetch('https://pro-api.coingecko.com/api/v3/key', {
    headers: { accept: 'application/json', 'x-cg-pro-api-key': apiKey },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  })
  if (response.status === 429) {
    throw new CandleProviderError('CoinGecko’s request limit was reached. Try again later.', 429)
  }
  if (!response.ok) {
    throw new CandleProviderError('CoinGecko could not verify the server’s API limits for a historical scan.', 503)
  }
  const {
    plan, rate_limit_request_per_minute: accountRate, current_remaining_monthly_calls: accountCredits,
    api_key_rate_limit_request_per_minute: keyRate, api_key_monthly_call_credit: keyCap,
    api_key_current_total_monthly_calls: keyCalls,
  } = await response.json()
  if (typeof plan !== 'string' || !Number.isSafeInteger(accountRate) || accountRate <= 0
      || !Number.isSafeInteger(accountCredits)) {
    throw new CandleProviderError('CoinGecko did not report the limits required for a historical scan.', 503)
  }
  const remaining = Math.min(accountCredits,
    keyCap > 0 && Number.isSafeInteger(keyCalls) ? keyCap - keyCalls : Infinity)
  if (remaining < expectedPages) {
    throw new CandleProviderError('The server’s CoinGecko key has too few credits for a 90-day scan at this resolution.')
  }
  const interval = Math.ceil(60_000 / Math.min(accountRate, keyRate > 0 ? keyRate : Infinity))
  if (expectedPages * interval >= timeout) {
    throw new CandleProviderError('The server’s CoinGecko request limit is too low for a 90-day scan at this resolution.')
  }
  let nextPage = Date.now() + interval
  let pages = 0
  return async () => {
    if (pages >= remaining) {
      throw new CandleProviderError('The historical scan used the available CoinGecko credits.', 503)
    }
    pages += 1
    await delay(Math.max(0, nextPage - Date.now()), undefined, { signal })
    nextPage = Date.now() + interval
  }
}

const historyKey = (pool, resolution) => `lp-hedge-planner:history:v1:${pool}:${resolution}`

function rememberHistory(key, entry, now) {
  for (const [entryKey, cached] of histories) {
    if (cached.expiresAt <= now) histories.delete(entryKey)
  }
  histories.set(key, entry)
  if (histories.size > MAX_CACHED_HISTORIES) {
    const oldest = [...histories].find(([, cached]) => cached.series)
    if (oldest) histories.delete(oldest[0])
  }
}

async function cachedHistory(pool, resolution, now, historyCache) {
  const key = historyKey(pool, resolution)
  const local = histories.get(key)
  if (local?.series && local.expiresAt > now) return local
  if (local?.expiresAt <= now) histories.delete(key)
  const shared = await historyCache.get(key)
  const series = shared?.series
  if (shared?.expiresAt > now && shared.expiresAt <= now + HISTORY_TTL_MS
      && series?.pool === pool && series.resolutionSeconds === resolution
      && series.endTime - series.startTime === HISTORY_SECONDS && Array.isArray(series.candles)
      && series.candles.length <= HISTORY_SECONDS / resolution) {
    if (!histories.has(key)) rememberHistory(key, shared, now)
    return shared
  }
}

function getHistory(pool, apiKey, resolutionSeconds, now, timeout, historyCache) {
  const key = historyKey(pool, resolutionSeconds)
  const cached = histories.get(key)
  if (cached?.expiresAt > now) return cached.request ?? cached

  // Share a running scan for the same pool and resolution. Cap parallel provider scans.
  if (activeHistoryScan) {
    throw new CandleProviderError('Another historical scan is active. Try again shortly.', 503)
  }
  const endTime = Math.floor(now / 1000 / resolutionSeconds) * resolutionSeconds
  const entry = { expiresAt: Infinity }
  const signal = AbortSignal.timeout(timeout)
  entry.request = (async () => {
    const expectedPages = Math.ceil(HISTORY_SECONDS / resolutionSeconds / MAX_PAGE)
    const beforePage = await checkScanBudget(apiKey, signal, expectedPages, timeout)
    const series = await fetchPoolCandleSeries({
      pool, apiKey, resolutionSeconds, startTime: endTime - HISTORY_SECONDS, endTime, signal, beforePage,
    })
    entry.expiresAt = now + HISTORY_TTL_MS
    entry.series = series
    await historyCache.set(key, { expiresAt: entry.expiresAt, series })
    return entry
  })().catch((error) => {
    histories.delete(key)
    if (signal.aborted) {
      throw new CandleProviderError('CoinGecko’s historical scan timed out. Try again later.', 504)
    }
    throw error
  }).finally(() => { activeHistoryScan = undefined })
  rememberHistory(key, entry, now)
  activeHistoryScan = entry.request
  return entry.request
}

export async function fetchCandlePresets({ pool, horizonDays, apiKey, now = Date.now(), historyCache = sharedHistoryCache }) {
  let reason
  let expiresAt = Infinity
  const fromHistory = (history) => {
    expiresAt = Math.min(expiresAt, history.expiresAt)
    const ranked = rankCandleWindows(history.series, pool, horizonDays * DAY_SECONDS)
    if (ranked.rally) {
      const summary = ({ window, startTime, endTime, resolutionSeconds, historicalReturn }) => ({
        window, startTime, endTime, resolutionSeconds, historicalReturn,
      })
      return { presets: [summary(ranked.rally), summary(ranked.decline)], expiresAt: history.expiresAt }
    }
    reason = ranked.reason
  }

  // A fresh coarser scan may be available after a fine scan failed on a different web worker.
  const cached = await Promise.all(CANDLE_RESOLUTIONS.map((resolution) => cachedHistory(pool, resolution, now, historyCache)))
  for (const history of cached) {
    if (!history) continue
    const result = fromHistory(history)
    if (result) return result
  }

  let failure
  for (const [index, resolution] of CANDLE_RESOLUTIONS.entries()) {
    if (cached[index]) continue
    try {
      const result = fromHistory(await getHistory(pool, apiKey, resolution, now, SCAN_TIMEOUTS[index], historyCache))
      if (result) return result
    } catch (error) {
      if (terminalProviderError(error)) throw error
      failure = error
    }
  }
  if (failure) throw failure
  return { presets: [], reason, expiresAt }
}

export async function fetchPresetCandleWindow({
  pool, window, startTime, endTime, resolutionSeconds, apiKey, now = Date.now(), historyCache = sharedHistoryCache,
}) {
  const cached = (await cachedHistory(pool, resolutionSeconds, now, historyCache))?.series
  const selected = cached && cached.startTime <= startTime && cached.endTime >= endTime
    ? { ...cached, startTime, endTime, candles: cached.candles.filter(([time]) => time >= startTime && time < endTime) }
    : await fetchPoolCandleSeries({
      pool, apiKey, startTime, endTime, resolutionSeconds, signal: AbortSignal.timeout(38_000),
    })
  const quality = assessCandleWindow(selected, pool)
  if (!quality.usable) throw new CandleProviderError(quality.reason, 422)
  return { ...selected, window }
}
