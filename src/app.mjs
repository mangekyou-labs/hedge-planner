const byId = (id) => document.getElementById(id)
const put = (id, value) => { byId(id).textContent = value }
const exampleButton = byId('open-example')
const liveButton = byId('open-live')
const refreshButton = byId('refresh-position')
const form = byId('position-form')
const addressInput = byId('position-address')
let activeRecording
let activeSource
let downloadUrl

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

form.addEventListener('submit', (event) => {
  event.preventDefault()
  openPosition({ address: addressInput.value.trim(), action: liveButton })
})

exampleButton.addEventListener('click', () => {
  if (activeSource === 'recorded') {
    byId('starting-title').focus()
    return
  }
  openPosition({ action: exampleButton })
})

refreshButton.addEventListener('click', () => {
  openPosition({ address: activeRecording.accounts.position.address, action: refreshButton })
})

async function openPosition({ address, action }) {
  const sourceKind = address === undefined ? 'recorded' : 'live'
  const refresh = action === refreshButton
  const statusId = refresh ? 'refresh-status' : 'example-status'
  const initialLabel = action.textContent
  const busyLabel = refresh ? 'Refreshing…' : 'Opening…'
  const message = sourceKind === 'live' ? 'Reading Solana mainnet…' : 'Opening recorded example…'
  put('example-status', '')
  put('refresh-status', '')
  addressInput.removeAttribute('aria-invalid')
  put(statusId, message)
  put(action.id, busyLabel)
  for (const button of [exampleButton, liveButton, refreshButton]) button.disabled = true
  form.setAttribute('aria-busy', 'true')
  try {
    const [{ buildReport }, recording] = await Promise.all([
      import('./report.mjs'),
      sourceKind === 'live'
        ? loadLivePosition(address)
        : import('../fixtures/recorded-example.json', { with: { type: 'json' } }).then((module) => module.default),
    ])
    renderReport(buildReport(recording), recording, buildReport, sourceKind)
    put(statusId, '')
    byId('starting-point').hidden = false
    byId('starting-title').focus()
  } catch (error) {
    let message = sourceKind === 'live'
      ? 'Solana could not be reached. Try again or open the recorded example.'
      : 'The recorded example could not be opened. Try again.'
    if (['RecordedInputsError', 'PositionRequestError'].includes(error?.name)) message = error.message
    if (refresh) message += ' The current snapshot remains available below.'
    if (action === liveButton && error?.code && error.code !== 'POSITION_CHANGED') {
      addressInput.setAttribute('aria-invalid', 'true')
      addressInput.focus()
    }
    put(statusId, message)
  } finally {
    form.removeAttribute('aria-busy')
    put(action.id, initialLabel)
    for (const button of [exampleButton, liveButton, refreshButton]) button.disabled = false
  }
}

async function loadLivePosition(address) {
  const response = await fetch(`./api/position?${new URLSearchParams({ address })}`, {
    signal: AbortSignal.timeout(15_000),
  })
  const body = await response.json()
  if (response.ok) return body
  const error = new Error(typeof body.error === 'string' ? body.error : 'The live snapshot could not be opened.')
  error.name = 'PositionRequestError'
  error.code = body.code
  throw error
}

function renderReport(report, recording, buildReport, sourceKind) {
  const { startingPoint, source } = report
  activeRecording = recording
  activeSource = sourceKind
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = URL.createObjectURL(new Blob([JSON.stringify(recording)], { type: 'application/json' }))
  byId('download-snapshot').href = downloadUrl
  byId('stale-capture').hidden = source.freshnessAtCapture !== 'stale'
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

  const sourceLabel = sourceKind === 'live' ? 'Live snapshot' : 'Recorded example'
  put('capture-summary', `${sourceLabel} · Slot ${number(source.slot)} · ${date.format(new Date(source.fetchedAt))}`)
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
