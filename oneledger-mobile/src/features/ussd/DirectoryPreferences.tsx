import { useState } from "react";
import { Button, Card, Text, TextField } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { reorderFavourites, requestService } from "./queries";
import type { ServiceCodeListItem } from "./types";
/** `arrange` sits with the favourites at the top; `request` is the footer under the results. */
export function DirectoryPreferences({ favourites, refresh, part = "both" }: { favourites: ServiceCodeListItem[]; refresh: () => void; part?: "arrange" | "request" | "both" }) {
  const m = useMessages();
  const words = m.connect.ussd;
  const [arrange, setArrange] = useState(false);
  const [request, setRequest] = useState(false);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function move(index: number, offset: number) {
    if (busy) return;
    const ids = favourites.map(c => c.id);
    [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
    setBusy(true);
    try { await reorderFavourites(ids); refresh(); setMessage(words.favouriteOrderSaved); }
    catch { setMessage(words.reorderFailed); }
    finally { setBusy(false); }
  }
  async function send() {
    if (busy) return; setBusy(true);
    try { await requestService(details); setMessage(words.requestSentForReview); setDetails(""); }
    catch (error) { setMessage(error instanceof Error ? error.message : words.requestFailed); }
    finally { setBusy(false); }
  }
  return <>
    {part !== "request" && favourites.length > 1 ? <Button label={arrange ? words.doneArranging : words.arrangeFavourites} variant="ghost" onPress={() => setArrange(!arrange)} /> : null}
    {part !== "request" && arrange ? favourites.map((code,index) => <Card key={code.id}><Text>{code.name}</Text>
      <Button label={words.moveUp(code.name)} variant="ghost" disabled={busy || index === 0} onPress={() => move(index,-1)} />
      <Button label={words.moveDown(code.name)} variant="ghost" disabled={busy || index === favourites.length-1} onPress={() => move(index,1)} />
    </Card>) : null}
    {part !== "arrange" ? <Button label={request ? words.closeRequest : words.requestMissing} variant="ghost" onPress={() => setRequest(!request)} /> : null}
    {part !== "arrange" && request ? <Card><TextField label={words.serviceAndProvider} value={details} onChangeText={setDetails} maxLength={500} />
      <Text variant="caption">{words.requestHint}</Text>
      <Button label={words.sendRequest} loading={busy} disabled={details.trim().length < 10} onPress={send} />
    </Card> : null}
    {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
  </>;
}
