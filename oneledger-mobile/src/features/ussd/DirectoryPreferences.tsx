import { useState } from "react";
import { Button, Card, Text, TextField } from "@/components/ds";
import { reorderFavourites, requestService } from "./queries";
import type { ServiceCodeListItem } from "./types";
/** `arrange` sits with the favourites at the top; `request` is the footer under the results. */
export function DirectoryPreferences({ favourites, refresh, part = "both" }: { favourites: ServiceCodeListItem[]; refresh: () => void; part?: "arrange" | "request" | "both" }) {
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
    try { await reorderFavourites(ids); refresh(); setMessage("Favourite order saved."); }
    catch { setMessage("Your favourites could not be reordered."); }
    finally { setBusy(false); }
  }
  async function send() {
    if (busy) return; setBusy(true);
    try { await requestService(details); setMessage("Request sent for review."); setDetails(""); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Your request could not be sent."); }
    finally { setBusy(false); }
  }
  return <>
    {part !== "request" && favourites.length > 1 ? <Button label={arrange ? "Done arranging" : "Arrange favourites"} variant="ghost" onPress={() => setArrange(!arrange)} /> : null}
    {part !== "request" && arrange ? favourites.map((code,index) => <Card key={code.id}><Text>{code.name}</Text>
      <Button label={`Move ${code.name} up`} variant="ghost" disabled={busy || index === 0} onPress={() => move(index,-1)} />
      <Button label={`Move ${code.name} down`} variant="ghost" disabled={busy || index === favourites.length-1} onPress={() => move(index,1)} />
    </Card>) : null}
    {part !== "arrange" ? <Button label={request ? "Close service request" : "Request a missing service"} variant="ghost" onPress={() => setRequest(!request)} /> : null}
    {part !== "arrange" && request ? <Card><TextField label="Service and provider" value={details} onChangeText={setDetails} maxLength={500} />
      <Text variant="caption">Describe what you need. Do not include a PIN, account number or private financial details.</Text>
      <Button label="Send request" loading={busy} disabled={details.trim().length < 10} onPress={send} />
    </Card> : null}
    {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
  </>;
}
