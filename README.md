# LP Hedge Planner

A read-only Calculator for Orca SOL/USDC liquidity positions.

```sh
npm ci
npm run dev
npm test
```

Open the local URL printed by the server and choose **Open example**. The example uses bundled inputs and Orca's local WebAssembly build. It works without a wallet or an external connection after installing dependencies. Run `npm run build` to generate the static site in `dist/`.

The [recorded example](fixtures/recorded-example.json) contains raw base64 account bytes from one confirmed Solana mainnet `getMultipleAccounts` response at slot **479769588**. The Position account is `3xMELx9csQyoSRFUEwmQBeYXXpQN83xFpYq3eWTuYRry`. The snapshot includes the Whirlpool, both range tick arrays, the Jupiter JLP pool and SOL and USDC custodies, and the Edge SOL oracle.

The report builder accepts this recorded-inputs format along with the user's parameters. The tests call the report builder with the same raw fixture and independently calculated balances and fees.
