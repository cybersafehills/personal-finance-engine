import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { Image,View } from 'react-native';
import { Text } from '@/components/ds';
import { canDrawSticker } from './drawable';
import { AVATAR_COLORS,DEFAULT_AVATAR,initials,stickerById,type Avatar as AvatarValue } from './model';
import { useProfile } from './ProfileProvider';
// A phone number has no initials.
const hasLetter=(name:string)=>name.toLowerCase()!==name.toUpperCase();
/** A sticker this phone cannot draw gives way to the initials, or to a person symbol when the name is only a number. */
export function Avatar({name,size=44,avatar=DEFAULT_AVATAR,photoUrl}:{name:string;size?:number;avatar?:AvatarValue;photoUrl?:string|null}){
  const [failed,setFailed]=useState<string|null>(null);
  const c=AVATAR_COLORS[avatar.color] ?? AVATAR_COLORS.indigo;
  const chosen=avatar.kind==='sticker'?stickerById(avatar.sticker):undefined;
  const sticker=chosen && canDrawSticker(chosen.glyph)?chosen:undefined;
  return <View accessible={false} style={{width:size,height:size,borderRadius:size/2,backgroundColor:c.bg,alignItems:'center',justifyContent:'center',overflow:'hidden'}}>
    {avatar.kind==='photo' && photoUrl && failed!==photoUrl ? <Image source={{uri:photoUrl}} onError={()=>setFailed(photoUrl)} style={{width:size,height:size}} resizeMode="cover"/>
      : chosen && !sticker && !hasLetter(name) ? <Feather name="user" size={size*0.42} color={c.ink}/>
      : <Text style={{color:c.ink,fontSize:sticker?size*0.49:size*0.36,lineHeight:size*0.7,fontFamily:sticker?undefined:'Geist_600SemiBold'}}>{sticker?sticker.glyph:initials(name)}</Text>}
  </View>;
}
export function AccountAvatar({fallbackName='Your account',size=44}:{fallbackName?:string;size?:number}){
  const state=useProfile();
  return <Avatar name={state?.profile?.name || fallbackName} size={size} avatar={state?.profile?.avatar} photoUrl={state?.profile?.photoUrl}/>;
}
