# LP Hedge Planner

**Track** · Trading & Financial Markets

**Public demo** · [Open the LP Hedge Planner](https://lp-hedge-planner.onrender.com)

An Orca SOL/USDC liquidity position takes on more SOL as the price falls through its range. The Calculator finds the smallest fixed Jupiter Perpetuals SOL short that meets a loss budget, fits the collateral cap, and survives a same-size rally at the scenario horizon. The replay checks whether the proposed hedge would also have held through a historical price path. The Calculator is read-only and requires no wallet.

## Walkthrough

1. Choose **Open example**. The real Orca position was recorded on Solana mainnet at slot **479,769,588** on **10 December 2026 at 10:41 UTC**. The position held **34.775589 SOL** and **1,291.67 USDC**, worth **3,367.93 USDC** before uncollected fees. Expand **Recording and sources** to inspect the source accounts and capture time.
2. Leave the default **10% SOL decline**, **7 days**, **117.88 USDC** loss budget and **168.40 USDC** collateral cap. The LP position alone would lose **247.76 USDC**. The smallest feasible hedge is a **1,329 USD** SOL short that brings the modeled loss to **117.87 USDC**. The position has **167.47 USDC** of collateral after the opening fee, at **7.94×** leverage. A **1,328 USD** short would leave a **117.97 USDC** loss and miss the budget. Changing the loss budget to **100 USDC** raises the proposed hedge to **1,512 USD** with the same cap.
3. Compare the default **Flat** and **Upside** rows. A flat SOL price leaves the hedged position down **3.01 USDC**, including **0.93 USDC** to open, an estimated **0.93 USDC** to close and **1.15 USDC** in borrow carry. On the modeled 10% rally, the LP position gains **171.31 USDC** alone or **35.41 USDC** with the hedge.

## Recorded week

With the original defaults restored, the **Latest complete window** runs from **3 December 2026 at 10:41 UTC** to **10 December 2026 at 10:41 UTC**. SOL fell **8.02%** in the recorded Whirlpool prices. All **10,080** one-minute intervals had trades. **No breach was observed** at that resolution.

| Observed measure | LP position alone | With the 1,329 USD hedge |
| --- | ---: | ---: |
| Endpoint loss | 192.06 USDC | 88.48 USDC |
| Worst peak-to-trough drawdown | 685.22 USDC | 320.18 USDC |

The replay applies historical returns from the exact Orca Whirlpool to the recorded starting prices. It uses the GeckoTerminal pool price from CoinGecko as a proxy for the Jupiter oracle and checks traded-candle highs against maintenance. It holds the recorded borrow rate of **4.50% APR** constant. Prices within the interval or a different oracle path could produce a different outcome. The estimated close fee uses recorded venue conditions. Future LP fee income, keeper fill delay, slippage, and Jupiter's minimum-interest fee are omitted. [Candle capture and coverage](replay-week-provenance.json)
