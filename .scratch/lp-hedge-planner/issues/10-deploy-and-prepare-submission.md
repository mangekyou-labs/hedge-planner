# 10: Deploy the planner and prepare the submission

**What to build:** Publish the read-only Calculator and prepare the hackathon write-up for the 15 December 2026 23:59 UTC deadline.

**Blocked by:** 02, 07.

**Status:** resolved

- [x] A visitor can open the real recorded example from the deployed URL, change the inputs and inspect the latest-week replay.
- [x] The deployed server holds the private RPC URL and CoinGecko credential. The public report identifies recorded inputs and data limitations.
- [x] The submission write-up includes the deployed URL and walks a judge through the example, the sizing result and replay.
- [x] If the deadline requires a cut, defer the 90-day presets (08) first and saved-report reopening (09) second. No deadline cut was needed.
- [x] Show the real outcome of the eligible recorded window. A demo breach is optional.

The Calculator is live on Render Free. The [judge walkthrough](../../../docs/hackathon-submission.md) includes the public URL, recorded inputs, sizing result and replay limitations.

## Comments

Publication requires a Render Free web service connected to the final Git source, permission to set its environment variables and usable server-only values for `SOLANA_RPC_URL` and `COINGECKO_PRO_API_KEY`. Once Render reports the service healthy, run `npm run smoke:production -- <public URL>`, verify live position and replay requests, check the recorded workflow in the hosted browser, and add that URL to the walkthrough. The recorded outcome is documented. The deadline cut remains a contingency.

On 11 December 2026, `RENDER_API_KEY` and `COINGECKO_PRO_API_KEY` were present in the saved local environment, and `SOLANA_RPC_URL` was unset. `npm run smoke:mainnet` used a public mainnet RPC override and stopped at DNS resolution with `ENOTFOUND`. The Render service lookup also stopped at DNS resolution with `ENOTFOUND`. Automatic approval review rejected the escalated read-only Render request. The Render service, connected Git source and Free Key Value availability remain unknown. The local integration Git metadata lists zero remotes. A public deployment URL and hosted smoke results are still pending.

Later on 11 December, the saved local environment contained an HTTPS `SOLANA_RPC_URL`. Its hostname returned `ENOTFOUND`, and `npm run smoke:mainnet` failed with the saved URL. `npm run smoke:replay` also failed. Sandbox DNS checks for `api.render.com`, `pro-api.coingecko.com`, and `example.com` each returned `ENOTFOUND`. `npm test` passed all 49 tests. Live data verification and deployment remain pending.

At 06:59 UTC on 11 December 2026, `npm run smoke:mainnet` and `npm run smoke:replay` passed in the user's terminal. The mainnet example was in range and valued at 3291.31049 USDC at slot 480110181, with reported freshness of 0.506 seconds. CoinGecko Analyst returned all 1,440 expected one-minute intervals for the exact example Whirlpool over one day, with no gaps and a final close of 57.612121 USDC per SOL. The live 90-day scan, public URL, deployed credential checks, hosted production smoke and hosted browser walkthrough are pending.

At 07:21 UTC on 11 December 2026, the live 90-day scan and cache checks passed (08). Render confirmed availability of private Free Key Value in Singapore. Render could not fetch the private `mangekyou-labs/hedge-planner` repository, and no partial web service was created. GitHub returned HTTP 403 when adding the repository to Render's GitHub App installation `61839266`. A `mangekyou-labs` owner must grant that installation access to the repository. The public URL, deployed credential checks, hosted production smoke and hosted browser walkthrough remain pending.

On 11 December 2026, Render Free in Singapore deployed build `c3fb07c`. The production smoke passed against the [public Calculator](https://lp-hedge-planner.onrender.com), including the health check, recorded replay assets and API routes. The hosted live position lookup returned Solana mainnet slot 480121162, the mint lookup returned slot 480121270, and the hosted CoinGecko replay returned 1,440 one-minute candles using the server configuration.

Chromium opened the hosted recorded example at slot 479769588 and displayed its 3,367.93 USDC starting value and default 1,329 USD hedge. The latest-week replay displayed 10,080 of 10,080 one-minute intervals and no observed breach. Changing the loss budget to 100 USDC updated the proposed hedge to 1,512 USD and the modeled loss to 99.99 USDC. The same browser verified the live position at slot 480121276 and its seven-day replay with trades in all 10,080 one-minute intervals.
