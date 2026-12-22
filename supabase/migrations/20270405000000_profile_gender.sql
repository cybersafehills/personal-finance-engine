-- An optional gender, asked beside the name during first-run setup and editable
-- in Profile. It only chooses presets such as which automatic avatar a person
-- gets; it is never used for pricing, limits, offers or eligibility.
--
-- Access follows the existing profiles rules: a person reads and updates only
-- their own row (profiles_select_own / profiles_update_own), so a member of a
-- shared Space never sees another member's answer. The column is covered by
-- the data export (which reads the whole profile row) and is removed with the
-- row when an account is erased.

alter table public.profiles add column if not exists gender text;

alter table public.profiles drop constraint if exists profiles_gender_known;
alter table public.profiles
  add constraint profiles_gender_known
    check (gender is null or gender in ('male', 'female'));

comment on column public.profiles.gender is
  'Optional: male, female, or null when not answered. Only picks presets such as the automatic avatar.';
