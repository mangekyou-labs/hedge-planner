import assert from 'node:assert/strict'
import test from 'node:test'
import { buildReport } from '../src/report.mjs'
import { workedInputs } from './worked-inputs.mjs'

test('opens a snapshot and reports balances from a worked in-range example', () => {
  const report = buildReport(workedInputs(), { declinePercent: 10, horizonDays: 7 })
  const { startingPoint, source } = report
  assert.equal(startingPoint.rangeStatus, 'in-range')
  assert.equal(startingPoint.solBalance, 285.854883547)
  assert.equal(startingPoint.usdcBalance, 31677.107988)
  assert.equal(startingPoint.solExposure, 285.854883547)
  assert.ok(Math.abs(startingPoint.valueUsdc - 63354.215976288164) < 1e-6)
  assert.ok(Math.abs(startingPoint.currentPrice - 110.8153465675525) < 1e-10)
  assert.equal(source.slot, 123456)
})

test('reconciles the mainnet example with independent base-unit amounts', async () => {
  const { default: recorded } = await import('../fixtures/recorded-example.json', { with: { type: 'json' } })
  const { startingPoint, source } = buildReport(recorded)
  assert.equal(source.slot, 479769588)
  assert.equal(source.accounts.position, '3xMELx9csQyoSRFUEwmQBeYXXpQN83xFpYq3eWTuYRry')
  assert.equal(startingPoint.rangeStatus, 'in-range')
  assert.equal(startingPoint.solBalance, 34.775588782)
  assert.equal(startingPoint.usdcBalance, 1291.672569)
  assert.ok(Math.abs(startingPoint.valueUsdc - 3367.933676404763) < 1e-6)
  assert.ok(Math.abs(startingPoint.lowerPrice - 50.014104167371684) < 1e-10)
  assert.ok(Math.abs(startingPoint.upperPrice - 80.02039587072294) < 1e-10)
  assert.equal(startingPoint.uncollectedFees.sol, 0.334458945)
  assert.equal(startingPoint.uncollectedFees.usdc, 20.117107)
  assert.equal(source.freshnessAtCapture, 'fresh')
})

test('values the correct inventory below and above the range', () => {
  const below = buildReport(workedInputs(-24400)).startingPoint
  const above = buildReport(workedInputs(-19600)).startingPoint
  assert.equal(below.rangeStatus, 'below')
  assert.equal(below.solBalance, 601.77180815)
  assert.equal(below.usdcBalance, 0)
  assert.equal(above.rangeStatus, 'above')
  assert.equal(above.solBalance, 0)
  assert.equal(above.usdcBalance, 66685.551474)
})

test('missing tick arrays leave the LP inventory available and explain missing fees', () => {
  const result = buildReport(workedInputs()).startingPoint
  assert.equal(result.solBalance, 285.854883547)
  assert.equal(result.usdcBalance, 31677.107988)
  assert.deepEqual(result.uncollectedFees, {
    status: 'unavailable',
    reason: 'The lower and upper tick array data is missing.',
  })
})

test('reports data freshness as of capture, with 60 seconds counted as stale', () => {
  const inputs = workedInputs()
  assert.equal(buildReport(inputs).source.freshnessAtCapture, 'fresh')
  inputs.fetchedAt = new Date((inputs.blockTime + 60) * 1000).toISOString()
  const { source } = buildReport(inputs)
  assert.equal(source.freshnessAtCapture, 'stale')
  assert.equal(source.lagSeconds, 60)
  assert.equal(source.blockTime, inputs.blockTime)
  assert.equal(source.fetchedAt, inputs.fetchedAt)
})

test('rejects malformed position and pool data with named errors', () => {
  const cases = [
    ['INVALID_OWNER', ({ position }) => { position.owner = position.address }],
    ['INVALID_ACCOUNT_DATA', ({ position }) => { position.data = '!!' }],
    ['INVALID_ACCOUNT_LENGTH', ({ position }) => { position.data = 'YQ==' }],
    ['INVALID_DISCRIMINATOR', ({ position }) => changeByte(position, 0)],
    ['WHIRLPOOL_MISMATCH', ({ position }) => changeByte(position, 8)],
    ['UNSUPPORTED_PAIR', ({ whirlpool }) => changeByte(whirlpool, 101)],
    ['UNSUPPORTED_PAIR', ({ whirlpool }) => changeByte(whirlpool, 181)],
  ]
  for (const [code, change] of cases) {
    const inputs = workedInputs()
    change(inputs.accounts)
    assert.throws(() => buildReport(inputs), { name: 'RecordedInputsError', code })
  }
})

function changeByte(account, index) {
  const data = Buffer.from(account.data, 'base64')
  data[index] ^= 0xff
  account.data = data.toString('base64')
}

test('a malformed lower tick array leaves independent LP figures available and names the unavailable fees', async () => {
  const { default: recorded } = await import('../fixtures/recorded-example.json', { with: { type: 'json' } })
  const inputs = structuredClone(recorded)
  inputs.accounts.tickArrayLower.data = 'YQ=='
  const { startingPoint } = buildReport(inputs)
  assert.equal(startingPoint.solBalance, 34.775588782)
  assert.equal(startingPoint.usdcBalance, 1291.672569)
  assert.deepEqual(startingPoint.uncollectedFees, {
    status: 'unavailable',
    reason: 'Lower tick array account has the wrong discriminator.',
  })
})
