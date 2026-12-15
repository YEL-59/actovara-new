# Backup and restore runbook

Target (developer brief): daily backups, kept 30 days, with point-in-time recovery.

## What is backed up

| Item | How | Where it comes from |
|---|---|---|
| Database | `pg_dump` custom format, AES-256 encrypted | `database.dump.gpg` |
| Uploaded files | `tar.gz`, AES-256 encrypted | `files.tar.gz.gpg` |
| Checksums | SHA-256 of both | `SHA256SUMS` |

Not in the backup, and to be kept separately in a password manager: the backup passphrase, `backend/.env` (database passwords, `FILE_SIGNING_SECRET`) and the TLS and DNS access.

## Daily backup

Run as the `postgres` system user. Row-Level Security is forced on the tenant tables, so the application and owner database users **cannot** take a backup: `pg_dump` stops with an error.

```bash
PGDATABASE=actovara \
FILE_STORAGE_DIR=/var/lib/actovara/files \
BACKUP_DIR=/var/backups/actovara \
BACKUP_PASSPHRASE_FILE=/etc/actovara/backup.passphrase \
OFFSITE_COMMAND=/usr/local/bin/actovara-offsite \
bash ops/backup.sh
```

- The passphrase file is readable by the backup user only (`chmod 600`). Without the passphrase the backups cannot be read, so keep a second copy off the server.
- `OFFSITE_COMMAND` is a script of your own that copies the folder it is given to storage on another provider (for example with `rclone copy`). The backup warns until it is set.
- The `postgres` user must be able to read the files folder.
- Local copies older than `RETENTION_DAYS` (30) are removed. Set the same retention on the off-server storage.
- Schedule with cron or a systemd timer and alert on a non-zero exit (task 10.9).

## Point-in-time recovery

The daily dump restores to the moment it was taken. Recovery to any minute needs continuous WAL archiving on the server (`archive_mode = on`, an `archive_command` that ships WAL off the server, and a periodic `pg_basebackup`), for example with pgBackRest. **This is not set up yet**: it needs the production server.

## Restore into an empty environment

1. Install Node.js 22, PostgreSQL (same major version or newer), `gpg`, and the application at the same commit as the backup.
2. Create an empty database and the two database users, as an administrator:
   ```bash
   createdb actovara
   printf "\\set owner_password '%s'\n\\set app_password '%s'\n\\i prisma/roles.sql\n" "$OWNER_PASSWORD" "$APP_PASSWORD" \
     | psql -d actovara -v ON_ERROR_STOP=1 -q -o /dev/null
   ```
3. Restore. The script checks the checksums and refuses a database or files folder that is not empty:
   ```bash
   PGDATABASE=actovara FILE_STORAGE_DIR=/var/lib/actovara/files \
   BACKUP_PASSPHRASE_FILE=/etc/actovara/backup.passphrase \
   bash ops/restore.sh /var/backups/actovara/<timestamp>
   ```
4. Give the files folder to the user that runs the API.
5. Put back `backend/.env`, run `npx prisma migrate deploy`, start the API.
6. Check: `GET /api/health` returns 200, sign in, open a property, download a certificate.

## Drill record

| Date | Environment | Backup | Restore | Result |
|---|---|---|---|---|
| 2026-12-05 | Two new local PostgreSQL 17 instances, seeded demo data and one uploaded certificate (Windows, Git Bash) | 1.8 s | 2.4 s | Row counts matched in 26 tables; files identical; sign-in and file download worked on the restored copy; a second restore was refused |

These times are for a very small data set. Repeat the drill on staging with realistic volume, from the off-server copy (task 10.10).
