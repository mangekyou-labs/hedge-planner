import assert from 'node:assert/strict'
import example from '../fixtures/recorded-example.json' with { type: 'json' }
import { buildReport } from '../src/report.mjs'
import { readChainSnapshot } from '../server/chain-snapshot.mjs'

const rpcUrl = process.env.SOLANA_RPC_URL
if (!rpcUrl) {
  console.error('Set SOLANA_RPC_URL to a Solana mainnet RPC endpoint.')
  process.exit(1)
}

try {
  const identifier = process.argv[2] ?? example.accounts.position.address
  const recording = await readChainSnapshot(rpcUrl, identifier)
  const { source, startingPoint } = buildReport(recording)
  assert.ok(Number.isFinite(startingPoint.valueUsdc))
  for (const name of ['position', 'whirlpool', 'jlpPool', 'solCustody', 'usdcCustody', 'edgeOracle']) {
    assert.ok(recording.accounts[name]?.data, `Missing ${name}`)
  }
  console.log(JSON.stringify({ source, startingPoint }, null, 2))
} catch (error) {
  // The configured endpoint may contain credentials.
  console.error(error?.name === 'RecordedInputsError' ? error.message : 'Could not read and validate the mainnet snapshot.')
  process.exitCode = 1
}
