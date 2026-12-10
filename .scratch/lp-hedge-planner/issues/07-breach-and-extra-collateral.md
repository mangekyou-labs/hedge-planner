# 07: Estimate extra collateral after a breach

**What to build:** An LP inspecting a breached replay sees the smallest extra collateral that would have kept the same hedge above maintenance at every observed high. Keep the original plan and its breach visible beside the estimate.

**Blocked by:** 06.

**Status:** ready-for-agent

- [ ] On a labeled breach fixture, the estimate matches an independently worked amount. With that amount added, replay records no breach.
- [ ] Use the same sampled highs, maintenance boundary and end-of-interval borrow as the original replay.
- [ ] If avoiding every observed breach would violate the 1.1× minimum leverage, show “not achievable at this size”.
- [ ] The original breach details and held-period results remain visible.
