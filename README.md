# LP Hedge Planner

A read-only Calculator for Orca SOL/USDC liquidity positions. Use Node.js 22.9 or newer.

```sh
npm ci
npm run dev
npm test
```

Open the local URL printed by the server and choose **Open example**. The example uses bundled inputs and Orca's local WebAssembly build. It works without a wallet or an external connection after installing dependencies. Run `npm run build` to generate the static site in `dist/`.

The [recorded example](fixtures/recorded-example.json) contains raw base64 account bytes from one confirmed Solana mainnet `getMultipleAccounts` response at slot **479769588**. The Position account is `3xMELx9csQyoSRFUEwmQBeYXXpQN83xFpYq3eWTuYRry`. The snapshot includes the Whirlpool, both range tick arrays, the Jupiter JLP pool and SOL and USDC custodies, and the Edge SOL oracle.

The report builder accepts this recorded-inputs format along with the user's parameters. The tests call the report builder with the same raw fixture and independently calculated balances and fees.

Set `SOLANA_RPC_URL` in the server environment or in a local `.env` file to enable **Open live position** and **Refresh from chain**. The browser calls `GET /api/position?address=…` and receives only the snapshot. It can open the same LP position by its Position address or its SPL Token or Token-2022 NFT mint.

Run `npm run smoke:mainnet` with the same RPC configuration to verify the example against mainnet. Pass a Position address or mint after `--` to check a different LP position. The static build continues to support **Open example** without an RPC server.

The offline example includes 10,080 one-minute GeckoTerminal bars for its exact Whirlpool, with SOL priced in USDC. The recorded week ends at 10:41 UTC on December 10, 2026. Shorter horizons use the corresponding tail of that recording. For a longer horizon, choose **Load latest prices** to fetch its latest complete window. [Candle capture provenance](docs/replay-week-provenance.json)

Set `COINGECKO_PRO_API_KEY` in the server environment to enable live historical prices for the example and live positions. The browser requests the window from `GET /api/candles`. Run `npm run smoke:replay` with the key configured to check the latest complete one-day window on the example Whirlpool.

Choose **Save report** to download the recorded inputs, available candles or the selected replay’s failure reason, and Calculator parameters as JSON. After the browser caches the Calculator during the first online visit, you can return to the same URL offline and use **Open saved report**. Reopening repeats the calculations and shows the recording age separately.

## Production on Render Free

Create a Render Blueprint from an authorized hosted repository using [render.yaml](render.yaml). It declares a Free Node web service and a private Free Render Key Value cache. Enter the two credentials as environment variables on the service. Use `SOLANA_RPC_URL` for on-chain reads and `COINGECKO_PRO_API_KEY` for live candles. Render supplies `PORT`, and the production listener binds to `0.0.0.0`. [Render Blueprint reference](https://render.com/docs/blueprint-spec)

Preset discovery caches each pool’s 90-day histories for up to 24 hours. The shared cache lets a restarted web worker reuse a scan. Render Free Key Value can evict entries or lose them if the cache itself restarts. Without `REDIS_URL`, the worker keeps scans in memory and the browser keeps preset choices until they expire. [Render Key Value](https://render.com/docs/key-value)

To run the production build locally:

```sh
npm ci --omit=dev
npm run build
NODE_ENV=production PORT=4173 npm start
```

Run `npm run smoke:production` in a second terminal, or pass the hosted origin after `--` to check a deployment. The smoke covers the health endpoint, Calculator HTML, recorded replay inputs, Orca WASM and API routing. The [judge walkthrough](docs/hackathon-submission.md) explains the current recorded outcome.
