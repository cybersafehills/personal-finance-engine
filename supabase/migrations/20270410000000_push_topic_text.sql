-- "Standard" lock-screen detail shows the topic, as the setting promises.
--
-- The setting says Standard "Shows the topic, never amounts, balances or
-- names", but every financial alert was sent as "You have a new
-- notification.", the same as Private. Standard now sends a fixed sentence per
-- event instead. The sentences are written here and never built from the
-- alert's own title or body, which can hold a payee, a goal's name or an amount.
--
-- Unchanged: Private stays generic, Detailed stays verbatim, push_safe copy
-- stays verbatim, and non-financial alerts in Standard stay verbatim. A
-- financial event with no sentence here falls back to the generic text.

create or replace function public.notification_push_text(
  p_mode text,
  p_event_key text,
  p_push_safe boolean,
  p_title text,
  p_body text
)
returns table (title text, body text)
language plpgsql
immutable
as $$
declare
  v_financial boolean := p_event_key ~ '^(transaction|payment_request|insight|budget|goal|report|referral|recurring)\.';
  v_topic text;
begin
  if p_mode = 'detailed' or p_push_safe
     or (p_mode = 'standard' and not v_financial) then
    return query select p_title, p_body;
    return;
  end if;

  if p_mode = 'standard' then
    v_topic := case p_event_key
      when 'transaction.large' then 'A large payment was recorded'
      when 'payment_request.activity' then 'A payment request was updated'
      when 'insight.forecast_update' then 'Your forecast or spending changed'
      when 'budget.threshold_75' then 'A budget is running low'
      when 'budget.threshold_90' then 'A budget is almost used up'
      when 'budget.exceeded' then 'A budget is over its limit'
      when 'goal.contribution' then 'Money was added to a goal'
      when 'goal.milestone' then 'A savings goal reached a milestone'
      when 'report.daily' then 'Your daily report is ready'
      when 'report.weekly' then 'Your weekly summary is ready'
      when 'report.monthly' then 'Your monthly summary is ready'
      when 'report.ready' then 'Your statement is ready'
      when 'referral.activity' then 'A referral was updated'
      when 'recurring.due' then 'A recurring payment is coming up or due'
    end;
    if v_topic is not null then
      return query select v_topic, 'Open OneLedger to see the details.'::text;
      return;
    end if;
  end if;

  if public.notification_event_is_security_notable(p_event_key) then
    return query select 'OneLedger'::text, 'You have a security update. Open OneLedger to review it.'::text;
  else
    return query select 'OneLedger'::text, 'You have a new notification.'::text;
  end if;
end;
$$;
revoke all on function public.notification_push_text(text, text, boolean, text, text) from public;
