import { RecordedInputsError } from '../src/accounts.mjs'
import { readChainSnapshot } from '../server/chain-snapshot.mjs'

export default async function positionRoute(request, response) {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  function json(status, body) {
    response.writeHead(status).end(JSON.stringify(body))
  }

  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    return json(405, { error: 'Use GET to open a live LP position.' })
  }
  const rpcUrl = process.env.SOLANA_RPC_URL
  if (!rpcUrl) return json(503, { error: 'Live reads are unavailable. You can still open the recorded example.' })

  try {
    const identifier = new URL(request.url, 'http://localhost').searchParams.get('address')
    return json(200, await readChainSnapshot(rpcUrl, identifier))
  } catch (error) {
    // SDK errors can include the private RPC URL. Only expose our validation messages.
    if (!(error instanceof RecordedInputsError)) {
      return json(502, { error: 'Solana did not return a complete snapshot. Try again in a moment.' })
    }
    const status = { INVALID_ADDRESS: 400, MISSING_ACCOUNT: 404, POSITION_CHANGED: 409 }
    return json(status[error.code] ?? 422, { code: error.code, error: error.message })
  }
}
