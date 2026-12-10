# Implementation handoff

Build the read-only Calculator from [the spec](spec.md) and [tickets 01–10](issues/). The spec and tickets incorporate the selected layout and four approved grilling rounds. The [prototype findings](prototype-findings.md) and [Calculator prototype](prototype/report.html) supply worked examples and layout reference. Prototype code is throwaway.

Start with ticket 01. Capture one positive-liquidity in-range mainnet position, both tick arrays, Whirlpool and venue accounts in the same final batched read. Preserve raw bytes, addresses, slot and block time. The prototype used synthetic LP positions. Its custody samples were recorded at different slots. Neither constitutes the required example. The Session B handoff contains the discovery procedure.

Use the report builder for calculation tests, with independently derived expected results. Exercise the two price anchors, equality at maintenance, post-fee entry minimum, a candle-high breach, end-of-interval borrow, coverage gaps and capture-time oracle fallback. Show only costs supported by the recorded inputs. Validate the impact ring’s active entries and ordering before depending on its skew. Use six-decimal USD units for size in the prototype’s linear-impact formula and verify against independent worked examples. Disclose the minimum-interest omission.

The recorded exact-pool minute week is available. Exact 90-day preset rankings, a browser visual pass and live adapter checks remain outstanding. Prioritize the real example, Calculator, latest complete replay and deployment/write-up. Defer ticket 08 first and ticket 09 second if needed. The approved tracker numbering supersedes the earlier references in the spec: ticket 09 covers offline reopening and ticket 10 covers deployment. Submission deadline is 15 December 2026 at 23:59 UTC.

Use a fresh gpt-6.2-sol implementation agent and the implement-spec skill. Keep service credentials server-side. The implementation agent should report missing external inputs precisely and continue independent tickets.
