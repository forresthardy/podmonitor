# Conversion foundation: marketing surface + Stripe billing (flag off)

> **Status (2026-12-13):** Implemented in [PR #22](https://github.com/forresthardy/podmonitor/pull/22), squash-merged to `main` as `8feed6e`. `BILLING_ENABLED` remains off; no Stripe calls occur until the flag flips and the `STRIPE_*` env values are supplied. This document preserves the build spec as approved — some wording is intent ("will", "gains") rather than present tense.

## Why this spec existed

Every visitor Podcap will ever earn — a search hit, a forwarded digest, a directory listing — hit a login redirect before this build. The spec supplied the two things a brand-led, self-serve pilot needs: somewhere for strangers to land, and a path to become a paying customer that can be switched on without a feature build.

- **Before (verified at `0257ee7`):** `src/app/page.tsx:4-7` redirected `/` to `/login` for anonymous visitors; no marketing routes, robots.txt, sitemap, or billing code existed anywhere in the repo.
- **After:** `/` and `/pricing` serve crawlable plain HTML with SEO/AEO metadata; app routes stay excluded from crawling; a fully tested Stripe path exists but is inert until the flag flips.

**Out of scope (per the work order):** public episode-summary pages · demo/sample mode and digest feedback · deployment, hosting, infrastructure · Stripe Tax and sales-tax handling · paid acquisition, launches, analytics beyond basic page metadata.

## The premise

A crawlable surface plus self-serve billing makes free→paid conversion *measurable* and gives the brand-led pilot its landing surface. It does not by itself create traffic or conversions.

- **What confirms it.** The pilot funnel — visitors → signups → activation → paid — moving once `/` and `/pricing` are indexed and seeded pseudonymously (community posts, directories, one small niche placement).
- **What breaks it.** PM-podcast query volume validating near zero while seeding stalls: the surface then has no readers. That is why the strategy doc's traffic-validation gate (`docs/strategy.md` Part 4) stays the checkpoint before public episode pages — and why this build was sequenced before them.

A nearby problem this build deliberately skipped: slow activation and digest feedback (the demo/sample-mode ask). It is real but is scoped to a later order so this PR stayed reviewable.

## Locked decisions

| Decision | Rationale |
| --- | --- |
| One PR | One cohesive feature, small blast radius, single review. Any larger split would pair a marketing PR with an orphaned billing PR. (Work order criterion 7.) |
| Stripe Checkout | The Stripe integration was already connected at the platform level; the hosted flow keeps card data and PCI with Stripe; first-class TS SDK for this Next.js app. Merchant-of-record alternatives cost roughly double and add vendor onboarding. Accepted 2026-12-12. |
| Flag default off | "Don't turn billing on yet." Activation later is a config change plus a Stripe price, not a code change. (Operator request, in-order wording.) |
| $15/mo placeholder | Scenarios model $15 with a $19 test noted (+27% revenue at equal conversion/churn). Placeholder until the pricing test. (`docs/scenarios.md`; work order criterion 2.) |
| 3-show free limit | The work order's example gate. Deliberately a single constant + tests — any other number is a one-line reversal. (Work order criterion 6.) |
| Brand-voice anonymity | No personal names, faces, avatars, or individual narrative in any public page, metadata, or source. Podcap presents as a brand, not a person. (Work order rev 2 change, quoting the operator.) |
| Dark-only styling | The app is dark-only CSS custom properties with no Tailwind; marketing pages inherit the look for free and stay consistent. (Findings §2, `globals.css:1-27`.) |

## Move the chrome so public pages can escape the 44rem column

The root layout wrapped everything in a 44rem `<main>` (`src/app/layout.tsx:10-17`, `globals.css:23-27`). Route groups split the chrome without touching a single URL — group segments don't affect routing:

- **Root `layout.tsx` slims** to `html`/`body`, `globals.css`, and the existing metadata template. No `<main>`.
- **`(app)/layout.tsx`** owns the narrow `<main>` and `AppNav`. All existing pages move under it — `/dashboard`, `/episodes`, `/summaries/*`, `/knowledge`, `/onboarding`, `/settings`, `/admin`, `/login`, `/register` — URLs unchanged.
- **`(marketing)/layout.tsx`** renders full-width with its own minimal public nav (Podcap wordmark → `/`, Pricing link, Sign in / Create account CTAs). The public nav is a new component; `AppNav` stays app-only (findings §2).
- **Nav awareness.** The cookie path is `/` (`src/lib/auth/cookies.ts:5,12-21`), so public pages may call `getCurrentUser()` and swap CTAs for an "Open app" link when a session resolves. Pages calling it set `export const dynamic = 'force-dynamic'` — the codebase convention that keeps `next build` off Postgres (findings §1, §9).

**Acceptance:** build passes and every pre-existing URL still resolves: `/dashboard /episodes /summaries/* /knowledge /onboarding /settings /admin /login /register`; signed-in user hitting `/` still lands on `/dashboard` (existing contract, `dashboard/page.tsx:17-20`); full existing suite green; lint + typecheck clean.

## Anonymous `/` becomes a landing page; authed `/` still redirects

`(marketing)/page.tsx` branches on `getCurrentUser()`: a session → `redirect('/dashboard')`, exactly the pre-existing authed behavior; no session → render the landing. No middleware is involved — none exists (findings §1).

Sections, in order:

- **Hero.** One line on what Podcap does for people who follow many shows, one line on how (import your shows, set your interests, get a digest of matching episodes). CTAs: _Sign in_ → `/login`, _Create account_ → `/register`.
- **How it works.** Three steps: import shows with OPML → set interests → get an interest-matched digest with summaries.
- **What you get.** Episode summaries, interest-matched daily/weekly digests, connected insights — features that exist on `main`, described honestly at pilot maturity.
- **Pricing band.** Free tier stated plainly; link to `/pricing`. No fake urgency, no testimonials.

Tests:

- **Anonymous:** GET `/` → 200 HTML containing hero copy and both CTA labels; no redirect.
- **Authed:** GET `/` with a session fixture → redirects to `/dashboard`.
- **Metadata:** title, description, and openGraph present; markup contains no personal names or narrative.
- **Force-dynamic:** page renders without a database connection requirement beyond the session check (no build-time Postgres touch).

## Two tiers, plain HTML, honest limitations

`(marketing)/pricing/page.tsx` — server component, crawlable plain HTML, nothing behind client-only rendering. Feature descriptions name only what exists on `main`; the paid delta is deliberately minimal and clearly placeholder.

| Plan | $ | Includes |
| --- | --- | --- |
| Free | $0 | Up to 3 shows · interest-matched daily/weekly digests · episode summaries · interest alerts. |
| Paid (placeholder) | $15/mo | Everything in Free with unlimited shows. During launch nothing else differs — the tier exists so billing is testable and the limit is real. |

**Honest limitations section** (its own heading on the page): summaries are AI-generated and can be wrong or miss nuance; matching quality depends on the interests you set; the product is pilot-stage and features may change; billing runs in test mode until launch; public episode-summary pages don't exist yet.

Tests:

- GET `/pricing` → 200 plain HTML containing "$15", both tier names, and the limitations heading.
- Title/description/openGraph metadata present; no personal identifiers in markup or metadata.
- Free-tier copy states the 3-show limit (matches the enforced gate).

## robots.txt, sitemap, and metadata

- **`src/app/robots.ts`.** Disallow: `/dashboard`, `/episodes`, `/summaries`, `/knowledge`, `/onboarding`, `/settings`, `/admin`, `/api/`. Allow: `/`, `/pricing`, `/login`, `/register`.
- **`src/app/sitemap.ts`.** Lists `/`, `/pricing`, `/login`, `/register` — nothing else.
- **Metadata.** Per-page `metadata` exports (title, description, openGraph basics) on both public pages; root keeps its template. Text-only this build — the repo has no OG image assets and the order asked for metadata, not assets (findings §8).

Tests:

- Robots rules exclude every app route in the work order's list, including `/admin` and `/api/`.
- Sitemap contains exactly the public pages and no app routes.
- Public pages carry title/description/openGraph metadata (covered in landing/pricing tests).

## Stripe Checkout behind the flag — wired, tested, inert

> **Flag-off invariant:** With `BILLING_ENABLED=false` (the default): zero Stripe SDK calls, zero Stripe module loads, no billing UI anywhere, and every existing test stays green. The Stripe dependency is imported lazily _inside_ billing functions (`await import('stripe')`), so the flag-off code path never constructs the client.

### Config (`src/lib/env.ts`)

Follows the existing lazy-accessor pattern — booleans via the `digestDryRunDefault` idiom (`env.ts:232-234`), required strings via `requireEnv` (`env.ts:6-12`), validated only at billing call sites when the flag is on. `.env.example` gains a Stripe section mirroring the SMTP block style, plus `BILLING_ENABLED=false`. No `NEXT_PUBLIC_*` vars — the server passes values through views and API responses (findings §3). See `src/lib/env.ts` and `.env.example` on `main` for the shipped form.

### Data model (`src/db/schema.ts`)

`users` gains nullable billing columns via the repo's drizzle-kit workflow: `plan` (text, not null, default `'free'`), `stripe_customer_id`, `stripe_subscription_id`, `current_period_end` (timestamptz). Migration generated and applied per the repo's package.json scripts; tests seed users through existing fixtures.

### Service (`src/lib/billing/`) and routes

- **`createCheckoutSession(userId)`** — Stripe checkout, mode `subscription`, price from `stripePriceId()`, `metadata.userId` and `client_reference_id` set, `success_url`/`cancel_url` back to `/settings`. Returns the hosted session URL.
- **`handleWebhookEvent(rawBody, signature)`** — verifies with `stripeWebhookSecret()`, then maps:
  - `checkout.session.completed` → plan **Paid** (subscription state recorded);
  - `customer.subscription.updated` → active/trialing → **Paid**, any other status → **Free**;
  - `customer.subscription.deleted` → plan **Free**, user data kept.

  User resolution: `metadata.userId` first, `stripe_customer_id` lookup as fallback. All plan writes go through this one path.
- **`POST /api/billing/checkout`** — session required (`requireUser`); flag off → 404; on → `{ url }`.
- **`POST /api/billing/webhook`** — no session auth (Stripe calls it); reads the raw body, verifies the signature; bad signature → 400 with no writes.

### Plan gating and settings UI

`FREE_SHOW_LIMIT = 3` constant in `src/lib/billing/entitlements.ts`, enforced in the feed-add service path: the free-tier insert that would exceed the limit fails with a typed error (`ShowLimitError`) the UI surfaces. Settings gains a billing section via the existing slot-prop precedent (findings §5): flag off → renders nothing at all; flag on → current plan card with an Upgrade button that posts to the checkout route and redirects to the hosted session.

Tests:

- **Flag off:** checkout route 404s; settings renders no billing section; a mocked Stripe constructor is never called across the flag-off test pass.
- **Checkout (flag on, Stripe mocked):** session created with the right price, metadata, and return URLs; unauthenticated request rejected.
- **Webhook:** each of the three events writes the expected plan state; bad signature → 400 and zero writes.
- **Gating:** 4th show on the free plan blocked with the typed error; allowed on paid.
- Full existing suite green with the flag off; `.env.example` documents all four vars.

## Every state the billing surface can be in

| State | Entry | Response | Action | Exit |
| --- | --- | --- | --- | --- |
| Flag off | Deploy default | No billing UI anywhere; checkout route 404s; SDK never constructed | None | Operator sets `BILLING_ENABLED=true` |
| Free user, flag on | Settings, flag on | Plan card "Free · 3-show limit" | Upgrade → Stripe hosted checkout | Complete, cancel, or abandon |
| Checkout cancelled | Cancel in Stripe | Back at `/settings?billing=cancelled`; plan unchanged | Retry upgrade | — |
| Checkout completed | Webhook `checkout.session.completed` | Plan "Paid"; settings reflects it | — | Renewal or cancel |
| Subscription updated | Webhook `customer.subscription.updated` | active/trialing → Paid; else Free | — | Per new status |
| Subscription cancelled | Webhook `customer.subscription.deleted` | Plan "Free"; user data kept | Re-upgrade anytime | — |
| Bad webhook signature | Forged/unverifiable request | 400; zero writes | None | — |
| Flag on, Stripe env missing | Checkout or webhook invoked | `requireEnv` throws; 500 in logs; UI shows generic error | Operator fixes env | — |

## Deliverables, dependencies, and acceptance evidence

| Deliverable | Depends on | Acceptance evidence | Tests |
| --- | --- | --- | --- |
| Route-group split | — | Build passes; all existing URLs resolve; suite green | Existing suite + URL smoke checks |
| Landing page | Route-group split | Anonymous `/` renders; authed `/` redirects | Landing (anon, authed, metadata, force-dynamic) |
| Pricing page | Route-group split | Plain HTML with tiers + limitations | Pricing (content, metadata) |
| robots + sitemap | — | Rules exclude app routes; sitemap lists public pages | Robots/sitemap rules |
| Billing env + schema | — | Accessors behave per pattern; migration applies | Env accessor tests; migration check |
| Billing service + routes | env + schema | Checkout, webhook mapping, signature, gating all verified | Checkout / webhook / gating suites |
| Settings billing section | service + routes | Flag off renders nothing; flag on renders plan card | Settings flag-gating tests |

**Delivery.** One PR to `main`, branch cut from `origin/main`, squash-merged. Title in `type(area):` form, ≤72 chars. Verification before "ready for review": lint → typecheck → build → full test suite (pre-existing 425 + all new tests).

## What could bite, and who owns it

- **Root behavior change.** No test or e2e asserted the `/` → `/login` redirect (findings §9), so the change was safe internally; external bookmarks of `/login` are unaffected.
- **Build-time Postgres.** Every page that reads the session must set `force-dynamic`, or `next build` tries to touch the database (findings §1, §9).
- **Webhook security.** No middleware exists, so signature verification is the webhook's only gate — it must read the raw body (`await req.text()`) before Stripe verification, never the parsed body.
- **Placeholder reversal.** $15 and the 3-show limit are placeholders by design; the operator picks different numbers and it's one constant plus tests. _Reversal condition:_ any pricing decision at activation.
- **Open question — operator, at flag-flip time.** Creating the real price in the Stripe dashboard and supplying test-mode keys (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`) via env, never committed. Until then the flag stays off and nothing calls Stripe.
