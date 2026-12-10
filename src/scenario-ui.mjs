import { amount, number } from './display.mjs'
import { renderHedgeDetails, formatUsdc } from './hedge-ui.mjs'

const byId = (id) => document.getElementById(id)
const fields = {
  INVALID_DECLINE: 'scenario-decline',
  INVALID_HORIZON: 'scenario-horizon',
  INVALID_LOSS_BUDGET: 'scenario-budget',
  INVALID_COLLATERAL_CAP: 'scenario-cap',
  INVALID_HEDGE_SIZE: 'scenario-hedge-size',
}

export function openScenarioCalculator(recording, report, buildReport) {
  const form = byId('scenario-inputs')
  const inputs = Object.values(fields).map(byId)
  const errorMessage = byId('scenario-error')
  let enteredParameters = report.parameters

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
  byId('scenario-calculator').hidden = false

  form.onsubmit = (event) => event.preventDefault()
  form.oninput = () => {
    for (const input of inputs) {
      input.removeAttribute('aria-invalid')
      input.removeAttribute('aria-errormessage')
    }
    enteredParameters = {
      ...enteredParameters,
      ...Object.fromEntries(inputs.map((input) => [input.name, input.valueAsNumber])),
    }
    try {
      const updated = buildReport(recording, enteredParameters)
      errorMessage.hidden = true
      renderScenarios(updated)
    } catch (error) {
      const input = fields[error.code] && byId(fields[error.code])
      if (input) {
        input.setAttribute('aria-invalid', 'true')
        input.setAttribute('aria-errormessage', errorMessage.id)
      }
      errorMessage.textContent = input ? error.message : 'The scenarios could not be calculated.'
      errorMessage.hidden = false
      byId('scenario-results').hidden = true
      byId('hedge-details').hidden = true
      byId('scenario-horizon-summary').textContent = ''
    }
  }
}

function renderScenarios({ parameters, unhedged, hedged }) {
  const { horizonDays } = parameters
  byId('scenario-horizon-summary').textContent =
    `After ${horizonDays} ${horizonDays === 1 ? 'day' : 'days'} · Assumes zero future LP fee income.`
  const verdict = byId('budget-verdict')
  verdict.textContent = unhedged.meetsLossBudget
    ? 'The LP position alone meets the loss budget.'
    : 'The LP position alone exceeds the loss budget.'
  verdict.dataset.met = unhedged.meetsLossBudget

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
