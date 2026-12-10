# 04: Hedge costs and liquidation for a given hedge size

**What to build:** The LP enters a hedge size by hand (temporary until ticket 05) and a collateral cap. The scenarios gain a hedged column built from the Jupiter Perpetuals JLP venue model (see ADR 0001). It covers:

- **Collateral**: min(collateral cap, size ÷ 1.1), less opening fees.
- **Fees**, shown as separate lines and applied on both open and close:
  - base open and close fees from the SOL custody
  - linear impact from `tradeImpactFeeScalar`
  - additive impact from `priceImpactBuffer` and the snapshot imbalance
  - a cap on the total at `maxFeeBps`
- **Borrow**: the rate comes from USDC custody utilization on the `jumpRateState` curve, with `debt` scaled by 1e9. Show the rate with its source fields, the borrow carry over the horizon and the borrow break-even. Note that hedges receive no funding.
- **Liquidation**: the condition is collateral + marked short P&L − estimated base and linear close fees − accrued borrow ≤ size ÷ 500, and the liquidation price comes from it. Show leverage too.
- **Limits**: 250x maximum leverage, 1.1x minimum and $10 minimum collateral, labelled "Jupiter interface limits".
- **Entry price**: the Edge oracle price. Validate the owner and length, and fall back to the whirlpool price, with a label, when the oracle is stale, malformed, missing or differs by more than 1%.

**Blocked by:** 03.

**Status:** resolved

- [x] Each fee component and the cap match worked examples at $500, $5k and $50k, and at a size where the cap binds.
- [x] The borrow rate matches worked examples on both sides of the target utilization. Carry over the horizon and flat-case carry are correct.
- [x] The borrow break-even (the cumulative cost at which the loss budget is exceeded) is correct.
- [x] The liquidation price and condition match a worked example. A mark exactly at maintenance counts as a breach under the planner convention.
- [x] Collateral is capped at size ÷ 1.1. Sizes that break the 250x, 1.1x or $10 limits are flagged, labelled as interface limits.
- [x] Fresh, stale, malformed and divergent oracle fixtures each produce the correct entry price and label.
- [x] Changing the collateral cap does not change the starting LP position value.
- [x] A flat scenario preserves the Whirlpool LP valuation and gives zero hedge trading P&L before costs even when the accepted oracle entry differs. With fallback both start at the Whirlpool price.
- [x] Label future closing fees as estimates at recorded venue conditions and show their components. An unavailable additive impact estimate disables dependent sizing verdicts while preserving LP-alone results.
- [x] Display the omitted minimum-interest fee beside the borrow estimate at every horizon.
- [x] Use six-decimal USD size units for linear impact. Verify rounding and the fee cap against independently worked amounts.
- [x] Check the active impact-ring entries and their ordering before using recorded imbalance. If skew cannot be established, identify the missing estimate and withhold dependent results.
- [x] Compare oracle publish time to snapshot block time using the 30-second freshness limit. Display the price source and specific fallback reason.

## Answer

The Calculator compares the LP position alone with a fixed hedge entered in USD. It shows separate open and estimated close fee components, collateral after opening fees, Jupiter interface limits, the horizon liquidation price, and the borrow inputs and costs. Unavailable additive impact leaves the LP outcomes, base and linear fees, and borrow figures visible when those inputs are available.

The report-builder tests use independent fee and borrow examples, a signed impact ring crossing a circular boundary, and a mark exactly at maintenance. The recorded example's Calculator passed a DOM interaction smoke test. Chromium and local HTTP binding were blocked by the sandbox, so responsive browser rendering remains unverified.

## Comments

The later Chromium walkthrough verified the integrated Calculator layout on phone, tablet and desktop. Ticket 05 superseded the manual size input and retained the fee, borrow and liquidation figures.
