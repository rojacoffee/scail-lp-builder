#!/usr/bin/env bash
#
# Daily local dump of the LP builder database.
#
# Complements the VPS provider's whole-disk backup: a dump can restore one table
# or one brand without rolling back every other app on this host, and it is a
# consistent copy rather than a snapshot of a running database. The dump folder
# is itself inside the provider backup.
#
#   BACKUP_DIR      (default <repo>/.backups)
#   BACKUP_KEEP     (default 7 — newest dumps to retain)
#   MIN_FREE_BYTES  (default 5 GiB — skip the dump when the disk is fuller than this)
#
# Connection comes from DATABASE_URL in <repo>/.env. pg_dump takes an MVCC
# snapshot: no downtime, do not stop the app.

set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$REPO/.backups}"
BACKUP_KEEP="${BACKUP_KEEP:-7}"
MIN_FREE_BYTES="${MIN_FREE_BYTES:-5368709120}"

log() { printf '%s [lp-backup] %s\n' "$(date +%H:%M:%S)" "$*"; }

# Read only the DATABASE_URL line; never source .env (it holds other secrets).
DB_URL="$(grep -E '^DATABASE_URL=' "$REPO/.env" | head -1 | cut -d= -f2- | tr -d '"' | sed 's/[?&]schema=public//')"
if [ -z "$DB_URL" ]; then
  log "FAIL: DATABASE_URL not found in .env"
  exit 1
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

free_bytes="$(df --output=avail -B1 "$BACKUP_DIR" | tail -1 | tr -d ' ')"
if [ "$free_bytes" -lt "$MIN_FREE_BYTES" ]; then
  log "SKIP: only $((free_bytes / 1024 / 1024)) MiB free on disk; not adding a dump"
  exit 1
fi

file="$BACKUP_DIR/scail-lp-$(date +%Y%m%d-%H%M%S).dump"
log "dumping -> $file"
# -Fc: compressed custom format, allows restoring single tables.
pg_dump -Fc -d "$DB_URL" -f "$file"
chmod 600 "$file"

# Integrity: non-empty and readable as a custom-format archive.
if [ ! -s "$file" ] || ! pg_restore --list "$file" >/dev/null 2>&1; then
  log "FAIL: dump is empty or unreadable; removing"
  rm -f "$file"
  exit 1
fi
log "ok: $(du -h "$file" | cut -f1)"

# Retention: keep the newest BACKUP_KEEP dumps.
mapfile -t dumps < <(ls -1t "$BACKUP_DIR"/scail-lp-*.dump 2>/dev/null || true)
if [ "${#dumps[@]}" -gt "$BACKUP_KEEP" ]; then
  for old in "${dumps[@]:$BACKUP_KEEP}"; do
    log "prune $old"
    rm -f "$old"
  done
fi
log "done (${#dumps[@]} dumps before pruning, keep $BACKUP_KEEP)"
