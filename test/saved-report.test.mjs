import assert from 'node:assert/strict'
import test from 'node:test'
import recording from '../fixtures/recorded-example.json' with { type: 'json' }
import { buildReport } from '../src/report.mjs'
import { readSavedReport, writeSavedReport } from '../src/saved-report.mjs'

const parameters = {
  declinePercent: 8.25,
  horizonDays: 3,
  lossBudgetUsdc: 83.25,
  collateralCapUsdc: 250,
  replayWindow: 'latest',
}

test('a saved recorded example reproduces the entire report with the chosen inputs', () => {
  const original = buildReport(recording, parameters)
  const saved = readSavedReport(writeSavedReport(recording, original.parameters, 'recorded'))
  const reopened = buildReport(saved.recording, saved.parameters)

  assert.deepEqual(reopened, original)
  assert.equal(saved.captureKind, 'recorded')
  assert.equal(reopened.replay.coverage.traded, 4320)
  assert.equal(reopened.replay.source, 'GeckoTerminal (by CoinGecko)')
  assert.equal(reopened.replay.status, 'available')
})

test('reopening preserves a fresh oracle and the reason for a stale fallback', () => {
  for (const [age, expectedSource] of [[1, 'edge-oracle'], [31, 'whirlpool-fallback']]) {
    const captured = structuredClone(recording)
    const oracle = Buffer.from(captured.accounts.edgeOracle.data, 'base64')
    oracle.writeBigInt64LE(BigInt(captured.blockTime - age), 177)
    captured.accounts.edgeOracle.data = oracle.toString('base64')
    const original = buildReport(captured, parameters)
    const saved = readSavedReport(writeSavedReport(captured, original.parameters, 'live'))
    const reopened = buildReport(saved.recording, saved.parameters)

    assert.deepEqual(reopened, original)
    assert.equal(reopened.hedged.entry.source, expectedSource)
    if (age === 31) {
      assert.equal(reopened.hedged.entry.fallbackCode, 'stale')
      assert.equal(reopened.hedged.entry.fallbackReason, 'The Edge oracle was more than 30 seconds old at capture.')
    } else {
      assert.equal(reopened.hedged.entry.ageSeconds, 1)
    }
  }
})

test('rejects invalid saved JSON and invalid calculator, candle or encoded position data', () => {
  assert.throws(() => readSavedReport('{'), /JSON format/)
  assert.throws(() => readSavedReport('{}'), /supported LP Hedge Planner/)

  const original = writeSavedReport(recording, parameters, 'recorded')
  const invalidParameters = JSON.parse(original)
  invalidParameters.parameters.replayWindow = 'unknown'
  assert.throws(() => readSavedReport(JSON.stringify(invalidParameters)), /invalid calculator inputs/)

  const invalidCandles = JSON.parse(original)
  invalidCandles.recording.candles[0].candles[1] = ['not a candle']
  assert.throws(() => readSavedReport(JSON.stringify(invalidCandles)), /invalid candle data/)

  const invalidAccount = JSON.parse(original)
  invalidAccount.recording.accounts.position.data = 'broken'
  const saved = readSavedReport(JSON.stringify(invalidAccount))
  assert.throws(() => buildReport(saved.recording, saved.parameters), /Position account data must be valid base64/)
})

test('reopening reproduces a historical price failure for its selected horizon and window', () => {
  const captured = { ...recording, replayFailure: {
    window: 'latest', horizonDays: 8, reason: 'CoinGecko’s request limit was reached. Try again later.',
  } }
  const selected = { ...parameters, horizonDays: 8 }
  const original = buildReport(captured, selected)
  assert.equal(original.replay.status, 'unavailable')
  assert.equal(original.replay.reason, captured.replayFailure.reason)
  const saved = readSavedReport(writeSavedReport(captured, selected, 'live'))
  assert.deepEqual(buildReport(saved.recording, saved.parameters), original)

  const otherWindow = buildReport(saved.recording, { ...selected, replayWindow: 'rally' }).replay
  assert.match(otherWindow.reason, /No recorded candle window/)
  assert.equal(buildReport(saved.recording, parameters).replay.status, 'available')

  captured.replayFailure.reason = 'x'.repeat(1025)
  assert.throws(() => readSavedReport(writeSavedReport(captured, selected, 'live')), /invalid replay failure/)
})
