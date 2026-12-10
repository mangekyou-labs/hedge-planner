# 02: Open a live LP position by address or mint

**What to build:** An LP pastes a Position account address or a position NFT mint and sees their live starting point. A server route holds a private RPC URL and reads the Position, Whirlpool, both tick arrays, the JLP pool, both custodies and the Edge oracle in one batched read, so all of them share a slot. The result is returned as recorded inputs. A mint resolves to its Position account through the position PDA, and both SPL Token and Token-2022 position NFTs work. Any Orca whirlpool whose mints are wSOL and USDC is accepted. The example gains a "refresh from chain" action that fails gracefully.

**Blocked by:** 01.

**Status:** resolved

- [x] Pasting a Position account or its mint produces identical reports.
- [x] A Token-2022 position NFT resolves correctly.
- [x] A non-Orca account, a non-SOL/USDC pool or a missing account each produce a distinct, clear error.
- [x] All accounts come from a single batched read, and the report shows its slot and block time.
- [x] The RPC URL never reaches the browser.
- [x] "Refresh from chain" on the example shows live data, or a graceful message if it fails, and the recorded example stays usable.
- [x] A smoke check against mainnet confirms the reader produces valid recorded inputs.
- [x] Flag a stale capture and identify each unavailable result and its reason. Preserve independent figures.

## Answer

The Calculator opens and refreshes mainnet LP positions through `/api/position`. Set `SOLANA_RPC_URL` on the server to enable live reads. The UI shows source, slot, block time, fetch time and freshness, and lets the user download the corresponding raw snapshot. Missing or malformed tick arrays leave LP balances and scenarios available, with a reason on the fee quote.

Public RPC responses were captured for slot `479779232` and block time `1796901346`. The adapter and HTTP handler were exercised by replaying those responses at the fetch boundary. The Position address and its real Token-2022 mint produced identical reports on those inputs. The SPL Token resolution branch was exercised using the same position with a substituted mint owner. The live batch returned no upper tick array and the report still valued the LP position at 3,377.40 USDC. A DOM smoke exercised recorded open, refresh failure, live mint, stale and missing-data indicators, and reopening the recorded example. The sandbox blocked Node's direct RPC connection, local HTTP binding and Chromium launch. `npm run smoke:mainnet` is available for the direct reader check.

## Comments

A later mainnet smoke ran the Solana SDK reader and report builder against fresh RPC data using an approved curl transport. The Position address returned slot 479878983 and its Token-2022 mint returned slot 479879004. Each capture contained all eight accounts in one batch, resolved to the same Position and Whirlpool, and produced a fresh report with available fees. The amounts reflect their respective slots. The native Node HTTP transport still needs a check from an environment with outbound access.
