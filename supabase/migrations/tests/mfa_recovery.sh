# Sourced by the disposable PG17 harness; never run against a linked project.
echo '=== Two-step recovery codes ==='
RC_A="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('recovery-a@example.test') returning id;" | head -1)"
RC_B="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('recovery-b@example.test') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "insert into auth.mfa_factors (user_id, status) values ('$RC_A', 'verified');"
rc_redeem() { psql -d pfe_rls -t -A -c "set role service_role; select public.redeem_mfa_recovery_code('$1', '$2');" | tail -1; }

if as_user_aal "$RC_A" aal1 "select public.generate_mfa_recovery_codes();" >/dev/null 2>&1; then fail 'Recovery: a password-only session made codes'; else pass 'Recovery: codes need the second factor'; fi
if as_user_aal "$RC_B" aal2 "select public.generate_mfa_recovery_codes();" >/dev/null 2>&1; then fail 'Recovery: codes made without an authenticator'; else pass 'Recovery: codes need an authenticator'; fi

RC_CODES="$(as_user_aal "$RC_A" aal2 "select array_to_string(public.generate_mfa_recovery_codes(), ' ');")"
read -r RC_ONE RC_TWO _ <<<"$RC_CODES"
if [ "$(wc -w <<<"$RC_CODES" | tr -d ' ')" = 10 ] && [[ "$RC_ONE" =~ ^[0-9a-f]{4}(-[0-9a-f]{4}){3}$ ]]; then pass 'Recovery: ten codes are returned'; else fail "Recovery: codes '$RC_CODES'"; fi
RC_STORED="$(psql -d pfe_rls -t -A -c "select count(*) from public.mfa_recovery_codes where user_id='$RC_A' and code_hash like '%${RC_ONE:0:4}-%';")"
if [ "$RC_STORED" = 0 ]; then pass 'Recovery: codes are stored only as hashes'; else fail 'Recovery: a code is stored in the clear'; fi

if as_user_aal "$RC_A" aal2 "select public.redeem_mfa_recovery_code('$RC_A', '$RC_ONE');" >/dev/null 2>&1; then fail 'Recovery: a signed-in user called redeem directly'; else pass 'Recovery: only the server can redeem'; fi
if as_user_aal "$RC_A" aal2 "select count(*) from public.mfa_recovery_codes;" >/dev/null 2>&1; then fail 'Recovery: a signed-in user read the hashes'; else pass 'Recovery: hashes are not readable'; fi

if [ "$(rc_redeem "$RC_B" "$RC_ONE")" = invalid ]; then pass "Recovery: another account's code is refused"; else fail 'Recovery: cross-account code accepted'; fi
if [ "$(rc_redeem "$RC_A" "$(tr a-f A-F <<<"$RC_ONE")")" = ok ]; then pass 'Recovery: a code works, in either letter case'; else fail 'Recovery: valid code refused'; fi
if [ "$(rc_redeem "$RC_A" "$RC_ONE")" = invalid ]; then pass 'Recovery: a code works once'; else fail 'Recovery: code reused'; fi
if [ "$(as_user_aal "$RC_A" aal2 'select public.count_mfa_recovery_codes();')" = 9 ]; then pass 'Recovery: nine remain'; else fail 'Recovery: wrong remaining count'; fi

for _ in 1 2 3 4; do rc_redeem "$RC_A" 'ffff-ffff-ffff-ffff' >/dev/null; done
if [ "$(rc_redeem "$RC_A" "$RC_TWO")" = locked ]; then pass 'Recovery: five wrong codes lock attempts, even for a right one'; else fail 'Recovery: no lock after five failures'; fi
psql -d pfe_rls -q -c "update public.mfa_recovery_attempts set window_start = now() - interval '2 hours' where user_id='$RC_A';"
if [ "$(rc_redeem "$RC_A" "$RC_TWO")" = ok ]; then pass 'Recovery: the lock lifts after an hour'; else fail 'Recovery: still locked'; fi

psql -d pfe_rls -q -c "set role service_role; select public.clear_mfa_recovery_codes('$RC_A');" >/dev/null
if [ "$(as_user_aal "$RC_A" aal2 'select public.count_mfa_recovery_codes();')" = 0 ]; then pass 'Recovery: the rest of the set is voided'; else fail 'Recovery: codes survived'; fi
