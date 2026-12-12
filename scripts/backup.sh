#!/usr/bin/env bash
#
# Backs up the Podcap Postgres database with pg_dump.
#
# Designed for cron on the VM (see docs/ops.md). Works both inside docker compose
# (pg_dump runs in the `podmonitor-postgres` container) and on a host where pg_dump
# and DATABASE_URL are available directly. Dumps in custom format (-Fc): compressed,
# restorable with pg_restore, and inspectable with pg_restore --list.
#
# Usage: scripts/backup.sh
# Env:
#   BACKUP_DIR            where dumps land (default: /var/backups/podmonitor)
#   BACKUP_RETENTION_DAYS delete dumps older than this (default: 14)
#   DATABASE_URL          used only when docker is not available

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/podmonitor}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

umask 077
mkdir -p "$BACKUP_DIR"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$BACKUP_DIR/podcap-$STAMP.dump"

echo "[backup] starting dump to $OUT"

if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q '^podmonitor-postgres$'; then
  docker compose exec -T postgres pg_dump -U podmonitor -d podmonitor -Fc -f - > "$OUT"
else
  # No container running: dump over a direct connection instead.
  : "${DATABASE_URL:?DATABASE_URL must be set when the postgres container is not running}"
  pg_dump "$DATABASE_URL" -Fc -f "$OUT"
fi

# A zero-byte dump is worse than no dump: the cron alert would stay quiet while the
# backup silently broke. Fail loudly instead.
if [ ! -s "$OUT" ]; then
  echo "[backup] ERROR: dump file is empty, removing it" >&2
  rm -f "$OUT"
  exit 1
fi

echo "[backup] wrote $OUT ($(du -h "$OUT" | cut -f1))"

find "$BACKUP_DIR" -name 'podcap-*.dump' -mtime "+$RETENTION_DAYS" -delete
echo "[backup] retention: removed dumps older than $RETENTION_DAYS days"
