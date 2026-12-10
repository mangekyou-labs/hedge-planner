import { CANDLE_RESOLUTIONS, DAY_SECONDS, MAX_REPLAY_FAILURE_LENGTH, selectCandleWindow } from './candles.mjs'
import { number } from './display.mjs'
import { formatUsdc } from './hedge-ui.mjs'

const byId = (id) => document.getElementById(id)
const put = (id, value) => { byId(id).textContent = value }
const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
const chartDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const axisNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })
const signedPercent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2, signDisplay: 'exceptZero' })
const utc = (seconds) => `${dateTime.format(seconds * 1000)} UTC`
const presetLabels = { latest: 'Latest complete window', rally: 'Largest rally', decline: 'Largest decline' }
const solReturn = (value) => signedPercent.format(Math.abs(value) < 0.00005 ? 0 : value)

let chart
let chartFrame
let chartObserver

function drawChart() {
  cancelAnimationFrame(chartFrame)
  if (!chart) return
  chartFrame = requestAnimationFrame(() => {
    const canvas = byId('replay-chart')
    const { width, height } = canvas.getBoundingClientRect()
    if (!width || !height) return

    const density = window.devicePixelRatio || 1
    canvas.width = Math.round(width * density)
    canvas.height = Math.round(height * density)
    const ctx = canvas.getContext('2d')
    ctx.scale(density, density)
    const { startTime, endTime, unhedged, hedged, breach } = chart
    const curves = [unhedged.points, hedged.points ?? []]
    let low = Infinity
    let high = -Infinity
    for (const points of curves) {
      for (const point of points) {
        low = Math.min(low, point.valueUsdc)
        high = Math.max(high, point.valueUsdc)
      }
    }
    const padding = Math.max(0.01, (high - low) * 0.045)
    low -= padding
    high += padding
    const left = 53
    const right = width - 13
    const top = 16
    const bottom = height - 30
    const x = (time) => left + (right - left) * (time - startTime) / (endTime - startTime)
    const y = (value) => bottom - (bottom - top) * (value - low) / (high - low)
    const styles = getComputedStyle(canvas)
    ctx.font = `11px ${styles.getPropertyValue('--mono')}`
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'right'
    ctx.fillStyle = styles.getPropertyValue('--muted').trim()
    ctx.strokeStyle = styles.getPropertyValue('--line').trim()
    ctx.beginPath()
    for (let tick = 0; tick <= 4; tick += 1) {
      const value = low + (high - low) * tick / 4
      const py = y(value)
      ctx.moveTo(left, py)
      ctx.lineTo(right, py)
      ctx.fillText(axisNumber.format(value), left - 7, py)
    }
    ctx.stroke()
    ctx.textAlign = 'left'
    ctx.fillText(chartDate.format(startTime * 1000), left, bottom + 15)
    ctx.textAlign = 'right'
    ctx.fillText(chartDate.format(endTime * 1000), right, bottom + 15)

    if (breach) {
      ctx.strokeStyle = styles.getPropertyValue('--warning').trim()
      ctx.setLineDash([3, 3])
      ctx.beginPath()
      ctx.moveTo(x(breach.startTime), top)
      ctx.lineTo(x(breach.startTime), bottom)
      ctx.stroke()
    }
    ctx.lineWidth = 2
    ctx.setLineDash([])
    ctx.strokeStyle = styles.getPropertyValue('--accent').trim()
    drawCurve(ctx, curves[0], x, y)
    ctx.setLineDash([6, 3])
    ctx.strokeStyle = styles.getPropertyValue('--good').trim()
    drawCurve(ctx, curves[1], x, y)
  })
}

function drawCurve(ctx, points, x, y) {
  if (!points.length) return
  if (points.length === 1) {
    ctx.fillStyle = ctx.strokeStyle
    ctx.fillRect(x(points[0].time) - 2, y(points[0].valueUsdc) - 2, 4, 4)
    return
  }

  // Keep each rendered pixel’s extremes in time order, including short spikes.
  const draw = (point) => ctx.lineTo(x(point.time), y(point.valueUsdc))
  let pixel = -1
  let min = points[0]
  let max = points[0]
  const flush = () => {
    const first = min.time <= max.time ? min : max
    draw(first)
    if (min !== max) draw(first === min ? max : min)
  }
  ctx.beginPath()
  ctx.moveTo(x(points[0].time), y(points[0].valueUsdc))
  for (const point of points) {
    const nextPixel = Math.floor(x(point.time))
    if (nextPixel !== pixel) {
      if (pixel !== -1) flush()
      pixel = nextPixel
      min = max = point
    } else {
      if (point.valueUsdc < min.valueUsdc) min = point
      if (point.valueUsdc > max.valueUsdc) max = point
    }
  }
  flush()
  draw(points.at(-1))
  ctx.stroke()
}

function sourceLink(id, url) {
  const link = byId(id)
  const analystDocs = 'https://docs.coingecko.com/reference/pool-ohlcv-contract-address'
  const poolPage = /^https:\/\/www\.geckoterminal\.com\/solana\/pools\/[1-9A-HJ-NP-Za-km-z]{32,44}$/
  if (url === analystDocs || (typeof url === 'string' && poolPage.test(url))) link.href = url
  else link.removeAttribute('href')
}

function curveValue(curve, key) {
  return Number.isFinite(curve[key]) ? formatUsdc(curve[key]) : 'Unavailable'
}

export function renderReplay(replay, sizeUsd, retry) {
  const { status, coverage, resolutionSeconds, startTime, endTime, source, sourceUrl, fetchedAt } = replay
  const available = status === 'available'
  const resolution = resolutionSeconds
    ? `${number(resolutionSeconds / 60)} min candles${resolutionSeconds > 60 ? ' (fallback)' : ''}`
    : ''
  const quality = coverage
    ? `${number(coverage.fraction, { style: 'percent', maximumFractionDigits: 2 })} coverage (${number(coverage.traded)} of ${number(coverage.expected)} traded intervals)`
    : ''
  const title = presetLabels[replay.window]
  put('replay-window', [
    title,
    Number.isFinite(startTime) && Number.isFinite(endTime) && `${utc(startTime)} to ${utc(endTime)}`,
    available && `${solReturn(replay.historicalReturn)} SOL`,
  ].filter(Boolean).join(' · '))
  put('replay-quality', [resolution, quality].filter(Boolean).join(' · '))
  put('replay-source', source ?? '')
  sourceLink('replay-source', sourceUrl)
  const fetchTime = Date.parse(fetchedAt)
  put('replay-fetch-time', Number.isFinite(fetchTime) ? `Candle capture ${utc(fetchTime / 1000)}` : '')
  byId('replay-sources').hidden = !source
  byId('replay-results').hidden = !available
  byId('replay-retry').hidden = !retry
  byId('replay-retry').onclick = retry?.load ?? null
  byId('replay-retry').textContent = retry?.label ?? ''
  byId('replay-panel').setAttribute('aria-busy', String(status === 'loading'))
  chart = available ? replay : null
  const estimate = byId('replay-extra-collateral')
  estimate.replaceChildren()
  if (replay.extraCollateral?.status === 'available') {
    const amount = document.createElement('strong')
    amount.className = 'replay-value'
    amount.textContent = `${number(replay.extraCollateral.amountUsdc, { maximumFractionDigits: 6 })} USDC`
    estimate.append('An extra ', amount, ' would have kept this hedge above maintenance at every observed high.')
  } else if (replay.extraCollateral?.status === 'unachievable') {
    estimate.textContent = 'Avoiding all observed breaches is not achievable at this size under the 1.1× minimum leverage.'
  }

  if (available) {
    const { breach, unhedged, hedged } = replay
    if (breach) {
      put('replay-status', `Maintenance breached in the interval ${utc(breach.startTime)} to ${utc(breach.endTime)}. The SOL/USDC candle high was ${formatUsdc(breach.poolHighPrice)}, equivalent to ${formatUsdc(breach.hedgeMarkPrice)} at the hedge mark. Remaining collateral was ${formatUsdc(breach.remainingCollateralUsdc)}.`)
    } else if (sizeUsd === 0) {
      put('replay-status', 'No hedge sized. Both curves have the same value.')
    } else {
      put('replay-status', hedged.reason ?? `No breach observed · ${resolution} · ${quality}`)
    }
    byId('replay-status').classList.toggle('hedge-warning', Boolean(breach) || hedged.status === 'unavailable')
    for (const [name, curve] of [['unhedged', unhedged], ['hedged', hedged]]) {
      put(`replay-${name}-drawdown`, curveValue(curve, 'worstDrawdownUsdc'))
      put(`replay-${name}-loss`, curveValue(curve, 'endpointLossUsdc'))
    }
    byId('replay-hedged-legend').hidden = !hedged.points?.length
    if (!chartObserver) {
      chartObserver = new ResizeObserver(drawChart)
      chartObserver.observe(byId('replay-chart'))
    }
  } else {
    byId('replay-status').classList.toggle('hedge-warning', status === 'unavailable')
    put('replay-status', replay.reason)
  }
  drawChart()
  byId('replay-panel').hidden = false
}

function validPresetResponse(body, horizonDays) {
  const now = Date.now()
  if (!Array.isArray(body?.presets) || !Number.isFinite(body.expiresAt)
      || body.expiresAt <= now || body.expiresAt > now + DAY_SECONDS * 1000) return false
  if (!body.presets.length) return typeof body.reason === 'string'
  return body.presets.length === 2
    && new Set(body.presets.map((item) => item?.window)).size === 2
    && body.presets.every((item) => ['rally', 'decline'].includes(item?.window)
      && CANDLE_RESOLUTIONS.includes(item.resolutionSeconds)
      && Number.isSafeInteger(item.startTime) && Number.isSafeInteger(item.endTime)
      && item.startTime >= now / 1000 - 91 * DAY_SECONDS - item.resolutionSeconds
      && item.startTime % item.resolutionSeconds === 0
      && item.endTime <= now / 1000 && item.endTime - item.startTime === horizonDays * DAY_SECONDS
      && Number.isFinite(item.historicalReturn))
}

export function openReplay(recording, sourceKind, buildReport, selectWindow, onReportChange) {
  const scope = new AbortController()
  const failures = new Map()
  const originalCandles = recording.candles ?? []
  let fetchedCandles = []
  let activeLoad
  const presetRequests = new Map()
  const pool = recording.accounts.whirlpool.address
  const buttons = Object.keys(presetLabels).map((window) => [window, byId(`replay-choice-${window}`)])
  const find = byId('find-replay-presets')
  const canFind = sourceKind === 'live' || sourceKind === 'recorded'
  let currentReport

  const recordedWindow = (window, horizonDays) =>
    selectCandleWindow(recording.candles, pool, window, horizonDays)

  const storageKey = (horizonDays) => `lp-hedge-planner:replay-presets:v1:${pool}:${horizonDays}`

  function presetRequest(horizonDays) {
    if (!canFind) return undefined
    const request = presetRequests.get(horizonDays)
    if (request && !(request.expiresAt <= Date.now())) return request
    presetRequests.delete(horizonDays)
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey(horizonDays)))
      if (validPresetResponse(stored, horizonDays)) {
        presetRequests.set(horizonDays, stored)
        return stored
      }
      if (stored) localStorage.removeItem(storageKey(horizonDays))
    } catch {
      // Storage may be disabled. This report can still use server-provided presets.
    }
  }

  function findPresets(horizonDays) {
    if (presetRequest(horizonDays)?.pending) return
    const request = { pending: true }
    presetRequests.set(horizonDays, request)
    render(currentReport)
    const query = new URLSearchParams({ pool, horizonDays, window: 'presets' })
    loadPrices(query, scope.signal, 190_000).then((body) => {
      if (!validPresetResponse(body, horizonDays)) {
        throw new Error('The server returned invalid replay presets.')
      }
      Object.assign(request, body, { pending: false })
      try {
        localStorage.setItem(storageKey(horizonDays), JSON.stringify(body))
      } catch {
        // Keep the presets available while this report is open.
      }
    }).catch((error) => {
      Object.assign(request, { pending: false, reason: error.message })
    }).finally(() => {
      if (!scope.signal.aborted && currentReport?.parameters.horizonDays === horizonDays) render(currentReport)
    })
  }

  for (const [name, button] of buttons) button.onclick = () => selectWindow(name)
  find.onclick = () => findPresets(currentReport.parameters.horizonDays)

  function renderPicker(window, horizonDays, request) {
    for (const [name, button] of buttons) {
      const remote = request?.presets?.find((preset) => preset.window === name)
      const local = recordedWindow(name, horizonDays)
      const dates = local ?? remote
      button.disabled = !dates && (name !== 'latest' || !canFind)
      button.setAttribute('aria-pressed', String(name === window))
      const firstOpen = local?.candles?.[0]?.[1]
      const lastClose = local?.candles?.at(-1)?.[4]
      const change = local ? lastClose / firstOpen - 1 : remote?.historicalReturn
      button.querySelector('small').textContent = dates
        ? [`${utc(dates.startTime)} to ${utc(dates.endTime)}`, Number.isFinite(change) && `${solReturn(change)} SOL`]
            .filter(Boolean).join(' · ')
        : ''
    }
    find.hidden = !canFind || Boolean(request?.presets)
    find.disabled = Boolean(request?.pending)
    put('replay-preset-status', request?.pending
      ? 'Searching up to 90 days of this Whirlpool’s prices…'
      : request?.reason ?? '')
    byId('replay-presets').hidden = !canFind && buttons.filter(([, button]) => !button.disabled).length < 2
  }

  function cancelLoad() {
    activeLoad?.controller.abort()
    activeLoad = undefined
  }

  function render(report, requested = false) {
    currentReport = report
    if (!report) {
      cancelLoad()
      byId('replay-panel').hidden = true
      onReportChange(null)
      return
    }
    const { replay, parameters, hedged: { sizeUsd } } = report
    const { horizonDays } = parameters
    const { window } = replay
    const show = (result, action, failure) => {
      renderReplay(result, sizeUsd, action)
      onReportChange({ parameters, loading: result.status === 'loading', failure })
    }
    const unavailable = (reason, action) => {
      const message = reason?.trim().slice(0, MAX_REPLAY_FAILURE_LENGTH) || 'Historical prices could not be opened.'
      show({ window, status: 'unavailable', reason: message }, action, { window, horizonDays, reason: message })
    }
    const discovery = presetRequest(horizonDays)
    renderPicker(window, horizonDays, discovery)
    if (replay.startTime !== undefined || !canFind) {
      cancelLoad()
      show(replay)
      return
    }

    const preset = discovery?.presets?.find((item) => item.window === window)
    if (window !== 'latest' && !preset) {
      cancelLoad()
      if (!discovery) {
        findPresets(horizonDays)
      } else if (discovery.pending) {
        show({ window, status: 'loading', reason: 'Finding the historical replay window…' })
      } else {
        unavailable(discovery.reason, discovery.presets ? undefined : {
          label: 'Retry historical search', load: () => findPresets(horizonDays),
        })
      }
      return
    }

    const key = `${window}/${horizonDays}/${preset?.startTime ?? ''}/${preset?.resolutionSeconds ?? ''}`
    if (activeLoad && activeLoad.key !== key) cancelLoad()
    const retry = () => {
      failures.delete(key)
      render(currentReport, true)
    }
    if (failures.has(key)) {
      unavailable(failures.get(key), { label: 'Retry replay', load: retry })
      return
    }
    if (sourceKind === 'recorded' && window === 'latest' && !activeLoad && !requested) {
      show(replay, { label: 'Load latest prices', load: retry })
      return
    }
    show({ window, status: 'loading', reason: 'Loading historical SOL/USDC prices…' })
    if (activeLoad) return

    const request = { key, controller: new AbortController() }
    activeLoad = request
    const query = new URLSearchParams({ pool, horizonDays, window })
    if (preset) {
      query.set('startTime', preset.startTime)
      query.set('resolutionSeconds', preset.resolutionSeconds)
    }
    loadPrices(query, request.controller.signal, 48_000).then((series) => {
      if (activeLoad !== request) return
      if (!Array.isArray(series?.candles) || series.pool !== pool || (series.window ?? 'latest') !== window
          || series.endTime - series.startTime !== horizonDays * DAY_SECONDS
          || (preset && (series.startTime !== preset.startTime || series.resolutionSeconds !== preset.resolutionSeconds))) {
        throw new Error('The server returned a different replay window.')
      }

      const nextCandles = [...fetchedCandles, series].slice(-5)
      const candles = [...originalCandles, ...nextCandles]
      const updated = buildReport({ ...recording, candles }, currentReport.parameters)
      recording.candles = candles
      fetchedCandles = nextCandles
      activeLoad = undefined
      render(updated)
    }).catch((error) => {
      if (activeLoad !== request) return
      activeLoad = undefined
      failures.set(key, error.message)
      render(currentReport)
    })
  }

  return { render, close: () => {
    scope.abort()
    cancelLoad()
  } }
}

async function loadPrices(query, signal, timeout) {
  const response = await fetch(`./api/candles?${query}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
  }).catch(() => { throw new Error('Historical prices could not be reached. Try again.') })
  const body = await response.json().catch(() => null)
  if (!response.ok || !body) {
    throw new Error(typeof body?.error === 'string' ? body.error : 'Historical prices could not be opened.')
  }
  return body
}
