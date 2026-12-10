const byId = (id) => document.getElementById(id)
const put = (id, value) => { byId(id).textContent = value }
const button = byId('open-example')

const rangeLabels = { below: 'Below range', 'in-range': 'In range', above: 'Above range' }
const accountLabels = {
  position: 'Orca Position', whirlpool: 'Orca Whirlpool',
  tickArrayLower: 'Lower tick array', tickArrayUpper: 'Upper tick array',
  jlpPool: 'Jupiter JLP pool', solCustody: 'Jupiter SOL custody',
  usdcCustody: 'Jupiter USDC custody', edgeOracle: 'Edge SOL oracle',
}
const number = (value, options) => new Intl.NumberFormat('en-US', options).format(value)
const stable = (value) => value > 0 && value < 0.01
  ? '<0.01'
  : number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const amount = (value, price, label, maxDigits) => {
  const decimals = Math.max(0, Math.min(maxDigits, Math.ceil(Math.log10(price / 0.0001))))
  const display = value > 0 && value < 10 ** -decimals
    ? `<${number(10 ** -decimals, { maximumFractionDigits: decimals })}`
    : number(value, { maximumFractionDigits: decimals })
  return `${display} ${label}`
}
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })
const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' })

button.addEventListener('click', async () => {
  if (!byId('starting-point').hidden) {
    byId('starting-title').focus()
    return
  }
  button.disabled = true
  put('example-status', 'Opening recorded example…')
  try {
    const [{ buildReport }, { default: recording }] = await Promise.all([
      import('./report.mjs'),
      import('../fixtures/recorded-example.json', { with: { type: 'json' } }),
    ])
    renderReport(buildReport(recording))
    put('example-status', '')
    byId('starting-point').hidden = false
    byId('starting-title').focus()
  } catch (error) {
    put('example-status', error?.name === 'RecordedInputsError'
      ? error.message
      : 'The recorded example could not be opened. Try again.')
  } finally {
    button.disabled = false
  }
})

function renderReport({ startingPoint, source }) {
  const {
    lowerPrice, upperPrice, currentPrice, rangeStatus, solBalance,
    usdcBalance, valueUsdc, solExposure, solExposureUsdc, uncollectedFees,
  } = startingPoint
  put('range-status', rangeLabels[rangeStatus])
  byId('range-status').dataset.status = rangeStatus
  put('position-value', stable(valueUsdc))
  put('current-price', stable(currentPrice))
  put('lower-price', stable(lowerPrice))
  put('upper-price', stable(upperPrice))
  const position = (currentPrice - lowerPrice) / (upperPrice - lowerPrice)
  byId('price-marker').style.left = `${Math.min(100, Math.max(0, 100 * position))}%`
  put('sol-balance', amount(solBalance, currentPrice, 'SOL', 9))
  put('usdc-balance', amount(usdcBalance, 1, 'USDC', 6))
  put('sol-exposure', amount(solExposure, currentPrice, 'SOL', 9))
  put('sol-exposure-value', `${stable(solExposureUsdc)} USDC`)
  put('fees', uncollectedFees.status === 'available'
    ? `${amount(uncollectedFees.sol, currentPrice, 'SOL', 9)} + ${amount(uncollectedFees.usdc, 1, 'USDC', 6)}`
    : `Unavailable. ${uncollectedFees.reason}`)

  put('capture-summary', `Slot ${number(source.slot)} · Recorded ${date.format(new Date(source.fetchedAt))}`)
  put('slot', number(source.slot))
  put('block-time', `${dateTime.format(source.blockTime * 1000)} UTC`)
  put('fetched-at', `${dateTime.format(new Date(source.fetchedAt))} UTC`)
  const quality = source.freshnessAtCapture === 'fresh' ? 'Fresh' : 'Stale'
  put('capture-freshness', `${quality} · ${number(source.lagSeconds, { maximumFractionDigits: 2 })} s from block time`)
  byId('account-links').replaceChildren(...Object.entries(source.accounts)
    .filter(([key]) => key in accountLabels)
    .map(([key, address]) => {
      const item = document.createElement('li')
      const link = document.createElement('a')
      link.href = `https://explorer.solana.com/address/${encodeURIComponent(address)}`
      link.textContent = accountLabels[key]
      const code = document.createElement('code')
      code.textContent = address
      item.append(link, code)
      return item
    }))
}
