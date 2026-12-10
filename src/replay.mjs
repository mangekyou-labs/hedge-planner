import { assessCandleWindow, MAX_REPLAY_FAILURE_LENGTH, selectCandleWindow } from './candles.mjs'
import { markHedge } from './venue.mjs'

const USDC_MICROS = 1_000_000
const finiteFields = (result) => Object.values(result)
  .every((value) => typeof value !== 'number' || Number.isFinite(value))

export function* observedHighMarks(series, hedge) {
  const { candles, startTime, resolutionSeconds } = series
  const firstOpen = candles[0][1]
  for (const [time, , high, , , volume] of candles) {
    if (volume === 0) continue
    const endTime = time + resolutionSeconds
    const mark = markHedge(hedge, high / firstOpen - 1, (endTime - startTime) / 3600)
    yield { startTime: time, endTime, poolHighPrice: high, ...mark }
  }
}

function firstBreach(series, hedge) {
  for (const high of observedHighMarks(series, hedge)) {
    if (high.breach) return high
  }
  return null
}

function estimateExtraCollateral(series, hedge) {
  const { plan, fees } = hedge
  const unavailable = { status: 'unachievable' }
  const survives = (depositUsdc) => !firstBreach(series, {
    ...hedge,
    plan: { ...plan, collateralUsdc: depositUsdc - fees.open.totalUsdc },
  })
  if (!survives(plan.maxDepositUsdc)) return unavailable

  // The breach boundary includes equality. Search whole USDC increments
  // at token precision with the same mark test used by the original replay.
  let low = 1
  let high = Math.ceil((plan.maxDepositUsdc - plan.depositUsdc) * USDC_MICROS)
  if (!Number.isSafeInteger(high)) return null
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2)
    if (survives(plan.depositUsdc + mid / USDC_MICROS)) high = mid
    else low = mid + 1
  }

  const amountUsdc = low / USDC_MICROS
  const depositUsdc = plan.depositUsdc + amountUsdc
  return depositUsdc <= plan.maxDepositUsdc && survives(depositUsdc)
    ? { status: 'available', amountUsdc }
    : unavailable
}

function summarize(points, startValue, completed = true) {
  let peak = startValue
  let worstDrawdownUsdc = 0
  for (const { valueUsdc } of points) {
    peak = Math.max(peak, valueUsdc)
    worstDrawdownUsdc = Math.max(worstDrawdownUsdc, peak - valueUsdc)
  }
  return {
    status: completed ? 'complete' : 'breached',
    points,
    worstDrawdownUsdc: points.length ? worstDrawdownUsdc : null,
    endpointLossUsdc: completed ? startValue - points.at(-1).valueUsdc : null,
  }
}

export function replayWindow(recordedCandles, lp, hedge, { horizonDays, replayWindow = 'latest' }, failure) {
  const series = selectCandleWindow(recordedCandles, lp.poolAddress, replayWindow, horizonDays)
  if (!series) {
    const reason = failure?.window === replayWindow && failure.horizonDays === horizonDays
      && typeof failure.reason === 'string' && failure.reason.trim()
      && failure.reason.length <= MAX_REPLAY_FAILURE_LENGTH
      ? failure.reason
      : 'No recorded candle window matches this horizon.'
    return { status: 'unavailable', window: replayWindow, reason }
  }

  const { startTime, endTime, resolutionSeconds, source, sourceUrl, fetchedAt, candles } = series
  const { usable, coverage, reason } = assessCandleWindow(series, lp.poolAddress)
  const metadata = {
    window: replayWindow, startTime, endTime, resolutionSeconds, source, sourceUrl, fetchedAt, coverage,
    attribution: { label: 'Powered by CoinGecko API', url: 'https://www.coingecko.com/en/api' },
  }
  if (!usable) return { ...metadata, status: 'unavailable', reason }

  const firstOpen = candles[0][1]
  const startValue = lp.startingPoint.valueUsdc
  const currentPrice = lp.startingPoint.currentPrice
  const canReplayHedge = hedge.status === 'available' && !hedge.plan?.violations.length
  const outsideRange = { ...metadata, status: 'unavailable', reason: 'A candle price or result is outside the replay calculation range.' }
  let breach = null
  if (canReplayHedge && hedge.sizeUsd > 0) {
    for (const mark of observedHighMarks(series, hedge)) {
      if (!finiteFields(mark) || mark.hedgeMarkPrice <= 0) return outsideRange
      if (mark.breach && !breach) breach = mark
    }
  }

  const unhedged = []
  const hedged = []
  for (const [start, , , , close] of candles) {
    const time = start + resolutionSeconds
    const ratio = close / firstOpen
    const move = ratio - 1
    const price = currentPrice * ratio
    if (!Number.isFinite(price) || price <= 0) return outsideRange
    const { valueUsdc } = move === 0 ? lp.startingPoint : lp.inventoryAtPrice(price)
    if (!Number.isFinite(valueUsdc)) return outsideRange
    unhedged.push({ time, price, valueUsdc })
    if (canReplayHedge && (!breach || start < breach.startTime)) {
      const mark = markHedge(hedge, move, (time - startTime) / 3600)
      const combined = valueUsdc + mark.hedgeNetUsdc
      if (!finiteFields(mark) || mark.hedgeMarkPrice <= 0 || !Number.isFinite(combined)) return outsideRange
      hedged.push({ time, price: mark.hedgeMarkPrice, valueUsdc: combined })
    }
  }
  const unhedgedCurve = summarize(unhedged, startValue)
  const hedgedCurve = canReplayHedge
    ? summarize(hedged, startValue, !breach)
    : { status: 'unavailable', reason: hedge.reason ?? 'The hedge entry is outside Jupiter interface limits.' }
  if (!finiteFields(unhedgedCurve) || !finiteFields(hedgedCurve)) return outsideRange
  const extraCollateral = breach ? estimateExtraCollateral(series, hedge) : null
  if (breach && !extraCollateral) return outsideRange

  return {
    ...metadata,
    status: 'available',
    historicalReturn: candles.at(-1)[4] / firstOpen - 1,
    breach,
    extraCollateral,
    unhedged: unhedgedCurve,
    hedged: hedgedCurve,
    assumptions: { hedgePrice: 'pool-price-proxy', borrowRate: 'constant' },
  }
}
