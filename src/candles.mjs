import { SOL_MINT, USDC_MINT } from './accounts.mjs'

export const DAY_SECONDS = 86_400
export const MAX_REPLAY_FAILURE_LENGTH = 1024
export const CANDLE_RESOLUTIONS = [60, 300, 900]
const MIN_COVERAGE = 0.95
const MAX_GAP_SECONDS = 900

function validateSeries(series, pool) {
  const { startTime, endTime, resolutionSeconds, candles, baseMint, quoteMint } = series
  if (series.pool !== pool || baseMint !== SOL_MINT || quoteMint !== USDC_MINT) {
    return 'The candle series does not match this SOL/USDC Whirlpool.'
  }
  if (!CANDLE_RESOLUTIONS.includes(resolutionSeconds)
      || !Number.isSafeInteger(startTime) || !Number.isSafeInteger(endTime)
      || startTime <= 0 || !Number.isFinite(new Date(endTime * 1000).getTime())
      || startTime % resolutionSeconds !== 0 || endTime % resolutionSeconds !== 0
      || endTime <= startTime || !Array.isArray(candles)) {
    return 'The candle window timestamps or sampling resolution are invalid.'
  }
  let previous = startTime - resolutionSeconds
  for (const candle of candles) {
    if (!Array.isArray(candle) || candle.length !== 6 || !candle.every(Number.isFinite)) {
      return 'The candle series contains an invalid OHLCV row.'
    }
    const [time, open, high, low, close, volume] = candle
    if (time <= previous || time < startTime || time >= endTime || time % resolutionSeconds !== 0
        || low <= 0 || high < Math.max(open, close) || low > Math.min(open, close) || volume < 0) {
      return 'The candle series contains invalid prices, volume or interval timestamps.'
    }
    previous = time
  }
}

export function assessCandleWindow(series, pool) {
  const issue = validateSeries(series, pool)
  if (issue) return { usable: false, reason: issue }

  const { startTime, endTime, resolutionSeconds, candles } = series
  let traded = 0
  let longestGapSeconds = 0
  let lastTradedEnd = startTime
  for (const [time, , , , , volume] of candles) {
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

export function rankCandleWindows(series, pool, durationSeconds) {
  const issue = validateSeries(series, pool)
  if (issue) return { reason: issue }

  const { startTime, endTime, resolutionSeconds, candles } = series
  const size = (endTime - startTime) / resolutionSeconds
  const width = durationSeconds / resolutionSeconds
  if (!Number.isSafeInteger(width) || width < 1 || width > size || size > 90 * DAY_SECONDS / resolutionSeconds) {
    return { reason: 'The historical scan does not contain this replay horizon.' }
  }

  // Prefix counts let each candidate check volume and internal gaps in constant time.
  const rowAt = new Int32Array(size).fill(-1)
  const tradesBefore = new Uint32Array(size + 1)
  const tradeSlots = []
  const largeGaps = []
  let rowIndex = 0
  for (let slot = 0; slot < size; slot += 1) {
    const row = candles[rowIndex]
    if (row?.[0] === startTime + slot * resolutionSeconds) {
      rowAt[slot] = rowIndex++
      if (row[5] > 0) {
        const gap = (slot - tradeSlots.at(-1) - 1) * resolutionSeconds
        largeGaps.push((largeGaps.at(-1) ?? 0) + Number(gap > MAX_GAP_SECONDS))
        tradeSlots.push(slot)
      }
    }
    tradesBefore[slot + 1] = tradeSlots.length
  }

  let rally
  let decline
  for (let first = 0; first <= size - width; first += 1) {
    const last = first + width - 1
    const firstRow = rowAt[first]
    const lastRow = rowAt[last]
    if (firstRow < 0 || lastRow < 0) continue
    const firstTrade = tradesBefore[first]
    const tradeEnd = tradesBefore[last + 1]
    if ((tradeEnd - firstTrade) / width < MIN_COVERAGE
        || largeGaps[tradeEnd - 1] !== largeGaps[firstTrade]
        || (tradeSlots[firstTrade] - first) * resolutionSeconds > MAX_GAP_SECONDS
        || (last - tradeSlots[tradeEnd - 1]) * resolutionSeconds > MAX_GAP_SECONDS) continue

    const historicalReturn = candles[lastRow][4] / candles[firstRow][1] - 1
    if (!Number.isFinite(historicalReturn)) continue
    // An exact tie keeps the earliest window.
    if (!rally || historicalReturn > rally.historicalReturn) rally = { firstRow, lastRow, historicalReturn }
    if (!decline || historicalReturn < decline.historicalReturn) decline = { firstRow, lastRow, historicalReturn }
  }

  if (!rally) {
    return { reason: 'No window in the last 90 days meets the coverage rules. A window needs opening and closing candles, at least 95% traded intervals, and no trading gap longer than 15 minutes.' }
  }

  const toSeries = (window, { firstRow, lastRow, historicalReturn }) => ({
    ...series, window, historicalReturn,
    startTime: candles[firstRow][0],
    endTime: candles[lastRow][0] + resolutionSeconds,
    candles: candles.slice(firstRow, lastRow + 1),
  })
  return { rally: toSeries('rally', rally), decline: toSeries('decline', decline) }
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
