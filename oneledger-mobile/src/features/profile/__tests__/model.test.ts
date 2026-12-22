import {DEFAULT_AVATAR,initials,parseAvatar,profilePatch} from '../model';
const id='00000000-0000-4000-8000-000000000000';
it('uses names for initials and handles old email-only accounts',()=>{
 expect(initials('Yves Niyoyo')).toBe('YN');expect(initials('n-yves@example.com')).toBe('NY');expect(initials('')).toBe('U');
});
it('accepts owned photos and curated stickers but never remote or cross-user paths',()=>{
 expect(parseAvatar({kind:'photo',color:'mint',path:`${id}/00000000-0000-4000-8000-000000000001.jpg`},id).kind).toBe('photo');
 expect(parseAvatar({kind:'photo',color:'mint',path:'https://example.com/tracker.jpg'},id).kind).toBe('initials');
 expect(parseAvatar({kind:'photo',color:'mint',path:'11111111-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000001.jpg'},id).kind).toBe('initials');
 expect(parseAvatar({kind:'sticker',sticker:'leaf',color:'rose'},id)).toEqual({kind:'sticker',sticker:'leaf',color:'rose',path:null});
 expect(parseAvatar({kind:'sticker',sticker:'unknown',color:'__proto__'},id)).toEqual(DEFAULT_AVATAR);
});
it('updates only editable identity fields and validates names',()=>{
 expect(profilePatch(' Yves ',' Niyoyo ',DEFAULT_AVATAR,id)).toEqual({first_name:'Yves',last_name:'Niyoyo',display_name:'Yves Niyoyo',profile_avatar:DEFAULT_AVATAR});
 expect(()=>profilePatch('', 'Test',DEFAULT_AVATAR,id)).toThrow();
 expect(()=>profilePatch('A'.repeat(81),'',DEFAULT_AVATAR,id)).toThrow();
});

import { STICKERS } from '../model';
import { LEGACY_STICKERS, PEOPLE_STICKERS, SKIN_TONES, STICKER_CATEGORIES, hashKey, stickerFits, stickerForKey, stickersFor } from '../stickers';
import { avatarForGender, isUnsetAvatar, resolveAvatar } from '../model';

describe('people stickers',()=>{
  it('offers a large people catalogue with unique ids that fit the database pattern',()=>{
    expect(PEOPLE_STICKERS.length).toBeGreaterThan(300);
    const ids=STICKERS.map(s=>s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for(const s of PEOPLE_STICKERS) expect(s.id).toMatch(/^[a-z][a-z0-9-]{0,39}$/);
    for(const c of STICKER_CATEGORIES) expect(stickersFor(c.id,0).length).toBeGreaterThan(3);
    expect(SKIN_TONES).toHaveLength(6);
  });
  it('builds skin tones and job sequences correctly',()=>{
    expect(stickersFor('work',4).find(s=>s.id==='person-technologist-t4')?.glyph).toBe('🧑🏾‍💻');
    expect(stickersFor('work',0).find(s=>s.id==='woman-farmer')?.glyph).toBe('👩‍🌾');
    expect(stickersFor('everyday',0).find(s=>s.id==='headscarf')?.glyph).toBe('🧕');
  });
  it('keeps the original eight stickers valid in stored avatars',()=>{
    for(const s of LEGACY_STICKERS) expect(parseAvatar({kind:'sticker',sticker:s.id,color:'mint'},id)).toEqual({kind:'sticker',sticker:s.id,color:'mint',path:null});
    expect(parseAvatar({kind:'sticker',sticker:'woman-farmer-t5',color:'mint'},id).sticker).toBe('woman-farmer-t5');
    expect(parseAvatar({kind:'sticker',sticker:'woman-farmer-t9',color:'mint'},id).kind).toBe('initials');
  });
  it('assigns the same sticker to the same key, case and space insensitive, with spread',()=>{
    expect(stickerForKey('Aline Uwase').id).toBe(stickerForKey('  aline uwase ').id);
    expect(hashKey('a')).toBe(hashKey('a'));
    const used=new Set(Array.from({length:200},(_,i)=>stickerForKey(`078${String(1000000+i)}`).id));
    expect(used.size).toBeGreaterThan(25);
    expect(stickerForKey('x').category).not.toBe('fun');
  });
  it('only ever auto-assigns gender-neutral people, never a man, woman, boy, girl or activity pose',()=>{
    const neutral=/^(person|child|older-person|blond|curly-hair|white-hair|red-hair)(-t[1-5])?$/;
    for(let i=0;i<500;i++) expect(stickerForKey(`key-${i}`).id).toMatch(neutral);
    expect(stickerForKey('Kigali Fresh').id).toMatch(neutral);
  });
  it('gives a user who never chose an avatar a stable sticker, and respects any choice',()=>{
    const a=resolveAvatar(DEFAULT_AVATAR,id),b=resolveAvatar({...DEFAULT_AVATAR},id);
    expect(a.kind).toBe('sticker');expect(a).toEqual(b);
    expect(resolveAvatar(DEFAULT_AVATAR,'11111111-0000-4000-8000-000000000000').sticker).toBeDefined();
    const chosen=parseAvatar({kind:'initials',color:'indigo',chosen:true},id);
    expect(chosen.chosen).toBe(true);expect(isUnsetAvatar(chosen)).toBe(false);expect(resolveAvatar(chosen,id)).toEqual(chosen);
    const rose={...DEFAULT_AVATAR,color:'rose' as const};expect(resolveAvatar(rose,id)).toEqual(rose);
    const own={kind:'sticker' as const,color:'mint' as const,sticker:'cat',path:null};expect(resolveAvatar(own,id)).toEqual(own);
  });
  it('profilePatch keeps the explicit initials flag and rejects unknown stickers',()=>{
    expect(profilePatch('A','',{...DEFAULT_AVATAR,chosen:true},id).profile_avatar.chosen).toBe(true);
    expect(profilePatch('A','',{kind:'sticker',color:'mint',sticker:'bogus',path:null},id).profile_avatar.kind).toBe('initials');
  });
});

describe("gender presets",()=>{
  const people=Array.from({length:300},(_,i)=>`00000000-0000-4000-8000-${String(i).padStart(12,"0")}`);
  it("gives a man only a man's avatar and a woman only a woman's",()=>{
    for(const user of people){
      expect(resolveAvatar(DEFAULT_AVATAR,user,"male").sticker).toMatch(/^(man|bearded)(-|$)/);
      expect(resolveAvatar(DEFAULT_AVATAR,user,"female").sticker).toMatch(/^woman(-|$)/);
      expect(resolveAvatar(DEFAULT_AVATAR,user,null)).toEqual(resolveAvatar(DEFAULT_AVATAR,user));
    }
  });
  it("offers no sticker of the other gender",()=>{
    const ids=(gender:"male"|"female")=>PEOPLE_STICKERS.filter(s=>stickerFits(s.id,gender)).map(s=>s.id);
    expect(ids("male").filter(id=>/woman|girl|headscarf|veil/.test(id))).toEqual([]);
    expect(ids("female").filter(id=>/(^|-)(man|boy|bearded)(-|$)/.test(id))).toEqual([]);
    expect(ids("female")).toEqual(expect.arrayContaining(["woman","older-woman-t3","person","superhero"]));
    expect(ids("male")).toEqual(expect.arrayContaining(["man","older-man-t3","person","superhero"]));
  });
  it("changes an automatic or unfitting avatar with the answer, and keeps a chosen one",()=>{
    const automatic=resolveAvatar(DEFAULT_AVATAR,id);
    expect(avatarForGender(automatic,id,null,"male")).toEqual({...automatic,sticker:resolveAvatar(DEFAULT_AVATAR,id,"male").sticker});
    const farmer=parseAvatar({kind:"sticker",sticker:"woman-farmer",color:"mint"},id);
    expect(avatarForGender(farmer,id,null,"female")).toEqual(farmer);
    expect(avatarForGender(farmer,id,"female","male").sticker).toMatch(/^(man|bearded)/);
    const leaf=parseAvatar({kind:"sticker",sticker:"leaf",color:"mint"},id);
    expect(avatarForGender(leaf,id,null,"male")).toEqual(leaf);
  });
});
