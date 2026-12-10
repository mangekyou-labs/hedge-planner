import assert from 'node:assert/strict'
import test from 'node:test'
import recorded from '../fixtures/recorded-example.json' with { type: 'json' }
import { buildReport } from '../src/report.mjs'

const startTime = 1796803200
const resolutionSeconds = 900
const hedge = { hedgeSizeUsd: 1000, collateralCapUsdc: 103.50, horizonDays: 1 }

function updateAccount(inputs, key, update) {
  const bytes = Buffer.from(inputs.accounts[key].data, 'base64')
  update(bytes)
  inputs.accounts[key].data = bytes.toString('base64')
}

function workedReplay() {
  const inputs = structuredClone(recorded)
  updateAccount(inputs, 'edgeOracle', (bytes) => {
    bytes.writeBigUInt64LE(60000000n, 168)
    bytes.writeInt8(-6, 176)
    bytes.writeBigInt64LE(BigInt(inputs.blockTime), 177)
  })
  updateAccount(inputs, 'usdcCustody', (bytes) => {
    bytes.writeBigUInt64LE(1000000n, 222)
    bytes.writeBigUInt64LE(900000n, 230)
    bytes.fill(0, 1004, 1020)
    bytes.writeBigUInt64LE(730n, 368)
  })
  const candles = Array.from({ length: 96 }, (_, index) => {
    const time = startTime + index * resolutionSeconds
    const close = index === 0 ? 100 : index < 47 ? 99 : index === 95 ? 95 : 100
    const high = index === 47 ? 110 : 100
    return [time, 100, high, close, close, 100]
  })
  const series = {
    pool: inputs.accounts.whirlpool.address,
    baseMint: 'So11111111111111111111111111111111111111112',
    quoteMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    source: 'Worked replay',
    startTime,
    endTime: startTime + 86400,
    resolutionSeconds,
    fetchedAt: '2026-12-10T11:11:00.000Z',
    candles,
  }
  inputs.candles = [series]
  return { inputs, series }
}

function closeTo(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${expected}, got ${actual}`)
}

test('stops at the preceding close when the next high reaches maintenance with end-of-bar borrow', () => {
  const { inputs, series } = workedReplay()
  const { replay } = buildReport(inputs, hedge)
  assert.equal(replay.coverage.fraction, 1)
  assert.equal(replay.resolutionSeconds, 900)
  assert.equal(replay.breach.startTime, startTime + 47 * 900)
  assert.equal(replay.breach.endTime, startTime + 48 * 900)
  // Borrow at 7.3% APR over 12 hours is 0.10. The remaining collateral
  // at the 10% high is 103.50 − 0.70 − 0.70 − 0.10 − 100 = 2.00.
  closeTo(replay.breach.borrowUsdc, 0.10)
  closeTo(replay.breach.hedgeMarkPrice, 66)
  closeTo(replay.breach.remainingCollateralUsdc, 2)
  assert.equal(replay.unhedged.points.at(-1).time, series.endTime)
  assert.equal(replay.hedged.points.at(-1).time, replay.breach.startTime)
  assert.equal(replay.hedged.endpointLossUsdc, null)
  closeTo(replay.hedged.worstDrawdownUsdc, 12.643496, 0.000005)
})

test('adds one micro-USDC when the worst observed high reaches maintenance exactly', () => {
  const { inputs } = workedReplay()
  const report = buildReport(inputs, hedge)
  assert.deepEqual(report.replay.extraCollateral, { status: 'available', amountUsdc: 0.000001 })
  assert.equal(report.hedged.plan.depositUsdc, 103.50)
  assert.ok(report.replay.breach)
  assert.equal(report.replay.hedged.endpointLossUsdc, null)

  const adjusted = buildReport(inputs, { ...hedge, collateralCapUsdc: 103.500001 })
  assert.equal(adjusted.replay.breach, null)
  assert.equal(adjusted.replay.extraCollateral, null)
  assert.equal(adjusted.hedged.sizeUsd, report.hedged.sizeUsd)
})

test('estimates the smallest increment for every traded high through the end of the window', () => {
  const { inputs, series } = workedReplay()
  series.candles[94][2] = 200
  series.candles[94][5] = 0
  series.candles[95][2] = 110
  const { replay } = buildReport(inputs, hedge)

  assert.equal(replay.breach.startTime, startTime + 47 * 900)
  // The final 10% high has 0.20 USDC of borrow, 0.10 more than the
  // first breach. Exactly 0.10 extra still leaves collateral at maintenance.
  assert.deepEqual(replay.extraCollateral, { status: 'available', amountUsdc: 0.100001 })
  const atMaintenance = buildReport(inputs, { ...hedge, collateralCapUsdc: 103.60 })
  assert.equal(atMaintenance.replay.breach.startTime, startTime + 95 * 900)
  const adjusted = buildReport(inputs, { ...hedge, collateralCapUsdc: 103.600001 })
  assert.equal(adjusted.replay.breach, null)
})

test('a high requiring more deposit than 1.1× leverage allows is unachievable', () => {
  const { inputs, series } = workedReplay()
  series.candles[95][2] = 192
  const { replay } = buildReport(inputs, hedge)
  assert.deepEqual(replay.extraCollateral, { status: 'unachievable' })
  assert.equal(replay.breach.startTime, startTime + 47 * 900)
  assert.equal(replay.hedged.points.at(-1).time, replay.breach.startTime)

  // A 92% high requires more than 923.60 USDC gross deposit.
  // The gross ceiling at 1.1× leverage is 1000 ÷ 1.1, or about 909.09 USDC.
  const atCeiling = buildReport(inputs, { ...hedge, collateralCapUsdc: 1000 })
  assert.equal(atCeiling.replay.breach.startTime, startTime + 95 * 900)
  assert.deepEqual(atCeiling.replay.extraCollateral, { status: 'unachievable' })
})

test('skips a filled interval’s high and preserves both completed curves', () => {
  const { inputs, series } = workedReplay()
  series.candles[47][5] = 0
  const { replay } = buildReport(inputs, hedge)
  assert.equal(replay.breach, null)
  assert.deepEqual(replay.coverage, { traded: 95, expected: 96, fraction: 95 / 96, longestGapSeconds: 900 })
  // The final 5% decline is applied to each accepted starting price.
  closeTo(replay.unhedged.points.at(-1).price, 56.71932873370853)
  closeTo(replay.hedged.points.at(-1).price, 57)
  closeTo(replay.unhedged.endpointLossUsdc, 113.585190, 0.000005)
  // The hedge makes 50 USDC, less 1.40 in fees and 0.20 in borrow.
  closeTo(replay.hedged.endpointLossUsdc, 65.185190, 0.000005)
  closeTo(replay.unhedged.worstDrawdownUsdc, 113.585190, 0.000005)
  closeTo(replay.hedged.worstDrawdownUsdc, 65.185190, 0.000005)
})

test('disables only replay when empty intervals create a long gap or thin coverage', () => {
  const { inputs, series } = workedReplay()
  series.candles[46][5] = series.candles[47][5] = 0
  let report = buildReport(inputs, hedge)
  assert.equal(report.replay.status, 'unavailable')
  assert.match(report.replay.reason, /gap longer than 15 minutes/)
  assert.equal(report.replay.coverage.longestGapSeconds, 1800)
  assert.equal(report.hedged.status, 'available')
  assert.equal(report.unhedged.scenarios.flat.endpointLossUsdc, 0)

  for (const index of [12, 42, 75]) series.candles[index][5] = 0
  report = buildReport(inputs, hedge)
  assert.match(report.replay.reason, /Fewer than 95%/)
  assert.equal(report.replay.coverage.traded, 91)
})

test('replays the bundled exact-pool week and takes the latest complete subset for a shorter horizon', () => {
  const { replay } = buildReport(recorded)
  assert.equal(replay.status, 'available')
  assert.equal(replay.resolutionSeconds, 60)
  assert.equal(replay.coverage.traded, 10080)
  assert.equal(replay.startTime, 1796294460)
  assert.equal(replay.endTime, 1796899260)
  assert.equal(replay.source, 'GeckoTerminal (by CoinGecko)')
  assert.equal(replay.attribution.label, 'Powered by CoinGecko API')
  closeTo(replay.historicalReturn, -0.08019907741890664)
  const daily = buildReport(recorded, { horizonDays: 1 }).replay
  assert.equal(daily.startTime, 1796812860)
  assert.equal(daily.endTime, replay.endTime)
  assert.equal(daily.coverage.traded, 1440)
  assert.equal(buildReport(recorded, { horizonDays: 8 }).replay.status, 'unavailable')
})

test('disables replay when a traded high cannot be marked, including after the first breach', () => {
  const { inputs, series } = workedReplay()
  series.candles[95][2] = Number.MAX_VALUE
  const { replay, hedged } = buildReport(inputs, hedge)
  assert.equal(replay.status, 'unavailable')
  assert.match(replay.reason, /outside the replay calculation range/)
  assert.equal(hedged.status, 'available')
})
