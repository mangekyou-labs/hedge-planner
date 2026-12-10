# 05: Smallest feasible hedge

**What to build:** The hand-entered hedge size is replaced by a sizing result. The planner tries $0, then $11 upward in $1 steps, up to the LP position's current SOL exposure. It returns the smallest feasible hedge. A hedge is feasible when it meets the loss budget in the decline scenario after costs, satisfies the leverage and collateral limits, and has no breach at the end of the upside scenario after borrow carry. When nothing qualifies, the report shows the best surviving endpoint loss, its gap to the loss budget and the constraints that explain it. If a zero hedge misses and the cap cannot fund the post-fee minimum, show the unhedged loss, the gap and that entry constraint.

**Blocked by:** 04.

**Status:** ready-for-agent

- [ ] In the Calculator layout on wide screens, the LP can adjust inputs and see the updated sizing result beside them.
- [ ] When the unhedged LP position already meets the loss budget, the result is a zero hedge.
- [ ] For a positive feasible result, verify that all smaller eligible whole-dollar sizes fail. Include the first size that clears the post-fee entry minimum.
- [ ] An unattainable loss budget reports the best loss, the gap and the binding constraint.
- [ ] A hedge that meets the loss budget but fails upside survival is rejected, with "upside survival" as the reason.
- [ ] The $10 gate uses collateral after opening fees. With a $10 gross deposit and positive opening fees, the $11 candidate fails.
- [ ] The collateral cap, the 1.1x collateral ceiling, the $10 minimum and the exposure ceiling are each exercised independently.
- [ ] If the best surviving hedge misses the budget, show its gap. If even sufficient collateral cannot close that gap within the exposure ceiling, explain why raising the cap alone cannot meet the budget.
