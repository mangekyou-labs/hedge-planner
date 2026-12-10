import { amount, number } from './display.mjs'
import { openReplay } from './replay-ui.mjs'
import { renderHedgeDetails, formatUsdc } from './hedge-ui.mjs'

const byId = (id) => document.getElementById(id)
const put = (id, value) => { byId(id).textContent = value }
const fields = {
  INVALID_DECLINE: 'scenario-decline',
  INVALID_HORIZON: 'scenario-horizon',
  INVALID_LOSS_BUDGET: 'scenario-budget',
  INVALID_COLLATERAL_CAP: 'scenario-cap',
}

let replayView

export function openScenarioCalculator(recording, report, buildReport, sourceKind, onParametersChange) {
  replayView?.close()
  const form = byId('scenario-inputs')
  const inputs = Object.values(fields).map(byId)
  const errorMessage = byId('scenario-error')
  let enteredParameters = report.parameters
  replayView = openReplay(recording, sourceKind, buildReport, (window) => {
    enteredParameters = { ...enteredParameters, replayWindow: window }
    recalculate()
  })

  for (const input of inputs) {
    input.value = enteredParameters[input.name] ?? 0
    input.removeAttribute('aria-invalid')
    input.removeAttribute('aria-errormessage')
  }
  errorMessage.hidden = true

  for (const [side, { price, solBalance, usdcBalance }] of Object.entries(report.unhedged.rangeBoundaries)) {
    byId(`${side}-bound-balances`).textContent =
      `${amount(solBalance, price, 'SOL', 9)} · ${amount(usdcBalance, 1, 'USDC', 6)}`
  }
  renderScenarios(report)
  replayView.render(report)
  onParametersChange(report.parameters)
  byId('scenario-calculator').hidden = false

  form.onsubmit = (event) => event.preventDefault()
  form.oninput = recalculate

  function recalculate() {
    for (const input of inputs) {
      input.removeAttribute('aria-invalid')
      input.removeAttribute('aria-errormessage')
    }
    enteredParameters = {
      ...enteredParameters,
      ...Object.fromEntries(inputs.map((input) => {
        const value = input.valueAsNumber
        return [input.name, value === 0 ? 0 : value]
      })),
    }
    try {
      const updated = buildReport(recording, enteredParameters)
      errorMessage.hidden = true
      renderScenarios(updated)
      replayView.render(updated)
      onParametersChange(updated.parameters)
    } catch (error) {
      const input = fields[error.code] && byId(fields[error.code])
      if (input) {
        input.setAttribute('aria-invalid', 'true')
        input.setAttribute('aria-errormessage', errorMessage.id)
      }
      errorMessage.textContent = input ? error.message : 'The scenarios could not be calculated.'
      errorMessage.hidden = false
      byId('sizing-result').hidden = true
      byId('scenario-results').hidden = true
      byId('hedge-details').hidden = true
      replayView.render(null)
      onParametersChange(null)
      byId('scenario-horizon-summary').textContent = ''
    }
  }
}

function renderScenarios({ parameters, unhedged, hedged, sizing }) {
  const { horizonDays } = parameters
  byId('scenario-horizon-summary').textContent =
    `After ${horizonDays} ${horizonDays === 1 ? 'day' : 'days'} · Assumes zero future LP fee income.`
  renderSizing(sizing, parameters.lossBudgetUsdc)

  byId('scenario-grid').replaceChildren(...Object.entries(unhedged.scenarios).map(([scenario, outcome]) => {
    const row = document.createElement('tr')
    const title = document.createElement('th')
    title.scope = 'row'
    const move = number(outcome.movePercent, { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
    title.textContent = scenario[0].toUpperCase() + scenario.slice(1)
    const moveLabel = document.createElement('small')
    moveLabel.textContent = `${move}% SOL`
    title.append(moveLabel)

    const alone = document.createElement('td')
    setLoss(alone, outcome.endpointLossUsdc)
    const mark = document.createElement('small')
    mark.textContent = `SOL at ${formatUsdc(outcome.price)}`
    const value = document.createElement('small')
    value.textContent = `LP value ${formatUsdc(outcome.valueUsdc)}`
    alone.append(mark, value)

    const withHedge = document.createElement('td')
    const combined = hedged.scenarios?.[scenario]
    if (hedged.sizeUsd === 0) {
      withHedge.textContent = 'No hedge'
    } else if (!combined) {
      withHedge.textContent = 'Unavailable'
    } else if (hedged.plan.violations.length) {
      withHedge.textContent = 'Entry outside limits'
    } else if (combined.breach) {
      withHedge.textContent = 'Maintenance breached'
      const hedgeMark = document.createElement('small')
      hedgeMark.textContent = `Hedge mark ${formatUsdc(combined.hedgeMarkPrice)}`
      withHedge.append(hedgeMark)
    } else {
      setLoss(withHedge, combined.endpointLossUsdc)
      const hedgePnl = document.createElement('small')
      hedgePnl.textContent = `Hedge trading P&L ${formatUsdc(combined.hedgePnlUsdc)}`
      withHedge.append(hedgePnl)
    }
    row.append(title, alone, withHedge)
    return row
  }))
  byId('scenario-results').hidden = false
  renderHedgeDetails(hedged, parameters.collateralCapUsdc)
}

function setLoss(cell, loss) {
  const value = document.createElement('span')
  value.className = 'scenario-loss'
  value.textContent = formatUsdc(loss)
  const label = document.createElement('small')
  label.textContent = 'Endpoint loss'
  cell.append(value, label)
}

const constraintLabels = {
  'minimum-collateral': 'Entry minimum requires 10 USDC in collateral after opening fees.',
  'maximum-leverage': 'The collateral cap would put some budget-meeting hedges above 250× leverage.',
  'upside-survival': 'Upside survival excludes hedges that could meet the decline loss budget.',
  'collateral-cap': 'A higher collateral cap could improve protection.',
  'minimum-leverage': 'The 1.1× minimum leverage limits how much collateral can back a hedge.',
  'exposure-ceiling': 'The hedge size is capped at the LP position’s current SOL exposure.',
  'loss-budget': 'The modeled hedge costs and endpoint gains leave the loss budget out of reach.',
}

function renderSizing(sizing, budget) {
  const content = byId('sizing-result')
  content.hidden = false
  content.dataset.status = sizing.status
  const unavailable = sizing.status === 'unavailable'
  const feasible = sizing.status === 'feasible'
  const zero = sizing.sizeUsd === 0
  const verdict = unavailable ? 'Sizing unavailable'
    : feasible ? (zero ? 'No hedge needed' : 'Smallest feasible hedge')
      : (zero ? 'Loss budget unattainable' : 'Best surviving hedge')
  put('sizing-verdict', verdict)
  put('sizing-size', unavailable ? '' : `${number(sizing.sizeUsd)} USD`)
  put('sizing-loss', formatUsdc(sizing.endpointLossUsdc))
  put('sizing-budget', formatUsdc(budget))
  put('sizing-gap', formatUsdc(sizing.gapUsdc))
  byId('sizing-gap-metric').hidden = unavailable || feasible
  const bestWithCollateral = sizing.sufficientCollateralLossUsdc
  let explanation = sizing.reason ?? ''
  if (feasible) {
    explanation = zero ? 'The LP position alone meets the decline loss budget.'
      : 'Meets the decline loss budget and survives the matching SOL rally at the horizon.'
  } else if (Number.isFinite(bestWithCollateral)) {
    explanation = `Even with sufficient collateral, the best modeled loss within the SOL exposure ceiling is ${formatUsdc(bestWithCollateral)}. Raising the cap alone cannot meet the budget.`
  }
  put('sizing-explanation', explanation)
  byId('sizing-constraints').replaceChildren(...(sizing.constraints ?? []).map((code) => {
    const item = document.createElement('li')
    item.textContent = constraintLabels[code]
    return item
  }))
}
