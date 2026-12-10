import { requireValid } from './accounts.mjs'
import { borrowCarry, markHedge } from './venue.mjs'

export function resolveScenarioParameters(parameters, valueUsdc) {
  const resolved = {
    declinePercent: 10,
    horizonDays: 7,
    lossBudgetUsdc: Number((valueUsdc * 0.035).toFixed(2)),
    collateralCapUsdc: Number((valueUsdc * 0.05).toFixed(2)),
    ...parameters,
  }
  const { declinePercent, horizonDays, lossBudgetUsdc, collateralCapUsdc } = resolved
  requireValid(Number.isFinite(declinePercent) && declinePercent >= 0 && declinePercent < 100,
    'INVALID_DECLINE', 'Enter a SOL decline from 0% up to, but below, 100%.')
  requireValid(Number.isInteger(horizonDays) && horizonDays >= 1 && horizonDays <= 30,
    'INVALID_HORIZON', 'Enter a whole-day horizon from 1 to 30.')
  requireValid(Number.isFinite(lossBudgetUsdc) && lossBudgetUsdc >= 0,
    'INVALID_LOSS_BUDGET', 'Enter a loss budget of 0 USDC or more.')
  requireValid(Number.isFinite(collateralCapUsdc) && collateralCapUsdc >= 0,
    'INVALID_COLLATERAL_CAP', 'Enter a collateral cap of 0 USDC or more.')
  const { hedgeSizeUsd } = resolved
  requireValid(hedgeSizeUsd === undefined || (Number.isFinite(hedgeSizeUsd)
      && hedgeSizeUsd >= 0 && (hedgeSizeUsd === 0 || hedgeSizeUsd >= 1e-6)
      && Number.isSafeInteger(Math.round(hedgeSizeUsd * 1e6))),
    'INVALID_HEDGE_SIZE', 'Enter a hedge size of zero or from 0.000001 to 9,007,199,254 USD.')
  return resolved
}

export function modelUnhedged(lp, { declinePercent, lossBudgetUsdc }) {
  const start = lp.startingPoint
  function scenario(movePercent) {
    const price = start.currentPrice * (1 + movePercent / 100)
    const { solBalance, usdcBalance, valueUsdc } = movePercent === 0 ? start : lp.inventoryAtPrice(price)
    return { movePercent, price, solBalance, usdcBalance, valueUsdc, endpointLossUsdc: start.valueUsdc - valueUsdc }
  }

  const scenarios = {
    decline: scenario(0 - declinePercent),
    flat: scenario(0),
    upside: scenario(declinePercent),
  }
  return {
    scenarios,
    meetsLossBudget: scenarios.decline.endpointLossUsdc <= lossBudgetUsdc,
    rangeBoundaries: lp.rangeBoundaries,
  }
}

export function modelHedged(hedge, unhedged, { horizonDays, lossBudgetUsdc }) {
  const hours = horizonDays * 24
  const { status, borrow, fees, sizeUsd } = hedge
  const borrowSummary = borrow.status === 'available'
    ? { ...borrow, horizonCarryUsdc: borrowCarry(sizeUsd, borrow.hourlyRate, hours) }
    : borrow
  if (status === 'unavailable') return { ...hedge, borrow: borrowSummary }

  const scenarios = Object.fromEntries(Object.entries(unhedged.scenarios).map(([name, lpOutcome]) => {
    const mark = markHedge(hedge, lpOutcome.movePercent / 100, hours)
    return [name, { ...mark, endpointLossUsdc: lpOutcome.endpointLossUsdc - mark.hedgeNetUsdc }]
  }))
  const tradingFeesUsdc = sizeUsd === 0 ? 0 : fees.open.totalUsdc + fees.close.totalUsdc
  return {
    ...hedge,
    borrow: borrowSummary,
    scenarios,
    liquidationPrice: scenarios.flat.liquidationPrice ?? null,
    borrowBreakEvenUsdc: lossBudgetUsdc - unhedged.scenarios.decline.endpointLossUsdc
      + scenarios.decline.hedgePnlUsdc - tradingFeesUsdc,
  }
}
