import { SOL_MINT, USDC_MINT } from './accounts.mjs'

export const DAY_SECONDS = 86_400
export const CANDLE_RESOLUTIONS = [60, 300, 900]
const MIN_COVERAGE = 0.95
const MAX_GAP_SECONDS = 900

export function assessCandleWindow(series, pool) {
  const { startTime, endTime, resolutionSeconds, candles, baseMint, quoteMint } = series
  if (series.pool !== pool || baseMint !== SOL_MINT || quoteMint !== USDC_MINT) {
    return { usable: false, reason: 'The candle series does not match this SOL/USDC Whirlpool.' }
  }
  if (!CANDLE_RESOLUTIONS.includes(resolutionSeconds)
      || !Number.isSafeInteger(startTime) || !Number.isSafeInteger(endTime)
      || startTime <= 0 || !Number.isFinite(new Date(endTime * 1000).getTime())
      || startTime % resolutionSeconds !== 0 || endTime % resolutionSeconds !== 0
      || endTime <= startTime || !Array.isArray(candles)) {
    return { usable: false, reason: 'The candle window timestamps or sampling resolution are invalid.' }
  }

  let traded = 0
  let longestGapSeconds = 0
  let previous = startTime - resolutionSeconds
  let lastTradedEnd = startTime
  for (const candle of candles) {
    if (!Array.isArray(candle) || candle.length !== 6 || !candle.every(Number.isFinite)) {
      return { usable: false, reason: 'The candle series contains an invalid OHLCV row.' }
    }
    const [time, open, high, low, close, volume] = candle
    if (time <= previous || time < startTime || time >= endTime || time % resolutionSeconds !== 0
        || low <= 0 || high < Math.max(open, close) || low > Math.min(open, close) || volume < 0) {
      return { usable: false, reason: 'The candle series contains invalid prices, volume or interval timestamps.' }
    }
    previous = time
    if (volume > 0) {
      traded += 1
      longestGapSeconds = Math.max(longestGapSeconds, time - lastTradedEnd)
      lastTradedEnd = time + resolutionSeconds
    }
  }

  const expected = (endTime - startTime) / resolutionSeconds
  const fraction = traded / expected
  longestGapSeconds = Math.max(longestGapSeconds, endTime - lastTradedEnd)
  const coverage = { traded, expected, fraction, longestGapSeconds }
  if (fraction < MIN_COVERAGE) {
    return { usable: false, coverage, reason: 'Fewer than 95% of the expected intervals have positive volume.' }
  }
  if (longestGapSeconds > MAX_GAP_SECONDS) {
    return { usable: false, coverage, reason: 'The candle window contains a trading gap longer than 15 minutes.' }
  }
  if (candles[0]?.[0] !== startTime || candles.at(-1)?.[0] !== endTime - resolutionSeconds) {
    return { usable: false, coverage, reason: 'The candle window is missing its opening or closing interval.' }
  }
  return { usable: true, coverage }
}

export function selectCandleWindow(seriesList, pool, window, horizonDays) {
  if (!Array.isArray(seriesList)) return undefined
  const duration = horizonDays * DAY_SECONDS
  const candidates = seriesList.filter((series) =>
    series?.pool === pool && (series.window ?? 'latest') === window)
  const exact = candidates.find(({ startTime, endTime }) => endTime - startTime === duration)
  if (exact || window !== 'latest') return exact

  // A shorter latest replay from a recording shares the same exclusive end.
  const containing = candidates.find(({ startTime, endTime }) => endTime - startTime > duration)
  if (!containing || !Array.isArray(containing.candles)) return undefined
  const startTime = containing.endTime - duration
  return { ...containing, startTime, candles: containing.candles.filter((row) => row?.[0] >= startTime) }
}
