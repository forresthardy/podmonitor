# Podcap — Project Summary

*State as of December 12, 2026. All facts below reflect the merged state of `main`.*

## What Podcap is

Podcap turns podcast listening into reading. It watches the RSS feeds you follow, acquires transcripts, summarizes episodes against your stated interests, and builds a searchable knowledge base of connected insights — delivered as an email digest and opt-in interest-matched alerts. It began as a solo portfolio project and personal tool, and is positioned as **personal podcast intelligence for professionals**: monitoring across all the shows you already follow, filtered by your interests rather than keyword alerts.

The GitHub repository and infrastructure identifiers keep the original `podmonitor` name; the user-facing product is Podcap.

## Where the project stands

| Milestone | Status |
| --- | --- |
| v1 feature stack (PRs #3–#10): foundation, feed ingestion, transcripts, interest matching, summarization, knowledge base, weekly digest, web app | ✅ Merged |
| End-to-end QA on real feeds (PR #11): 313 tests, 9/9 browser click-through, report in [`docs/qa-report.md`](qa-report.md) | ✅ Merged |
| Rebrand Podmonitor → Podcap (PR #12), release synced to `main` (PR #14) | ✅ Merged |
| v1.1 wedge features (PRs #15, #16, #17): interest alerts, OPML import, usage instrumentation | ✅ Merged |
| Test suite | 392 tests across 49 files, CI green (lint, typecheck, test, build, sidecar contract checks) |
| Deployment | **Parked** — plan exists (single ~$5/month VM, Docker Compose, Resend); awaiting go-ahead |
| Commercial expansion (billing, workspaces, catalog coverage, SEO) | **Deliberately unbuilt** — gated behind demand validation per [`docs/strategy.md`](strategy.md) |

## What the product does today

- **Accounts & onboarding** — email + password accounts, interest profile setup, and **OPML import**: paste or upload your podcast player's subscription export, preview the shows, see duplicates flagged, and bulk-subscribe up to 500 feeds. Ingestion starts immediately.
- **Feed ingestion** — lenient RSS parsing with idempotent polling, so re-polls never duplicate episodes.
- **Transcription** — transcripts from podcast feeds where available, otherwise from a Python/FastAPI sidecar running faster-whisper.
- **Interest matching** — every new episode is scored against your interest profile with a cheap-model pass plus a transcript-level pass; borderline matches go to a review queue instead of firing blindly.
- **Summarization** — configurable LLM providers generate structured episode summaries.
- **Knowledge base** — pgvector-powered semantic search over insights, with cross-reference linking and callouts across episodes.
- **Email** — weekly or daily digest (per-user setting), plus match-triggered alert emails: batched in 10-minute windows, capped at 3 per day, off by default, with a dry-run mode for testing.
- **Instrumentation** — first-party and privacy-conscious: coarse `app_events` (signup, first import, first summary view, …) and an `llm_usage` ledger with token counts and per-provider cost estimates. `npm run metrics` reports the strategy doc's four gates: activation rate, week-2 retention, free-to-paid conversion, and AI cost as a share of revenue. (Free-to-paid stays unmeasurable until billing exists — by design, for now.)

## Architecture

| Concern | Choice |
| --- | --- |
| App | Next.js 15 (App Router), React 19, TypeScript strict |
| Data | Postgres 17 + `pgvector`, Drizzle ORM, drizzle-kit migrations (0001–0006) |
| Jobs | pg-boss (Postgres-backed queue, own `pgboss` schema) driving ingestion → transcription → matching → summarization → insight linking → email |
| Transcription | Python/FastAPI + faster-whisper sidecar (contract-tested against the app) |
| Email | Resend (free tier) or SMTP behind a swappable `EmailProvider` adapter |
| LLM | Configurable provider adapters; pricing constants centralized in `src/lib/llm/pricing.ts` |
| Tests | Vitest against a real Postgres database |
| CI | GitHub Actions: lint, typecheck, test, build, sidecar contract tests |

Local development is documented in the [README](../README.md): `docker compose up -d` for Postgres, `npm run db:migrate`, `npm run dev`, and `npm run queue:worker` for the pipeline.

## Strategy and what comes next

The full commercial analysis lives in [`docs/strategy.md`](strategy.md). In brief: the generic "AI podcast summaries" consumer category is crowded and mostly unsuccessful; the identified wedge is personalized monitoring across unlimited followed feeds, priced between $5/month digest newsletters and $100+/month B2B monitoring tools. The strategy doc defines cheap validation and kill criteria before any commercial build.

The deliberately deferred roadmap, pending validation:

1. **Deploy** — the only immediate item, awaiting a hosting go/no-go.
2. **Run the metric gates** — `npm run metrics` after real usage exists.
3. **Validation sequence** — design-partner conversations, a landing page, a concierge pilot; the strategy doc prices a go/no-go at under $1,000.
4. **Only after validation** — billing, multi-user workspaces, catalog-scale coverage (Listen Notes API), SEO pages.

## Repository conventions

- Feature work branches from `main` and PRs target `main` (the v1 release-branch flow ended with PR #14).
- PR titles follow `type(area): what now happens`, squash-merged on green CI.
- Every PR ships its own tests; the suite must stay green before merge.
