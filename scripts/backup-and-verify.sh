#!/usr/bin/env bash
# Backs up the production database and Storage files to one encrypted archive,
# then proves the archive restores into a throwaway local PostgreSQL 17.
#
# Only reads from production. Run it yourself: it asks for the database password
# and for a new passphrase that encrypts the archive. Keep the passphrase in a
# password manager; without it the backup is useless.
#
# Needs: Homebrew postgresql@17 and gnupg, and a signed-in Supabase CLI.
#
# Open an archive later:
#   gpg --decrypt FILE.tar.gpg | tar -xf - -C SOME_PRIVATE_FOLDER
#
# NOT covered: Vault secrets, Edge Function secrets, Vercel environment
# variables, Auth and project settings, database roles. The local restore test
# proves the data and schema load; it is not a full Supabase recovery drill.
#
# Optional: OL_BACKUP_DIR (default ~/OneLedger-backups), OL_DB_URL (source,
# without a password), OL_SKIP_FILES=1, PG_BIN_DIR.

set -euo pipefail
umask 077
export LC_ALL=C LANG=C

PROJECT_REF="zttxsaiywkfrbdxgzbjd"
PG="${PG_BIN_DIR:-/opt/homebrew/opt/postgresql@17/bin}"
SRC="${OL_DB_URL:-postgresql://postgres.${PROJECT_REF}@aws-0-eu-west-2.pooler.supabase.com:5432/postgres}"
OUT="${OL_BACKUP_DIR:-$HOME/OneLedger-backups}"
SKIP_FILES="${OL_SKIP_FILES:-0}"

die() { echo "FAILED: $*" >&2; exit 1; }

[ -x "$PG/pg_dump" ] || die "PostgreSQL 17 not found in $PG"
"$PG/pg_dump" --version | grep -q ' 17\.' || die "pg_dump in $PG is not version 17"
command -v gpg >/dev/null || die "gpg is not installed"
if [ "$SKIP_FILES" != 1 ]; then
  command -v supabase >/dev/null || die "the Supabase CLI is not installed"
fi
case "$SRC" in
  *://*:*@*) die "OL_DB_URL must not contain a password" ;;
esac

mkdir -p "$OUT"
if git -C "$OUT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  die "$OUT is inside a git checkout. Backups must never be committed."
fi
OUT="$(cd "$OUT" && pwd)"

# Plaintext only ever lives here, and is removed however the script ends.
# A short path keeps the local socket under the OS length limit.
W="$(mktemp -d /tmp/olbk.XXXXXX)"
cleanup() {
  "$PG/pg_ctl" -D "$W/pg" stop -m immediate >/dev/null 2>&1 || true
  rm -rf "$W"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

if [ -z "${PGPASSWORD:-}" ]; then
  read -r -s -p "Database password: " PGPASSWORD
  echo
fi
read -r -s -p "New passphrase to encrypt the backup (12+ characters): " PASS
echo
read -r -s -p "Repeat the passphrase: " PASS2
echo
[ "$PASS" = "$PASS2" ] || die "the passphrases differ"
[ "${#PASS}" -ge 12 ] || die "the passphrase is shorter than 12 characters"
export PGPASSWORD
export PGSSLMODE="${PGSSLMODE:-require}"

# Row counts for every dumped table, plus counts of schema objects.
cat >"$W/counts.sql" <<'SQL'
select format('%I.%I', n.nspname, c.relname) || ' ' ||
  (xpath('/row/c/text()', query_to_xml(
    format('select count(*) as c from only %I.%I', n.nspname, c.relname),
    false, true, '')))[1]::text
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r'
  and n.nspname in ('public', 'auth', 'storage', 'supabase_migrations')
  and not exists (select 1 from pg_depend d
                  where d.classid = 'pg_class'::regclass
                    and d.objid = c.oid and d.deptype = 'e')
union all
select '#policies ' || count(*) from pg_policies where schemaname in ('public', 'storage')
union all
select '#functions ' || count(*) from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and not exists (select 1 from pg_depend d
                    where d.classid = 'pg_proc'::regclass
                      and d.objid = p.oid and d.deptype = 'e')
union all
select '#constraints ' || count(*) from pg_constraint
  where connamespace = 'public'::regnamespace
union all
select '#triggers ' || count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where not t.tgisinternal and c.relnamespace = 'public'::regnamespace
order by 1;
SQL

# One transaction holds a snapshot so the dump and the counts describe the same
# moment, even while the app keeps writing.
cat >"$W/source.sql" <<'SQL'
\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned
\pset fieldsep '\t'
set statement_timeout = 0;
set idle_in_transaction_session_timeout = 0;
set row_security = off;
begin isolation level repeatable read read only;
\o /dev/null
select pg_export_snapshot() as snap \gset
\o
\setenv OL_SNAP :snap
\! "$OL_PG/pg_dump" -d "$OL_SRC" -Fc --snapshot="$OL_SNAP" -n public -n auth -n storage -n supabase_migrations -f "$OL_W/payload/database.dump" && touch "$OL_W/dump.ok"
\o :w/payload/counts.txt
\i :w/counts.sql
\o :w/payload/files.tsv
select to_regclass('storage.objects') is not null as has_files \gset
\if :has_files
select bucket_id, name, coalesce(metadata->>'size', '') from storage.objects order by 1, 2;
\endif
\o :w/payload/cron-jobs.tsv
select to_regclass('cron.job') is not null as has_cron \gset
\if :has_cron
select jobname, schedule, active, replace(command, E'\n', ' ') from cron.job order by 1;
\endif
\o
commit;
SQL

echo "1/4 Dumping the database..."
mkdir -p "$W/payload/files"
OL_PG="$PG" OL_SRC="$SRC" OL_W="$W" \
  "$PG/psql" -X -q -d "$SRC" -v "w=$W" -f "$W/source.sql" || die "could not read the database"
[ -f "$W/dump.ok" ] || die "pg_dump did not finish"
[ -s "$W/payload/counts.txt" ] || die "no row counts were collected"
unset PGPASSWORD PGSSLMODE

MISSING=0
TOTAL=0
if [ "$SKIP_FILES" = 1 ]; then
  echo "2/4 Skipping Storage files (OL_SKIP_FILES=1)."
else
  echo "2/4 Downloading Storage files..."
  while IFS=$'\t' read -r bucket name size; do
    [ -n "$bucket" ] || continue
    TOTAL=$((TOTAL + 1))
    case "/$bucket/$name/" in
      */../*) echo "  refused unsafe name in $bucket" >&2; MISSING=$((MISSING + 1)); continue ;;
    esac
    dest="$W/payload/files/$bucket/$name"
    mkdir -p "$(dirname "$dest")"
    if ! supabase storage cp "ss:///$bucket/$name" "$dest" --linked \
        --project-ref "$PROJECT_REF" --experimental </dev/null >/dev/null 2>"$W/cp.log"; then
      echo "  download failed (bucket $bucket): $(tail -n 1 "$W/cp.log")" >&2
      MISSING=$((MISSING + 1))
    elif [ -n "$size" ] && [ "$(wc -c <"$dest" | tr -d ' ')" != "$size" ]; then
      echo "  wrong size after download (bucket $bucket)" >&2
      MISSING=$((MISSING + 1))
    fi
  done <"$W/payload/files.tsv"
  echo "  $((TOTAL - MISSING)) of $TOTAL files downloaded."
fi

echo "3/4 Encrypting..."
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BASE="$OUT/oneledger-$STAMP"
ARCHIVE="$BASE.unverified.tar.gpg"
tar -C "$W/payload" -cf - . |
  gpg --batch --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-fd 3 \
    --symmetric --cipher-algo AES256 -o "$ARCHIVE" 3< <(printf '%s' "$PASS")
rm -rf "$W/payload"

echo "4/4 Restore test from the encrypted file..."
# Nothing below may reach a remote server.
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE
mkdir "$W/restored"
gpg --batch --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-fd 3 \
  --decrypt "$ARCHIVE" 3< <(printf '%s' "$PASS") | tar -C "$W/restored" -xf -
unset PASS PASS2

"$PG/initdb" -D "$W/pg" -U postgres --auth=trust --locale=C -E UTF8 >/dev/null
"$PG/pg_ctl" -D "$W/pg" -o "-c listen_addresses='' -p 54329 -k $W" -l "$W/pg.log" -w start >/dev/null
local_psql() { "$PG/psql" -X -q -h "$W" -p 54329 -U postgres -d restore -v ON_ERROR_STOP=1 "$@"; }
"$PG/createdb" -h "$W" -p 54329 -U postgres restore
# Stand-ins for what Supabase provides outside the dumped schemas.
local_psql >/dev/null <<'SQL'
create role anon;
create role authenticated;
create role service_role bypassrls;
create role authenticator;
create role supabase_admin;
create role supabase_auth_admin;
create role supabase_storage_admin;
create role supabase_realtime_admin;
create role dashboard_user;
create schema extensions;
create extension pgcrypto with schema extensions;
create extension "uuid-ossp" with schema extensions;
drop schema public;
SQL
"$PG/pg_restore" -h "$W" -p 54329 -U postgres -d restore --no-owner --no-privileges \
  "$W/restored/database.dump" 2>"$W/restore.log" || true
ERRORS="$(grep -c '^pg_restore: error:' "$W/restore.log" || true)"
local_psql -t -A -o "$W/restored-counts.txt" -f "$W/counts.sql" || die "could not count restored rows (archive kept: $ARCHIVE)"

if ! diff <(grep . "$W/restored/counts.txt") <(grep . "$W/restored-counts.txt") >"$W/diff.txt"; then
  echo "Differences (< production, > restored):" >&2
  cat "$W/diff.txt" >&2
  grep -E 'ERROR:' "$W/restore.log" >"$BASE.restore-errors.txt" || true
  die "the restored database does not match. Archive kept as unverified: $ARCHIVE"
fi
if [ "$ERRORS" != 0 ]; then
  # ERROR lines only: other lines can quote row data.
  grep -E 'ERROR:' "$W/restore.log" >"$BASE.restore-errors.txt" || true
  die "counts match but the restore reported $ERRORS errors; see $BASE.restore-errors.txt. Archive kept as unverified: $ARCHIVE"
fi
if [ "$MISSING" != 0 ]; then
  die "database verified, but $MISSING of $TOTAL files are missing. Archive kept as unverified: $ARCHIVE"
fi

mv "$ARCHIVE" "$BASE.tar.gpg"
echo
echo "PASSED: $(grep -vc '^#' "$W/restored-counts.txt") tables match, no restore errors."
[ "$SKIP_FILES" = 1 ] && echo "Storage files were NOT included."
echo "Backup: $BASE.tar.gpg ($(du -h "$BASE.tar.gpg" | cut -f1 | tr -d ' '))"
echo "Copy it somewhere off this computer. Not included: Vault and function secrets,"
echo "Vercel variables, Auth settings and database roles."
