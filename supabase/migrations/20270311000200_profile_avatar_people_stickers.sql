-- People stickers for profile avatars.
--
-- The original check pinned the sticker to eight literal ids, so adding a
-- sticker meant a migration on every release. The catalogue now lives in the
-- apps (oneledger-mobile/src/features/profile/stickers.ts and its web twin);
-- the database only enforces the SHAPE: a short lower-case slug. The apps still
-- refuse any id outside their catalogue (parseAvatar), and an avatar is
-- appearance only, never used for authorization. Existing rows keep working:
-- the original eight ids all match the pattern.
--
-- Everything else in the constraint is unchanged: five colours, initials carry
-- no sticker or path, a photo is the owner's own object path, and the whole
-- value stays under 512 bytes (so the optional "chosen": true flag that marks
-- an explicit initials choice fits and extra keys are harmless).

alter table public.profiles drop constraint profiles_avatar_valid;
alter table public.profiles add constraint profiles_avatar_valid check (
  coalesce(jsonb_typeof(profile_avatar) = 'object'
  and profile_avatar->>'color' in ('indigo','mint','peach','rose','lilac')
  and (
    (profile_avatar->>'kind' = 'initials' and profile_avatar->>'path' is null and profile_avatar->>'sticker' is null)
    or (profile_avatar->>'kind' = 'sticker' and profile_avatar->>'sticker' ~ '^[a-z][a-z0-9-]{0,39}$' and profile_avatar->>'path' is null)
    or (profile_avatar->>'kind' = 'photo' and profile_avatar->>'path' ~ ('^' || id::text || '/[0-9a-f-]{36}[.]jpg$') and profile_avatar->>'sticker' is null)
  ) and octet_length(profile_avatar::text) < 512, false)
);
