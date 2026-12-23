# Sourced by the disposable PG harness; never run against a linked project.
echo '=== Auth and session tightening ==='
as_q() { psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -q -c "$1"; }
as_service_q() { psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -q -c "set role service_role;" -c "$1"; }
as_check() { if [ "$2" = "$3" ]; then pass "Auth session: $1"; else fail "Auth session: $1 (got '$2', expected '$3')"; fi; }

as_q "insert into auth.users (email, raw_app_meta_data) values ('as-held@example.com', '{\"prelaunch_hold\": true}'), ('as-app@example.com', '{\"provider\": \"email\"}'), ('as-text@example.com', '{\"prelaunch_hold\": \"true\"}');" >/dev/null
as_check 'an account made on the website is held, whatever the letter case' "$(as_service_q "select public.prelaunch_hold_for_email(' AS-Held@example.com ');")" t
as_check 'an account made in the app is not held' "$(as_service_q "select public.prelaunch_hold_for_email('as-app@example.com');")" f
as_check 'only a true flag holds' "$(as_service_q "select public.prelaunch_hold_for_email('as-text@example.com');")" f
as_check 'an unknown address is not held' "$(as_service_q "select public.prelaunch_hold_for_email('as-nobody@example.com');")" f
as_check 'only the server may ask about an address' "$(as_q "select concat_ws(',', has_function_privilege('anon','public.prelaunch_hold_for_email(text)','EXECUTE'), has_function_privilege('authenticated','public.prelaunch_hold_for_email(text)','EXECUTE'), has_function_privilege('service_role','public.prelaunch_hold_for_email(text)','EXECUTE'));")" f,f,t

as_check 'a signed-in person cannot ask what someone else is told about' "$(as_q "select concat_ws(',', has_function_privilege('anon','public.should_notify(uuid,uuid,text,text)','EXECUTE'), has_function_privilege('authenticated','public.should_notify(uuid,uuid,text,text)','EXECUTE'), has_function_privilege('service_role','public.should_notify(uuid,uuid,text,text)','EXECUTE'));")" f,f,t
as_check 'every function that uses it runs as the owner, so alerts still work' "$(as_q "select count(*) filter (where prosecdef) > 0 and count(*) filter (where not prosecdef) = 0 from pg_proc where pronamespace='public'::regnamespace and prosrc like '%should_notify(%';")" t
