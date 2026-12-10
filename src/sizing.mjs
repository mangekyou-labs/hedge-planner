import { INTERFACE_LIMITS, markHedge, quoteHedge } from './venue.mjs'

const FIRST_HEDGE_USD = 11

function firstTrue(start, end, predicate) {
  while (start < end) {
    const mid = start + Math.floor((end - start) / 2)
    if (predicate(mid)) end = mid
    else start = mid + 1
  }
  return start
}

function lastTrue(start, end, predicate) {
  while (start < end) {
    const mid = start + Math.ceil((end - start) / 2)
    if (predicate(mid)) start = mid
    else end = mid - 1
  }
  return start
}

function feeTier({ fees }) {
  return [fees.open.rateBps, fees.close.rateBps, fees.liquidationCloseBps].join('/')
}

const lowerLoss = (left, right) => right.loss < left.loss ? right : left

function searchTier(first, last, cap, sample, budget, results) {
  // On each side of size / 1.1 = cap, collateral after fees is affine.
  // At the leverage ceiling it grows proportionally with size, while
  // at the collateral cap it can only fall. Loss is affine within the tier.
  const uncappedEnd = Math.floor(cap * INTERFACE_LIMITS.minLeverage)
  for (const [start, end, capped] of [
    [first, Math.min(last, uncappedEnd), false],
    [Math.max(first, uncappedEnd + 1), last, true],
  ]) {
    if (start > end) continue
    const at = (size) => sample(size, cap)
    const entry = (size) => at(size).hedge.plan.violations.length === 0

    const bestLossIgnoringEntry = lowerLoss(at(start), at(end))
    for (const violation of bestLossIgnoringEntry.hedge.plan.violations) {
      if (bestLossIgnoringEntry.loss <= budget) results.entryViolations.add(violation)
    }

    if (!entry(capped ? start : end)) continue
    const entryStart = capped ? start : firstTrue(start, end, entry)
    const entryEnd = capped ? lastTrue(start, end, entry) : end
    results.hasEntry = true

    const survives = (size) => !at(size).breach
    const bestEntry = lowerLoss(at(entryStart), at(entryEnd))
    if (bestEntry.loss <= budget && bestEntry.breach) results.upsideBlocked = true
    if (!survives(entryStart)) continue
    const survivingEnd = lastTrue(entryStart, entryEnd, survives)
    const head = at(entryStart)
    const tail = at(survivingEnd)
    results.best = lowerLoss(results.best, lowerLoss(head, tail))
    if (head.loss <= budget) return head
    if (tail.loss <= budget) return at(firstTrue(entryStart, survivingEnd, (size) => at(size).loss <= budget))
  }
  return null
}

function summary(hedge, loss, budget, extra) {
  return {
    hedge,
    sizing: {
      sizeUsd: hedge.sizeUsd,
      endpointLossUsdc: loss,
      gapUsdc: Math.max(0, loss - budget),
      ...extra,
    },
  }
}

export function sizeHedge(venue, exposureUsdc, unhedged, { collateralCapUsdc, horizonDays, lossBudgetUsdc }) {
  const zero = quoteHedge(venue, 0, collateralCapUsdc)
  const unhedgedLoss = unhedged.scenarios.decline.endpointLossUsdc
  const zeroCandidate = { hedge: zero, loss: unhedgedLoss }
  const budget = lossBudgetUsdc
  if (unhedged.meetsLossBudget) return summary(zero, unhedgedLoss, budget, { status: 'feasible' })

  const limit = Math.floor(exposureUsdc)
  if (limit < FIRST_HEDGE_USD) {
    return summary(zero, unhedgedLoss, budget, {
      status: 'unattainable', constraints: ['exposure-ceiling'], sufficientCollateralLossUsdc: unhedgedLoss,
    })
  }

  function unavailable(hedge) {
    const { reason } = hedge
    if (collateralCapUsdc < INTERFACE_LIMITS.minCollateralUsdc) {
      return summary(zero, unhedgedLoss, budget, {
        status: 'unattainable', constraints: ['minimum-collateral'], reason,
      })
    }
    return { hedge, sizing: { status: 'unavailable', reason } }
  }
  if (!Number.isSafeInteger(limit)) {
    return unavailable({ ...zero, status: 'unavailable', reason: 'SOL exposure exceeds the whole-dollar sizing range.' })
  }

  const move = unhedged.scenarios.upside.movePercent / 100
  const hours = horizonDays * 24
  const initialResults = () => ({
    best: zeroCandidate, hasEntry: false, upsideBlocked: false, entryViolations: new Set(),
  })
  const current = initialResults()
  const sufficient = initialResults()
  let sufficientFeasible = false

  const safetyCap = Infinity
  const quote = (size) => quoteHedge(venue, size, collateralCapUsdc)
  for (let first = FIRST_HEDGE_USD; first <= limit;) {
    const opening = quote(first)
    if (opening.status === 'unavailable') return unavailable(opening)
    const tier = feeTier(opening)
    const last = lastTrue(first, limit, (size) => {
      const hedge = quote(size)
      return hedge.status === 'available' && feeTier(hedge) === tier
    })

    const sample = (size, cap) => {
      const hedge = cap === safetyCap ? quoteHedge(venue, size, safetyCap) : quote(size)
      const { hedgeNetUsdc } = markHedge(hedge, -move, hours)
      const { breach } = markHedge(hedge, move, hours)
      return { hedge, loss: unhedgedLoss - hedgeNetUsdc, breach }
    }
    const found = searchTier(first, last, collateralCapUsdc, sample, budget, current)
    if (found) return summary(found.hedge, found.loss, budget, { status: 'feasible' })

    if (!sufficientFeasible) {
      sufficientFeasible = searchTier(first, last, safetyCap, sample, budget, sufficient) !== null
    }
    first = last + 1
  }

  const constraints = new Set()
  if (!current.hasEntry || current.entryViolations.has('minimum-collateral')) constraints.add('minimum-collateral')
  if (current.hasEntry && current.entryViolations.has('maximum-leverage')) constraints.add('maximum-leverage')
  if (current.upsideBlocked) constraints.add('upside-survival')
  if (sufficient.best.loss < current.best.loss) constraints.add('collateral-cap')
  if (!sufficientFeasible) {
    if (sufficient.upsideBlocked) constraints.add('minimum-leverage')
    if (sufficient.best.hedge.sizeUsd === limit || !sufficient.hasEntry) constraints.add('exposure-ceiling')
    if (constraints.size === 0) constraints.add('loss-budget')
  }
  return summary(current.best.hedge, current.best.loss, budget, {
    status: 'unattainable',
    constraints: [...constraints],
    sufficientCollateralLossUsdc: sufficientFeasible ? null : sufficient.best.loss,
  })
}
