# 02: Open a live LP position by address or mint

**What to build:** An LP pastes a Position account address or a position NFT mint and sees their live starting point. A server route holds a private RPC URL and reads the Position, Whirlpool, both tick arrays, the JLP pool, both custodies and the Edge oracle in one batched read, so all of them share a slot. The result is returned as recorded inputs. A mint resolves to its Position account through the position PDA, and both SPL Token and Token-2022 position NFTs work. Any Orca whirlpool whose mints are wSOL and USDC is accepted. The example gains a "refresh from chain" action that fails gracefully.

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] Pasting a Position account or its mint produces identical reports.
- [ ] A Token-2022 position NFT resolves correctly.
- [ ] A non-Orca account, a non-SOL/USDC pool or a missing account each produce a distinct, clear error.
- [ ] All accounts come from a single batched read, and the report shows its slot and block time.
- [ ] The RPC URL never reaches the browser.
- [ ] "Refresh from chain" on the example shows live data, or a graceful message if it fails, and the recorded example stays usable.
- [ ] A smoke check against mainnet confirms the reader produces valid recorded inputs.
- [ ] Flag a stale capture and identify each unavailable result and its reason. Preserve independent figures.
