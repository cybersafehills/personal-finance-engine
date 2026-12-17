-- An optional contact number, asked for during first-run setup. It is what the
-- person typed, not verified by text message, and it is not used to sign in,
-- to pay or to match transactions.
--
-- Access follows the existing profiles rules: a person reads and updates only
-- their own row (profiles_select_own / profiles_update_own), so a member of a
-- shared Space never sees another member's number. The column is covered by
-- the data export (which reads the whole profile row) and is removed with the
-- row when an account is erased.

alter table public.profiles add column if not exists contact_phone text;

alter table public.profiles drop constraint if exists profiles_contact_phone_format;
alter table public.profiles
  add constraint profiles_contact_phone_format
    check (contact_phone is null or contact_phone ~ '^\+[1-9][0-9]{7,14}$');

comment on column public.profiles.contact_phone is
  'Optional, unverified contact number in international form (+ and 8 to 15 digits). Never used for sign-in, payments or matching.';
