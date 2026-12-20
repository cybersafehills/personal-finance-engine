import { useMessages } from "@/i18n/messages";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ds";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { MenuGroup, MenuRow } from "@/features/settings/MenuUI";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { kindLabel } from "@/features/spaces/spaces";
import { hitSlopFor } from "@/theme/tokens";

export function HomeSpaceSwitcher({ name, compact = false, guideEnabled = true }: { name?: string; compact?: boolean; guideEnabled?: boolean }) {
  const { active,spaces,setActive }=useActiveSpace();
  const [open,setOpen]=useState(false);
  const {colors}=useTheme();
  const styles=useStyles();
  const msg=useMessages();
  const t=msg.activity.home;
  return <View style={styles.wrapper}>
    <GuideAnchor id="space-switcher" enabled={guideEnabled && spaces.length > 1} follow={() => setOpen(true)}><Pressable accessibilityRole="button" accessibilityLabel={t.changeSpace(active?.name ?? t.workspace)} accessibilityValue={compact && active ? {text:kindLabel(active.kind)} : undefined} hitSlop={compact ? hitSlopFor(40) : undefined} disabled={spaces.length===0} onPress={()=>setOpen(true)} style={compact ? styles.compactTrigger : styles.trigger}>
      <View style={styles.pill}><Text variant="caption" color={compact ? "onSolid" : "textMuted"} numberOfLines={1} style={[{flexShrink:1},compact&&styles.compactLabel]}>{compact ? active ? kindLabel(active.kind) : t.space : active?.name ?? t.workspace}</Text><Feather name="chevron-down" size={13} color={compact ? colors.onSolid : colors.textMuted}/></View>
      {compact ? null : <Text variant="heading" numberOfLines={1} style={styles.name}>{name}</Text>}
    </Pressable></GuideAnchor>
    <Modal transparent animationType="fade" visible={open} onRequestClose={()=>setOpen(false)}><View style={styles.scrim}><View style={styles.sheet} accessibilityViewIsModal>
      <MenuGroup title={t.chooseSpace}>{spaces.map(s=><MenuRow key={s.id} label={s.name} selected={active?.id===s.id} role="radio" onPress={()=>{setActive(s.id);setOpen(false);}}/>)}</MenuGroup>
      <Pressable accessibilityRole="button" accessibilityLabel={t.closeSpacePicker} onPress={()=>setOpen(false)} style={styles.close}><Text color="accent">{msg.common.close}</Text></Pressable>
    </View></View></Modal>
  </View>;
}
const useStyles=makeStyles(c=>StyleSheet.create({
  wrapper:{alignSelf:"flex-start",maxWidth:"100%"},
  trigger:{minHeight:44,justifyContent:"center",alignItems:"flex-start"},
  compactTrigger:{height:40,justifyContent:"center",paddingHorizontal:6,maxWidth:110},
  compactLabel:{fontSize:12,lineHeight:16},
  name:{fontSize:19,lineHeight:24},
  pill:{flexDirection:"row",alignItems:"center",gap:4,maxWidth:"100%"},
  close:{minHeight:44,justifyContent:"center",alignItems:"center"},
  scrim:{flex:1,backgroundColor:"rgba(0,0,0,0.4)",justifyContent:"center",padding:24},
  sheet:{padding:20,borderRadius:20,backgroundColor:c.background,gap:12}
}));
