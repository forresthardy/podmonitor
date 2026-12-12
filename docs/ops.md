# Ops runbook

Podcap runs unattended on a single VM. This is the manual for when it doesn't run
unattended: how to see that the pipeline is stuck, recover failed work, and restore
from backup. Everything here is first-party — no external observability service.

## Surfaces

| Surface | Command / URL | Use for |
| --- | --- | --- |
| Admin page | `/admin` (requires `ADMIN_EMAILS` membership) | The full report: queue counts, recent failures, per-episode state, retry and backfill buttons |
| Health CLI | `npm run ops:health` | The same report over SSH, as JSON + human summary |
| Retry CLI | `npm run ops:retry [-- --queue=… --job=…]` | Re-run failed jobs (all, one queue, or one job) |
| Backfill CLI | `npm run ops:backfill -- --episode=… \| --feed=…` | Re-run missing pipeline steps for an episode or whole feed |
| Liveness probe | `GET /api/health` | Unauthenticated component check (database, pgvector, queue reachable) |

Access to `/admin` and its APIs is gated by the `ADMIN_EMAILS` environment variable —
a comma-separated list of account emails. Deny-by-default: unset means nobody.

## Reading the report

- **Queue state** counts jobs per queue and state. Healthy looks like: `created`/`retry`
  small and draining, `completed` growing, `failed` at 0. A growing `retry` count means
  a stage is failing and will soon exhaust its budget.
- **Recent failures** list each failed job with the error pg-boss recorded (the thrown
  error's message) and its payload. The payload's `episodeId` ties a failure to an episode.
- **Episodes** show per-episode pipeline state: status, transcript/summary/match counts,
  and the last queue job that named the episode.
- **Stuck** episodes are ones making no progress while their status claims otherwise:
  - `discovery_stalled` — discovered over an hour ago, never matched (the ingest job never ran).
  - `transcription_overdue` — still `transcribing` 8+ hours (past the 4-hour job expiry)
    with no transcript stored.
  - `summary_overdue` — transcript stored a day ago, still no summary.

A `failed` episode is not stuck (its failure is already visible); stuck means *silently*
stalled — no job is coming, and nothing will mark it failed.

## Recovery

### Retry a failed job

On `/admin`, use **Retry job** on the failure, or **Retry all failed jobs** for the bulk
path. From the CLI:

```sh
npm run ops:retry -- --queue=summarize-episode --job=<job-uuid>   # one job
npm run ops:retry -- --queue=summarize-episode                    # one queue
npm run ops:retry                                                 # everything failed
```

Retry resets the pg-boss job (state back to runnable, retry budget restored) and the
worker re-runs it. Handlers are idempotent by design, so a retry can only do the work
that was missing: a transcript that already landed hands off to summarization
(`already_present`), summaries are stored per user with conflict-skipping. Retrying is
safe to repeat; it never duplicates summaries or insights.

### Backfill an episode or feed

Use when an episode *should* have been processed but the work never happened — a lost
job, a bug since fixed, an outage gap. Backfill plans from persisted state and enqueues
only the missing steps, in pipeline order:

```sh
npm run ops:backfill -- --episode=<uuid>
npm run ops:backfill -- --feed=<uuid>
```

Skip rules: matching runs when the episode has no interest-match rows; transcript
acquisition runs when no transcript is stored; summarization runs only when a transcript
exists **and** a matched user lacks their summary (enqueueing summarize without a
transcript would just burn retries); insight linking runs for summaries with no insights.
An episode with nothing missing produces no jobs. A failed episode is moved back to
`discovered` with its failure reason cleared, so the UI never shows `failed` for work
that is queued again.

### Deliberately failing a job (drill)

To exercise the whole loop in dev:

1. Seed an episode and enqueue an `acquire-transcript` job whose `audioUrl` points at a
   dead URL (or stop the sidecar and send an ASR-bound episode).
2. Wait for the retries to exhaust; the episode turns `failed` with the reason, and the
   job appears under **Recent failures** on `/admin` and `npm run ops:health`.
3. Retry it (page or CLI) and watch the episode re-enter the pipeline.

## Backups

`scripts/backup.sh` dumps the database nightly with `pg_dump -Fc` (custom format:
compressed, restorable, inspectable with `pg_restore --list`). It prefers the running
docker compose container and falls back to a direct `DATABASE_URL` connection. An empty
dump is treated as an error and deleted rather than kept as false comfort.

Cron on the VM (daily 03:00 UTC, retention 14 days):

```cron
0 3 * * * BACKUP_DIR=/var/backups/podmonitor /opt/podcap/scripts/backup.sh >> /var/log/podcap-backup.log 2>&1
```

Set `BACKUP_DIR` and `BACKUP_RETENTION_DAYS` as needed. Copy dumps off the VM
(rsync to another host, S3, etc.) — a backup on the same disk as the database is not a
disaster-recovery plan.

### Restore procedure

`scripts/restore.sh <dump> <target-db-url>` restores with `pg_restore --clean --if-exists
--no-owner` and then runs the automatic verification (vector extension present, pgboss
schema present). On the VM, restoring over the containerized database:

```sh
docker compose down postgres   # or stop the app + worker first
docker compose up -d postgres
scripts/restore.sh <dump> postgres://podmonitor:podmonitor@localhost:5432/podmonitor
docker compose up -d           # app + worker
```

For a clean target instead, create the database first (`createdb`), then restore; the
pgvector extension must be available in the image (the pgvector/pgvector image is).

**Verify after restore** — do not declare recovery done until all of these pass:

1. `vector` extension installed: `select extname from pg_extension where extname='vector'`
   returns a row (the restore script checks this).
2. `pgboss` schema present with job history (`select count(*) from pgboss.job`).
3. `npm run db:migrate` is a no-op (the dump matches the deployed release).
4. `GET /api/health` returns 200 with database, pgvector, and queue all `ok`.
5. `npm run ops:health` shows the expected queue and episode state.
6. A summary page and knowledge search render real rows for a pre-incident episode.
