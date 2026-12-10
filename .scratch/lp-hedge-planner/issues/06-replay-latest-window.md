# 06: Replay over the latest window

**What to build:** The LP sees a historical replay over the latest complete window matching the horizon. It compares the LP position with and without the sized hedge. A candle provider behind the server route fetches CoinGecko Analyst pool OHLCV. It requests SOL priced in USDC (`currency=token&token=base`), requests empty intervals filled, pages with `before_timestamp`, and falls back to 5- or 15-minute candles with a label. Candles are stored in the recorded inputs.

Historical percentage moves are applied to the recorded starting prices. Liquidity, range and hedge size stay fixed. The pool price drives the LP position's balances and stands in for the oracle in hedge P&L, and this proxy is labelled. The borrow rate is held constant, with that assumption stated. The report shows both curves, the worst observed drawdown, the endpoint loss, window dates, resolution, sources and "Powered by CoinGecko API" attribution.

**Blocked by:** 05.

**Status:** ready-for-agent

- [ ] A recorded candle path produces hedged and unhedged curves that match a worked example.
- [ ] Curves use candle closes. Each complete curve reports its drawdown and endpoint loss. A breached hedge reports drawdown over its observed holding period and marks its endpoint unavailable.
- [ ] Window start and end dates and the resolution are shown. A fallback resolution is labelled.
- [ ] The oracle-proxy and constant-borrow assumptions are stated in the report.
- [ ] The CoinGecko key never reaches the browser, and attribution is shown.
- [ ] A smoke check against the live API returns SOL priced in USDC for the example pool.
- [ ] Rebase the historical return separately onto the starting Whirlpool and accepted hedge prices.
- [ ] Require at least 95% of expected intervals with positive volume and no gap over 15 minutes. Count filled empty intervals as gaps and skip their carried-forward highs. Show coverage and the reason when replay is unavailable. Preserve scenario results.
- [ ] Use each eligible candle high and borrow through the end of its interval to check for breach. A fixture whose high reaches maintenance exactly while its close survives must mark that first interval, high price and remaining collateral.
- [ ] At breach, end the hedged curve at the preceding close and continue the LP-alone curve. For a surviving hedge, display “no breach observed” beside the sampling resolution and coverage.
