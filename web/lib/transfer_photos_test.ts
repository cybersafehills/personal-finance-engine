import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  authorizedSenderPhotos,
  buildPhotosReply,
  MAX_REPLY_PHOTO_CHARS,
  isProfilePhotoSharingEnabled,
  parsePhotosRequest,
  photoVersion,
  safeAvatarPath,
  type SenderRow,
  toPhotoShare,
} from "./transfer-photos/core.ts";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SENDER = ID(900);
const PATH = `${SENDER}/${ID(1)}.jpg`;
const row = (n: number, path: string | null = PATH, owner: string | null = SENDER): SenderRow => ({
  transaction_id: ID(n),
  sender_name: path ? "Sam Synthetic" : null,
  avatar_path: path,
  sender_user_id: owner,
});

Deno.test("sharing is off unless both flags are exactly true", () => {
  assert(isProfilePhotoSharingEnabled({ PROFILE_PHOTO_SHARING_ENABLED: "true", PAYMENT_REQUESTS_ENABLED: "true" }));
  assert(!isProfilePhotoSharingEnabled({ PROFILE_PHOTO_SHARING_ENABLED: "true" }));
  assert(!isProfilePhotoSharingEnabled({ PAYMENT_REQUESTS_ENABLED: "true" }));
  assert(!isProfilePhotoSharingEnabled({ PROFILE_PHOTO_SHARING_ENABLED: "1", PAYMENT_REQUESTS_ENABLED: "true" }));
});

Deno.test("the request accepts transaction ids only, bounded and de-duplicated", () => {
  const r = parsePhotosRequest({ transactionIds: [ID(1), ID(1)], have: ["x", "a".repeat(32)], avatarUrl: "http://evil" });
  assertEquals(r?.transactionIds, [ID(1)]);
  assertEquals([...r!.have], ["a".repeat(32)]);
  assertEquals(parsePhotosRequest({ transactionIds: [PATH] }), null);
  assertEquals(parsePhotosRequest({ profileId: SENDER }), null);
  assertEquals(parsePhotosRequest({ transactionIds: Array.from({ length: 101 }, (_, i) => ID(i)) }), null);
});

Deno.test("only the resolved sender's own object may be read", () => {
  assertEquals(safeAvatarPath(row(1)), PATH);
  assertEquals(safeAvatarPath(row(1, PATH, ID(901))), null);
  assertEquals(safeAvatarPath(row(1, `${SENDER}/../x.jpg`)), null);
});

Deno.test("the reply carries no ids of people, paths or urls, and reads each photo once", async () => {
  const reads: string[] = [];
  const reply = await buildPhotosReply([row(1), row(2), row(3, null, null)], new Set(), (p) => {
    reads.push(p);
    return Promise.resolve("QUJD");
  });
  const version = await photoVersion(PATH);
  assertEquals(reads, [PATH]);
  assertEquals(reply.items[0].sender, { name: "Sam Synthetic", photo: version });
  assertEquals(reply.items[2].sender, null);
  assertEquals(reply.photos, { [version]: "QUJD" });
  const text = JSON.stringify(reply);
  assert(!text.includes(SENDER) && !text.includes(".jpg") && !text.includes("http"));
});

Deno.test("a version the client already holds is authorized again but not re-sent", async () => {
  const version = await photoVersion(PATH);
  const reply = await buildPhotosReply([row(1)], new Set([version]), () => Promise.reject(new Error("must not read")));
  assertEquals(reply.items[0].sender?.photo, version);
  assertEquals(reply.photos, {});
});

Deno.test("a held version that is no longer granted is simply absent", async () => {
  const version = await photoVersion(PATH);
  const reply = await buildPhotosReply([row(1, null, null)], new Set([version]), () => Promise.resolve("QUJD"));
  assertEquals(reply, { enabled: true, items: [{ transactionId: ID(1), sender: null }], photos: {} });
});

Deno.test("an unreadable photo or a storage outage becomes the fallback, not an error", async () => {
  for (const read of [() => Promise.resolve(null), () => Promise.reject(new Error("storage down"))]) {
    const reply = await buildPhotosReply([row(1)], new Set(), read);
    assertEquals(reply.items[0].sender, { name: "Sam Synthetic", photo: null });
    assertEquals(reply.photos, {});
  }
});

Deno.test("the control is offered only when it can actually work", () => {
  const raw = { can_share: true, choice: null, revoked: false, recipient: "Rita" };
  assertEquals(toPhotoShare(raw, { enabled: true, verifiable: true })?.canShare, true);
  assertEquals(toPhotoShare(raw, { enabled: true, verifiable: false })?.canShare, false);
  assertEquals(toPhotoShare(raw, { enabled: false, verifiable: true })?.canShare, false);
  assertEquals(toPhotoShare(null, { enabled: true, verifiable: true }), null);
});

Deno.test("an id the viewer can't read never reaches the resolver, and gets nothing back", async () => {
  const resolved: string[][] = [];
  const lookups = {
    visibleIncoming: () => Promise.resolve([ID(1)]), // the viewer's RLS answer
    resolve: (ids: string[]) => {
      resolved.push(ids);
      return Promise.resolve([row(1), row(2)]); // even if it over-answers
    },
    read: () => Promise.resolve("QUJD"),
  };
  const reply = await authorizedSenderPhotos(true, { transactionIds: [ID(1), ID(2)], have: new Set() }, lookups);
  assertEquals(resolved, [[ID(1)]]);
  assertEquals(reply.items.map((i) => i.transactionId), [ID(1)]);
});

Deno.test("an unrelated user gets no items, no photo bytes, and no resolver or storage call", async () => {
  const never = () => Promise.reject(new Error("must not be called"));
  const version = await photoVersion(PATH);
  const reply = await authorizedSenderPhotos(true, { transactionIds: [ID(1)], have: new Set([version]) }, {
    visibleIncoming: () => Promise.resolve([]),
    resolve: never,
    read: never,
  });
  assertEquals(reply, { enabled: true, items: [], photos: {} });
});

Deno.test("with the feature off nothing is looked up at all", async () => {
  const never = () => Promise.reject(new Error("must not be called"));
  const reply = await authorizedSenderPhotos(false, { transactionIds: [ID(1)], have: new Set() }, {
    visibleIncoming: never,
    resolve: never,
    read: never,
  });
  assertEquals(reply, { enabled: false, items: [], photos: {} });
});

Deno.test("a reply never exceeds its photo budget", async () => {
  const rows = Array.from({ length: 8 }, (_, i) => row(i + 1, `${SENDER}/${ID(i + 1)}.jpg`));
  const reply = await buildPhotosReply(rows, new Set(), () => Promise.resolve("A".repeat(700_000)));
  const total = Object.values(reply.photos).join("").length;
  assert(total <= MAX_REPLY_PHOTO_CHARS && total > 0);
  assertEquals(reply.items.filter((i) => i.sender?.photo).length, Object.keys(reply.photos).length);
});
