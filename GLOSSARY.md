# LP hedge planner

Language for planning a fixed perpetual short that hedges an Orca SOL/USDC liquidity position against a SOL decline.

## Positions

**LP position**:
The Orca SOL/USDC concentrated-liquidity position being evaluated, identified by its position account or position NFT.
_Avoid_: position (unqualified), LP, deposit

**Hedge**:
The single fixed-size SOL short on Jupiter Perpetuals proposed alongside the LP position. Zero is a valid hedge.
_Avoid_: short (unqualified), perp position, position

## Capital

**LP position value**:
The USDC value of the **LP position**’s SOL and USDC inventory at the price being evaluated. Uncollected fees are tracked separately.
_Avoid_: LP value, deposit value

**SOL exposure**:
The SOL inventory in the **LP position** at the starting price. Its USDC value sets the hedge size ceiling.

**Collateral cap**:
The most USDC the user is willing to deposit to back the hedge, separate from the LP position.
_Avoid_: margin, deposit, available collateral

**Collateral**:
The USDC actually backing a given **Hedge** after opening fees are taken.
_Avoid_: margin, deposit

## Outcomes

**Loss budget**:
The largest endpoint loss in USDC the user will accept for the chosen scenario.
_Avoid_: target, tolerance, max loss

**Endpoint loss**:
The loss measured against starting **LP position value** at the end of the horizon, including **Hedge** P&L and modeled costs, excluding collateral principal.
_Avoid_: drawdown, P&L

**Breach**:
The first observed point at which the hedge’s remaining collateral, including marked hedge P&L and modeled costs, reaches or falls below its maintenance requirement.
_Avoid_: liquidation (unless the venue's own event is meant), margin call
