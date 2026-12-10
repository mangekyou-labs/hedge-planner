import { isAddress } from '@solana/kit'
import { CandleProviderError, fetchLatestCandleWindow } from '../server/pool-candles.mjs'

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
  const apiKey = process.env.COINGECKO_PRO_API_KEY
  if (!apiKey) {
    return json(503, { error: 'Live replay requires a CoinGecko Analyst API key on the server.' })
  }
  try {
    return json(200, await fetchLatestCandleWindow({ pool, horizonDays, apiKey }))
  } catch (error) {
    if (error instanceof CandleProviderError) return json(error.status, { error: error.message })
    return json(502, { error: 'CoinGecko could not provide historical prices. Try again later.' })
  }
}
