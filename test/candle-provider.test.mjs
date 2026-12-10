import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchCandlePresets, fetchLatestCandleWindow } from '../server/pool-candles.mjs'

const pool = '7qbRF6YsyGuLUVs6Y1q64bdVrfe4ZcUUz5usD2f11J7D'
const now = 1796947200
const day = 86_400
const meta = {
  base: { address: 'So11111111111111111111111111111111111111112' },
  quote: { address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' },
}

function oneDayOfPrices(url) {
  const seconds = Number(url.searchParams.get('aggregate')) * 60
  const before = Number(url.searchParams.get('before_timestamp'))
  const limit = Number(url.searchParams.get('limit'))
  const rows = []
  for (let time = Math.floor(before / seconds) * seconds; time >= now - day && rows.length < limit; time -= seconds) {
    rows.push([time, 100, 101, 99, 100, 1])
  }
  return Response.json({ data: { attributes: { ohlcv_list: rows } }, meta })
}

test('latest replay reserves time for a coarser fallback after a fine timeout', async (t) => {
  const tried = []
  const timedOut = new AbortController()
  timedOut.abort()
  const timeout = AbortSignal.timeout
  t.mock.method(AbortSignal, 'timeout', (duration) => duration === 24_000 ? timedOut.signal : timeout(duration))
  t.mock.method(globalThis, 'fetch', async (input, { signal }) => {
    const url = new URL(input)
    const resolution = url.searchParams.get('aggregate')
    tried.push(resolution)
    signal.throwIfAborted()
    return oneDayOfPrices(url)
  })
  const latest = await fetchLatestCandleWindow({ pool, apiKey: 'test-key', horizonDays: 1, now })
  assert.deepEqual(tried, ['1', '5'])
  assert.equal(latest.startTime, now - day)
  assert.equal(latest.endTime, now)
  assert.equal(latest.resolutionSeconds, 300)
})

test('latest replay stops after a provider credential rejection or request limit', async (t) => {
  const worker = await import('../server/pool-candles.mjs?worker=terminal')
  const tried = []
  let status = 401
  t.mock.method(globalThis, 'fetch', async (input) => {
    tried.push(new URL(input).searchParams.get('aggregate'))
    return new Response('', { status })
  })
  await assert.rejects(worker.fetchLatestCandleWindow({ pool, apiKey: 'test-key', horizonDays: 1, now }), /API credentials/)
  status = 429
  await assert.rejects(worker.fetchLatestCandleWindow({ pool, apiKey: 'test-key', horizonDays: 2, now }), /request limit/)
  assert.deepEqual(tried, ['1', '1'])
})

test('historical presets fall back when the fine-resolution provider fails', async (t) => {
  const tried = []
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = new URL(input)
    if (url.pathname.endsWith('/key')) {
      return Response.json({ plan: 'Analyst', rate_limit_request_per_minute: 60_000, current_remaining_monthly_calls: 10_000 })
    }
    const resolution = url.searchParams.get('aggregate')
    tried.push(resolution)
    if (resolution === '1') return new Response('', { status: 502 })
    return oneDayOfPrices(url)
  })
  const result = await fetchCandlePresets({ pool, apiKey: 'test-key', horizonDays: 1, now: now * 1000 })
  assert.deepEqual(tried, ['1', '5', '5'])
  assert.equal(result.presets.length, 2)
  assert.ok(result.presets.every(({ resolutionSeconds }) => resolutionSeconds === 300))
  assert.equal(result.expiresAt, (now + day) * 1000)
})

test('a restarted web worker reuses cached preset discovery and the selected window without CoinGecko', async (t) => {
  const stored = new Map()
  const historyCache = {
    get: async (key) => stored.get(key),
    set: async (key, entry) => stored.set(key, structuredClone(entry)),
  }
  const clock = now * 1000
  const options = { pool, apiKey: 'test-key', horizonDays: 1, now: clock, historyCache }
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = new URL(input)
    if (url.pathname.endsWith('/key')) {
      return Response.json({ plan: 'Analyst', rate_limit_request_per_minute: 60_000, current_remaining_monthly_calls: 10_000 })
    }
    if (url.searchParams.get('aggregate') === '1') return new Response('', { status: 502 })
    return oneDayOfPrices(url)
  })

  const originalWorker = await import('../server/pool-candles.mjs?worker=original')
  const discovery = await originalWorker.fetchCandlePresets(options)
  assert.equal(discovery.presets[0]?.resolutionSeconds, 300)
  assert.equal(stored.size, 1)

  const upstream = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Upstream offline') })
  const restarted = await import('../server/pool-candles.mjs?worker=restarted')
  assert.deepEqual(await restarted.fetchCandlePresets({ ...options, now: clock + 1000 }), discovery)
  const selectionWorker = await import('../server/pool-candles.mjs?worker=selected')
  const selected = await selectionWorker.fetchPresetCandleWindow({
    ...options, ...discovery.presets[0], now: clock + 1000,
  })
  assert.equal(selected.candles.length, 288)
  assert.equal(selected.startTime, discovery.presets[0].startTime)
  assert.equal(upstream.mock.callCount(), 0)

  const expired = await import('../server/pool-candles.mjs?worker=expired')
  await assert.rejects(expired.fetchCandlePresets({ ...options, now: discovery.expiresAt }), /Upstream offline/)
  assert.ok(upstream.mock.callCount() > 0)
})
