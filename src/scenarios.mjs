import { requireValid } from './accounts.mjs'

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
