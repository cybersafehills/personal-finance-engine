# Sourced by the disposable PG17 harness after growth_v2.sh; never run against a linked project.
# First transaction, trial and subscription events (20270421000100): written by the database only,
# for people who agreed, once, and never in the way of a record or a payment.
echo '=== Growth outcomes: first transaction and subscription events ==='
go_q() { psql -d pfe_rls -t -A -v ON_ERROR_STOP=1 -c "$1" | { grep -Ev '^(SET|INSERT [0-9]+ [0-9]+|UPDATE [0-9]+|DELETE [0-9]+|ALTER TABLE)$' || true; } | tail -1; }
go_is() { if [ "$2" = "$3" ]; then pass "Growth outcomes: $1"; else fail "Growth outcomes: $1 (got '$2', expected '$3')"; fi; }
go_user() { go_q "insert into auth.users(email) values('$1@example.test') returning id;"; }
go_space() { go_q "select id from public.workspaces where created_by='$1' and kind='personal' limit 1;"; }
go_account() { as_user "$1" "insert into public.accounts(workspace_id,name,provider,currency) values('$2','Cash','other','RWF') returning id;"; }
go_consent() { as_user "$1" "select public.save_onboarding_growth(1,'{}','{}',null,'recommended','$1',$2);" >/dev/null; }
go_type() { as_user "$1" "select public.create_manual_transaction('$2','other','out',$3,0,now(),null,null);" >/dev/null; }
go_events() { go_q "select coalesce(string_agg(event||props::text,',' order by event),'none') from public.growth_events where user_id='$1';"; }

GO_A="$(go_user outcome-a)"; GO_A_WS="$(go_space "$GO_A")"; GO_A_ACC="$(go_account "$GO_A" "$GO_A_WS")"
GO_D0="$(go_user outcome-host)"; go_consent "$GO_D0" true
GO_B="$(go_user outcome-b)"; GO_B_WS="$(go_space "$GO_B")"; GO_B_ACC="$(go_account "$GO_B" "$GO_B_WS")"

if as_user "$GO_A" "select public.save_onboarding_growth(1,'{}','{}',null,'recommended','$GO_A',true);" >/dev/null &&
  as_user "$GO_A" "select public.record_growth_events('[{\"event\":\"first_transaction_recorded\",\"eventId\":\"x\",\"flow\":1,\"props\":{}}]','$GO_A');" >/dev/null 2>&1; then
  fail 'Growth outcomes: an app claimed a first transaction'; else pass 'Growth outcomes: an app cannot claim a first transaction'; fi
if as_user "$GO_A" "select public.record_growth_events('[{\"event\":\"subscription_started\",\"eventId\":\"x\",\"flow\":1,\"props\":{}}]','$GO_A');" >/dev/null 2>&1; then
  fail 'Growth outcomes: an app claimed a subscription'; else pass 'Growth outcomes: an app cannot claim a subscription'; fi

go_type "$GO_A" "$GO_A_ACC" 700; go_type "$GO_A" "$GO_A_ACC" 800
go_is 'the first typed record counts once and stores no detail' "$(go_events "$GO_A")" 'first_transaction_recorded{}'

go_type "$GO_B" "$GO_B_ACC" 700
go_is 'nothing is recorded without consent' "$(go_events "$GO_B")" none
go_consent "$GO_B" true; go_type "$GO_B" "$GO_B_ACC" 800
go_is 'agreeing later does not turn a later record into the first' "$(go_events "$GO_B")" none

go_consent "$GO_A" false
go_is 'turning usage sharing off deletes it' "$(go_events "$GO_A")" none
go_consent "$GO_A" true; go_type "$GO_A" "$GO_A_ACC" 900
go_is 'agreeing again does not count the first twice' "$(go_events "$GO_A")" none

# Captured: written by the server, so the account's owner is the person. Two rows in one statement.
GO_C="$(go_user outcome-c)"; GO_C_WS="$(go_space "$GO_C")"; GO_C_ACC="$(go_account "$GO_C" "$GO_C_WS")"; go_consent "$GO_C" true
go_q "set role service_role; insert into public.transactions (source,account_id,workspace_id,transaction_type,direction,status,amount_rwf,fee_rwf,occurred_at,parser_version)
  select 'manual','$GO_C_ACC','$GO_C_WS','other','out','success',i,0,now(),'t' from generate_series(1,3) i;" >/dev/null
go_is "a server-written batch counts once, for the account's owner" "$(go_events "$GO_C")" 'first_transaction_recorded{}'

# In a household the account's owner counts, not the person who opened the Space.
GO_F="$(go_user outcome-f)"; go_consent "$GO_F" true
GO_HH="$(as_user "$GO_D0" "select public.create_household_workspace('Outcome household');")"
GO_F_SRC="$(go_q "insert into public.financial_sources(owner_user_id,provider,source_type,display_name) values('$GO_F','mtn_momo','mobile_money','F wallet') returning id;")"
GO_F_ACC="$(go_q "insert into public.accounts(workspace_id,name,provider,currency,financial_source_id) values('$GO_HH','F wallet','other','RWF','$GO_F_SRC') returning id;")"
go_q "set role service_role; insert into public.transactions (source,account_id,financial_source_id,workspace_id,transaction_type,direction,status,amount_rwf,fee_rwf,occurred_at,parser_version)
  values ('manual','$GO_F_ACC','$GO_F_SRC','$GO_HH','other','out','success',5,0,now(),'t');" >/dev/null
go_is "in a household it counts for the account's owner only" "$(go_events "$GO_F")|$(go_events "$GO_D0")" 'first_transaction_recorded{}|none'

go_sub() { go_q "insert into public.verified_subscriptions(user_id,workspace_id,product_id,provider,provider_subscription_id,status,period_end,provider_occurred_at,environment)
  values('$1','$2','personal_monthly','apple','$3','$4',now()+interval '7 days',now(),'$5') returning id;"; }
GO_SUB="$(go_sub "$GO_A" "$GO_A_WS" go-sub-a trialing production)"
go_is 'a trial is a trial, not a paid subscription' "$(go_events "$GO_A")" 'trial_started{"plan": "personal", "interval": "monthly"}'
go_q "update public.verified_subscriptions set status='active' where id='$GO_SUB'; update public.verified_subscriptions set status='past_due' where id='$GO_SUB'; update public.verified_subscriptions set status='active' where id='$GO_SUB';" >/dev/null
go_is 'paying counts once, however often the store repeats itself' "$(go_q "select string_agg(event,',' order by event) from public.growth_events where user_id='$GO_A';")" 'subscription_started,trial_started'
go_sub "$GO_C" "$GO_C_WS" go-sub-c active sandbox >/dev/null
go_is 'a sandbox purchase is not counted' "$(go_events "$GO_C")" 'first_transaction_recorded{}'
GO_D="$(go_user outcome-d)"; go_sub "$GO_D" "$(go_space "$GO_D")" go-sub-d active production >/dev/null
go_is 'a subscription without consent is not counted' "$(go_events "$GO_D")" none

# A broken measurement must not stop a record being saved.
GO_E="$(go_user outcome-e)"; GO_E_WS="$(go_space "$GO_E")"; GO_E_ACC="$(go_account "$GO_E" "$GO_E_WS")"; go_consent "$GO_E" true
go_q "alter table public.growth_events add constraint go_break check (event <> 'first_transaction_recorded') not valid;" >/dev/null
go_type "$GO_E" "$GO_E_ACC" 700 2>/dev/null
go_is 'a failed measurement leaves the record saved' "$(go_q "select count(*) from public.transactions where account_id='$GO_E_ACC';")|$(go_events "$GO_E")" '1|none'
go_q "alter table public.growth_events drop constraint go_break;" >/dev/null
