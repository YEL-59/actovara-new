#!/usr/bin/env bash
# Encrypted backup of the database and the uploaded files. See ops/RESTORE.md.
#
# Required: PGDATABASE (with the usual libpq variables), FILE_STORAGE_DIR, BACKUP_DIR, BACKUP_PASSPHRASE_FILE
# Optional: RETENTION_DAYS (default 30), OFFSITE_COMMAND (called with the new backup folder as its argument)
#
# The database user must be a superuser or have BYPASSRLS: Row-Level Security is forced on every
# tenant table, so any other user cannot read all rows and pg_dump stops with an error.
set -euo pipefail
umask 077

: "${PGDATABASE:?set PGDATABASE}" "${FILE_STORAGE_DIR:?set FILE_STORAGE_DIR}" "${BACKUP_DIR:?set BACKUP_DIR}"
: "${BACKUP_PASSPHRASE_FILE:?set BACKUP_PASSPHRASE_FILE}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
[ -s "$BACKUP_PASSPHRASE_FILE" ] || { echo "backup: the passphrase file is missing or empty" >&2; exit 1; }
[ -d "$FILE_STORAGE_DIR" ] || { echo "backup: FILE_STORAGE_DIR does not exist" >&2; exit 1; }

encrypt() {
  gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" \
    --symmetric --cipher-algo AES256 --output "$1"
}

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
work="$BACKUP_DIR/.partial-$stamp"
final="$BACKUP_DIR/$stamp"
mkdir -p "$work"
trap 'rm -rf "$work"' EXIT

# Database first: a file uploaded in between is then an extra file, never a missing one.
pg_dump --format=custom | encrypt "$work/database.dump.gpg"
tar -C "$FILE_STORAGE_DIR" -czf - . | encrypt "$work/files.tar.gz.gpg"
(cd "$work" && sha256sum database.dump.gpg files.tar.gz.gpg > SHA256SUMS)

mv "$work" "$final"
trap - EXIT

if [ -n "${OFFSITE_COMMAND:-}" ]; then
  "$OFFSITE_COMMAND" "$final"
else
  echo "backup: WARNING: OFFSITE_COMMAND is not set, so this copy is only on this machine" >&2
fi

# Only folders named like a backup, directly inside BACKUP_DIR, are ever removed.
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20??????T??????Z' -mtime "+$RETENTION_DAYS" -exec rm -rf -- {} +

echo "$final"
