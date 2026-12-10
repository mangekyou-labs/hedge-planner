import { amount, number, stable } from './display.mjs'

const byId = (id) => document.getElementById(id)
const fields = {
  INVALID_DECLINE: 'scenario-decline',
  INVALID_HORIZON: 'scenario-horizon',
  INVALID_LOSS_BUDGET: 'scenario-budget',
  INVALID_COLLATERAL_CAP: 'scenario-cap',
}

export function openScenarioCalculator(recording, report, buildReport) {
  const form = byId('scenario-inputs')
  const inputs = Object.values(fields).map(byId)
  const errorMessage = byId('scenario-error')
  let enteredParameters = report.parameters

  for (const input of inputs) {
    input.value = enteredParameters[input.name]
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
      byId('scenario-horizon-summary').textContent = ''
    }
  }
}

function renderScenarios({ parameters, unhedged }) {
  const { horizonDays } = parameters
  byId('scenario-horizon-summary').textContent =
    `After ${horizonDays} ${horizonDays === 1 ? 'day' : 'days'} · Assumes zero future LP fee income.`
  const verdict = byId('budget-verdict')
  verdict.textContent = unhedged.meetsLossBudget
    ? 'The LP position alone meets the loss budget.'
    : 'The LP position alone exceeds the loss budget.'
  verdict.dataset.met = unhedged.meetsLossBudget

  byId('scenario-grid').replaceChildren(...Object.entries(unhedged.scenarios).map(([scenario, outcome]) => {
    const card = document.createElement('div')
    const title = document.createElement('h3')
    const move = number(outcome.movePercent, { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
    title.textContent = `${scenario[0].toUpperCase()}${scenario.slice(1)} · ${move}%`
    const metrics = document.createElement('dl')
    const loss = `${outcome.endpointLossUsdc < 0 ? '−' : ''}${stable(Math.abs(outcome.endpointLossUsdc))} USDC`
    for (const [label, value] of [
      ['Endpoint loss', loss],
      ['SOL price', `${stable(outcome.price)} USDC`],
      ['LP position value', `${stable(outcome.valueUsdc)} USDC`],
    ]) {
      const term = document.createElement('dt')
      term.textContent = label
      const definition = document.createElement('dd')
      definition.textContent = value
      metrics.append(term, definition)
    }
    card.append(title, metrics)
    return card
  }))
  byId('scenario-results').hidden = false
}
