# Jupiter Perpetuals JLP market as the hedge venue

The hedge is modeled only on the Jupiter Perpetuals JLP market (program `PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu`; SOL custody `7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz`, USDC custody `G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa`). It takes USDC collateral, publishes fee, impact and borrow parameters on-chain, and charges shorts a borrow fee with no funding. That makes a fixed-short endpoint model tractable, with no funding sign risk.

## Considered Options

All of these were checked on 2026-12-10.

- **Drift**: offline after its April 2026 exploit.
- **Velocity**: Drift's successor. It settles in USDT, which adds a stablecoin basis to a USDC-denominated plan.
- **Pacifica**: USDC collateral with published funding history, but reportedly in closed beta. It was the fallback in case the Jupiter impact fee turned out to be large. That concern was cleared: the fee is documented (linear plus an imbalance-based additive part, capped at 100 bps) and is about 1 bp at retail sizes.
- **Phoenix**: geo-restricted, and its price history needs authentication.
- **Jupiter GUM "Beta markets"**: USDC collateral, but hourly funding would reintroduce the sign risk this choice avoids.

## Consequences

- The maintenance requirement is Jupiter's liquidation condition at 500x maximum leverage.
- Jupiter's interface limits (250x maximum, 1.1x minimum leverage, $10 minimum collateral) have no on-chain field, but they cap how much collateral a small hedge can hold.
- Jupiter publishes no borrow-rate history, so replay holds the current rate (~4.5% APR at 47.5% USDC utilization on 2026-12-10) constant.
