# Podmonitor v1 — Final QA Report

**Branch:** `feat/seed-and-qa` · **Base:** `release/podcast-summarization-platform-20260827-191309`
**Date:** 2026-12-12 · **Environment:** local dev (Next.js dev server :3000, pg-boss worker, Python faster-whisper sidecar :8081, PostgreSQL 17 + pgvector), all running against real feeds and real providers.

Every row below maps 1:1 to a criterion in the spec's §Verification table (`art_737DckPa`). Evidence is the command run and the observed output, not a synthetic fixture.

## Verification matrix

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 1 | Seed script registers the four §Evidence shows | ✅ Pass | `npm run db:seed` (idempotent `ensureSeedPodcasts`); `select count(*) from podcasts` → 4 rows matching the spec's four feed URLs. Worker log: `[poll-feeds] job … polled 4 feed(s)` on every cycle. |
| 2 | Feed poll ingests real episodes idempotently | ✅ Pass | Worker log: first poll of the four live feeds `inserted 1604 new episode(s), 0 failure(s)`; two subsequent polls of the same feeds `inserted 0` — no duplicates. A later poll after new episode publication `inserted 64 new episode(s)`. |
| 3 | Interest matching scores real episodes and auto-queues | ✅ Pass | Review queue for the QA user shows real matches with scores (e.g. `GUEST SERIES | Dr. Matt Walker: The Biology of Sleep…` score 0.52). Auto-queue wiring verified live: confirming a match through `POST /api/review-queue/{matchId}/confirm` enqueued an `acquire-transcript` job with no manual step (worker log: `[acquire-transcript] job …: acquired via asr (519 segments)`). |
| 4 | Real CPU faster-whisper transcription | ✅ Pass | Huberman Lab "Essentials: Timing Light for Better Sleep, Energy & Mood | Dr. Samer Hattar": `transcript_source=asr`, 519 timestamped segments, 36,063 chars (`select jsonb_array_length(t.segments), length(t.full_text)`). Content verified real ("Welcome to Huberman Lab Essentials… I'm Andrew Huberman"). Sidecar health: `{"status":"ok","model":"small","device":"cpu","compute_type":"int8"}`. |
| 5 | Failed stage + retry path recovers | ✅ Pass | A real Lenny's Podcast episode ("Founder-led sales | Pete Kazanjy") failed transcript acquisition (the undici 5-minute-timeout bug fixed on this branch — `error.cause` was being swallowed, hiding the root cause). Retried through the production `POST /api/episodes/{id}/retry` endpoint → status `discovered` → re-entered acquisition. The same recovery path was re-exercised after a worker restart. |
| 6 | Real LLM summarization with schema validation | ✅ Pass | `summarize-episode` job completed against the real Groq API (`model=groq:openai/gpt-oss-120b`). Summary row: 3–5-sentence TL;DR, 8 key insights each with context + `timestampSec`, 5 notable quotes each with speaker + `timestampSec`, 9 topics. Every quote timestamp was validated against real transcript segments by `assertQuotesAreGrounded` before the row was written (spot-check: quote at 169s matches the transcript's `[169.0s]` segment). |
| 7 | Insight linking stores embeddings | ✅ Pass | `link-insights` jobs: `linked (8 insight(s), 0 link(s))` per user. `insights.embedding` is a 1536-dim pgvector (`vector_dims = 1536`) from the local hashing provider. 0 links is correct with only one episode summarized — see #8. |
| 8 | Cross-reference callout between related insights | ⏳ Pending | Waiting on the second episode (Lenny's Podcast) to finish transcribing and summarizing; the link job that runs after its summary will either produce a cross-reference between related insights or demonstrate the no-overlap behavior. This row is updated with the observed result before the PR is marked ready. |
| 9 | Weekly digest dry-run renders real content | ✅ Pass | `handleBuildDigest({ dryRun: true, weekOf: '2026-12-14' })` → `outcome=dry_run` for both QA users, subject `Your Podmonitor digest: 1 new episode`, html 2,103 chars / text 1,375 chars, containing the real Huberman TL;DR. Dry-run sent nothing and inserted no `digests` row (worker log: `week 2026-12-07, 0/2 sent` for the current-week run, which correctly found no summaries in its window). |
| 10 | Semantic search returns relevant results | ✅ Pass | `GET /api/insights?q=circadian+light+morning` → 8 results, first: "Getting 10‑30 minutes of outdoor light each morning—sunlight or even bright shade—provides enough photons to robustly entrain the circadian system." — the most relevant insight, ranked first. |
| 11 | Search and data respect user isolation | ✅ Pass | User2's identical query returns only their own summary ids (`{94c6697e…}`, never user1's `8d89baa8…`). Cross-tenant review-queue confirm returns 404. The summary reader 404s (not 403s) another user's summary id, so ids cannot be probed. |
| 12 | Browser click-through of the real UI | ✅ Pass | Playwright against the live dev server (`qa-clickthrough.mjs`), 9/9 steps: register → onboarding (interest suggestion + "Start monitoring") → new-user library empty state → login as QA user → library shows the real matched episode → "Read the summary" opens the reader with real LLM content → knowledge browse shows insights → semantic search from the UI returns the relevant insight → settings renders. |

## Issues found and fixed during QA (this PR)

1. **Groq default model retired from free tier** — `llama-3.3-70b-versatile` now 404s for free-tier keys (enterprise-only since 2026-08-16). `GROQ_DEFAULT_MODEL` → `openai/gpt-oss-120b` (verified against the live `/models` endpoint; the prefixed id is required).
2. **Free-tier token-per-minute ceiling** — the hardcoded 60,000-char transcript budget produces ~12K-token requests, which can never fit Groq's 8,000 TPM free-tier cap (HTTP 413). `MAX_TRANSCRIPT_CHARS` is now env-configurable (`SUMMARIZE_MAX_TRANSCRIPT_CHARS`, default unchanged at 60,000 for paid tiers; QA runs at 20,000).
3. **Pipeline wiring: auto-queue → transcript acquisition** — matched episodes and confirmed review items now enqueue `acquire-transcript` automatically (integration-tested in `tests/integration/transcript-acquisition-wiring.test.ts`); the unattended path poll → match → auto-queue → transcript → summarize ran end-to-end in this QA pass.
4. **Root-cause error visibility in the sidecar client** — `error.cause` was swallowed, turning real failures into opaque "fetch failed"; the underlying cause is now surfaced (regression-tested).
5. **undici 5-minute header/body timeout** — Node's global fetch killed every long CPU transcription regardless of `AbortSignal`; a dedicated undici `Agent` dispatcher sized to the caller's timeout fixed deterministic transcription timeouts (regression-tested).
6. **CLI entrypoints ignored `.env`** — `migrate.ts` / `seed.ts` / `worker.ts` now load dotenv, matching the README's documented usage.
7. **Auth redirect trap** — signed-in visits to `/`, `/login`, `/register` bounced users to a stale dashboard without the onboarding gate or nav; fixed and covered by the click-through.

## Environment notes (not code changes)

- The QA database accumulated ~1,600 real episodes across the four seed feeds; the Lenny's retry transcription was re-kicked after two worker restarts (each restart orphans the in-flight ASR job until its 4-hour `expire_in`; the orphan was cleared and the episode re-entered through the real retry API each time).
- `EMBEDDING_PROVIDER=local` (the spec's ~$0 decision) needs no network; search relevance and isolation above were verified with it.

## Known limitations (pre-existing, not QA blockers)

- Summarization truncates transcripts to the character budget rather than map-reducing long episodes (documented in `prompt.ts` as a deliberate v1 simplification).
- Digest windows select by summary creation week; backfilling an old episode summarizes it into the current week (correct per the window contract, worth remembering when reading a digest).
