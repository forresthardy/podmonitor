# PR #22 QA evidence

All three captures were taken **2026-12-13** against tested head `f5b428c` as PR #22 QA evidence.

- **`pr22-landing.png`** — the public landing page at `/`: hero ("Keep up with the shows you should be hearing — by reading them."), the three-step How it works, and the What you get feature list.
- **`pr22-pricing.png`** — the public pricing page: Free ($0, up to 3 shows) and Paid ($15/mo, unlimited shows) tiers, each with its inclusion list.
- **`pr22-settings-flag-off.png`** — the settings page in the default flag-off state: no billing section renders anywhere on the page.

Note on the settings capture: it shows a throwaway test account (`evidence-1797134531273@example.com`), not a real reader, and demonstrates the `BILLING_ENABLED=false` state with no billing section present.
