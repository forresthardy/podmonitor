#!/usr/bin/env bash
#
# Restores a Podcap backup produced by scripts/backup.sh into an empty database.
#
# Usage: scripts/restore.sh <dump-file> <target-database-url>
# Example:
#   scripts/restore.sh /var/backups/podmonitor/podcap-20261212T030001Z.dump \
#     postgres://podmonitor:podmonitor@localhost:5432/podmonitor
#
# The target database must already exist and be empty (or one you accept clobbering
# — pg_restore's --clean mode drops existing objects first). docs/ops.md carries the
# post-restore verification checklist; this script runs the automatic parts.

set -euo pipefail

DUMP="${1:?Usage: restore.sh <dump-file> <target-database-url>}"
TARGET_URL="${2:?Usage: restore.sh <dump-file> <target-database-url>}"

[ -s "$DUMP" ] || { echo "[restore] dump file missing or empty: $DUMP" >&2; exit 1; }

echo "[restore] restoring $DUMP"

# --if-exists keeps --clean quiet on a fresh database where nothing exists yet.
pg_restore --dbname="$TARGET_URL" --clean --if-exists --no-owner --no-privileges "$DUMP"

echo "[restore] checking pgvector extension"
psql "$TARGET_URL" -tc "select 1 from pg_extension where extname = 'vector'" | grep -q 1 \
  || { echo "[restore] ERROR: vector extension not installed" >&2; exit 1; }

echo "[restore] checking pgboss schema"
psql "$TARGET_URL" -tc "select 1 from information_schema.schemata where schema_name = 'pgboss'" | grep -q 1 \
  || { echo "[restore] ERROR: pgboss schema missing" >&2; exit 1; }

echo "[restore] OK — extension and schema present. Finish with the docs/ops.md checklist:"
echo "  1. run migrations if the dump predates the current release: npm run db:migrate"
echo "  2. start the worker and check GET /api/health returns 200"
echo "  3. spot-check a summary and knowledge search render real rows"
