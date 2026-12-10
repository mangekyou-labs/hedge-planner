import { isAddress } from '@solana/kit'
import { CANDLE_RESOLUTIONS, DAY_SECONDS } from '../src/candles.mjs'
import { CandleProviderError, fetchCandlePresets, fetchLatestCandleWindow, fetchPresetCandleWindow } from '../server/pool-candles.mjs'

export default async function candlesRoute(request, response) {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  const json = (status, body) => response.writeHead(status).end(JSON.stringify(body))

  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    return json(405, { error: 'Use GET to open a replay window.' })
  }
  const query = new URL(request.url, 'http://localhost').searchParams
  const pool = query.get('pool')
  const horizonDays = Number(query.get('horizonDays'))
  if (!pool || !isAddress(pool) || !Number.isInteger(horizonDays) || horizonDays < 1 || horizonDays > 30) {
    return json(400, { error: 'Supply a valid Whirlpool and a whole-day horizon from 1 to 30.' })
  }
  const window = query.get('window') ?? 'latest'
  if (!['latest', 'presets', 'rally', 'decline'].includes(window)) {
    return json(400, { error: 'Choose the latest window, rally, or decline.' })
  }
  const apiKey = process.env.COINGECKO_PRO_API_KEY
  if (!apiKey) {
    return json(503, { error: 'Live replay requires a CoinGecko Analyst API key on the server.' })
  }
  try {
    const options = { pool, horizonDays, apiKey }
    if (window === 'latest') return json(200, await fetchLatestCandleWindow(options))
    if (window === 'presets') return json(200, await fetchCandlePresets(options))

    const startTime = Number(query.get('startTime'))
    const endTime = startTime + horizonDays * DAY_SECONDS
    const resolutionSeconds = Number(query.get('resolutionSeconds'))
    const now = Math.floor(Date.now() / 1000)
    if (!CANDLE_RESOLUTIONS.includes(resolutionSeconds) || !Number.isSafeInteger(startTime)
        || startTime % resolutionSeconds !== 0 || startTime < now - 91 * DAY_SECONDS - resolutionSeconds
        || endTime > now) {
      return json(400, { error: 'Choose a current historical preset for this horizon.' })
    }
    return json(200, await fetchPresetCandleWindow({ ...options, window, startTime, endTime, resolutionSeconds }))
  } catch (error) {
    if (error instanceof CandleProviderError) return json(error.status, { error: error.message })
    return json(502, { error: 'CoinGecko could not provide historical prices. Try again later.' })
  }
}
