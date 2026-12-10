# LP hedge planner prototype findings

Session A · 10 December 2026 UTC

The proposed 1.1× minimum leverage did not make upside survival broadly infeasible in the sampled retail cases. A 10% SOL rise over seven days did rule out some hedges when the collateral cap was under 5% of LP position value. The current spec’s breach equation omits the short’s adverse marked P&L, so it misses those cases. A real Orca minute replay also showed how a hedge can breach during a rally in a week that ends down 9.20%.

[Interactive report](prototype/report.html) · [Results](prototype/results.json) · [Session B handoff](session-b-handoff.md)

## 1. Sizing and upside survival

The grid contains 225 cases with LP position values of 500, 2,000 and 5,000 USDC, range widths of ±2%, ±10% and ±25% around the 59.62198999 USDC/SOL Edge price, loss budgets of 0%, 3%, 5%, 8% and 10% of starting value, and collateral caps of 1%, 2.5%, 5%, 10% and 20%. It uses synthetic in-range liquidity with real recorded venue parameters and standard concentrated-liquidity balances. A prior public RPC capture established the correct Orca pool state at 09:51:13 UTC on Dec 10, with a 59.77059543 USDC/SOL price, tick −28,174, tick spacing 4 and active liquidity 305,836,833,754,288. The accessible captures lack a real in-range LP position and the pool capture lacks raw bytes and a context slot. The grid cannot verify the end-to-end sizing result on an actual LP position.

| Collateral cap as % of LP position value | Zero hedge meets budget | Positive hedge meets budget | Budget unattainable without upside screen | Upside screen prevents meeting budget |
| --- | ---: | ---: | ---: | ---: |
| 1% | 15 | 2 | 18 | 10 |
| 2.5% | 15 | 6 | 12 | 12 |
| 5% | 15 | 18 | 12 | 0 |
| 10% | 15 | 18 | 12 | 0 |
| 20% | 15 | 18 | 12 | 0 |
| Total | 75 | 62 | 66 | 22 |

Without the marked short P&L, the formula classifies all 22 upside failures as feasible. The remaining 66 include entry-ineligible cases such as a $5 collateral cap below the $10 interface minimum. The report needs a separate reason for entry ineligibility and should preserve evidence when several constraints bind.

For a short, include marked short P&L when calculating effective collateral. With a shared price anchor the prototype uses `size × (1 − price / entryPrice)`. Effective collateral then equals deposit minus opening fees plus marked P&L minus accrued borrow and the included estimated close fees. Compare that with `size / 500`. The venue documents base and linear close fees in the liquidation formula and excludes additive close impact. Session B should settle equality and mark conventions. [Jupiter liquidation](https://docs.jup.ag/user-docs/trade/perps/liquidation.md)

For the 10% rise over seven days and the recorded rates, this requires a gross deposit of about 10.43% of hedge size. A 650 USDC hedge needs approximately 67.77 USDC. At a gross deposit ceiling of `size / 1.1`, the estimated adverse move it can absorb before costs and maintenance take their share is about 90.9%, or about 90.5% after those deductions in this setup. The meaningful constraint in this grid was the user’s collateral cap. Jupiter’s FAQ specifies a $10 minimum without specifying how opening fees affect the check. At a gross deposit of 10 USDC an 11 USDC hedge leaves 9.9923 USDC after fees, while a 12 USDC hedge under the 1.1× ceiling leaves 10.90069. The prototype uses the post-fee check. [Jupiter Perps FAQ](https://docs.jup.ag/user-docs/trade/perps/faq.md#is-there-a-minimum-position-size-or-minimum-collateral)

A 2,000 USDC LP position, 70 USDC budget and 100 USDC collateral cap illustrate how the range affects the result. All figures below are USDC and positive values denote loss.

| Range width | Hedge size shown | Decline LP loss | Decline combined loss | Flat combined loss | Upside combined loss |
| --- | ---: | ---: | ---: | ---: | ---: |
| ±2% | 959, best surviving | 190.77 | 97.04 | 2.17 | 88.22 |
| ±10% | 808, smallest feasible | 148.94 | 69.97 | 1.83 | 36.20 |
| ±25% | 411, smallest feasible | 110.13 | 69.96 | 0.93 | −26.22 |

At ±2%, the 990 USDC entry exposure ceiling would still leave 94.01 USDC of endpoint loss and that hedge breaches in the upside scenario. At ±10%, the unhedged LP gains 46.42 USDC on a 10% rise. A feasible hedge can turn that gain into a loss without breaching, so show the upside row even for feasible results. The 807 USDC hedge leaves 70.06 USDC in endpoint loss and misses the 70 USDC budget.

The fee calculation uses 6 bps base per action, 1 bp linear impact per action at retail sizes, a `3_750_000_000_000_000` scalar with size in six-decimal USD units, and a 100 bps cap. Summing the recorded SOL impact ring gave +12,371.77 USD, well under the $1 million configured skew threshold in these cases. The prototype uses that sum as a snapshot approximation. Ring expiry/order and the imbalance or fees at a future close were unverified. [Jupiter fee formula](https://docs.jup.ag/user-docs/trade/perps/fees.md), [Jupiter custody layout](https://developers.jup.ag/docs/perps/custody-account.md)

## 2. Replay and presets

The exact Orca pool fixture covers Dec 3 09:38 through Dec 10 09:38 UTC. All 10,080 completed minute bars had positive volume and were contiguous. The price rose as much as 7.98% from the first open and finished down 9.20% at the last close. The prototype replays a fixed 650 USDC hedge against a synthetic 2,000 USDC LP position with a ±10% range. It measures returns relative to the window’s first open and applies them to the Edge starting price. [Powered by CoinGecko API](https://www.coingecko.com/en/api)

| Collateral cap, USDC | Breach with minute highs | Additional collateral needed, USDC |
| --- | --- | ---: |
| 25 | Yes | 29.16 |
| 40 | Yes | 14.16 |
| 50 | Yes | 4.16 |
| 52.90 | Yes | 1.26 |
| 68, 100, 250, 1,000 | No | 0.00 |

Additional amounts round up to the cent. The largest modeled gross deposit requirement was 54.15171 USDC, within the fixed hedge’s 1.1× deposit ceiling. At a 50 USDC cap the first high-side breach is in the Dec 3 22:17 UTC candle at a proxy of 64.00946 USDC/SOL, where effective collateral is 1.21547 against 1.30 USDC of maintenance. A close-only replay flags Dec 3 22:27 and estimates 2.82 USDC extra; at a 52.90 cap it detects no breach. A candle time is the bucket start and a candle high is a pool price proxy for the oracle. The prototype accrues interest through the candle close for this intraminute test. The observed replay did not exercise an unattainable additional-collateral estimate.

At 68 USDC the fixed hedge survives both this replay and the 10% upside scenario. The replay ends with a 132.81 USDC endpoint loss for the LP alone and 74.50 USDC combined. Peak-to-trough drawdowns were 409.16 and 236.29 USDC respectively. For the 50 USDC cap, only the held-period hedged drawdown is available. Exclude the breached candle’s close from the hedged series and withhold its endpoint result. The breach example deliberately uses a fixed hedge below the scenario’s survival threshold. The fixture’s 7.98% rally is too small to test a breach on a hedge with collateral sufficient for the modeled 10% rise.

Only one exact Orca minute week is available, so the 90-day rank remains unverified. An independent daily SOL/USD proxy from 90 consecutive closes found Sep 15–22 (+22.37%) and Nov 7–14 (−21.67%) as the largest rally and decline. A second daily source independently found the same broad intervals, with the rally dated Sep 16–23 (+22.34%) and the decline Nov 7–14 (−21.72%). Those are plausible candidates for an exact-pool replay. Close-label conventions affect the displayed dates, and daily market prices cannot establish the exact minute boundaries or pool coverage. [Maketo historical SOL returns](https://maketo.com/solana/historical-returns/2026), [ChainRegistry SOL history](https://chainregistry.net/coins/solana/history)

## 3. Report hierarchy

The standalone file has three layouts. Lead with the decision-first layout. Keep a compact LP starting point and controls above the result, then put the smallest feasible hedge or the binding constraint beside the decline loss and budget. For an infeasible case, show the best surviving hedge and how far it misses. The scenario table should use aligned values and explicitly indicate gains and losses. Expand the fees on demand and keep the assumptions adjacent to the rows they affect.

Keep the replay below the scenarios with its data source, dates, and breach details next to the chart. Stop the hedged line at breach and retain the LP-alone line to the endpoint. Disable unavailable results in place, with a specific reason. Surface the synthetic LP provenance in the starting point. The calculation and layout-toggle script was exercised locally through a DOM harness for feasible, zero, cap-limited, breach and unavailable states. Playwright’s browser processes aborted in this sandbox, so visual layout and responsiveness remain unverified.

## 4. Codec and borrow checks

The decoder exercised `@solana/kit` 8.6.0 codecs on recorded mainnet account bytes. The Edge account at slot 479,756,919 was 394 bytes and matched the recorded owner and discriminator `70f98bd9d7d0f936`. Offsets 168, 176 and 177 decoded respectively as LE u64 price 5,962,198,999, signed i8 exponent −8 and LE signed i64 time 1,796,896,564, equivalent to 59.62198999 USDC/SOL at Dec 10 09:56:04 UTC. The independently recorded 09:55–09:56 Orca candle closed at 59.68003850 USDC/SOL, a difference of −0.097%. The earlier pool snapshot price differed by −0.249%. This checks the offsets against plausible independent prices. The recorded accounts are from different slots and do not verify the unpublished layout across versions, oracle cadence, or the same-slot fallback.

USDC custody at slots 479,756,864 and 479,757,295 gave a `cumulativeInterestRate` rise from 256,803,199 to 256,803,260 across 42 seconds of custody time. Applying the 1e9 index scale gives 4.580% annualized drift. The estimated APR from the jump curve was 4.491% then 4.492%, or about 59.81 index units over the observed interval versus 61 observed. Utilization was 47.55% to 47.56% after normalizing `debt` by 1e9 before adding it to the `locked` and `owned` calculation. Ignoring debt gives about 0.85% APR, inconsistent with the observed growth. A single short interval checks the scale and approximate curve. The recorded custody also has a 5 bps minimum-interest field and a 60-second grace period, which the prototype omits per the spec. It could matter at short horizons. [Jupiter custody layout](https://developers.jup.ag/docs/perps/custody-account.md), [Solana Kit codecs](https://github.com/anza-xyz/kit/blob/HEAD/docs/content/docs/concepts/codecs.mdx)

## Reproducing the prototype

Open [report.html](prototype/report.html) in a browser, or rebuild it and the JSON using `node .scratch/lp-hedge-planner/prototype/experiment.mjs --build` from the workspace root. Run `node .scratch/lp-hedge-planner/prototype/decode.mjs` with `@solana/kit` available, or set `PROTOTYPE_KIT_BUNDLE` to an installed Kit development bundle. Raw public custody/oracle and candle captures are under [fixtures](prototype/fixtures/). The optional `--live` decoder reads `SOLANA_RPC_URL` and `ORCA_POSITION` from the environment and verifies the selected position. Its network path could not run in this session. Terminal DNS was restricted and automatic approval review rejected escalation for the network checks and Context7.
