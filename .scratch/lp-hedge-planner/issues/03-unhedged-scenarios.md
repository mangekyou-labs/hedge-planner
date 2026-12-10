# 03: Scenario inputs and the unhedged decline, flat and upside results

**What to build:** The LP sets a SOL decline and a horizon independently (defaults are 10% over seven days) and sets a loss budget in USDC. The report shows the endpoint loss of the LP position alone in three scenarios: decline, flat, and the mirrored upside. Endpoint loss is measured against the starting LP position value. It also shows token balances at each range boundary, so the LP sees how their mix of SOL and USDC changes. Results update as inputs change, and future LP fee income is assumed to be zero.

**Blocked by:** 01.

**Status:** resolved

- [x] The defaults produce results before the LP changes anything.
- [x] Decline, flat and upside endpoint losses match independently worked values, including declines that leave the range.
- [x] Balances at the range boundaries are shown and correct.
- [x] The report says whether the unhedged LP position already meets the loss budget.
- [x] Changing the decline or horizon updates the results without reloading the inputs.
- [x] Example loss budget and collateral cap open at 3.5% and 5% of starting value in editable USDC amounts. A 2,000 USDC LP position opens at 70 and 100 USDC respectively. Decline and horizon changes preserve edits.
- [x] Accept whole-day horizons 1 through 30 inclusive; default to seven days.

## Comments

The integrated report tests verify default inputs, independent budget and cap edits, range boundary balances and out-of-range losses against worked values. The Chromium walkthrough opened the example and recalculated after input edits.
