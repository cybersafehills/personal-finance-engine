-- OneLedger notifications, phase 3: Life After *182# wording decision.
--
-- DECISION: Life After *182# copy may INVITE or reminisce; it must never claim or
-- imply that OneLedger can see someone's USSD or Mobile Money activity outside
-- OneLedger ("still dialing", "you keep using", "we noticed"). This is now
-- enforced: notification_template_problems() returns 'implies_observation' and
-- a template with that problem cannot be submitted or approved.
--
-- The seeded draft wording that implied observation is rewritten. Only drafts are
-- touched (approved templates are immutable). Kinyarwanda copy stays unreviewed.

create or replace function public.notification_template_problems(
  p_title text,
  p_body text,
  p_destination text
)
returns text[]
language plpgsql
immutable
as $$
declare
  v_problems text[] := array[]::text[];
  v_allowed text[] := array['first_name','period','category','percent','budget_name',
    'goal_name','plan','trial_end','renewal_date','currency'];
  v_var text;
  v_text text := coalesce(p_title, '') || ' ' || coalesce(p_body, '');
begin
  for v_var in select m[1] from regexp_matches(v_text, '\{([^{}]*)\}', 'g') as m loop
    if not (v_var = any (v_allowed)) then
      v_problems := v_problems || ('unknown_variable:' || left(v_var, 30))::text;
    end if;
  end loop;
  if v_text ~ '[<>]' then
    v_problems := v_problems || 'markup_not_allowed'::text;
  end if;
  if v_text ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]' then
    v_problems := v_problems || 'control_characters'::text;
  end if;
  -- A template is authored text: it must not embed a money amount.
  if v_text ~* '[0-9][0-9.,]*\s*(rwf|frw|usd|eur|\$)' then
    v_problems := v_problems || 'embedded_amount'::text;
  end if;
  -- Never imply that OneLedger can see what someone does outside it (USSD, other
  -- apps, other providers). Copy may ask or invite; it may not claim to know.
  if v_text ~* '\m(still|always|keep|kept)\s+(dial|dialing|dialling|using|use|taking|relying)' 
     or v_text ~* '\mno longer\s+(dial|dialing|dialling|using|use)'
     or v_text ~* '\m(we|i)\s+(saw|see|noticed|know|knew|detected|tracked|watched|caught)\M' then
    v_problems := v_problems || 'implies_observation'::text;
  end if;
  if p_destination is null or p_destination not in (
    'overview', 'notifications', 'transactions', 'pay', 'budgets', 'goals',
    'insights', 'reports', 'subscription', 'security', 'notification_prefs') then
    v_problems := v_problems || 'invalid_destination'::text;
  end if;
  return v_problems;
end;
$$;
revoke all on function public.notification_template_problems(text, text, text) from public;
grant execute on function public.notification_template_problems(text, text, text) to service_role;

update public.notification_templates set title = 'Life after *182#? 👀',
  body = 'Try a supported payment from OneLedger and skip the long menu.'
  where template_key = 'l182_still_dialing' and locale = 'en' and status = 'draft';
update public.notification_templates set title = 'Uburyo bworoshye bwo kwishyura',
  body = 'Gerageza uburyo bworoshye bwo gukora ibikorwa by''imari ukoresheje OneLedger.'
  where template_key = 'l182_still_dialing' and locale = 'rw' and status = 'draft';
update public.notification_templates set title = 'Just checking in 👀',
  body = 'Curious how a supported payment feels without the long menu? Give it a try.'
  where template_key = 'l182_checking_in' and locale = 'en' and status = 'draft';
update public.notification_templates set title = 'Take a shortcut?',
  body = 'See what you can do directly from OneLedger.'
  where template_key = 'l182_long_way' and locale = 'en' and status = 'draft';
update public.notification_templates set title = 'Habits can be upgraded.',
  body = 'Your next supported Mobile Money payment is just a few taps away.'
  where template_key = 'l182_old_habits' and locale = 'en' and status = 'draft';
