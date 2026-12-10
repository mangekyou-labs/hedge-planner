import assert from 'node:assert/strict'
import test from 'node:test'
import recorded from '../fixtures/recorded-example.json' with { type: 'json' }
import { buildReport } from '../src/report.mjs'

test('selects the smallest hedge that keeps the recorded decline within the loss budget', () => {
  const { sizing, hedged } = buildReport(recorded)
  // The LP alone loses 247.7645 USDC. A 10% short earns 0.1 per
  // dollar before 14 bps of round-trip fees and 0.000863323 of carry.
  // (247.764517874 − 117.88) / (0.1 − 0.0014 − 0.000863323)
  // = 1328.922 USD, so 1328 and all smaller sizes miss the budget.
  assert.equal(sizing.status, 'feasible')
  assert.equal(sizing.sizeUsd, 1329)
  assert.equal(sizing.gapUsdc, 0)
  assert.equal(hedged.sizeUsd, 1329)
  assert.equal(hedged.scenarios.upside.breach, false)
  assert.deepEqual(hedged.plan.violations, [])
})

test('chooses zero when the LP position is already within budget, even without Jupiter accounts', () => {
  const inputs = structuredClone(recorded)
  delete inputs.accounts.solCustody
  delete inputs.accounts.usdcCustody
  const { sizing, hedged } = buildReport(inputs, { lossBudgetUsdc: 250 })
  assert.equal(sizing.status, 'feasible')
  assert.equal(hedged.sizeUsd, 0)
  assert.equal(sizing.endpointLossUsdc, 247.76451787377255)
  assert.equal(sizing.gapUsdc, 0)
})

test('selects the first whole-dollar size that clears the 10 USDC post-fee minimum', () => {
  const parameters = { lossBudgetUsdc: 247, collateralCapUsdc: 100 }
  const { sizing, hedged } = buildReport(recorded, parameters)
  assert.equal(sizing.sizeUsd, 12)
  // An $11 hedge can post a maximum of $10 gross at 1.1x and pays
  // 7 bps to open. The $12 hedge can post $12 / 1.1 and pays $0.0084.
  assert.ok(Math.abs(hedged.plan.collateralUsdc - 10.90069090909091) < 1e-9)
  assert.ok(hedged.plan.leverage >= 1.1)
  assert.ok(hedged.plan.depositUsdc < parameters.collateralCapUsdc)
})

test('names the entry constraint and unhedged gap when the cap only funds the 10 USDC gross minimum', () => {
  const { sizing } = buildReport(recorded, { collateralCapUsdc: 10 })
  assert.equal(sizing.status, 'unattainable')
  assert.equal(sizing.sizeUsd, 0)
  assert.equal(sizing.endpointLossUsdc, 247.76451787377255)
  assert.ok(Math.abs(sizing.gapUsdc - 129.88451787377255) < 1e-9)
  assert.ok(sizing.constraints.includes('minimum-collateral'))
})

test('rejects a budget-meeting hedge on upside survival and reports the best surviving loss', () => {
  const { sizing, hedged } = buildReport(recorded, { collateralCapUsdc: 100 })
  assert.equal(sizing.status, 'unattainable')
  // Upside consumes 10%, plus 7 + 7 bps of fees, 20 bps of
  // maintenance, and 8.63323 bps of borrow. Only sizes below $959.113 survive.
  assert.equal(sizing.sizeUsd, 959)
  assert.ok(Math.abs(sizing.endpointLossUsdc - 154.03504415265982) < 1e-9)
  assert.ok(Math.abs(sizing.gapUsdc - 36.15504415265982) < 1e-9)
  assert.equal(hedged.scenarios.upside.breach, false)
  assert.deepEqual(sizing.constraints, ['upside-survival', 'collateral-cap'])
  assert.equal(sizing.sufficientCollateralLossUsdc, null)
})

test('names the exposure ceiling even when collateral is also binding', () => {
  const { sizing } = buildReport(recorded, { collateralCapUsdc: 100, lossBudgetUsdc: 0 })
  assert.equal(sizing.sizeUsd, 959)
  assert.ok(sizing.constraints.includes('collateral-cap'))
  assert.ok(sizing.constraints.includes('exposure-ceiling'))
  // Max $2,076 whole-dollar hedge at 14 bps fees and the recorded rate.
  assert.ok(Math.abs(sizing.sufficientCollateralLossUsdc - 44.86317538569256) < 1e-9)
  assert.equal(sizing.gapUsdc, sizing.endpointLossUsdc)
})

test('stays at zero when the current SOL exposure is below the first hedge size', () => {
  const inputs = structuredClone(recorded)
  const bytes = Buffer.from(inputs.accounts.position.data, 'base64')
  bytes.writeBigUInt64LE(bytes.readBigUInt64LE(72) / 250n, 72)
  inputs.accounts.position.data = bytes.toString('base64')
  const { sizing } = buildReport(inputs, { lossBudgetUsdc: 0 })
  assert.equal(sizing.status, 'unattainable')
  assert.equal(sizing.sizeUsd, 0)
  assert.deepEqual(sizing.constraints, ['exposure-ceiling'])
  assert.equal(sizing.endpointLossUsdc, sizing.sufficientCollateralLossUsdc)
})

test('finds a hedge just before a fee step even when the exposure endpoint misses the budget', () => {
  const inputs = structuredClone(recorded)
  const bytes = Buffer.from(inputs.accounts.solCustody.data, 'base64')
  bytes.writeBigUInt64LE(10000000000000n, 151)
  inputs.accounts.solCustody.data = bytes.toString('base64')
  const parameters = { declinePercent: 0.2, horizonDays: 1, collateralCapUsdc: 500 }
  const lossBudgetUsdc = 3.7
  const { sizing } = buildReport(inputs, { ...parameters, lossBudgetUsdc })
  // Below $1,001, net protection per dollar is 0.002 less 14 bps in
  // fees and 0.000123332 in carry. After $2,000, the fee is 18 bps and even $2,076 misses the budget.
  assert.equal(sizing.status, 'feasible')
  assert.equal(sizing.sizeUsd, 982)
})

function setAccountValues(inputs, name, values) {
  const bytes = Buffer.from(inputs.accounts[name].data, 'base64')
  for (const [offset, value] of values) bytes.writeBigUInt64LE(value, offset)
  inputs.accounts[name].data = bytes.toString('base64')
}

test('applies the 250× maximum independently of minimum collateral and upside survival', () => {
  const inputs = structuredClone(recorded)
  const position = Buffer.from(inputs.accounts.position.data, 'base64')
  setAccountValues(inputs, 'position', [[72, 2n * position.readBigUInt64LE(72)]])
  setAccountValues(inputs, 'solCustody', [[151, 0n], [296, 0n], [304, 0n]])
  setAccountValues(inputs, 'usdcCustody', [[352, 0n], [360, 0n], [368, 0n]])
  const { sizing, hedged } = buildReport(inputs, { declinePercent: 0.1, collateralCapUsdc: 12, lossBudgetUsdc: 1 })
  // With no fees or borrow and only a 0.1% rally, $12 can back $4,000
  // up to maintenance but the 250× entry limit allows exactly $3,000.
  assert.equal(sizing.status, 'unattainable')
  assert.equal(sizing.sizeUsd, 3000)
  assert.equal(hedged.plan.leverage, 250)
  assert.equal(hedged.plan.collateralUsdc, 12)
  assert.equal(hedged.scenarios.upside.breach, false)
  assert.deepEqual(sizing.constraints, ['maximum-leverage', 'collateral-cap'])
})

test('names the 1.1× limit when a rally cannot be survived even with sufficient collateral', () => {
  const { sizing } = buildReport(recorded, { declinePercent: 99, lossBudgetUsdc: 2800, collateralCapUsdc: 10000 })
  // A 99% rally uses 0.99 USDC per dollar of hedge. The 1.1× rule
  // permits at most 0.9091 USDC per dollar, even before fees.
  assert.equal(sizing.status, 'unattainable')
  assert.equal(sizing.sizeUsd, 0)
  assert.deepEqual(sizing.constraints, ['upside-survival', 'minimum-leverage'])
  assert.equal(sizing.endpointLossUsdc, sizing.sufficientCollateralLossUsdc)
})

test('withholds dependent sizing when the recorded borrow inputs are unavailable', () => {
  const inputs = structuredClone(recorded)
  delete inputs.accounts.usdcCustody
  const { sizing, unhedged } = buildReport(inputs)
  assert.equal(sizing.status, 'unavailable')
  assert.match(sizing.reason, /USDC custody account is missing/)
  assert.equal(unhedged.scenarios.decline.endpointLossUsdc, 247.76451787377255)
})

test('reports the entry minimum, unhedged loss and gap when the cap is below 10 USDC and borrow is unavailable', () => {
  const inputs = structuredClone(recorded)
  delete inputs.accounts.usdcCustody
  const { sizing, hedged, unhedged } = buildReport(inputs, { collateralCapUsdc: 9 })
  assert.equal(sizing.status, 'unattainable')
  assert.deepEqual(sizing.constraints, ['minimum-collateral'])
  assert.equal(hedged.sizeUsd, 0)
  assert.equal(sizing.endpointLossUsdc, unhedged.scenarios.decline.endpointLossUsdc)
  assert.ok(Math.abs(sizing.gapUsdc - 129.88451787377255) < 1e-9)
  assert.match(sizing.reason, /USDC custody account is missing/)
})
