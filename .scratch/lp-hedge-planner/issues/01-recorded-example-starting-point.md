# 01: Recorded example opens and shows the starting point

**What to build:** A first-time visitor clicks "open example" and sees the starting point of a real Orca SOL/USDC LP position from a recorded mainnet snapshot:

- range bounds and current price, and whether the position is in range
- SOL and USDC balances
- the LP position's value in USDC
- uncollected fees, labelled "not used in sizing"
- current SOL exposure
- the slot, date and sources

No wallet and no network access are needed. This ticket sets up the app scaffold, the recorded-inputs format (slot, block time, raw account bytes, fetch time, and room for candles) and the report builder as the single public test seam with its test harness. The LP position model and the recorded example fixture also land here. The fixture includes the Position, Whirlpool, both tick arrays, the JLP pool, both custodies and the Edge oracle account.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Opening the example shows range, price, in-range state, balances, USDC value, uncollected fees, SOL exposure, slot and date.
- [ ] The report builder takes recorded inputs plus parameters and returns the report. Tests call only this entry point.
- [ ] Starting balances reconcile with an independently worked example for the recorded accounts.
- [ ] Balances are correct below, inside and above the range, using hand-edited fixture variants.
- [ ] Account data is validated (owner program, data length, discriminator, wSOL/USDC mints, link between position and pool) before decoding. An invalid fixture produces a named error.
- [ ] If the tick arrays are missing, only uncollected fees become unavailable, with the reason shown.
- [ ] Terms match GLOSSARY.md.
- [ ] The recorded mainnet example has positive liquidity and is in range at capture. Its address, raw accounts and one batch context slot are available for verification.
- [ ] Show freshness at capture using the recorded fetch time and block time. A difference of 60 seconds or more is stale. Show the recording date separately.
