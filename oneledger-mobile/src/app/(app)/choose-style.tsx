import { router } from "expo-router";

import { ChooseStyle } from "@/features/app-experience/ChooseStyle";

export default function ChooseStyleScreen() {
  return <ChooseStyle onDone={() => { if (router.canGoBack()) router.back(); else router.replace("/"); }} />;
}
