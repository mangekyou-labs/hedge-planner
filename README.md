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
