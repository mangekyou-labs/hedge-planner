# 09: Save and reopen a report

**What to build:** The LP saves a report, meaning its recorded inputs and parameters, and later reopens it to get an identical report without calling RPC or CoinGecko. That makes results shareable and verifiable.

**Blocked by:** 06.

**Status:** resolved

- [x] Reopening the same recorded inputs and parameters reproduces the report exactly, including replay.
- [x] Saving the recorded example and reopening it offline reproduces the original calculations, coverage and source labels. Show the elapsed recording age separately.
- [x] A reopened report makes no network calls.
- [x] Reopening preserves both a fresh-at-capture oracle and a stale-at-capture fallback with its reason.

## Comments

Chromium running against the integrated production request handler opened a new tab with networking disabled and loaded the Calculator from its service worker. Importing a saved selected rally reproduced the replay exactly and made zero network requests. The report tests preserve fresh and stale oracle behavior. Chromium also verified that the report displays elapsed recording age separately from freshness at capture. Cold offline navigation requires one prior online visit to install the app shell.
