# 08: Rally and decline window presets

**What to build:** Besides the latest window, the LP can choose the window with the largest SOL rally or the largest SOL decline, among windows of the horizon's length in the last 90 days of coverage. Each choice shows its dates. The 90-day scan is cached per pool for 24 hours, so opening a report fetches only the selected window.

**Blocked by:** 06.

**Status:** resolved

- [x] On a recorded 90-day series, the rally and decline presets select the windows found by hand.
- [x] Each preset shows its start and end dates.
- [x] A second report on the same pool within 24 hours does not repeat the scan.
- [x] Switching windows replays without refetching the starting snapshot.
- [x] Rank eligible windows for this exact Whirlpool and horizon by final close divided by first open minus one. Show dates and return.
- [x] Apply the latest-window coverage and gap rules before ranking. Show the reason if no eligible window exists.

## Comments

An independently worked 90-day fixture verified the winning rally and decline dates and returns. Route and UI checks with fixtures verified scan reuse across reports and horizons, 24-hour expiry, and switching without a new starting snapshot. A live CoinGecko Analyst scan remains pending. It requires an Analyst key with pool OHLCV and usage access, outbound HTTPS, and sufficient API quota. The one-minute scan can use 130 OHLCV page requests plus the usage check, and the effective rate limit must fit those pages within three minutes.

On 11 December 2026, available CoinGecko API credits and the effective rate limit remained unverified. The 90-day scan is pending usage verification and working provider DNS. Live preset dates, returns and cache reuse still need verification.

At 06:59 UTC on 11 December 2026, the user's terminal verified live CoinGecko Analyst OHLCV access for the exact example Whirlpool. The one-day response contained all 1,440 expected one-minute intervals with no gaps and a final close of 57.612121 USDC per SOL. Available credits, the effective rate limit, and live 90-day preset dates, returns and cache reuse still need verification.
