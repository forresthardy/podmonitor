# Podcap deployment — decision & plan

> **Status (2026-12-13):** Hosting approval is still pending — nothing below has been executed. Resend remains the coded email default (the digest's `EmailProvider` adapter), so the plan requires no code change on that point. The decision is the last open item for Podcap v1 deployment.

## The decision

Pick a hosting target so deployment can proceed.

## Recommendation: small VM (~$5/month)

A VM such as Hetzner CX22 (~€4–5/month) running the repo's existing docker-compose stack:

- PostgreSQL + pgvector
- Web app (Next.js)
- Worker (pg-boss: feed polling, transcript acquisition, summarization, digest)
- Whisper sidecar (faster-whisper CPU transcription)
- Caddy or Traefik for TLS
- **Resend** for weekly digest email (free tier: 3,000/month, already the coded default — no code change)

**Why:** the commercial-viability research (2026-12-12) concluded Podcap is a personal tool + portfolio piece, not a commercial product. Personal-tool economics favor the cheapest host that runs the whole pipeline. Vercel Hobby cannot run it (functions cap at 300s, cron minimum is daily); Railway works but costs ~5x more for the same stack.

## Alternative: Railway Hobby (~$25–35/month as built)

Simplest operations (GitHub auto-deploys, dashboard, no server maintenance), but RAM is billed continuously and the Whisper sidecar needs ~2 GB always-on (~$22/month alone). Could drop to ~$13–15/month only by replacing the sidecar with Groq's transcription API — a small but real code change, and audio leaves the machine it runs on.

## Cost of indecision

Nothing — QA (PR #11) and the release merge (PR #2) proceeded independently. Deployment executes only after this decision.

## To unblock

1. Pick a target: **VM** (recommended) or **Railway**.
2. Create the provider account (Hetzner or Railway) and approve the monthly spend.
3. Hand off access: an API token for the provider (or an existing account to point at).
4. Deployment then proceeds end to end and verifies the live app, closing out the ship-it checklist.
