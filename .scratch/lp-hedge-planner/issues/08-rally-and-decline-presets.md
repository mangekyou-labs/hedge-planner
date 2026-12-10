# 08: Rally and decline window presets

**What to build:** Besides the latest window, the LP can choose the window with the largest SOL rally or the largest SOL decline, among windows of the horizon's length in the last 90 days of coverage. Each choice shows its dates. The 90-day scan is cached per pool for 24 hours, so opening a report fetches only the selected window.

**Blocked by:** 06.

**Status:** ready-for-agent

- [ ] On a recorded 90-day series, the rally and decline presets select the windows found by hand.
- [ ] Each preset shows its start and end dates.
- [ ] A second report on the same pool within 24 hours does not repeat the scan.
- [ ] Switching windows replays without refetching the starting snapshot.
- [ ] Rank eligible windows for this exact Whirlpool and horizon by final close divided by first open minus one. Show dates and return.
- [ ] Apply the latest-window coverage and gap rules before ranking. Show the reason if no eligible window exists.
