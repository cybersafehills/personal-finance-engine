#!/usr/bin/env bash
# Disposable-PostgreSQL migration tests for the Phase 3 accounting schema.
#
# WHAT THIS PROVES: the full migration chain (supabase/migrations/*.sql)
# applies cleanly to a genuinely empty database, twice, byte-for-byte
# reproducibly; the accounting-effect invariants added in
# 20260818130000_accounting_foundation.sql accept and reject exactly the
# states they should; and transactions.net_effect_rwf remains a
# GENERATED ALWAYS AS (...) STORED column - never an ordinary nullable one -
# throughout. This is the test suite that would have caught the production
# push failure described in that migration's comments, had it existed
# first. See supabase/migrations/README.md for how this fits into the
# pre-migration checklist.
#
# WHAT THIS NEVER DOES: touch the linked Supabase project. Every database
# created here is disposable. In the default (local) mode this script
# spawns and tears down its own throwaway PostgreSQL cluster. In external
# mode (see below) it targets a Postgres instance the CALLER already
# started and owns the lifecycle of (e.g. a GitHub Actions service
# container) - this script never starts, stops, or otherwise manages that
# instance, it only creates/drops disposable databases within it.
# assert_not_production_target() below is a hard, always-on safety gate in
# BOTH modes refusing to run against anything that looks like the linked
# Supabase project, regardless of which mode is active or who configured
# the environment.
#
# MODES (PFE_PG_MODE, default "spawn"):
#   spawn     (default, unchanged local behavior) - this script runs
#             initdb/pg_ctl itself to create a throwaway cluster, and
#             tears it down on exit via the trap below. Requires
#             PostgreSQL 17.x server+client binaries on PATH (or set
#             PG_BIN_DIR to their directory - e.g. Homebrew's
#             /opt/homebrew/opt/postgresql@17/bin).
#   external  - connects to a Postgres instance the caller already started
#               and left running (PGHOST/PGPORT/PGUSER/PGPASSWORD already
#               exported, standard psql/libpq environment variables - no
#               custom variable names). This script never spawns or stops
#               that server; it only needs `psql`/`pg_dump` client
#               binaries on PATH and requires the live server to report
#               major version 17 (verified via `SHOW server_version_num`
#               after connecting, not by inspecting a local binary, since
#               there may be no local `postgres` server binary in this
#               mode at all). Intended for CI (see
#               .github/workflows/ci.yml), where a `postgres:17` service
#               container is already running before this script starts.
#
# Version 17 is required in both modes to match the linked project's
# Postgres engine (see supabase/config.toml major_version and
# `supabase projects list` database.postgres_engine). If unavailable,
# this script exits with a clear message rather than silently testing
# against a mismatched version - it does not fall back to Docker in
# "spawn" mode (not required/used there).
#
# USAGE:
#   supabase/migrations/tests/run_migration_tests.sh                # local, spawns its own cluster
#   PFE_PG_MODE=external supabase/migrations/tests/run_migration_tests.sh   # CI, targets an already-running instance
#
# Exit code 0 = every lettered test (A-I) passed. Nonzero = see output for
# which test failed; no cleanup is skipped either way (spawn mode) / no
# production access is ever possible (either mode - see
# assert_not_production_target).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIGRATIONS_DIR="$(cd "$SCRIPT_DIR/../" && pwd)"
REPO_ROOT="$(cd "$MIGRATIONS_DIR/../.." && pwd)"

PFE_PG_MODE="${PFE_PG_MODE:-spawn}"

# ===========================================================================
# Hard safety gate: refuse to run against anything that looks like the
# linked Supabase production project, in EITHER mode, regardless of how
# the calling environment was configured. This does not rely on a
# developer/CI author remembering not to set a secret - it actively
# inspects the environment this script is about to use and aborts before
# issuing a single SQL statement if anything looks unsafe.
# ===========================================================================
assert_not_production_target() {
  # 1. Known Supabase-CLI/production environment variable names must not
  # be present at all in this process - their mere presence indicates
  # something intends this shell to have production reach, which this
  # script must never use even if PGHOST/PGPORT happen to look benign.
  local unsafe_vars=(
    SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD SUPABASE_SERVICE_ROLE_KEY
    SUPABASE_URL SUPABASE_ANON_KEY DATABASE_URL MOMO_INGEST_SECRET
  )
  local var
  for var in "${unsafe_vars[@]}"; do
    if [ -n "${!var:-}" ]; then
      echo "FAIL: refusing to run - environment variable $var is set. This" >&2
      echo "      suggests a production/remote Supabase credential is available" >&2
      echo "      to this shell. This test suite must only ever target a" >&2
      echo "      disposable local or CI-ephemeral Postgres instance." >&2
      exit 1
    fi
  done

  # 2. PGHOST must not resemble a Supabase-managed hostname or reference
  # this specific project's ref, however it was set.
  local host="${PGHOST:-}"
  case "$host" in
    *supabase.co* | *supabase.com* | *pooler.supabase.com* | *zttxsaiywkfrbdxgzbjd*)
      echo "FAIL: refusing to run - PGHOST ('$host') looks like a Supabase-managed" >&2
      echo "      or project-specific hostname. This test suite must only ever" >&2
      echo "      target a disposable local or CI-ephemeral Postgres instance." >&2
      exit 1
      ;;
  esac
}

assert_not_production_target

if [ "$PFE_PG_MODE" = "spawn" ]; then
  PG_BIN_DIR="${PG_BIN_DIR:-/opt/homebrew/opt/postgresql@17/bin}"

  if [ ! -x "$PG_BIN_DIR/pg_ctl" ]; then
    # Fall back to whatever is on PATH, but require it to report major
    # version 17 - a mismatched pg_dump/pg_ctl against this schema is not
    # a meaningful test of production compatibility.
    if command -v pg_ctl >/dev/null 2>&1; then
      PG_BIN_DIR="$(dirname "$(command -v pg_ctl)")"
    else
      echo "FAIL: no PostgreSQL 17 pg_ctl found. Set PG_BIN_DIR or install postgresql@17." >&2
      exit 1
    fi
  fi

  PG_VERSION_MAJOR="$("$PG_BIN_DIR/postgres" --version | grep -oE '[0-9]+' | head -1)"
  if [ "$PG_VERSION_MAJOR" != "17" ]; then
    echo "FAIL: found PostgreSQL major version $PG_VERSION_MAJOR at $PG_BIN_DIR, need 17 (matches the linked project)." >&2
    exit 1
  fi

  export PATH="$PG_BIN_DIR:$PATH"

  WORKDIR="$(mktemp -d /tmp/pfe_migration_tests.XXXXXX)"
  SOCK_DIR="$(mktemp -d /tmp/pfe_migration_tests_sock.XXXXXX)"
  PGPORT_TEST=55555
  export PGHOST="$SOCK_DIR"
  export PGPORT="$PGPORT_TEST"
  export PGUSER=postgres
elif [ "$PFE_PG_MODE" = "external" ]; then
  if ! command -v psql >/dev/null 2>&1; then
    echo "FAIL: PFE_PG_MODE=external requires psql on PATH (client only - no server binary needed)." >&2
    exit 1
  fi
  if ! command -v pg_dump >/dev/null 2>&1; then
    echo "FAIL: PFE_PG_MODE=external requires pg_dump on PATH." >&2
    exit 1
  fi
  : "${PGHOST:?PFE_PG_MODE=external requires PGHOST to already be exported by the caller}"
  : "${PGPORT:?PFE_PG_MODE=external requires PGPORT to already be exported by the caller}"
  : "${PGUSER:?PFE_PG_MODE=external requires PGUSER to already be exported by the caller}"
else
  echo "FAIL: unknown PFE_PG_MODE '$PFE_PG_MODE' - expected 'spawn' or 'external'." >&2
  exit 1
fi

PASS_COUNT=0
FAIL_COUNT=0

pass() { echo "PASS: $1"; PASS_COUNT=$((PASS_COUNT + 1)); }
fail() { echo "FAIL: $1" >&2; FAIL_COUNT=$((FAIL_COUNT + 1)); }

# Scratch space for test artifacts (schema dumps used by test I) that is
# needed in both modes - independent of $WORKDIR, which in "spawn" mode is
# specifically the throwaway cluster's own data directory.
ARTIFACT_DIR="$(mktemp -d /tmp/pfe_migration_test_artifacts.XXXXXX)"

if [ "$PFE_PG_MODE" = "spawn" ]; then
  cleanup() {
    pg_ctl -D "$WORKDIR/pgdata" stop -m fast >/dev/null 2>&1 || true
    rm -rf "$WORKDIR" "$SOCK_DIR" "$ARTIFACT_DIR"
  }
  trap cleanup EXIT

  echo "=== bootstrapping disposable PostgreSQL 17 cluster ==="
  # PostgreSQL 17 on macOS aborts at startup with "postmaster became
  # multithreaded during startup" unless a locale is pinned in the
  # environment as well - initdb's --locale=C alone is not enough for the
  # postmaster process itself.
  export LC_ALL=C LANG=C
  initdb -D "$WORKDIR/pgdata" -U postgres --auth=trust --locale=C -E UTF8 >/dev/null
  pg_ctl -D "$WORKDIR/pgdata" -o "-p $PGPORT_TEST -c listen_addresses='' -k $SOCK_DIR" -l "$WORKDIR/pg.log" start >/dev/null
else
  echo "=== connecting to external PostgreSQL instance (PGHOST=$PGHOST PGPORT=$PGPORT) ==="
  SERVER_VERSION_NUM="$(psql -d postgres -t -A -c "show server_version_num;")"
  SERVER_MAJOR="${SERVER_VERSION_NUM:0:2}"
  if [ "$SERVER_MAJOR" != "17" ]; then
    echo "FAIL: external Postgres reports server_version_num=$SERVER_VERSION_NUM (major $SERVER_MAJOR), need 17 (matches the linked project)." >&2
    exit 1
  fi

  # Best-effort tidy-up of the disposable test databases this script
  # creates within the external instance. Not required for correctness in
  # CI (the whole service container is torn down by the runner regardless)
  # but keeps behavior sane if this script is ever pointed at a
  # longer-lived external instance.
  cleanup() {
    for db in pfe_h pfe_g pfe_ade pfe_i1 pfe_i2 pfe_j pfe_k pfe_rls pfe_tt; do
      psql -d postgres -c "drop database if exists \"$db\";" >/dev/null 2>&1 || true
    done
    rm -rf "$ARTIFACT_DIR"
  }
  trap cleanup EXIT
fi

# Two files with one version number: production records the number once, so the second
# file is silently skipped there even though this harness would apply both.
DUPLICATE_VERSIONS="$(for f in "$MIGRATIONS_DIR"/*.sql; do basename "$f" | cut -d_ -f1; done | sort | uniq -d | tr '\n' ' ')"
if [ -n "$DUPLICATE_VERSIONS" ]; then
  echo "FAIL: duplicate migration version(s): $DUPLICATE_VERSIONS- renumber the one production has not applied" >&2
  exit 1
fi

apply_chain() {
  local dbname="$1"
  local migrations=("$MIGRATIONS_DIR"/*.sql)
  # The ownership-backfill migration is only ever safe to apply once a
  # real owner exists - see that migration's own comments. A genuinely
  # fresh database (this function's contract) has no owner yet, so
  # simulate the real intended production sequencing here: apply every
  # migration up through the one that creates handle_new_user(), have one
  # synthetic "owner" sign up (exactly what a real fresh deployment
  # requires before the backfill migration can run), then continue
  # applying the rest of the chain. This is not a workaround for the test
  # harness - it is the actual required operational order, modeled
  # accurately. Triggered off the specific migration filename that
  # creates the trigger, not "the last file" - later migrations (e.g.
  # Phase C) legitimately come after the backfill migration in the
  # directory listing.
  local owner_trigger_migration="20260821000000_phase_b_identity_and_tenancy.sql"
  for f in "${migrations[@]}"; do
    psql -d "$dbname" -v ON_ERROR_STOP=1 -f "$f" >/dev/null
    if [[ "$f" == *"$owner_trigger_migration" ]]; then
      psql -d "$dbname" -t -A -c "insert into auth.users (email) values ('test-owner@example.com');" >/dev/null
    fi
  done
}

# Roles are cluster-global in Postgres, so a DO block guards against
# "already exists" on the second and subsequent disposable databases
# created within the same cluster by this script.
bootstrap_db() {
  local dbname="$1"
  psql -d postgres -v ON_ERROR_STOP=1 -c "drop database if exists \"$dbname\";" >/dev/null
  psql -d postgres -v ON_ERROR_STOP=1 -c "create database \"$dbname\";" >/dev/null
  psql -d postgres -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;
SQL
  psql -d "$dbname" -v ON_ERROR_STOP=1 >/dev/null <<SQL
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
alter database "$dbname" set search_path to public, extensions;
-- Mirrors ALL THREE postgres-owned default-privilege entries confirmed
-- live on the linked production project (pg_default_acl), not just
-- tables - production's function/sequence defaults independently grant
-- anon/authenticated too (this is what
-- 20260819000000_harden_function_and_sequence_default_privileges.sql
-- exists to fix). Without also seeding the function/sequence defaults
-- here, this disposable database would start from a *better* baseline
-- than production actually has, and the tests below would not be
-- exercising the real problem.
alter default privileges for role postgres in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to anon, authenticated, service_role;

-- Minimal mock of the Supabase-platform-managed auth schema (Phase B).
-- Real Supabase provisions the full GoTrue schema on every project; this
-- disposable cluster only needs the two primitives the Phase B migrations
-- and RLS policies actually depend on: an auth.users table shaped closely
-- enough to support a foreign key and the new-user trigger, and
-- auth.uid() itself, defined identically to Supabase's own (reads the
-- current request's JWT "sub" claim from a session-local GUC) so tests can
-- simulate "signed in as user X" with
-- set_config('request.jwt.claim.sub', '<uuid>', true).
create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;
create table if not exists auth.users (
  id uuid primary key default extensions.gen_random_uuid(),
  email text,
  email_confirmed_at timestamptz,
  phone_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists auth.mfa_factors (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('unverified', 'verified')),
  created_at timestamptz not null default now()
);
-- What the recovery rules read from GoTrue: live sessions and when a password
-- reset or email change was last asked for.
alter table auth.users
  add column if not exists recovery_sent_at timestamptz,
  add column if not exists email_change_sent_at timestamptz,
  add column if not exists banned_until timestamptz,
  add column if not exists raw_app_meta_data jsonb;
create table if not exists auth.sessions (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  not_after timestamptz
);
create or replace function auth.uid()
returns uuid
language sql
stable
as \$\$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
\$\$;
create or replace function auth.jwt()
returns jsonb
language sql
stable
as \$\$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb,
    '{}'::jsonb
  )
\$\$;

-- Real Supabase provisions the supabase_realtime publication on every
-- project; this disposable cluster doesn't, so
-- 20260828000000_realtime_publication.sql's ALTER PUBLICATION statements
-- would otherwise fail here (and nowhere else) with "publication
-- supabase_realtime does not exist". Pre-creating an empty one mirrors
-- what the real platform already does, rather than papering over a
-- genuine migration problem.
do \$\$
begin
  if not exists (select from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end
\$\$;

-- Minimal mock of the Supabase-platform-managed storage schema (Phase K:
-- 20260903000000_phase_k_report_artifacts.sql's "insert into
-- storage.buckets (...)") - just enough columns to satisfy that one
-- insert. Real Supabase provisions the full Storage API schema;
-- this disposable cluster only needs the table to exist.
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
-- Profile avatars (20261121120624) add policies on storage.objects that call
-- storage.foldername; Supabase provides both, the disposable cluster mocks them.
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text,
  name text
);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[]
language sql immutable as \$fn\$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] \$fn\$;
SQL
}

# ===========================================================================
# H. Fresh database can execute the complete migration chain successfully.
# ===========================================================================
echo "=== H: fresh chain application ==="
bootstrap_db "pfe_h"
if apply_chain "pfe_h"; then
  pass "H: full migration chain applied cleanly to an empty database"
else
  fail "H: migration chain failed against an empty database"
fi

# ===========================================================================
# F. net_effect_rwf remains a GENERATED column after the full chain.
# ===========================================================================
echo "=== F: generated-column status preserved ==="
GEN_STATUS="$(psql -d pfe_h -t -A -c "select is_generated from information_schema.columns where table_schema='public' and table_name='transactions' and column_name='net_effect_rwf';")"
if [ "$GEN_STATUS" = "ALWAYS" ]; then
  pass "F: net_effect_rwf is still GENERATED ALWAYS after the full migration chain"
else
  fail "F: net_effect_rwf is_generated='$GEN_STATUS', expected 'ALWAYS' - a migration silently converted it to an ordinary column"
fi

# ===========================================================================
# G. A production-like row inserted BEFORE the accounting-foundation
# migration survives it unmodified, and the 5 new columns start NULL.
# ===========================================================================
echo "=== G: pre-existing row survives migration unmodified ==="
bootstrap_db "pfe_g"
psql -d pfe_g -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/20260818000000_baseline_existing_schema.sql" >/dev/null

psql -d pfe_g -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into public.momo_messages (raw_message, message_fingerprint, parser_version)
values ('production-like test message', 'fp-g-1', 'test-v1');

insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
select id, 'merchant_payment', 'out', 'success', 100, 0, now(), 'test-v1'
from public.momo_messages where message_fingerprint = 'fp-g-1';
SQL

BEFORE="$(psql -d pfe_g -t -A -c "select amount_rwf, fee_rwf, direction, status, net_effect_rwf from public.transactions;")"

psql -d pfe_g -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/20260818130000_accounting_foundation.sql" >/dev/null

AFTER="$(psql -d pfe_g -t -A -c "select amount_rwf, fee_rwf, direction, status, net_effect_rwf from public.transactions;")"
NEW_COLS_NULL="$(psql -d pfe_g -t -A -c "select count(*) from public.transactions where principal_effect_rwf is not null or fee_effect_rwf is not null or settlement_state is not null or affects_balance is not null or effect_reason is not null;")"

if [ "$BEFORE" = "$AFTER" ] && [ "$NEW_COLS_NULL" = "0" ]; then
  pass "G: pre-existing row's original fields and net_effect_rwf are unchanged; all 5 new accounting columns are NULL"
else
  fail "G: pre-existing row was modified by the migration (before='$BEFORE' after='$AFTER' new_cols_nonnull_count=$NEW_COLS_NULL)"
fi

# ===========================================================================
# A-E. Accept/reject behavior of the accounting-effect invariants.
# ===========================================================================
echo "=== A-E: accounting-effect invariant accept/reject behavior ==="
apply_chain_up_to_130000() {
  psql -d "$1" -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/20260818000000_baseline_existing_schema.sql" >/dev/null
  psql -d "$1" -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/20260818130000_accounting_foundation.sql" >/dev/null
}

bootstrap_db "pfe_ade"
apply_chain_up_to_130000 "pfe_ade"

psql -d pfe_ade -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into public.momo_messages (raw_message, message_fingerprint, parser_version)
values ('msg-a', 'fp-a', 'test-v1'),
       ('msg-b', 'fp-b', 'test-v1'),
       ('msg-c', 'fp-c', 'test-v1'),
       ('msg-d', 'fp-d', 'test-v1'),
       ('msg-e', 'fp-e', 'test-v1'),
       ('msg-f', 'fp-f', 'test-v1'),
       ('msg-g', 'fp-g', 'test-v1'),
       ('msg-h', 'fp-h', 'test-v1');

insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
select id, 'merchant_payment', 'out', 'success', 4000, 0, now(), 'test-v1' from public.momo_messages where message_fingerprint = 'fp-a';
insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
select id, 'merchant_payment', 'out', 'success', 4000, 0, now(), 'test-v1' from public.momo_messages where message_fingerprint = 'fp-b';
insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
select id, 'merchant_payment', 'out', 'success', 4000, 0, now(), 'test-v1' from public.momo_messages where message_fingerprint = 'fp-c';
insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
select id, 'send_money', 'out', 'success', 1000, 20, now(), 'test-v1' from public.momo_messages where message_fingerprint = 'fp-d';
insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
select id, 'send_money', 'out', 'success', 1000, 20, now(), 'test-v1' from public.momo_messages where message_fingerprint = 'fp-e';
insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
select id, 'send_money', 'out', 'success', 1000, 20, now(), 'test-v1' from public.momo_messages where message_fingerprint = 'fp-f';
insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
select id, 'merchant_payment', 'out', 'success', 4000, 0, now(), 'test-v1' from public.momo_messages where message_fingerprint = 'fp-g';
insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
select id, 'money_received', 'in', 'success', 5000, 0, now(), 'test-v1' from public.momo_messages where message_fingerprint = 'fp-h';
SQL

# A. Insert with the 5 new columns left NULL -> already accepted above
# (the inserts above never set them). Confirm explicitly.
NULL_ROW_COUNT="$(psql -d pfe_ade -t -A -c "select count(*) from public.transactions where principal_effect_rwf is null and fee_effect_rwf is null and settlement_state is null and affects_balance is null and effect_reason is null;")"
if [ "$NULL_ROW_COUNT" = "8" ]; then
  pass "A: rows with all 5 new accounting columns NULL are accepted"
else
  fail "A: expected 8 rows with all-NULL accounting columns, found $NULL_ROW_COUNT"
fi

# B/E. Fully, correctly populated accounting state -> accepted.
if psql -d pfe_ade -v ON_ERROR_STOP=1 -c "
  update public.transactions
  set principal_effect_rwf = -4000, fee_effect_rwf = 0, settlement_state = 'settled', affects_balance = true, effect_reason = 'settled_outgoing_no_fee'
  where momo_message_id = (select id from public.momo_messages where message_fingerprint = 'fp-a');
" >/dev/null 2>&1; then
  pass "B: fully and correctly populated accounting state is accepted"
else
  fail "B: a correctly populated accounting state was rejected"
fi

# E. Correct relationship with a nonzero fee (principal+fee == generated net_effect_rwf).
if psql -d pfe_ade -v ON_ERROR_STOP=1 -c "
  update public.transactions
  set principal_effect_rwf = -1000, fee_effect_rwf = -20, settlement_state = 'settled', affects_balance = true, effect_reason = 'settled_outgoing_with_fee'
  where momo_message_id = (select id from public.momo_messages where message_fingerprint = 'fp-d');
" >/dev/null 2>&1; then
  pass "E: correct principal+fee relationship (with a nonzero fee) against the generated net_effect_rwf is accepted"
else
  fail "E: a correct principal+fee relationship was rejected"
fi

# C. Partially populated accounting state -> rejected.
if psql -d pfe_ade -v ON_ERROR_STOP=1 -c "
  update public.transactions
  set principal_effect_rwf = -4000
  where momo_message_id = (select id from public.momo_messages where message_fingerprint = 'fp-b');
" >/dev/null 2>&1; then
  fail "C: a partially populated accounting state was incorrectly accepted"
else
  pass "C: a partially populated accounting state is rejected"
fi

# D. principal_effect_rwf + fee_effect_rwf disagrees with net_effect_rwf -> rejected.
if psql -d pfe_ade -v ON_ERROR_STOP=1 -c "
  update public.transactions
  set principal_effect_rwf = -3000, fee_effect_rwf = 0, settlement_state = 'settled', affects_balance = true, effect_reason = 'settled_outgoing_no_fee'
  where momo_message_id = (select id from public.momo_messages where message_fingerprint = 'fp-c');
" >/dev/null 2>&1; then
  fail "D: a principal+fee sum disagreeing with net_effect_rwf was incorrectly accepted"
else
  pass "D: a principal+fee sum disagreeing with net_effect_rwf is rejected"
fi

# Also: attempting to write net_effect_rwf directly must fail (it's GENERATED ALWAYS).
if psql -d pfe_ade -v ON_ERROR_STOP=1 -c "
  update public.transactions set net_effect_rwf = -1 where momo_message_id = (select id from public.momo_messages where message_fingerprint = 'fp-e');
" >/dev/null 2>&1; then
  fail "net_effect_rwf accepted a direct write - it is no longer a GENERATED ALWAYS column"
else
  pass "net_effect_rwf still rejects direct writes (GENERATED ALWAYS enforced)"
fi

# Adversarial: a positive fee_effect_rwf (wrong sign - fee must be a cost, <= 0) is rejected,
# even though principal+fee still happens to sum to the correct generated net_effect_rwf.
if psql -d pfe_ade -v ON_ERROR_STOP=1 -c "
  update public.transactions
  set principal_effect_rwf = -1040, fee_effect_rwf = 20, settlement_state = 'settled', affects_balance = true, effect_reason = 'settled_outgoing_with_fee'
  where momo_message_id = (select id from public.momo_messages where message_fingerprint = 'fp-f');
" >/dev/null 2>&1; then
  fail "a positive (wrong-sign) fee_effect_rwf was incorrectly accepted"
else
  pass "a positive (wrong-sign) fee_effect_rwf is rejected even when principal+fee still sums correctly"
fi

# Adversarial: a settled "out" transaction with a positive principal_effect_rwf is rejected.
if psql -d pfe_ade -v ON_ERROR_STOP=1 -c "
  update public.transactions
  set principal_effect_rwf = 4000, fee_effect_rwf = -4000, settlement_state = 'settled', affects_balance = true, effect_reason = 'settled_outgoing_no_fee'
  where momo_message_id = (select id from public.momo_messages where message_fingerprint = 'fp-g');
" >/dev/null 2>&1; then
  fail "a settled outgoing transaction with a positive principal_effect_rwf was incorrectly accepted"
else
  pass "a settled outgoing transaction with a positive principal_effect_rwf is rejected"
fi

# Adversarial: a settled "in" transaction with a negative principal_effect_rwf is rejected.
if psql -d pfe_ade -v ON_ERROR_STOP=1 -c "
  update public.transactions
  set principal_effect_rwf = -5000, fee_effect_rwf = 5000, settlement_state = 'settled', affects_balance = true, effect_reason = 'settled_incoming_no_fee'
  where momo_message_id = (select id from public.momo_messages where message_fingerprint = 'fp-h');
" >/dev/null 2>&1; then
  fail "a settled incoming transaction with a negative principal_effect_rwf was incorrectly accepted"
else
  pass "a settled incoming transaction with a negative principal_effect_rwf is rejected"
fi

# ===========================================================================
# I. Complete chain is deterministic across repeated fresh applications.
# ===========================================================================
echo "=== I: repeated fresh applications are deterministic ==="
bootstrap_db "pfe_i1"
apply_chain "pfe_i1"
DUMP1="$ARTIFACT_DIR/i1.sql"
pg_dump -d pfe_i1 --schema-only --no-owner -n public > "$DUMP1"

bootstrap_db "pfe_i2"
apply_chain "pfe_i2"
DUMP2="$ARTIFACT_DIR/i2.sql"
pg_dump -d pfe_i2 --schema-only --no-owner -n public > "$DUMP2"

if diff -q <(grep -v restrict "$DUMP1") <(grep -v restrict "$DUMP2") >/dev/null; then
  pass "I: two independent fresh applications of the full chain produce byte-identical schemas"
else
  fail "I: two independent fresh applications of the full chain produced DIFFERENT schemas"
fi

# ===========================================================================
# Privilege/RLS regression check after the full chain (all 4 migrations).
# ===========================================================================
echo "=== privilege/RLS regression check ==="
# 19 from the original comment (6 Phase 3 + 3 Phase B + 1 Phase C + 7
# Phase D + 2 Phase E: transaction_splits, transfer_links), plus 3 more
# added since: auth_login_attempts (20260826000000, deliberately
# service_role-only, no RLS - it's login-lockout bookkeeping, never
# queried by an authenticated user), a table from
# 20260827000000_organization_workspaces.sql,
# transaction_category_history (20260829000000, RLS enabled), and
# learned_policy_suggestion_decisions (20260831000000, RLS enabled) = 23
# tables, plus Phase J's report_preferences/report_runs/report_deliveries
# (20260902000000, all 3 RLS enabled) = 26, plus Phase K's
# report_artifacts (20260903000000, RLS enabled, zero authenticated/anon
# grants) = 27 tables, 26 with RLS, plus Phase L's ui_preferences
# (20260904000000, RLS enabled) = 28 tables, 27 with RLS - the one gap
# (auth_login_attempts) is intentional and named explicitly here so a
# genuinely *new* gap still fails loudly.
RLS_COUNT="$(psql -d pfe_h -t -A -c "select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r' and relrowsecurity;")"
TABLE_COUNT="$(psql -d pfe_h -t -A -c "select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r';")"
TABLES_WITHOUT_RLS="$(psql -d pfe_h -t -A -c "select string_agg(relname, ',' order by relname) from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity;")"
# Phase M (20260906000000) adds 9 more directory tables, all RLS-enabled
# (service_providers, service_codes, service_code_parameters,
# service_code_steps, service_code_versions,
# service_directory_audit_events, service_code_reports,
# service_favourites, service_recent_usage) - 37 tables, 36 with RLS, the
# same one intentional gap.
# Phase N (20260907000000) adds 7 more, all RLS-enabled (trusted_recipients,
# payment_templates, payment_intents, payment_attempts, payment_events,
# payment_reconciliations, payment_audit_events) - 44 tables, 43 with RLS,
# the same one intentional gap.
# Phase P (20260909000000) adds 15 more, all RLS-enabled
# (directory_role_grants, regulatory_authorities, service_operators,
# payment_networks, payment_network_operators,
# institution_network_participation, access_routes, route_supported_flows,
# route_menu_steps, route_fees, route_limits, directory_sources,
# directory_evidence, directory_aliases, directory_versions) - 59 tables,
# 58 with RLS, the same one intentional gap.
# Phase P (20260909000300) adds directory_suggestions (RLS enabled) - 60
# tables, 59 with RLS.
# Phase Q (20260910000000) adds 7 more, all RLS-enabled (financial_sources,
# source_space_links, raw_financial_events, space_activity,
# space_audit_events, space_member_notification_prefs,
# workspace_categories) - 67 tables, 66 with RLS, the same one intentional
# gap. raw_financial_events has RLS enabled with no authenticated policy
# (deny-by-default, like momo_messages) - it is NOT a second exception.
# Phase R (20260912000000) adds space_member_capability_grants (RLS
# enabled, SELECT-only for authenticated) - 68 tables, 67 with RLS.
# Phase S (20260914000000) adds transaction_member_attributions (RLS
# enabled, SELECT-only for authenticated) - 69 tables, 68 with RLS.
# Phase T PR2 (20260918000000) adds budget_threshold_state (RLS enabled,
# service-role-only, no authenticated policy - like raw_financial_events)
# - 70 tables, 69 with RLS.
# Phase T PR3 (20260919000000) adds goal_participants (RLS enabled,
# SELECT-only for authenticated) - 71 tables, 70 with RLS.
# Phase V PR1 (20261001000000) adds notifications (RLS enabled,
# SELECT-own for authenticated) - 72 tables, 71 with RLS.
# Onboarding PR7 (20261007000000) adds email_send_log (RLS enabled,
# service-role-only, no authenticated policy - like raw_financial_events
# / budget_threshold_state) - 73 tables, 72 with RLS.
# Connector model Stage A (20261011000000) adds connector_installations
# and device_credentials, both RLS enabled - 75 tables, 74 with RLS.
# Connector Stage C shadow health (20261014000000) adds one service-only,
# RLS-enabled aggregate table - 76 tables, 75 with RLS.
# Connector adapter route health (20261019000000) adds one service-only,
# RLS-enabled aggregate table - 77 tables, 76 with RLS.
# Connector adapter canaries (20261020000000) adds one service-only,
# RLS-enabled installation allowlist - 79 tables, 78 with RLS.
# Integrations Phase 1 PR1 (20261027000000) adds import_templates,
# import_batches, import_records, export_templates, export_jobs and
# integration_events - all RLS enabled, SELECT gated on the
# integration.view capability, writes via service-role / PR2-5 RPCs -
# 85 tables, 84 with RLS.
# Integrations Phase 1 PR6 (20261031000000) adds export_schedules
# (RLS enabled, SELECT gated on integration.view) - 86 tables, 85 with RLS.
# Integrations Phase 2 P2-PR1 (20261101000000) adds integration_destinations,
# integration_destination_secrets, connected_workbooks, integration_sync_runs
# and integration_conflicts - all RLS enabled; the secrets table has zero
# authenticated/anon grants - 91 tables, 90 with RLS.
# Device pairing v2 (20261104000000) adds pairing_sessions (RLS enabled,
# SELECT-own for authenticated) and connector_pairing_events (RLS enabled,
# service-role-only, no authenticated policy) - 93 tables, 92 with RLS.
# Bills & Expenses phases 1-7 (2026111x-2026112x) add 17 RLS-enabled tables
# (bill_documents, bill_document_artifacts, bill_processing_events,
# bill_processing_policies, bill_extractions, bill_extracted_fields,
# bill_line_items, bill_validations, bill_validation_findings,
# bill_duplicate_candidates, suppliers, supplier_aliases,
# bill_supplier_candidates, bills, bill_transaction_links,
# bill_transaction_match_candidates, bill_comments) - 110 tables, 109 with RLS.
# Integrations Phase 3 P3-PR3 (20261118000000) adds accountant_packages
# (RLS enabled, SELECT gated on integration.view) - 111 tables, 110 with RLS.
# Integrations Phase 3 P3-PR5 (20261119000000) adds connected_ledgers
# (RLS enabled, SELECT gated on integration.view) - 112 tables, 111 with RLS.
# Integrations Phase 4 P4-PR1 (20261121000000) adds api_keys (RLS, SELECT on
# integration.view) and api_request_log (RLS, service-role only) - 114 tables,
# 113 with RLS.
# Integrations Phase 4 P4-PR2 (20261122000000) adds api_rate_buckets (RLS,
# service-role only) - 115 tables, 114 with RLS.
# Integrations Phase 4 P4-PR4 (20261123000000) adds webhook_subscriptions
# (RLS, SELECT on integration.view), webhook_subscription_secrets (RLS,
# service-role only) and webhook_deliveries (RLS, service-role only) -
# 118 tables, 117 with RLS.
# Integrations Phase 4 P4-PR7 (20261124000000) is a wrapper-only
# create-or-replace of get_operational_health_snapshot - no table, no
# grant, no RLS change. Count stays 118 / 117.
# Account deletion request (20261201000000) adds account_deletion_requests
# (RLS enabled, SELECT-own for authenticated) - 119 tables, 118 with RLS.
# Entitlements (20261202000000) adds workspace_plans (RLS enabled, SELECT
# gated on is_workspace_member) - 120 tables, 119 with RLS.
# Account erasure (20261203000000) adds account_deletion_log (RLS enabled,
# no policy - service-role only, like raw_financial_events) - 121 tables,
# 120 with RLS.
# Insight notifications (20261209000000) adds user_insight_state (RLS
# enabled, SELECT-own for authenticated) - 122 tables, 121 with RLS.
# Financial Statements PR1 (20261210000000) adds statements,
# statement_transactions and statement_artifacts (all RLS enabled;
# statement_artifacts has zero anon/authenticated grants, like
# report_artifacts) - 125 tables, 124 with RLS.
# Statement Packs PR10 (20261212000000) adds statement_packs (RLS enabled,
# member SELECT+DELETE) - 126 tables, 125 with RLS.
# Scheduled Statements PR11 (20261213000000) adds statement_schedules (RLS,
# member CRUD) - 127 tables, 126 with RLS.
# Transaction Tags PR18 (20261217000000) adds transaction_tags (RLS,
# member select + insert + delete) - 128 tables, 127 with RLS.
# Provider Statements PR19 (20261218000000) adds provider_statements (RLS
# enabled, member SELECT only; upload/delete are service-role) - 129
# tables, 128 with RLS.
# Mobile push (20261221000000) adds push_devices (RLS enabled, own-row
# SELECT only; register/unregister run through SECURITY DEFINER functions)
# - 130 tables, 129 with RLS.
# OneLedger 3.0 S3 (20261224000000) adds balance_observations (RLS enabled,
# member SELECT only; writes via record_manual_balance_observation) - 131
# tables, 130 with RLS. (account_balance_baselines_v is a view, not a table.)
# OneLedger 3.0 S4 (20261225000000) adds counterparties,
# counterparty_identifiers and counterparty_merge_events (RLS enabled, member
# SELECT only; writes via RPCs) - 134 tables, 133 with RLS.
# OneLedger 3.0 S5 (20261226000000) adds payment_requests and
# payment_request_events (RLS enabled, member SELECT only; writes via RPCs) -
# 136 tables, 135 with RLS.
# OneLedger 3.0 E4 (20261228000000) adds counterparty_split_events (RLS enabled,
# member SELECT only; written by split_/undo_counterparty_split) - 137 tables,
# 136 with RLS.
# OneLedger 3.0 E5 (20261229000000) adds transaction_sensitive_details (RLS
# enabled, NO policy and NO grant for authenticated; service-role write only;
# read only through reveal_transaction_sensitive_detail) - 138 tables, 137 with RLS.
# OneLedger 3.0 E7 (20261230000000) adds utility_receipts (RLS enabled, column-
# level SELECT for authenticated that excludes the ciphertext; service-role
# write) - 139 tables, 138 with RLS.
# Offline sync (20270102000000) adds client_operations (RLS enabled, no grant for
# users; written only by the SECURITY DEFINER sync function) - 140 tables, 139 with RLS.
# Platform Console foundation (20270120000000) adds 3 RPC-only tables (RLS on, no
# authenticated grants): console_staff, console_role_permissions,
# console_audit_events. 140 + 3 = 143; 20270123000000 adds 5 more (tickets, ticket events,
# incidents, incident events, approval requests) = 148. Platform partners
# (20270126000000) adds 5 RPC-only tables (advertisers, offers, offer events,
# placements, delivery switch) = 153. Provider tariffs (20270124000000) add provider_tariffs and
# provider_tariff_tiers (+2 = 155); payment splits (20270125000000) add payment_split_plans and
# pay_split_preferences (+2 = 157).
# Payment-request photo sharing (20270130000000) adds payment_request_payers
# (RLS on, payer reads own rows only; written by SECURITY DEFINER functions). 157 + 1 = 158.
# Financial experience (20270202/03) adds 4 tables. 158 + 4 = 162.
# Launch waitlist (20270205000000) adds waitlist_signups and waitlist_rate_buckets
# (RLS on, no authenticated grants). 162 + 2 = 164.
# Transactions-only shares (20270204000000) add transaction_balances (RLS on). 164 + 1 = 165.
# Price catalogue (20270206000000) adds subscription_products and
# subscription_price_versions (RLS on, no authenticated grants). 165 + 2 = 167.
# Notification engagement (20270207000000) adds notification_controls,
# user_notification_settings, notification_campaigns, notification_templates,
# notification_experiments, notification_experiment_assignments and
# notification_suppressions (RLS on; only the settings table is SELECT-able
# by authenticated, own row). 167 + 7 = 174. The test-audience migration
# (20270208000000) adds notification_test_recipients (RLS on, no grants): 175.
# Onboarding personalization (20270209000000) adds onboarding_personalization
# (RLS on, own-row SELECT only; written by a SECURITY DEFINER function). 175 + 1 = 176.
# Plan limit enforcement (20270209000100) adds plan_enforcement_controls and plan_limit_rules
# (RLS on, no authenticated grants). 176 + 2 = 178.
# Partner brand creatives (20270215000000) adds partner_offer_assets (RLS on, service_role only). 192 + 1 = 193.
# Recovery codes (20270224000000) adds mfa_recovery_codes and mfa_recovery_attempts
# (RLS on, no grants). 193 + 2 = 195. Support reset (20270225000000) adds
# mfa_reset_requests (RLS on, no grants): 196. Erasure files (20270304000000)
# adds storage_purge_queue (RLS on, service_role only): 197.
# support_in_app_messages (RLS on, no grants): 198. Recovery hardening (20270228000000)
# adds mfa_security_notices and mfa_recovery_gates (RLS on, no grants): 200.
# security_enforcement_controls (20270312000000; RLS on, service_role only): 201.
# Apple billing (20270315000000 on): billing_transactions, billing_audit_log, billing_parked_events,
# billing_sandbox_spaces (RLS on, service_role only): 205.
# Access grants (20270316000000): platform_access_grants (RLS on, service_role read only): 206.
# App Experience (20270309000000) adds user_feature_discovery (RLS on, own rows): 207.
# Referral rewards (20270317000000): referral_rewards (RLS on, own rows readable): 208.
# Recurring payments (20270320000000): recurring_payments (RLS on, Space members): 211.
# Four-plan pricing (20270319000000) adds two tables: 210.
# Phone numbers (20270328000000): user_phone_numbers, phone_verification_codes: 212.
# Partner offer counts (20270332000000): partner_measurement and partner_offer_counts
# (RLS on, service_role read only). 210 + 2 = 212.
# OneLedger Credits (20270325000000): 7 tables (credit_controls, credit_reward_rules, credit_costs,
# credit_accounts, credit_lots, credit_ledger, credit_operation_lots), all RLS on. Lender summaries and
# AI assessments (20270325000100): 2 tables. Credit packs and purchases (20270325000200): 3 tables,
# service_role only: 222 in all on this branch.
# Combined: 215 + the credits work's 12 = 227.
# SMS readiness (#502, 20270401000000) adds four server-only tables: 227 + 4 = 231.
# Shared rate limiter (20270403000000): rate_limit_buckets (RLS on, service_role only): 232.
# Partner self-service (20270406000000): partner_enquiries and partner_invites (RLS on, service_role only): 234.
# Launch switch (20270414000000): platform_launch_state (RLS on, service_role only; console writes through console_launch_set): 235.
# Renewal after a lapse (20270412000000): plan_lapse_archives (RLS on, service_role read only): 236.
# App content (20270419000000): app_services, app_settings, app_content_versions (RLS on, functions only). 237 + 3 = 240.
# Bank account numbers (20270420000000): wallet_account_numbers (RLS on, owner reads own rows). 240 + 1 = 241.
# Customer accounts in the console (20270422000000): customer_account_holds (RLS on, service_role read only). 241 + 1 = 242.
if [ "$TABLE_COUNT" = "242" ] && [ "$TABLES_WITHOUT_RLS" = "auth_login_attempts" ]; then
  pass "RLS enabled on all tables except the one documented, intentional exception (auth_login_attempts)"
else
  fail "RLS gap regression: $RLS_COUNT of $TABLE_COUNT public tables have RLS enabled; tables without RLS: '$TABLES_WITHOUT_RLS' (expected only 'auth_login_attempts')"
fi

# anon must remain fully revoked everywhere - Phase B never touches this.
ANON_GRANT_COUNT="$(psql -d pfe_h -t -A -c "select count(*) from information_schema.role_table_grants where table_schema='public' and grantee = 'anon';")"
if [ "$ANON_GRANT_COUNT" = "0" ]; then
  pass "no anon grants remain on any public table after the full chain"
else
  fail "anon still holds $ANON_GRANT_COUNT grant(s) after the full chain - hardening regression"
fi

# authenticated legitimately gains table-level grants in Phase B for the
# first time - this project's first real browser-authenticated access
# path - but only exactly the ones the RLS-scoped policies above expect:
# profiles (select, update), workspaces (select, update),
# workspace_memberships (select), accounts (select, insert, update),
# transactions (select, update), merchant_rules (select, insert, update)
# = 13 Phase B grants, plus Phase C's ingestion_connections (select,
# insert, update) = 3 more = 16, plus Phase D's budget_templates (select),
# budget_template_allocations (select), budgets (select, insert, update),
# budget_allocations (select, insert, update, delete),
# budget_category_mappings (select, insert, update), financial_goals
# (select, insert, update), goal_contributions (select, insert, delete)
# = 18 more = 34, plus Phase E's transaction_splits (select, insert,
# update, delete) and transfer_links (select, insert, delete) = 7 more,
# for 41 total as of Phase E. Since then: organization_workspaces
# (20260827000000) added a handful more (workspace invite handling),
# Phase F/G's transaction_category_history (select only) added 1, and
# Phase H's learned_policy_suggestion_decisions (select, insert) added 2
# more, for 47 total before Phase J. Phase J's report_preferences (select,
# insert, update) adds 3 more, and report_runs/report_deliveries (select
# only, no authenticated write path - only service_role writes them) add
# 1 each, for 52 total before Phase K. Phase K's report_artifacts adds
# zero (no authenticated/anon grants at all - see that migration's own
# header comment), so 52 remained the total through Phase K. Phase L's
# ui_preferences (select, insert, update) adds 3 more, for 55 total
# today. Asserting the exact count (not just "some") forces this test to
# be updated - a deliberate review point - if any future migration ever
# widens authenticated's table-level access.
# Phase M (20260906000000) adds 14 more: service_providers/service_codes/
# service_code_parameters/service_code_steps/service_code_versions/
# service_directory_audit_events (select only = 6), service_code_reports
# (select, insert = 2 - the UPDATE is column-scoped and does not appear
# here as a table grant), service_favourites and service_recent_usage
# (select, insert, delete = 6). 55 + 14 = 69. Phase N (20260907000000)
# adds 13 more: trusted_recipients + payment_templates (select, insert,
# update, delete = 8), payment_intents / payment_attempts /
# payment_events / payment_reconciliations / payment_audit_events (select
# only = 5). 69 + 13 = 82.
# Phase P (20260909000000) adds 15 more: 14 select-only grants
# (directory_role_grants, regulatory_authorities, service_operators,
# payment_networks, payment_network_operators,
# institution_network_participation, access_routes, route_supported_flows,
# route_menu_steps, route_fees, route_limits, directory_sources,
# directory_aliases, directory_versions) plus directory_evidence
# (select only - metadata is RLS-gated to directory.view_evidence
# holders; the file bytes are served separately via a signed URL). = 15.
# 82 + 15 = 97. Every directory-content table stays SELECT-only for
# authenticated - all writes go through the SECURITY DEFINER admin RPCs.
# Phase P (20260909000300) adds directory_suggestions (select, insert = 2)
# - the moderation status is only ever advanced by
# admin_resolve_directory_suggestion, so no update grant here. 97 + 2 = 99.
# Phase Q (20260910000000) adds 15 more: financial_sources (select, insert,
# update = 3), source_space_links (select, insert, update = 3),
# workspace_categories (select, insert, update = 3),
# space_member_notification_prefs (select, insert, update, delete = 4),
# space_activity (select = 1), space_audit_events (select = 1).
# raw_financial_events gets zero authenticated grants (service-role-only
# ingestion plumbing). space_activity / space_audit_events are SELECT-only
# because every write goes through a SECURITY DEFINER RPC (Phase R/S).
# 99 + 15 = 114.
# Phase R (20260912000000) adds space_member_capability_grants (select
# only - mutated exclusively by grant_space_capability /
# revoke_space_capability). 114 + 1 = 115.
# Phase S (20260914000000) adds transaction_member_attributions (select
# only - written exclusively by set_transaction_attribution). 115 + 1 = 116.
# Phase T PR3 (20260919000000) adds goal_participants (select only -
# written exclusively by set_goal_participants). 116 + 1 = 117.
# Phase T PR4 (20260920000000) routes workspace_categories writes through
# RPCs and revokes authenticated's insert + update grants (keeps select).
# 117 - 2 = 115.
# Phase V PR1 (20261001000000) adds notifications with a SELECT-only grant
# for authenticated. 115 + 1 = 116. Connector Stage C routes connection
# creation through an atomic RPC and revokes direct ingestion_connections
# INSERT. 116 - 1 = 115.
# Integrations Phase 1 PR1 (20261027000000) adds import_templates,
# import_batches, import_records, export_templates, export_jobs and
# integration_events - each with a SELECT-only grant for authenticated
# (all writes go through service-role / PR2-5 SECURITY DEFINER RPCs).
# 115 + 6 = 121.
# Integrations Phase 1 PR6 (20261031000000) adds export_schedules with a
# SELECT-only grant for authenticated. 121 + 1 = 122.
# Integrations Phase 2 P2-PR1 (20261101000000) adds integration_destinations,
# connected_workbooks, integration_sync_runs and integration_conflicts with a
# SELECT-only grant each; integration_destination_secrets gets NO authenticated
# grant (service-role only). 122 + 4 = 126.
# Bills & Expenses phases 1-7 add select-only grants across the 17 new
# bill_* / suppliers / bills tables plus (select, update) on
# bill_processing_policies. 126 + 18 = 144.
# Integrations Phase 3 P3-PR2 (20261117000000) adds a SELECT grant on the
# pre-existing balance_reconciliations table (writes stay service-role only -
# the reconcile-balances edge function is the sole writer). 144 + 1 = 145.
# Integrations Phase 3 P3-PR3 (20261118000000) adds accountant_packages with a
# SELECT-only grant for authenticated (writes service-role only). 145 + 1 = 146.
# Integrations Phase 3 P3-PR5 (20261119000000) adds connected_ledgers with a
# SELECT-only grant for authenticated (writes service-role only). 146 + 1 = 147.
# Integrations Phase 4 P4-PR1 (20261121000000) adds api_keys with a SELECT-only
# grant for authenticated; api_request_log gets zero authenticated grants
# (service-role only). 147 + 1 = 148.
# Integrations Phase 4 P4-PR4 (20261123000000) adds webhook_subscriptions with
# a SELECT-only grant for authenticated; webhook_subscription_secrets and
# webhook_deliveries get zero authenticated grants. 148 + 1 = 149.
AUTHENTICATED_GRANT_COUNT="$(psql -d pfe_h -t -A -c "select count(*) from information_schema.role_table_grants where table_schema='public' and grantee = 'authenticated';")"
# Account deletion request (20261201000000) adds account_deletion_requests
# with a SELECT-only grant for authenticated (writes service-role only).
# 149 + 1 = 150.
# Insight notifications (20261209000000) adds user_insight_state with a
# SELECT-only grant for authenticated (writes via note_insight_change /
# service-role only). 151 + 1 = 152.
# Financial Statements PR1 (20261210000000) adds statements (select, delete
# = 2) and statement_transactions (select = 1) for authenticated; the
# snapshot is written by lib/statement-generation.ts via the service role,
# so there is no authenticated insert/update. statement_artifacts gets zero
# authenticated grants (like report_artifacts). 152 + 3 = 155.
# Statement Packs PR10 (20261212000000) adds statement_packs (select, delete
# = 2) for authenticated; the ZIP is built by the service role. 155 + 2 = 157.
# Scheduled Statements PR11 (20261213000000) adds statement_schedules
# (select, insert, update, delete = 4) - a member-managed config row like
# report_preferences. 157 + 4 = 161.
# Transaction Tags PR18 (20261217000000) adds transaction_tags (select,
# insert, delete = 3) for authenticated - a member-managed label row, no
# update (a tag is added or removed). 161 + 3 = 164.
# Provider Statements PR19 (20261218000000) adds provider_statements with a
# SELECT-only grant for authenticated (upload + delete run service-role in
# lib/provider-statements.ts). 164 + 1 = 165.
# Mobile push (20261221000000) adds push_devices with a SELECT-only grant for
# authenticated (a user may read their own registered phones; writes go
# through register_push_device / unregister_push_device, and the sender uses
# the service role). 165 + 1 = 166.
# OneLedger 3.0 S3 (20261224000000): balance_observations SELECT (member-read
# via RLS) + account_balance_baselines_v SELECT (security_invoker view, so the
# caller's RLS applies). 166 + 2 = 168.
# OneLedger 3.0 S4 (20261225000000): SELECT on the three counterparty tables
# + counterparty_summaries_v (security_invoker). 168 + 4 = 172.
# OneLedger 3.0 S5 (20261226000000): SELECT on payment_requests,
# payment_request_events and payment_requests_v (security_invoker). 172 + 3 = 175.
# OneLedger 3.0 E4 (20261228000000): SELECT on counterparty_split_events. 175 + 1 = 176.
# Provider tariffs (20270124000000): SELECT on provider_tariffs and provider_tariff_tiers. 177 + 2 = 179.
# Payment splits (20270125000000): SELECT on payment_split_plans; SELECT, INSERT, UPDATE on
# pay_split_preferences (own row only, by RLS). 179 + 4 = 183.
# Save On savings (20270129000000): SELECT on save_on_plan_outcomes_v (security_invoker). 183 + 1 = 184.
# Payment-request photo sharing (20270130000000): SELECT on payment_request_payers (own rows, by RLS). 184 + 1 = 185.
# Financial experience (20270202/03) adds 3 table grants. 185 + 3 = 188.
# Source-share direct writes (20270203000400) revokes insert and update on
# source_space_links, and replaces the table-level update on financial_sources
# with column grants (not counted by role_table_grants). 188 - 3 = 185.
# Transactions-only shares (20270204000000): SELECT on transaction_balances (by RLS). 185 + 1 = 186.
# Notification engagement (20270207000000): SELECT on user_notification_settings
# (own row by RLS). 186 + 1 = 187.
# Onboarding personalization (20270209000000): SELECT on onboarding_personalization. 187 + 1 = 188.
# App Experience (20270309000000): SELECT, INSERT, UPDATE on user_feature_discovery
# (own rows by RLS). 188 + 3 = 191.
# Referral rewards (20270317000000): people read their own referral_rewards (+1); attributions and
# events move to column grants, so staff notes stay private (-2). 191 - 1 = 190.
# Recurring payments (20270320000000): SELECT, INSERT, DELETE on recurring_payments (Space members by
# RLS); UPDATE is column-level, so workspace_id / created_by stay fixed. 190 + 3 = 193.
# Phone numbers (20270328000000): user_phone_numbers (select) = 191.
# 20270325000000 adds SELECT on credit_lots and credit_ledger (own rows, RLS) = 190 + 2.
# 20270325000100 adds SELECT and DELETE on lender_summaries and ai_assessments (members, RLS) = +4 more.
# Combined: 194 + the credits work's 6 = 200.
# Bank account numbers (20270420000000): SELECT on wallet_account_numbers (own rows, RLS). 200 + 1 = 201.
# Space type is fixed (20270421000000): authenticated loses UPDATE on workspaces. 201 - 1 = 200.
if [ "$AUTHENTICATED_GRANT_COUNT" = "200" ]; then
  pass "authenticated holds exactly the 200 table grants expected, no more"
else
  fail "authenticated holds $AUTHENTICATED_GRANT_COUNT table grant(s), expected exactly 200 - review for unintended privilege expansion"
fi

# Future-table default-privilege check, mirroring Phase 3.5's proof.
psql -d pfe_h -v ON_ERROR_STOP=1 -c "create table public.future_probe_table (id uuid primary key default gen_random_uuid());" >/dev/null
FUTURE_GRANT_COUNT="$(psql -d pfe_h -t -A -c "select count(*) from information_schema.role_table_grants where table_schema='public' and table_name='future_probe_table' and grantee in ('anon','authenticated');")"
psql -d pfe_h -v ON_ERROR_STOP=1 -c "drop table public.future_probe_table;" >/dev/null
if [ "$FUTURE_GRANT_COUNT" = "0" ]; then
  pass "a table created after the full chain does not automatically regain anon/authenticated grants"
else
  fail "a table created after the full chain regained $FUTURE_GRANT_COUNT anon/authenticated grant(s) - ALTER DEFAULT PRIVILEGES regression"
fi

# ===========================================================================
# Function/sequence default-privilege regression checks
# (20260819000000_harden_function_and_sequence_default_privileges.sql).
# ===========================================================================
echo "=== function/sequence privilege regression check ==="

# anon legitimately gains EXECUTE on exactly one function since
# organization_workspaces (20260827000000): invite_preview(), which by
# design must be callable by someone who has an invite link but hasn't
# signed in yet.
ANON_FN_EXEC_COUNT="$(psql -d pfe_h -t -A -c "select count(*) from pg_proc p join pg_roles r on r.rolname = 'anon' where p.pronamespace='public'::regnamespace and has_function_privilege(r.oid, p.oid, 'EXECUTE');")"
# OneLedger 3.0 S5 (20261226000000) adds resolve_payment_request: the public
# resolver for a shared payment-request link. It takes only a SHA-256 digest and
# returns the minimum a payer needs. A second, deliberate anon function.
# Recovery hardening (20270228000000), extended by database MFA enforcement (20270312000000):
# require_second_factor_for_api, the data API's pre-request hook. PostgREST runs it as the
# request's role, so anon needs it; it returns nothing and only raises. 3 + 1 = 4.
# Push revocation (20270313000000): revoke_push_device, for a phone that has signed out. 4 + 1 = 5.
# Referral rewards (20270317000000): referral_public_offer, the running campaign's terms for a visitor. 5 + 1 = 6.
if [ "$ANON_FN_EXEC_COUNT" = "6" ]; then
  pass "anon holds EXECUTE on exactly six functions (invite_preview, both payment-request resolvers, the API pre-request hook, revoke_push_device and referral_public_offer) after the full chain"
else
  fail "anon holds EXECUTE on $ANON_FN_EXEC_COUNT function grant(s) after the full chain, expected exactly 6 (invite_preview, resolve_payment_request, resolve_payment_request_with_details, require_second_factor_for_api, revoke_push_device, referral_public_offer)"
fi

# authenticated gains EXECUTE on is_workspace_member() in Phase B (the RLS
# policies' own authorization primitive), 5 more from
# organization_workspaces (accept_workspace_invite, create_organization_workspace,
# invite_preview, remove_member, set_member_role), and 7 more from the
# categorization policy engine's SECURITY DEFINER functions
# (apply_manual_category_correction, confirm_transaction_category,
# dismiss_suggested_category, preview_policy_historical_match_count,
# preview_policy_historical_matches, apply_policy_to_historical,
# revert_bulk_categorization) = 13, plus Phase H's
# detect_learned_policy_suggestions = 14, plus Phase L's follow-up grant
# on is_valid_nav_order() (the ui_preferences_nav_order_shape CHECK
# constraint's helper function - not SECURITY DEFINER, so it runs with
# the calling role's own privileges and needs its own explicit grant like
# every other authenticated-callable function here) = 15 total before
# Phase M. Phase M (20260906000000) adds 4 more: is_platform_admin (the
# Pay & Services admin RLS primitive) plus the three admin RPCs
# (admin_upsert_service_code, admin_set_service_code_state,
# admin_resolve_service_code_report). Its two trigger functions
# (enforce_service_code_report_rate_limit, trim_service_recent_usage) are
# `revoke all from public` with no authenticated grant - they run as the
# table owner from the trigger, never called directly. = 19 total before
# Phase N. Phase N (20260907000000) adds 6: payment_intent_transition_allowed,
# create_payment_intent, update_draft_payment_intent,
# transition_payment_intent, record_payment_attempt,
# manually_confirm_payment. expire_stale_payment_intents is service_role-
# only; enforce_no_payment_secret is a `revoke all from public` trigger
# function. = 25 total. Every other existing function (set_updated_at,
# handle_new_user, policy_matches_transaction - SQL-only, no grant needed
# since it's only ever called from within another SECURITY DEFINER
# function) remains authenticated-inaccessible. Phase O (20260908000000)
# adds 4 authenticated-callable: normalize_rw_msisdn (the app's
# manual-link preview uses it), apply_payment_reconciliation,
# reject_payment_reconciliation, link_payment_manually. Its
# service_role-only functions (system_transition_payment_intent,
# apply_reconciliation_effects, reconciliation_candidate_intents,
# reconcile_transaction_with_payment_intents, reconcile_payment_intent)
# are `revoke ... from authenticated`. = 29 total.
# Phase P (20260909000000) adds 18 authenticated-callable functions: the
# authorization primitive has_directory_permission; the alias helper
# normalize_directory_alias; the two bootstrap RPCs
# admin_grant_directory_permission / admin_revoke_directory_permission;
# the upserts admin_upsert_regulatory_authority /
# admin_upsert_service_operator / admin_upsert_payment_network /
# admin_upsert_network_operator / admin_upsert_institution_participation /
# admin_upsert_access_route / admin_upsert_network_fee /
# admin_upsert_network_limit / admin_upsert_directory_source /
# admin_attach_directory_evidence / admin_detach_directory_evidence; and
# the three state RPCs admin_set_payment_network_state /
# admin_set_participation_state / admin_set_access_route_state. The
# internal helpers (directory_transition_allowed,
# directory_transition_permission, record_directory_version,
# record_directory_audit) and the directory_aliases_set_normalized
# trigger function are `revoke all from public` with no authenticated
# grant - they run as owner from within a SECURITY DEFINER caller or a
# trigger. The re-issued Phase M RPCs (admin_upsert_service_code etc.)
# keep their existing grants (CREATE OR REPLACE preserves privileges).
# = 47 total. Phase P (20260909000300) adds
# admin_resolve_directory_suggestion; its
# enforce_directory_suggestion_rate_limit trigger function is
# `revoke all from public`. = 48 total.
# Phase Q (20260910000000) adds 4 authenticated-callable functions: the
# user-initiated create_household_workspace RPC, plus the three
# source-visibility authorization primitives owns_financial_source,
# is_financial_source_visible, and can_view_source_in_space - each granted
# to authenticated because, like is_workspace_member, they are invoked
# from RLS policies that run as the calling role (the Phase L
# is_valid_nav_order lesson). = 52 total.
# Phase R (20260912000000) adds 3 authenticated-callable functions:
# has_space_capability (the capability authorization primitive) and the
# grant_space_capability / revoke_space_capability RPCs. Its internal
# helpers space_role_has_capability (pure matrix, called only from
# has_space_capability), record_space_activity, and record_space_audit_event
# are `revoke all from public` with no authenticated grant. The four
# re-issued RPCs (accept_workspace_invite, set_member_role, remove_member,
# create_household_workspace) keep their existing grants (CREATE OR REPLACE
# preserves privileges). = 55 total.
# Phase S (20260914000000) adds 5 authenticated-callable RPCs:
# set_source_visibility, allocate_source_to_space,
# set_source_space_link_status, set_transaction_attribution,
# reallocate_transaction. Its validate_transaction_member_attributions
# constraint-trigger function is `revoke all from public` (runs as owner
# from the trigger). = 60 total.
# Phase S PR2b (20260915000000) adds space_member_directory (the
# co-member display-name lookup the attribution UI needs, past
# profiles_select_own). = 61 total.
# Phase T PR1 (20260917000000) adds should_notify (the notification
# delivery-decision primitive) and notification_event_catalog (the
# settings-UI toggle list). Its two IMMUTABLE helpers
# (notification_event_is_security_notable, notification_default_enabled)
# are `revoke all from public` - called only from should_notify. = 63.
# Phase T PR3 (20260919000000) adds set_goal_participants and
# goal_progress. Its budget_bucket_for_percent counterpart is Phase T PR2;
# nothing else here is authenticated-callable
# (record_budget_threshold_crossing is service-role-only). = 65.
# Phase T PR4 (20260920000000) adds upsert_workspace_category and
# set_workspace_category_archived (both category.manage-gated). = 67.
# Phase U PR1 (20260921000000) adds transaction_duplicate_candidates and
# merge_duplicate_transaction (the review-UI reconcile surface). Its
# compute_transaction_fingerprint and resolve_ingestion_target are
# ingestion-only (service_role grant, no authenticated). = 69.
# Phase U PR3 (20260922000000) adds space_duplicate_review (the review
# feed) and dismiss_possible_duplicate ("not a duplicate"). = 71.
# Phase U PR7 (20260925000000) adds import_statement_transactions (the
# generic-CSV statement import write path). = 72.
# Phase V PR1 (20261001000000) adds mark_notification_read,
# mark_all_notifications_read, unread_notification_count. enqueue_notification
# is internal (no authenticated grant). = 75.
# Phase V PR2 (20261002000000) adds sweep_budget_thresholds. = 76.
# Connector Stage C (20261013000000) adds the authenticated atomic
# create_ingestion_connection_dual_write RPC. Its sync trigger and canonical
# shadow resolver are internal/service-role-only. Stage D adds four
# authenticated canonical lifecycle/credential RPCs. = 81. The installation
# canary adds pairing, kill-switch, and redacted status RPCs. = 84. The
# canonical settings cutover adds a readiness RPC and an installation-ID
# pairing entry point. Profile onboarding adds three narrow authenticated
# RPCs for its transactional stage writes. = 89.
# Integrations Phase 1 PR4 (20261029000000) adds commit_import_batch and
# rollback_import_batch (both integration.import_approve-gated SECURITY
# DEFINER RPCs). = 91.
# Integrations Phase 2 P2-PR5 (20261103000000) adds apply_integration_conflict
# (integration.conflict_resolve-gated SECURITY DEFINER RPC). = 92.
# Device pairing v2 (20261104000000) adds one authenticated RPC,
# create_device_pairing_session. _enroll_ingestion_connection,
# consume_device_pairing_session, and expire_stale_pairing_sessions are
# service-role-only. = 93.
AUTHENTICATED_FN_EXEC_COUNT="$(psql -d pfe_h -t -A -c "select count(*) from pg_proc p join pg_roles r on r.rolname = 'authenticated' where p.pronamespace='public'::regnamespace and has_function_privilege(r.oid, p.oid, 'EXECUTE');")"
# Bills & Expenses phases 1-7 add authenticated-callable RPCs:
# create_bill_document, transition_bill_document, record_bill_original_
# download, get_or_create_bill_processing_policy, retry_bill_extraction,
# retry_bill_validation, resolve_bill_duplicate_candidate, search_suppliers,
# create_supplier, link_bill_supplier, confirm_bill_transaction_match,
# unlink_bill_transaction, approve_bill, post_bill, correct_bill_field,
# add_bill_comment. Internal helpers (record_bill_event, record_bill_*,
# system_transition_bill_document, get_bill_*_search_set, ...) stay
# service_role-only. 93 + 15 = 108.
# Pairing auto-enroll (20261125000000) adds _ensure_account_financial_source,
# a security-definer helper with NO role grant (called only from
# create_device_pairing_session) - count stays 108.
# Release 3 onboarding milestones (20261129000000) adds set_onboarding_intent
# and mark_onboarding_milestone, both authenticated-callable. 108 + 2 = 110.
# Account deletion request (20261201000000) adds request_account_deletion
# and cancel_account_deletion, both authenticated-callable. 110 + 2 = 112.
# Email statement ingestion (20261204000000) adds set_source_ingest_email,
# rotate_source_ingest_email and clear_source_ingest_email - all
# authenticated-callable and owner-gated. resolve_ingest_email_source,
# _import_statement_rows and import_statement_rows_for_source are
# service-role-only (no authenticated grant). 112 + 3 = 115.
# Workspace category owner management (20261206000000) adds
# rename_workspace_category - authenticated-callable, owner/capability-gated
# (upsert_workspace_category / set_workspace_category_archived are only
# CREATE OR REPLACEd, grants unchanged). 115 + 1 = 116.
# Insight notifications (20261209000000) adds note_insight_change -
# authenticated-callable, workspace-member-gated (notification_event_catalog
# is only CREATE OR REPLACEd). 116 + 1 = 117.
# Mobile push (20261221000000) adds register_push_device and
# unregister_push_device - authenticated-callable, own-rows only (they act on
# auth.uid()). claim_/ack_/release_notification_push* and
# disable_push_devices are service-role only. 117 + 2 = 119.
# create_manual_transaction (20261222000000) is the one write path for a
# signed-in user creating a transaction, owner-checked inside. 119 + 1 = 120.
# OneLedger 3.0 S3 (20261224000000) adds record_manual_balance_observation -
# authenticated-callable, member+-gated and audited. 120 + 1 = 121.
# OneLedger 3.0 S4 (20261225000000): backfill_counterparties,
# update_counterparty, merge_counterparties, undo_counterparty_merge - all
# member+-gated; normalize_msisdn is internal (revoked). 121 + 4 = 125.
# OneLedger 3.0 S5 (20261226000000): create_/cancel_/mark_..._paid_by_owner/
# link_..._transaction (member+-gated) + resolve_payment_request (public,
# also callable by authenticated). _payment_request_for_update is internal.
# 125 + 5 = 130.
# OneLedger 3.0 E4 (20261228000000): split_counterparty and
# undo_counterparty_split (member+-gated); _counterparty_txn_key is internal.
# 130 + 2 = 132.
# OneLedger 3.0 E5 (20261229000000): reveal_transaction_sensitive_detail
# (member+ and source-visibility gated, rate-limited, audited). 132 + 1 = 133.
# OneLedger 3.0 E7 (20261230000000): confirm_/unlink_/ignore_utility_receipt
# (member+-gated, audited). store_utility_receipt is service-role only and the
# link helpers are internal. 133 + 3 = 136.
# Offline sync (20270102000000): sync_create_manual_transaction (authorized and
# idempotent) + sync_transactions_changes (SECURITY INVOKER, RLS). 136 + 2 = 138.
# sync_set_category (20270103000000). 138 + 1 = 139.
# Counterparty source visibility (20270105000000): can_view_counterparty, the
# authorization primitive the four counterparty policies call (read-only,
# returns a boolean, takes only an id). 139 + 1 = 140.
# Financial foundations (Codex, #294) add 10 authenticated-callable functions on
# top of the Platform Console's 154 (140 + 14): 164.
# Platform Console workflows (20270123000000) add 18 (support x7, incidents x5,
# approvals x4, integrations/communications x2). 164 + 18 = 182.
# Platform partners (20270126000000) add 9 (8 console_partner* RPCs + partner_feed). 182 + 9 = 191.
# Payment splits (20270125000000): create_payment_split_plan, attach_intent_to_split_plan,
# stop_payment_split_plan = +3 (194). Save On savings (20270129000000): save_on_report = +1 (195).
# Payment-request photo sharing (20270130000000): create_payment_request_intent,
# payment_request_photo_option, set_payment_request_photo_choice, revoke_my_shared_photos
# = +4 (199). The resolver, the eligibility helper and the trigger function are not callable.
# Financial experience (20270202/03) adds 8 callable functions. 199 + 8 = 207.
# Launch waitlist (20270205000000) adds 4 console_waitlist_* RPCs; join_waitlist is
# service-role only. 207 + 4 = 211.
# Transactions-only shares (20270204000000): can_view_source_balance_in_space (used by RLS). 211 + 1 = 212.
# Price catalogue (20270206000000): console_pricing_catalogue. 212 + 1 = 213.
# Notification engagement (20270207000000/0100): get_/set_my_notification_settings
# (own row) plus 11 console_notification_* RPCs (each console_assert-gated). 213 + 13 = 226.
# Notification experiments console (20270207000300): 3 more console_notification_* RPCs. 226 + 3 = 229.
# Onboarding personalization (20270209000000): save_onboarding_personalization. 229 + 1 = 230.
# Partner brand creatives (20270215000000): console_can_manage_partners (storage policy
# helper) + console_partner_brand_set / _asset_set / _asset_clear. 250 + 4 = 254.
# Recovery codes (20270224000000): generate_ and count_mfa_recovery_codes; redeem
# and clear are service-role only. 254 + 2 = 256.
# Support reset (20270225000000, one-person since 20270226000000): grant, cancel
# and list console_mfa_reset_* RPCs, each console_assert-gated; available/claim/
# release are service-role only. 256 + 3 = 259.
# Recovery hardening (20270228000000): console_mfa_reset_approve,
# complete_mfa_reenrollment, recovery_gate_ok and the API hook (the grant keeps
# its one slot under a new signature). 259 + 4 = 263.
# Household statement isolation (20270220000000) adds can_read_statement_record
# and can_read_statement_pack_items (RLS helpers). 259 + 2 = 261.
# In-app support: 7 customer functions + 5 console functions + the hold function = 274.
# Plan limits part 2 (20270307000000): plan_limit_status = 275.
# Recovery hardening (20270228000000) adds 4, the data API pre-request hook among them: 279.
# Database MFA enforcement (20270312000000): session_assurance_ok (row policies) = 280.
# Push revocation (20270313000000): revoke_push_device = 281.
# Billing console reads (20270315000100, 000400): overview, review queue, activity, sandbox spaces = 285.
# Access grants (20270316000000): get_space_plan + 3 console_access_* functions = 289.
# App Experience (20270309000000): set_app_experience (own profile only) = 290.
# Referral rewards (20270317000000): console_set_referral_campaign goes; campaign, save, action, check and
# referral_public_offer arrive = 294.
# Import into the first account (20270318000000): prepare_personal_import_accounts = 295.
# Recurring payments (20270320000000): recurring_occurrence, recurring_next_due and
# advance_recurring_payment (security invoker, under the table's RLS) = 300 with four-plan pricing.
# Recurring household privacy (20270322000000): can_view_recurring_payment (row-policy primitive) = 301.
# Recurring auto-match (20270323000000): undo_recurring_match (security invoker, under the table's RLS) = 302.
# Four-plan pricing (20270319000000) adds two functions = 297.
# Phone numbers (20270328000000): set_primary_phone_number, remove_phone_number, save_meter = 300.
# Partner offer counts (20270332000000): partner_count, console_partner_measurement_set,
# console_partner_offer_stats. 297 + 3 = 300.
# 20270325000000 adds the authenticated credit RPCs (credit_quote, reserve, commit, release,
# my_credit_summary, claim_welcome_credits, console_credit_*) and 20270325000400 adds
# console_credit_feedback_award: 12 in all.
# Combined: 308 + 12 = 320.
# Onboarding answer insights (20270327000000): console_onboarding_answer_insights
# (console_assert-gated); trim_growth_answers and validate_growth_answers stay revoked = 296.
# Skip funnel (same file): console_onboarding_skip_funnel, console_assert-gated like the insights = 297.
# Combined with the onboarding insights: 320 + 2 = 322.
# SMS readiness (#502) takes EXECUTE away from authenticated on two functions (main: 300 -> 298): 322 - 2 = 320.
# Partner self-service (20270406000000): six console_partner_enquiry_* / _invite_* RPCs, console_assert-gated;
# the partner_portal_* functions are service_role only. 320 + 6 = 326.
# 20270407000000 adds console_partner_link_email_begin/_sent. 326 + 2 = 328.
# Void (20270409000000): void_transaction and restore_transaction (transaction writers only). 328 + 2 = 330.
# Launch switch (20270414000000): console_launch_overview, _set, _opening_begin. 330 + 3 = 333.
# 20270412000200 takes credit_release away from authenticated (credit_release_for is service_role only): 333 - 1 = 332.
# 20270413000000 takes EXECUTE away from authenticated on should_notify: 332 - 1 = 331.
# USSD codes in the console (20270415000000): six console_ussd_* RPCs, console_assert-gated;
# the shared write path and the publish checks stay revoked. 331 + 6 = 337.
# Message checks (20270418000000): list_, dismiss_ and record_message_check (own questions only). 337 + 3 = 340.
# App content (20270419000000): app_content and four console_app_* RPCs. 340 + 5 = 345.
# Bank account numbers (20270420000000): set_wallet_account_number and create_bank_wallet, owner only. 345 + 2 = 347.
# Customer accounts (20270422000000): console_customer_account and console_customer_action, console_assert-gated. 347 + 2 = 349.
if [ "$AUTHENTICATED_FN_EXEC_COUNT" = "349" ]; then
  pass "authenticated holds EXECUTE on exactly the 349 functions expected, no more"
else
  fail "authenticated holds EXECUTE on $AUTHENTICATED_FN_EXEC_COUNT function(s), expected exactly 349 - review for unintended privilege expansion"
fi

SERVICE_ROLE_FN_EXEC_COUNT="$(psql -d pfe_h -t -A -c "select count(*) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='set_updated_at' and has_function_privilege('service_role', p.oid, 'EXECUTE');")"
if [ "$SERVICE_ROLE_FN_EXEC_COUNT" = "1" ]; then
  pass "service_role retains EXECUTE on set_updated_at (unaffected by the anon/authenticated-only revoke)"
else
  fail "service_role lost EXECUTE on set_updated_at - unintended regression"
fi

# A future ordinary function created after the full chain must not
# auto-grant EXECUTE to anon/authenticated.
psql -d pfe_h -v ON_ERROR_STOP=1 -c "create function public.future_probe_function() returns int language sql as \$\$ select 1 \$\$;" >/dev/null
FUTURE_FN_GRANT_COUNT="$(psql -d pfe_h -t -A -c "select count(*) from pg_proc p join pg_roles r on r.rolname in ('anon','authenticated') where p.pronamespace='public'::regnamespace and p.proname='future_probe_function' and has_function_privilege(r.oid, p.oid, 'EXECUTE');")"
psql -d pfe_h -v ON_ERROR_STOP=1 -c "drop function public.future_probe_function();" >/dev/null
if [ "$FUTURE_FN_GRANT_COUNT" = "0" ]; then
  pass "a function created after the full chain does not automatically grant anon/authenticated EXECUTE"
else
  fail "a function created after the full chain granted anon/authenticated EXECUTE - ALTER DEFAULT PRIVILEGES ON FUNCTIONS regression"
fi

# Explicit PUBLIC check, direct on pg_proc.proacl - this is the specific
# gap this migration exists to close (PostgreSQL grants EXECUTE to PUBLIC
# on every new function unconditionally; a schema-scoped-only
# ALTER DEFAULT PRIVILEGES revoke does not suppress it, only the GLOBAL
# one does - see the migration's comments).
psql -d pfe_h -v ON_ERROR_STOP=1 -c "create function public.future_probe_function2() returns int language sql as \$\$ select 1 \$\$;" >/dev/null
FUTURE_FN_PUBLIC_ACL="$(psql -d pfe_h -t -A -c "select coalesce(proacl::text, '') from pg_proc where pronamespace='public'::regnamespace and proname='future_probe_function2';")"
psql -d pfe_h -v ON_ERROR_STOP=1 -c "drop function public.future_probe_function2();" >/dev/null
# PUBLIC's aclitem is written with nothing before the "=" (e.g. "{=X/postgres,...}"),
# unlike a named role's ("service_role=X/postgres") - match only a bare
# leading grantee, not any "=X/" substring (which every entry contains).
if [[ "$FUTURE_FN_PUBLIC_ACL" != "{=X/"* && "$FUTURE_FN_PUBLIC_ACL" != *",=X/"* ]]; then
  pass "a function created after the full chain has no implicit PUBLIC EXECUTE entry in its ACL"
else
  fail "a function created after the full chain still carries an implicit PUBLIC EXECUTE entry: $FUTURE_FN_PUBLIC_ACL"
fi

# A future sequence created after the full chain must not auto-grant
# USAGE to anon/authenticated (dormant today - no sequences exist - but
# future-proofed by the same migration).
psql -d pfe_h -v ON_ERROR_STOP=1 -c "create sequence public.future_probe_sequence;" >/dev/null
FUTURE_SEQ_GRANT_COUNT="$(psql -d pfe_h -t -A -c "select count(*) from information_schema.role_usage_grants where object_schema='public' and object_name='future_probe_sequence' and object_type='SEQUENCE' and grantee in ('anon','authenticated');")"
psql -d pfe_h -v ON_ERROR_STOP=1 -c "drop sequence public.future_probe_sequence;" >/dev/null
if [ "$FUTURE_SEQ_GRANT_COUNT" = "0" ]; then
  pass "a sequence created after the full chain does not automatically grant anon/authenticated USAGE"
else
  fail "a sequence created after the full chain granted anon/authenticated USAGE - ALTER DEFAULT PRIVILEGES ON SEQUENCES regression"
fi

# ===========================================================================
# J. New-user provisioning trigger (handle_new_user / on_auth_user_created).
# ===========================================================================
echo "=== J: new-user provisioning trigger ==="
bootstrap_db "pfe_j"
apply_chain "pfe_j"

USER_J="$(psql -d pfe_j -t -A -c "insert into auth.users (email) values ('owner@example.com') returning id;" | head -1)"

PROFILE_COUNT="$(psql -d pfe_j -t -A -c "select count(*) from public.profiles where id = '$USER_J';")"
WORKSPACE_COUNT="$(psql -d pfe_j -t -A -c "select count(*) from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$USER_J' and w.kind = 'personal' and m.role = 'owner' and m.status = 'active';")"

if [ "$PROFILE_COUNT" = "1" ] && [ "$WORKSPACE_COUNT" = "1" ]; then
  pass "J: inserting an auth.users row provisions exactly one profile and one owned, active personal workspace"
else
  fail "J: new-user provisioning did not produce the expected profile/workspace/membership rows (profile=$PROFILE_COUNT, workspace=$WORKSPACE_COUNT)"
fi

# A second insert for a different user must not reuse or collide with the
# first. apply_chain() above already created one synthetic owner (to
# satisfy the backfill migration's precondition - see apply_chain's own
# comment), so the expected total here is 3: that synthetic owner, USER_J,
# and USER_J2.
USER_J2="$(psql -d pfe_j -t -A -c "insert into auth.users (email) values ('second@example.com') returning id;" | head -1)"
WORKSPACE_COUNT_TOTAL="$(psql -d pfe_j -t -A -c "select count(*) from public.workspaces where kind = 'personal';")"
if [ "$WORKSPACE_COUNT_TOTAL" = "3" ]; then
  pass "J: a second new user gets their own separate personal workspace, not a shared one"
else
  fail "J: expected 3 personal workspaces after apply_chain's synthetic owner plus 2 explicit signups, found $WORKSPACE_COUNT_TOTAL"
fi

# ===========================================================================
# K. Existing-data ownership backfill (20260821000100), including its
# refuse-to-guess guard.
# ===========================================================================
echo "=== K: ownership backfill migration ==="
bootstrap_db "pfe_k"
# Apply every migration up to (but not including) the backfill/tighten
# one, so this database is in exactly the pre-backfill state a real
# production application of Phase B would be in immediately after
# migration 1. Identified by filename, not "all but the last file in the
# directory" - migrations after the backfill one (e.g. Phase C) exist now
# and must NOT be applied yet at this point in the test; this test is
# specifically isolating the backfill migration's own behavior.
# Two migration files must never share a version (the 14-digit prefix). Both the
# Supabase CLI's `supabase start` (what the e2e job runs) and `db push` key on it:
# `start` aborts with a schema_migrations_pkey violation, and `db push` applies
# ONE file and silently never runs the other - while this harness, which applies
# every file in name order, would stay green. That is what happened with
# 20270104000000 (see 20270106000000_counterparty_update_keeps_self_kind.sql);
# the second file was renamed to 20270104000001. There is deliberately no allowlist.
DUP_VERSIONS="$(ls "$MIGRATIONS_DIR" | grep -E '^[0-9]{14}_.*\.sql$' | cut -c1-14 | sort | uniq -d || true)"
if [ -z "$DUP_VERSIONS" ]; then
  pass "migration versions are unique (no two files share a 14-digit version)"
else
  fail "duplicate migration version(s): $(echo $DUP_VERSIONS) - supabase start fails and db push applies only one file per version"
fi

ALL_MIGRATIONS=("$MIGRATIONS_DIR"/*.sql)
BACKFILL_MIGRATION_NAME="20260821000100_phase_b_ownership_backfill_and_constraints.sql"
LAST_MIGRATION=""
for f in "${ALL_MIGRATIONS[@]}"; do
  if [[ "$f" == *"$BACKFILL_MIGRATION_NAME" ]]; then
    LAST_MIGRATION="$f"
    break
  fi
  psql -d pfe_k -v ON_ERROR_STOP=1 -f "$f" >/dev/null
done

# accounting_foundation.sql (part of "all but last" above) already seeds
# the one real pre-Phase-B account ("MTN MoMo (Primary)") - reuse it
# rather than inserting a second one, so this test reflects the real
# shape production is actually in (exactly one unlinked account, seeded
# by an earlier migration, not by this test).
SEED_ACCOUNT_K="$(psql -d pfe_k -t -A -c "select id from public.accounts limit 1;" | head -1)"

psql -d pfe_k -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (id, raw_message, processing_status)
  values ('00000000-0000-0000-0000-0000000000a2', 'seed message', 'processed');

  insert into public.transactions (id, momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a2', 'send_money', 'out', 'success', 1000, 0, now(), 'test');

  insert into public.merchant_rules (id, merchant_pattern, category)
  values ('00000000-0000-0000-0000-0000000000a4', 'Test Merchant', 'Shopping');
" >/dev/null

# The owner's auth.users row is created next - handle_new_user() provisions
# their personal workspace at this point, exactly as it would at real
# signup time.
OWNER_K="$(psql -d pfe_k -t -A -c "insert into auth.users (email) values ('owner@example.com') returning id;" | head -1)"

# Now apply the backfill/tighten migration.
psql -d pfe_k -v ON_ERROR_STOP=1 -f "$LAST_MIGRATION" >/dev/null

LINKED_ACCOUNT="$(psql -d pfe_k -t -A -c "select count(*) from public.accounts a join public.workspaces w on w.id = a.workspace_id join public.workspace_memberships m on m.workspace_id = w.id where a.id = '$SEED_ACCOUNT_K' and m.user_id = '$OWNER_K';")"
LINKED_TRANSACTION="$(psql -d pfe_k -t -A -c "select count(*) from public.transactions t where t.id = '00000000-0000-0000-0000-0000000000a3' and t.account_id = '$SEED_ACCOUNT_K' and t.workspace_id is not null;")"
LINKED_RULE="$(psql -d pfe_k -t -A -c "select count(*) from public.merchant_rules r where r.id = '00000000-0000-0000-0000-0000000000a4' and r.workspace_id is not null;")"

if [ "$LINKED_ACCOUNT" = "1" ] && [ "$LINKED_TRANSACTION" = "1" ] && [ "$LINKED_RULE" = "1" ]; then
  pass "K: the backfill migration deterministically links the pre-existing account, transaction, and merchant rule to the newly-provisioned owner's workspace"
else
  fail "K: backfill did not correctly link pre-existing data (account=$LINKED_ACCOUNT, transaction=$LINKED_TRANSACTION, rule=$LINKED_RULE)"
fi

NOT_NULL_CHECK="$(psql -d pfe_k -t -A -c "select count(*) from information_schema.columns where table_schema='public' and ((table_name='accounts' and column_name='workspace_id') or (table_name='transactions' and column_name in ('account_id','workspace_id')) or (table_name='merchant_rules' and column_name='workspace_id')) and is_nullable='NO';")"
if [ "$NOT_NULL_CHECK" = "4" ]; then
  pass "K: workspace_id/account_id columns are NOT NULL after the backfill migration"
else
  fail "K: expected 4 NOT NULL columns after backfill, found $NOT_NULL_CHECK"
fi

# Guard: an ambiguous pre-backfill state (two unlinked accounts) must make
# the backfill migration refuse to guess, not silently pick one. Reapplies
# the same "up to but not including the backfill migration" boundary as
# above, by filename rather than position, so later migrations (e.g. Phase
# C) are correctly excluded here too.
bootstrap_db "pfe_k"
for f in "${ALL_MIGRATIONS[@]}"; do
  if [[ "$f" == *"$BACKFILL_MIGRATION_NAME" ]]; then
    break
  fi
  psql -d pfe_k -v ON_ERROR_STOP=1 -f "$f" >/dev/null
done
psql -d pfe_k -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into public.accounts (id, name, provider, currency) values
  ('00000000-0000-0000-0000-0000000000b1', 'Account One', 'mtn_momo', 'RWF'),
  ('00000000-0000-0000-0000-0000000000b2', 'Account Two', 'mtn_momo', 'RWF');
SQL
psql -d pfe_k -t -A -c "insert into auth.users (email) values ('owner2@example.com');" >/dev/null

if psql -d pfe_k -v ON_ERROR_STOP=1 -f "$LAST_MIGRATION" >/dev/null 2>$ARTIFACT_DIR/pfe_backfill_guard_stderr.log; then
  fail "K: backfill migration should have refused to run against an ambiguous state (2 unlinked accounts) but succeeded"
else
  if grep -q "expects exactly one unlinked account" $ARTIFACT_DIR/pfe_backfill_guard_stderr.log; then
    pass "K: backfill migration refuses to guess when more than one unlinked account exists, exactly as designed"
  else
    fail "K: backfill migration failed against an ambiguous state, but not for the expected reason - see $ARTIFACT_DIR/pfe_backfill_guard_stderr.log"
  fi
fi
rm -f $ARTIFACT_DIR/pfe_backfill_guard_stderr.log

# ===========================================================================
# RLS. Tenant isolation between two independent users/workspaces, and
# proof that service_role remains unaffected by every policy above.
# ===========================================================================
echo "=== RLS: tenant isolation ==="
bootstrap_db "pfe_rls"
apply_chain "pfe_rls"

USER_A="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('a@example.com') returning id;" | head -1)"
USER_B="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('b@example.com') returning id;" | head -1)"
WORKSPACE_A="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$USER_A';" | head -1)"
WORKSPACE_B="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$USER_B';" | head -1)"

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency)
  values ('00000000-0000-0000-0000-0000000000c1', '$WORKSPACE_B', 'B Account', 'mtn_momo', 'RWF');
  insert into public.momo_messages (id, raw_message, processing_status)
  values ('00000000-0000-0000-0000-0000000000c2', 'seed', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c1', '$WORKSPACE_B', 'send_money', 'out', 'success', 500, 0, now(), 'test');
" >/dev/null

as_user() {
  local user_id="$1"
  local sql="$2"
  # SET ROLE and the set_config() call each print their own output line
  # even under -t/-A (a "SET" command tag and the config's return value),
  # and a final DML statement without RETURNING prints its own completion
  # tag (e.g. "INSERT 0 1") the same way - only the final statement's
  # actual result (a SELECT's row, or a RETURNING clause's row) is wanted,
  # so drop every line that is just a bare command tag and take whatever
  # remains last.
  psql -d pfe_rls -t -A -c "set role authenticated; select set_config('request.jwt.claim.sub', '$user_id', false); select set_config('request.jwt.claims', '{\"sub\":\"$user_id\",\"aal\":\"aal1\"}', false); $sql" \
    | grep -Ev '^(SET|INSERT [0-9]+ [0-9]+|UPDATE [0-9]+|DELETE [0-9]+)$' \
    | tail -1
}

as_user_aal() {
  local user_id="$1"
  local aal="$2"
  local sql="$3"
  psql -d pfe_rls -t -A -c "set role authenticated; select set_config('request.jwt.claim.sub', '$user_id', false); select set_config('request.jwt.claims', '{\"sub\":\"$user_id\",\"aal\":\"$aal\"}', false); $sql" \
    | grep -Ev '^(SET|INSERT [0-9]+ [0-9]+|UPDATE [0-9]+|DELETE [0-9]+)$' \
    | tail -1
}

# A cannot read B's workspace, account, or transaction.
READ_OTHER_WORKSPACE="$(as_user "$USER_A" "select count(*) from public.workspaces where id = '$WORKSPACE_B';")"
READ_OTHER_ACCOUNT="$(as_user "$USER_A" "select count(*) from public.accounts where id = '00000000-0000-0000-0000-0000000000c1';")"
READ_OTHER_TRANSACTION="$(as_user "$USER_A" "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000c3';")"
if [ "$READ_OTHER_WORKSPACE" = "0" ] && [ "$READ_OTHER_ACCOUNT" = "0" ] && [ "$READ_OTHER_TRANSACTION" = "0" ]; then
  pass "RLS: User A cannot read User B's workspace, account, or transaction"
else
  fail "RLS: User A read User B's data (workspace=$READ_OTHER_WORKSPACE account=$READ_OTHER_ACCOUNT transaction=$READ_OTHER_TRANSACTION) - isolation breach"
fi

# A cannot update B's transaction (category correction path).
as_user "$USER_A" "update public.transactions set category = 'Hacked' where id = '00000000-0000-0000-0000-0000000000c3';" >/dev/null
CATEGORY_UNCHANGED="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000c3' and category is null;")"
if [ "$CATEGORY_UNCHANGED" = "1" ]; then
  pass "RLS: User A cannot update User B's transaction"
else
  fail "RLS: User A's update against User B's transaction was not blocked - isolation breach"
fi

# A cannot insert an account into B's workspace.
if as_user "$USER_A" "insert into public.accounts (workspace_id, name, provider, currency) values ('$WORKSPACE_B', 'Forged', 'mtn_momo', 'RWF');" >/dev/null 2>$ARTIFACT_DIR/pfe_rls_insert_stderr.log; then
  fail "RLS: User A was able to insert an account into User B's workspace - isolation breach"
else
  pass "RLS: User A cannot insert an account into User B's workspace"
fi
rm -f $ARTIFACT_DIR/pfe_rls_insert_stderr.log

# A cannot delete B's account (no delete policy exists for authenticated at all).
as_user "$USER_A" "delete from public.accounts where id = '00000000-0000-0000-0000-0000000000c1';" >/dev/null 2>&1 || true
ACCOUNT_STILL_EXISTS="$(psql -d pfe_rls -t -A -c "select count(*) from public.accounts where id = '00000000-0000-0000-0000-0000000000c1';")"
if [ "$ACCOUNT_STILL_EXISTS" = "1" ]; then
  pass "RLS: User A cannot delete User B's account (no delete grant/policy for authenticated)"
else
  fail "RLS: User A deleted User B's account - isolation breach"
fi

# A CAN read and correct a category on their own workspace's data (positive
# control - proves the policies are not simply denying everyone, only
# non-members).
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency)
  values ('00000000-0000-0000-0000-0000000000d1', '$WORKSPACE_A', 'A Account', 'mtn_momo', 'RWF');
  insert into public.momo_messages (id, raw_message, processing_status)
  values ('00000000-0000-0000-0000-0000000000d2', 'seed', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d1', '$WORKSPACE_A', 'send_money', 'out', 'success', 750, 0, now(), 'test');
" >/dev/null
as_user "$USER_A" "update public.transactions set category = 'Groceries' where id = '00000000-0000-0000-0000-0000000000d3';" >/dev/null
OWN_CATEGORY_SET="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000d3' and category = 'Groceries';")"
if [ "$OWN_CATEGORY_SET" = "1" ]; then
  pass "RLS: User A can read and categorize their own workspace's transaction (positive control)"
else
  fail "RLS: User A could not correct a category on their own workspace's transaction - policies are over-blocking"
fi

# service_role must remain completely unaffected by every policy above.
SERVICE_ROLE_SEES_BOTH="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.transactions where id in ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000d3');" | tail -1)"
if [ "$SERVICE_ROLE_SEES_BOTH" = "2" ]; then
  pass "RLS: service_role still sees every workspace's data, unaffected by RLS (as required for ingest-momo to keep working)"
else
  fail "RLS: service_role's visibility changed ($SERVICE_ROLE_SEES_BOTH of 2 expected) - would break ingest-momo"
fi

# ===========================================================================
# Phase C: account lifecycle (is_primary uniqueness, archived/active
# consistency) and ingestion_connections (RLS CRUD, credential-hash
# uniqueness, bound-account routing, and adversarial cross-workspace
# isolation - the two-user isolation suite the master prompt requires,
# extended to the new Phase C tables). Reuses pfe_rls (already bootstrapped
# above with USER_A/WORKSPACE_A/account d1 and USER_B/WORKSPACE_B/account
# c1) rather than standing up a fresh database.
# ===========================================================================
echo "=== Phase C: accounts and ingestion_connections ==="

# --- account lifecycle -----------------------------------------------------

# At most one primary account per workspace.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency)
  values ('00000000-0000-0000-0000-0000000000e1', '$WORKSPACE_A', 'A Second Account', 'mtn_momo', 'RWF');
  update public.accounts set is_primary = true where id = '00000000-0000-0000-0000-0000000000d1';
" >/dev/null
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.accounts set is_primary = true where id = '00000000-0000-0000-0000-0000000000e1';" >/dev/null 2>$ARTIFACT_DIR/pfe_primary_stderr.log; then
  fail "Phase C: a workspace was allowed two primary accounts - idx_accounts_one_primary_per_workspace not enforced"
else
  pass "Phase C: at most one primary account per workspace is enforced"
fi
rm -f $ARTIFACT_DIR/pfe_primary_stderr.log

# archived_at must be null iff is_active = true.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.accounts set is_active = false where id = '00000000-0000-0000-0000-0000000000e1';" >/dev/null 2>$ARTIFACT_DIR/pfe_archive_stderr.log; then
  fail "Phase C: an account was set inactive without archived_at - accounts_archived_consistent_with_active not enforced"
else
  pass "Phase C: archiving an account requires archived_at to be set consistently with is_active"
fi
rm -f $ARTIFACT_DIR/pfe_archive_stderr.log
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.accounts set is_active = false, archived_at = now() where id = '00000000-0000-0000-0000-0000000000e1';" >/dev/null
ARCHIVED_OK="$(psql -d pfe_rls -t -A -c "select count(*) from public.accounts where id = '00000000-0000-0000-0000-0000000000e1' and is_active = false and archived_at is not null;")"
if [ "$ARCHIVED_OK" = "1" ]; then
  pass "Phase C: archiving an account with both fields set consistently succeeds"
else
  fail "Phase C: archiving an account with both fields set consistently was unexpectedly rejected"
fi

# --- ingestion_connections: ownership, RLS CRUD -----------------------------

# A third user, added as a non-owner member of workspace A, to exercise the
# select-yes/write-no boundary the owner-only write policies are meant to
# enforce (Phase B only ever creates role=owner rows via signup, so this
# membership is seeded directly, exactly as is_workspace_member's own
# comments anticipate for Phase C).
USER_C="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('c@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at)
  values ('$WORKSPACE_A', '$USER_C', 'member', 'active', now());
  insert into public.financial_sources
    (id, owner_user_id, provider, source_type, display_name, currency)
  values
    ('00000000-0000-4000-8000-0000000000d1', '$USER_A', 'mtn_momo', 'mobile_money', 'A source', 'RWF'),
    ('00000000-0000-4000-8000-0000000000c1', '$USER_B', 'mtn_momo', 'mobile_money', 'B source', 'RWF');
  update public.accounts set financial_source_id = '00000000-0000-4000-8000-0000000000d1'
    where id = '00000000-0000-0000-0000-0000000000d1';
  update public.accounts set financial_source_id = '00000000-0000-4000-8000-0000000000c1'
    where id = '00000000-0000-0000-0000-0000000000c1';
" >/dev/null

CONN_A="$(as_user "$USER_A" "select public.create_ingestion_connection_dual_write('$WORKSPACE_A', '00000000-0000-0000-0000-0000000000d1', 'A''s Phone', 'mtn_momo', 'hash-a-conn-1', 'pfe_aaaa');" | tail -1)"
if [ -n "$CONN_A" ]; then
  pass "Phase C: workspace owner can create an ingestion connection bound to their own account"
else
  fail "Phase C: workspace owner was unable to create an ingestion connection"
fi

# Non-owner member: can read, cannot write.
MEMBER_SEES_CONN="$(as_user "$USER_C" "select count(*) from public.ingestion_connections where id = '$CONN_A';")"
if [ "$MEMBER_SEES_CONN" = "1" ]; then
  pass "Phase C: a non-owner workspace member can see the workspace's ingestion connections"
else
  fail "Phase C: a non-owner workspace member could not see their own workspace's ingestion connection"
fi
if as_user "$USER_C" "insert into public.ingestion_connections (workspace_id, account_id, label, credential_hash, credential_prefix, created_by) values ('$WORKSPACE_A', '00000000-0000-0000-0000-0000000000d1', 'C''s Phone', 'hash-c-conn-1', 'pfe_cccc', '$USER_C');" >/dev/null 2>$ARTIFACT_DIR/pfe_member_insert_stderr.log; then
  fail "Phase C: a non-owner workspace member was able to create an ingestion connection - owner-only write policy not enforced"
else
  pass "Phase C: a non-owner workspace member cannot create an ingestion connection (owner-only)"
fi
rm -f $ARTIFACT_DIR/pfe_member_insert_stderr.log
if as_user "$USER_C" "update public.ingestion_connections set status = 'revoked', revoked_at = now() where id = '$CONN_A';" >/dev/null 2>$ARTIFACT_DIR/pfe_member_update_stderr.log; then
  :
fi
CONN_STILL_ACTIVE="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections where id = '$CONN_A' and status = 'active';")"
if [ "$CONN_STILL_ACTIVE" = "1" ]; then
  pass "Phase C: a non-owner workspace member cannot revoke another member's ingestion connection"
else
  fail "Phase C: a non-owner workspace member was able to revoke an ingestion connection - isolation breach"
fi
rm -f $ARTIFACT_DIR/pfe_member_update_stderr.log

# --- ingestion_connections: adversarial cross-workspace isolation ----------

# User B (unrelated workspace) cannot see User A's connection at all.
B_SEES_A_CONN="$(as_user "$USER_B" "select count(*) from public.ingestion_connections where id = '$CONN_A';")"
if [ "$B_SEES_A_CONN" = "0" ]; then
  pass "Phase C: User B cannot see User A's ingestion connection"
else
  fail "Phase C: User B was able to read User A's ingestion connection - isolation breach"
fi

# User B cannot revoke User A's connection by spoofing its id.
as_user "$USER_B" "update public.ingestion_connections set status = 'revoked', revoked_at = now() where id = '$CONN_A';" >/dev/null 2>&1 || true
CONN_STILL_ACTIVE_2="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections where id = '$CONN_A' and status = 'active';")"
if [ "$CONN_STILL_ACTIVE_2" = "1" ]; then
  pass "Phase C: User B cannot revoke User A's ingestion connection by spoofing its id"
else
  fail "Phase C: User B was able to revoke User A's ingestion connection - isolation breach"
fi

# User A cannot create a connection in User B's workspace (owner-only write
# policy also blocks cross-workspace forgery, independent of the FK check
# below).
if as_user "$USER_A" "insert into public.ingestion_connections (workspace_id, account_id, label, credential_hash, credential_prefix, created_by) values ('$WORKSPACE_B', '00000000-0000-0000-0000-0000000000c1', 'Forged', 'hash-forged-1', 'pfe_ffff', '$USER_A');" >/dev/null 2>$ARTIFACT_DIR/pfe_forge_stderr.log; then
  fail "Phase C: User A was able to create an ingestion connection in User B's workspace - isolation breach"
else
  pass "Phase C: User A cannot create an ingestion connection in User B's workspace"
fi
rm -f $ARTIFACT_DIR/pfe_forge_stderr.log

# Even service_role (bypassing RLS entirely) cannot bind a connection to an
# account that belongs to a different workspace than the connection itself
# - ingestion_connections_account_same_workspace is a database-level
# guarantee, not just an RLS/application check, so a bug in future
# application code can never route a connection cross-workspace.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.ingestion_connections (workspace_id, account_id, label, credential_hash, credential_prefix) values ('$WORKSPACE_A', '00000000-0000-0000-0000-0000000000c1', 'Mismatched', 'hash-mismatch-1', 'pfe_mmmm');" >/dev/null 2>$ARTIFACT_DIR/pfe_mismatch_stderr.log; then
  fail "Phase C: a connection was created with account_id/workspace_id from different workspaces - ingestion_connections_account_same_workspace not enforced"
else
  pass "Phase C: a connection's account_id must belong to the same workspace_id, enforced at the database level even for service_role"
fi
rm -f $ARTIFACT_DIR/pfe_mismatch_stderr.log

# credential_hash must be globally unique (the sole lookup path ingest-momo
# will use to authenticate a request).
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.ingestion_connections (workspace_id, account_id, label, credential_hash, credential_prefix) values ('$WORKSPACE_B', '00000000-0000-0000-0000-0000000000c1', 'Dup Hash', 'hash-a-conn-1', 'pfe_dddd');" >/dev/null 2>$ARTIFACT_DIR/pfe_duphash_stderr.log; then
  fail "Phase C: two ingestion connections were created with the same credential_hash - unique constraint not enforced"
else
  pass "Phase C: credential_hash is globally unique across all workspaces"
fi
rm -f $ARTIFACT_DIR/pfe_duphash_stderr.log

# Owner can revoke their own connection (positive control).
as_user "$USER_A" "update public.ingestion_connections set status = 'revoked', revoked_at = now() where id = '$CONN_A';" >/dev/null
CONN_REVOKED="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections where id = '$CONN_A' and status = 'revoked';")"
if [ "$CONN_REVOKED" = "1" ]; then
  pass "Phase C: workspace owner can revoke their own ingestion connection"
else
  fail "Phase C: workspace owner was unable to revoke their own ingestion connection"
fi

# ===========================================================================
# Phase 0 (audit F2 regression): tenant-scoped ingestion dedup.
#
# 20261009000000_tenant_scoped_ingestion_dedup.sql replaced three GLOBAL
# uniqueness keys with scoped partial indexes, so one customer's provider
# evidence can never suppress another customer's identical-looking event:
#   momo_messages       -> unique (ingestion_connection_id, message_fingerprint)
#                          where both are not null
#   raw_financial_events -> unique (ingestion_connection_id, payload_hash)
#                        OR unique (financial_source_id, payload_hash)  [conn null]
#                        OR unique (channel, payload_hash)              [both null]
#   transactions         -> unique (workspace_id, external_transaction_id)
# All three tables are service-role-only, so the database constraint IS the
# boundary the ingest path depends on; it is asserted here directly.
# Reuses pfe_rls: USER_A/WORKSPACE_A + financial source d1 + account d1,
# USER_B/WORKSPACE_B + account c1, all established above.
# ===========================================================================
echo "=== Phase 0: tenant-scoped ingestion dedup (F2 regression) ==="

F2_SRC_A="00000000-0000-4000-8000-0000000000d1"   # financial_sources, owned by USER_A
F2_ACCT_A="00000000-0000-0000-0000-0000000000d1"  # accounts, WORKSPACE_A (source d1)
F2_ACCT_B="00000000-0000-0000-0000-0000000000c1"  # accounts, WORKSPACE_B (source c1, unattached)

# One live connection per unrelated workspace. CONN_A (on account d1) was
# created and then revoked by the Phase C block above - a revoked row is
# still a valid fingerprint/payload scope, and the connector model forbids
# a second installation on the same already-attached source - so reuse it
# and only stand up the WORKSPACE_B side, on the so-far-unattached source c1.
F2_CONN_A="$CONN_A"
F2_CONN_B="$(as_user "$USER_B" "select public.create_ingestion_connection_dual_write('$WORKSPACE_B', '$F2_ACCT_B', 'B F2 Phone', 'mtn_momo', 'hash-f2-conn-b', 'pfe_f2bb');" | tail -1)"
if [ -n "$F2_CONN_A" ] && [ -n "$F2_CONN_B" ] && [ "$F2_CONN_A" != "$F2_CONN_B" ]; then
  pass "Phase 0 (F2): two ingestion connections exist in two unrelated workspaces (fixture)"
else
  fail "Phase 0 (F2): could not establish the two-connection fixture (A='$F2_CONN_A' B='$F2_CONN_B')"
fi

# --- momo_messages: the exact F2 failure mode -----------------------------

# Tenant A and Tenant B each receive a textually identical provider SMS.
# Both rows must persist; neither may be rejected as the other's duplicate.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (raw_message, message_fingerprint, ingestion_connection_id)
  values ('You have received RWF 5,000 from JOHN DOE', 'f2-shared-fp', '$F2_CONN_A'),
         ('You have received RWF 5,000 from JOHN DOE', 'f2-shared-fp', '$F2_CONN_B');
" >/dev/null 2>$ARTIFACT_DIR/pfe_f2_momo_two_tenant.log; then
  pass "Phase 0 (F2): an identical SMS fingerprint is kept independently for each ingestion connection"
else
  fail "Phase 0 (F2): a second tenant's identical SMS was rejected as a global duplicate - cross-tenant suppression"
fi
rm -f $ARTIFACT_DIR/pfe_f2_momo_two_tenant.log

# Within ONE connection the fingerprint is still an idempotency key.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (raw_message, message_fingerprint, ingestion_connection_id)
  values ('You have received RWF 5,000 from JOHN DOE', 'f2-shared-fp', '$F2_CONN_A');
" >/dev/null 2>$ARTIFACT_DIR/pfe_f2_momo_same_conn.log; then
  fail "Phase 0 (F2): a redelivered SMS on the same connection was accepted twice - within-scope idempotency lost"
else
  pass "Phase 0 (F2): a redelivered SMS on the same connection is still rejected as a duplicate"
fi
rm -f $ARTIFACT_DIR/pfe_f2_momo_same_conn.log

# Legacy evidence predates connections, keeps a NULL scope, and is exempt:
# two NULL-connection rows with an identical fingerprint both survive.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (raw_message, message_fingerprint)
  values ('legacy evidence', 'f2-legacy-fp'), ('legacy evidence', 'f2-legacy-fp');
" >/dev/null 2>$ARTIFACT_DIR/pfe_f2_momo_legacy.log; then
  pass "Phase 0 (F2): legacy NULL-connection evidence is not constrained by the scoped fingerprint index"
else
  fail "Phase 0 (F2): the scoped partial index wrongly rejected NULL-connection legacy evidence"
fi
rm -f $ARTIFACT_DIR/pfe_f2_momo_legacy.log

# --- raw_financial_events: payload_hash scoped by connection ---------------

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.raw_financial_events (channel, received_at, payload_hash, ingestion_connection_id)
  values ('sms', now(), 'f2-shared-ph', '$F2_CONN_A'),
         ('sms', now(), 'f2-shared-ph', '$F2_CONN_B');
" >/dev/null 2>$ARTIFACT_DIR/pfe_f2_raw_two_tenant.log; then
  pass "Phase 0 (F2): an identical raw-event payload hash is kept independently for each connection"
else
  fail "Phase 0 (F2): a second tenant's identical raw-event payload was rejected as a global duplicate"
fi
rm -f $ARTIFACT_DIR/pfe_f2_raw_two_tenant.log

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.raw_financial_events (channel, received_at, payload_hash, ingestion_connection_id)
  values ('sms', now(), 'f2-shared-ph', '$F2_CONN_A');
" >/dev/null 2>$ARTIFACT_DIR/pfe_f2_raw_same_conn.log; then
  fail "Phase 0 (F2): a redelivered raw event on the same connection was accepted twice"
else
  pass "Phase 0 (F2): a redelivered raw event on the same connection is still rejected as a duplicate"
fi
rm -f $ARTIFACT_DIR/pfe_f2_raw_same_conn.log

# Connection-less evidence (e.g. statement import) is scoped by source.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.raw_financial_events (channel, received_at, payload_hash, financial_source_id)
  values ('statement', now(), 'f2-source-ph', '$F2_SRC_A');
" >/dev/null
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.raw_financial_events (channel, received_at, payload_hash, financial_source_id)
  values ('statement', now(), 'f2-source-ph', '$F2_SRC_A');
" >/dev/null 2>$ARTIFACT_DIR/pfe_f2_raw_same_source.log; then
  fail "Phase 0 (F2): a duplicate connection-less payload for the same financial source was accepted twice"
else
  pass "Phase 0 (F2): a duplicate connection-less payload is rejected within one financial source"
fi
rm -f $ARTIFACT_DIR/pfe_f2_raw_same_source.log

# Fully unscoped evidence falls back to (channel, payload_hash).
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.raw_financial_events (channel, received_at, payload_hash)
  values ('manual', now(), 'f2-unscoped-ph');
" >/dev/null
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.raw_financial_events (channel, received_at, payload_hash)
  values ('manual', now(), 'f2-unscoped-ph');
" >/dev/null 2>$ARTIFACT_DIR/pfe_f2_raw_unscoped_dup.log; then
  fail "Phase 0 (F2): a duplicate fully-unscoped (channel,payload_hash) event was accepted twice"
else
  pass "Phase 0 (F2): a duplicate fully-unscoped event is rejected on (channel, payload_hash)"
fi
rm -f $ARTIFACT_DIR/pfe_f2_raw_unscoped_dup.log
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.raw_financial_events (channel, received_at, payload_hash)
  values ('receipt', now(), 'f2-unscoped-ph');
" >/dev/null 2>$ARTIFACT_DIR/pfe_f2_raw_other_channel.log; then
  pass "Phase 0 (F2): the same unscoped payload hash on a different channel is still allowed"
else
  fail "Phase 0 (F2): the unscoped index over-blocked a different channel with the same payload hash"
fi
rm -f $ARTIFACT_DIR/pfe_f2_raw_other_channel.log

# --- transactions: external_transaction_id scoped by workspace ------------

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (id, raw_message, processing_status)
  values ('00000000-0000-4000-8000-00000000f201', 'f2 seed a', 'processed'),
         ('00000000-0000-4000-8000-00000000f202', 'f2 seed b', 'processed');
" >/dev/null
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transactions
    (momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, external_transaction_id)
  values
    ('00000000-0000-4000-8000-00000000f201', '$F2_ACCT_A', '$WORKSPACE_A', 'send_money', 'out', 'success', 100, 0, now(), 'test', 'F2-EXT-1'),
    ('00000000-0000-4000-8000-00000000f202', '$F2_ACCT_B', '$WORKSPACE_B', 'send_money', 'out', 'success', 100, 0, now(), 'test', 'F2-EXT-1');
" >/dev/null 2>$ARTIFACT_DIR/pfe_f2_txn_two_ws.log; then
  pass "Phase 0 (F2): the same provider external_transaction_id is kept independently per workspace"
else
  fail "Phase 0 (F2): a second workspace's transaction was rejected for reusing a provider external id"
fi
rm -f $ARTIFACT_DIR/pfe_f2_txn_two_ws.log
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transactions
    (momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, external_transaction_id)
  values
    ('00000000-0000-4000-8000-00000000f201', '$F2_ACCT_A', '$WORKSPACE_A', 'send_money', 'out', 'success', 100, 0, now(), 'test', 'F2-EXT-1');
" >/dev/null 2>$ARTIFACT_DIR/pfe_f2_txn_same_ws.log; then
  fail "Phase 0 (F2): a duplicate external_transaction_id within one workspace was accepted twice"
else
  pass "Phase 0 (F2): a duplicate external_transaction_id within one workspace is still rejected"
fi
rm -f $ARTIFACT_DIR/pfe_f2_txn_same_ws.log

# ===========================================================================
# Phase D: budgets, allocations, category mappings, and goals. Reuses
# pfe_rls (USER_A/WORKSPACE_A, USER_B/WORKSPACE_B already established
# above) rather than standing up a fresh database.
# ===========================================================================
echo "=== Phase D: budgets, allocations, category mappings, and goals ==="

# --- allocation-sum-100 invariant, at activation time -----------------------

DRAFT_BUDGET="$(psql -d pfe_rls -t -A -c "
  insert into public.budgets (workspace_id, name, currency, period_start, period_end, income_amount_minor, normalized_monthly_income_minor, normalized_annual_income_minor, income_frequency)
  values ('$WORKSPACE_A', 'August', 'RWF', '2026-08-01', '2026-08-31', 500000, 500000, 6000000, 'monthly')
  returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.budget_allocations (budget_id, workspace_id, allocation_type, percentage, target_amount_minor)
  values
    ('$DRAFT_BUDGET', '$WORKSPACE_A', 'ESSENTIALS', 50.00, 250000),
    ('$DRAFT_BUDGET', '$WORKSPACE_A', 'INVESTING', 15.00, 75000),
    ('$DRAFT_BUDGET', '$WORKSPACE_A', 'EMERGENCY', 5.00, 25000),
    ('$DRAFT_BUDGET', '$WORKSPACE_A', 'WANTS', 20.00, 100000);
" >/dev/null

# Under-allocated (90%) budget refuses to activate.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.budgets set status = 'active' where id = '$DRAFT_BUDGET';" >/dev/null 2>$ARTIFACT_DIR/pfe_activate_stderr.log; then
  fail "Phase D: a budget with allocations totaling 90% was allowed to activate"
else
  pass "Phase D: activation is refused when allocation percentages do not total 100%"
fi
rm -f $ARTIFACT_DIR/pfe_activate_stderr.log

# Correct the allocations to sum to 100% and activation succeeds.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  update public.budget_allocations set percentage = 30.00, target_amount_minor = 150000
  where budget_id = '$DRAFT_BUDGET' and allocation_type = 'WANTS';
  update public.budgets set status = 'active' where id = '$DRAFT_BUDGET';
" >/dev/null
BUDGET_ACTIVE="$(psql -d pfe_rls -t -A -c "select count(*) from public.budgets where id = '$DRAFT_BUDGET' and status = 'active' and activated_at is not null;")"
if [ "$BUDGET_ACTIVE" = "1" ]; then
  pass "Phase D: a budget with allocations totaling exactly 100% activates and stamps activated_at"
else
  fail "Phase D: a correctly-allocated budget failed to activate"
fi

# --- allocation-sum-100 invariant, on later edits to an active budget ------

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.budget_allocations set percentage = 10.00, target_amount_minor = 50000 where budget_id = '$DRAFT_BUDGET' and allocation_type = 'EMERGENCY';" >/dev/null 2>$ARTIFACT_DIR/pfe_edit_stderr.log; then
  fail "Phase D: editing an active budget's allocation to break the 100% total was allowed"
else
  pass "Phase D: editing an active budget's allocations to no longer total 100% is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_edit_stderr.log

# --- one active budget per workspace+currency -------------------------------

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.budgets (workspace_id, name, currency, period_start, period_end, income_amount_minor, normalized_monthly_income_minor, normalized_annual_income_minor, income_frequency, status, activated_at)
  values ('$WORKSPACE_A', 'August Duplicate', 'RWF', '2026-08-01', '2026-08-31', 500000, 500000, 6000000, 'monthly', 'active', now());
" >/dev/null 2>$ARTIFACT_DIR/pfe_dupactive_stderr.log; then
  fail "Phase D: a second active RWF budget was allowed in the same workspace"
else
  pass "Phase D: at most one active budget per workspace+currency is enforced"
fi
rm -f $ARTIFACT_DIR/pfe_dupactive_stderr.log

# --- category mappings: cross-workspace isolation ---------------------------

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.budget_category_mappings (workspace_id, category, allocation_type)
  values ('$WORKSPACE_A', 'Groceries', 'ESSENTIALS');
" >/dev/null
B_SEES_A_MAPPING="$(as_user "$USER_B" "select count(*) from public.budget_category_mappings where workspace_id = '$WORKSPACE_A';")"
if [ "$B_SEES_A_MAPPING" = "0" ]; then
  pass "Phase D: User B cannot see User A's category mappings"
else
  fail "Phase D: User B could read User A's category mappings - isolation breach"
fi

# --- financial goals and contributions --------------------------------------

GOAL_A="$(psql -d pfe_rls -t -A -c "
  insert into public.financial_goals (workspace_id, goal_type, name, currency, target_amount_minor)
  values ('$WORKSPACE_A', 'emergency_fund', 'Emergency fund', 'RWF', 1000000)
  returning id;" | head -1)"

as_user "$USER_A" "insert into public.goal_contributions (goal_id, workspace_id, amount_minor, source) values ('$GOAL_A', '$WORKSPACE_A', 50000, 'manual');" >/dev/null
GOAL_TOTAL_AFTER_ONE="$(psql -d pfe_rls -t -A -c "select current_amount_minor from public.financial_goals where id = '$GOAL_A';")"
if [ "$GOAL_TOTAL_AFTER_ONE" = "50000" ]; then
  pass "Phase D: a goal contribution is reflected in current_amount_minor via the maintenance trigger"
else
  fail "Phase D: current_amount_minor was $GOAL_TOTAL_AFTER_ONE after a 50000 contribution, expected 50000"
fi

# A transaction can fund at most one goal (double-counting protection).
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (id, raw_message, processing_status)
  values ('00000000-0000-0000-0000-0000000000f2', 'seed', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000d1', '$WORKSPACE_A', 'money_received', 'in', 'success', 20000, 0, now(), 'test');
  insert into public.goal_contributions (goal_id, workspace_id, transaction_id, amount_minor, source)
  values ('$GOAL_A', '$WORKSPACE_A', '00000000-0000-0000-0000-0000000000f3', 20000, 'transaction_link');
" >/dev/null
GOAL_B="$(psql -d pfe_rls -t -A -c "
  insert into public.financial_goals (workspace_id, goal_type, name, currency, target_amount_minor)
  values ('$WORKSPACE_A', 'general_savings', 'Second goal', 'RWF', 500000)
  returning id;" | head -1)"
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.goal_contributions (goal_id, workspace_id, transaction_id, amount_minor, source)
  values ('$GOAL_B', '$WORKSPACE_A', '00000000-0000-0000-0000-0000000000f3', 20000, 'transaction_link');
" >/dev/null 2>$ARTIFACT_DIR/pfe_dupcontrib_stderr.log; then
  fail "Phase D: the same transaction was linked as a contribution to two different goals"
else
  pass "Phase D: a transaction cannot be linked as a contribution to more than one goal"
fi
rm -f $ARTIFACT_DIR/pfe_dupcontrib_stderr.log

# User B cannot see or delete User A's goal or contributions.
B_SEES_GOAL="$(as_user "$USER_B" "select count(*) from public.financial_goals where id = '$GOAL_A';")"
as_user "$USER_B" "delete from public.goal_contributions where goal_id = '$GOAL_A';" >/dev/null 2>&1 || true
GOAL_CONTRIBUTIONS_INTACT="$(psql -d pfe_rls -t -A -c "select count(*) from public.goal_contributions where goal_id = '$GOAL_A';")"
if [ "$B_SEES_GOAL" = "0" ] && [ "$GOAL_CONTRIBUTIONS_INTACT" = "2" ]; then
  pass "Phase D: User B cannot see or delete User A's goal or its contributions"
else
  fail "Phase D: User B saw the goal ($B_SEES_GOAL) or deleted contributions (now $GOAL_CONTRIBUTIONS_INTACT of 2 expected) - isolation breach"
fi

# ===========================================================================
# Phase E: manual transactions (momo_message_id relaxation), split
# transactions, and transfer links. Reuses pfe_rls (USER_A/WORKSPACE_A,
# USER_B/WORKSPACE_B, and the accounts/transactions seeded above).
# ===========================================================================
echo "=== Phase E: manual transactions, splits, and transfer links ==="

# --- momo_message_id relaxation ---------------------------------------------

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, source, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000000f5', null, '00000000-0000-0000-0000-0000000000d1', '$WORKSPACE_A', 'manual', 'other', 'out', 'success', 1000, 0, now(), 'manual-entry-v1');
" >/dev/null 2>$ARTIFACT_DIR/pfe_manual_stderr.log; then
  pass "Phase E: a source='manual' transaction may have a null momo_message_id"
else
  fail "Phase E: a manual transaction with no momo_message_id was rejected: $(cat $ARTIFACT_DIR/pfe_manual_stderr.log)"
fi
rm -f $ARTIFACT_DIR/pfe_manual_stderr.log

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, source, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000000f6', null, '00000000-0000-0000-0000-0000000000d1', '$WORKSPACE_A', 'mtn_momo', 'other', 'out', 'success', 1000, 0, now(), 'test');
" >/dev/null 2>$ARTIFACT_DIR/pfe_nonmanual_stderr.log; then
  fail "Phase E: a non-manual transaction with a null momo_message_id was allowed"
else
  pass "Phase E: every non-manual transaction still requires a momo_message_id"
fi
rm -f $ARTIFACT_DIR/pfe_nonmanual_stderr.log

# --- transaction_splits: sum-to-effect invariant ----------------------------

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (id, raw_message, processing_status)
  values ('00000000-0000-0000-0000-0000000000f7', 'seed', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance, effect_reason, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000000f8', '00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000d1', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 1000, 0, -1000, 0, 'settled', true, 'test', now(), 'test');
" >/dev/null

# A single multi-row insert summing exactly to the transaction's effect succeeds.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transaction_splits (transaction_id, workspace_id, allocation_type, amount_minor) values
    ('00000000-0000-0000-0000-0000000000f8', '$WORKSPACE_A', 'ESSENTIALS', 600),
    ('00000000-0000-0000-0000-0000000000f8', '$WORKSPACE_A', 'WANTS', 400);
" >/dev/null 2>$ARTIFACT_DIR/pfe_split_ok_stderr.log; then
  pass "Phase E: a multi-row split insert summing exactly to the transaction's effect succeeds"
else
  fail "Phase E: a correctly-summed split insert was rejected: $(cat $ARTIFACT_DIR/pfe_split_ok_stderr.log)"
fi
rm -f $ARTIFACT_DIR/pfe_split_ok_stderr.log
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.transaction_splits where transaction_id = '00000000-0000-0000-0000-0000000000f8';" >/dev/null

# A multi-row insert that does NOT sum to the transaction's effect is
# rejected - the deferred constraint trigger catches it after all rows of
# the single statement have landed, not on the first row.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transaction_splits (transaction_id, workspace_id, allocation_type, amount_minor) values
    ('00000000-0000-0000-0000-0000000000f8', '$WORKSPACE_A', 'ESSENTIALS', 600),
    ('00000000-0000-0000-0000-0000000000f8', '$WORKSPACE_A', 'WANTS', 500);
" >/dev/null 2>$ARTIFACT_DIR/pfe_split_bad_stderr.log; then
  fail "Phase E: a split insert totaling 1100 against a 1000 transaction was allowed"
else
  pass "Phase E: a split insert not summing to the transaction's effect is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_split_bad_stderr.log
SPLITS_AFTER_FAILED_INSERT="$(psql -d pfe_rls -t -A -c "select count(*) from public.transaction_splits where transaction_id = '00000000-0000-0000-0000-0000000000f8';")"
if [ "$SPLITS_AFTER_FAILED_INSERT" = "0" ]; then
  pass "Phase E: the rejected split insert left no partial rows behind (whole statement rolled back)"
else
  fail "Phase E: $SPLITS_AFTER_FAILED_INSERT split row(s) survived a rejected insert - partial write"
fi

# Cannot split a transaction the accounting engine hasn't processed yet
# (principal_effect_rwf/fee_effect_rwf still null).
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transaction_splits (transaction_id, workspace_id, allocation_type, amount_minor)
  values ('00000000-0000-0000-0000-0000000000d3', '$WORKSPACE_A', 'ESSENTIALS', 750);
" >/dev/null 2>$ARTIFACT_DIR/pfe_split_unprocessed_stderr.log; then
  fail "Phase E: a transaction with no accounting effect yet was allowed to be split"
else
  pass "Phase E: an unprocessed transaction (no accounting effect) cannot be split"
fi
rm -f $ARTIFACT_DIR/pfe_split_unprocessed_stderr.log

# User B cannot see or write User A's splits.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transaction_splits (transaction_id, workspace_id, allocation_type, amount_minor)
  values ('00000000-0000-0000-0000-0000000000f8', '$WORKSPACE_A', 'ESSENTIALS', 1000);
" >/dev/null
B_SEES_SPLIT="$(as_user "$USER_B" "select count(*) from public.transaction_splits where transaction_id = '00000000-0000-0000-0000-0000000000f8';")"
if [ "$B_SEES_SPLIT" = "0" ]; then
  pass "Phase E: User B cannot see User A's transaction splits"
else
  fail "Phase E: User B could read User A's transaction splits - isolation breach"
fi

# --- transfer_links ----------------------------------------------------------

TRANSFER_LINK_A="$(psql -d pfe_rls -t -A -c "
  insert into public.transfer_links (workspace_id, out_transaction_id, in_transaction_id, status)
  values ('$WORKSPACE_A', '00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000f3', 'linked')
  returning id;" | head -1)"

# The same out_transaction_id cannot be the OUT side of a second active link.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transfer_links (workspace_id, out_transaction_id, in_transaction_id, status)
  values ('$WORKSPACE_A', '00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000f8', 'linked');
" >/dev/null 2>$ARTIFACT_DIR/pfe_dup_transfer_stderr.log; then
  fail "Phase E: the same transaction was linked as the OUT side of two active transfers"
else
  pass "Phase E: a transaction can be the OUT side of at most one active transfer link"
fi
rm -f $ARTIFACT_DIR/pfe_dup_transfer_stderr.log

# A transaction cannot be linked to itself.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transfer_links (workspace_id, out_transaction_id, in_transaction_id, status)
  values ('$WORKSPACE_A', '00000000-0000-0000-0000-0000000000f8', '00000000-0000-0000-0000-0000000000f8', 'linked');
" >/dev/null 2>$ARTIFACT_DIR/pfe_self_transfer_stderr.log; then
  fail "Phase E: a transaction was linked to itself as a transfer"
else
  pass "Phase E: a transaction cannot be linked to itself as a transfer"
fi
rm -f $ARTIFACT_DIR/pfe_self_transfer_stderr.log

# A dismissed row reusing an already-linked out_transaction_id is allowed
# (the partial unique index only governs status='linked').
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transfer_links (workspace_id, out_transaction_id, in_transaction_id, status)
  values ('$WORKSPACE_A', '00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000f8', 'dismissed');
" >/dev/null 2>$ARTIFACT_DIR/pfe_dismissed_transfer_stderr.log; then
  pass "Phase E: a dismissed transfer suggestion does not conflict with an existing linked one"
else
  fail "Phase E: a dismissed-status row was incorrectly blocked by the linked-only unique index: $(cat $ARTIFACT_DIR/pfe_dismissed_transfer_stderr.log)"
fi
rm -f $ARTIFACT_DIR/pfe_dismissed_transfer_stderr.log

# User B cannot see or delete User A's transfer link.
B_SEES_TRANSFER="$(as_user "$USER_B" "select count(*) from public.transfer_links where id = '$TRANSFER_LINK_A';")"
as_user "$USER_B" "delete from public.transfer_links where id = '$TRANSFER_LINK_A';" >/dev/null 2>&1 || true
TRANSFER_LINK_INTACT="$(psql -d pfe_rls -t -A -c "select count(*) from public.transfer_links where id = '$TRANSFER_LINK_A';")"
if [ "$B_SEES_TRANSFER" = "0" ] && [ "$TRANSFER_LINK_INTACT" = "1" ]; then
  pass "Phase E: User B cannot see or delete User A's transfer link"
else
  fail "Phase E: User B saw ($B_SEES_TRANSFER) or deleted (now $TRANSFER_LINK_INTACT of 1 expected) User A's transfer link - isolation breach"
fi

# ===========================================================================
# Phase F: categorization policy engine, increment 1. Reuses pfe_rls
# (USER_A/WORKSPACE_A/transaction d3 and USER_B/WORKSPACE_B/transaction c3,
# both seeded above with category left null).
# ===========================================================================
echo "=== Phase F: categorization policies and category history ==="

# The rename left no trace of the old table name.
OLD_TABLE_GONE="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'merchant_rules';")"
NEW_TABLE_PRESENT="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'categorization_policies';")"
if [ "$OLD_TABLE_GONE" = "0" ] && [ "$NEW_TABLE_PRESENT" = "1" ]; then
  pass "Phase F: merchant_rules was renamed to categorization_policies"
else
  fail "Phase F: rename did not take effect (old present=$OLD_TABLE_GONE new present=$NEW_TABLE_PRESENT)"
fi

# A policy with no counterparty pattern - only direction/amount/time
# conditions - is now allowed (merchant_pattern is nullable).
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.categorization_policies (workspace_id, category, direction, amount_min_rwf, amount_max_rwf, time_start, time_end)
  values ('$WORKSPACE_A', 'Transport', 'out', 1000, 1500, '06:00', '11:00');
" >/dev/null 2>$ARTIFACT_DIR/pfe_policy_nocounterparty_stderr.log; then
  pass "Phase F: a policy with only direction/amount/time conditions (no counterparty pattern) is accepted"
else
  fail "Phase F: a condition-based policy without a counterparty pattern was rejected: $(cat $ARTIFACT_DIR/pfe_policy_nocounterparty_stderr.log)"
fi
rm -f $ARTIFACT_DIR/pfe_policy_nocounterparty_stderr.log

# A condition-less policy (every condition null) is rejected.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.categorization_policies (workspace_id, category) values ('$WORKSPACE_A', 'Everything');
" >/dev/null 2>$ARTIFACT_DIR/pfe_policy_nocondition_stderr.log; then
  fail "Phase F: a policy with zero conditions (would match every transaction) was allowed"
else
  pass "Phase F: a policy with no conditions at all is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_policy_nocondition_stderr.log

# amount_max_rwf below amount_min_rwf is rejected.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.categorization_policies (workspace_id, category, amount_min_rwf, amount_max_rwf) values ('$WORKSPACE_A', 'Bad Range', 2000, 1000);
" >/dev/null 2>$ARTIFACT_DIR/pfe_policy_badrange_stderr.log; then
  fail "Phase F: a policy with amount_max_rwf < amount_min_rwf was allowed"
else
  pass "Phase F: amount_max_rwf < amount_min_rwf is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_policy_badrange_stderr.log

# time_start without a matching time_end is rejected.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.categorization_policies (workspace_id, category, time_start) values ('$WORKSPACE_A', 'Half Window', '06:00');
" >/dev/null 2>$ARTIFACT_DIR/pfe_policy_halfwindow_stderr.log; then
  fail "Phase F: a policy with time_start but no time_end was allowed"
else
  pass "Phase F: time_start without time_end is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_policy_halfwindow_stderr.log

# authenticated has no direct insert grant on transaction_category_history -
# every history row must go through apply_manual_category_correction().
if as_user "$USER_A" "insert into public.transaction_category_history (transaction_id, workspace_id, new_category, new_category_source, actor_type, actor_user_id) values ('00000000-0000-0000-0000-0000000000d3', '$WORKSPACE_A', 'Forged', 'manual', 'user', '$USER_A');" >/dev/null 2>$ARTIFACT_DIR/pfe_history_direct_insert_stderr.log; then
  fail "Phase F: an authenticated user inserted directly into transaction_category_history - the RPC is not the sole write path"
else
  pass "Phase F: authenticated cannot insert directly into transaction_category_history"
fi
rm -f $ARTIFACT_DIR/pfe_history_direct_insert_stderr.log

# apply_manual_category_correction: User A correcting their own transaction
# (d3) succeeds, updates the transaction, and writes exactly one history row.
as_user "$USER_A" "select public.apply_manual_category_correction('00000000-0000-0000-0000-0000000000d3', 'Food', 'Restaurant');" >/dev/null
CORRECTED_CATEGORY="$(psql -d pfe_rls -t -A -c "select category from public.transactions where id = '00000000-0000-0000-0000-0000000000d3';")"
CORRECTED_SOURCE="$(psql -d pfe_rls -t -A -c "select category_source from public.transactions where id = '00000000-0000-0000-0000-0000000000d3';")"
HISTORY_ROW_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.transaction_category_history where transaction_id = '00000000-0000-0000-0000-0000000000d3';")"
if [ "$CORRECTED_CATEGORY" = "Food" ] && [ "$CORRECTED_SOURCE" = "manual" ] && [ "$HISTORY_ROW_COUNT" = "1" ]; then
  pass "Phase F: apply_manual_category_correction updates the transaction and writes one history row"
else
  fail "Phase F: correction result was category=$CORRECTED_CATEGORY source=$CORRECTED_SOURCE history_rows=$HISTORY_ROW_COUNT (expected Food/manual/1)"
fi

# apply_manual_category_correction: User A cannot correct User B's
# transaction (c3) - the function's own membership check must reject it
# even though it runs SECURITY DEFINER.
if as_user "$USER_A" "select public.apply_manual_category_correction('00000000-0000-0000-0000-0000000000c3', 'Hacked', null);" >/dev/null 2>$ARTIFACT_DIR/pfe_correction_forbidden_stderr.log; then
  fail "Phase F: User A was able to correct User B's transaction via apply_manual_category_correction - isolation breach"
else
  pass "Phase F: apply_manual_category_correction refuses to correct a transaction outside the caller's workspace"
fi
rm -f $ARTIFACT_DIR/pfe_correction_forbidden_stderr.log

# User B cannot see User A's category history.
B_SEES_HISTORY="$(as_user "$USER_B" "select count(*) from public.transaction_category_history where transaction_id = '00000000-0000-0000-0000-0000000000d3';")"
if [ "$B_SEES_HISTORY" = "0" ]; then
  pass "Phase F: User B cannot see User A's transaction_category_history rows"
else
  fail "Phase F: User B could read $B_SEES_HISTORY of User A's transaction_category_history rows - isolation breach"
fi

# Extra rule conditions (20261207000000): day-of-week / day-of-month /
# transaction type / fee range / round-number amount.

# A policy whose only condition is days_of_week satisfies the widened
# has_condition guard.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.categorization_policies (workspace_id, category, days_of_week)
  values ('$WORKSPACE_A', 'Weekend', '{6,7}');
" >/dev/null 2>$ARTIFACT_DIR/pfe_policy_dow_stderr.log; then
  pass "Extra conditions: a days_of_week-only policy is accepted"
else
  fail "Extra conditions: days_of_week-only policy rejected: $(cat $ARTIFACT_DIR/pfe_policy_dow_stderr.log)"
fi
rm -f $ARTIFACT_DIR/pfe_policy_dow_stderr.log

# An out-of-range weekday is rejected by the bounds check.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.categorization_policies (workspace_id, category, days_of_week)
  values ('$WORKSPACE_A', 'Bad DOW', '{8}');
" >/dev/null 2>$ARTIFACT_DIR/pfe_policy_baddow_stderr.log; then
  fail "Extra conditions: a days_of_week entry of 8 was allowed"
else
  pass "Extra conditions: a days_of_week entry outside 1-7 is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_policy_baddow_stderr.log

# amount_round_multiple must be 100 or 1000.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.categorization_policies (workspace_id, category, amount_round_multiple)
  values ('$WORKSPACE_A', 'Bad Round', 250);
" >/dev/null 2>$ARTIFACT_DIR/pfe_policy_badround_stderr.log; then
  fail "Extra conditions: amount_round_multiple of 250 was allowed"
else
  pass "Extra conditions: amount_round_multiple outside {100,1000} is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_policy_badround_stderr.log

# policy_matches_transaction honours transaction_types + amount_round_multiple.
ROUND_MATCH="$(psql -d pfe_rls -t -A -c "
  with p as (
    select row(pol.*)::public.categorization_policies as r
    from public.categorization_policies pol
    where pol.category = 'Weekend' and pol.workspace_id = '$WORKSPACE_A' limit 1
  ),
  pol2 as (
    update public.categorization_policies
    set transaction_types = '{send_money}', amount_round_multiple = 1000
    where category = 'Weekend' and workspace_id = '$WORKSPACE_A'
    returning *
  )
  select
    public.policy_matches_transaction(
      pol2.*,
      row(t.*)::public.transactions
    )
  from pol2, public.transactions t
  where t.workspace_id = '$WORKSPACE_A'
  order by t.occurred_at limit 1;
" 2>/dev/null || echo "err")"
# The seeded transaction is a send_money that may or may not be a multiple
# of 1000 - we only assert the call itself resolves to a boolean (no SQL
# error from the new clauses), the engine unit tests cover the matching.
if [ "$ROUND_MATCH" = "t" ] || [ "$ROUND_MATCH" = "f" ]; then
  pass "Extra conditions: policy_matches_transaction evaluates the new clauses without error"
else
  fail "Extra conditions: policy_matches_transaction errored on the new clauses (got '$ROUND_MATCH')"
fi

# Clean up the one scratch policy this block created.
psql -d pfe_rls -c "delete from public.categorization_policies where workspace_id = '$WORKSPACE_A' and category = 'Weekend';" >/dev/null 2>&1 || true

# ===========================================================================
# Phase G: confidence tiers, review queue, and historical backfill. Reuses
# pfe_rls (USER_A/WORKSPACE_A/account d1). Seeds its own transactions with
# a counterparty_name so policy_matches_transaction() has something to
# match against.
# ===========================================================================
echo "=== Phase G: confidence tiers, review queue, and historical backfill ==="

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (id, raw_message, processing_status)
  select ('00000000-0000-0000-0000-0000000003' || lpad(i::text,2,'0'))::uuid, 'seed-g'||i, 'processed'
  from generate_series(1,3) i;
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name)
  select
    ('00000000-0000-0000-0000-0000000004' || lpad(i::text,2,'0'))::uuid,
    ('00000000-0000-0000-0000-0000000003' || lpad(i::text,2,'0'))::uuid,
    '00000000-0000-0000-0000-0000000000d1', '$WORKSPACE_A',
    'send_money', 'out', 'success', 1200, 0, ('2026-08-2'||i||' 08:00:00+02')::timestamptz, 'test', 'James KAYIJE'
  from generate_series(1,3) i;
" >/dev/null

GTXN1="00000000-0000-0000-0000-000000000401"
GTXN2="00000000-0000-0000-0000-000000000402"
GTXN3="00000000-0000-0000-0000-000000000403"

SUGGESTED_POLICY="$(psql -d pfe_rls -t -A -c "
  insert into public.categorization_policies (workspace_id, category, subcategory, name, merchant_pattern, match_type, direction, amount_min_rwf, amount_max_rwf, time_start, time_end, confidence, priority)
  values ('$WORKSPACE_A', 'Transport', 'Moto', 'Morning commute', 'james kayije', 'exact', 'out', 1000, 1500, '06:00', '11:00', 0.60, 100)
  returning id;" | head -1)"

MATCH_COUNT="$(as_user "$USER_A" "select public.preview_policy_historical_match_count('$SUGGESTED_POLICY');")"
if [ "$MATCH_COUNT" = "3" ]; then
  pass "Phase G: preview_policy_historical_match_count finds the 3 seeded matching transactions"
else
  fail "Phase G: preview count was $MATCH_COUNT, expected 3"
fi

BULK_G1="33333333-3333-3333-3333-333333333331"
APPLIED_COUNT="$(as_user "$USER_A" "select public.apply_policy_to_historical('$SUGGESTED_POLICY', '$BULK_G1', 200);")"
SUGGESTED_STATE="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where id in ('$GTXN1','$GTXN2','$GTXN3') and category is null and suggested_category = 'Transport' and category_decision_status = 'suggested';")"
if [ "$APPLIED_COUNT" = "3" ] && [ "$SUGGESTED_STATE" = "3" ]; then
  pass "Phase G: a 60%-confidence policy applied historically only sets suggested_category, never commits category"
else
  fail "Phase G: applied_count=$APPLIED_COUNT suggested_state=$SUGGESTED_STATE (expected 3/3) - suggested tier committed a category or didn't apply"
fi

REAPPLY_COUNT="$(as_user "$USER_A" "select public.apply_policy_to_historical('$SUGGESTED_POLICY', '$BULK_G1', 200);")"
if [ "$REAPPLY_COUNT" = "0" ]; then
  pass "Phase G: re-running apply_policy_to_historical on an already-applied batch is a no-op"
else
  fail "Phase G: re-applying matched $REAPPLY_COUNT transactions again - not idempotent"
fi

as_user "$USER_A" "select public.confirm_transaction_category('$GTXN1');" >/dev/null
CONFIRMED_STATE="$(psql -d pfe_rls -t -A -c "select category||'|'||category_source||'|'||category_decision_status from public.transactions where id='$GTXN1';")"
if [ "$CONFIRMED_STATE" = "Transport|manual|confirmed" ]; then
  pass "Phase G: confirm_transaction_category promotes the suggestion and marks it confirmed"
else
  fail "Phase G: confirm_transaction_category left state '$CONFIRMED_STATE', expected 'Transport|manual|confirmed'"
fi

as_user "$USER_A" "select public.dismiss_suggested_category('$GTXN2');" >/dev/null
DISMISSED_STATE="$(psql -d pfe_rls -t -A -c "select coalesce(category,'NULL')||'|'||category_decision_status from public.transactions where id='$GTXN2';")"
if [ "$DISMISSED_STATE" = "NULL|uncategorized" ]; then
  pass "Phase G: dismiss_suggested_category clears the suggestion back to uncategorized"
else
  fail "Phase G: dismiss_suggested_category left state '$DISMISSED_STATE', expected 'NULL|uncategorized'"
fi

if as_user "$USER_A" "select public.dismiss_suggested_category('$GTXN1');" >/dev/null 2>$ARTIFACT_DIR/pfe_redismiss_stderr.log; then
  fail "Phase G: dismiss_suggested_category succeeded on an already-confirmed transaction"
else
  pass "Phase G: dismiss_suggested_category refuses to act on an already-confirmed transaction"
fi
rm -f $ARTIFACT_DIR/pfe_redismiss_stderr.log

# The revert must protect GTXN1 (confirmed by the user above) while still
# reverting GTXN3 (still exactly as the bulk apply left it) - this is the
# tier-aware protection guard, not a blanket category_source check (a
# suggested-tier row never gets category_source set at all).
REVERT_COUNT="$(as_user "$USER_A" "select public.revert_bulk_categorization('$BULK_G1');")"
GTXN1_AFTER="$(psql -d pfe_rls -t -A -c "select category from public.transactions where id='$GTXN1';")"
GTXN3_AFTER="$(psql -d pfe_rls -t -A -c "select coalesce(category,'NULL')||'|'||category_decision_status from public.transactions where id='$GTXN3';")"
if [ "$REVERT_COUNT" = "1" ] && [ "$GTXN1_AFTER" = "Transport" ] && [ "$GTXN3_AFTER" = "NULL|uncategorized" ]; then
  pass "Phase G: revert_bulk_categorization reverts only the untouched suggested-tier row, protecting the confirmed one"
else
  fail "Phase G: revert_count=$REVERT_COUNT gtxn1=$GTXN1_AFTER gtxn3=$GTXN3_AFTER - protection or revert logic is wrong"
fi

# Cross-workspace: User B cannot preview, apply, or revert against
# WORKSPACE_A's policy or bulk operation.
if as_user "$USER_B" "select public.preview_policy_historical_match_count('$SUGGESTED_POLICY');" >/dev/null 2>$ARTIFACT_DIR/pfe_g_cross_stderr.log; then
  fail "Phase G: User B could preview User A's policy - isolation breach"
else
  pass "Phase G: User B cannot preview User A's policy"
fi
rm -f $ARTIFACT_DIR/pfe_g_cross_stderr.log

if as_user "$USER_B" "select public.revert_bulk_categorization('$BULK_G1');" >/dev/null 2>$ARTIFACT_DIR/pfe_g_cross_revert_stderr.log; then
  fail "Phase G: User B could revert User A's bulk operation - isolation breach"
else
  pass "Phase G: User B cannot revert User A's bulk operation"
fi
rm -f $ARTIFACT_DIR/pfe_g_cross_revert_stderr.log

# preview_policy_historical_matches (the sample-rows RPC, distinct from
# preview_policy_historical_match_count) has no direct coverage above -
# GTXN2/GTXN3 are back to uncategorized after the revert tested above and
# still match SUGGESTED_POLICY, so this is a genuine positive check before
# re-applying (below) to also prove it excludes rows once they're no
# longer uncategorized.
PREVIEW_SAMPLE_IDS="$(as_user "$USER_A" "select string_agg(id::text, ',' order by id) from public.preview_policy_historical_matches('$SUGGESTED_POLICY', 10) where id in ('$GTXN2', '$GTXN3');")"
EXPECTED_SAMPLE_IDS="$(echo -e "$GTXN2\n$GTXN3" | sort | paste -sd, -)"
if [ "$PREVIEW_SAMPLE_IDS" = "$EXPECTED_SAMPLE_IDS" ]; then
  pass "Phase G: preview_policy_historical_matches returns the actual matching uncategorized transactions"
else
  fail "Phase G: preview_policy_historical_matches returned '$PREVIEW_SAMPLE_IDS', expected '$EXPECTED_SAMPLE_IDS'"
fi

BULK_G2="33333333-3333-3333-3333-333333333332"
as_user "$USER_A" "select public.apply_policy_to_historical('$SUGGESTED_POLICY', '$BULK_G2', 200);" >/dev/null
SAMPLE_ROW_COUNT="$(as_user "$USER_A" "select count(*) from public.preview_policy_historical_matches('$SUGGESTED_POLICY', 10);")"
if [ "$SAMPLE_ROW_COUNT" = "0" ]; then
  pass "Phase G: preview_policy_historical_matches excludes rows once they're no longer uncategorized"
else
  fail "Phase G: preview_policy_historical_matches showed $SAMPLE_ROW_COUNT already-applied rows as still eligible"
fi

if as_user "$USER_B" "select public.confirm_transaction_category('$GTXN2');" >/dev/null 2>$ARTIFACT_DIR/pfe_g_cross_confirm_stderr.log; then
  fail "Phase G: User B could confirm a category on User A's transaction - isolation breach"
else
  pass "Phase G: User B cannot confirm a category on User A's transaction"
fi
rm -f $ARTIFACT_DIR/pfe_g_cross_confirm_stderr.log

if as_user "$USER_B" "select public.dismiss_suggested_category('$GTXN2');" >/dev/null 2>$ARTIFACT_DIR/pfe_g_cross_dismiss_stderr.log; then
  fail "Phase G: User B could dismiss a suggestion on User A's transaction - isolation breach"
else
  pass "Phase G: User B cannot dismiss a suggestion on User A's transaction"
fi
rm -f $ARTIFACT_DIR/pfe_g_cross_dismiss_stderr.log

# ===========================================================================
# Phase H: learned-policy suggestions. Reuses pfe_rls (USER_A/WORKSPACE_A/
# account d1). Seeds its own transactions/corrections for a counterparty
# with 3+ manual corrections to the same category.
# ===========================================================================
echo "=== Phase H: learned-policy suggestions ==="

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (id, raw_message, processing_status)
  select ('00000000-0000-0000-0000-0000000009' || lpad(i::text,2,'0'))::uuid, 'seed-h'||i, 'processed'
  from generate_series(1,3) i;
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name)
  select
    ('00000000-0000-0000-0000-0000000010' || lpad(i::text,2,'0'))::uuid,
    ('00000000-0000-0000-0000-0000000009' || lpad(i::text,2,'0'))::uuid,
    '00000000-0000-0000-0000-0000000000d1', '$WORKSPACE_A',
    'send_money', 'out', 'success', 2000, 0, ('2026-08-2'||i||' 09:00:00+02')::timestamptz, 'test', 'Kigali Supermarket H'
  from generate_series(1,3) i;
" >/dev/null

for i in 01 02 03; do
  as_user "$USER_A" "select public.apply_manual_category_correction('00000000-0000-0000-0000-0000000010$i'::uuid, 'Food', 'Groceries');" >/dev/null
done

SUGGESTION_COUNT="$(as_user "$USER_A" "select count(*) from public.detect_learned_policy_suggestions('$WORKSPACE_A', 3) where counterparty_name = 'Kigali Supermarket H';")"
if [ "$SUGGESTION_COUNT" = "1" ]; then
  pass "Phase H: 3 manual corrections to the same counterparty/category produce a suggestion"
else
  fail "Phase H: expected 1 suggestion for the 3x-corrected counterparty, got $SUGGESTION_COUNT"
fi

SUGGESTION_KEY="$(as_user "$USER_A" "select suggestion_key from public.detect_learned_policy_suggestions('$WORKSPACE_A', 3) where counterparty_name = 'Kigali Supermarket H';")"

BELOW_THRESHOLD_COUNT="$(as_user "$USER_A" "select count(*) from public.detect_learned_policy_suggestions('$WORKSPACE_A', 4) where counterparty_name = 'Kigali Supermarket H';")"
if [ "$BELOW_THRESHOLD_COUNT" = "0" ]; then
  pass "Phase H: raising the occurrence threshold above the actual count excludes the suggestion"
else
  fail "Phase H: a suggestion with only 3 occurrences matched a minimum-occurrence threshold of 4"
fi

as_user "$USER_A" "insert into public.learned_policy_suggestion_decisions (workspace_id, suggestion_key, status, decided_by) values ('$WORKSPACE_A', '$SUGGESTION_KEY', 'dismissed', '$USER_A');" >/dev/null
AFTER_DISMISS_COUNT="$(as_user "$USER_A" "select count(*) from public.detect_learned_policy_suggestions('$WORKSPACE_A', 3) where counterparty_name = 'Kigali Supermarket H';")"
if [ "$AFTER_DISMISS_COUNT" = "0" ]; then
  pass "Phase H: a dismissed suggestion never resurfaces"
else
  fail "Phase H: a dismissed suggestion still appeared - dismissal exclusion is broken"
fi

if as_user "$USER_A" "insert into public.learned_policy_suggestion_decisions (workspace_id, suggestion_key, status, decided_by) values ('$WORKSPACE_A', '$SUGGESTION_KEY', 'accepted', '$USER_A');" >/dev/null 2>$ARTIFACT_DIR/pfe_h_dup_decision_stderr.log; then
  fail "Phase H: the same suggestion could be decided twice (unique constraint not enforced)"
else
  pass "Phase H: a suggestion can only be decided once per workspace (unique constraint enforced)"
fi
rm -f $ARTIFACT_DIR/pfe_h_dup_decision_stderr.log

# An active policy already covering the counterparty+category excludes it
# even without an explicit dismissal - proven on a second, undismissed
# counterparty so this test is independent of the dismissal above.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (id, raw_message, processing_status)
  select ('00000000-0000-0000-0000-0000000011' || lpad(i::text,2,'0'))::uuid, 'seed-h2-'||i, 'processed'
  from generate_series(1,3) i;
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name)
  select
    ('00000000-0000-0000-0000-0000000012' || lpad(i::text,2,'0'))::uuid,
    ('00000000-0000-0000-0000-0000000011' || lpad(i::text,2,'0'))::uuid,
    '00000000-0000-0000-0000-0000000000d1', '$WORKSPACE_A',
    'send_money', 'out', 'success', 500, 0, ('2026-08-2'||i||' 10:00:00+02')::timestamptz, 'test', 'Chez Robert H'
  from generate_series(1,3) i;
" >/dev/null
for i in 01 02 03; do
  as_user "$USER_A" "select public.apply_manual_category_correction('00000000-0000-0000-0000-0000000012$i'::uuid, 'Food', 'Restaurant');" >/dev/null
done
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.categorization_policies (workspace_id, category, subcategory, merchant_pattern, match_type, is_active, confidence)
  values ('$WORKSPACE_A', 'Food', 'Restaurant', 'Chez Robert H', 'exact', true, 1.0);
" >/dev/null
ALREADY_COVERED_COUNT="$(as_user "$USER_A" "select count(*) from public.detect_learned_policy_suggestions('$WORKSPACE_A', 3) where counterparty_name = 'Chez Robert H';")"
if [ "$ALREADY_COVERED_COUNT" = "0" ]; then
  pass "Phase H: a counterparty/category already covered by an active policy is excluded from suggestions"
else
  fail "Phase H: a suggestion appeared even though an active policy already covers that counterparty/category"
fi

# Cross-workspace: User B cannot call detect_learned_policy_suggestions
# against WORKSPACE_A, and cannot see or insert decisions there either.
if as_user "$USER_B" "select public.detect_learned_policy_suggestions('$WORKSPACE_A', 3);" >/dev/null 2>$ARTIFACT_DIR/pfe_h_cross_stderr.log; then
  fail "Phase H: User B could call detect_learned_policy_suggestions against User A's workspace - isolation breach"
else
  pass "Phase H: User B cannot call detect_learned_policy_suggestions against User A's workspace"
fi
rm -f $ARTIFACT_DIR/pfe_h_cross_stderr.log

B_SEES_DECISIONS="$(as_user "$USER_B" "select count(*) from public.learned_policy_suggestion_decisions where workspace_id = '$WORKSPACE_A';")"
if [ "$B_SEES_DECISIONS" = "0" ]; then
  pass "Phase H: User B cannot see User A's learned_policy_suggestion_decisions rows"
else
  fail "Phase H: User B could read $B_SEES_DECISIONS of User A's learned_policy_suggestion_decisions rows - isolation breach"
fi

# ===========================================================================
# Phase J: report_preferences / report_runs / report_deliveries RLS.
# Reuses pfe_rls's existing USER_A/WORKSPACE_A/USER_B/WORKSPACE_B/as_user
# from the block above.
# ===========================================================================
echo "=== Phase J: reporting RLS ==="

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.report_preferences (id, workspace_id, user_id, delivery_email, email_enabled, daily_report_enabled)
  values ('00000000-0000-0000-0000-0000000000e1', '$WORKSPACE_B', '$USER_B', 'b@example.com', true, true);
  insert into public.report_runs (id, workspace_id, user_id, period_start, period_end, timezone, scheduled_for, status, report_payload)
  values ('00000000-0000-0000-0000-0000000000e2', '$WORKSPACE_B', '$USER_B', '2026-08-24T00:00:00+02', '2026-08-25T00:00:00+02', 'Africa/Kigali', '2026-08-25T00:05:00+02', 'generated', '{\"closing_balance_minor\": 100000}'::jsonb);
  insert into public.report_deliveries (id, report_run_id, user_id, destination, status)
  values ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e2', '$USER_B', 'b@example.com', 'pending');
" >/dev/null

# A cannot read B's report preferences, report run, or delivery row.
READ_OTHER_PREFS="$(as_user "$USER_A" "select count(*) from public.report_preferences where id = '00000000-0000-0000-0000-0000000000e1';")"
READ_OTHER_RUN="$(as_user "$USER_A" "select count(*) from public.report_runs where id = '00000000-0000-0000-0000-0000000000e2';")"
READ_OTHER_DELIVERY="$(as_user "$USER_A" "select count(*) from public.report_deliveries where id = '00000000-0000-0000-0000-0000000000e3';")"
if [ "$READ_OTHER_PREFS" = "0" ] && [ "$READ_OTHER_RUN" = "0" ] && [ "$READ_OTHER_DELIVERY" = "0" ]; then
  pass "Phase J RLS: User A cannot read User B's report preferences, report run, or delivery"
else
  fail "Phase J RLS: User A read User B's reporting data (prefs=$READ_OTHER_PREFS run=$READ_OTHER_RUN delivery=$READ_OTHER_DELIVERY) - isolation breach"
fi

# A cannot update B's report preferences (destination hijack attempt).
as_user "$USER_A" "update public.report_preferences set delivery_email = 'attacker@example.com' where id = '00000000-0000-0000-0000-0000000000e1';" >/dev/null
PREFS_EMAIL_UNCHANGED="$(psql -d pfe_rls -t -A -c "select count(*) from public.report_preferences where id = '00000000-0000-0000-0000-0000000000e1' and delivery_email = 'b@example.com';")"
if [ "$PREFS_EMAIL_UNCHANGED" = "1" ]; then
  pass "Phase J RLS: User A cannot update User B's report delivery email"
else
  fail "Phase J RLS: User A's update against User B's report_preferences was not blocked - isolation breach"
fi

# A cannot trigger/insert a delivery against B's report run.
if as_user "$USER_A" "insert into public.report_deliveries (report_run_id, user_id, destination) values ('00000000-0000-0000-0000-0000000000e2', '$USER_A', 'a@example.com');" >/dev/null 2>$ARTIFACT_DIR/pfe_rls_j_stderr.log; then
  fail "Phase J RLS: User A was able to insert a delivery attempt against User B's report run - isolation breach"
else
  pass "Phase J RLS: User A cannot insert a delivery attempt against User B's report run (no authenticated write policy)"
fi
rm -f $ARTIFACT_DIR/pfe_rls_j_stderr.log

# A CAN manage their own report_preferences and read their own report_runs
# (positive control).
as_user "$USER_A" "insert into public.report_preferences (workspace_id, user_id, delivery_email, email_enabled, daily_report_enabled) values ('$WORKSPACE_A', '$USER_A', 'a@example.com', true, true);" >/dev/null
OWN_PREFS_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.report_preferences where workspace_id = '$WORKSPACE_A' and user_id = '$USER_A' and delivery_email = 'a@example.com';")"
if [ "$OWN_PREFS_COUNT" = "1" ]; then
  pass "Phase J RLS: User A can create and read their own report preferences (positive control)"
else
  fail "Phase J RLS: User A could not create their own report preferences - policies are over-blocking"
fi

# Per-user alert thresholds (20261128000000_report_alert_thresholds.sql):
# the row just created (no threshold columns supplied) must carry the
# system defaults verbatim, so existing behavior is unchanged for anyone
# who never touches them. These must match DEFAULT_ALERT_THRESHOLDS in
# web/lib/report-math.ts.
THRESHOLD_DEFAULTS="$(psql -d pfe_rls -t -A -c "select alert_large_transaction_rwf||','||alert_high_daily_spend_rwf||','||alert_elevated_fees_rwf||','||alert_low_balance_rwf||','||alert_sustained_negative_cashflow_days||','||alert_uncategorized_percent from public.report_preferences where workspace_id = '$WORKSPACE_A' and user_id = '$USER_A';")"
if [ "$THRESHOLD_DEFAULTS" = "100000,200000,5000,10000,3,50" ]; then
  pass "Phase J: a fresh report_preferences row gets the documented alert-threshold defaults"
else
  fail "Phase J: report_preferences alert-threshold defaults drifted ($THRESHOLD_DEFAULTS) - must match DEFAULT_ALERT_THRESHOLDS"
fi

# The owner can retune their own thresholds, and null low-balance (disable
# the check) is allowed.
as_user "$USER_A" "update public.report_preferences set alert_large_transaction_rwf = 250000, alert_low_balance_rwf = null where workspace_id = '$WORKSPACE_A' and user_id = '$USER_A';" >/dev/null
THRESHOLD_UPDATED="$(psql -d pfe_rls -t -A -c "select alert_large_transaction_rwf||','||coalesce(alert_low_balance_rwf::text,'null') from public.report_preferences where workspace_id = '$WORKSPACE_A' and user_id = '$USER_A';")"
if [ "$THRESHOLD_UPDATED" = "250000,null" ]; then
  pass "Phase J: the owner can retune alert thresholds and disable the low-balance check (null)"
else
  fail "Phase J: alert-threshold owner update did not apply ($THRESHOLD_UPDATED)"
fi

# The CHECK constraint rejects out-of-range values.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  update public.report_preferences set alert_uncategorized_percent = 150 where workspace_id = '$WORKSPACE_A' and user_id = '$USER_A';
" >/dev/null 2>$ARTIFACT_DIR/pfe_rls_j_threshold_stderr.log; then
  fail "Phase J: report_preferences accepted alert_uncategorized_percent = 150 - CHECK constraint missing/broken"
else
  pass "Phase J: report_preferences CHECK rejects an out-of-range alert threshold"
fi
rm -f $ARTIFACT_DIR/pfe_rls_j_threshold_stderr.log

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.report_runs (id, workspace_id, user_id, period_start, period_end, timezone, scheduled_for, status, report_payload)
  values ('00000000-0000-0000-0000-0000000000e4', '$WORKSPACE_A', '$USER_A', '2026-08-24T00:00:00+02', '2026-08-25T00:00:00+02', 'Africa/Kigali', '2026-08-25T00:05:00+02', 'generated', '{\"closing_balance_minor\": 50000}'::jsonb);
" >/dev/null
OWN_RUN_READABLE="$(as_user "$USER_A" "select count(*) from public.report_runs where id = '00000000-0000-0000-0000-0000000000e4';")"
if [ "$OWN_RUN_READABLE" = "1" ]; then
  pass "Phase J RLS: User A can read their own report run (positive control)"
else
  fail "Phase J RLS: User A could not read their own report run - policies are over-blocking"
fi

# Idempotency: a second insert for the identical (workspace, user, type,
# period_start) is rejected by the unique constraint, not silently
# duplicated - this is what the generation job's ON CONFLICT DO NOTHING
# relies on.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.report_runs (workspace_id, user_id, period_start, period_end, timezone, scheduled_for, status)
  values ('$WORKSPACE_A', '$USER_A', '2026-08-24T00:00:00+02', '2026-08-25T00:00:00+02', 'Africa/Kigali', '2026-08-25T00:05:00+02', 'scheduled');
" >/dev/null 2>$ARTIFACT_DIR/pfe_rls_j_dup_stderr.log; then
  fail "Phase J RLS: a second report_runs row for the same (workspace, user, type, period_start) was accepted - idempotency constraint missing/broken"
else
  pass "Phase J RLS: a duplicate report_runs insert for the same recipient/period is rejected (idempotency constraint enforced)"
fi
rm -f $ARTIFACT_DIR/pfe_rls_j_dup_stderr.log

# service_role remains completely unaffected by every policy above.
SERVICE_ROLE_SEES_BOTH_RUNS="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.report_runs where id in ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e4');" | tail -1)"
if [ "$SERVICE_ROLE_SEES_BOTH_RUNS" = "2" ]; then
  pass "Phase J RLS: service_role can read both users' report_runs, unaffected by RLS"
else
  fail "Phase J RLS: service_role could not see both report_runs rows ($SERVICE_ROLE_SEES_BOTH_RUNS of 2) - service_role should bypass RLS entirely"
fi

# ===========================================================================
# Phase K: report_artifacts grants NOTHING to authenticated/anon at all
# (unlike report_preferences/report_runs/report_deliveries, which at
# least grant select) - the PDF route is the only path to this table's
# data, and it always uses service_role. Prove authenticated genuinely
# cannot read or write it, even its own report's row.
# ===========================================================================
echo "=== Phase K: report_artifacts has zero authenticated/anon access ==="

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.report_artifacts (id, report_run_id, storage_path, byte_size)
  values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e4', 'reports/e4.pdf', 12345);
" >/dev/null

# Direct `if as_user ...; then` (not a command-substitution assignment) is
# deliberate here: authenticated has no SELECT grant on report_artifacts
# at all, so this query fails outright (permission denied), not merely
# an RLS-filtered empty result - a command-substitution assignment would
# trip `set -e` on that failure before this script could even check it.
if as_user "$USER_A" "select count(*) from public.report_artifacts where id = '00000000-0000-0000-0000-0000000000f1';" >/dev/null 2>$ARTIFACT_DIR/pfe_rls_k_read_stderr.log; then
  fail "Phase K RLS: authenticated was able to query report_artifacts - should have no grant at all"
else
  pass "Phase K RLS: authenticated cannot query report_artifacts, even for their own report (no grant at all)"
fi
rm -f $ARTIFACT_DIR/pfe_rls_k_read_stderr.log

if as_user "$USER_A" "insert into public.report_artifacts (report_run_id, storage_path, byte_size) values ('00000000-0000-0000-0000-0000000000e4', 'reports/forged.pdf', 1);" >/dev/null 2>$ARTIFACT_DIR/pfe_rls_k_stderr.log; then
  fail "Phase K RLS: authenticated was able to insert into report_artifacts - isolation breach"
else
  pass "Phase K RLS: authenticated cannot insert into report_artifacts (no grant at all)"
fi
rm -f $ARTIFACT_DIR/pfe_rls_k_stderr.log

SERVICE_ROLE_SEES_ARTIFACT="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.report_artifacts where id = '00000000-0000-0000-0000-0000000000f1';" | tail -1)"
if [ "$SERVICE_ROLE_SEES_ARTIFACT" = "1" ]; then
  pass "Phase K RLS: service_role can read report_artifacts, unaffected by RLS"
else
  fail "Phase K RLS: service_role could not see the report_artifacts row - service_role should bypass RLS entirely"
fi

# ===========================================================================
# Financial Statements (20261210000000): the generated snapshot must be
# readable by a workspace member, invisible to other tenants, and
# UN-WRITABLE from the client (no authenticated INSERT/UPDATE - the
# service role writes it after lib/statement-generation.ts verifies
# membership). statement_artifacts has zero authenticated access, like
# report_artifacts. Reuses pfe_rls (USER_A/WORKSPACE_A, USER_B/WORKSPACE_B).
# ===========================================================================
echo "=== Financial Statements: snapshot immutability + tenant isolation ==="

STMT_SV_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('stmt-viewer@example.com') returning id;" | head -1)"

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  -- A statement in each workspace, plus a child row and an artifact for A's.
  insert into public.statements
    (id, statement_id, workspace_id, created_by, period_start, period_end, timezone, total_credit_minor, transaction_count)
  values
    ('00000000-0000-0000-0000-0000000000fb', 'OL-ST-20260907-AAAAAA', '$WORKSPACE_A', '$USER_A', '2026-08-01T00:00:00Z', '2026-09-01T00:00:00Z', 'Africa/Kigali', 10000, 1),
    ('00000000-0000-0000-0000-0000000000fc', 'OL-ST-20260907-BBBBBB', '$WORKSPACE_B', '$USER_B', '2026-08-01T00:00:00Z', '2026-09-01T00:00:00Z', 'Africa/Kigali', 500, 1),
    ('00000000-0000-0000-0000-0000000000fd', 'OL-ST-20260907-CCCCCC', '$WORKSPACE_A', '$USER_A', '2026-08-01T00:00:00Z', '2026-09-01T00:00:00Z', 'Africa/Kigali', 0, 1);
  insert into public.statement_transactions
    (id, statement_id, transaction_id, occurred_at, direction, sort_index)
  values
    ('00000000-0000-0000-0000-00000000fb01', '00000000-0000-0000-0000-0000000000fb', '00000000-0000-0000-0000-0000000000d3', now(), 'out', 0),
    ('00000000-0000-0000-0000-00000000fd01', '00000000-0000-0000-0000-0000000000fd', '00000000-0000-0000-0000-0000000000d3', now(), 'out', 0);
  insert into public.statement_artifacts (id, statement_id, storage_path, byte_size, checksum)
  values ('00000000-0000-0000-0000-0000000000fe', '00000000-0000-0000-0000-0000000000fb', 'statements/fb.pdf', 2048, 'deadbeef');
  -- Give STMT_SV_USER a viewer seat in WORKSPACE_A.
  insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at)
  values ('$WORKSPACE_A', '$STMT_SV_USER', 'viewer', 'active', now());
" >/dev/null

# Member reads own workspace's statement + child; cannot see the other tenant's.
STMT_OWN="$(as_user "$USER_A" "select count(*) from public.statements where id = '00000000-0000-0000-0000-0000000000fb';")"
STMT_OTHER="$(as_user "$USER_A" "select count(*) from public.statements where id = '00000000-0000-0000-0000-0000000000fc';")"
STMT_TXN_OWN="$(as_user "$USER_A" "select count(*) from public.statement_transactions where statement_id = '00000000-0000-0000-0000-0000000000fb';")"
STMT_TXN_OTHER="$(as_user "$USER_A" "select count(*) from public.statement_transactions where statement_id = '00000000-0000-0000-0000-0000000000fc';")"
if [ "$STMT_OWN" = "1" ] && [ "$STMT_OTHER" = "0" ] && [ "$STMT_TXN_OWN" = "1" ] && [ "$STMT_TXN_OTHER" = "0" ]; then
  pass "Statements RLS: a member reads their workspace's statement + rows, never another tenant's"
else
  fail "Statements RLS: cross-tenant read (own=$STMT_OWN other=$STMT_OTHER txn_own=$STMT_TXN_OWN txn_other=$STMT_TXN_OTHER)"
fi

# No authenticated INSERT on statements (deny-by-default: the snapshot is service-role-written).
if as_user "$USER_A" "insert into public.statements (statement_id, workspace_id, created_by, period_start, period_end, timezone) values ('OL-ST-20260907-DDDDDD', '$WORKSPACE_A', '$USER_A', '2026-08-01T00:00:00Z', '2026-09-01T00:00:00Z', 'Africa/Kigali');" >/dev/null 2>$ARTIFACT_DIR/pfe_stmt_insert.log; then
  fail "Statements RLS: authenticated forged a statements row - snapshot is not immutable"
else
  pass "Statements RLS: authenticated cannot INSERT a statements row (no grant/policy)"
fi
rm -f $ARTIFACT_DIR/pfe_stmt_insert.log

# No authenticated UPDATE on statements (a finalized statement never changes).
as_user "$USER_A" "update public.statements set total_credit_minor = 999999 where id = '00000000-0000-0000-0000-0000000000fb';" >/dev/null 2>&1 || true
STMT_UNCHANGED="$(psql -d pfe_rls -t -A -c "select count(*) from public.statements where id = '00000000-0000-0000-0000-0000000000fb' and total_credit_minor = 10000;")"
if [ "$STMT_UNCHANGED" = "1" ]; then
  pass "Statements RLS: authenticated cannot UPDATE a statements row"
else
  fail "Statements RLS: a client UPDATE against a statements row was not blocked"
fi

# The async worker flips a status='generating' stub to 'ready' - service
# role only. (authenticated UPDATE is denied above; this is the positive
# control that the worker's write path itself is not blocked.)
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.statements
    (id, statement_id, workspace_id, created_by, period_start, period_end, timezone, status)
  values
    ('00000000-0000-0000-0000-0000000000f9', 'OL-ST-20260907-GGGGGG', '$WORKSPACE_A', '$USER_A', '2026-08-01T00:00:00Z', '2026-09-01T00:00:00Z', 'Africa/Kigali', 'generating');
  update public.statements set status = 'ready', total_credit_minor = 42, generated_at = now()
    where id = '00000000-0000-0000-0000-0000000000f9' and status = 'generating';
" >/dev/null
STMT_JOB_READY="$(psql -d pfe_rls -t -A -c "select count(*) from public.statements where id = '00000000-0000-0000-0000-0000000000f9' and status = 'ready' and total_credit_minor = 42;")"
if [ "$STMT_JOB_READY" = "1" ]; then
  pass "Statements: the statement-jobs worker (service role) flips a 'generating' stub to 'ready'"
else
  fail "Statements: service_role could not finalize a 'generating' statement"
fi
psql -d pfe_rls -c "set role service_role; delete from public.statements where id = '00000000-0000-0000-0000-0000000000f9';" >/dev/null

# No authenticated INSERT on statement_transactions (frozen snapshot rows).
if as_user "$USER_A" "insert into public.statement_transactions (statement_id, occurred_at, direction, sort_index) values ('00000000-0000-0000-0000-0000000000fb', now(), 'out', 99);" >/dev/null 2>$ARTIFACT_DIR/pfe_stmt_child_insert.log; then
  fail "Statements RLS: authenticated inserted a statement_transactions row - snapshot is forgeable"
else
  pass "Statements RLS: authenticated cannot INSERT a statement_transactions row"
fi
rm -f $ARTIFACT_DIR/pfe_stmt_child_insert.log

# statement_artifacts: zero authenticated access, exactly like report_artifacts.
if as_user "$USER_A" "select count(*) from public.statement_artifacts where id = '00000000-0000-0000-0000-0000000000fe';" >/dev/null 2>$ARTIFACT_DIR/pfe_stmt_art_read.log; then
  fail "Statements RLS: authenticated could query statement_artifacts - should have no grant at all"
else
  pass "Statements RLS: authenticated cannot query statement_artifacts (no grant at all)"
fi
rm -f $ARTIFACT_DIR/pfe_stmt_art_read.log

# statement_artifacts.format accepts pdf + csv, rejects anything else.
if psql -d pfe_rls -c "set role service_role; insert into public.statement_artifacts (statement_id, format, storage_path, byte_size, checksum) values ('00000000-0000-0000-0000-0000000000fb', 'csv', 'statements/fb.csv', 64, 'c0ffee');" >/dev/null 2>$ARTIFACT_DIR/pfe_stmt_csv.log; then
  pass "Statements: statement_artifacts accepts a csv artifact alongside pdf"
else
  fail "Statements: statement_artifacts rejected a valid csv artifact"
fi
rm -f $ARTIFACT_DIR/pfe_stmt_csv.log
if psql -d pfe_rls -c "set role service_role; insert into public.statement_artifacts (statement_id, format, storage_path, byte_size, checksum) values ('00000000-0000-0000-0000-0000000000fb', 'docx', 'x', 1, 'x');" >/dev/null 2>$ARTIFACT_DIR/pfe_stmt_fmt.log; then
  fail "Statements: statement_artifacts.format CHECK accepted an unknown format"
else
  pass "Statements: statement_artifacts.format CHECK rejects an unknown format"
fi
rm -f $ARTIFACT_DIR/pfe_stmt_fmt.log

# A viewer sees statements (select policy is any member) but cannot delete one.
SV_SEES="$(as_user "$STMT_SV_USER" "select count(*) from public.statements where id = '00000000-0000-0000-0000-0000000000fd';")"
as_user "$STMT_SV_USER" "delete from public.statements where id = '00000000-0000-0000-0000-0000000000fd';" >/dev/null 2>&1 || true
SV_DELETE_BLOCKED="$(psql -d pfe_rls -t -A -c "select count(*) from public.statements where id = '00000000-0000-0000-0000-0000000000fd';")"
if [ "$SV_SEES" = "1" ] && [ "$SV_DELETE_BLOCKED" = "1" ]; then
  pass "Statements RLS: a viewer can read a statement but cannot delete one (delete needs 'member')"
else
  fail "Statements RLS: viewer delete gate wrong (sees=$SV_SEES still_there=$SV_DELETE_BLOCKED)"
fi

# Another tenant cannot delete this workspace's statement.
as_user "$USER_B" "delete from public.statements where id = '00000000-0000-0000-0000-0000000000fd';" >/dev/null 2>&1 || true
CROSS_DELETE_BLOCKED="$(psql -d pfe_rls -t -A -c "select count(*) from public.statements where id = '00000000-0000-0000-0000-0000000000fd';")"
if [ "$CROSS_DELETE_BLOCKED" = "1" ]; then
  pass "Statements RLS: another tenant cannot delete this workspace's statement"
else
  fail "Statements RLS: cross-tenant delete of a statement was not blocked"
fi

# A member CAN delete their own workspace's statement; the child rows cascade.
as_user "$USER_A" "delete from public.statements where id = '00000000-0000-0000-0000-0000000000fd';" >/dev/null
STMT_GONE="$(psql -d pfe_rls -t -A -c "select count(*) from public.statements where id = '00000000-0000-0000-0000-0000000000fd';")"
CHILD_GONE="$(psql -d pfe_rls -t -A -c "select count(*) from public.statement_transactions where id = '00000000-0000-0000-0000-00000000fd01';")"
if [ "$STMT_GONE" = "0" ] && [ "$CHILD_GONE" = "0" ]; then
  pass "Statements RLS: a member deletes their own statement and statement_transactions cascade"
else
  fail "Statements RLS: member delete/cascade failed (statement=$STMT_GONE child=$CHILD_GONE)"
fi

# statement_id CHECK rejects a malformed id (service role, so RLS is not the gate here).
if psql -d pfe_rls -c "set role service_role; insert into public.statements (statement_id, workspace_id, created_by, period_start, period_end, timezone) values ('not-a-valid-id', '$WORKSPACE_A', '$USER_A', '2026-08-01T00:00:00Z', '2026-09-01T00:00:00Z', 'Africa/Kigali');" >/dev/null 2>$ARTIFACT_DIR/pfe_stmt_idcheck.log; then
  fail "Statements: the statement_id format CHECK accepted a malformed id"
else
  pass "Statements: the statement_id format CHECK rejects a malformed id"
fi
rm -f $ARTIFACT_DIR/pfe_stmt_idcheck.log

# UNIQUE (workspace_id, client_token) enforces idempotency.
if psql -d pfe_rls -c "
  set role service_role;
  insert into public.statements (statement_id, workspace_id, created_by, period_start, period_end, timezone, client_token)
  values ('OL-ST-20260907-EEEEEE', '$WORKSPACE_A', '$USER_A', '2026-08-01T00:00:00Z', '2026-09-01T00:00:00Z', 'Africa/Kigali', '11111111-1111-1111-1111-111111111111');
  insert into public.statements (statement_id, workspace_id, created_by, period_start, period_end, timezone, client_token)
  values ('OL-ST-20260907-FFFFFF', '$WORKSPACE_A', '$USER_A', '2026-08-01T00:00:00Z', '2026-09-01T00:00:00Z', 'Africa/Kigali', '11111111-1111-1111-1111-111111111111');
" >/dev/null 2>$ARTIFACT_DIR/pfe_stmt_token.log; then
  fail "Statements: a second row reused an idempotency token (workspace_id, client_token) not unique"
else
  pass "Statements: UNIQUE (workspace_id, client_token) blocks a duplicate idempotency token"
fi
rm -f $ARTIFACT_DIR/pfe_stmt_token.log

# --- Statement verification token (20261214000000) -------------------
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  update public.statements set verification_token = 'ABCDEFGH1234567890ABCDEFGH123456' where id = '00000000-0000-0000-0000-0000000000fb';
" >/dev/null
VERIFY_LOOKUP="$(psql -d pfe_rls -t -A -c "set role service_role; select statement_id from public.statements where verification_token = 'ABCDEFGH1234567890ABCDEFGH123456';" | tail -1)"
if [ "$VERIFY_LOOKUP" = "OL-ST-20260907-AAAAAA" ]; then
  pass "Verification: a token resolves to its statement (service role read)"
else
  fail "Verification: token lookup wrong (got '$VERIFY_LOOKUP')"
fi
if psql -d pfe_rls -c "set role service_role; update public.statements set verification_token = 'ABCDEFGH1234567890ABCDEFGH123456' where id = '00000000-0000-0000-0000-0000000000fc';" >/dev/null 2>$ARTIFACT_DIR/pfe_verify_dup.log; then
  fail "Verification: the unique index allowed a duplicate token"
else
  pass "Verification: statements_verification_token_key blocks a duplicate token"
fi
rm -f $ARTIFACT_DIR/pfe_verify_dup.log
# authenticated still cannot read another tenant's statement even with a token.
VERIFY_XTENANT="$(as_user "$USER_B" "select count(*) from public.statements where verification_token = 'ABCDEFGH1234567890ABCDEFGH123456';")"
if [ "$VERIFY_XTENANT" = "0" ]; then
  pass "Verification: RLS still hides the row from another tenant (token is not a bypass)"
else
  fail "Verification: another tenant read a statement by token - RLS bypass"
fi
psql -d pfe_rls -c "set role service_role; update public.statements set verification_token = null where id = '00000000-0000-0000-0000-0000000000fb';" >/dev/null

# service_role is unaffected by all of the above.
STMT_SVC="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.statements where id in ('00000000-0000-0000-0000-0000000000fb', '00000000-0000-0000-0000-0000000000fc');" | tail -1)"
if [ "$STMT_SVC" = "2" ]; then
  pass "Statements RLS: service_role sees every workspace's statements, unaffected by RLS"
else
  fail "Statements RLS: service_role could not see both statements (got $STMT_SVC)"
fi

# --- Financial Packs (20261212000000) --------------------------------
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.statement_packs (id, pack_id, workspace_id, created_by, statement_ids, item_count, status)
  values
    ('00000000-0000-0000-0000-0000000000f7', 'OL-PK-20260907-AAAAAA', '$WORKSPACE_A', '$USER_A', array['00000000-0000-0000-0000-0000000000fb']::uuid[], 1, 'ready'),
    ('00000000-0000-0000-0000-0000000000f6', 'OL-PK-20260907-BBBBBB', '$WORKSPACE_B', '$USER_B', array['00000000-0000-0000-0000-0000000000fc']::uuid[], 1, 'ready');
" >/dev/null
PACK_OWN="$(as_user "$USER_A" "select count(*) from public.statement_packs where id = '00000000-0000-0000-0000-0000000000f7';")"
PACK_OTHER="$(as_user "$USER_A" "select count(*) from public.statement_packs where id = '00000000-0000-0000-0000-0000000000f6';")"
if [ "$PACK_OWN" = "1" ] && [ "$PACK_OTHER" = "0" ]; then
  pass "Packs RLS: a member sees their workspace's pack, never another tenant's"
else
  fail "Packs RLS: cross-tenant read (own=$PACK_OWN other=$PACK_OTHER)"
fi
if as_user "$USER_A" "insert into public.statement_packs (pack_id, workspace_id, created_by, statement_ids) values ('OL-PK-20260907-CCCCCC', '$WORKSPACE_A', '$USER_A', array['00000000-0000-0000-0000-0000000000fb']::uuid[]);" >/dev/null 2>$ARTIFACT_DIR/pfe_pack_ins.log; then
  fail "Packs RLS: authenticated forged a statement_packs row"
else
  pass "Packs RLS: authenticated cannot INSERT a statement_packs row"
fi
rm -f $ARTIFACT_DIR/pfe_pack_ins.log
as_user "$USER_B" "delete from public.statement_packs where id = '00000000-0000-0000-0000-0000000000f7';" >/dev/null 2>&1 || true
PACK_CROSS_DEL="$(psql -d pfe_rls -t -A -c "select count(*) from public.statement_packs where id = '00000000-0000-0000-0000-0000000000f7';")"
as_user "$USER_A" "delete from public.statement_packs where id = '00000000-0000-0000-0000-0000000000f7';" >/dev/null
PACK_OWN_DEL="$(psql -d pfe_rls -t -A -c "select count(*) from public.statement_packs where id = '00000000-0000-0000-0000-0000000000f7';")"
if [ "$PACK_CROSS_DEL" = "1" ] && [ "$PACK_OWN_DEL" = "0" ]; then
  pass "Packs RLS: another tenant cannot delete a pack; a member deletes their own"
else
  fail "Packs RLS: delete gate wrong (cross=$PACK_CROSS_DEL own_after=$PACK_OWN_DEL)"
fi
if psql -d pfe_rls -c "set role service_role; insert into public.statement_packs (pack_id, workspace_id, created_by, statement_ids) values ('not-a-pack-id', '$WORKSPACE_A', '$USER_A', array['00000000-0000-0000-0000-0000000000fb']::uuid[]);" >/dev/null 2>$ARTIFACT_DIR/pfe_pack_fmt.log; then
  fail "Packs: the pack_id format CHECK accepted a malformed id"
else
  pass "Packs: the pack_id format CHECK rejects a malformed id"
fi
rm -f $ARTIFACT_DIR/pfe_pack_fmt.log

# --- Scheduled statements (20261213000000) ---------------------------
SCHED_A="$(as_user "$USER_A" "insert into public.statement_schedules (workspace_id, created_by, timezone, next_run_at, cadence, day_of_week) values ('$WORKSPACE_A', '$USER_A', 'Africa/Kigali', now() + interval '1 day', 'weekly', 1) returning id;")"
if [ -n "$SCHED_A" ]; then
  pass "Schedules: a member creates a weekly schedule in their own workspace (20261215000000 cadence)"
else
  fail "Schedules: member could not create a schedule"
fi
if psql -d pfe_rls -c "set role service_role; insert into public.statement_schedules (workspace_id, created_by, timezone, next_run_at, cadence) values ('$WORKSPACE_A', '$USER_A', 'UTC', now(), 'fortnightly');" >/dev/null 2>$ARTIFACT_DIR/pfe_sched_cad.log; then
  fail "Schedules: the cadence CHECK accepted an unknown value"
else
  pass "Schedules: the cadence CHECK rejects an unknown value"
fi
rm -f $ARTIFACT_DIR/pfe_sched_cad.log
# created_by must be the caller; another workspace is off-limits.
if as_user "$USER_A" "insert into public.statement_schedules (workspace_id, created_by, timezone, next_run_at) values ('$WORKSPACE_B', '$USER_A', 'UTC', now());" >/dev/null 2>$ARTIFACT_DIR/pfe_sched_x.log; then
  fail "Schedules: a member created a schedule in another tenant's workspace"
else
  pass "Schedules: the insert policy blocks another tenant's workspace"
fi
rm -f $ARTIFACT_DIR/pfe_sched_x.log
SCHED_B_SEES="$(as_user "$USER_B" "select count(*) from public.statement_schedules where id = '$SCHED_A';")"
as_user "$USER_B" "delete from public.statement_schedules where id = '$SCHED_A';" >/dev/null 2>&1 || true
SCHED_STILL="$(psql -d pfe_rls -t -A -c "select count(*) from public.statement_schedules where id = '$SCHED_A';")"
if [ "$SCHED_B_SEES" = "0" ] && [ "$SCHED_STILL" = "1" ]; then
  pass "Schedules RLS: another tenant cannot see or delete a schedule"
else
  fail "Schedules RLS: cross-tenant leak (sees=$SCHED_B_SEES still=$SCHED_STILL)"
fi
as_user "$USER_A" "delete from public.statement_schedules where id = '$SCHED_A';" >/dev/null

# --- Transaction tags (20261217000000) -----------------------------------
# USER_A tags their own workspace's transaction ...d3 (created above).
TAG_A="$(as_user "$USER_A" "insert into public.transaction_tags (transaction_id, workspace_id, tag, created_by) values ('00000000-0000-0000-0000-0000000000d3', '$WORKSPACE_A', 'reimbursable', '$USER_A') returning id;")"
if [ -n "$TAG_A" ]; then
  pass "Tags: a member tags their own workspace's transaction"
else
  fail "Tags: member could not tag their own transaction"
fi
# The char_length CHECK rejects an over-long label.
if psql -d pfe_rls -c "set role service_role; insert into public.transaction_tags (transaction_id, workspace_id, tag) values ('00000000-0000-0000-0000-0000000000d3', '$WORKSPACE_A', repeat('x', 41));" >/dev/null 2>$ARTIFACT_DIR/pfe_tag_len.log; then
  fail "Tags: the tag length CHECK accepted a 41-char label"
else
  pass "Tags: the tag length CHECK rejects an over-long label"
fi
rm -f $ARTIFACT_DIR/pfe_tag_len.log
# The insert policy blocks tagging a transaction in another tenant's workspace.
if as_user "$USER_A" "insert into public.transaction_tags (transaction_id, workspace_id, tag, created_by) values ('00000000-0000-0000-0000-0000000000c3', '$WORKSPACE_B', 'x', '$USER_A');" >/dev/null 2>$ARTIFACT_DIR/pfe_tag_x.log; then
  fail "Tags: a member tagged a transaction in another tenant's workspace"
else
  pass "Tags: the insert policy blocks another tenant's workspace"
fi
rm -f $ARTIFACT_DIR/pfe_tag_x.log
TAG_B_SEES="$(as_user "$USER_B" "select count(*) from public.transaction_tags where id = '$TAG_A';")"
as_user "$USER_B" "delete from public.transaction_tags where id = '$TAG_A';" >/dev/null 2>&1 || true
TAG_STILL="$(psql -d pfe_rls -t -A -c "select count(*) from public.transaction_tags where id = '$TAG_A';")"
if [ "$TAG_B_SEES" = "0" ] && [ "$TAG_STILL" = "1" ]; then
  pass "Tags RLS: another tenant cannot see or delete a tag"
else
  fail "Tags RLS: cross-tenant leak (sees=$TAG_B_SEES still=$TAG_STILL)"
fi
as_user "$USER_A" "delete from public.transaction_tags where id = '$TAG_A';" >/dev/null

# --- Provider statements (20261218000000) -------------------------------
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.provider_statements
    (id, workspace_id, uploaded_by, provider, original_filename, storage_path, byte_size, file_sha256)
  values ('00000000-0000-0000-0000-0000000000e7', '$WORKSPACE_A', '$USER_A', 'MTN MoMo', 'aug.pdf', 'ws/$WORKSPACE_A/e7.pdf', 1024, '$(printf 'a%.0s' {1..64})');
" >/dev/null
PROV_A_SEES="$(as_user "$USER_A" "select count(*) from public.provider_statements where id = '00000000-0000-0000-0000-0000000000e7';")"
PROV_B_SEES="$(as_user "$USER_B" "select count(*) from public.provider_statements where id = '00000000-0000-0000-0000-0000000000e7';")"
if [ "$PROV_A_SEES" = "1" ] && [ "$PROV_B_SEES" = "0" ]; then
  pass "Provider statements RLS: a member sees their workspace's upload, another tenant does not"
else
  fail "Provider statements RLS: visibility wrong (A=$PROV_A_SEES B=$PROV_B_SEES)"
fi
if as_user "$USER_A" "insert into public.provider_statements (workspace_id, provider, original_filename, storage_path, byte_size, file_sha256) values ('$WORKSPACE_A', 'x', 'x.pdf', 'p', 1, '$(printf 'a%.0s' {1..64})');" >/dev/null 2>$ARTIFACT_DIR/pfe_prov_ins.log; then
  fail "Provider statements: authenticated inserted a row directly (upload must be service-role only)"
else
  pass "Provider statements: authenticated has no INSERT (upload is service-role only)"
fi
rm -f $ARTIFACT_DIR/pfe_prov_ins.log
if psql -d pfe_rls -c "set role service_role; insert into public.provider_statements (workspace_id, provider, original_filename, storage_path, byte_size, file_sha256) values ('$WORKSPACE_A', 'x', 'x.pdf', 'p', 1, 'not-a-hash');" >/dev/null 2>$ARTIFACT_DIR/pfe_prov_sha.log; then
  fail "Provider statements: the file_sha256 CHECK accepted a malformed hash"
else
  pass "Provider statements: the file_sha256 CHECK rejects a malformed hash"
fi
rm -f $ARTIFACT_DIR/pfe_prov_sha.log
psql -d pfe_rls -c "set role service_role; delete from public.provider_statements where id = '00000000-0000-0000-0000-0000000000e7';" >/dev/null

# ===========================================================================
# Phase M: USSD directory. Non-admin visibility is limited to published
# rows; the admin RPCs are is_platform_admin()-gated; the publication
# state machine rejects illegal jumps; the report insert is rate-limited;
# favourites are per-user; and the seed migration is idempotent.
# Reuses pfe_rls (USER_A/USER_B/WORKSPACE_A already set up above).
# ===========================================================================
echo "=== Phase M: USSD directory ==="

USER_ADMIN="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('ussd-admin@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  update public.profiles set is_platform_admin = true where id = '$USER_ADMIN';
  insert into public.service_providers (id, slug, display_name, kind)
  values ('11111111-1111-4111-8111-111111111111', 'test-mno', 'Test MNO', 'mno');
  insert into public.service_codes (id, provider_id, slug, category, display_name_en, ussd_template, state)
  values
    ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'pub-code', 'mobile_money', 'Published code', '*111#', 'published'),
    ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'draft-code', 'mobile_money', 'Draft code', '*112#', 'draft');
" >/dev/null

# Non-admin sees the published row but not the draft.
M_PUB="$(as_user "$USER_A" "select count(*) from public.service_codes where slug = 'pub-code';")"
M_DRAFT="$(as_user "$USER_A" "select count(*) from public.service_codes where slug = 'draft-code';")"
if [ "$M_PUB" = "1" ] && [ "$M_DRAFT" = "0" ]; then
  pass "Phase M: a non-admin sees published service codes but not drafts (RLS)"
else
  fail "Phase M: non-admin directory visibility wrong (published=$M_PUB draft=$M_DRAFT, expected 1/0)"
fi

# Admin sees both.
M_ADMIN_DRAFT="$(as_user "$USER_ADMIN" "select count(*) from public.service_codes where slug = 'draft-code';")"
if [ "$M_ADMIN_DRAFT" = "1" ]; then
  pass "Phase M: a platform admin sees unpublished service codes"
else
  fail "Phase M: platform admin could not see the draft code (got $M_ADMIN_DRAFT)"
fi

# Non-admin cannot call the admin RPCs.
if as_user "$USER_A" "select public.admin_set_service_code_state('33333333-3333-4333-8333-333333333333', 'pending_review', null);" >/dev/null 2>$ARTIFACT_DIR/pfe_m_rpc.log; then
  fail "Phase M: a non-admin was allowed to call admin_set_service_code_state - authorization gap"
else
  pass "Phase M: admin_set_service_code_state refuses a non-admin caller"
fi
rm -f $ARTIFACT_DIR/pfe_m_rpc.log

# The publication state machine rejects draft -> published directly.
if as_user "$USER_ADMIN" "select public.admin_set_service_code_state('33333333-3333-4333-8333-333333333333', 'published', 'skip review');" >/dev/null 2>$ARTIFACT_DIR/pfe_m_sm.log; then
  fail "Phase M: draft -> published was allowed, skipping pending_review"
else
  pass "Phase M: the publication state machine rejects draft -> published"
fi
rm -f $ARTIFACT_DIR/pfe_m_sm.log

# ... but draft -> pending_review -> published works, and writes version snapshots.
as_user "$USER_ADMIN" "select public.admin_set_service_code_state('33333333-3333-4333-8333-333333333333', 'pending_review', null);" >/dev/null
as_user "$USER_ADMIN" "select public.admin_set_service_code_state('33333333-3333-4333-8333-333333333333', 'published', null);" >/dev/null
M_NOW_PUB="$(psql -d pfe_rls -t -A -c "select state from public.service_codes where slug = 'draft-code';")"
M_VERSIONS="$(psql -d pfe_rls -t -A -c "select count(*) from public.service_code_versions where service_code_id = '33333333-3333-4333-8333-333333333333';")"
if [ "$M_NOW_PUB" = "published" ] && [ "$M_VERSIONS" -ge "2" ]; then
  pass "Phase M: draft -> pending_review -> published succeeds and records version snapshots"
else
  fail "Phase M: staged publish failed (state=$M_NOW_PUB versions=$M_VERSIONS)"
fi

# admin_upsert_service_code from a non-admin is rejected; from an admin it
# creates a code + a v1 snapshot + an audit row.
if as_user "$USER_A" "select public.admin_upsert_service_code('{\"provider_id\":\"11111111-1111-4111-8111-111111111111\",\"slug\":\"forged\",\"category\":\"other\",\"display_name_en\":\"x\",\"ussd_template\":\"*9#\"}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_m_up.log; then
  fail "Phase M: a non-admin created a service code via admin_upsert_service_code"
else
  pass "Phase M: admin_upsert_service_code refuses a non-admin caller"
fi
rm -f $ARTIFACT_DIR/pfe_m_up.log
NEW_CODE_ID="$(as_user "$USER_ADMIN" "select public.admin_upsert_service_code('{\"provider_id\":\"11111111-1111-4111-8111-111111111111\",\"slug\":\"admin-made\",\"category\":\"other\",\"display_name_en\":\"Admin made\",\"ussd_template\":\"*9#\",\"change_reason\":\"initial\"}'::jsonb);")"
M_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.service_directory_audit_events where service_code_id = '$NEW_CODE_ID' and action = 'service_code.create';")"
if [ -n "$NEW_CODE_ID" ] && [ "$M_AUDIT" = "1" ]; then
  pass "Phase M: an admin upsert creates the code and writes an audit event"
else
  fail "Phase M: admin upsert did not record an audit event (id=$NEW_CODE_ID audit=$M_AUDIT)"
fi

# Report insert rate limit: the 6th open report from one user in an hour fails.
M_RL_OK=1
for i in 1 2 3 4 5; do
  as_user "$USER_B" "insert into public.service_code_reports (service_code_id, reporter_user_id, report_type) values ('22222222-2222-4222-8222-222222222222', '$USER_B', 'other');" >/dev/null 2>&1 || M_RL_OK=0
done
if as_user "$USER_B" "insert into public.service_code_reports (service_code_id, reporter_user_id, report_type) values ('22222222-2222-4222-8222-222222222222', '$USER_B', 'other');" >/dev/null 2>$ARTIFACT_DIR/pfe_m_rl.log; then
  fail "Phase M: a 6th open report in an hour was accepted - rate limit not enforced"
elif [ "$M_RL_OK" = "1" ]; then
  pass "Phase M: service_code_reports insert is rate-limited to 5 open per user per hour"
else
  fail "Phase M: one of the first 5 reports was unexpectedly rejected"
fi
rm -f $ARTIFACT_DIR/pfe_m_rl.log

# Favourites are per-user.
as_user "$USER_A" "insert into public.service_favourites (user_id, service_code_id) values ('$USER_A', '22222222-2222-4222-8222-222222222222');" >/dev/null
M_FAV_A="$(as_user "$USER_A" "select count(*) from public.service_favourites;")"
M_FAV_B="$(as_user "$USER_B" "select count(*) from public.service_favourites;")"
if [ "$M_FAV_A" = "1" ] && [ "$M_FAV_B" = "0" ]; then
  pass "Phase M: User B cannot see User A's service favourites"
else
  fail "Phase M: favourites are not per-user (A sees $M_FAV_A, B sees $M_FAV_B)"
fi

# The seed migration is idempotent.
SEED_FILE="$MIGRATIONS_DIR/20260906000100_phase_m_ussd_seed.sql"
M_SEED_BEFORE="$(psql -d pfe_rls -t -A -c "select count(*) from public.service_codes;")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -f "$SEED_FILE" >/dev/null 2>&1
M_SEED_AFTER="$(psql -d pfe_rls -t -A -c "select count(*) from public.service_codes;")"
if [ "$M_SEED_BEFORE" = "$M_SEED_AFTER" ]; then
  pass "Phase M: re-running the USSD seed migration inserts nothing new (idempotent)"
else
  fail "Phase M: seed migration is not idempotent ($M_SEED_BEFORE -> $M_SEED_AFTER service codes)"
fi

# Bank main menu codes (20270308000000): the four sourced codes are visible to
# users, stay unverified until staff confirm them, and re-running adds nothing.
BM_Q="select string_agg(p.slug || '=' || c.ussd_template || ':' || (c.verified_at is null), ',' order by c.ussd_template collate \"C\") from public.service_codes c join public.service_providers p on p.id = c.provider_id where c.slug in ('bpr-menu', 'im-menu', 'equity-menu', 'access-menu') and c.intent = 'open_menu';"
BM_WANT="bpr-bank=*150#:true,im-bank-rwanda=*227#:true,equity-bank-rwanda=*555#:true,access-bank-rwanda=*903#:true"
psql -d pfe_rls -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/20270308000000_bank_main_menu_codes.sql" >/dev/null 2>&1 || fail "Bank menus: re-running the migration failed"
BM_GOT="$(as_user "$USER_A" "$BM_Q")"
BM_STEPS="$(psql -d pfe_rls -t -A -c "select count(*) from public.service_code_steps s join public.service_codes c on c.id = s.service_code_id where c.slug in ('bpr-menu', 'im-menu', 'equity-menu', 'access-menu');")"
if [ "$BM_GOT" = "$BM_WANT" ] && [ "$BM_STEPS" = "8" ]; then
  pass "Bank menus: four unverified main menu codes are visible, and re-running adds nothing"
else
  fail "Bank menus: got '$BM_GOT' with $BM_STEPS steps"
fi

# ===========================================================================
# Phase N: payment-intent orchestration. Idempotency-key dedupe, the
# server-enforced state machine, manual-confirm != verified, lazy expiry,
# the no-secret template trigger, and per-workspace RLS on intents /
# recipients / templates. Reuses pfe_rls (USER_A/USER_B/WORKSPACE_A/_B).
# ===========================================================================
echo "=== Phase N: payment-intent orchestration ==="

N_MK_PAYLOAD() {
  # $1 = workspace, $2 = idempotency key (may be empty)
  echo "{\"workspace_id\":\"$1\",\"idempotency_key\":\"$2\",\"payment_type\":\"pay_person\",\"amount_minor\":5000,\"recipient_kind\":\"phone\",\"recipient_name\":\"Test\",\"recipient_msisdn_normalized\":\"250781234567\"}"
}

# create_payment_intent is idempotent on (workspace_id, idempotency_key).
N_R1="$(as_user "$USER_A" "select public.create_payment_intent('$(N_MK_PAYLOAD "$WORKSPACE_A" "key-abc")'::jsonb);")"
N_R2="$(as_user "$USER_A" "select public.create_payment_intent('$(N_MK_PAYLOAD "$WORKSPACE_A" "key-abc")'::jsonb);")"
N_INTENT_ID="$(psql -d pfe_rls -t -A -c "select id from public.payment_intents where workspace_id = '$WORKSPACE_A' and idempotency_key = 'key-abc';")"
N_INTENT_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_intents where workspace_id = '$WORKSPACE_A' and idempotency_key = 'key-abc';")"
if [ "$N_INTENT_COUNT" = "1" ] && echo "$N_R2" | grep -q '"existed": true'; then
  pass "Phase N: create_payment_intent is idempotent on the idempotency key (2 calls -> 1 row, second returns existed:true)"
else
  fail "Phase N: idempotency-key dedupe failed (rows=$N_INTENT_COUNT r2=$N_R2)"
fi

# A member of another workspace cannot create an intent there, nor read A's.
if as_user "$USER_B" "select public.create_payment_intent('$(N_MK_PAYLOAD "$WORKSPACE_A" "forged")'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_n_forge.log; then
  fail "Phase N: User B created a payment intent in User A's workspace - authorization gap"
else
  pass "Phase N: create_payment_intent refuses a non-member workspace_id"
fi
rm -f $ARTIFACT_DIR/pfe_n_forge.log
N_B_SEES="$(as_user "$USER_B" "select count(*) from public.payment_intents where id = '$N_INTENT_ID';")"
if [ "$N_B_SEES" = "0" ]; then
  pass "Phase N: User B cannot read User A's payment intent (RLS)"
else
  fail "Phase N: User B read User A's payment intent (got $N_B_SEES)"
fi

# The state machine rejects an illegal jump.
if as_user "$USER_A" "select public.transition_payment_intent('$N_INTENT_ID', 'successful', null, '{}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_n_sm.log; then
  fail "Phase N: draft -> successful was allowed via transition_payment_intent"
else
  pass "Phase N: the payment-intent state machine rejects draft -> successful"
fi
rm -f $ARTIFACT_DIR/pfe_n_sm.log

# draft -> initiated -> awaiting_verification works and logs events.
as_user "$USER_A" "select public.transition_payment_intent('$N_INTENT_ID', 'initiated', null, '{}'::jsonb);" >/dev/null
as_user "$USER_A" "select public.transition_payment_intent('$N_INTENT_ID', 'awaiting_verification', null, '{}'::jsonb);" >/dev/null
N_STATE="$(psql -d pfe_rls -t -A -c "select state from public.payment_intents where id = '$N_INTENT_ID';")"
N_EVENTS="$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_events where payment_intent_id = '$N_INTENT_ID';")"
if [ "$N_STATE" = "awaiting_verification" ] && [ "$N_EVENTS" -ge "3" ]; then
  pass "Phase N: draft -> initiated -> awaiting_verification succeeds and writes lifecycle events"
else
  fail "Phase N: staged transition failed (state=$N_STATE events=$N_EVENTS)"
fi

# manually_confirm_payment reaches 'successful' but leaves verified_at NULL.
as_user "$USER_A" "select public.manually_confirm_payment('$N_INTENT_ID', 'confirmed on my phone');" >/dev/null
N_CONF="$(psql -d pfe_rls -t -A -c "select state || '|' || coalesce(verified_at::text,'null') || '|' || (manually_confirmed_at is not null)::text from public.payment_intents where id = '$N_INTENT_ID';")"
if [ "$N_CONF" = "successful|null|true" ]; then
  pass "Phase N: manual confirmation reaches 'successful' with verified_at still NULL (not a verified check)"
else
  fail "Phase N: manual confirmation stamped the wrong fields ($N_CONF)"
fi

# expire_stale_payment_intents only touches past-due non-terminal intents.
N_EXP_ID="$(as_user "$USER_A" "select (public.create_payment_intent('$(N_MK_PAYLOAD "$WORKSPACE_A" "to-expire")'::jsonb)->>'id');")"
as_user "$USER_A" "select public.transition_payment_intent('$N_EXP_ID', 'initiated', null, '{}'::jsonb);" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_intents set expires_at = now() - interval '1 hour' where id = '$N_EXP_ID';" >/dev/null
N_EXPIRED_N="$(psql -d pfe_rls -t -A -c "set role service_role; select public.expire_stale_payment_intents(now());" | tail -1)"
N_EXP_STATE="$(psql -d pfe_rls -t -A -c "select state from public.payment_intents where id = '$N_EXP_ID';")"
N_CONF_STATE="$(psql -d pfe_rls -t -A -c "select state from public.payment_intents where id = '$N_INTENT_ID';")"
if [ "$N_EXP_STATE" = "expired" ] && [ "$N_CONF_STATE" = "successful" ] && [ "$N_EXPIRED_N" -ge "1" ]; then
  pass "Phase N: expire_stale_payment_intents expires the past-due intent and leaves terminal ones alone"
else
  fail "Phase N: expiry sweep wrong (expired=$N_EXP_STATE terminal=$N_CONF_STATE n=$N_EXPIRED_N)"
fi

# The no-secret trigger blocks a template carrying a PIN.
if as_user "$USER_A" "insert into public.payment_templates (workspace_id, name, payment_type, recipient_snapshot) values ('$WORKSPACE_A', 'Bad', 'pay_person', '{\"pin\":\"1234\"}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_n_pin.log; then
  fail "Phase N: a payment_templates row carrying a pin key was accepted"
else
  pass "Phase N: enforce_no_payment_secret rejects a template recipient_snapshot containing a pin"
fi
rm -f $ARTIFACT_DIR/pfe_n_pin.log

# Trusted recipients + templates are per-workspace.
as_user "$USER_A" "insert into public.trusted_recipients (workspace_id, display_name, kind, normalized_msisdn) values ('$WORKSPACE_A', 'Mum', 'phone', '250788111222');" >/dev/null
N_TR_A="$(as_user "$USER_A" "select count(*) from public.trusted_recipients;")"
N_TR_B="$(as_user "$USER_B" "select count(*) from public.trusted_recipients;")"
if [ "$N_TR_A" = "1" ] && [ "$N_TR_B" = "0" ]; then
  pass "Phase N: User B cannot see User A's trusted recipients"
else
  fail "Phase N: trusted recipients not workspace-isolated (A=$N_TR_A B=$N_TR_B)"
fi

# service_role is unaffected by every policy above.
N_SR="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.payment_intents where id = '$N_INTENT_ID';" | tail -1)"
if [ "$N_SR" = "1" ]; then
  pass "Phase N: service_role reads payment intents unaffected by RLS"
else
  fail "Phase N: service_role could not read the intent (got $N_SR)"
fi

# ===========================================================================
# Phase O: SMS-to-intent reconciliation. Deterministic linking (never a
# second ledger row), observe vs apply mode, ambiguity -> conflict, the
# category lands as a review-queue suggestion and never overwrites a
# stronger decision, and the user-facing resolution RPCs are member-gated.
# Reuses pfe_rls (USER_A/USER_B/WORKSPACE_A, account d1).
# ===========================================================================
echo "=== Phase O: SMS reconciliation ==="

# Helper: insert an outgoing RWF success transaction that matches a given
# msisdn/amount, at `now()`, in WORKSPACE_A on account d1.
O_MK_TXN() {
  # $1 = txn uuid, $2 = counterparty ref (phone), $3 = amount, [$4 = category_source, $5 = decision_status, $6 = category]
  local cat_sql="null"
  local src_sql="null"
  local ds="${5:-uncategorized}"
  [ -n "${6:-}" ] && cat_sql="'$6'"
  [ -n "${4:-}" ] && src_sql="'$4'"
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
    set role service_role;
    with m as (
      insert into public.momo_messages (id, raw_message, processing_status)
      values (gen_random_uuid(), 'seed-O', 'processed')
      returning id
    )
    insert into public.transactions
      (id, momo_message_id, account_id, workspace_id, source, transaction_type, direction, status,
       currency, amount_rwf, fee_rwf, counterparty_reference, occurred_at, parser_version,
       category, category_source, category_decision_status)
    select '$1', m.id, '00000000-0000-0000-0000-0000000000d1', '$WORKSPACE_A', 'mtn_momo', 'send_money', 'out', 'success',
           'RWF', $3, 0, '$2', now(), 'test', $cat_sql, $src_sql, '$ds'
    from m;
  " >/dev/null
}

# --- apply mode: a single deterministic match links + verifies + suggests a category
O_INTENT1="$(as_user "$USER_A" "select (public.create_payment_intent('{\"workspace_id\":\"$WORKSPACE_A\",\"idempotency_key\":\"O-1\",\"payment_type\":\"pay_person\",\"amount_minor\":5000,\"recipient_kind\":\"phone\",\"recipient_name\":\"Mum\",\"recipient_msisdn_normalized\":\"250788111333\",\"category\":\"Transport\"}'::jsonb)->>'id');")"
as_user "$USER_A" "select public.transition_payment_intent('$O_INTENT1', 'initiated', null, '{}'::jsonb);" >/dev/null
as_user "$USER_A" "select public.transition_payment_intent('$O_INTENT1', 'awaiting_verification', null, '{}'::jsonb);" >/dev/null
O_TXN1="00000000-0000-0000-0000-00000000f001"
O_MK_TXN "$O_TXN1" "0788111333" 5000
O_R1="$(psql -d pfe_rls -t -A -c "set role service_role; select public.reconcile_transaction_with_payment_intents('$O_TXN1', 'apply');" | tail -1)"
O_STATE1="$(psql -d pfe_rls -t -A -c "select state || '|' || (verified_at is not null)::text || '|' || coalesce(linked_transaction_id::text,'null') from public.payment_intents where id = '$O_INTENT1';")"
O_CAT1="$(psql -d pfe_rls -t -A -c "select coalesce(suggested_category,'-') || '|' || category_decision_status from public.transactions where id = '$O_TXN1';")"
O_HIST1="$(psql -d pfe_rls -t -A -c "select count(*) from public.transaction_category_history where transaction_id = '$O_TXN1' and new_category_source = 'system' and new_decision_status = 'suggested';")"
if echo "$O_R1" | grep -q '"status": "linked"' \
   && [ "$O_STATE1" = "successful|true|$O_TXN1" ] \
   && [ "$O_CAT1" = "Transport|suggested" ] \
   && [ "$O_HIST1" = "1" ]; then
  pass "Phase O: apply-mode single match links + verifies the intent and suggests its category (no ledger insert)"
else
  fail "Phase O: apply-mode link wrong (r=$O_R1 state=$O_STATE1 cat=$O_CAT1 hist=$O_HIST1)"
fi

# No second ledger row was created.
O_TXN_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where workspace_id = '$WORKSPACE_A' and counterparty_reference = '0788111333';")"
if [ "$O_TXN_COUNT" = "1" ]; then
  pass "Phase O: reconciliation never creates a second transaction row"
else
  fail "Phase O: expected exactly 1 matching transaction, found $O_TXN_COUNT"
fi

# Re-running on the same transaction is a no-op.
O_R1B="$(psql -d pfe_rls -t -A -c "set role service_role; select public.reconcile_transaction_with_payment_intents('$O_TXN1', 'apply');" | tail -1)"
O_RECON_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_reconciliations where transaction_id = '$O_TXN1' and status = 'linked';")"
if echo "$O_R1B" | grep -q 'already_linked' && [ "$O_RECON_COUNT" = "1" ]; then
  pass "Phase O: re-reconciling a linked transaction is a no-op (idempotent)"
else
  fail "Phase O: second reconcile call was not a no-op (r=$O_R1B count=$O_RECON_COUNT)"
fi

# --- observe mode: records the candidate but does not mutate the intent
O_INTENT2="$(as_user "$USER_A" "select (public.create_payment_intent('{\"workspace_id\":\"$WORKSPACE_A\",\"idempotency_key\":\"O-2\",\"payment_type\":\"pay_person\",\"amount_minor\":7000,\"recipient_kind\":\"phone\",\"recipient_name\":\"Bro\",\"recipient_msisdn_normalized\":\"250788222444\"}'::jsonb)->>'id');")"
as_user "$USER_A" "select public.transition_payment_intent('$O_INTENT2', 'initiated', null, '{}'::jsonb);" >/dev/null
as_user "$USER_A" "select public.transition_payment_intent('$O_INTENT2', 'awaiting_verification', null, '{}'::jsonb);" >/dev/null
O_TXN2="00000000-0000-0000-0000-00000000f002"
O_MK_TXN "$O_TXN2" "0788222444" 7000
psql -d pfe_rls -t -A -c "set role service_role; select public.reconcile_transaction_with_payment_intents('$O_TXN2', 'observe');" >/dev/null
O_OBS="$(psql -d pfe_rls -t -A -c "select r.status || '|' || (r.applied_at is null)::text || '|' || i.state from public.payment_reconciliations r join public.payment_intents i on i.id = r.payment_intent_id where r.transaction_id = '$O_TXN2';")"
if [ "$O_OBS" = "linked|true|awaiting_verification" ]; then
  pass "Phase O: observe mode records a linked candidate (applied_at NULL) without changing the intent"
else
  fail "Phase O: observe mode mutated state or wrong row ($O_OBS)"
fi

# apply_payment_reconciliation promotes the observed row.
O_RECON2="$(psql -d pfe_rls -t -A -c "select id from public.payment_reconciliations where transaction_id = '$O_TXN2';")"
as_user "$USER_A" "select public.apply_payment_reconciliation('$O_RECON2');" >/dev/null
O_OBS2="$(psql -d pfe_rls -t -A -c "select (r.applied_at is not null)::text || '|' || i.state || '|' || (i.verified_at is not null)::text from public.payment_reconciliations r join public.payment_intents i on i.id = r.payment_intent_id where r.id = '$O_RECON2';")"
if [ "$O_OBS2" = "true|successful|true" ]; then
  pass "Phase O: apply_payment_reconciliation promotes an observed match to applied + verified"
else
  fail "Phase O: apply_payment_reconciliation did not promote correctly ($O_OBS2)"
fi

# A non-member cannot apply/reject another workspace's reconciliation.
if as_user "$USER_B" "select public.apply_payment_reconciliation('$O_RECON2');" >/dev/null 2>$ARTIFACT_DIR/pfe_o_auth.log; then
  fail "Phase O: User B applied User A's reconciliation - authorization gap"
else
  pass "Phase O: apply_payment_reconciliation refuses a non-member"
fi
rm -f $ARTIFACT_DIR/pfe_o_auth.log

# authenticated cannot EXECUTE the service_role-only matchers.
if as_user "$USER_A" "select public.reconcile_transaction_with_payment_intents('$O_TXN1', 'apply');" >/dev/null 2>$ARTIFACT_DIR/pfe_o_exec.log; then
  fail "Phase O: authenticated was able to call reconcile_transaction_with_payment_intents"
else
  pass "Phase O: reconcile_transaction_with_payment_intents is not authenticated-callable"
fi
rm -f $ARTIFACT_DIR/pfe_o_exec.log
if as_user "$USER_A" "select public.system_transition_payment_intent('$O_INTENT1', 'reversed', null, '{}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_o_exec2.log; then
  fail "Phase O: authenticated was able to call system_transition_payment_intent"
else
  pass "Phase O: system_transition_payment_intent is not authenticated-callable"
fi
rm -f $ARTIFACT_DIR/pfe_o_exec2.log

# --- ambiguity -> conflict, never a guess
O_INTENT3A="$(as_user "$USER_A" "select (public.create_payment_intent('{\"workspace_id\":\"$WORKSPACE_A\",\"idempotency_key\":\"O-3a\",\"payment_type\":\"pay_person\",\"amount_minor\":9000,\"recipient_kind\":\"phone\",\"recipient_name\":\"X\",\"recipient_msisdn_normalized\":\"250788333555\"}'::jsonb)->>'id');")"
O_INTENT3B="$(as_user "$USER_A" "select (public.create_payment_intent('{\"workspace_id\":\"$WORKSPACE_A\",\"idempotency_key\":\"O-3b\",\"payment_type\":\"pay_person\",\"amount_minor\":9000,\"recipient_kind\":\"phone\",\"recipient_name\":\"Y\",\"recipient_msisdn_normalized\":\"250788333555\"}'::jsonb)->>'id');")"
for iid in "$O_INTENT3A" "$O_INTENT3B"; do
  as_user "$USER_A" "select public.transition_payment_intent('$iid', 'initiated', null, '{}'::jsonb);" >/dev/null
  as_user "$USER_A" "select public.transition_payment_intent('$iid', 'awaiting_verification', null, '{}'::jsonb);" >/dev/null
done
O_TXN3="00000000-0000-0000-0000-00000000f003"
O_MK_TXN "$O_TXN3" "0788333555" 9000
O_R3="$(psql -d pfe_rls -t -A -c "set role service_role; select public.reconcile_transaction_with_payment_intents('$O_TXN3', 'apply');" | tail -1)"
O_CONFLICTS="$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_reconciliations where transaction_id = '$O_TXN3' and status = 'conflict';")"
O_REQ="$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_intents where id in ('$O_INTENT3A','$O_INTENT3B') and state = 'requires_reconciliation';")"
O_NOLINK="$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_reconciliations where transaction_id = '$O_TXN3' and status = 'linked';")"
if echo "$O_R3" | grep -q '"status": "conflict"' && [ "$O_CONFLICTS" = "2" ] && [ "$O_REQ" = "2" ] && [ "$O_NOLINK" = "0" ]; then
  pass "Phase O: two candidate intents -> conflict rows + both requires_reconciliation, nothing linked"
else
  fail "Phase O: ambiguity not handled as a conflict (r=$O_R3 conflicts=$O_CONFLICTS req=$O_REQ linked=$O_NOLINK)"
fi

# --- a stronger existing category decision is never overwritten
O_INTENT4="$(as_user "$USER_A" "select (public.create_payment_intent('{\"workspace_id\":\"$WORKSPACE_A\",\"idempotency_key\":\"O-4\",\"payment_type\":\"pay_person\",\"amount_minor\":4000,\"recipient_kind\":\"phone\",\"recipient_name\":\"Z\",\"recipient_msisdn_normalized\":\"250788444666\",\"category\":\"Gifts\"}'::jsonb)->>'id');")"
as_user "$USER_A" "select public.transition_payment_intent('$O_INTENT4', 'initiated', null, '{}'::jsonb);" >/dev/null
as_user "$USER_A" "select public.transition_payment_intent('$O_INTENT4', 'awaiting_verification', null, '{}'::jsonb);" >/dev/null
O_TXN4="00000000-0000-0000-0000-00000000f004"
O_MK_TXN "$O_TXN4" "0788444666" 4000 "manual" "confirmed" "Groceries"
psql -d pfe_rls -t -A -c "set role service_role; select public.reconcile_transaction_with_payment_intents('$O_TXN4', 'apply');" >/dev/null
O_CAT4="$(psql -d pfe_rls -t -A -c "select category || '|' || category_decision_status || '|' || coalesce(suggested_category,'-') from public.transactions where id = '$O_TXN4';")"
if [ "$O_CAT4" = "Groceries|confirmed|-" ]; then
  pass "Phase O: a confirmed/manual transaction category is not overwritten by reconciliation"
else
  fail "Phase O: reconciliation overwrote a stronger category decision ($O_CAT4)"
fi

# --- no match: wrong amount
O_TXN5="00000000-0000-0000-0000-00000000f005"
O_MK_TXN "$O_TXN5" "0788111333" 1234
O_R5="$(psql -d pfe_rls -t -A -c "set role service_role; select public.reconcile_transaction_with_payment_intents('$O_TXN5', 'apply');" | tail -1)"
if echo "$O_R5" | grep -q '"status": "no_match"'; then
  pass "Phase O: an amount mismatch produces no match and writes nothing"
else
  fail "Phase O: amount mismatch was not a clean no_match ($O_R5)"
fi

# ===========================================================================
# Phase P: payment networks, access routes, granular directory.* perms.
# The seeded eKash network is published; its draft participation rows are
# not visible to non-admins; has_directory_permission() gates the RPCs;
# per-transition permissions enforce maker-checker; a PIN parameter_key in
# a menu step is rejected; evidence metadata is RLS-gated; alias
# normalisation dedupes; the seed is idempotent. Reuses pfe_rls.
# ===========================================================================
echo "=== Phase P: payment networks & directory permissions ==="

P_EKASH="d0000000-0000-4000-8000-0000000000d3"
P_PROVIDER="11111111-1111-4111-8111-111111111111"   # created in the Phase M block
USER_PADMIN="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('dir-admin@example.com') returning id;" | head -1)"
USER_PCREATOR="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('dir-creator@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.profiles set is_platform_admin = true where id = '$USER_PADMIN';" >/dev/null

# A plain user sees the published eKash network, and sees only PUBLISHED
# participation - a fresh draft participation is invisible to them. The
# 20260909000400 seed publishes the campaign bank routes, so eKash now has
# published participation; this test creates its own draft to isolate the
# RLS behaviour.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.institution_network_participation (provider_id, payment_network_id, participant_role, state)
  values ('$P_PROVIDER', '$P_EKASH', 'bank', 'draft')
  on conflict do nothing;
" >/dev/null
P_NET="$(as_user "$USER_A" "select count(*) from public.payment_networks where slug = 'ekash';")"
P_PART_USER="$(as_user "$USER_A" "select count(*) from public.institution_network_participation where payment_network_id = '$P_EKASH';")"
P_PART_PUB="$(psql -d pfe_rls -t -A -c "select count(*) from public.institution_network_participation where payment_network_id = '$P_EKASH' and state = 'published' and effective_from <= now() and (effective_to is null or effective_to > now());")"
P_PART_DRAFT_SEEN="$(as_user "$USER_A" "select count(*) from public.institution_network_participation where payment_network_id = '$P_EKASH' and provider_id = '$P_PROVIDER' and state = 'draft';")"
if [ "$P_NET" = "1" ] && [ "$P_PART_USER" = "$P_PART_PUB" ] && [ "$P_PART_DRAFT_SEEN" = "0" ]; then
  pass "Phase P: a non-admin sees the published eKash network + only its published participation, never a draft (RLS)"
else
  fail "Phase P: non-admin network visibility wrong (network=$P_NET user_part=$P_PART_USER published=$P_PART_PUB draft_seen=$P_PART_DRAFT_SEEN)"
fi

# has_directory_permission is false for a plain user, true after a grant.
P_HASBEFORE="$(as_user "$USER_PCREATOR" "select public.has_directory_permission('directory.create');")"
# Grant the authoring permissions (create/edit/submit) but NOT publish -
# this is the maker-checker split the publish test below depends on.
as_user "$USER_PADMIN" "select public.admin_grant_directory_permission('$USER_PCREATOR', 'directory.create', null);" >/dev/null
as_user "$USER_PADMIN" "select public.admin_grant_directory_permission('$USER_PCREATOR', 'directory.edit_draft', null);" >/dev/null
as_user "$USER_PADMIN" "select public.admin_grant_directory_permission('$USER_PCREATOR', 'directory.submit_review', null);" >/dev/null
P_HASAFTER="$(as_user "$USER_PCREATOR" "select public.has_directory_permission('directory.create');")"
if [ "$P_HASBEFORE" = "f" ] && [ "$P_HASAFTER" = "t" ]; then
  pass "Phase P: has_directory_permission flips false -> true after admin_grant_directory_permission"
else
  fail "Phase P: permission grant did not take effect (before=$P_HASBEFORE after=$P_HASAFTER)"
fi

# A user with no directory permission cannot create a network at all.
if as_user "$USER_B" "select public.admin_upsert_payment_network('{\"slug\":\"forged-net\",\"canonical_name\":\"x\",\"display_name_en\":\"x\",\"entity_type\":\"other\"}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_p_forge.log; then
  fail "Phase P: a user without directory.create created a payment network"
else
  pass "Phase P: admin_upsert_payment_network refuses a caller without directory.create"
fi
rm -f $ARTIFACT_DIR/pfe_p_forge.log

# An author (create/edit/submit) can draft and submit for review, but NOT publish.
P_NEWNET="$(as_user "$USER_PCREATOR" "select public.admin_upsert_payment_network('{\"slug\":\"testnet\",\"canonical_name\":\"TestNet\",\"display_name_en\":\"TestNet\",\"entity_type\":\"other\",\"change_reason\":\"initial\"}'::jsonb);")"
as_user "$USER_PCREATOR" "select public.admin_set_payment_network_state('$P_NEWNET', 'pending_review', null);" >/dev/null
if as_user "$USER_PCREATOR" "select public.admin_set_payment_network_state('$P_NEWNET', 'published', null);" >/dev/null 2>$ARTIFACT_DIR/pfe_p_pub.log; then
  fail "Phase P: an author without directory.publish published a network (maker-checker not enforced)"
else
  pass "Phase P: publishing requires directory.publish, not just the authoring permissions (maker-checker)"
fi
rm -f $ARTIFACT_DIR/pfe_p_pub.log

# The state machine rejects draft -> published directly (even for a platform admin).
P_NEWNET2="$(as_user "$USER_PADMIN" "select public.admin_upsert_payment_network('{\"slug\":\"testnet2\",\"canonical_name\":\"TestNet2\",\"display_name_en\":\"TestNet2\",\"entity_type\":\"other\"}'::jsonb);")"
if as_user "$USER_PADMIN" "select public.admin_set_payment_network_state('$P_NEWNET2', 'published', 'skip');" >/dev/null 2>$ARTIFACT_DIR/pfe_p_sm.log; then
  fail "Phase P: draft -> published was allowed, skipping pending_review"
else
  pass "Phase P: the network state machine rejects draft -> published"
fi
rm -f $ARTIFACT_DIR/pfe_p_sm.log

# draft -> pending_review -> published works for a platform admin and writes version snapshots.
as_user "$USER_PADMIN" "select public.admin_set_payment_network_state('$P_NEWNET2', 'pending_review', null);" >/dev/null
as_user "$USER_PADMIN" "select public.admin_set_payment_network_state('$P_NEWNET2', 'published', null);" >/dev/null
P_NOWSTATE="$(psql -d pfe_rls -t -A -c "select state from public.payment_networks where id = '$P_NEWNET2';")"
P_VERSIONS="$(psql -d pfe_rls -t -A -c "select count(*) from public.directory_versions where subject_type = 'payment_network' and subject_id = '$P_NEWNET2';")"
if [ "$P_NOWSTATE" = "published" ] && [ "$P_VERSIONS" -ge "2" ]; then
  pass "Phase P: draft -> pending_review -> published succeeds and records directory_versions snapshots"
else
  fail "Phase P: staged network publish failed (state=$P_NOWSTATE versions=$P_VERSIONS)"
fi

# A menu step whose parameter_key names a secret is rejected outright.
if as_user "$USER_PADMIN" "select public.admin_upsert_access_route('{\"slug\":\"bad-route\",\"provider_id\":\"$P_PROVIDER\",\"channel\":\"ussd\",\"display_name_en\":\"Bad route\",\"approved_entry_point_en\":\"*000#\",\"menu_steps\":[{\"instruction_en\":\"Enter your PIN\",\"parameter_key\":\"pin\"}]}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_p_pin.log; then
  fail "Phase P: an access-route menu step with parameter_key='pin' was accepted (ADR 0001 violation)"
else
  pass "Phase P: admin_upsert_access_route rejects a PIN/OTP/secret parameter_key in a menu step"
fi
rm -f $ARTIFACT_DIR/pfe_p_pin.log

# Evidence metadata is visible to a directory.view_evidence holder only.
P_SRC="$(as_user "$USER_PADMIN" "select public.admin_upsert_directory_source('{\"organization\":\"Test Bank\",\"classification\":\"official_financial_institution\"}'::jsonb);")"
as_user "$USER_PADMIN" "select public.admin_attach_directory_evidence(('{\"source_id\":\"'||'$P_SRC'||'\",\"subject_type\":\"payment_network\",\"subject_id\":\"$P_EKASH\",\"internal_note\":\"seen it\"}')::jsonb);" >/dev/null
P_EV_PLAIN="$(as_user "$USER_A" "select count(*) from public.directory_evidence;")"
P_EV_ADMIN="$(as_user "$USER_PADMIN" "select count(*) from public.directory_evidence;")"
if [ "$P_EV_PLAIN" = "0" ] && [ "$P_EV_ADMIN" -ge "1" ]; then
  pass "Phase P: directory_evidence metadata is hidden from a user without directory.view_evidence"
else
  fail "Phase P: directory_evidence visibility wrong (plain=$P_EV_PLAIN admin=$P_EV_ADMIN)"
fi

# Alias normalisation + seed dedupe.
P_NORM="$(psql -d pfe_rls -t -A -c "select public.normalize_directory_alias('e-Kash!');")"
P_ALIASES="$(psql -d pfe_rls -t -A -c "select count(*) from public.directory_aliases where subject_type = 'payment_network' and subject_id = '$P_EKASH';")"
if [ "$P_NORM" = "ekash" ] && [ "$P_ALIASES" = "3" ]; then
  pass "Phase P: alias normalisation collapses 'e-Kash!' -> 'ekash' and the seed dedupes to 3 distinct aliases"
else
  fail "Phase P: alias handling wrong (normalised='$P_NORM' distinct aliases=$P_ALIASES, expected ekash/3)"
fi

# The Phase P seed is idempotent.
P_SEED_FILE="$MIGRATIONS_DIR/20260909000100_phase_p_payment_networks_seed.sql"
P_SEED_BEFORE="$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_networks;")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -f "$P_SEED_FILE" >/dev/null 2>&1
P_SEED_AFTER="$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_networks;")"
if [ "$P_SEED_BEFORE" = "$P_SEED_AFTER" ]; then
  pass "Phase P: re-running the payment-network seed inserts nothing new (idempotent)"
else
  fail "Phase P: seed migration is not idempotent ($P_SEED_BEFORE -> $P_SEED_AFTER payment networks)"
fi

# --- directory_suggestions (P4): moderation-only, rate-limited, reporter-scoped.
S_R1="$(as_user "$USER_B" "insert into public.directory_suggestions (suggester_user_id, suggestion_type, body) values ('$USER_B', 'new_service', 'add code X') returning id;")"
if [ -n "$S_R1" ]; then
  pass "Phase P: a user can submit a directory suggestion"
else
  fail "Phase P: directory_suggestions insert failed for the suggester"
fi

S_RL_OK=1
for i in 2 3 4 5; do
  as_user "$USER_B" "insert into public.directory_suggestions (suggester_user_id, suggestion_type, body) values ('$USER_B', 'other', 'more $i');" >/dev/null 2>&1 || S_RL_OK=0
done
if as_user "$USER_B" "insert into public.directory_suggestions (suggester_user_id, suggestion_type, body) values ('$USER_B', 'other', 'sixth');" >/dev/null 2>$ARTIFACT_DIR/pfe_p_sugg_rl.log; then
  fail "Phase P: a 6th open suggestion in an hour was accepted - rate limit not enforced"
elif [ "$S_RL_OK" = "1" ]; then
  pass "Phase P: directory_suggestions insert is rate-limited to 5 open per user per hour"
else
  fail "Phase P: one of the first 5 suggestions was unexpectedly rejected"
fi
rm -f $ARTIFACT_DIR/pfe_p_sugg_rl.log

S_SEE_A="$(as_user "$USER_A" "select count(*) from public.directory_suggestions;")"
if [ "$S_SEE_A" = "0" ]; then
  pass "Phase P: a user cannot see another user's directory suggestions (RLS)"
else
  fail "Phase P: directory_suggestions are not reporter-scoped (User A sees $S_SEE_A)"
fi

if as_user "$USER_B" "select public.admin_resolve_directory_suggestion('$S_R1', 'accepted', 'ok', null, null);" >/dev/null 2>$ARTIFACT_DIR/pfe_p_sugg_res.log; then
  fail "Phase P: a non-admin resolved a directory suggestion - authorization gap"
else
  pass "Phase P: admin_resolve_directory_suggestion refuses a caller without directory.resolve_reports"
fi
rm -f $ARTIFACT_DIR/pfe_p_sugg_res.log

as_user "$USER_PADMIN" "select public.admin_resolve_directory_suggestion('$S_R1', 'accepted', 'linked to a new draft', null, null);" >/dev/null
S_STATUS="$(psql -d pfe_rls -t -A -c "select status from public.directory_suggestions where id = '$S_R1';")"
S_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.service_directory_audit_events where subject_type = 'directory_suggestion' and subject_id = '$S_R1';")"
if [ "$S_STATUS" = "accepted" ] && [ "$S_AUDIT" = "1" ]; then
  pass "Phase P: an admin resolves a suggestion and it writes an audit event (never an auto-publish)"
else
  fail "Phase P: suggestion resolution wrong (status=$S_STATUS audit=$S_AUDIT)"
fi

# ===========================================================================
# Phase Q: OneLedger Spaces foundation - the household Space kind, the
# person-owned financial-source model, and the hard privacy rule that
# joining a household shares nothing until the source owner explicitly
# allocates a source into it. Reuses pfe_rls (USER_A/WORKSPACE_A,
# USER_B/WORKSPACE_B, and the User A transaction d3 from the RLS block).
# ===========================================================================
echo "=== Phase Q: Spaces foundation - household kind and source visibility ==="

# --- household workspace creation ----------------------------------------

Q_HH="$(as_user "$USER_A" "select public.create_household_workspace('Niyoyo Household');")"
Q_HH_OK="$(psql -d pfe_rls -t -A -c "select count(*) from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where w.id = '$Q_HH' and w.kind = 'household' and m.user_id = '$USER_A' and m.role = 'owner' and m.status = 'active';")"
if [ "$Q_HH_OK" = "1" ]; then
  pass "Phase Q: create_household_workspace makes a kind='household' workspace with the caller as sole active owner"
else
  fail "Phase Q: create_household_workspace did not produce the expected household + owner membership (got $Q_HH_OK)"
fi

# currency/timezone inherited from the creator's profile (RWF/Africa/Kigali
# defaults here, since the mock profile is never customised) - assert the
# household is at least well-formed, not left with NULLs.
Q_HH_SHAPE="$(psql -d pfe_rls -t -A -c "select count(*) from public.workspaces where id = '$Q_HH' and default_currency = 'RWF' and timezone = 'Africa/Kigali' and status = 'active';")"
if [ "$Q_HH_SHAPE" = "1" ]; then
  pass "Phase Q: a new household inherits currency/timezone (profile defaults) and opens active"
else
  fail "Phase Q: new household currency/timezone/status not set as expected"
fi

# --- financial_sources ownership isolation ------------------------------

Q_SRC_A="$(as_user "$USER_A" "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_A', 'mtn_momo', 'mobile_money', 'Alice MTN MoMo', 'RWF') returning id;")"
Q_SRC_SEES_OWNER="$(as_user "$USER_A" "select count(*) from public.financial_sources where id = '$Q_SRC_A';")"
Q_SRC_SEES_OTHER="$(as_user "$USER_B" "select count(*) from public.financial_sources where id = '$Q_SRC_A';")"
if [ "$Q_SRC_SEES_OWNER" = "1" ] && [ "$Q_SRC_SEES_OTHER" = "0" ]; then
  pass "Phase Q: a financial source is visible to its owner and to nobody else by default (personal_only)"
else
  fail "Phase Q: financial_sources visibility wrong (owner=$Q_SRC_SEES_OWNER other=$Q_SRC_SEES_OTHER, expected 1/0)"
fi

# User B cannot create a source owned by User A.
if as_user "$USER_B" "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_A', 'bank', 'bank_account', 'Forged', 'RWF');" >/dev/null 2>$ARTIFACT_DIR/pfe_q_forge_src.log; then
  fail "Phase Q: User B created a financial source owned by User A - insert policy not owner-scoped"
else
  pass "Phase Q: financial_sources insert is rejected unless owner_user_id = auth.uid()"
fi
rm -f $ARTIFACT_DIR/pfe_q_forge_src.log

# --- joining a household shares nothing --------------------------------

# User B joins the household as a member (membership rows are service-role
# managed - Phase B/C left workspace_memberships SELECT-only for authenticated).
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$Q_HH', '$USER_B', 'member', 'active', now());" >/dev/null

# Fixture: an account + transaction in the household, backed by User A's
# source, created via service_role (mirrors the Phase C fixture style).
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.accounts (id, workspace_id, name, provider, currency, financial_source_id)
  values ('00000000-0000-0000-0000-0000000000aa', '$Q_HH', 'Alice MoMo (household)', 'mtn_momo', 'RWF', '$Q_SRC_A');
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000000ab', 'manual', '$Q_SRC_A', '00000000-0000-0000-0000-0000000000aa', '$Q_HH', 'merchant_payment', 'out', 'success', 15000, 0, now(), 'test');
" >/dev/null

Q_B_SEES_TXN_BEFORE="$(as_user "$USER_B" "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000ab';")"
Q_B_SEES_ACCT_BEFORE="$(as_user "$USER_B" "select count(*) from public.accounts where id = '00000000-0000-0000-0000-0000000000aa';")"
if [ "$Q_B_SEES_TXN_BEFORE" = "0" ] && [ "$Q_B_SEES_ACCT_BEFORE" = "0" ]; then
  pass "Phase Q: a household member cannot see a co-member's source, account, or transactions with no share link (the hard privacy rule)"
else
  fail "Phase Q: household member saw an unshared co-member's data (txn=$Q_B_SEES_TXN_BEFORE acct=$Q_B_SEES_ACCT_BEFORE, expected 0/0) - privacy breach"
fi

# A Space is not edited directly by signed-in users, and its type is fixed.

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.workspace_memberships set role='owner' where workspace_id='$Q_HH' and user_id='$USER_B';" >/dev/null
for Q_SET in "kind='organization'" "kind='personal'" "created_by='$USER_B'" "status='archived'" "name='Renamed'"; do
  if as_user "$USER_B" "update public.workspaces set $Q_SET where id='$Q_HH';" >"$ARTIFACT_DIR/pfe_q_kind.log" 2>&1; then
    fail "Phase Q: a household owner changed the Space directly ($Q_SET)"
  elif grep -q "permission denied for table workspaces" "$ARTIFACT_DIR/pfe_q_kind.log"; then
    pass "Phase Q: a household owner cannot change the Space directly (${Q_SET%%=*})"
  else
    fail "Phase Q: owner update refused for an unexpected reason: $(cat "$ARTIFACT_DIR/pfe_q_kind.log")"
  fi
done
Q_B_OWNER_SEES="$(as_user "$USER_B" "select (select count(*) from public.transactions where workspace_id='$Q_HH')||'/'||(select count(*) from public.accounts where workspace_id='$Q_HH');")"
if [ "$Q_B_OWNER_SEES" = "0/0" ]; then
  pass "Phase Q: a second household owner still cannot see a co-member's unshared account or transactions"
else
  fail "Phase Q: a second household owner saw unshared data (txn/acct=$Q_B_OWNER_SEES, expected 0/0) - privacy breach"
fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.workspace_memberships set role='member' where workspace_id='$Q_HH' and user_id='$USER_B';" >/dev/null
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.workspaces set kind='organization' where id='$Q_HH';" >"$ARTIFACT_DIR/pfe_q_kind.log" 2>&1; then
  fail "Phase Q: service_role changed a Space's type"
elif grep -q "workspace_kind_is_fixed" "$ARTIFACT_DIR/pfe_q_kind.log"; then
  pass "Phase Q: a Space's type is fixed for service_role too"
else
  fail "Phase Q: service_role type change refused for an unexpected reason: $(cat "$ARTIFACT_DIR/pfe_q_kind.log")"
fi
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.workspaces set default_currency=default_currency where id='$Q_HH';" >/dev/null 2>&1; then
  pass "Phase Q: other Space settings still update on the server (positive control)"
else
  fail "Phase Q: the type guard blocked an unrelated server update"
fi

# Positive control: the source owner, who is also a household member, sees
# their own source's household data.
Q_A_SEES_TXN="$(as_user "$USER_A" "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000ab';")"
if [ "$Q_A_SEES_TXN" = "1" ]; then
  pass "Phase Q: the source owner sees their own source's transactions inside the household (positive control)"
else
  fail "Phase Q: the source owner could not see their own household transaction - policy over-blocking"
fi

# --- explicit allocation makes it visible -----------------------------

# (Through the RPC: since 20270203000400 an owner cannot write links directly.)
as_user "$USER_A" "select public.allocate_source_to_space('$Q_SRC_A', '$Q_HH', 'share_transactions', false, now());" >/dev/null
Q_B_SEES_TXN_AFTER="$(as_user "$USER_B" "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000ab';")"
Q_B_SEES_ACCT_AFTER="$(as_user "$USER_B" "select count(*) from public.accounts where id = '00000000-0000-0000-0000-0000000000aa';")"
if [ "$Q_B_SEES_TXN_AFTER" = "1" ] && [ "$Q_B_SEES_ACCT_AFTER" = "1" ]; then
  pass "Phase Q: after the owner allocates the source into the household with share_transactions, the co-member sees its transactions and account"
else
  fail "Phase Q: share link did not grant the co-member visibility (txn=$Q_B_SEES_TXN_AFTER acct=$Q_B_SEES_ACCT_AFTER, expected 1/1)"
fi

# A non-owner cannot forge a share link for someone else's source.
if as_user "$USER_B" "select public.allocate_source_to_space('$Q_SRC_A', '$Q_HH', 'share_account', false, now());" >/dev/null 2>$ARTIFACT_DIR/pfe_q_forge_link.log; then
  fail "Phase Q: User B created a share link for User A's source - sharing is not owner-scoped"
elif grep -q 'Only the owner of a financial source can share it' $ARTIFACT_DIR/pfe_q_forge_link.log; then
  pass "Phase Q: sharing a source is rejected unless the caller owns it"
else
  fail "Phase Q: non-owner share refused for an unexpected reason: $(cat $ARTIFACT_DIR/pfe_q_forge_link.log)"
fi
rm -f $ARTIFACT_DIR/pfe_q_forge_link.log

# Pausing the link immediately hides the household-allocated history again.
as_user "$USER_A" "select public.set_source_space_link_status('$Q_SRC_A', '$Q_HH', 'paused');" >/dev/null
Q_B_SEES_TXN_PAUSED="$(as_user "$USER_B" "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000ab';")"
if [ "$Q_B_SEES_TXN_PAUSED" = "0" ]; then
  pass "Phase Q: pausing the share link immediately revokes the co-member's visibility of household-allocated history"
else
  fail "Phase Q: co-member still saw the transaction after the share link was paused (got $Q_B_SEES_TXN_PAUSED)"
fi

# --- personal/organization workspaces are unaffected -------------------

# User A can still read their own personal-workspace transaction (d3 from
# the RLS block) - can_view_source_in_space collapses to is_workspace_member
# for non-household workspaces, so the re-issued policy is behaviourally
# unchanged there.
Q_A_PERSONAL_STILL_OK="$(as_user "$USER_A" "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000d3';")"
if [ "$Q_A_PERSONAL_STILL_OK" = "1" ]; then
  pass "Phase Q: the re-issued accounts/transactions policies leave personal-workspace access unchanged (regression guard)"
else
  fail "Phase Q: User A lost access to their own personal-workspace transaction after the Phase Q policy re-issue - regression"
fi

# service_role still bypasses every Phase Q policy.
Q_SERVICE_SEES="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000ab';" | tail -1)"
if [ "$Q_SERVICE_SEES" = "1" ]; then
  pass "Phase Q: service_role still sees household transactions regardless of source-visibility policies (ingestion unaffected)"
else
  fail "Phase Q: service_role visibility changed under the Phase Q policies (got $Q_SERVICE_SEES) - would break ingest-momo"
fi

# ===========================================================================
# Phase R: Spaces authorization capability layer + audit/activity write
# primitives + membership/invite RPC hardening. Continues in pfe_rls, on
# the Phase Q household Q_HH (USER_A owner, USER_B member) and USER_A's
# source Q_SRC_A.
# ===========================================================================
echo "=== Phase R: Spaces authz capabilities and audit ==="

# --- capability matrix ---------------------------------------------------

R_MATRIX_MISMATCHES="$(psql -d pfe_rls -t -A -c "
  with capabilities(capability) as (values
    ('space.manage_settings'), ('space.delete'),
    ('space.transfer_ownership'), ('members.manage'), ('budget.manage'),
    ('goal.manage'), ('rule.manage'), ('report.config'),
    ('category.manage'), ('transaction.create'),
    ('transaction.categorize'), ('audit.view')
  ), roles(role) as (values ('owner'), ('admin'), ('member'), ('viewer')),
  expected as (
    select role, capability,
      case
        when role = 'owner' then true
        when role = 'admin' then capability not in ('space.delete', 'space.transfer_ownership')
        when role = 'member' then capability in ('transaction.create', 'transaction.categorize')
        else false
      end as allowed
    from roles cross join capabilities
  )
  select count(*) from expected
  where public.space_role_has_capability('household', role, capability) is distinct from allowed;")"
R_UNKNOWN_OWNER="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'owner', 'capability.typo');")"
R_UNKNOWN_ADMIN="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'admin', 'capability.typo');")"
R_NULL_OWNER="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'owner', null);")"
if [ "$R_MATRIX_MISMATCHES" = "0" ] && [ "$R_UNKNOWN_OWNER" = "f" ] && [ "$R_UNKNOWN_ADMIN" = "f" ] && [ "$R_NULL_OWNER" = "f" ]; then
  pass "Phase R: all 48 household role/capability cells match the closed authorization matrix"
else
  fail "Phase R: closed capability matrix mismatch (cells=$R_MATRIX_MISMATCHES owner_unknown=$R_UNKNOWN_OWNER admin_unknown=$R_UNKNOWN_ADMIN owner_null=$R_NULL_OWNER)"
fi

R_OWNER_DELETE="$(as_user "$USER_A" "select public.has_space_capability('$Q_HH', 'space.delete');")"
R_MEMBER_BUDGET="$(as_user "$USER_B" "select public.has_space_capability('$Q_HH', 'budget.manage');")"
R_MEMBER_TXN="$(as_user "$USER_B" "select public.has_space_capability('$Q_HH', 'transaction.create');")"
R_NONMEMBER="$(as_user "$USER_B" "select public.has_space_capability('$WORKSPACE_A', 'transaction.create');")"
if [ "$R_OWNER_DELETE" = "t" ] && [ "$R_MEMBER_BUDGET" = "f" ] && [ "$R_MEMBER_TXN" = "t" ] && [ "$R_NONMEMBER" = "f" ]; then
  pass "Phase R: has_space_capability reflects the role matrix (owner:space.delete, member:transaction.create yes / budget.manage no, non-member:nothing)"
else
  fail "Phase R: capability matrix wrong (owner.delete=$R_OWNER_DELETE member.budget=$R_MEMBER_BUDGET member.txn=$R_MEMBER_TXN nonmember=$R_NONMEMBER)"
fi

R_HAS_UNKNOWN="$(as_user "$USER_A" "select public.has_space_capability('$Q_HH', 'capability.typo');")"
if [ "$R_HAS_UNKNOWN" = "f" ]; then
  pass "Phase R: has_space_capability fails closed for an unknown capability"
else
  fail "Phase R: an owner received an unknown capability (got $R_HAS_UNKNOWN)"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.space_member_capability_grants (workspace_id, user_id, capability) values ('$Q_HH', '$USER_B', 'capability.typo');" >/dev/null 2>$ARTIFACT_DIR/pfe_r_unknown_capability.log; then
  fail "Phase R: service_role inserted a capability outside the closed catalog"
else
  pass "Phase R: the grants table rejects capability names outside the catalog"
fi
rm -f $ARTIFACT_DIR/pfe_r_unknown_capability.log

# Exercise the matrix through real memberships, including Viewer and a
# suspended membership. Keep this household isolated from later fixtures.
R_MATRIX_HH="$(as_user "$USER_A" "select public.create_household_workspace('R Matrix Household');")"
R_ADMIN_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('r-matrix-admin@example.com') returning id;" | head -1)"
R_MEMBER_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('r-matrix-member@example.com') returning id;" | head -1)"
R_VIEWER_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('r-matrix-viewer@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$R_MATRIX_HH', '$R_ADMIN_USER', 'admin', 'active', now()), ('$R_MATRIX_HH', '$R_MEMBER_USER', 'member', 'active', now()), ('$R_MATRIX_HH', '$R_VIEWER_USER', 'viewer', 'active', now());" >/dev/null

R_OWNER_CAPS="$(as_user "$USER_A" "select count(*) from unnest(array['space.manage_settings','space.delete','space.transfer_ownership','members.manage','budget.manage','goal.manage','rule.manage','report.config','category.manage','transaction.create','transaction.categorize','audit.view']) c where public.has_space_capability('$R_MATRIX_HH', c);")"
R_ADMIN_CAPS="$(as_user "$R_ADMIN_USER" "select count(*) from unnest(array['space.manage_settings','space.delete','space.transfer_ownership','members.manage','budget.manage','goal.manage','rule.manage','report.config','category.manage','transaction.create','transaction.categorize','audit.view']) c where public.has_space_capability('$R_MATRIX_HH', c);")"
R_MEMBER_CAPS="$(as_user "$R_MEMBER_USER" "select count(*) from unnest(array['space.manage_settings','space.delete','space.transfer_ownership','members.manage','budget.manage','goal.manage','rule.manage','report.config','category.manage','transaction.create','transaction.categorize','audit.view']) c where public.has_space_capability('$R_MATRIX_HH', c);")"
R_VIEWER_CAPS="$(as_user "$R_VIEWER_USER" "select count(*) from unnest(array['space.manage_settings','space.delete','space.transfer_ownership','members.manage','budget.manage','goal.manage','rule.manage','report.config','category.manage','transaction.create','transaction.categorize','audit.view']) c where public.has_space_capability('$R_MATRIX_HH', c);")"
if [ "$R_OWNER_CAPS" = "12" ] && [ "$R_ADMIN_CAPS" = "10" ] && [ "$R_MEMBER_CAPS" = "2" ] && [ "$R_VIEWER_CAPS" = "0" ]; then
  pass "Phase R: active memberships expose 12/10/2/0 capabilities for owner/admin/member/viewer"
else
  fail "Phase R: membership capability totals wrong (owner=$R_OWNER_CAPS admin=$R_ADMIN_CAPS member=$R_MEMBER_CAPS viewer=$R_VIEWER_CAPS)"
fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.workspace_memberships set status = 'suspended' where workspace_id = '$R_MATRIX_HH' and user_id = '$R_MEMBER_USER';" >/dev/null
R_SUSPENDED_CAP="$(as_user "$R_MEMBER_USER" "select public.has_space_capability('$R_MATRIX_HH', 'transaction.create');")"
if [ "$R_SUSPENDED_CAP" = "f" ]; then
  pass "Phase R: suspending a membership removes its role capabilities immediately"
else
  fail "Phase R: a suspended member retained transaction.create"
fi

# --- per-member capability grant --------------------------------------

as_user "$USER_A" "select public.grant_space_capability('$Q_HH', '$USER_B', 'budget.manage');" >/dev/null
R_MEMBER_BUDGET_AFTER="$(as_user "$USER_B" "select public.has_space_capability('$Q_HH', 'budget.manage');")"
R_GRANT_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$Q_HH' and event_type = 'capability.granted';")"
if [ "$R_MEMBER_BUDGET_AFTER" = "t" ] && [ "$R_GRANT_AUDIT" = "1" ]; then
  pass "Phase R: grant_space_capability flips a member's capability on and writes one audit event"
else
  fail "Phase R: capability grant did not take effect (has=$R_MEMBER_BUDGET_AFTER audit=$R_GRANT_AUDIT)"
fi

# A plain member (no members.manage) cannot grant capabilities.
if as_user "$USER_B" "select public.grant_space_capability('$Q_HH', '$USER_B', 'rule.manage');" >/dev/null 2>$ARTIFACT_DIR/pfe_r_grant.log; then
  fail "Phase R: a member without members.manage granted a capability"
else
  pass "Phase R: grant_space_capability refuses a caller without members.manage"
fi
rm -f $ARTIFACT_DIR/pfe_r_grant.log

as_user "$USER_A" "select public.revoke_space_capability('$Q_HH', '$USER_B', 'budget.manage');" >/dev/null
R_MEMBER_BUDGET_REVOKED="$(as_user "$USER_B" "select public.has_space_capability('$Q_HH', 'budget.manage');")"
if [ "$R_MEMBER_BUDGET_REVOKED" = "f" ]; then
  pass "Phase R: revoke_space_capability removes the grant"
else
  fail "Phase R: capability still held after revoke (got $R_MEMBER_BUDGET_REVOKED)"
fi

# --- statement.generate capability (20261211000000) -------------------
# R_MEMBER_USER was suspended earlier in this block; re-activate so we test
# the member-role default, not the suspension.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.workspace_memberships set status = 'active' where workspace_id = '$R_MATRIX_HH' and user_id = '$R_MEMBER_USER';" >/dev/null
SG_MEMBER="$(as_user "$R_MEMBER_USER" "select public.has_space_capability('$R_MATRIX_HH', 'statement.generate');")"
SG_VIEWER_BEFORE="$(as_user "$R_VIEWER_USER" "select public.has_space_capability('$R_MATRIX_HH', 'statement.generate');")"
SG_PERSONAL_OWNER="$(as_user "$USER_A" "select public.has_space_capability('$WORKSPACE_A', 'statement.generate');")"
as_user "$USER_A" "select public.grant_space_capability('$R_MATRIX_HH', '$R_VIEWER_USER', 'statement.generate');" >/dev/null
SG_VIEWER_AFTER="$(as_user "$R_VIEWER_USER" "select public.has_space_capability('$R_MATRIX_HH', 'statement.generate');")"
if [ "$SG_MEMBER" = "t" ] && [ "$SG_VIEWER_BEFORE" = "f" ] && [ "$SG_VIEWER_AFTER" = "t" ] && [ "$SG_PERSONAL_OWNER" = "t" ]; then
  pass "Statements: statement.generate - member by role, viewer only by explicit grant, personal owner yes"
else
  fail "Statements: statement.generate capability wrong (member=$SG_MEMBER viewer_before=$SG_VIEWER_BEFORE viewer_after=$SG_VIEWER_AFTER personal_owner=$SG_PERSONAL_OWNER)"
fi

# --- audit vs activity visibility -----------------------------------

R_AUDIT_MEMBER="$(as_user "$USER_B" "select count(*) from public.space_audit_events where workspace_id = '$Q_HH';")"
R_AUDIT_OWNER="$(as_user "$USER_A" "select count(*) from public.space_audit_events where workspace_id = '$Q_HH';")"
if [ "$R_AUDIT_MEMBER" = "0" ] && [ "$R_AUDIT_OWNER" -ge "1" ]; then
  pass "Phase R: space_audit_events is owner/admin-readable only (a plain member sees none)"
else
  fail "Phase R: space_audit_events visibility wrong (member=$R_AUDIT_MEMBER owner=$R_AUDIT_OWNER)"
fi

R_ACTIVITY_MEMBER="$(as_user "$USER_B" "select count(*) from public.space_activity where workspace_id = '$Q_HH' and kind = 'space.created';")"
if [ "$R_ACTIVITY_MEMBER" = "1" ]; then
  pass "Phase R: create_household_workspace wrote a member-readable 'space.created' activity row"
else
  fail "Phase R: expected one member-visible space.created activity row, got $R_ACTIVITY_MEMBER"
fi

# --- internal helpers are not authenticated-callable -----------------

R_HELPERS_LOCKED=1
for fn in "record_space_audit_event('$Q_HH','x','y',null,null,null)" "record_space_activity('$Q_HH','x','y',null,null)"; do
  if as_user "$USER_A" "select public.$fn;" >/dev/null 2>&1; then R_HELPERS_LOCKED=0; fi
done
if [ "$R_HELPERS_LOCKED" = "1" ]; then
  pass "Phase R: record_space_audit_event / record_space_activity are not authenticated-callable (internal helpers)"
else
  fail "Phase R: an internal audit/activity helper was callable by an authenticated user"
fi

# --- invite hardening -------------------------------------------------

USER_R="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('r-invitee@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$Q_HH', 'r-invitee@example.com', 'member', 'r-token-hash-1', 'r-pref-1', '$USER_A');" >/dev/null

R_ACCEPT_WS="$(as_user "$USER_R" "select public.accept_workspace_invite('r-token-hash-1');")"
R_ACCEPTED_BY="$(psql -d pfe_rls -t -A -c "select count(*) from public.workspace_invites where token_hash = 'r-token-hash-1' and status = 'accepted' and accepted_by = '$USER_R';")"
R_JOIN_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$Q_HH' and event_type = 'member.joined_via_invite';")"
if [ "$R_ACCEPT_WS" = "$Q_HH" ] && [ "$R_ACCEPTED_BY" = "1" ] && [ "$R_JOIN_AUDIT" = "1" ]; then
  pass "Phase R: accept_workspace_invite records accepted_by and writes a member.joined_via_invite audit event"
else
  fail "Phase R: invite acceptance bookkeeping wrong (ws=$R_ACCEPT_WS accepted_by=$R_ACCEPTED_BY audit=$R_JOIN_AUDIT)"
fi

# Re-accepting the same (now non-pending) token is rejected.
if as_user "$USER_R" "select public.accept_workspace_invite('r-token-hash-1');" >/dev/null 2>$ARTIFACT_DIR/pfe_r_reaccept.log; then
  fail "Phase R: an already-accepted invite token was accepted a second time"
else
  pass "Phase R: accept_workspace_invite rejects an already-redeemed token"
fi
rm -f $ARTIFACT_DIR/pfe_r_reaccept.log

# A revoked invite cannot be accepted.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by, status) values ('$Q_HH', 'r2@example.com', 'member', 'r-token-hash-2', 'r-pref-2', '$USER_A', 'revoked');" >/dev/null
if as_user "$USER_R" "select public.accept_workspace_invite('r-token-hash-2');" >/dev/null 2>$ARTIFACT_DIR/pfe_r_revoked.log; then
  fail "Phase R: a revoked invite token was accepted"
else
  pass "Phase R: accept_workspace_invite rejects a revoked token"
fi
rm -f $ARTIFACT_DIR/pfe_r_revoked.log

# --- membership RPC hardening + post-removal access revocation --------

# Re-activate the Q_SRC_A -> Q_HH share so USER_B can see the household txn
# again, then remove USER_B and confirm the access is gone.
as_user "$USER_A" "select public.set_source_space_link_status('$Q_SRC_A', '$Q_HH', 'active');" >/dev/null
R_B_SEES_BEFORE_REMOVE="$(as_user "$USER_B" "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000ab';")"

R_MEMB_B="$(psql -d pfe_rls -t -A -c "select id from public.workspace_memberships where workspace_id = '$Q_HH' and user_id = '$USER_B' and status = 'active';" | head -1)"
as_user "$USER_A" "select public.remove_member('$R_MEMB_B');" >/dev/null
R_B_SEES_AFTER_REMOVE="$(as_user "$USER_B" "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000ab';")"
R_REMOVE_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$Q_HH' and event_type = 'member.removed' and resource_id = '$R_MEMB_B';")"
if [ "$R_B_SEES_BEFORE_REMOVE" = "1" ] && [ "$R_B_SEES_AFTER_REMOVE" = "0" ] && [ "$R_REMOVE_AUDIT" = "1" ]; then
  pass "Phase R: remove_member immediately revokes the removed member's Space access and writes a member.removed audit event"
else
  fail "Phase R: removal did not revoke access / audit (before=$R_B_SEES_BEFORE_REMOVE after=$R_B_SEES_AFTER_REMOVE audit=$R_REMOVE_AUDIT)"
fi

# The last-owner guard still holds after the re-issue.
R_MEMB_A="$(psql -d pfe_rls -t -A -c "select id from public.workspace_memberships where workspace_id = '$Q_HH' and user_id = '$USER_A' and role = 'owner' and status = 'active';" | head -1)"
if as_user "$USER_A" "select public.set_member_role('$R_MEMB_A', 'member');" >/dev/null 2>$ARTIFACT_DIR/pfe_r_lastowner.log; then
  fail "Phase R: the sole owner was allowed to demote themselves"
else
  pass "Phase R: set_member_role still refuses to demote the final owner (guard survived the re-issue)"
fi
rm -f $ARTIFACT_DIR/pfe_r_lastowner.log

# set_member_role writes an audit event (promote USER_R, still a member).
R_MEMB_R="$(psql -d pfe_rls -t -A -c "select id from public.workspace_memberships where workspace_id = '$Q_HH' and user_id = '$USER_R' and status = 'active';" | head -1)"
as_user "$USER_A" "select public.set_member_role('$R_MEMB_R', 'admin');" >/dev/null
R_ROLE_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$Q_HH' and event_type = 'member.role_changed' and resource_id = '$R_MEMB_R';")"
if [ "$R_ROLE_AUDIT" = "1" ]; then
  pass "Phase R: set_member_role writes a member.role_changed audit event"
else
  fail "Phase R: expected one member.role_changed audit event, got $R_ROLE_AUDIT"
fi

# service_role reads the audit trail unaffected by RLS.
R_SERVICE_AUDIT="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.space_audit_events where workspace_id = '$Q_HH';" | tail -1)"
if [ "$R_SERVICE_AUDIT" -ge "1" ]; then
  pass "Phase R: service_role reads space_audit_events unaffected by RLS"
else
  fail "Phase R: service_role could not read space_audit_events (got $R_SERVICE_AUDIT)"
fi

# ===========================================================================
# Phase S: the shared-ledger mutation RPCs - source sharing,
# per-transaction attribution, and cross-Space reallocation. Continues in
# pfe_rls on the Phase Q/R household Q_HH (USER_A owner, USER_R admin,
# USER_B removed), USER_A's source Q_SRC_A (actively shared into Q_HH),
# and the household transaction ...ab.
# ===========================================================================
echo "=== Phase S: shared-ledger mutation RPCs ==="

S_TXN="00000000-0000-0000-0000-0000000000ab"
S_D3="00000000-0000-0000-0000-0000000000d3"

# --- set_transaction_attribution: member --------------------------------

as_user "$USER_A" "select public.set_transaction_attribution('$S_TXN', 'member', '$USER_R', null);" >/dev/null
S_MEMBER_OK="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where id = '$S_TXN' and attribution_type = 'member' and attributed_user_id = '$USER_R' and allocation_status = 'allocated';")"
S_ATTR_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$Q_HH' and event_type = 'transaction.attribution_changed';")"
if [ "$S_MEMBER_OK" = "1" ] && [ "$S_ATTR_AUDIT" -ge "1" ]; then
  pass "Phase S: set_transaction_attribution('member') stamps attributed_user_id and writes an audit event"
else
  fail "Phase S: member attribution wrong (txn=$S_MEMBER_OK audit=$S_ATTR_AUDIT)"
fi

# --- set_transaction_attribution: split --------------------------------

as_user "$USER_A" "select public.set_transaction_attribution('$S_TXN', 'split', null, '[{\"user_id\":\"$USER_A\",\"share_bps\":4000},{\"user_id\":\"$USER_R\",\"share_bps\":6000}]'::jsonb);" >/dev/null
S_SPLIT_ROWS="$(psql -d pfe_rls -t -A -c "select coalesce(sum(share_bps),0) from public.transaction_member_attributions where transaction_id = '$S_TXN';")"
S_SPLIT_TYPE="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where id = '$S_TXN' and attribution_type = 'split' and attributed_user_id is null;")"
if [ "$S_SPLIT_ROWS" = "10000" ] && [ "$S_SPLIT_TYPE" = "1" ]; then
  pass "Phase S: set_transaction_attribution('split') writes basis-point rows totalling 10000 and clears attributed_user_id"
else
  fail "Phase S: split attribution wrong (bps_total=$S_SPLIT_ROWS type_ok=$S_SPLIT_TYPE)"
fi

# A split that does not total 10000 is rejected (deferrable trigger).
if as_user "$USER_A" "select public.set_transaction_attribution('$S_TXN', 'split', null, '[{\"user_id\":\"$USER_A\",\"share_bps\":3000},{\"user_id\":\"$USER_R\",\"share_bps\":6000}]'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_s_split.log; then
  fail "Phase S: a split totalling 9000 bps was accepted"
else
  pass "Phase S: a member-attribution split that does not total 10000 bps is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_s_split.log

# A split naming a non-member (USER_B was removed in Phase R) is rejected.
if as_user "$USER_A" "select public.set_transaction_attribution('$S_TXN', 'split', null, '[{\"user_id\":\"$USER_A\",\"share_bps\":5000},{\"user_id\":\"$USER_B\",\"share_bps\":5000}]'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_s_split2.log; then
  fail "Phase S: a split naming a non-member was accepted"
else
  pass "Phase S: a split naming a non-member of the Space is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_s_split2.log

# --- unassigned -> shared transitions clear the split rows -----------

as_user "$USER_A" "select public.set_transaction_attribution('$S_TXN', 'unassigned', null, null);" >/dev/null
as_user "$USER_A" "select public.set_transaction_attribution('$S_TXN', 'shared', null, null);" >/dev/null
S_SHARED_OK="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions t where t.id = '$S_TXN' and t.attribution_type = 'shared' and t.attributed_user_id is null;")"
S_SPLIT_CLEARED="$(psql -d pfe_rls -t -A -c "select count(*) from public.transaction_member_attributions where transaction_id = '$S_TXN';")"
if [ "$S_SHARED_OK" = "1" ] && [ "$S_SPLIT_CLEARED" = "0" ]; then
  pass "Phase S: switching a transaction to 'shared' clears any prior member-split rows"
else
  fail "Phase S: shared transition wrong (shared_ok=$S_SHARED_OK split_rows_left=$S_SPLIT_CLEARED)"
fi

# A user who cannot see the transaction cannot attribute it.
if as_user "$USER_B" "select public.set_transaction_attribution('$S_TXN', 'shared', null, null);" >/dev/null 2>$ARTIFACT_DIR/pfe_s_nonmember.log; then
  fail "Phase S: a non-member attributed a household transaction"
else
  pass "Phase S: set_transaction_attribution refuses a caller who cannot see the transaction"
fi
rm -f $ARTIFACT_DIR/pfe_s_nonmember.log

# Attribution is household-only.
if as_user "$USER_A" "select public.set_transaction_attribution('$S_D3', 'shared', null, null);" >/dev/null 2>$ARTIFACT_DIR/pfe_s_personal.log; then
  fail "Phase S: attribution was allowed on a personal-workspace transaction"
else
  pass "Phase S: set_transaction_attribution refuses a non-household transaction"
fi
rm -f $ARTIFACT_DIR/pfe_s_personal.log

# --- allocate_source_to_space -------------------------------------------

S_SRC2="$(as_user "$USER_A" "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_A', 'bank', 'bank_account', 'Alice BK', 'RWF') returning id;")"
S_HH2="$(as_user "$USER_A" "select public.create_household_workspace('Second Household');")"

# Accounts for the reallocation fixtures below (transactions.account_id is
# NOT NULL - Phase B backfill). One per workspace the fixtures touch.
S_ACCT_HH2="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$S_HH2', 'Alice BK (h2)', 'bank', 'RWF', '$S_SRC2') returning id;" | grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)"
S_ACCT_A="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$WORKSPACE_A', 'Alice BK (personal)', 'bank', 'RWF', '$S_SRC2') returning id;" | grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)"

as_user "$USER_A" "select public.allocate_source_to_space('$S_SRC2', '$S_HH2', 'share_account', true, now());" >/dev/null
S_LINK_OK="$(psql -d pfe_rls -t -A -c "select count(*) from public.source_space_links where financial_source_id = '$S_SRC2' and workspace_id = '$S_HH2' and status = 'active' and visibility_mode = 'share_account' and is_default_target;")"
S_CEILING="$(psql -d pfe_rls -t -A -c "select visibility_mode from public.financial_sources where id = '$S_SRC2';")"
S_SHARE_ACT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_activity where workspace_id = '$S_HH2' and kind = 'source.shared';")"
if [ "$S_LINK_OK" = "1" ] && [ "$S_CEILING" = "share_account" ] && [ "$S_SHARE_ACT" = "1" ]; then
  pass "Phase S: allocate_source_to_space creates the link, raises the source ceiling, and logs activity"
else
  fail "Phase S: allocate_source_to_space wrong (link=$S_LINK_OK ceiling=$S_CEILING activity=$S_SHARE_ACT)"
fi

# Only the source owner can share it.
if as_user "$USER_R" "select public.allocate_source_to_space('$S_SRC2', '$S_HH2', 'share_transactions', false, now());" >/dev/null 2>$ARTIFACT_DIR/pfe_s_alloc.log; then
  fail "Phase S: a non-owner shared a financial source into a Space"
else
  pass "Phase S: allocate_source_to_space refuses a non-owner of the source"
fi
rm -f $ARTIFACT_DIR/pfe_s_alloc.log

# Per-source sharing is household-only.
if as_user "$USER_A" "select public.allocate_source_to_space('$S_SRC2', '$WORKSPACE_A', 'share_transactions', false, now());" >/dev/null 2>$ARTIFACT_DIR/pfe_s_alloc2.log; then
  fail "Phase S: allocate_source_to_space accepted a personal-workspace target"
else
  pass "Phase S: allocate_source_to_space refuses a non-household target"
fi
rm -f $ARTIFACT_DIR/pfe_s_alloc2.log

# --- set_source_space_link_status -----------------------------------

as_user "$USER_A" "select public.set_source_space_link_status('$S_SRC2', '$S_HH2', 'paused');" >/dev/null
S_PAUSED="$(psql -d pfe_rls -t -A -c "select status from public.source_space_links where financial_source_id = '$S_SRC2' and workspace_id = '$S_HH2';")"
as_user "$USER_A" "select public.set_source_space_link_status('$S_SRC2', '$S_HH2', 'active');" >/dev/null
S_RESUMED="$(psql -d pfe_rls -t -A -c "select status from public.source_space_links where financial_source_id = '$S_SRC2' and workspace_id = '$S_HH2';")"
if [ "$S_PAUSED" = "paused" ] && [ "$S_RESUMED" = "active" ]; then
  pass "Phase S: set_source_space_link_status pauses and resumes a share link"
else
  fail "Phase S: link status transitions wrong (paused=$S_PAUSED resumed=$S_RESUMED)"
fi

# --- reallocate_transaction --------------------------------------------

# A transaction backed by S_SRC2, sitting in S_HH2, moves to USER_A's
# personal workspace (source visible there because USER_A owns it).
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000000ac', 'manual', '$S_SRC2', '$S_ACCT_HH2', '$S_HH2', 'merchant_payment', 'out', 'success', 9000, 0, now(), 'test');
" >/dev/null
as_user "$USER_A" "select public.reallocate_transaction('00000000-0000-0000-0000-0000000000ac', '$WORKSPACE_A');" >/dev/null
S_MOVED="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000ac' and workspace_id = '$WORKSPACE_A' and allocation_status = 'allocated' and attribution_type is null;")"
S_MOVE_OUT_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$S_HH2' and event_type = 'transaction.reallocated_out';")"
if [ "$S_MOVED" = "1" ] && [ "$S_MOVE_OUT_AUDIT" = "1" ]; then
  pass "Phase S: reallocate_transaction moves a transaction to another Space and audits both sides"
else
  fail "Phase S: reallocation wrong (moved=$S_MOVED out_audit=$S_MOVE_OUT_AUDIT)"
fi

# Reallocation refuses a transaction that carries Space-scoped derived data.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version) values
    ('00000000-0000-0000-0000-0000000000ad', 'manual', '$S_SRC2', '$S_ACCT_HH2', '$S_HH2', 'send_money', 'out', 'success', 5000, 0, now(), 'test'),
    ('00000000-0000-0000-0000-0000000000ae', 'manual', '$S_SRC2', '$S_ACCT_HH2', '$S_HH2', 'money_received', 'in', 'success', 5000, 0, now(), 'test');
  insert into public.transfer_links (workspace_id, out_transaction_id, in_transaction_id, status)
  values ('$S_HH2', '00000000-0000-0000-0000-0000000000ad', '00000000-0000-0000-0000-0000000000ae', 'linked');
" >/dev/null
if as_user "$USER_A" "select public.reallocate_transaction('00000000-0000-0000-0000-0000000000ad', '$WORKSPACE_A');" >/dev/null 2>$ARTIFACT_DIR/pfe_s_realloc.log; then
  fail "Phase S: a transaction with a linked transfer was reallocated"
else
  pass "Phase S: reallocate_transaction refuses a transaction that has a transfer link / split / goal / payment match"
fi
rm -f $ARTIFACT_DIR/pfe_s_realloc.log

# Reallocation into a household refuses a transaction dated before the share began.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000000af', 'manual', '$S_SRC2', '$S_ACCT_A', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 2500, 0, now() - interval '2 days', 'test');
" >/dev/null
if as_user "$USER_A" "select public.reallocate_transaction('00000000-0000-0000-0000-0000000000af', '$S_HH2');" >/dev/null 2>$ARTIFACT_DIR/pfe_s_retro.log; then
  fail "Phase S: a transaction predating the share link was moved into the household"
else
  pass "Phase S: reallocate_transaction enforces the no-retroactive-exposure boundary (effective_from)"
fi
rm -f $ARTIFACT_DIR/pfe_s_retro.log

# --- set_source_visibility narrowing cascades ----------------------

# USER_R can currently see the Q_HH transaction (Q_SRC_A shared into Q_HH).
S_R_BEFORE="$(as_user "$USER_R" "select count(*) from public.transactions where id = '$S_TXN';")"
as_user "$USER_A" "select public.set_source_visibility('$Q_SRC_A', 'personal_only');" >/dev/null
S_R_AFTER="$(as_user "$USER_R" "select count(*) from public.transactions where id = '$S_TXN';")"
S_LINK_REVOKED="$(psql -d pfe_rls -t -A -c "select status from public.source_space_links where financial_source_id = '$Q_SRC_A' and workspace_id = '$Q_HH';")"
S_CEIL2="$(psql -d pfe_rls -t -A -c "select visibility_mode from public.financial_sources where id = '$Q_SRC_A';")"
if [ "$S_R_BEFORE" = "1" ] && [ "$S_R_AFTER" = "0" ] && [ "$S_LINK_REVOKED" = "revoked" ] && [ "$S_CEIL2" = "personal_only" ]; then
  pass "Phase S: set_source_visibility('personal_only') revokes every share link and immediately cuts co-member access"
else
  fail "Phase S: visibility narrowing wrong (before=$S_R_BEFORE after=$S_R_AFTER link=$S_LINK_REVOKED ceiling=$S_CEIL2)"
fi

# --- Phase S PR2b: space_member_directory -----------------------------

# USER_A and USER_R are active members of Q_HH (USER_R was promoted to
# admin in the Phase R block); USER_B was removed.
S_DIR_MEMBER="$(as_user "$USER_A" "select count(*) from public.space_member_directory('$Q_HH');")"
S_DIR_HAS_R="$(as_user "$USER_A" "select count(*) from public.space_member_directory('$Q_HH') where user_id = '$USER_R';")"
S_DIR_NONMEMBER="$(as_user "$USER_B" "select count(*) from public.space_member_directory('$Q_HH');")"
if [ "$S_DIR_MEMBER" -ge "2" ] && [ "$S_DIR_HAS_R" = "1" ] && [ "$S_DIR_NONMEMBER" = "0" ]; then
  pass "Phase S PR2b: space_member_directory lists active co-members to a member, and nothing to a non-member"
else
  fail "Phase S PR2b: space_member_directory wrong (member_sees=$S_DIR_MEMBER has_R=$S_DIR_HAS_R nonmember_sees=$S_DIR_NONMEMBER)"
fi

# ===========================================================================
# Phase S PR2d: an Admin can manage members (workspace_invites RLS +
# set_member_role / remove_member re-issued to has_space_capability), while
# anything touching an Owner stays Owner-only. USER_R is an Admin of Q_HH
# (promoted in the Phase R block); USER_A is the sole Owner.
# ===========================================================================
echo "=== Phase S PR2d: Admin member management ==="

# An Admin can issue an invite (was Owner-only through Phase C).
D_INV="$(as_user "$USER_R" "insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$Q_HH', 'd-invitee@example.com', 'member', 'd-token-hash-1', 'd-pref-1', '$USER_R') returning id;")"
if [ -n "$D_INV" ]; then
  pass "Phase S PR2d: an Admin can create a workspace invite"
else
  fail "Phase S PR2d: an Admin was blocked from creating an invite"
fi

USER_D="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('d-invitee@example.com') returning id;" | head -1)"
as_user "$USER_D" "select public.accept_workspace_invite('d-token-hash-1');" >/dev/null
D_MEMB="$(psql -d pfe_rls -t -A -c "select id from public.workspace_memberships where workspace_id = '$Q_HH' and user_id = '$USER_D' and status = 'active';" | head -1)"

# An Admin can change a non-Owner member's role, and it is audited.
as_user "$USER_R" "select public.set_member_role('$D_MEMB', 'viewer');" >/dev/null
D_ROLE="$(psql -d pfe_rls -t -A -c "select role from public.workspace_memberships where id = '$D_MEMB';")"
D_ROLE_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$Q_HH' and event_type = 'member.role_changed' and resource_id = '$D_MEMB';")"
if [ "$D_ROLE" = "viewer" ] && [ "$D_ROLE_AUDIT" -ge "1" ]; then
  pass "Phase S PR2d: an Admin can change a non-Owner member's role (audited)"
else
  fail "Phase S PR2d: Admin role change wrong (role=$D_ROLE audit=$D_ROLE_AUDIT)"
fi

# An Admin cannot promote anyone to Owner.
if as_user "$USER_R" "select public.set_member_role('$D_MEMB', 'owner');" >/dev/null 2>$ARTIFACT_DIR/pfe_d_promote.log; then
  fail "Phase S PR2d: an Admin promoted a member to Owner"
else
  pass "Phase S PR2d: an Admin cannot promote a member to Owner"
fi
rm -f $ARTIFACT_DIR/pfe_d_promote.log

# An Admin cannot remove the Owner.
A_MEMB="$(psql -d pfe_rls -t -A -c "select id from public.workspace_memberships where workspace_id = '$Q_HH' and user_id = '$USER_A' and role = 'owner' and status = 'active';" | head -1)"
if as_user "$USER_R" "select public.remove_member('$A_MEMB');" >/dev/null 2>$ARTIFACT_DIR/pfe_d_rmowner.log; then
  fail "Phase S PR2d: an Admin removed the Owner"
else
  pass "Phase S PR2d: an Admin cannot remove an Owner"
fi
rm -f $ARTIFACT_DIR/pfe_d_rmowner.log

# An Admin can remove a plain member.
as_user "$USER_R" "select public.remove_member('$D_MEMB');" >/dev/null
D_STATUS="$(psql -d pfe_rls -t -A -c "select status from public.workspace_memberships where id = '$D_MEMB';")"
if [ "$D_STATUS" = "removed" ]; then
  pass "Phase S PR2d: an Admin can remove a non-Owner member"
else
  fail "Phase S PR2d: Admin removal of a member did not take effect (status=$D_STATUS)"
fi

# A plain member still cannot manage members. Bring one in via USER_D's
# re-invite path is spent; use a fresh invite + user.
as_user "$USER_R" "insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$Q_HH', 'e-invitee@example.com', 'member', 'e-token-hash-1', 'e-pref-1', '$USER_R');" >/dev/null
USER_E="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('e-invitee@example.com') returning id;" | head -1)"
as_user "$USER_E" "select public.accept_workspace_invite('e-token-hash-1');" >/dev/null
if as_user "$USER_E" "insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$Q_HH', 'x@example.com', 'member', 'x-hash', 'x-pref', '$USER_E');" >/dev/null 2>$ARTIFACT_DIR/pfe_e_inv.log; then
  fail "Phase S PR2d: a plain member created an invite"
else
  pass "Phase S PR2d: a plain member still cannot create invites (members.manage required)"
fi
rm -f $ARTIFACT_DIR/pfe_e_inv.log

# The last-owner guard survives the re-issue.
if as_user "$USER_A" "select public.set_member_role('$A_MEMB', 'member');" >/dev/null 2>$ARTIFACT_DIR/pfe_d_lastowner.log; then
  fail "Phase S PR2d: the sole Owner demoted themselves after the re-issue"
else
  pass "Phase S PR2d: set_member_role still refuses to demote the final Owner"
fi
rm -f $ARTIFACT_DIR/pfe_d_lastowner.log

# ===========================================================================
# Phase T PR1: notification-preference resolution. should_notify() +
# notification_event_catalog(). Continues in pfe_rls on Q_HH - USER_E is
# an active member (joined via invite in the PR2d block), USER_B is not.
# ===========================================================================
echo "=== Phase T PR1: notification-preference resolution ==="

# should_notify is server-only since 20270413000000 (auth_session.sh checks the refusal).
as_server() { psql -d pfe_rls -t -A -q -c "set role service_role; $1" | tail -1; }

# A non-member is never notified.
T_NONMEMBER="$(as_server "select public.should_notify('$Q_HH', '$USER_B', 'budget.exceeded', 'in_app');")"
# A member with no stored preference gets the event/channel default.
T_DEFAULT_ON="$(as_server "select public.should_notify('$Q_HH', '$USER_E', 'budget.exceeded', 'in_app');")"
T_DEFAULT_OFF="$(as_server "select public.should_notify('$Q_HH', '$USER_E', 'budget.threshold_75', 'in_app');")"
if [ "$T_NONMEMBER" = "f" ] && [ "$T_DEFAULT_ON" = "t" ] && [ "$T_DEFAULT_OFF" = "f" ]; then
  pass "Phase T PR1: should_notify is false for a non-member, and follows the event/channel default for a member with no stored preference"
else
  fail "Phase T PR1: should_notify defaults wrong (nonmember=$T_NONMEMBER default_on=$T_DEFAULT_ON default_off=$T_DEFAULT_OFF)"
fi

# A stored preference overrides the default.
as_user "$USER_E" "insert into public.space_member_notification_prefs (workspace_id, user_id, event_key, channel, enabled) values ('$Q_HH', '$USER_E', 'budget.exceeded', 'in_app', false);" >/dev/null
T_OVERRIDE="$(as_server "select public.should_notify('$Q_HH', '$USER_E', 'budget.exceeded', 'in_app');")"
if [ "$T_OVERRIDE" = "f" ]; then
  pass "Phase T PR1: a member's stored preference overrides the default"
else
  fail "Phase T PR1: stored preference not honoured (got $T_OVERRIDE)"
fi

# A security-notable event cannot be suppressed - even with a disabling row.
T_SEC_DEFAULT="$(as_server "select public.should_notify('$Q_HH', '$USER_E', 'owner.transferred', 'email');")"
as_user "$USER_E" "insert into public.space_member_notification_prefs (workspace_id, user_id, event_key, channel, enabled) values ('$Q_HH', '$USER_E', 'owner.transferred', 'email', false);" >/dev/null
T_SEC_FORCED="$(as_server "select public.should_notify('$Q_HH', '$USER_E', 'owner.transferred', 'email');")"
if [ "$T_SEC_DEFAULT" = "t" ] && [ "$T_SEC_FORCED" = "t" ]; then
  pass "Phase T PR1: a security-notable event stays on regardless of a disabling preference row"
else
  fail "Phase T PR1: security-notable override wrong (default=$T_SEC_DEFAULT with_disabling_row=$T_SEC_FORCED)"
fi

# The catalog is populated and includes a known event.
T_CATALOG="$(as_user "$USER_E" "select count(*) from public.notification_event_catalog();")"
T_CATALOG_HAS="$(as_user "$USER_E" "select count(*) from public.notification_event_catalog() where event_key = 'budget.exceeded' and security_notable = false;")"
if [ "$T_CATALOG" -ge "8" ] && [ "$T_CATALOG_HAS" = "1" ]; then
  pass "Phase T PR1: notification_event_catalog returns the configurable events"
else
  fail "Phase T PR1: notification_event_catalog wrong (count=$T_CATALOG has_budget_exceeded=$T_CATALOG_HAS)"
fi

# Insight notifications (20261209000000): the new event is registered, and
# note_insight_change() enqueues once on a signature change then
# rate-limits a same-window repeat.
T_INSIGHT_EVENT="$(as_user "$USER_E" "select count(*) from public.notification_event_catalog() where event_key = 'insight.forecast_update' and default_in_app = true and security_notable = false;")"
if [ "$T_INSIGHT_EVENT" = "1" ]; then
  pass "Insight notifications: insight.forecast_update is in the catalog (in-app default on, not security-notable)"
else
  fail "Insight notifications: insight.forecast_update missing/misconfigured in the catalog (got $T_INSIGHT_EVENT)"
fi

T_INSIGHT_FIRST="$(as_user "$USER_E" "select public.note_insight_change('$Q_HH', 'sig-1', 'Heads up test', 'body');")"
T_INSIGHT_SECOND="$(as_user "$USER_E" "select public.note_insight_change('$Q_HH', 'sig-2', 'Different test', 'body');")"
T_INSIGHT_SAME="$(as_user "$USER_E" "select public.note_insight_change('$Q_HH', 'sig-2', 'Different test', 'body');")"
T_INSIGHT_NOTIFS="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where event_key = 'insight.forecast_update';")"
if [ "$T_INSIGHT_FIRST" = "t" ] && [ "$T_INSIGHT_SECOND" = "f" ] && [ "$T_INSIGHT_SAME" = "f" ] && [ "$T_INSIGHT_NOTIFS" = "1" ]; then
  pass "Insight notifications: note_insight_change enqueues once, then rate-limits within the 12h window"
else
  fail "Insight notifications: note_insight_change wrong (first=$T_INSIGHT_FIRST second=$T_INSIGHT_SECOND same=$T_INSIGHT_SAME notif_rows=$T_INSIGHT_NOTIFS)"
fi

# The change held back by the window (sig-2) is not lost: it is sent once the window ends (20270315000800).
psql -d pfe_rls -q -c "update public.user_insight_state set last_notified_at = now() - interval '13 hours' where user_id = '$USER_E' and workspace_id = '$Q_HH';"
T_INSIGHT_LATER="$(as_user "$USER_E" "select public.note_insight_change('$Q_HH', 'sig-2', 'Different test', 'body');")"
T_INSIGHT_AGAIN="$(as_user "$USER_E" "select public.note_insight_change('$Q_HH', 'sig-2', 'Different test', 'body');")"
if [ "$T_INSIGHT_LATER" = "t" ] && [ "$T_INSIGHT_AGAIN" = "f" ]; then
  pass "Insight notifications: a change inside the 12h window is sent after it, once"
else
  fail "Insight notifications: a change inside the 12h window was lost (later=$T_INSIGHT_LATER again=$T_INSIGHT_AGAIN)"
fi

# A non-member is refused.
if as_user "$USER_B" "select public.note_insight_change('$Q_HH', 'sig-x', 'x', 'x');" >/dev/null 2>$ARTIFACT_DIR/pfe_insight_forbidden.log; then
  fail "Insight notifications: a non-member called note_insight_change"
else
  pass "Insight notifications: note_insight_change refuses a non-member"
fi
rm -f $ARTIFACT_DIR/pfe_insight_forbidden.log

# ===========================================================================
# Phase T PR2: budget threshold-crossing state. record_budget_threshold_
# crossing() returns a bucket name only on an upward crossing (one alert
# per crossing, not per transaction). Service-role-only.
# ===========================================================================
echo "=== Phase T PR2: budget threshold-crossing state ==="

T2_BUDGET="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.budgets (workspace_id, name, currency, period_start, period_end, income_amount_minor, normalized_monthly_income_minor, normalized_annual_income_minor, income_frequency) values ('$Q_HH', 'T2 Threshold Budget', 'RWF', '2026-08-01', '2026-08-31', 100000, 100000, 1200000, 'monthly') returning id;" | grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)"

cross() {
  psql -d pfe_rls -t -A -c "set role service_role; select coalesce(public.record_budget_threshold_crossing('$T2_BUDGET', '__total__', $1), 'NULL');" | tail -1
}

T2_A="$(cross 50)"    # ok -> ok
T2_B="$(cross 80)"    # ok -> watch (upward)
T2_C="$(cross 82)"    # watch -> watch (no re-alert)
T2_D="$(cross 95)"    # watch -> at_risk (upward)
T2_E="$(cross 60)"    # at_risk -> ok (downward, silent)
T2_F="$(cross 92)"    # ok -> at_risk (re-crossing after a drop)
T2_FINAL="$(psql -d pfe_rls -t -A -c "select last_bucket from public.budget_threshold_state where budget_id = '$T2_BUDGET' and scope = '__total__';")"

if [ "$T2_A" = "NULL" ] && [ "$T2_B" = "watch" ] && [ "$T2_C" = "NULL" ] && [ "$T2_D" = "at_risk" ] && [ "$T2_E" = "NULL" ] && [ "$T2_F" = "at_risk" ] && [ "$T2_FINAL" = "at_risk" ]; then
  pass "Phase T PR2: record_budget_threshold_crossing alerts once per upward crossing, stays quiet within a bucket, and re-alerts after a drop"
else
  fail "Phase T PR2: crossing sequence wrong (50=$T2_A 80=$T2_B 82=$T2_C 95=$T2_D 60=$T2_E 92=$T2_F final=$T2_FINAL)"
fi

# Not authenticated-callable.
if as_user "$USER_A" "select public.record_budget_threshold_crossing('$T2_BUDGET', '__total__', 100);" >/dev/null 2>$ARTIFACT_DIR/pfe_t2.log; then
  fail "Phase T PR2: record_budget_threshold_crossing was callable by an authenticated user"
else
  pass "Phase T PR2: record_budget_threshold_crossing is service-role-only"
fi
rm -f $ARTIFACT_DIR/pfe_t2.log

# ===========================================================================
# Phase T PR3: shared goals. financial_goals writes move to goal.manage
# (an Admin can now manage goals); any member can contribute;
# goal_participants + goal_progress. Continues in pfe_rls on Q_HH -
# USER_A owner, USER_R admin, USER_E member, USER_B non-member.
# ===========================================================================
echo "=== Phase T PR3: shared goals ==="

# An Admin can create a household goal (was Owner-only through Phase D).
T3_GOAL="$(as_user "$USER_R" "insert into public.financial_goals (workspace_id, goal_type, name, currency, target_amount_minor, target_date) values ('$Q_HH', 'general_savings', 'T3 Emergency Fund', 'RWF', 1000000, (current_date + 60)) returning id;")"
if [ -n "$T3_GOAL" ]; then
  pass "Phase T PR3: an Admin can create a goal in a household (goal.manage, not Owner-only)"
else
  fail "Phase T PR3: an Admin was blocked from creating a goal"
fi

# A plain member cannot create a goal.
if as_user "$USER_E" "insert into public.financial_goals (workspace_id, goal_type, name, currency, target_amount_minor) values ('$Q_HH', 'general_savings', 'Nope', 'RWF', 500000);" >/dev/null 2>$ARTIFACT_DIR/pfe_t3_goal.log; then
  fail "Phase T PR3: a plain member created a goal"
else
  pass "Phase T PR3: a plain member cannot create a goal"
fi
rm -f $ARTIFACT_DIR/pfe_t3_goal.log

# A plain member CAN contribute to a goal.
as_user "$USER_E" "insert into public.goal_contributions (goal_id, workspace_id, amount_minor, source) values ('$T3_GOAL', '$Q_HH', 200000, 'manual');" >/dev/null
T3_CURRENT="$(psql -d pfe_rls -t -A -c "select current_amount_minor from public.financial_goals where id = '$T3_GOAL';")"
if [ "$T3_CURRENT" = "200000" ]; then
  pass "Phase T PR3: any member can record a goal contribution"
else
  fail "Phase T PR3: member contribution not reflected (current=$T3_CURRENT)"
fi

# set_goal_participants: Admin sets the participant list; audited.
as_user "$USER_R" "select public.set_goal_participants('$T3_GOAL', array['$USER_A', '$USER_E']::uuid[]);" >/dev/null
T3_PART_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.goal_participants where goal_id = '$T3_GOAL';")"
T3_PART_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$Q_HH' and event_type = 'goal.participants_changed' and resource_id = '$T3_GOAL';")"
if [ "$T3_PART_COUNT" = "2" ] && [ "$T3_PART_AUDIT" -ge "1" ]; then
  pass "Phase T PR3: set_goal_participants replaces the participant set and writes an audit event"
else
  fail "Phase T PR3: participant set wrong (count=$T3_PART_COUNT audit=$T3_PART_AUDIT)"
fi

# A non-member cannot be named a participant.
if as_user "$USER_R" "select public.set_goal_participants('$T3_GOAL', array['$USER_A', '$USER_B']::uuid[]);" >/dev/null 2>$ARTIFACT_DIR/pfe_t3_part.log; then
  fail "Phase T PR3: a non-member was added as a goal participant"
else
  pass "Phase T PR3: set_goal_participants rejects a non-member"
fi
rm -f $ARTIFACT_DIR/pfe_t3_part.log

# A plain member cannot set participants.
if as_user "$USER_E" "select public.set_goal_participants('$T3_GOAL', array['$USER_E']::uuid[]);" >/dev/null 2>$ARTIFACT_DIR/pfe_t3_part2.log; then
  fail "Phase T PR3: a plain member set goal participants"
else
  pass "Phase T PR3: set_goal_participants refuses a caller without goal.manage"
fi
rm -f $ARTIFACT_DIR/pfe_t3_part2.log

# goal_progress: a member reads the computed metrics; a non-member gets nothing.
T3_PROG="$(as_user "$USER_E" "select current_minor || '/' || pct_complete from public.goal_progress('$T3_GOAL');")"
T3_PROG_NONMEMBER="$(as_user "$USER_B" "select count(*) from public.goal_progress('$T3_GOAL');")"
if [ "$T3_PROG" = "200000/20.0" ] && [ "$T3_PROG_NONMEMBER" = "0" ]; then
  pass "Phase T PR3: goal_progress returns the computed metrics to a member and nothing to a non-member"
else
  fail "Phase T PR3: goal_progress wrong (member='$T3_PROG' nonmember_rows=$T3_PROG_NONMEMBER)"
fi

# ===========================================================================
# Phase T PR4: Space category vocabulary. workspace_categories writes go
# through upsert_workspace_category / set_workspace_category_archived
# (category.manage-gated, audited); direct authenticated writes are gone.
# Q_HH: USER_A owner, USER_R admin, USER_E member.
# ===========================================================================
echo "=== Phase T PR4: Space category vocabulary ==="

# An Admin can add a Space category via the RPC; it's audited.
as_user "$USER_R" "select public.upsert_workspace_category('$Q_HH', 'weekend_food', 'Weekend food', null);" >/dev/null
T4_ADDED="$(psql -d pfe_rls -t -A -c "select count(*) from public.workspace_categories where workspace_id = '$Q_HH' and key = 'weekend_food' and label = 'Weekend food' and not is_archived;")"
T4_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$Q_HH' and event_type = 'category.upserted';")"
if [ "$T4_ADDED" = "1" ] && [ "$T4_AUDIT" -ge "1" ]; then
  pass "Phase T PR4: upsert_workspace_category adds a category and writes an audit event"
else
  fail "Phase T PR4: category upsert wrong (added=$T4_ADDED audit=$T4_AUDIT)"
fi

# A plain member cannot.
if as_user "$USER_E" "select public.upsert_workspace_category('$Q_HH', 'nope', 'Nope', null);" >/dev/null 2>$ARTIFACT_DIR/pfe_t4_m.log; then
  fail "Phase T PR4: a plain member added a Space category"
else
  pass "Phase T PR4: upsert_workspace_category refuses a caller without category.manage"
fi
rm -f $ARTIFACT_DIR/pfe_t4_m.log

# A malformed key is rejected.
if as_user "$USER_R" "select public.upsert_workspace_category('$Q_HH', 'Bad Key!', 'Bad', null);" >/dev/null 2>$ARTIFACT_DIR/pfe_t4_k.log; then
  fail "Phase T PR4: a malformed category key was accepted"
else
  pass "Phase T PR4: upsert_workspace_category validates the key format"
fi
rm -f $ARTIFACT_DIR/pfe_t4_k.log

# Direct authenticated writes to workspace_categories are gone (RPC-only).
if as_user "$USER_R" "insert into public.workspace_categories (workspace_id, key, label) values ('$Q_HH', 'direct', 'Direct');" >/dev/null 2>$ARTIFACT_DIR/pfe_t4_d.log; then
  fail "Phase T PR4: an Admin wrote workspace_categories directly (should be RPC-only now)"
else
  pass "Phase T PR4: direct authenticated writes to workspace_categories are revoked"
fi
rm -f $ARTIFACT_DIR/pfe_t4_d.log

# Archive then restore; re-upserting an archived key un-archives it.
as_user "$USER_R" "select public.set_workspace_category_archived('$Q_HH', 'weekend_food', true);" >/dev/null
T4_ARCHIVED="$(psql -d pfe_rls -t -A -c "select is_archived from public.workspace_categories where workspace_id = '$Q_HH' and key = 'weekend_food';")"
as_user "$USER_R" "select public.upsert_workspace_category('$Q_HH', 'weekend_food', 'Weekend food', null);" >/dev/null
T4_UNARCHIVED="$(psql -d pfe_rls -t -A -c "select is_archived from public.workspace_categories where workspace_id = '$Q_HH' and key = 'weekend_food';")"
if [ "$T4_ARCHIVED" = "t" ] && [ "$T4_UNARCHIVED" = "f" ]; then
  pass "Phase T PR4: a category can be archived, and re-upserting its key restores it"
else
  fail "Phase T PR4: archive/restore wrong (archived=$T4_ARCHIVED after_reupsert=$T4_UNARCHIVED)"
fi

# A member can still read the Space's category list.
T4_MEMBER_SEES="$(as_user "$USER_E" "select count(*) from public.workspace_categories where workspace_id = '$Q_HH';")"
if [ "$T4_MEMBER_SEES" -ge "1" ]; then
  pass "Phase T PR4: any member can read the Space's category vocabulary"
else
  fail "Phase T PR4: a member could not read workspace_categories (got $T4_MEMBER_SEES)"
fi

# ===========================================================================
# Phase U PR1: ingestion routing + duplicate-detection primitives.
# compute_transaction_fingerprint / resolve_ingestion_target (ingestion-
# only) and transaction_duplicate_candidates / merge_duplicate_transaction
# (review UI). Continues in pfe_rls - USER_A owns WORKSPACE_A (personal);
# Q_HH is the Phase Q household; USER_B is not a member of either.
# ===========================================================================
echo "=== Phase U PR1: ingestion + dedup primitives ==="

# --- compute_transaction_fingerprint: deterministic --------------------

U_FP1="$(psql -d pfe_rls -t -A -c "set role service_role; select public.compute_transaction_fingerprint('mtn_momo', '250-788-***-482', 15000, 'rwf', 'OUT', '  Simba  Supermarket ', '2026-08-27T18:42:11Z'::timestamptz);")"
U_FP2="$(psql -d pfe_rls -t -A -c "set role service_role; select public.compute_transaction_fingerprint('mtn_momo', '250788482', 15000, 'RWF', 'out', 'Simba Supermarket', '2026-08-27T18:42:49Z'::timestamptz);")"
U_FP3="$(psql -d pfe_rls -t -A -c "set role service_role; select public.compute_transaction_fingerprint('mtn_momo', '250788482', 16000, 'RWF', 'out', 'Simba Supermarket', '2026-08-27T18:42:11Z'::timestamptz);")"
if [ -n "$U_FP1" ] && [ "$U_FP1" = "$U_FP2" ] && [ "$U_FP1" != "$U_FP3" ]; then
  pass "Phase U PR1: compute_transaction_fingerprint normalises punctuation/case/whitespace and rounds to the minute, but a different amount changes it"
else
  fail "Phase U PR1: fingerprint wrong (fp1='$U_FP1' fp2='$U_FP2' fp3='$U_FP3')"
fi

# --- resolve_ingestion_target ----------------------------------------

U_SRC="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_A', 'mtn_momo', 'mobile_money', 'Alice MoMo (U)', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
U_ACCT="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$WORKSPACE_A', 'Alice MoMo acct (U)', 'mtn_momo', 'RWF', '$U_SRC') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
U_CONN="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.ingestion_connections (workspace_id, account_id, label, credential_hash, credential_prefix, created_by) values ('$WORKSPACE_A', '$U_ACCT', 'Alice phone (U)', 'u-cred-hash-1', 'pfe_uuuu', '$USER_A') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"

U_TGT_DEFAULT="$(psql -d pfe_rls -t -A -c "set role service_role; select workspace_id || ',' || financial_source_id from public.resolve_ingestion_target('$U_CONN', now());" | tail -1)"
# Now point the source's default target at the household, with a window
# that opened a day ago.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.source_space_links (financial_source_id, workspace_id, visibility_mode, is_default_target, status, effective_from) values ('$U_SRC', '$Q_HH', 'share_transactions', true, 'active', now() - interval '1 day');" >/dev/null
U_TGT_LINK="$(psql -d pfe_rls -t -A -c "set role service_role; select workspace_id || ',' || financial_source_id from public.resolve_ingestion_target('$U_CONN', now());" | tail -1)"
U_TGT_RETRO="$(psql -d pfe_rls -t -A -c "set role service_role; select workspace_id || ',' || financial_source_id from public.resolve_ingestion_target('$U_CONN', now() - interval '2 days');" | tail -1)"

if [ "$U_TGT_DEFAULT" = "$WORKSPACE_A,$U_SRC" ] && [ "$U_TGT_LINK" = "$Q_HH,$U_SRC" ] && [ "$U_TGT_RETRO" = "$WORKSPACE_A,$U_SRC" ]; then
  pass "Phase U PR1: resolve_ingestion_target routes to the connection's workspace by default, to an opened is_default_target link otherwise, and never before the link's effective_from"
else
  fail "Phase U PR1: routing wrong (default=$U_TGT_DEFAULT link=$U_TGT_LINK retro=$U_TGT_RETRO)"
fi

# --- duplicate candidates + merge ----------------------------------

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, dedupe_fingerprint) values
    ('00000000-0000-0000-0000-0000000000c7', 'manual', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 15000, 0, now(), 'test', 'u-fp-dup-1'),
    ('00000000-0000-0000-0000-0000000000c8', 'manual', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 15000, 0, now(), 'test', 'u-fp-dup-1');
" >/dev/null

U_CAND_BEFORE="$(as_user "$USER_A" "select count(*) from public.transaction_duplicate_candidates('u-fp-dup-1', '00000000-0000-0000-0000-0000000000c7');")"
as_user "$USER_A" "select public.merge_duplicate_transaction('00000000-0000-0000-0000-0000000000c8', '00000000-0000-0000-0000-0000000000c7');" >/dev/null
U_MERGED="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000c8' and dedupe_state = 'merged' and merged_into_transaction_id = '00000000-0000-0000-0000-0000000000c7';")"
U_MERGE_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type = 'transaction.duplicate_merged' and resource_id = '00000000-0000-0000-0000-0000000000c8';")"
U_CAND_AFTER="$(as_user "$USER_A" "select count(*) from public.transaction_duplicate_candidates('u-fp-dup-1', '00000000-0000-0000-0000-0000000000c7');")"

if [ "$U_CAND_BEFORE" = "1" ] && [ "$U_MERGED" = "1" ] && [ "$U_MERGE_AUDIT" = "1" ] && [ "$U_CAND_AFTER" = "0" ]; then
  pass "Phase U PR1: a duplicate is found, merged (row kept, state='merged', audited), then no longer a candidate"
else
  fail "Phase U PR1: dedup flow wrong (before=$U_CAND_BEFORE merged=$U_MERGED audit=$U_MERGE_AUDIT after=$U_CAND_AFTER)"
fi

# The merged row still exists (evidence preserved).
U_ROW_KEPT="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where id = '00000000-0000-0000-0000-0000000000c8';")"
if [ "$U_ROW_KEPT" = "1" ]; then
  pass "Phase U PR1: merge_duplicate_transaction never deletes the duplicate row"
else
  fail "Phase U PR1: the merged duplicate row was removed"
fi

# A non-member cannot merge.
if as_user "$USER_B" "select public.merge_duplicate_transaction('00000000-0000-0000-0000-0000000000c7', '00000000-0000-0000-0000-0000000000c8');" >/dev/null 2>$ARTIFACT_DIR/pfe_u_merge.log; then
  fail "Phase U PR1: a non-member merged transactions"
else
  pass "Phase U PR1: merge_duplicate_transaction refuses a caller without transaction.categorize"
fi
rm -f $ARTIFACT_DIR/pfe_u_merge.log

# ===========================================================================
# Phase U PR3: space_duplicate_review (the review feed) +
# dismiss_possible_duplicate ("not a duplicate"). Still in pfe_rls -
# USER_A owns WORKSPACE_A, USER_B is not a member. Seeds a fresh cluster
# (fp 'u-fp-pr3'): fa already in the ledger (unique), fb just ingested and
# flagged (possible_duplicate), fc a second flagged row for the permission
# check.
# ===========================================================================
echo "=== Phase U PR3: duplicate review + dismiss ==="
# Earlier fixtures typed and captured the same amount on one account, which
# 20270410000050 rightly offers for review; settle that card so the counts
# below see only this section's cluster.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.transactions set dedupe_state = 'unique' where similar_transaction_id is not null and dedupe_state = 'possible_duplicate';" >/dev/null

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, dedupe_fingerprint, dedupe_state) values
    ('00000000-0000-0000-0000-0000000000fa', 'manual', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 8000, 0, now() - interval '3 minutes', 'test', 'u-fp-pr3', 'unique'),
    ('00000000-0000-0000-0000-0000000000fb', 'manual', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 8000, 0, now(), 'test', 'u-fp-pr3', 'possible_duplicate'),
    ('00000000-0000-0000-0000-0000000000fc', 'manual', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 8000, 0, now(), 'test', 'u-fp-pr3', 'possible_duplicate');
" >/dev/null

# The feed returns the whole cluster (all 3 non-merged rows sharing the
# flagged fingerprint), and nothing from clusters with no possible_duplicate
# (the PR1 'u-fp-dup-1' cluster: one unique + one merged).
U_PR3_ROWS="$(as_user "$USER_A" "select count(*) from public.space_duplicate_review('$WORKSPACE_A');")"
U_PR3_CLUSTER="$(as_user "$USER_A" "select count(*) from public.space_duplicate_review('$WORKSPACE_A') where fingerprint = 'u-fp-pr3';")"
U_PR3_MERGED_HIDDEN="$(as_user "$USER_A" "select count(*) from public.space_duplicate_review('$WORKSPACE_A') where transaction_id = '00000000-0000-0000-0000-0000000000c8';")"
if [ "$U_PR3_ROWS" = "3" ] && [ "$U_PR3_CLUSTER" = "3" ] && [ "$U_PR3_MERGED_HIDDEN" = "0" ]; then
  pass "Phase U PR3: space_duplicate_review returns the full flagged cluster, excludes merged rows, and skips clusters with no possible_duplicate"
else
  fail "Phase U PR3: review feed wrong (rows=$U_PR3_ROWS cluster=$U_PR3_CLUSTER merged_hidden=$U_PR3_MERGED_HIDDEN)"
fi

# A non-member sees nothing.
U_PR3_NONMEMBER="$(as_user "$USER_B" "select count(*) from public.space_duplicate_review('$WORKSPACE_A');")"
if [ "$U_PR3_NONMEMBER" = "0" ]; then
  pass "Phase U PR3: space_duplicate_review returns nothing to a non-member"
else
  fail "Phase U PR3: a non-member saw $U_PR3_NONMEMBER review row(s)"
fi

# Dismiss fb: possible_duplicate -> unique, audited. The cluster stays
# visible in full (fa + fb + fc = 3) because fc is still flagged - a
# reviewer working a cluster keeps seeing every member, including one just
# marked "not a duplicate".
as_user "$USER_A" "select public.dismiss_possible_duplicate('00000000-0000-0000-0000-0000000000fb');" >/dev/null
U_PR3_FB_STATE="$(psql -d pfe_rls -t -A -c "select dedupe_state from public.transactions where id = '00000000-0000-0000-0000-0000000000fb';")"
U_PR3_DISMISS_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type = 'transaction.duplicate_dismissed' and resource_id = '00000000-0000-0000-0000-0000000000fb';")"
U_PR3_ROWS_AFTER="$(as_user "$USER_A" "select count(*) from public.space_duplicate_review('$WORKSPACE_A');")"
if [ "$U_PR3_FB_STATE" = "unique" ] && [ "$U_PR3_DISMISS_AUDIT" = "1" ] && [ "$U_PR3_ROWS_AFTER" = "3" ]; then
  pass "Phase U PR3: dismiss_possible_duplicate moves the row to unique, audits it, and the still-flagged cluster stays visible in full"
else
  fail "Phase U PR3: dismiss wrong (fb_state=$U_PR3_FB_STATE audit=$U_PR3_DISMISS_AUDIT rows_after=$U_PR3_ROWS_AFTER)"
fi

# Dismissing a row that is not possible_duplicate is refused (fa is unique).
if as_user "$USER_A" "select public.dismiss_possible_duplicate('00000000-0000-0000-0000-0000000000fa');" >/dev/null 2>$ARTIFACT_DIR/pfe_u_pr3.log; then
  fail "Phase U PR3: dismiss_possible_duplicate accepted a non-possible_duplicate row"
else
  pass "Phase U PR3: dismiss_possible_duplicate refuses any row not in possible_duplicate state"
fi

# A non-member cannot dismiss the still-flagged fc.
if as_user "$USER_B" "select public.dismiss_possible_duplicate('00000000-0000-0000-0000-0000000000fc');" >/dev/null 2>$ARTIFACT_DIR/pfe_u_pr3.log; then
  fail "Phase U PR3: a non-member dismissed a possible duplicate"
else
  pass "Phase U PR3: dismiss_possible_duplicate refuses a caller without transaction.categorize"
fi

# With fc dismissed too, the cluster has no possible_duplicate left and
# disappears from the feed entirely.
as_user "$USER_A" "select public.dismiss_possible_duplicate('00000000-0000-0000-0000-0000000000fc');" >/dev/null
U_PR3_ROWS_CLEARED="$(as_user "$USER_A" "select count(*) from public.space_duplicate_review('$WORKSPACE_A') where fingerprint = 'u-fp-pr3';")"
if [ "$U_PR3_ROWS_CLEARED" = "0" ]; then
  pass "Phase U PR3: once no row in a cluster is possible_duplicate, the cluster leaves the review feed"
else
  fail "Phase U PR3: cluster still surfaced $U_PR3_ROWS_CLEARED row(s) after all its members were dismissed"
fi
rm -f $ARTIFACT_DIR/pfe_u_pr3.log

# ===========================================================================
# Phase U PR4: ingestion-connection lifecycle - the reversible 'paused'
# state. Reuses U_CONN (WORKSPACE_A, owned by USER_A, still active from the
# PR1 block).
# ===========================================================================
echo "=== Phase U PR4: connection pause / resume ==="

# Owner pauses their own connection.
as_user "$USER_A" "update public.ingestion_connections set status = 'paused', paused_at = now() where id = '$U_CONN';" >/dev/null
U_PR4_PAUSED="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections where id = '$U_CONN' and status = 'paused' and paused_at is not null and revoked_at is null;")"
if [ "$U_PR4_PAUSED" = "1" ]; then
  pass "Phase U PR4: workspace owner can pause their own ingestion connection (reversible, credential preserved)"
else
  fail "Phase U PR4: pausing a connection did not take (got $U_PR4_PAUSED)"
fi

# The status/timestamp consistency constraint rejects an inconsistent pause
# (status paused, no paused_at) and an inconsistent active (paused_at set).
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.ingestion_connections set status = 'paused', paused_at = null where id = '$U_CONN';" >/dev/null 2>$ARTIFACT_DIR/pfe_u_pr4.log; then
  fail "Phase U PR4: a paused connection with no paused_at was accepted"
else
  pass "Phase U PR4: the consistency constraint rejects status='paused' without paused_at"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.ingestion_connections set status = 'active', paused_at = now() where id = '$U_CONN';" >/dev/null 2>$ARTIFACT_DIR/pfe_u_pr4.log; then
  fail "Phase U PR4: an active connection carrying a paused_at was accepted"
else
  pass "Phase U PR4: the consistency constraint rejects status='active' with a lingering paused_at"
fi

# Owner resumes: paused -> active, paused_at cleared.
as_user "$USER_A" "update public.ingestion_connections set status = 'active', paused_at = null where id = '$U_CONN';" >/dev/null
U_PR4_RESUMED="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections where id = '$U_CONN' and status = 'active' and paused_at is null and revoked_at is null;")"
if [ "$U_PR4_RESUMED" = "1" ]; then
  pass "Phase U PR4: workspace owner can resume a paused connection back to active"
else
  fail "Phase U PR4: resuming a paused connection did not take (got $U_PR4_RESUMED)"
fi
rm -f $ARTIFACT_DIR/pfe_u_pr4.log

# ===========================================================================
# Phase U PR6: categorization-policy scope. A 'source'-scoped policy only
# matches transactions from its scope_source_id; 'space' (default) matches
# workspace-wide. Verified through preview_policy_historical_match_count(),
# which runs the re-issued policy_matches_transaction(). Reuses pfe_rls
# (USER_A / WORKSPACE_A / U_SRC / U_ACCT).
# ===========================================================================
echo "=== Phase U PR6: categorization-policy scope ==="

U_SRC2="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_A', 'airtel_money', 'mobile_money', 'Alice Airtel (U6)', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
U6_ACCT2="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$WORKSPACE_A', 'Alice second acct (U6)', 'mtn_momo', 'RWF', '$U_SRC2') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"

# One uncategorized transaction on each source, same distinctive counterparty.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name) values
    ('00000000-0000-0000-0000-00000000006a', 'manual', '$U_SRC',  '$U_ACCT',   '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 4000, 0, now(), 'test', 'SCOPE-TEST-CP'),
    ('00000000-0000-0000-0000-00000000006b', 'manual', '$U_SRC2', '$U6_ACCT2', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 4000, 0, now(), 'test', 'SCOPE-TEST-CP');
" >/dev/null

U6_SPACE_POLICY="$(psql -d pfe_rls -t -A -c "
  insert into public.categorization_policies (workspace_id, category, merchant_pattern, match_type, confidence, priority)
  values ('$WORKSPACE_A', 'Scoped test - space', 'scope-test-cp', 'exact', 1.0, 100)
  returning id;" | head -1)"
U6_SOURCE_POLICY="$(psql -d pfe_rls -t -A -c "
  insert into public.categorization_policies (workspace_id, category, merchant_pattern, match_type, confidence, priority, scope_type, scope_source_id)
  values ('$WORKSPACE_A', 'Scoped test - source', 'scope-test-cp', 'exact', 1.0, 100, 'source', '$U_SRC')
  returning id;" | head -1)"

U6_SPACE_MATCHES="$(as_user "$USER_A" "select public.preview_policy_historical_match_count('$U6_SPACE_POLICY');")"
U6_SOURCE_MATCHES="$(as_user "$USER_A" "select public.preview_policy_historical_match_count('$U6_SOURCE_POLICY');")"
if [ "$U6_SPACE_MATCHES" = "2" ] && [ "$U6_SOURCE_MATCHES" = "1" ]; then
  pass "Phase U PR6: policy_matches_transaction honours scope - a space policy matches both sources' transactions, a source-scoped policy only its own"
else
  fail "Phase U PR6: scope match wrong (space=$U6_SPACE_MATCHES expected 2, source=$U6_SOURCE_MATCHES expected 1)"
fi

# The consistency CHECK rejects an inconsistent scope.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.categorization_policies (workspace_id, category, scope_type) values ('$WORKSPACE_A', 'Bad scope', 'source');" >/dev/null 2>$ARTIFACT_DIR/pfe_u_pr6.log; then
  fail "Phase U PR6: a source-scoped policy with no scope_source_id was accepted"
else
  pass "Phase U PR6: the scope-consistency CHECK rejects scope_type='source' without a scope_source_id"
fi

# And rejects the reverse (a space policy carrying a stray scope_source_id).
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.categorization_policies (workspace_id, category, scope_type, scope_source_id) values ('$WORKSPACE_A', 'Bad scope 2', 'space', '$U_SRC');" >/dev/null 2>$ARTIFACT_DIR/pfe_u_pr6.log; then
  fail "Phase U PR6: a space-scoped policy carrying a scope_source_id was accepted"
else
  pass "Phase U PR6: the scope-consistency CHECK rejects scope_type='space' with a scope_source_id"
fi
rm -f $ARTIFACT_DIR/pfe_u_pr6.log

# ===========================================================================
# Phase U PR7: generic-CSV statement import (import_statement_transactions).
# Reuses pfe_rls: USER_A owns U_SRC (mtn_momo, masked_identifier NULL) ->
# U_ACCT -> WORKSPACE_A; USER_B is not the owner.
# ===========================================================================
echo "=== Phase U PR7: statement import ==="

# An existing ledger transaction whose fingerprint one statement line will
# collide with. Fingerprint computed exactly as the RPC will (provider
# 'mtn_momo', empty masked id, RWF, minute-rounded).
STMT_FP="$(psql -d pfe_rls -t -A -c "set role service_role; select public.compute_transaction_fingerprint('mtn_momo', '', 7500, 'RWF', 'out', 'STMT MATCH CP', '2026-08-20T14:30:00Z'::timestamptz);" | tail -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, dedupe_fingerprint)
  values ('00000000-0000-0000-0000-000000000770', 'manual', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 7500, 0, '2026-08-20T14:30:00Z', 'test', 'STMT MATCH CP', '$STMT_FP');
" >/dev/null

STMT_JSON='[{"occurred_at":"2026-08-20T14:30:00Z","amount_minor":7500,"direction":"out","counterparty":"STMT MATCH CP"},{"occurred_at":"2026-08-21T09:00:00Z","amount_minor":3200,"direction":"in","counterparty":"STMT NEW CP","external_ref":"REF-NEW-1"},{"occurred_at":"2026-08-22T00:00:00Z","amount_minor":-50,"direction":"out","counterparty":"BAD ROW"}]'

STMT_SQL_1=$(cat <<SQL
with r as (select public.import_statement_transactions('$U_SRC', '$STMT_JSON'::jsonb) as j)
select (j->>'created')||','||(j->>'flagged_possible_duplicate')||','||(j->>'skipped') from r;
SQL
)
STMT_RESULT_1="$(as_user "$USER_A" "$STMT_SQL_1")"
STMT_ROWS="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where financial_source_id = '$U_SRC' and source = 'statement';")"
STMT_DUP="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where financial_source_id = '$U_SRC' and source = 'statement' and dedupe_state = 'possible_duplicate';")"
STMT_EVENTS="$(psql -d pfe_rls -t -A -c "select count(*) from public.raw_financial_events e join public.transactions t on t.id = e.canonical_transaction_id where e.channel = 'statement' and t.financial_source_id = '$U_SRC';")"
STMT_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type = 'statement.imported' and resource_id = '$U_SRC';")"
if [ "$STMT_RESULT_1" = "2,1,1" ] && [ "$STMT_ROWS" = "2" ] && [ "$STMT_DUP" = "1" ] && [ "$STMT_EVENTS" = "2" ] && [ "$STMT_AUDIT" = "1" ]; then
  pass "Phase U PR7: import creates a transaction + linked statement evidence per valid line, flags the fingerprint match as possible_duplicate, skips the invalid line, and audits the import"
else
  fail "Phase U PR7: import wrong (result=$STMT_RESULT_1 rows=$STMT_ROWS dup=$STMT_DUP events=$STMT_EVENTS audit=$STMT_AUDIT; expected 2,1,1 / 2 / 1 / 2 / 1)"
fi

# The accounting-effect constraints accepted the statement rows.
STMT_SETTLED="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where financial_source_id = '$U_SRC' and source = 'statement' and settlement_state = 'settled' and affects_balance and effect_reason = 'statement_import';")"
if [ "$STMT_SETTLED" = "2" ]; then
  pass "Phase U PR7: imported rows carry a valid settled accounting effect (passes transactions_new_accounting_fields_all_or_nothing + net-effect match)"
else
  fail "Phase U PR7: only $STMT_SETTLED/2 imported rows have a complete settled accounting effect"
fi

# Re-importing the same file is a no-op (payload_hash de-dupe).
STMT_SQL_2=$(cat <<SQL
with r as (select public.import_statement_transactions('$U_SRC', '$STMT_JSON'::jsonb) as j)
select j->>'created' from r;
SQL
)
STMT_RESULT_2="$(as_user "$USER_A" "$STMT_SQL_2")"
if [ "$STMT_RESULT_2" = "0" ]; then
  pass "Phase U PR7: re-importing the same statement file creates nothing"
else
  fail "Phase U PR7: a re-import created $STMT_RESULT_2 transaction(s) - payload_hash de-dupe failed"
fi

# A non-owner cannot import into someone else's source.
if as_user "$USER_B" "select public.import_statement_transactions('$U_SRC', '[]'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_u_pr7.log; then
  fail "Phase U PR7: a non-owner imported a statement into another user's source"
else
  pass "Phase U PR7: import_statement_transactions refuses a caller who does not own the source"
fi
rm -f $ARTIFACT_DIR/pfe_u_pr7.log

# ===========================================================================
# Email statement ingestion (20261204000000, ADR 0018 Slice B): the
# per-source ingest_email_token lifecycle + the service-role import core
# the inbound-email Edge Function calls. Continues on pfe_rls / U_SRC.
# ===========================================================================
echo "=== Email statement ingestion ==="

# set_source_ingest_email is owner-gated.
if as_user "$USER_B" "select public.set_source_ingest_email('$U_SRC');" >/dev/null 2>$ARTIFACT_DIR/pfe_eml.log; then
  fail "Email ingest: a non-owner minted an ingest address for another user's source"
else
  pass "Email ingest: set_source_ingest_email refuses a non-owner"
fi

EML_T1="$(as_user "$USER_A" "select public.set_source_ingest_email('$U_SRC');")"
EML_T1B="$(as_user "$USER_A" "select public.set_source_ingest_email('$U_SRC');")"
EML_COL="$(psql -d pfe_rls -t -A -c "select ingest_email_token from public.financial_sources where id = '$U_SRC';")"
if [ -n "$EML_T1" ] && [ "$EML_T1" = "$EML_T1B" ] && [ "$EML_T1" = "$EML_COL" ] && printf '%s' "$EML_T1" | grep -Eq '^[a-f0-9]{32}$'; then
  pass "Email ingest: set_source_ingest_email mints a 32-hex token and is idempotent"
else
  fail "Email ingest: set_source_ingest_email wrong (t1='$EML_T1' t1b='$EML_T1B' col='$EML_COL')"
fi

# rotate produces a new token; clear removes it.
EML_T2="$(as_user "$USER_A" "select public.rotate_source_ingest_email('$U_SRC');")"
if [ -n "$EML_T2" ] && [ "$EML_T2" != "$EML_T1" ]; then
  pass "Email ingest: rotate_source_ingest_email issues a fresh token"
else
  fail "Email ingest: rotate did not change the token (t1='$EML_T1' t2='$EML_T2')"
fi

# resolve_ingest_email_source is service-role only and maps token -> source.
EML_RESOLVE="$(psql -d pfe_rls -t -A -c "set role service_role; select public.resolve_ingest_email_source('$EML_T2');" | tail -1)"
if [ "$EML_RESOLVE" = "$U_SRC" ]; then
  pass "Email ingest: resolve_ingest_email_source (service_role) returns the owning source for a live token"
else
  fail "Email ingest: resolve returned '$EML_RESOLVE', expected '$U_SRC'"
fi
if as_user "$USER_A" "select public.resolve_ingest_email_source('$EML_T2');" >/dev/null 2>$ARTIFACT_DIR/pfe_eml.log; then
  fail "Email ingest: an authenticated user could execute resolve_ingest_email_source"
else
  pass "Email ingest: resolve_ingest_email_source denies EXECUTE to authenticated"
fi

# import_statement_rows_for_source (service_role) writes statement rows with
# no auth.uid() and a null actor.
EML_ROWS='[{"occurred_at":"2026-09-01T08:00:00Z","amount_minor":9100,"direction":"out","counterparty":"EMAIL CP 1","external_ref":"EML-1"},{"occurred_at":"2026-09-02T08:00:00Z","amount_minor":15000,"direction":"in","counterparty":"EMAIL CP 2"}]'
EML_IMPORT="$(psql -d pfe_rls -t -A -c "set role service_role; select (j->>'created')||','||(j->>'skipped') from (select public.import_statement_rows_for_source('$U_SRC', '$EML_ROWS'::jsonb) as j) r;" | tail -1)"
EML_TX="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where financial_source_id = '$U_SRC' and source = 'statement' and counterparty_name like 'EMAIL CP %';")"
EML_NULLACTOR="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where financial_source_id = '$U_SRC' and counterparty_name like 'EMAIL CP %' and record_created_by_user_id is null;")"
if [ "$EML_IMPORT" = "2,0" ] && [ "$EML_TX" = "2" ] && [ "$EML_NULLACTOR" = "2" ]; then
  pass "Email ingest: import_statement_rows_for_source writes statement rows with no auth.uid() and a null actor"
else
  fail "Email ingest: service-role import wrong (result='$EML_IMPORT' tx=$EML_TX nullactor=$EML_NULLACTOR; want 2,0 / 2 / 2)"
fi

# The authenticated wrapper still enforces auth + ownership after the refactor.
if as_user "$USER_B" "select public.import_statement_transactions('$U_SRC', '[]'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_eml.log; then
  fail "Email ingest: import_statement_transactions no longer enforces ownership after the _import_statement_rows refactor"
else
  pass "Email ingest: import_statement_transactions still refuses a non-owner after the refactor"
fi

# clear removes the address; resolve then finds nothing.
as_user "$USER_A" "select public.clear_source_ingest_email('$U_SRC');" >/dev/null
EML_CLEARED="$(psql -d pfe_rls -t -A -c "select coalesce(ingest_email_token, 'NULL') from public.financial_sources where id = '$U_SRC';")"
EML_RESOLVE_GONE="$(psql -d pfe_rls -t -A -c "set role service_role; select coalesce(public.resolve_ingest_email_source('$EML_T2')::text, 'NULL');" | tail -1)"
if [ "$EML_CLEARED" = "NULL" ] && [ "$EML_RESOLVE_GONE" = "NULL" ]; then
  pass "Email ingest: clear_source_ingest_email nulls the token and the address stops resolving"
else
  fail "Email ingest: clear wrong (col='$EML_CLEARED' resolve='$EML_RESOLVE_GONE')"
fi

# Undo the two rows this block imported, so later assertions on WORKSPACE_A's
# ledger / budget state see exactly what the Phase U PR7 block left behind.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  delete from public.raw_financial_events
    where canonical_transaction_id in (
      select id from public.transactions
      where financial_source_id = '$U_SRC' and counterparty_name like 'EMAIL CP %');
  delete from public.transactions
    where financial_source_id = '$U_SRC' and counterparty_name like 'EMAIL CP %';
" >/dev/null
rm -f $ARTIFACT_DIR/pfe_eml.log

# ===========================================================================
# Phase V PR1: notification delivery spine (notifications table +
# enqueue_notification + mark-read RPCs, wired into accept_workspace_invite
# and remove_member). Fresh household V_HH so there is no prior noise.
# ===========================================================================
echo "=== Phase V PR1: notification delivery ==="

V_HH="$(as_user "$USER_A" "select public.create_household_workspace('Phase V Household');")"
V_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('v-invitee@example.com') returning id;" | head -1)"

# USER_R accepts an invite into V_HH -> member.joined fires for the
# members who are NOT the joiner (just USER_A). member.joined is
# security-notable so both channels always deliver: 1 in_app + 1 email.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$V_HH', 'r-invitee@example.com', 'member', 'v-token-1', 'v-pref-1', '$USER_A');" >/dev/null
as_user "$USER_R" "select public.accept_workspace_invite('v-token-1');" >/dev/null

V_A_INAPP="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where workspace_id = '$V_HH' and user_id = '$USER_A' and event_key = 'member.joined' and channel = 'in_app';")"
V_A_EMAIL="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where workspace_id = '$V_HH' and user_id = '$USER_A' and event_key = 'member.joined' and channel = 'email' and delivered_at is null;")"
V_R_SELF="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where workspace_id = '$V_HH' and user_id = '$USER_R' and event_key = 'member.joined';")"
if [ "$V_A_INAPP" = "1" ] && [ "$V_A_EMAIL" = "1" ] && [ "$V_R_SELF" = "0" ]; then
  pass "Phase V PR1: accept_workspace_invite enqueues member.joined to the other members (in_app + pending email), never to the joiner"
else
  fail "Phase V PR1: join fan-out wrong (A in_app=$V_A_INAPP A email=$V_A_EMAIL R self=$V_R_SELF)"
fi

# unread_notification_count + mark_notification_read are own-scoped.
V_A_UNREAD_BEFORE="$(as_user "$USER_A" "select public.unread_notification_count();")"
V_NOTIF_ID="$(psql -d pfe_rls -t -A -c "select id from public.notifications where workspace_id = '$V_HH' and user_id = '$USER_A' and channel = 'in_app' limit 1;" | head -1)"
# USER_R calling mark_notification_read on USER_A's row is a silent no-op.
as_user "$USER_R" "select public.mark_notification_read('$V_NOTIF_ID');" >/dev/null
V_STILL_UNREAD="$(psql -d pfe_rls -t -A -c "select read_at is null from public.notifications where id = '$V_NOTIF_ID';" | head -1)"
# USER_A marking their own row does clear it.
as_user "$USER_A" "select public.mark_notification_read('$V_NOTIF_ID');" >/dev/null
V_NOW_READ="$(psql -d pfe_rls -t -A -c "select read_at is not null from public.notifications where id = '$V_NOTIF_ID';" | head -1)"
V_A_UNREAD_AFTER="$(as_user "$USER_A" "select public.unread_notification_count();")"
if [ "$V_STILL_UNREAD" = "t" ] && [ "$V_NOW_READ" = "t" ] && [ "$V_A_UNREAD_AFTER" = "$((V_A_UNREAD_BEFORE - 1))" ]; then
  pass "Phase V PR1: mark_notification_read only clears the caller's own row; unread_notification_count reflects it"
else
  fail "Phase V PR1: mark-read scoping wrong (still_unread_after_R=$V_STILL_UNREAD now_read=$V_NOW_READ unread $V_A_UNREAD_BEFORE -> $V_A_UNREAD_AFTER)"
fi

# remove_member fans member.removed out to the remaining members (not the
# removed user). USER_V joins then USER_A removes them.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$V_HH', 'v-invitee@example.com', 'member', 'v-token-2', 'v-pref-2', '$USER_A');" >/dev/null
as_user "$V_USER" "select public.accept_workspace_invite('v-token-2');" >/dev/null
V_MEMB="$(psql -d pfe_rls -t -A -c "select id from public.workspace_memberships where workspace_id = '$V_HH' and user_id = '$V_USER' and status = 'active';" | head -1)"
as_user "$USER_A" "select public.remove_member('$V_MEMB');" >/dev/null

V_REMOVED_TO_R="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where workspace_id = '$V_HH' and user_id = '$USER_R' and event_key = 'member.removed' and channel = 'in_app' and (metadata->>'self') is null;")"
# Phase W PR2: the removed member now also gets a "You were removed" one,
# flagged metadata.self = true.
V_REMOVED_TO_SELF="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where workspace_id = '$V_HH' and user_id = '$V_USER' and event_key = 'member.removed' and channel = 'in_app' and (metadata->>'self') = 'true';")"
if [ "$V_REMOVED_TO_R" = "1" ] && [ "$V_REMOVED_TO_SELF" = "1" ]; then
  pass "Phase V PR1 / W PR2: remove_member notifies the remaining members and (self-flagged) the removed member"
else
  fail "Phase V PR1 / W PR2: removal fan-out wrong (to R=$V_REMOVED_TO_R self=$V_REMOVED_TO_SELF)"
fi

# mark_all_notifications_read clears the caller's unread in_app for a Space.
V_R_CLEARED="$(as_user "$USER_R" "select public.mark_all_notifications_read('$V_HH');")"
V_R_UNREAD="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where workspace_id = '$V_HH' and user_id = '$USER_R' and channel = 'in_app' and read_at is null;")"
if [ "$V_R_CLEARED" -ge 1 ] && [ "$V_R_UNREAD" = "0" ]; then
  pass "Phase V PR1: mark_all_notifications_read clears every unread in_app row for the caller in that Space"
else
  fail "Phase V PR1: mark_all wrong (cleared=$V_R_CLEARED remaining unread=$V_R_UNREAD)"
fi

# enqueue_notification is internal - not authenticated-callable.
if as_user "$USER_A" "select public.enqueue_notification('$V_HH', null, null, 'member.joined', 'x', null, null, null, '{}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_v_pr1.log; then
  fail "Phase V PR1: enqueue_notification was callable by an authenticated user"
else
  pass "Phase V PR1: enqueue_notification is not authenticated-callable (internal producer helper)"
fi
rm -f $ARTIFACT_DIR/pfe_v_pr1.log

# ===========================================================================
# Phase V PR2: budget threshold sweep (sweep_budget_thresholds ->
# record_budget_threshold_crossing -> enqueue_notification). Fresh active
# budget in WORKSPACE_A (personal; USER_A is its sole member, so
# should_notify approves budget.threshold_90 in_app by default).
# ===========================================================================
echo "=== Phase V PR2: budget threshold sweep ==="

# Retire any earlier active RWF budget (Phase D / T PR2 fixtures) so this
# one can be the workspace's single active RWF budget.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.budgets set status = 'archived' where workspace_id = '$WORKSPACE_A' and currency = 'RWF' and status = 'active';" >/dev/null
V2_BUDGET="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.budgets (workspace_id, name, currency, period_start, period_end, income_amount_minor, normalized_monthly_income_minor, normalized_annual_income_minor, income_frequency, income_mode, status) values ('$WORKSPACE_A', 'V2 Budget', 'RWF', current_date - 5, current_date + 25, 100000, 100000, 1200000, 'monthly', 'fixed', 'draft') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.budget_allocations (budget_id, workspace_id, allocation_type, percentage, target_amount_minor) values ('$V2_BUDGET', '$WORKSPACE_A', 'ESSENTIALS', 100.00, 100000);" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.budgets set status = 'active', activated_at = now() where id = '$V2_BUDGET';" >/dev/null

# ~92% of the budget's income (100000) in settled outflow this period.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, account_id, workspace_id, transaction_type, direction, status, currency, amount_rwf, fee_rwf, occurred_at, parser_version, principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance, effect_reason)
  values ('00000000-0000-0000-0000-0000000000e6', 'manual', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 'RWF', 92000, 0, now(), 'test', -92000, 0, 'settled', true, 'test');
" >/dev/null

V2_SWEEP_1="$(as_user "$USER_A" "select public.sweep_budget_thresholds('$WORKSPACE_A');")"
V2_AT_RISK_NOTIF="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where workspace_id = '$WORKSPACE_A' and user_id = '$USER_A' and event_key = 'budget.threshold_90' and channel = 'in_app' and resource_id = '$V2_BUDGET';")"
V2_SWEEP_2="$(as_user "$USER_A" "select public.sweep_budget_thresholds('$WORKSPACE_A');")"
if [ "$V2_SWEEP_1" = "1" ] && [ "$V2_AT_RISK_NOTIF" = "1" ] && [ "$V2_SWEEP_2" = "0" ]; then
  pass "Phase V PR2: a budget crossing 90% enqueues one budget.threshold_90 notification; a second sweep with no new crossing enqueues nothing"
else
  fail "Phase V PR2: sweep wrong (sweep1=$V2_SWEEP_1 notif=$V2_AT_RISK_NOTIF sweep2=$V2_SWEEP_2)"
fi

# Push the same budget over 100% -> a fresh upward crossing -> budget.exceeded.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, account_id, workspace_id, transaction_type, direction, status, currency, amount_rwf, fee_rwf, occurred_at, parser_version, principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance, effect_reason)
  values ('00000000-0000-0000-0000-0000000000e7', 'manual', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 'RWF', 15000, 0, now(), 'test', -15000, 0, 'settled', true, 'test');
" >/dev/null
V2_SWEEP_3="$(as_user "$USER_A" "select public.sweep_budget_thresholds('$WORKSPACE_A');")"
V2_EXCEEDED_NOTIF="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where workspace_id = '$WORKSPACE_A' and user_id = '$USER_A' and event_key = 'budget.exceeded' and resource_id = '$V2_BUDGET';")"
if [ "$V2_SWEEP_3" = "1" ] && [ "$V2_EXCEEDED_NOTIF" -ge 1 ]; then
  pass "Phase V PR2: pushing the same budget past 100% is a fresh upward crossing and enqueues budget.exceeded"
else
  fail "Phase V PR2: over-100% crossing wrong (sweep3=$V2_SWEEP_3 exceeded_notif=$V2_EXCEEDED_NOTIF)"
fi

# A non-member cannot sweep another Space's budgets.
if as_user "$USER_B" "select public.sweep_budget_thresholds('$WORKSPACE_A');" >/dev/null 2>$ARTIFACT_DIR/pfe_v_pr2.log; then
  fail "Phase V PR2: a non-member ran sweep_budget_thresholds for another Space"
else
  pass "Phase V PR2: sweep_budget_thresholds refuses a non-member of the Space"
fi
rm -f $ARTIFACT_DIR/pfe_v_pr2.log

# OL-IOS-028 (20270411000000): a linked move of EUR 50.00 with a fee of EUR 8.00
# against a EUR 10.00 budget. Only the fee is spending, so 80%: "watch",
# not "over" (the money counted) and not "ok" (the fee dropped). The 75% alert is
# off by default, so the recorded state is checked, not a notification.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.budgets (id, workspace_id, name, currency, period_start, period_end, income_amount_minor, normalized_monthly_income_minor, normalized_annual_income_minor, income_frequency, income_mode, status)
  values ('00000000-0000-0000-0000-0000000028b0', '$WORKSPACE_A', 'Move fee budget', 'EUR', current_date - 5, current_date + 25, 1000, 1000, 12000, 'monthly', 'fixed', 'draft');
  insert into public.budget_allocations (budget_id, workspace_id, allocation_type, percentage, target_amount_minor) values ('00000000-0000-0000-0000-0000000028b0', '$WORKSPACE_A', 'ESSENTIALS', 100.00, 1000);
  update public.budgets set status = 'active', activated_at = now() where id = '00000000-0000-0000-0000-0000000028b0';
  insert into public.transactions (id, source, account_id, workspace_id, transaction_type, direction, status, currency, amount_rwf, fee_rwf, occurred_at, parser_version, principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance, effect_reason)
  values ('00000000-0000-0000-0000-0000000028a1', 'manual', '$U_ACCT', '$WORKSPACE_A', 'send_money', 'out', 'success', 'EUR', 5000, 800, now(), 'test', -5000, -800, 'settled', true, 'test'),
         ('00000000-0000-0000-0000-0000000028a2', 'manual', '$U_ACCT', '$WORKSPACE_A', 'money_received', 'in', 'success', 'EUR', 5000, 0, now(), 'test', 5000, 0, 'settled', true, 'test');
  insert into public.transfer_links (workspace_id, out_transaction_id, in_transaction_id, status)
  values ('$WORKSPACE_A', '00000000-0000-0000-0000-0000000028a1', '00000000-0000-0000-0000-0000000028a2', 'linked');
" >/dev/null
MF_SWEEP="$(as_user "$USER_A" "select public.sweep_budget_thresholds('$WORKSPACE_A');")"
MF_BUCKET="$(psql -d pfe_rls -t -A -c "select last_bucket from public.budget_threshold_state where budget_id = '00000000-0000-0000-0000-0000000028b0' and scope = '__total__';")"
if [ "$MF_SWEEP" = "1" ] && [ "$MF_BUCKET" = "watch" ]; then
  pass "OL-IOS-028: a linked move adds only its fee to the budget alert"
else
  fail "OL-IOS-028: budget alert for a linked move wrong (sweep=$MF_SWEEP bucket=$MF_BUCKET)"
fi
# Leave no trace for the counts checked further down.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  delete from public.notifications where resource_id = '00000000-0000-0000-0000-0000000028b0';
  delete from public.transfer_links where out_transaction_id = '00000000-0000-0000-0000-0000000028a1';
  delete from public.transactions where id in ('00000000-0000-0000-0000-0000000028a1', '00000000-0000-0000-0000-0000000028a2');
  delete from public.budgets where id = '00000000-0000-0000-0000-0000000028b0';
" >/dev/null

# ===========================================================================
# Phase V PR3 + Phase 0 hardening: atomically claim and ack the outbox.
# The V PR1 member.joined fan-out already left email rows pending.
# ===========================================================================
echo "=== Phase V PR3: email outbox ==="

V3_CLAIM_A="00000000-0000-4000-8000-0000000000a1"
V3_CLAIM_B="00000000-0000-4000-8000-0000000000b2"
V3_PENDING="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.claim_notification_emails('$V3_CLAIM_A', 100, 300);" | tail -1)"
V3_HAS_EMAIL="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.claim_notification_emails('$V3_CLAIM_A', 100, 300) where email is null or email = '';" | tail -1)"
V3_SECOND_CLAIM="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.claim_notification_emails('$V3_CLAIM_B', 100, 300);" | tail -1)"
V3_IDS="$(psql -d pfe_rls -t -A -c "select string_agg(id::text, ',') from public.notifications where delivery_claim_token = '$V3_CLAIM_A';" | tail -1)"
V3_WRONG_ACK="$(psql -d pfe_rls -t -A -c "set role service_role; select public.ack_notification_email_claim('$V3_CLAIM_B', string_to_array('$V3_IDS', ',')::uuid[]);" | tail -1)"
V3_MARKED="$(psql -d pfe_rls -t -A -c "set role service_role; select public.ack_notification_email_claim('$V3_CLAIM_A', string_to_array('$V3_IDS', ',')::uuid[]);" | tail -1)"
V3_PENDING_AFTER="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.claim_notification_emails('$V3_CLAIM_B', 100, 300);" | tail -1)"
if [ "$V3_PENDING" -ge 1 ] && [ "$V3_HAS_EMAIL" = "0" ] && [ "$V3_SECOND_CLAIM" = "0" ] && [ "$V3_WRONG_ACK" = "0" ] && [ "$V3_MARKED" = "$V3_PENDING" ] && [ "$V3_PENDING_AFTER" = "0" ]; then
  pass "Phase 0: outbox claims are exclusive, token-bound, recipient-complete, and drain after ack"
else
  fail "Phase 0: outbox claim wrong (pending=$V3_PENDING no_email=$V3_HAS_EMAIL second=$V3_SECOND_CLAIM wrong_ack=$V3_WRONG_ACK marked=$V3_MARKED after=$V3_PENDING_AFTER)"
fi

# Both RPCs are service-role-only.
if as_user "$USER_A" "select public.claim_notification_emails('$V3_CLAIM_A', 10, 300);" >/dev/null 2>$ARTIFACT_DIR/pfe_v_pr3.log; then
  fail "Phase 0: claim_notification_emails was callable by an authenticated user"
else
  pass "Phase 0: notification claim / ack / release RPCs are service-role-only"
fi
rm -f $ARTIFACT_DIR/pfe_v_pr3.log

# ===========================================================================
# Phase 0: exact-ingestion dedupe is scoped to its owning tenant/connection.
# ===========================================================================
echo "=== Phase 0: tenant-scoped ingestion dedupe ==="

P0_CONN_A="00000000-0000-4000-8000-0000000000c1"
P0_CONN_B="00000000-0000-4000-8000-0000000000c2"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.ingestion_connections
    (id, workspace_id, account_id, label, credential_hash, credential_prefix)
  values
    ('$P0_CONN_A', '$WORKSPACE_A', '00000000-0000-0000-0000-0000000000d1', 'P0 A', 'p0-hash-a', 'pfe_p0a'),
    ('$P0_CONN_B', '$WORKSPACE_B', '00000000-0000-0000-0000-0000000000c1', 'P0 B', 'p0-hash-b', 'pfe_p0b');

  insert into public.momo_messages
    (ingestion_connection_id, raw_message, message_fingerprint, processing_status)
  values
    ('$P0_CONN_A', 'identical provider text', 'same-message-hash', 'processed'),
    ('$P0_CONN_B', 'identical provider text', 'same-message-hash', 'processed');

  insert into public.raw_financial_events
    (ingestion_connection_id, channel, received_at, payload_hash, raw_payload)
  values
    ('$P0_CONN_A', 'sms', now(), 'same-payload-hash', '{}'),
    ('$P0_CONN_B', 'sms', now(), 'same-payload-hash', '{}');

  insert into public.transactions
    (workspace_id, account_id, source, external_transaction_id,
     transaction_type, direction, status, amount_rwf, fee_rwf,
     occurred_at, parser_version)
  values
    ('$WORKSPACE_A', '00000000-0000-0000-0000-0000000000d1', 'manual', 'provider-ref-same',
     'other', 'neutral', 'success', 1, 0, now(), 'p0-test'),
    ('$WORKSPACE_B', '00000000-0000-0000-0000-0000000000c1', 'manual', 'provider-ref-same',
     'other', 'neutral', 'success', 1, 0, now(), 'p0-test');
" >/dev/null

P0_MESSAGE_ROWS="$(psql -d pfe_rls -t -A -c "select count(*) from public.momo_messages where message_fingerprint = 'same-message-hash';")"
P0_EVENT_ROWS="$(psql -d pfe_rls -t -A -c "select count(*) from public.raw_financial_events where payload_hash = 'same-payload-hash';")"
P0_TX_ROWS="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where external_transaction_id = 'provider-ref-same';")"
if [ "$P0_MESSAGE_ROWS" = "2" ] && [ "$P0_EVENT_ROWS" = "2" ] && [ "$P0_TX_ROWS" = "2" ]; then
  pass "Phase 0: identical SMS, raw payloads, and provider references coexist across two workspaces"
else
  fail "Phase 0: cross-tenant evidence was collapsed (messages=$P0_MESSAGE_ROWS events=$P0_EVENT_ROWS transactions=$P0_TX_ROWS)"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.momo_messages (ingestion_connection_id, raw_message, message_fingerprint) values ('$P0_CONN_A', 'retry', 'same-message-hash');" >/dev/null 2>$ARTIFACT_DIR/pfe_p0_dedupe.log; then
  fail "Phase 0: the same connection accepted a duplicate message fingerprint"
else
  pass "Phase 0: the same connection still rejects an exact SMS retry"
fi
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.raw_financial_events (ingestion_connection_id, channel, received_at, payload_hash, raw_payload) values ('$P0_CONN_A', 'sms', now(), 'same-payload-hash', '{}');" >/dev/null 2>>$ARTIFACT_DIR/pfe_p0_dedupe.log; then
  fail "Phase 0: the same connection accepted a duplicate raw payload hash"
else
  pass "Phase 0: the same connection still rejects an exact raw-event retry"
fi
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.transactions (workspace_id, account_id, source, external_transaction_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version) values ('$WORKSPACE_A', '00000000-0000-0000-0000-0000000000d1', 'manual', 'provider-ref-same', 'other', 'neutral', 'success', 1, 0, now(), 'p0-test');" >/dev/null 2>>$ARTIFACT_DIR/pfe_p0_dedupe.log; then
  fail "Phase 0: the same workspace accepted a duplicate provider reference"
else
  pass "Phase 0: the same workspace still rejects a duplicate provider reference"
fi
rm -f $ARTIFACT_DIR/pfe_p0_dedupe.log

# Explicit trusted-service RPC boundary. These functions handle unscoped
# delivery, ingestion, threshold, or report data and must never be callable
# from a browser JWT.
P0_SERVICE_RPC_AUTH_GRANTS="$(psql -d pfe_rls -t -A -c "
  with f(signature) as (values
    ('public.claim_notification_emails(uuid,integer,integer)'),
    ('public.ack_notification_email_claim(uuid,uuid[])'),
    ('public.release_notification_email_claim(uuid,uuid[],text)'),
    ('public.resolve_ingestion_target(uuid,timestamp with time zone)'),
    ('public.record_budget_threshold_crossing(uuid,text,numeric)'),
    ('public.visible_source_ids_for_user(uuid,uuid)')
  )
  select count(*) from f
  where has_function_privilege('authenticated', to_regprocedure(signature), 'EXECUTE')
     or has_function_privilege('anon', to_regprocedure(signature), 'EXECUTE');")"
P0_SERVICE_RPC_SERVICE_GRANTS="$(psql -d pfe_rls -t -A -c "
  with f(signature) as (values
    ('public.claim_notification_emails(uuid,integer,integer)'),
    ('public.ack_notification_email_claim(uuid,uuid[])'),
    ('public.release_notification_email_claim(uuid,uuid[],text)'),
    ('public.resolve_ingestion_target(uuid,timestamp with time zone)'),
    ('public.record_budget_threshold_crossing(uuid,text,numeric)'),
    ('public.visible_source_ids_for_user(uuid,uuid)')
  )
  select count(*) from f
  where has_function_privilege('service_role', to_regprocedure(signature), 'EXECUTE');")"
if [ "$P0_SERVICE_RPC_AUTH_GRANTS" = "0" ] && [ "$P0_SERVICE_RPC_SERVICE_GRANTS" = "6" ]; then
  pass "Phase 0: all six trusted-service RPCs deny browser roles and allow service_role"
else
  fail "Phase 0: trusted-service RPC ACL drift (browser_grants=$P0_SERVICE_RPC_AUTH_GRANTS service_grants=$P0_SERVICE_RPC_SERVICE_GRANTS)"
fi

# ===========================================================================
# Connector model Stage A: additive installation/device credential schema.
# Existing ingestion_connections remains live and no existing row is backfilled.
# ===========================================================================
echo "=== Connector model Stage A ==="

CMA_UNMAPPED_LEGACY="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections where id in ('$P0_CONN_A', '$P0_CONN_B') and connector_installation_id is null and device_credential_id is null;")"
CMA_UNMAPPED_EVENTS="$(psql -d pfe_rls -t -A -c "select count(*) from public.raw_financial_events where ingestion_connection_id in ('$P0_CONN_A', '$P0_CONN_B') and connector_installation_id is null and device_credential_id is null;")"
if [ "$CMA_UNMAPPED_LEGACY" = "2" ] && [ "$CMA_UNMAPPED_EVENTS" = "2" ]; then
  pass "Connector Stage A: nullable canonical fields do not implicitly rewrite legacy connections or raw provenance"
else
  fail "Connector Stage A: legacy-only writes unexpectedly gained canonical mappings (connections=$CMA_UNMAPPED_LEGACY events=$CMA_UNMAPPED_EVENTS)"
fi

CMA_INSTALL_A="00000000-0000-4000-8000-0000000000e1"
CMA_INSTALL_B="00000000-0000-4000-8000-0000000000e2"
CMA_SOURCE_A="00000000-0000-4000-8000-0000000000e3"
CMA_SOURCE_B="00000000-0000-4000-8000-0000000000e4"
CMA_ACCOUNT_A="00000000-0000-4000-8000-0000000000e5"
CMA_ACCOUNT_B="00000000-0000-4000-8000-0000000000e6"
CMA_CRED_A="00000000-0000-4000-8000-0000000000e7"

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.connector_installations
    (id, owner_user_id, home_workspace_id, connector_key, display_name, status, auth_mode)
  values
    ('$CMA_INSTALL_A', '$USER_A', '$WORKSPACE_A', 'mtn_momo_sms_v1', 'A phone', 'healthy', 'device_secret'),
    ('$CMA_INSTALL_B', '$USER_B', '$WORKSPACE_B', 'bank_open_api_v1', 'B bank', 'healthy', 'oauth');

  insert into public.financial_sources
    (id, owner_user_id, connector_installation_id, provider, provider_key,
     source_type, display_name, currency, external_source_ref_hash)
  values
    ('$CMA_SOURCE_A', '$USER_A', '$CMA_INSTALL_A', 'mtn_momo', 'mtn_rw',
     'mobile_money', 'A canonical source', 'RWF', 'source-ref-a'),
    ('$CMA_SOURCE_B', '$USER_B', '$CMA_INSTALL_B', 'bank', 'bank_rw',
     'bank_account', 'B canonical source', 'RWF', 'source-ref-b');

  insert into public.accounts
    (id, workspace_id, financial_source_id, name, provider, currency)
  values
    ('$CMA_ACCOUNT_A', '$WORKSPACE_A', '$CMA_SOURCE_A', 'A canonical account', 'mtn_momo', 'RWF'),
    ('$CMA_ACCOUNT_B', '$WORKSPACE_B', '$CMA_SOURCE_B', 'B canonical account', 'bank', 'RWF');

  insert into public.device_credentials
    (id, connector_installation_id, account_id, label, credential_hash, credential_prefix)
  values
    ('$CMA_CRED_A', '$CMA_INSTALL_A', '$CMA_ACCOUNT_A', 'A device', 'cma-credential-hash-a', 'cma_a');

  insert into public.raw_financial_events
    (financial_source_id, connector_installation_id, device_credential_id,
     channel, received_at, payload_hash, raw_payload)
  values
    ('$CMA_SOURCE_A', '$CMA_INSTALL_A', '$CMA_CRED_A',
     'sms', now(), 'cma-raw-hash-a', '{\"stage\":\"a\"}');
" >/dev/null

CMA_PROVENANCE="$(psql -d pfe_rls -t -A -c "select count(*) from public.raw_financial_events where financial_source_id = '$CMA_SOURCE_A' and connector_installation_id = '$CMA_INSTALL_A' and device_credential_id = '$CMA_CRED_A';")"
if [ "$CMA_PROVENANCE" = "1" ]; then
  pass "Connector Stage A: raw evidence accepts nullable canonical installation and credential provenance"
else
  fail "Connector Stage A: canonical raw-event provenance was not retained"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.raw_financial_events (financial_source_id, connector_installation_id, device_credential_id, channel, received_at, payload_hash, raw_payload) values ('$CMA_SOURCE_B', '$CMA_INSTALL_B', '$CMA_CRED_A', 'sms', now(), 'cma-mixed-provenance', '{}');" >/dev/null 2>$ARTIFACT_DIR/pfe_cma_provenance.log; then
  fail "Connector Stage A: raw evidence accepted mismatched installation/source/credential provenance"
else
  pass "Connector Stage A: composite FKs reject mixed canonical provenance"
fi
rm -f $ARTIFACT_DIR/pfe_cma_provenance.log

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.device_credentials (connector_installation_id, account_id, label, credential_hash, credential_prefix) values ('$CMA_INSTALL_A', '$CMA_ACCOUNT_B', 'cross tenant', 'cma-cross-hash', 'cma_x');" >/dev/null 2>$ARTIFACT_DIR/pfe_cma_scope.log; then
  fail "Connector Stage A: a credential was scoped to another installation's account"
else
  pass "Connector Stage A: database trigger rejects cross-installation account scope"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.financial_sources (owner_user_id, connector_installation_id, provider, source_type, display_name, currency) values ('$USER_B', '$CMA_INSTALL_A', 'other', 'import', 'wrong owner', 'RWF');" >/dev/null 2>>$ARTIFACT_DIR/pfe_cma_scope.log; then
  fail "Connector Stage A: another user's source attached to an installation"
else
  pass "Connector Stage A: composite FK enforces installation/source ownership"
fi
rm -f $ARTIFACT_DIR/pfe_cma_scope.log

CMA_A_SEES="$(as_user "$USER_A" "select count(*) from public.device_credentials where id = '$CMA_CRED_A' and credential_prefix = 'cma_a';")"
CMA_B_SEES="$(as_user "$USER_B" "select count(*) from public.device_credentials where id = '$CMA_CRED_A';")"
if [ "$CMA_A_SEES" = "1" ] && [ "$CMA_B_SEES" = "0" ]; then
  pass "Connector Stage A: owners see credential metadata and cross-tenant users see no credential rows"
else
  fail "Connector Stage A: credential metadata RLS wrong (owner=$CMA_A_SEES other=$CMA_B_SEES)"
fi

if as_user "$USER_A" "select credential_hash from public.device_credentials where id = '$CMA_CRED_A';" >/dev/null 2>$ARTIFACT_DIR/pfe_cma_secret.log; then
  fail "Connector Stage A: authenticated owner could read a credential hash"
else
  pass "Connector Stage A: credential hashes remain service-role-only"
fi
if as_user "$USER_A" "select sync_cursor_encrypted from public.connector_installations where id = '$CMA_INSTALL_A';" >/dev/null 2>>$ARTIFACT_DIR/pfe_cma_secret.log; then
  fail "Connector Stage A: authenticated owner could read encrypted connector state"
else
  pass "Connector Stage A: encrypted connector state remains service-role-only"
fi
rm -f $ARTIFACT_DIR/pfe_cma_secret.log

# ===========================================================================
# Connector model Stage B: deterministic legacy preflight and backfill.
# ===========================================================================
echo "=== Connector model Stage B ==="

CMB_SOURCE="00000000-0000-4000-8000-0000000000f1"
CMB_ACCOUNT="00000000-0000-4000-8000-0000000000f2"
CMB_LEGACY="00000000-0000-4000-8000-0000000000f3"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.financial_sources
    (id, owner_user_id, provider, source_type, display_name, currency)
  values ('$CMB_SOURCE', '$USER_A', 'mtn_momo', 'mobile_money', 'B legacy source', 'RWF');
  insert into public.accounts
    (id, workspace_id, financial_source_id, name, provider, currency)
  values ('$CMB_ACCOUNT', '$WORKSPACE_A', '$CMB_SOURCE', 'B legacy account', 'mtn_momo', 'RWF');
  insert into public.ingestion_connections
    (id, workspace_id, account_id, label, provider, credential_hash,
     credential_prefix, created_by, last_used_at)
  values ('$CMB_LEGACY', '$WORKSPACE_A', '$CMB_ACCOUNT', 'B legacy phone',
     'mtn_momo', 'cmb-legacy-hash', 'cmb_pref', '$USER_A', now() - interval '1 hour');
" >/dev/null

CMB_PREFLIGHT="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.connector_stage_b_preflight('$CMB_LEGACY');" | tail -1)"
CMB_MAPPING="$(psql -d pfe_rls -t -A -c "set role service_role; select connector_installation_id || '|' || device_credential_id from public.backfill_legacy_ingestion_connection('$CMB_LEGACY');" | tail -1)"
CMB_INSTALL="${CMB_MAPPING%%|*}"
CMB_CREDENTIAL="${CMB_MAPPING##*|}"
CMB_SHAPE="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections ic join public.connector_installations ci on ci.id = ic.connector_installation_id join public.device_credentials dc on dc.id = ic.device_credential_id join public.financial_sources fs on fs.connector_installation_id = ci.id where ic.id = '$CMB_LEGACY' and ci.legacy_ingestion_connection_id = ic.id and dc.legacy_ingestion_connection_id = ic.id and dc.connector_installation_id = ci.id and dc.account_id = ic.account_id and dc.credential_hash = ic.credential_hash and ci.owner_user_id = '$USER_A' and ci.home_workspace_id = '$WORKSPACE_A' and ci.connector_key = 'mtn_momo_sms_v1' and ci.status = 'healthy' and dc.status = 'active' and fs.id = '$CMB_SOURCE';")"
if [ "$CMB_PREFLIGHT" = "0" ] && [ "$CMB_SHAPE" = "1" ] && [ -n "$CMB_INSTALL" ] && [ -n "$CMB_CREDENTIAL" ]; then
  pass "Connector Stage B: one valid legacy row maps to one installation, credential, source, account, and reversible legacy IDs"
else
  fail "Connector Stage B: deterministic backfill shape wrong (preflight=$CMB_PREFLIGHT shape=$CMB_SHAPE mapping=$CMB_MAPPING)"
fi

CMB_MAPPING_AGAIN="$(psql -d pfe_rls -t -A -c "set role service_role; select connector_installation_id || '|' || device_credential_id from public.backfill_legacy_ingestion_connection('$CMB_LEGACY');" | tail -1)"
CMB_COUNTS="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.connector_installations where legacy_ingestion_connection_id = '$CMB_LEGACY') || '|' || (select count(*) from public.device_credentials where legacy_ingestion_connection_id = '$CMB_LEGACY');")"
if [ "$CMB_MAPPING_AGAIN" = "$CMB_MAPPING" ] && [ "$CMB_COUNTS" = "1|1" ]; then
  pass "Connector Stage B: targeted backfill is idempotent"
else
  fail "Connector Stage B: retry changed or duplicated the mapping (first=$CMB_MAPPING second=$CMB_MAPPING_AGAIN counts=$CMB_COUNTS)"
fi

CMB_AMBIG_SOURCE="00000000-0000-4000-8000-0000000000f4"
CMB_AMBIG_ACCOUNT="00000000-0000-4000-8000-0000000000f5"
CMB_AMBIG_ONE="00000000-0000-4000-8000-0000000000f6"
CMB_AMBIG_TWO="00000000-0000-4000-8000-0000000000f7"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.financial_sources
    (id, owner_user_id, provider, source_type, display_name, currency)
  values ('$CMB_AMBIG_SOURCE', '$USER_A', 'mtn_momo', 'mobile_money', 'B ambiguous source', 'RWF');
  insert into public.accounts
    (id, workspace_id, financial_source_id, name, provider, currency)
  values ('$CMB_AMBIG_ACCOUNT', '$WORKSPACE_A', '$CMB_AMBIG_SOURCE', 'B ambiguous account', 'mtn_momo', 'RWF');
  insert into public.ingestion_connections
    (id, workspace_id, account_id, label, provider, credential_hash, credential_prefix)
  values
    ('$CMB_AMBIG_ONE', '$WORKSPACE_A', '$CMB_AMBIG_ACCOUNT', 'device one', 'mtn_momo', 'cmb-ambig-hash-1', 'cmb_a1'),
    ('$CMB_AMBIG_TWO', '$WORKSPACE_A', '$CMB_AMBIG_ACCOUNT', 'device two', 'mtn_momo', 'cmb-ambig-hash-2', 'cmb_a2');
" >/dev/null
CMB_AMBIG_ISSUES="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.connector_stage_b_preflight('$CMB_AMBIG_ONE') where issue_code = 'shared_source_ambiguous';" | tail -1)"
if [ "$CMB_AMBIG_ISSUES" = "1" ]; then
  pass "Connector Stage B: preflight flags multiple legacy connections sharing one source instead of guessing"
else
  fail "Connector Stage B: shared-source ambiguity was not reported"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.backfill_legacy_ingestion_connection('$CMB_AMBIG_ONE');" >/dev/null 2>$ARTIFACT_DIR/pfe_cmb_ambiguous.log; then
  fail "Connector Stage B: ambiguous legacy mapping was backfilled"
else
  pass "Connector Stage B: backfill aborts when preflight returns an ambiguity"
fi
rm -f $ARTIFACT_DIR/pfe_cmb_ambiguous.log

if as_user "$USER_A" "select public.connector_stage_b_preflight('$CMB_LEGACY');" >/dev/null 2>$ARTIFACT_DIR/pfe_cmb_acl.log; then
  fail "Connector Stage B: authenticated user called the service-only preflight"
else
  pass "Connector Stage B: preflight and backfill helpers are service-role-only"
fi
rm -f $ARTIFACT_DIR/pfe_cmb_acl.log

# ===========================================================================
# Connector model Stage C: atomic enrollment, lifecycle mirroring, and shadow
# route rejection. Legacy lookup remains live; direct browser inserts retire.
# ===========================================================================
echo "=== Connector model Stage C ==="

CMC_SOURCE="00000000-0000-4000-8000-000000000101"
CMC_ACCOUNT="00000000-0000-4000-8000-000000000102"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.financial_sources
    (id, owner_user_id, provider, source_type, display_name, currency)
  values ('$CMC_SOURCE', '$USER_A', 'mtn_momo', 'mobile_money', 'C dual source', 'RWF');
  insert into public.accounts
    (id, workspace_id, financial_source_id, name, provider, currency)
  values ('$CMC_ACCOUNT', '$WORKSPACE_A', '$CMC_SOURCE', 'C dual account', 'mtn_momo', 'RWF');
" >/dev/null

CMC_CONNECTION="$(as_user "$USER_A" "select public.create_ingestion_connection_dual_write('$WORKSPACE_A', '$CMC_ACCOUNT', 'C phone', 'mtn_momo', 'cmc-hash-1', 'cmc_pref');")"
CMC_ATOMIC="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections ic join public.connector_installations ci on ci.id = ic.connector_installation_id join public.device_credentials dc on dc.id = ic.device_credential_id where ic.id = '$CMC_CONNECTION' and ci.legacy_ingestion_connection_id = ic.id and dc.legacy_ingestion_connection_id = ic.id and dc.credential_hash = ic.credential_hash;")"
if [ "$CMC_ATOMIC" = "1" ]; then
  pass "Connector Stage C: authenticated enrollment atomically writes legacy and canonical models"
else
  fail "Connector Stage C: atomic enrollment mapping missing"
fi

CMC_LEGACY_ACCOUNT="00000000-0000-4000-8000-000000000103"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.accounts
    (id, workspace_id, name, provider, currency)
  values ('$CMC_LEGACY_ACCOUNT', '$WORKSPACE_A', 'C source-less account', 'bank', 'RWF');
" >/dev/null
CMC_LEGACY_CONNECTION="$(as_user "$USER_A" "select public.create_ingestion_connection_dual_write('$WORKSPACE_A', '$CMC_LEGACY_ACCOUNT', 'C legacy bank', 'bank', 'cmc-hash-legacy', 'cmc_old');")"
CMC_LEGACY_SOURCE="$(psql -d pfe_rls -t -A -c "select a.financial_source_id from public.accounts a where a.id = '$CMC_LEGACY_ACCOUNT';")"
CMC_LEGACY_COMPAT="$(psql -d pfe_rls -t -A -c "select count(*) from public.financial_sources fs join public.accounts a on a.financial_source_id = fs.id join public.ingestion_connections ic on ic.account_id = a.id join public.connector_installations ci on ci.id = ic.connector_installation_id join public.device_credentials dc on dc.id = ic.device_credential_id where a.id = '$CMC_LEGACY_ACCOUNT' and ic.id = '$CMC_LEGACY_CONNECTION' and fs.id = '$CMC_LEGACY_SOURCE' and fs.owner_user_id = '$USER_A' and fs.provider = 'bank' and fs.source_type = 'bank_account';")"
if [ "$CMC_LEGACY_COMPAT" = "1" ]; then
  pass "Connector Stage C: enrollment deterministically canonicalizes an owned account without a source"
else
  fail "Connector Stage C: source-less account compatibility enrollment failed"
fi

if as_user "$USER_A" "insert into public.ingestion_connections (workspace_id, account_id, label, provider, credential_hash, credential_prefix) values ('$WORKSPACE_A', '$CMC_ACCOUNT', 'bypass', 'mtn_momo', 'cmc-bypass-hash', 'cmc_bad');" >/dev/null 2>$ARTIFACT_DIR/pfe_cmc_direct.log; then
  fail "Connector Stage C: owner bypassed atomic enrollment with a direct legacy insert"
else
  pass "Connector Stage C: direct authenticated legacy inserts are revoked"
fi
rm -f $ARTIFACT_DIR/pfe_cmc_direct.log

CMC_SHADOW="$(psql -d pfe_rls -t -A -c "set role service_role; select matches_legacy || '|' || coalesce(mismatch_code, 'none') from public.resolve_canonical_ingestion_shadow('$CMC_CONNECTION');" | tail -1)"
if [ "$CMC_SHADOW" = "true|none" ] || [ "$CMC_SHADOW" = "t|none" ]; then
  pass "Connector Stage C: canonical shadow resolves to the exact legacy route"
else
  fail "Connector Stage C: fresh dual-write shadow mismatch ($CMC_SHADOW)"
fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.ingestion_connections set label = 'C phone rotated', credential_hash = 'cmc-hash-2', credential_prefix = 'cmc_new', status = 'paused', paused_at = now() where id = '$CMC_CONNECTION';" >/dev/null
CMC_SYNC="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections ic join public.connector_installations ci on ci.id = ic.connector_installation_id join public.device_credentials dc on dc.id = ic.device_credential_id where ic.id = '$CMC_CONNECTION' and ci.display_name = ic.label and ci.status = 'paused' and dc.label = ic.label and dc.credential_hash = ic.credential_hash and dc.credential_prefix = ic.credential_prefix and dc.status = ic.status and dc.paused_at is not null;")"
if [ "$CMC_SYNC" = "1" ]; then
  pass "Connector Stage C: legacy rotation/lifecycle updates mirror to canonical rows in the same transaction"
else
  fail "Connector Stage C: compatibility trigger failed to mirror lifecycle/credential state"
fi

CMC_INSTALL="$(psql -d pfe_rls -t -A -c "select connector_installation_id from public.ingestion_connections where id = '$CMC_CONNECTION';")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.connector_installations set status = 'error' where id = '$CMC_INSTALL';" >/dev/null
CMC_MISMATCH="$(psql -d pfe_rls -t -A -c "set role service_role; select matches_legacy || '|' || mismatch_code from public.resolve_canonical_ingestion_shadow('$CMC_CONNECTION');" | tail -1)"
if [ "$CMC_MISMATCH" = "false|installation_status_mismatch" ] || [ "$CMC_MISMATCH" = "f|installation_status_mismatch" ]; then
  pass "Connector Stage C: shadow comparison identifies canonical route/lifecycle drift"
else
  fail "Connector Stage C: canonical drift was not surfaced ($CMC_MISMATCH)"
fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.connector_installations set status = 'paused' where id = '$CMC_INSTALL';" >/dev/null

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  select public.record_connector_shadow_observation('$CMC_CONNECTION', 'match');
  select public.record_connector_shadow_observation('$CMC_CONNECTION', 'match');
  select public.record_connector_shadow_observation('$CMC_CONNECTION', 'mismatch', 'installation_status_mismatch');
  select public.record_connector_shadow_observation('$CMC_CONNECTION', 'resolver_error', 'shadow_resolver_error');
" >/dev/null
CMC_HEALTH="$(psql -d pfe_rls -t -A -c "set role service_role; select observation_count || '|' || match_count || '|' || mismatch_count || '|' || resolver_error_count || '|' || last_mismatch_code || '|' || (last_match_at is not null) || '|' || (last_mismatch_at is not null) from public.connector_shadow_health where ingestion_connection_id = '$CMC_CONNECTION';" | tail -1)"
if [ "$CMC_HEALTH" = "4|2|1|1|shadow_resolver_error|true|true" ] || [ "$CMC_HEALTH" = "4|2|1|1|shadow_resolver_error|t|t" ]; then
  pass "Connector Stage C: durable shadow health aggregates match, mismatch, and resolver-error outcomes"
else
  fail "Connector Stage C: shadow health counters/timestamps drifted ($CMC_HEALTH)"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.record_connector_shadow_observation('$CMC_CONNECTION', 'mismatch', 'unsafe code');" >/dev/null 2>$ARTIFACT_DIR/pfe_cmc_health_validation.log; then
  fail "Connector Stage C: shadow health accepted an unsafe mismatch code"
else
  pass "Connector Stage C: shadow health only accepts redacted machine-readable mismatch codes"
fi
rm -f $ARTIFACT_DIR/pfe_cmc_health_validation.log

if as_user "$USER_A" "select public.resolve_canonical_ingestion_shadow('$CMC_CONNECTION');" >/dev/null 2>$ARTIFACT_DIR/pfe_cmc_acl.log; then
  fail "Connector Stage C: authenticated user called the service-only shadow resolver"
else
  pass "Connector Stage C: canonical shadow resolver is service-role-only"
fi
rm -f $ARTIFACT_DIR/pfe_cmc_acl.log

if as_user "$USER_A" "select public.record_connector_shadow_observation('$CMC_CONNECTION', 'match');" >/dev/null 2>$ARTIFACT_DIR/pfe_cmc_health_acl.log; then
  fail "Connector Stage C: authenticated user recorded a shadow-health observation"
else
  pass "Connector Stage C: shadow-health recording is service-role-only"
fi
rm -f $ARTIFACT_DIR/pfe_cmc_health_acl.log

if as_user "$USER_A" "select count(*) from public.connector_shadow_health;" >/dev/null 2>$ARTIFACT_DIR/pfe_cmc_health_read_acl.log; then
  fail "Connector Stage C: authenticated user read connector shadow health"
else
  pass "Connector Stage C: authenticated users cannot read operational shadow-health aggregates"
fi
rm -f $ARTIFACT_DIR/pfe_cmc_health_read_acl.log

# ===========================================================================
# Connector model Stage D: canonical-authoritative reversible lifecycle and
# rename, with atomic legacy compatibility and tenant isolation.
# ===========================================================================
echo "=== Connector model Stage D lifecycle ==="

# Stage C left this compatibility-backed installation paused. Resume through
# the canonical boundary, add an independently paused sibling credential, then
# prove an installation pause/resume does not reactivate that sibling.
as_user "$USER_A" "select public.set_connector_installation_paused('$CMC_INSTALL', false);" >/dev/null
CMD_INDEPENDENT_CREDENTIAL="00000000-0000-4000-8000-000000000111"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.device_credentials
    (id, connector_installation_id, label, credential_hash,
     credential_prefix, status, paused_at)
  values
    ('$CMD_INDEPENDENT_CREDENTIAL', '$CMC_INSTALL', 'independent device',
     'cmd-independent-hash', 'cmd_ind', 'paused', now());
" >/dev/null

as_user "$USER_A" "select public.set_connector_installation_paused('$CMC_INSTALL', true);" >/dev/null
as_user "$USER_A" "select public.set_connector_installation_paused('$CMC_INSTALL', true);" >/dev/null
CMD_PAUSED="$(psql -d pfe_rls -t -A -c "select ci.status || '|' || ic.status || '|' || dc.status || '|' || dc.paused_by_installation || '|' || sibling.status || '|' || sibling.paused_by_installation from public.connector_installations ci join public.ingestion_connections ic on ic.connector_installation_id = ci.id join public.device_credentials dc on dc.id = ic.device_credential_id join public.device_credentials sibling on sibling.id = '$CMD_INDEPENDENT_CREDENTIAL' where ci.id = '$CMC_INSTALL';")"
if [ "$CMD_PAUSED" = "paused|paused|paused|true|paused|false" ] || [ "$CMD_PAUSED" = "paused|paused|paused|t|paused|f" ]; then
  pass "Connector Stage D: canonical pause atomically pauses compatibility state and marks only active credentials"
else
  fail "Connector Stage D: canonical pause drifted across installation/legacy/credentials ($CMD_PAUSED)"
fi

as_user "$USER_A" "select public.set_connector_installation_paused('$CMC_INSTALL', false);" >/dev/null
CMD_RESUMED="$(psql -d pfe_rls -t -A -c "select ci.status || '|' || coalesce(ci.pre_pause_status, 'none') || '|' || ic.status || '|' || dc.status || '|' || dc.paused_by_installation || '|' || sibling.status || '|' || sibling.paused_by_installation from public.connector_installations ci join public.ingestion_connections ic on ic.connector_installation_id = ci.id join public.device_credentials dc on dc.id = ic.device_credential_id join public.device_credentials sibling on sibling.id = '$CMD_INDEPENDENT_CREDENTIAL' where ci.id = '$CMC_INSTALL';")"
if [ "$CMD_RESUMED" = "healthy|none|active|active|false|paused|false" ] || [ "$CMD_RESUMED" = "healthy|none|active|active|f|paused|f" ]; then
  pass "Connector Stage D: canonical resume preserves independently paused credentials and legacy shadow compatibility"
else
  fail "Connector Stage D: canonical resume changed independent credential state ($CMD_RESUMED)"
fi

CMD_SHADOW="$(psql -d pfe_rls -t -A -c "set role service_role; select matches_legacy || '|' || coalesce(mismatch_code, 'none') from public.resolve_canonical_ingestion_shadow('$CMC_CONNECTION');" | tail -1)"
if [ "$CMD_SHADOW" = "true|none" ] || [ "$CMD_SHADOW" = "t|none" ]; then
  pass "Connector Stage D: canonical lifecycle leaves the Stage C shadow resolver matched"
else
  fail "Connector Stage D: canonical lifecycle created shadow drift ($CMD_SHADOW)"
fi

as_user "$USER_A" "select public.rename_connector_installation('$CMC_INSTALL', '  Canonical phone  ');" >/dev/null
CMD_RENAMED="$(psql -d pfe_rls -t -A -c "select ci.display_name || '|' || ic.label || '|' || dc.label from public.connector_installations ci join public.ingestion_connections ic on ic.connector_installation_id = ci.id join public.device_credentials dc on dc.id = ic.device_credential_id where ci.id = '$CMC_INSTALL';")"
if [ "$CMD_RENAMED" = "Canonical phone|Canonical phone|Canonical phone" ]; then
  pass "Connector Stage D: canonical rename atomically maintains the mapped legacy display name"
else
  fail "Connector Stage D: canonical rename compatibility drifted ($CMD_RENAMED)"
fi

# A canonical-only installation restores its exact pre-pause health state and
# does not conflate the installation display name with an independent device
# label.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.connector_installations set status = 'error' where id = '$CMA_INSTALL_A';" >/dev/null
as_user "$USER_A" "select public.set_connector_installation_paused('$CMA_INSTALL_A', true); select public.set_connector_installation_paused('$CMA_INSTALL_A', false); select public.rename_connector_installation('$CMA_INSTALL_A', 'Canonical-only source');" >/dev/null
CMD_CANONICAL_ONLY="$(psql -d pfe_rls -t -A -c "select ci.status || '|' || coalesce(ci.pre_pause_status, 'none') || '|' || ci.display_name || '|' || dc.status || '|' || dc.label from public.connector_installations ci join public.device_credentials dc on dc.connector_installation_id = ci.id where ci.id = '$CMA_INSTALL_A';")"
if [ "$CMD_CANONICAL_ONLY" = "error|none|Canonical-only source|active|A device" ]; then
  pass "Connector Stage D: canonical-only resume restores health and rename keeps device labels independent"
else
  fail "Connector Stage D: canonical-only lifecycle/rename semantics drifted ($CMD_CANONICAL_ONLY)"
fi

if as_user "$USER_B" "select public.set_connector_installation_paused('$CMC_INSTALL', true);" >/dev/null 2>$ARTIFACT_DIR/pfe_cmd_tenant.log; then
  fail "Connector Stage D: another tenant paused an installation"
else
  pass "Connector Stage D: canonical lifecycle is owner-scoped"
fi
if as_user "$USER_B" "select public.rename_connector_installation('$CMC_INSTALL', 'tenant takeover');" >/dev/null 2>>$ARTIFACT_DIR/pfe_cmd_tenant.log; then
  fail "Connector Stage D: another tenant renamed an installation"
else
  pass "Connector Stage D: canonical rename is owner-scoped"
fi
if as_user "$USER_A" "select public.rename_connector_installation('$CMC_INSTALL', '   ');" >/dev/null 2>>$ARTIFACT_DIR/pfe_cmd_tenant.log; then
  fail "Connector Stage D: canonical rename accepted an empty display name"
else
  pass "Connector Stage D: canonical rename rejects empty display names"
fi
if as_user "$USER_A" "select public.set_connector_installation_paused('$CMC_INSTALL', null);" >/dev/null 2>>$ARTIFACT_DIR/pfe_cmd_tenant.log; then
  fail "Connector Stage D: canonical lifecycle accepted an unspecified pause state"
else
  pass "Connector Stage D: canonical lifecycle rejects an unspecified pause state"
fi
rm -f $ARTIFACT_DIR/pfe_cmd_tenant.log

CMD_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated', 'public.set_connector_installation_paused(uuid, boolean)', 'execute') || '|' || has_function_privilege('anon', 'public.set_connector_installation_paused(uuid, boolean)', 'execute') || '|' || has_function_privilege('authenticated', 'public.rename_connector_installation(uuid, text)', 'execute') || '|' || has_function_privilege('anon', 'public.rename_connector_installation(uuid, text)', 'execute');")"
if [ "$CMD_ACL" = "true|false|true|false" ] || [ "$CMD_ACL" = "t|f|t|f" ]; then
  pass "Connector Stage D: lifecycle RPC execution is authenticated-only"
else
  fail "Connector Stage D: lifecycle RPC grants are incorrect ($CMD_ACL)"
fi

# The canonical authentication resolver is deployed before cutover but is
# callable only by the Edge Function's service role. It returns the canonical
# route plus the compatibility ID needed by the rest of the reversible path.
CMD_CANONICAL_AUTH="$(psql -d pfe_rls -t -A -c "set role service_role; select id || '|' || workspace_id || '|' || account_id || '|' || status || '|' || connector_installation_id || '|' || device_credential_id from public.resolve_canonical_ingestion_credential('cmc-hash-2');" | tail -1)"
CMD_EXPECTED_AUTH="$CMC_CONNECTION|$WORKSPACE_A|$CMC_ACCOUNT|active|$CMC_INSTALL|$(psql -d pfe_rls -t -A -c "select device_credential_id from public.ingestion_connections where id = '$CMC_CONNECTION';")"
if [ "$CMD_CANONICAL_AUTH" = "$CMD_EXPECTED_AUTH" ]; then
  pass "Connector Stage D: canonical credential auth resolves the exact compatibility route"
else
  fail "Connector Stage D: canonical credential auth route drifted ($CMD_CANONICAL_AUTH)"
fi

CMD_AUTH_CREDENTIAL="$(psql -d pfe_rls -t -A -c "select device_credential_id from public.ingestion_connections where id = '$CMC_CONNECTION';")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.device_credentials set expires_at = now() - interval '1 minute' where id = '$CMD_AUTH_CREDENTIAL';" >/dev/null
CMD_EXPIRED_AUTH="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.resolve_canonical_ingestion_credential('cmc-hash-2');" | tail -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.device_credentials set expires_at = null where id = '$CMD_AUTH_CREDENTIAL';" >/dev/null
if [ "$CMD_EXPIRED_AUTH" = "0" ]; then
  pass "Connector Stage D: canonical credential auth rejects expired credentials"
else
  fail "Connector Stage D: canonical credential auth accepted an expired credential"
fi

CMD_CANONICAL_AUTH_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('service_role', 'public.resolve_canonical_ingestion_credential(text)', 'execute') || '|' || has_function_privilege('authenticated', 'public.resolve_canonical_ingestion_credential(text)', 'execute') || '|' || has_function_privilege('anon', 'public.resolve_canonical_ingestion_credential(text)', 'execute');")"
if [ "$CMD_CANONICAL_AUTH_ACL" = "true|false|false" ] || [ "$CMD_CANONICAL_AUTH_ACL" = "t|f|f" ]; then
  pass "Connector Stage D: canonical credential resolver is service-role-only"
else
  fail "Connector Stage D: canonical credential resolver grants are incorrect ($CMD_CANONICAL_AUTH_ACL)"
fi

# The installation rollout control plane is deployed empty/default-legacy.
# An explicit service-only row can select canonical for one installation and
# roll it back without changing any other installation.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.connector_ingestion_rollouts (connector_installation_id, credential_auth_mode) values ('$CMC_INSTALL', 'canonical');" >/dev/null
CMD_SCOPED_CANONICAL="$(psql -d pfe_rls -t -A -c "set role service_role; select credential_auth_mode || '|' || id || '|' || connector_installation_id || '|' || device_credential_id from public.resolve_ingestion_credential_rollout('cmc-hash-2');" | tail -1)"
CMD_EXPECTED_SCOPED_CANONICAL="canonical|$CMC_CONNECTION|$CMC_INSTALL|$CMD_AUTH_CREDENTIAL"
if [ "$CMD_SCOPED_CANONICAL" = "$CMD_EXPECTED_SCOPED_CANONICAL" ]; then
  pass "Connector Stage D: one explicit installation can select canonical credential authentication"
else
  fail "Connector Stage D: installation-scoped canonical auth resolved incorrectly ($CMD_SCOPED_CANONICAL)"
fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.connector_ingestion_rollouts set credential_auth_mode = 'legacy' where connector_installation_id = '$CMC_INSTALL';" >/dev/null
CMD_SCOPED_LEGACY="$(psql -d pfe_rls -t -A -c "set role service_role; select credential_auth_mode || '|' || id || '|' || connector_installation_id || '|' || device_credential_id from public.resolve_ingestion_credential_rollout('cmc-hash-2');" | tail -1)"
CMD_UNCONFIGURED_LEGACY="$(psql -d pfe_rls -t -A -c "set role service_role; select credential_auth_mode || '|' || id || '|' || connector_installation_id || '|' || device_credential_id from public.resolve_ingestion_credential_rollout('cmb-legacy-hash');" | tail -1)"
if [ "$CMD_SCOPED_LEGACY" = "legacy|$CMC_CONNECTION|$CMC_INSTALL|$CMD_AUTH_CREDENTIAL" ] && [ "$CMD_UNCONFIGURED_LEGACY" = "legacy|$CMB_LEGACY|$CMB_INSTALL|$CMB_CREDENTIAL" ]; then
  pass "Connector Stage D: rollout rollback and every unconfigured installation deterministically remain legacy"
else
  fail "Connector Stage D: installation rollout did not default/roll back to legacy (configured=$CMD_SCOPED_LEGACY unconfigured=$CMD_UNCONFIGURED_LEGACY)"
fi

CMD_SCOPED_ROLLOUT_ACL="$(psql -d pfe_rls -t -A -c "select has_table_privilege('service_role', 'public.connector_ingestion_rollouts', 'select') || '|' || has_table_privilege('authenticated', 'public.connector_ingestion_rollouts', 'select') || '|' || has_table_privilege('anon', 'public.connector_ingestion_rollouts', 'select') || '|' || has_function_privilege('service_role', 'public.resolve_ingestion_credential_rollout(text)', 'execute') || '|' || has_function_privilege('authenticated', 'public.resolve_ingestion_credential_rollout(text)', 'execute') || '|' || has_function_privilege('anon', 'public.resolve_ingestion_credential_rollout(text)', 'execute');")"
if [ "$CMD_SCOPED_ROLLOUT_ACL" = "true|false|false|true|false|false" ] || [ "$CMD_SCOPED_ROLLOUT_ACL" = "t|f|f|t|f|f" ]; then
  pass "Connector Stage D: installation rollout state and resolver are service-role-only"
else
  fail "Connector Stage D: installation rollout privileges are incorrect ($CMD_SCOPED_ROLLOUT_ACL)"
fi

# ===========================================================================
# Connector model Stage D: immutable credential rotation and one-way revoke.
# ===========================================================================
echo "=== Connector model Stage D credential history ==="

CMD_ROTATE_HASH_A="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
CMD_ROTATE_HASH_B="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
CMD_ROTATE_HASH_C="cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
CMD_OLD_CREDENTIAL="$(psql -d pfe_rls -t -A -c "select device_credential_id from public.ingestion_connections where id = '$CMC_CONNECTION';")"

# Opted-in users must have an aal2 JWT at the database boundary, even if a
# caller bypasses the server action and invokes PostgREST directly.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into auth.mfa_factors (user_id, status) values ('$USER_A', 'verified');" >/dev/null
if as_user_aal "$USER_A" "aal1" "select public.rotate_device_credential('$CMD_OLD_CREDENTIAL', '$CMD_ROTATE_HASH_A', 'pfe_aa11');" >/dev/null 2>$ARTIFACT_DIR/pfe_cmd_credential.log; then
  fail "Connector Stage D: AAL1 rotated a credential after MFA enrollment"
else
  pass "Connector Stage D: database rotation requires AAL2 after MFA enrollment"
fi

CMD_NEW_CREDENTIAL="$(as_user_aal "$USER_A" "aal2" "select public.rotate_device_credential('$CMD_OLD_CREDENTIAL', '$CMD_ROTATE_HASH_A', 'pfe_aa11');")"
CMD_ROTATION_SHAPE="$(psql -d pfe_rls -t -A -c "select old.status || '|' || (old.revoked_at is not null) || '|' || coalesce(old.legacy_ingestion_connection_id::text, 'none') || '|' || fresh.status || '|' || (fresh.rotated_from_id = old.id) || '|' || (fresh.legacy_ingestion_connection_id = ic.id) || '|' || (ic.device_credential_id = fresh.id) || '|' || (ic.credential_hash = fresh.credential_hash) from public.device_credentials old join public.device_credentials fresh on fresh.id = '$CMD_NEW_CREDENTIAL' join public.ingestion_connections ic on ic.id = '$CMC_CONNECTION' where old.id = '$CMD_OLD_CREDENTIAL';")"
if [ "$CMD_ROTATION_SHAPE" = "revoked|true|none|active|true|true|true|true" ] || [ "$CMD_ROTATION_SHAPE" = "revoked|t|none|active|t|t|t|t" ]; then
  pass "Connector Stage D: rotation retains the revoked predecessor and atomically advances the legacy mapping"
else
  fail "Connector Stage D: immutable rotation shape is wrong ($CMD_ROTATION_SHAPE)"
fi

CMD_ROTATE_SHADOW="$(psql -d pfe_rls -t -A -c "set role service_role; select matches_legacy || '|' || coalesce(mismatch_code, 'none') from public.resolve_canonical_ingestion_shadow('$CMC_CONNECTION');" | tail -1)"
if [ "$CMD_ROTATE_SHADOW" = "true|none" ] || [ "$CMD_ROTATE_SHADOW" = "t|none" ]; then
  pass "Connector Stage D: rotated credential preserves Stage C shadow parity"
else
  fail "Connector Stage D: rotation created shadow drift ($CMD_ROTATE_SHADOW)"
fi

if as_user_aal "$USER_A" "aal2" "select public.rotate_device_credential('$CMD_OLD_CREDENTIAL', '$CMD_ROTATE_HASH_B', 'pfe_bb22');" >/dev/null 2>>$ARTIFACT_DIR/pfe_cmd_credential.log; then
  fail "Connector Stage D: an already-revoked predecessor rotated twice"
else
  pass "Connector Stage D: a revoked predecessor cannot be replayed for rotation"
fi
if as_user "$USER_B" "select public.rotate_device_credential('$CMD_NEW_CREDENTIAL', '$CMD_ROTATE_HASH_B', 'pfe_bb22');" >/dev/null 2>>$ARTIFACT_DIR/pfe_cmd_credential.log; then
  fail "Connector Stage D: another tenant rotated an owned credential"
else
  pass "Connector Stage D: credential rotation is owner-scoped"
fi
if as_user_aal "$USER_A" "aal2" "select public.rotate_device_credential('$CMD_NEW_CREDENTIAL', 'not-a-digest', 'pfe_bad1');" >/dev/null 2>>$ARTIFACT_DIR/pfe_cmd_credential.log; then
  fail "Connector Stage D: rotation accepted a non-SHA-256 credential digest"
else
  pass "Connector Stage D: rotation validates hash-only credential input"
fi

# With no verified factor, the progressive policy still permits AAL1. This
# canonical-only credential also supplies a valid collision target to prove a
# failed rotation rolls back revocation of the current credential.
CMD_B_CREDENTIAL="00000000-0000-4000-8000-000000000112"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.device_credentials
    (id, connector_installation_id, account_id, label, credential_hash,
     credential_prefix)
  values
    ('$CMD_B_CREDENTIAL', '$CMA_INSTALL_B', '$CMA_ACCOUNT_B', 'B device',
     '$CMD_ROTATE_HASH_B', 'pfe_bb22');
" >/dev/null
CMD_B_SUCCESSOR="$(as_user_aal "$USER_B" "aal1" "select public.rotate_device_credential('$CMD_B_CREDENTIAL', '$CMD_ROTATE_HASH_C', 'pfe_cc33');")"
if [ -n "$CMD_B_SUCCESSOR" ]; then
  pass "Connector Stage D: progressive MFA permits AAL1 when no factor is enrolled"
else
  fail "Connector Stage D: progressive MFA blocked a user without an enrolled factor"
fi

if as_user_aal "$USER_A" "aal2" "select public.rotate_device_credential('$CMD_NEW_CREDENTIAL', '$CMD_ROTATE_HASH_C', 'pfe_cc33');" >/dev/null 2>>$ARTIFACT_DIR/pfe_cmd_credential.log; then
  fail "Connector Stage D: rotation accepted a credential-hash collision"
else
  pass "Connector Stage D: credential-hash collision aborts rotation"
fi
CMD_ROLLBACK_SAFE="$(psql -d pfe_rls -t -A -c "select status || '|' || (legacy_ingestion_connection_id = '$CMC_CONNECTION') from public.device_credentials where id = '$CMD_NEW_CREDENTIAL';")"
if [ "$CMD_ROLLBACK_SAFE" = "active|true" ] || [ "$CMD_ROLLBACK_SAFE" = "active|t" ]; then
  pass "Connector Stage D: failed rotation rolls predecessor/backlink changes back atomically"
else
  fail "Connector Stage D: failed rotation left partial state ($CMD_ROLLBACK_SAFE)"
fi

if as_user_aal "$USER_A" "aal1" "select public.revoke_connector_installation('$CMC_INSTALL');" >/dev/null 2>>$ARTIFACT_DIR/pfe_cmd_credential.log; then
  fail "Connector Stage D: AAL1 revoked an installation after MFA enrollment"
else
  pass "Connector Stage D: database revocation requires AAL2 after MFA enrollment"
fi
as_user_aal "$USER_A" "aal2" "select public.revoke_connector_installation('$CMC_INSTALL');" >/dev/null
as_user_aal "$USER_A" "aal2" "select public.revoke_connector_installation('$CMC_INSTALL');" >/dev/null
CMD_REVOKED="$(psql -d pfe_rls -t -A -c "select ci.status || '|' || (ci.revoked_at is not null) || '|' || ic.status || '|' || (ic.revoked_at is not null) || '|' || count(dc.id) || '|' || count(dc.id) filter (where dc.status = 'revoked') from public.connector_installations ci join public.ingestion_connections ic on ic.connector_installation_id = ci.id join public.device_credentials dc on dc.connector_installation_id = ci.id where ci.id = '$CMC_INSTALL' group by ci.status, ci.revoked_at, ic.status, ic.revoked_at;")"
if [ "$CMD_REVOKED" = "revoked|true|revoked|true|3|3" ] || [ "$CMD_REVOKED" = "revoked|t|revoked|t|3|3" ]; then
  pass "Connector Stage D: installation revoke is idempotent and disables every credential plus legacy auth"
else
  fail "Connector Stage D: installation revoke left active authentication state ($CMD_REVOKED)"
fi

CMD_REVOKE_SHADOW="$(psql -d pfe_rls -t -A -c "set role service_role; select matches_legacy || '|' || coalesce(mismatch_code, 'none') from public.resolve_canonical_ingestion_shadow('$CMC_CONNECTION');" | tail -1)"
if [ "$CMD_REVOKE_SHADOW" = "true|none" ] || [ "$CMD_REVOKE_SHADOW" = "t|none" ]; then
  pass "Connector Stage D: permanent revoke preserves Stage C shadow parity"
else
  fail "Connector Stage D: revoke created shadow drift ($CMD_REVOKE_SHADOW)"
fi

CMD_CREDENTIAL_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated', 'public.rotate_device_credential(uuid, text, text)', 'execute') || '|' || has_function_privilege('anon', 'public.rotate_device_credential(uuid, text, text)', 'execute') || '|' || has_function_privilege('authenticated', 'public.revoke_connector_installation(uuid)', 'execute') || '|' || has_function_privilege('anon', 'public.revoke_connector_installation(uuid)', 'execute') || '|' || has_function_privilege('authenticated', 'public.require_progressive_mfa()', 'execute');")"
if [ "$CMD_CREDENTIAL_ACL" = "true|false|true|false|false" ] || [ "$CMD_CREDENTIAL_ACL" = "t|f|t|f|f" ]; then
  pass "Connector Stage D: credential RPCs are authenticated-only and their MFA helper is internal"
else
  fail "Connector Stage D: credential RPC grants are incorrect ($CMD_CREDENTIAL_ACL)"
fi
rm -f $ARTIFACT_DIR/pfe_cmd_credential.log

# ===========================================================================
# Connector model Stage D: multi-source discovery + deterministic routing.
# ===========================================================================
echo "=== Connector model Stage D multi-source routing ==="

CMS_PROVIDER_VOCAB="$(psql -d pfe_rls -t -A -c "select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.accounts'::regclass and conname = 'accounts_provider_check';")"
if [[ "$CMS_PROVIDER_VOCAB" == *"airtel_money"* ]] && [[ "$CMS_PROVIDER_VOCAB" == *"statement"* ]]; then
  pass "Connector Stage D: account projections accept the canonical provider vocabulary"
else
  fail "Connector Stage D: account/source provider vocabularies remain inconsistent ($CMS_PROVIDER_VOCAB)"
fi

CMS_INSTALL="00000000-0000-4000-8000-000000000121"
CMS_CREDENTIAL="00000000-0000-4000-8000-000000000122"
CMS_SCOPED_CREDENTIAL="00000000-0000-4000-8000-000000000123"
CMS_SOURCE_A="$(printf '1%.0s' {1..64})"
CMS_SOURCE_B="$(printf '2%.0s' {1..64})"
CMS_ACCOUNT_CURRENT="$(printf '3%.0s' {1..64})"
CMS_ACCOUNT_SAVINGS="$(printf '4%.0s' {1..64})"
CMS_ACCOUNT_BUSINESS="$(printf '5%.0s' {1..64})"
CMS_DISCOVERY="[{\"source_ref_hash\":\"$CMS_SOURCE_A\",\"provider_key\":\"example_bank_rw\",\"provider\":\"bank\",\"source_type\":\"bank_account\",\"display_name\":\"Personal banking\",\"masked_identifier\":\"•••• 1001\",\"currency\":\"RWF\",\"accounts\":[{\"account_ref_hash\":\"$CMS_ACCOUNT_CURRENT\",\"display_name\":\"Current\",\"provider\":\"bank\",\"currency\":\"RWF\"},{\"account_ref_hash\":\"$CMS_ACCOUNT_SAVINGS\",\"display_name\":\"Savings\",\"provider\":\"bank\",\"currency\":\"RWF\"}]},{\"source_ref_hash\":\"$CMS_SOURCE_B\",\"provider_key\":\"example_bank_rw\",\"provider\":\"bank\",\"source_type\":\"bank_account\",\"display_name\":\"Business banking\",\"masked_identifier\":\"•••• 2002\",\"currency\":\"RWF\",\"accounts\":[{\"account_ref_hash\":\"$CMS_ACCOUNT_BUSINESS\",\"display_name\":\"Business current\",\"provider\":\"bank\",\"currency\":\"RWF\"}]}]"

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.connector_installations
    (id, owner_user_id, home_workspace_id, connector_key, display_name,
     status, auth_mode)
  values
    ('$CMS_INSTALL', '$USER_A', '$WORKSPACE_A', 'bank_open_api_v1',
     'Multi-source bank', 'healthy', 'device_secret');
  insert into public.device_credentials
    (id, connector_installation_id, label, credential_hash, credential_prefix)
  values
    ('$CMS_CREDENTIAL', '$CMS_INSTALL', 'Bank event agent',
     'cms-credential-hash', 'cms_cred');
" >/dev/null

CMS_FIRST="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.apply_connector_discovery('$CMS_INSTALL', '$CMS_DISCOVERY'::jsonb);" | tail -1)"
CMS_IDS_BEFORE="$(psql -d pfe_rls -t -A -c "select string_agg(fs.id || ':' || a.id, ',' order by fs.external_source_ref_hash, a.external_account_ref_hash) from public.financial_sources fs join public.accounts a on a.financial_source_id = fs.id where fs.connector_installation_id = '$CMS_INSTALL';")"
CMS_SECOND="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.apply_connector_discovery('$CMS_INSTALL', '$CMS_DISCOVERY'::jsonb);" | tail -1)"
CMS_IDS_AFTER="$(psql -d pfe_rls -t -A -c "select string_agg(fs.id || ':' || a.id, ',' order by fs.external_source_ref_hash, a.external_account_ref_hash) from public.financial_sources fs join public.accounts a on a.financial_source_id = fs.id where fs.connector_installation_id = '$CMS_INSTALL';")"
CMS_COUNTS="$(psql -d pfe_rls -t -A -c "select count(distinct fs.id) || '|' || count(a.id) from public.financial_sources fs join public.accounts a on a.financial_source_id = fs.id where fs.connector_installation_id = '$CMS_INSTALL';")"
if [ "$CMS_FIRST" = "3" ] && [ "$CMS_SECOND" = "3" ] && [ "$CMS_COUNTS" = "2|3" ] && [ "$CMS_IDS_BEFORE" = "$CMS_IDS_AFTER" ]; then
  pass "Connector Stage D: discovery idempotently materializes two sources and three stable accounts"
else
  fail "Connector Stage D: discovery identity/idempotence drifted (first=$CMS_FIRST second=$CMS_SECOND counts=$CMS_COUNTS)"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.resolve_connector_event_route('$CMS_CREDENTIAL');" >/dev/null 2>$ARTIFACT_DIR/pfe_cms_route.log; then
  fail "Connector Stage D: unscoped credential guessed between multiple sources"
else
  pass "Connector Stage D: multiple sources require a stable source discriminator"
fi
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.resolve_connector_event_route('$CMS_CREDENTIAL', '$CMS_SOURCE_A');" >/dev/null 2>>$ARTIFACT_DIR/pfe_cms_route.log; then
  fail "Connector Stage D: source discriminator guessed between multiple accounts"
else
  pass "Connector Stage D: multiple accounts require a stable account discriminator"
fi

CMS_BUSINESS_ROUTE="$(psql -d pfe_rls -t -A -c "set role service_role; select financial_source_id || '|' || account_id || '|' || workspace_id from public.resolve_connector_event_route('$CMS_CREDENTIAL', '$CMS_SOURCE_B');" | tail -1)"
CMS_BUSINESS_EXPECTED="$(psql -d pfe_rls -t -A -c "select fs.id || '|' || a.id || '|' || a.workspace_id from public.financial_sources fs join public.accounts a on a.financial_source_id = fs.id where fs.connector_installation_id = '$CMS_INSTALL' and fs.external_source_ref_hash = '$CMS_SOURCE_B' and a.external_account_ref_hash = '$CMS_ACCOUNT_BUSINESS';")"
CMS_SAVINGS_ROUTE="$(psql -d pfe_rls -t -A -c "set role service_role; select financial_source_id || '|' || account_id || '|' || workspace_id from public.resolve_connector_event_route('$CMS_CREDENTIAL', '$CMS_SOURCE_A', '$CMS_ACCOUNT_SAVINGS');" | tail -1)"
CMS_SAVINGS_EXPECTED="$(psql -d pfe_rls -t -A -c "select fs.id || '|' || a.id || '|' || a.workspace_id from public.financial_sources fs join public.accounts a on a.financial_source_id = fs.id where fs.connector_installation_id = '$CMS_INSTALL' and fs.external_source_ref_hash = '$CMS_SOURCE_A' and a.external_account_ref_hash = '$CMS_ACCOUNT_SAVINGS';")"
if [ "$CMS_BUSINESS_ROUTE" = "$CMS_BUSINESS_EXPECTED" ] && [ "$CMS_SAVINGS_ROUTE" = "$CMS_SAVINGS_EXPECTED" ]; then
  pass "Connector Stage D: unique and explicitly discriminated routes resolve deterministically"
else
  fail "Connector Stage D: deterministic routes drifted (business=$CMS_BUSINESS_ROUTE savings=$CMS_SAVINGS_ROUTE)"
fi

CMS_CURRENT_ID="$(psql -d pfe_rls -t -A -c "select a.id from public.accounts a join public.financial_sources fs on fs.id = a.financial_source_id where fs.connector_installation_id = '$CMS_INSTALL' and fs.external_source_ref_hash = '$CMS_SOURCE_A' and a.external_account_ref_hash = '$CMS_ACCOUNT_CURRENT';")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.device_credentials (id, connector_installation_id, account_id, label, credential_hash, credential_prefix) values ('$CMS_SCOPED_CREDENTIAL', '$CMS_INSTALL', '$CMS_CURRENT_ID', 'Current-only agent', 'cms-scoped-hash', 'cms_scope');" >/dev/null
CMS_SCOPED_ROUTE="$(psql -d pfe_rls -t -A -c "set role service_role; select account_id from public.resolve_connector_event_route('$CMS_SCOPED_CREDENTIAL');" | tail -1)"
if [ "$CMS_SCOPED_ROUTE" = "$CMS_CURRENT_ID" ]; then
  pass "Connector Stage D: least-privilege credential scope resolves without client routing input"
else
  fail "Connector Stage D: scoped credential did not resolve its bound account"
fi
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.resolve_connector_event_route('$CMS_SCOPED_CREDENTIAL', '$CMS_SOURCE_B', '$CMS_ACCOUNT_BUSINESS');" >/dev/null 2>>$ARTIFACT_DIR/pfe_cms_route.log; then
  fail "Connector Stage D: scoped credential accepted a conflicting discriminator"
else
  pass "Connector Stage D: scoped credentials reject conflicting source/account discriminators"
fi

CMS_UNSAFE="[{\"source_ref_hash\":\"$CMS_SOURCE_A\",\"provider_key\":\"example_bank_rw\",\"provider\":\"bank\",\"source_type\":\"bank_account\",\"display_name\":\"Unsafe\",\"currency\":\"RWF\",\"access_token\":\"secret\",\"accounts\":[]}]"
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.apply_connector_discovery('$CMS_INSTALL', '$CMS_UNSAFE'::jsonb);" >/dev/null 2>>$ARTIFACT_DIR/pfe_cms_route.log; then
  fail "Connector Stage D: discovery accepted an unknown secret-bearing field"
else
  pass "Connector Stage D: discovery rejects unknown fields instead of storing provider secrets"
fi

CMS_CROSS_INSTALL="[{\"source_ref_hash\":\"$CMS_SOURCE_A\",\"provider_key\":\"example_bank_rw\",\"provider\":\"bank\",\"source_type\":\"bank_account\",\"display_name\":\"Tenant B banking\",\"masked_identifier\":\"•••• 1001\",\"currency\":\"RWF\",\"accounts\":[{\"account_ref_hash\":\"$CMS_ACCOUNT_CURRENT\",\"display_name\":\"Tenant B current\",\"provider\":\"bank\",\"currency\":\"RWF\"}]}]"
CMS_CROSS_APPLIED="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.apply_connector_discovery('$CMA_INSTALL_B', '$CMS_CROSS_INSTALL'::jsonb);" | tail -1)"
CMS_CROSS_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.financial_sources where external_source_ref_hash = '$CMS_SOURCE_A' and connector_installation_id in ('$CMS_INSTALL', '$CMA_INSTALL_B');")"
if [ "$CMS_CROSS_APPLIED" = "1" ] && [ "$CMS_CROSS_COUNT" = "2" ]; then
  pass "Connector Stage D: identical provider references coexist in separate installations"
else
  fail "Connector Stage D: installation-scoped provider identity collapsed across tenants"
fi
rm -f $ARTIFACT_DIR/pfe_cms_route.log

CMS_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('service_role', 'public.apply_connector_discovery(uuid,jsonb)', 'execute') || '|' || has_function_privilege('authenticated', 'public.apply_connector_discovery(uuid,jsonb)', 'execute') || '|' || has_function_privilege('anon', 'public.apply_connector_discovery(uuid,jsonb)', 'execute') || '|' || has_function_privilege('service_role', 'public.resolve_connector_event_route(uuid,text,text)', 'execute') || '|' || has_function_privilege('authenticated', 'public.resolve_connector_event_route(uuid,text,text)', 'execute') || '|' || has_function_privilege('anon', 'public.resolve_connector_event_route(uuid,text,text)', 'execute');")"
if [ "$CMS_ACL" = "true|false|false|true|false|false" ] || [ "$CMS_ACL" = "t|f|f|t|f|f" ]; then
  pass "Connector Stage D: discovery and routing RPCs are service-role-only"
else
  fail "Connector Stage D: discovery/routing RPC grants are incorrect ($CMS_ACL)"
fi

# Provider adapter route-health rollout evidence: aggregate and service-only.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  select public.record_connector_adapter_route_observation('$CMS_CREDENTIAL', 'match');
  select public.record_connector_adapter_route_observation('$CMS_CREDENTIAL', 'mismatch', 'adapter_account_mismatch');
  select public.record_connector_adapter_route_observation('$CMS_CREDENTIAL', 'resolver_error', 'adapter_route_resolver_error');
  select public.record_connector_adapter_route_observation('$CMS_CREDENTIAL', 'envelope_error', 'route_discriminator_invalid');
" >/dev/null
CMS_ADAPTER_HEALTH="$(psql -d pfe_rls -t -A -c "select observation_count || '|' || match_count || '|' || mismatch_count || '|' || resolver_error_count || '|' || envelope_error_count || '|' || last_failure_code from public.connector_adapter_route_health where connector_installation_id = '$CMS_INSTALL';")"
if [ "$CMS_ADAPTER_HEALTH" = "4|1|1|1|1|route_discriminator_invalid" ]; then
  pass "Connector adapter: rollout health records redacted aggregate outcomes"
else
  fail "Connector adapter: rollout health counters drifted ($CMS_ADAPTER_HEALTH)"
fi

CMS_ADAPTER_ACL="$(psql -d pfe_rls -t -A -c "select has_table_privilege('service_role', 'public.connector_adapter_route_health', 'select') || '|' || has_table_privilege('authenticated', 'public.connector_adapter_route_health', 'select') || '|' || has_table_privilege('anon', 'public.connector_adapter_route_health', 'select') || '|' || has_function_privilege('service_role', 'public.record_connector_adapter_route_observation(uuid,text,text)', 'execute') || '|' || has_function_privilege('authenticated', 'public.record_connector_adapter_route_observation(uuid,text,text)', 'execute') || '|' || has_function_privilege('anon', 'public.record_connector_adapter_route_observation(uuid,text,text)', 'execute');")"
if [ "$CMS_ADAPTER_ACL" = "true|false|false|true|false|false" ] || [ "$CMS_ADAPTER_ACL" = "t|f|f|t|f|f" ]; then
  pass "Connector adapter: rollout health table and recorder are service-role-only"
else
  fail "Connector adapter: rollout health privileges are incorrect ($CMS_ADAPTER_ACL)"
fi

# Installation-scoped MTN canary: pair hashes onto the existing dual-write
# route, prove deterministic resolution, then evaluate only post-enable health.
CANARY_SOURCE="00000000-0000-4000-8000-000000000131"
CANARY_ACCOUNT="00000000-0000-4000-8000-000000000132"
CANARY_SOURCE_HASH="$(printf '6%.0s' {1..64})"
CANARY_ACCOUNT_HASH="$(printf '7%.0s' {1..64})"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.financial_sources
    (id, owner_user_id, provider, source_type, display_name, currency)
  values ('$CANARY_SOURCE', '$USER_A', 'mtn_momo', 'mobile_money',
    'Canary MTN source', 'RWF');
  insert into public.accounts
    (id, workspace_id, financial_source_id, name, provider, currency)
  values ('$CANARY_ACCOUNT', '$WORKSPACE_A', '$CANARY_SOURCE',
    'Canary MTN account', 'mtn_momo', 'RWF');
" >/dev/null
CANARY_CONNECTION="$(as_user "$USER_A" "select public.create_ingestion_connection_dual_write('$WORKSPACE_A', '$CANARY_ACCOUNT', 'Canary phone', 'mtn_momo', 'canary-credential-hash', 'canary_p');")"
if as_user_aal "$USER_A" "aal2" "select public.pair_mtn_momo_adapter_canary('$CANARY_CONNECTION', '$CANARY_SOURCE_HASH', '$CANARY_ACCOUNT_HASH', 'MTN MoMo •••• 0001');" >/dev/null 2>$ARTIFACT_DIR/pfe_canary_admin.log; then
  fail "Connector adapter canary: a non-platform-admin owner occupied the controlled canary slot"
else
  pass "Connector adapter canary: pairing is restricted to the platform admin who owns the controlled installation"
fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.profiles set is_platform_admin = true where id = '$USER_A';" >/dev/null
CANARY_INSTALL="$(as_user_aal "$USER_A" "aal2" "select public.pair_mtn_momo_adapter_canary('$CANARY_CONNECTION', '$CANARY_SOURCE_HASH', '$CANARY_ACCOUNT_HASH', 'MTN MoMo •••• 0001');")"
CANARY_INSTALL_CANONICAL="$(as_user_aal "$USER_A" "aal2" "select public.pair_mtn_momo_adapter_canary_by_installation('$CANARY_INSTALL', '$CANARY_SOURCE_HASH', '$CANARY_ACCOUNT_HASH', 'MTN MoMo •••• 0001');")"
if [ "$CANARY_INSTALL_CANONICAL" = "$CANARY_INSTALL" ]; then
  pass "Connector Stage D: canonical UI pairs the canary without exposing a legacy connection ID"
else
  fail "Connector Stage D: canonical installation pairing resolved the wrong route ($CANARY_INSTALL_CANONICAL)"
fi
CANARY_BOUND="$(psql -d pfe_rls -t -A -c "select (fs.external_source_ref_hash = '$CANARY_SOURCE_HASH') || '|' || (a.external_account_ref_hash = '$CANARY_ACCOUNT_HASH') || '|' || canary.enabled from public.financial_sources fs join public.accounts a on a.financial_source_id = fs.id join public.connector_adapter_canaries canary on canary.connector_installation_id = fs.connector_installation_id where fs.id = '$CANARY_SOURCE';")"
if [ "$CANARY_BOUND" = "true|true|true" ] || [ "$CANARY_BOUND" = "t|t|t" ]; then
  pass "Connector adapter canary: owner pairing binds hashes onto the existing route and enables only its installation"
else
  fail "Connector adapter canary: pairing did not bind the existing route ($CANARY_BOUND)"
fi

CANARY_CREDENTIAL="$(psql -d pfe_rls -t -A -c "select device_credential_id from public.ingestion_connections where id = '$CANARY_CONNECTION';")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  select public.record_connector_adapter_route_observation('$CANARY_CREDENTIAL', 'match');
  select public.record_connector_adapter_route_observation('$CANARY_CREDENTIAL', 'match');
  select public.record_connector_adapter_route_observation('$CANARY_CREDENTIAL', 'match');
  select public.record_connector_adapter_route_observation('$CANARY_CREDENTIAL', 'match');
  select public.record_connector_adapter_route_observation('$CANARY_CREDENTIAL', 'match');
" >/dev/null
CANARY_STATUS="$(as_user "$USER_A" "select observation_count || '|' || match_count || '|' || mismatch_count || '|' || ready_for_broader_rollout from public.get_connector_adapter_canary_status() where connector_installation_id = '$CANARY_INSTALL';")"
if [ "$CANARY_STATUS" = "5|5|0|true" ] || [ "$CANARY_STATUS" = "5|5|0|t" ]; then
  pass "Connector adapter canary: five clean post-enable matches satisfy the broader-rollout evidence gate"
else
  fail "Connector adapter canary: health evaluation drifted ($CANARY_STATUS)"
fi

as_user_aal "$USER_A" "aal2" "select public.set_connector_adapter_canary_enabled('$CANARY_INSTALL', false);" >/dev/null
CANARY_DISABLED="$(psql -d pfe_rls -t -A -c "select not enabled and disabled_at is not null from public.connector_adapter_canaries where connector_installation_id = '$CANARY_INSTALL';")"
if [ "$CANARY_DISABLED" = "true" ] || [ "$CANARY_DISABLED" = "t" ]; then
  pass "Connector adapter canary: owner kill switch disables routing without removing paired identity"
else
  fail "Connector adapter canary: kill switch failed ($CANARY_DISABLED)"
fi

CANARY_ACL="$(psql -d pfe_rls -t -A -c "select has_table_privilege('service_role', 'public.connector_adapter_canaries', 'select') || '|' || has_table_privilege('authenticated', 'public.connector_adapter_canaries', 'select') || '|' || has_table_privilege('anon', 'public.connector_adapter_canaries', 'select') || '|' || has_function_privilege('authenticated', 'public.pair_mtn_momo_adapter_canary(uuid,text,text,text)', 'execute') || '|' || has_function_privilege('anon', 'public.pair_mtn_momo_adapter_canary(uuid,text,text,text)', 'execute') || '|' || has_function_privilege('authenticated', 'public.get_connector_adapter_canary_status()', 'execute') || '|' || has_function_privilege('authenticated', 'public.pair_mtn_momo_adapter_canary_by_installation(uuid,text,text,text)', 'execute') || '|' || has_function_privilege('anon', 'public.pair_mtn_momo_adapter_canary_by_installation(uuid,text,text,text)', 'execute') || '|' || has_function_privilege('authenticated', 'public.get_connector_canonical_read_cutover_status()', 'execute') || '|' || has_function_privilege('anon', 'public.get_connector_canonical_read_cutover_status()', 'execute');")"
if [ "$CANARY_ACL" = "true|false|false|true|false|true|true|false|true|false" ] || [ "$CANARY_ACL" = "t|f|f|t|f|t|t|f|t|f" ]; then
  pass "Connector adapter canary: allowlist is service-only while owner workflows use narrow authenticated RPCs"
else
  fail "Connector adapter canary: privileges are incorrect ($CANARY_ACL)"
fi

# Shared-workspace canonical visibility. Use isolated users so readiness is
# evaluated only against the fixture under test, independent of earlier rows.
CUTOVER_SHARED_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('connector-shared-owner@example.com') returning id;" | head -1)"
CUTOVER_SHARED_MEMBER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('connector-shared-member@example.com') returning id;" | head -1)"
CUTOVER_SHARED_WS="$(as_user "$CUTOVER_SHARED_OWNER" "select public.create_household_workspace('Connector shared household');")"
CUTOVER_SHARED_SOURCE="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$CUTOVER_SHARED_OWNER', 'mtn_momo', 'mobile_money', 'Shared connector source', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
CUTOVER_SHARED_ACCOUNT="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, financial_source_id, name, provider, currency) values ('$CUTOVER_SHARED_WS', '$CUTOVER_SHARED_SOURCE', 'Shared connector account', 'mtn_momo', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.workspace_memberships
    (workspace_id, user_id, role, status, joined_at)
  values
    ('$CUTOVER_SHARED_WS', '$CUTOVER_SHARED_MEMBER', 'member', 'active', now());
  insert into public.source_space_links
    (financial_source_id, workspace_id, visibility_mode, status, created_by)
  values
    ('$CUTOVER_SHARED_SOURCE', '$CUTOVER_SHARED_WS', 'share_transactions', 'active', '$CUTOVER_SHARED_OWNER');
" >/dev/null
CUTOVER_SHARED_CONNECTION="$(as_user "$CUTOVER_SHARED_OWNER" "select public.create_ingestion_connection_dual_write('$CUTOVER_SHARED_WS', '$CUTOVER_SHARED_ACCOUNT', 'Shared phone', 'mtn_momo', 'cutover-shared-hash', 'cut_shr');")"
CUTOVER_SHARED_INSTALL="$(psql -d pfe_rls -t -A -c "select connector_installation_id from public.ingestion_connections where id = '$CUTOVER_SHARED_CONNECTION';")"
CUTOVER_SHARED_CREDENTIAL="$(psql -d pfe_rls -t -A -c "select device_credential_id from public.ingestion_connections where id = '$CUTOVER_SHARED_CONNECTION';")"
CUTOVER_SHARED_UNSCOPED="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.device_credentials (connector_installation_id, label, credential_hash, credential_prefix) values ('$CUTOVER_SHARED_INSTALL', 'Owner-wide agent', 'cutover-shared-unscoped-hash', 'cut_wide') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
CUTOVER_SHARED_READ="$(as_user "$CUTOVER_SHARED_MEMBER" "select (select count(*) from public.connector_installations where id = '$CUTOVER_SHARED_INSTALL') || '|' || (select count(*) from public.device_credentials where id = '$CUTOVER_SHARED_CREDENTIAL') || '|' || (select count(*) from public.device_credentials where id = '$CUTOVER_SHARED_UNSCOPED') || '|' || blocking_count || '|' || ready from public.get_connector_canonical_read_cutover_status();")"
if [ "$CUTOVER_SHARED_READ" = "1|1|0|0|true" ] || [ "$CUTOVER_SHARED_READ" = "1|1|0|0|t" ]; then
  pass "Connector Stage D: a member reads shared account-scoped metadata, not owner-wide credentials, and exact mappings open canonical cutover"
else
  fail "Connector Stage D: shared canonical visibility or readiness is wrong ($CUTOVER_SHARED_READ)"
fi
if as_user "$CUTOVER_SHARED_MEMBER" "select credential_hash from public.device_credentials where id = '$CUTOVER_SHARED_CREDENTIAL';" >/dev/null 2>$ARTIFACT_DIR/pfe_cutover_shared_secret.log; then
  fail "Connector Stage D: a shared-workspace member could read a credential hash"
else
  pass "Connector Stage D: shared credential metadata never exposes credential hashes"
fi
if as_user_aal "$CUTOVER_SHARED_MEMBER" "aal2" "select public.rename_connector_installation('$CUTOVER_SHARED_INSTALL', 'Member rename');" >/dev/null 2>$ARTIFACT_DIR/pfe_cutover_shared_manage.log; then
  fail "Connector Stage D: a shared-workspace member managed another user's installation"
else
  pass "Connector Stage D: shared canonical visibility remains read-only for non-owners"
fi
rm -f $ARTIFACT_DIR/pfe_cutover_shared_secret.log $ARTIFACT_DIR/pfe_cutover_shared_manage.log

# An installation itself is safe workspace metadata, but an account-scoped
# credential and cutover mapping remain hidden while its household source is
# private. This is the no-implicit-sharing privacy boundary.
CUTOVER_PRIVATE_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('connector-private-owner@example.com') returning id;" | head -1)"
CUTOVER_PRIVATE_MEMBER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('connector-private-member@example.com') returning id;" | head -1)"
CUTOVER_PRIVATE_WS="$(as_user "$CUTOVER_PRIVATE_OWNER" "select public.create_household_workspace('Connector private household');")"
CUTOVER_PRIVATE_SOURCE="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$CUTOVER_PRIVATE_OWNER', 'mtn_momo', 'mobile_money', 'Private connector source', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
CUTOVER_PRIVATE_ACCOUNT="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, financial_source_id, name, provider, currency) values ('$CUTOVER_PRIVATE_WS', '$CUTOVER_PRIVATE_SOURCE', 'Private connector account', 'mtn_momo', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.workspace_memberships
    (workspace_id, user_id, role, status, joined_at)
  values
    ('$CUTOVER_PRIVATE_WS', '$CUTOVER_PRIVATE_MEMBER', 'member', 'active', now());
" >/dev/null
CUTOVER_PRIVATE_CONNECTION="$(as_user "$CUTOVER_PRIVATE_OWNER" "select public.create_ingestion_connection_dual_write('$CUTOVER_PRIVATE_WS', '$CUTOVER_PRIVATE_ACCOUNT', 'Private phone', 'mtn_momo', 'cutover-private-hash', 'cut_prv');")"
CUTOVER_PRIVATE_INSTALL="$(psql -d pfe_rls -t -A -c "select connector_installation_id from public.ingestion_connections where id = '$CUTOVER_PRIVATE_CONNECTION';")"
CUTOVER_PRIVATE_CREDENTIAL="$(psql -d pfe_rls -t -A -c "select device_credential_id from public.ingestion_connections where id = '$CUTOVER_PRIVATE_CONNECTION';")"
CUTOVER_PRIVATE_READ="$(as_user "$CUTOVER_PRIVATE_MEMBER" "select (select count(*) from public.connector_installations where id = '$CUTOVER_PRIVATE_INSTALL') || '|' || (select count(*) from public.device_credentials where id = '$CUTOVER_PRIVATE_CREDENTIAL') || '|' || (blocking_count > 0) || '|' || (not ready) from public.get_connector_canonical_read_cutover_status();")"
if [ "$CUTOVER_PRIVATE_READ" = "1|0|true|true" ] || [ "$CUTOVER_PRIVATE_READ" = "1|0|t|t" ]; then
  pass "Connector Stage D: private household sources hide scoped credentials and keep canonical cutover fail-closed"
else
  fail "Connector Stage D: private household source visibility leaked or failed open ($CUTOVER_PRIVATE_READ)"
fi

CUTOVER_EMPTY_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('connector-cutover-empty@example.com') returning id;" | head -1)"
CUTOVER_READY="$(as_user "$CUTOVER_EMPTY_USER" "select (blocking_count = 0) || '|' || ready from public.get_connector_canonical_read_cutover_status();")"
if [ "$CUTOVER_READY" = "true|true" ] || [ "$CUTOVER_READY" = "t|t" ]; then
  pass "Connector Stage D: users with no visible legacy rows satisfy the canonical settings cutover gate"
else
  fail "Connector Stage D: an empty canonical visibility set did not open read cutover ($CUTOVER_READY)"
fi
rm -f $ARTIFACT_DIR/pfe_canary_admin.log

# The Stage D sections above needed USER_A to own a verified factor so aal1 versus aal2 could
# be exercised. From here on USER_A is an ordinary account again: with the database refusing
# aal1 sessions of users who have a verified factor (20270312000000), leaving it enrolled would
# make every plain as_user "$USER_A" check below read nothing and pass or fail for the wrong reason.
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "delete from auth.mfa_factors where user_id = '$USER_A';"

# Phase V PR4b: visible_source_ids_for_user - the auth.uid()-free source
# visibility the scheduled-report generator uses for household members.
# Fresh household V4_HH: USER_A owner, USER_R member; V4_SRC_A (USER_A's,
# shared in) and V4_SRC_R (USER_R's, not shared).
# ===========================================================================
echo "=== Phase V PR4b: report source visibility ==="

V4_HH="$(as_user "$USER_A" "select public.create_household_workspace('V4 Household');")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$V4_HH', 'r-invitee@example.com', 'member', 'v4-token-1', 'v4-pref-1', '$USER_A');" >/dev/null
as_user "$USER_R" "select public.accept_workspace_invite('v4-token-1');" >/dev/null

V4_SRC_A="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_A', 'mtn_momo', 'mobile_money', 'A shared src (V4)', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
V4_SRC_R="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_R', 'mtn_momo', 'mobile_money', 'R private src (V4)', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
as_user "$USER_A" "select public.allocate_source_to_space('$V4_SRC_A', '$V4_HH', 'share_transactions', false, now());" >/dev/null

V4_A_SEES_SHARED="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.visible_source_ids_for_user('$V4_HH', '$USER_A') s(id) where s.id = '$V4_SRC_A';" | tail -1)"
V4_A_SEES_PRIVATE="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.visible_source_ids_for_user('$V4_HH', '$USER_A') s(id) where s.id = '$V4_SRC_R';" | tail -1)"
V4_R_SEES_OWN="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.visible_source_ids_for_user('$V4_HH', '$USER_R') s(id) where s.id = '$V4_SRC_R';" | tail -1)"
V4_R_SEES_SHARED="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.visible_source_ids_for_user('$V4_HH', '$USER_R') s(id) where s.id = '$V4_SRC_A';" | tail -1)"
if [ "$V4_A_SEES_SHARED" = "1" ] && [ "$V4_A_SEES_PRIVATE" = "0" ] && [ "$V4_R_SEES_OWN" = "1" ] && [ "$V4_R_SEES_SHARED" = "1" ]; then
  pass "Phase V PR4b: visible_source_ids_for_user returns owned + shared-in sources per user, and hides another member's unshared source"
else
  fail "Phase V PR4b: visibility wrong (A shared=$V4_A_SEES_SHARED A private=$V4_A_SEES_PRIVATE R own=$V4_R_SEES_OWN R shared=$V4_R_SEES_SHARED)"
fi

# service-role-only.
if as_user "$USER_A" "select public.visible_source_ids_for_user('$V4_HH', '$USER_A');" >/dev/null 2>$ARTIFACT_DIR/pfe_v_pr4b.log; then
  fail "Phase V PR4b: visible_source_ids_for_user was callable by an authenticated user"
else
  pass "Phase V PR4b: visible_source_ids_for_user is service-role-only"
fi
rm -f $ARTIFACT_DIR/pfe_v_pr4b.log

# ===========================================================================
# Phase W PR6: production-readiness invariants for the Spaces program.
#   1. The Spaces migrations never mutate an existing ledger row's money
#      fields (a Phase G transaction is byte-identical after the full
#      Q->W chain has applied).
#   2. anon has zero privilege on every table the Spaces program added.
# ===========================================================================
echo "=== Phase W PR6: production-readiness invariants ==="

W6_LEDGER="$(psql -d pfe_rls -t -A -c "select amount_rwf || '/' || fee_rwf || '/' || net_effect_rwf from public.transactions where id = '$GTXN1';")"
if [ "$W6_LEDGER" = "1200/0/-1200" ]; then
  pass "Phase W PR6: a pre-Spaces transaction's amount / fee / net_effect are unchanged after the full Q->W migration chain"
else
  fail "Phase W PR6: a pre-Spaces transaction's money fields drifted (got '$W6_LEDGER', expected '1200/0/-1200')"
fi

W6_ANON="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public' and table_name in ('financial_sources', 'source_space_links', 'raw_financial_events', 'notifications', 'budget_threshold_state', 'transaction_member_attributions', 'goal_participants', 'space_activity', 'space_audit_events', 'space_member_notification_prefs', 'space_member_capability_grants', 'workspace_categories');")"
if [ "$W6_ANON" = "0" ]; then
  pass "Phase W PR6: anon holds no privilege on any table the Spaces program added"
else
  fail "Phase W PR6: anon holds $W6_ANON grant(s) on a Spaces table - lockdown regression"
fi

# ===========================================================================
# Operational health: aggregate-only service snapshot across ingestion,
# duplicate review, scheduled reports, email, and reconciliation.
# ===========================================================================
echo "=== operational health snapshot ==="

OPS_HEALTH_SHAPE="$(psql -d pfe_rls -t -A -c "set role service_role; with snapshot as (select public.get_operational_health_snapshot(60) as s) select (s ? 'captured_at') || '|' || (s ? 'window_minutes') || '|' || (s ? 'ingestion') || '|' || (s ? 'duplicates') || '|' || (s ? 'jobs') || '|' || (s ? 'email') || '|' || (s ? 'reconciliation') || '|' || (s ? 'integrations') || '|' || (jsonb_typeof(s->'ingestion'->'received') = 'number') || '|' || (jsonb_typeof(s->'integrations'->'open_conflicts') = 'number') from snapshot;" | tail -1)"
if [ "$OPS_HEALTH_SHAPE" = "true|true|true|true|true|true|true|true|true|true" ] || [ "$OPS_HEALTH_SHAPE" = "t|t|t|t|t|t|t|t|t|t" ]; then
  pass "operational health returns aggregate metrics for all six monitored domains (incl. integrations)"
else
  fail "operational health snapshot shape drifted ($OPS_HEALTH_SHAPE)"
fi

# Integrations Phase 3 P3-PR7 (20261120000000): the integrations block gains
# accountant-package + connected-ledger aggregates, still identifier-free.
OPS_HEALTH_P3="$(psql -d pfe_rls -t -A -c "set role service_role; select
  (jsonb_typeof(s->'integrations'->'accountant_packages_failed') = 'number') || '|' ||
  (jsonb_typeof(s->'integrations'->'oldest_pending_accountant_package_age_seconds') = 'number') || '|' ||
  (jsonb_typeof(s->'integrations'->'ledger_syncs_failed') = 'number') || '|' ||
  (jsonb_typeof(s->'integrations'->'ledgers_needing_auth') = 'number')
  from (select public.get_operational_health_snapshot(60) as s) q;" | tail -1)"
if [ "$OPS_HEALTH_P3" = "true|true|true|true" ] || [ "$OPS_HEALTH_P3" = "t|t|t|t" ]; then
  pass "Integrations P3: operational health exposes accountant-package + ledger aggregates as numbers"
else
  fail "Integrations P3: operational health P3 keys drifted ($OPS_HEALTH_P3)"
fi

# Integrations Phase 4 P4-PR7 (20261124000000): the integrations block gains
# developer-platform aggregates (API request volume, active keys, webhook
# delivery failures, failing subscriptions), still identifier-free and
# service-role only. No new table/grant - wrapper-only create-or-replace.
OPS_HEALTH_P4="$(psql -d pfe_rls -t -A -c "set role service_role; select
  (jsonb_typeof(s->'integrations'->'api_requests_last_hour') = 'number') || '|' ||
  (jsonb_typeof(s->'integrations'->'api_keys_active') = 'number') || '|' ||
  (jsonb_typeof(s->'integrations'->'webhook_deliveries_failed') = 'number') || '|' ||
  (jsonb_typeof(s->'integrations'->'webhook_subscriptions_failing') = 'number')
  from (select public.get_operational_health_snapshot(60) as s) q;" | tail -1)"
if [ "$OPS_HEALTH_P4" = "true|true|true|true" ] || [ "$OPS_HEALTH_P4" = "t|t|t|t" ]; then
  pass "Integrations P4: operational health exposes developer-platform aggregates as numbers"
else
  fail "Integrations P4: operational health P4 keys drifted ($OPS_HEALTH_P4)"
fi

OPS_HEALTH_CLAMP="$(psql -d pfe_rls -t -A -c "set role service_role; select (public.get_operational_health_snapshot(1)->>'window_minutes') || '|' || (public.get_operational_health_snapshot(999999)->>'window_minutes');" | tail -1)"
if [ "$OPS_HEALTH_CLAMP" = "5|10080" ]; then
  pass "operational health clamps observation windows to 5 minutes through 7 days"
else
  fail "operational health window bounds drifted ($OPS_HEALTH_CLAMP)"
fi

OPS_HEALTH_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('service_role', 'public.get_operational_health_snapshot(integer)', 'execute') || '|' || has_function_privilege('authenticated', 'public.get_operational_health_snapshot(integer)', 'execute') || '|' || has_function_privilege('anon', 'public.get_operational_health_snapshot(integer)', 'execute');")"
if [ "$OPS_HEALTH_ACL" = "true|false|false" ] || [ "$OPS_HEALTH_ACL" = "t|f|f" ]; then
  pass "operational health snapshot is service-role-only"
else
  fail "operational health snapshot privileges are incorrect ($OPS_HEALTH_ACL)"
fi

# ===========================================================================
# Profile/preferences onboarding: a new user starts at profile, each RPC
# advances exactly one resumable stage, and financial preferences update the
# personal workspace in the same transaction. anon cannot call the RPCs.
# ===========================================================================
echo "=== profile/preferences onboarding ==="

ONBOARDING_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('onboarding@example.com') returning id;" | head -1)"
ONBOARDING_INITIAL="$(psql -d pfe_rls -t -A -c "select onboarding_step || '|' || (onboarding_completed_at is null) from public.profiles where id = '$ONBOARDING_USER';")"
if [ "$ONBOARDING_INITIAL" = "profile|true" ] || [ "$ONBOARDING_INITIAL" = "profile|t" ]; then
  pass "new users start at the profile onboarding stage"
else
  fail "new user onboarding state was $ONBOARDING_INITIAL"
fi

as_user "$ONBOARDING_USER" "select public.save_onboarding_profile('Aline', 'Uwase', 'rw', 'en');" >/dev/null
ONBOARDING_PROFILE="$(psql -d pfe_rls -t -A -c "select first_name || '|' || last_name || '|' || display_name || '|' || country_code || '|' || onboarding_step from public.profiles where id = '$ONBOARDING_USER';")"
if [ "$ONBOARDING_PROFILE" = "Aline|Uwase|Aline Uwase|RW|preferences" ]; then
  pass "profile onboarding persists normalized identity and advances to preferences"
else
  fail "profile onboarding persisted unexpected state ($ONBOARDING_PROFILE)"
fi

as_user "$ONBOARDING_USER" "select public.save_onboarding_preferences('usd', 'Africa/Kigali', 'fr');" >/dev/null
ONBOARDING_PREFS="$(psql -d pfe_rls -t -A -c "select p.preferred_currency || '|' || p.timezone || '|' || p.locale || '|' || p.onboarding_step || '|' || w.default_currency || '|' || w.timezone from public.profiles p join public.workspaces w on w.created_by = p.id and w.kind = 'personal' where p.id = '$ONBOARDING_USER';")"
if [ "$ONBOARDING_PREFS" = "USD|Africa/Kigali|fr|setup|USD|Africa/Kigali" ]; then
  pass "financial preferences and personal workspace advance atomically to setup"
else
  fail "financial preference onboarding drifted ($ONBOARDING_PREFS)"
fi

as_user "$ONBOARDING_USER" "select public.complete_profile_onboarding();" >/dev/null
ONBOARDING_DONE="$(psql -d pfe_rls -t -A -c "select onboarding_step || '|' || (onboarding_completed_at is not null) from public.profiles where id = '$ONBOARDING_USER';")"
if [ "$ONBOARDING_DONE" = "completed|true" ] || [ "$ONBOARDING_DONE" = "completed|t" ]; then
  pass "optional setup can complete onboarding with a durable timestamp"
else
  fail "onboarding completion state was $ONBOARDING_DONE"
fi

ONBOARDING_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated', 'public.save_onboarding_profile(text,text,text,text)', 'execute') || '|' || has_function_privilege('anon', 'public.save_onboarding_profile(text,text,text,text)', 'execute') || '|' || has_function_privilege('authenticated', 'public.save_onboarding_preferences(text,text,text)', 'execute') || '|' || has_function_privilege('anon', 'public.complete_profile_onboarding()', 'execute');")"
if [ "$ONBOARDING_ACL" = "true|false|true|false" ] || [ "$ONBOARDING_ACL" = "t|f|t|f" ]; then
  pass "onboarding RPCs are authenticated-only"
else
  fail "onboarding RPC privileges are incorrect ($ONBOARDING_ACL)"
fi

# ===========================================================================
# Release 3: onboarding milestone journey (20261129000000). intent +
# first_review + first_insight persist per user on profiles; every RPC is
# idempotent, auth.uid()-scoped (no cross-user write), and authenticated-
# only. (The one-time backfill of established users only touches profiles
# that existed at migration time - none in a fresh test chain - so its
# clean application is covered by test H, not re-asserted here.)
# ===========================================================================
echo "=== Release 3: onboarding milestone journey ==="

# The migration's new columns + constraint exist and default to NULL.
MS_COLS="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.columns where table_schema='public' and table_name='profiles' and column_name in ('onboarding_intent','onboarding_intent_at','onboarding_first_review_at','onboarding_first_insight_at');")"
if [ "$MS_COLS" = "4" ]; then
  pass "Release 3: the four onboarding-milestone columns exist on profiles"
else
  fail "Release 3: expected 4 milestone columns on profiles, found $MS_COLS"
fi

# The intent/intent_at consistency constraint holds (can't set one without the other).
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into auth.users (email) values ('ms-constraint@example.com');" >/dev/null 2>&1 && \
   psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.profiles set onboarding_intent = 'personal' where id = (select id from auth.users where email = 'ms-constraint@example.com');" >/dev/null 2>$ARTIFACT_DIR/pfe_ms_constraint.log; then
  fail "Release 3: profiles accepted onboarding_intent with a NULL onboarding_intent_at"
else
  pass "Release 3: onboarding_intent requires onboarding_intent_at (consistency constraint)"
fi
rm -f $ARTIFACT_DIR/pfe_ms_constraint.log

# A brand-new user has no intent yet.
MS_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('milestones@example.com') returning id;" | head -1)"
MS_FRESH="$(psql -d pfe_rls -t -A -c "select coalesce(onboarding_intent, 'null') || '|' || coalesce(onboarding_first_review_at::text, 'null') from public.profiles where id = '$MS_USER';")"
if [ "$MS_FRESH" = "null|null" ]; then
  pass "Release 3: a brand-new user has a null intent and no milestones"
else
  fail "Release 3: new user milestone state was '$MS_FRESH'"
fi

# set_onboarding_intent records the choice + stamps the time once.
as_user "$MS_USER" "select public.set_onboarding_intent('household');" >/dev/null
MS_T1="$(psql -d pfe_rls -t -A -c "select onboarding_intent_at from public.profiles where id = '$MS_USER';")"
as_user "$MS_USER" "select public.set_onboarding_intent('business');" >/dev/null
MS_AFTER="$(psql -d pfe_rls -t -A -c "select onboarding_intent || '|' || (onboarding_intent_at = '$MS_T1') from public.profiles where id = '$MS_USER';")"
if [ "$MS_AFTER" = "business|true" ] || [ "$MS_AFTER" = "business|t" ]; then
  pass "Release 3: intent can change but the first-decided timestamp is preserved"
else
  fail "Release 3: intent update drifted ('$MS_AFTER')"
fi

# Invalid intent is rejected.
if as_user "$MS_USER" "select public.set_onboarding_intent('enterprise');" >/dev/null 2>$ARTIFACT_DIR/pfe_ms_bad_intent.log; then
  fail "Release 3: an invalid onboarding intent was accepted"
else
  pass "Release 3: an invalid onboarding intent is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_ms_bad_intent.log

# mark_onboarding_milestone is idempotent.
as_user "$MS_USER" "select public.mark_onboarding_milestone('first_review');" >/dev/null
MS_R1="$(psql -d pfe_rls -t -A -c "select onboarding_first_review_at from public.profiles where id = '$MS_USER';")"
as_user "$MS_USER" "select public.mark_onboarding_milestone('first_review');" >/dev/null
MS_R2="$(psql -d pfe_rls -t -A -c "select onboarding_first_review_at from public.profiles where id = '$MS_USER';")"
if [ -n "$MS_R1" ] && [ "$MS_R1" = "$MS_R2" ]; then
  pass "Release 3: mark_onboarding_milestone stamps once and is idempotent"
else
  fail "Release 3: first_review milestone drifted ('$MS_R1' -> '$MS_R2')"
fi
if as_user "$MS_USER" "select public.mark_onboarding_milestone('first_transaction');" >/dev/null 2>$ARTIFACT_DIR/pfe_ms_bad_ms.log; then
  fail "Release 3: a derived-only milestone was accepted by mark_onboarding_milestone"
else
  pass "Release 3: mark_onboarding_milestone rejects a derived-only milestone"
fi
rm -f $ARTIFACT_DIR/pfe_ms_bad_ms.log

# Cross-user isolation: MS_USER's RPC only ever writes MS_USER's row - the
# backfilled ONBOARDING_USER is untouched no matter what MS_USER calls.
OTHER_INTENT_BEFORE="$(psql -d pfe_rls -t -A -c "select onboarding_intent from public.profiles where id = '$ONBOARDING_USER';")"
as_user "$MS_USER" "select public.set_onboarding_intent('personal');" >/dev/null
OTHER_INTENT_AFTER="$(psql -d pfe_rls -t -A -c "select onboarding_intent from public.profiles where id = '$ONBOARDING_USER';")"
if [ "$OTHER_INTENT_BEFORE" = "$OTHER_INTENT_AFTER" ]; then
  pass "Release 3: an onboarding RPC only ever writes the caller's own profile row"
else
  fail "Release 3: another user's intent changed ('$OTHER_INTENT_BEFORE' -> '$OTHER_INTENT_AFTER') - isolation breach"
fi

MS_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated', 'public.set_onboarding_intent(text)', 'execute') || '|' || has_function_privilege('anon', 'public.set_onboarding_intent(text)', 'execute') || '|' || has_function_privilege('anon', 'public.mark_onboarding_milestone(text)', 'execute');")"
if [ "$MS_ACL" = "true|false|false" ] || [ "$MS_ACL" = "t|f|f" ]; then
  pass "Release 3: onboarding milestone RPCs are authenticated-only"
else
  fail "Release 3: onboarding milestone RPC privileges are incorrect ('$MS_ACL')"
fi

# Onboarding personalization (20270209000000): own-row, validated, first touch kept.
OP_A="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('personalization-a@example.com') returning id;" | head -1)"
OP_B="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('personalization-b@example.com') returning id;" | head -1)"
as_user "$OP_A" "select public.save_onboarding_personalization(1, '{\"intent\":\"household\",\"goals\":[\"save_more\"]}'::jsonb, '{\"source\":\"ig\"}'::jsonb);" >/dev/null
as_user "$OP_A" "select public.save_onboarding_personalization(1, '{\"intent\":\"household\"}'::jsonb, '{\"source\":\"tw\",\"medium\":\"social\"}'::jsonb);" >/dev/null
OP_ROW="$(as_user "$OP_A" "select answers::text || '|' || (acquisition->>'source') || '|' || (acquisition->>'medium') from public.onboarding_personalization;" | tail -1)"
if [ "$OP_ROW" = '{"intent": "household"}|ig|social' ]; then
  pass "Personalization: a repeat save replaces answers and keeps the first-touch source"
else
  fail "Personalization: unexpected row '$OP_ROW'"
fi
OP_SEEN_BY_B="$(as_user "$OP_B" "select count(*) from public.onboarding_personalization;" | tail -1)"
if [ "$OP_SEEN_BY_B" = "0" ]; then pass "Personalization: another user cannot read the row"; else fail "Personalization: another user saw $OP_SEEN_BY_B row(s)"; fi
OP_BAD=0
for bad in "'{\"password\":\"x\"}'::jsonb, '{}'::jsonb" "'{\"goals\":[\"Bad Value\"]}'::jsonb, '{}'::jsonb" "'{}'::jsonb, '{\"source\":\"a b\"}'::jsonb" "'{}'::jsonb, '{\"price\":\"1\"}'::jsonb"; do
  if as_user "$OP_B" "select public.save_onboarding_personalization(1, $bad);" >/dev/null 2>&1; then OP_BAD=$((OP_BAD + 1)); fi
done
if [ "$OP_BAD" = "0" ]; then pass "Personalization: unknown keys and malformed values are rejected"; else fail "Personalization: $OP_BAD invalid input(s) were accepted"; fi
if as_user "$OP_B" "insert into public.onboarding_personalization (user_id, flow_version) values ('$OP_B', 1);" >/dev/null 2>&1; then
  fail "Personalization: a direct insert was allowed"
else
  pass "Personalization: direct writes are refused (only the validating function writes)"
fi
OP_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated', 'public.save_onboarding_personalization(integer,jsonb,jsonb)', 'execute') || '|' || has_function_privilege('anon', 'public.save_onboarding_personalization(integer,jsonb,jsonb)', 'execute');")"
if [ "$OP_ACL" = "true|false" ] || [ "$OP_ACL" = "t|f" ]; then pass "Personalization: the function is authenticated-only"; else fail "Personalization: privileges are '$OP_ACL'"; fi

# Plan limit enforcement (20270209000100): dark by default, creation-only, never deletes.
PL_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('planlimit@example.com') returning id;" | head -1)"
PL_WS="$(psql -d pfe_rls -t -A -c "select id from public.workspaces where created_by = '$PL_USER' and kind = 'personal' limit 1;")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.workspace_plans set plan = 'personal_plus' where workspace_id = '$PL_WS'; delete from public.accounts where workspace_id = '$PL_WS';" >/dev/null
pl_add_wallet() { as_user "$PL_USER" "insert into public.accounts (workspace_id, name, provider, currency) values ('$PL_WS', 'W$1', 'other', 'RWF');" >/dev/null 2>&1; }
PL_OFF=0
for i in 1 2 3 4 5 6; do pl_add_wallet "$i" && PL_OFF=$((PL_OFF + 1)); done
if [ "$PL_OFF" = "6" ]; then pass "Plan limits: nothing is refused while enforcement is off (the default)"; else fail "Plan limits: only $PL_OFF of 6 wallets were created with enforcement off"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.plan_enforcement_controls set enforce = true;" >/dev/null
if pl_add_wallet 7; then fail "Plan limits: a workspace over its wallet allowance could add another"; else pass "Plan limits: an over-limit workspace cannot add a wallet"; fi
PL_KEPT="$(psql -d pfe_rls -t -A -c "select count(*) from public.accounts where workspace_id = '$PL_WS';")"
if [ "$PL_KEPT" = "6" ]; then pass "Plan limits: existing wallets are kept, none deleted or hidden"; else fail "Plan limits: wallet count changed to $PL_KEPT"; fi
as_user "$PL_USER" "update public.accounts set name = 'Renamed' where workspace_id = '$PL_WS' and name = 'W1';" >/dev/null 2>&1 && pass "Plan limits: editing an existing wallet is allowed" || fail "Plan limits: editing an existing wallet was refused"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.accounts set is_active = false, archived_at = now() where workspace_id = '$PL_WS' and name in ('W2','W3');" >/dev/null
if pl_add_wallet 8; then pass "Plan limits: archiving frees room (archived wallets do not count)"; else fail "Plan limits: archived wallets still counted"; fi
if as_user "$PL_USER" "insert into public.financial_goals (workspace_id, goal_type, name, currency, target_amount_minor) values ('$PL_WS', 'general_savings', 'G1', 'RWF', 1000), ('$PL_WS', 'general_savings', 'G2', 'RWF', 1000), ('$PL_WS', 'general_savings', 'G3', 'RWF', 1000);" >/dev/null 2>&1 \
   && ! as_user "$PL_USER" "insert into public.financial_goals (workspace_id, goal_type, name, currency, target_amount_minor) values ('$PL_WS', 'general_savings', 'G4', 'RWF', 1000);" >/dev/null 2>&1; then
  pass "Plan limits: three active goals are allowed and the fourth is refused"
else
  fail "Plan limits: the goal allowance was not applied as expected"
fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.workspace_plans set plan = 'free' where workspace_id = '$PL_WS';" >/dev/null
if pl_add_wallet 9; then fail "Plan limits: a Free workspace over its allowance could add a wallet"; else pass "Plan limits: Free is refused past its allowance"; fi
PL_FREE="$(psql -d pfe_rls -t -A -c "select string_agg(kind || ':' || max_count, ',' order by kind collate \"C\") from public.plan_limit_rules where plan = 'free';")"
if [ "$PL_FREE" = "budgets:2,goals:1,members:1,wallets:2" ]; then pass "Plan limits: Free allowances are 2 wallets, 2 budgets, 1 goal, 1 person"; else fail "Plan limits: Free rules are '$PL_FREE'"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.workspace_plans set plan = 'personal_plus' where workspace_id = '$PL_WS';" >/dev/null
PL_SYS="$(psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -c "insert into public.accounts (workspace_id, name, provider, currency) values ('$PL_WS', 'System', 'other', 'RWF') returning 'ok';" | head -1)"
if [ "$PL_SYS" = "ok" ]; then pass "Plan limits: system writes (no signed-in user) are not refused"; else fail "Plan limits: a system write was refused"; fi
# Leave shared state as found: enforcement off and the workspace back on its default plan.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.plan_enforcement_controls set enforce = false; update public.workspace_plans set plan = 'free' where workspace_id = '$PL_WS';" >/dev/null

# ===========================================================================
# Plan limits, part 2 (20270307000000): typed refusal + hint, one counting helper, status,
# concurrency, downgrade, members (pending invites count), role/plan matrix. All dark by default.
# ===========================================================================
echo "=== Plan limits: typed refusal, concurrency, downgrade, members ==="

pl2_raw() { psql -d pfe_rls -t -A -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); select set_config('request.jwt.claims', '{\"sub\":\"$1\",\"aal\":\"aal1\"}', false); $2" 2>&1 || true; }
pl2_sql() { psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -c "$1" >/dev/null; }
pl2_val() { psql -d pfe_rls -t -A -c "$1" | head -1; }
pl2_check() { if [ "$2" = "$3" ]; then pass "Plan limits: $1"; else fail "Plan limits: $1 (got '$3', expected '$2')"; fi; }

PL2_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('planlimit2@example.com') returning id;" | head -1)"
PL2_WS="$(pl2_val "select id from public.workspaces where created_by = '$PL2_U' and kind = 'personal' limit 1;")"
pl2_sql "delete from public.accounts where workspace_id = '$PL2_WS'; update public.workspace_plans set plan = 'free' where workspace_id = '$PL2_WS'; update public.plan_enforcement_controls set enforce = true;"

pl2_wallet() { pl2_raw "$PL2_U" "insert into public.accounts (workspace_id, name, provider, currency) values ('$PL2_WS', '$1', 'other', 'RWF');"; }
pl2_wallet W1 >/dev/null; pl2_wallet W2 >/dev/null
PL2_ERR="$(pl2_wallet W3)"
case "$PL2_ERR" in *"plan_limit_reached:wallets"*) pass "Plan limits: a third Free wallet is refused with the typed error";; *) fail "Plan limits: third wallet not refused as plan_limit_reached:wallets ($PL2_ERR)";; esac
case "$PL2_ERR" in *"limit=2;plan=free"*) pass "Plan limits: the refusal carries limit and plan for the apps to show";; *) fail "Plan limits: refusal hint missing ($PL2_ERR)";; esac
pl2_check "status reports the allowance, usage and that nothing more can be created" "2|2|false" "$(pl2_raw "$PL2_U" "select (public.plan_limit_status('$PL2_WS')->'limits'->'wallets'->>'limit') || '|' || (public.plan_limit_status('$PL2_WS')->'limits'->'wallets'->>'used') || '|' || (public.plan_limit_status('$PL2_WS')->'limits'->'wallets'->>'can_create');" | tail -1)"
PL2_OTHER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('planlimit2-other@example.com') returning id;" | head -1)"
case "$(pl2_raw "$PL2_OTHER" "select public.plan_limit_status('$PL2_WS');")" in *"not a member"*) pass "Plan limits: status is members-only";; *) fail "Plan limits: a non-member could read the status";; esac
if [ "$(psql -d pfe_rls -t -A -c "select has_function_privilege('anon', 'public.plan_limit_status(uuid)', 'execute') or has_function_privilege('authenticated', 'public.plan_limit_used(uuid,text,uuid)', 'execute') or has_function_privilege('authenticated', 'public.check_plan_limit(uuid,text)', 'execute');")" = "f" ]; then pass "Plan limits: the helpers are not callable by clients, status is not callable by anon"; else fail "Plan limits: a helper is callable by a client role"; fi

# --- concurrency: exactly the allowance gets through, however many creates race ---
pl2_sql "update public.accounts set is_active = false, archived_at = now() where workspace_id = '$PL2_WS' and name = 'W2';"
for i in 1 2 3 4 5 6 7 8; do ( pl2_wallet "C$i" >/dev/null 2>&1 || true ) & done; wait
pl2_check "8 simultaneous wallet creates against room for one more leave exactly the allowance" "2" "$(pl2_val "select count(*) from public.accounts where workspace_id = '$PL2_WS' and is_active and archived_at is null;")"

pl2_goal() { pl2_raw "$PL2_U" "insert into public.financial_goals (workspace_id, goal_type, name, currency, target_amount_minor) values ('$PL2_WS', 'general_savings', '$1', 'RWF', 1000);"; }
for i in 1 2 3 4 5 6 7 8; do ( pl2_goal "G$i" >/dev/null 2>&1 || true ) & done; wait
pl2_check "8 simultaneous goal creates leave exactly the Free allowance of 1" "1" "$(pl2_val "select count(*) from public.financial_goals where workspace_id = '$PL2_WS' and status = 'active';")"

pl2_budget_draft() { pl2_sql "with b as (insert into public.budgets (workspace_id, name, currency, period_start, period_end, income_amount_minor, normalized_monthly_income_minor, normalized_annual_income_minor, income_frequency) values ('$PL2_WS', 'B$1', '$1', '2026-12-01', '2026-12-31', 100000, 100000, 1200000, 'monthly') returning id, workspace_id) insert into public.budget_allocations (budget_id, workspace_id, allocation_type, percentage, target_amount_minor) select id, workspace_id, 'ESSENTIALS', 100, 100000 from b;"; }
pl2_budget() { pl2_budget_draft "$1"; pl2_raw "$PL2_U" "update public.budgets set status = 'active' where workspace_id = '$PL2_WS' and currency = '$1';"; }
for c in RWF USD EUR GBP KES UGX; do pl2_budget_draft "$c"; done
for c in RWF USD EUR GBP KES UGX; do ( pl2_raw "$PL2_U" "update public.budgets set status = 'active' where workspace_id = '$PL2_WS' and currency = '$c';" >/dev/null 2>&1 || true ) & done; wait
pl2_check "6 simultaneous budget activations leave exactly the Free allowance of 2" "2" "$(pl2_val "select count(*) from public.budgets where workspace_id = '$PL2_WS' and status = 'active';")"
pl2_budget_draft TZS
case "$(pl2_raw "$PL2_U" "update public.budgets set status = 'active' where workspace_id = '$PL2_WS' and currency = 'TZS';")" in *"plan_limit_reached:budgets"*) pass "Plan limits: a further budget is refused with the typed error";; *) fail "Plan limits: a third active budget was not refused as plan_limit_reached:budgets";; esac
pl2_check "a draft budget does not count until it is activated" "2" "$(pl2_val "select public.plan_limit_used('$PL2_WS', 'budgets');")"

# --- downgrade: a Space over its new allowance keeps everything and only cannot add ---
pl2_sql "update public.workspace_plans set plan = 'personal_plus' where workspace_id = '$PL2_WS'; update public.accounts set is_active = true, archived_at = null where workspace_id = '$PL2_WS';"
for i in 1 2 3 4; do pl2_wallet "P$i" >/dev/null 2>&1; done
PL2_BEFORE="$(pl2_val "select count(*) from public.accounts where workspace_id = '$PL2_WS';")"
pl2_sql "update public.workspace_plans set plan = 'free' where workspace_id = '$PL2_WS';"
pl2_check "downgrading deletes and hides nothing" "$PL2_BEFORE" "$(pl2_val "select count(*) from public.accounts where workspace_id = '$PL2_WS';")"
pl2_check "an over-limit Space reports over=true and can_create=false" "true|false" "$(pl2_raw "$PL2_U" "select (public.plan_limit_status('$PL2_WS')->'limits'->'wallets'->>'over') || '|' || (public.plan_limit_status('$PL2_WS')->'limits'->'wallets'->>'can_create');" | tail -1)"
case "$(pl2_wallet Over1)" in *"plan_limit_reached:wallets"*) pass "Plan limits: an over-limit Space cannot add a wallet";; *) fail "Plan limits: an over-limit Space could add a wallet";; esac
if pl2_raw "$PL2_U" "update public.accounts set name = 'Renamed after downgrade' where workspace_id = '$PL2_WS' and name = 'W1';" | grep -q "plan_limit"; then fail "Plan limits: renaming was refused after a downgrade"; else pass "Plan limits: editing existing wallets still works after a downgrade"; fi
pl2_sql "update public.accounts set is_active = false, archived_at = now() where workspace_id = '$PL2_WS' and id in (select id from public.accounts where workspace_id = '$PL2_WS' and is_active order by created_at limit 100 offset 1);"
if pl2_wallet Back1 | grep -q "plan_limit"; then fail "Plan limits: room freed by archiving was not usable"; else pass "Plan limits: archiving frees room, creation resumes"; fi

# --- members: pending invites count; accepting re-checks; a role change takes no seat ---
PL2_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('planlimit2-owner@example.com') returning id;" | head -1)"
PL2_B="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('planlimit2-b@example.com') returning id;" | head -1)"
PL2_C="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('planlimit2-c@example.com') returning id;" | head -1)"
PL2_ORG="$(as_user "$PL2_OWNER" "select public.create_organization_workspace('PL2 Business');")"
pl2_sql "update public.workspace_plans set plan = 'business' where workspace_id = '$PL2_ORG';"
pl2_invite() { pl2_raw "$PL2_OWNER" "insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$PL2_ORG', '$1@example.com', 'member', 'pl2-$1', 'pl2', '$PL2_OWNER');"; }
pl2_invite inv1 >/dev/null; pl2_invite inv2 >/dev/null
PL2_ERR="$(pl2_invite inv3)"
case "$PL2_ERR" in *"plan_limit_reached:members"*"limit=3;plan=business"*) pass "Plan limits: Business holds three people including the owner - pending invites count";; *) fail "Plan limits: third invite not refused with limit=3 ($PL2_ERR)";; esac
pl2_check "owner plus two pending invites is 3 of 3" "3" "$(pl2_val "select public.plan_limit_used('$PL2_ORG', 'members');")"
pl2_check "accepting a held invite takes no extra seat" "$PL2_ORG" "$(as_user "$PL2_B" "select public.accept_workspace_invite('pl2-inv1');")"
pl2_check "...and the Space is still 3 of 3" "3" "$(pl2_val "select public.plan_limit_used('$PL2_ORG', 'members');")"
case "$(pl2_invite inv4)" in *"plan_limit_reached:members"*) pass "Plan limits: no seat appears after an accept";; *) fail "Plan limits: a fourth person was invited";; esac
if pl2_raw "$PL2_OWNER" "update public.workspace_invites set expires_at = now() + interval '7 days' where token_hash = 'pl2-inv2';" | grep -q "plan_limit"; then fail "Plan limits: re-sending an invite was refused"; else pass "Plan limits: re-sending a held invite is not refused"; fi
as_user "$PL2_OWNER" "select public.set_member_role((select id from public.workspace_memberships where workspace_id = '$PL2_ORG' and user_id = '$PL2_B'), 'viewer');" >/dev/null 2>&1
pl2_check "a role change on a full Space is not refused and takes no seat" "viewer|3" "$(pl2_val "select (select role from public.workspace_memberships where workspace_id = '$PL2_ORG' and user_id = '$PL2_B') || '|' || public.plan_limit_used('$PL2_ORG', 'members');")"
# Removing someone frees the seat; re-adding them takes one back.
pl2_sql "update public.workspace_memberships set status = 'removed', removed_at = now() where workspace_id = '$PL2_ORG' and user_id = '$PL2_B';"
pl2_check "removing a member frees a seat" "2" "$(pl2_val "select public.plan_limit_used('$PL2_ORG', 'members');")"
pl2_invite inv5 >/dev/null
pl2_check "...and a new invite takes it" "3" "$(pl2_val "select public.plan_limit_used('$PL2_ORG', 'members');")"
pl2_sql "update public.workspace_invites set status = 'revoked' where token_hash = 'pl2-inv5';"
pl2_check "a revoked invite frees its seat" "2" "$(pl2_val "select public.plan_limit_used('$PL2_ORG', 'members');")"
# Concurrency: many invites racing for the last seat.
for i in 1 2 3 4 5 6; do ( pl2_invite "race$i" >/dev/null 2>&1 || true ) & done; wait
pl2_check "6 simultaneous invites for one free seat leave the Space at exactly 3" "3" "$(pl2_val "select public.plan_limit_used('$PL2_ORG', 'members');")"
# Grandfathering: invites issued before enforcement can exceed the cap; accepting re-checks active capacity.
pl2_sql "update public.plan_enforcement_controls set enforce = false; delete from public.workspace_invites where workspace_id = '$PL2_ORG' and status = 'pending';"
for k in a b c d; do pl2_invite "gf$k" >/dev/null; done
pl2_sql "update public.plan_enforcement_controls set enforce = true;"
pl2_check "invites issued while enforcement was off are all kept (4 pending + 1 active)" "5" "$(pl2_val "select public.plan_limit_used('$PL2_ORG', 'members');")"
as_user "$PL2_B" "select public.accept_workspace_invite('pl2-gfa');" >/dev/null 2>&1
as_user "$PL2_C" "select public.accept_workspace_invite('pl2-gfb');" >/dev/null 2>&1
pl2_check "accepting fills the Space to its three people" "3" "$(pl2_val "select count(*) from public.workspace_memberships where workspace_id = '$PL2_ORG' and status = 'active';")"
PL2_D="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('planlimit2-d@example.com') returning id;" | head -1)"
case "$(pl2_raw "$PL2_D" "select public.accept_workspace_invite('pl2-gfc');")" in *"plan_limit_reached:members"*) pass "Plan limits: a further accept into a full Space is refused";; *) fail "Plan limits: a fourth person joined a full Space";; esac
pl2_check "...and the refused invite stays pending, not destroyed" "pending" "$(pl2_val "select status from public.workspace_invites where token_hash = 'pl2-gfc';")"

# --- Free / Personal Plus Spaces hold one person; Household (read as VIP) and Business do not run out of wallets ---
pl2_check "Free and Personal Plus hold one person (the owner)" "personal_plus:1,free:1" "$(pl2_val "select string_agg(plan || ':' || max_count, ',' order by plan collate \"C\" desc) from public.plan_limit_rules where kind = 'members' and plan in ('free','personal_plus');")"
PL2_HH="$(as_user "$PL2_OWNER" "select public.create_household_workspace('PL2 Household');")"
pl2_sql "update public.workspace_plans set plan = 'free' where workspace_id = '$PL2_HH';"
case "$(pl2_raw "$PL2_OWNER" "insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$PL2_HH', 'hh1@example.com', 'member', 'pl2-hh1', 'pl2', '$PL2_OWNER');")" in *"plan_limit_reached:members"*"limit=1;plan=free"*) pass "Plan limits: a Free household cannot invite anyone";; *) fail "Plan limits: a Free household accepted an invite";; esac
pl2_sql "update public.workspace_plans set plan = 'household' where workspace_id = '$PL2_HH';"
if pl2_raw "$PL2_OWNER" "insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$PL2_HH', 'hh2@example.com', 'member', 'pl2-hh2', 'pl2', '$PL2_OWNER');" | grep -q "plan_limit"; then fail "Plan limits: a VIP household was refused an invite"; else pass "Plan limits: a VIP (household) Space can invite"; fi
for plan in business household; do
  pl2_sql "update public.workspace_plans set plan = '$plan' where workspace_id = '$PL2_ORG';"
  for i in 1 2 3 4 5 6; do pl2_raw "$PL2_OWNER" "insert into public.accounts (workspace_id, name, provider, currency) values ('$PL2_ORG', '${plan}M$i', 'other', 'RWF');" >/dev/null 2>&1; done
done
pl2_check "VIP and Business Spaces are not wallet-limited" "6|6" "$(pl2_val "select (select count(*) from public.accounts where workspace_id = '$PL2_ORG' and name like 'businessM%') || '|' || (select count(*) from public.accounts where workspace_id = '$PL2_ORG' and name like 'householdM%');")"
# Role matrix: a viewer can never create, whatever the plan.
pl2_sql "update public.workspace_memberships set role = 'viewer', status = 'active' where workspace_id = '$PL2_ORG' and user_id = '$PL2_B';"
pl2_raw "$PL2_B" "insert into public.accounts (workspace_id, name, provider, currency) values ('$PL2_ORG', 'ViewerWallet', 'other', 'RWF');" >/dev/null 2>&1
pl2_check "a viewer cannot create a wallet in a VIP Space" "0" "$(pl2_val "select count(*) from public.accounts where workspace_id = '$PL2_ORG' and name = 'ViewerWallet';")"

# --- the system is never the one refused, and switching off restores today's behaviour ---
pl2_sql "update public.workspace_plans set plan = 'free' where workspace_id = '$PL2_WS';"
pl2_check "a system (service-role) write is not refused even over the limit" "ok" "$(psql -d pfe_rls -t -A -c "insert into public.accounts (workspace_id, name, provider, currency) values ('$PL2_WS', 'SystemWallet', 'other', 'RWF') returning 'ok';" | head -1)"
pl2_sql "update public.plan_enforcement_controls set enforce = false;"
if pl2_wallet OffSwitch | grep -q "plan_limit"; then fail "Plan limits: still refusing with enforcement off"; else pass "Plan limits: with enforcement off nothing is refused"; fi
# Leave shared state as found: every workspace back on its default plan (the Entitlements backfill check reads them).
pl2_sql "update public.workspace_plans set plan = 'free' where workspace_id in ('$PL2_WS', '$PL2_ORG', '$PL2_HH');"

# ===========================================================================
# Device pairing v2 (20261104000000): one-time pairing handshake.
# ===========================================================================
echo "=== Device pairing v2: session lifecycle ==="

PAIR_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('pairing-owner@example.com') returning id;" | head -1)"
PAIR_OTHER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('pairing-other@example.com') returning id;" | head -1)"
PAIR_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$PAIR_OWNER' and w.kind = 'personal';" | head -1)"
PAIR_SOURCE="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$PAIR_OWNER', 'mtn_momo', 'mobile_money', 'Pairing source', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
PAIR_ACCOUNT="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, financial_source_id, name, provider, currency) values ('$PAIR_WS', '$PAIR_SOURCE', 'Pairing account', 'mtn_momo', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"

PAIR_TOKEN_HASH="$(printf 'a%.0s' $(seq 1 64))"
PAIR_CRED_HASH="$(printf '1%.0s' $(seq 1 64))"

# Happy path: authenticated owner records a session; service-role redeems it.
PAIR_SESSION="$(as_user "$PAIR_OWNER" "select public.create_device_pairing_session('mtn_momo_sms_v1', 'mtn_momo', '$PAIR_WS', 'My iPhone', '$PAIR_TOKEN_HASH', 'olp_aaaa', '$PAIR_ACCOUNT', null);")"
PAIR_CONSUME="$(psql -d pfe_rls -t -A -c "set role service_role; select device_credential_id || '|' || connector_installation_id || '|' || (legacy_ingestion_connection_id is not null) from public.consume_device_pairing_session('$PAIR_TOKEN_HASH', '$PAIR_CRED_HASH', 'pfe_aaaa', '1.0.0', 'ios', 'My iPhone');" | grep -Eo '[0-9a-f-]{36}\|[0-9a-f-]{36}\|(t|true)' | head -1)"
PAIR_CRED_ID="$(printf '%s' "$PAIR_CONSUME" | cut -d'|' -f1)"
PAIR_STATE="$(psql -d pfe_rls -t -A -c "select ps.status || '|' || (select count(*) from public.device_credentials dc where dc.id = '$PAIR_CRED_ID' and dc.credential_hash = '$PAIR_CRED_HASH' and dc.status = 'active') || '|' || (select count(*) from public.connector_pairing_events e where e.pairing_session_id = ps.id and e.event = 'device_paired') from public.pairing_sessions ps where ps.token_hash = '$PAIR_TOKEN_HASH';")"
if [ "$PAIR_STATE" = "consumed|1|1" ]; then
  pass "Device pairing: a pending token redeems once into a scoped, active device credential and a device_paired event"
else
  fail "Device pairing: redemption state is wrong ($PAIR_STATE / consume=$PAIR_CONSUME)"
fi

# Re-pair (20261127000000): pairing the SAME account again - it already has a
# canonical connector_installation from the redemption above - rotates the
# account's canonical credential (like rotate_device_credential) instead of
# either (a) re-running first-time enrollment [20261126000000 and earlier:
# collided with connector_stage_b_preflight, surfaced as a generic
# PAIRING_INVALID] or (b) minting a second, legacy-unlinked credential
# [20261126000000's own fix: resolve_canonical_ingestion_credential requires
# legacy_ingestion_connection_id IS NOT NULL, so that credential could never
# authenticate op:"capture" - confirmed live on a real account].
PAIR_INSTALLATION_1="$(printf '%s' "$PAIR_CONSUME" | cut -d'|' -f2)"
PAIR_LEGACY_ID_1="$(psql -d pfe_rls -t -A -c "select legacy_ingestion_connection_id from public.device_credentials where id = '$PAIR_CRED_ID';")"
PAIR_REPAIR_TOKEN_HASH="$(printf '9%.0s' $(seq 1 64))"
PAIR_REPAIR_CRED_HASH="$(printf '8%.0s' $(seq 1 64))"
as_user "$PAIR_OWNER" "select public.create_device_pairing_session('mtn_momo_sms_v1', 'mtn_momo', '$PAIR_WS', 'Second iPhone', '$PAIR_REPAIR_TOKEN_HASH', 'olp_9999', '$PAIR_ACCOUNT', null);" >/dev/null
PAIR_REPAIR_RAW="$(psql -d pfe_rls -t -A -c "set role service_role; select device_credential_id || '|' || connector_installation_id from public.consume_device_pairing_session('$PAIR_REPAIR_TOKEN_HASH', '$PAIR_REPAIR_CRED_HASH', 'pfe_9999', '1.0.0', 'ios', 'Second iPhone');" 2>$ARTIFACT_DIR/pfe_pair_repair.log)"
PAIR_REPAIR_STATUS=$?
if [ "$PAIR_REPAIR_STATUS" -eq 0 ]; then
  PAIR_REPAIR_CONSUME="$(printf '%s' "$PAIR_REPAIR_RAW" | grep -Eo '[0-9a-f-]{36}\|[0-9a-f-]{36}' | head -1)"
  PAIR_REPAIR_INSTALLATION="$(printf '%s' "$PAIR_REPAIR_CONSUME" | cut -d'|' -f2)"
  PAIR_REPAIR_CRED_ID="$(printf '%s' "$PAIR_REPAIR_CONSUME" | cut -d'|' -f1)"
  # Exactly one active credential on the installation (rotation, not
  # accumulation), inheriting the original legacy link.
  PAIR_REPAIR_ACTIVE_CREDS="$(psql -d pfe_rls -t -A -c "select count(*) from public.device_credentials where connector_installation_id = '$PAIR_INSTALLATION_1' and status = 'active';")"
  PAIR_REPAIR_NEW_LEGACY="$(psql -d pfe_rls -t -A -c "select legacy_ingestion_connection_id from public.device_credentials where id = '$PAIR_REPAIR_CRED_ID';")"
  PAIR_REPAIR_OLD_STATE="$(psql -d pfe_rls -t -A -c "select status || '|' || (legacy_ingestion_connection_id is null) from public.device_credentials where id = '$PAIR_CRED_ID';")"
  # The legacy row and the installation both come back active/healthy.
  PAIR_REPAIR_LEGACY_STATE="$(psql -d pfe_rls -t -A -c "select status || '|' || device_credential_id from public.ingestion_connections where id = '$PAIR_LEGACY_ID_1';")"
  PAIR_REPAIR_INSTALL_STATUS="$(psql -d pfe_rls -t -A -c "select status from public.connector_installations where id = '$PAIR_INSTALLATION_1';")"
  # And the new credential's hash actually authenticates - the whole point.
  PAIR_REPAIR_RESOLVES="$(psql -d pfe_rls -t -A -c "set role service_role; select device_credential_id is not null from public.resolve_canonical_ingestion_credential('$PAIR_REPAIR_CRED_HASH');" | grep -E '^(t|f|true|false)$' | head -1)"
  if [ "$PAIR_REPAIR_INSTALLATION" = "$PAIR_INSTALLATION_1" ] \
    && [ "$PAIR_REPAIR_ACTIVE_CREDS" = "1" ] \
    && [ "$PAIR_REPAIR_NEW_LEGACY" = "$PAIR_LEGACY_ID_1" ] \
    && { [ "$PAIR_REPAIR_OLD_STATE" = "revoked|t" ] || [ "$PAIR_REPAIR_OLD_STATE" = "revoked|true" ]; } \
    && [ "$PAIR_REPAIR_LEGACY_STATE" = "active|$PAIR_REPAIR_CRED_ID" ] \
    && [ "$PAIR_REPAIR_INSTALL_STATUS" = "healthy" ] \
    && { [ "$PAIR_REPAIR_RESOLVES" = "t" ] || [ "$PAIR_REPAIR_RESOLVES" = "true" ]; }; then
    pass "Device pairing: re-pairing an already-enrolled account rotates the canonical credential (old revoked, new inherits the legacy link, connection + installation reactivated, new hash resolves for capture)"
  else
    fail "Device pairing: re-pair rotation state is wrong (installation=$PAIR_REPAIR_INSTALLATION active_creds=$PAIR_REPAIR_ACTIVE_CREDS new_legacy=$PAIR_REPAIR_NEW_LEGACY/$PAIR_LEGACY_ID_1 old=$PAIR_REPAIR_OLD_STATE legacy_row=$PAIR_REPAIR_LEGACY_STATE install=$PAIR_REPAIR_INSTALL_STATUS resolves=$PAIR_REPAIR_RESOLVES)"
  fi
else
  fail "Device pairing: re-pairing an already-enrolled account was rejected ($(cat $ARTIFACT_DIR/pfe_pair_repair.log))"
fi
rm -f $ARTIFACT_DIR/pfe_pair_repair.log

# "Disconnect this iPhone" in the mobile app (disconnectIphone in
# features/pairing/pairing.ts): the owner rotates the phone's key to a hash
# nobody holds a secret for. The old key must stop working at once, someone
# else must not be able to do it, and pairing the phone again must work.
DC_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('disconnect-owner@example.com') returning id;" | head -1)"
DC_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$DC_OWNER' and w.kind = 'personal';" | head -1)"
DC_ACCOUNT="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, financial_source_id, name, provider, currency) values ('$DC_WS', null, 'Disconnect account', 'mtn_momo', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
dc_pair() { # $1 = number for the token, $2 = number for the key; prints the credential id
  as_user "$DC_OWNER" "select public.create_device_pairing_session('mtn_momo_sms_v1', 'mtn_momo', '$DC_WS', 'My iPhone', '$(printf '%064d' "$1")', 'olp_dc01', '$DC_ACCOUNT', null);" >/dev/null
  psql -d pfe_rls -t -A -c "set role service_role; select device_credential_id from public.consume_device_pairing_session('$(printf '%064d' "$1")', '$(printf '%064d' "$2")', 'pfe_dc01', '1.0.0', 'ios', 'My iPhone');" | grep -Eo '[0-9a-f-]{36}' | head -1
}
dc_works() { # how many live routes the key opens: 1 or 0
  psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.resolve_canonical_ingestion_credential('$(printf '%064d' "$1")');" | grep -E '^[0-9]+$' | head -1
}
DC_CRED="$(dc_pair 7201 7301)"
DC_BEFORE="$(dc_works 7301)"
DC_ROTATE="select public.rotate_device_credential('$DC_CRED', '$(printf '%064d' 7302)', 'pfe_none');"
as_user "$PAIR_OTHER" "$DC_ROTATE" >/dev/null 2>&1 || true
DC_OTHER="$(dc_works 7301)"
as_user "$DC_OWNER" "$DC_ROTATE" >/dev/null
DC_AFTER="$(dc_works 7301)|$(psql -d pfe_rls -t -A -c "select status from public.device_credentials where id = '$DC_CRED';")"
dc_pair 7202 7303 >/dev/null
DC_AGAIN="$(dc_works 7303)|$(dc_works 7302)|$(dc_works 7301)"
if [ "$DC_BEFORE/$DC_OTHER/$DC_AFTER/$DC_AGAIN" = "1/1/0|revoked/1|0|0" ]; then
  pass "Device pairing: disconnecting an iPhone turns its key off, only for its owner, and the phone can be paired again"
else
  fail "Device pairing: iPhone disconnect is wrong (before=$DC_BEFORE other=$DC_OTHER after=$DC_AFTER again=$DC_AGAIN)"
fi

# Manual "Connect a device" on an already-connected account (20270101000000).
# Before: create_ingestion_connection_dual_write always re-ran first-time
# enrollment, so connector_stage_b_preflight raised source_already_attached and
# the web form showed a generic "Could not create the connection." - including
# after the connection had been revoked, leaving no way back from the form.
# Now: an active/paused connection is refused with a typed
# account_already_connected error (a working phone is never silently cut off);
# a revoked one is restored with the new key on the SAME legacy row.
echo "=== Manual connection: already-connected and revoked accounts ==="
MC_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('manual-conn-owner@example.com') returning id;" | head -1)"
MC_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$MC_OWNER' and w.kind = 'personal';" | head -1)"
MC_ACCOUNT="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, financial_source_id, name, provider, currency) values ('$MC_WS', null, 'Manual conn account', 'mtn_momo', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
MC_HASH_1="$(printf '%064d' 7101)"
MC_HASH_2="$(printf '%064d' 7102)"
MC_HASH_3="$(printf '%064d' 7103)"
MC_CONN_1="$(as_user "$MC_OWNER" "select public.create_ingestion_connection_dual_write('$MC_WS', '$MC_ACCOUNT', 'First phone', 'mtn_momo', '$MC_HASH_1', 'pfe_mc01');")"
MC_INSTALL="$(psql -d pfe_rls -t -A -c "select connector_installation_id from public.ingestion_connections where id = '$MC_CONN_1';")"

# 1. Active connection: refused with the typed error, nothing written.
psql -d pfe_rls -t -A -c "set role authenticated; select set_config('request.jwt.claim.sub', '$MC_OWNER', false); select set_config('request.jwt.claims', '{\"sub\":\"$MC_OWNER\",\"aal\":\"aal1\"}', false); select public.create_ingestion_connection_dual_write('$MC_WS', '$MC_ACCOUNT', 'Second phone', 'mtn_momo', '$MC_HASH_2', 'pfe_mc02');" >/dev/null 2>$ARTIFACT_DIR/pfe_mc_active.log || true
MC_ROWS="$(psql -d pfe_rls -t -A -c "select count(*) || '|' || (select count(*) from public.device_credentials where connector_installation_id = '$MC_INSTALL') from public.ingestion_connections where account_id = '$MC_ACCOUNT';")"
if [ -n "$MC_INSTALL" ] && grep -q "account_already_connected" $ARTIFACT_DIR/pfe_mc_active.log && [ "$MC_ROWS" = "1|1" ]; then
  pass "Manual connection: a second connection to an actively connected account is refused with account_already_connected and writes nothing"
else
  fail "Manual connection: active-account refusal is wrong (install=$MC_INSTALL rows=$MC_ROWS err=$(tail -1 $ARTIFACT_DIR/pfe_mc_active.log))"
fi
rm -f $ARTIFACT_DIR/pfe_mc_active.log

# 2. Revoked connection: the form brings it back on the same legacy row.
MC_OLD_CRED="$(psql -d pfe_rls -t -A -c "select device_credential_id from public.ingestion_connections where id = '$MC_CONN_1';")"
as_user "$MC_OWNER" "select public.revoke_connector_installation('$MC_INSTALL');" >/dev/null
MC_CONN_3="$(as_user "$MC_OWNER" "select public.create_ingestion_connection_dual_write('$MC_WS', '$MC_ACCOUNT', 'Replacement phone', 'mtn_momo', '$MC_HASH_3', 'pfe_mc03');" 2>$ARTIFACT_DIR/pfe_mc_restore.log || true)"
MC_NEW_CRED="$(psql -d pfe_rls -t -A -c "select device_credential_id from public.ingestion_connections where id = '$MC_CONN_1';")"
MC_LEGACY_STATE="$(psql -d pfe_rls -t -A -c "select status || '|' || credential_hash || '|' || label || '|' || (revoked_at is null) from public.ingestion_connections where id = '$MC_CONN_1';")"
MC_INSTALL_STATE="$(psql -d pfe_rls -t -A -c "select status || '|' || (revoked_at is null) from public.connector_installations where id = '$MC_INSTALL';")"
MC_CREDS="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.device_credentials where connector_installation_id = '$MC_INSTALL' and status = 'active') || '|' || (select legacy_ingestion_connection_id from public.device_credentials where id = '$MC_NEW_CRED') || '|' || (select status || ':' || (legacy_ingestion_connection_id is null) from public.device_credentials where id = '$MC_OLD_CRED') || '|' || (select rotated_from_id from public.device_credentials where id = '$MC_NEW_CRED');")"
MC_RESOLVES="$(psql -d pfe_rls -t -A -c "set role service_role; select device_credential_id is not null from public.resolve_canonical_ingestion_credential('$MC_HASH_3');" | grep -E '^(t|f|true|false)$' | head -1)"
MC_TOTAL="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections where account_id = '$MC_ACCOUNT';")"
if [ "$MC_CONN_3" = "$MC_CONN_1" ] \
  && { [ "$MC_LEGACY_STATE" = "active|$MC_HASH_3|Replacement phone|t" ] || [ "$MC_LEGACY_STATE" = "active|$MC_HASH_3|Replacement phone|true" ]; } \
  && { [ "$MC_INSTALL_STATE" = "healthy|t" ] || [ "$MC_INSTALL_STATE" = "healthy|true" ]; } \
  && { [ "$MC_CREDS" = "1|$MC_CONN_1|revoked:t|$MC_OLD_CRED" ] || [ "$MC_CREDS" = "1|$MC_CONN_1|revoked:true|$MC_OLD_CRED" ]; } \
  && { [ "$MC_RESOLVES" = "t" ] || [ "$MC_RESOLVES" = "true" ]; } \
  && [ "$MC_TOTAL" = "1" ]; then
  pass "Manual connection: a revoked account is restored on the same connection with the new key (installation healthy, one active credential inheriting the legacy link, new hash resolves for capture)"
else
  fail "Manual connection: revoked restore is wrong (conn=$MC_CONN_3/$MC_CONN_1 legacy=$MC_LEGACY_STATE install=$MC_INSTALL_STATE creds=$MC_CREDS resolves=$MC_RESOLVES total=$MC_TOTAL err=$(tail -1 $ARTIFACT_DIR/pfe_mc_restore.log))"
fi
rm -f $ARTIFACT_DIR/pfe_mc_restore.log

# Auto-enroll (20261125000000): a legacy account with financial_source_id = NULL
# is pairable without a prior "Advanced connection" - create_device_pairing_session
# creates + links a canonical financial source owned by the caller.
PAIR_LEGACY_ACCOUNT="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, financial_source_id, name, provider, currency) values ('$PAIR_WS', null, 'Legacy pairing account', 'mtn_momo', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
PAIR_LEGACY_HASH="$(printf 'd%.0s' $(seq 1 64))"
if as_user "$PAIR_OWNER" "select public.create_device_pairing_session('mtn_momo_sms_v1', 'mtn_momo', '$PAIR_WS', 'Legacy iPhone', '$PAIR_LEGACY_HASH', 'olp_dddd', '$PAIR_LEGACY_ACCOUNT', null);" >/dev/null 2>$ARTIFACT_DIR/pfe_pair_autoenroll.log; then
  PAIR_AUTOENROLL_STATE="$(psql -d pfe_rls -t -A -c "select (a.financial_source_id is not null) || '|' || (fs.owner_user_id = '$PAIR_OWNER') || '|' || (select count(*) from public.ingestion_connections ic where ic.account_id = a.id) from public.accounts a join public.financial_sources fs on fs.id = a.financial_source_id where a.id = '$PAIR_LEGACY_ACCOUNT';")"
  if [ "$PAIR_AUTOENROLL_STATE" = "true|true|0" ] || [ "$PAIR_AUTOENROLL_STATE" = "t|t|0" ]; then
    pass "Device pairing: a NULL-source account auto-enrolls a caller-owned financial source (no legacy ingestion_connections row)"
  else
    fail "Device pairing: auto-enroll linkage is wrong ($PAIR_AUTOENROLL_STATE)"
  fi
else
  fail "Device pairing: create_device_pairing_session rejected a legacy NULL-source account ($(tail -1 $ARTIFACT_DIR/pfe_pair_autoenroll.log))"
fi
# Idempotent: a second pairing for the same account reuses the source it just made.
PAIR_LEGACY_HASH2="$(printf 'e%.0s' $(seq 1 64))"
PAIR_FS_BEFORE="$(psql -d pfe_rls -t -A -c "select financial_source_id from public.accounts where id = '$PAIR_LEGACY_ACCOUNT';")"
as_user "$PAIR_OWNER" "select public.create_device_pairing_session('mtn_momo_sms_v1', 'mtn_momo', '$PAIR_WS', 'Legacy iPhone 2', '$PAIR_LEGACY_HASH2', 'olp_eeee', '$PAIR_LEGACY_ACCOUNT', null);" >/dev/null 2>&1
PAIR_FS_AFTER="$(psql -d pfe_rls -t -A -c "select financial_source_id from public.accounts where id = '$PAIR_LEGACY_ACCOUNT';")"
if [ -n "$PAIR_FS_BEFORE" ] && [ "$PAIR_FS_BEFORE" = "$PAIR_FS_AFTER" ]; then
  pass "Device pairing: auto-enroll is idempotent - a re-pair keeps the same financial source"
else
  fail "Device pairing: auto-enroll re-ran (before=$PAIR_FS_BEFORE after=$PAIR_FS_AFTER)"
fi
rm -f $ARTIFACT_DIR/pfe_pair_autoenroll.log

# The plaintext token never reaches the database - only its hash is stored.
PAIR_PLAINTEXT="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.columns where table_schema='public' and table_name='pairing_sessions' and column_name in ('token','token_plaintext','pairing_token');")"
if [ "$PAIR_PLAINTEXT" = "0" ]; then
  pass "Device pairing: pairing_sessions stores no plaintext token column"
else
  fail "Device pairing: pairing_sessions exposes a plaintext token column"
fi

# Single-use: a second redemption of the same token is refused.
if psql -d pfe_rls -t -A -c "set role service_role; select public.consume_device_pairing_session('$PAIR_TOKEN_HASH', '$PAIR_CRED_HASH', 'pfe_aaaa', '1.0.0', 'ios', 'My iPhone');" >/dev/null 2>$ARTIFACT_DIR/pfe_pair_reuse.log; then
  fail "Device pairing: a consumed token could be redeemed again"
else
  if grep -q 'PAIRING_ALREADY_USED' $ARTIFACT_DIR/pfe_pair_reuse.log; then
    pass "Device pairing: a consumed token is refused with PAIRING_ALREADY_USED"
  else
    fail "Device pairing: token reuse failed with an unexpected error ($(tail -1 $ARTIFACT_DIR/pfe_pair_reuse.log))"
  fi
fi
rm -f $ARTIFACT_DIR/pfe_pair_reuse.log

# TTL: an expired pending session is swept and then refuses redemption.
PAIR_TOKEN_HASH2="$(printf 'b%.0s' $(seq 1 64))"
as_user "$PAIR_OWNER" "select public.create_device_pairing_session('mtn_momo_sms_v1', 'mtn_momo', '$PAIR_WS', 'Old iPhone', '$PAIR_TOKEN_HASH2', 'olp_bbbb', '$PAIR_ACCOUNT', null);" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.pairing_sessions set expires_at = now() - interval '1 minute' where token_hash = '$PAIR_TOKEN_HASH2';" >/dev/null
PAIR_SWEPT="$(psql -d pfe_rls -t -A -c "set role service_role; select public.expire_stale_pairing_sessions();" | grep -Eo '[0-9]+' | head -1)"
PAIR_EXPIRED_STATUS="$(psql -d pfe_rls -t -A -c "select status from public.pairing_sessions where token_hash = '$PAIR_TOKEN_HASH2';")"
if [ "$PAIR_SWEPT" -ge 1 ] && [ "$PAIR_EXPIRED_STATUS" = "expired" ]; then
  pass "Device pairing: expire_stale_pairing_sessions flips lapsed pending sessions to expired"
else
  fail "Device pairing: stale sweep did not expire the session (swept=$PAIR_SWEPT status=$PAIR_EXPIRED_STATUS)"
fi
if psql -d pfe_rls -t -A -c "set role service_role; select public.consume_device_pairing_session('$PAIR_TOKEN_HASH2', '$PAIR_CRED_HASH', 'pfe_bbbb', '1.0.0', 'ios', 'Old iPhone');" >/dev/null 2>$ARTIFACT_DIR/pfe_pair_expired.log; then
  fail "Device pairing: an expired token could be redeemed"
else
  grep -q 'PAIRING_EXPIRED' $ARTIFACT_DIR/pfe_pair_expired.log \
    && pass "Device pairing: an expired token is refused with PAIRING_EXPIRED" \
    || fail "Device pairing: expired redemption failed with an unexpected error ($(tail -1 $ARTIFACT_DIR/pfe_pair_expired.log))"
fi
rm -f $ARTIFACT_DIR/pfe_pair_expired.log

# A malformed credential on an otherwise-valid pending token is refused
# without consuming it (the device can retry within the TTL).
PAIR_TOKEN_HASH3="$(printf 'c%.0s' $(seq 1 64))"
as_user "$PAIR_OWNER" "select public.create_device_pairing_session('mtn_momo_sms_v1', 'mtn_momo', '$PAIR_WS', 'Retry iPhone', '$PAIR_TOKEN_HASH3', 'olp_cccc', '$PAIR_ACCOUNT', null);" >/dev/null
psql -d pfe_rls -t -A -c "set role service_role; select public.consume_device_pairing_session('$PAIR_TOKEN_HASH3', 'not-a-valid-hash', 'bad', '1.0.0', 'ios', 'Retry iPhone');" >/dev/null 2>$ARTIFACT_DIR/pfe_pair_badcred.log || true
PAIR_RETRY_STATUS="$(psql -d pfe_rls -t -A -c "select status from public.pairing_sessions where token_hash = '$PAIR_TOKEN_HASH3';")"
if [ "$PAIR_RETRY_STATUS" = "pending" ] && grep -q 'PAIRING_BAD_CREDENTIAL' $ARTIFACT_DIR/pfe_pair_badcred.log; then
  pass "Device pairing: a malformed device credential is refused (PAIRING_BAD_CREDENTIAL) and the token stays pending"
else
  fail "Device pairing: bad-credential handling drifted (status=$PAIR_RETRY_STATUS)"
fi
rm -f $ARTIFACT_DIR/pfe_pair_badcred.log

# RLS: another user cannot see the owner's pairing session by id, and
# token_hash is not even column-readable by authenticated.
PAIR_CROSS="$(as_user "$PAIR_OTHER" "select count(*) from public.pairing_sessions where id = '$PAIR_SESSION';")"
PAIR_OWNER_SEES="$(as_user "$PAIR_OWNER" "select count(*) from public.pairing_sessions where id = '$PAIR_SESSION';")"
if [ "$PAIR_CROSS" = "0" ] && [ "$PAIR_OWNER_SEES" = "1" ]; then
  pass "Device pairing: a user reads only their own pairing sessions"
else
  fail "Device pairing: pairing session RLS is wrong (other=$PAIR_CROSS owner=$PAIR_OWNER_SEES)"
fi
if as_user "$PAIR_OWNER" "select token_hash from public.pairing_sessions where id = '$PAIR_SESSION';" >/dev/null 2>$ARTIFACT_DIR/pfe_pair_hash.log; then
  fail "Device pairing: token_hash is readable by an authenticated user"
else
  pass "Device pairing: token_hash is never column-granted to authenticated"
fi
rm -f $ARTIFACT_DIR/pfe_pair_hash.log

# Privilege boundary.
PAIR_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated', 'public.create_device_pairing_session(text,text,uuid,text,text,text,uuid,uuid)', 'execute') || '|' || has_function_privilege('anon', 'public.create_device_pairing_session(text,text,uuid,text,text,text,uuid,uuid)', 'execute') || '|' || has_function_privilege('authenticated', 'public.consume_device_pairing_session(text,text,text,text,text,text)', 'execute') || '|' || has_function_privilege('authenticated', 'public.expire_stale_pairing_sessions()', 'execute') || '|' || has_function_privilege('authenticated', 'public._enroll_ingestion_connection(uuid,uuid,uuid,text,text,text,text)', 'execute') || '|' || has_function_privilege('authenticated', 'public._ensure_account_financial_source(uuid,uuid,uuid)', 'execute') || '|' || has_function_privilege('anon', 'public._ensure_account_financial_source(uuid,uuid,uuid)', 'execute') || '|' || has_table_privilege('authenticated', 'public.connector_pairing_events', 'select');")"
if [ "$PAIR_ACL" = "true|false|false|false|false|false|false|false" ] || [ "$PAIR_ACL" = "t|f|f|f|f|f|f|f" ]; then
  pass "Device pairing: only create_device_pairing_session is authenticated-callable; redemption/cleanup/enrollment/source-ensure stay service-role-only"
else
  fail "Device pairing: privilege boundary is wrong ($PAIR_ACL)"
fi

# ===========================================================================
# Integrations Phase 1 (20261026000000): the closed Spaces capability
# catalog is extended with 8 integration.* capabilities. This verifies the
# closed matrix for the new names (owner/admin all, member integration.view
# only, viewer none, unknown integration.* fails closed) and that the
# space_member_capability_grants CHECK moves in lockstep with the function.
# Self-contained: its own household + member so it never depends on the
# late state of earlier fixtures.
# ===========================================================================
echo "=== Integrations: integration.* capability catalog ==="

INT_HH="$(as_user "$USER_A" "select public.create_household_workspace('Integrations Catalog HH');")"
INT_MEMBER_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('int-catalog-member@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$INT_HH', '$INT_MEMBER_USER', 'member', 'active', now());" >/dev/null

INT_MATRIX_MISMATCHES="$(psql -d pfe_rls -t -A -c "
  with capabilities(capability) as (values
    ('integration.view'), ('integration.import'),
    ('integration.import_approve'), ('integration.export'),
    ('integration.configure'), ('integration.connection_manage'),
    ('integration.sync_manage'), ('integration.logs_view')
  ),
  cells(kind, role) as (values
    ('household','owner'), ('household','admin'),
    ('household','member'), ('household','viewer'),
    ('personal','owner'), ('personal','member')
  ),
  expected as (
    select c.kind, c.role, cap.capability,
      case
        when c.kind = 'personal' then c.role = 'owner'
        when c.role in ('owner', 'admin') then true
        when c.role = 'member' then cap.capability = 'integration.view'
        else false
      end as allowed
    from cells c cross join capabilities cap
  )
  select count(*) from expected
  where public.space_role_has_capability(kind, role, capability) is distinct from allowed;")"
INT_UNKNOWN_OWNER="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'owner', 'integration.bogus');")"
INT_MEMBER_VIEW="$(as_user "$INT_MEMBER_USER" "select public.has_space_capability('$INT_HH', 'integration.view');")"
INT_MEMBER_IMPORT="$(as_user "$INT_MEMBER_USER" "select public.has_space_capability('$INT_HH', 'integration.import');")"
if [ "$INT_MATRIX_MISMATCHES" = "0" ] && [ "$INT_UNKNOWN_OWNER" = "f" ] && [ "$INT_MEMBER_VIEW" = "t" ] && [ "$INT_MEMBER_IMPORT" = "f" ]; then
  pass "Integrations: 48 integration.* role/capability cells match (owner/admin all, member view-only, viewer none, unknown fails closed)"
else
  fail "Integrations: integration.* matrix mismatch (cells=$INT_MATRIX_MISMATCHES unknown_owner=$INT_UNKNOWN_OWNER member_view=$INT_MEMBER_VIEW member_import=$INT_MEMBER_IMPORT)"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.space_member_capability_grants (workspace_id, user_id, capability) values ('$INT_HH', '$INT_MEMBER_USER', 'integration.export');" >/dev/null 2>$ARTIFACT_DIR/pfe_int_grant.log; then
  psql -d pfe_rls -c "set role service_role; delete from public.space_member_capability_grants where workspace_id = '$INT_HH' and user_id = '$INT_MEMBER_USER' and capability = 'integration.export';" >/dev/null
  pass "Integrations: the grants CHECK accepts a known integration.* capability"
else
  fail "Integrations: the grants CHECK rejected integration.export"
fi
rm -f $ARTIFACT_DIR/pfe_int_grant.log

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.space_member_capability_grants (workspace_id, user_id, capability) values ('$INT_HH', '$INT_MEMBER_USER', 'integration.bogus');" >/dev/null 2>$ARTIFACT_DIR/pfe_int_bogus.log; then
  fail "Integrations: the grants CHECK accepted an unknown integration.* capability"
else
  pass "Integrations: the grants CHECK rejects a capability outside the extended catalog"
fi
rm -f $ARTIFACT_DIR/pfe_int_bogus.log

# ===========================================================================
# Integrations Phase 1 (20261027000000): the import/export data model.
# RLS is SELECT-only for authenticated and gated on integration.view, so a
# Space viewer sees nothing and another tenant sees nothing. Also proves
# transactions accepts source='import' with import_batch_id lineage and
# rejects import_batch_id on a non-import row. Reuses INT_HH (USER_A owner,
# INT_MEMBER_USER member) plus USER_A's personal WORKSPACE_A / U_SRC / U_ACCT.
# ===========================================================================
echo "=== Integrations: import/export model + RLS ==="

INT_VIEWER_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('int-catalog-viewer@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$INT_HH', '$INT_VIEWER_USER', 'viewer', 'active', now());" >/dev/null

INT_BATCH="$(psql -d pfe_rls -t -A -c "insert into public.import_batches (workspace_id, created_by, source_kind, original_filename, status) values ('$INT_HH', '$USER_A', 'csv', 'august.csv', 'uploaded') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.import_records (import_batch_id, workspace_id, row_index, status) values ('$INT_BATCH', '$INT_HH', 0, 'needs_mapping');" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.integration_events (workspace_id, kind, summary) values ('$INT_HH', 'import.uploaded', 'august.csv uploaded');" >/dev/null

INT_MEMBER_SEES_BATCH="$(as_user "$INT_MEMBER_USER" "select count(*) from public.import_batches where id = '$INT_BATCH';")"
INT_MEMBER_SEES_RECORD="$(as_user "$INT_MEMBER_USER" "select count(*) from public.import_records where import_batch_id = '$INT_BATCH';")"
INT_MEMBER_SEES_EVENT="$(as_user "$INT_MEMBER_USER" "select count(*) from public.integration_events where workspace_id = '$INT_HH';")"
INT_VIEWER_SEES="$(as_user "$INT_VIEWER_USER" "select count(*) from public.import_batches where id = '$INT_BATCH';")"
INT_OUTSIDER_SEES="$(as_user "$USER_B" "select count(*) from public.import_batches where id = '$INT_BATCH';")"
if [ "$INT_MEMBER_SEES_BATCH" = "1" ] && [ "$INT_MEMBER_SEES_RECORD" = "1" ] && [ "$INT_MEMBER_SEES_EVENT" = "1" ] && [ "$INT_VIEWER_SEES" = "0" ] && [ "$INT_OUTSIDER_SEES" = "0" ]; then
  pass "Integrations: import_batches/records/events are readable by a member with integration.view, hidden from a Space viewer and from another tenant"
else
  fail "Integrations: import model RLS wrong (member b/r/e=$INT_MEMBER_SEES_BATCH/$INT_MEMBER_SEES_RECORD/$INT_MEMBER_SEES_EVENT viewer=$INT_VIEWER_SEES outsider=$INT_OUTSIDER_SEES)"
fi

# a member cannot write directly - every write is a service-role / RPC path.
if as_user "$INT_MEMBER_USER" "insert into public.import_batches (workspace_id, created_by, source_kind, original_filename) values ('$INT_HH', '$INT_MEMBER_USER', 'csv', 'sneaky.csv');" >/dev/null 2>$ARTIFACT_DIR/pfe_int_write.log; then
  fail "Integrations: a member inserted directly into import_batches (should be RPC/service-role only)"
else
  pass "Integrations: import_batches has no authenticated INSERT path"
fi
rm -f $ARTIFACT_DIR/pfe_int_write.log

# transactions carries import lineage.
INT_LEDGER_BATCH="$(psql -d pfe_rls -t -A -c "insert into public.import_batches (workspace_id, created_by, source_kind, original_filename, status) values ('$WORKSPACE_A', '$USER_A', 'csv', 'ledger.csv', 'imported') returning id;" | head -1)"
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (source, import_batch_id, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('import', '$INT_LEDGER_BATCH', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 4200, 0, '2026-08-23T10:00:00Z', 'import-v1');" >/dev/null 2>$ARTIFACT_DIR/pfe_int_txn.log; then
  pass "Integrations: transactions accepts source='import' with import_batch_id and no momo_message_id"
else
  fail "Integrations: a valid source='import' transaction was rejected ($(cat $ARTIFACT_DIR/pfe_int_txn.log))"
fi
rm -f $ARTIFACT_DIR/pfe_int_txn.log

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (source, import_batch_id, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('manual', '$INT_LEDGER_BATCH', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 100, 0, '2026-08-23T11:00:00Z', 'import-v1');" >/dev/null 2>$ARTIFACT_DIR/pfe_int_txn2.log; then
  fail "Integrations: import_batch_id was accepted on a source='manual' row (transactions_import_batch_only_for_import missing)"
else
  pass "Integrations: import_batch_id is rejected on a non-import transaction"
fi
rm -f $ARTIFACT_DIR/pfe_int_txn2.log

# 20261028000000: the private import-source bucket exists and is not public.
INT_BUCKET="$(psql -d pfe_rls -t -A -c "select count(*) from storage.buckets where id = 'integration-imports' and public = false;")"
if [ "$INT_BUCKET" = "1" ]; then
  pass "Integrations: the private integration-imports storage bucket is registered (public = false)"
else
  fail "Integrations: integration-imports bucket missing or public (got $INT_BUCKET)"
fi

# ===========================================================================
# Integrations Phase 1 (20261029000000): commit_import_batch /
# rollback_import_batch. Uses WORKSPACE_A (USER_A personal owner) and
# USER_A's U_SRC -> U_ACCT from the Phase U PR7 fixture.
# ===========================================================================
echo "=== Integrations: commit / rollback import batch ==="

INT_CB="$(psql -d pfe_rls -t -A -c "insert into public.import_batches (workspace_id, financial_source_id, created_by, source_kind, original_filename, status) values ('$WORKSPACE_A', '$U_SRC', '$USER_A', 'csv', 'commit.csv', 'validated') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.import_records (import_batch_id, workspace_id, row_index, status, normalized) values ('$INT_CB', '$WORKSPACE_A', 0, 'ready', '{\"occurred_at\":\"2026-08-09T09:00:00Z\",\"amount_minor\":1500,\"direction\":\"out\",\"merchant\":\"UNIQUE MERCHANT\"}'::jsonb), ('$INT_CB', '$WORKSPACE_A', 1, 'ready', '{\"occurred_at\":\"2026-08-10T09:00:00Z\",\"amount_minor\":4200,\"direction\":\"out\",\"merchant\":\"DUP MERCHANT\"}'::jsonb), ('$INT_CB', '$WORKSPACE_A', 2, 'invalid', '{}'::jsonb);" >/dev/null

INT_DUP_FP="$(psql -d pfe_rls -t -A -c "set role service_role; select public.compute_transaction_fingerprint('mtn_momo','',4200,'RWF','out','DUP MERCHANT','2026-08-10T09:00:00Z'::timestamptz);" | tail -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.transactions (source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, dedupe_fingerprint) values ('manual', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'other', 'out', 'success', 4200, 0, '2026-08-10T09:00:00Z', 'test', 'DUP MERCHANT', '$INT_DUP_FP');" >/dev/null

INT_COMMIT="$(as_user "$USER_A" "select (j->>'created')||','||(j->>'flagged_possible_duplicate')||','||(j->>'skipped') from (select public.commit_import_batch('$INT_CB') as j) s;")"
INT_TXN_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where import_batch_id = '$INT_CB' and source = 'import';")"
INT_DUP_STATE="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where import_batch_id = '$INT_CB' and dedupe_state = 'possible_duplicate';")"
INT_BATCH_STATUS="$(psql -d pfe_rls -t -A -c "select status from public.import_batches where id = '$INT_CB';")"
INT_COMMIT_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type = 'import.committed' and resource_id = '$INT_CB';")"
if [ "$INT_COMMIT" = "2,1,0" ] && [ "$INT_TXN_COUNT" = "2" ] && [ "$INT_DUP_STATE" = "1" ] && [ "$INT_BATCH_STATUS" = "imported" ] && [ "$INT_COMMIT_AUDIT" = "1" ]; then
  pass "Integrations: commit_import_batch creates one transaction per ready row, flags the Space fingerprint match, sets the batch imported, audits import.committed"
else
  fail "Integrations: commit wrong (result=$INT_COMMIT txns=$INT_TXN_COUNT dup=$INT_DUP_STATE status=$INT_BATCH_STATUS audit=$INT_COMMIT_AUDIT)"
fi

INT_RECOMMIT="$(as_user "$USER_A" "select (j->>'created') from (select public.commit_import_batch('$INT_CB') as j) s;")"
INT_TXN_COUNT2="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where import_batch_id = '$INT_CB';")"
if [ "$INT_RECOMMIT" = "0" ] && [ "$INT_TXN_COUNT2" = "2" ]; then
  pass "Integrations: re-committing the same batch is a no-op (payload_hash idempotency)"
else
  fail "Integrations: re-commit not idempotent (created=$INT_RECOMMIT txns=$INT_TXN_COUNT2)"
fi

if as_user "$USER_B" "select public.commit_import_batch('$INT_CB');" >/dev/null 2>$ARTIFACT_DIR/pfe_int_commit.log; then
  fail "Integrations: a non-member committed an import batch"
else
  pass "Integrations: commit_import_batch refuses a caller without integration.import_approve"
fi
rm -f $ARTIFACT_DIR/pfe_int_commit.log

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.transactions set category = 'Coffee', category_source = 'manual' where import_batch_id = '$INT_CB' and dedupe_state = 'unique';" >/dev/null
INT_ROLLBACK="$(as_user "$USER_A" "select (j->>'removed')||','||(j->>'retained')||','||(j->>'complete') from (select public.rollback_import_batch('$INT_CB') as j) s;")"
INT_LEFT="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where import_batch_id = '$INT_CB';")"
INT_RB_STATUS="$(psql -d pfe_rls -t -A -c "select status from public.import_batches where id = '$INT_CB';")"
INT_RB_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type = 'import.rolled_back' and resource_id = '$INT_CB';")"
if [ "$INT_ROLLBACK" = "1,1,false" ] && [ "$INT_LEFT" = "1" ] && [ "$INT_RB_STATUS" = "imported" ] && [ "$INT_RB_AUDIT" = "1" ]; then
  pass "Integrations: rollback_import_batch removes untouched rows, retains the hand-edited one, keeps the batch imported, audits import.rolled_back"
else
  fail "Integrations: rollback wrong (result=$INT_ROLLBACK left=$INT_LEFT status=$INT_RB_STATUS audit=$INT_RB_AUDIT)"
fi

# 20261219000000: import_batches.target_object (transaction|expense|income)
# and commit_import_batch persisting the mapped category (source='system').
INT_MD_DEFAULT="$(psql -d pfe_rls -t -A -c "insert into public.import_batches (workspace_id, financial_source_id, created_by, source_kind, original_filename, status) values ('$WORKSPACE_A', '$U_SRC', '$USER_A', 'csv', 'md-default.csv', 'validated') returning target_object;" | head -1)"
if psql -d pfe_rls -c "insert into public.import_batches (workspace_id, created_by, source_kind, original_filename, target_object) values ('$WORKSPACE_A', '$USER_A', 'csv', 'bad.csv', 'invoice');" >/dev/null 2>$ARTIFACT_DIR/pfe_int_md.log; then
  fail "Integrations: import_batches.target_object accepted an out-of-set value"
else
  if [ "$INT_MD_DEFAULT" = "transaction" ]; then
    pass "Integrations: import_batches.target_object defaults to 'transaction' and its CHECK rejects an unknown mode"
  else
    fail "Integrations: import_batches.target_object default wrong (got '$INT_MD_DEFAULT')"
  fi
fi
rm -f $ARTIFACT_DIR/pfe_int_md.log

INT_MD_CB="$(psql -d pfe_rls -t -A -c "insert into public.import_batches (workspace_id, financial_source_id, created_by, source_kind, original_filename, status, target_object) values ('$WORKSPACE_A', '$U_SRC', '$USER_A', 'csv', 'expenses.csv', 'validated', 'expense') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.import_records (import_batch_id, workspace_id, row_index, status, normalized) values ('$INT_MD_CB', '$WORKSPACE_A', 0, 'ready', '{\"occurred_at\":\"2026-08-14T09:00:00Z\",\"amount_minor\":9000,\"direction\":\"out\",\"merchant\":\"CATEGORISED SUPPLIER\",\"category\":\"Utilities\"}'::jsonb);" >/dev/null
INT_MD_COMMIT="$(as_user "$USER_A" "select (j->>'created') from (select public.commit_import_batch('$INT_MD_CB') as j) s;")"
INT_MD_CAT="$(psql -d pfe_rls -t -A -c "select category || '|' || category_source from public.transactions where import_batch_id = '$INT_MD_CB';" | tail -1)"
if [ "$INT_MD_COMMIT" = "1" ] && [ "$INT_MD_CAT" = "Utilities|system" ]; then
  pass "Integrations: commit_import_batch persists the mapped category with category_source='system'"
else
  fail "Integrations: multi-domain commit wrong (created=$INT_MD_COMMIT cat='$INT_MD_CAT')"
fi

# 20261030000000: the private export bucket exists and is not public.
INT_EXP_BUCKET="$(psql -d pfe_rls -t -A -c "select count(*) from storage.buckets where id = 'integration-exports' and public = false;")"
if [ "$INT_EXP_BUCKET" = "1" ]; then
  pass "Integrations: the private integration-exports storage bucket is registered (public = false)"
else
  fail "Integrations: integration-exports bucket missing or public (got $INT_EXP_BUCKET)"
fi

# 20261031000000: export_schedules RLS mirrors the rest of the model.
INT_SCHED="$(psql -d pfe_rls -t -A -c "insert into public.export_schedules (workspace_id, created_by, name, cadence, hour, next_run_at) values ('$INT_HH', '$USER_A', 'Monthly', 'monthly', 6, now() + interval '1 day') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
INT_SCHED_MEMBER="$(as_user "$INT_MEMBER_USER" "select count(*) from public.export_schedules where id = '$INT_SCHED';")"
INT_SCHED_VIEWER="$(as_user "$INT_VIEWER_USER" "select count(*) from public.export_schedules where id = '$INT_SCHED';")"
INT_SCHED_OUTSIDER="$(as_user "$USER_B" "select count(*) from public.export_schedules where id = '$INT_SCHED';")"
if [ "$INT_SCHED_MEMBER" = "1" ] && [ "$INT_SCHED_VIEWER" = "0" ] && [ "$INT_SCHED_OUTSIDER" = "0" ]; then
  pass "Integrations: export_schedules is readable by a member with integration.view, hidden from a Space viewer and another tenant"
else
  fail "Integrations: export_schedules RLS wrong (member=$INT_SCHED_MEMBER viewer=$INT_SCHED_VIEWER outsider=$INT_SCHED_OUTSIDER)"
fi

# ===========================================================================
# Integrations Phase 2 (20261101000000): destinations / workbooks / sync
# runs / conflicts + the 3 new capabilities.
# ===========================================================================
echo "=== Integrations P2: destinations model + capabilities ==="

P2_MATRIX_MISMATCHES="$(psql -d pfe_rls -t -A -c "
  with capabilities(capability) as (values
    ('integration.destination_manage'), ('integration.workbook_manage'),
    ('integration.conflict_resolve')
  ),
  cells(kind, role) as (values
    ('household','owner'), ('household','admin'),
    ('household','member'), ('household','viewer'),
    ('personal','owner'), ('personal','member')
  ),
  expected as (
    select c.kind, c.role, cap.capability,
      case
        when c.kind = 'personal' then c.role = 'owner'
        when c.role in ('owner', 'admin') then true
        else false
      end as allowed
    from cells c cross join capabilities cap
  )
  select count(*) from expected
  where public.space_role_has_capability(kind, role, capability) is distinct from allowed;")"
P2_UNKNOWN="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'owner', 'integration.bogus2');")"
if [ "$P2_MATRIX_MISMATCHES" = "0" ] && [ "$P2_UNKNOWN" = "f" ]; then
  pass "Integrations P2: the 3 new integration.* capabilities are owner/admin-only (member/viewer none), unknown still fails closed"
else
  fail "Integrations P2: capability matrix wrong (cells=$P2_MATRIX_MISMATCHES unknown=$P2_UNKNOWN)"
fi

P2_SECRET_GRANTS="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.role_table_grants where table_schema='public' and table_name='integration_destination_secrets' and grantee in ('anon','authenticated');")"
if [ "$P2_SECRET_GRANTS" = "0" ]; then
  pass "Integrations P2: integration_destination_secrets has zero anon/authenticated grants (service-role only)"
else
  fail "Integrations P2: integration_destination_secrets exposes $P2_SECRET_GRANTS anon/authenticated grant(s)"
fi

P2_WB_BUCKET="$(psql -d pfe_rls -t -A -c "select count(*) from storage.buckets where id = 'integration-workbooks' and public = false;")"
if [ "$P2_WB_BUCKET" = "1" ]; then
  pass "Integrations P2: the private integration-workbooks storage bucket is registered (public = false)"
else
  fail "Integrations P2: integration-workbooks bucket missing or public (got $P2_WB_BUCKET)"
fi

P2_DEST="$(psql -d pfe_rls -t -A -c "insert into public.integration_destinations (workspace_id, created_by, name, kind) values ('$INT_HH', '$USER_A', 'Accountant webhook', 'webhook') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.integration_sync_runs (workspace_id, destination_id, trigger) values ('$INT_HH', '$P2_DEST', 'manual');" >/dev/null
P2_DEST_MEMBER="$(as_user "$INT_MEMBER_USER" "select count(*) from public.integration_destinations where id = '$P2_DEST';")"
P2_RUN_MEMBER="$(as_user "$INT_MEMBER_USER" "select count(*) from public.integration_sync_runs where destination_id = '$P2_DEST';")"
P2_DEST_VIEWER="$(as_user "$INT_VIEWER_USER" "select count(*) from public.integration_destinations where id = '$P2_DEST';")"
P2_DEST_OUTSIDER="$(as_user "$USER_B" "select count(*) from public.integration_destinations where id = '$P2_DEST';")"
if [ "$P2_DEST_MEMBER" = "1" ] && [ "$P2_RUN_MEMBER" = "1" ] && [ "$P2_DEST_VIEWER" = "0" ] && [ "$P2_DEST_OUTSIDER" = "0" ]; then
  pass "Integrations P2: destinations + sync_runs readable by a member with integration.view, hidden from a Space viewer and another tenant"
else
  fail "Integrations P2: destinations RLS wrong (member d/r=$P2_DEST_MEMBER/$P2_RUN_MEMBER viewer=$P2_DEST_VIEWER outsider=$P2_DEST_OUTSIDER)"
fi

# ===========================================================================
# Integrations Phase 2 (20261103000000): apply_integration_conflict.
# Uses WORKSPACE_A (USER_A personal owner, has integration.conflict_resolve)
# and USER_A's U_SRC / U_ACCT.
# ===========================================================================
echo "=== Integrations P2: apply_integration_conflict ==="

P2_CTXN="$(psql -d pfe_rls -t -A -c "insert into public.transactions (source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, category) values ('manual', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'other', 'out', 'success', 999, 0, '2026-08-25T09:00:00Z', 'test', 'Cafe', 'Meals') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
P2_CONF="$(psql -d pfe_rls -t -A -c "insert into public.integration_conflicts (workspace_id, ref_type, ref_id, field, oneledger_value, external_value, status) values ('$WORKSPACE_A', 'transaction', '$P2_CTXN', 'category', '\"Meals\"'::jsonb, '\"Coffee\"'::jsonb, 'open') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
P2_CONF_BAD="$(psql -d pfe_rls -t -A -c "insert into public.integration_conflicts (workspace_id, ref_type, ref_id, field, external_value, status) values ('$WORKSPACE_A', 'transaction', '$P2_CTXN', 'amount', '\"5\"'::jsonb, 'open') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"

P2_APPLY="$(as_user "$USER_A" "select (j->>'applied')||','||(j->>'field') from (select public.apply_integration_conflict('$P2_CONF') as j) s;")"
P2_TXN_CAT="$(psql -d pfe_rls -t -A -c "select category || '|' || category_source from public.transactions where id = '$P2_CTXN';")"
P2_CONF_STATUS="$(psql -d pfe_rls -t -A -c "select status from public.integration_conflicts where id = '$P2_CONF';")"
P2_CONF_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type = 'integration.conflict_resolved' and resource_id = '$P2_CONF';")"
if [ "$P2_APPLY" = "true,category" ] && [ "$P2_TXN_CAT" = "Coffee|manual" ] && [ "$P2_CONF_STATUS" = "accepted_external" ] && [ "$P2_CONF_AUDIT" = "1" ]; then
  pass "Integrations P2: apply_integration_conflict writes the whitelisted field, marks the conflict accepted_external, audits it"
else
  fail "Integrations P2: apply wrong (result=$P2_APPLY cat=$P2_TXN_CAT status=$P2_CONF_STATUS audit=$P2_CONF_AUDIT)"
fi

if as_user "$USER_B" "select public.apply_integration_conflict('$P2_CONF_BAD');" >/dev/null 2>$ARTIFACT_DIR/pfe_p2_conf.log; then
  fail "Integrations P2: a non-member applied a conflict"
else
  pass "Integrations P2: apply_integration_conflict refuses a caller without integration.conflict_resolve"
fi
rm -f $ARTIFACT_DIR/pfe_p2_conf.log

if as_user "$USER_A" "select public.apply_integration_conflict('$P2_CONF_BAD');" >/dev/null 2>$ARTIFACT_DIR/pfe_p2_conf2.log; then
  fail "Integrations P2: apply_integration_conflict accepted a non-whitelisted field"
else
  pass "Integrations P2: apply_integration_conflict rejects a non-whitelisted field (amount)"
fi
rm -f $ARTIFACT_DIR/pfe_p2_conf2.log

# ===========================================================================
# Integrations Phase 3 (20261117000000): balance_reconciliations read access.
# A workspace member may SELECT reconciliation checkpoints for accounts in
# their workspace; another tenant cannot; and authenticated still cannot
# write (the reconcile-balances edge function is the sole writer).
# ===========================================================================
echo "=== Integrations P3: balance_reconciliations read access ==="

P3_BRTXN="$(psql -d pfe_rls -t -A -c "insert into public.transactions (source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, balance_after_rwf) values ('manual', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'other', 'out', 'success', 1200, 0, '2026-08-27T09:00:00Z', 'test', 'Shop', 8800) returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.balance_reconciliations (account_id, transaction_id, expected_balance_rwf, reported_balance_rwf, difference_rwf, status, reason, calculated_at) values ('$U_ACCT', '$P3_BRTXN', 8900, 8800, -100, 'mismatch', 'expected_reported_disagree', now());" >/dev/null

P3_BR_MEMBER="$(as_user "$USER_A" "select count(*) from public.balance_reconciliations where transaction_id = '$P3_BRTXN';")"
P3_BR_OUTSIDER="$(as_user "$USER_B" "select count(*) from public.balance_reconciliations where transaction_id = '$P3_BRTXN';")"
if [ "$P3_BR_MEMBER" = "1" ] && [ "$P3_BR_OUTSIDER" = "0" ]; then
  pass "Integrations P3: balance_reconciliations is readable by the owning workspace's member, hidden from another tenant"
else
  fail "Integrations P3: balance_reconciliations RLS wrong (member=$P3_BR_MEMBER outsider=$P3_BR_OUTSIDER)"
fi

if as_user "$USER_A" "insert into public.balance_reconciliations (account_id, transaction_id, status, reason, calculated_at) values ('$U_ACCT', '$P3_BRTXN', 'insufficient_data', 'x', now());" >/dev/null 2>$ARTIFACT_DIR/pfe_p3_br.log; then
  fail "Integrations P3: an authenticated user wrote to balance_reconciliations"
else
  pass "Integrations P3: balance_reconciliations INSERT is denied to authenticated (service-role only)"
fi
rm -f $ARTIFACT_DIR/pfe_p3_br.log

# ===========================================================================
# Integrations Phase 3 (20261118000000): accountant_packages + the
# integration.accountant_package capability + the private bucket.
# Reuses the INT_HH household + INT_MEMBER_USER / INT_VIEWER_USER fixtures.
# ===========================================================================
echo "=== Integrations P3: accountant package model + capability ==="

P3_AP_MATRIX_MISMATCHES="$(psql -d pfe_rls -t -A -c "
  with cells(kind, role) as (values
    ('household','owner'), ('household','admin'),
    ('household','member'), ('household','viewer'),
    ('personal','owner'), ('personal','member')
  ),
  expected as (
    select c.kind, c.role,
      case
        when c.kind = 'personal' then c.role = 'owner'
        when c.role in ('owner', 'admin') then true
        else false
      end as allowed
    from cells c
  )
  select count(*) from expected
  where public.space_role_has_capability(kind, role, 'integration.accountant_package')
    is distinct from allowed;")"
P3_AP_UNKNOWN="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'owner', 'integration.not_a_thing');")"
if [ "$P3_AP_MATRIX_MISMATCHES" = "0" ] && [ "$P3_AP_UNKNOWN" = "f" ]; then
  pass "Integrations P3: integration.accountant_package is owner/admin-only (member/viewer none), unknown still fails closed"
else
  fail "Integrations P3: accountant_package capability matrix wrong (cells=$P3_AP_MATRIX_MISMATCHES unknown=$P3_AP_UNKNOWN)"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.space_member_capability_grants (workspace_id, user_id, capability) values ('$INT_HH', '$INT_VIEWER_USER', 'integration.accountant_package');" >/dev/null 2>$ARTIFACT_DIR/pfe_p3_apcap.log; then
  pass "Integrations P3: the grants CHECK accepts integration.accountant_package"
else
  fail "Integrations P3: the grants CHECK rejected integration.accountant_package"
fi
rm -f $ARTIFACT_DIR/pfe_p3_apcap.log

P3_AP="$(psql -d pfe_rls -t -A -c "insert into public.accountant_packages (workspace_id, created_by, period_start, period_end, status) values ('$INT_HH', '$USER_A', '2026-07-01', '2026-07-31', 'ready') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
P3_AP_MEMBER="$(as_user "$INT_MEMBER_USER" "select count(*) from public.accountant_packages where id = '$P3_AP';")"
P3_AP_VIEWER="$(as_user "$INT_VIEWER_USER" "select count(*) from public.accountant_packages where id = '$P3_AP';")"
P3_AP_OUTSIDER="$(as_user "$USER_B" "select count(*) from public.accountant_packages where id = '$P3_AP';")"
if [ "$P3_AP_MEMBER" = "1" ] && [ "$P3_AP_VIEWER" = "0" ] && [ "$P3_AP_OUTSIDER" = "0" ]; then
  pass "Integrations P3: accountant_packages is readable by a member with integration.view, hidden from a Space viewer and another tenant"
else
  fail "Integrations P3: accountant_packages RLS wrong (member=$P3_AP_MEMBER viewer=$P3_AP_VIEWER outsider=$P3_AP_OUTSIDER)"
fi

if as_user "$INT_MEMBER_USER" "insert into public.accountant_packages (workspace_id, created_by, period_start, period_end) values ('$INT_HH', '$INT_MEMBER_USER', '2026-07-01', '2026-07-31');" >/dev/null 2>$ARTIFACT_DIR/pfe_p3_ap.log; then
  fail "Integrations P3: an authenticated user wrote to accountant_packages"
else
  pass "Integrations P3: accountant_packages INSERT is denied to authenticated (service-role only)"
fi
rm -f $ARTIFACT_DIR/pfe_p3_ap.log

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.accountant_packages (workspace_id, period_start, period_end) values ('$INT_HH', '2026-07-31', '2026-07-01');" >/dev/null 2>$ARTIFACT_DIR/pfe_p3_apperiod.log; then
  fail "Integrations P3: accountant_packages accepted an inverted period"
else
  pass "Integrations P3: accountant_packages rejects period_end before period_start (accountant_packages_period_ordered)"
fi
rm -f $ARTIFACT_DIR/pfe_p3_apperiod.log

P3_AP_BUCKET="$(psql -d pfe_rls -t -A -c "select count(*) from storage.buckets where id = 'integration-accountant-packages' and public = false;")"
if [ "$P3_AP_BUCKET" = "1" ]; then
  pass "Integrations P3: the private integration-accountant-packages storage bucket is registered (public = false)"
else
  fail "Integrations P3: integration-accountant-packages bucket missing or public (got $P3_AP_BUCKET)"
fi

# ===========================================================================
# Integrations Phase 3 (20261119000000): accounting connectors -
# integration.ledger_manage / integration.ledger_sync + connected_ledgers +
# the widened integration_destinations 'accounting' kind.
# ===========================================================================
echo "=== Integrations P3: accounting connector model + capabilities ==="

P3_LEDGER_MATRIX="$(psql -d pfe_rls -t -A -c "
  with caps(capability) as (values
    ('integration.ledger_manage'), ('integration.ledger_sync')
  ),
  cells(kind, role) as (values
    ('household','owner'), ('household','admin'),
    ('household','member'), ('household','viewer'),
    ('personal','owner'), ('personal','member')
  ),
  expected as (
    select c.kind, c.role, cap.capability,
      case
        when c.kind = 'personal' then c.role = 'owner'
        when c.role in ('owner', 'admin') then true
        else false
      end as allowed
    from cells c cross join caps cap
  )
  select count(*) from expected
  where public.space_role_has_capability(kind, role, capability) is distinct from allowed;")"
P3_LEDGER_UNKNOWN="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'owner', 'integration.ledger_bogus');")"
if [ "$P3_LEDGER_MATRIX" = "0" ] && [ "$P3_LEDGER_UNKNOWN" = "f" ]; then
  pass "Integrations P3: integration.ledger_manage / .ledger_sync are owner/admin-only (member/viewer none), unknown fails closed"
else
  fail "Integrations P3: ledger capability matrix wrong (cells=$P3_LEDGER_MATRIX unknown=$P3_LEDGER_UNKNOWN)"
fi

P3_DEST="$(psql -d pfe_rls -t -A -c "insert into public.integration_destinations (workspace_id, name, kind, provider, created_by) values ('$INT_HH', 'QB', 'accounting', 'quickbooks', '$USER_A') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
if [ -n "$P3_DEST" ]; then
  pass "Integrations P3: integration_destinations accepts the widened kind='accounting' + provider='quickbooks'"
else
  fail "Integrations P3: integration_destinations rejected an accounting destination"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.integration_destinations (workspace_id, name, kind, provider) values ('$INT_HH', 'Bad', 'accounting', 'sage');" >/dev/null 2>$ARTIFACT_DIR/pfe_p3_dest.log; then
  fail "Integrations P3: integration_destinations accepted an unknown provider"
else
  pass "Integrations P3: integration_destinations still rejects an unknown provider after the widen"
fi
rm -f $ARTIFACT_DIR/pfe_p3_dest.log

P3_LEDGER="$(psql -d pfe_rls -t -A -c "insert into public.connected_ledgers (workspace_id, destination_id, external_ref, created_by) values ('$INT_HH', '$P3_DEST', 'realm-1', '$USER_A') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
P3_LEDGER_MEMBER="$(as_user "$INT_MEMBER_USER" "select count(*) from public.connected_ledgers where id = '$P3_LEDGER';")"
P3_LEDGER_VIEWER="$(as_user "$INT_VIEWER_USER" "select count(*) from public.connected_ledgers where id = '$P3_LEDGER';")"
P3_LEDGER_OUTSIDER="$(as_user "$USER_B" "select count(*) from public.connected_ledgers where id = '$P3_LEDGER';")"
if [ "$P3_LEDGER_MEMBER" = "1" ] && [ "$P3_LEDGER_VIEWER" = "0" ] && [ "$P3_LEDGER_OUTSIDER" = "0" ]; then
  pass "Integrations P3: connected_ledgers is readable by a member with integration.view, hidden from a Space viewer and another tenant"
else
  fail "Integrations P3: connected_ledgers RLS wrong (member=$P3_LEDGER_MEMBER viewer=$P3_LEDGER_VIEWER outsider=$P3_LEDGER_OUTSIDER)"
fi

if as_user "$INT_MEMBER_USER" "insert into public.connected_ledgers (workspace_id, destination_id) values ('$INT_HH', '$P3_DEST');" >/dev/null 2>$ARTIFACT_DIR/pfe_p3_ledger.log; then
  fail "Integrations P3: an authenticated user wrote to connected_ledgers"
else
  pass "Integrations P3: connected_ledgers INSERT is denied to authenticated (service-role only)"
fi
rm -f $ARTIFACT_DIR/pfe_p3_ledger.log

P3_SYNC_LEDGER_COL="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.columns where table_schema='public' and table_name='integration_sync_runs' and column_name='connected_ledger_id';")"
if [ "$P3_SYNC_LEDGER_COL" = "1" ]; then
  pass "Integrations P3: integration_sync_runs gained connected_ledger_id"
else
  fail "Integrations P3: integration_sync_runs.connected_ledger_id missing"
fi

# ===========================================================================
# Capture ingestion (20261105000000): op:"capture" writes canonical evidence.
# ===========================================================================
echo "=== Capture ingestion: raw_financial_events origin/provider + dedup ==="

CAP_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('capture-owner@example.com') returning id;" | head -1)"
CAP_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$CAP_OWNER' and w.kind = 'personal';" | head -1)"
CAP_SRC="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$CAP_OWNER', 'mtn_momo', 'mobile_money', 'Capture source', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
CAP_ACC="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, financial_source_id, name, provider, currency) values ('$CAP_WS', '$CAP_SRC', 'Capture account', 'mtn_momo', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
CAP_CONN="$(as_user "$CAP_OWNER" "select public.create_ingestion_connection_dual_write('$CAP_WS', '$CAP_ACC', 'Capture phone', 'mtn_momo', 'capture-hash', 'cap_pfx');")"

CAP_HASH="$(printf 'd%.0s' $(seq 1 64))"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.raw_financial_events
    (channel, received_at, payload_hash, raw_payload, ingestion_connection_id,
     financial_source_id, provider_key, ingestion_origin, parse_status)
  values
    ('sms', now(), '$CAP_HASH', '{\"ingestion_source\":\"iphone_capture_v2\"}'::jsonb,
     '$CAP_CONN', '$CAP_SRC', 'mtn_momo', 'iphone_capture_v2', 'pending');
" >/dev/null
CAP_ROW="$(psql -d pfe_rls -t -A -c "select ingestion_origin || '|' || provider_key || '|' || parse_status from public.raw_financial_events where payload_hash = '$CAP_HASH';")"
if [ "$CAP_ROW" = "iphone_capture_v2|mtn_momo|pending" ]; then
  pass "Capture ingestion: ingestion_origin + provider_key round-trip on a pending evidence row"
else
  fail "Capture ingestion: evidence row columns are wrong ($CAP_ROW)"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.raw_financial_events
    (channel, received_at, payload_hash, raw_payload, ingestion_connection_id,
     financial_source_id, provider_key, ingestion_origin, parse_status)
  values
    ('sms', now(), '$CAP_HASH', '{}'::jsonb, '$CAP_CONN', '$CAP_SRC',
     'mtn_momo', 'iphone_capture_v2', 'pending');
" >/dev/null 2>$ARTIFACT_DIR/pfe_cap_dup.log; then
  fail "Capture ingestion: a redelivery to the same connection was not de-duplicated"
else
  grep -q "23505\|duplicate key" $ARTIFACT_DIR/pfe_cap_dup.log \
    && pass "Capture ingestion: same (ingestion_connection_id, payload_hash) is refused (23505)" \
    || fail "Capture ingestion: redelivery failed with an unexpected error"
fi
rm -f $ARTIFACT_DIR/pfe_cap_dup.log

CAP_BAD_HASH="$(printf 'e%.0s' $(seq 1 64))"
if psql -d pfe_rls -c "set role service_role; insert into public.raw_financial_events (channel, received_at, payload_hash, ingestion_connection_id, ingestion_origin, parse_status) values ('sms', now(), '$CAP_BAD_HASH', '$CAP_CONN', 'Not Valid Origin', 'pending');" >/dev/null 2>$ARTIFACT_DIR/pfe_cap_origin.log; then
  fail "Capture ingestion: ingestion_origin accepted a non-slug value"
else
  grep -q "violates check constraint" $ARTIFACT_DIR/pfe_cap_origin.log \
    && pass "Capture ingestion: ingestion_origin is CHECK-constrained to a slug" \
    || fail "Capture ingestion: ingestion_origin insert failed for an unexpected reason"
fi
rm -f $ARTIFACT_DIR/pfe_cap_origin.log

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.connector_pairing_events (event) values ('capture_accepted');" >/dev/null
CAP_EVT_OK="$(psql -d pfe_rls -t -A -c "select count(*) from public.connector_pairing_events where event = 'capture_accepted';")"
if psql -d pfe_rls -c "set role service_role; insert into public.connector_pairing_events (event) values ('capture_bogus');" >/dev/null 2>$ARTIFACT_DIR/pfe_cap_evt.log; then
  fail "Capture ingestion: connector_pairing_events accepted an unknown event value"
else
  if [ "$CAP_EVT_OK" -ge 1 ] && grep -q "violates check constraint" $ARTIFACT_DIR/pfe_cap_evt.log; then
    pass "Capture ingestion: connector_pairing_events accepts 'capture_accepted', rejects an unknown event"
  else
    fail "Capture ingestion: connector_pairing_events event CHECK is wrong (ok=$CAP_EVT_OK)"
  fi
fi
rm -f $ARTIFACT_DIR/pfe_cap_evt.log

# ===========================================================================
# Raw-events processor (20261106000000): claim / release RPCs + lifecycle.
# ===========================================================================
echo "=== Raw-events processor: claim / release / parse_status ==="

PRC_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('processor-owner@example.com') returning id;" | head -1)"
PRC_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$PRC_OWNER' and w.kind = 'personal';" | head -1)"
PRC_SRC="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$PRC_OWNER', 'mtn_momo', 'mobile_money', 'Processor source', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
PRC_ACC="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.accounts (workspace_id, financial_source_id, name, provider, currency) values ('$PRC_WS', '$PRC_SRC', 'Processor account', 'mtn_momo', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
PRC_CONN="$(as_user "$PRC_OWNER" "select public.create_ingestion_connection_dual_write('$PRC_WS', '$PRC_ACC', 'Processor phone', 'mtn_momo', 'processor-hash', 'prc_pfx');")"

PRC_HASH="$(printf 'f%.0s' $(seq 1 64))"
PRC_EVT="$(psql -d pfe_rls -t -A -c "set role service_role; insert into public.raw_financial_events (channel, received_at, payload_hash, raw_payload, ingestion_connection_id, financial_source_id, provider_key, ingestion_origin, parse_status) values ('sms', now(), '$PRC_HASH', '{\"raw_message\":\"x\"}'::jsonb, '$PRC_CONN', '$PRC_SRC', 'mtn_momo', 'iphone_capture_v2', 'pending') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"

PRC_CLAIM="$(psql -d pfe_rls -t -A -c "set role service_role; select id || '|' || ingestion_connection_id || '|' || payload_hash from public.claim_pending_capture_events(10);" | grep -Eo "$PRC_EVT\|[0-9a-f-]{36}\|$PRC_HASH" | head -1)"
PRC_STATUS_AFTER="$(psql -d pfe_rls -t -A -c "select parse_status from public.raw_financial_events where id = '$PRC_EVT';")"
if [ -n "$PRC_CLAIM" ] && [ "$PRC_STATUS_AFTER" = "processing" ]; then
  pass "Raw-events processor: claim_pending_capture_events leases the row (pending → processing) and returns its provenance"
else
  fail "Raw-events processor: claim did not lease the row (claim='$PRC_CLAIM' status='$PRC_STATUS_AFTER')"
fi

PRC_RECLAIM="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from (select id from public.claim_pending_capture_events(10)) c where c.id = '$PRC_EVT';" | tail -1)"
if [ "$PRC_RECLAIM" = "0" ]; then
  pass "Raw-events processor: a second claim skips a row already in 'processing'"
else
  fail "Raw-events processor: a processing row was claimed again (reclaim count=$PRC_RECLAIM)"
fi

PRC_RELEASED="$(psql -d pfe_rls -t -A -c "set role service_role; select public.release_stale_processing_capture_events(interval '0 seconds');" | grep -Eo '[0-9]+' | head -1)"
PRC_STATUS_RELEASED="$(psql -d pfe_rls -t -A -c "select parse_status from public.raw_financial_events where id = '$PRC_EVT';")"
if [ "$PRC_RELEASED" -ge 1 ] && [ "$PRC_STATUS_RELEASED" = "pending" ]; then
  pass "Raw-events processor: release_stale_processing_capture_events returns stuck rows to 'pending'"
else
  fail "Raw-events processor: stale release did not reset the row (n=$PRC_RELEASED status=$PRC_STATUS_RELEASED)"
fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.raw_financial_events set parse_status = 'failed' where id = '$PRC_EVT';" >/dev/null
PRC_FAILED_OK="$(psql -d pfe_rls -t -A -c "select parse_status from public.raw_financial_events where id = '$PRC_EVT';")"
if [ "$PRC_FAILED_OK" = "failed" ]; then
  pass "Raw-events processor: parse_status accepts the new 'failed' terminal value"
else
  fail "Raw-events processor: parse_status did not accept 'failed'"
fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.momo_messages (source, ingestion_connection_id, raw_message, message_fingerprint, processing_status) values ('iphone_capture_v2', '$PRC_CONN', 'x', '$PRC_HASH', 'processing');" >/dev/null
if psql -d pfe_rls -c "set role service_role; insert into public.momo_messages (source, raw_message, message_fingerprint, processing_status) values ('bogus_src', 'y', '$(printf 'a%.0s' $(seq 1 64))', 'processing');" >/dev/null 2>$ARTIFACT_DIR/pfe_prc_src.log; then
  fail "Raw-events processor: momo_messages.source accepted a bogus value"
else
  grep -q "violates check constraint" $ARTIFACT_DIR/pfe_prc_src.log \
    && pass "Raw-events processor: momo_messages.source accepts 'iphone_capture_v2', rejects an unknown value" \
    || fail "Raw-events processor: momo_messages.source insert failed for an unexpected reason"
fi
rm -f $ARTIFACT_DIR/pfe_prc_src.log

PRC_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated', 'public.claim_pending_capture_events(integer)', 'execute') || '|' || has_function_privilege('anon', 'public.claim_pending_capture_events(integer)', 'execute') || '|' || has_function_privilege('authenticated', 'public.release_stale_processing_capture_events(interval)', 'execute') || '|' || has_function_privilege('service_role', 'public.claim_pending_capture_events(integer)', 'execute');")"
if [ "$PRC_ACL" = "false|false|false|true" ] || [ "$PRC_ACL" = "f|f|f|t" ]; then
  pass "Raw-events processor: claim / release RPCs are service-role-only"
else
  fail "Raw-events processor: RPC privileges are wrong ($PRC_ACL)"
fi

# ===========================================================================
# Bills & Expenses Phase 1 (20261110000000): lifecycle CHECK, per-workspace
# checksum uniqueness, transition matrix + capability gating, the
# record_bill_event lockdown, original-artifact immutability, and
# cross-workspace RLS isolation. Reuses the pfe_rls database + USER_A /
# USER_B set up for the RLS block above (BILL_WS_A is resolved below).
# ===========================================================================
echo "=== Bills Phase 1: intake, lifecycle, audit, isolation ==="

BILL_CHK_A="$(printf 'a%.0s' $(seq 1 64))"
# USER_A's personal workspace specifically (they also own the Phase Q
# household) - owner of a personal Space holds every bill.* capability.
BILL_WS_A="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$USER_A' and w.kind = 'personal' and m.status = 'active' limit 1;")"

# The two Storage buckets exist.
BILL_BUCKETS="$(psql -d pfe_rls -t -A -c "select count(*) from storage.buckets where id in ('bill-documents','bill-derivatives') and public = false;")"
if [ "$BILL_BUCKETS" = "2" ]; then
  pass "Bills Phase 1: both private Storage buckets exist (bill-documents, bill-derivatives)"
else
  fail "Bills Phase 1: expected 2 private bill buckets, found $BILL_BUCKETS"
fi

# The lifecycle CHECK rejects an unknown status (service_role insert).
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.bill_documents (workspace_id, status, original_filename, sanitized_filename, storage_key, mime_type, byte_size, checksum_sha256)
  values ('$BILL_WS_A', 'not_a_real_state', 'x.pdf', 'x.pdf', '$BILL_WS_A/z.pdf', 'application/pdf', 10, '$BILL_CHK_A');
" >/dev/null 2>&1; then
  fail "Bills Phase 1: bill_documents accepted an unknown lifecycle status"
else
  pass "Bills Phase 1: bill_documents rejects an unknown lifecycle status"
fi

# create_bill_document as USER_A (owner of their personal workspace, so it
# holds every bill.* capability via the matrix) succeeds and returns ok.
BILL_CREATE="$(as_user "$USER_A" "select (public.create_bill_document(jsonb_build_object(
  'workspace_id', '$BILL_WS_A',
  'original_filename', 'invoice.pdf',
  'sanitized_filename', 'invoice.pdf',
  'storage_key', '$BILL_WS_A/${BILL_CHK_A}.pdf',
  'mime_type', 'application/pdf',
  'byte_size', 2048,
  'page_count', 1,
  'checksum_sha256', '$BILL_CHK_A'
)))->>'ok';")"
BILL_ID="$(as_user "$USER_A" "select id from public.bill_documents where checksum_sha256 = '$BILL_CHK_A';")"
if [ "$BILL_CREATE" = "true" ] && [ -n "$BILL_ID" ]; then
  pass "Bills Phase 1: create_bill_document records the document for a member holding bill.upload"
else
  fail "Bills Phase 1: create_bill_document did not succeed (ok=$BILL_CREATE id=$BILL_ID)"
fi

# It also wrote the immutable original artifact and a processing event.
BILL_ORIG_ARTIFACT="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_document_artifacts where bill_document_id = '$BILL_ID' and kind = 'original';")"
BILL_RECEIVED_EVENT="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_processing_events where bill_document_id = '$BILL_ID' and event_type = 'document_received';")"
BILL_AUDIT_EVENT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$BILL_WS_A' and event_type = 'bill.uploaded' and resource_id = '$BILL_ID';")"
if [ "$BILL_ORIG_ARTIFACT" = "1" ] && [ "$BILL_RECEIVED_EVENT" = "1" ] && [ "$BILL_AUDIT_EVENT" = "1" ]; then
  pass "Bills Phase 1: create_bill_document writes the original artifact + a processing event + a space audit event"
else
  fail "Bills Phase 1: expected original=1 received_event=1 audit=1, got $BILL_ORIG_ARTIFACT / $BILL_RECEIVED_EVENT / $BILL_AUDIT_EVENT"
fi

# A byte-identical re-upload is a surfaced duplicate, not a second row or a raw error.
BILL_DUP="$(as_user "$USER_A" "select (public.create_bill_document(jsonb_build_object(
  'workspace_id', '$BILL_WS_A',
  'original_filename', 'invoice-again.pdf',
  'sanitized_filename', 'invoice-again.pdf',
  'storage_key', '$BILL_WS_A/${BILL_CHK_A}.pdf',
  'mime_type', 'application/pdf',
  'byte_size', 2048,
  'checksum_sha256', '$BILL_CHK_A'
)))->>'error';")"
BILL_ROW_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_documents where checksum_sha256 = '$BILL_CHK_A';")"
if [ "$BILL_DUP" = "duplicate_document" ] && [ "$BILL_ROW_COUNT" = "1" ]; then
  pass "Bills Phase 1: a byte-identical re-upload returns duplicate_document and does not create a second row"
else
  fail "Bills Phase 1: duplicate handling wrong (error=$BILL_DUP rows=$BILL_ROW_COUNT)"
fi

# transition_bill_document: stored -> needs_review is allowed; a same-state
# call no-ops; an invalid hop returns { ok:false } rather than raising.
BILL_T1="$(as_user "$USER_A" "select (public.transition_bill_document('$BILL_ID', 'needs_review'))->>'status';")"
BILL_T2="$(as_user "$USER_A" "select (public.transition_bill_document('$BILL_ID', 'needs_review'))->>'changed';")"
BILL_T3="$(as_user "$USER_A" "select (public.transition_bill_document('$BILL_ID', 'posted'))->>'error';")"
if [ "$BILL_T1" = "needs_review" ] && [ "$BILL_T2" = "false" ] && [ "$BILL_T3" = "invalid_transition" ]; then
  pass "Bills Phase 1: transition_bill_document enforces the lifecycle matrix and no-ops a repeat"
else
  fail "Bills Phase 1: transition matrix wrong (t1=$BILL_T1 t2=$BILL_T2 t3=$BILL_T3)"
fi

# record_bill_event is not callable by an authenticated user directly.
if as_user "$USER_A" "select public.record_bill_event('$BILL_ID', '$BILL_WS_A', 'user', 'x');" >/dev/null 2>$ARTIFACT_DIR/pfe_bill_evt.log; then
  fail "Bills Phase 1: record_bill_event was callable by an authenticated user"
else
  pass "Bills Phase 1: record_bill_event is not authenticated-callable"
fi
rm -f $ARTIFACT_DIR/pfe_bill_evt.log

# The stored original artifact cannot be updated or deleted (service_role).
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.bill_document_artifacts set mime_type = 'image/png' where bill_document_id = '$BILL_ID' and kind = 'original';" >/dev/null 2>&1; then
  fail "Bills Phase 1: a kind=original artifact was updatable"
else
  pass "Bills Phase 1: a kind=original artifact cannot be updated"
fi
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.bill_document_artifacts where bill_document_id = '$BILL_ID' and kind = 'original';" >/dev/null 2>&1; then
  fail "Bills Phase 1: a kind=original artifact was deletable"
else
  pass "Bills Phase 1: a kind=original artifact cannot be deleted"
fi

# Cross-workspace RLS: USER_B cannot see USER_A's bill document.
BILL_B_SEES="$(as_user "$USER_B" "select count(*) from public.bill_documents where id = '$BILL_ID';")"
if [ "$BILL_B_SEES" = "0" ]; then
  pass "Bills Phase 1: a non-member cannot read another workspace's bill document"
else
  fail "Bills Phase 1: RLS isolation breach - USER_B read USER_A's bill document"
fi

# The capability matrix places bill.* where Phase 1 intends.
BILL_CAP1="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'member', 'bill.upload');")"
BILL_CAP2="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'member', 'bill.approve');")"
BILL_CAP3="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'admin', 'bill.approve');")"
if [ "$BILL_CAP1" = "t" ] && [ "$BILL_CAP2" = "f" ] && [ "$BILL_CAP3" = "t" ]; then
  pass "Bills Phase 1: capability matrix - member has bill.upload not bill.approve; admin has bill.approve"
else
  fail "Bills Phase 1: capability matrix wrong (member.upload=$BILL_CAP1 member.approve=$BILL_CAP2 admin.approve=$BILL_CAP3)"
fi

# ===========================================================================
# Bills & Expenses Phase 2 (20261111000000): the three extraction tables,
# record_bill_extraction / system_transition_bill_document being
# service_role-only, a full worker round-trip (queued -> ... -> extracting
# -> record -> needs_review with doc_class + fields + line items),
# is_current supersession, retry_bill_extraction, and cross-workspace RLS.
# Reuses pfe_rls + USER_A / USER_B / BILL_WS_A.
# ===========================================================================
echo "=== Bills Phase 2: classification + extraction ==="

BILL2_CHK="$(printf 'c%.0s' $(seq 1 64))"
BILL2_CHK_FAIL="$(printf 'd%.0s' $(seq 1 64))"

# record_bill_extraction and system_transition_bill_document are not
# authenticated-callable.
if as_user "$USER_A" "select public.record_bill_extraction('{}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_b2_rec.log; then
  fail "Bills Phase 2: record_bill_extraction was callable by an authenticated user"
else
  pass "Bills Phase 2: record_bill_extraction is service_role-only"
fi
rm -f $ARTIFACT_DIR/pfe_b2_rec.log
if as_user "$USER_A" "select public.system_transition_bill_document('00000000-0000-0000-0000-000000000000'::uuid, 'scanning');" >/dev/null 2>$ARTIFACT_DIR/pfe_b2_sys.log; then
  fail "Bills Phase 2: system_transition_bill_document was callable by an authenticated user"
else
  pass "Bills Phase 2: system_transition_bill_document is service_role-only"
fi
rm -f $ARTIFACT_DIR/pfe_b2_sys.log

# Create + queue a document, then drive it through the worker hops as
# service_role, then record a successful extraction.
BILL2_ID="$(as_user "$USER_A" "select (public.create_bill_document(jsonb_build_object(
  'workspace_id', '$BILL_WS_A', 'original_filename', 'inv2.pdf', 'sanitized_filename', 'inv2.pdf',
  'storage_key', '$BILL_WS_A/${BILL2_CHK}.pdf', 'mime_type', 'application/pdf',
  'byte_size', 4096, 'checksum_sha256', '$BILL2_CHK')))->>'id';")"
as_user "$USER_A" "select public.transition_bill_document('$BILL2_ID', 'queued');" >/dev/null
psql -d pfe_rls -t -A -c "set role service_role;
  select public.system_transition_bill_document('$BILL2_ID', 'scanning');
  select public.system_transition_bill_document('$BILL2_ID', 'classifying');
  select public.system_transition_bill_document('$BILL2_ID', 'extracting');" >/dev/null

BILL2_REC="$(psql -d pfe_rls -t -A -c "set role service_role; select (public.record_bill_extraction(jsonb_build_object(
  'bill_document_id', '$BILL2_ID', 'workspace_id', '$BILL_WS_A', 'status', 'succeeded',
  'provider', 'mock', 'model', 'mock', 'doc_class', 'supplier_invoice', 'doc_class_confidence', 0.95,
  'fields', jsonb_build_array(
     jsonb_build_object('field_key','total','value_type','money_minor','raw_value','141,600','normalized_value','141600','currency','RWF','confidence',0.95,'source_page',1),
     jsonb_build_object('field_key','issue_date','value_type','date','raw_value','12/08/2026','normalized_value','2026-08-12','confidence',0.9,'source_page',1)),
  'line_items', jsonb_build_array(
     jsonb_build_object('line_index',0,'description','A4 paper','unit_price_minor',18000,'currency','RWF','line_total_minor',72000,'source_page',1))
)))->>'status';" | tail -1)"

BILL2_STATUS="$(psql -d pfe_rls -t -A -c "select status from public.bill_documents where id = '$BILL2_ID';")"
BILL2_DOCCLASS="$(psql -d pfe_rls -t -A -c "select doc_class from public.bill_documents where id = '$BILL2_ID';")"
BILL2_FIELDS="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_extracted_fields where bill_document_id = '$BILL2_ID';")"
BILL2_LINES="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_line_items where bill_document_id = '$BILL2_ID';")"
BILL2_CURRENT="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_extractions where bill_document_id = '$BILL2_ID' and is_current;")"
if [ "$BILL2_REC" = "validating" ] && [ "$BILL2_STATUS" = "validating" ] && [ "$BILL2_DOCCLASS" = "supplier_invoice" ] \
   && [ "$BILL2_FIELDS" = "2" ] && [ "$BILL2_LINES" = "1" ] && [ "$BILL2_CURRENT" = "1" ]; then
  pass "Bills Phase 2: record_bill_extraction writes the run + fields + lines, stamps doc_class, advances to validating (Phase 3 re-issue)"
else
  fail "Bills Phase 2: extraction round-trip wrong (rec=$BILL2_REC status=$BILL2_STATUS class=$BILL2_DOCCLASS fields=$BILL2_FIELDS lines=$BILL2_LINES current=$BILL2_CURRENT)"
fi

# A second successful run supersedes the first as is_current.
psql -d pfe_rls -t -A -c "set role service_role; select public.record_bill_extraction(jsonb_build_object(
  'bill_document_id', '$BILL2_ID', 'workspace_id', '$BILL_WS_A', 'status', 'succeeded',
  'provider', 'mock', 'model', 'mock', 'doc_class', 'receipt', 'fields', '[]'::jsonb, 'line_items', '[]'::jsonb));" >/dev/null
BILL2_CURRENT2="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_extractions where bill_document_id = '$BILL2_ID' and is_current;")"
BILL2_RUNS="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_extractions where bill_document_id = '$BILL2_ID';")"
if [ "$BILL2_CURRENT2" = "1" ] && [ "$BILL2_RUNS" = "2" ]; then
  pass "Bills Phase 2: a new extraction run supersedes the previous is_current (partial-unique holds)"
else
  fail "Bills Phase 2: is_current supersession wrong (current=$BILL2_CURRENT2 runs=$BILL2_RUNS)"
fi

# A failed extraction moves the document to processing_failed; an
# authorised reviewer re-queues it.
BILL2F_ID="$(as_user "$USER_A" "select (public.create_bill_document(jsonb_build_object(
  'workspace_id', '$BILL_WS_A', 'original_filename', 'bad.pdf', 'sanitized_filename', 'bad.pdf',
  'storage_key', '$BILL_WS_A/${BILL2_CHK_FAIL}.pdf', 'mime_type', 'application/pdf',
  'byte_size', 10, 'checksum_sha256', '$BILL2_CHK_FAIL')))->>'id';")"
as_user "$USER_A" "select public.transition_bill_document('$BILL2F_ID', 'queued');" >/dev/null
psql -d pfe_rls -t -A -c "set role service_role;
  select public.system_transition_bill_document('$BILL2F_ID', 'scanning');
  select public.system_transition_bill_document('$BILL2F_ID', 'classifying');
  select public.system_transition_bill_document('$BILL2F_ID', 'extracting');
  select public.record_bill_extraction(jsonb_build_object('bill_document_id','$BILL2F_ID','workspace_id','$BILL_WS_A','status','failed','error',jsonb_build_object('kind','invalid_response')));" >/dev/null
BILL2F_STATUS="$(psql -d pfe_rls -t -A -c "select status from public.bill_documents where id = '$BILL2F_ID';")"
BILL2F_RETRY="$(as_user "$USER_A" "select (public.retry_bill_extraction('$BILL2F_ID'))->>'status';")"
BILL2F_STATUS2="$(psql -d pfe_rls -t -A -c "select status from public.bill_documents where id = '$BILL2F_ID';")"
if [ "$BILL2F_STATUS" = "processing_failed" ] && [ "$BILL2F_RETRY" = "queued" ] && [ "$BILL2F_STATUS2" = "queued" ]; then
  pass "Bills Phase 2: a failed extraction -> processing_failed; retry_bill_extraction re-queues it"
else
  fail "Bills Phase 2: failure/retry path wrong (failed=$BILL2F_STATUS retry=$BILL2F_RETRY requeued=$BILL2F_STATUS2)"
fi

# Cross-workspace RLS on the extraction tables.
BILL2_B_SEES="$(as_user "$USER_B" "select count(*) from public.bill_extracted_fields where bill_document_id = '$BILL2_ID';")"
if [ "$BILL2_B_SEES" = "0" ]; then
  pass "Bills Phase 2: a non-member cannot read another workspace's extracted fields"
else
  fail "Bills Phase 2: RLS isolation breach on bill_extracted_fields"
fi

# ===========================================================================
# Bills & Expenses Phase 3 (20261112000000): record_bill_validation being
# service_role-only, a full validation run inserting findings + advancing
# validating -> needs_review, is_current supersession, and cross-workspace
# RLS on the two validation tables. Reuses pfe_rls + USER_A / USER_B /
# BILL_WS_A.
# ===========================================================================
echo "=== Bills Phase 3: deterministic validation ==="

BILL3_CHK="$(printf 'e%.0s' $(seq 1 64))"

if as_user "$USER_A" "select public.record_bill_validation('{}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_b3.log; then
  fail "Bills Phase 3: record_bill_validation was callable by an authenticated user"
else
  pass "Bills Phase 3: record_bill_validation is service_role-only"
fi
rm -f $ARTIFACT_DIR/pfe_b3.log

# Drive a fresh document to 'validating' via extraction, then run validation.
BILL3_ID="$(as_user "$USER_A" "select (public.create_bill_document(jsonb_build_object(
  'workspace_id', '$BILL_WS_A', 'original_filename', 'v.pdf', 'sanitized_filename', 'v.pdf',
  'storage_key', '$BILL_WS_A/${BILL3_CHK}.pdf', 'mime_type', 'application/pdf',
  'byte_size', 4096, 'checksum_sha256', '$BILL3_CHK')))->>'id';")"
as_user "$USER_A" "select public.transition_bill_document('$BILL3_ID', 'queued');" >/dev/null
BILL3_EXT="$(psql -d pfe_rls -t -A -c "set role service_role;
  select public.system_transition_bill_document('$BILL3_ID', 'scanning');
  select public.system_transition_bill_document('$BILL3_ID', 'classifying');
  select public.system_transition_bill_document('$BILL3_ID', 'extracting');
  select (public.record_bill_extraction(jsonb_build_object(
    'bill_document_id','$BILL3_ID','workspace_id','$BILL_WS_A','status','succeeded',
    'provider','mock','model','mock','doc_class','supplier_invoice',
    'fields', jsonb_build_array(jsonb_build_object('field_key','total','value_type','money_minor','normalized_value','150000','currency','RWF','source_page',1)),
    'line_items','[]'::jsonb)))->>'status';" | tail -1)"
BILL3_STATUS_MID="$(psql -d pfe_rls -t -A -c "select status from public.bill_documents where id = '$BILL3_ID';")"

BILL3_VAL="$(psql -d pfe_rls -t -A -c "set role service_role; select (public.record_bill_validation(jsonb_build_object(
  'bill_document_id','$BILL3_ID','workspace_id','$BILL_WS_A','status','succeeded',
  'findings', jsonb_build_array(
     jsonb_build_object('rule_id','arithmetic_total_mismatch','severity','blocking','title','Totals do not add up','detail','x','affected_fields',jsonb_build_array('total','subtotal'),'blocks_approval',true),
     jsonb_build_object('rule_id','future_issue_date','severity','warning','title','Future date','detail','y','affected_fields',jsonb_build_array('issue_date'),'blocks_approval',false))
)))->>'blocking';" | tail -1)"
BILL3_STATUS_END="$(psql -d pfe_rls -t -A -c "select status from public.bill_documents where id = '$BILL3_ID';")"
BILL3_FINDINGS="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_validation_findings where bill_document_id = '$BILL3_ID';")"
BILL3_COUNTS="$(psql -d pfe_rls -t -A -c "select blocking_count || '/' || warning_count from public.bill_validations where bill_document_id = '$BILL3_ID' and is_current;")"
if [ "$BILL3_EXT" = "validating" ] && [ "$BILL3_STATUS_MID" = "validating" ] && [ "$BILL3_VAL" = "1" ] \
   && [ "$BILL3_STATUS_END" = "needs_review" ] && [ "$BILL3_FINDINGS" = "2" ] && [ "$BILL3_COUNTS" = "1/1" ]; then
  pass "Bills Phase 3: record_bill_validation inserts findings, tallies severities, advances validating -> needs_review"
else
  fail "Bills Phase 3: validation round-trip wrong (ext=$BILL3_EXT mid=$BILL3_STATUS_MID blk=$BILL3_VAL end=$BILL3_STATUS_END findings=$BILL3_FINDINGS counts=$BILL3_COUNTS)"
fi

# A second run supersedes the previous is_current.
psql -d pfe_rls -t -A -c "set role service_role; select public.record_bill_validation(jsonb_build_object(
  'bill_document_id','$BILL3_ID','workspace_id','$BILL_WS_A','status','succeeded','findings','[]'::jsonb));" >/dev/null
BILL3_CUR="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_validations where bill_document_id = '$BILL3_ID' and is_current;")"
BILL3_RUNS="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_validations where bill_document_id = '$BILL3_ID';")"
if [ "$BILL3_CUR" = "1" ] && [ "$BILL3_RUNS" = "2" ]; then
  pass "Bills Phase 3: a new validation run supersedes the previous is_current"
else
  fail "Bills Phase 3: is_current supersession wrong (current=$BILL3_CUR runs=$BILL3_RUNS)"
fi

BILL3_B_SEES="$(as_user "$USER_B" "select count(*) from public.bill_validation_findings where bill_document_id = '$BILL3_ID';")"
if [ "$BILL3_B_SEES" = "0" ]; then
  pass "Bills Phase 3: a non-member cannot read another workspace's validation findings"
else
  fail "Bills Phase 3: RLS isolation breach on bill_validation_findings"
fi

# ===========================================================================
# Bills & Expenses Phase 4 (20261113000000): get_bill_document_fingerprints
# + record_bill_duplicate_candidates being service_role-only, a two-document
# content-duplicate round-trip, resolve_bill_duplicate_candidate being
# member + bill.review gated, and cross-workspace RLS. Reuses pfe_rls +
# USER_A / USER_B / BILL_WS_A.
# ===========================================================================
echo "=== Bills Phase 4: duplicate detection ==="

BILL4A_CHK="$(printf 'f%.0s' $(seq 1 64))"
BILL4B_CHK="$(printf '9%.0s' $(seq 1 64))"

if as_user "$USER_A" "select public.record_bill_duplicate_candidates('{}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_b4a.log; then
  fail "Bills Phase 4: record_bill_duplicate_candidates was authenticated-callable"
else
  pass "Bills Phase 4: record_bill_duplicate_candidates is service_role-only"
fi
rm -f $ARTIFACT_DIR/pfe_b4a.log
if as_user "$USER_A" "select * from public.get_bill_document_fingerprints('$BILL_WS_A', '00000000-0000-0000-0000-000000000000');" >/dev/null 2>$ARTIFACT_DIR/pfe_b4b.log; then
  fail "Bills Phase 4: get_bill_document_fingerprints was authenticated-callable"
else
  pass "Bills Phase 4: get_bill_document_fingerprints is service_role-only"
fi
rm -f $ARTIFACT_DIR/pfe_b4b.log

# Two documents with the same extracted identity, both driven to 'validating'.
make_bill4_doc() {
  local chk="$1" name="$2"
  local id
  id="$(as_user "$USER_A" "select (public.create_bill_document(jsonb_build_object(
    'workspace_id','$BILL_WS_A','original_filename','$name','sanitized_filename','$name',
    'storage_key','$BILL_WS_A/${chk}.pdf','mime_type','application/pdf',
    'byte_size',4096,'checksum_sha256','$chk')))->>'id';")"
  as_user "$USER_A" "select public.transition_bill_document('$id','queued');" >/dev/null
  psql -d pfe_rls -t -A -c "set role service_role;
    select public.system_transition_bill_document('$id','scanning');
    select public.system_transition_bill_document('$id','classifying');
    select public.system_transition_bill_document('$id','extracting');
    select public.record_bill_extraction(jsonb_build_object(
      'bill_document_id','$id','workspace_id','$BILL_WS_A','status','succeeded',
      'provider','mock','model','mock','doc_class','supplier_invoice',
      'fields', jsonb_build_array(
        jsonb_build_object('field_key','supplier_name','value_type','string','normalized_value','Kigali Office Supplies Ltd','source_page',1),
        jsonb_build_object('field_key','invoice_number','value_type','string','normalized_value','INV-2026-0442','source_page',1),
        jsonb_build_object('field_key','issue_date','value_type','date','normalized_value','2026-08-12','source_page',1),
        jsonb_build_object('field_key','currency','value_type','string','normalized_value','RWF','source_page',1),
        jsonb_build_object('field_key','total','value_type','money_minor','normalized_value','141600','currency','RWF','source_page',1)),
      'line_items','[]'::jsonb));" >/dev/null
  echo "$id"
}
BILL4A_ID="$(make_bill4_doc "$BILL4A_CHK" a4.pdf)"
BILL4B_ID="$(make_bill4_doc "$BILL4B_CHK" b4.pdf)"

# get_bill_document_fingerprints for B returns A (and not B itself).
BILL4_FP="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.get_bill_document_fingerprints('$BILL_WS_A', '$BILL4B_ID') where bill_document_id = '$BILL4A_ID';" | tail -1)"
BILL4_FP_SELF="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.get_bill_document_fingerprints('$BILL_WS_A', '$BILL4B_ID') where bill_document_id = '$BILL4B_ID';" | tail -1)"
if [ "$BILL4_FP" = "1" ] && [ "$BILL4_FP_SELF" = "0" ]; then
  pass "Bills Phase 4: get_bill_document_fingerprints returns the workspace's other current-extraction documents, excluding the subject"
else
  fail "Bills Phase 4: fingerprint set wrong (sawA=$BILL4_FP sawSelf=$BILL4_FP_SELF)"
fi

# Record a candidate for B pointing at A.
BILL4_REC="$(psql -d pfe_rls -t -A -c "set role service_role; select (public.record_bill_duplicate_candidates(jsonb_build_object(
  'bill_document_id','$BILL4B_ID','workspace_id','$BILL_WS_A',
  'candidates', jsonb_build_array(jsonb_build_object(
    'candidate_document_id','$BILL4A_ID','relation','probable','score',0.96,
    'signals', jsonb_build_array('document_number','supplier_name','total'))))))->>'candidates';" | tail -1)"
BILL4_ROWS="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_duplicate_candidates where bill_document_id = '$BILL4B_ID' and is_current;")"
BILL4_EVENT="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_processing_events where bill_document_id = '$BILL4B_ID' and event_type = 'duplicate_detected';")"
if [ "$BILL4_REC" = "1" ] && [ "$BILL4_ROWS" = "1" ] && [ "$BILL4_EVENT" = "1" ]; then
  pass "Bills Phase 4: record_bill_duplicate_candidates writes the candidate + a duplicate_detected event"
else
  fail "Bills Phase 4: candidate write wrong (rec=$BILL4_REC rows=$BILL4_ROWS event=$BILL4_EVENT)"
fi

BILL4_CID="$(psql -d pfe_rls -t -A -c "select id from public.bill_duplicate_candidates where bill_document_id = '$BILL4B_ID' and is_current limit 1;")"

# A non-member cannot resolve it.
if as_user "$USER_B" "select public.resolve_bill_duplicate_candidate('$BILL4_CID', 'dismissed');" >/dev/null 2>$ARTIFACT_DIR/pfe_b4c.log; then
  fail "Bills Phase 4: a non-member resolved a duplicate candidate"
else
  pass "Bills Phase 4: resolve_bill_duplicate_candidate refuses a non-member"
fi
rm -f $ARTIFACT_DIR/pfe_b4c.log

# The owner (bill.review via personal-owner) resolves it; audit recorded.
BILL4_RES="$(as_user "$USER_A" "select (public.resolve_bill_duplicate_candidate('$BILL4_CID', 'dismissed'))->>'resolution';")"
BILL4_RES_ROW="$(psql -d pfe_rls -t -A -c "select resolution from public.bill_duplicate_candidates where id = '$BILL4_CID';")"
BILL4_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$BILL_WS_A' and event_type = 'bill.duplicate_resolved';")"
if [ "$BILL4_RES" = "dismissed" ] && [ "$BILL4_RES_ROW" = "dismissed" ] && [ "$BILL4_AUDIT" -ge "1" ]; then
  pass "Bills Phase 4: a bill.review holder resolves a candidate and it writes a space audit event"
else
  fail "Bills Phase 4: resolve wrong (res=$BILL4_RES row=$BILL4_RES_ROW audit=$BILL4_AUDIT)"
fi

# Cross-workspace RLS.
BILL4_B_SEES="$(as_user "$USER_B" "select count(*) from public.bill_duplicate_candidates where bill_document_id = '$BILL4B_ID';")"
if [ "$BILL4_B_SEES" = "0" ]; then
  pass "Bills Phase 4: a non-member cannot read another workspace's duplicate candidates"
else
  fail "Bills Phase 4: RLS isolation breach on bill_duplicate_candidates"
fi

# ===========================================================================
# Bills & Expenses Phase 5 (20261114000000): create_supplier being
# bill.manage-gated + its TIN guard, search_suppliers ranking + member
# gate, link_bill_supplier being bill.review-gated,
# record_bill_supplier_candidates being service_role-only, and
# cross-workspace RLS. Reuses pfe_rls + USER_A / USER_B / BILL_WS_A /
# BILL4A_ID.
# ===========================================================================
echo "=== Bills Phase 5: supplier resolution ==="

if as_user "$USER_A" "select public.record_bill_supplier_candidates('{}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_b5.log; then
  fail "Bills Phase 5: record_bill_supplier_candidates was authenticated-callable"
else
  pass "Bills Phase 5: record_bill_supplier_candidates is service_role-only"
fi
rm -f $ARTIFACT_DIR/pfe_b5.log

# create_supplier (USER_A is a personal-workspace owner -> holds bill.manage).
BILL5_SUP="$(as_user "$USER_A" "select (public.create_supplier(jsonb_build_object(
  'workspace_id','$BILL_WS_A','display_name','Kigali Office Supplies Ltd',
  'name_key','kigali office supplies','tax_id','TIN123','email','ops@kos.example')))->>'id';")"
if [ -n "$BILL5_SUP" ] && [ "$BILL5_SUP" != "" ]; then
  pass "Bills Phase 5: create_supplier creates a supplier for a bill.manage holder"
else
  fail "Bills Phase 5: create_supplier returned no id ($BILL5_SUP)"
fi

# A second create with the same TIN is refused (returns existing id).
BILL5_DUP="$(as_user "$USER_A" "select (public.create_supplier(jsonb_build_object(
  'workspace_id','$BILL_WS_A','display_name','KOS again','name_key','kos again','tax_id','tin123')))->>'error';")"
BILL5_SUP_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.suppliers where workspace_id = '$BILL_WS_A' and lower(tax_id) = 'tin123';")"
if [ "$BILL5_DUP" = "tax_id_exists" ] && [ "$BILL5_SUP_COUNT" = "1" ]; then
  pass "Bills Phase 5: create_supplier refuses a duplicate TIN and never merges"
else
  fail "Bills Phase 5: TIN guard wrong (err=$BILL5_DUP count=$BILL5_SUP_COUNT)"
fi

# search_suppliers ranking.
BILL5_S_NAME="$(psql -d pfe_rls -t -A \
  -c "set role authenticated" \
  -c "select set_config('request.jwt.claim.sub','$USER_A',false)" \
  -c "select score from public.search_suppliers('$BILL_WS_A', 'kigali office supplies', null, 10) limit 1" | tail -1)"
BILL5_S_TIN="$(psql -d pfe_rls -t -A \
  -c "set role authenticated" \
  -c "select set_config('request.jwt.claim.sub','$USER_A',false)" \
  -c "select score from public.search_suppliers('$BILL_WS_A', null, 'TIN123', 10) limit 1" | tail -1)"
if awk "BEGIN{exit !($BILL5_S_NAME >= 0.89 && $BILL5_S_NAME <= 1)}" \
   && awk "BEGIN{exit !($BILL5_S_TIN >= 0.98 && $BILL5_S_TIN <= 1)}"; then
  pass "Bills Phase 5: search_suppliers ranks an exact name_key ~0.9 and an exact TIN ~0.99"
else
  fail "Bills Phase 5: search_suppliers ranking wrong (name=$BILL5_S_NAME tin=$BILL5_S_TIN)"
fi

# search_suppliers refuses a non-member.
if as_user "$USER_B" "select * from public.search_suppliers('$BILL_WS_A', 'kigali', null, 5);" >/dev/null 2>$ARTIFACT_DIR/pfe_b5b.log; then
  fail "Bills Phase 5: search_suppliers ran for a non-member"
else
  pass "Bills Phase 5: search_suppliers refuses a non-member"
fi
rm -f $ARTIFACT_DIR/pfe_b5b.log

# link_bill_supplier: bill.review holder links; non-member refused.
if as_user "$USER_B" "select public.link_bill_supplier('$BILL4A_ID', '$BILL5_SUP');" >/dev/null 2>$ARTIFACT_DIR/pfe_b5c.log; then
  fail "Bills Phase 5: a non-member linked a supplier"
else
  pass "Bills Phase 5: link_bill_supplier refuses a non-member"
fi
rm -f $ARTIFACT_DIR/pfe_b5c.log
BILL5_LINK="$(as_user "$USER_A" "select (public.link_bill_supplier('$BILL4A_ID', '$BILL5_SUP'))->>'ok';")"
BILL5_LINKED="$(psql -d pfe_rls -t -A -c "select supplier_id from public.bill_documents where id = '$BILL4A_ID';")"
BILL5_LINK_EVT="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_processing_events where bill_document_id = '$BILL4A_ID' and event_type = 'supplier_linked';")"
if [ "$BILL5_LINK" = "true" ] && [ "$BILL5_LINKED" = "$BILL5_SUP" ] && [ "$BILL5_LINK_EVT" = "1" ]; then
  pass "Bills Phase 5: link_bill_supplier sets bill_documents.supplier_id and journals it"
else
  fail "Bills Phase 5: link wrong (ok=$BILL5_LINK linked=$BILL5_LINKED evt=$BILL5_LINK_EVT)"
fi

# record_bill_supplier_candidates (service_role) for BILL4B_ID.
BILL5_REC="$(psql -d pfe_rls -t -A -c "set role service_role; select (public.record_bill_supplier_candidates(jsonb_build_object(
  'bill_document_id','$BILL4B_ID','workspace_id','$BILL_WS_A',
  'candidates', jsonb_build_array(jsonb_build_object('supplier_id','$BILL5_SUP','score',0.9,'match_reasons',jsonb_build_array('name_exact'))))))->>'candidates';" | tail -1)"
BILL5_CAND="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_supplier_candidates where bill_document_id = '$BILL4B_ID' and is_current;")"
if [ "$BILL5_REC" = "1" ] && [ "$BILL5_CAND" = "1" ]; then
  pass "Bills Phase 5: record_bill_supplier_candidates writes the candidate set"
else
  fail "Bills Phase 5: candidate write wrong (rec=$BILL5_REC cand=$BILL5_CAND)"
fi

# Cross-workspace RLS.
BILL5_B_SEES="$(as_user "$USER_B" "select count(*) from public.suppliers where workspace_id = '$BILL_WS_A';")"
if [ "$BILL5_B_SEES" = "0" ]; then
  pass "Bills Phase 5: a non-member cannot read another workspace's suppliers"
else
  fail "Bills Phase 5: RLS isolation breach on suppliers"
fi

# ===========================================================================
# Bills & Expenses Phase 6 (20261115000000): approve_bill guards
# (blocking finding / unresolved duplicate / self-approval in a
# multi-member workspace), idempotent post_bill (repeat with the same key
# is a no-op; a different key after posting is rejected), link -> matched
# vs no-link -> posted, service_role-only match generation, and
# cross-workspace RLS. Reuses pfe_rls + USER_A / USER_B / BILL_WS_A and
# the Phase Q/R household Q_HH (USER_A owner + USER_R admin).
# ===========================================================================
echo "=== Bills Phase 6: transaction matching & posting ==="

# A workspace transaction to link (manual source, so no momo_messages row).
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role;
  insert into public.accounts (id, workspace_id, name, provider, currency)
  values ('00000000-0000-0000-0000-00000000b601', '$BILL_WS_A', 'Cash', 'other', 'RWF');
  insert into public.transactions
    (id, account_id, workspace_id, source, transaction_type, direction, status,
     amount_rwf, fee_rwf, occurred_at, parser_version, currency, counterparty_name)
  values ('00000000-0000-0000-0000-00000000b6c1', '00000000-0000-0000-0000-00000000b601',
     '$BILL_WS_A', 'manual', 'merchant_payment', 'out', 'success', 141600, 0,
     '2026-08-13T09:00:00Z', 'test', 'RWF', 'Kigali Office Supplies Ltd');" >/dev/null
BILL6_TXN="00000000-0000-0000-0000-00000000b6c1"

# Helper: create a document + full extraction + a validation run, leaving
# it at needs_review. $1 = checksum, $2 = workspace, $3 = optional
# blocking-finding flag, $4 = actor user id for create.
make_review_doc() {
  local chk="$1" ws="$2" blocking="${3:-}" actor="${4:-$USER_A}"
  local id
  id="$(as_user "$actor" "select (public.create_bill_document(jsonb_build_object(
    'workspace_id','$ws','original_filename','x.pdf','sanitized_filename','x.pdf',
    'storage_key','$ws/${chk}.pdf','mime_type','application/pdf',
    'byte_size',4096,'checksum_sha256','$chk')))->>'id';")"
  as_user "$actor" "select public.transition_bill_document('$id','queued');" >/dev/null
  psql -d pfe_rls -t -A -c "set role service_role;
    select public.system_transition_bill_document('$id','scanning');
    select public.system_transition_bill_document('$id','classifying');
    select public.system_transition_bill_document('$id','extracting');
    select public.record_bill_extraction(jsonb_build_object(
      'bill_document_id','$id','workspace_id','$ws','status','succeeded',
      'provider','mock','model','mock','doc_class','supplier_invoice',
      'fields', jsonb_build_array(
        jsonb_build_object('field_key','supplier_name','value_type','string','normalized_value','Kigali Office Supplies Ltd','source_page',1),
        jsonb_build_object('field_key','invoice_number','value_type','string','normalized_value','INV-2026-0442','source_page',1),
        jsonb_build_object('field_key','issue_date','value_type','date','normalized_value','2026-08-12','source_page',1),
        jsonb_build_object('field_key','currency','value_type','string','normalized_value','RWF','source_page',1),
        jsonb_build_object('field_key','total','value_type','money_minor','normalized_value','141600','currency','RWF','source_page',1)),
      'line_items','[]'::jsonb));" >/dev/null
  if [ "$blocking" = "blocking" ]; then
    psql -d pfe_rls -t -A -c "set role service_role; select public.record_bill_validation(jsonb_build_object(
      'bill_document_id','$id','workspace_id','$ws','status','succeeded',
      'findings', jsonb_build_array(jsonb_build_object('rule_id','arithmetic_total_mismatch','severity','blocking','title','x','detail','y','affected_fields','[]'::jsonb,'blocks_approval',true))));" >/dev/null
  else
    psql -d pfe_rls -t -A -c "set role service_role; select public.record_bill_validation(jsonb_build_object(
      'bill_document_id','$id','workspace_id','$ws','status','succeeded','findings','[]'::jsonb));" >/dev/null
  fi
  echo "$id"
}

# record_bill_transaction_match_candidates is service_role-only.
if as_user "$USER_A" "select public.record_bill_transaction_match_candidates('{}'::jsonb);" >/dev/null 2>$ARTIFACT_DIR/pfe_b6.log; then
  fail "Bills Phase 6: record_bill_transaction_match_candidates was authenticated-callable"
else
  pass "Bills Phase 6: record_bill_transaction_match_candidates is service_role-only"
fi
rm -f $ARTIFACT_DIR/pfe_b6.log

# --- happy path in BILL_WS_A --------------------------------------
# BILL_WS_A (USER_A's personal workspace) also has USER_C as a seeded
# member from the RLS block. Grant USER_C bill.upload/review so they can
# submit a document, then USER_A (owner, not the submitter) approves it -
# exercising the normal separation-of-duties path.
as_user "$USER_A" "select public.grant_space_capability('$BILL_WS_A', '$USER_C', 'bill.upload');" >/dev/null
as_user "$USER_A" "select public.grant_space_capability('$BILL_WS_A', '$USER_C', 'bill.review');" >/dev/null
BILL6_DOC="$(make_review_doc "$(printf 'ab%.0s' $(seq 1 32))" "$BILL_WS_A" "" "$USER_C")"
BILL6_APP="$(as_user "$USER_A" "select (public.approve_bill(jsonb_build_object('bill_document_id','$BILL6_DOC')))->>'bill_id';")"
BILL6_DOC_ST="$(psql -d pfe_rls -t -A -c "select status from public.bill_documents where id = '$BILL6_DOC';")"
BILL6_APP2="$(as_user "$USER_A" "select (public.approve_bill(jsonb_build_object('bill_document_id','$BILL6_DOC')))->>'bill_id';")"
if [ -n "$BILL6_APP" ] && [ "$BILL6_DOC_ST" = "approved" ] && [ "$BILL6_APP2" = "$BILL6_APP" ]; then
  pass "Bills Phase 6: approve_bill creates the bills row, moves the document to approved, and is idempotent"
else
  fail "Bills Phase 6: approve wrong (bill=$BILL6_APP st=$BILL6_DOC_ST idem=$BILL6_APP2)"
fi

# search set finds the transaction.
BILL6_SET="$(psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.get_bill_transaction_search_set('$BILL6_DOC') where transaction_id = '$BILL6_TXN';" | tail -1)"
if [ "$BILL6_SET" = "1" ]; then
  pass "Bills Phase 6: get_bill_transaction_search_set finds an outgoing transaction near the issue date"
else
  fail "Bills Phase 6: search set missed the transaction ($BILL6_SET)"
fi

# post with a link -> matched; repeat with the same key -> no-op.
BILL6_POST="$(as_user "$USER_A" "select (public.post_bill(jsonb_build_object(
  'bill_document_id','$BILL6_DOC','idempotency_key','k1',
  'transaction_ids', jsonb_build_array('$BILL6_TXN'))))->>'status';")"
BILL6_LINKS="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_transaction_links l join public.bills b on b.id = l.bill_id where b.bill_document_id = '$BILL6_DOC';")"
BILL6_POST_AGAIN="$(as_user "$USER_A" "select (public.post_bill(jsonb_build_object(
  'bill_document_id','$BILL6_DOC','idempotency_key','k1',
  'transaction_ids', jsonb_build_array('$BILL6_TXN'))))->>'already';")"
BILL6_LINKS2="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_transaction_links l join public.bills b on b.id = l.bill_id where b.bill_document_id = '$BILL6_DOC';")"
BILL6_DIFFKEY="$(as_user "$USER_A" "select (public.post_bill(jsonb_build_object('bill_document_id','$BILL6_DOC','idempotency_key','k2')))->>'error';")"
BILL6_DOC_ST2="$(psql -d pfe_rls -t -A -c "select status from public.bill_documents where id = '$BILL6_DOC';")"
if [ "$BILL6_POST" = "matched" ] && [ "$BILL6_LINKS" = "1" ] && [ "$BILL6_POST_AGAIN" = "true" ] \
   && [ "$BILL6_LINKS2" = "1" ] && [ "$BILL6_DIFFKEY" = "already_posted" ] && [ "$BILL6_DOC_ST2" = "matched" ]; then
  pass "Bills Phase 6: post_bill links the transaction (-> matched), is idempotent on its key, and rejects a different key after posting"
else
  fail "Bills Phase 6: post wrong (post=$BILL6_POST links=$BILL6_LINKS again=$BILL6_POST_AGAIN links2=$BILL6_LINKS2 diff=$BILL6_DIFFKEY st=$BILL6_DOC_ST2)"
fi

# post with no link -> posted (unpaid obligation).
BILL6_DOC_U="$(make_review_doc "$(printf 'ba%.0s' $(seq 1 32))" "$BILL_WS_A" "" "$USER_C")"
as_user "$USER_A" "select public.approve_bill(jsonb_build_object('bill_document_id','$BILL6_DOC_U'));" >/dev/null
BILL6_POST_U="$(as_user "$USER_A" "select (public.post_bill(jsonb_build_object('bill_document_id','$BILL6_DOC_U','idempotency_key','ku')))->>'status';")"
BILL6_PAID_U="$(psql -d pfe_rls -t -A -c "select paid_state from public.bills where bill_document_id = '$BILL6_DOC_U';")"
if [ "$BILL6_POST_U" = "posted" ] && [ "$BILL6_PAID_U" = "unpaid" ]; then
  pass "Bills Phase 6: post_bill with no transactions posts an unpaid obligation (-> posted)"
else
  fail "Bills Phase 6: unpaid post wrong (status=$BILL6_POST_U paid=$BILL6_PAID_U)"
fi

# --- approve_bill guards -----------------------------------------
BILL6_DOC_BLK="$(make_review_doc "$(printf 'bc%.0s' $(seq 1 32))" "$BILL_WS_A" blocking)"
BILL6_BLK="$(as_user "$USER_A" "select (public.approve_bill(jsonb_build_object('bill_document_id','$BILL6_DOC_BLK')))->>'error';")"
if [ "$BILL6_BLK" = "blocking_findings" ]; then
  pass "Bills Phase 6: approve_bill refuses a document with a blocking validation finding"
else
  fail "Bills Phase 6: blocking-finding guard wrong ($BILL6_BLK)"
fi

BILL6_DOC_DUP="$(make_review_doc "$(printf 'bd%.0s' $(seq 1 32))" "$BILL_WS_A")"
psql -d pfe_rls -t -A -c "set role service_role; select public.record_bill_duplicate_candidates(jsonb_build_object(
  'bill_document_id','$BILL6_DOC_DUP','workspace_id','$BILL_WS_A',
  'candidates', jsonb_build_array(jsonb_build_object('candidate_document_id','$BILL6_DOC','relation','probable','score',0.9,'signals','[]'::jsonb))));" >/dev/null
BILL6_DUP="$(as_user "$USER_A" "select (public.approve_bill(jsonb_build_object('bill_document_id','$BILL6_DOC_DUP')))->>'error';")"
if [ "$BILL6_DUP" = "unresolved_duplicate" ]; then
  pass "Bills Phase 6: approve_bill refuses a document with an unresolved probable duplicate"
else
  fail "Bills Phase 6: unresolved-duplicate guard wrong ($BILL6_DUP)"
fi

# self-approval in a multi-member workspace (Q_HH: USER_A owner + USER_R admin).
BILL6_HH_DOC="$(make_review_doc "$(printf 'be%.0s' $(seq 1 32))" "$Q_HH" "" "$USER_A")"
BILL6_SELF="$(as_user "$USER_A" "select (public.approve_bill(jsonb_build_object('bill_document_id','$BILL6_HH_DOC')))->>'error';")"
BILL6_OTHER="$(as_user "$USER_R" "select (public.approve_bill(jsonb_build_object('bill_document_id','$BILL6_HH_DOC')))->>'bill_id';")"
if [ "$BILL6_SELF" = "self_approval_forbidden" ] && [ -n "$BILL6_OTHER" ]; then
  pass "Bills Phase 6: approve_bill blocks self-approval in a multi-member workspace but allows another approver"
else
  fail "Bills Phase 6: self-approval guard wrong (self=$BILL6_SELF other=$BILL6_OTHER)"
fi

# capability + RLS.
if as_user "$USER_B" "select public.approve_bill(jsonb_build_object('bill_document_id','$BILL6_DOC_U'));" >/dev/null 2>$ARTIFACT_DIR/pfe_b6b.log; then
  fail "Bills Phase 6: a non-member approved a bill"
else
  pass "Bills Phase 6: approve_bill refuses a non-member"
fi
rm -f $ARTIFACT_DIR/pfe_b6b.log
BILL6_B_SEES="$(as_user "$USER_B" "select count(*) from public.bills where workspace_id = '$BILL_WS_A';")"
if [ "$BILL6_B_SEES" = "0" ]; then
  pass "Bills Phase 6: a non-member cannot read another workspace's bills"
else
  fail "Bills Phase 6: RLS isolation breach on bills"
fi

# ===========================================================================
# Bills & Expenses Phase 7 (20261116000000): correct_bill_field provenance
# + review_revision bump, the stale_validation approve guard and its
# clearance by a fresh validation run, add_bill_comment being
# bill.review-gated, and cross-workspace RLS on bill_comments. Reuses
# pfe_rls + USER_A / USER_B / USER_C / BILL_WS_A (USER_C was granted
# bill.upload/review in the Phase 6 block).
# ===========================================================================
echo "=== Bills Phase 7: review workspace ==="

BILL7_DOC="$(make_review_doc "$(printf 'ca%.0s' $(seq 1 32))" "$BILL_WS_A" "" "$USER_C")"

# correct_bill_field is bill.review-gated.
if as_user "$USER_B" "select public.correct_bill_field('$BILL7_DOC', 'total', '999');" >/dev/null 2>$ARTIFACT_DIR/pfe_b7.log; then
  fail "Bills Phase 7: a non-member corrected a field"
else
  pass "Bills Phase 7: correct_bill_field refuses a non-member"
fi
rm -f $ARTIFACT_DIR/pfe_b7.log

# A correction preserves raw/normalized, writes user_corrected_value, and
# bumps review_revision.
as_user "$USER_C" "select public.correct_bill_field('$BILL7_DOC', 'total', '150000');" >/dev/null
BILL7_FIELD="$(psql -d pfe_rls -t -A -c "select user_corrected_value || '|' || coalesce(normalized_value,'') || '|' || (corrected_by is not null)
  from public.bill_extracted_fields f join public.bill_extractions e on e.id = f.extraction_id
  where e.bill_document_id = '$BILL7_DOC' and e.is_current and f.field_key = 'total';")"
BILL7_REV="$(psql -d pfe_rls -t -A -c "select review_revision from public.bill_documents where id = '$BILL7_DOC';")"
BILL7_EVT="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_processing_events where bill_document_id = '$BILL7_DOC' and event_type = 'field_corrected';")"
if [ "$BILL7_FIELD" = "150000|141600|true" ] && [ "$BILL7_REV" = "1" ] && [ "$BILL7_EVT" = "1" ]; then
  pass "Bills Phase 7: correct_bill_field writes user_corrected_value (raw/normalized preserved), bumps review_revision, journals it"
else
  fail "Bills Phase 7: correction wrong (field=$BILL7_FIELD rev=$BILL7_REV evt=$BILL7_EVT)"
fi

# approve_bill now refuses because the current validation predates the
# correction; a fresh validation clears it.
BILL7_STALE="$(as_user "$USER_A" "select (public.approve_bill(jsonb_build_object('bill_document_id','$BILL7_DOC')))->>'error';")"
psql -d pfe_rls -t -A -c "set role service_role; select public.record_bill_validation(jsonb_build_object(
  'bill_document_id','$BILL7_DOC','workspace_id','$BILL_WS_A','status','succeeded','findings','[]'::jsonb));" >/dev/null
BILL7_OK="$(as_user "$USER_A" "select (public.approve_bill(jsonb_build_object('bill_document_id','$BILL7_DOC')))->>'bill_id';")"
BILL7_TOTAL="$(psql -d pfe_rls -t -A -c "select total_minor from public.bills where bill_document_id = '$BILL7_DOC';")"
if [ "$BILL7_STALE" = "stale_validation" ] && [ -n "$BILL7_OK" ] && [ "$BILL7_TOTAL" = "150000" ]; then
  pass "Bills Phase 7: approve_bill refuses a validation older than the last correction, then succeeds after a re-check (and uses the corrected total)"
else
  fail "Bills Phase 7: stale-validation guard wrong (stale=$BILL7_STALE ok=$BILL7_OK total=$BILL7_TOTAL)"
fi

# add_bill_comment.
BILL7_C_DOC="$(make_review_doc "$(printf 'cb%.0s' $(seq 1 32))" "$BILL_WS_A" "" "$USER_C")"
BILL7_COMMENT="$(as_user "$USER_C" "select (public.add_bill_comment('$BILL7_C_DOC', 'Please check the tax line.'))->>'ok';")"
BILL7_C_ROWS="$(psql -d pfe_rls -t -A -c "select count(*) from public.bill_comments where bill_document_id = '$BILL7_C_DOC';")"
if [ "$BILL7_COMMENT" = "true" ] && [ "$BILL7_C_ROWS" = "1" ]; then
  pass "Bills Phase 7: add_bill_comment records an internal note for a bill.review holder"
else
  fail "Bills Phase 7: comment wrong (ok=$BILL7_COMMENT rows=$BILL7_C_ROWS)"
fi
if as_user "$USER_B" "select public.add_bill_comment('$BILL7_C_DOC', 'x');" >/dev/null 2>$ARTIFACT_DIR/pfe_b7c.log; then
  fail "Bills Phase 7: a non-member added a comment"
else
  pass "Bills Phase 7: add_bill_comment refuses a non-member"
fi
rm -f $ARTIFACT_DIR/pfe_b7c.log

BILL7_B_SEES="$(as_user "$USER_B" "select count(*) from public.bill_comments where bill_document_id = '$BILL7_C_DOC';")"
if [ "$BILL7_B_SEES" = "0" ]; then
  pass "Bills Phase 7: a non-member cannot read another workspace's comments"
else
  fail "Bills Phase 7: RLS isolation breach on bill_comments"
fi

# ===========================================================================
# Integrations Phase 4 (20261121000000): developer API keys.
# integration.developer_manage capability + api_keys (RLS on integration.view)
# + api_request_log (service-role only). Reuses the INT_HH household fixtures.
# ===========================================================================
echo "=== Integrations P4: developer API keys ==="

P4_DEV_MATRIX="$(psql -d pfe_rls -t -A -c "
  with cells(kind, role) as (values
    ('household','owner'), ('household','admin'),
    ('household','member'), ('household','viewer'),
    ('personal','owner'), ('personal','member')
  ),
  expected as (
    select c.kind, c.role,
      case
        when c.kind = 'personal' then c.role = 'owner'
        when c.role in ('owner', 'admin') then true
        else false
      end as allowed
    from cells c
  )
  select count(*) from expected
  where public.space_role_has_capability(kind, role, 'integration.developer_manage')
    is distinct from allowed;")"
P4_DEV_UNKNOWN="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'owner', 'integration.dev_bogus');")"
P4_BILL_KEPT="$(psql -d pfe_rls -t -A -c "select public.space_role_has_capability('household', 'member', 'bill.upload');")"
if [ "$P4_DEV_MATRIX" = "0" ] && [ "$P4_DEV_UNKNOWN" = "f" ] && [ "$P4_BILL_KEPT" = "t" ]; then
  pass "Integrations P4: integration.developer_manage is owner/admin-only, unknown fails closed, bill.* still present"
else
  fail "Integrations P4: developer capability matrix wrong (cells=$P4_DEV_MATRIX unknown=$P4_DEV_UNKNOWN bill=$P4_BILL_KEPT)"
fi

P4_KEY="$(psql -d pfe_rls -t -A -c "insert into public.api_keys (workspace_id, created_by, name, key_prefix, key_hash, scopes) values ('$INT_HH', '$USER_A', 'CI key', 'olk_ci01', 'ci-hash-$(date +%s%N)', array['transactions:read','accounts:read']) returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
P4_KEY_MEMBER="$(as_user "$INT_MEMBER_USER" "select count(*) from public.api_keys where id = '$P4_KEY';")"
P4_KEY_VIEWER="$(as_user "$INT_VIEWER_USER" "select count(*) from public.api_keys where id = '$P4_KEY';")"
P4_KEY_OUTSIDER="$(as_user "$USER_B" "select count(*) from public.api_keys where id = '$P4_KEY';")"
if [ "$P4_KEY_MEMBER" = "1" ] && [ "$P4_KEY_VIEWER" = "0" ] && [ "$P4_KEY_OUTSIDER" = "0" ]; then
  pass "Integrations P4: api_keys is readable by a member with integration.view, hidden from a Space viewer and another tenant"
else
  fail "Integrations P4: api_keys RLS wrong (member=$P4_KEY_MEMBER viewer=$P4_KEY_VIEWER outsider=$P4_KEY_OUTSIDER)"
fi

if as_user "$INT_MEMBER_USER" "insert into public.api_keys (workspace_id, created_by, name, key_prefix, key_hash) values ('$INT_HH', '$INT_MEMBER_USER', 'x', 'olk_x', 'x-hash');" >/dev/null 2>$ARTIFACT_DIR/pfe_p4_key.log; then
  fail "Integrations P4: an authenticated user wrote to api_keys"
else
  pass "Integrations P4: api_keys INSERT is denied to authenticated (service-role only)"
fi
rm -f $ARTIFACT_DIR/pfe_p4_key.log

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.api_keys (workspace_id, name, key_prefix, key_hash, scopes) values ('$INT_HH', 'bad scope', 'olk_bs', 'bs-hash', array['transactions:write']);" >/dev/null 2>$ARTIFACT_DIR/pfe_p4_scope.log; then
  fail "Integrations P4: api_keys accepted an unknown scope"
else
  pass "Integrations P4: api_keys rejects a scope outside the known read-only set"
fi
rm -f $ARTIFACT_DIR/pfe_p4_scope.log

P4_LOG_GRANTS="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.role_table_grants where table_schema='public' and table_name in ('api_request_log','api_rate_buckets') and grantee in ('anon','authenticated');")"
if [ "$P4_LOG_GRANTS" = "0" ]; then
  pass "Integrations P4: api_request_log + api_rate_buckets have zero anon/authenticated grants (service-role only)"
else
  fail "Integrations P4: api log/rate tables expose $P4_LOG_GRANTS anon/authenticated grant(s)"
fi

# 20261122000000: api_rate_take fixed-window limiter.
P4_RATE1="$(psql -d pfe_rls -t -A -c "select (public.api_rate_take('$P4_KEY', 2, 60)->>'allowed');")"
P4_RATE2="$(psql -d pfe_rls -t -A -c "select (public.api_rate_take('$P4_KEY', 2, 60)->>'allowed');")"
P4_RATE3="$(psql -d pfe_rls -t -A -c "select (public.api_rate_take('$P4_KEY', 2, 60)->>'allowed') || '|' || (public.api_rate_take('$P4_KEY', 2, 60)->>'remaining');")"
P4_RATE_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('service_role','public.api_rate_take(uuid,integer,integer)','execute') || '|' || has_function_privilege('authenticated','public.api_rate_take(uuid,integer,integer)','execute');")"
if [ "$P4_RATE1" = "true" ] && [ "$P4_RATE2" = "true" ] && [ "$P4_RATE3" = "false|0" ] && { [ "$P4_RATE_ACL" = "true|false" ] || [ "$P4_RATE_ACL" = "t|f" ]; }; then
  pass "Integrations P4: api_rate_take allows up to the limit then denies, and is service-role-only"
else
  fail "Integrations P4: api_rate_take wrong (r1=$P4_RATE1 r2=$P4_RATE2 r3=$P4_RATE3 acl=$P4_RATE_ACL)"
fi

# 20261123000000: webhook subscriptions + deliveries.
P4_WH_SECRET_GRANTS="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.role_table_grants where table_schema='public' and table_name in ('webhook_subscription_secrets','webhook_deliveries') and grantee in ('anon','authenticated');")"
if [ "$P4_WH_SECRET_GRANTS" = "0" ]; then
  pass "Integrations P4: webhook_subscription_secrets + webhook_deliveries have zero anon/authenticated grants"
else
  fail "Integrations P4: webhook secret/delivery tables expose $P4_WH_SECRET_GRANTS anon/authenticated grant(s)"
fi

P4_WH_SUB="$(psql -d pfe_rls -t -A -c "insert into public.webhook_subscriptions (workspace_id, created_by, url, event_types) values ('$INT_HH', '$USER_A', 'https://hooks.example.com/x', array['export.completed','ledger.synced']) returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
P4_WH_MEMBER="$(as_user "$INT_MEMBER_USER" "select count(*) from public.webhook_subscriptions where id = '$P4_WH_SUB';")"
P4_WH_OUTSIDER="$(as_user "$USER_B" "select count(*) from public.webhook_subscriptions where id = '$P4_WH_SUB';")"
if [ "$P4_WH_MEMBER" = "1" ] && [ "$P4_WH_OUTSIDER" = "0" ]; then
  pass "Integrations P4: webhook_subscriptions is readable by a workspace member, hidden from another tenant"
else
  fail "Integrations P4: webhook_subscriptions RLS wrong (member=$P4_WH_MEMBER outsider=$P4_WH_OUTSIDER)"
fi

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.webhook_subscriptions (workspace_id, url, event_types) values ('$INT_HH', 'https://x.example.com', array['not.an.event']);" >/dev/null 2>$ARTIFACT_DIR/pfe_p4_whevt.log; then
  fail "Integrations P4: webhook_subscriptions accepted an unknown event type"
else
  pass "Integrations P4: webhook_subscriptions rejects an unknown event type"
fi
rm -f $ARTIFACT_DIR/pfe_p4_whevt.log

if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.webhook_subscriptions (workspace_id, url, event_types) values ('$INT_HH', 'http://x.example.com', array['export.completed']);" >/dev/null 2>$ARTIFACT_DIR/pfe_p4_whurl.log; then
  fail "Integrations P4: webhook_subscriptions accepted a non-https url"
else
  pass "Integrations P4: webhook_subscriptions requires an https url"
fi
rm -f $ARTIFACT_DIR/pfe_p4_whurl.log

# ===========================================================================
# Account deletion request (20261201000000): request/cancel with a 30-day
# grace window, the shared-Space sole-owner guard, and RLS.
# ===========================================================================
echo "=== Account deletion request ==="

ADR_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('adr-user@example.com') returning id;" | head -1)"
ADR_OTHER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('adr-other@example.com') returning id;" | head -1)"

ADR_ROW="$(as_user "$ADR_USER" "select status || '|' || (scheduled_for > now() + interval '29 days') || '|' || (scheduled_for < now() + interval '31 days') from public.request_account_deletion('leaving');")"
if [ "$ADR_ROW" = "scheduled|t|t" ] || [ "$ADR_ROW" = "scheduled|true|true" ]; then
  pass "Account deletion: request_account_deletion schedules 30 days out"
else
  fail "Account deletion: request row wrong ('$ADR_ROW')"
fi

as_user "$ADR_USER" "select public.request_account_deletion();" >/dev/null
ADR_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.account_deletion_requests where user_id = '$ADR_USER';")"
if [ "$ADR_COUNT" = "1" ]; then
  pass "Account deletion: re-requesting keeps exactly one row (idempotent)"
else
  fail "Account deletion: expected 1 request row, found $ADR_COUNT"
fi

ADR_CANCEL="$(as_user "$ADR_USER" "select status from public.cancel_account_deletion();")"
if [ "$ADR_CANCEL" = "cancelled" ]; then
  pass "Account deletion: cancel_account_deletion withdraws a scheduled request"
else
  fail "Account deletion: cancel returned '$ADR_CANCEL'"
fi

if as_user "$ADR_USER" "select public.cancel_account_deletion();" >/dev/null 2>$ARTIFACT_DIR/pfe_adr_c.log; then
  fail "Account deletion: cancel succeeded with nothing scheduled"
else
  pass "Account deletion: cancel with nothing scheduled raises"
fi
rm -f $ARTIFACT_DIR/pfe_adr_c.log

as_user "$ADR_USER" "select public.request_account_deletion();" >/dev/null
ADR_OTHER_SEES="$(as_user "$ADR_OTHER" "select count(*) from public.account_deletion_requests where user_id = '$ADR_USER';")"
if [ "$ADR_OTHER_SEES" = "0" ]; then
  pass "Account deletion: a request row is visible only to its own user"
else
  fail "Account deletion: another user saw the request row ($ADR_OTHER_SEES)"
fi

ADR_HH_RAW="$(as_user "$ADR_USER" "select public.create_household_workspace('ADR Household');")"
ADR_HH="$(printf '%s' "$ADR_HH_RAW" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -c "set role service_role; insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$ADR_HH', '$ADR_OTHER', 'member', 'active', now());" >/dev/null
if as_user "$ADR_USER" "select public.request_account_deletion();" >/dev/null 2>$ARTIFACT_DIR/pfe_adr_g.log; then
  fail "Account deletion: sole owner of a shared Space with members was allowed to schedule deletion"
else
  pass "Account deletion: blocked while sole owner of a shared Space with other active members"
fi
rm -f $ARTIFACT_DIR/pfe_adr_g.log
psql -d pfe_rls -c "set role service_role; update public.workspace_memberships set status = 'removed' where workspace_id = '$ADR_HH' and user_id = '$ADR_OTHER';" >/dev/null
ADR_AFTER="$(as_user "$ADR_USER" "select status from public.request_account_deletion();")"
if [ "$ADR_AFTER" = "scheduled" ]; then
  pass "Account deletion: allowed once the shared Space has no other active members"
else
  fail "Account deletion: still blocked after co-member removed ('$ADR_AFTER')"
fi

ADR_GRANTS="$(psql -d pfe_rls -t -A -c "select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants where table_schema='public' and table_name='account_deletion_requests' and grantee='authenticated';")"
ADR_ANON="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.role_table_grants where table_schema='public' and table_name='account_deletion_requests' and grantee='anon';")"
if [ "$ADR_GRANTS" = "SELECT" ] && [ "$ADR_ANON" = "0" ]; then
  pass "Account deletion: authenticated holds SELECT-only on account_deletion_requests, anon nothing"
else
  fail "Account deletion: grants wrong (authenticated='$ADR_GRANTS' anon=$ADR_ANON)"
fi

# ===========================================================================
# Entitlements & plan tiers (20261202000000): workspace_plans.
# ===========================================================================
echo "=== Entitlements: workspace_plans ==="

# Backfill: every workspace got exactly one row, all 'free'.
ENT_COVER="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.workspaces) = (select count(*) from public.workspace_plans) and not exists (select 1 from public.workspace_plans where plan <> 'free');")"
if [ "$ENT_COVER" = "t" ] || [ "$ENT_COVER" = "true" ]; then
  pass "Entitlements: backfill gave every workspace exactly one 'free' plan row"
else
  fail "Entitlements: workspace_plans backfill coverage/default wrong ($ENT_COVER)"
fi

ENT_A_PLAN="$(psql -d pfe_rls -t -A -c "select plan from public.workspace_plans where workspace_id = '$WORKSPACE_A';")"
if [ "$ENT_A_PLAN" = "free" ]; then
  pass "Entitlements: a workspace's plan defaults to free"
else
  fail "Entitlements: WORKSPACE_A plan was '$ENT_A_PLAN'"
fi

# The AFTER INSERT trigger provisions a row for a brand-new workspace.
ENT_NEW_WS="$(as_user "$USER_A" "select public.create_household_workspace('Entitlements HH');")"
ENT_NEW_WS_ID="$(printf '%s' "$ENT_NEW_WS" | grep -Eo '[0-9a-f-]{36}' | head -1)"
ENT_TRIG="$(psql -d pfe_rls -t -A -c "select plan from public.workspace_plans where workspace_id = '$ENT_NEW_WS_ID';")"
if [ "$ENT_TRIG" = "free" ]; then
  pass "Entitlements: a newly created workspace is auto-provisioned a free plan row"
else
  fail "Entitlements: new workspace had no plan row (got '$ENT_TRIG')"
fi

# The plan check constraint rejects an unknown tier.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.workspace_plans set plan = 'enterprise' where workspace_id = '$WORKSPACE_A';" >/dev/null 2>$ARTIFACT_DIR/pfe_ent_ck.log; then
  fail "Entitlements: workspace_plans accepted plan='enterprise'"
else
  pass "Entitlements: workspace_plans.plan check rejects an unknown tier"
fi
rm -f $ARTIFACT_DIR/pfe_ent_ck.log

# RLS: an active member reads their own workspace's plan; a non-member cannot.
psql -d pfe_rls -c "set role service_role; update public.workspace_plans set plan = 'household' where workspace_id = '$WORKSPACE_A';" >/dev/null
ENT_MEMBER_SEES="$(as_user "$USER_A" "select plan from public.workspace_plans where workspace_id = '$WORKSPACE_A';")"
ENT_OUTSIDER_SEES="$(as_user "$USER_B" "select count(*) from public.workspace_plans where workspace_id = '$WORKSPACE_A';")"
if [ "$ENT_MEMBER_SEES" = "household" ] && [ "$ENT_OUTSIDER_SEES" = "0" ]; then
  pass "Entitlements: workspace_plans is readable by a workspace member, hidden from another tenant"
else
  fail "Entitlements: workspace_plans RLS wrong (member='$ENT_MEMBER_SEES' outsider=$ENT_OUTSIDER_SEES)"
fi

# authenticated holds no write grant on workspace_plans, so a member's
# UPDATE is denied outright (before RLS even applies) and the plan is
# unchanged.
if as_user "$USER_A" "update public.workspace_plans set plan = 'business' where workspace_id = '$WORKSPACE_A';" >/dev/null 2>$ARTIFACT_DIR/pfe_ent_w.log; then
  fail "Entitlements: an authenticated member was able to UPDATE workspace_plans"
else
  pass "Entitlements: an authenticated member cannot write workspace_plans (SELECT-only grant, no write policy)"
fi
rm -f $ARTIFACT_DIR/pfe_ent_w.log
ENT_AFTER_SELF_WRITE="$(psql -d pfe_rls -t -A -c "select plan from public.workspace_plans where workspace_id = '$WORKSPACE_A';")"
if [ "$ENT_AFTER_SELF_WRITE" = "household" ]; then
  pass "Entitlements: the plan is unchanged after a denied member write"
else
  fail "Entitlements: plan changed to '$ENT_AFTER_SELF_WRITE' after a member write attempt"
fi
psql -d pfe_rls -c "set role service_role; update public.workspace_plans set plan = 'free' where workspace_id = '$WORKSPACE_A';" >/dev/null

# Grants: authenticated SELECT-only, anon nothing.
ENT_GRANTS="$(psql -d pfe_rls -t -A -c "select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants where table_schema='public' and table_name='workspace_plans' and grantee='authenticated';")"
ENT_ANON_GRANTS="$(psql -d pfe_rls -t -A -c "select count(*) from information_schema.role_table_grants where table_schema='public' and table_name='workspace_plans' and grantee='anon';")"
if [ "$ENT_GRANTS" = "SELECT" ] && [ "$ENT_ANON_GRANTS" = "0" ]; then
  pass "Entitlements: authenticated holds SELECT-only on workspace_plans, anon holds nothing"
else
  fail "Entitlements: workspace_plans grants wrong (authenticated='$ENT_GRANTS' anon=$ENT_ANON_GRANTS)"
fi

# ===========================================================================
# Account erasure (20261203000000): execute_account_deletion tears down the
# user's solo Space + owned sources, nulls attribution refs in shared
# Spaces, deletes auth.users; the request guard also blocks a still-shared
# source. Reuses pfe_rls.
# ===========================================================================
echo "=== Account erasure ==="

ERZ_USER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('erz-user@example.com') returning id;" | head -1)"
ERZ_OTHER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('erz-other@example.com') returning id;" | head -1)"
ERZ_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id=w.id where m.user_id='$ERZ_USER' and w.kind='personal';" | head -1)"

psql -d pfe_rls -v ON_ERROR_STOP=1 >/dev/null <<SQL
set role service_role;
insert into public.financial_sources (id, owner_user_id, provider, source_type, display_name, currency)
  values ('00000000-0000-0000-0000-0000000e9001','$ERZ_USER','mtn_momo','mobile_money','Erz MoMo','RWF');
insert into public.accounts (id, workspace_id, financial_source_id, name, provider, currency)
  values ('00000000-0000-0000-0000-0000000e9002','$ERZ_WS','00000000-0000-0000-0000-0000000e9001','Erz Acct','mtn_momo','RWF');
insert into public.ingestion_connections (id, workspace_id, account_id, label, credential_hash, credential_prefix)
  values ('00000000-0000-0000-0000-0000000e9003','$ERZ_WS','00000000-0000-0000-0000-0000000e9002','Erz phone', repeat('e',64), 'pfe_erz1');
insert into public.momo_messages (id, raw_message, processing_status, ingestion_connection_id)
  values ('00000000-0000-0000-0000-0000000e9004','seed sms','processed','00000000-0000-0000-0000-0000000e9003');
insert into public.transactions (id, momo_message_id, account_id, workspace_id, financial_source_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  values ('00000000-0000-0000-0000-0000000e9005','00000000-0000-0000-0000-0000000e9004','00000000-0000-0000-0000-0000000e9002','$ERZ_WS','00000000-0000-0000-0000-0000000e9001','send_money','out','success',1000,0,now(),'test');
insert into public.ui_preferences (workspace_id, user_id) values ('$ERZ_WS','$ERZ_USER');
SQL

ERZ_HH="$(as_user "$ERZ_OTHER" "select public.create_household_workspace('Erz Household');" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -c "set role service_role;
  insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$ERZ_HH','$ERZ_USER','member','active',now());
  insert into public.space_activity (workspace_id, actor_user_id, kind, summary) values ('$ERZ_HH','$ERZ_USER','note','erz was here');" >/dev/null

# Guard: ERZ_OTHER solely owns a populated household -> erasure refuses.
if psql -d pfe_rls -c "set role service_role; select public.execute_account_deletion('$ERZ_OTHER');" >/dev/null 2>$ARTIFACT_DIR/pfe_erz_g.log; then
  fail "Account erasure: sole owner of a populated shared Space was erased"
else
  pass "Account erasure: refuses a user who still solely owns a populated shared Space"
fi
rm -f $ARTIFACT_DIR/pfe_erz_g.log

# Erase ERZ_USER (only a plain member of the household).
set +e
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.execute_account_deletion('$ERZ_USER');" > $ARTIFACT_DIR/pfe_erz.log 2>&1
ERZ_RC=$?
set -e
if [ "$ERZ_RC" != "0" ]; then fail "Account erasure: execute_account_deletion exit=$ERZ_RC"; sed 's/^/  ERZ| /' $ARTIFACT_DIR/pfe_erz.log >&2; fi
rm -f $ARTIFACT_DIR/pfe_erz.log

ERZ_STATE="$(psql -d pfe_rls -t -A -c "
  select (select count(*) from auth.users where id='$ERZ_USER')
    || '|' || (select count(*) from public.workspaces where id='$ERZ_WS')
    || '|' || (select count(*) from public.transactions where id='00000000-0000-0000-0000-0000000e9005')
    || '|' || (select count(*) from public.financial_sources where owner_user_id='$ERZ_USER')
    || '|' || (select count(*) from public.ingestion_connections where id='00000000-0000-0000-0000-0000000e9003')
    || '|' || (select count(*) from public.momo_messages where id='00000000-0000-0000-0000-0000000e9004')
    || '|' || (select coalesce(max(workspaces_removed),-1) from public.account_deletion_log where deleted_user_id='$ERZ_USER')
    || '|' || (select count(*) from public.workspaces where id='$ERZ_HH')
    || '|' || (select count(*) from public.space_activity where workspace_id='$ERZ_HH' and kind='note')
    || '|' || (select coalesce(actor_user_id::text,'NULL') from public.space_activity where workspace_id='$ERZ_HH' and kind='note')
    || '|' || (select count(*) from auth.users where id='$ERZ_OTHER');
")"
if [ "$ERZ_STATE" = "0|0|0|0|0|0|1|1|1|NULL|1" ]; then
  pass "Account erasure: solo Space + owned source/connector/evidence gone, household kept with actor nulled, log written, other user intact"
else
  fail "Account erasure: post-state wrong ('$ERZ_STATE', want '0|0|0|0|0|0|1|1|1|NULL|1')"
fi

# A customer who paired a phone (20270314000000): the connection and the device
# credential point at each other, and one payment was moved into a shared Space.
PP_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('pp-user@example.com') returning id;" | head -1)"
PP_O="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('pp-other@example.com') returning id;" | head -1)"
PP_WS="$(psql -d pfe_rls -t -A -c "select workspace_id from public.workspace_memberships where user_id='$PP_U' and role='owner' limit 1;")"
PP_HH="$(as_user "$PP_O" "select public.create_household_workspace('PP Household');" | grep -Eo '[0-9a-f-]{36}' | head -1)"
PP_ACC="$(psql -d pfe_rls -t -A -q -c "insert into public.financial_sources (owner_user_id,provider,source_type,display_name,currency) values ('$PP_U','mtn_momo','mobile_money','PP','RWF') returning id;" | head -1)"
PP_SRC="$PP_ACC"
PP_ACC="$(psql -d pfe_rls -t -A -q -c "insert into public.accounts (workspace_id,financial_source_id,name,provider,currency) values ('$PP_WS','$PP_SRC','PP','mtn_momo','RWF') returning id;" | head -1)"
as_user "$PP_U" "select public.create_ingestion_connection_dual_write('$PP_WS','$PP_ACC','PP phone','mtn_momo',repeat('d',64),'pfe_pp01');" >/dev/null 2>$ARTIFACT_DIR/pfe_pp.log || sed 's/^/  PP| /' $ARTIFACT_DIR/pfe_pp.log >&2
PP_LOOP="$(psql -d pfe_rls -t -A -c "select count(*) from public.ingestion_connections i join public.device_credentials d on d.id = i.device_credential_id and d.legacy_ingestion_connection_id = i.id where i.workspace_id='$PP_WS';")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -q <<SQL
insert into public.workspace_memberships (workspace_id,user_id,role,status,joined_at) values ('$PP_HH','$PP_U','owner','active',now());
insert into public.momo_messages (id,raw_message,processing_status,ingestion_connection_id)
  select x.id, 'pp sms', 'processed', i.id from public.ingestion_connections i,
    (values ('00000000-0000-0000-0000-0000000ea001'::uuid),('00000000-0000-0000-0000-0000000ea002'::uuid)) x(id) where i.workspace_id='$PP_WS';
insert into public.transactions (id,momo_message_id,account_id,workspace_id,financial_source_id,ingestion_connection_id,transaction_type,direction,status,amount_rwf,fee_rwf,occurred_at,parser_version)
  select x.id, x.m, '$PP_ACC', x.w, '$PP_SRC', i.id, 'send_money','out','success',1000,0,now(),'test' from public.ingestion_connections i,
    (values ('00000000-0000-0000-0000-0000000ea003'::uuid,'00000000-0000-0000-0000-0000000ea001'::uuid,'$PP_WS'::uuid),
            ('00000000-0000-0000-0000-0000000ea004'::uuid,'00000000-0000-0000-0000-0000000ea002'::uuid,'$PP_HH'::uuid)) x(id,m,w) where i.workspace_id='$PP_WS';
SQL
if [ "$PP_LOOP" = "1" ] && psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "set role service_role; select public.erase_account('$PP_U');" >/dev/null 2>$ARTIFACT_DIR/pfe_pp.log; then
  pass "Account erasure: a co-owner with a paired phone and a payment in a shared Space is erased"
else
  fail "Account erasure: paired phone blocked erasure (loop=$PP_LOOP)"; sed 's/^/  PP| /' $ARTIFACT_DIR/pfe_pp.log >&2
fi
rm -f $ARTIFACT_DIR/pfe_pp.log
PP_LEFT="$(psql -d pfe_rls -t -A -c "select (select count(*) from auth.users where id='$PP_U') + (select count(*) from public.momo_messages where raw_message='pp sms') + (select count(*) from public.transactions where account_id='$PP_ACC') + (select count(*) from public.device_credentials where credential_prefix='pfe_pp01') + (select count(*) from public.connector_installations where owner_user_id='$PP_U') || '|' || (select count(*) from public.workspaces where id='$PP_HH') || '|' || (select count(*) from auth.users where id='$PP_O');")"
if [ "$PP_LEFT" = "0|1|1" ]; then pass "Account erasure: nothing of theirs is left, and the shared Space and its other owner stay"; else fail "Account erasure: paired-phone leftovers ($PP_LEFT)"; fi

# Request guard P0004: a source still shared into a populated Space.
ERZ_P4_A="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('erz-p4a@example.com') returning id;" | head -1)"
ERZ_P4_B="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('erz-p4b@example.com') returning id;" | head -1)"
ERZ_P4_HH="$(as_user "$ERZ_P4_B" "select public.create_household_workspace('P4 Household');" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -c "set role service_role;
  insert into public.workspace_memberships (workspace_id,user_id,role,status,joined_at) values ('$ERZ_P4_HH','$ERZ_P4_A','member','active',now());
  insert into public.financial_sources (id,owner_user_id,provider,source_type,display_name,currency) values ('00000000-0000-0000-0000-0000000e9101','$ERZ_P4_A','mtn_momo','mobile_money','P4 src','RWF');
  insert into public.source_space_links (financial_source_id,workspace_id,visibility_mode,status) values ('00000000-0000-0000-0000-0000000e9101','$ERZ_P4_HH','share_transactions','active');" >/dev/null
if as_user "$ERZ_P4_A" "select public.request_account_deletion();" >/dev/null 2>$ARTIFACT_DIR/pfe_erz_p4.log; then
  fail "Account erasure: request allowed while a source is shared into a populated Space"
else
  pass "Account erasure: request blocked while an owned source is still shared into a populated Space (P0004)"
fi
rm -f $ARTIFACT_DIR/pfe_erz_p4.log

# pending_account_deletions: the cron's queue - scheduled + past the grace
# window, service-role only.
ERZ_Q1="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('erz-q1@example.com') returning id;" | head -1)"
ERZ_Q2="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('erz-q2@example.com') returning id;" | head -1)"
as_user "$ERZ_Q1" "select public.request_account_deletion();" >/dev/null
as_user "$ERZ_Q2" "select public.request_account_deletion();" >/dev/null
psql -d pfe_rls -c "set role service_role; update public.account_deletion_requests set scheduled_for = now() - interval '1 day' where user_id = '$ERZ_Q1';" >/dev/null
ERZ_PEND="$(psql -d pfe_rls -t -A -c "select string_agg(x::text, ',' order by x::text) from public.pending_account_deletions(50) x;" | tail -1)"
ERZ_PEND_ACL="$(as_user "$ERZ_Q1" "select has_function_privilege('authenticated','public.pending_account_deletions(int)','execute') || '|' || has_function_privilege('authenticated','public.execute_account_deletion(uuid)','execute');")"
if [ "$ERZ_PEND" = "$ERZ_Q1" ] && { [ "$ERZ_PEND_ACL" = "false|false" ] || [ "$ERZ_PEND_ACL" = "f|f" ]; }; then
  pass "Account erasure: pending_account_deletions returns only past-due scheduled requests, and the erasure fns are service-role only"
else
  fail "Account erasure: pending queue wrong (pending='$ERZ_PEND' want '$ERZ_Q1', acl='$ERZ_PEND_ACL')"
fi


# Erasure files (20270304000000): erase_account queues the user's stored
# files with the erasure, and queues nothing when the erasure is refused.
ERF_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('erf@example.com') returning id;" | head -1)"
ERF_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id=w.id where m.user_id='$ERF_U' and w.kind='personal';" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 >/dev/null <<SQL
insert into storage.objects (bucket_id, name) values
  ('profile-avatars', '$ERF_U/photo.jpg'),
  ('integration-exports', '$ERF_WS/job/export.csv'),
  ('provider-statements', 'ws/$ERF_WS/file.pdf'),
  ('integration-exports', '00000000-0000-0000-0000-000000000000/job/other.csv'),
  ('partner-creatives', '$ERF_U/banner.png');
SQL
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.erase_account('$ERF_U');" >/dev/null
ERF_Q="$(psql -d pfe_rls -t -A -c "select count(*) || '|' || count(*) filter (where object_path like '%$ERF_U%' or object_path like '%$ERF_WS%') || '|' || (select count(*) from auth.users where id='$ERF_U') from public.storage_purge_queue;")"
if [ "$ERF_Q" = "3|3|0" ]; then
  pass "Erasure files: erase_account queues only the erased user's files and erases the account"
else
  fail "Erasure files: wrong post-state ('$ERF_Q', want '3|3|0')"
fi
psql -d pfe_rls -c "delete from public.storage_purge_queue;" >/dev/null
psql -d pfe_rls -c "insert into storage.objects (bucket_id, name) values ('profile-avatars', '$ERZ_P4_A/photo.jpg');" >/dev/null
psql -d pfe_rls -c "set role service_role; select public.erase_account('$ERZ_P4_A');" >/dev/null 2>&1 || true
ERF_REFUSED="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.storage_purge_queue) || '|' || (select count(*) from auth.users where id='$ERZ_P4_A');")"
ERF_ACL="$(as_user "$ERZ_OTHER" "select has_function_privilege('authenticated','public.erase_account(uuid)','execute') or has_table_privilege('authenticated','public.storage_purge_queue','select');")"
if [ "$ERF_REFUSED" = "0|1" ] && { [ "$ERF_ACL" = "f" ] || [ "$ERF_ACL" = "false" ]; }; then
  pass "Erasure files: a refused erasure queues nothing; function and queue are service-role only"
else
  fail "Erasure files: refused='$ERF_REFUSED' (want '0|1') acl='$ERF_ACL' (want 'f')"
fi

# A member erased from a Space that others still use takes only their own
# files: nothing filed under the surviving Space is queued.
ERF_M="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('erf-member@example.com') returning id;" | head -1)"
ERF_HH="$(as_user "$ERZ_OTHER" "select public.create_household_workspace('Erasure Household');" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 >/dev/null <<SQL
delete from public.storage_purge_queue;
insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at)
  values ('$ERF_HH', '$ERF_M', 'member', 'active', now());
insert into storage.objects (bucket_id, name) values
  ('profile-avatars', '$ERF_M/photo.jpg'),
  ('integration-exports', '$ERF_HH/job/shared.csv'),
  ('provider-statements', 'ws/$ERF_HH/shared.pdf');
SQL
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.erase_account('$ERF_M');" >/dev/null
ERF_SHARED="$(psql -d pfe_rls -t -A -c "select count(*) || '|' || count(*) filter (where object_path like '%$ERF_HH%') || '|' || (select count(*) from public.workspaces where id='$ERF_HH') || '|' || (select count(*) from auth.users where id='$ERF_M') from public.storage_purge_queue;")"
if [ "$ERF_SHARED" = "1|0|1|0" ]; then
  pass "Erasure files: erasing a member queues none of a surviving shared Space's files"
else
  fail "Erasure files: shared Space files at risk ('$ERF_SHARED', want '1|0|1|0')"
fi

# ---------------------------------------------------------------------------
# Manual transactions (20261222000000): create_manual_transaction is the only
# way a signed-in user creates a transaction. Direct INSERT stays denied.
# ---------------------------------------------------------------------------
MT_ID="$(as_user "$USER_A" "select public.create_manual_transaction('$S_ACCT_A','merchant_payment','out',4200,100,now() - interval '1 hour','  Kigali Fresh ','lunch');" | grep -Eo '[0-9a-f-]{36}' | head -1)"
MT_ROW="$(as_user "$USER_A" "select direction||'|'||amount_rwf||'|'||fee_rwf||'|'||principal_effect_rwf||'|'||fee_effect_rwf||'|'||net_effect_rwf||'|'||source||'|'||status||'|'||settlement_state||'|'||currency||'|'||counterparty_name||'|'||notes from public.transactions where id = '$MT_ID';")"
if [ "$MT_ROW" = "out|4200|100|-4200|-100|-4300|manual|success|settled|RWF|Kigali Fresh|lunch" ]; then
  pass "Manual transactions: an owner creates a settled manual row whose effects match the accounting constraints, and reads it back under RLS"
else
  fail "Manual transactions: created row wrong ('$MT_ROW')"
fi

MT_IN="$(as_user "$USER_A" "select public.create_manual_transaction('$S_ACCT_A','money_received','in',500,999,now(),null,null);" | grep -Eo '[0-9a-f-]{36}' | head -1)"
MT_IN_ROW="$(as_user "$USER_A" "select direction||'|'||amount_rwf||'|'||fee_rwf||'|'||principal_effect_rwf||'|'||fee_effect_rwf||'|'||net_effect_rwf||'|'||coalesce(counterparty_name,'-') from public.transactions where id = '$MT_IN';")"
if [ "$MT_IN_ROW" = "in|500|0|500|0|500|-" ]; then
  pass "Manual transactions: money in carries no fee and empty text is stored as null"
else
  fail "Manual transactions: money-in row wrong ('$MT_IN_ROW')"
fi

if as_user "$USER_B" "select public.create_manual_transaction('$S_ACCT_A','send_money','out',100,0,now(),null,null);" >/dev/null 2>$ARTIFACT_DIR/pfe_mt_b.log; then
  fail "Manual transactions: a user outside the workspace created a row"
else
  pass "Manual transactions: a user outside the account's workspace is refused (not_found_or_forbidden)"
fi
rm -f $ARTIFACT_DIR/pfe_mt_b.log

MT_BAD_OK=0
for args in \
  "'bogus','out',100,0,now(),null,null" \
  "'send_money','neutral',100,0,now(),null,null" \
  "'send_money','out',0,0,now(),null,null" \
  "'send_money','out',-5,0,now(),null,null" \
  "'send_money','out',2000000000000,0,now(),null,null" \
  "'send_money','out',100,-1,now(),null,null" \
  "'send_money','out',100,0,now() + interval '1 day',null,null" \
  "'send_money','out',100,0,null,null,null" \
  "'send_money','out',100,0,now(),repeat('x',121),null" \
  "'send_money','out',100,0,now(),null,repeat('x',501)"; do
  if as_user "$USER_A" "select public.create_manual_transaction('$S_ACCT_A',$args);" >/dev/null 2>&1; then
    MT_BAD_OK=$((MT_BAD_OK + 1))
    echo "  accepted invalid input: $args"
  fi
done
if [ "$MT_BAD_OK" = "0" ]; then
  pass "Manual transactions: invalid type, direction, amount, fee, time and text are all rejected"
else
  fail "Manual transactions: $MT_BAD_OK invalid input(s) were accepted"
fi

if as_user "$USER_A" "insert into public.transactions (account_id, workspace_id, source, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version) values ('$S_ACCT_A', '$WORKSPACE_A', 'manual', 'send_money', 'out', 'success', 1, 0, now(), 'direct');" >/dev/null 2>$ARTIFACT_DIR/pfe_mt_direct.log; then
  fail "Manual transactions: a signed-in user could INSERT into transactions directly"
else
  pass "Manual transactions: direct INSERT into transactions stays denied for signed-in users"
fi
rm -f $ARTIFACT_DIR/pfe_mt_direct.log

MT_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('anon','public.create_manual_transaction(uuid,text,text,bigint,bigint,timestamptz,text,text)','execute') || '|' || has_function_privilege('authenticated','public.create_manual_transaction(uuid,text,text,bigint,bigint,timestamptz,text,text)','execute');" | tail -1)"
if [ "$MT_ACL" = "f|t" ] || [ "$MT_ACL" = "false|true" ]; then
  pass "Manual transactions: create_manual_transaction is executable by signed-in users only (not anon)"
else
  fail "Manual transactions: ACL wrong ('$MT_ACL', want anon=false authenticated=true)"
fi

# ---------------------------------------------------------------------------
# Offline sync foundation (20270102000000): idempotent create keyed by op_id,
# device-chosen transaction id, replay safety, cross-user isolation, and the
# incremental feed under RLS.
# ---------------------------------------------------------------------------
SY_OP="$(psql -d pfe_rls -t -A -c "select gen_random_uuid();" | tail -1)"
SY_TX="$(psql -d pfe_rls -t -A -c "select gen_random_uuid();" | tail -1)"
SY_ARGS="'$SY_OP','$SY_TX','$S_ACCT_A','merchant_payment','out',4200,100,now() - interval '1 hour','Offline Shop','made offline'"
SY_R1="$(as_user "$USER_A" "select public.sync_create_manual_transaction($SY_ARGS)->>'status';")"
SY_R2="$(as_user "$USER_A" "select public.sync_create_manual_transaction($SY_ARGS)->>'status';")"
SY_R3="$(as_user "$USER_A" "select public.sync_create_manual_transaction($SY_ARGS)->>'status';")"
SY_N="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where id = '$SY_TX';" | tail -1)"
SY_OPS="$(psql -d pfe_rls -t -A -c "select count(*) from public.client_operations where op_id = '$SY_OP';" | tail -1)"
if [ "$SY_R1" = "applied" ] && [ "$SY_R2" = "replayed" ] && [ "$SY_R3" = "replayed" ] && [ "$SY_N" = "1" ] && [ "$SY_OPS" = "1" ]; then
  pass "Offline sync: a create keeps the device-chosen id and redelivery replays without a second row"
else
  fail "Offline sync: idempotency wrong (r1=$SY_R1 r2=$SY_R2 r3=$SY_R3 rows=$SY_N ops=$SY_OPS)"
fi

SY_ROW="$(as_user "$USER_A" "select direction||'|'||principal_effect_rwf||'|'||fee_effect_rwf||'|'||source||'|'||settlement_state from public.transactions where id = '$SY_TX';")"
if [ "$SY_ROW" = "out|-4200|-100|manual|settled" ]; then
  pass "Offline sync: the created row obeys the same accounting rules as create_manual_transaction"
else
  fail "Offline sync: created row wrong ('$SY_ROW')"
fi

if as_user "$USER_B" "select public.sync_create_manual_transaction($SY_ARGS);" >/dev/null 2>&1; then
  fail "Offline sync: another user replayed someone else's op_id"
else
  pass "Offline sync: an op_id presented by a different user is refused (never answered with another user's outcome)"
fi

SY_OP2="$(psql -d pfe_rls -t -A -c "select gen_random_uuid();" | tail -1)"
if as_user "$USER_A" "select public.sync_create_manual_transaction('$SY_OP2','$SY_TX','$S_ACCT_A','send_money','out',1,0,now(),null,null);" >/dev/null 2>&1; then
  fail "Offline sync: a new operation overwrote/adopted an existing transaction id"
else
  pass "Offline sync: a different operation cannot reuse an existing transaction id (entity_exists)"
fi

SY_OP3="$(psql -d pfe_rls -t -A -c "select gen_random_uuid();" | tail -1)"
SY_TX3="$(psql -d pfe_rls -t -A -c "select gen_random_uuid();" | tail -1)"
if as_user "$USER_B" "select public.sync_create_manual_transaction('$SY_OP3','$SY_TX3','$S_ACCT_A','send_money','out',100,0,now(),null,null);" >/dev/null 2>&1; then
  fail "Offline sync: a user outside the workspace created a row"
else
  pass "Offline sync: a user outside the account's workspace is refused"
fi

SY_FEED="$(as_user "$USER_A" "select count(*) from public.sync_transactions_changes(null, null, 500) where id = '$SY_TX';")"
SY_FEED_B="$(as_user "$USER_B" "select count(*) from public.sync_transactions_changes(null, null, 500) where id = '$SY_TX';")"
if [ "$SY_FEED" = "1" ] && [ "$SY_FEED_B" = "0" ]; then
  pass "Offline sync: the incremental feed returns the member's rows and nothing to a non-member (RLS)"
else
  fail "Offline sync: feed wrong (member=$SY_FEED outsider=$SY_FEED_B)"
fi

SY_CUR="$(as_user "$USER_A" "select updated_at||'|'||id from public.sync_transactions_changes(null, null, 500) order by updated_at desc, id desc limit 1;")"
SY_AFTER="$(as_user "$USER_A" "select count(*) from public.sync_transactions_changes('${SY_CUR%%|*}'::timestamptz, '${SY_CUR##*|}'::uuid, 500);")"
if [ "$SY_AFTER" = "0" ]; then
  pass "Offline sync: a cursor at the newest row returns nothing further"
else
  fail "Offline sync: cursor returned $SY_AFTER rows after the newest"
fi

SY_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('anon','public.sync_create_manual_transaction(uuid,uuid,uuid,text,text,bigint,bigint,timestamptz,text,text)','execute') || '|' || has_function_privilege('authenticated','public.sync_create_manual_transaction(uuid,uuid,uuid,text,text,bigint,bigint,timestamptz,text,text)','execute') || '|' || has_table_privilege('authenticated','public.client_operations','select');" | tail -1)"
if [ "$SY_ACL" = "f|t|f" ] || [ "$SY_ACL" = "false|true|false" ]; then
  pass "Offline sync: sync function is authenticated-only and client_operations is not readable by users"
else
  fail "Offline sync: ACL wrong ('$SY_ACL')"
fi

# ---------------------------------------------------------------------------
# Offline category edits (20270103000000): compare-and-set, idempotent, audited.
# ---------------------------------------------------------------------------
SC_OP="$(psql -d pfe_rls -t -A -c "select gen_random_uuid();" | tail -1)"
SC_ARGS="'$SC_OP','$SY_TX','Groceries',null,null,null"
SC_1="$(as_user "$USER_A" "select public.sync_set_category($SC_ARGS)->>'status';")"
SC_2="$(as_user "$USER_A" "select public.sync_set_category($SC_ARGS)->>'status';")"
SC_CAT="$(psql -d pfe_rls -t -A -c "select category||'|'||category_source||'|'||category_decision_status from public.transactions where id='$SY_TX';" | tail -1)"
SC_HIST="$(psql -d pfe_rls -t -A -c "select count(*) from public.transaction_category_history where transaction_id='$SY_TX' and new_category='Groceries';" | tail -1)"
if [ "$SC_1" = "applied" ] && [ "$SC_2" = "replayed" ] && [ "$SC_CAT" = "Groceries|manual|confirmed" ] && [ "$SC_HIST" = "1" ]; then
  pass "Offline category: applied once as a manual decision, replay adds no second history entry"
else
  fail "Offline category: wrong (1=$SC_1 2=$SC_2 row=$SC_CAT hist=$SC_HIST)"
fi

SC_OP2="$(psql -d pfe_rls -t -A -c "select gen_random_uuid();" | tail -1)"
SC_C="$(as_user "$USER_A" "select public.sync_set_category('$SC_OP2','$SY_TX','Transport',null,'Stale Base',null)->>'status';")"
SC_AFTER="$(psql -d pfe_rls -t -A -c "select category from public.transactions where id='$SY_TX';" | tail -1)"
if [ "$SC_C" = "conflict" ] && [ "$SC_AFTER" = "Groceries" ]; then
  pass "Offline category: a stale base is reported as a conflict and changes nothing"
else
  fail "Offline category: conflict handling wrong (status=$SC_C category=$SC_AFTER)"
fi

SC_F="$(as_user "$USER_A" "select public.sync_set_category('$SC_OP2','$SY_TX','Transport',null,'Stale Base',null,true)->>'status';")"
SC_AFTER2="$(psql -d pfe_rls -t -A -c "select category from public.transactions where id='$SY_TX';" | tail -1)"
if [ "$SC_F" = "applied" ] && [ "$SC_AFTER2" = "Transport" ]; then
  pass "Offline category: 'keep mine' (force) re-sends and applies after a conflict"
else
  fail "Offline category: force wrong (status=$SC_F category=$SC_AFTER2)"
fi

SC_OP3="$(psql -d pfe_rls -t -A -c "select gen_random_uuid();" | tail -1)"
if as_user "$USER_B" "select public.sync_set_category('$SC_OP3','$SY_TX','Hacked',null,'Transport',null);" >/dev/null 2>&1; then
  fail "Offline category: a non-member changed a category"
else
  pass "Offline category: a user outside the workspace is refused"
fi

# ===========================================================================
# OneLedger 3.0 S3: balance provenance (20261224000000_balance_observations).
# balance_observations is append-only and member-readable; the ONLY write path
# is record_manual_balance_observation (member+, audited, no existence oracle).
# account_balance_baselines_v is security_invoker, so RLS applies through it.
# Reuses USER_A/WORKSPACE_A, USER_B/WORKSPACE_B, F2_ACCT_A/F2_ACCT_B and the
# Phase R household fixture (R_MATRIX_HH with admin/member/viewer users).
# ===========================================================================
echo "=== OneLedger 3.0 S3: balance observations ==="

S3_OBS_A="$(as_user "$USER_A" "select public.record_manual_balance_observation('$F2_ACCT_A', 125000, now() - interval '1 hour', 'counted at the shop');" | tail -1)"
if [ -n "$S3_OBS_A" ] && [ "$(psql -d pfe_rls -t -A -c "select amount_minor || '|' || currency || '|' || source from public.balance_observations where id = '$S3_OBS_A';")" = "125000|RWF|manual" ]; then
  pass "S3: a workspace member records a manual balance observation (currency taken from the account)"
else
  fail "S3: manual observation was not recorded correctly (id='$S3_OBS_A')"
fi

S3_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type = 'balance.manual_observation' and (new_value->>'observation_id') = '$S3_OBS_A';")"
if [ "$S3_AUDIT" = "1" ]; then
  pass "S3: recording a manual observation writes exactly one audit event"
else
  fail "S3: expected 1 audit event for the observation, found $S3_AUDIT"
fi

S3_B_SEES="$(as_user "$USER_B" "select count(*) from public.balance_observations;")"
if [ "$S3_B_SEES" = "0" ]; then
  pass "S3: another workspace's member cannot read the observation (RLS)"
else
  fail "S3: cross-tenant leak - USER_B sees $S3_B_SEES observation row(s)"
fi

if as_user "$USER_B" "select public.record_manual_balance_observation('$F2_ACCT_A', 1, now());" >/dev/null 2>$ARTIFACT_DIR/pfe_s3_xt.log; then
  fail "S3: USER_B recorded an observation against another workspace's account"
else
  if grep -q "account_not_found" $ARTIFACT_DIR/pfe_s3_xt.log; then
    pass "S3: cross-tenant observation is refused with the same error as a missing account (no existence oracle)"
  else
    fail "S3: cross-tenant refusal had an unexpected error: $(cat $ARTIFACT_DIR/pfe_s3_xt.log)"
  fi
fi
rm -f $ARTIFACT_DIR/pfe_s3_xt.log

if as_user "$USER_A" "select public.record_manual_balance_observation('$F2_ACCT_A', 1, now() + interval '1 day');" >/dev/null 2>$ARTIFACT_DIR/pfe_s3_fut.log; then
  fail "S3: a future as_of was accepted"
else
  pass "S3: a future as_of is rejected"
fi
rm -f $ARTIFACT_DIR/pfe_s3_fut.log

# authenticated has no direct write path (append-only, RPC-only).
S3_PRIV="$(psql -d pfe_rls -t -A -c "select has_table_privilege('authenticated','public.balance_observations','INSERT') || '|' || has_table_privilege('authenticated','public.balance_observations','UPDATE') || '|' || has_table_privilege('authenticated','public.balance_observations','DELETE') || '|' || has_table_privilege('authenticated','public.balance_observations','SELECT');")"
if [ "$S3_PRIV" = "false|false|false|true" ] || [ "$S3_PRIV" = "f|f|f|t" ]; then
  pass "S3: authenticated can only SELECT balance_observations (no direct insert, update or delete)"
else
  fail "S3: balance_observations privileges wrong for authenticated: '$S3_PRIV' (want no INSERT/UPDATE/DELETE, SELECT only)"
fi

# Role gate: viewer denied, member allowed (household fixture from Phase R).
# In a household Space an account is only visible through its financial source,
# so the fixture accounts are backed by sources owned by USER_A: one SHARED into
# the household (members may see it) and one PRIVATE (they may not).
S3_HH_ACCT="00000000-0000-0000-0000-0000000053a1"
S3_SRC_SHARED="$(as_user "$USER_A" "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_A', 'mtn_momo', 'mobile_money', 'S3 shared wallet', 'RWF') returning id;" | head -1)"
as_user "$USER_A" "select public.allocate_source_to_space('$S3_SRC_SHARED', '$R_MATRIX_HH', 'share_account', false, now());" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.accounts (id, workspace_id, name, provider, currency, financial_source_id) values ('$S3_HH_ACCT', '$R_MATRIX_HH', 'S3 household', 'mtn_momo', 'RWF', '$S3_SRC_SHARED');" >/dev/null
if as_user "$R_VIEWER_USER" "select public.record_manual_balance_observation('$S3_HH_ACCT', 1, now());" >/dev/null 2>&1; then
  fail "S3: a viewer recorded a balance observation"
else
  pass "S3: a viewer cannot record a balance observation"
fi
if as_user "$R_MEMBER_USER" "select public.record_manual_balance_observation('$S3_HH_ACCT', 7000, now() - interval '2 hours');" >/dev/null 2>&1; then
  pass "S3: a household member can record a balance observation"
else
  fail "S3: a household member was refused"
fi

# --- source visibility (20270104000000_balance_observations_source_visibility) --
# A household member may read/write balance observations only for sources they
# may see: their own, or one the owner shared into the Space.
S3_PRIV_ACCT="00000000-0000-0000-0000-0000000053a2"
S3_SRC_PRIVATE="$(as_user "$USER_A" "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_A', 'mtn_momo', 'mobile_money', 'S3 private wallet', 'RWF') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.accounts (id, workspace_id, name, provider, currency, financial_source_id) values ('$S3_PRIV_ACCT', '$R_MATRIX_HH', 'S3 private', 'mtn_momo', 'RWF', '$S3_SRC_PRIVATE');" >/dev/null

S3_OWNER_PRIV="$(as_user "$USER_A" "select public.record_manual_balance_observation('$S3_PRIV_ACCT', 99000, now() - interval '1 hour', 'private wallet');" | tail -1)"
if [ -n "$S3_OWNER_PRIV" ] && [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.balance_observations where id = '$S3_OWNER_PRIV';")" = "1" ]; then
  pass "S3 visibility: the source owner can record a balance for their own wallet inside the household"
else
  fail "S3 visibility: the source owner was refused on their own private wallet (id='$S3_OWNER_PRIV')"
fi

S3_PRIV_OBS="$(as_user "$USER_A" "select count(*) from public.balance_observations where account_id in ('$S3_HH_ACCT', '$S3_PRIV_ACCT');")"
if [ "$S3_PRIV_OBS" = "2" ]; then
  pass "S3 visibility: the source owner reads the observations for both of their wallets (positive control)"
else
  fail "S3 visibility: the source owner sees $S3_PRIV_OBS of 2 observations - policy over-blocking"
fi

S3_M_SHARED="$(as_user "$R_MEMBER_USER" "select count(*) from public.balance_observations where account_id = '$S3_HH_ACCT';")"
S3_M_PRIVATE="$(as_user "$R_MEMBER_USER" "select count(*) from public.balance_observations where account_id = '$S3_PRIV_ACCT';")"
if [ "$S3_M_SHARED" = "1" ] && [ "$S3_M_PRIVATE" = "0" ]; then
  pass "S3 visibility: a household member reads observations for a shared wallet but not for a co-member's private wallet"
else
  fail "S3 visibility: member sees shared=$S3_M_SHARED (want 1), private=$S3_M_PRIVATE (want 0) - privacy breach"
fi

S3_V_SHARED="$(as_user "$R_VIEWER_USER" "select count(*) from public.balance_observations where account_id = '$S3_HH_ACCT';")"
S3_V_PRIVATE="$(as_user "$R_VIEWER_USER" "select count(*) from public.balance_observations where account_id = '$S3_PRIV_ACCT';")"
if [ "$S3_V_SHARED" = "1" ] && [ "$S3_V_PRIVATE" = "0" ]; then
  pass "S3 visibility: a viewer follows the same source visibility as a member"
else
  fail "S3 visibility: viewer sees shared=$S3_V_SHARED (want 1), private=$S3_V_PRIVATE (want 0)"
fi

if as_user "$R_MEMBER_USER" "select public.record_manual_balance_observation('$S3_PRIV_ACCT', 1, now());" >/dev/null 2>$ARTIFACT_DIR/pfe_s3_priv.log; then
  fail "S3 visibility: a member recorded a balance on a co-member's private wallet"
else
  if grep -q "account_not_found" $ARTIFACT_DIR/pfe_s3_priv.log; then
    pass "S3 visibility: recording on an unshared co-member's wallet is refused with the same error as a missing account"
  else
    fail "S3 visibility: refusal had an unexpected error: $(cat $ARTIFACT_DIR/pfe_s3_priv.log)"
  fi
fi
rm -f $ARTIFACT_DIR/pfe_s3_priv.log
S3_PRIV_ROWS="$(psql -d pfe_rls -t -A -c "select count(*) from public.balance_observations where account_id = '$S3_PRIV_ACCT';")"
if [ "$S3_PRIV_ROWS" = "1" ]; then
  pass "S3 visibility: the refused attempt wrote nothing (only the owner's observation exists)"
else
  fail "S3 visibility: private wallet has $S3_PRIV_ROWS observation row(s), want 1"
fi

S3_M_VIEW="$(as_user "$R_MEMBER_USER" "select count(*) from public.account_balance_baselines_v where account_id = '$S3_PRIV_ACCT';")"
if [ "$S3_M_VIEW" = "0" ]; then
  pass "S3 visibility: the baselines view also hides a co-member's private wallet"
else
  fail "S3 visibility: member sees $S3_M_VIEW baseline row(s) for a private wallet"
fi

# Pausing the share takes the shared wallet's observations away again; resuming
# restores them. (Visibility is evaluated at read time, not copied.)
as_user "$USER_A" "select public.set_source_space_link_status('$S3_SRC_SHARED', '$R_MATRIX_HH', 'paused');" >/dev/null
S3_M_PAUSED="$(as_user "$R_MEMBER_USER" "select count(*) from public.balance_observations where account_id = '$S3_HH_ACCT';")"
as_user "$USER_A" "select public.set_source_space_link_status('$S3_SRC_SHARED', '$R_MATRIX_HH', 'active');" >/dev/null
S3_M_RESUMED="$(as_user "$R_MEMBER_USER" "select count(*) from public.balance_observations where account_id = '$S3_HH_ACCT';")"
if [ "$S3_M_PAUSED" = "0" ] && [ "$S3_M_RESUMED" = "1" ]; then
  pass "S3 visibility: pausing the share hides the shared wallet's observations and resuming restores them"
else
  fail "S3 visibility: paused=$S3_M_PAUSED (want 0), resumed=$S3_M_RESUMED (want 1)"
fi

# Personal workspaces are unaffected: no household, so membership is enough.
S3_PERSONAL="$(as_user "$USER_A" "select count(*) from public.balance_observations where id = '$S3_OBS_A';")"
if [ "$S3_PERSONAL" = "1" ]; then
  pass "S3 visibility: a personal workspace owner still reads their own observations (no household rule applies)"
else
  fail "S3 visibility: personal workspace owner sees $S3_PERSONAL of 1 observation - policy over-blocking"
fi

# --- account_balance_baselines_v -------------------------------------------
S3_ACCT_V="00000000-0000-0000-0000-0000000053b1"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.accounts (id, workspace_id, name, provider, currency) values ('$S3_ACCT_V', '$WORKSPACE_A', 'S3 view acct', 'mtn_momo', 'RWF');" >/dev/null

S3_V0="$(psql -d pfe_rls -t -A -c "select coalesce(baseline_source,'none') || '|' || txns_since_count from public.account_balance_baselines_v where account_id = '$S3_ACCT_V';")"
if [ "$S3_V0" = "none|0" ]; then
  pass "S3: an account with no evidence has no baseline (-> Unavailable)"
else
  fail "S3: empty account baseline wrong: '$S3_V0'"
fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (id, raw_message, processing_status) values
    ('00000000-0000-0000-0000-0000000053c1', 's3a', 'processed'),
    ('00000000-0000-0000-0000-0000000053c2', 's3b', 'processed'),
    ('00000000-0000-0000-0000-0000000053c3', 's3c', 'processed');
  insert into public.transactions
    (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status,
     amount_rwf, fee_rwf, occurred_at, parser_version, balance_after_rwf,
     settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
  values
    ('00000000-0000-0000-0000-0000000053d1', '00000000-0000-0000-0000-0000000053c1', '$S3_ACCT_V', '$WORKSPACE_A', 'money_received', 'in', 'success',
     50000, 0, now() - interval '3 hours', 'test', 80000, 'settled', true, 50000, 0, 'settled_incoming');
" >/dev/null 2>$ARTIFACT_DIR/pfe_s3_tx.log || { fail "S3: could not seed provider transaction: $(cat $ARTIFACT_DIR/pfe_s3_tx.log)"; }
rm -f $ARTIFACT_DIR/pfe_s3_tx.log

S3_V1="$(psql -d pfe_rls -t -A -c "select baseline_source || '|' || baseline_amount_minor || '|' || txns_since_count from public.account_balance_baselines_v where account_id = '$S3_ACCT_V';")"
if [ "$S3_V1" = "provider_reported|80000|0" ]; then
  pass "S3: provider-reported balance_after becomes the baseline"
else
  fail "S3: provider baseline wrong: '$S3_V1'"
fi

# A later settled out-transaction (-1000, fee -100) and a pending one.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.transactions
    (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status,
     amount_rwf, fee_rwf, occurred_at, parser_version,
     settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
  values
    ('00000000-0000-0000-0000-0000000053d2', '00000000-0000-0000-0000-0000000053c2', '$S3_ACCT_V', '$WORKSPACE_A', 'send_money', 'out', 'success',
     1000, 100, now() - interval '2 hours', 'test', 'settled', true, -1000, -100, 'settled_outgoing_with_fee');
" >/dev/null 2>$ARTIFACT_DIR/pfe_s3_tx2.log || { fail "S3: could not seed later transaction: $(cat $ARTIFACT_DIR/pfe_s3_tx2.log)"; }
rm -f $ARTIFACT_DIR/pfe_s3_tx2.log
S3_V2="$(psql -d pfe_rls -t -A -c "select txns_since_count || '|' || net_effect_since_minor || '|' || unresolved_since_count from public.account_balance_baselines_v where account_id = '$S3_ACCT_V';")"
if [ "$S3_V2" = "1|-1100|0" ]; then
  pass "S3: activity since the baseline is summed (principal + fee) and counted"
else
  fail "S3: since-baseline aggregates wrong: '$S3_V2'"
fi

# A manual observation newer than the provider baseline takes over.
S3_V3_ID="$(as_user "$USER_A" "select public.record_manual_balance_observation('$S3_ACCT_V', 77000, now() - interval '30 minutes');" | tail -1)"
S3_V3="$(psql -d pfe_rls -t -A -c "select baseline_source || '|' || baseline_amount_minor || '|' || txns_since_count from public.account_balance_baselines_v where account_id = '$S3_ACCT_V';")"
if [ "$S3_V3" = "manual|77000|0" ]; then
  pass "S3: a newer manual observation replaces the provider baseline"
else
  fail "S3: manual baseline selection wrong: '$S3_V3' (obs=$S3_V3_ID)"
fi

# Tenant isolation through the security_invoker view.
S3_VB="$(as_user "$USER_B" "select count(*) from public.account_balance_baselines_v where account_id = '$S3_ACCT_V';")"
S3_VA="$(as_user "$USER_A" "select count(*) from public.account_balance_baselines_v where account_id = '$S3_ACCT_V';")"
if [ "$S3_VB" = "0" ] && [ "$S3_VA" = "1" ]; then
  pass "S3: account_balance_baselines_v respects tenant isolation (member sees own account, other tenant sees none)"
else
  fail "S3: view isolation wrong (owner sees $S3_VA, other tenant sees $S3_VB)"
fi

# ===========================================================================
# OneLedger 3.0 S4: counterparties (20261225000000_counterparties).
# Reuses USER_A/WORKSPACE_A, USER_B/WORKSPACE_B, R_MATRIX_HH (+R_VIEWER_USER).
# ===========================================================================
echo "=== OneLedger 3.0 S4: counterparties ==="

# SQL normalize_msisdn must agree with web/lib/counterparties/normalize.ts on
# the shared vectors (web/lib/counterparties/msisdn-vectors.json).
S4_VEC_BAD="$(psql -d pfe_rls -t -A -c "select count(*) from (values ('250793000439'::text, '250793000439'::text), ('+250 793 000 439'::text, '250793000439'::text), ('0793000439'::text, '250793000439'::text), ('793000439'::text, '250793000439'::text), ('00250793000439'::text, '250793000439'::text), ('(0793) 000-439'::text, '250793000439'::text), ('*********901'::text, null::text), ('093011'::text, null::text), ('250693000439'::text, null::text), ('25079300043'::text, null::text), (''::text, null::text), (null::text, null::text)) v(i, o) where public.normalize_msisdn(v.i) is distinct from v.o;")"
if [ "$S4_VEC_BAD" = "0" ]; then
  pass "S4: SQL normalize_msisdn agrees with the shared msisdn vectors (TS parity)"
else
  fail "S4: normalize_msisdn disagrees with $S4_VEC_BAD shared vector(s)"
fi

S4_ACCT="00000000-0000-0000-0000-0000000054a1"
S4_ACCT_B="00000000-0000-0000-0000-0000000054a2"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency) values
    ('$S4_ACCT', '$WORKSPACE_A', 'S4 acct A', 'mtn_momo', 'RWF'),
    ('$S4_ACCT_B', '$WORKSPACE_B', 'S4 acct B', 'mtn_momo', 'RWF');" >/dev/null

s4_tx() { # idx workspace account type direction amount fee name reference minutes_ago
  local n="$1" ws="$2" acct="$3" typ="$4" dir="$5" amt="$6" fee="$7" name="$8" ref="$9" ago="${10}"
  local mid="00000000-0000-0000-0000-00000000550$n" tid="00000000-0000-0000-0000-00000000560$n"
  local nm="null" rf="null" p f
  [ -n "$name" ] && nm="'$name'"
  [ -n "$ref" ] && rf="'$ref'"
  if [ "$dir" = "in" ]; then p="$amt"; f="-$fee"; else p="-$amt"; f="-$fee"; fi
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
    insert into public.momo_messages (id, raw_message, processing_status) values ('$mid', 's4-$n', 'processed');
    insert into public.transactions
      (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status,
       amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, counterparty_reference,
       settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
    values ('$tid', '$mid', '$acct', '$ws', '$typ', '$dir', 'success', $amt, $fee,
            now() - interval '$ago minutes', 'test', $nm, $rf, 'settled', true, $p, $f,
            '$( [ "$dir" = "in" ] && echo settled_incoming || echo settled_outgoing_with_fee )');" >/dev/null
}
S4_T() { echo "00000000-0000-0000-0000-00000000560$1"; }

s4_tx 1 "$WORKSPACE_A" "$S4_ACCT" money_received in 5000 0 "Samuel NSHIMIYIMANA" "250793000439" 600
s4_tx 2 "$WORKSPACE_A" "$S4_ACCT" send_money out 2000 100 "Samuel N" "0793000439" 500
s4_tx 3 "$WORKSPACE_A" "$S4_ACCT" merchant_payment out 1500 0 "KMLVIO CENTER SHOP" "093011" 400
s4_tx 4 "$WORKSPACE_A" "$S4_ACCT" send_money out 700 0 "Ogabor JULIUS" "*********901" 300
s4_tx 5 "$WORKSPACE_A" "$S4_ACCT" send_money out 800 0 "  ogabor   julius " "*********902" 200
s4_tx 6 "$WORKSPACE_A" "$S4_ACCT" airtime out 300 0 "Airtime" "" 100
s4_tx 7 "$WORKSPACE_B" "$S4_ACCT_B" send_money out 900 0 "Samuel NSHIMIYIMANA" "250793000439" 100

S4_R1="$(as_user "$USER_A" "select public.backfill_counterparties('$WORKSPACE_A');" | tail -1)"
S4_CP_COUNT="$(psql -d pfe_rls -t -A -c "select count(distinct counterparty_id) from public.transactions where id in ('00000000-0000-0000-0000-000000005601','00000000-0000-0000-0000-000000005602','00000000-0000-0000-0000-000000005603','00000000-0000-0000-0000-000000005604','00000000-0000-0000-0000-000000005605','00000000-0000-0000-0000-000000005606');")"
S4_UNRES="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where workspace_id = '$WORKSPACE_A' and id::text like '00000000-0000-0000-0000-00000000560%' and counterparty_id is null;")"
if [ "$S4_CP_COUNT" = "4" ] && [ "$S4_UNRES" = "0" ]; then
  pass "S4: backfill creates 4 counterparties (msisdn, merchant code, name label x2) and resolves every seeded transaction"
else
  fail "S4: backfill wrong (counterparties=$S4_CP_COUNT unresolved=$S4_UNRES result=$S4_R1)"
fi

S4_SAME="$(psql -d pfe_rls -t -A -c "select count(distinct counterparty_id) from public.transactions where id in ('$(S4_T 1)', '$(S4_T 2)');")"
if [ "$S4_SAME" = "1" ]; then
  pass "S4: the same phone number with different labels and formats resolves to ONE counterparty"
else
  fail "S4: msisdn identity split across $S4_SAME counterparties"
fi

S4_KINDS="$(psql -d pfe_rls -t -A -c "select string_agg(kind || '/' || confidence, ',' order by kind, confidence) from public.counterparties where id in (select counterparty_id from public.transactions where id in ('00000000-0000-0000-0000-000000005601','00000000-0000-0000-0000-000000005602','00000000-0000-0000-0000-000000005603','00000000-0000-0000-0000-000000005604','00000000-0000-0000-0000-000000005605','00000000-0000-0000-0000-000000005606'));")"
if [ "$S4_KINDS" = "merchant/high,person/high,unknown/low,unknown/low" ]; then
  pass "S4: strong identifiers are high confidence; name-only counterparties are unknown/low"
else
  fail "S4: kind/confidence wrong: '$S4_KINDS'"
fi

S4_NAME_SAME="$(psql -d pfe_rls -t -A -c "select count(distinct counterparty_id) from public.transactions where id in ('$(S4_T 4)', '$(S4_T 5)');")"
if [ "$S4_NAME_SAME" = "1" ]; then
  pass "S4: masked references never form identities; the exact (normalised) label groups them as a weak counterparty"
else
  fail "S4: name-label grouping wrong ($S4_NAME_SAME)"
fi

S4_XT="$(psql -d pfe_rls -t -A -c "select count(*) from public.counterparty_identifiers where identifier_type = 'msisdn' and normalized_value = '250793000439';")"
S4_XT_B="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions t join public.counterparties c on c.id = t.counterparty_id where t.id = '$(S4_T 7)' and c.workspace_id is distinct from '$WORKSPACE_A';")"
# Workspace B's tx is still unresolved (only A was backfilled); resolve B and compare.
as_user "$USER_B" "select public.backfill_counterparties('$WORKSPACE_B');" >/dev/null
S4_XT="$(psql -d pfe_rls -t -A -c "select count(*) from public.counterparty_identifiers where identifier_type = 'msisdn' and normalized_value = '250793000439';")"
S4_B_OWN="$(psql -d pfe_rls -t -A -c "select count(distinct c.workspace_id) from public.transactions t join public.counterparties c on c.id = t.counterparty_id where t.id = '$(S4_T 7)' and c.workspace_id = '$WORKSPACE_B';")"
if [ "$S4_XT" = "2" ] && [ "$S4_B_OWN" = "1" ]; then
  pass "S4: the same phone number in two workspaces yields two independent counterparties (no cross-tenant matching)"
else
  fail "S4: cross-workspace identity leaked (identifiers=$S4_XT b_own=$S4_B_OWN)"
fi

S4_CP_ALL1="$(psql -d pfe_rls -t -A -c "select count(*) from public.counterparties where workspace_id = '$WORKSPACE_A';")"
S4_R2="$(as_user "$USER_A" "select public.backfill_counterparties('$WORKSPACE_A');" | tail -1)"
S4_CP_COUNT2="$(psql -d pfe_rls -t -A -c "select count(*) from public.counterparties where workspace_id = '$WORKSPACE_A';")"
if [ "$S4_CP_COUNT2" = "$S4_CP_ALL1" ] && echo "$S4_R2" | grep -q '"created": 0' && echo "$S4_R2" | grep -q '"linked": 0'; then
  pass "S4: re-running the backfill is a no-op (idempotent)"
else
  fail "S4: backfill is not idempotent (count=$S4_CP_COUNT2 result=$S4_R2)"
fi

# A transaction arriving later is resolved incrementally, joining the existing counterparty.
s4_tx 8 "$WORKSPACE_A" "$S4_ACCT" send_money out 400 0 "Someone Else" "+250 793 000 439" 50
as_user "$USER_A" "select public.backfill_counterparties('$WORKSPACE_A');" >/dev/null
S4_INC="$(psql -d pfe_rls -t -A -c "select count(distinct counterparty_id) from public.transactions where id in ('$(S4_T 1)', '$(S4_T 8)');")"
if [ "$S4_INC" = "1" ]; then
  pass "S4: a later transaction with the same number joins the existing counterparty on the next backfill"
else
  fail "S4: incremental resolution failed ($S4_INC)"
fi

# Saved payee (Assisted Pay) seeds name/kind and, when trusted, confirmation.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.trusted_recipients (workspace_id, display_name, kind, normalized_msisdn, trust_status)
  values ('$WORKSPACE_A', 'Sam (brother)', 'phone', '250793000439', 'trusted_by_user');" >/dev/null 2>$ARTIFACT_DIR/pfe_s4_tr.log || fail "S4: could not seed trusted recipient: $(cat $ARTIFACT_DIR/pfe_s4_tr.log)"
rm -f $ARTIFACT_DIR/pfe_s4_tr.log
as_user "$USER_A" "select public.backfill_counterparties('$WORKSPACE_A');" >/dev/null
S4_SEED="$(psql -d pfe_rls -t -A -c "select display_name || '|' || kind || '|' || confidence from public.counterparties c join public.transactions t on t.counterparty_id = c.id where t.id = '$(S4_T 1)';")"
if [ "$S4_SEED" = "Sam (brother)|person|user_confirmed" ]; then
  pass "S4: a trusted saved payee names and confirms the matching counterparty"
else
  fail "S4: saved-payee seeding wrong: '$S4_SEED'"
fi

# --- isolation, authz ------------------------------------------------------
S4_B_SEES="$(as_user "$USER_B" "select count(*) from public.counterparties where workspace_id = '$WORKSPACE_A';")"
if [ "$S4_B_SEES" = "0" ]; then
  pass "S4: another workspace's member cannot read this workspace's counterparties (RLS)"
else
  fail "S4: cross-tenant leak - USER_B reads $S4_B_SEES counterparty row(s)"
fi
if as_user "$USER_B" "select public.backfill_counterparties('$WORKSPACE_A');" >/dev/null 2>&1; then
  fail "S4: USER_B ran a backfill against another workspace"
else
  pass "S4: a non-member cannot run the backfill for another workspace"
fi
S4_PRIV="$(psql -d pfe_rls -t -A -c "select bool_or(has_table_privilege('authenticated', t, p)) from unnest(array['public.counterparties','public.counterparty_identifiers','public.counterparty_merge_events']) t, unnest(array['INSERT','UPDATE','DELETE']) p;")"
if [ "$S4_PRIV" = "false" ] || [ "$S4_PRIV" = "f" ]; then
  pass "S4: authenticated has no direct write privilege on any counterparty table"
else
  fail "S4: direct write privilege leaked ('$S4_PRIV')"
fi
S4_INT="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated','public.normalize_msisdn(text)','EXECUTE');")"
if [ "$S4_INT" = "false" ] || [ "$S4_INT" = "f" ]; then
  pass "S4: the internal normalize_msisdn helper is not callable by authenticated"
else
  fail "S4: normalize_msisdn is callable by authenticated"
fi

# --- summaries --------------------------------------------------------------
S4_CP_SAM="$(psql -d pfe_rls -t -A -c "select counterparty_id from public.transactions where id = '$(S4_T 1)';")"
S4_SUM="$(as_user "$USER_A" "select sent_minor || '|' || received_minor || '|' || txn_count from public.counterparty_summaries_v where counterparty_id = '$S4_CP_SAM';")"
# Sam: in 5000; out 2000+100 fee; out 400 (t8). sent = 2100 + 400 = 2500
if [ "$S4_SUM" = "2500|5000|3" ]; then
  pass "S4: counterparty summary reports sent / received / count (fees in sent)"
else
  fail "S4: summary wrong: '$S4_SUM' (want 2500|5000|3)"
fi

# A confirmed self-transfer link removes both legs from the summary.
s4_tx 9 "$WORKSPACE_A" "$S4_ACCT" money_received in 2000 0 "Samuel NSHIMIYIMANA" "250793000439" 40
as_user "$USER_A" "select public.backfill_counterparties('$WORKSPACE_A');" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.transfer_links (workspace_id, out_transaction_id, in_transaction_id, status) values ('$WORKSPACE_A', '$(S4_T 2)', '$(S4_T 9)', 'linked');" >/dev/null 2>$ARTIFACT_DIR/pfe_s4_tl.log || fail "S4: could not seed transfer link: $(cat $ARTIFACT_DIR/pfe_s4_tl.log)"
rm -f $ARTIFACT_DIR/pfe_s4_tl.log
S4_SUM2="$(as_user "$USER_A" "select sent_minor || '|' || received_minor || '|' || txn_count from public.counterparty_summaries_v where counterparty_id = '$S4_CP_SAM';")"
# remaining: t1 in 5000, t8 out 400 -> sent 400 received 5000 count 2
if [ "$S4_SUM2" = "400|5000|2" ]; then
  pass "S4: confirmed self-transfer legs are excluded from counterparty summaries (parity with Insights)"
else
  fail "S4: transfer exclusion wrong in summary: '$S4_SUM2' (want 400|5000|2)"
fi

# --- update ------------------------------------------------------------------
S4_CP_OG="$(psql -d pfe_rls -t -A -c "select counterparty_id from public.transactions where id = '$(S4_T 4)';")"
as_user "$USER_A" "select public.update_counterparty('$S4_CP_OG', ' Ogabor Julius Ineji ', 'person');" >/dev/null
S4_UPD="$(psql -d pfe_rls -t -A -c "select display_name || '|' || kind || '|' || confidence from public.counterparties where id = '$S4_CP_OG';")"
S4_RAW="$(psql -d pfe_rls -t -A -c "select counterparty_name from public.transactions where id = '$(S4_T 4)';")"
if [ "$S4_UPD" = "Ogabor Julius Ineji|person|user_confirmed" ] && [ "$S4_RAW" = "Ogabor JULIUS" ]; then
  pass "S4: a correction renames/kinds the counterparty and confirms it, while the raw transaction label is preserved"
else
  fail "S4: update wrong ('$S4_UPD' raw='$S4_RAW')"
fi
if as_user "$USER_A" "select public.update_counterparty('$S4_CP_OG', 'x', 'robot');" >/dev/null 2>&1; then
  fail "S4: an invalid kind was accepted"
else
  pass "S4: an invalid kind is rejected"
fi

# --- own account ('self') -----------------------------------------------------
as_user "$USER_A" "select public.update_counterparty('$S4_CP_OG', 'Ogabor Julius Ineji', 'self');" >/dev/null
S4_SELF="$(psql -d pfe_rls -t -A -c "select kind from public.counterparties where id = '$S4_CP_OG';")"
if [ "$S4_SELF" = "self" ]; then
  pass "S4: a counterparty can be marked as the user's own account (kind 'self')"
else
  fail "S4: kind 'self' not accepted ('$S4_SELF')"
fi
as_user "$USER_A" "select public.update_counterparty('$S4_CP_OG', 'Ogabor Julius Ineji', 'person');" >/dev/null

# --- merge / undo ---------------------------------------------------------------
S4_CP_SHOP="$(psql -d pfe_rls -t -A -c "select counterparty_id from public.transactions where id = '$(S4_T 3)';")"
S4_CP_AIR="$(psql -d pfe_rls -t -A -c "select counterparty_id from public.transactions where id = '$(S4_T 6)';")"
S4_EV1="$(as_user "$USER_A" "select public.merge_counterparties('$S4_CP_SHOP', array['$S4_CP_AIR']::uuid[]);" | tail -1)"
S4_MERGED="$(psql -d pfe_rls -t -A -c "select merged_into_id from public.counterparties where id = '$S4_CP_AIR';")"
S4_SUM_M="$(as_user "$USER_A" "select count(*) || '|' || coalesce(sum(sent_minor),0) from public.counterparty_summaries_v where counterparty_id in ('$S4_CP_SHOP', '$S4_CP_AIR');")"
# shop 1500 + airtime 300 under the survivor only
if [ "$S4_MERGED" = "$S4_CP_SHOP" ] && [ "$S4_SUM_M" = "1|1800" ]; then
  pass "S4: merge folds the merged counterparty's activity into the survivor; transaction links are untouched"
else
  fail "S4: merge wrong (merged_into='$S4_MERGED' summary='$S4_SUM_M')"
fi
S4_TX_LINK="$(psql -d pfe_rls -t -A -c "select counterparty_id from public.transactions where id = '$(S4_T 6)';")"
if [ "$S4_TX_LINK" = "$S4_CP_AIR" ]; then
  pass "S4: a merge never rewrites transactions.counterparty_id (soft, reversible link)"
else
  fail "S4: merge rewrote the transaction link"
fi

as_user "$USER_A" "select public.undo_counterparty_merge('$S4_EV1');" >/dev/null
S4_UNDONE="$(psql -d pfe_rls -t -A -c "select coalesce(merged_into_id::text, 'null') from public.counterparties where id = '$S4_CP_AIR';")"
S4_SUM_U="$(as_user "$USER_A" "select count(*) from public.counterparty_summaries_v where counterparty_id in ('$S4_CP_SHOP', '$S4_CP_AIR');")"
if [ "$S4_UNDONE" = "null" ] && [ "$S4_SUM_U" = "2" ]; then
  pass "S4: undoing a merge restores the original counterparties exactly"
else
  fail "S4: undo wrong (merged_into='$S4_UNDONE' rows=$S4_SUM_U)"
fi
if as_user "$USER_A" "select public.undo_counterparty_merge('$S4_EV1');" >/dev/null 2>&1; then
  fail "S4: a merge was undone twice"
else
  pass "S4: a merge cannot be undone twice"
fi

# chain: Og -> Air, then Air -> Shop (flatten); undo order enforced.
as_user "$USER_A" "select public.merge_counterparties('$S4_CP_AIR', array['$S4_CP_OG']::uuid[]);" >/dev/null
S4_EV3="$(as_user "$USER_A" "select public.merge_counterparties('$S4_CP_SHOP', array['$S4_CP_AIR']::uuid[]);" | tail -1)"
S4_EV2="$(psql -d pfe_rls -t -A -c "select id from public.counterparty_merge_events where survivor_id = '$S4_CP_AIR' and undone_at is null;")"
S4_FLAT="$(psql -d pfe_rls -t -A -c "select merged_into_id from public.counterparties where id = '$S4_CP_OG';")"
if [ "$S4_FLAT" = "$S4_CP_SHOP" ]; then
  pass "S4: merging a survivor flattens its children onto the new survivor (one-hop resolution)"
else
  fail "S4: chain not flattened (og.merged_into='$S4_FLAT')"
fi
if as_user "$USER_A" "select public.undo_counterparty_merge('$S4_EV2');" >/dev/null 2>&1; then
  fail "S4: an earlier merge was undone while a later merge depends on it"
else
  pass "S4: an earlier merge cannot be undone out of order (merge_state_changed)"
fi
as_user "$USER_A" "select public.undo_counterparty_merge('$S4_EV3');" >/dev/null
as_user "$USER_A" "select public.undo_counterparty_merge('$S4_EV2');" >/dev/null
S4_ALL="$(psql -d pfe_rls -t -A -c "select count(*) from public.counterparties where workspace_id = '$WORKSPACE_A' and merged_into_id is not null;")"
if [ "$S4_ALL" = "0" ]; then
  pass "S4: undoing merges in reverse order restores every counterparty"
else
  fail "S4: $S4_ALL counterparty(ies) still merged after full undo"
fi

# --- merge guards ---------------------------------------------------------------
S4_CP_B="$(psql -d pfe_rls -t -A -c "select counterparty_id from public.transactions where id = '$(S4_T 7)';")"
if as_user "$USER_A" "select public.merge_counterparties('$S4_CP_SHOP', array['$S4_CP_B']::uuid[]);" >/dev/null 2>&1; then
  fail "S4: merged a counterparty from ANOTHER workspace"
else
  pass "S4: a counterparty from another workspace can never be merged in"
fi
if as_user "$USER_A" "select public.merge_counterparties('$S4_CP_SHOP', array['$S4_CP_SHOP']::uuid[]);" >/dev/null 2>&1; then
  fail "S4: merged a counterparty into itself"
else
  pass "S4: a counterparty cannot be merged into itself"
fi

# --- roles: viewer denied ----------------------------------------------------------
if as_user "$R_VIEWER_USER" "select public.backfill_counterparties('$R_MATRIX_HH');" >/dev/null 2>&1; then
  fail "S4: a viewer ran the counterparty backfill"
else
  pass "S4: a viewer cannot run the counterparty backfill"
fi

S4_AUDIT="$(psql -d pfe_rls -t -A -c "select string_agg(event_type, ',' order by event_type collate \"C\") from (select distinct event_type from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type like 'counterparty.%') x;")"
if [ "$S4_AUDIT" = "counterparty.merge_undone,counterparty.merged,counterparty.updated" ]; then
  pass "S4: update, merge and undo are each audited"
else
  fail "S4: audit events wrong: '$S4_AUDIT'"
fi


# ---------------------------------------------------------------------------
# S4 source visibility (20270105000000_counterparty_source_visibility). In a
# household a member sees a counterparty only through a transaction they may
# see; write paths refuse hidden counterparties like missing ones.
# Fixture: USER_A owns two sources in R_MATRIX_HH - one SHARED into the Space,
# one PRIVATE - and four people:
#   VIS   paid from the shared source only
#   PRIV1 paid from the private source only
#   BOTH  paid from both (one identity, reachable through a shared source)
#   PRIV2 paid from the private source only
# ---------------------------------------------------------------------------
S4V_SRC_SHARED="$(as_user "$USER_A" "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_A', 'mtn_momo', 'mobile_money', 'S4V shared wallet', 'RWF') returning id;" | head -1)"
S4V_SRC_PRIVATE="$(as_user "$USER_A" "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$USER_A', 'mtn_momo', 'mobile_money', 'S4V private wallet', 'RWF') returning id;" | head -1)"
as_user "$USER_A" "select public.allocate_source_to_space('$S4V_SRC_SHARED', '$R_MATRIX_HH', 'share_transactions', false, now());" >/dev/null
S4V_ACCT_SHARED="00000000-0000-0000-0000-0000000054b1"
S4V_ACCT_PRIVATE="00000000-0000-0000-0000-0000000054b2"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency, financial_source_id) values
    ('$S4V_ACCT_SHARED', '$R_MATRIX_HH', 'S4V shared', 'mtn_momo', 'RWF', '$S4V_SRC_SHARED'),
    ('$S4V_ACCT_PRIVATE', '$R_MATRIX_HH', 'S4V private', 'mtn_momo', 'RWF', '$S4V_SRC_PRIVATE');
" >/dev/null

s4v_txn() { # id source account name msisdn
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
    insert into public.transactions
      (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status,
       amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, counterparty_reference,
       settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
    values
      ('$1', 'manual', '$2', '$3', '$R_MATRIX_HH', 'send_money', 'out', 'success',
       15000, 100, now() - interval '1 hour', 'test', '$4', '$5',
       'settled', true, -15000, -100, 'settled_outgoing_with_fee');" >/dev/null
}
S4V_VIS_MSISDN="250788111001"; S4V_PRIV1_MSISDN="250788222002"; S4V_BOTH_MSISDN="250788333003"; S4V_PRIV2_MSISDN="250788444004"
s4v_txn 00000000-0000-0000-0000-0000000054c1 "$S4V_SRC_SHARED"  "$S4V_ACCT_SHARED"  "Vis Vendor"   "$S4V_VIS_MSISDN"
s4v_txn 00000000-0000-0000-0000-0000000054c2 "$S4V_SRC_PRIVATE" "$S4V_ACCT_PRIVATE" "Private One"  "$S4V_PRIV1_MSISDN"
s4v_txn 00000000-0000-0000-0000-0000000054c3 "$S4V_SRC_SHARED"  "$S4V_ACCT_SHARED"  "Both Sides"   "$S4V_BOTH_MSISDN"
s4v_txn 00000000-0000-0000-0000-0000000054c4 "$S4V_SRC_PRIVATE" "$S4V_ACCT_PRIVATE" "Both Sides"   "$S4V_BOTH_MSISDN"
s4v_txn 00000000-0000-0000-0000-0000000054c5 "$S4V_SRC_PRIVATE" "$S4V_ACCT_PRIVATE" "Private Two"  "$S4V_PRIV2_MSISDN"
as_user "$USER_A" "select public.backfill_counterparties('$R_MATRIX_HH');" >/dev/null

s4v_cp() { psql -d pfe_rls -t -A -c "select counterparty_id from public.counterparty_identifiers where workspace_id = '$R_MATRIX_HH' and normalized_value = '$1';"; }
S4V_VIS="$(s4v_cp $S4V_VIS_MSISDN)"; S4V_PRIV1="$(s4v_cp $S4V_PRIV1_MSISDN)"; S4V_BOTH="$(s4v_cp $S4V_BOTH_MSISDN)"; S4V_PRIV2="$(s4v_cp $S4V_PRIV2_MSISDN)"
S4V_IDS="'$S4V_VIS','$S4V_PRIV1','$S4V_BOTH','$S4V_PRIV2'"
s4v_seen() { # user -> "VIS|PRIV1|BOTH|PRIV2" as 1/0
  as_user "$1" "select (select count(*) from public.counterparties where id = '$S4V_VIS') || '|' || (select count(*) from public.counterparties where id = '$S4V_PRIV1') || '|' || (select count(*) from public.counterparties where id = '$S4V_BOTH') || '|' || (select count(*) from public.counterparties where id = '$S4V_PRIV2');" | tail -1
}
if [ -n "$S4V_VIS" ] && [ -n "$S4V_PRIV1" ] && [ -n "$S4V_BOTH" ] && [ -n "$S4V_PRIV2" ] && [ "$(psql -d pfe_rls -t -A -c "select count(distinct counterparty_id) from public.counterparty_identifiers where normalized_value in ('$S4V_VIS_MSISDN','$S4V_PRIV1_MSISDN','$S4V_BOTH_MSISDN','$S4V_PRIV2_MSISDN');")" = "4" ]; then
  pass "S4 visibility: fixture resolved to four counterparties (one identity reachable through both sources)"
else
  fail "S4 visibility: fixture did not resolve to four counterparties (vis='$S4V_VIS' p1='$S4V_PRIV1' both='$S4V_BOTH' p2='$S4V_PRIV2')"
fi

S4V_OWN="$(s4v_seen "$USER_A")"
if [ "$S4V_OWN" = "1|1|1|1" ]; then
  pass "S4 visibility: the owner of both sources sees all four counterparties (positive control)"
else
  fail "S4 visibility: owner sees '$S4V_OWN', want 1|1|1|1 - policy over-blocking"
fi
S4V_MEM="$(s4v_seen "$R_MEMBER_USER")"
if [ "$S4V_MEM" = "1|0|1|0" ]; then
  pass "S4 visibility: a household member sees counterparties reachable through a shared source, and none that appear only on a private one"
else
  fail "S4 visibility: member sees '$S4V_MEM', want 1|0|1|0 - privacy breach"
fi
S4V_VWR="$(s4v_seen "$R_VIEWER_USER")"
if [ "$S4V_VWR" = "1|0|1|0" ]; then
  pass "S4 visibility: a viewer follows the same visibility as a member"
else
  fail "S4 visibility: viewer sees '$S4V_VWR', want 1|0|1|0"
fi

S4V_MEM_IDENT="$(as_user "$R_MEMBER_USER" "select count(*) from public.counterparty_identifiers where normalized_value in ('$S4V_VIS_MSISDN','$S4V_PRIV1_MSISDN','$S4V_BOTH_MSISDN','$S4V_PRIV2_MSISDN');" | tail -1)"
S4V_MEM_PRIV_IDENT="$(as_user "$R_MEMBER_USER" "select count(*) from public.counterparty_identifiers where normalized_value in ('$S4V_PRIV1_MSISDN','$S4V_PRIV2_MSISDN');" | tail -1)"
if [ "$S4V_MEM_IDENT" = "2" ] && [ "$S4V_MEM_PRIV_IDENT" = "0" ]; then
  pass "S4 visibility: a private source's phone numbers are not readable by other household members"
else
  fail "S4 visibility: member reads $S4V_MEM_IDENT identifier(s) of 2 expected, $S4V_MEM_PRIV_IDENT private (want 0) - privacy breach"
fi

S4V_MEM_SUM="$(as_user "$R_MEMBER_USER" "select count(*) filter (where counterparty_id in ('$S4V_VIS','$S4V_BOTH')) || '|' || count(*) filter (where counterparty_id in ('$S4V_PRIV1','$S4V_PRIV2')) from public.counterparty_summaries_v where workspace_id = '$R_MATRIX_HH';" | tail -1)"
if [ "$S4V_MEM_SUM" = "2|0" ]; then
  pass "S4 visibility: the summaries view shows the member only the visible people (amounts and names agree)"
else
  fail "S4 visibility: member summary rows visible|private = '$S4V_MEM_SUM', want 2|0"
fi

# --- write paths: hidden = missing -------------------------------------------
s4v_refused() { # label expected-error-regex user sql
  if as_user "$3" "$4" >/dev/null 2>$ARTIFACT_DIR/pfe_s4v.log; then
    fail "S4 visibility: $1 was accepted"
  elif grep -qE "$2" $ARTIFACT_DIR/pfe_s4v.log; then
    pass "S4 visibility: $1 is refused"
  else
    fail "S4 visibility: $1 refused with an unexpected error: $(cat $ARTIFACT_DIR/pfe_s4v.log)"
  fi
  rm -f $ARTIFACT_DIR/pfe_s4v.log
}
s4v_refused "renaming a counterparty the caller cannot see" "counterparty_not_found" "$R_MEMBER_USER" "select public.update_counterparty('$S4V_PRIV1', 'Renamed by member', 'person');"
s4v_refused "merging a visible counterparty INTO a hidden one" "counterparty_not_found" "$R_MEMBER_USER" "select public.merge_counterparties('$S4V_PRIV1', array['$S4V_VIS']::uuid[]);"
s4v_refused "merging a hidden counterparty into a visible one" "invalid_merge" "$R_MEMBER_USER" "select public.merge_counterparties('$S4V_VIS', array['$S4V_PRIV1']::uuid[]);"
s4v_refused "splitting a counterparty the caller cannot see" "counterparty_not_found" "$R_MEMBER_USER" "select public.split_counterparty('$S4V_PRIV1', '{}'::uuid[], array['00000000-0000-0000-0000-0000000054c2']::uuid[], 'x');"
S4V_UNTOUCHED="$(psql -d pfe_rls -t -A -c "select (select display_name from public.counterparties where id = '$S4V_PRIV1') || '|' || (select count(*) from public.counterparties where id in ('$S4V_VIS','$S4V_PRIV1') and merged_into_id is not null) || '|' || (select count(*) from public.counterparty_split_events where workspace_id = '$R_MATRIX_HH');")"
if [ "$S4V_UNTOUCHED" = "Private One|0|0" ]; then
  pass "S4 visibility: the refused attempts changed nothing (name, merge links and split history untouched)"
else
  fail "S4 visibility: refused attempts left changes behind: '$S4V_UNTOUCHED'"
fi

if as_user "$R_MEMBER_USER" "select public.update_counterparty('$S4V_VIS', 'Vis Vendor (renamed)', 'merchant');" >/dev/null 2>&1 \
   && [ "$(psql -d pfe_rls -t -A -c "select display_name || '|' || kind from public.counterparties where id = '$S4V_VIS';")" = "Vis Vendor (renamed)|merchant" ]; then
  pass "S4 visibility: a member can still correct a counterparty they can see (positive control)"
else
  fail "S4 visibility: a member could not correct a visible counterparty - write guard over-blocking"
fi

# 'self' (own account, #283) and the visibility guard must coexist
# (20270106000000): a member may mark a counterparty they can see as their own
# account, and still may not touch one they cannot see.
s4v_refused "marking a hidden counterparty as 'self'" "counterparty_not_found" "$R_MEMBER_USER" "select public.update_counterparty('$S4V_PRIV1', 'Mine', 'self');"
if as_user "$R_MEMBER_USER" "select public.update_counterparty('$S4V_VIS', 'Vis Vendor (renamed)', 'self');" >/dev/null 2>&1 \
   && [ "$(psql -d pfe_rls -t -A -c "select kind from public.counterparties where id = '$S4V_VIS';")" = "self" ]; then
  pass "S4 visibility: a member can mark a counterparty they can see as their own account (self kind and visibility guard coexist)"
else
  fail "S4 visibility: the self kind was refused on a visible counterparty - the visibility migration dropped it"
fi
as_user "$R_MEMBER_USER" "select public.update_counterparty('$S4V_VIS', 'Vis Vendor (renamed)', 'merchant');" >/dev/null

# --- merges and visibility: a survivor is visible through its parts ----------
S4V_EV1="$(as_user "$USER_A" "select public.merge_counterparties('$S4V_PRIV1', array['$S4V_VIS']::uuid[]);" | tail -1)"
S4V_AFTER_MERGE="$(s4v_seen "$R_MEMBER_USER")"
S4V_EV_MEM="$(as_user "$R_MEMBER_USER" "select count(*) from public.counterparty_merge_events where id = '$S4V_EV1';" | tail -1)"
if [ "$S4V_AFTER_MERGE" = "1|1|1|0" ] && [ "$S4V_EV_MEM" = "1" ]; then
  pass "S4 visibility: when the owner merges a shared person into a private one, the survivor and the event become visible (one-hop, by design: the member's own transactions now carry that name)"
else
  fail "S4 visibility: after merge member sees '$S4V_AFTER_MERGE' (want 1|1|1|0), event rows $S4V_EV_MEM (want 1)"
fi
as_user "$USER_A" "select public.undo_counterparty_merge('$S4V_EV1');" >/dev/null
S4V_AFTER_UNDO="$(s4v_seen "$R_MEMBER_USER")"
if [ "$S4V_AFTER_UNDO" = "1|0|1|0" ]; then
  pass "S4 visibility: undoing the merge hides the private survivor again"
else
  fail "S4 visibility: after undo member sees '$S4V_AFTER_UNDO', want 1|0|1|0"
fi

S4V_EV2="$(as_user "$USER_A" "select public.merge_counterparties('$S4V_PRIV1', array['$S4V_PRIV2']::uuid[]);" | tail -1)"
S4V_EV2_OWNER="$(as_user "$USER_A" "select count(*) from public.counterparty_merge_events where id = '$S4V_EV2';" | tail -1)"
S4V_EV2_MEM="$(as_user "$R_MEMBER_USER" "select count(*) from public.counterparty_merge_events where id = '$S4V_EV2';" | tail -1)"
if [ "$S4V_EV2_OWNER" = "1" ] && [ "$S4V_EV2_MEM" = "0" ]; then
  pass "S4 visibility: a merge event between two private people is visible to the owner and hidden from the member"
else
  fail "S4 visibility: merge event rows owner=$S4V_EV2_OWNER (want 1) member=$S4V_EV2_MEM (want 0)"
fi
s4v_refused "undoing a merge between counterparties the caller cannot see" "merge_event_not_found" "$R_MEMBER_USER" "select public.undo_counterparty_merge('$S4V_EV2');"
S4V_STILL_MERGED="$(psql -d pfe_rls -t -A -c "select merged_into_id from public.counterparties where id = '$S4V_PRIV2';")"
if [ "$S4V_STILL_MERGED" = "$S4V_PRIV1" ]; then
  pass "S4 visibility: the refused undo left the merge in place"
else
  fail "S4 visibility: refused undo changed the merge (merged_into_id='$S4V_STILL_MERGED')"
fi
as_user "$USER_A" "select public.undo_counterparty_merge('$S4V_EV2');" >/dev/null

# --- split events follow the same rule -----------------------------------------
S4V_SPLIT="$(as_user "$USER_A" "select public.split_counterparty('$S4V_BOTH', '{}'::uuid[], array['00000000-0000-0000-0000-0000000054c4']::uuid[], 'Both Sides (private part)');" | tail -1)"
S4V_SPLIT_OWNER="$(as_user "$USER_A" "select count(*) from public.counterparty_split_events where id = '$S4V_SPLIT';" | tail -1)"
S4V_SPLIT_MEM="$(as_user "$R_MEMBER_USER" "select count(*) from public.counterparty_split_events where id = '$S4V_SPLIT';" | tail -1)"
S4V_SPLIT_NEW="$(as_user "$R_MEMBER_USER" "select count(*) from public.counterparties where display_name = 'Both Sides (private part)';" | tail -1)"
if [ -n "$S4V_SPLIT" ] && [ "$S4V_SPLIT_OWNER" = "1" ] && [ "$S4V_SPLIT_MEM" = "0" ] && [ "$S4V_SPLIT_NEW" = "0" ]; then
  pass "S4 visibility: splitting off the private part leaves it (and the split event) invisible to the member"
else
  fail "S4 visibility: split event owner=$S4V_SPLIT_OWNER (want 1) member=$S4V_SPLIT_MEM (want 0), split-off name visible to member=$S4V_SPLIT_NEW (want 0)"
fi
s4v_refused "undoing a split the caller cannot see" "split_event_not_found" "$R_MEMBER_USER" "select public.undo_counterparty_split('$S4V_SPLIT');"
as_user "$USER_A" "select public.undo_counterparty_split('$S4V_SPLIT');" >/dev/null

# Personal workspaces keep seeing everything (no household rule applies).
S4V_PERSONAL="$(as_user "$USER_A" "select count(*) from public.counterparties where workspace_id = '$WORKSPACE_A';" | tail -1)"
if [ "${S4V_PERSONAL:-0}" -ge 1 ] 2>/dev/null; then
  pass "S4 visibility: a personal workspace owner still sees the workspace's counterparties"
else
  fail "S4 visibility: personal workspace owner sees '$S4V_PERSONAL' counterparties - policy over-blocking"
fi

# ===========================================================================
# OneLedger 3.0 S5: payment requests, Stage 1 (20261226000000_payment_requests).
# Non-custodial. The DB sees only a SHA-256 digest of the token; "paid" only
# via owner assertion or a human-linked matching settled incoming transaction.
# ===========================================================================
echo "=== OneLedger 3.0 S5: payment requests ==="

s5h() { printf '%064d' "$1"; }   # a valid 64-hex digest (digits are hex)
s5_anon() { psql -d pfe_rls -t -A -F'|' -c "set role anon; $1" | grep -v '^SET$' || true; }
S5_FUT="now() + interval '7 days'"

S5_H1="$(s5h 1)"
S5_REQ1="$(as_user_aal "$USER_A" "aal2" "select public.create_payment_request('$WORKSPACE_A', 5000, 'RWF', 'momo_phone', '+250 793 000 439', ' Samuel N ', 'Rent Nov', $S5_FUT, '$S5_H1', 'idem-key-0001');" | tail -1)"
S5_ROW="$(psql -d pfe_rls -t -A -c "select destination_value || '|' || recipient_display || '|' || status || '|' || token_hash from public.payment_requests where id = '$S5_REQ1';")"
if [ "$S5_ROW" = "250793000439|Samuel N|open|$S5_H1" ]; then
  pass "S5: a member creates a request; destination and name are normalised/trimmed server-side; only the digest is stored"
else
  fail "S5: create wrong (id='$S5_REQ1' row='$S5_ROW')"
fi

S5_REQ1B="$(as_user_aal "$USER_A" "aal2" "select public.create_payment_request('$WORKSPACE_A', 9999, 'RWF', 'momo_phone', '0793000439', 'Other', null, $S5_FUT, '$(s5h 2)', 'idem-key-0001');" | tail -1)"
if [ "$S5_REQ1B" = "$S5_REQ1" ]; then
  pass "S5: retrying with the same idempotency key returns the original request, creating nothing new"
else
  fail "S5: idempotency broken ($S5_REQ1B vs $S5_REQ1)"
fi

# --- public resolver ---------------------------------------------------------
S5_PUB="$(s5_anon "select status, amount_minor, currency, recipient_display, reference, destination_type, destination_value from public.resolve_payment_request('$S5_H1');")"
if [ "$S5_PUB" = "open|5000|RWF|Samuel N|Rent Nov|momo_phone|250793000439" ]; then
  pass "S5: the anonymous resolver returns exactly what a payer needs for an open request"
else
  fail "S5: public resolve wrong: '$S5_PUB'"
fi
S5_COLS="$(psql -d pfe_rls -t -A -c "select pg_get_function_result('public.resolve_payment_request(text)'::regprocedure);")"
if echo "$S5_COLS" | grep -qiE "workspace|created_by|user|owner|id uuid|transaction"; then
  fail "S5: the public resolver exposes more than the minimum: $S5_COLS"
else
  pass "S5: the public resolver exposes no workspace, owner, id or transaction fields"
fi
S5_UNK="$(s5_anon "select count(*) from public.resolve_payment_request('$(s5h 999999)');")"
S5_BAD="$(s5_anon "select count(*) from public.resolve_payment_request('not-a-digest');")"
S5_RAWTOK="$(s5_anon "select count(*) from public.resolve_payment_request('$(printf 'z%.0s' $(seq 1 64))');")"
if [ "$S5_UNK" = "0" ] && [ "$S5_BAD" = "0" ] && [ "$S5_RAWTOK" = "0" ]; then
  pass "S5: unknown and malformed digests resolve to nothing"
else
  fail "S5: unknown/malformed resolve leaked (unk=$S5_UNK bad=$S5_BAD raw=$S5_RAWTOK)"
fi
S5_ANON_TBL="$(psql -d pfe_rls -t -A -c "select has_table_privilege('anon','public.payment_requests','SELECT') or has_table_privilege('anon','public.payment_requests_v','SELECT');")"
if [ "$S5_ANON_TBL" = "false" ] || [ "$S5_ANON_TBL" = "f" ]; then
  pass "S5: anon cannot read payment_requests directly (only the resolver)"
else
  fail "S5: anon can read payment request tables directly"
fi

# --- validation ---------------------------------------------------------------
s5_bad() { # label sql
  if as_user_aal "$USER_A" "aal2" "$2" >/dev/null 2>&1; then fail "S5: accepted invalid input: $1"; else pass "S5: rejected invalid input: $1"; fi
}
s5_bad "zero amount" "select public.create_payment_request('$WORKSPACE_A', 0, 'RWF', 'momo_phone', '0793000439', 'X', null, $S5_FUT, '$(s5h 10)');"
s5_bad "unsupported currency" "select public.create_payment_request('$WORKSPACE_A', 100, 'GBP', 'momo_phone', '0793000439', 'X', null, $S5_FUT, '$(s5h 11)');"
s5_bad "non-Rwandan phone" "select public.create_payment_request('$WORKSPACE_A', 100, 'RWF', 'momo_phone', '0693000439', 'X', null, $S5_FUT, '$(s5h 12)');"
s5_bad "bad merchant code" "select public.create_payment_request('$WORKSPACE_A', 100, 'RWF', 'merchant_code', '12', 'X', null, $S5_FUT, '$(s5h 13)');"
s5_bad "expiry too soon" "select public.create_payment_request('$WORKSPACE_A', 100, 'RWF', 'momo_phone', '0793000439', 'X', null, now() + interval '10 seconds', '$(s5h 14)');"
s5_bad "expiry beyond 90 days" "select public.create_payment_request('$WORKSPACE_A', 100, 'RWF', 'momo_phone', '0793000439', 'X', null, now() + interval '91 days', '$(s5h 15)');"
s5_bad "control character in name" "select public.create_payment_request('$WORKSPACE_A', 100, 'RWF', 'momo_phone', '0793000439', 'a'||chr(7)||'b', null, $S5_FUT, '$(s5h 16)');"
s5_bad "digest that is not 64 hex" "select public.create_payment_request('$WORKSPACE_A', 100, 'RWF', 'momo_phone', '0793000439', 'X', null, $S5_FUT, 'abc');"
s5_bad "duplicate token digest" "select public.create_payment_request('$WORKSPACE_A', 100, 'RWF', 'momo_phone', '0793000439', 'X', null, $S5_FUT, '$S5_H1');"

# --- authz / isolation ----------------------------------------------------------
if as_user "$USER_B" "select public.create_payment_request('$WORKSPACE_A', 100, 'RWF', 'momo_phone', '0793000439', 'X', null, $S5_FUT, '$(s5h 20)');" >/dev/null 2>&1; then
  fail "S5: a non-member created a request in another workspace"
else
  pass "S5: a non-member cannot create a request in another workspace"
fi
if as_user "$R_VIEWER_USER" "select public.create_payment_request('$R_MATRIX_HH', 100, 'RWF', 'momo_phone', '0793000439', 'X', null, $S5_FUT, '$(s5h 21)');" >/dev/null 2>&1; then
  fail "S5: a viewer created a payment request"
else
  pass "S5: a viewer cannot create a payment request"
fi
S5_B_SEES="$(as_user "$USER_B" "select count(*) from public.payment_requests;")"
if [ "$S5_B_SEES" = "0" ]; then
  pass "S5: another workspace's member cannot read the request (RLS)"
else
  fail "S5: cross-tenant leak - USER_B reads $S5_B_SEES request(s)"
fi
if as_user "$USER_B" "select public.cancel_payment_request('$S5_REQ1');" >/dev/null 2>&1; then
  fail "S5: another workspace cancelled this request"
else
  pass "S5: another workspace cannot cancel the request"
fi
S5_PRIV="$(psql -d pfe_rls -t -A -c "select bool_or(has_table_privilege('authenticated', t, p)) from unnest(array['public.payment_requests','public.payment_request_events']) t, unnest(array['INSERT','UPDATE','DELETE']) p;")"
S5_INT="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated','public._payment_request_for_update(uuid,boolean)','EXECUTE');")"
if { [ "$S5_PRIV" = "false" ] || [ "$S5_PRIV" = "f" ]; } && { [ "$S5_INT" = "false" ] || [ "$S5_INT" = "f" ]; }; then
  pass "S5: no direct writes on request tables; the internal guard function is not callable"
else
  fail "S5: privileges leaked (write='$S5_PRIV' internal='$S5_INT')"
fi

# --- cancel / expiry -------------------------------------------------------------
S5_H3="$(s5h 3)"
S5_REQ3="$(as_user_aal "$USER_A" "aal2" "select public.create_payment_request('$WORKSPACE_A', 3000, 'RWF', 'merchant_code', '093011', 'Shop', null, $S5_FUT, '$S5_H3');" | tail -1)"
as_user_aal "$USER_A" "aal2" "select public.cancel_payment_request('$S5_REQ3');" >/dev/null
S5_CAN="$(s5_anon "select status, amount_minor, coalesce(destination_value, 'withheld') from public.resolve_payment_request('$S5_H3');")"
if [ "$S5_CAN" = "cancelled|3000|withheld" ]; then
  pass "S5: a cancelled request resolves as cancelled and withholds the destination"
else
  fail "S5: cancelled resolve wrong: '$S5_CAN'"
fi
if as_user_aal "$USER_A" "aal2" "select public.cancel_payment_request('$S5_REQ3');" >/dev/null 2>&1; then
  fail "S5: a cancelled request was cancelled again"
else
  pass "S5: a terminal request cannot change state again"
fi

S5_H4="$(s5h 4)"
S5_REQ4="$(as_user_aal "$USER_A" "aal2" "select public.create_payment_request('$WORKSPACE_A', 4000, 'RWF', 'momo_phone', '0793000439', 'Late', null, $S5_FUT, '$S5_H4');" | tail -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_requests set created_at = now() - interval '2 days', expires_at = now() - interval '1 hour' where id = '$S5_REQ4';" >/dev/null
S5_EXP="$(s5_anon "select status, coalesce(destination_value, 'withheld') from public.resolve_payment_request('$S5_H4');")"
S5_EXPV="$(as_user "$USER_A" "select status from public.payment_requests_v where id = '$S5_REQ4';")"
if [ "$S5_EXP" = "expired|withheld" ] && [ "$S5_EXPV" = "expired" ]; then
  pass "S5: an expired request resolves as expired (no cron needed) and withholds the destination"
else
  fail "S5: expiry wrong (public='$S5_EXP' view='$S5_EXPV')"
fi
if as_user_aal "$USER_A" "aal2" "select public.mark_payment_request_paid_by_owner('$S5_REQ4');" >/dev/null 2>&1; then
  fail "S5: an expired request was marked paid by owner"
else
  pass "S5: an expired request cannot be marked paid by the owner"
fi

# --- owner assertion ---------------------------------------------------------------
S5_H5="$(s5h 5)"
S5_REQ5="$(as_user_aal "$USER_A" "aal2" "select public.create_payment_request('$WORKSPACE_A', 6000, 'RWF', 'momo_phone', '0793000439', 'Owner says', null, $S5_FUT, '$S5_H5');" | tail -1)"
as_user_aal "$USER_A" "aal2" "select public.mark_payment_request_paid_by_owner('$S5_REQ5', 'cash handed over');" >/dev/null
S5_MP="$(s5_anon "select status, coalesce(destination_value, 'withheld') from public.resolve_payment_request('$S5_H5');")"
S5_MPE="$(psql -d pfe_rls -t -A -c "select metadata->>'verified' from public.payment_request_events where payment_request_id = '$S5_REQ5' and event_type = 'marked_paid_by_owner';")"
if [ "$S5_MP" = "marked_paid_by_owner|withheld" ] && [ "$S5_MPE" = "false" ]; then
  pass "S5: owner-marked paid is a distinct, explicitly unverified status"
else
  fail "S5: owner-marked wrong (public='$S5_MP' verified='$S5_MPE')"
fi

# --- human-linked match ------------------------------------------------------------------
s5_tx() { # n workspace account type direction amount currency
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
    insert into public.momo_messages (id, raw_message, processing_status) values ('00000000-0000-0000-0000-0000000057$1', 's5-$1', 'processed');
    insert into public.transactions
      (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at,
       parser_version, counterparty_name, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
    values ('00000000-0000-0000-0000-0000000058$1', '00000000-0000-0000-0000-0000000057$1', '$3', '$2', '$4', '$5', 'success', $6, 0, now(),
            'test', 'Payer', 'settled', true, $( [ "$5" = "in" ] && echo "$6" || echo "-$6" ), 0,
            '$( [ "$5" = "in" ] && echo settled_incoming || echo settled_outgoing_with_fee )');" >/dev/null
}
S5_TX() { echo "00000000-0000-0000-0000-0000000058$1"; }
s5_tx 01 "$WORKSPACE_A" "$S4_ACCT" money_received in 7000
s5_tx 02 "$WORKSPACE_A" "$S4_ACCT" money_received in 7500
s5_tx 03 "$WORKSPACE_A" "$S4_ACCT" send_money out 7000
s5_tx 04 "$WORKSPACE_B" "$S4_ACCT_B" money_received in 7000

S5_H6="$(s5h 6)"
S5_REQ6="$(as_user_aal "$USER_A" "aal2" "select public.create_payment_request('$WORKSPACE_A', 7000, 'RWF', 'momo_phone', '0793000439', 'Match me', null, $S5_FUT, '$S5_H6');" | tail -1)"
s5_link_bad() {
  if as_user_aal "$USER_A" "aal2" "select public.link_payment_request_transaction('$S5_REQ6', '$2');" >/dev/null 2>&1; then
    fail "S5: linked a non-matching transaction ($1)"
  else
    pass "S5: refuses to link a non-matching transaction ($1)"
  fi
}
s5_link_bad "different amount" "$(S5_TX 02)"
s5_link_bad "outgoing" "$(S5_TX 03)"
s5_link_bad "another workspace's transaction" "$(S5_TX 04)"
S5_NOMATCH="$(s5_anon "select status from public.resolve_payment_request('$S5_H6');")"
if [ "$S5_NOMATCH" = "open" ]; then
  pass "S5: failed link attempts leave the request open"
else
  fail "S5: failed link changed status to '$S5_NOMATCH'"
fi
as_user_aal "$USER_A" "aal2" "select public.link_payment_request_transaction('$S5_REQ6', '$(S5_TX 01)');" >/dev/null
S5_M="$(psql -d pfe_rls -t -A -c "select status || '|' || (matched_transaction_id = '$(S5_TX 01)')::text from public.payment_requests where id = '$S5_REQ6';")"
if [ "$S5_M" = "matched|true" ]; then
  pass "S5: a human links a settled, equal-amount incoming transaction -> matched"
else
  fail "S5: match wrong: '$S5_M'"
fi
S5_H7="$(s5h 7)"
S5_REQ7="$(as_user_aal "$USER_A" "aal2" "select public.create_payment_request('$WORKSPACE_A', 7000, 'RWF', 'momo_phone', '0793000439', 'Second', null, $S5_FUT, '$S5_H7');" | tail -1)"
if as_user_aal "$USER_A" "aal2" "select public.link_payment_request_transaction('$S5_REQ7', '$(S5_TX 01)');" >/dev/null 2>&1; then
  fail "S5: one transaction settled two requests"
else
  pass "S5: a transaction can settle at most one request"
fi
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_requests set status = 'matched' where id = '$S5_REQ7';" >/dev/null 2>&1; then
  fail "S5: status 'matched' accepted without a linked transaction"
else
  pass "S5: the database refuses status 'matched' without a linked transaction"
fi

# --- audit trail -----------------------------------------------------------------------
S5_EV="$(psql -d pfe_rls -t -A -c "select string_agg(event_type, ',' order by event_type collate \"C\") from (select distinct event_type from public.payment_request_events where workspace_id = '$WORKSPACE_A') x;")"
S5_AU="$(psql -d pfe_rls -t -A -c "select count(distinct event_type) from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type like 'payment_request.%';")"
if [ "$S5_EV" = "cancelled,created,marked_paid_by_owner,matched" ] && [ "$S5_AU" = "4" ]; then
  pass "S5: create, cancel, owner-mark and match are each recorded in the event log and the space audit trail"
else
  fail "S5: audit trail wrong (events='$S5_EV' audit_kinds=$S5_AU)"
fi

# --- rate limit (fresh user so earlier fixtures do not count) ------------------------------
S5_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('s5-limit@example.com') returning id;" | head -1)"
S5_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$S5_U';" | head -1)"
if as_user "$S5_U" "select count(public.create_payment_request('$S5_WS', 100, 'RWF', 'momo_phone', '0793000439', 'Bulk', null, $S5_FUT, lpad((1000 + i)::text, 64, '0'))) from generate_series(1, 30) i;" >/dev/null 2>&1; then
  pass "S5: 30 requests in an hour are allowed"
else
  fail "S5: the first 30 requests were refused"
fi
if as_user "$S5_U" "select public.create_payment_request('$S5_WS', 100, 'RWF', 'momo_phone', '0793000439', 'Bulk', null, $S5_FUT, lpad('2000', 64, '0'));" >/dev/null 2>&1; then
  fail "S5: the 31st request in an hour was allowed"
else
  pass "S5: the 31st request in an hour is rate limited"
fi

# ===========================================================================
# OneLedger 3.0 E1: erasure covers the 3.0 tables. A user whose Personal Space
# holds counterparties, a balance observation and a MATCHED payment request,
# and who also created a payment request in someone else's household, must be
# erasable: the matched request must not block deleting its transaction, and
# nothing of the user's request (their own phone number as destination) may
# survive in the shared Space.
# ===========================================================================
echo "=== OneLedger 3.0 E1: erasure covers new tables ==="
E1_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('e1-user@example.com') returning id;" | head -1)"
E1_O="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('e1-other@example.com') returning id;" | head -1)"
E1_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id=w.id where m.user_id='$E1_U' and w.kind='personal';" | head -1)"
E1_ACCT="00000000-0000-0000-0000-0000000e1a01"
E1_TX="00000000-0000-0000-0000-0000000e1b01"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency) values ('$E1_ACCT', '$E1_WS', 'E1 acct', 'mtn_momo', 'RWF');
  insert into public.momo_messages (id, raw_message, processing_status) values ('00000000-0000-0000-0000-0000000e1c01', 'e1', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at,
     parser_version, counterparty_name, counterparty_reference, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
  values ('$E1_TX', '00000000-0000-0000-0000-0000000e1c01', '$E1_ACCT', '$E1_WS', 'money_received', 'in', 'success', 5000, 0, now(),
     'test', 'E1 Payer', '250793000111', 'settled', true, 5000, 0, 'settled_incoming');" >/dev/null
as_user "$E1_U" "select public.backfill_counterparties('$E1_WS');" >/dev/null
as_user "$E1_U" "select public.record_manual_balance_observation('$E1_ACCT', 5000, now() - interval '1 minute');" >/dev/null
E1_REQ="$(as_user "$E1_U" "select public.create_payment_request('$E1_WS', 5000, 'RWF', 'momo_phone', '0793000111', 'E1 Owner', null, now() + interval '3 days', '$(printf '%064d' 7001)');" | tail -1)"
as_user "$E1_U" "select public.link_payment_request_transaction('$E1_REQ', '$E1_TX');" >/dev/null
E1_PRE="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.counterparties where workspace_id='$E1_WS') || '|' || (select count(*) from public.balance_observations where workspace_id='$E1_WS') || '|' || (select status from public.payment_requests where id='$E1_REQ');")"
if [ "$E1_PRE" = "1|1|matched" ]; then
  pass "E1: fixture ready (a counterparty, a balance observation and a matched payment request)"
else
  fail "E1: fixture wrong ('$E1_PRE')"
fi

E1_HH="$(as_user "$E1_O" "select public.create_household_workspace('E1 Household');" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$E1_HH', '$E1_U', 'member', 'active', now());" >/dev/null
E1_HREQ="$(as_user "$E1_U" "select public.create_payment_request('$E1_HH', 100, 'RWF', 'momo_phone', '0793000111', 'E1 in household', null, now() + interval '3 days', '$(printf '%064d' 7002)');" | tail -1)"
E1_OREQ="$(as_user "$E1_O" "select public.create_payment_request('$E1_HH', 200, 'RWF', 'momo_phone', '0793000222', 'Other owner', null, now() + interval '3 days', '$(printf '%064d' 7003)');" | tail -1)"

set +e
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.execute_account_deletion('$E1_U');" > $ARTIFACT_DIR/pfe_e1.log 2>&1
E1_RC=$?
set -e
if [ "$E1_RC" = "0" ]; then
  pass "E1: erasing a user with a matched payment request, counterparties and balance observations succeeds"
else
  fail "E1: erasure failed (rc=$E1_RC): $(tail -3 $ARTIFACT_DIR/pfe_e1.log | tr '\n' ' ')"
fi
rm -f $ARTIFACT_DIR/pfe_e1.log

E1_POST="$(psql -d pfe_rls -t -A -c "
  select (select count(*) from public.counterparties where workspace_id='$E1_WS')
    || '|' || (select count(*) from public.counterparty_identifiers where workspace_id='$E1_WS')
    || '|' || (select count(*) from public.balance_observations where workspace_id='$E1_WS')
    || '|' || (select count(*) from public.payment_requests where id in ('$E1_REQ','$E1_HREQ'))
    || '|' || (select count(*) from public.payment_request_events where payment_request_id in ('$E1_REQ','$E1_HREQ'))
    || '|' || (select count(*) from public.payment_requests where id='$E1_OREQ')
    || '|' || (select count(*) from public.workspaces where id='$E1_HH');")"
if [ "$E1_POST" = "0|0|0|0|0|1|1" ]; then
  pass "E1: all of the user's counterparties, observations and payment requests (incl. the one in the shared Space) are gone; others' data stays"
else
  fail "E1: post-erasure state wrong ('$E1_POST', want 0|0|0|0|0|1|1)"
fi

# ===========================================================================
# OneLedger 3.0 E4: split a counterparty (20261228000000_counterparty_split).
# ===========================================================================
echo "=== OneLedger 3.0 E4: counterparty split ==="
E4_ACCT="00000000-0000-0000-0000-0000000059a1"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.accounts (id, workspace_id, name, provider, currency) values ('$E4_ACCT', '$WORKSPACE_A', 'E4 acct', 'mtn_momo', 'RWF');" >/dev/null
e4_tx() { # nn type dir amount name ref minutes_ago
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
    insert into public.momo_messages (id, raw_message, processing_status) values ('00000000-0000-0000-0000-0000000060$1', 'e4-$1', 'processed');
    insert into public.transactions
      (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at,
       parser_version, counterparty_name, counterparty_reference, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
    values ('00000000-0000-0000-0000-0000000059$1', '00000000-0000-0000-0000-0000000060$1', '$E4_ACCT', '$WORKSPACE_A', '$2', '$3', 'success', $4, 0,
            now() - interval '$7 minutes', 'test', '$5', $( [ -n "$6" ] && echo "'$6'" || echo null ), 'settled', true,
            $( [ "$3" = "in" ] && echo "$4" || echo "-$4" ), 0, '$( [ "$3" = "in" ] && echo settled_incoming || echo settled_outgoing_with_fee )');" >/dev/null
}
E4_T() { echo "00000000-0000-0000-0000-0000000059$1"; }
e4_cp() { psql -d pfe_rls -t -A -c "select counterparty_id from public.transactions where id = '$(E4_T "$1")';"; }

# Two phone numbers + one weak-label pair, resolved by the ordinary backfill.
e4_tx 01 send_money out 1000 "Chris A" "250793000501" 90
e4_tx 02 send_money out 2000 "Chris A" "250793000501" 80
e4_tx 03 send_money out 3000 "Chris Alt" "250793000502" 70
e4_tx 04 send_money out 4000 "Alex Mugabo" "*********111" 60
e4_tx 05 send_money out 5000 "Alex Mugabo" "*********222" 50
e4_tx 06 send_money out 6000 "Alex Mugabo" "*********333" 40
as_user "$USER_A" "select public.backfill_counterparties('$WORKSPACE_A');" >/dev/null

# Legacy-style over-grouping: both numbers ended up on ONE counterparty.
E4_CP1="$(e4_cp 01)"; E4_CP2="$(e4_cp 03)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  update public.counterparty_identifiers set counterparty_id = '$E4_CP1' where counterparty_id = '$E4_CP2';
  update public.transactions set counterparty_id = '$E4_CP1' where counterparty_id = '$E4_CP2';
  update public.counterparties set merged_into_id = '$E4_CP1' where id = '$E4_CP2';" >/dev/null
E4_ID2="$(psql -d pfe_rls -t -A -c "select id from public.counterparty_identifiers where counterparty_id = '$E4_CP1' and normalized_value = '250793000502';")"
E4_ID1="$(psql -d pfe_rls -t -A -c "select id from public.counterparty_identifiers where counterparty_id = '$E4_CP1' and normalized_value = '250793000501';")"
if [ -n "$E4_ID1" ] && [ -n "$E4_ID2" ]; then
  pass "E4: fixture ready (one counterparty carrying two phone numbers)"
else
  fail "E4: fixture wrong (id1='$E4_ID1' id2='$E4_ID2')"
fi

# --- split by identifier ---------------------------------------------------------
E4_EV1="$(as_user "$USER_A" "select public.split_counterparty('$E4_CP1', array['$E4_ID2']::uuid[], '{}'::uuid[], null);" | tail -1)"
E4_NEW1="$(psql -d pfe_rls -t -A -c "select new_id from public.counterparty_split_events where id = '$E4_EV1';")"
E4_S1="$(psql -d pfe_rls -t -A -c "select (select counterparty_id::text from public.transactions where id = '$(E4_T 03)') = '$E4_NEW1' and (select counterparty_id::text from public.transactions where id = '$(E4_T 01)') = '$E4_CP1' and (select counterparty_id::text from public.counterparty_identifiers where id = '$E4_ID2') = '$E4_NEW1';")"
E4_S1N="$(psql -d pfe_rls -t -A -c "select display_name || '|' || kind || '|' || confidence from public.counterparties where id = '$E4_NEW1';")"
if { [ "$E4_S1" = "t" ] || [ "$E4_S1" = "true" ]; } && [ "$E4_S1N" = "Chris Alt|person|high" ]; then
  pass "E4: splitting an identifier moves it and the transactions that carry it to a new counterparty (named from its latest label, person/high)"
else
  fail "E4: identifier split wrong (moved='$E4_S1' new='$E4_S1N')"
fi
E4_RAW="$(psql -d pfe_rls -t -A -c "select counterparty_name || '|' || counterparty_reference from public.transactions where id = '$(E4_T 03)';")"
if [ "$E4_RAW" = "Chris Alt|250793000502" ]; then
  pass "E4: a split never rewrites the raw transaction label or reference"
else
  fail "E4: raw label changed ('$E4_RAW')"
fi

# New transactions carrying the moved number now resolve to the NEW counterparty.
e4_tx 07 send_money out 700 "Chris Alt" "0793000502" 5
as_user "$USER_A" "select public.backfill_counterparties('$WORKSPACE_A');" >/dev/null
if [ "$(e4_cp 07)" = "$E4_NEW1" ]; then
  pass "E4: a later transaction with the moved number resolves to the split-off counterparty"
else
  fail "E4: later transaction resolved to '$(e4_cp 07)' (want $E4_NEW1)"
fi

# --- undo (including items that joined after the split) ----------------------------
as_user "$USER_A" "select public.undo_counterparty_split('$E4_EV1');" >/dev/null
E4_U="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.transactions where id in ('$(E4_T 01)','$(E4_T 02)','$(E4_T 03)','$(E4_T 07)') and counterparty_id = '$E4_CP1') || '|' || (select count(*) from public.counterparty_identifiers where counterparty_id = '$E4_CP1') || '|' || (select merged_into_id from public.counterparties where id = '$E4_NEW1');")"
if [ "$E4_U" = "4|2|$E4_CP1" ]; then
  pass "E4: undo returns everything (even post-split arrivals) to the source and retires the split-off row"
else
  fail "E4: undo state wrong ('$E4_U')"
fi
if as_user "$USER_A" "select public.undo_counterparty_split('$E4_EV1');" >/dev/null 2>&1; then
  fail "E4: a split was undone twice"
else
  pass "E4: a split cannot be undone twice"
fi

# --- split by transaction (two people sharing one name label) ------------------------
E4_CPA="$(e4_cp 04)"
E4_SAME="$(psql -d pfe_rls -t -A -c "select count(distinct counterparty_id) from public.transactions where id in ('$(E4_T 04)','$(E4_T 05)','$(E4_T 06)');")"
E4_EV2="$(as_user "$USER_A" "select public.split_counterparty('$E4_CPA', '{}'::uuid[], array['$(E4_T 06)']::uuid[], 'Alex Mugabo (Kigali)');" | tail -1)"
E4_NEW2="$(psql -d pfe_rls -t -A -c "select new_id from public.counterparty_split_events where id = '$E4_EV2';")"
E4_S2="$(psql -d pfe_rls -t -A -c "select display_name || '|' || kind || '|' || confidence || '|' || (select count(*) from public.transactions where counterparty_id = c.id) || '|' || (select count(*) from public.counterparty_identifiers where counterparty_id = c.id) from public.counterparties c where id = '$E4_NEW2';")"
if [ "$E4_SAME" = "1" ] && [ "$E4_S2" = "Alex Mugabo (Kigali)|unknown|user_confirmed|1|0" ] && [ "$(e4_cp 06)" = "$E4_NEW2" ] && [ "$(e4_cp 05)" = "$E4_CPA" ]; then
  pass "E4: two people who share a name can be separated by transaction; the named result is user-confirmed with no identifiers"
else
  fail "E4: transaction split wrong (same=$E4_SAME new='$E4_S2')"
fi

# --- summaries reflect the split ---------------------------------------------------------
E4_SUM="$(as_user "$USER_A" "select count(*) || '|' || coalesce(sum(sent_minor),0) from public.counterparty_summaries_v where counterparty_id in ('$E4_CPA', '$E4_NEW2');")"
if [ "$E4_SUM" = "2|15000" ]; then
  pass "E4: the summary view shows the two counterparties as separate rows (15,000 sent between them)"
else
  fail "E4: summaries wrong ('$E4_SUM')"
fi

# --- guards -----------------------------------------------------------------------------------
e4_bad() { # label sql
  if as_user "$USER_A" "$2" >/dev/null 2>&1; then fail "E4: accepted invalid split: $1"; else pass "E4: rejected invalid split: $1"; fi
}
e4_bad "empty request" "select public.split_counterparty('$E4_CP1', '{}'::uuid[], '{}'::uuid[], null);"
e4_bad "moving every identifier and transaction (would empty the source)" "select public.split_counterparty('$E4_CP1', array['$E4_ID1','$E4_ID2']::uuid[], '{}'::uuid[], null);"
e4_bad "a transaction that belongs to another counterparty" "select public.split_counterparty('$E4_CPA', '{}'::uuid[], array['$(E4_T 01)']::uuid[], null);"
e4_bad "an identifier of another counterparty" "select public.split_counterparty('$E4_CPA', array['$E4_ID1']::uuid[], '{}'::uuid[], null);"
e4_bad "a merged (retired) counterparty" "select public.split_counterparty('$E4_NEW1', '{}'::uuid[], array['$(E4_T 01)']::uuid[], null);"
e4_bad "a name longer than 120 characters" "select public.split_counterparty('$E4_CPA', '{}'::uuid[], array['$(E4_T 05)']::uuid[], '$(printf 'x%.0s' $(seq 1 121))');"

if as_user "$USER_B" "select public.split_counterparty('$E4_CPA', '{}'::uuid[], array['$(E4_T 05)']::uuid[], null);" >/dev/null 2>&1; then
  fail "E4: another workspace split this counterparty"
else
  pass "E4: another workspace cannot split this counterparty"
fi
E4_RO="$(psql -d pfe_rls -t -A -c "select bool_or(has_table_privilege('authenticated','public.counterparty_split_events', p)) from unnest(array['INSERT','UPDATE','DELETE']) p;")"
E4_INT="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated','public._counterparty_txn_key(text,text,text)','EXECUTE');")"
if { [ "$E4_RO" = "false" ] || [ "$E4_RO" = "f" ]; } && { [ "$E4_INT" = "false" ] || [ "$E4_INT" = "f" ]; }; then
  pass "E4: no direct writes on split events; the internal key function is not callable"
else
  fail "E4: privileges leaked (write='$E4_RO' internal='$E4_INT')"
fi

# --- undo refused while the split-off counterparty has been merged on ---------------------------
E4_OTHER_CP="$(e4_cp 02)"
as_user "$USER_A" "select public.merge_counterparties('$E4_CPA', array['$E4_NEW2']::uuid[]);" >/dev/null
if as_user "$USER_A" "select public.undo_counterparty_split('$E4_EV2');" >/dev/null 2>&1; then
  fail "E4: undid a split whose split-off counterparty was since merged away"
else
  pass "E4: a split cannot be undone while its split-off counterparty has been merged (undo the merge first)"
fi

E4_AUD="$(psql -d pfe_rls -t -A -c "select string_agg(event_type, ',' order by event_type collate \"C\") from (select distinct event_type from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type like 'counterparty.split%') x;")"
if [ "$E4_AUD" = "counterparty.split,counterparty.split_undone" ]; then
  pass "E4: split and undo are each audited"
else
  fail "E4: audit wrong ('$E4_AUD')"
fi

# --- erasure still works with split events present ---------------------------------------------
E4_E_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('e4-erase@example.com') returning id;" | head -1)"
E4_E_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id=w.id where m.user_id='$E4_E_U' and w.kind='personal';" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency) values ('00000000-0000-0000-0000-0000000059e1', '$E4_E_WS', 'E4 erase', 'mtn_momo', 'RWF');
  insert into public.momo_messages (id, raw_message, processing_status) values ('00000000-0000-0000-0000-0000000060e1', 'e4e', 'processed'), ('00000000-0000-0000-0000-0000000060e2', 'e4f', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, counterparty_reference, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
  values ('00000000-0000-0000-0000-0000000059e1', '00000000-0000-0000-0000-0000000060e1', '00000000-0000-0000-0000-0000000059e1', '$E4_E_WS', 'send_money', 'out', 'success', 10, 0, now(), 'test', 'Zed', '250793000901', 'settled', true, -10, 0, 'settled_outgoing_with_fee'),
         ('00000000-0000-0000-0000-0000000059e2', '00000000-0000-0000-0000-0000000060e2', '00000000-0000-0000-0000-0000000059e1', '$E4_E_WS', 'send_money', 'out', 'success', 20, 0, now(), 'test', 'Zed', '0793000901', 'settled', true, -20, 0, 'settled_outgoing_with_fee');" >/dev/null
as_user "$E4_E_U" "select public.backfill_counterparties('$E4_E_WS');" >/dev/null
E4_E_C="$(psql -d pfe_rls -t -A -c "select counterparty_id from public.transactions where id = '00000000-0000-0000-0000-0000000059e1';")"
as_user "$E4_E_U" "select public.split_counterparty('$E4_E_C', '{}'::uuid[], array['00000000-0000-0000-0000-0000000059e2']::uuid[], null);" >/dev/null
set +e
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.execute_account_deletion('$E4_E_U');" > $ARTIFACT_DIR/pfe_e4e.log 2>&1
E4_E_RC=$?
set -e
E4_E_LEFT="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.counterparty_split_events where workspace_id='$E4_E_WS') + (select count(*) from public.counterparties where workspace_id='$E4_E_WS');")"
if [ "$E4_E_RC" = "0" ] && [ "$E4_E_LEFT" = "0" ]; then
  pass "E4: erasing a user whose counterparties were split removes the split events with the Personal Space"
else
  fail "E4: erasure with split events failed (rc=$E4_E_RC left=$E4_E_LEFT $(tail -2 $ARTIFACT_DIR/pfe_e4e.log | tr '\n' ' '))"
fi
rm -f $ARTIFACT_DIR/pfe_e4e.log

# ===========================================================================
# OneLedger 3.0 E5: sensitive details (20261229000000_transaction_sensitive_details).
# The DB only ever holds ciphertext; reveal is authorised, rate-limited, audited.
# ===========================================================================
echo "=== OneLedger 3.0 E5: sensitive details ==="
E5_ACCT="00000000-0000-0000-0000-0000000061a1"
E5_HH_ACCT="00000000-0000-0000-0000-0000000061a2"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency) values
    ('$E5_ACCT', '$WORKSPACE_A', 'E5 acct', 'mtn_momo', 'RWF'),
    ('$E5_HH_ACCT', '$R_MATRIX_HH', 'E5 hh acct', 'mtn_momo', 'RWF');
  insert into public.momo_messages (id, raw_message, processing_status) values
    ('00000000-0000-0000-0000-0000000062a1', 'e5a', 'processed'), ('00000000-0000-0000-0000-0000000062a2', 'e5b', 'processed');
  -- A household transaction is only visible to members when its source is
  -- shared into the Space (can_view_source_in_space), exactly as for RLS reads.
  insert into public.financial_sources (id, owner_user_id, provider, source_type, display_name, currency)
  values ('00000000-0000-0000-0000-0000000061b1', '$R_ADMIN_USER', 'mtn_momo', 'mobile_money', 'E5 shared src', 'RWF');
  insert into public.source_space_links (financial_source_id, workspace_id, visibility_mode, status)
  values ('00000000-0000-0000-0000-0000000061b1', '$R_MATRIX_HH', 'share_transactions', 'active');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, financial_source_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at,
     parser_version, counterparty_name, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
  values ('00000000-0000-0000-0000-0000000063a1', '00000000-0000-0000-0000-0000000062a1', '$E5_ACCT', '$WORKSPACE_A', null, 'merchant_payment', 'out', 'success', 5000, 0, now(), 'test', 'EUCL', 'settled', true, -5000, 0, 'settled_outgoing_with_fee'),
         ('00000000-0000-0000-0000-0000000063a2', '00000000-0000-0000-0000-0000000062a2', '$E5_HH_ACCT', '$R_MATRIX_HH', '00000000-0000-0000-0000-0000000061b1', 'merchant_payment', 'out', 'success', 5000, 0, now(), 'test', 'EUCL', 'settled', true, -5000, 0, 'settled_outgoing_with_fee');
  set role service_role;
  insert into public.transaction_sensitive_details (transaction_id, workspace_id, kind, key_id, nonce, ciphertext) values
    ('00000000-0000-0000-0000-0000000063a1', '$WORKSPACE_A', 'utility_token', 'k1', 'bm9uY2Vub25jZQ==', 'Y2lwaGVydGV4dC1ibG9iLW5vdC1hLXRva2Vu'),
    ('00000000-0000-0000-0000-0000000063a2', '$R_MATRIX_HH', 'utility_token', 'k1', 'bm9uY2Vub25jZQ==', 'Y2lwaGVydGV4dC1ibG9iLW5vdC1hLXRva2Vu');" >/dev/null
E5_T1="00000000-0000-0000-0000-0000000063a1"

E5_PRIV="$(psql -d pfe_rls -t -A -c "select bool_or(has_table_privilege(r, 'public.transaction_sensitive_details', p)) from unnest(array['authenticated','anon']) r, unnest(array['SELECT','INSERT','UPDATE','DELETE']) p;")"
if [ "$E5_PRIV" = "false" ] || [ "$E5_PRIV" = "f" ]; then
  pass "E5: neither authenticated nor anon holds any privilege on the sensitive-details table"
else
  fail "E5: sensitive-details table is reachable by a client role ('$E5_PRIV')"
fi

E5_R="$(as_user "$USER_A" "select key_id || '|' || ciphertext from public.reveal_transaction_sensitive_detail('$E5_T1');" | tail -1)"
if [ "$E5_R" = "k1|Y2lwaGVydGV4dC1ibG9iLW5vdC1hLXRva2Vu" ]; then
  pass "E5: a workspace member reveals the SEALED value (key id + ciphertext) for a transaction they can see"
else
  fail "E5: reveal wrong ('$E5_R')"
fi
E5_AUD="$(psql -d pfe_rls -t -A -c "select count(*) || '|' || coalesce(max(new_value::text), '') from public.space_audit_events where event_type = 'transaction.sensitive_revealed' and resource_id = '$E5_T1';")"
if [ "$E5_AUD" = '1|{"kind": "utility_token"}' ]; then
  pass "E5: every reveal is audited, and the audit row carries neither the ciphertext nor any value"
else
  fail "E5: reveal audit wrong ('$E5_AUD')"
fi

e5_denied() { # label sql_user sql
  if as_user "$2" "$3" >/dev/null 2>$ARTIFACT_DIR/pfe_e5.log; then
    fail "E5: reveal allowed: $1"
  elif grep -q "sensitive_detail_not_found" $ARTIFACT_DIR/pfe_e5.log; then
    pass "E5: reveal refused with the generic not-found error: $1"
  else
    fail "E5: reveal refused with an unexpected error ($1): $(cat $ARTIFACT_DIR/pfe_e5.log)"
  fi
  rm -f $ARTIFACT_DIR/pfe_e5.log
}
e5_denied "another workspace's member" "$USER_B" "select * from public.reveal_transaction_sensitive_detail('$E5_T1');"
e5_denied "a viewer in the same Space" "$R_VIEWER_USER" "select * from public.reveal_transaction_sensitive_detail('00000000-0000-0000-0000-0000000063a2');"
e5_denied "a transaction with no sensitive value" "$USER_A" "select * from public.reveal_transaction_sensitive_detail('$(E4_T 01)');"
e5_denied "a transaction that does not exist" "$USER_A" "select * from public.reveal_transaction_sensitive_detail('00000000-0000-0000-0000-00000000dead');"
E5_M="$(as_user "$R_MEMBER_USER" "select count(*) from public.reveal_transaction_sensitive_detail('00000000-0000-0000-0000-0000000063a2');" | tail -1)"
if [ "$E5_M" = "1" ]; then
  pass "E5: a household member (not just the owner) can reveal for a Space transaction they can see"
else
  fail "E5: household member reveal wrong ('$E5_M')"
fi

# Rate limit: 20 successful reveals / user / hour (USER_A has done 1 already).
if as_user "$USER_A" "select count(*) from (select public.reveal_transaction_sensitive_detail('$E5_T1') from generate_series(1, 19)) x;" >/dev/null 2>&1; then
  pass "E5: reveals up to the hourly limit are allowed"
else
  fail "E5: reveals below the limit were refused"
fi
if as_user "$USER_A" "select * from public.reveal_transaction_sensitive_detail('$E5_T1');" >/dev/null 2>$ARTIFACT_DIR/pfe_e5rl.log; then
  fail "E5: the 21st reveal in an hour was allowed"
elif grep -q "rate_limited" $ARTIFACT_DIR/pfe_e5rl.log; then
  pass "E5: the 21st reveal in an hour is rate limited"
else
  fail "E5: 21st reveal failed for another reason: $(cat $ARTIFACT_DIR/pfe_e5rl.log)"
fi
rm -f $ARTIFACT_DIR/pfe_e5rl.log

# Malformed rows are rejected by the table itself.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.transaction_sensitive_details (transaction_id, workspace_id, kind, key_id, nonce, ciphertext) values ('00000000-0000-0000-0000-0000000063a1', '$WORKSPACE_A', 'password', 'k1', 'bm9uY2Vub25jZQ==', 'Y2lwaGVydGV4dC1ibG9iLW5vdC1hLXRva2Vu');" >/dev/null 2>&1; then
  fail "E5: an unknown kind was accepted"
else
  pass "E5: only known kinds can be stored"
fi

# Erasure: a sensitive row leaves with its transaction / Space.
E5_E_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('e5-erase@example.com') returning id;" | head -1)"
E5_E_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id=w.id where m.user_id='$E5_E_U' and w.kind='personal';" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency) values ('00000000-0000-0000-0000-0000000061e1', '$E5_E_WS', 'E5 erase', 'mtn_momo', 'RWF');
  insert into public.momo_messages (id, raw_message, processing_status) values ('00000000-0000-0000-0000-0000000062e1', 'e5e', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
  values ('00000000-0000-0000-0000-0000000063e1', '00000000-0000-0000-0000-0000000062e1', '00000000-0000-0000-0000-0000000061e1', '$E5_E_WS', 'merchant_payment', 'out', 'success', 10, 0, now(), 'test', 'EUCL', 'settled', true, -10, 0, 'settled_outgoing_with_fee');
  set role service_role;
  insert into public.transaction_sensitive_details (transaction_id, workspace_id, kind, key_id, nonce, ciphertext) values ('00000000-0000-0000-0000-0000000063e1', '$E5_E_WS', 'utility_token', 'k1', 'bm9uY2Vub25jZQ==', 'Y2lwaGVydGV4dC1ibG9iLW5vdC1hLXRva2Vu');" >/dev/null
set +e
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.execute_account_deletion('$E5_E_U');" > $ARTIFACT_DIR/pfe_e5e.log 2>&1
E5_E_RC=$?
set -e
E5_E_LEFT="$(psql -d pfe_rls -t -A -c "select count(*) from public.transaction_sensitive_details where workspace_id = '$E5_E_WS';")"
if [ "$E5_E_RC" = "0" ] && [ "$E5_E_LEFT" = "0" ]; then
  pass "E5: account erasure removes the user's sensitive details with their transactions"
else
  fail "E5: erasure with sensitive details failed (rc=$E5_E_RC left=$E5_E_LEFT $(tail -2 $ARTIFACT_DIR/pfe_e5e.log | tr '\n' ' '))"
fi
rm -f $ARTIFACT_DIR/pfe_e5e.log

# ===========================================================================
# OneLedger 3.0 E7: utility receipts (20261230000000_utility_receipts).
# ===========================================================================
echo "=== OneLedger 3.0 E7: utility receipts ==="
E7_ACCT="00000000-0000-0000-0000-0000000071a1"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.accounts (id, workspace_id, name, provider, currency) values ('$E7_ACCT', '$WORKSPACE_A', 'E7 acct', 'mtn_momo', 'RWF');" >/dev/null
e7_tx() { # nn type amount minutes_ago [direction]
  local dir="${5:-out}"
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
    insert into public.momo_messages (id, raw_message, processing_status) values ('00000000-0000-0000-0000-0000000072$1', 'e7-$1', 'processed');
    insert into public.transactions
      (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at,
       parser_version, counterparty_name, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
    values ('00000000-0000-0000-0000-0000000073$1', '00000000-0000-0000-0000-0000000072$1', '$E7_ACCT', '$WORKSPACE_A', '$2', '$dir', 'success', $3, 0,
            now() - interval '$4 minutes', 'test', 'EUCL', 'settled', true, $( [ "$dir" = "in" ] && echo "$3" || echo "-$3" ), 0,
            '$( [ "$dir" = "in" ] && echo settled_incoming || echo settled_outgoing_with_fee )');" >/dev/null
}
E7_T() { echo "00000000-0000-0000-0000-0000000073$1"; }
E7_H() { printf '%064d' "$1"; }
e7_store() { # idx amount minutes_ago [with_token]
  local id="00000000-0000-0000-0000-0000000074$1"
  local tok="null, null, null"
  [ "${4:-1}" = "1" ] && tok="'k1', 'bm9uY2Vub25jZQ==', 'Y2lwaGVydGV4dC1ibG9iLW5vdC1hLXRva2Vu'"
  psql -d pfe_rls -t -A -F'|' -c "set role service_role; select status || '|' || created from public.store_utility_receipt('$id', '$WORKSPACE_A', 'cashpower_en', $2, 11900, '0001', '$(E7_H "$1")', now() - interval '$3 minutes', $tok);" | grep -v '^SET$'
}
E7_R() { echo "00000000-0000-0000-0000-0000000074$1"; }
e7_status() { psql -d pfe_rls -t -A -c "select status || '|' || coalesce(transaction_id::text, '-') || '|' || coalesce(matched_by, '-') || '|' || candidate_count from public.utility_receipts where id = '$(E7_R "$1")';"; }

# 1. receipt first, payment not seen yet -> unmatched; the payment arriving links it
if [ "$(e7_store 01 7101 0)" = "unmatched|true" ]; then pass "E7: a receipt with no payment yet is stored as unmatched"; else fail "E7: store wrong"; fi
e7_tx 01 merchant_payment 7101 3
if [ "$(e7_status 01)" = "matched|$(E7_T 01)|auto|1" ]; then
  pass "E7: when the MoMo payment arrives later it is linked to the waiting receipt automatically"
else
  fail "E7: late payment did not link ('$(e7_status 01)')"
fi

# 2. payment first, then receipt -> matched immediately
e7_tx 02 merchant_payment 7102 20
if [ "$(e7_store 02 7102 0)" = "matched|true" ] && [ "$(e7_status 02)" = "matched|$(E7_T 02)|auto|1" ]; then
  pass "E7: a receipt arriving after its payment links at once"
else
  fail "E7: receipt-after-payment wrong ('$(e7_status 02)')"
fi

# 3. idempotent re-delivery
if [ "$(e7_store 02 7102 0)" = "matched|false" ] && [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.utility_receipts where vendor_ref_hash = '$(E7_H 02)';")" = "1" ]; then
  pass "E7: a re-delivered receipt (same vendor reference) creates nothing new"
else
  fail "E7: duplicate handling wrong"
fi

# 4. what is NOT a candidate: person-to-person send, wrong amount, outside the window, already claimed
e7_tx 03 send_money 7103 5
e7_tx 04 merchant_payment 7104 5
e7_tx 05 merchant_payment 7103 3000
e7_store 03 7103 0 >/dev/null
if [ "$(e7_status 03)" = "unmatched|-|-|0" ]; then
  pass "E7: a send-money, a different amount and a payment days earlier are never matched"
else
  fail "E7: wrongly matched ('$(e7_status 03)')"
fi
e7_store 04 7101 0 >/dev/null
if [ "$(e7_status 04)" = "unmatched|-|-|0" ]; then
  pass "E7: a payment already claimed by another receipt is not offered again"
else
  fail "E7: claimed payment re-matched ('$(e7_status 04)')"
fi

# 5. two plausible payments -> ambiguous; the user chooses; the second receipt takes the other
e7_tx 06 merchant_payment 7105 30
e7_tx 07 merchant_payment 7105 10
e7_store 05 7105 0 >/dev/null
if [ "$(e7_status 05)" = "ambiguous|-|-|2" ]; then
  pass "E7: two plausible payments make the receipt ambiguous (never a guess)"
else
  fail "E7: ambiguity wrong ('$(e7_status 05)')"
fi
if as_user "$USER_A" "select public.confirm_utility_receipt('$(E7_R 05)', '$(E7_T 06)');" >/dev/null 2>&1 && [ "$(e7_status 05)" = "matched|$(E7_T 06)|user|2" ]; then
  pass "E7: the user confirms which payment it was"
else
  fail "E7: confirm wrong ('$(e7_status 05)')"
fi

# 6. guards on user actions
e7_tx 08 merchant_payment 7106 5
e7_store 06 7107 0 >/dev/null
e7_denied() { # label user sql
  if as_user "$2" "$3" >/dev/null 2>&1; then fail "E7: allowed: $1"; else pass "E7: refused: $1"; fi
}
e7_denied "confirming a payment of a different amount" "$USER_A" "select public.confirm_utility_receipt('$(E7_R 06)', '$(E7_T 08)');"
e7_denied "confirming an already-claimed payment" "$USER_A" "select public.confirm_utility_receipt('$(E7_R 06)', '$(E7_T 06)');"
e7_denied "another workspace confirming" "$USER_B" "select public.confirm_utility_receipt('$(E7_R 06)', '$(E7_T 08)');"
e7_denied "ignoring or unlinking from another workspace" "$USER_B" "select public.ignore_utility_receipt('$(E7_R 06)');"

# 7. unlink a wrong auto-match: it is not silently re-linked
as_user "$USER_A" "select public.unlink_utility_receipt('$(E7_R 02)');" >/dev/null
e7_tx 09 merchant_payment 7102 10
if [ "$(e7_status 02)" = "unmatched|-|-|0" ]; then
  pass "E7: un-linking a wrong match frees the payment and does not re-link behind the user's back"
else
  fail "E7: unlink wrong ('$(e7_status 02)')"
fi
as_user "$USER_A" "select public.confirm_utility_receipt('$(E7_R 02)', '$(E7_T 09)');" >/dev/null
if [ "$(e7_status 02)" = "matched|$(E7_T 09)|user|0" ]; then
  pass "E7: the user can re-link to the right payment"
else
  fail "E7: relink wrong ('$(e7_status 02)')"
fi

# 8. ignore
as_user "$USER_A" "select public.ignore_utility_receipt('$(E7_R 06)');" >/dev/null
if [ "$(psql -d pfe_rls -t -A -c "select status from public.utility_receipts where id = '$(E7_R 06)';")" = "ignored" ]; then
  pass "E7: a receipt can be ignored"
else
  fail "E7: ignore wrong"
fi

# 9. privacy: the ciphertext is invisible to clients; nothing but the last 4 of the meter is stored
E7_COLS="$(psql -d pfe_rls -t -A -c "select string_agg(column_name, ',') from information_schema.column_privileges where table_schema = 'public' and table_name = 'utility_receipts' and grantee = 'authenticated' and privilege_type = 'SELECT';")"
if echo "$E7_COLS" | grep -q "token_" ; then
  fail "E7: a token column is selectable by authenticated ($E7_COLS)"
else
  pass "E7: authenticated has no privilege on any token column of utility_receipts"
fi
if as_user "$USER_A" "select token_ciphertext from public.utility_receipts limit 1;" >/dev/null 2>&1; then
  fail "E7: authenticated selected token_ciphertext"
else
  pass "E7: selecting token_ciphertext as a client fails"
fi
E7_OWN="$(as_user "$USER_A" "select count(*) from public.utility_receipts;" | tail -1)"
E7_OTHER="$(as_user "$USER_B" "select count(*) from public.utility_receipts;" | tail -1)"
if [ "$E7_OWN" -ge 5 ] && [ "$E7_OTHER" = "0" ]; then
  pass "E7: a member sees their workspace's receipts; another workspace sees none (RLS)"
else
  fail "E7: RLS wrong (own=$E7_OWN other=$E7_OTHER)"
fi
E7_SVC="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated','public.store_utility_receipt(uuid,uuid,text,bigint,bigint,text,text,timestamptz,text,text,text)','EXECUTE') or has_function_privilege('authenticated','public._link_utility_receipt(uuid)','EXECUTE');")"
if [ "$E7_SVC" = "false" ] || [ "$E7_SVC" = "f" ]; then
  pass "E7: clients cannot call the ingest or the internal linking functions"
else
  fail "E7: ingest/link functions callable by authenticated"
fi

# 11. a failing link must never fail the payment's own insert
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.store_utility_receipt('00000000-0000-0000-0000-0000000074f1', '$WORKSPACE_A', 'cashpower_en', 7777, 1000, null, '$(E7_H 99)', now(), null, null, null);" >/dev/null
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
    insert into public.momo_messages (id, raw_message, processing_status) values ('00000000-0000-0000-0000-0000000072f1', 'e7-f1', 'processed');
    insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
    values ('00000000-0000-0000-0000-0000000073f1', '00000000-0000-0000-0000-0000000072f1', '$E7_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 7777, 0, now(), 'test', 'EUCL', 'settled', true, -7777, 0, 'settled_outgoing_with_fee');" >/dev/null 2>&1; then
  pass "E7: inserting a payment that a receipt is waiting for succeeds (linking is best-effort)"
else
  fail "E7: the payment insert failed"
fi

# 12. audit + erasure
E7_AUD="$(psql -d pfe_rls -t -A -c "select string_agg(event_type, ',' order by event_type collate \"C\") from (select distinct event_type from public.space_audit_events where workspace_id = '$WORKSPACE_A' and event_type like 'utility_receipt.%') x;")"
if [ "$E7_AUD" = "utility_receipt.confirmed,utility_receipt.ignored,utility_receipt.unlinked" ]; then
  pass "E7: confirm, unlink and ignore are each audited"
else
  fail "E7: audit wrong ('$E7_AUD')"
fi
E7_E_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('e7-erase@example.com') returning id;" | head -1)"
E7_E_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id=w.id where m.user_id='$E7_E_U' and w.kind='personal';" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency) values ('00000000-0000-0000-0000-0000000071e1', '$E7_E_WS', 'E7 erase', 'mtn_momo', 'RWF');
  insert into public.momo_messages (id, raw_message, processing_status) values ('00000000-0000-0000-0000-0000000072e1', 'e7e', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
  values ('00000000-0000-0000-0000-0000000073e1', '00000000-0000-0000-0000-0000000072e1', '00000000-0000-0000-0000-0000000071e1', '$E7_E_WS', 'merchant_payment', 'out', 'success', 5000, 0, now(), 'test', 'EUCL', 'settled', true, -5000, 0, 'settled_outgoing_with_fee');
  set role service_role;
  select public.store_utility_receipt('00000000-0000-0000-0000-0000000074e1', '$E7_E_WS', 'tokeni_rw', 5000, 11900, '0002', '$(E7_H 98)', now(), 'k1', 'bm9uY2Vub25jZQ==', 'Y2lwaGVydGV4dC1ibG9iLW5vdC1hLXRva2Vu');" >/dev/null
# 10. reveal through a matched receipt (fresh user: the reveal limit is per user)
E7_REV="$(as_user "$E7_E_U" "select source || '|' || row_id || '|' || key_id from public.reveal_transaction_sensitive_detail('00000000-0000-0000-0000-0000000073e1');" | tail -1)"
if [ "$E7_REV" = "receipt|00000000-0000-0000-0000-0000000074e1|k1" ]; then
  pass "E7: the token of a matched receipt is revealed through the audited path and names its source row"
else
  fail "E7: receipt reveal wrong ('$E7_REV')"
fi
e7_denied "another workspace revealing a receipt token" "$USER_B" "select * from public.reveal_transaction_sensitive_detail('00000000-0000-0000-0000-0000000073e1');"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (id, raw_message, processing_status) values ('00000000-0000-0000-0000-0000000072e2', 'e7e2', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
  values ('00000000-0000-0000-0000-0000000073e2', '00000000-0000-0000-0000-0000000072e2', '00000000-0000-0000-0000-0000000071e1', '$E7_E_WS', 'merchant_payment', 'out', 'success', 6100, 0, now(), 'test', 'EUCL', 'settled', true, -6100, 0, 'settled_outgoing_with_fee');
  set role service_role;
  select public.store_utility_receipt('00000000-0000-0000-0000-0000000074e2', '$E7_E_WS', 'cashpower_en', 6100, 1000, null, '$(E7_H 97)', now(), null, null, null);" >/dev/null
if as_user "$E7_E_U" "select * from public.reveal_transaction_sensitive_detail('00000000-0000-0000-0000-0000000073e2');" >/dev/null 2>$ARTIFACT_DIR/pfe_e7n.log; then
  fail "E7: revealed a token that was never captured"
elif grep -q "sensitive_detail_not_found" $ARTIFACT_DIR/pfe_e7n.log; then
  pass "E7: a matched receipt with no captured token reveals nothing (generic not-found)"
else
  fail "E7: unexpected error for token-less receipt: $(cat $ARTIFACT_DIR/pfe_e7n.log)"
fi
rm -f $ARTIFACT_DIR/pfe_e7n.log

set +e
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.execute_account_deletion('$E7_E_U');" > $ARTIFACT_DIR/pfe_e7e.log 2>&1
E7_E_RC=$?
set -e
E7_E_LEFT="$(psql -d pfe_rls -t -A -c "select count(*) from public.utility_receipts where workspace_id = '$E7_E_WS';")"
if [ "$E7_E_RC" = "0" ] && [ "$E7_E_LEFT" = "0" ]; then
  pass "E7: account erasure removes the user's receipts (even matched ones) with their transactions"
else
  fail "E7: erasure with receipts failed (rc=$E7_E_RC left=$E7_E_LEFT $(tail -2 $ARTIFACT_DIR/pfe_e7e.log | tr '\n' ' '))"
fi
rm -f $ARTIFACT_DIR/pfe_e7e.log

# --- E7: scrub_utility_tokens (20261231000000) --------------------------------
S7_ACCT="00000000-0000-0000-0000-0000000075a1"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency) values ('$S7_ACCT', '$WORKSPACE_A', 'S7 acct', 'mtn_momo', 'RWF');
  insert into public.momo_messages (id, raw_message, processing_status) values
    ('00000000-0000-0000-0000-0000000076a1', 'Your payment of 100 RWF to EUCL with token 0000-1111-2222-3333-4444 was completed', 'processed'),
    ('00000000-0000-0000-0000-0000000076a2', 'Your payment of 100 RWF to KMLVIO SHOP 093011 was completed', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, counterparty_reference, metadata, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
  values
   ('00000000-0000-0000-0000-0000000077a1','00000000-0000-0000-0000-0000000076a1','$S7_ACCT','$WORKSPACE_A','merchant_payment','out','success',100,0,now(),'test','EUCL with token 0000-1111-2222-3333-4444','00001111222233334444','{\"original_counterparty_name\":\"EUCL with token 0000-1111-2222-3333-4444\"}','settled',true,-100,0,'settled_outgoing_with_fee'),
   ('00000000-0000-0000-0000-0000000077a2','00000000-0000-0000-0000-0000000076a2','$S7_ACCT','$WORKSPACE_A','merchant_payment','out','success',100,0,now(),'test','KMLVIO CENTER AND MILK ZONE SHOP','093011','{\"original_counterparty_name\":\"KMLVIO CENTER AND MILK ZONE SHOP\"}','settled',true,-100,0,'settled_outgoing_with_fee');" >/dev/null
S7_DRY="$(psql -d pfe_rls -t -A -c "set role service_role; select public.scrub_utility_tokens(true)->>'transaction_labels';" | grep -v '^SET$')"
S7_BEFORE="$(psql -d pfe_rls -t -A -c "select counterparty_name from public.transactions where id = '00000000-0000-0000-0000-0000000077a1';")"
if [ "$S7_DRY" = "1" ] && [ "$S7_BEFORE" = "EUCL with token 0000-1111-2222-3333-4444" ]; then
  pass "E7 scrub: a dry run counts the leaky label and changes nothing"
else
  fail "E7 scrub: dry run wrong (count='$S7_DRY' label='$S7_BEFORE')"
fi
psql -d pfe_rls -t -A -c "set role service_role; select public.scrub_utility_tokens(false);" >/dev/null
S7_AFTER="$(psql -d pfe_rls -t -A -c "select coalesce(counterparty_name,'-') || '|' || coalesce(counterparty_reference,'-') || '|' || (metadata->>'original_counterparty_name') from public.transactions where id = '00000000-0000-0000-0000-0000000077a1';")"
S7_RAW="$(psql -d pfe_rls -t -A -c "select raw_message from public.momo_messages where id = '00000000-0000-0000-0000-0000000076a1';")"
S7_OK="$(psql -d pfe_rls -t -A -c "select counterparty_name || '|' || counterparty_reference from public.transactions where id = '00000000-0000-0000-0000-0000000077a2';")"
if [ "$S7_AFTER" = "EUCL|-|EUCL" ] && ! echo "$S7_RAW" | grep -q "0000-1111" && [ "$S7_OK" = "KMLVIO CENTER AND MILK ZONE SHOP|093011" ]; then
  pass "E7 scrub: tokens are removed from labels, references, metadata and raw evidence; ordinary rows are untouched"
else
  fail "E7 scrub: apply wrong (after='$S7_AFTER' raw='$S7_RAW' ordinary='$S7_OK')"
fi
S7_AGAIN="$(psql -d pfe_rls -t -A -c "set role service_role; select (public.scrub_utility_tokens(true)->>'transaction_labels') || '|' || (public.scrub_utility_tokens(true)->>'momo_messages');" | grep -v '^SET$')"
if [ "$S7_AGAIN" = "0|0" ]; then
  pass "E7 scrub: running it again finds nothing (idempotent)"
else
  fail "E7 scrub: not idempotent ('$S7_AGAIN')"
fi
S7_PRIV="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated','public.scrub_utility_tokens(boolean)','EXECUTE');")"
if [ "$S7_PRIV" = "false" ] || [ "$S7_PRIV" = "f" ]; then
  pass "E7 scrub: clients cannot run the scrub"
else
  fail "E7 scrub: callable by authenticated"
fi

# --- E7 end to end: real processor + real encryption + real DB + real reveal ---
# Needs Deno (the CI migration job has it; a developer machine may not).
if command -v deno >/dev/null 2>&1; then
  E7E_OUT="$(E2E_DB=pfe_rls deno run -A supabase/migrations/tests/e2e_utility_receipts.ts 2>&1)" && E7E_RC=0 || E7E_RC=$?
  while IFS= read -r line; do
    case "$line" in
      PASS:*) pass "E7 e2e: ${line#PASS: }" ;;
      FAIL:*) fail "E7 e2e: ${line#FAIL: }" ;;
    esac
  done < <(echo "$E7E_OUT" | grep -E '^(PASS|FAIL):')
  if [ "$E7E_RC" != "0" ] && ! echo "$E7E_OUT" | grep -q '^FAIL:'; then
    fail "E7 e2e: the end-to-end script crashed: $(echo "$E7E_OUT" | tail -3 | tr '\n' ' ')"
  fi
else
  echo "SKIP: E7 end-to-end (deno not installed)"
fi

# ===========================================================================
# Two-tenant isolation sweep (two_tenant_isolation.sql). Catalog-driven, so a
# table added later is covered without a new hand-written case. Runs in its own
# disposable database: it plants rows in every workspace-scoped table and
# defines a `tt` schema, neither of which any other test should ever see.
# ===========================================================================
# These checks are about an ENROLLED user at aal1 versus aal2, so USER_A owns a verified factor
# again for exactly this section and the wallet lifecycle that follows (removed below).
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "insert into auth.mfa_factors (user_id, status) values ('$USER_A', 'verified');"
echo "=== Phase 1 assurance and snapshot contracts ==="
if as_user_aal "$USER_A" "aal1" "select public.require_sensitive_assurance();" >/dev/null 2>&1; then
  fail "Phase 1: enrolled AAL1 passed the sensitive execution boundary"
else pass "Phase 1: enrolled AAL1 is refused at the SQL boundary"; fi
if as_user_aal "$USER_A" "aal2" "select public.require_sensitive_assurance();" >/dev/null 2>&1; then
  pass "Phase 1: enrolled AAL2 passes the sensitive execution boundary"
else fail "Phase 1: AAL2 incorrectly refused"; fi
P1_SNAPSHOT="$(as_user "$USER_B" "select jsonb_typeof(public.sync_financial_snapshot_page(null, 1)->'rows');")"
if [ "$P1_SNAPSHOT" = "array" ]; then pass "Phase 1: snapshot has an explicit rows envelope"; else fail "Phase 1: invalid snapshot envelope"; fi
P1_FOREIGN="$(as_user "$USER_B" "select jsonb_array_length(public.sync_visible_transaction_ids(array['00000000-0000-0000-0000-0000000000d3']::uuid[]));")"
if [ "$P1_FOREIGN" = "0" ]; then pass "Phase 1: visibility validation cannot disclose another tenant's id"; else fail "Phase 1: foreign id disclosed"; fi
P1_ANON="$(psql -d pfe_rls -t -A -c "select has_function_privilege('anon','public.sync_financial_snapshot_page(uuid,integer)','execute') or has_function_privilege('anon','public.sync_visible_transaction_ids(uuid[])','execute') or has_function_privilege('anon','public.create_supported_wallet(uuid,text,text,text)','execute');")"
if [ "$P1_ANON" = "f" ]; then pass "Phase 1: anonymous snapshot/wallet execution denied"; else fail "Phase 1: anonymous execution exposed"; fi

P1_WALLET="$(as_user_aal "$USER_A" "aal2" "select public.create_supported_wallet('$WORKSPACE_A','Phase 1 USD wallet','bank','USD');" | tail -1)"
if as_user_aal "$USER_A" "aal2" "select public.set_default_wallet('$WORKSPACE_A','$P1_WALLET');" >/dev/null 2>&1; then
  pass "Phase 1: owner creates a sourced USD wallet and sets its default atomically"
else fail "Phase 1: owner wallet workflow failed"; fi
P1_DEFAULTS="$(psql -d pfe_rls -t -A -c "select count(*) from public.accounts where workspace_id='$WORKSPACE_A' and is_primary;")"
if [ "$P1_DEFAULTS" = "1" ]; then pass "Phase 1: default selection leaves exactly one default"; else fail "Phase 1: invalid default count"; fi
if as_user "$USER_B" "select public.set_default_wallet('$WORKSPACE_A','$P1_WALLET');" >/dev/null 2>&1; then
  fail "Phase 1: foreign user changed a default wallet"
else pass "Phase 1: foreign wallet mutation refused"; fi
if as_user_aal "$USER_A" "aal1" "select public.create_supported_wallet('$WORKSPACE_A','Denied wallet','cash','RWF');" >/dev/null 2>&1; then
  fail "Phase 1: enrolled AAL1 created a wallet"
else pass "Phase 1: enrolled AAL1 wallet mutation refused"; fi

echo "=== Wallet lifecycle ==="
as_user_aal "$USER_A" "aal2" "select public.manage_wallet('$WORKSPACE_A','$P1_WALLET','rename','Renamed wallet'); select public.manage_wallet('$WORKSPACE_A','$P1_WALLET','archive');" >/dev/null
WALLET_ARCHIVED="$(psql -d pfe_rls -t -A -c "select count(*) from public.accounts where id='$P1_WALLET' and name='Renamed wallet' and not is_active and not is_primary and archived_at is not null;")"
if [ "$WALLET_ARCHIVED" = "1" ]; then pass "Wallet lifecycle: rename and archive preserve wallet identity and clear default"; else fail "Wallet lifecycle: incorrect archived state"; fi
if as_user_aal "$USER_A" "aal2" "select public.set_default_wallet('$WORKSPACE_A','$P1_WALLET');" >/dev/null 2>&1; then
  fail "Wallet lifecycle: archived wallet became default"
else pass "Wallet lifecycle: default selection refuses archived wallets"; fi
if as_user "$USER_B" "select public.manage_wallet('$WORKSPACE_A','$P1_WALLET','restore');" >/dev/null 2>&1; then
  fail "Wallet lifecycle: foreign user restored wallet"
else pass "Wallet lifecycle: foreign user cannot restore wallet"; fi
if as_user_aal "$USER_A" "aal1" "select public.manage_wallet('$WORKSPACE_A','$P1_WALLET','restore');" >/dev/null 2>&1; then
  fail "Wallet lifecycle: enrolled AAL1 restored wallet"
else pass "Wallet lifecycle: enrolled AAL1 cannot restore wallet"; fi
as_user_aal "$USER_A" "aal2" "select public.manage_wallet('$WORKSPACE_A','$P1_WALLET','restore');" >/dev/null
WALLET_RESTORED="$(psql -d pfe_rls -t -A -c "select count(*) from public.accounts where id='$P1_WALLET' and name='Renamed wallet' and is_active and not is_primary and archived_at is null;")"
if [ "$WALLET_RESTORED" = "1" ]; then pass "Wallet lifecycle: restore reactivates the same wallet without making it default"; else fail "Wallet lifecycle: incorrect restored state"; fi
WALLET_ANON="$(psql -d pfe_rls -t -A -c "select has_function_privilege('anon','public.manage_wallet(uuid,uuid,text,text)','execute');")"
if [ "$WALLET_ANON" = "f" ]; then pass "Wallet lifecycle: anonymous execution denied"; else fail "Wallet lifecycle: anonymous execution exposed"; fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "delete from auth.mfa_factors where user_id = '$USER_A';"

echo "=== Native goal contributions ==="
NATIVE_GOAL="00000000-0000-4000-8000-000000097001"
NATIVE_GOAL_OP="00000000-0000-4000-8000-000000097002"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.financial_goals (id,workspace_id,goal_type,name,currency,target_amount_minor) values ('$NATIVE_GOAL','$R_MATRIX_HH','general_savings','Native goal','USD',5000);" >/dev/null
native_goal_call() { as_user "$1" "select public.record_goal_contribution('$2','$3','$NATIVE_GOAL','$4',$5,date '2026-11-18');"; }
NATIVE_FIRST="$(native_goal_call "$R_MEMBER_USER" "$NATIVE_GOAL_OP" "$R_MATRIX_HH" "USD" 1234)"
NATIVE_RETRY="$(native_goal_call "$R_MEMBER_USER" "$NATIVE_GOAL_OP" "$R_MATRIX_HH" "USD" 1234)"
NATIVE_TOTAL="$(psql -d pfe_rls -t -A -c "select current_amount_minor || '|' || (select count(*) from public.goal_contributions where goal_id='$NATIVE_GOAL' and created_by='$R_MEMBER_USER') from public.financial_goals where id='$NATIVE_GOAL';")"
if [ "$NATIVE_FIRST|$NATIVE_RETRY|$NATIVE_TOTAL" = "recorded|replayed|1234|1" ]; then
  pass "Native goals: member records exact USD minor units; retry does not add a contribution"
else fail "Native goals: unexpected first/retry/total result: $NATIVE_FIRST|$NATIVE_RETRY|$NATIVE_TOTAL"; fi
if native_goal_call "$R_MEMBER_USER" "$NATIVE_GOAL_OP" "$R_MATRIX_HH" "USD" 1235 >/dev/null 2>&1; then
  fail "Native goals: changed retry payload accepted"
else pass "Native goals: edited retry payload refused"; fi
if native_goal_call "$R_VIEWER_USER" "$NATIVE_GOAL_OP" "$R_MATRIX_HH" "USD" 1234 >/dev/null 2>&1; then
  fail "Native goals: viewer replay accepted"
else pass "Native goals: viewer cannot record or replay a contribution"; fi
if native_goal_call "$USER_A" "00000000-0000-4000-8000-000000097003" "$WORKSPACE_A" "USD" 1 >/dev/null 2>&1; then
  fail "Native goals: goal from another Space accepted"
else pass "Native goals: goal must belong to the supplied Space"; fi
if native_goal_call "$R_MEMBER_USER" "00000000-0000-4000-8000-000000097003" "$R_MATRIX_HH" "RWF" 1234 >/dev/null 2>&1; then
  fail "Native goals: currency mismatch accepted"
else pass "Native goals: currency mismatch refused"; fi
native_goal_call "$R_MEMBER_USER" "00000000-0000-4000-8000-000000097004" "$R_MATRIX_HH" "USD" 2 >/dev/null &
NATIVE_PID1=$!
native_goal_call "$R_MEMBER_USER" "00000000-0000-4000-8000-000000097005" "$R_MATRIX_HH" "USD" 3 >/dev/null &
NATIVE_PID2=$!
wait "$NATIVE_PID1"
wait "$NATIVE_PID2"
NATIVE_TOTAL="$(psql -d pfe_rls -t -A -c "select current_amount_minor || '|' || (select sum(amount_minor) from public.goal_contributions where goal_id='$NATIVE_GOAL') from public.financial_goals where id='$NATIVE_GOAL';")"
if [ "$NATIVE_TOTAL" = "1239|1239" ]; then pass "Native goals: concurrent contributions both appear in the authoritative total"; else fail "Native goals: incorrect concurrent total '$NATIVE_TOTAL'"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.goal_contributions where goal_id='$NATIVE_GOAL'; update public.financial_goals set status='archived' where id='$NATIVE_GOAL';" >/dev/null
NATIVE_RETRY="$(native_goal_call "$R_MEMBER_USER" "$NATIVE_GOAL_OP" "$R_MATRIX_HH" "USD" 1234)"
NATIVE_TOTAL="$(psql -d pfe_rls -t -A -c "select current_amount_minor from public.financial_goals where id='$NATIVE_GOAL';")"
if [ "$NATIVE_RETRY|$NATIVE_TOTAL" = "replayed|0" ]; then pass "Native goals: replay cannot resurrect a removed contribution"; else fail "Native goals: replay changed an archived goal"; fi
if native_goal_call "$R_MEMBER_USER" "00000000-0000-4000-8000-000000097006" "$R_MATRIX_HH" "USD" 100 >/dev/null 2>&1; then
  fail "Native goals: new contribution recorded on archived goal"
else pass "Native goals: archived goals refuse new contributions"; fi
NATIVE_ANON="$(psql -d pfe_rls -t -A -c "select has_function_privilege('anon','public.record_goal_contribution(uuid,uuid,uuid,text,bigint,date)','execute');")"
if [ "$NATIVE_ANON" = "f" ]; then pass "Native goals: anonymous execution denied"; else fail "Native goals: anonymous execution exposed"; fi

echo "=== Native goal management through existing policies ==="
GM_ID="00000000-0000-4000-8000-000000097010"
GM_CREATE="insert into public.financial_goals (id,workspace_id,created_by,goal_type,name,currency,target_amount_minor) values ('$GM_ID','$R_MATRIX_HH','$USER_A','general_savings','Managed goal','EUR',12345) returning id;"
if as_user "$R_VIEWER_USER" "$GM_CREATE" >/dev/null 2>&1; then fail "Goal management: viewer created a goal"; else pass "Goal management: viewer cannot create a goal"; fi
GM_CREATED="$(as_user "$USER_A" "$GM_CREATE")"
if [ "$GM_CREATED" = "$GM_ID" ]; then pass "Goal management: manager can create a Space-scoped goal"; else fail "Goal management: goal creation failed"; fi
if as_user "$USER_A" "$GM_CREATE" >/dev/null 2>&1; then fail "Goal management: repeated goal UUID created another row"; else pass "Goal management: repeated goal UUID cannot create duplicates"; fi
GM_ENTRY_MINE="00000000-0000-4000-8000-000000097011"
GM_ENTRY_OTHER="00000000-0000-4000-8000-000000097012"
as_user "$R_MEMBER_USER" "insert into public.goal_contributions (id,goal_id,workspace_id,amount_minor,created_by) values ('$GM_ENTRY_MINE','$GM_ID','$R_MATRIX_HH',125,'$R_MEMBER_USER');" >/dev/null
as_user "$USER_A" "insert into public.goal_contributions (id,goal_id,workspace_id,amount_minor,created_by) values ('$GM_ENTRY_OTHER','$GM_ID','$R_MATRIX_HH',375,'$USER_A');" >/dev/null
GM_UNAUTHORIZED="$(as_user "$R_MEMBER_USER" "with removed as (delete from public.goal_contributions where workspace_id='$R_MATRIX_HH' and goal_id='$GM_ID' and id='$GM_ENTRY_OTHER' returning id) select count(*) from removed;")"
if [ "$GM_UNAUTHORIZED" = "0" ]; then pass "Goal management: member cannot remove a different person's contribution"; else fail "Goal management: unauthorized contribution removed"; fi
GM_REMOVED="$(as_user "$R_MEMBER_USER" "delete from public.goal_contributions where workspace_id='$R_MATRIX_HH' and goal_id='$GM_ID' and id='$GM_ENTRY_MINE' returning id;")"
GM_TOTAL="$(psql -d pfe_rls -t -A -c "select current_amount_minor from public.financial_goals where id='$GM_ID';")"
if [ "$GM_REMOVED|$GM_TOTAL" = "$GM_ENTRY_MINE|375" ]; then pass "Goal management: contributor can remove their entry and the trigger recomputes the total"; else fail "Goal management: removal or total incorrect"; fi
as_user "$USER_A" "update public.financial_goals set status='completed',completed_at=now() where id='$GM_ID';" >/dev/null
GM_ARCHIVE="update public.financial_goals set status='archived',completed_at=null where workspace_id='$R_MATRIX_HH' and id='$GM_ID' returning id;"
GM_VIEWER_ARCHIVE="$(as_user "$R_VIEWER_USER" "with archived as (${GM_ARCHIVE%;}) select count(*) from archived;")"
if [ "$GM_VIEWER_ARCHIVE" = "0" ]; then pass "Goal management: viewer cannot archive"; else fail "Goal management: viewer archived the goal"; fi
GM_ARCHIVED="$(as_user "$USER_A" "$GM_ARCHIVE")"
GM_HISTORY="$(as_user "$R_VIEWER_USER" "select count(*) from public.goal_contributions where workspace_id='$R_MATRIX_HH' and goal_id='$GM_ID';")"
if [ "$GM_ARCHIVED|$GM_HISTORY" = "$GM_ID|1" ]; then pass "Goal management: archive supports completed goals and leaves history readable"; else fail "Goal management: archive failed or removed history"; fi

echo "=== Native budget allocation editing ==="
NATIVE_BUDGET="00000000-0000-4000-8000-000000098001"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.budgets (id,workspace_id,name,currency,period_start,period_end,income_amount_minor,normalized_monthly_income_minor,normalized_annual_income_minor,income_frequency) values ('$NATIVE_BUDGET','$R_MATRIX_HH','Native allocation budget','EUR','2026-11-01','2026-11-30',101,101,1212,'monthly');
insert into public.budget_allocations (budget_id,workspace_id,allocation_type,percentage,target_amount_minor) select '$NATIVE_BUDGET','$R_MATRIX_HH',t,25,case when t='ESSENTIALS' then 26 else 25 end from unnest(array['ESSENTIALS','INVESTING','EMERGENCY','WANTS']) t;
update public.budgets set status='active', activated_at=now() where id='$NATIVE_BUDGET';" >/dev/null
NB_LOOKUP="public.edit_budget_allocations('$R_MATRIX_HH','$NATIVE_BUDGET')"
NB_REV="$(as_user "$USER_A" "select $NB_LOOKUP->>'revision';")"
NB_PLAN='{"ESSENTIALS":10.25,"INVESTING":20.25,"EMERGENCY":30.25,"WANTS":39.25}'
NB_CALL="public.edit_budget_allocations('$R_MATRIX_HH','$NATIVE_BUDGET','$NB_REV','$NB_PLAN'"
NB_PREVIEW="$(as_user "$USER_A" "select string_agg(a->>'target_minor',',' order by ord) from jsonb_array_elements($NB_CALL,false)->'allocations') with ordinality as x(a,ord);")"
if [ "$NB_PREVIEW" = "10,20,31,40" ]; then pass "Native budgets: preview distributes remainder exactly and deterministically"; else fail "Native budgets: unexpected preview '$NB_PREVIEW'"; fi
if [ "$(as_user "$USER_A" "select $NB_LOOKUP->>'revision';")" = "$NB_REV" ]; then pass "Native budgets: preview leaves persisted allocations unchanged"; else fail "Native budgets: preview changed revision"; fi
if as_user "$R_VIEWER_USER" "select $NB_CALL,true);" >/dev/null 2>&1; then fail "Native budgets: viewer edited allocations"; else pass "Native budgets: viewer denied allocation edit"; fi
if as_user "$USER_A" "select public.edit_budget_allocations('$WORKSPACE_A','$NATIVE_BUDGET');" >/dev/null 2>&1; then fail "Native budgets: cross-Space editor resolved a budget"; else pass "Native budgets: budget ID must belong to the named Space"; fi
if as_user "$USER_A" "select public.edit_budget_allocations('$R_MATRIX_HH','$NATIVE_BUDGET','$NB_REV','{"ESSENTIALS":25,"INVESTING":25,"EMERGENCY":25,"WANTS":24.99}',true);" >/dev/null 2>&1; then fail "Native budgets: accepted a non-100 active plan"; else pass "Native budgets: active allocation requires exactly 100 percent"; fi
if as_user "$USER_A" "select public.edit_budget_allocations('$R_MATRIX_HH','$NATIVE_BUDGET','$NB_REV','{"ESSENTIALS":25.001,"INVESTING":25,"EMERGENCY":25,"WANTS":24.999}',true);" >/dev/null 2>&1; then fail "Native budgets: silently rounded allocation percentages"; else pass "Native budgets: excess decimal precision refused"; fi
as_user "$USER_A" "select $NB_CALL,true);" >/dev/null
NB_AFTER="$(psql -d pfe_rls -t -A -c "select sum(percentage)||'|'||sum(target_amount_minor) from public.budget_allocations where budget_id='$NATIVE_BUDGET';")"
if [ "$NB_AFTER" = "100.00|101" ]; then pass "Native budgets: all four active allocations save atomically and total 101 minor units"; else fail "Native budgets: incorrect totals '$NB_AFTER'"; fi
if as_user "$USER_A" "select $NB_CALL,true);" >/dev/null 2>&1; then fail "Native budgets: stale revision accepted a repeat save"; else pass "Native budgets: stale save cannot overwrite the current plan"; fi
NB_NEW_REV="$(as_user "$USER_A" "select $NB_LOOKUP->>'revision';")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.budgets set normalized_monthly_income_minor=102 where id='$NATIVE_BUDGET';" >/dev/null
if as_user "$USER_A" "select public.edit_budget_allocations('$R_MATRIX_HH','$NATIVE_BUDGET','$NB_NEW_REV','$NB_PLAN',true);" >/dev/null 2>&1; then fail "Native budgets: stale income accepted"; else pass "Native budgets: income change invalidates the old preview"; fi
as_user "$USER_A" "select public.grant_space_capability('$R_MATRIX_HH','$R_MEMBER_USER','budget.manage');" >/dev/null
NB_RACE_REV="$(as_user "$R_MEMBER_USER" "select $NB_LOOKUP->>'revision';")"
if [ -n "$NB_RACE_REV" ]; then pass "Native budgets: delegated budget.manage can load the editor"; else fail "Native budgets: delegate cannot edit"; fi
NB_OTHER_PLAN='{"ESSENTIALS":50,"INVESTING":20,"EMERGENCY":10,"WANTS":20}'
as_user "$R_MEMBER_USER" "select public.edit_budget_allocations('$R_MATRIX_HH','$NATIVE_BUDGET','$NB_RACE_REV','$NB_PLAN',true);" >"$ARTIFACT_DIR/native_budget_race_a.log" 2>&1 &
NB_RACE_A=$!
as_user "$USER_A" "select public.edit_budget_allocations('$R_MATRIX_HH','$NATIVE_BUDGET','$NB_RACE_REV','$NB_OTHER_PLAN',true);" >"$ARTIFACT_DIR/native_budget_race_b.log" 2>&1 &
NB_RACE_B=$!
NB_WINS=0
if wait "$NB_RACE_A"; then NB_WINS=$((NB_WINS + 1)); fi
if wait "$NB_RACE_B"; then NB_WINS=$((NB_WINS + 1)); fi
NB_RACE_TOTAL="$(psql -d pfe_rls -t -A -c "select sum(target_amount_minor) from public.budget_allocations where budget_id='$NATIVE_BUDGET';")"
if [ "$NB_WINS|$NB_RACE_TOTAL" = "1|102" ]; then pass "Native budgets: simultaneous edits accept one revision and preserve the exact total"; else fail "Native budgets: wrong concurrent outcome '$NB_WINS|$NB_RACE_TOTAL'"; fi
if [ "$(psql -d pfe_rls -t -A -c "select has_function_privilege('anon','public.edit_budget_allocations(uuid,uuid,text,jsonb,boolean)','execute');")" = "f" ]; then pass "Native budgets: anonymous execute denied"; else fail "Native budgets: anonymous execute exposed"; fi

echo "=== Native budget lifecycle ==="
BD1="00000000-0000-4000-8000-000000099001"
BD2="00000000-0000-4000-8000-000000099002"
BD_BAD="00000000-0000-4000-8000-000000099003"
BD_PLAN='{"ESSENTIALS":50,"INVESTING":15,"EMERGENCY":5,"WANTS":30}'
BD_PARTIAL='{"ESSENTIALS":50,"INVESTING":15,"EMERGENCY":5,"WANTS":20}'
bd_create() { as_user "$1" "select public.create_budget_draft('$2','$R_MATRIX_HH','Native draft','USD','2026-11-01','2026-11-30',101,'weekly','$3');"; }
if bd_create "$R_VIEWER_USER" "$BD_BAD" "$BD_PLAN" >/dev/null 2>&1; then fail "Budget lifecycle: viewer created a budget"; else pass "Budget lifecycle: viewer cannot create"; fi
if bd_create "$USER_A" "$BD_BAD" '{"ESSENTIALS":100}' >/dev/null 2>&1; then fail "Budget lifecycle: invalid allocation accepted"; fi
BD_ORPHANS="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.budgets where id='$BD_BAD') + (select count(*) from public.budget_allocations where budget_id='$BD_BAD');")"
if [ "$BD_ORPHANS" = "0" ]; then pass "Budget lifecycle: failed creation rolls back both tables"; else fail "Budget lifecycle: orphaned draft"; fi
BD_CREATED="$(bd_create "$R_MEMBER_USER" "$BD1" "$BD_PLAN")"
BD_RETRY="$(bd_create "$R_MEMBER_USER" "$BD1" "$BD_PLAN")"
BD_FACTS="$(psql -d pfe_rls -t -A -c "select status||'|'||normalized_monthly_income_minor||'|'||normalized_annual_income_minor||'|'||(select count(*)||'|'||sum(target_amount_minor) from public.budget_allocations where budget_id='$BD1') from public.budgets where id='$BD1';")"
if [ "$BD_CREATED|$BD_RETRY|$BD_FACTS" = "$BD1|$BD1|draft|438|5252|4|438" ]; then pass "Budget lifecycle: delegated creation saves a complete draft and replays with exact normalized amounts"; else fail "Budget lifecycle: incorrect draft '$BD_FACTS'"; fi
if bd_create "$R_MEMBER_USER" "$BD1" "$BD_PARTIAL" >/dev/null 2>&1; then fail "Budget lifecycle: modified creation replay passed"; else pass "Budget lifecycle: altered draft retry refused"; fi
bd_create "$USER_A" "$BD2" "$BD_PARTIAL" >/dev/null
bd_rev() { as_user "$USER_A" "select public.edit_budget_allocations('$R_MATRIX_HH','$1')->>'revision';"; }
bd_activate() { as_user "$1" "select public.activate_budget_draft('$R_MATRIX_HH','$2','$3');"; }
BD_REV1="$(bd_rev "$BD1")"
BD_REV2="$(bd_rev "$BD2")"
if bd_activate "$USER_A" "$BD2" "$BD_REV2" >/dev/null 2>&1; then fail "Budget lifecycle: partial draft activated"; else pass "Budget lifecycle: activation requires a complete allocation"; fi
if bd_activate "$R_VIEWER_USER" "$BD1" "$BD_REV1" >/dev/null 2>&1; then fail "Budget lifecycle: viewer activated a budget"; else pass "Budget lifecycle: viewer cannot activate"; fi
if bd_activate "$USER_A" "$BD1" "stale" >/dev/null 2>&1; then fail "Budget lifecycle: stale activation allowed"; else pass "Budget lifecycle: stale activation refused"; fi
as_user "$USER_A" "select public.edit_budget_allocations('$R_MATRIX_HH','$BD2','$BD_REV2','$BD_PLAN',true);" >/dev/null
BD_REV2="$(bd_rev "$BD2")"
bd_activate "$R_MEMBER_USER" "$BD1" "$BD_REV1" >"$ARTIFACT_DIR/native_budget_activate_a.log" 2>&1 &
BD_PID1=$!
bd_activate "$USER_A" "$BD2" "$BD_REV2" >"$ARTIFACT_DIR/native_budget_activate_b.log" 2>&1 &
BD_PID2=$!
BD_WINS=0
if wait "$BD_PID1"; then BD_WINS=$((BD_WINS + 1)); fi
if wait "$BD_PID2"; then BD_WINS=$((BD_WINS + 1)); fi
BD_ACTIVE="$(psql -d pfe_rls -t -A -c "select id from public.budgets where id in ('$BD1','$BD2') and status='active' and activated_at is not null;")"
if [ "$BD_WINS" = "1" ] && { [ "$BD_ACTIVE" = "$BD1" ] || [ "$BD_ACTIVE" = "$BD2" ]; }; then
  pass "Budget lifecycle: concurrent activation admits one budget and preserves the other draft"
  if [ "$(bd_activate "$USER_A" "$BD_ACTIVE" "original-revision")" = "active" ]; then pass "Budget lifecycle: repeated activation of the same budget is safe"; else fail "Budget lifecycle: activation replay failed"; fi
else fail "Budget lifecycle: unexpected activation race result '$BD_WINS|$BD_ACTIVE'"; fi

echo "=== Two-tenant isolation sweep ==="
bootstrap_db "pfe_tt"
apply_chain "pfe_tt"
TT_OUT="$(psql -d pfe_tt -v ON_ERROR_STOP=1 -f "$SCRIPT_DIR/two_tenant_isolation.sql" 2>"$ARTIFACT_DIR/pfe_tt_stderr.log")" || {
  cat "$ARTIFACT_DIR/pfe_tt_stderr.log" >&2
  fail "Two-tenant sweep: the SQL file itself errored, so nothing was verified"
  TT_OUT=""
}
TT_SEEN=0
while IFS='|' read -r tt_status tt_msg; do
  case "$tt_status" in
    PASS) pass "Two-tenant: $tt_msg"; TT_SEEN=$((TT_SEEN + 1)) ;;
    FAIL) fail "Two-tenant: $tt_msg"; TT_SEEN=$((TT_SEEN + 1)) ;;
  esac
done <<< "$TT_OUT"
if [ "$TT_SEEN" -lt 100 ]; then
  fail "Two-tenant sweep produced only $TT_SEEN assertions (expected 100+) - the sweep did not run to completion"
fi
rm -f "$ARTIFACT_DIR/pfe_tt_stderr.log"

# ====================================================================
# Platform Console foundation (20270120000000): staff gate, MFA, permission
# matrix, append-only audit, no direct table access. Reuses pfe_rls.
# ===========================================================================
echo "=== Platform Console: staff access, MFA, audit ==="

console_call() {
  # console_call <user_id> <aal> <sql>: run as `authenticated` with a JWT; returns
  # stdout+stderr (errors are part of the assertion) with command tags dropped.
  local user_id="$1" aal="$2" sql="$3"
  psql -d pfe_rls -t -A -c "set role authenticated; select set_config('request.jwt.claim.sub', '$user_id', false); select set_config('request.jwt.claims', '{\"sub\":\"$user_id\",\"aal\":\"$aal\"}', false); $sql" 2>&1 \
    | grep -Ev '^(SET|INSERT [0-9]+ [0-9]+|UPDATE [0-9]+|DELETE [0-9]+)$' \
    | grep -Ev '^\s*$' | grep -v 'set_config' | tr '\n' ' '
}

CON_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('console-owner@example.com') returning id;" | head -1)"
CON_SUPPORT="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('console-support@example.com') returning id;" | head -1)"
CON_SUSPENDED="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('console-suspended@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.console_staff (user_id, role, status) values
    ('$CON_OWNER', 'platform_owner', 'active'),
    ('$CON_SUPPORT', 'support_agent', 'active'),
    ('$CON_SUSPENDED', 'platform_owner', 'suspended');" >/dev/null

check_console() { # check_console <label> <haystack> <needle>
  if printf '%s' "$2" | grep -q "$3"; then pass "Console: $1"; else fail "Console: $1 (got: $2)"; fi
}

check_console "non-staff user (even at aal2) is denied the dashboard" \
  "$(console_call "$USER_A" aal2 "select public.console_dashboard_summary(7);")" "not_authorized"
check_console "console_my_access reports a non-staff user as is_staff=false" \
  "$(console_call "$USER_A" aal2 "select public.console_my_access();")" '"is_staff": false'
check_console "staff at aal1 is refused with mfa_required" \
  "$(console_call "$CON_OWNER" aal1 "select public.console_dashboard_summary(7);")" "mfa_required"
AAL1_ACCESS="$(console_call "$CON_OWNER" aal1 "select public.console_my_access();")"
check_console "staff at aal1 sees mfa_ok=false" "$AAL1_ACCESS" '"mfa_ok": false'
if printf '%s' "$AAL1_ACCESS" | grep -q 'permissions'; then
  fail "Console: permissions leaked at aal1 ($AAL1_ACCESS)"
else
  pass "Console: permissions are not disclosed at aal1"
fi
check_console "owner at aal2 gets dashboard aggregates" \
  "$(console_call "$CON_OWNER" aal2 "select public.console_dashboard_summary(7);")" "registrations"
check_console "owner at aal2 gets the health snapshot" \
  "$(console_call "$CON_OWNER" aal2 "select public.console_health_snapshot(60);")" "captured_at"
check_console "suspended staff is denied" \
  "$(console_call "$CON_SUSPENDED" aal2 "select public.console_dashboard_summary(7);")" "not_authorized"
check_console "support agent may read aggregates" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_dashboard_summary(7);")" "registrations"
check_console "support agent lacks view_audit_logs" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_audit_log(10, null);")" "not_authorized"
check_console "support agent lacks view_staff" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_staff_list();")" "not_authorized"
check_console "support agent lacks view_system_health" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_health_snapshot(60);")" "not_authorized"

# Least privilege: the Owner does not bypass privacy / money controls.
OWNER_PRIVILEGED="$(psql -d pfe_rls -t -A -c "select count(*) from public.console_role_permissions where role = 'platform_owner' and permission in ('approve_refunds','export_sensitive_reports');")"
if [ "$OWNER_PRIVILEGED" = "0" ]; then
  pass "Console: platform_owner is not seeded with approve_refunds or export_sensitive_reports"
else
  fail "Console: platform_owner holds a privacy/money permission it should not ($OWNER_PRIVILEGED)"
fi

# Audit: actor and role come from the session; the trail is append-only.
AUDIT_ID="$(console_call "$CON_OWNER" aal2 "select public.console_record_audit('audit_log.viewed', 'page', 'audit-logs');" | grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | tail -1)"
if printf '%s' "$AUDIT_ID" | grep -Eq '^[0-9a-f-]{36}$'; then pass "Console: staff can record an audit event"; else fail "Console: console_record_audit failed ($AUDIT_ID)"; fi
STAMPED="$(psql -d pfe_rls -t -A -c "select actor_role || '|' || (actor_user_id = '$CON_OWNER')::text from public.console_audit_events where id = '$AUDIT_ID';")"
if [ "$STAMPED" = "platform_owner|true" ]; then pass "Console: audit actor/role are derived from the session"; else fail "Console: audit stamping wrong ($STAMPED)"; fi
check_console "non-staff cannot write audit events" \
  "$(console_call "$USER_A" aal2 "select public.console_record_audit('x.y');")" "not_authorized"
check_console "staff at aal1 cannot write audit events" \
  "$(console_call "$CON_OWNER" aal1 "select public.console_record_audit('x.y');")" "mfa_required"
check_console "audit UPDATE is rejected (superuser)" \
  "$(psql -d pfe_rls -t -A -c "update public.console_audit_events set outcome = 'failed' where id = '$AUDIT_ID';" 2>&1)" "append-only"
check_console "audit DELETE is rejected (superuser)" \
  "$(psql -d pfe_rls -t -A -c "delete from public.console_audit_events where id = '$AUDIT_ID';" 2>&1)" "append-only"
check_console "audit TRUNCATE is rejected" \
  "$(psql -d pfe_rls -t -A -c "truncate public.console_audit_events;" 2>&1)" "append-only"
check_console "audit UPDATE is rejected for service_role too" \
  "$(psql -d pfe_rls -t -A -c "set role service_role; update public.console_audit_events set outcome = 'failed';" 2>&1)" "permission denied"
check_console "owner can read the audit log and sees the entry" \
  "$(console_call "$CON_OWNER" aal2 "select public.console_audit_log(10, null);")" "audit_log.viewed"

# No direct table access for any client role; internal helper not callable.
check_console "authenticated cannot read console_staff directly" \
  "$(console_call "$CON_OWNER" aal2 "select count(*) from public.console_staff;")" "permission denied"
check_console "authenticated cannot read console_audit_events directly" \
  "$(console_call "$CON_OWNER" aal2 "select count(*) from public.console_audit_events;")" "permission denied"
check_console "authenticated cannot insert into console_audit_events directly" \
  "$(console_call "$CON_OWNER" aal2 "insert into public.console_audit_events (action, outcome) values ('forged.event', 'success');")" "permission denied"
check_console "authenticated cannot self-grant staff access" \
  "$(console_call "$USER_A" aal2 "insert into public.console_staff (user_id, role) values ('$USER_A', 'platform_owner');")" "permission denied"
check_console "console_assert is not callable by clients" \
  "$(console_call "$CON_OWNER" aal2 "select public.console_assert('view_audit_logs');")" "permission denied"


# --- customer directory (20270120000001) ---
check_console "owner at aal2 can list the customer directory" \
  "$(console_call "$CON_OWNER" aal2 "select public.console_customer_directory(null, null, 5);")" "customer_ref"
check_console "support agent (view_customer_metadata) can list the directory" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_customer_directory(null, null, 5);")" "customer_ref"
check_console "non-staff cannot list the directory" \
  "$(console_call "$USER_A" aal2 "select public.console_customer_directory(null, null, 5);")" "not_authorized"
check_console "staff at aal1 cannot list the directory" \
  "$(console_call "$CON_OWNER" aal1 "select public.console_customer_directory(null, null, 5);")" "mfa_required"
CD_ROW="$(console_call "$CON_SUPPORT" aal2 "select public.console_customer_directory(null, null, 100);")"
if printf '%s' "$CD_ROW" | grep -Eq 'email|example\.com'; then fail "Console: directory leaked an email"; else pass "Console: directory returns no email to a role without view_customer_email"; fi
check_console "directory rejects an invalid status filter" \
  "$(console_call "$CON_OWNER" aal2 "select public.console_customer_directory(null, 'bogus', 5);")" "invalid_status"
check_console "analyst (no view_customer_metadata) cannot list the directory" \
  "$(psql -d pfe_rls -t -A -c "insert into public.console_staff (user_id, role) select id, 'read_only_analyst' from auth.users where email = 'b@example.com';" >/dev/null; console_call "$USER_B" aal2 "select public.console_customer_directory(null, null, 5);")" "not_authorized"

# --- console v2 reads (20270121000000) ---
for fn in "console_activity_page(20, null, null)" "console_registrations(null, 5)" "console_organizations(null, 5)" "console_reports_overview(12)"; do
  check_console "owner at aal2 can call $fn" "$(console_call "$CON_OWNER" aal2 "select public.$fn;")" "[{]"
  check_console "non-staff cannot call $fn" "$(console_call "$USER_A" aal2 "select public.$fn;")" "not_authorized"
  check_console "staff at aal1 cannot call $fn" "$(console_call "$CON_OWNER" aal1 "select public.$fn;")" "mfa_required"
done
check_console "owner can read the security overview" "$(console_call "$CON_OWNER" aal2 "select public.console_security_overview();")" "with_verified_mfa"
check_console "support agent cannot read the security overview" "$(console_call "$CON_SUPPORT" aal2 "select public.console_security_overview();")" "not_authorized"
check_console "owner can open a customer detail" "$(console_call "$CON_OWNER" aal2 "select public.console_customer_detail('$USER_A');")" "customer_ref"
check_console "customer detail for an unknown id is not_found" "$(console_call "$CON_OWNER" aal2 "select public.console_customer_detail('00000000-0000-0000-0000-00000000dead');")" "not_found"
check_console "non-staff cannot open a customer detail" "$(console_call "$USER_A" aal2 "select public.console_customer_detail('$USER_A');")" "not_authorized"
DETAIL="$(console_call "$CON_OWNER" aal2 "select public.console_customer_detail('$USER_A');")"
if printf '%s' "$DETAIL" | grep -Eq 'a@example\.com|"email"'; then fail "Console: customer detail leaked an email"; else pass "Console: customer detail returns no email"; fi
check_console "registrations rejects an invalid state" "$(console_call "$CON_OWNER" aal2 "select public.console_registrations('bogus', 5);")" "invalid_state"
check_console "activity page rejects an invalid type" "$(console_call "$CON_OWNER" aal2 "select public.console_activity_page(5, null, 'bogus');")" "invalid_type"

# --- console workflows (20270123000000) ---
CON_ADMIN="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('console-admin@example.com') returning id;" | head -1)"
CON_OWNER2="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('console-owner2@example.com') returning id;" | head -1)"
CON_NEW="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('console-new@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.console_staff (user_id, role) values
    ('$CON_ADMIN', 'platform_admin'), ('$CON_OWNER2', 'platform_owner');" >/dev/null
uuid_of() { { grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' || true; } | tail -1; }
check_console_ok() { # passes when a void RPC returned without any ERROR
  if printf '%s' "$2" | grep -q "ERROR"; then fail "Console: $1 (got: $2)"; else pass "Console: $1"; fi
}
CON_NEW2="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('console-new2@example.com') returning id;" | head -1)"

# Support
TK="$(console_call "$CON_SUPPORT" aal2 "select public.console_support_create('Cannot import SMS', 'transaction_import', 'high', '$USER_A', 'zzSECRETNOTEzz first body');" | uuid_of)"
if [ -n "$TK" ]; then pass "Console: support agent can create a ticket"; else fail "Console: ticket create failed"; fi
check_console "non-staff cannot create a ticket" "$(console_call "$USER_A" aal2 "select public.console_support_create('Hello there', 'account_access');")" "not_authorized"
check_console "staff at aal1 cannot create a ticket" "$(console_call "$CON_SUPPORT" aal1 "select public.console_support_create('Hello there', 'account_access');")" "mfa_required"
check_console "analyst cannot list tickets" "$(console_call "$USER_B" aal2 "select public.console_support_list();")" "not_authorized"
check_console "ticket list returns a T- reference" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_list('active', 10);")" "T-0"
check_console "ticket subject too short is rejected" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_create('ab', 'account_access');")" "violates check"
check_console_ok "note on a ticket is accepted" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_add_note('$TK', 'zzSECRETNOTEzz second');")"
check_console "empty note is rejected" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_add_note('$TK', '   ');")" "empty_note"
check_console "escalating without a note is rejected" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_set_status('$TK', 'escalated');")" "note_required"
check_console "escalating with a note works" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_set_status('$TK', 'escalated', 'needs engineering');")" "escalated"
check_console "repeating the same status is idempotent" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_set_status('$TK', 'escalated', 'again');")" "escalated"
check_console "an invalid transition is rejected" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_set_status('$TK', 'waiting');")" "invalid_transition"
check_console_ok "a ticket can be assigned to staff who hold manage_support_tickets" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_assign('$TK', '$CON_ADMIN'::uuid);")"
check_console "assigning to someone without the permission is rejected" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_assign('$TK', '$CON_NEW');")" "invalid_assignee"
check_console "ticket detail returns its timeline" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_get('$TK');")" "status_change"
LEAK="$(psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events where metadata::text like '%zzSECRETNOTEzz%' or target_id like '%zzSECRETNOTEzz%' or reason like '%zzSECRETNOTEzz%';")"
if [ "$LEAK" = "0" ]; then pass "Console: free-text note bodies never reach the audit trail"; else fail "Console: note text leaked into audit ($LEAK)"; fi
AUD="$(psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events where action in ('support.ticket_created','support.note_added','support.ticket_escalated') ;")"
if [ "$AUD" -ge 3 ]; then pass "Console: ticket actions are audited in the same transaction"; else fail "Console: ticket audit rows missing ($AUD)"; fi
check_console "ticket events are append-only (superuser update)" "$(psql -d pfe_rls -t -A -c "update public.console_support_ticket_events set body = 'x';" 2>&1)" "append-only"
check_console "ticket events cannot be deleted" "$(psql -d pfe_rls -t -A -c "delete from public.console_support_ticket_events;" 2>&1)" "append-only"
check_console "service_role cannot update ticket events" "$(psql -d pfe_rls -t -A -c "set role service_role; update public.console_support_ticket_events set body = 'x';" 2>&1)" "permission denied"
check_console "authenticated cannot read tickets directly" "$(console_call "$CON_SUPPORT" aal2 "select count(*) from public.console_support_tickets;")" "permission denied"

# Incidents
check_console "support agent cannot declare an incident" "$(console_call "$CON_SUPPORT" aal2 "select public.console_incident_declare('Outage', 'sev2', 'availability', 'manual');")" "not_authorized"
INC="$(console_call "$CON_OWNER" aal2 "select public.console_incident_declare('Email delivery degraded', 'sev2', 'availability', 'health_check', 'summary');" | uuid_of)"
if [ -n "$INC" ]; then pass "Console: owner can declare an incident"; else fail "Console: incident declare failed"; fi
check_console "incident severity is validated" "$(console_call "$CON_OWNER" aal2 "select public.console_incident_declare('Outage', 'sev9', 'availability', 'manual');")" "violates check"
check_console "resolving without a note is rejected" "$(console_call "$CON_OWNER" aal2 "select public.console_incident_set_status('$INC', 'resolved');")" "note_required"
check_console "incident can move to investigating" "$(console_call "$CON_OWNER" aal2 "select public.console_incident_set_status('$INC', 'investigating');")" "investigating"
check_console_ok "containment can be recorded" "$(console_call "$CON_OWNER" aal2 "select public.console_incident_add_update('$INC', 'containment', 'paused the sender');")"
check_console "incident resolves with a note" "$(console_call "$CON_OWNER" aal2 "select public.console_incident_set_status('$INC', 'resolved', 'fixed');")" "resolved"
check_console "a resolved incident cannot jump to contained" "$(console_call "$CON_OWNER" aal2 "select public.console_incident_set_status('$INC', 'contained');")" "invalid_transition"
check_console "incident list is ordered and returns INC- refs" "$(console_call "$CON_OWNER" aal2 "select public.console_incident_list('active', 10);")" "counts"
check_console "incident events are append-only" "$(psql -d pfe_rls -t -A -c "delete from public.console_incident_events;" 2>&1)" "append-only"

# Approvals (four-eyes)
check_console "support agent cannot request a staff change" "$(console_call "$CON_SUPPORT" aal2 "select public.console_approval_request('staff_grant', 'console-new@example.com', 'support_agent', 'onboarding a new agent');")" "not_authorized"
check_console "a short reason is rejected" "$(console_call "$CON_ADMIN" aal2 "select public.console_approval_request('staff_grant', 'console-new@example.com', 'support_agent', 'short');")" "reason_required"
check_console "cannot request a change to your own access" "$(console_call "$CON_ADMIN" aal2 "select public.console_approval_request('staff_suspend', 'console-admin@example.com', null, 'testing self targeting');")" "cannot_target_self"
check_console "unknown target is rejected" "$(console_call "$CON_ADMIN" aal2 "select public.console_approval_request('staff_grant', 'nobody@example.com', 'support_agent', 'unknown person here');")" "target_not_found"
AR="$(console_call "$CON_ADMIN" aal2 "select public.console_approval_request('staff_grant', 'console-new@example.com', 'support_agent', 'onboarding a new support agent');" | uuid_of)"
if [ -n "$AR" ]; then pass "Console: admin can request a staff grant"; else fail "Console: approval request failed"; fi
check_console "a duplicate pending request is rejected" "$(console_call "$CON_ADMIN" aal2 "select public.console_approval_request('staff_grant', 'console-new@example.com', 'support_agent', 'onboarding a new support agent');")" "already_pending"
check_console "the requester cannot approve (admin lacks manage_staff)" "$(console_call "$CON_ADMIN" aal2 "select public.console_approval_decide('$AR', 'approve');")" "not_authorized"
check_console "staff at aal1 cannot decide" "$(console_call "$CON_OWNER" aal1 "select public.console_approval_decide('$AR', 'approve');")" "mfa_required"
check_console "a non-requester cannot cancel" "$(console_call "$CON_OWNER" aal2 "select public.console_approval_cancel('$AR');")" "not_requester"
OWNER_REQ="$(console_call "$CON_OWNER" aal2 "select public.console_approval_request('staff_grant', 'console-new2@example.com', 'finance_admin', 'owner raised this request');" | uuid_of)"
check_console "an owner cannot approve their own request" "$(console_call "$CON_OWNER" aal2 "select public.console_approval_decide('$OWNER_REQ', 'approve');")" "self_approval_forbidden"
check_console "a second owner can decide (reject) the first owner's request" "$(console_call "$CON_OWNER2" aal2 "select public.console_approval_decide('$OWNER_REQ', 'reject', 'not needed');")" "rejected"
check_console "owner approves the admin's grant" "$(console_call "$CON_OWNER" aal2 "select public.console_approval_decide('$AR', 'approve', 'verified identity');")" "approved"
GRANTED="$(psql -d pfe_rls -t -A -c "select role || '|' || status || '|' || (granted_by = '$CON_OWNER')::text from public.console_staff where user_id = '$CON_NEW';")"
if [ "$GRANTED" = "support_agent|active|true" ]; then pass "Console: approval executed the staff grant atomically"; else fail "Console: grant not applied correctly ($GRANTED)"; fi
check_console "deciding again is rejected (double submit)" "$(console_call "$CON_OWNER" aal2 "select public.console_approval_decide('$AR', 'approve');")" "not_pending"
APPROVED_AUDIT="$(psql -d pfe_rls -t -A -c "select actor_role || '|' || (actor_user_id = '$CON_OWNER')::text from public.console_audit_events where action = 'approval.approved' order by created_at desc limit 1;")"
if [ "$APPROVED_AUDIT" = "platform_owner|true" ]; then pass "Console: approval is audited with the approver as actor"; else fail "Console: approval audit wrong ($APPROVED_AUDIT)"; fi
SUS="$(console_call "$CON_ADMIN" aal2 "select public.console_approval_request('staff_suspend', 'console-new@example.com', null, 'access no longer needed');" | uuid_of)"
check_console "owner suspends the new staff member" "$(console_call "$CON_OWNER2" aal2 "select public.console_approval_decide('$SUS', 'approve');")" "approved"
check_console "a suspended staff member is denied immediately" "$(console_call "$CON_NEW" aal2 "select public.console_dashboard_summary(7);")" "not_authorized"
check_console "approvals list is visible to view_staff holders" "$(console_call "$CON_ADMIN" aal2 "select public.console_approval_list(null, 20);")" "viewer_can_decide"
check_console "support agent cannot list approvals" "$(console_call "$CON_SUPPORT" aal2 "select public.console_approval_list();")" "not_authorized"
check_console "authenticated cannot read approval requests directly" "$(console_call "$CON_OWNER" aal2 "select count(*) from public.console_approval_requests;")" "permission denied"
check_console "authenticated cannot insert a staff row directly" "$(console_call "$CON_OWNER" aal2 "insert into public.console_staff (user_id, role) values ('$USER_A', 'platform_owner');")" "permission denied"

# Integrations + communications
check_console "owner can read the integrations overview" "$(console_call "$CON_OWNER" aal2 "select public.console_integrations_overview();")" "ingestion_connections"
check_console "support agent cannot read integrations" "$(console_call "$CON_SUPPORT" aal2 "select public.console_integrations_overview();")" "not_authorized"
check_console "owner can read the communications overview" "$(console_call "$CON_OWNER" aal2 "select public.console_communications_overview();")" "notifications_7d"
check_console "support agent cannot read communications" "$(console_call "$CON_SUPPORT" aal2 "select public.console_communications_overview();")" "not_authorized"
IOUT="$(console_call "$CON_OWNER" aal2 "select public.console_integrations_overview();")"
if printf '%s' "$IOUT" | grep -Eiq 'https?://|secret|token|endpoint'; then fail "Console: integrations overview leaked a URL or secret"; else pass "Console: integrations overview returns counts only"; fi


# Partners & placements
check_console "support agent cannot read partners" "$(console_call "$CON_SUPPORT" aal2 "select public.console_partners_overview();")" "not_authorized"
check_console "support agent cannot submit an offer" "$(console_call "$CON_SUPPORT" aal2 "select public.console_partner_offer_create('Acme','brand','Learning','A course','Learn a skill','Adults','Fictional terms apply here','https://example.com/x','2099-12-31');")" "not_authorized"
check_console "owner overview reports delivery OFF by default" "$(console_call "$CON_OWNER" aal2 "select public.console_partners_overview();")" '"delivery_enabled": false'
check_console "an expired end date is rejected" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_create('Acme','brand','Learning','A course','Learn a skill','Adults','Fictional terms apply here','https://example.com/x','2000-01-01');")" "invalid_end_date"
check_console "a non-https destination is rejected" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_create('Acme','brand','Learning','A course','Learn a skill','Adults','Fictional terms apply here','http://example.com/x','2099-12-31');")" "violates check"
check_console "a financial offer must pair provider and Banking" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_create('Acme','brand','Banking','Accounts','Explore','Adults','Fictional terms apply here','https://example.com/x','2099-12-31', false, 'This paid placement is not a recommendation and promises no return.');")" "financial_pairing"
check_console "a Banking offer without a disclosure is rejected" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_create('Bank X','financial_provider','Banking','Accounts','Explore','Adults','Fictional terms apply here','https://example.com/x','2099-12-31');")" "violates check"
PO1="$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_create('Acme Learning','brand','Learning','Build a skill','Intro course','Adults in Rwanda','Fictional terms apply here','https://example.com/learn','2099-12-31', true);" | uuid_of)"
if [ -n "$PO1" ]; then pass "Console: owner can submit an offer"; else fail "Console: partner offer create failed"; fi
check_console "a new offer starts in review" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_get('$PO1');")" '"status": "in_review"'
check_console "approving needs a review note" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PO1', 'approve');")" "note_required"
check_console "the feed is empty while delivery is off" "$(console_call "$USER_A" aal1 "select public.partner_feed();")" '"enabled": false'
check_console "an in-review offer cannot be paused" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PO1', 'pause');")" "invalid_transition"
check_console "owner approves the offer" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PO1', 'approve', 'identity and creative checked');")" "approved"
check_console "approving twice is idempotent" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PO1', 'approve', 'identity and creative checked');")" "approved"
check_console "placement rejects an unapproved offer id" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_placement_set('home', true, 'wide', 'carousel', 5, true, array['00000000-0000-0000-0000-000000000001']::uuid[]);")" "offer_not_approved"
check_console "placement rejects a bad interval" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_placement_set('home', true, 'wide', 'carousel', 1, true);")" "invalid_setting"
check_console_ok "owner can configure a placement" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_placement_set('home', true, 'wide', 'carousel', 5, true, array['$PO1']::uuid[]);")"
check_console "delivery switch needs the owner permission" "$(console_call "$CON_SUPPORT" aal2 "select public.console_partner_delivery_set(true);")" "not_authorized"
check_console "owner turns delivery on" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_delivery_set(true);")" "t"
FEED="$(console_call "$USER_A" aal1 "select public.partner_feed();")"
check_console "the feed now serves the approved offer to a normal user" "$FEED" "Acme Learning"
check_console "the feed carries the owner's placement settings" "$FEED" '"intervalSec": 5'
if printf '%s' "$FEED" | grep -Eiq 'reviewed_by|created_by|review_note|auth\.users|email'; then fail "Console: partner feed leaked a review or staff field"; else pass "Console: partner feed carries no review or staff fields"; fi
check_console "a paused offer leaves the feed" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PO1', 'pause');")" "paused"
if console_call "$USER_A" aal1 "select public.partner_feed();" | grep -q "Acme Learning"; then fail "Console: paused offer is still in the feed"; else pass "Console: paused offer is not in the feed"; fi
check_console "authenticated cannot read partner offers directly" "$(console_call "$CON_OWNER" aal2 "select count(*) from public.partner_offers;")" "permission denied"
check_console "authenticated cannot flip the delivery table directly" "$(console_call "$CON_OWNER" aal2 "update public.partner_delivery set enabled = false;")" "permission denied"
check_console "offer history is append-only" "$(psql -d pfe_rls -t -A -c "delete from public.partner_offer_events;" 2>&1)" "append-only"
# Financial provider: stricter approval
check_console "admin can submit a financial provider offer" "$(console_call "$CON_ADMIN" aal2 "select public.console_partner_offer_create('First Bank','financial_provider','Banking','Understand accounts','Explore features and fees','Adults in Rwanda','Fictional financial promotion terms','https://example.com/bank','2099-12-31', false, 'This paid placement is not a OneLedger recommendation or a guarantee.');")" "-"
PO2="$(psql -d pfe_rls -t -A -c "select id from public.partner_offers where category = 'Banking' limit 1;")"
check_console "an admin without the financial permission cannot approve a Banking offer" "$(console_call "$CON_ADMIN" aal2 "select public.console_partner_offer_decide('$PO2', 'approve', 'authorisation evidence seen');")" "not_authorized"
check_console "the owner can approve a Banking offer" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PO2', 'approve', 'authorisation evidence seen');")" "approved"
PARTNER_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events where action like 'partners.%';")"
if [ "$PARTNER_AUDIT" -ge 6 ]; then pass "Console: partner changes are audited"; else fail "Console: too few partner audit rows ($PARTNER_AUDIT)"; fi

# Transactions placement (20270127000000)
check_console_ok "owner can configure the Transactions placement" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_placement_set('transactions', true, 'bar', 'carousel', 5, true);")"
PLACEMENT_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.partner_placements;")"
# The More tab (20270332000000) makes it six.
if [ "$PLACEMENT_COUNT" = "6" ]; then pass "Console: six placements are seeded"; else fail "Console: expected 6 placements, got $PLACEMENT_COUNT"; fi
check_console_ok "owner can configure the More placement" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_placement_set('more', true, 'wide', 'carousel', 5, true);")"
check_console "the feed lists the More placement" "$(console_call "$USER_A" aal1 "select public.partner_feed();")" '"id": "more"'
check_console "an unknown placement id is still rejected" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_placement_set('nowhere', true, 'bar', 'carousel', 5, true);")" "not_found"
check_console "the feed lists the Transactions placement" "$(console_call "$USER_A" aal1 "select public.partner_feed();")" '"id": "transactions"'

# Brand look-and-feel and brand-supplied banners (20270215000000)
PO1_ADV="$(psql -d pfe_rls -t -A -c "select advertiser_id from public.partner_offers where id = '$PO1';")"
check_console "support cannot edit a brand profile" "$(console_call "$CON_SUPPORT" aal2 "select public.console_partner_brand_set('$PO1_ADV', 'https://acme.example', null, '#123456', null, 'light');")" "not_authorized"
check_console "a brand colour must be a 6-digit hex" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_brand_set('$PO1_ADV', 'https://acme.example', null, 'red', null, 'light');")" "invalid_setting"
check_console "a brand website must be https" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_brand_set('$PO1_ADV', 'http://acme.example', null, '#123456', null, 'light');")" "invalid_setting"
check_console "a logo path must belong to the advertiser" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_brand_set('$PO1_ADV', 'https://acme.example', null, '#123456', null, 'light', '$PO1/logo-00000000-0000-0000-0000-000000000000.png');")" "invalid_setting"
check_console_ok "owner sets the brand profile" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_brand_set('$PO1_ADV', 'https://acme.example', 'https://play.google.com/store/apps/details?id=acme', '#123456', '#654321', 'light', '$PO1_ADV/logo-00000000-0000-0000-0000-000000000000.png');")"
check_console "a banner must match its slot's proportions" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_asset_set('$PO1', 'wide', '$PO1/wide-00000000-0000-0000-0000-000000000001.png', 800, 800, 5000);")" "invalid_setting"
check_console "a banner path must belong to the offer and slot" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_asset_set('$PO1', 'wide', '$PO1/square-00000000-0000-0000-0000-000000000001.png', 1284, 600, 5000);")" "invalid_setting"
check_console "support cannot upload a banner" "$(console_call "$CON_SUPPORT" aal2 "select public.console_partner_asset_set('$PO1', 'wide', '$PO1/wide-00000000-0000-0000-0000-000000000001.png', 1284, 600, 5000);")" "not_authorized"
check_console_ok "owner sets a wide banner on a paused offer" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_asset_set('$PO1', 'wide', '$PO1/wide-00000000-0000-0000-0000-000000000001.png', 1284, 600, 5000);")"
check_console_ok "a banner can be replaced" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_asset_set('$PO1', 'wide', '$PO1/wide-00000000-0000-0000-0000-000000000002.png', 2568, 1200, 9000);")"
check_console "the offer detail carries the brand and banner" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_get('$PO1');")" '"brand_colour": "#123456"'
check_console "a live offer's banner is locked" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_asset_set('$PO2', 'square', '$PO2/square-00000000-0000-0000-0000-000000000003.png', 800, 800, 5000);")" "offer_locked"
check_console "a live offer's banner cannot be cleared" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_asset_clear('$PO2', 'square');")" "offer_locked"
check_console "authenticated cannot read creatives directly" "$(console_call "$CON_OWNER" aal2 "select count(*) from public.partner_offer_assets;")" "permission denied"
console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PO1', 'resume');" >/dev/null
BRAND_FEED="$(console_call "$USER_A" aal1 "select public.partner_feed();")"
check_console "the feed carries the brand colour" "$BRAND_FEED" '"brandColour": "#123456"'
check_console "the feed carries the live banner path" "$BRAND_FEED" "wide-00000000-0000-0000-0000-000000000002.png"
check_console "the feed carries the brand website" "$BRAND_FEED" '"website": "https://acme.example"'
check_console_ok "an offer's banner can be cleared once paused" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PO1', 'pause'); select public.console_partner_asset_clear('$PO1', 'wide');")"
if psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events where action in ('partners.brand_updated','partners.creative_set','partners.creative_cleared');" | grep -qv '^0$'; then pass "Console: brand and creative changes are audited"; else fail "Console: brand/creative changes were not audited"; fi
# Anonymous offer counts (20270332000000). PO1 is paused and PO2 (Banking) is live here.
check_console "the feed says not to count by default" "$(console_call "$USER_A" aal1 "select public.partner_feed();")" '"measure": false'
check_console "counting is a no-op while measurement is off" "$(console_call "$USER_A" aal1 "select public.partner_count('[{\"offer\":\"$PO2\",\"placement\":\"home\",\"views\":1}]'::jsonb);")" "} 0 $"
check_console "support cannot switch counting on" "$(console_call "$CON_SUPPORT" aal2 "select public.console_partner_measurement_set(true);")" "not_authorized"
check_console "an admin cannot switch counting on" "$(console_call "$CON_ADMIN" aal2 "select public.console_partner_measurement_set(true);")" "not_authorized"
check_console "owner switches counting on" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_measurement_set(true);")" "t"
check_console "the feed now says to count" "$(console_call "$USER_A" aal1 "select public.partner_feed();")" '"measure": true'
check_console "a live offer is counted" "$(console_call "$USER_A" aal1 "select public.partner_count('[{\"offer\":\"$PO2\",\"placement\":\"home\",\"views\":3,\"opens\":1}]'::jsonb);")" "} 1 $"
check_console "counts from another user add to the same total" "$(console_call "$USER_B" aal1 "select public.partner_count('[{\"offer\":\"$PO2\",\"placement\":\"home\",\"views\":2,\"visits\":1},{\"offer\":\"$PO2\",\"placement\":\"offers\",\"opens\":1}]'::jsonb);")" "} 2 $"
check_console "a paused offer is skipped, not counted" "$(console_call "$USER_A" aal1 "select public.partner_count('[{\"offer\":\"$PO1\",\"placement\":\"home\",\"views\":1}]'::jsonb);")" "} 0 $"
check_console "too many views in one call are refused" "$(console_call "$USER_A" aal1 "select public.partner_count('[{\"offer\":\"$PO2\",\"placement\":\"home\",\"views\":21}]'::jsonb);")" "invalid_counts"
check_console "the More placement is counted" "$(console_call "$USER_A" aal1 "select public.partner_count('[{\"offer\":\"$PO2\",\"placement\":\"more\",\"views\":1}]'::jsonb);")" "} 1 $"
check_console "an unknown placement is refused" "$(console_call "$USER_A" aal1 "select public.partner_count('[{\"offer\":\"$PO2\",\"placement\":\"lockscreen\",\"views\":1}]'::jsonb);")" "invalid_counts"
check_console "a negative count is refused" "$(console_call "$USER_A" aal1 "select public.partner_count('[{\"offer\":\"$PO2\",\"placement\":\"home\",\"opens\":-1}]'::jsonb);")" "invalid_counts"
check_console "a batch over 30 rows is refused" "$(console_call "$USER_A" aal1 "select public.partner_count((select jsonb_agg(jsonb_build_object('offer','$PO2','placement','home','views',1)) from generate_series(1,31)));")" "invalid_counts"
PC_ROW="$(psql -d pfe_rls -t -A -c "select views || '/' || opens || '/' || visits from public.partner_offer_counts where offer_id = '$PO2' and placement = 'home';")"
if [ "$PC_ROW" = "5/1/1" ]; then pass "Console: counts add up per offer, placement and day"; else fail "Console: expected 5/1/1 for PO2 home, got '$PC_ROW'"; fi
PC_COLS="$(psql -d pfe_rls -t -A -c "select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema = 'public' and table_name = 'partner_offer_counts';")"
if [ "$PC_COLS" = "day,offer_id,opens,placement,updated_at,views,visits" ]; then pass "Console: offer counts hold no user, device or session column"; else fail "Console: partner_offer_counts columns changed: $PC_COLS"; fi
check_console "a user cannot read counts directly" "$(console_call "$USER_A" aal1 "select count(*) from public.partner_offer_counts;")" "permission denied"
check_console "a user cannot write counts directly" "$(console_call "$USER_A" aal1 "insert into public.partner_offer_counts (day, offer_id, placement, views) values (current_date, '$PO2', 'home', 999);")" "permission denied"
check_console "a user cannot read offer results" "$(console_call "$USER_A" aal2 "select public.console_partner_offer_stats('$PO2');")" "not_authorized"
PC_STATS="$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_stats('$PO2', 30);")"
# Five views on Home plus the one on More.
check_console "offer results carry the 30-day totals" "$PC_STATS" '"totals": {"opens": 2, "views": 6, "visits": 1}'
check_console "offer results split by placement" "$PC_STATS" '"placement": "offers"'
check_console "the overview reports the counting switch" "$(console_call "$CON_OWNER" aal2 "select public.console_partners_overview();")" '"measurement_enabled": true'
if psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events where action = 'partners.measurement_enabled';" | grep -qv '^0$'; then pass "Console: switching counting on is audited"; else fail "Console: no audit row for the counting switch"; fi
check_console "owner switches counting off" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_measurement_set(false);")" "f"
check_console "nothing is counted once switched off" "$(console_call "$USER_A" aal1 "select public.partner_count('[{\"offer\":\"$PO2\",\"placement\":\"home\",\"views\":1}]'::jsonb);")" "} 0 $"

# Advertiser self-service (20270406000000). $1 is SQL run as service_role, the way the web server calls it.
pp_call() { psql -d pfe_rls -t -A -c "set role service_role; $1" 2>&1 | tr '\n' ' '; }
PP_H="$(printf 'a%.0s' $(seq 64))"; PP_H2="$(printf 'b%.0s' $(seq 64))"; PP_BANK="$(printf 'c%.0s' $(seq 64))"
PP_OFFER="'Learning','Learn to code','Free intro course','Anyone in Rwanda','Terms apply to this course','https://example.com/code','2099-12-31',true,null"
check_console "an enquiry is stored with a reference" "$(pp_call "select public.partner_enquiry_submit('Kigali Books','Ann','Ann@Example.com','+250 788 000 000','kigalibooks.example','brand',true,'Tell me more','cybersafehills');")" "E-[CDFGHJKMNPQRTWXY34679][CDFGHJKMNPQRTWXY34679][CDFGHJKMNPQRTWXY34679]-[CDFGHJKMNPQRTWXY34679][CDFGHJKMNPQRTWXY34679][CDFGHJKMNPQRTWXY34679]"
pp_call "select public.partner_enquiry_submit('Kigali Books','Ann','ann@example.com',null,null,'brand',true,null,'cybersafehills');" >/dev/null
PP_ENQ="$(psql -d pfe_rls -t -A -c "select count(*) || '/' || min(email) from public.partner_enquiries;")"
if [ "$PP_ENQ" = "1/ann@example.com" ]; then pass "Partner enquiries: a repeat within minutes is not a second enquiry"; else fail "Partner enquiries: expected 1/ann@example.com, got $PP_ENQ"; fi
check_console "a visitor cannot send an enquiry straight to the database" "$(console_call "$USER_A" aal1 "select public.partner_enquiry_submit('X Co','X','x@example.com',null,null,'brand',false,null,'oneledger');")" "permission denied"
check_console "support cannot read enquiries" "$(console_call "$CON_SUPPORT" aal2 "select public.console_partner_enquiry_list();")" "not_authorized"
check_console "owner reads enquiries" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_enquiry_list('open');")" "Kigali Books"
PP_E="$(psql -d pfe_rls -t -A -c "select id from public.partner_enquiries;")"
check_console "support cannot create an advertiser link" "$(console_call "$CON_SUPPORT" aal2 "select public.console_partner_invite_create('Kigali Books','brand','$PP_H',30);")" "not_authorized"
check_console_ok "owner creates an advertiser link from an enquiry" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_invite_create('Kigali Books','brand','$PP_H',30,'$PP_E');")"
check_console "the enquiry is marked invited" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_enquiry_list('invited');")" "Kigali Books"
PP_REFS="$(psql -d pfe_rls -t -A -c "select count(distinct r) || '/' || bool_and(r ~ '^E-[CDFGHJKMNPQRTWXY34679]{3}-[CDFGHJKMNPQRTWXY34679]{3}$') from (select public.partner_enquiry_new_ref() as r from generate_series(1, 200)) x;")"
if [ "$PP_REFS" = "200/true" ]; then pass "Partner enquiries: references are random and easy to read"; else fail "Partner enquiries: expected 200/true references, got $PP_REFS"; fi
check_console "support cannot email a link" "$(console_call "$CON_SUPPORT" aal2 "select public.console_partner_link_email_begin('$PP_H','ann@example.com');")" "not_authorized"
check_console "emailing a link needs the second step" "$(console_call "$CON_OWNER" aal1 "select public.console_partner_link_email_begin('$PP_H','ann@example.com');")" "mfa_required"
check_console "two addresses are refused" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_link_email_begin('$PP_H','a@example.com,b@example.com');")" "invalid_email"
check_console "an unknown link cannot be emailed" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_link_email_begin('$PP_H2','ann@example.com');")" "link_unavailable"
check_console "owner emails a link, greeting the enquirer by name" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_link_email_begin('$PP_H','Ann@Example.com');")" '"contact": "Ann"'
check_console "another address is not greeted by that name" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_link_email_begin('$PP_H','bob@example.com');")" '"contact": null'
check_console_ok "the send is recorded" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_link_email_sent('$PP_H');")"
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events e where action = 'partners.link_emailed' and to_jsonb(e)::text not like '%example.com%';")" = "1" ]; then pass "Partner link: an emailed link is audited without the address"; else fail "Partner link: the audit row for an emailed link is missing or names the address"; fi
for n in 3 4 5; do console_call "$CON_OWNER" aal2 "select public.console_partner_link_email_begin('$PP_H','ann@example.com');" >/dev/null; done
check_console "a link is emailed at most five times" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_link_email_begin('$PP_H','ann@example.com');")" "too_many_emails"
check_console "a signed-in user cannot use a link directly" "$(console_call "$USER_A" aal1 "select public.partner_portal_view('$PP_H');")" "permission denied"
check_console "an unknown link opens nothing" "$(pp_call "select public.partner_portal_view('$PP_H2');")" "link_unavailable"
check_console "a link opens its advertiser" "$(pp_call "select public.partner_portal_view('$PP_H');")" '"advertiser": "Kigali Books"'
check_console "a brand cannot send a Banking offer" "$(pp_call "select public.partner_portal_offer_save('$PP_H',null,'Banking','Loans now','Quick loans','Adults','Terms apply to this loan','https://example.com/loan','2099-12-31',false,'This is a paid placement, not a OneLedger recommendation.');")" "financial_pairing"
check_console "a past end date is refused" "$(pp_call "select public.partner_portal_offer_save('$PP_H',null,'Learning','Learn','Course','Anyone','Terms apply here','https://example.com','2020-01-01',false,null);")" "invalid_end_date"
pp_call "select public.partner_portal_offer_save('$PP_H',null,$PP_OFFER);" >/dev/null
PP_O="$(psql -d pfe_rls -t -A -c "select id from public.partner_offers where submitted_via = 'partner';")"
PP_A="$(psql -d pfe_rls -t -A -c "select advertiser_id from public.partner_offers where id = '$PP_O';")"
if console_call "$CON_OWNER" aal2 "select public.console_partner_offer_list('in_review');" | grep -q "$PP_O"; then fail "Partner link: a draft is in the review queue"; else pass "Partner link: a draft is not in the review queue"; fi
check_console "a draft cannot be approved" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PP_O','approve','looks good to me');")" "invalid_transition"
check_console_ok "a link sets the brand look" "$(pp_call "select public.partner_portal_brand_set('$PP_H','https://kigalibooks.example',null,'#112233',null,'light','$PP_A/logo-00000000-0000-0000-0000-000000000011.png');")"
check_console "a link cannot use another advertiser's logo folder" "$(pp_call "select public.partner_portal_brand_set('$PP_H',null,null,null,null,'light','$PO1_ADV/logo-00000000-0000-0000-0000-000000000011.png');")" "invalid_setting"
check_console_ok "a link adds a banner" "$(pp_call "select public.partner_portal_asset_set('$PP_H','$PP_O','wide','$PP_O/wide-00000000-0000-0000-0000-000000000012.png',1284,600,5000);")"
check_console "replacing a banner returns the old file" "$(pp_call "select public.partner_portal_asset_set('$PP_H','$PP_O','wide','$PP_O/wide-00000000-0000-0000-0000-000000000013.png',1284,600,5000);")" "000000000012.png"
check_console "a banner of the wrong shape is refused" "$(pp_call "select public.partner_portal_asset_set('$PP_H','$PP_O','wide','$PP_O/wide-00000000-0000-0000-0000-000000000014.png',800,800,5000);")" "invalid_setting"
check_console "a link cannot touch another advertiser's offer" "$(pp_call "select public.partner_portal_asset_set('$PP_H','$PO1','wide');")" "not_found"
check_console "a link cannot submit another advertiser's offer" "$(pp_call "select public.partner_portal_submit('$PP_H','$PO1');")" "not_found"
check_console "submitting sends it to review" "$(pp_call "select public.partner_portal_submit('$PP_H','$PP_O');")" "P-0"
check_console "the submitted offer is in the review queue" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_list('in_review');")" "$PP_O"
check_console "a submitted offer is locked for the advertiser" "$(pp_call "select public.partner_portal_offer_save('$PP_H','$PP_O',$PP_OFFER);")" "offer_locked"
check_console "the banners are locked too" "$(pp_call "select public.partner_portal_asset_set('$PP_H','$PP_O','wide');")" "offer_locked"
check_console "the brand look is locked while in review" "$(pp_call "select public.partner_portal_brand_set('$PP_H',null,null,'#ff0000',null,'light');")" "brand_locked"
check_console "staff ask for changes" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PP_O','request_changes','Please shorten the headline');")" "changes_requested"
check_console "the advertiser sees what to change" "$(pp_call "select public.partner_portal_view('$PP_H');")" "Please shorten the headline"
check_console_ok "the advertiser edits it" "$(pp_call "select public.partner_portal_offer_save('$PP_H','$PP_O',$PP_OFFER);")"
check_console "and submits it again" "$(pp_call "select public.partner_portal_submit('$PP_H','$PP_O');")" "P-0"
check_console "staff approve it" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_offer_decide('$PP_O','approve','INTERNAL checked the brand');")" "approved"
check_console "the approved offer reaches the app" "$(console_call "$USER_A" aal1 "select public.partner_feed();")" "Learn to code"
check_console "a live brand look cannot be changed by link" "$(pp_call "select public.partner_portal_brand_set('$PP_H',null,null,'#ff0000',null,'light');")" "brand_locked"
if pp_call "select public.partner_portal_view('$PP_H');" | grep -q INTERNAL; then fail "Partner link: an internal approval note is shown to the advertiser"; else pass "Partner link: approval notes stay internal"; fi
console_call "$CON_OWNER" aal2 "select public.console_partner_invite_create('First Bank','financial_provider','$PP_BANK',30);" >/dev/null
check_console "a financial provider needs a disclosure" "$(pp_call "select public.partner_portal_offer_save('$PP_BANK',null,'Banking','Savings','Save more','Adults','Terms apply to this account','https://example.com/save','2099-12-31',false,null);")" "partner_offer_banking_disclosure"
check_console "a financial provider cannot pose as another category" "$(pp_call "select public.partner_portal_offer_save('$PP_BANK',null,$PP_OFFER);")" "financial_pairing"
if pp_call "select public.partner_portal_view('$PP_BANK');" | grep -q "Understand accounts"; then fail "Partner link: a staff-entered offer is shown to the advertiser"; else pass "Partner link: staff-entered offers stay private"; fi
for n in $(seq 10); do pp_call "select public.partner_portal_offer_save('$PP_H',null,$PP_OFFER);" >/dev/null; done
check_console "a link holds at most ten open ads" "$(pp_call "select public.partner_portal_offer_save('$PP_H',null,$PP_OFFER);")" "too_many_open"
PP_I="$(psql -d pfe_rls -t -A -c "select id from public.partner_invites where token_hash = '$PP_H';")"
check_console_ok "owner withdraws a link" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_invite_revoke('$PP_I');")"
check_console "a withdrawn link cannot be emailed" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_link_email_begin('$PP_H','ann@example.com');")" "link_unavailable"
check_console "a withdrawn link opens nothing" "$(pp_call "select public.partner_portal_view('$PP_H');")" "link_unavailable"
psql -d pfe_rls -c "update public.partner_invites set expires_at = now() - interval '1 minute' where token_hash = '$PP_BANK';" >/dev/null
check_console "an expired link opens nothing" "$(pp_call "select public.partner_portal_view('$PP_BANK');")" "link_unavailable"
if console_call "$CON_OWNER" aal2 "select public.console_partner_invite_list();" | grep -q "$PP_H"; then fail "Partner link: the console list exposes a token digest"; else pass "Partner link: the console list carries no token digest"; fi
check_console_ok "owner deletes an enquiry" "$(console_call "$CON_OWNER" aal2 "select public.console_partner_enquiry_delete('$PP_E');")"
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.partner_enquiries;")" = "0" ]; then pass "Partner enquiries: deletion removes the contact details"; else fail "Partner enquiries: the enquiry is still stored"; fi

# ===========================================================================
# Provider tariffs (20270107000000_provider_tariffs). Clients see verified
# tariffs only; verification needs tiers; verified tariffs are frozen; tiers
# cannot overlap; no client can write. Uses USER_A / USER_B.
# ===========================================================================
echo "=== Provider tariffs ==="

PT_PROV="$(psql -d pfe_rls -t -A -c "insert into public.service_providers (slug, display_name, kind, networks) values ('pt-test-provider', 'PT Test Provider', 'mno', array['mtn']) returning id;" | head -1)"
PT_T="$(psql -d pfe_rls -t -A -c "insert into public.provider_tariffs (service_provider_id, transaction_type, recipient_scope, effective_from, source_label, source_url) values ('$PT_PROV', 'send_money', 'any', '2026-01-01', 'PT fictional tariff (test data)', 'https://example.invalid/tariff') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.provider_tariff_tiers (tariff_id, min_amount_minor, max_amount_minor, fee_type, fixed_fee_minor) values ('$PT_T', 0, 1000, 'fixed', 100);
  insert into public.provider_tariff_tiers (tariff_id, min_amount_minor, max_amount_minor, fee_type, percentage_bps, min_fee_minor, max_fee_minor) values ('$PT_T', 1001, null, 'percentage', 100, 150, 5000);
" >/dev/null && pass "provider tariffs: adjacent, non-overlapping tiers (a closed band then an open one) are accepted" || fail "provider tariffs: valid tiers were refused"

pt_sql_fails() { # label regex sql
  if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "$3" >/dev/null 2>$ARTIFACT_DIR/pfe_pt.log; then
    fail "provider tariffs: $1 was accepted"
  elif grep -qE "$2" $ARTIFACT_DIR/pfe_pt.log; then
    pass "provider tariffs: $1 is refused"
  else
    fail "provider tariffs: $1 refused with an unexpected error: $(cat $ARTIFACT_DIR/pfe_pt.log)"
  fi
  rm -f $ARTIFACT_DIR/pfe_pt.log
}

# --- drafts are invisible to every client ---
PT_DRAFT_A="$(as_user "$USER_A" "select (select count(*) from public.provider_tariffs where id = '$PT_T') || '|' || (select count(*) from public.provider_tariff_tiers where tariff_id = '$PT_T');" | tail -1)"
if [ "$PT_DRAFT_A" = "0|0" ]; then
  pass "provider tariffs: a draft (unverified) tariff and its tiers are invisible to clients"
else
  fail "provider tariffs: a client sees a draft ('$PT_DRAFT_A', want 0|0)"
fi

# --- verification needs evidence ---
PT_EMPTY="$(psql -d pfe_rls -t -A -c "insert into public.provider_tariffs (service_provider_id, transaction_type, recipient_scope, effective_from, source_label) values ('$PT_PROV', 'cash_withdrawal', 'any', '2026-01-01', 'PT empty tariff') returning id;" | head -1)"
pt_sql_fails "verifying a tariff that has no tiers" "tariff_needs_tiers" "update public.provider_tariffs set verified_at = now() where id = '$PT_EMPTY';"
pt_sql_fails "a tariff with no source label" "violates check constraint" "insert into public.provider_tariffs (service_provider_id, transaction_type, effective_from, source_label) values ('$PT_PROV', 'airtime', '2026-01-01', '   ');"
pt_sql_fails "a plain-http source link" "violates check constraint" "insert into public.provider_tariffs (service_provider_id, transaction_type, effective_from, source_label, source_url) values ('$PT_PROV', 'airtime', '2026-01-01', 'x', 'http://example.invalid');"
pt_sql_fails "a window that ends before it starts" "violates check constraint" "insert into public.provider_tariffs (service_provider_id, transaction_type, effective_from, effective_to, source_label) values ('$PT_PROV', 'airtime', '2026-06-01', '2026-01-01', 'x');"

# --- tier shape and overlap ---
pt_sql_fails "an overlapping band" "tier_overlap" "insert into public.provider_tariff_tiers (tariff_id, min_amount_minor, max_amount_minor, fee_type, fixed_fee_minor) values ('$PT_T', 500, 2000, 'fixed', 1);"
pt_sql_fails "a band that overlaps the open-ended one" "tier_overlap" "insert into public.provider_tariff_tiers (tariff_id, min_amount_minor, max_amount_minor, fee_type, fixed_fee_minor) values ('$PT_T', 999999, 9999999, 'fixed', 1);"
pt_sql_fails "a fixed tier with no fixed fee" "violates check constraint" "insert into public.provider_tariff_tiers (tariff_id, min_amount_minor, max_amount_minor, fee_type) values ('$PT_EMPTY', 0, 10, 'fixed');"
pt_sql_fails "a percentage tier that also carries a fixed fee" "violates check constraint" "insert into public.provider_tariff_tiers (tariff_id, min_amount_minor, max_amount_minor, fee_type, fixed_fee_minor, percentage_bps) values ('$PT_EMPTY', 0, 10, 'percentage', 5, 100);"
pt_sql_fails "a band whose maximum is below its minimum" "violates check constraint" "insert into public.provider_tariff_tiers (tariff_id, min_amount_minor, max_amount_minor, fee_type, fixed_fee_minor) values ('$PT_EMPTY', 100, 10, 'fixed', 1);"

# --- verify, then clients see exactly the verified tariff and its tiers ---
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.provider_tariffs set verified_at = now() where id = '$PT_T';" >/dev/null && pass "provider tariffs: a tariff with tiers can be verified" || fail "provider tariffs: verification of a complete tariff failed"
PT_VIS_A="$(as_user "$USER_A" "select (select count(*) from public.provider_tariffs where id = '$PT_T') || '|' || (select count(*) from public.provider_tariff_tiers where tariff_id = '$PT_T');" | tail -1)"
PT_VIS_B="$(as_user "$USER_B" "select (select count(*) from public.provider_tariffs where id = '$PT_T') || '|' || (select count(*) from public.provider_tariff_tiers where tariff_id = '$PT_T');" | tail -1)"
PT_EMPTY_VIS="$(as_user "$USER_A" "select count(*) from public.provider_tariffs where id = '$PT_EMPTY';" | tail -1)"
if [ "$PT_VIS_A" = "1|2" ] && [ "$PT_VIS_B" = "1|2" ] && [ "$PT_EMPTY_VIS" = "0" ]; then
  pass "provider tariffs: once verified, every signed-in user reads the tariff and its two tiers; an unverified one stays hidden"
else
  fail "provider tariffs: visibility wrong (A='$PT_VIS_A' B='$PT_VIS_B' unverified='$PT_EMPTY_VIS')"
fi

# --- verified means frozen ---
pt_sql_fails "changing a tier of a verified tariff" "tariff_verified_immutable" "update public.provider_tariff_tiers set fixed_fee_minor = 1 where tariff_id = '$PT_T' and min_amount_minor = 0;"
pt_sql_fails "adding a tier to a verified tariff" "tariff_verified_immutable" "insert into public.provider_tariff_tiers (tariff_id, min_amount_minor, fee_type) values ('$PT_T', 5000000000, 'none');"
pt_sql_fails "deleting a tier of a verified tariff" "tariff_verified_immutable" "delete from public.provider_tariff_tiers where tariff_id = '$PT_T' and min_amount_minor = 0;"
pt_sql_fails "re-pointing a verified tariff at another source" "tariff_verified_immutable" "update public.provider_tariffs set source_label = 'something else' where id = '$PT_T';"
pt_sql_fails "changing the window of a verified tariff" "tariff_verified_immutable" "update public.provider_tariffs set effective_to = '2030-01-01' where id = '$PT_T';"

# --- the correction path: unverify (it disappears), fix, verify again ---
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.provider_tariffs set verified_at = null where id = '$PT_T';" >/dev/null
PT_GONE="$(as_user "$USER_A" "select count(*) from public.provider_tariffs where id = '$PT_T';" | tail -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.provider_tariff_tiers set fixed_fee_minor = 110 where tariff_id = '$PT_T' and min_amount_minor = 0; update public.provider_tariffs set verified_at = now() where id = '$PT_T';" >/dev/null && PT_FIXED=ok || PT_FIXED=failed
PT_FEE="$(as_user "$USER_A" "select fixed_fee_minor from public.provider_tariff_tiers where tariff_id = '$PT_T' and min_amount_minor = 0;" | tail -1)"
if [ "$PT_GONE" = "0" ] && [ "$PT_FIXED" = "ok" ] && [ "$PT_FEE" = "110" ]; then
  pass "provider tariffs: clearing verified_at hides the tariff, allows a correction, and re-verifying publishes the corrected figure"
else
  fail "provider tariffs: correction path wrong (hidden='$PT_GONE' fixed='$PT_FIXED' fee='$PT_FEE')"
fi

# --- no client can write; anon has nothing ---
for op in "insert into public.provider_tariffs (service_provider_id, transaction_type, effective_from, source_label) values ('$PT_PROV', 'airtime', '2026-01-01', 'forged')" \
          "update public.provider_tariffs set verified_at = now() where id = '$PT_EMPTY'" \
          "delete from public.provider_tariffs where id = '$PT_T'" \
          "insert into public.provider_tariff_tiers (tariff_id, min_amount_minor, fee_type) values ('$PT_EMPTY', 0, 'none')" \
          "update public.provider_tariff_tiers set fixed_fee_minor = 0 where tariff_id = '$PT_T'" \
          "delete from public.provider_tariff_tiers where tariff_id = '$PT_T'"; do
  if as_user "$USER_A" "$op;" >/dev/null 2>&1; then
    PT_WROTE="${PT_WROTE:-}yes "
  fi
done
PT_STILL="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.provider_tariffs where source_label = 'forged') || '|' || (select verified_at is null from public.provider_tariffs where id = '$PT_EMPTY') || '|' || (select count(*) from public.provider_tariff_tiers where tariff_id = '$PT_T');")"
if [ -z "${PT_WROTE:-}" ] && [ "$PT_STILL" = "0|true|2" ]; then
  pass "provider tariffs: a signed-in user cannot insert, update or delete a tariff or a tier"
else
  fail "provider tariffs: a client write got through (flags='${PT_WROTE:-none}', state='$PT_STILL')"
fi
PT_PRIV="$(psql -d pfe_rls -t -A -c "select has_table_privilege('anon','public.provider_tariffs','SELECT')::text || has_table_privilege('anon','public.provider_tariff_tiers','SELECT')::text || has_table_privilege('authenticated','public.provider_tariffs','INSERT')::text || has_table_privilege('authenticated','public.provider_tariff_tiers','DELETE')::text;")"
if [ "$PT_PRIV" = "falsefalsefalsefalse" ]; then
  pass "provider tariffs: anon has no access and authenticated has no write privilege (SELECT only)"
else
  fail "provider tariffs: privileges wrong ('$PT_PRIV')"
fi

# cleanup (deleting a verified tariff cascades its tiers)
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.provider_tariffs where service_provider_id = '$PT_PROV'; delete from public.service_providers where id = '$PT_PROV';" >/dev/null && pass "provider tariffs: deleting a verified tariff cascades its tiers" || fail "provider tariffs: cleanup failed"

echo ""
# ===========================================================================
# Published tariffs for Save On (20270128000000_save_on_published_tariffs). Loaded from
# MTN's and Airtel's own fee pages: five verified tariffs with the published number of
# bands; MTN's eKash route is a flat 20; Airtel has NO person-to-person tariff.
# ===========================================================================
echo "=== Published tariffs (Save On) ==="

pt_count() { psql -d pfe_rls -t -A -c "$1" | head -1; }
PT_Q="from public.provider_tariffs t join public.service_providers p on p.id = t.service_provider_id"
[ "$(pt_count "select count(*) $PT_Q where t.verified_at is not null and t.source_url in ('https://www.mtn.co.rw/momo-tarrif/', 'https://airtelmoney.rw/transaction_fees');")" = "5" ] \
  && pass "published tariffs: five MTN/Airtel tariffs are loaded and verified with an https source" \
  || fail "published tariffs: expected five verified MTN/Airtel tariffs"
PT_TIERS() { pt_count "select count(*) from public.provider_tariff_tiers i join public.provider_tariffs t on t.id = i.tariff_id join public.service_providers p on p.id = t.service_provider_id where p.slug = '$1' and t.transaction_type = '$2' and t.recipient_scope = '$3';"; }
[ "$(PT_TIERS mtn-rwanda send_money same_network)" = "6" ] \
  && pass "published tariffs: MTN person-to-person (same network) has the six published bands" \
  || fail "published tariffs: MTN person-to-person band count is wrong"
[ "$(PT_TIERS mtn-rwanda bank_transfer any)" = "6" ] \
  && [ "$(pt_count "select count(distinct i.fixed_fee_minor) from public.provider_tariff_tiers i join public.provider_tariffs t on t.id = i.tariff_id join public.service_providers p on p.id = t.service_provider_id where p.slug = 'mtn-rwanda' and t.transaction_type = 'bank_transfer';")" = "1" ] \
  && [ "$(pt_count "select max(i.fixed_fee_minor) from public.provider_tariff_tiers i join public.provider_tariffs t on t.id = i.tariff_id join public.service_providers p on p.id = t.service_provider_id where p.slug = 'mtn-rwanda' and t.transaction_type = 'bank_transfer';")" = "20" ] \
  && pass "published tariffs: MTN's eKash route is a flat RWF 20 in all six bands" \
  || fail "published tariffs: MTN's eKash route is not a flat RWF 20"
[ "$(pt_count "select max(i.max_amount_minor) from public.provider_tariff_tiers i join public.provider_tariffs t on t.id = i.tariff_id join public.service_providers p on p.id = t.service_provider_id where p.slug = 'mtn-rwanda' and t.transaction_type = 'send_money';")" = "10000000" ] \
  && pass "published tariffs: MTN person-to-person bands end at RWF 10,000,000" \
  || fail "published tariffs: MTN person-to-person top band is wrong"
[ "$(PT_TIERS airtel-rwanda cash_withdrawal any)" = "14" ] && [ "$(PT_TIERS airtel-rwanda bank_transfer any)" = "13" ] \
  && pass "published tariffs: Airtel Cash-Out (14 bands) and Wallet to Bank (13 bands) are loaded" \
  || fail "published tariffs: Airtel band counts are wrong"
[ "$(pt_count "select count(*) $PT_Q where p.slug = 'airtel-rwanda' and t.transaction_type = 'send_money';")" = "0" ] \
  && pass "published tariffs: Airtel has no person-to-person tariff (none is published)" \
  || fail "published tariffs: an Airtel person-to-person tariff exists without a published source"

echo ""
# ===========================================================================
# Payment splits (20270125000000_payment_split_plans). A capacity plan is only
# accepted for an amount OVER the network's published capacity (eKash RWF
# 10,000,000) with every part within it; parts must add up; parts are attached
# one at a time, the next only after the previous is settled; a stopped plan
# accepts nothing; workspaces are isolated. Uses USER_A / USER_B / WORKSPACE_A.
# ===========================================================================
echo "=== Payment splits ==="

PS_PLAN() { # $1 key, $2 total, $3 parts json
  echo "{\"workspace_id\":\"$WORKSPACE_A\",\"idempotency_key\":\"$1\",\"kind\":\"capacity\",\"network_slug\":\"ekash\",\"payment_type\":\"pay_person\",\"total_amount_minor\":$2,\"planned_parts\":$3,\"planned_fee_minor\":60,\"fee_basis\":\"published_maximum\"}"
}
ps_refused() { # label regex user sql
  if as_user "$3" "$4" >/dev/null 2>$ARTIFACT_DIR/pfe_ps.log; then
    fail "payment splits: $1 was accepted"
  elif grep -qE "$2" $ARTIFACT_DIR/pfe_ps.log; then
    pass "payment splits: $1 is refused"
  else
    fail "payment splits: $1 refused with an unexpected error: $(cat $ARTIFACT_DIR/pfe_ps.log)"
  fi
  rm -f $ARTIFACT_DIR/pfe_ps.log
}

PS_R1="$(as_user "$USER_A" "select public.create_payment_split_plan('$(PS_PLAN ps-1 25000000 '["10000000","10000000","5000000"]')'::jsonb);")"
PS_ID="$(psql -d pfe_rls -t -A -c "select id from public.payment_split_plans where workspace_id = '$WORKSPACE_A' and idempotency_key = 'ps-1';")"
if [ -n "$PS_ID" ]; then
  pass "payment splits: a capacity plan for 25,000,000 in three parts within capacity is accepted"
else
  fail "payment splits: valid capacity plan was not created ($PS_R1)"
fi
PS_R2="$(as_user "$USER_A" "select public.create_payment_split_plan('$(PS_PLAN ps-1 25000000 '["10000000","10000000","5000000"]')'::jsonb);")"
PS_N="$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_split_plans where workspace_id = '$WORKSPACE_A' and idempotency_key = 'ps-1';")"
if [ "$PS_N" = "1" ] && echo "$PS_R2" | grep -q '"existed": true'; then
  pass "payment splits: create_payment_split_plan is idempotent on the key"
else
  fail "payment splits: idempotency failed (rows=$PS_N r2=$PS_R2)"
fi

ps_refused "an amount that does NOT exceed capacity (10,000,000 exactly)" "not_over_capacity" "$USER_A" "select public.create_payment_split_plan('$(PS_PLAN ps-2 10000000 '["5000000","5000000"]')'::jsonb);"
ps_refused "a part above capacity" "part_over_capacity" "$USER_A" "select public.create_payment_split_plan('$(PS_PLAN ps-3 25000000 '["12000000","8000000","5000000"]')'::jsonb);"
ps_refused "parts that do not add up to the total" "parts_do_not_sum" "$USER_A" "select public.create_payment_split_plan('$(PS_PLAN ps-4 25000000 '["10000000","10000000","4000000"]')'::jsonb);"
ps_refused "a single part" "invalid_parts" "$USER_A" "select public.create_payment_split_plan('$(PS_PLAN ps-5 25000000 '["25000000"]')'::jsonb);"
ps_refused "a plan in another user's workspace" "not_authorized" "$USER_B" "select public.create_payment_split_plan('$(PS_PLAN ps-6 25000000 '["10000000","10000000","5000000"]')'::jsonb);"
ps_refused "a fee-saving plan without a verified tariff" "fee_saving_needs_verified_tariff" "$USER_A" "select public.create_payment_split_plan('{\"workspace_id\":\"$WORKSPACE_A\",\"kind\":\"fee_saving\",\"payment_type\":\"pay_person\",\"total_amount_minor\":151000,\"planned_parts\":[\"150000\",\"1000\"],\"fee_basis\":\"none\"}'::jsonb);"

PS_B_SEES="$(as_user "$USER_B" "select count(*) from public.payment_split_plans where id = '$PS_ID';")"
if [ "$PS_B_SEES" = "0" ]; then
  pass "payment splits: another workspace's member cannot read the plan (RLS)"
else
  fail "payment splits: plan visible across workspaces ($PS_B_SEES)"
fi

PS_MK_INTENT() { # $1 key, $2 amount
  as_user "$USER_A" "select public.create_payment_intent('{\"workspace_id\":\"$WORKSPACE_A\",\"idempotency_key\":\"$1\",\"payment_type\":\"pay_person\",\"amount_minor\":$2,\"recipient_kind\":\"phone\",\"recipient_msisdn_normalized\":\"250781234567\"}'::jsonb);" >/dev/null
  psql -d pfe_rls -t -A -c "select id from public.payment_intents where workspace_id = '$WORKSPACE_A' and idempotency_key = '$1';"
}
PS_I1="$(PS_MK_INTENT ps-i1 10000000)"
PS_I2="$(PS_MK_INTENT ps-i2 10000000)"
PS_IBAD="$(PS_MK_INTENT ps-ibad 9999999)"

ps_refused "attaching a part whose amount is not the planned amount" "amount_mismatch" "$USER_A" "select public.attach_intent_to_split_plan('$PS_ID', '$PS_IBAD', 1);"
as_user "$USER_A" "select public.attach_intent_to_split_plan('$PS_ID', '$PS_I1', 1);" >/dev/null && pass "payment splits: part 1 attaches" || fail "payment splits: part 1 did not attach"
ps_refused "attaching part 2 before part 1 is settled" "previous_part_not_settled" "$USER_A" "select public.attach_intent_to_split_plan('$PS_ID', '$PS_I2', 2);"

as_user "$USER_A" "select public.transition_payment_intent('$PS_I1', 'initiated', null, '{}'::jsonb);" >/dev/null
as_user "$USER_A" "select public.transition_payment_intent('$PS_I1', 'awaiting_verification', null, '{}'::jsonb);" >/dev/null
as_user "$USER_A" "select public.manually_confirm_payment('$PS_I1', 'done');" >/dev/null
as_user "$USER_A" "select public.attach_intent_to_split_plan('$PS_ID', '$PS_I2', 2);" >/dev/null && pass "payment splits: part 2 attaches once part 1 is successful" || fail "payment splits: part 2 did not attach after part 1 settled"

PS_STOP="$(as_user "$USER_A" "select public.stop_payment_split_plan('$PS_ID');")"
PS_STOPPED="$(psql -d pfe_rls -t -A -c "select (stopped_at is not null)::text from public.payment_split_plans where id = '$PS_ID';")"
PS_I2_STATE="$(psql -d pfe_rls -t -A -c "select state from public.payment_intents where id = '$PS_I2';")"
PS_I1_STATE="$(psql -d pfe_rls -t -A -c "select state from public.payment_intents where id = '$PS_I1';")"
if [ "$PS_STOPPED" = "true" ] && [ "$PS_I2_STATE" = "cancelled" ] && [ "$PS_I1_STATE" = "successful" ]; then
  pass "payment splits: stopping cancels unsent draft parts and leaves a settled part alone"
else
  fail "payment splits: stop misbehaved (stopped=$PS_STOPPED part1=$PS_I1_STATE part2=$PS_I2_STATE out=$PS_STOP)"
fi
PS_I3="$(PS_MK_INTENT ps-i3 5000000)"
ps_refused "attaching a part to a stopped plan" "plan_stopped" "$USER_A" "select public.attach_intent_to_split_plan('$PS_ID', '$PS_I3', 3);"


echo ""
# ===========================================================================
# Save On savings (20270129000000_save_on_savings). A fee-saving plan's saving (fee as one
# transfer minus fee as parts, from a verified tariff) counts ONLY once every part is
# settled; a plan still being sent is "expected"; a stopped plan and a capacity plan count
# for nothing; the windows go by when the last part settled; workspaces are isolated.
# ===========================================================================
echo "=== Save On savings ==="

SO_PLAN() { # $1 key
  echo "{\"workspace_id\":\"$WORKSPACE_A\",\"idempotency_key\":\"$1\",\"kind\":\"fee_saving\",\"payment_type\":\"pay_person\",\"currency\":\"RWF\",\"total_amount_minor\":180000,\"planned_parts\":[\"150000\",\"30000\"],\"single_fee_minor\":1500,\"planned_fee_minor\":500,\"fee_basis\":\"verified_tariff\",\"threshold\":\"balanced\"}"
}
SO_REPORT() { # $1 user, $2 json path like {periods,6,saved_minor}
  as_user "$1" "select public.save_on_report('$WORKSPACE_A') #>> '$2';"
}
SO_SETTLE() { # $1 intent
  as_user "$USER_A" "select public.transition_payment_intent('$1', 'initiated', null, '{}'::jsonb);" >/dev/null
  as_user "$USER_A" "select public.transition_payment_intent('$1', 'awaiting_verification', null, '{}'::jsonb);" >/dev/null
  as_user "$USER_A" "select public.manually_confirm_payment('$1', 'done');" >/dev/null
}
so_check() { # label expected actual
  if [ "$3" = "$2" ]; then pass "save on savings: $1"; else fail "save on savings: $1 (expected $2, got $3)"; fi
}

SO_BASE="$(SO_REPORT "$USER_A" '{periods,6,saved_minor}')"
so_check "nothing is saved before any fee-saving plan completes" "0" "$SO_BASE"

as_user "$USER_A" "select public.create_payment_split_plan('$(SO_PLAN so-1)'::jsonb);" >/dev/null
SO_ID="$(psql -d pfe_rls -t -A -c "select id from public.payment_split_plans where workspace_id = '$WORKSPACE_A' and idempotency_key = 'so-1';")"
SO_I1="$(PS_MK_INTENT so-i1 150000)"
SO_I2="$(PS_MK_INTENT so-i2 30000)"
as_user "$USER_A" "select public.attach_intent_to_split_plan('$SO_ID', '$SO_I1', 1);" >/dev/null
SO_SETTLE "$SO_I1"
so_check "a plan with only part 1 settled saves nothing yet" "0" "$(SO_REPORT "$USER_A" '{periods,6,saved_minor}')"
so_check "...and is reported as in progress" "1" "$(SO_REPORT "$USER_A" '{in_progress,plans}')"
so_check "...with the saving it is expected to make" "1000" "$(SO_REPORT "$USER_A" '{in_progress,expected_saving_minor}')"

as_user "$USER_A" "select public.attach_intent_to_split_plan('$SO_ID', '$SO_I2', 2);" >/dev/null
SO_SETTLE "$SO_I2"
so_check "once every part is settled the saving counts (1,500 as one, 500 as parts: 1,000)" "1000" "$(SO_REPORT "$USER_A" '{periods,6,saved_minor}')"
so_check "...in the last 24 hours too" "1000" "$(SO_REPORT "$USER_A" '{periods,0,saved_minor}')"
so_check "...with the fee it would have been as one transfer" "1500" "$(SO_REPORT "$USER_A" '{periods,6,would_have_paid_minor}')"
so_check "...and the fee it was as parts" "500" "$(SO_REPORT "$USER_A" '{periods,6,paid_minor}')"
so_check "...counting the plan and its two transfers" "1/2" "$(SO_REPORT "$USER_A" '{periods,6,plans}')/$(SO_REPORT "$USER_A" '{periods,6,transfers}')"
so_check "...which is no longer in progress" "0" "$(SO_REPORT "$USER_A" '{in_progress,plans}')"
so_check "...and is the latest completed plan" "1000" "$(SO_REPORT "$USER_A" '{recent,0,saved_minor}')"

# The windows go by when the last part settled: ten days ago is outside 7 days, inside 2 weeks.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_intents set manually_confirmed_at = now() - interval '10 days', verified_at = null where id in ('$SO_I1', '$SO_I2');" >/dev/null
so_check "a plan finished 10 days ago is not in the last 24 hours" "0" "$(SO_REPORT "$USER_A" '{periods,0,saved_minor}')"
so_check "...nor in the last 7 days" "0" "$(SO_REPORT "$USER_A" '{periods,1,saved_minor}')"
so_check "...but is in the last 2 weeks" "1000" "$(SO_REPORT "$USER_A" '{periods,2,saved_minor}')"
so_check "...and in the last month and all time" "1000/1000" "$(SO_REPORT "$USER_A" '{periods,3,saved_minor}')/$(SO_REPORT "$USER_A" '{periods,6,saved_minor}')"

# A plan that is stopped before every part is settled claims nothing.
as_user "$USER_A" "select public.create_payment_split_plan('$(SO_PLAN so-2)'::jsonb);" >/dev/null
SO_ID2="$(psql -d pfe_rls -t -A -c "select id from public.payment_split_plans where workspace_id = '$WORKSPACE_A' and idempotency_key = 'so-2';")"
SO_I3="$(PS_MK_INTENT so-i3 150000)"
as_user "$USER_A" "select public.attach_intent_to_split_plan('$SO_ID2', '$SO_I3', 1);" >/dev/null
SO_SETTLE "$SO_I3"
as_user "$USER_A" "select public.stop_payment_split_plan('$SO_ID2');" >/dev/null
so_check "a stopped plan adds nothing to the savings" "1000" "$(SO_REPORT "$USER_A" '{periods,6,saved_minor}')"
so_check "...and is not counted as in progress" "0" "$(SO_REPORT "$USER_A" '{in_progress,plans}')"

# The eKash over-capacity plan (ps-1, earlier) saves no fee, so it never appears.
so_check "a capacity plan is never counted as a saving" "1" "$(SO_REPORT "$USER_A" '{periods,6,plans}')"

# Another workspace's member sees none of it (RLS).
so_check "another workspace's member sees no savings" "0" "$(SO_REPORT "$USER_B" '{periods,6,saved_minor}')"
so_check "...and no recent plans" "0" "$(as_user "$USER_B" "select jsonb_array_length(public.save_on_report('$WORKSPACE_A') -> 'recent');")"


# ===========================================================================
# Sender photos on payment-request transfers (20270130000000). Two (and more)
# real accounts with synthetic data. The payer's payment is verified by the
# real SMS reconciler, not by setting verified_at by hand.
# ===========================================================================
echo "=== payment-request sender photos ==="

PH_USER() { # $1 email, $2 first name -> user id (personal Space is created by trigger)
  local id
  id="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('$1') returning id;" | head -1)"
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.profiles set first_name = '$2', display_name = '$2 Synthetic' where id = '$id';" >/dev/null
  echo "$id"
}
PH_WS() { psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$1' and w.kind = 'personal';" | head -1; }
PH_PHOTO() { # $1 user, $2 object uuid suffix digit
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.profiles set profile_avatar = jsonb_build_object('kind','photo','color','indigo','sticker',null,'path','$1/00000000-0000-0000-0000-00000000000$2.jpg') where id = '$1';" >/dev/null
}
PH_NOPHOTO() { psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.profiles set profile_avatar = '{\"kind\":\"initials\",\"color\":\"indigo\",\"sticker\":null,\"path\":null}' where id = '$1';" >/dev/null; }

PH_R="$(PH_USER ph-recipient@example.com Rita)"; PH_RWS="$(PH_WS "$PH_R")"
PH_S="$(PH_USER ph-sender@example.com Sam)";    PH_SWS="$(PH_WS "$PH_S")"
PH_T="$(PH_USER ph-second@example.com Tess)";   PH_TWS="$(PH_WS "$PH_T")"
PH_X="$(PH_USER ph-stranger@example.com Xan)";  PH_XWS="$(PH_WS "$PH_X")"
PH_PHOTO "$PH_S" 1; PH_PHOTO "$PH_T" 2

PH_ACCT() { # $1 id suffix, $2 workspace
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.accounts (id, workspace_id, name, provider, currency) values ('00000000-0000-0000-0000-0000000091$1', '$2', 'PH $1', 'mtn_momo', 'RWF');" >/dev/null
  echo "00000000-0000-0000-0000-0000000091$1"
}
PH_RACC="$(PH_ACCT 01 "$PH_RWS")"; PH_SACC="$(PH_ACCT 02 "$PH_SWS")"; PH_TACC="$(PH_ACCT 03 "$PH_TWS")"

# PH_TX runs inside $( ), so the id counter lives in a file.
PH_SEQ=$ARTIFACT_DIR/ph_seq; echo 0 > "$PH_SEQ"
PH_TX() { # $1 workspace, $2 account, $3 direction, $4 amount, $5 counterparty ref -> txn id
  local n mm tx type principal reason
  local seq; seq=$(($(cat "$PH_SEQ")+1)); echo "$seq" > "$PH_SEQ"; n="$(printf '%04d' "$seq")"
  mm="00000000-0000-0000-0000-00000092$n"; tx="00000000-0000-0000-0000-00000093$n"
  if [ "$3" = "in" ]; then type=money_received; principal="$4"; reason=settled_incoming
  else type=send_money; principal="-$4"; reason=settled_outgoing_with_fee; fi
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
    insert into public.momo_messages (id, raw_message, processing_status) values ('$mm', 'ph $n', 'processed');
    insert into public.transactions (id, momo_message_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, counterparty_name, counterparty_reference, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
    values ('$tx', '$mm', '$2', '$1', '$type', '$3', 'success', $4, 0, now(), 'test', 'SYNTHETIC NAME', '$5', 'settled', true, $principal, 0, '$reason');" >/dev/null
  echo "$tx"
}

PH_DEST="0788000111"
PH_REQ() { # $1 n, $2 amount, [$3 type], [$4 destination] -> request id
  as_user_aal "$PH_R" "aal2" "select public.create_payment_request('$PH_RWS', $2, 'RWF', '${3:-momo_phone}', '${4:-$PH_DEST}', 'Rita', null, now() + interval '7 days', '$(printf '%064d' "$1")');" | tail -1
}
PH_HASH() { printf '%064d' "$1"; }
PH_PAYLOAD() { # $1 workspace, $2 key -- amount and recipient here are hostile on purpose
  echo "{\"workspace_id\":\"$1\",\"idempotency_key\":\"$2\",\"payment_type\":\"pay_merchant\",\"amount_minor\":1,\"recipient_name\":\"Mallory\",\"recipient_msisdn_normalized\":\"250799999999\",\"merchant_code\":\"999999\",\"avatar_path\":\"x/y.jpg\",\"payer_user_id\":\"$PH_X\"}"
}
PH_PREP() { # $1 user, $2 workspace, $3 request n, $4 key -> intent id
  as_user "$1" "select public.create_payment_request_intent('$(PH_HASH "$3")', '$(PH_PAYLOAD "$2" "$4")'::jsonb) ->> 'id';"
}
PH_HANDOFF() { # $1 user, $2 intent
  as_user "$1" "select public.transition_payment_intent('$2', 'initiated', null, '{}'::jsonb);" >/dev/null
  as_user "$1" "select public.transition_payment_intent('$2', 'awaiting_verification', null, '{}'::jsonb);" >/dev/null
}
PH_CHOOSE() { as_user "$1" "select coalesce(public.set_payment_request_photo_choice('$2', $3)::text, 'null');"; }
PH_VERIFY() { # $1 payer ws, $2 payer acct, $3 amount -> payer txn id; real reconciler
  local tx; tx="$(PH_TX "$1" "$2" out "$3" "$PH_DEST")"
  psql -d pfe_rls -t -A -c "set role service_role; select public.reconcile_transaction_with_payment_intents('$tx', 'apply');" >/dev/null
  echo "$tx"
}
# A sender is matched only when both sides are within five minutes of each other.
# Both are stamped now(), so a pause in the run (a sleeping laptop) would push
# them apart; give the incoming side the payer's own time instead.
PH_ALIGN() { # $1 incoming txn, $2 payer txn
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.transactions set occurred_at = (select occurred_at from public.transactions where id = '$2') where id = '$1';" >/dev/null
}
PH_LINK() { as_user_aal "$PH_R" "aal2" "select public.link_payment_request_transaction('$1', '$2');" >/dev/null; }
PH_SENDER() { # $1 txn -> 'none' (no slot) | 'fallback' | 'name|path'
  local out
  out="$(psql -d pfe_rls -t -A -c "set role service_role; select coalesce(sender_name || '|' || avatar_path, 'fallback') from public.payment_request_sender_photos(array['$1'::uuid]);" | grep -v '^SET$' || true)"
  echo "${out:-none}"
}
ph_check() { if [ "$3" = "$2" ]; then pass "photos: $1"; else fail "photos: $1 (expected '$2', got '$3')"; fi; }
ph_refused() { # label regex user sql
  if as_user "$3" "$4" >/dev/null 2>$ARTIFACT_DIR/pfe_ph.log; then fail "photos: $1 was accepted"
  elif grep -qE "$2" $ARTIFACT_DIR/pfe_ph.log; then pass "photos: $1 is refused"
  else fail "photos: $1 refused with an unexpected error: $(cat $ARTIFACT_DIR/pfe_ph.log)"; fi
  rm -f $ARTIFACT_DIR/pfe_ph.log
}
PH_SPATH="$PH_S/00000000-0000-0000-0000-000000000001.jpg"

# --- preparing the payment: everything about the money comes from the request ---
PH_Q1="$(PH_REQ 9101 41000)"
PH_I1="$(PH_PREP "$PH_S" "$PH_SWS" 9101 ph-key-0001)"
ph_check "amount, recipient and type come from the request, not the caller" "41000|250788000111|Rita|pay_person|" \
  "$(psql -d pfe_rls -t -A -c "select amount_minor || '|' || recipient_msisdn_normalized || '|' || recipient_name || '|' || payment_type || '|' || coalesce(merchant_code,'') from public.payment_intents where id = '$PH_I1';")"
ph_check "the payer is the signed-in user, whatever the payload says" "$PH_S" \
  "$(psql -d pfe_rls -t -A -c "select payer_user_id from public.payment_request_payers where payment_intent_id = '$PH_I1';")"
ph_check "a retry with the same key returns the same intent" "$PH_I1" "$(PH_PREP "$PH_S" "$PH_SWS" 9101 ph-key-0001)"
ph_check "...and leaves one intent and one share row" "1/1" \
  "$(psql -d pfe_rls -t -A -c "select (select count(*) from public.payment_intents where workspace_id = '$PH_SWS' and idempotency_key = 'ph-key-0001') || '/' || (select count(*) from public.payment_request_payers where payment_request_id = '$PH_Q1');")"
PH_REQ 9102 41001 >/dev/null
ph_refused "reusing a key for another request" "idempotency_conflict" "$PH_S" "select public.create_payment_request_intent('$(PH_HASH 9102)', '$(PH_PAYLOAD "$PH_SWS" ph-key-0001)'::jsonb);"
ph_refused "preparing from a Space the caller is not in" "not_authorized" "$PH_X" "select public.create_payment_request_intent('$(PH_HASH 9101)', '$(PH_PAYLOAD "$PH_SWS" ph-key-x001)'::jsonb);"
ph_refused "paying your own request" "own_payment_request" "$PH_R" "select public.create_payment_request_intent('$(PH_HASH 9101)', '$(PH_PAYLOAD "$PH_RWS" ph-key-r001)'::jsonb);"
ph_refused "paying from someone else's account" "invalid_account" "$PH_X" "select public.create_payment_request_intent('$(PH_HASH 9101)', '$(PH_PAYLOAD "$PH_XWS" ph-key-x002 | sed "s/}\$/,\"source_account_id\":\"$PH_SACC\"}/")'::jsonb);"
ph_refused "an unknown request token" "payment_request_not_found" "$PH_X" "select public.create_payment_request_intent('$(PH_HASH 9999)', '$(PH_PAYLOAD "$PH_XWS" ph-key-x003)'::jsonb);"

# --- the choice: opt-in, write-once, only with a photo at the time ---
ph_check "the review screen may offer sharing (saved photo, personal Space)" "true" "$(as_user "$PH_S" "select public.payment_request_photo_option('$PH_I1') ->> 'can_share';")"
ph_check "nothing is shared before a choice is recorded" "" "$(psql -d pfe_rls -t -A -c "select share_photo from public.payment_request_payers where payment_intent_id = '$PH_I1';")"
ph_check "another user cannot choose for the payer" "null" "$(PH_CHOOSE "$PH_X" "$PH_I1" true)"
ph_check "another user is offered nothing" "" "$(as_user "$PH_X" "select public.payment_request_photo_option('$PH_I1');")"
PH_HANDOFF "$PH_S" "$PH_I1"
ph_check "the payer opts in" "true" "$(PH_CHOOSE "$PH_S" "$PH_I1" true)"
ph_check "a retry with a different choice changes nothing" "true" "$(PH_CHOOSE "$PH_S" "$PH_I1" false)"

# --- lifecycle on a verified, linked transfer ---
PH_IN1="$(PH_TX "$PH_RWS" "$PH_RACC" in 41000 0788000222)"
ph_check "an unlinked incoming payment has no sender slot" "none" "$(PH_SENDER "$PH_IN1")"
PH_LINK "$PH_Q1" "$PH_IN1"
ph_check "linked but the payer's payment is still pending: fallback" "fallback" "$(PH_SENDER "$PH_IN1")"
PH_OUT1="$(PH_VERIFY "$PH_SWS" "$PH_SACC" 41000)"
PH_ALIGN "$PH_IN1" "$PH_OUT1"
ph_check "SMS-verified, linked and shared: the sender's name and current photo" "Sam Synthetic|$PH_SPATH" "$(PH_SENDER "$PH_IN1")"

# --- the same sender, a different transfer with sharing off ---
PH_Q3="$(PH_REQ 9103 42000)"; PH_I3="$(PH_PREP "$PH_S" "$PH_SWS" 9103 ph-key-0003)"; PH_HANDOFF "$PH_S" "$PH_I3"
ph_check "sharing off is recorded as off" "false" "$(PH_CHOOSE "$PH_S" "$PH_I3" false)"
PH_VERIFY "$PH_SWS" "$PH_SACC" 42000 >/dev/null
PH_IN3="$(PH_TX "$PH_RWS" "$PH_RACC" in 42000 0788000222)"; PH_LINK "$PH_Q3" "$PH_IN3"
ph_check "a transfer sent with sharing off shows the fallback" "fallback" "$(PH_SENDER "$PH_IN3")"

# --- evidence rules, each broken and restored on the first transfer ---
ph_break() { # label, break sql, restore sql
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "$2" >/dev/null
  ph_check "$1: fallback" "fallback" "$(PH_SENDER "$PH_IN1")"
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "$3" >/dev/null
  ph_check "$1: restored" "Sam Synthetic|$PH_SPATH" "$(PH_SENDER "$PH_IN1")"
}
for PH_SRC in manual statement import bank_card; do
  ph_break "payer payment with source '$PH_SRC' (not a captured message)" "update public.transactions set source = '$PH_SRC' where id = '$PH_OUT1';" "update public.transactions set source = 'mtn_momo' where id = '$PH_OUT1';"
done
for PH_EDIT in "counterparty_reference = '0788000999'" "amount_rwf = 1" "occurred_at = now() - interval '1 day'" "source = 'bank_card'" "direction = 'neutral'" "status = 'unknown'" "external_transaction_id = 'forged'"; do
  ph_refused "the payer rewriting captured evidence directly ($PH_EDIT)" "evidence is read-only" "$PH_S" "update public.transactions set $PH_EDIT where id = '$PH_OUT1';"
done
ph_check "the payer can still edit their own non-evidence fields" "1" "$(as_user "$PH_S" "update public.transactions set notes = 'rent' where id = '$PH_OUT1' returning 1;")"
ph_break "payer paid a different number" "update public.transactions set counterparty_reference = '0788000333' where id = '$PH_OUT1';" "update public.transactions set counterparty_reference = '$PH_DEST' where id = '$PH_OUT1';"
ph_break "the two sides are ten minutes apart" "update public.transactions set occurred_at = occurred_at - interval '10 minutes' where id = '$PH_OUT1';" "update public.transactions set occurred_at = occurred_at + interval '10 minutes' where id = '$PH_OUT1';"
ph_break "payer only confirmed by hand (no SMS)" "update public.payment_intents set verified_at = null where id = '$PH_I1';" "update public.payment_intents set verified_at = now() where id = '$PH_I1';"
ph_break "payer intent reversed" "update public.payment_intents set state = 'reversed' where id = '$PH_I1';" "update public.payment_intents set state = 'successful' where id = '$PH_I1';"
ph_break "payer intent cancelled" "update public.payment_intents set state = 'cancelled' where id = '$PH_I1';" "update public.payment_intents set state = 'successful' where id = '$PH_I1';"
ph_break "incoming payment pending" "update public.transactions set status = 'pending', settlement_state = 'pending', affects_balance = false, principal_effect_rwf = 0 where id = '$PH_IN1';" "update public.transactions set status = 'success', settlement_state = 'settled', affects_balance = true, principal_effect_rwf = 41000 where id = '$PH_IN1';"
ph_break "incoming payment reversed" "update public.transactions set status = 'reversed', settlement_state = 'reversed', affects_balance = false, principal_effect_rwf = 0 where id = '$PH_IN1';" "update public.transactions set status = 'success', settlement_state = 'settled', affects_balance = true, principal_effect_rwf = 41000 where id = '$PH_IN1';"
ph_break "incoming payment failed" "update public.transactions set status = 'failed', settlement_state = 'failed', affects_balance = false, principal_effect_rwf = 0 where id = '$PH_IN1';" "update public.transactions set status = 'success', settlement_state = 'settled', affects_balance = true, principal_effect_rwf = 41000 where id = '$PH_IN1';"

# --- someone else holding the link cannot attach a face ---
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_requests set status = 'open', matched_transaction_id = null where id = '$PH_Q1';" >/dev/null
PH_IT="$(PH_PREP "$PH_T" "$PH_TWS" 9101 ph-key-t001)"; PH_HANDOFF "$PH_T" "$PH_IT"; PH_CHOOSE "$PH_T" "$PH_IT" true >/dev/null
as_user "$PH_T" "select public.manually_confirm_payment('$PH_IT', 'I sent it');" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_requests set status = 'matched', matched_transaction_id = '$PH_IN1' where id = '$PH_Q1';" >/dev/null
ph_check "a second link holder who only taps 'I sent it' changes nothing" "Sam Synthetic|$PH_SPATH" "$(PH_SENDER "$PH_IN1")"
PH_OUTT="$(PH_TX "$PH_TWS" "$PH_TACC" out 41000 "$PH_DEST")"
PH_ALIGN "$PH_OUTT" "$PH_IN1"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_intents set verified_at = now(), linked_transaction_id = '$PH_OUTT' where id = '$PH_IT';" >/dev/null
ph_check "two people with equally good evidence: show nobody" "fallback" "$(PH_SENDER "$PH_IN1")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_intents set verified_at = null, linked_transaction_id = null where id = '$PH_IT';" >/dev/null

# --- replace, remove, revoke ---
PH_PHOTO "$PH_S" 7
ph_check "a replaced photo is the one served" "Sam Synthetic|$PH_S/00000000-0000-0000-0000-000000000007.jpg" "$(PH_SENDER "$PH_IN1")"
PH_NOPHOTO "$PH_S"
ph_check "removing the photo: fallback" "fallback" "$(PH_SENDER "$PH_IN1")"
PH_PHOTO "$PH_S" 1
ph_check "uploading again does not revive the revoked grant" "fallback" "$(PH_SENDER "$PH_IN1")"

PH_GRANT() { # $1 request n, $2 amount, $3 key -> sets PH_INX (incoming) for a fresh verified shared transfer
  local q i paid
  q="$(PH_REQ "$1" "$2")"; i="$(PH_PREP "$PH_S" "$PH_SWS" "$1" "$3")"; PH_HANDOFF "$PH_S" "$i"; PH_CHOOSE "$PH_S" "$i" true >/dev/null
  paid="$(PH_VERIFY "$PH_SWS" "$PH_SACC" "$2")"
  PH_INX="$(PH_TX "$PH_RWS" "$PH_RACC" in "$2" 0788000222)"; PH_ALIGN "$PH_INX" "$paid"; PH_LINK "$q" "$PH_INX"
}
PH_GRANT 9104 43000 ph-key-0004
ph_check "a new transfer after re-uploading can be shared" "Sam Synthetic|$PH_SPATH" "$(PH_SENDER "$PH_INX")"
ph_check "another user revoking does not touch the sender's grants" "0" "$(as_user "$PH_X" "select public.revoke_my_shared_photos();")"
ph_check "stop sharing on past payments revokes the live grant" "1" "$(as_user "$PH_S" "select public.revoke_my_shared_photos();")"
ph_check "...fallback afterwards" "fallback" "$(PH_SENDER "$PH_INX")"
PH_GRANT 9105 44000 ph-key-0005
ph_check "...and it does not block a later, separate opt-in" "Sam Synthetic|$PH_SPATH" "$(PH_SENDER "$PH_INX")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.profiles set status = 'suspended' where id = '$PH_S';" >/dev/null
ph_check "a suspended sender: fallback" "fallback" "$(PH_SENDER "$PH_INX")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.profiles set status = 'active' where id = '$PH_S';" >/dev/null
ph_check "...and reinstating does not revive it" "fallback" "$(PH_SENDER "$PH_INX")"

# --- no photo at hand-off ---
PH_Q6="$(PH_REQ 9106 45000)"; PH_NOPHOTO "$PH_S"
PH_I6="$(PH_PREP "$PH_S" "$PH_SWS" 9106 ph-key-0006)"; PH_HANDOFF "$PH_S" "$PH_I6"
ph_check "no saved photo: no sharing offered" "false" "$(as_user "$PH_S" "select public.payment_request_photo_option('$PH_I6') ->> 'can_share';")"
ph_check "no saved photo: asking to share records off" "false" "$(PH_CHOOSE "$PH_S" "$PH_I6" true)"
PH_PHOTO "$PH_S" 1
PH_VERIFY "$PH_SWS" "$PH_SACC" 45000 >/dev/null
PH_IN6="$(PH_TX "$PH_RWS" "$PH_RACC" in 45000 0788000222)"; PH_LINK "$PH_Q6" "$PH_IN6"
ph_check "a photo uploaded later is not applied to that transfer" "fallback" "$(PH_SENDER "$PH_IN6")"

# --- an older client records no choice ---
PH_Q7="$(PH_REQ 9107 46000)"; PH_I7="$(PH_PREP "$PH_S" "$PH_SWS" 9107 ph-key-0007)"; PH_HANDOFF "$PH_S" "$PH_I7"
PH_VERIFY "$PH_SWS" "$PH_SACC" 46000 >/dev/null
PH_IN7="$(PH_TX "$PH_RWS" "$PH_RACC" in 46000 0788000222)"; PH_LINK "$PH_Q7" "$PH_IN7"
ph_check "no recorded choice grants nothing" "fallback" "$(PH_SENDER "$PH_IN7")"

# --- no opting in after the payment has settled (e.g. handed off on the web) ---
PH_REQ 9110 49000 >/dev/null; PH_I10="$(PH_PREP "$PH_S" "$PH_SWS" 9110 ph-key-0010)"; PH_HANDOFF "$PH_S" "$PH_I10"
as_user "$PH_S" "select public.manually_confirm_payment('$PH_I10', 'sent');" >/dev/null
ph_check "a first choice made after settlement records off" "false" "$(PH_CHOOSE "$PH_S" "$PH_I10" true)"

# --- a shared Space is not the operator ---
PH_ORG="$(as_user "$PH_S" "select public.create_organization_workspace('PH Org');")"
PH_REQ 9108 47000 >/dev/null; PH_I8="$(PH_PREP "$PH_S" "$PH_ORG" 9108 ph-key-0008)"; PH_HANDOFF "$PH_S" "$PH_I8"
ph_check "paying as an organization offers no personal photo" "false" "$(as_user "$PH_S" "select public.payment_request_photo_option('$PH_I8') ->> 'can_share';")"
ph_check "...and asking anyway records off" "false" "$(PH_CHOOSE "$PH_S" "$PH_I8" true)"
PH_REQ 9109 48000 merchant_code 123456 >/dev/null; PH_I9="$(PH_PREP "$PH_S" "$PH_SWS" 9109 ph-key-0009)"
ph_check "a merchant-code request offers no sharing (it can never be verified)" "false" "$(as_user "$PH_S" "select public.payment_request_photo_option('$PH_I9') ->> 'can_share';")"

# --- direct access ---
ph_refused "calling the resolver as a signed-in user (even the recipient)" "permission denied" "$PH_R" "select * from public.payment_request_sender_photos(array['$PH_IN1'::uuid]);"
ph_refused "calling the eligibility helper directly" "permission denied" "$PH_X" "select public._payment_photo_sender_eligible('$PH_S', '$PH_SWS');"
ph_refused "writing a share row directly" "permission denied" "$PH_S" "update public.payment_request_payers set revoked_at = null where payer_user_id = '$PH_S';"
ph_refused "inserting a share row directly" "permission denied" "$PH_X" "insert into public.payment_request_payers (payment_request_id, payment_intent_id, payer_user_id) values ('$PH_Q1', '$PH_I1', '$PH_X');"
ph_check "the recipient cannot read who prepared a payment" "0" "$(as_user "$PH_R" "select count(*) from public.payment_request_payers;")"
ph_check "a stranger reads no share rows" "0" "$(as_user "$PH_X" "select count(*) from public.payment_request_payers;")"
ph_check "a stranger cannot read the recipient's transaction (the viewer check the API runs first)" "0" "$(as_user "$PH_X" "select count(*) from public.transactions where id = '$PH_IN1';")"
ph_check "the recipient can" "1" "$(as_user "$PH_R" "select count(*) from public.transactions where id = '$PH_IN1';")"
ph_check "anon can execute none of the new functions" "0" "$(psql -d pfe_rls -t -A -c "select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in ('create_payment_request_intent','payment_request_photo_option','set_payment_request_photo_choice','revoke_my_shared_photos','payment_request_sender_photos','_payment_photo_sender_eligible') and has_function_privilege('anon', oid, 'EXECUTE');")"
ph_check "the avatar bucket keeps only its three owner policies" "profile_avatars_delete_own,profile_avatars_insert_own,profile_avatars_read_own" "$(psql -d pfe_rls -t -A -c "select string_agg(policyname, ',' order by policyname collate \"C\") from pg_policies where schemaname='storage' and policyname like 'profile_avatars%';")"

# --- erasure removes the sender's share rows and keeps the recipient's history ---
# PH_T has a share row and no SMS-verified payment. (Erasing a user with a
# verified payment intent is covered under "Verified-intent deletion" below,
# fixed by 20270131000000.)
ph_check "the second payer has a share row before erasure" "1" "$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_request_payers where payer_user_id = '$PH_T';")"
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.execute_account_deletion('$PH_T');" >$ARTIFACT_DIR/pfe_ph_erase.log 2>&1; then
  ph_check "erasing a payer removes their share rows" "0" "$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_request_payers where payer_user_id = '$PH_T';")"
  ph_check "...and the recipient's transaction remains, with the fallback" "fallback" "$(PH_SENDER "$PH_IN1")"
else
  fail "photos: erasing a payer failed: $(cat $ARTIFACT_DIR/pfe_ph_erase.log | tr '\n' ' ')"
fi
rm -f $ARTIFACT_DIR/pfe_ph_erase.log "$PH_SEQ"

# ===========================================================================
# Verified-intent deletion (20270131000000): a verified payment intent must
# keep its linked transaction (payment_intents_verified_needs_link), so the
# ON DELETE SET NULL on linked_transaction_id cannot fire for one. Every
# path that deletes transactions has to deal with the intent first (account
# erasure) or keep the transaction (import rollback). Reuses pfe_rls.
# ===========================================================================
echo "=== Verified-intent deletion ==="

VL_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('vl-user@example.com') returning id;" | head -1)"
VL_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id=w.id where m.user_id='$VL_U' and w.kind='personal';" | head -1)"
VL_ACCT="00000000-0000-0000-0000-0000000e1f01"
VL_TX="00000000-0000-0000-0000-0000000e1f02"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.accounts (id, workspace_id, name, provider, currency) values ('$VL_ACCT', '$VL_WS', 'VL acct', 'mtn_momo', 'RWF');" >/dev/null
VL_INTENT="$(as_user "$VL_U" "select (public.create_payment_intent('{\"workspace_id\":\"$VL_WS\",\"idempotency_key\":\"VL-1\",\"payment_type\":\"pay_person\",\"amount_minor\":6100,\"recipient_kind\":\"phone\",\"recipient_name\":\"VL Payee\",\"recipient_msisdn_normalized\":\"250788616161\"}'::jsonb)->>'id');")"
as_user "$VL_U" "select public.transition_payment_intent('$VL_INTENT', 'initiated', null, '{}'::jsonb);" >/dev/null
as_user "$VL_U" "select public.transition_payment_intent('$VL_INTENT', 'awaiting_verification', null, '{}'::jsonb);" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  insert into public.momo_messages (id, raw_message, processing_status) values ('00000000-0000-0000-0000-0000000e1f03', 'vl', 'processed');
  insert into public.transactions (id, momo_message_id, account_id, workspace_id, source, transaction_type, direction, status, currency, amount_rwf, fee_rwf, counterparty_reference, occurred_at, parser_version)
  values ('$VL_TX', '00000000-0000-0000-0000-0000000e1f03', '$VL_ACCT', '$VL_WS', 'mtn_momo', 'send_money', 'out', 'success', 'RWF', 6100, 0, '0788616161', now(), 'test');" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.reconcile_transaction_with_payment_intents('$VL_TX', 'apply');" >/dev/null
VL_PRE="$(psql -d pfe_rls -t -A -c "select state || '|' || (verified_at is not null)::text || '|' || coalesce(linked_transaction_id::text,'null') from public.payment_intents where id = '$VL_INTENT';")"
if [ "$VL_PRE" = "successful|true|$VL_TX" ]; then
  pass "Verified-intent deletion: fixture ready (an SMS-verified intent linked to its transaction)"
else
  fail "Verified-intent deletion: fixture wrong ('$VL_PRE')"
fi

# The rule itself stays: a live verified intent cannot lose its transaction.
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.transactions where id = '$VL_TX';" >/dev/null 2>$ARTIFACT_DIR/pfe_vl_g.log; then
  fail "Verified-intent deletion: a live verified intent's transaction was deleted"
elif grep -q 'payment_intents_verified_needs_link' $ARTIFACT_DIR/pfe_vl_g.log; then
  pass "Verified-intent deletion: deleting a live verified intent's transaction is still refused"
else
  fail "Verified-intent deletion: delete failed for another reason"; sed 's/^/  VL| /' $ARTIFACT_DIR/pfe_vl_g.log >&2
fi
rm -f $ARTIFACT_DIR/pfe_vl_g.log

set +e
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.execute_account_deletion('$VL_U');" > $ARTIFACT_DIR/pfe_vl.log 2>&1
VL_RC=$?
set -e
if [ "$VL_RC" != "0" ]; then fail "Verified-intent deletion: execute_account_deletion exit=$VL_RC"; sed 's/^/  VL| /' $ARTIFACT_DIR/pfe_vl.log >&2; fi
rm -f $ARTIFACT_DIR/pfe_vl.log
VL_POST="$(psql -d pfe_rls -t -A -c "
  select (select count(*) from auth.users where id='$VL_U')
    || '|' || (select count(*) from public.workspaces where id='$VL_WS')
    || '|' || (select count(*) from public.transactions where id='$VL_TX')
    || '|' || (select count(*) from public.payment_intents where id='$VL_INTENT')
    || '|' || (select count(*) from public.payment_reconciliations where payment_intent_id='$VL_INTENT')
    || '|' || (select count(*) from public.payment_events where payment_intent_id='$VL_INTENT')
    || '|' || (select count(*) from public.account_deletion_log where deleted_user_id='$VL_U');")"
if [ "$VL_POST" = "0|0|0|0|0|0|1" ]; then
  pass "Verified-intent deletion: account erasure removes a user who has an SMS-verified payment"
else
  fail "Verified-intent deletion: erasure post-state wrong ('$VL_POST', want '0|0|0|0|0|0|1')"
fi

# Import rollback: an imported row that verifies a live intent is retained,
# and the rest of the batch still rolls back.
VL_CB="$(psql -d pfe_rls -t -A -c "insert into public.import_batches (workspace_id, financial_source_id, created_by, source_kind, original_filename, status) values ('$WORKSPACE_A', '$U_SRC', '$USER_A', 'csv', 'verified.csv', 'validated') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.import_records (import_batch_id, workspace_id, row_index, status, normalized) values ('$VL_CB', '$WORKSPACE_A', 0, 'ready', '{\"occurred_at\":\"2026-08-11T09:00:00Z\",\"amount_minor\":6200,\"direction\":\"out\",\"merchant\":\"VL VERIFIED\"}'::jsonb), ('$VL_CB', '$WORKSPACE_A', 1, 'ready', '{\"occurred_at\":\"2026-08-12T09:00:00Z\",\"amount_minor\":6300,\"direction\":\"out\",\"merchant\":\"VL PLAIN\"}'::jsonb);" >/dev/null
as_user "$USER_A" "select public.commit_import_batch('$VL_CB');" >/dev/null
VL_ITX="$(psql -d pfe_rls -t -A -c "select id from public.transactions where import_batch_id = '$VL_CB' and amount_rwf = 6200;")"
VL_IINTENT="$(as_user "$USER_A" "select (public.create_payment_intent('{\"workspace_id\":\"$WORKSPACE_A\",\"idempotency_key\":\"VL-2\",\"payment_type\":\"pay_person\",\"amount_minor\":6200,\"recipient_kind\":\"phone\",\"recipient_name\":\"VL Import\",\"recipient_msisdn_normalized\":\"250788626262\"}'::jsonb)->>'id');")"
as_user "$USER_A" "select public.transition_payment_intent('$VL_IINTENT', 'initiated', null, '{}'::jsonb);" >/dev/null
as_user "$USER_A" "select public.link_payment_manually('$VL_IINTENT', '$VL_ITX');" >/dev/null
set +e
VL_RB="$(as_user "$USER_A" "select (j->>'removed')||','||(j->>'retained')||','||(j->>'complete')||','||(j->'reasons')::text from (select public.rollback_import_batch('$VL_CB') as j) s;" 2>$ARTIFACT_DIR/pfe_vl_rb.log)"
set -e
VL_RB_POST="$(psql -d pfe_rls -t -A -c "select (select string_agg(amount_rwf::text, ',') from public.transactions where import_batch_id = '$VL_CB')
    || '|' || (select (verified_at is not null)::text || ',' || (linked_transaction_id = '$VL_ITX')::text from public.payment_intents where id = '$VL_IINTENT')
    || '|' || (select count(*) from public.raw_financial_events where canonical_transaction_id = '$VL_ITX');")"
if [ "$VL_RB" = '1,1,false,["referenced"]' ] && [ "$VL_RB_POST" = "6200|true,true|1" ]; then
  pass "Verified-intent deletion: import rollback retains the row that verifies a payment and removes the rest"
else
  fail "Verified-intent deletion: rollback wrong (result='$VL_RB' post='$VL_RB_POST')"; sed 's/^/  VL| /' $ARTIFACT_DIR/pfe_vl_rb.log >&2
fi
rm -f $ARTIFACT_DIR/pfe_vl_rb.log

# --- launch waitlist (20270205000000) ---
wl_join() { # wl_join <email> <client>
  psql -d pfe_rls -t -A -c "set role service_role; select public.join_waitlist('$1', 'instagram', 'fees', 'android', null, '$2');" 2>&1 | grep -v '^SET$' | tr '\n' ' '
}
check_console "waitlist: service role can add a sign-up" "$(wl_join ' First@Example.com ' wl-a)" "joined"
check_console "waitlist: a repeat address gets the same answer" "$(wl_join 'first@example.com' wl-a)" "joined"
check_console "waitlist: stored once, lower-cased" "$(psql -d pfe_rls -t -A -c "select count(*) || '|' || min(email) from public.waitlist_signups;")" "^1|first@example.com$"
check_console "waitlist: a bad address is refused" "$(wl_join 'not-an-email' wl-a)" "violates check constraint"
for i in $(seq 1 31); do WL_LAST="$(wl_join 'first@example.com' wl-noisy)"; done
check_console "waitlist: one client is limited per hour" "$WL_LAST" "rate_limited"
check_console "waitlist: another client is still accepted" "$(wl_join 'second@example.com' wl-b)" "joined"
check_console "waitlist: customers cannot call join_waitlist" \
  "$(console_call "$USER_A" aal2 "select public.join_waitlist('x@example.com','x','fees','iphone',null,'h');")" "permission denied"
check_console "waitlist: customers cannot read the table" \
  "$(console_call "$USER_A" aal2 "select count(*) from public.waitlist_signups;")" "permission denied"
for fn in "console_waitlist_overview(30)" "console_waitlist_list()" "console_waitlist_export()"; do
  check_console "waitlist: non-staff cannot call $fn" "$(console_call "$USER_A" aal2 "select public.$fn;")" "not_authorized"
  check_console "waitlist: support agent cannot call $fn" "$(console_call "$CON_SUPPORT" aal2 "select public.$fn;")" "not_authorized"
  check_console "waitlist: staff at aal1 cannot call $fn" "$(console_call "$CON_OWNER" aal1 "select public.$fn;")" "mfa_required"
done
check_console "waitlist: owner sees totals" "$(console_call "$CON_OWNER" aal2 "select public.console_waitlist_overview(30);")" '"total": 2'
check_console "waitlist: owner can list sign-ups" "$(console_call "$CON_OWNER" aal2 "select public.console_waitlist_list();")" "second@example.com"
check_console "waitlist: search narrows the list" "$(console_call "$CON_OWNER" aal2 "select 'rows=' || jsonb_array_length(public.console_waitlist_list(null, 'first'));")" "rows=1 "
check_console "waitlist: owner can export" "$(console_call "$CON_OWNER" aal2 "select public.console_waitlist_export();")" "first@example.com"
WL_ID="$(psql -d pfe_rls -t -A -c "select id from public.waitlist_signups where email = 'second@example.com';")"
console_call "$CON_OWNER" aal2 "select public.console_waitlist_remove('$WL_ID');" >/dev/null
check_console "waitlist: removal deletes the row" "$(psql -d pfe_rls -t -A -c "select count(*) from public.waitlist_signups;")" "^1$"
check_console "waitlist: views, exports and removals are audited" \
  "$(psql -d pfe_rls -t -A -c "select string_agg(distinct action, ',' order by action) from public.console_audit_events where action like 'waitlist.%';")" "waitlist.exported,waitlist.removed,waitlist.viewed"

# Platform controls registry (Feature Management / Configuration): read-only, audited.
check_console "controls: non-staff cannot read" "$(console_call "$USER_A" aal2 "select public.console_platform_controls();")" "not_authorized"
check_console "controls: support agent cannot read" "$(console_call "$CON_SUPPORT" aal2 "select public.console_platform_controls();")" "not_authorized"
check_console "controls: staff at aal1 cannot read" "$(console_call "$CON_OWNER" aal1 "select public.console_platform_controls();")" "mfa_required"
check_console "controls: owner sees the engagement master switch, on after go-live (20270330000000)" \
  "$(console_call "$CON_OWNER" aal2 "select (select (e->>'enabled') from jsonb_array_elements(public.console_platform_controls()->'notification_controls') e where e->>'key'='engagement');")" "true"
check_console "controls: plan enforcement ships off" "$(console_call "$CON_OWNER" aal2 "select public.console_platform_controls()->>'plan_enforcement';")" "false"
check_console "controls: reads are audited" \
  "$(psql -d pfe_rls -t -A -c "select count(*) > 0 from public.console_audit_events where action = 'platform_controls.viewed';")" "t"

# ---------------------------------------------------------------------------
# WhatsApp support foundation: ships dark; logic only (no provider).
# ---------------------------------------------------------------------------
wa_svc() { psql -d pfe_rls -t -A -c "set role service_role; $1" 2>&1 | grep -v '^SET$' | tr '\n' ' '; }
wa_ingest() { wa_svc "select public.support_whatsapp_ingest('$1', 'Test Name', '$2', 'text', \$b\$$3\$b\$);"; }
check_console "whatsapp: every switch ships off" "$(psql -d pfe_rls -t -A -c "select count(*) filter (where enabled) || '/' || count(*) from public.support_channel_controls where key like 'whatsapp\_%';")" "^0/3$"
check_console "whatsapp: ingest while off writes nothing" "$(wa_ingest 250788123456 wamid-1 'hello')" "disabled"
check_console "whatsapp: ...no contact, ticket or message exists" \
  "$(psql -d pfe_rls -t -A -c "select (select count(*) from public.support_contacts) + (select count(*) from public.support_messages) + (select count(*) from public.console_support_tickets where source = 'whatsapp');")" "^0$"
check_console "whatsapp: customers cannot call the ingest function" \
  "$(console_call "$USER_A" aal2 "select public.support_whatsapp_ingest('250788123456','x','w','text','hi');")" "permission denied"
check_console "whatsapp: customers cannot read message tables" "$(console_call "$USER_A" aal2 "select count(*) from public.support_messages;")" "permission denied"
check_console "whatsapp: link codes are unavailable while the channel is off" "$(console_call "$USER_A" aal2 "select public.support_link_code_issue();")" "channel_unavailable"
psql -d pfe_rls -c "update public.support_channel_controls set enabled = true where key = 'whatsapp_inbound';" >/dev/null
check_console "whatsapp: first message creates a ticket" "$(wa_ingest 250788123456 wamid-1 'Hello, I cannot see my wallet')" '"new_ticket": true'
check_console "whatsapp: a redelivered message is a no-op" "$(wa_ingest 250788123456 wamid-1 'Hello, I cannot see my wallet')" "duplicate"
check_console "whatsapp: a second message joins the same ticket" "$(wa_ingest 250788123456 wamid-2 'It disappeared today')" '"new_ticket": false'
check_console "whatsapp: one WhatsApp ticket, two messages" \
  "$(psql -d pfe_rls -t -A -c "select (select count(*) from public.console_support_tickets where source = 'whatsapp') || '/' || (select count(*) from public.support_messages where direction = 'in');")" "^1/2$"
check_console "whatsapp: the ticket is unsorted and unassigned" \
  "$(psql -d pfe_rls -t -A -c "select category || '/' || coalesce(assigned_to::text,'none') from public.console_support_tickets where source = 'whatsapp';")" "^unsorted/none$"
check_console "whatsapp: secret-looking text is flagged, not dropped" "$(wa_ingest 250788123456 wamid-3 'my pin is 4821')" "stored"
check_console "whatsapp: ...flagged sensitive" "$(psql -d pfe_rls -t -A -c "select sensitive from public.support_messages where provider_message_id = 'wamid-3';")" "^t$"
WA_TICKET="$(psql -d pfe_rls -t -A -c "select id from public.console_support_tickets where source = 'whatsapp';")"
WA_CONV="$(psql -d pfe_rls -t -A -c "select id from public.support_conversations;")"
WA_CONTACT="$(psql -d pfe_rls -t -A -c "select id from public.support_contacts;")"
check_console "whatsapp: non-staff cannot read a conversation" "$(console_call "$USER_A" aal2 "select public.console_support_conversation_get('$WA_TICKET');")" "not_authorized"
check_console "whatsapp: staff at aal1 cannot read a conversation" "$(console_call "$CON_SUPPORT" aal1 "select public.console_support_conversation_get('$WA_TICKET');")" "mfa_required"
check_console "whatsapp: the number is never returned in full" \
  "$(console_call "$CON_SUPPORT" aal2 "select position('250788123456' in public.console_support_conversation_get('$WA_TICKET')::text);")" " 0 $"
check_console "whatsapp: sensitive text is hidden until revealed" \
  "$(console_call "$CON_SUPPORT" aal2 "select m->>'body' is null from jsonb_array_elements(public.console_support_conversation_get('$WA_TICKET')->'messages') m where (m->>'sensitive')::boolean;")" "t"
check_console "whatsapp: reveal returns the text and is audited" \
  "$(console_call "$CON_SUPPORT" aal2 "select count(*) from jsonb_array_elements(public.console_support_conversation_get('$WA_TICKET', true)->'messages') m where m->>'body' = 'my pin is 4821';")" "1"
check_console "whatsapp: opening a conversation marks it read" "$(psql -d pfe_rls -t -A -c "select unread_inbound from public.support_conversations;")" "^0$"
check_console "whatsapp: ticket list marks the channel and awaiting-staff" \
  "$(console_call "$CON_SUPPORT" aal2 "select r->>'source' || '/' || (r->>'awaiting_staff') from jsonb_array_elements(public.console_support_list('active')->'rows') r;")" "whatsapp/true"
check_console "whatsapp: reply refused while outbound is off" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_reply('$WA_CONV', 'We are looking into it', 'token-0001');")" "channel_disabled"
psql -d pfe_rls -c "update public.support_channel_controls set enabled = true where key = 'whatsapp_outbound';" >/dev/null
check_console "whatsapp: non-staff cannot reply" "$(console_call "$USER_A" aal2 "select public.console_support_reply('$WA_CONV', 'hi', 'token-0002');")" "not_authorized"
check_console "whatsapp: a reply inside the window is queued" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_reply('$WA_CONV', 'We are looking into it', 'token-0001');")" "[0-9a-f]\{8\}-"
check_console "whatsapp: a double click sends once" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_reply('$WA_CONV', 'We are looking into it', 'token-0001');" >/dev/null; psql -d pfe_rls -t -A -c "select count(*) from public.support_messages where direction = 'out';")" "^1$"
check_console "whatsapp: replying takes the ticket and starts work" \
  "$(psql -d pfe_rls -t -A -c "select status || '/' || (assigned_to is not null) from public.console_support_tickets where source = 'whatsapp';")" "^in_progress/true$"
check_console "whatsapp: the ticket no longer awaits staff" \
  "$(console_call "$CON_SUPPORT" aal2 "select r->>'awaiting_staff' from jsonb_array_elements(public.console_support_list('active')->'rows') r;")" "false"
check_console "whatsapp: the outbox hands out the queued message with the number" \
  "$(wa_svc "select public.support_outbox_claim(10);")" "250788123456"
WA_OUT="$(psql -d pfe_rls -t -A -c "select id from public.support_messages where direction = 'out';")"
wa_svc "select public.support_outbox_complete('$WA_OUT', 'wamid-out-1');" >/dev/null
check_console "whatsapp: delivery status moves forward" "$(wa_svc "select public.support_whatsapp_status('wamid-out-1', 'delivered');")" "applied"
check_console "whatsapp: an out-of-order older status is ignored" "$(wa_svc "select public.support_whatsapp_status('wamid-out-1', 'sent');")" "ignored"
check_console "whatsapp: a message body cannot be edited" "$(psql -d pfe_rls -t -A -c "update public.support_messages set body = 'x' where id = '$WA_OUT';" 2>&1)" "support_messages_immutable"
check_console "whatsapp: a message cannot be deleted" "$(psql -d pfe_rls -t -A -c "delete from public.support_messages where id = '$WA_OUT';" 2>&1)" "support_messages_immutable"
psql -d pfe_rls -c "update public.support_conversations set window_expires_at = now() - interval '1 hour';" >/dev/null
check_console "whatsapp: free text is refused once the window has closed" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_reply('$WA_CONV', 'Any news?', 'token-0003');")" "window_closed"
check_console "whatsapp: an unapproved template is refused" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_reply('$WA_CONV', null, 'token-0004', 'ticket_reply_notice');")" "reply_template_unavailable"
psql -d pfe_rls -c "update public.support_templates set approval_state = 'approved' where name = 'ticket_reply_notice';" >/dev/null
check_console "whatsapp: an approved template works after the window closes" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_reply('$WA_CONV', null, 'token-0004', 'ticket_reply_notice');")" "[0-9a-f]\{8\}-"
check_console "whatsapp: a new inbound message reopens the window" "$(wa_ingest 250788123456 wamid-4 'Any news?')" "stored"
check_console "whatsapp: ...window is open again" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_conversation_get('$WA_TICKET')->>'window_open';")" "true"
# identity by proof
WA_CODE="$(console_call "$USER_A" aal2 "select public.support_link_code_issue();" | grep -o 'OL-[A-Z0-9]\{6\}' | head -1)"
check_console "whatsapp: a customer can get a one-time link code" "$WA_CODE" "^OL-[A-Z0-9][A-Z0-9][A-Z0-9][A-Z0-9][A-Z0-9][A-Z0-9]$"
check_console "whatsapp: sending the code links the number" "$(wa_ingest 250788000111 wamid-5 "$WA_CODE")" '"linked": true'
check_console "whatsapp: the code is stored only as a hash" "$(psql -d pfe_rls -t -A -c "select count(*) from public.support_whatsapp_links where code_hash = '$WA_CODE';")" "^0$"
check_console "whatsapp: the code text is not kept in the message" "$(psql -d pfe_rls -t -A -c "select count(*) from public.support_messages where body like '%$WA_CODE%';")" "^0$"
check_console "whatsapp: a linked ticket is tied to the customer" \
  "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_support_tickets where source = 'whatsapp' and customer_id = '$USER_A';")" "^1$"
check_console "whatsapp: a used code cannot link again" "$(wa_ingest 250788000222 wamid-6 "$WA_CODE")" '"linked": false'
check_console "whatsapp: support agents cannot block numbers" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_contact_block('$WA_CONTACT', true);")" "not_authorized"
console_call "$CON_OWNER" aal2 "select public.console_support_contact_block('$WA_CONTACT', true);" >/dev/null
check_console "whatsapp: a blocked number raises nothing" "$(wa_ingest 250788123456 wamid-7 'hello again')" "blocked"
check_console "whatsapp: replies to a blocked number are refused" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_reply('$WA_CONV', 'hi', 'token-0005');")" "contact_blocked"
check_console "whatsapp: only owners and admins change channel switches" "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_channel_set('whatsapp_autoreply', true);")" "not_authorized"
check_console "whatsapp: the owner can change a switch" "$(console_call "$CON_OWNER" aal2 "select public.console_support_channel_set('whatsapp_autoreply', true);")" "enabled"
check_console "whatsapp: the registry shows the three WhatsApp switches and the three in-app support switches" \
  "$(console_call "$CON_OWNER" aal2 "select jsonb_array_length(public.console_platform_controls()->'support_channels');")" "6"
check_console "whatsapp: views, replies and switches are audited, text is not" \
  "$(psql -d pfe_rls -t -A -c "select string_agg(distinct action, ',' order by action) from public.console_audit_events where action like 'support.%' and action not in ('support.ticket_escalated','support.status_changed');")" "support.channel.set.*support.whatsapp.reply.*support.whatsapp.sensitive_revealed.*support.whatsapp.viewed"
check_console "whatsapp: audit rows never hold message text" "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events where metadata::text like '%wallet%' or metadata::text like '%4821%';")" "^0$"

# --- shared rate limiter (20270403000000) ---
rl_call() { # rl_call <bucket> <limit> <window_seconds> -> t | f | error text
  psql -d pfe_rls -t -A -c "set role service_role; select public.consume_rate_limit('$1', $2, $3);" 2>&1 | grep -v '^SET$' | tr -d '\n'
}
rl_rejects() { # rl_rejects <label> <got>  (psql adds a CONTEXT line, so match, don't compare)
  if printf '%s' "$2" | grep -q "invalid rate limit arguments"; then pass "Rate limiter: $1"; else fail "Rate limiter: $1 (got: '$2')"; fi
}
rl_check() { # rl_check <label> <got> <want exactly>
  if [ "$2" = "$3" ]; then pass "Rate limiter: $1"; else fail "Rate limiter: $1 (got: '$2', want: '$3')"; fi
}
RL_SEQ="$(rl_call rl-seq 3 600)$(rl_call rl-seq 3 600)$(rl_call rl-seq 3 600)$(rl_call rl-seq 3 600)$(rl_call rl-seq 3 600)"
rl_check "allows exactly the limit, then refuses (3 allowed, 2 refused)" "$RL_SEQ" "tttff"
rl_check "a different bucket is counted separately" "$(rl_call rl-other 3 600)" "t"
rl_check "a limit of 1 refuses the second call" "$(rl_call rl-one 1 600)$(rl_call rl-one 1 600)" "tf"
rl_rejects "a non-positive limit is rejected" "$(rl_call rl-bad 0 600)"
rl_rejects "a non-positive window is rejected" "$(rl_call rl-bad 5 0)"
rl_rejects "an oversized bucket key is rejected" "$(rl_call "$(printf 'x%.0s' $(seq 201))" 5 600)"
if printf '%s' "$(console_call "$USER_A" aal2 "select public.consume_rate_limit('rl-cust', 5, 600);")" | grep -q "permission denied"; then
  pass "Rate limiter: a signed-in customer cannot call it"
else
  fail "Rate limiter: a signed-in customer can call consume_rate_limit"
fi
if [ "$(psql -d pfe_rls -t -A -c "set role anon; select has_function_privilege('anon', 'public.consume_rate_limit(text,integer,integer)', 'execute');" | grep -v '^SET$')" = "f" ]; then
  pass "Rate limiter: anon cannot execute it"
else
  fail "Rate limiter: anon can execute consume_rate_limit"
fi
# 40 callers at the same instant against a limit of 15 must admit exactly 15
# (the atomic upsert, not a read-then-write). This is the launch-day burst.
RL_BURST="$(seq 40 | xargs -P 40 -I{} psql -d pfe_rls -t -A -c "set role service_role; select public.consume_rate_limit('rl-burst', 15, 600);" 2>&1 | grep -E '^(t|f)$' | sort | uniq -c | tr -s ' ' | tr '\n' ',')"
rl_check "40 simultaneous callers against a limit of 15 admit exactly 15" "$RL_BURST" " 25 f, 15 t,"
rl_check "the counter row reflects every call" "$(psql -d pfe_rls -t -A -c "select request_count from public.rate_limit_buckets where bucket = 'rl-burst';")" "40"

# Financial experience adds four RLS tables, three SELECT grants, six RPCs.
source "$SCRIPT_DIR/financial_experience.sh"
source "$SCRIPT_DIR/pricing_catalogue.sh"
source "$SCRIPT_DIR/billing_engine.sh"
source "$SCRIPT_DIR/platform_access.sh"
source "$SCRIPT_DIR/referral_rewards.sh"
source "$SCRIPT_DIR/oneledger_credits.sh"
source "$SCRIPT_DIR/credit_referrals.sh"
source "$SCRIPT_DIR/credit_purchases.sh"
source "$SCRIPT_DIR/notification_engagement.sh"

# ===========================================================================
# A "Transactions only" household link exposes no balance
# (share_transactions vs share_account). Isolated household and users.
# ===========================================================================
echo "=== Share modes: a transactions-only link exposes no balance ==="
BV_O="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('bv-owner@example.com') returning id;" | head -1)"
BV_M="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('bv-member@example.com') returning id;" | head -1)"
BV_HH="$(as_user "$BV_O" "select public.create_household_workspace('Balance Visibility Household');")"
BV_SRC="$(psql -d pfe_rls -t -A -c "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$BV_O', 'mtn_momo', 'mobile_money', 'BV wallet', 'RWF', '$BV_O') returning id;" | head -1)"
BV_ACCT='00000000-0000-0000-0000-00000000b0a1'
BV_TX='00000000-0000-0000-0000-00000000b0b1'
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$BV_HH', '$BV_M', 'member', 'active', now());
  insert into public.accounts (id, workspace_id, name, provider, currency, financial_source_id) values ('$BV_ACCT', '$BV_HH', 'BV wallet', 'mtn_momo', 'RWF', '$BV_SRC');
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, balance_after_rwf, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason)
    values ('$BV_TX', 'manual', '$BV_SRC', '$BV_ACCT', '$BV_HH', 'merchant_payment', 'out', 'success', 1000, 0, now() - interval '1 day', 'test', 777000, 'settled', true, -1000, 0, 'test');
  insert into public.balance_reconciliations (account_id, transaction_id, expected_balance_rwf, reported_balance_rwf, difference_rwf, status, reason, calculated_at)
    values ('$BV_ACCT', '$BV_TX', 776000, 777000, 1000, 'mismatch', 'test', now());
" >/dev/null
as_user "$BV_O" "select public.record_manual_balance_observation('$BV_ACCT', 555000, now() - interval '2 days');" >/dev/null
as_user "$BV_O" "select public.allocate_source_to_space('$BV_SRC', '$BV_HH', 'share_transactions', false, now() - interval '30 days');" >/dev/null

# transactions|account visible
bv_rows() {
  as_user "$1" "select (select count(*) from public.transactions where id = '$BV_TX') || '|' || (select count(*) from public.accounts where id = '$BV_ACCT');"
}
# Every authenticated read path that can carry this wallet's balance:
# offline feed | native snapshot | activity view | typed-in balances |
# balance view | reconciliation checkpoints
# (The raw transactions column is asserted separately: it is the one path whose
# owner result depends on how the fix stores or grants it.)
bv_balances() {
  as_user "$1" "select
       coalesce((select balance_after_rwf::text from public.sync_transactions_changes() where id = '$BV_TX'), '-')
    || '|' || coalesce((select r->>'balance_after_rwf' from jsonb_array_elements(public.sync_financial_snapshot_page(null, 500)->'rows') r where r->>'id' = '$BV_TX'), '-')
    || '|' || coalesce((select balance_after_rwf::text from public.financial_activity_v where id = '$BV_TX'), '-')
    || '|' || coalesce((select string_agg(amount_minor::text, ',') from public.balance_observations where account_id = '$BV_ACCT'), '-')
    || '|' || coalesce((select baseline_amount_minor::text from public.account_balance_baselines_v where account_id = '$BV_ACCT'), '-')
    || '|' || coalesce((select expected_balance_rwf || ',' || reported_balance_rwf from public.balance_reconciliations where transaction_id = '$BV_TX'), '-');"
}
BV_ALL='777000|777000|777000|555000|777000|776000,777000'
BV_NONE='-|-|-|-|-|-'

BV_ROWS="$(bv_rows "$BV_M")"
if [ "$BV_ROWS" = "1|1" ]; then
  pass "Share modes: a transactions-only co-member still sees the transaction and the wallet"
else
  fail "Share modes: transactions-only co-member lost the ledger ('$BV_ROWS', want '1|1')"
fi
BV_GOT="$(bv_balances "$BV_M")"
if [ "$BV_GOT" = "$BV_NONE" ]; then
  pass "Share modes: a transactions-only co-member reads no balance from the feeds, views, typed-in balances or checkpoints"
else
  fail "Share modes: transactions-only co-member read a balance ('$BV_GOT', want '$BV_NONE')"
fi
BV_GOT="$(bv_balances "$BV_O")"
if [ "$BV_GOT" = "$BV_ALL" ]; then
  pass "Share modes: the source owner still reads every balance (positive control)"
else
  fail "Share modes: owner balance read wrong ('$BV_GOT', want '$BV_ALL')"
fi
# The raw column: refused or empty are both fine, the figure is not.
if BV_DIRECT="$(as_user "$BV_M" "select coalesce(balance_after_rwf::text, '-') from public.transactions where id = '$BV_TX';" 2>$ARTIFACT_DIR/pfe_bv.log)"; then
  :
elif grep -q 'permission denied' $ARTIFACT_DIR/pfe_bv.log; then
  BV_DIRECT=refused
else
  BV_DIRECT=error
fi
if [ "$BV_DIRECT" = "-" ] || [ "$BV_DIRECT" = "refused" ]; then
  pass "Share modes: a transactions-only co-member cannot read the balance off the transaction row"
else
  fail "Share modes: transactions.balance_after_rwf readable by a transactions-only co-member ('$BV_DIRECT')"
fi
if as_user "$BV_M" "select public.record_manual_balance_observation('$BV_ACCT', 1, now());" >/dev/null 2>$ARTIFACT_DIR/pfe_bv.log; then
  fail "Share modes: a transactions-only co-member recorded a balance for the wallet"
  # Drop the row the bug allowed so it cannot skew the controls below.
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.balance_observations where account_id = '$BV_ACCT' and created_by = '$BV_M';" >/dev/null
elif grep -q 'account_not_found' $ARTIFACT_DIR/pfe_bv.log; then
  pass "Share modes: a transactions-only co-member cannot record a balance for the wallet"
else
  fail "Share modes: balance write failed for another reason"; sed 's/^/  BV| /' $ARTIFACT_DIR/pfe_bv.log >&2
fi
rm -f $ARTIFACT_DIR/pfe_bv.log
# Definer RPCs that return the whole transaction row: the row comes back, the
# balance must not.
for BV_CALL in "confirm_transaction_category('$BV_TX')" "dismiss_suggested_category('$BV_TX')" "apply_manual_category_correction('$BV_TX', 'Groceries', null)"; do
  # dismiss_suggested_category needs a pending suggestion to act on.
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.transactions set suggested_category = 'Groceries', category_decision_status = 'suggested' where id = '$BV_TX';" >/dev/null
  BV_RPC="$(as_user "$BV_M" "select id || '|' || coalesce(balance_after_rwf::text, '-') from public.$BV_CALL;" 2>&1)" || true
  if [ "$BV_RPC" = "$BV_TX|-" ]; then
    pass "Share modes: ${BV_CALL%%(*} returns the transaction without its balance"
  else
    fail "Share modes: ${BV_CALL%%(*} returned '$BV_RPC' (want '$BV_TX|-')"
  fi
done

# --- the viewer must not be able to make themselves entitled -------------
BV_M_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$BV_M' and w.kind = 'personal';" | head -1)"
BV_M_SRC="$(psql -d pfe_rls -t -A -c "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$BV_M', 'mtn_momo', 'mobile_money', 'BV member wallet', 'RWF', '$BV_M') returning id;" | head -1)"

# Re-pointing the wallet at a source they own would pass an ownership check.
as_user "$BV_M" "update public.accounts set financial_source_id = '$BV_M_SRC' where id = '$BV_ACCT';" >/dev/null 2>&1 || true
BV_GOT="$(psql -d pfe_rls -t -A -c "select financial_source_id from public.accounts where id = '$BV_ACCT';")"
if [ "$BV_GOT" = "$BV_SRC" ]; then
  pass "Share modes: a co-member cannot re-point the wallet at their own source"
else
  fail "Share modes: a co-member re-pointed the wallet at their own source"
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.accounts set financial_source_id = '$BV_SRC' where id = '$BV_ACCT';" >/dev/null
fi

# Re-pointing the transaction itself must not unlock its balance.
as_user "$BV_M" "update public.transactions set financial_source_id = '$BV_M_SRC' where id = '$BV_TX';" >/dev/null 2>&1 || true
BV_GOT="$(bv_balances "$BV_M")"
if [ "$BV_GOT" = "$BV_NONE" ]; then
  pass "Share modes: re-pointing the transaction at their own source unlocks no balance"
else
  fail "Share modes: after re-pointing the transaction the co-member read ('$BV_GOT')"
fi

# ...and then moving it into their own Space must not hand it over either.
if as_user "$BV_M" "select public.reallocate_transaction('$BV_TX', '$BV_M_WS');" >/dev/null 2>&1; then
  fail "Share modes: a transactions-only co-member moved the re-pointed transaction into their own Space"
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.transactions set workspace_id = '$BV_HH' where id = '$BV_TX';" >/dev/null
else
  pass "Share modes: a re-pointed transaction cannot be moved out by a transactions-only co-member"
fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.transactions set financial_source_id = '$BV_SRC' where id = '$BV_TX';" >/dev/null

if as_user "$BV_M" "select public.reallocate_transaction('$BV_TX', '$BV_M_WS');" >/dev/null 2>$ARTIFACT_DIR/pfe_bv.log; then
  fail "Share modes: a transactions-only co-member moved the transaction into their own Space"
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.transactions set workspace_id = '$BV_HH' where id = '$BV_TX';" >/dev/null
elif grep -q 'balance_not_visible' $ARTIFACT_DIR/pfe_bv.log; then
  pass "Share modes: a transactions-only co-member cannot move the transaction out with its balance"
else
  fail "Share modes: move refused for another reason"; sed 's/^/  BV| /' $ARTIFACT_DIR/pfe_bv.log >&2
fi
rm -f $ARTIFACT_DIR/pfe_bv.log

# A client may not write the figure itself.
if as_user "$BV_M" "update public.transactions set balance_after_rwf = 1 where id = '$BV_TX';" >/dev/null 2>&1; then
  fail "Share modes: a client wrote transactions.balance_after_rwf"
else
  pass "Share modes: a client cannot write transactions.balance_after_rwf"
fi
BV_GOT="$(bv_balances "$BV_O")"
if [ "$BV_GOT" = "$BV_ALL" ]; then
  pass "Share modes: the owner's balance is unchanged after the co-member's attempts"
else
  fail "Share modes: owner balance changed by the co-member's attempts ('$BV_GOT', want '$BV_ALL')"
fi

# --- the owner's own moves keep the figure --------------------------------
BV_O_WS="$(psql -d pfe_rls -t -A -c "select w.id from public.workspaces w join public.workspace_memberships m on m.workspace_id = w.id where m.user_id = '$BV_O' and w.kind = 'personal';" | head -1)"
bv_column() { psql -d pfe_rls -t -A -c "select coalesce(balance_after_rwf::text, '-') from public.transactions where id = '$BV_TX';"; }
as_user "$BV_O" "select public.reallocate_transaction('$BV_TX', '$BV_O_WS');" >/dev/null
BV_OUT="$(bv_column)|$(bv_balances "$BV_O" | cut -d'|' -f1)|$(bv_balances "$BV_M" | cut -d'|' -f1)"
as_user "$BV_O" "select public.reallocate_transaction('$BV_TX', '$BV_HH');" >/dev/null
BV_BACK="$(bv_column)|$(bv_balances "$BV_O" | cut -d'|' -f1)|$(bv_balances "$BV_M" | cut -d'|' -f1)"
if [ "$BV_OUT" = "777000|777000|-" ] && [ "$BV_BACK" = "-|777000|-" ]; then
  pass "Share modes: the balance follows the owner's moves out of and back into the household"
else
  fail "Share modes: balance lost or exposed across the owner's moves (out='$BV_OUT' back='$BV_BACK')"
fi

# --- the migration's backfill ---------------------------------------------
# Rebuild the pre-migration shape (figure on a household row), then run the
# statement taken from the migration file itself.
psql -d pfe_rls -v ON_ERROR_STOP=1 >/dev/null <<SQL
alter table public.transactions disable trigger hold_household_transaction_balance;
alter table public.transactions disable trigger store_household_transaction_balance;
delete from public.transaction_balances where transaction_id = '$BV_TX';
update public.transactions set balance_after_rwf = 777000 where id = '$BV_TX';
alter table public.transactions enable trigger hold_household_transaction_balance;
alter table public.transactions enable trigger store_household_transaction_balance;
SQL
BV_PRE="$(bv_column)"
sed -n '/^-- backfill:start/,/^-- backfill:end/p' "$MIGRATIONS_DIR/20270204000000_transactions_only_share_hides_balance.sql" \
  | psql -d pfe_rls -v ON_ERROR_STOP=1 >/dev/null
BV_POST="$(bv_column)|$(bv_balances "$BV_O")|$(bv_balances "$BV_M")"
if [ "$BV_PRE" = "777000" ] && [ "$BV_POST" = "-|$BV_ALL|$BV_NONE" ]; then
  pass "Share modes: the backfill moves existing household figures off the row"
else
  fail "Share modes: backfill wrong (pre='$BV_PRE' post='$BV_POST')"
fi

as_user "$BV_O" "select public.allocate_source_to_space('$BV_SRC', '$BV_HH', 'share_account', false, now() - interval '30 days');" >/dev/null
BV_GOT="$(bv_balances "$BV_M")"
if [ "$(bv_rows "$BV_M")" = "1|1" ] && [ "$BV_GOT" = "$BV_ALL" ]; then
  pass "Share modes: a balance-and-transactions co-member reads the balance (positive control)"
else
  fail "Share modes: share_account co-member balance read wrong ('$BV_GOT', want '$BV_ALL')"
fi

# --- the audit trail --------------------------------------------------------
# A household admin who does not own the source may read the audit log.
BV_ADM="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('bv-admin@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$BV_HH', '$BV_ADM', 'admin', 'active', now());" >/dev/null
BV_GOT="$(as_user "$BV_ADM" "select count(*) || '|' || coalesce(string_agg(new_value->>'amount_minor', ','), '-') from public.space_audit_events where workspace_id = '$BV_HH' and event_type = 'balance.manual_observation';")"
if [ "$BV_GOT" = "1|-" ]; then
  pass "Share modes: the household audit log records a typed-in balance without its amount"
else
  fail "Share modes: household audit log gave a non-owner admin '$BV_GOT' (want '1|-')"
fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.space_audit_events set new_value = new_value || '{\"amount_minor\": 555000}'::jsonb where workspace_id = '$BV_HH' and event_type = 'balance.manual_observation';" >/dev/null
sed -n '/^-- audit-backfill:start/,/^-- audit-backfill:end/p' "$MIGRATIONS_DIR/20270204000000_transactions_only_share_hides_balance.sql" \
  | psql -d pfe_rls -v ON_ERROR_STOP=1 >/dev/null
BV_GOT="$(psql -d pfe_rls -t -A -c "select count(*) filter (where new_value ? 'amount_minor') from public.space_audit_events where workspace_id = '$BV_HH' and event_type = 'balance.manual_observation';")"
if [ "$BV_GOT" = "0" ]; then
  pass "Share modes: the backfill removes amounts from existing household audit entries"
else
  fail "Share modes: audit backfill left $BV_GOT amount(s)"
fi

# The household balance view must keep the financial-experience rules
# (20270202100000): only a settled, RWF, not-future transaction is a balance.
# 20270204000000 re-creates the same view and applies after it.
BX_SRC="$(psql -d pfe_rls -t -A -c "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$BV_O', 'mtn_momo', 'mobile_money', 'BX wallet', 'RWF', '$BV_O') returning id;" | head -1)"
BX_ACCT='00000000-0000-0000-0000-00000000b0a2'
bx_add() { # id currency settlement_state affects_balance effect when balance
  local status=success
  [ "$3" = "pending" ] && status=pending
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
    set role service_role;
    insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, currency, amount_rwf, fee_rwf, settlement_state, affects_balance, principal_effect_rwf, fee_effect_rwf, effect_reason, occurred_at, parser_version, balance_after_rwf)
      values ('$1', 'manual', '$BX_SRC', '$BX_ACCT', '$BV_HH', 'merchant_payment', 'out', '$status', '$2', 1000, 0, '$3', $4, $5, 0, 'test', $6, 'test', $7);
  " >/dev/null
}
bx_view() {
  as_user "$BV_O" "select coalesce(baseline_amount_minor::text, '-') || '|' || txns_since_count || '|' || net_effect_since_minor || '|' || unresolved_since_count from public.account_balance_baselines_v where account_id = '$BX_ACCT';"
}
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.accounts (id, workspace_id, name, provider, currency, financial_source_id) values ('$BX_ACCT', '$BV_HH', 'BX wallet', 'mtn_momo', 'RWF', '$BX_SRC');" >/dev/null
as_user "$BV_O" "select public.allocate_source_to_space('$BX_SRC', '$BV_HH', 'share_account', false, now() - interval '30 days');" >/dev/null
bx_add 00000000-0000-0000-0000-00000000b0c1 RWF settled true -1000 "now() - interval '3 hours'" 100000
bx_check() { # label want, then bx_add arguments
  local label="$1" want="$2" got; shift 2
  bx_add "$@"
  got="$(bx_view)"
  if [ "$got" = "$want" ]; then
    pass "Share modes: $label is not a household balance"
  else
    fail "Share modes: $label changed the household balance ('$got', want '$want')"
  fi
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.transactions where id = '$1';" >/dev/null
}
bx_check "a pending transaction" '100000|0|0|1' 00000000-0000-0000-0000-00000000b0c2 RWF pending false 0 "now() - interval '2 hours'" 200000
bx_check "a non-RWF transaction" '100000|1|-1000|0' 00000000-0000-0000-0000-00000000b0c3 USD settled true -1000 "now() - interval '2 hours'" 300000
bx_check "a future-dated transaction" '100000|0|0|1' 00000000-0000-0000-0000-00000000b0c4 RWF settled true -1000 "now() + interval '1 day'" 400000

# The scheduled report runs with the service role, so it asks which balances a
# given person may see (20270207000700): owner or an active share_account link.
BY_SRC="$(psql -d pfe_rls -t -A -c "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$BV_O', 'mtn_momo', 'mobile_money', 'BY wallet', 'RWF', '$BV_O') returning id;" | head -1)"
as_user "$BV_O" "select public.allocate_source_to_space('$BY_SRC', '$BV_HH', 'share_transactions', false, now() - interval '30 days');" >/dev/null
BY_OUTSIDER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('by-outsider@example.com') returning id;" | head -1)"
by_sees() { # user -> full-share source | transactions-only source
  psql -d pfe_rls -t -A -c "set role service_role; select count(*) filter (where s = '$BX_SRC') || '|' || count(*) filter (where s = '$BY_SRC') from public.balance_visible_source_ids_for_user('$BV_HH', '$1') s;" 2>&1 | tail -1
}
BY_GOT="$(by_sees "$BV_O") $(by_sees "$BV_M") $(by_sees "$BY_OUTSIDER")"
if [ "$BY_GOT" = "1|1 1|0 0|0" ]; then
  pass "Share modes: report balance sources are the owner's, plus full shares for members, and none for outsiders"
else
  fail "Share modes: report balance sources wrong (owner member outsider = '$BY_GOT', want '1|1 1|0 0|0')"
fi
if as_user "$BV_M" "select public.balance_visible_source_ids_for_user('$BV_HH', '$BV_O');" >/dev/null 2>&1; then
  fail "Share modes: a signed-in user can ask which balances another person may see"
else
  pass "Share modes: only the server can ask which balances a person may see"
fi
# The exact columns the app and the report select, filter and order on.
BY_COLS="select count(*) from (select balance_after_rwf, occurred_at, direction, principal_effect_rwf, account_id from public.financial_activity_v where workspace_id = '$BV_HH' and currency = 'RWF' and settlement_state = 'settled' and dedupe_state <> 'merged' and balance_after_rwf is not null and financial_source_id = '$BX_SRC' order by occurred_at desc, created_at desc limit 5) q"
BY_HELD="select count(balance_after_rwf) from public.transaction_balances where transaction_id = '00000000-0000-0000-0000-000000000000'"
if as_user "$BV_O" "$BY_COLS;" >/dev/null && as_user "$BV_O" "$BY_HELD;" >/dev/null &&
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; $BY_COLS;" >/dev/null; then
  pass "Share modes: the balance queries run for signed-in users and the server"
else
  fail "Share modes: a balance query the app depends on does not run"
fi

# --- raw provider messages carry a balance line -----------------------------
for BV_TABLE in momo_messages raw_financial_events; do
  if BV_GOT="$(as_user "$BV_M" "select count(*) from public.$BV_TABLE;" 2>$ARTIFACT_DIR/pfe_bv.log)"; then
    :
  elif grep -q 'permission denied' $ARTIFACT_DIR/pfe_bv.log; then
    BV_GOT=0
  else
    BV_GOT=error
  fi
  if [ "$BV_GOT" = "0" ]; then
    pass "Share modes: a co-member reads nothing from $BV_TABLE"
  else
    fail "Share modes: a co-member read from $BV_TABLE ('$BV_GOT')"
  fi
done
rm -f $ARTIFACT_DIR/pfe_bv.log

# --- the figure is never written to the row ---------------------------------
# transactions is in the supabase_realtime publication: whatever a write puts
# on the row is broadcast to every subscriber who can see the row. Record the
# column exactly as each insert and update event wrote it.
psql -d pfe_rls -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create table public.bv_written (n serial, transaction_id uuid, op text, balance bigint);
create function public.bv_record_written() returns trigger language plpgsql security definer as $f$
begin
  insert into public.bv_written (transaction_id, op, balance) values (new.id, tg_op, new.balance_after_rwf);
  return null;
end $f$;
create trigger bv_record_written after insert or update on public.transactions
  for each row execute function public.bv_record_written();
SQL
BV_TX2='00000000-0000-0000-0000-00000000b0b2'
BV_TX3='00000000-0000-0000-0000-00000000b0b3'
# one statement, two rows: each must keep its own figure
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, balance_after_rwf)
    values ('$BV_TX2', 'manual', '$BV_SRC', '$BV_ACCT', '$BV_HH', 'merchant_payment', 'out', 'success', 10, 0, now() - interval '5 days', 'test', 888000),
           ('$BV_TX3', 'manual', '$BV_SRC', '$BV_ACCT', '$BV_HH', 'merchant_payment', 'out', 'success', 20, 0, now() - interval '4 days', 'test', 999000);" >/dev/null
BV_GOT="$(psql -d pfe_rls -t -A -c "select count(*) filter (where op = 'INSERT') || '|' || coalesce(string_agg(balance::text, ',' order by n), '-') from public.bv_written where transaction_id in ('$BV_TX2', '$BV_TX3');")"
if [ "$BV_GOT" = "2|-" ]; then
  pass "Share modes: no insert or update event of a household transaction carries the balance"
else
  fail "Share modes: a household write event carried the balance ('$BV_GOT', want '2|-')"
fi
BV_GOT="$(as_user "$BV_O" "select string_agg(balance_after_rwf::text, ',' order by occurred_at) from public.financial_activity_v where id in ('$BV_TX2', '$BV_TX3');")"
if [ "$BV_GOT" = "888000,999000" ]; then
  pass "Share modes: each row of a multi-row insert keeps its own balance for the owner"
else
  fail "Share modes: multi-row insert balances wrong ('$BV_GOT')"
fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "truncate public.bv_written;" >/dev/null
as_user "$BV_O" "select public.reallocate_transaction('$BV_TX', '$BV_O_WS');" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "truncate public.bv_written;" >/dev/null
as_user "$BV_O" "select public.reallocate_transaction('$BV_TX', '$BV_HH');" >/dev/null
BV_GOT="$(psql -d pfe_rls -t -A -c "select (count(*) > 0)::text || '|' || coalesce(string_agg(balance::text, ',' order by n), '-') from public.bv_written where transaction_id = '$BV_TX';")"
if [ "$BV_GOT" = "true|-" ]; then
  pass "Share modes: moving a transaction into the household never writes the balance there"
else
  fail "Share modes: the move into the household wrote the balance ('$BV_GOT', want 'true|-')"
fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "drop trigger bv_record_written on public.transactions; drop function public.bv_record_written(); drop table public.bv_written;" >/dev/null
# Source-share narrowing (20270202000000): "Make private" and "Transactions
# only" must also cover PAUSED links, and no status change may bring a link
# back beyond the source's own visibility_mode. Self-contained fixtures in
# pfe_rls: its own owner, co-member, households, sources and transactions.
# ===========================================================================
echo "=== Source-share narrowing ==="

SN_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('sn-owner@example.com') returning id;" | head -1)"
SN_MEMBER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('sn-member@example.com') returning id;" | head -1)"
SN_HH="$(as_user "$SN_OWNER" "select public.create_household_workspace('SN Household');")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.workspace_memberships (workspace_id, user_id, role, status) values ('$SN_HH', '$SN_MEMBER', 'member', 'active');" >/dev/null

# sn_fixture <label> <link-mode>: a source shared into SN_HH with one
# household transaction. Sets SN_SRC and SN_TX.
sn_fixture() {
  SN_SRC="$(as_user "$SN_OWNER" "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$SN_OWNER', 'bank', 'bank_account', 'SN $1', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
  local acct
  acct="$(psql -d pfe_rls -t -A -c "insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$SN_HH', 'SN $1', 'bank', 'RWF', '$SN_SRC') returning id;" | head -1)"
  SN_TX="$(psql -d pfe_rls -t -A -c "insert into public.transactions (source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version) values ('manual', '$SN_SRC', '$acct', '$SN_HH', 'merchant_payment', 'out', 'success', 1000, 0, now(), 'test') returning id;" | head -1)"
  as_user "$SN_OWNER" "select public.allocate_source_to_space('$SN_SRC', '$SN_HH', '$2', false, now());" >/dev/null
}
sn_link() {
  psql -d pfe_rls -t -A -c "select status || ',' || visibility_mode from public.source_space_links where financial_source_id = '$1' and workspace_id = '$SN_HH';"
}
sn_member_sees() {
  as_user "$SN_MEMBER" "select count(*) from public.transactions where id = '$1';"
}
sn_set_link() {
  as_user "$SN_OWNER" "select public.set_source_space_link_status('$1', '$SN_HH', '$2');" >/dev/null 2>$ARTIFACT_DIR/pfe_sn.log
}

# 1. Pause, Make private, Resume.
sn_fixture "paused-private" share_account
SN1_SRC="$SN_SRC"; SN1_TX="$SN_TX"
SN1_BEFORE="$(sn_member_sees "$SN1_TX")"
sn_set_link "$SN1_SRC" paused
as_user "$SN_OWNER" "select public.set_source_visibility('$SN1_SRC', 'personal_only');" >/dev/null
SN1_NARROWED="$(sn_link "$SN1_SRC")"
if [ "$SN1_BEFORE" = "1" ] && [ "$SN1_NARROWED" = "revoked,share_account" ]; then
  pass "Source-share narrowing: Make private revokes a paused link"
else
  fail "Source-share narrowing: Make private left a paused link (before=$SN1_BEFORE link=$SN1_NARROWED)"
fi

# The link is revoked by now; resume must still be refused.
set +e
sn_set_link "$SN1_SRC" active
SN1_RC=$?
set -e
SN1_SEES="$(sn_member_sees "$SN1_TX")"
if [ "$SN1_RC" != "0" ] && grep -q 'This account is private' $ARTIFACT_DIR/pfe_sn.log && [ "$SN1_SEES" = "0" ]; then
  pass "Source-share narrowing: a private account's link cannot be set back to active"
else
  fail "Source-share narrowing: private account re-exposed (rc=$SN1_RC member_sees=$SN1_SEES link=$(sn_link "$SN1_SRC"))"
fi

# Pausing a revoked link of a private account is a way back to 'paused';
# resume from there must be refused too.
sn_set_link "$SN1_SRC" paused || true
set +e
sn_set_link "$SN1_SRC" active
SN1B_RC=$?
set -e
if [ "$SN1B_RC" != "0" ] && [ "$(sn_member_sees "$SN1_TX")" = "0" ]; then
  pass "Source-share narrowing: revoked -> paused -> active is refused for a private account"
else
  fail "Source-share narrowing: revoked -> paused -> active re-exposed a private account (rc=$SN1B_RC)"
fi

# Sharing again is the explicit way back and still works.
as_user "$SN_OWNER" "select public.allocate_source_to_space('$SN1_SRC', '$SN_HH', 'share_transactions', false, now());" >/dev/null
sn_set_link "$SN1_SRC" paused
sn_set_link "$SN1_SRC" active
if [ "$(sn_link "$SN1_SRC")" = "active,share_transactions" ] && [ "$(sn_member_sees "$SN1_TX")" = "1" ]; then
  pass "Source-share narrowing: sharing again after Make private works, including pause and resume"
else
  fail "Source-share narrowing: re-share broken (link=$(sn_link "$SN1_SRC"))"
fi

# 2. Pause a share_account link, narrow to Transactions only, resume.
sn_fixture "paused-narrow" share_account
SN2_SRC="$SN_SRC"
sn_set_link "$SN2_SRC" paused
as_user "$SN_OWNER" "select public.set_source_visibility('$SN2_SRC', 'share_transactions');" >/dev/null
SN2_NARROWED="$(sn_link "$SN2_SRC")"
sn_set_link "$SN2_SRC" active
SN2_RESUMED="$(sn_link "$SN2_SRC")"
if [ "$SN2_NARROWED" = "paused,share_transactions" ] && [ "$SN2_RESUMED" = "active,share_transactions" ]; then
  pass "Source-share narrowing: narrowing to share_transactions covers a paused link and resume stays narrowed"
else
  fail "Source-share narrowing: paused link kept full access (narrowed=$SN2_NARROWED resumed=$SN2_RESUMED)"
fi

# 3. A link revoked while share_account, then reactivated after narrowing.
sn_fixture "revoked-narrow" share_account
SN3_SRC="$SN_SRC"
sn_set_link "$SN3_SRC" revoked
as_user "$SN_OWNER" "select public.set_source_visibility('$SN3_SRC', 'share_transactions');" >/dev/null
sn_set_link "$SN3_SRC" active
if [ "$(sn_link "$SN3_SRC")" = "active,share_transactions" ]; then
  pass "Source-share narrowing: reactivating an old revoked link cannot exceed the source's setting"
else
  fail "Source-share narrowing: old revoked link came back wider (link=$(sn_link "$SN3_SRC"))"
fi

# 4. Repair of rows already in a bad state. apply_chain runs every migration
# on an empty database, so seed the rows as superuser and re-run the file.
sn_fixture "stale-active-private" share_account
SN4_SRC="$SN_SRC"; SN4_TX="$SN_TX"
sn_fixture "stale-paused-private" share_transactions
SN5_SRC="$SN_SRC"
sn_fixture "stale-paused-wide" share_account
SN6_SRC="$SN_SRC"
sn_fixture "healthy" share_account
SN7_SRC="$SN_SRC"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  update public.financial_sources set visibility_mode = 'personal_only' where id in ('$SN4_SRC', '$SN5_SRC');
  update public.source_space_links set status = 'paused' where financial_source_id in ('$SN5_SRC', '$SN6_SRC');
  update public.financial_sources set visibility_mode = 'share_transactions' where id = '$SN6_SRC';" >/dev/null
SN_REPAIR_FILE="$MIGRATIONS_DIR/20270202000000_source_share_narrowing_covers_paused_links.sql"
SN_REPAIR_RUNS=0
if [ -f "$SN_REPAIR_FILE" ]; then
  psql -d pfe_rls -v ON_ERROR_STOP=1 -f "$SN_REPAIR_FILE" >/dev/null && SN_REPAIR_RUNS=1
  psql -d pfe_rls -v ON_ERROR_STOP=1 -f "$SN_REPAIR_FILE" >/dev/null && SN_REPAIR_RUNS=2
fi
SN_REPAIRED="$(sn_link "$SN4_SRC")|$(sn_link "$SN5_SRC")|$(sn_link "$SN6_SRC")|$(sn_link "$SN7_SRC")|$(sn_member_sees "$SN4_TX")"
if [ "$SN_REPAIR_RUNS" = "2" ] && [ "$SN_REPAIRED" = "revoked,share_account|revoked,share_transactions|paused,share_transactions|active,share_account|0" ]; then
  pass "Source-share narrowing: the migration repairs existing bad rows and leaves healthy links alone"
else
  fail "Source-share narrowing: repair wrong (runs=$SN_REPAIR_RUNS state='$SN_REPAIRED')"
fi
SN_REPAIR_AUDIT="$(psql -d pfe_rls -t -A -c "select string_agg(n::text, ',' order by src) from (select case resource_id when '$SN4_SRC' then 4 when '$SN5_SRC' then 5 when '$SN6_SRC' then 6 else 7 end as src, count(*) as n from public.space_audit_events where workspace_id = '$SN_HH' and actor_user_id is null and metadata->>'repair' = '20270202000000' group by resource_id) q;")"
if [ "$SN_REPAIR_AUDIT" = "1,1,1" ]; then
  pass "Source-share narrowing: each repaired link gets exactly one audit row, even when re-run"
else
  fail "Source-share narrowing: repair audit rows wrong ('$SN_REPAIR_AUDIT', want '1,1,1')"
fi
rm -f $ARTIFACT_DIR/pfe_sn.log

# ===========================================================================
# Source-share direct writes (20270203000400): the RPCs keep a link from being
# wider than the source's setting, so an owner must not be able to go around
# them with a plain table write. Self-contained fixtures in pfe_rls.
# ===========================================================================
echo "=== Source-share direct writes ==="

DW_OWNER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('dw-owner@example.com') returning id;" | head -1)"
DW_MEMBER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('dw-member@example.com') returning id;" | head -1)"
DW_HH="$(as_user "$DW_OWNER" "select public.create_household_workspace('DW Household');")"
DW_HH2="$(as_user "$DW_OWNER" "select public.create_household_workspace('DW Household 2');")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.workspace_memberships (workspace_id, user_id, role, status) values ('$DW_HH', '$DW_MEMBER', 'member', 'active');" >/dev/null

DW_SRC="$(as_user "$DW_OWNER" "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values ('$DW_OWNER', 'bank', 'bank_account', 'DW wallet', 'RWF') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
DW_ACCT="$(psql -d pfe_rls -t -A -c "insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$DW_HH', 'DW wallet', 'bank', 'RWF', '$DW_SRC') returning id;" | head -1)"
DW_TX="$(psql -d pfe_rls -t -A -c "insert into public.transactions (source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version) values ('manual', '$DW_SRC', '$DW_ACCT', '$DW_HH', 'merchant_payment', 'out', 'success', 1000, 0, now(), 'test') returning id;" | head -1)"

dw_state() {
  psql -d pfe_rls -t -A -c "select s.visibility_mode || '|' || coalesce((select string_agg(l.status || ',' || l.visibility_mode, ';' order by l.workspace_id = '$DW_HH' desc) from public.source_space_links l where l.financial_source_id = s.id), 'none') from public.financial_sources s where s.id = '$DW_SRC';"
}
# dw_refused <label> <sql>: the owner's direct write must fail for want of a
# table privilege and leave the source and its links as they were.
dw_refused() {
  local before after rc
  before="$(dw_state)"
  rc=0
  as_user "$DW_OWNER" "$2" >/dev/null 2>$ARTIFACT_DIR/pfe_dw.log || rc=$?
  after="$(dw_state)"
  if [ "$rc" != "0" ] && grep -q 'permission denied' $ARTIFACT_DIR/pfe_dw.log && [ "$before" = "$after" ]; then
    pass "Source-share direct writes: $1 is refused"
  else
    fail "Source-share direct writes: $1 was not refused (rc=$rc before=$before after=$after)"
  fi
}

as_user "$DW_OWNER" "select public.allocate_source_to_space('$DW_SRC', '$DW_HH', 'share_account', false, now());" >/dev/null
DW_SEES_SHARED="$(as_user "$DW_MEMBER" "select count(*) from public.transactions where id = '$DW_TX';")"
as_user "$DW_OWNER" "select public.set_source_space_link_status('$DW_SRC', '$DW_HH', 'paused');" >/dev/null
as_user "$DW_OWNER" "select public.set_source_visibility('$DW_SRC', 'personal_only');" >/dev/null

dw_refused "re-activating a private source's link" "update public.source_space_links set status = 'active' where financial_source_id = '$DW_SRC' and workspace_id = '$DW_HH';"
DW_SEES_AFTER="$(as_user "$DW_MEMBER" "select count(*) from public.transactions where id = '$DW_TX';")"
if [ "$DW_SEES_SHARED" = "1" ] && [ "$DW_SEES_AFTER" = "0" ]; then
  pass "Source-share direct writes: the co-member cannot see a private account's history"
else
  fail "Source-share direct writes: co-member visibility wrong (shared=$DW_SEES_SHARED want 1, private=$DW_SEES_AFTER want 0)"
fi
dw_refused "inserting a link for a private source" "insert into public.source_space_links (financial_source_id, workspace_id, visibility_mode, created_by) values ('$DW_SRC', '$DW_HH2', 'share_account', '$DW_OWNER');"

as_user "$DW_OWNER" "select public.allocate_source_to_space('$DW_SRC', '$DW_HH', 'share_transactions', false, now());" >/dev/null
dw_refused "widening a link past the source's setting" "update public.source_space_links set visibility_mode = 'share_account' where financial_source_id = '$DW_SRC';"
dw_refused "upserting a wider link" "insert into public.source_space_links (financial_source_id, workspace_id, visibility_mode) values ('$DW_SRC', '$DW_HH', 'share_account') on conflict (financial_source_id, workspace_id) do update set visibility_mode = excluded.visibility_mode;"
dw_refused "narrowing visibility_mode without the link cascade" "update public.financial_sources set visibility_mode = 'personal_only' where id = '$DW_SRC';"

# Positive controls: other columns stay owner-editable, and the RPC path works.
DW_RENAMED="$(as_user "$DW_OWNER" "update public.financial_sources set display_name = 'DW renamed', status = 'paused' where id = '$DW_SRC' returning display_name || ',' || status;" 2>$ARTIFACT_DIR/pfe_dw.log || true)"
if [ "$DW_RENAMED" = "DW renamed,paused" ]; then
  pass "Source-share direct writes: the owner can still update the source's other columns"
else
  fail "Source-share direct writes: ordinary source update broke (got '$DW_RENAMED': $(cat $ARTIFACT_DIR/pfe_dw.log))"
fi
as_user "$DW_OWNER" "select public.set_source_visibility('$DW_SRC', 'personal_only');" >/dev/null
if [ "$(dw_state)" = "personal_only|revoked,share_transactions" ]; then
  pass "Source-share direct writes: the sharing RPCs still write both tables"
else
  fail "Source-share direct writes: RPC path broke (state=$(dw_state))"
fi

DW_PRIVS="$(psql -d pfe_rls -t -A -c "select concat_ws(',', has_table_privilege('authenticated','public.source_space_links','SELECT'), has_any_column_privilege('authenticated','public.source_space_links','INSERT'), has_any_column_privilege('authenticated','public.source_space_links','UPDATE'), has_column_privilege('authenticated','public.financial_sources','visibility_mode','UPDATE'), has_table_privilege('authenticated','public.financial_sources','UPDATE'), has_table_privilege('service_role','public.source_space_links','UPDATE'));")"
if [ "$DW_PRIVS" = "t,f,f,f,f,t" ]; then
  pass "Source-share direct writes: authenticated reads links and has no direct way to write sharing state"
else
  fail "Source-share direct writes: privileges wrong ('$DW_PRIVS', want 't,f,f,f,f,t')"
fi
DW_LOCKED_COLS="$(psql -d pfe_rls -t -A -c "select string_agg(attname, ',' order by attnum) from pg_attribute where attrelid = 'public.financial_sources'::regclass and attnum > 0 and not attisdropped and not has_column_privilege('authenticated', attrelid, attnum, 'UPDATE');")"
if [ "$DW_LOCKED_COLS" = "visibility_mode" ]; then
  pass "Source-share direct writes: visibility_mode is the only financial_sources column authenticated cannot update"
else
  fail "Source-share direct writes: columns without an authenticated update grant are '$DW_LOCKED_COLS', want 'visibility_mode'"
fi
rm -f $ARTIFACT_DIR/pfe_dw.log

# Launch switch (20270414000000).
LS_ROW="$(psql -d pfe_rls -t -A -c "select count(*) || '/' || bool_or(launched)::text from public.platform_launch_state;")"
if [ "$LS_ROW" = "1/false" ]; then pass "Launch switch: one row, not launched"; else fail "Launch switch: expected 1/false, got $LS_ROW"; fi
check_console "a customer cannot read the launch switch" "$(console_call "$USER_A" aal1 "select launched from public.platform_launch_state;")" "permission denied"
check_console "support cannot see the launch switch" "$(console_call "$CON_SUPPORT" aal2 "select public.console_launch_overview();")" "not_authorized"
check_console "an administrator sees the launch switch" "$(console_call "$CON_ADMIN" aal2 "select public.console_launch_overview();")" '"launched": false'
check_console "an administrator cannot launch" "$(console_call "$CON_ADMIN" aal2 "select public.console_launch_set(true, 'LAUNCH');")" "not_authorized"
check_console "launching needs the second step" "$(console_call "$CON_OWNER" aal1 "select public.console_launch_set(true, 'LAUNCH');")" "mfa_required"
check_console "launching needs the typed word" "$(console_call "$CON_OWNER" aal2 "select public.console_launch_set(true, 'launch');")" "confirmation_mismatch"
check_console "held accounts cannot be emailed before launch" "$(console_call "$CON_OWNER" aal2 "select public.console_launch_opening_begin(false);")" "not_launched"
check_console "a count is allowed before launch" "$(console_call "$CON_ADMIN" aal2 "select public.console_launch_opening_begin(true);")" '"launched": false'
check_console "the owner launches" "$(console_call "$CON_OWNER" aal2 "select public.console_launch_set(true, 'LAUNCH');")" '"launched": true'
check_console "an administrator cannot email held accounts" "$(console_call "$CON_ADMIN" aal2 "select public.console_launch_opening_begin(false);")" "not_authorized"
check_console "the owner may email held accounts after launch" "$(console_call "$CON_OWNER" aal2 "select public.console_launch_opening_begin(false);")" '"launched": true'
LS_AUDIT="$(psql -d pfe_rls -t -A -c "select string_agg(action, ',' order by action collate \"C\") from public.console_audit_events where target_type = 'platform_launch';")"
if [ "$LS_AUDIT" = "launch.opened,launch.opening_batch" ]; then pass "Launch switch: launching and emailing are audited"; else fail "Launch switch: audit rows '$LS_AUDIT'"; fi
check_console "going back on hold needs HOLD" "$(console_call "$CON_OWNER" aal2 "select public.console_launch_set(false, 'LAUNCH');")" "confirmation_mismatch"
check_console "the owner puts the hold back" "$(console_call "$CON_OWNER" aal2 "select public.console_launch_set(false, 'HOLD');")" '"launched": false'
LS_ROW="$(psql -d pfe_rls -t -A -c "select launched::text || '/' || (launched_at is null)::text from public.platform_launch_state;")"
if [ "$LS_ROW" = "false/true" ]; then pass "Launch switch: back on hold clears the launch time"; else fail "Launch switch: expected false/true, got $LS_ROW"; fi

source "$SCRIPT_DIR/growth_v2.sh"
source "$SCRIPT_DIR/growth_outcomes.sh"
source "$SCRIPT_DIR/mfa_recovery.sh"
source "$SCRIPT_DIR/mfa_support_reset.sh"
source "$SCRIPT_DIR/mfa_recovery_hardening.sh"
source "$SCRIPT_DIR/two_step_membership.sh"
source "$SCRIPT_DIR/statement_import_accuracy.sh"
source "$SCRIPT_DIR/in_app_support.sh"
source "$SCRIPT_DIR/statement_household_access.sh"
source "$SCRIPT_DIR/ingestion_tenant_scope.sh"
source "$SCRIPT_DIR/push_revocation.sh"
source "$SCRIPT_DIR/mfa_database_enforcement.sh"
source "$SCRIPT_DIR/app_experience.sh"
source "$SCRIPT_DIR/four_plan_pricing.sh"
source "$SCRIPT_DIR/plan_lapse_restore.sh"
source "$SCRIPT_DIR/recurring_payments.sh"
source "$SCRIPT_DIR/missing_alerts.sh"
source "$SCRIPT_DIR/phone_numbers.sh"
source "$SCRIPT_DIR/void_transactions.sh"
source "$SCRIPT_DIR/account_erasure_email.sh"
source "$SCRIPT_DIR/account_deletion_rehearsal.sh"
source "$SCRIPT_DIR/billing_workers_schedule.sh"
source "$SCRIPT_DIR/similar_transactions.sh"
source "$SCRIPT_DIR/auth_session.sh"
source "$SCRIPT_DIR/ussd_console.sh"
source "$SCRIPT_DIR/app_content.sh"
source "$SCRIPT_DIR/message_sources.sh"
source "$SCRIPT_DIR/message_checks.sh"
source "$SCRIPT_DIR/bank_account_numbers.sh"
source "$SCRIPT_DIR/console_customer_accounts.sh"

echo "=== summary: $PASS_COUNT passed, $FAIL_COUNT failed ==="
if [ "$FAIL_COUNT" -ne 0 ]; then
  exit 1
fi
