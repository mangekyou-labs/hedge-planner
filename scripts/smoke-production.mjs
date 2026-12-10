import assert from 'node:assert/strict'

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4173')
const request = (path, options) => fetch(new URL(path, origin), {
  signal: AbortSignal.timeout(10_000),
  ...options,
})

const health = await request('/healthz')
assert.equal(health.status, 200, 'Production health check')
assert.equal(await health.text(), 'OK')

const page = await request('/')
assert.equal(page.status, 200)
assert.match(await page.text(), /Open example/)

const fixture = await request('/fixtures/recorded-example.json')
assert.equal(fixture.status, 200)
assert.match(fixture.headers.get('Content-Type'), /application\/json/)
const recorded = await fixture.json()
assert.equal(recorded.slot, 479769588)
assert.ok(recorded.candles.length > 0, 'The bundled example includes the replay')

const wasm = await request('/vendor/orca_whirlpools_core_js_bindings_bg.wasm')
assert.equal(wasm.status, 200)
assert.equal(wasm.headers.get('Content-Type'), 'application/wasm')
await wasm.arrayBuffer()

for (const path of ['/api/position', '/api/candles']) {
  const response = await request(path, { method: 'POST' })
  assert.equal(response.status, 405)
  assert.equal(response.headers.get('Allow'), 'GET')
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.equal(typeof (await response.json()).error, 'string')
}

for (const path of ['/.env', '/package.json', '/server/chain-snapshot.mjs', '/api/unknown']) {
  const response = await request(path)
  assert.equal(response.status, 404, path)
  await response.text()
}

const head = await request('/', { method: 'HEAD' })
assert.equal(head.status, 200)
assert.match(head.headers.get('Content-Type'), /text\/html/)
assert.equal(await head.text(), '')

console.log('Production smoke passed: health, Calculator, recorded replay, WASM and API routing.')
