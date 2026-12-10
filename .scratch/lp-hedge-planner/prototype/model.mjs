// Session A throwaway. The report mock and experiment use the same pure functions.
export function position(price, value, width) {
  const low = price * (1 - width)
  const high = price * (1 + width)
  const normalized = { price, low, high, liquidity: 1 }
  return { ...normalized, liquidity: value / balances(normalized, price).value }
}

export function balances(lp, price) {
  const lower = Math.sqrt(lp.low)
  const upper = Math.sqrt(lp.high)
  const clamped = Math.sqrt(Math.min(lp.high, Math.max(lp.low, price)))
  const sol = lp.liquidity * (1 / clamped - 1 / upper)
  const usdc = lp.liquidity * (clamped - lower)
  return { sol, usdc, value: sol * price + usdc }
}

export function tradingCosts(size, venue) {
  const linearBps = Math.ceil(size * 1e6 * 1e4 / venue.scalar)
  const openBase = size * venue.openBps / 1e4
  const closeBase = size * venue.closeBps / 1e4
  const linear = size * linearBps / 1e4
  const additive = (signedSize, baseBps) => {
    const after = venue.imbalance + signedSize
    const worsens = Math.sign(after) !== Math.sign(venue.imbalance) ||
      Math.abs(after) > Math.abs(venue.imbalance)
    if (!worsens || Math.abs(after) <= venue.threshold) return 0
    const bps = Math.ceil(Math.ceil((Math.abs(after) / venue.threshold) ** venue.exponent) / venue.factor)
    return size * Math.min(bps, Math.max(0, venue.feeCap - baseBps - linearBps)) / 1e4
  }
  return { openBase, closeBase, linear, additiveOpen: additive(-size, venue.openBps), additiveClose: additive(size, venue.closeBps) }
}

export function hedge(size, cap, venue) {
  const fees = tradingCosts(size, venue)
  const opening = fees.openBase + fees.linear + fees.additiveOpen
  const deposit = Math.min(cap, size / 1.1)
  const collateral = deposit - opening
  return { size, fees, opening, deposit, collateral, leverage: size === 0 ? 0 : size / collateral }
}

function costsAt(plan, venue, days) {
  return {
    borrow: plan.size * venue.apr * days / 365,
    maintenance: plan.size / venue.maxLev,
    liquidationClose: plan.fees.closeBase + plan.fees.linear,
  }
}

export function requiredDeposit(plan, venue, move, days, marked = true) {
  const { borrow, maintenance, liquidationClose } = costsAt(plan, venue, days)
  const markLoss = marked ? move * plan.size : 0
  return plan.opening + borrow + maintenance + liquidationClose + markLoss
}

export function outcome(lp, plan, venue, move, days, marked = true) {
  const price = lp.price * (1 + move)
  const unhedged = balances(lp, price).value
  const { borrow } = costsAt(plan, venue, days)
  const close = plan.fees.closeBase + plan.fees.linear + plan.fees.additiveClose
  const pnl = -move * plan.size
  const hedged = unhedged + pnl - plan.opening - close - borrow
  const start = balances(lp, lp.price).value
  const required = requiredDeposit(plan, venue, move, days, marked)
  const breach = plan.size > 0 && plan.deposit + 1e-9 < required
  return { price, unhedged, hedged, pnl, borrow, loss: start - hedged, nakedLoss: start - unhedged, breach }
}

export function sizing(lp, venue, { decline, days, budget, cap }, marked = true) {
  const exposure = Math.floor(balances(lp, lp.price).sol * lp.price)
  const zero = hedge(0, cap, venue)
  const zeroLoss = outcome(lp, zero, venue, -decline, days, marked).loss
  let best = { plan: zero, loss: zeroLoss }
  let bestAtEntry = best
  let couldMeetWithoutSurvival = false
  if (zeroLoss <= budget) return { ...best, exposure, status: 'zero' }
  for (let size = 11; size <= exposure; size++) {
    const plan = hedge(size, cap, venue)
    if (plan.collateral < 10 || plan.leverage > 250 || plan.leverage < 1.1) continue
    const loss = outcome(lp, plan, venue, -decline, days, marked).loss
    if (loss < bestAtEntry.loss) bestAtEntry = { plan, loss }
    if (loss <= budget) couldMeetWithoutSurvival = true
    if (outcome(lp, plan, venue, decline, days, marked).breach) continue
    if (loss < best.loss) best = { plan, loss }
    if (loss <= budget) return { plan, loss, exposure, status: 'feasible' }
  }
  return {
    ...best, exposure, bestAtEntry, gap: best.loss - budget,
    status: couldMeetWithoutSurvival ? 'upside' : 'budget',
  }
}

export function coverage(rows, start, end, interval) {
  const active = rows.filter(([time, , , , , volume]) => time >= start && time < end && volume > 0)
  const observed = [...new Set(active.map(([time]) => time))].sort((a, b) => a - b)
  let nextExpected = start
  let gapSeconds = 0
  for (const stamp of observed) {
    gapSeconds = Math.max(gapSeconds, stamp - nextExpected)
    nextExpected = stamp + interval
  }
  gapSeconds = Math.max(gapSeconds, end - nextExpected)
  const expected = (end - start) / interval
  const fraction = observed.length / expected
  return { observed: observed.length, expected, fraction, gapSeconds, usable: fraction >= 0.95 && gapSeconds <= 900 }
}

export function replay(lp, venue, plan, rows, interval = 60, useHigh = true) {
  const [start, open] = rows[0]
  const end = rows.at(-1)[0] + interval
  const quality = coverage(rows, start, end, interval)
  if (!quality.usable) return { start, end, quality }
  const startValue = balances(lp, lp.price).value
  let peakUnhedged = startValue
  let peakHedged = startValue
  let unhedgedDrawdown = 0
  let hedgedDrawdown = 0
  let maximumRequired = 0
  let breach = null
  const series = [{ time: start, unhedged: startValue, hedged: startValue - plan.opening }]
  for (const [timestamp, , high, , close, volume] of rows) {
    if (volume <= 0) continue
    const time = timestamp + interval
    const days = (time - start) / 86400
    const closeMove = close / open - 1
    const stressMove = (useHigh ? high : close) / open - 1
    const required = requiredDeposit(plan, venue, stressMove, days)
    maximumRequired = Math.max(maximumRequired, required)
    if (!breach && plan.size > 0 && required > plan.deposit + 1e-9) {
      breach = { time: timestamp, price: lp.price * (1 + stressMove),
        effectiveCollateral: plan.size / venue.maxLev - (required - plan.deposit) }
    }
    const value = outcome(lp, plan, venue, closeMove, days)
    const hedged = breach ? null : value.hedged
    peakUnhedged = Math.max(peakUnhedged, value.unhedged)
    unhedgedDrawdown = Math.max(unhedgedDrawdown, peakUnhedged - value.unhedged)
    if (hedged !== null) {
      peakHedged = Math.max(peakHedged, hedged)
      hedgedDrawdown = Math.max(hedgedDrawdown, peakHedged - hedged)
    }
    series.push({ time, unhedged: value.unhedged, hedged })
  }
  const extra = Math.max(0, maximumRequired - plan.deposit)
  return {
    start, end, quality, series, breach, extra, maximumRequired,
    achievable: maximumRequired <= plan.size / 1.1 + 1e-9,
    unhedgedDrawdown, hedgedDrawdown,
    unhedgedLoss: startValue - series.at(-1).unhedged,
    hedgedLoss: breach ? null : startValue - series.at(-1).hedged,
  }
}

// A coarse shortlist for manual evidence, not a substitute for the required 1-minute scan.
export function presets(rows, interval, days) {
  const points = new Map(rows.map((row) => [row[0], row]))
  const duration = days * 86400
  let rally = null
  let decline = null
  for (const [start, open] of rows) {
    const last = points.get(start + duration - interval)
    if (!last) continue
    const move = last[4] / open - 1
    if (rally && decline && move <= rally.move && move >= decline.move) continue
    const windowRows = Array.from({ length: duration / interval }, (_, i) => points.get(start + i * interval)).filter(Boolean)
    const quality = coverage(windowRows, start, start + duration, interval)
    if (!quality.usable) continue
    const window = { start, end: start + duration, move, quality }
    if (!rally || move > rally.move) rally = window
    if (!decline || move < decline.move) decline = window
  }
  return { rally, decline }
}
