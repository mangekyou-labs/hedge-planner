// Session A throwaway. Run with node, with no credentials or installed packages.
import { readFileSync, writeFileSync } from 'node:fs'
import { balances, hedge, outcome, position, presets, replay, requiredDeposit, sizing } from './model.mjs'

const raw = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
const fixture = (file) => JSON.parse(raw('fixtures/' + file + '.json'))
const decoded = fixture('decoded')
const { price } = decoded.oracle
const sol = decoded.sol
const venue = {
  openBps: sol.openBps, closeBps: sol.closeBps, scalar: sol.scalar, maxLev: sol.maxLev,
  apr: decoded.before.apr, feeCap: sol.feeCap, exponent: sol.exponent, factor: sol.factor,
  threshold: sol.thresholdRaw / 1e6,
  imbalance: sol.impactSlots.reduce((sum, amount) => sum + amount, 0) / 1e6,
}
const rows = fixture('orca-7d')
const parameters = { decline: 0.10, days: 7 }
const experiments = []
for (const value of [500, 2_000, 5_000]) {
  for (const width of [0.02, 0.10, 0.25]) {
    const lp = position(price, value, width)
    for (const budgetRate of [0, 0.03, 0.05, 0.08, 0.10]) {
      for (const capRate of [0.01, 0.025, 0.05, 0.10, 0.20]) {
        const inputs = { ...parameters, budget: value * budgetRate, cap: value * capRate }
        const marked = sizing(lp, venue, inputs)
        const literal = sizing(lp, venue, inputs, false)
        experiments.push({ value, width, budgetRate, capRate, marked, literal })
      }
    }
  }
}
const statistics = (selection, field) => Object.fromEntries(['zero', 'feasible', 'budget', 'upside']
  .map((status) => [status, selection.filter((x) => x[field].status === status).length]))
const contributions = [0.02, 0.10, 0.25].map((width) => {
  const lp = position(price, 2_000, width)
  const report = sizing(lp, venue, { ...parameters, budget: 70, cap: 100 })
  return { width, startingBalances: balances(lp, price), report, scenarios: [-0.10, 0, 0.10]
    .map((move) => outcome(lp, report.plan, venue, move, parameters.days)) }
})
const replayLp = position(price, 2000, 0.10)
const replayPlans = [25, 40, 50, 52.90, 68, 100, 250, 1000].map((cap) => {
  const plan = hedge(650, cap, venue)
  const { series, ...high } = replay(replayLp, venue, plan, rows)
  const { series: closeSeries, ...close } = replay(replayLp, venue, plan, rows, 60, false)
  return { cap, plan, surviveUpside: !outcome(replayLp, plan, venue, 0.10, 7).breach, high, close }
})
const summary = {
  venue,
  totals: { marked: statistics(experiments, 'marked'), literal: statistics(experiments, 'literal') },
  byCapRate: [0.01, 0.025, 0.05, 0.10, 0.20].map((rate) => ({
    rate, ...statistics(experiments.filter((x) => x.capRate === rate), 'marked'),
  })),
  byValue: [500, 2_000, 5_000].map((value) => ({
    value, ...statistics(experiments.filter((x) => x.value === value), 'marked'),
  })),
  minimumRetailSizeAfterOpenFee: [11, 12].map((size) => hedge(size, 100, venue)),
  declineWithTightCap: contributions,
  minimumDepositPerUnitFor10Pct7Days: requiredDeposit(hedge(100, 100, venue), venue, 0.10, 7) / 100,
  replay: replayPlans,
  presetsInRecordedWeekOnly: presets(rows, 60, 7),
}
if (process.argv.includes('--build')) {
  const model = raw('model.mjs').replace(/^export /gm, '')
  const template = raw('template.html')
  const html = template.replace('/* INLINE_FIXTURE */', () => 'const fixture = ' + JSON.stringify({ venue, price, rows }))
    .replace('/* INLINE_MODEL */', () => model)
  writeFileSync(new URL('report.html', import.meta.url), html)
  writeFileSync(new URL('results.json', import.meta.url), JSON.stringify(summary, null, 2) + '\n')
}
console.log(JSON.stringify(summary, null, 2))
