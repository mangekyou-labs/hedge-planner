import assert from 'node:assert/strict'
import example from '../fixtures/recorded-example.json' with { type: 'json' }
import { assessCandleWindow } from '../src/candles.mjs'
import { CandleProviderError, fetchLatestCandleWindow } from '../server/pool-candles.mjs'

const apiKey = process.env.COINGECKO_PRO_API_KEY
if (!apiKey) {
  console.error('Set COINGECKO_PRO_API_KEY to run the live CoinGecko Analyst smoke check.')
  process.exit(1)
}

try {
  const pool = example.accounts.whirlpool.address
  const now = Date.now() / 1000
  const series = await fetchLatestCandleWindow({ pool, horizonDays: 1, apiKey, now })
  const { usable, coverage, reason } = assessCandleWindow(series, pool)
  assert.ok(usable, reason)
  assert.equal(series.endTime, Math.floor(now / series.resolutionSeconds) * series.resolutionSeconds)
  console.log(JSON.stringify({
    pool, currency: 'USDC per SOL', source: series.source, startTime: series.startTime, endTime: series.endTime,
    resolutionSeconds: series.resolutionSeconds, coverage, finalClose: series.candles.at(-1)[4],
  }, null, 2))
} catch (error) {
  console.error(error instanceof CandleProviderError || error.name === 'AssertionError'
    ? error.message
    : 'CoinGecko did not return valid SOL/USDC candles for the example Whirlpool.')
  process.exitCode = 1
}
