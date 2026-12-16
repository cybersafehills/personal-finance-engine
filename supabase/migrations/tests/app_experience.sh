# Sourced by the disposable PG17 harness; never run against a linked project.
# App Experience (20270309000000): profiles.app_experience validation, the
# server-stamped set_app_experience() write path, and per-person isolation of
# user_feature_discovery.
echo '=== App Experience ==='
set +e  # a failed lookup must show as a FAIL line, not end the run

AX_A="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('ax-a@example.com') returning id;" | head -1)"
AX_B="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('ax-b@example.com') returning id;" | head -1)"
ax_is() { if [ "$2" = "$3" ]; then pass "App Experience: $1"; else fail "App Experience: $1 (got '$2', want '$3')"; fi; }
ax_has() { printf '%s' "$2" | grep -q -- "$3" && pass "App Experience: $1" || fail "App Experience: $1 (got: $2)"; }

ax_is 'a new person has no saved experience (Classic by default)' \
  "$(psql -d pfe_rls -t -A -c "select coalesce(app_experience, 'null') from public.profiles where id = '$AX_A';")" 'null'
ax_has 'set_app_experience saves Express for the caller' \
  "$(as_user "$AX_A" "select app_experience from public.set_app_experience('express');")" 'express'
ax_is 'the server stamped the change time' \
  "$(psql -d pfe_rls -t -A -c "select app_experience_updated_at is not null from public.profiles where id = '$AX_A';")" 't'
ax_is "it changed only the caller's own profile" \
  "$(psql -d pfe_rls -t -A -c "select coalesce(app_experience, 'null') from public.profiles where id = '$AX_B';")" 'null'
ax_has 'an unknown experience is rejected' \
  "$(as_user "$AX_A" "select public.set_app_experience('/admin');" 2>&1)" 'invalid_app_experience'
ax_has 'a direct write of an unknown value is rejected by the CHECK' \
  "$(as_user "$AX_A" "update public.profiles set app_experience = 'pro' where id = '$AX_A';" 2>&1)" 'profiles_app_experience_valid'
as_user "$AX_A" "update public.profiles set app_experience = 'classic' where id = '$AX_B';" >/dev/null 2>&1
ax_is "a person cannot change someone else's experience" \
  "$(psql -d pfe_rls -t -A -c "select coalesce(app_experience, 'null') from public.profiles where id = '$AX_B';")" 'null'
ax_has 'anon cannot call set_app_experience' \
  "$(psql -d pfe_rls -t -A -c "set role anon; select public.set_app_experience('express');" 2>&1)" 'permission denied'

as_user "$AX_A" "insert into public.user_feature_discovery (user_id, feature_key, state, shown_count) values ('$AX_A', 'app_experience', 'dismissed', 1);" >/dev/null
ax_is 'a person can record their own discovery state' \
  "$(psql -d pfe_rls -t -A -c "select state from public.user_feature_discovery where user_id = '$AX_A' and feature_key = 'app_experience';")" 'dismissed'
ax_is "another person cannot read it" \
  "$(as_user "$AX_B" "select count(*) from public.user_feature_discovery where user_id = '$AX_A';")" '0'
as_user "$AX_B" "insert into public.user_feature_discovery (user_id, feature_key, state) values ('$AX_A', 'forged', 'completed');" >/dev/null 2>&1
ax_is "another person cannot write a row for them" \
  "$(psql -d pfe_rls -t -A -c "select count(*) from public.user_feature_discovery where feature_key = 'forged';")" '0'
as_user "$AX_B" "update public.user_feature_discovery set state = 'presented' where user_id = '$AX_A';" >/dev/null 2>&1
ax_is "another person cannot change it" \
  "$(psql -d pfe_rls -t -A -c "select state from public.user_feature_discovery where user_id = '$AX_A' and feature_key = 'app_experience';")" 'dismissed'
ax_has 'an unknown state is rejected' \
  "$(as_user "$AX_A" "insert into public.user_feature_discovery (user_id, feature_key, state) values ('$AX_A', 'other_feature', 'hacked');" 2>&1)" 'user_feature_discovery_state_valid'
psql -d pfe_rls -q -c "delete from public.workspaces where created_by = '$AX_A'; delete from auth.users where id = '$AX_A';" >/dev/null
ax_is 'discovery rows are erased with the account' \
  "$(psql -d pfe_rls -t -A -c "select count(*) from public.user_feature_discovery where user_id = '$AX_A';")" '0'
