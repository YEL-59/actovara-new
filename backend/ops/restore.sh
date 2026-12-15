#!/usr/bin/env bash
# Restores one backup folder into an EMPTY database and an empty files folder. See ops/RESTORE.md.
#
# Usage: restore.sh <backup folder>
# Required: PGDATABASE (superuser connection, roles.sql already run), FILE_STORAGE_DIR, BACKUP_PASSPHRASE_FILE
set -euo pipefail
umask 077

source_dir="${1:?usage: restore.sh <backup folder>}"
: "${PGDATABASE:?set PGDATABASE}" "${FILE_STORAGE_DIR:?set FILE_STORAGE_DIR}" "${BACKUP_PASSPHRASE_FILE:?set BACKUP_PASSPHRASE_FILE}"

(cd "$source_dir" && sha256sum --check --quiet SHA256SUMS)

# Refuse to write over anything.
tables="$(psql --no-psqlrc --tuples-only --no-align -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'" | tr -d '\r')"
[ "$tables" = "0" ] || { echo "restore: database '$PGDATABASE' is not empty ($tables tables); nothing was changed" >&2; exit 1; }
mkdir -p "$FILE_STORAGE_DIR"
[ -z "$(ls -A "$FILE_STORAGE_DIR")" ] || { echo "restore: FILE_STORAGE_DIR is not empty; nothing was changed" >&2; exit 1; }

decrypt() {
  gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" --decrypt "$1"
}

decrypt "$source_dir/database.dump.gpg" | pg_restore --dbname="$PGDATABASE" --exit-on-error --single-transaction
decrypt "$source_dir/files.tar.gz.gpg" | tar -C "$FILE_STORAGE_DIR" -xzf -

echo "restore: done"
