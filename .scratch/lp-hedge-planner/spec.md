# LP hedge planner: size a Jupiter JLP short against an Orca SOL/USDC LP position

Status: ready-for-agent

Track: Trading & Financial Markets. Submission closes 15 December 2026 at 23:59 UTC.

[Domain glossary](../../GLOSSARY.md) · [Venue ADR](../../docs/adr/0001-jupiter-jlp-market-as-hedge-venue.md) · [Implementation tickets](issues/)

## Problem Statement

An Orca SOL/USDC liquidity provider earns fees and takes on more SOL as its price falls within their range. Suppose they can tolerate a 600 USDC endpoint loss over a week. They have no simple way to answer three questions:

- Would a fixed SOL short keep me within that loss budget?
- How much collateral would the short need?
- How much upside would I give up?

Existing tools also hide path risk. A short that looks fine at the end of the week can be liquidated by a rally earlier in the week, leaving the LP unhedged for the decline that follows. The LP needs numbers they can check: real on-chain state, explicit fees and borrow costs, and an honest replay of how the plan would have behaved in recent markets.

## Solution

A read-only web planner:

1. **Open:** the LP pastes the address of their Orca SOL/USDC LP position, or opens a recorded real example, with no wallet needed.
2. **Starting point:** the planner reads the LP position and the Jupiter Perpetuals JLP market at a single slot and shows the starting point: range, token balances, uncollected fees and USDC value.
3. **Inputs:** the LP chooses a SOL decline, a horizon, a loss budget and a collateral cap.
4. **Hedge:** the planner returns the smallest feasible hedge (possibly zero). If nothing qualifies, it returns the best achievable result and the constraint that blocks the rest.
5. **Scenarios:** decline, flat and upside results appear side by side, with every fee and the borrow carry itemised.
6. **Replay:** historical pool candles compare the LP position with and without the hedge. The default is the latest complete seven-day window. The selected horizon also defines the length of the recent rally and decline presets. If a breach occurs, the replay shows when it first appeared and whether extra collateral could have avoided it.
7. **Saved inputs:** the LP can save and reopen a report offline to reproduce its calculations, with recording age displayed separately.

## User Stories

### Opening an LP position

1. As an LP, I want to paste my Position account address, so that I can evaluate my exact LP position.
2. As an LP, I want to paste my position NFT mint instead, so that I can use whichever identifier my wallet shows me.
3. As an LP holding a Token-2022 position NFT, I want it accepted like a classic one, so that newer positions work too.
4. As an LP whose position is in any Orca SOL/USDC whirlpool, I want it accepted regardless of fee tier, so that I'm not limited to one pool.
5. As an LP, I want a clear error when the address isn't an Orca position, belongs to a different pair, or doesn't exist, so that I know what to fix.
6. As a first-time visitor, I want to open a real example LP position with one click, so that I can explore without an address or wallet.
7. As a judge revisiting the demo days later, I want the example to still work even if the original position has closed, so that the demo never breaks.
8. As a visitor viewing the example, I want to see the slot and date it was recorded, so that I know it isn't live.
9. As a visitor, I want to refresh the example from chain, and get a graceful message if that fails, so that I can see live data when it's available.

### Starting point

10. As an LP, I want to see my range bounds and the current price, so that I know whether I'm in range.
11. As an LP, I want to see my current SOL and USDC balances, so that I can verify the planner reads my position correctly.
12. As an LP, I want to see my LP position's current value in USDC, so that I know the base my loss budget is measured against.
13. As an LP, I want to see my uncollected fees separately and marked as not used in sizing, so that I don't mistake them for protection.
14. As an LP, I want to see the slot, block time and sources of the starting point, so that I can verify and reproduce it.
15. As an LP, I want to see my current SOL exposure, so that I understand the planner's ceiling for hedge size.

### Inputs

16. As an LP, I want the decline to default to 10% over seven days, so that I get a useful answer before touching anything.
17. As an LP, I want to change the decline size and the horizon independently, so that the scenario matches my concern.
18. As an LP, I want to set my loss budget in USDC, so that the answer is judged against my own tolerance.
19. As an LP, I want to set a collateral cap in USDC, so that the proposed hedge fits the capital I actually have.
20. As an LP, I want results to update as I change inputs, so that I can explore trade-offs quickly.

### Sizing result

21. As an LP, I want the smallest feasible hedge in whole USD, so that I keep as much upside as my loss budget allows.
22. As an LP whose LP position already meets the loss budget, I want the planner to say a zero hedge is enough, so that I don't pay for protection I don't need.
23. As an LP, I want feasibility to include surviving the symmetric upside scenario, so that I'm never shown a hedge that would be liquidated by an equal rally.
24. As an LP whose loss budget can't be met, I want the best achievable endpoint loss and its gap to my loss budget, so that I can decide whether to loosen it.
25. As an LP, I want to know which constraint blocks me (the loss budget itself, or surviving the upside within my collateral cap), so that I know whether to change my loss budget or add collateral.
26. As an LP, I want to see how much collateral the hedge would hold, and why it may be less than my cap, so that I understand the 1.1x minimum-leverage rule.
27. As an LP, I want the hedge's leverage and liquidation price, so that I know how much room it has.
28. As an LP, I want to know that 250x, 1.1x and $10 are Jupiter interface limits rather than on-chain rules, so that I can weigh them correctly.

### Scenarios and costs

29. As an LP, I want decline, flat and upside results side by side for the LP position alone and with the hedge, so that I can see the cost of protection.
30. As an LP, I want to see my token balances at each range boundary, so that I understand why a fixed hedge over- or under-covers as price moves.
31. As an LP, I want the opening fee, closing fee, linear price impact and additive price impact shown as separate lines, so that I can check each one.
32. As an LP, I want to see the borrow rate, its source fields and the total borrow carry over my horizon, so that I can check the holding cost.
33. As an LP, I want to see the cumulative borrow cost at which my plan would exceed its loss budget, so that I know how much rate risk I'm carrying.
34. As an LP, I want to see that hedges pay no funding on this market, so that I understand why borrow is the only holding cost.
35. As an LP, I want to see which price the hedge entry uses (Edge oracle or whirlpool fallback), so that I know when the oracle wasn't trusted.

### Replay

36. As an LP, I want to replay a historical path for my selected horizon using the recorded starting point and hedge, so that I can see how the plan would have behaved on observed prices.
37. As an LP, I want to choose between the latest complete window, the largest SOL rally and the largest SOL decline in the last 90 days, so that I can stress both protection and survival.
38. As an LP, I want each window's start and end dates shown, so that I can reproduce and discuss it.
39. As an LP, I want unhedged and hedged value curves over the window, so that I can compare them visually.
40. As an LP, I want the worst observed drawdown and the endpoint loss for each completed curve, so that I can tell an uncomfortable path from a bad finish.
41. As an LP whose hedge breaches, I want the breach time, price and remaining collateral, so that I know exactly when protection would have ended.
42. As an LP, I want the hedged curve to stop at the breach while the unhedged curve continues, so that I see the real consequence.
43. As an LP, I want the smallest extra collateral that would have avoided every observed breach, so that I can size my collateral cap.
44. As an LP, I want to be told when no extra collateral could help because it would push leverage below 1.1x, so that I know I'd need a different hedge size.
45. As an LP, I want the original failed plan kept visible next to any adjusted figures, so that I don't lose track of what I first proposed.
46. As an LP, I want survival described as "no breach observed" with the actual sampling resolution, so that I can interpret the result at its available granularity.
47. As an LP, I want to know that replay uses the CoinGecko pool price in place of the oracle and holds the borrow rate constant, so that I understand its assumptions.

### Data quality and reproducibility

48. As an LP, I want each unavailable result named with its reason, so that I can still use everything else.
49. As an LP, I want stale on-chain data or a stale oracle flagged, so that I don't act on old numbers.
50. As an LP, I want a replay window with thin price coverage to be disabled with its coverage figure shown, so that a gappy history never produces a false "survived".
51. As an LP, I want 5- or 15-minute candles used as a labelled fallback when 1-minute data is unavailable, so that I still get a replay but at a stated resolution.
52. As an LP, I want to reopen a saved report offline and reproduce its calculation results and price-source labels, so that I can share and verify it.
53. As an LP, I want CoinGecko attribution shown with the price data, so that sources are clear.

### Calculator, limitations and submission

54. As a first-time visitor, I want editable example values for my loss budget and collateral cap, so that I can see a sizing result immediately.
55. As an LP, I want changes to the decline or horizon to preserve my edited USDC inputs, so that I can compare scenarios against the same budget and cap.
56. As an LP, I want the sizing result beside its controls on wide screens, so that I can see what changes as I edit.
57. As an LP, I want to know if even a higher collateral cap would leave my loss budget unreachable within the exposure ceiling, so that I can judge whether adding collateral would help.
58. As an LP, I want the future closing fee labeled as an estimate at recorded venue conditions, so that I can see which costs depend on that assumption.
59. As an LP, I want the omitted minimum-interest fee disclosed beside the borrow estimate for every horizon, so that I can assess the potential cost difference.
60. As an LP, I want to see the hedge's drawdown through the last close before breach and an unavailable endpoint, so that I can distinguish observed holding-period performance from an unrealized result.
61. As an LP, I want to switch replay windows without refreshing the starting point, so that each path tests the same hedge.
62. As an LP reopening a report, I want to see the recording age separately from freshness at capture, so that I can reproduce the original verdict and know how old its inputs are.
63. As a judge, I want a deployed Calculator and a short walkthrough of the real recorded example, its sizing result and its observed replay outcome, so that I can verify the submission.

## Implementation Decisions

### Modules

- **Recorded inputs**: one serialisable record holding everything a report depends on:
  - the slot and block time
  - the raw bytes of every on-chain account read
  - the candle series per window, with their resolution and source
  - the time the inputs were fetched

  Live reads and saved reports produce the same shape. Together with the user parameters, this record supplies every input to the report builder.
- **Recorded example**: capture a real, positive-liquidity, in-range LP position with its Whirlpool, tick arrays and venue accounts in one mainnet batch. Record its address and the batch context slot.
- **Chain snapshot reader** (adapter): given a Position account address or position NFT mint, it resolves the Position account (a mint goes through the PDA `["position", mint]`). It then fetches these accounts in a single batched read so they share a slot:
  - the Position and its Whirlpool
  - the two tick arrays holding the range bounds
  - the JLP pool, the SOL custody and the USDC custody
  - the SOL Edge oracle account

  It uses read-only `@solana/kit` RPC. There is no wallet connection and nothing is signed.
- **Candle provider** (adapter): fetches CoinGecko Analyst onchain pool OHLCV for the LP position's whirlpool.
  - Request with `currency=token&token=base` to get SOL priced in USDC (the default is USD), and with `include_empty_intervals=true`.
  - Page with `before_timestamp`, at most 1000 candles per request. A 7-day window at 1 minute takes 11 requests.
  - The 90-day scan for the rally and decline windows takes about 130 requests. It is cached per pool for 24 hours.
- **Server route**: a thin server endpoint holds the CoinGecko key and a private RPC URL and proxies the two adapters. No secrets reach the browser.
- **LP position model** (pure): decodes and validates the Orca accounts, reconstructs token balances from liquidity, range and price, values the LP position in USDC at any price, and computes uncollected fees with Orca's core fee-quote helper.
- **Venue model** (pure): decodes the Jupiter JLP accounts and provides fees, borrow carry, liquidation condition, liquidation price and leverage limits for a given hedge.
- **Hedge sizer** (pure): searches hedge sizes and returns either the smallest feasible hedge or the best achievable result with its binding constraint.
- **Replay engine** (pure): runs the LP position and the hedge over a candle path and returns both curves, drawdowns, endpoint loss, breach details and the extra-collateral estimate.
- **Report builder** (pure): the single public entry point and test seam. It takes recorded inputs plus user parameters (decline, horizon, loss budget, collateral cap, replay window) and returns the complete report.
  - The report covers: starting point, sizing result, scenarios, fee breakdown, borrow figures, replay results, data-quality status and the reason for each unavailable result, sources and attribution.
- **Report UI**: renders the report and its inputs. It shares the pure modules with the server, so it recalculates on the client as inputs change.
  - Use the Calculator layout selected from the prototype. On wide screens, keep the inputs beside the sizing result so the LP can see the effect of each change.

### LP position rules

- **Owner and pair checks**: accept the position only if:
  - it is owned by the Orca Whirlpool program
  - its whirlpool matches the pool it links to
  - the pool's token A is wSOL and token B is USDC

  Any fee tier is accepted. Both SPL Token and Token-2022 position NFTs are accepted.
- **Out of scope**: position bundles and wallet scanning.
- **Uncollected fees**: display only, never used in sizing. If the tick arrays can't be read, only that figure is unavailable.
- **Future LP fee income**: assumed to be zero.

### Scenario and sizing rules

- **Defaults**: a 10% decline over seven days. Accept whole-day horizons from 1 through 30 inclusive. Initialize the editable USDC loss budget at 3.5% of starting LP position value and the collateral cap at 5%. Label these as example inputs and preserve edits across decline or horizon changes.
- **Endpoint loss**: measured against the starting LP position value. It includes hedge P&L and all modeled costs, and excludes collateral principal.
- **Starting prices**: apply each percentage move separately to the Whirlpool price for LP valuation and the accepted oracle entry price for the hedge. With fallback, both start at the Whirlpool price. Flat produces zero trading P&L before costs.
- **Upside scenario**: the decline mirrored, so +10% when the decline is 10%.
- **Hedge sizes tried**: whole USD. Start at $0, then go from $11 upward in $1 steps, up to the LP position's current SOL exposure valued in USD. $11 is the first candidate tested. Opening fees can leave it below the minimum.
- **Collateral**: for a hedge of a given size, collateral = min(collateral cap, size ÷ 1.1), less opening fees.
- **Feasibility**: a hedge is feasible when all three hold:
  - it meets the loss budget in the decline scenario after costs
  - its leverage is between 1.1x and 250x, with at least $10 collateral after opening fees (a conservative planner convention)
  - it has no breach at the end of the upside scenario after borrow carry
- **Entry minimum**: evaluate the zero hedge first. If it misses and the cap cannot fund 10 USDC after opening fees, report the unhedged loss, its gap to the budget and the entry minimum.
- **Result**: the smallest feasible size. Otherwise, show the best surviving endpoint loss and its gap to the loss budget. Also evaluate the best loss attainable within the starting SOL exposure ceiling with sufficient collateral. If that still misses, explain that increasing the collateral cap alone cannot meet the budget, even when the current cap also limits the hedge.

### Venue rules (Jupiter Perpetuals JLP market only; see ADR 0001)

- **Accounts**:
  - program `PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu`
  - JLP pool `5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq`
  - SOL custody `7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz`
  - USDC custody `G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa`
- **Excluded**: the GUM Beta markets, which charge funding.
- **Entry price**: the SOL Edge oracle (`dovesAgOracle` account `FYq2BWQ1V5P1WFBqr3qB2Kb5yHVvSv7upzKodgQE5zXh`, owner `DoVEsk76QybCEHQGzkvYPWLQu9gzNoZZZt3TPiL597e`).
  - Its layout is unpublished. The observed layout is a u64 price at byte 168, an i8 exponent at 176 and an i64 publish time at 177.
  - Validate the owner and the data length. Fall back to the whirlpool price, with a label, if the oracle price is stale, missing, malformed, or differs from the whirlpool price by more than 1%.
  - Keeper fill delay and slippage are not modeled.
- **Fees**: applied on both open and close.
  - Base fee: the SOL custody's `increasePositionBps` / `decreasePositionBps` (6 bps each on 2026-12-10).
  - Linear impact: express the hedge size in six-decimal USD units before applying ceil(size × 10000 ÷ `tradeImpactFeeScalar`) bps. Verify the units and rounding against independent worked examples.
  - Additive impact: from the custody's `priceImpactBuffer` and the snapshot's net imbalance. Validate which ring entries are active and their ordering before using the recorded imbalance. Estimate the future closing fee using the recorded venue conditions, label it as an estimate and itemize its components. When additive impact cannot be calculated, identify the unavailable fee and withhold dependent sizing verdicts. Keep independent LP-alone figures available.
  - Cap: the combined total is capped at `maxFeeBps` (100). Each component is reported separately.
- **Borrow**: hedges pay borrow on full size at the USDC custody rate and receive no funding.
  - Utilization = (`assets.locked` + `debt`÷1e9) ÷ (`assets.owned` + `debt`÷1e9).
  - Annual rate from `jumpRateState`: up to the target utilization, min + (target − min) × util ÷ targetUtil; above it, target + (max − target) × (util − targetUtil) ÷ (1 − targetUtil).
  - Hourly rate = annual ÷ 8760, without compounding.
  - The current rate is held constant over the horizon and in replay. On 2026-12-10 it was ~4.49% APR at 47.55% utilization.
- **Breach**: the first sampled point where collateral + marked short P&L − estimated base and linear close fees − accrued borrow ≤ size ÷ 500. The liquidation price comes from the same condition.
- **Limits**: 500x liquidation leverage is on-chain (`pricing.maxLeverage` = 5,000,000, where 10,000 = 1x). The 250x maximum, 1.1x minimum (which also caps collateral) and $10 minimum collateral are labelled "Jupiter interface limits".

### Replay rules

- **Windows**: the latest complete window matching the horizon, plus the largest SOL rally and the largest SOL decline among eligible windows of that length in the last 90 days for the exact Whirlpool. Rank by final close divided by first open minus one. Show each preset’s dates and return.
- **Resolution**: 1-minute candles. 5- and 15-minute candles are a labelled fallback. The resolution appears next to every survival claim.
- **Anchoring**: apply the historical percentage move from the first candle’s open separately to the two starting prices used in scenarios. The CoinGecko pool price drives the LP position's balances and also stands in for the oracle in hedge P&L and breach checks. This proxy is labelled.
- **Fixed inputs**: liquidity, range and hedge size stay fixed throughout.
- **On the first breach**: check each candle high for a short breach with borrow accrued through the end of its interval. Use the same clock for the extra-collateral estimate. Report the candle interval, high price and remaining collateral. Draw value curves from closes. End the hedged curve at the preceding close and continue the unhedged curve. Report hedged drawdown only through the last held close and mark hedged endpoint loss unavailable.
- **Extra collateral**: estimate the smallest extra collateral that avoids every observed breach. If that would breach the 1.1x minimum, report "not achievable at this size". Keep the original plan visible.
- **Survival wording**: "no breach observed" at the stated resolution.

### Data quality rules

- **Per input**: freshness and coverage are checked separately for each input. A failed input disables only the results that depend on it.
- **On-chain snapshot**: fresh if its block time is less than 60 seconds before the recorded fetch time. Reopening the report uses that same comparison.
- **Oracle**: fresh if its publish time is within 30 seconds of the snapshot block time.
- **Replay window**: usable if at least 95% of the expected intervals have volume above zero and no gap exceeds 15 minutes. Treat empty intervals as gaps for coverage and breach checks. Skip their carried-forward highs. Display coverage beside every survival result.
- **Recorded inputs**: evaluate freshness against the original capture: compare the oracle publish time with the snapshot block time, including on reopen. Preserve the original price source and fallback reason; display recording age separately.
- **Attribution**: "Powered by CoinGecko API", linked to coingecko.com/en/api, shown with sources and timestamps.
- **Untrusted data**: all account data is untrusted. Validate the owner program, data length and discriminator before decoding.

## Testing Decisions

- **One seam: the report builder.** Each test supplies recorded inputs and user parameters, and asserts only on the returned report as the LP would see it. Tests never reach into the sizer, replay engine or decoders directly, so those stay free to change.
- **Fixtures**: recorded inputs captured from mainnet (real account bytes plus candles), plus hand-edited variants for edge cases. Expected values come from independently worked examples, such as a spreadsheet or hand calculation, never from the code under test.
- **Adapters**: the chain reader and candle provider are thin and are not tested through the seam. A small number of smoke checks against live endpoints confirm they still produce valid recorded inputs.
- **Prior art**: the throwaway Calculator prototype provides candidate scenarios, including a candle high that breaches while its close survives. Derive expected report values independently. This is the first production test suite.

What the tests must cover:

- **Starting point**:
  - Reconcile starting balances against the Orca accounts.
  - Check balances below, inside and above the range.
  - Resolving the same LP position by account and by mint gives identical reports.
  - Changing the collateral cap leaves the starting LP position value unchanged.
- **Sizing**:
  - Cover the zero hedge, the smallest feasible hedge, and an unattainable loss budget, with the binding constraint reported correctly in each case.
  - For a positive feasible size, verify that every smaller eligible size fails. Include the first whole-dollar size that clears the post-fee entry minimum.
  - When zero misses and the cap cannot fund the post-fee minimum, check the unhedged loss, budget gap and entry-minimum explanation.
  - Exercise the collateral cap, the 1.1x collateral ceiling, the $10 minimum and the exposure ceiling independently.
  - Include a hedge that meets the loss budget but fails upside survival.
- **Costs**:
  - Check each fee component, the 100 bps cap, borrow carry over the horizon, flat-case carry, the borrow break-even, the liquidation price and the utilization-to-rate curve on both sides of the target.
- **Oracle**:
  - With distinct accepted Whirlpool and oracle starting prices, verify that a flat scenario preserves LP value and produces zero hedge trading P&L before costs.
  - Cover a fresh oracle, a stale oracle, a malformed oracle account and a >1% divergence, each producing the right label.
- **Replay**:
  - Use a labeled fixture where the high reaches maintenance exactly after end-of-interval borrow and the close would survive. Check the interval marker, held-period drawdown and unavailable hedged endpoint. The real recorded demo may show survival.
  - Verify the breach details, the stopped hedged curve, the continuing unhedged curve, the extra-collateral estimate and the "not achievable at this size" case.
- **Data quality**:
  - Withhold or stale-date each input in turn, and verify exactly which results become unavailable and why.
  - Thin coverage or a gap over 15 minutes disables only replay.
  - A fallback resolution is labelled.
- **Reproducibility**: the same recorded inputs and parameters produce identical reports.

## Out of Scope

- Order placement, signing, custody and wallet connection
- Automatic rebalancing or dynamic hedging, since the hedge size is fixed for the horizon
- Multi-venue routing, other perp venues and the Jupiter GUM Beta markets
- Cross-margin portfolios and realized wallet P&L attribution
- Position bundles and scanning a wallet for positions
- Pairs other than SOL/USDC, and DEXs other than Orca
- Modeling keeper fill delay, slippage, and future LP fee income
- Borrow-rate history (none is published), so the rate is held constant
- Guaranteeing survival between sampled prices

## Further Notes

Show the observed outcome of the eligible recorded replay. Protect the real recorded example, Calculator and latest-week replay. If time is tight, defer ticket 08 first and ticket 10 second. Ticket 11 covers deployment and the submission write-up.

- **Inferred from live data, not documented**: Jupiter's perps program is closed source. These were inferred on 2026-12-10, and each snapshot records the field values behind them so they can be revisited:
  - borrow accrues as the change in `cumulativeInterestRate` × size ÷ 1e9
  - `debt` is scaled by 1e9; the resulting utilization matches `perps-api.jup.ag/v1/jlp-info` exactly
  - the Edge oracle byte layout
  - the liquidation check reads `pricing.maxLeverage`
  - opening and impact fees come out of the deposit
  - the borrow estimate excludes `minInterestFeeBps` (5, with a 60-second grace period). Disclose this beside the borrow estimate for every horizon
- **Pool facts on 2026-12-10**: Orca pool `Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE` has token A wSOL and token B USDC, tick spacing 4 and a 0.04% fee. Its 1-minute CoinGecko coverage was complete over the prior seven days and the last 1000 minutes.
- **Analyst key**: already in hand. Check rate limits and credits via the key-info endpoint before the 90-day scan.
- **Sequencing**: implementation order is not fixed. The report-builder seam defines acceptance without prescribing which artifact ships first.
