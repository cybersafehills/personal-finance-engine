// The people-sticker catalogue. Every entry is a person (or small group)
// emoji built from a base, an optional skin tone and an optional ZWJ job
// suffix, so the set stays consistent and a new entry is one line. Only
// emoji from Emoji 12.1 or earlier are used: every supported iPhone and Android
// 11 or later draws them all. Android 7 to 10 miss some (Android 7.0 draws none of
// the 🧑 people or the jobs), so ask canDrawSticker (drawable.ts) before showing one
// and never store the answer. Ids are stable, lower-case slugs and are
// stored in profiles.profile_avatar; never rename or reuse one. The database
// check accepts any slug of that shape (see the 20270307 migration), so the
// catalogue can grow without another migration. Keep web/lib/profile/stickers.ts
// in step with this file.

export type StickerCategory = 'people' | 'work' | 'everyday' | 'fun';
export type StickerEntry = { id: string; glyph: string; label: string; category: StickerCategory; tone: number };

/** Index 0 is the default (yellow) emoji; 1-5 are the Fitzpatrick tones. */
export const SKIN_TONES = [
  { index: 0, label: 'Default', modifier: '' },
  { index: 1, label: 'Light', modifier: '\u{1F3FB}' },
  { index: 2, label: 'Medium-light', modifier: '\u{1F3FC}' },
  { index: 3, label: 'Medium', modifier: '\u{1F3FD}' },
  { index: 4, label: 'Medium-dark', modifier: '\u{1F3FE}' },
  { index: 5, label: 'Dark', modifier: '\u{1F3FF}' },
] as const;

export const STICKER_CATEGORIES: readonly { id: StickerCategory; label: string }[] = [
  { id: 'people', label: 'People' },
  { id: 'work', label: 'At work' },
  { id: 'everyday', label: 'Everyday' },
  { id: 'fun', label: 'Fun' },
];

const ZWJ = '\u200D';
type Role = { slug: string; label: string; base: string; suffix?: string; category: StickerCategory; toned: boolean };

const PEOPLE: Role[] = [
  { slug: 'person', label: 'Person', base: '🧑', category: 'people', toned: true },
  { slug: 'woman', label: 'Woman', base: '👩', category: 'people', toned: true },
  { slug: 'man', label: 'Man', base: '👨', category: 'people', toned: true },
  { slug: 'girl', label: 'Girl', base: '👧', category: 'people', toned: true },
  { slug: 'boy', label: 'Boy', base: '👦', category: 'people', toned: true },
  { slug: 'child', label: 'Child', base: '🧒', category: 'people', toned: true },
  { slug: 'older-person', label: 'Older person', base: '🧓', category: 'people', toned: true },
  { slug: 'older-woman', label: 'Older woman', base: '👵', category: 'people', toned: true },
  { slug: 'older-man', label: 'Older man', base: '👴', category: 'people', toned: true },
  { slug: 'blond', label: 'Blond person', base: '👱', category: 'people', toned: true },
  { slug: 'bearded', label: 'Person with beard', base: '🧔', category: 'people', toned: true },
  { slug: 'curly-hair', label: 'Person with curly hair', base: '🧑', suffix: '🦱', category: 'people', toned: true },
  { slug: 'white-hair', label: 'Person with white hair', base: '🧑', suffix: '🦳', category: 'people', toned: true },
  { slug: 'red-hair', label: 'Person with red hair', base: '🧑', suffix: '🦰', category: 'people', toned: true },
];

const JOBS: { slug: string; label: string; suffix: string }[] = [
  { slug: 'health', label: 'health worker', suffix: '⚕️' },
  { slug: 'student', label: 'student', suffix: '🎓' },
  { slug: 'teacher', label: 'teacher', suffix: '🏫' },
  { slug: 'farmer', label: 'farmer', suffix: '🌾' },
  { slug: 'cook', label: 'cook', suffix: '🍳' },
  { slug: 'mechanic', label: 'mechanic', suffix: '🔧' },
  { slug: 'factory', label: 'factory worker', suffix: '🏭' },
  { slug: 'office', label: 'office worker', suffix: '💼' },
  { slug: 'scientist', label: 'scientist', suffix: '🔬' },
  { slug: 'technologist', label: 'technologist', suffix: '💻' },
  { slug: 'artist', label: 'artist', suffix: '🎨' },
  { slug: 'pilot', label: 'pilot', suffix: '✈️' },
  { slug: 'firefighter', label: 'firefighter', suffix: '🚒' },
  { slug: 'astronaut', label: 'astronaut', suffix: '🚀' },
  { slug: 'singer', label: 'singer', suffix: '🎤' },
];
const GENDERS = [
  { slug: 'person', prefix: '', base: '🧑' },
  { slug: 'woman', prefix: 'Woman ', base: '👩' },
  { slug: 'man', prefix: 'Man ', base: '👨' },
] as const;

const WORK: Role[] = JOBS.flatMap((j) => GENDERS.map((g) => ({
  slug: `${g.slug}-${j.slug}`,
  label: g.prefix ? `${g.prefix}${j.label}` : j.label.charAt(0).toUpperCase() + j.label.slice(1),
  base: g.base,
  suffix: j.suffix,
  category: 'work' as const,
  toned: true,
})));

const EVERYDAY: Role[] = [
  { slug: 'headscarf', label: 'Person with headscarf', base: '🧕', category: 'everyday', toned: true },
  { slug: 'turban', label: 'Person with turban', base: '👳', category: 'everyday', toned: true },
  { slug: 'tuxedo', label: 'Person in tuxedo', base: '🤵', category: 'everyday', toned: true },
  { slug: 'veil', label: 'Person with veil', base: '👰', category: 'everyday', toned: true },
  { slug: 'raising-hand', label: 'Person raising hand', base: '🙋', category: 'everyday', toned: true },
  { slug: 'shrugging', label: 'Person shrugging', base: '🤷', category: 'everyday', toned: true },
  { slug: 'gesturing-ok', label: 'Person gesturing OK', base: '🙆', category: 'everyday', toned: true },
  { slug: 'walking', label: 'Person walking', base: '🚶', category: 'everyday', toned: true },
  { slug: 'running', label: 'Person running', base: '🏃', category: 'everyday', toned: true },
  { slug: 'biking', label: 'Person biking', base: '🚴', category: 'everyday', toned: true },
  { slug: 'lifting', label: 'Person lifting weights', base: '🏋️', category: 'everyday', toned: true },
  { slug: 'in-wheelchair', label: 'Person in wheelchair', base: '🧑', suffix: '🦽', category: 'everyday', toned: true },
];

const FUN: Role[] = [
  { slug: 'superhero', label: 'Superhero', base: '🦸', category: 'fun', toned: true },
  { slug: 'mage', label: 'Mage', base: '🧙', category: 'fun', toned: true },
  { slug: 'fairy', label: 'Fairy', base: '🧚', category: 'fun', toned: true },
  { slug: 'elf', label: 'Elf', base: '🧝', category: 'fun', toned: true },
  { slug: 'merperson', label: 'Merperson', base: '🧜', category: 'fun', toned: true },
  { slug: 'genie', label: 'Genie', base: '🧞', category: 'fun', toned: false },
  { slug: 'family', label: 'Family', base: '👨‍👩‍👧', category: 'fun', toned: false },
  { slug: 'family-two-mums', label: 'Family', base: '👩‍👩‍👦', category: 'fun', toned: false },
  { slug: 'family-single-parent', label: 'Single parent family', base: '👩‍👧', category: 'fun', toned: false },
];

export const STICKER_ROLES: readonly Role[] = [...PEOPLE, ...WORK, ...EVERYDAY, ...FUN];

function build(role: Role, tone: number): StickerEntry {
  const modifier = role.toned ? SKIN_TONES[tone].modifier : '';
  const base = modifier ? role.base.replace(/\uFE0F/g, '') : role.base;
  const glyph = base + modifier + (role.suffix ? ZWJ + role.suffix : '');
  const id = tone === 0 || !role.toned ? role.slug : `${role.slug}-t${tone}`;
  return { id, glyph, label: role.toned && tone ? `${role.label}, ${SKIN_TONES[tone].label.toLowerCase()} skin tone` : role.label, category: role.category, tone: role.toned ? tone : 0 };
}

/** The original eight stickers. Kept valid forever: accounts already store them. */
export const LEGACY_STICKERS: readonly { id: string; glyph: string; label: string }[] = [
  { id: 'sparkles', glyph: '✨', label: 'Sparkles' }, { id: 'sun', glyph: '☀️', label: 'Sun' },
  { id: 'leaf', glyph: '🌿', label: 'Leaf' }, { id: 'mountain', glyph: '🏔️', label: 'Mountain' },
  { id: 'rocket', glyph: '🚀', label: 'Rocket' }, { id: 'coffee', glyph: '☕', label: 'Coffee' },
  { id: 'cat', glyph: '🐱', label: 'Cat' }, { id: 'wave', glyph: '🌊', label: 'Wave' },
];

/** Every people sticker: each role in the default tone and the five skin tones. */
export const PEOPLE_STICKERS: readonly StickerEntry[] = STICKER_ROLES.flatMap((r) => (r.toned ? SKIN_TONES.map((t) => build(r, t.index)) : [build(r, 0)]));

const BY_ID = new Map<string, { id: string; glyph: string; label: string }>([...LEGACY_STICKERS.map((s) => [s.id, s] as const), ...PEOPLE_STICKERS.map((s) => [s.id, s] as const)]);
export const stickerById = (id: string | null | undefined) => (id ? BY_ID.get(id) : undefined);
export const isStickerId = (id: unknown): id is string => typeof id === 'string' && BY_ID.has(id);

/** What the picker shows for a category in one skin tone. */
export function stickersFor(category: StickerCategory, tone: number): StickerEntry[] {
  return STICKER_ROLES.filter((r) => r.category === category).map((r) => build(r, r.toned ? tone : 0));
}

/**
 * Roles handed out automatically. Only gender-neutral people: a name carries no
 * reliable gender, so man/woman/boy/girl roles (and job or activity poses, which read
 * as objects) are never assigned automatically. They stay in the picker for the user.
 */
const NEUTRAL_PEOPLE = new Set(["person", "child", "older-person", "blond", "curly-hair", "white-hair", "red-hair"]);

/** Automatic stickers: neutral people in the five skin tones (never the default yellow). */
const ASSIGNABLE: readonly StickerEntry[] = STICKER_ROLES
  .filter((r) => r.toned && NEUTRAL_PEOPLE.has(r.slug))
  .flatMap((r) => SKIN_TONES.slice(1).map((t) => build(r, t.index)));

/** FNV-1a: tiny, stable across devices and JS engines. */
export function hashKey(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** The same key always gets the same people sticker, on every device. */
export function stickerForKey(key: string): StickerEntry {
  const normalized = key.trim().toLowerCase();
  // A second multiplier spreads similar keys (phone numbers) across the set.
  return ASSIGNABLE[(Math.imul(hashKey(normalized), 2654435761) >>> 0) % ASSIGNABLE.length];
}

/**
 * Whether a sticker fits this gender: a man is never offered or given a woman, and the other
 * way round. Stickers that show no gender fit everyone. `null` (not answered) fits everything.
 */
// Read from the id, which may end in a skin tone ("headscarf-t3").
const isFemale = (id: string) => /(^|-)(woman|girl|headscarf|veil)(-|$)/.test(id);
const isMale = (id: string) => /(^|-)(man|boy|bearded)(-|$)/.test(id);
export function stickerFits(id: string, gender: "male" | "female" | null): boolean {
  if (!gender) return true;
  return gender === "male" ? !isFemale(id) : !isMale(id);
}

/** Adults who read as a man or a woman at a glance, in the five skin tones. */
const OWN_ROLES = {
  male: ["man", "bearded", "man-office", "man-technologist", "man-teacher", "man-farmer", "man-cook", "man-artist"],
  female: ["woman", "woman-office", "woman-technologist", "woman-teacher", "woman-farmer", "woman-cook", "woman-artist"],
} as const;

/** The automatic sticker for someone who told us their gender. Only ever for their own avatar. */
export function stickerForSelf(key: string, gender: "male" | "female"): StickerEntry {
  const pool = STICKER_ROLES.filter((r) => (OWN_ROLES[gender] as readonly string[]).includes(r.slug)).flatMap((r) => SKIN_TONES.slice(1).map((t) => build(r, t.index)));
  return pool[(Math.imul(hashKey(key.trim().toLowerCase()), 2654435761) >>> 0) % pool.length];
}
