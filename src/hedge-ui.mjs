import { number, stable } from './display.mjs'

export function formatUsdc(value) {
  return Number.isFinite(value) ? `${value < 0 ? '−' : ''}${stable(Math.abs(value))} USDC` : '—'
}

const percent = (fraction, digits = 2) => number(fraction, {
  style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits,
})

function paragraph(content, className = '') {
  const node = document.createElement('p')
  node.className = className
  node.textContent = content
  return node
}

function metrics(items, className) {
  const list = document.createElement('dl')
  list.className = className
  for (const [label, value] of items) {
    const term = document.createElement('dt')
    term.textContent = label
    const description = document.createElement('dd')
    description.textContent = value
    const group = document.createElement('div')
    group.append(term, description)
    list.append(group)
  }
  return list
}

function feeTable(fees) {
  const table = document.createElement('table')
  table.className = 'hedge-fee-table'
  table.innerHTML = `<caption>Trading fees · USDC</caption>
    <thead><tr><th scope="col">Component</th><th scope="col">Opening</th><th scope="col">Future closing estimate</th></tr></thead>`
  const body = table.createTBody()
  for (const [label, key] of [
    ['Base fee', 'baseUsdc'], ['Linear impact', 'linearUsdc'], ['Additive impact', 'additiveUsdc'],
    ['Fee cap discount', 'capDiscountUsdc'], ['Total', 'totalUsdc'],
  ]) {
    const row = body.insertRow()
    const title = document.createElement('th')
    title.scope = 'row'
    title.textContent = label
    row.append(title)
    for (const action of [fees.open, fees.close]) {
      const value = action[key]
      row.insertCell().textContent = Number.isFinite(value)
        ? `${key === 'capDiscountUsdc' && value > 0 ? '−' : ''}${stable(value)}`
        : 'Unavailable'
    }
  }
  return table
}

const violationLabels = {
  'minimum-collateral': 'Collateral falls below 10 USDC after opening fees.',
  'maximum-leverage': 'The hedge exceeds 250× leverage.',
  'minimum-leverage': 'The hedge falls below 1.1× leverage.',
}

export function renderHedgeDetails(hedged, collateralCapUsdc) {
  const panel = document.getElementById('hedge-details')
  panel.hidden = hedged.sizeUsd === 0
  const { entry, plan, fees, borrow, liquidationPrice, borrowBreakEvenUsdc } = hedged
  const entryLabel = entry.source === 'edge-oracle'
    ? `Edge oracle · ${number(entry.ageSeconds)} s old at capture`
    : `Whirlpool fallback · ${entry.fallbackReason}`
  const zeroHedgeEntry = document.getElementById('zero-hedge-entry')
  zeroHedgeEntry.hidden = !panel.hidden
  if (panel.hidden) {
    zeroHedgeEntry.textContent = `Hedge price reference ${formatUsdc(entry.price)} · ${entryLabel}`
    return
  }
  document.getElementById('hedge-entry').textContent = `Entry ${formatUsdc(entry.price)} · ${entryLabel}`

  const content = document.getElementById('hedge-economics')
  content.replaceChildren()
  if (hedged.status === 'unavailable') {
    content.append(paragraph(hedged.reason, 'hedge-warning'))
  }
  if (plan) {
    content.append(metrics([
      ['Gross collateral deposit', formatUsdc(plan.depositUsdc)],
      ['Collateral after opening fees', formatUsdc(plan.collateralUsdc)],
      ['Leverage', plan.leverage === null ? '—' : `${number(plan.leverage, { maximumFractionDigits: 2 })}×`],
      ['Liquidation price at horizon', formatUsdc(liquidationPrice)],
    ], 'hedge-metrics'))
    content.append(paragraph('Jupiter interface limits · 1.1–250× leverage and at least 10 USDC collateral after opening fees.', 'secondary'))
    if (plan.maxDepositUsdc < collateralCapUsdc) {
      content.append(paragraph('The 1.1× minimum leverage limits the gross deposit below your collateral cap.', 'secondary'))
    }
    if (plan.violations.length) {
      content.append(paragraph(plan.violations.map((code) => violationLabels[code]).join(' '), 'hedge-warning'))
    }
    if (liquidationPrice !== undefined) {
      content.append(paragraph(
        `Maintenance ${formatUsdc(plan.maintenanceUsdc)} · Uses ${formatUsdc(fees.liquidationCloseUsdc)} in base and linear close fees.`,
        'secondary',
      ))
    }
  }
  if (fees.open) {
    const flow = Number.isFinite(fees.imbalanceUsdc)
      ? ` Recorded net impact flow ${formatUsdc(fees.imbalanceUsdc)}.`
      : ''
    content.append(feeTable(fees), paragraph(
      `Future closing fees use recorded venue conditions. Combined fee cap ${number(fees.maxFeeBps)} bps.${flow}`,
      'secondary',
    ))
  }

  if (borrow.status === 'available') {
    const headline = metrics([
      ['USDC borrow APR', percent(borrow.apr)],
      ['Hourly rate', percent(borrow.hourlyRate, 6)],
      ['Borrow over horizon', formatUsdc(borrow.horizonCarryUsdc)],
      ['Borrow break-even', formatUsdc(borrowBreakEvenUsdc)],
    ], 'hedge-metrics')
    const minimum = `Borrow estimates hold the recorded rate constant and omit Jupiter’s ${number(borrow.minimumInterestFeeBps)} bps minimum-interest fee (${number(borrow.minimumInterestGraceSeconds)} s grace period). Jupiter JLP hedges receive no funding.`
    content.append(headline, paragraph(minimum, 'secondary'))
    if (Number.isFinite(borrowBreakEvenUsdc)) {
      const note = borrowBreakEvenUsdc < 0
        ? 'The decline exceeds the loss budget before borrow.'
        : 'Borrow above the break-even amount exceeds the decline loss budget.'
      content.append(paragraph(note, 'secondary'))
    }
    const source = document.createElement('details')
    const summary = document.createElement('summary')
    summary.textContent = 'USDC custody rate inputs'
    source.append(summary, metrics([
      ['Utilization', percent(borrow.utilization)],
      ['Target utilization', percent(borrow.targetUtilization)],
      ['Minimum APR', percent(borrow.minApr)],
      ['Target APR', percent(borrow.targetApr)],
      ['Maximum APR', percent(borrow.maxApr)],
      ['assets.owned (raw)', number(BigInt(borrow.ownedRaw))],
      ['assets.locked (raw)', number(BigInt(borrow.lockedRaw))],
      ['debt (raw · scaled by 1e9)', number(BigInt(borrow.debtRaw))],
    ], 'hedge-metrics'))
    content.append(source)
  } else if (borrow.reason !== hedged.reason) {
    content.append(paragraph(borrow.reason, 'hedge-warning'))
  }
}
