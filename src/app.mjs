import { amount, number, stable } from './display.mjs'
import { openScenarioCalculator } from './scenario-ui.mjs'
import { buildReport } from './report.mjs'
import { MAX_SAVED_REPORT_BYTES, readSavedReport, writeSavedReport } from './saved-report.mjs'

const byId = (id) => document.getElementById(id)
const put = (id, value) => { byId(id).textContent = value }
const exampleButton = byId('open-example')
const liveButton = byId('open-live')
const refreshButton = byId('refresh-position')
const openFileButton = byId('open-saved-report')
const reportFile = byId('saved-report-file')
const saveButton = byId('save-report')
const form = byId('position-form')
const addressInput = byId('position-address')
let activeSession
let activeReport
let downloadUrl
const offlineCalculator = prepareOfflineCalculator()

const rangeLabels = { below: 'Below range', 'in-range': 'In range', above: 'Above range' }
const accountLabels = {
  position: 'Orca Position', whirlpool: 'Orca Whirlpool',
  tickArrayLower: 'Lower tick array', tickArrayUpper: 'Upper tick array',
  jlpPool: 'Jupiter JLP pool', solCustody: 'Jupiter SOL custody',
  usdcCustody: 'Jupiter USDC custody', edgeOracle: 'Edge SOL oracle',
}
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })
const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' })
const relativeTime = new Intl.RelativeTimeFormat('en-GB')

form.addEventListener('submit', (event) => {
  event.preventDefault()
  openPosition({ address: addressInput.value.trim(), action: liveButton })
})

exampleButton.addEventListener('click', () => {
  if (activeSession?.sourceKind === 'recorded') {
    byId('starting-title').focus()
    return
  }
  openPosition({ action: exampleButton })
})

byId('download-snapshot').addEventListener('click', (event) => {
  if (!activeSession) return
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = URL.createObjectURL(new Blob([JSON.stringify(activeSession.recording)], { type: 'application/json' }))
  event.currentTarget.href = downloadUrl
})

refreshButton.addEventListener('click', () => {
  openPosition({ address: activeSession.recording.accounts.position.address, action: refreshButton })
})

openFileButton.addEventListener('click', () => reportFile.click())
reportFile.addEventListener('change', () => {
  const [file] = reportFile.files
  reportFile.value = ''
  if (file) openSavedReport(file)
})

setOpening(false)

saveButton.addEventListener('click', async () => {
  if (!activeSession || !activeReport || activeReport.loading) return
  const session = activeSession
  const { recording, captureKind } = session
  const { parameters, failure } = activeReport
  const contents = writeSavedReport(failure ? { ...recording, replayFailure: failure } : recording, parameters, captureKind)
  put('save-status', 'Preparing download…')
  const cached = await offlineCalculator
  if (activeSession === session) {
    put('save-status', cached ? '' : 'Open the Calculator before going offline to reopen this file on this browser.')
  }
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `lp-hedge-report-${recording.slot}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})

async function prepareOfflineCalculator() {
  if (!navigator.serviceWorker) return false
  try {
    const registration = await navigator.serviceWorker.register(new URL('../sw.js', import.meta.url))
    if (registration.active) return true
    const worker = registration.installing ?? registration.waiting
    if (!worker) return false
    return await new Promise((resolve) => {
      const timeout = setTimeout(() => finish(false), 8000)
      function finish(available) {
        clearTimeout(timeout)
        worker.removeEventListener('statechange', check)
        resolve(available)
      }
      function check() {
        if (worker.state === 'activating' || worker.state === 'activated') finish(true)
        else if (worker.state === 'redundant') finish(false)
      }
      worker.addEventListener('statechange', check)
      check()
    })
  } catch {
    return false
  }
}

function setOpening(opening) {
  for (const button of [exampleButton, liveButton, refreshButton, openFileButton, reportFile]) {
    button.disabled = opening
  }
  if (opening) form.setAttribute('aria-busy', 'true')
  else form.removeAttribute('aria-busy')
  saveButton.disabled = opening || !activeReport || activeReport.loading
}

async function openSavedReport(file) {
  put('example-status', 'Opening saved report…')
  put('refresh-status', '')
  addressInput.removeAttribute('aria-invalid')
  setOpening(true)
  try {
    if (file.size > MAX_SAVED_REPORT_BYTES) {
      put('example-status', 'The saved report file is too large.')
      return
    }
    const { recording, parameters, captureKind } = readSavedReport(await file.text())
    const report = buildReport(recording, parameters)
    renderReport(report, recording, 'saved', captureKind)
    put('example-status', 'Saved report opened offline.')
  } catch (error) {
    put('example-status', error.name === 'RecordedInputsError' ? error.message : 'The saved report could not be opened.')
  } finally {
    setOpening(false)
  }
}

function recordingAge(fetchedAt) {
  const ageSeconds = Math.floor((Date.now() - Date.parse(fetchedAt)) / 1000)
  if (ageSeconds < 0) return 'The recording time is in the future.'
  for (const [unit, seconds] of [['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]]) {
    if (ageSeconds >= seconds) return `Recorded ${relativeTime.format(-Math.floor(ageSeconds / seconds), unit)}.`
  }
  return 'Recorded just now.'
}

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
  setOpening(true)
  try {
    const recording = sourceKind === 'live'
      ? await loadLivePosition(address)
      : { ...(await import('../fixtures/recorded-example.json', { with: { type: 'json' } })).default }
    renderReport(buildReport(recording), recording, sourceKind)
    put(statusId, '')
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
    put(action.id, initialLabel)
    setOpening(false)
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

function renderReport(report, recording, sourceKind, captureKind = sourceKind) {
  put('save-status', '')
  const { startingPoint, source } = report
  activeSession = { recording, sourceKind, captureKind }

  byId('stale-capture').hidden = source.freshnessAtCapture !== 'stale'
  byId('recording-age').hidden = sourceKind !== 'saved'
  if (sourceKind === 'saved') put('recording-age', recordingAge(source.fetchedAt))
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

  const sourceLabel = captureKind === 'live' ? 'Live snapshot' : 'Recorded example'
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
  openScenarioCalculator(recording, report, buildReport, sourceKind, (reportState) => {
    activeReport = reportState
    saveButton.disabled = openFileButton.disabled || !activeReport || activeReport.loading
  })
  byId('starting-point').hidden = false
  byId('starting-title').focus()
}
