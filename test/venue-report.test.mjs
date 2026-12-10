import assert from 'node:assert/strict'
import test from 'node:test'
import recorded from '../fixtures/recorded-example.json' with { type: 'json' }
import { buildReport } from '../src/report.mjs'

function changeBytes(inputs, account, update) {
  const bytes = Buffer.from(inputs.accounts[account].data, 'base64')
  update(bytes)
  inputs.accounts[account].data = bytes.toString('base64')
}

function venueInputs() {
  const inputs = structuredClone(recorded)
  changeBytes(inputs, 'solCustody', (bytes) => {
    bytes.fill(0, 416, 896)
    bytes.writeBigInt64LE(2500000000000n, 416)
    bytes.writeBigInt64LE(BigInt(inputs.blockTime), 896)
  })
  return inputs
}

test('itemizes independently worked base, linear and additive prices and the combined fee cap', () => {
  const inputs = venueInputs()
  const examples = [
    [500, [0.30, 0.05, 0, 0.35], [0.30, 0.05, 0.20, 0.55], 0],
    [5000, [3, 0.50, 0, 3.50], [3, 0.50, 2, 5.50], 0],
    [50000, [30, 5, 0, 35], [30, 5, 20, 55], 0],
    [20000000, [12000, 108000, 72000, 192000], [12000, 108000, 100000, 200000], 20000],
  ]
  for (const [hedgeSizeUsd, expectedOpen, expectedClose, expectedDiscount] of examples) {
    const { fees } = buildReport(inputs, { hedgeSizeUsd }).hedged
    const components = ({ baseUsdc, linearUsdc, additiveUsdc, totalUsdc }) =>
      [baseUsdc, linearUsdc, additiveUsdc, totalUsdc]
    assert.deepEqual(components(fees.open), expectedOpen)
    assert.deepEqual(components(fees.close), expectedClose)
    assert.equal(fees.close.capDiscountUsdc, expectedDiscount)
  }
})

function setBorrow(inputs, { owned, locked, debt, targetBps = 850n, maxBps = 1500n }) {
  changeBytes(inputs, 'usdcCustody', (bytes) => {
    bytes.writeBigUInt64LE(owned, 222)
    bytes.writeBigUInt64LE(locked, 230)
    bytes.writeBigUInt64LE(debt & ((1n << 64n) - 1n), 1004)
    bytes.writeBigUInt64LE(debt >> 64n, 1012)
    bytes.writeBigUInt64LE(maxBps, 360)
    bytes.writeBigUInt64LE(targetBps, 368)
  })
}

function closeTo(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${expected}, got ${actual}`)
}

test('borrows on full size at the worked USDC utilization rates on both sides of the kink', () => {
  const inputs = venueInputs()
  setBorrow(inputs, { owned: 103688795403935n, locked: 9304175451042n, debt: 76270857792398836394953n })
  const { borrow } = buildReport(inputs, { hedgeSizeUsd: 5000 }).hedged
  closeTo(borrow.utilization, 0.475523439413)
  closeTo(borrow.apr, 0.0449105470556)
  closeTo(borrow.horizonCarryUsdc, 4.30649081356)
  assert.equal(borrow.minimumInterestFeeBps, 5)
  assert.equal(borrow.minimumInterestGraceSeconds, 60)
  assert.equal(borrow.fundingUsdc, 0)
  assert.equal(borrow.debtRaw, '76270857792398836394953')

  setBorrow(inputs, { owned: 1000000n, locked: 850000n, debt: 2000000000000000n })
  const above = buildReport(inputs, { hedgeSizeUsd: 5000 }).hedged.borrow
  closeTo(above.utilization, 0.95)
  closeTo(above.apr, 0.1175)
  closeTo(above.horizonCarryUsdc, 11.26712328767)
})

function setOracle(inputs, priceMicros, publishTime = inputs.blockTime) {
  changeBytes(inputs, 'edgeOracle', (bytes) => {
    bytes.writeBigUInt64LE(priceMicros, 168)
    bytes.writeInt8(-6, 176)
    bytes.writeBigInt64LE(BigInt(publishTime), 177)
  })
}

test('uses the oracle at the capture freshness limit and names specific Whirlpool fallback reasons', () => {
  const inputs = venueInputs()
  const params = { hedgeSizeUsd: 5000 }
  setOracle(inputs, 60000000n, inputs.blockTime - 30)
  const fresh = buildReport(inputs, params)
  assert.equal(fresh.hedged.entry.source, 'edge-oracle')
  assert.equal(fresh.hedged.entry.price, 60)
  assert.equal(fresh.hedged.entry.ageSeconds, 30)
  const cases = [
    ['stale', (fixture) => setOracle(fixture, 60000000n, fixture.blockTime - 31)],
    ['future-publish-time', (fixture) => setOracle(fixture, 60000000n, fixture.blockTime + 1)],
    ['divergent', (fixture) => setOracle(fixture, 61000000n)],
    ['missing', (fixture) => { delete fixture.accounts.edgeOracle }],
    ['wrong-owner', (fixture) => { fixture.accounts.edgeOracle.owner = fixture.accounts.solCustody.owner }],
    ['wrong-length', (fixture) => { fixture.accounts.edgeOracle.data = 'AAAA' }],
    ['malformed', (fixture) => changeBytes(fixture, 'edgeOracle', (bytes) => { bytes[0] = 0 })],
  ]
  for (const [fallbackCode, change] of cases) {
    const fixture = structuredClone(inputs)
    change(fixture)
    const { startingPoint, hedged } = buildReport(fixture, params)
    assert.equal(hedged.entry.source, 'whirlpool-fallback')
    assert.equal(hedged.entry.fallbackCode, fallbackCode)
    assert.equal(hedged.entry.price, startingPoint.currentPrice)
  }
})

test('keeps the two price anchors, reconciles flat carry, and excludes additive close fees from liquidation', () => {
  const inputs = venueInputs()
  setOracle(inputs, 60000000n)
  setBorrow(inputs, { owned: 103688795403935n, locked: 9304175451042n, debt: 76270857792398836394953n })
  const fixed = { hedgeSizeUsd: 5000, collateralCapUsdc: 500, lossBudgetUsdc: 80 }
  const report = buildReport(inputs, fixed)
  const { hedged, unhedged, startingPoint } = report
  assert.equal(hedged.plan.collateralUsdc, 496.5)
  closeTo(hedged.liquidationPrice, 65.74432211024)
  assert.equal(hedged.scenarios.upside.breach, true)
  assert.equal(hedged.scenarios.upside.breachPrice, 66)
  assert.equal(hedged.scenarios.flat.hedgeMarkPrice, 60)
  assert.equal(hedged.scenarios.flat.hedgePnlUsdc, 0)
  assert.equal(unhedged.scenarios.flat.valueUsdc, startingPoint.valueUsdc)
  closeTo(hedged.scenarios.flat.endpointLossUsdc, 13.30649081356)
  const noMove = buildReport(inputs, { ...fixed, declinePercent: 0 }).hedged
  assert.equal(noMove.borrowBreakEvenUsdc, 71)
  assert.equal(buildReport(inputs, { ...fixed, collateralCapUsdc: 250 }).startingPoint.valueUsdc, startingPoint.valueUsdc)
  delete inputs.accounts.edgeOracle
  const fallback = buildReport(inputs, fixed)
  assert.equal(fallback.hedged.scenarios.flat.hedgeMarkPrice, fallback.unhedged.scenarios.flat.price)
})

test('ages signed impact buckets by Unix second across the circular boundary', () => {
  const inputs = venueInputs()
  changeBytes(inputs, 'solCustody', (bytes) => {
    bytes.fill(0, 416, 896)
    for (const [index, usd] of [[58, 2], [59, 3], [0, 7], [1, -5]]) {
      bytes.writeBigInt64LE(BigInt(usd) * 1000000n, 416 + 8 * index)
    }
    bytes.writeBigInt64LE(119n, 896)
  })
  for (const [time, skew] of [[119, 7], [120, 0], [121, 5], [178, 3], [179, 0]]) {
    const { hedged } = buildReport({ ...inputs, blockTime: time }, { hedgeSizeUsd: 500 })
    assert.equal(hedged.fees.imbalanceUsdc, skew)
  }
  const { hedged, unhedged } = buildReport({ ...inputs, blockTime: 118 }, { hedgeSizeUsd: 500 })
  assert.equal(hedged.status, 'unavailable')
  assert.match(hedged.reason, /Additive impact.*invalid update time/)
  assert.equal(hedged.fees.open.baseUsdc, 0.30)
  assert.equal(hedged.fees.close.linearUsdc, 0.05)
  assert.equal(hedged.fees.close.totalUsdc, undefined)
  assert.ok(hedged.borrow.horizonCarryUsdc > 0)
  assert.equal(unhedged.scenarios.flat.endpointLossUsdc, 0)
})

test('rounds linear BPS after converting to USD micros and caps fees without additive impact', () => {
  const inputs = venueInputs()
  const exact = buildReport(inputs, { hedgeSizeUsd: 375000 }).hedged.fees
  const next = buildReport(inputs, { hedgeSizeUsd: 375000.000001 }).hedged.fees
  assert.equal(exact.open.linearUsdc, 37.5)
  closeTo(next.open.linearUsdc, 75.0000000002, 1e-11)
  assert.equal(buildReport(inputs, { hedgeSizeUsd: 4000000 }).hedged.fees.open.additiveUsdc, 800)
  changeBytes(inputs, 'solCustody', (bytes) => bytes.writeBigInt64LE(50000000000000n, 416))
  const { open } = buildReport(inputs, { hedgeSizeUsd: 40000000 }).hedged.fees
  assert.equal(open.additiveUsdc, 0)
  assert.equal(open.linearUsdc, 428000)
  assert.equal(open.capDiscountUsdc, 52000)
  assert.equal(open.totalUsdc, 400000)
  changeBytes(inputs, 'solCustody', (bytes) => bytes.writeBigInt64LE(0n, 416))
  assert.equal(buildReport(inputs, { hedgeSizeUsd: 1000000 }).hedged.fees.close.additiveUsdc, 0)
})

test('enforces Jupiter interface limits using collateral after fees and clamps gross deposits', () => {
  const inputs = venueInputs()
  const report = (hedgeSizeUsd, collateralCapUsdc) => buildReport(inputs, { hedgeSizeUsd, collateralCapUsdc }).hedged
  const atCeiling = report(500, 1000).plan
  closeTo(atCeiling.maxDepositUsdc, 454.5454545454545)
  closeTo(atCeiling.depositUsdc, 454.5454545454545)
  closeTo(atCeiling.collateralUsdc, 454.1954545454545)
  assert.ok(atCeiling.leverage >= 1.1)
  assert.deepEqual(atCeiling.violations, [])
  assert.deepEqual(report(11, 100).plan.violations, ['minimum-collateral'])
  assert.deepEqual(report(11, 10).plan.violations, ['minimum-collateral'])
  assert.deepEqual(report(12, 100).plan.violations, [])
  assert.deepEqual(report(5000, 23).plan.violations, ['maximum-leverage'])
  assert.equal(report(5000, 23.50).plan.leverage, 250)
  assert.deepEqual(report(5000, 23.50).plan.violations, [])
})

test('counts the exact planned maintenance price as a breach with end-of-horizon borrow', () => {
  const inputs = venueInputs()
  setOracle(inputs, 60000000n)
  // This curve has 7.3% APR at the target, so a $1k hedge owes $2 over 10 days.
  setBorrow(inputs, { owned: 1000000n, locked: 900000n, debt: 0n, targetBps: 730n })
  const { hedged } = buildReport(inputs, {
    hedgeSizeUsd: 1000, collateralCapUsdc: 105.40, horizonDays: 10, declinePercent: 10,
  })
  closeTo(hedged.liquidationPrice, 66)
  closeTo(hedged.scenarios.upside.remainingCollateralUsdc, 2)
  assert.equal(hedged.scenarios.upside.breach, true)
  assert.equal(hedged.scenarios.flat.breach, false)
})

test('unavailable borrow leaves independent fees, collateral and LP outcomes available', () => {
  const inputs = venueInputs()
  delete inputs.accounts.usdcCustody
  const { hedged, unhedged } = buildReport(inputs, { hedgeSizeUsd: 500, collateralCapUsdc: 50 })
  assert.equal(hedged.status, 'unavailable')
  assert.match(hedged.reason, /USDC custody account is missing/)
  assert.equal(hedged.scenarios, undefined)
  assert.equal(hedged.fees.close.totalUsdc, 0.55)
  assert.equal(hedged.plan.collateralUsdc, 49.65)
  assert.equal(unhedged.scenarios.flat.endpointLossUsdc, 0)
})
