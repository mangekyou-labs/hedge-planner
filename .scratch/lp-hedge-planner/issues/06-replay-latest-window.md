# 06: Replay over the latest window

**What to build:** The LP sees a historical replay over the latest complete window matching the horizon. It compares the LP position with and without the sized hedge. A candle provider behind the server route fetches CoinGecko Analyst pool OHLCV. It requests SOL priced in USDC (`currency=token&token=base`), requests empty intervals filled, pages with `before_timestamp`, and falls back to 5- or 15-minute candles with a label. Candles are stored in the recorded inputs.

Historical percentage moves are applied to the recorded starting prices. Liquidity, range and hedge size stay fixed. The pool price drives the LP position's balances and stands in for the oracle in hedge P&L, and this proxy is labelled. The borrow rate is held constant, with that assumption stated. The report shows both curves, the worst observed drawdown, the endpoint loss, window dates, resolution, sources and "Powered by CoinGecko API" attribution.

**Blocked by:** 05.

**Status:** resolved

- [x] A recorded candle path produces hedged and unhedged curves that match a worked example.
- [x] Curves use candle closes. Each complete curve reports its drawdown and endpoint loss. A breached hedge reports drawdown over its observed holding period and marks its endpoint unavailable.
- [x] Window start and end dates and the resolution are shown. A fallback resolution is labelled.
- [x] The oracle-proxy and constant-borrow assumptions are stated in the report.
- [x] The CoinGecko key never reaches the browser, and attribution is shown.
- [x] A smoke check against the live API returns SOL priced in USDC for the example pool.
- [x] Rebase the historical return separately onto the starting Whirlpool and accepted hedge prices.
- [x] Require at least 95% of expected intervals with positive volume and no gap over 15 minutes. Count filled empty intervals as gaps and skip their carried-forward highs. Show coverage and the reason when replay is unavailable. Preserve scenario results.
- [x] Use each eligible candle high and borrow through the end of its interval to check for breach. A fixture whose high reaches maintenance exactly while its close survives must mark that first interval, high price and remaining collateral.
- [x] At breach, end the hedged curve at the preceding close and continue the LP-alone curve. For a surviving hedge, display “no breach observed” beside the sampling resolution and coverage.

## Comments

The [bundled candle capture and provenance](../../../docs/replay-week-provenance.json) document the exact Whirlpool and 10,080 traded one-minute intervals. The integrated tests cover valuation, gaps, coverage, fallback metadata and breach behavior, and Chromium displayed the recorded week. The live Analyst check requires a server-side `COINGECKO_PRO_API_KEY` with access to pool OHLCV, API credits and outbound HTTPS. Run `npm run smoke:replay` to verify a usable example-pool window with SOL priced in USDC.

On 11 December 2026, `COINGECKO_PRO_API_KEY` was present in the saved local environment. `npm run smoke:replay` stopped at DNS resolution with `ENOTFOUND` for the CoinGecko provider host. The example-pool response and the key's access to pool OHLCV remain unverified.

At 06:59 UTC on 11 December 2026, `npm run smoke:replay` passed in the user's terminal. CoinGecko Analyst returned SOL priced in USDC for the exact example Whirlpool over a one-day window. The response contained all 1,440 expected one-minute intervals with no gaps and a final close of 57.612121 USDC per SOL.
