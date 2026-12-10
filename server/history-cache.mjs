import { promisify } from 'node:util'
import { gzip, gunzip } from 'node:zlib'
import { createClient } from '@redis/client'

const compress = promisify(gzip)
const decompress = promisify(gunzip)
const MAX_COMPRESSED_CHARS = 4 * 1024 * 1024
const MAX_HISTORY_BYTES = 16 * 1024 * 1024
let client
let connecting

async function cacheClient() {
  const url = process.env.REDIS_URL
  if (!url) return undefined
  if (!client) {
    client = createClient({
      url,
      disableOfflineQueue: true,
      socket: { connectTimeout: 650, socketTimeout: 1000, reconnectStrategy: false },
      commandOptions: { timeout: 650, rejectInFlight: true },
    })
    client.on('error', () => {})
  }
  if (!client.isReady) {
    connecting ??= client.connect().finally(() => { connecting = undefined })
    await connecting
  }
  return client
}

export const sharedHistoryCache = {
  async get(key) {
    try {
      const redis = await cacheClient()
      const value = await redis?.get(key)
      if (typeof value !== 'string' || value.length > MAX_COMPRESSED_CHARS) return undefined
      const decoded = await decompress(Buffer.from(value, 'base64'), { maxOutputLength: MAX_HISTORY_BYTES })
      return JSON.parse(decoded.toString('utf8'))
    } catch {
      // Pool history remains available through the provider if the optional cache is down.
      return undefined
    }
  },

  async set(key, entry) {
    try {
      const redis = await cacheClient()
      if (!redis || entry.expiresAt <= Date.now()) return
      const value = (await compress(JSON.stringify(entry))).toString('base64')
      if (value.length <= MAX_COMPRESSED_CHARS) {
        await redis.set(key, value, { expiration: { type: 'PXAT', value: entry.expiresAt } })
      }
    } catch {
      // The web worker keeps the history in memory when shared caching is unavailable.
    }
  },
}
