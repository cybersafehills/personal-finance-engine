-- Auth and session tightening for iOS Build 4.
--
-- 1. prelaunch_hold_for_email: during the pre-launch hold, tells the phone's
--    sign-in route whether an unconfirmed account was made on the website (held)
--    or in the app (it only owes its emailed code). Called after the password was
--    accepted. Service role only: it must never answer a stranger about an email.
create function public.prelaunch_hold_for_email(p_email text)
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select coalesce(bool_or(u.raw_app_meta_data -> 'prelaunch_hold' = 'true'::jsonb), false)
  from auth.users u
  where lower(u.email) = lower(btrim(p_email));
$$;

comment on function public.prelaunch_hold_for_email(text) is
  'True when the account with this email carries the pre-launch hold flag. Service-role only (app/api/mobile/auth/sign-in).';

revoke all on function public.prelaunch_hold_for_email(text) from public, anon, authenticated;
grant execute on function public.prelaunch_hold_for_email(text) to service_role;

-- 2. should_notify answers for any user in any Space, so a signed-in person could
--    learn who belongs to a Space and what they chose to be told about. Only the
--    server and other SECURITY DEFINER functions (which run as the owner) use it.
revoke execute on function public.should_notify(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.should_notify(uuid, uuid, text, text) to service_role;
