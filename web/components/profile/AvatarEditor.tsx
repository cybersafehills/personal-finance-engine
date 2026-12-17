"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveAvatarAction } from "../../app/settings/profile/avatar-actions";
import {
  AVATAR_COLORS,
  AVATAR_PIXELS,
  type Avatar as AvatarValue,
  MAX_AVATAR_BYTES,
  SKIN_TONES,
  STICKER_CATEGORIES,
  stickerById,
  stickersFor,
} from "../../lib/profile/avatar";
import { LEGACY_STICKERS } from "../../lib/profile/stickers.ts";
import { Avatar } from "./Avatar";

type Kind = AvatarValue["kind"];

/**
 * Re-encode the chosen image in the browser: a centred square, at most 512 px,
 * as a JPEG. The original bytes - and any location or camera data in them -
 * are never sent. Smaller quality steps keep it under what recipients show.
 */
async function toSquareJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const size = Math.min(AVATAR_PIXELS, side);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    for (const quality of [0.8, 0.6, 0.4]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= MAX_AVATAR_BYTES) return blob;
    }
    throw new Error("too large");
  } finally {
    bitmap.close();
  }
}

const chip = (on: boolean) =>
  `min-h-11 rounded-full border px-4 text-sm font-medium ${
    on
      ? "border-accent bg-accent-bg text-text-primary"
      : "border-border-strong text-text-secondary hover:text-text-primary"
  }`;

export function AvatarEditor({
  name,
  email,
  initial,
  initialPhotoUrl,
}: {
  name: string;
  email: string;
  initial: AvatarValue;
  initialPhotoUrl: string | null;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(initial.kind);
  const [color, setColor] = useState<AvatarValue["color"]>(initial.color);
  const [sticker, setSticker] = useState<string>(initial.sticker ?? stickersFor("people", 0)[0].id);
  const current = stickerById(initial.sticker) as { category?: string; tone?: number } | undefined;
  const [tab, setTab] = useState<string>(current?.category ?? (initial.sticker ? "classic" : "people"));
  const [tone, setTone] = useState<number>(current?.tone ?? 0);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const hasSavedPhoto = initial.kind === "photo" && Boolean(initial.path);

  // Free the preview's object URL when it changes or the page closes.
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url);
  }, [photo]);

  const touch = () => {
    setMessage(null);
    setOk(false);
  };

  async function onFile(file: File | undefined) {
    if (!file) return;
    touch();
    setPicking(true);
    try {
      const blob = await toSquareJpeg(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setMessage("Could not open that photo. Please choose another image.");
    } finally {
      setPicking(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function save() {
    touch();
    if (kind === "photo" && !photo && !hasSavedPhoto) {
      setMessage("Choose a photo first.");
      return;
    }
    const form = new FormData();
    form.set("kind", kind);
    form.set("color", color);
    if (kind === "sticker") form.set("sticker", sticker);
    if (kind === "photo" && photo) form.set("photo", photo.blob, "avatar.jpg");
    start(async () => {
      const result = await saveAvatarAction(form);
      if (result.ok) {
        setPhoto(null);
        setOk(true);
        setMessage("Avatar saved.");
        router.refresh();
      } else {
        setMessage(result.error);
      }
    });
  }

  const preview: AvatarValue = {
    kind,
    color,
    sticker: kind === "sticker" ? sticker : null,
    path: kind === "photo" ? "preview" : null,
  };

  return (
    <section aria-labelledby="make-it-yours" className="flex flex-col gap-4 rounded-card border border-border-subtle bg-surface p-4">
      <div className="flex items-center gap-4">
        <Avatar name={name} size={72} avatar={preview} photoUrl={photo?.url ?? initialPhotoUrl} />
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-text-primary">{name}</p>
          <p className="truncate text-sm text-text-muted">{email}</p>
        </div>
      </div>

      <h2 id="make-it-yours" className="text-base font-semibold text-text-primary">Make it yours</h2>
      <div className="flex flex-wrap gap-2">
        {(["initials", "sticker", "photo"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); touch(); }} className={chip(kind === k)}>
            {k === "initials" ? "Initials" : k === "sticker" ? "Sticker" : "Photo"}
          </button>
        ))}
      </div>

      {kind === "sticker" && (
        <div className="flex flex-col gap-3">
          <div role="group" aria-label="Sticker categories" className="flex flex-wrap gap-2">
            {[...STICKER_CATEGORIES, { id: "classic", label: "Classic" }].map((c) => (
              <button key={c.id} type="button" aria-pressed={tab === c.id} onClick={() => setTab(c.id)} className={chip(tab === c.id)}>{c.label}</button>
            ))}
          </div>
          {tab !== "classic" && (
            <div role="group" aria-label="Skin tone" className="flex items-center gap-2">
              <span className="text-sm text-text-secondary">Skin tone</span>
              {SKIN_TONES.map((t) => (
                <button key={t.index} type="button" aria-label={`${t.label} skin tone`} aria-pressed={tone === t.index} onClick={() => setTone(t.index)} className={`flex h-9 w-9 items-center justify-center rounded-full text-lg ${tone === t.index ? "border-2 border-accent bg-accent-bg" : "border border-border-subtle"}`}>{`🖐${t.modifier}`}</button>
              ))}
            </div>
          )}
          <div role="group" aria-label="Choose a sticker" className="flex flex-wrap gap-2">
            {(tab === "classic" ? LEGACY_STICKERS : stickersFor(tab as "people", tone)).map((s) => (
              <button
                key={s.id}
                type="button"
                aria-label={`${s.label} sticker`}
                aria-pressed={sticker === s.id}
                onClick={() => { setSticker(s.id); touch(); }}
                className={`flex h-12 w-12 items-center justify-center rounded-2xl text-2xl ${
                  sticker === s.id ? "border-2 border-accent bg-accent-bg" : "border border-border-subtle bg-background"
                }`}
              >
                {s.glyph}
              </button>
            ))}
          </div>
        </div>
      )}

      {kind === "photo"
        ? (
          <div className="flex flex-col gap-2">
            <input
              ref={fileRef}
              id="avatar-photo"
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <label
              htmlFor="avatar-photo"
              className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-control border border-border-strong px-4 text-sm font-medium text-text-primary hover:bg-background focus-within:outline"
            >
              {picking ? "Opening…" : photo || hasSavedPhoto ? "Choose another photo" : "Choose a photo"}
            </label>
            <p className="text-xs text-text-muted">
              The middle square is used, shrunk to 512 px. It uploads privately when you save.
            </p>
          </div>
        )
        : (
          <div role="group" aria-label="Background colour" className="flex flex-wrap gap-3">
            {(Object.entries(AVATAR_COLORS) as [AvatarValue["color"], { bg: string; ink: string }][]).map(([key, c]) => (
              <button
                key={key}
                type="button"
                aria-label={`${key} background`}
                aria-pressed={color === key}
                onClick={() => { setColor(key); touch(); }}
                className="flex h-11 w-11 items-center justify-center rounded-full"
                style={{ backgroundColor: c.bg, color: c.ink, border: color === key ? `2px solid ${c.ink}` : "1px solid transparent" }}
              >
                {color === key ? "✓" : ""}
              </button>
            ))}
          </div>
        )}

      <p className="text-xs text-text-muted">
        Your avatar appears next to the account menu. Someone you pay sees your photo only if you choose to share it on that
        payment; removing the photo stops that on past payments too.
      </p>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={pending || picking}
          className="min-h-11 rounded-control bg-accent px-4 text-sm font-medium text-accent-foreground disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save avatar"}
        </button>
        {message && (
          <p role="alert" className={`text-sm ${ok ? "text-money-positive" : "text-text-secondary"}`}>{message}</p>
        )}
      </div>
    </section>
  );
}
