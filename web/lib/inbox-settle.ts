// Keeps an inbox item on screen while its action is being saved and confirmed.
// PURE (no imports) so it is unit-tested with `deno test`.
//
// A server action refreshes the page's data in the same response, so a
// finished item can drop out of `next` before its "Saved" tick has been seen.
// Items in `held` that `next` no longer has stay where they were, right after
// the neighbour they used to follow; everything else is exactly `next`.
export function keepHeldItems<T extends { id: string }>(
  shown: readonly T[],
  next: readonly T[],
  held: ReadonlySet<string>,
): T[] {
  const result = [...next];
  const present = new Set(next.map((i) => i.id));
  shown.forEach((item, index) => {
    if (!held.has(item.id) || present.has(item.id)) return;
    let at = 0;
    for (let p = index - 1; p >= 0; p--) {
      const found = result.findIndex((i) => i.id === shown[p].id);
      if (found !== -1) {
        at = found + 1;
        break;
      }
    }
    result.splice(at, 0, item);
    present.add(item.id);
  });
  return result;
}
