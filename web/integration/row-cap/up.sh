#!/usr/bin/env bash
# Throwaway PostgreSQL 17 (Homebrew) + PostgREST (Docker) with every migration
# applied and the API row limit at 1000, as in supabase/config.toml.
# ./up.sh start|stop   - local only, never touches a Supabase project.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
bin="${PG_BIN_DIR:-/opt/homebrew/opt/postgresql@17/bin}"
data="${ROWCAP_DIR:-${TMPDIR:-/tmp}/ol-rowcap}"
pgport="${ROWCAP_PGPORT:-56999}"
apiport="${ROWCAP_APIPORT:-56998}"
image="${ROWCAP_POSTGREST:-public.ecr.aws/supabase/postgrest:v14.5}"
export ROWCAP_JWT_SECRET="row-cap-local-only-secret-not-a-real-key-000000"
export LC_ALL=C LANG=C

stop() {
  docker rm -f ol-rowcap-rest >/dev/null 2>&1 || true
  [ -d "$data" ] && "$bin/pg_ctl" -D "$data/pg" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$data"
}
if [ "${1:-start}" = stop ]; then stop; exit 0; fi

stop
mkdir -p "$data"
"$bin/initdb" -D "$data/pg" -U postgres --auth=trust --locale=C -E UTF8 >/dev/null
"$bin/pg_ctl" -D "$data/pg" -o "-p $pgport -c listen_addresses=localhost -c unix_socket_directories=$data -c fsync=off" -l "$data/pg.log" start >/dev/null
psql=("$bin/psql" -h localhost -p "$pgport" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${psql[@]}" -f "$here/bootstrap.sql" >/dev/null
for f in "$repo"/supabase/migrations/*.sql; do
  "${psql[@]}" -f "$f" >/dev/null 2>"$data/migrate.err" || { cat "$data/migrate.err"; echo "failed: $f"; exit 1; }
  # The ownership backfill needs a first user, as on a real project.
  case "$f" in *20260821000000_phase_b_identity_and_tenancy.sql)
    "${psql[@]}" -c "insert into auth.users (email) values ('owner@row-cap.test')" >/dev/null ;;
  esac
done
docker run -d --name ol-rowcap-rest -p "127.0.0.1:$apiport:3000" \
  -e PGRST_DB_URI="postgres://authenticator@host.docker.internal:$pgport/postgres" \
  -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon -e PGRST_DB_MAX_ROWS=1000 \
  -e PGRST_DB_EXTRA_SEARCH_PATH=public,extensions \
  -e PGRST_JWT_SECRET="$ROWCAP_JWT_SECRET" "$image" >/dev/null
for _ in $(seq 1 60); do
  curl -fsS "http://127.0.0.1:$apiport/" >/dev/null 2>&1 && break; sleep 1
done
curl -fsS "http://127.0.0.1:$apiport/" >/dev/null
echo "database localhost:$pgport, API http://127.0.0.1:$apiport"
