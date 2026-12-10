import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import candlesRoute from '../api/candles.mjs'
import positionRoute from '../api/position.mjs'

const root = await realpath(fileURLToPath(new URL('../dist/', import.meta.url)))
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.wasm', 'application/wasm'],
])
const apiRoutes = new Map([
  ['/api/position', positionRoute],
  ['/api/candles', candlesRoute],
])
const staticFiles = new Set([
  '/index.html',
  '/styles.css',
  '/sw.js',
  '/fixtures/recorded-example.json',
  '/vendor/orca_whirlpools_core_js_bindings_bg.js',
  '/vendor/orca_whirlpools_core_js_bindings_bg.wasm',
])
const browserModule = /^\/src\/[\w-]+\.mjs$/

function text(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(body)
}

async function serveStatic(pathname, request, response) {
  const asset = pathname === '/' ? '/index.html' : pathname
  if (!staticFiles.has(asset) && !browserModule.test(asset)) return text(response, 404, 'Not found')

  let file
  let info
  try {
    file = await realpath(resolve(root, `.${asset}`))
    if (!file.startsWith(root + sep)) return text(response, 404, 'Not found')
    info = await stat(file)
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return text(response, 404, 'Not found')
    throw error
  }
  if (!info.isFile()) return text(response, 404, 'Not found')
  if (asset === '/sw.js') response.setHeader('Cache-Control', 'no-cache')
  response.writeHead(200, {
    'Content-Type': contentTypes.get(extname(asset)),
    'Content-Length': info.size,
  })
  if (request.method === 'HEAD') return response.end()

  const stream = createReadStream(file)
  stream.on('error', () => response.destroy())
  response.on('close', () => stream.destroy())
  stream.pipe(response)
}

const port = Number(process.env.PORT ?? 4173)
const host = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'
const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  let pathname
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
  } catch {
    return text(response, 400, 'Invalid request path')
  }

  const apiRoute = apiRoutes.get(pathname)
  try {
    if (apiRoute) return await apiRoute(request, response)
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD')
      return text(response, 405, 'Method not allowed')
    }
    if (pathname === '/healthz') {
      response.setHeader('Cache-Control', 'no-store')
      return text(response, 200, 'OK')
    }
    await serveStatic(pathname, request, response)
  } catch {
    if (response.headersSent) return response.destroy()
    if (apiRoute) {
      response.setHeader('Cache-Control', 'no-store')
      response.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
      return response.end(JSON.stringify({ error: 'The request could not be completed.' }))
    }
    text(response, 500, 'The request could not be completed.')
  }
})

server.listen(port, host, () => console.log(`Calculator listening at http://${host}:${server.address().port}`))
