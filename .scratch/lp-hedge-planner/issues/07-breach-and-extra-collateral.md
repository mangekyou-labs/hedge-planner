# 07: Estimate extra collateral after a breach

**What to build:** An LP inspecting a breached replay sees the smallest extra collateral that would have kept the same hedge above maintenance at every observed high. Keep the original plan and its breach visible beside the estimate.

**Blocked by:** 06.

**Status:** resolved

- [x] On a labeled breach fixture, the estimate matches an independently worked amount. With that amount added, replay records no breach.
- [x] Use the same sampled highs, maintenance boundary and end-of-interval borrow as the original replay.
- [x] If avoiding every observed breach would violate the 1.1× minimum leverage, show “not achievable at this size”.
- [x] The original breach details and held-period results remain visible.

## Comments

The integrated replay tests independently reconcile the top-up at the exact maintenance boundary, exercise every traded high through the window, and cover the case where a top-up would violate the 1.1× limit.
