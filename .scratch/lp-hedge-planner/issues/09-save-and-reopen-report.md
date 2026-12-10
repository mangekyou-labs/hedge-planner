# 09: Save and reopen a report

**What to build:** The LP saves a report, meaning its recorded inputs and parameters, and later reopens it to get an identical report without calling RPC or CoinGecko. That makes results shareable and verifiable.

**Blocked by:** 06.

**Status:** ready-for-agent

- [ ] Reopening the same recorded inputs and parameters reproduces the report exactly, including replay.
- [ ] Saving the recorded example and reopening it offline reproduces the original calculations, coverage and source labels. Show the elapsed recording age separately.
- [ ] A reopened report makes no network calls.
- [ ] Reopening preserves both a fresh-at-capture oracle and a stale-at-capture fallback with its reason.
