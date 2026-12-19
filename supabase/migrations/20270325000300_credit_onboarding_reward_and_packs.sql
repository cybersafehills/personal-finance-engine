-- OneLedger Credits: the onboarding reward's awarding path, and the three Apple credit packs.
--
-- What applying this changes for anyone today: NOTHING a customer can see.
--   * The reward is given only while credit_controls.enabled AND the onboarding_complete rule are
--     on. Both stay off; turning them on is a release step (docs/billing/three-plan-credits.md).
--   * The packs are seeded INACTIVE, so none is offered or granted.
--
-- Undo: drop trigger onboarding_credit_reward on public.profiles;
--   drop function public.trg_onboarding_credit_reward(); delete the three credit_packs rows.

-- Fires only when setup is completed from now on: a trigger on the column covers web and app
-- without re-issuing complete_profile_onboarding. People who finished earlier (every account
-- that existed on 22 October 2026 was marked complete) get nothing retroactively.
create function public.trg_onboarding_credit_reward() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.onboarding_completed_at is null and new.onboarding_completed_at is not null then
    -- Finishing setup must never fail because of a reward.
    begin
      perform public.credit_award_event(new.id, 'onboarding_complete', null);
    exception when others then
      raise warning 'onboarding reward failed (%)', sqlstate;
    end;
  end if;
  return new;
end $$;
revoke all on function public.trg_onboarding_credit_reward() from public, anon, authenticated;
create trigger onboarding_credit_reward after update of onboarding_completed_at on public.profiles
  for each row execute function public.trg_onboarding_credit_reward();

-- Owner decision, 19 December 2026 (relayed by the release session): USD base prices $0.99,
-- $1.99 and $3.99 (revised the same day), set on the App Store Connect consumables (not created yet). No RWF price.
insert into public.credit_packs (provider, product_id, credits, label, active) values
  ('apple', 'me.oneledger.credits.20', 20, '20 credits', false),
  ('apple', 'me.oneledger.credits.50', 50, '50 credits', false),
  ('apple', 'me.oneledger.credits.120', 120, '120 credits', false);
