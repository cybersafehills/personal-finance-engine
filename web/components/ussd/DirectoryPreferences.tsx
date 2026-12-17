"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { reorderFavouritesAction } from "../../app/pay/actions";
export function FavouriteOrder({ items }: { items: { id: string; name: string }[] }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();
  async function move(index: number, offset: number) {
    if (busy) return;
    const ids = items.map(i => i.id);
    [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
    setBusy(true);
    try {
      const result = await reorderFavouritesAction(ids);
      setMessage(result.ok ? "Favourite order saved." : result.error);
      if (result.ok) router.refresh();
    } catch { setMessage("Your favourites could not be reordered."); }
    finally { setBusy(false); }
  }
  return <details className="my-3 text-sm"><summary className="min-h-11 cursor-pointer text-accent">Arrange favourites</summary>
    <ol>{items.map((item, index) => <li key={item.id} className="flex items-center gap-3 border-b border-border-subtle py-2"><span className="flex-1">{item.name}</span>
      <button type="button" className="min-h-11 px-2 text-accent disabled:opacity-40" disabled={busy || index === 0} aria-label={`Move ${item.name} up`} onClick={() => move(index,-1)}>Up</button>
      <button type="button" className="min-h-11 px-2 text-accent disabled:opacity-40" disabled={busy || index === items.length-1} aria-label={`Move ${item.name} down`} onClick={() => move(index,1)}>Down</button>
    </li>)}</ol><p role="status">{message}</p>
  </details>;
}