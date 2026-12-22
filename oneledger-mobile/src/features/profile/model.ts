import { AVATAR_COLORS } from "@/theme/tokens";
import { LEGACY_STICKERS, PEOPLE_STICKERS, hashKey, isStickerId, stickerFits, stickerForKey, stickerForSelf } from "./stickers";
import type { Gender } from "./gender";
import { getMessages } from "@/i18n/messages";
export { AVATAR_COLORS } from "@/theme/tokens";
export { SKIN_TONES, STICKER_CATEGORIES, stickerById, stickerForKey, stickersFor } from "./stickers";
/** Every valid sticker: the original eight plus the people catalogue. */
export const STICKERS: readonly { id: string; glyph: string; label: string }[] = [...LEGACY_STICKERS, ...PEOPLE_STICKERS];
export type Avatar = { kind: 'initials' | 'sticker' | 'photo'; color: keyof typeof AVATAR_COLORS; sticker: string | null; path: string | null; /** Set when the person picked initials themselves, so they are not given a sticker. */ chosen?: true };
export const DEFAULT_AVATAR: Avatar = { kind: 'initials', color: 'indigo', sticker: null, path: null };
export type Profile = { id: string; firstName: string; lastName: string; name: string; email: string; country: string; currency: string; timezone: string; locale: string; avatar: Avatar; photoUrl: string | null; gender?: Gender | null };
export function initials(name: string) {
  const cleaned = name.includes('@') ? name.split('@')[0].replace(/[._-]+/g, ' ') : name;
  return cleaned.trim().split(/\s+/).filter(Boolean).slice(0,2).map(s => Array.from(s)[0]).join('').toLocaleUpperCase() || 'U';
}
export function parseAvatar(raw: unknown, userId: string): Avatar {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AVATAR };
  const r = raw as Record<string,unknown>;
  const color = typeof r.color === 'string' && Object.hasOwn(AVATAR_COLORS,r.color) ? r.color as Avatar['color'] : 'indigo';
  if (r.kind === 'sticker' && isStickerId(r.sticker)) return { kind:'sticker',color,sticker:r.sticker as string,path:null };
  if (r.kind === 'photo' && typeof r.path === 'string' && r.path.startsWith(`${userId}/`) && /^[\da-f-]{36}\/[-\da-f]{36}\.jpg$/.test(r.path)) return { kind:'photo',color,sticker:null,path:r.path };
  if (r.kind === 'initials' && r.chosen === true) return { ...DEFAULT_AVATAR,color,chosen:true };
  return { ...DEFAULT_AVATAR,color };
}
/** An avatar nobody has customised: initials on the default colour, never chosen. */
export const isUnsetAvatar=(a:Avatar)=>a.kind==='initials'&&!a.chosen&&a.color===DEFAULT_AVATAR.color;
/**
 * What to show: a person who never picked an avatar gets a people sticker
 * derived from their account id, so it is the same on every device without a
 * database write. Once they say they are a man or a woman, it is a man or a
 * woman. Picking anything (including initials) replaces it.
 */
export function resolveAvatar(avatar: Avatar, userId: string, gender: Gender | null = null): Avatar {
  if (!isUnsetAvatar(avatar)) return avatar;
  const colors = Object.keys(AVATAR_COLORS) as Avatar['color'][];
  const s = gender ? stickerForSelf(`user:${userId}`, gender) : stickerForKey(`user:${userId}`);
  return { kind: 'sticker', color: colors[hashKey(`color:${userId}`) % colors.length] ?? 'indigo', sticker: s.id, path: null };
}
/**
 * The avatar after a person changes their gender: an automatic one, or one that no longer
 * fits, is chosen again. A sticker they picked that still fits, initials and photos stay.
 */
export function avatarForGender(avatar: Avatar, userId: string, before: Gender | null, after: Gender | null): Avatar {
  if (avatar.kind !== 'sticker' || !avatar.sticker) return avatar;
  const automatic = resolveAvatar(DEFAULT_AVATAR, userId, before).sticker === avatar.sticker;
  if (!automatic && stickerFits(avatar.sticker, after)) return avatar;
  return { ...avatar, sticker: resolveAvatar(DEFAULT_AVATAR, userId, after).sticker };
}
export function profilePatch(first: string, last: string, avatar: Avatar, userId: string) {
  const firstName=first.trim(),lastName=last.trim();
  if (!firstName || firstName.length>80 || lastName.length>80 || /[\u0000-\u001f\u007f]/.test(firstName+lastName)) throw new Error(getMessages().account.profile.nameRule);
  return { first_name:firstName,last_name:lastName || null,display_name:[firstName,lastName].filter(Boolean).join(' '),profile_avatar:parseAvatar(avatar,userId) };
}
