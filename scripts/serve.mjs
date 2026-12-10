import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import candlesRoute from '../api/candles.mjs'
import positionRoute from '../api/position.mjs'

const root = resolve(fileURLToPath(new URL('../dist/', import.meta.url)))
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
}

const port = Number(process.env.PORT ?? 4173)
createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    if (pathname === '/api/position') return await positionRoute(request, response)
    if (pathname === '/api/candles') return await candlesRoute(request, response)
    const file = resolve(root, pathname === '/' ? 'index.html' : `.${pathname}`)
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw new Error('Missing file')
    response.writeHead(200, { 'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream' })
    const stream = createReadStream(file)
    stream.on('error', () => response.destroy())
    stream.pipe(response)
  } catch {
    response.writeHead(404).end('Not found')
  }
}).listen(port, '127.0.0.1', () => console.log(`Calculator at http://127.0.0.1:${port}`))
