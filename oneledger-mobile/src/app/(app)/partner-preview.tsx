import { router } from "expo-router";
import { Button, Card, Screen, ScreenHeader, Text } from "@/components/ds";
import { usePartnerPreview } from "@/features/partners/PartnerPreviewProvider";
import { PartnerSlimCard, PartnerPreviewNotice } from "@/features/partners/PartnerOfferCard";
import { PREVIEW_OFFERS } from "@/features/partners/model";
import { useMessages } from "@/i18n/messages";

export default function PartnerPlacementPreview() {
  const preview = usePartnerPreview();
  const m = useMessages().growth.partners;
  if (!__DEV__) return <Screen><ScreenHeader title={m.previewUnavailable}/><Text>{m.previewDevOnly}</Text></Screen>;
  return <Screen><ScreenHeader title={m.previewTitle} subtitle={m.previewSub}/>
    <Card style={{ gap: 10 }}><PartnerPreviewNotice/><Text variant="heading">{m.previewHeading}</Text><Text color="textSecondary">{m.previewBody}</Text><Button label={m.previewHome} fullWidth onPress={() => { preview.start(); router.navigate("/"); }}/><Button label={m.browseExamples} variant="secondary" fullWidth onPress={() => { preview.start(); router.push("/partner-offers"); }}/></Card>
    <PartnerSlimCard offer={PREVIEW_OFFERS[0]}/>
    <Button label={m.prefsTitle} variant="secondary" fullWidth onPress={() => { preview.start(); router.push("/partner-preferences"); }}/>
    <Button label={m.resetPreview} variant="ghost" onPress={preview.reset}/>
    <Button label={m.turnOffPreview} variant="ghost" onPress={() => { preview.stop(); router.navigate("/more"); }}/>
  </Screen>;
}
