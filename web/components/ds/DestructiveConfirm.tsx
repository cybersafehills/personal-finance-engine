"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clampHoldMs, holdProgress } from "../../lib/motion/tokens";
import { useReducedMotion } from "../motion/useReducedMotion";

// One consistent confirmation gate for irreversible / sensitive actions:
// revoke a connection, unlink a source, remove a member, delete, rotate a
// credential (master prompt "DestructiveConfirm" / assessment section
// 6.1). Renders a trigger button; on click it opens a small confirm panel
// that must be explicitly accepted. For the highest-risk actions, pass
// `confirmWord` to require the user to type it first, and/or `mfaNotice`
// to show that a step-up will follow.
//
// `holdToConfirm` adds deliberate-intent friction: the Confirm button must be
// pressed and held (pointer, or Enter/Space) for `holdMs` (default 1.2 s, never
// below 0.6 s). Releasing early cancels. "Confirm without holding" stays
// available as the non-gesture alternative for assistive tech and motor
// needs; it still honours `confirmWord`. A completed hold is intent only.
//
// This is UX friction only - the server action it calls remains the
// authority and must do its own capability + MFA-assurance check.

const DEFAULT_TRIGGER =
  "min-h-11 rounded-control border border-border-strong px-3 text-sm font-medium text-attention hover:bg-attention-bg disabled:opacity-50";

export function DestructiveConfirm({
  triggerLabel,
  title,
  body,
  confirmLabel = "Confirm",
  confirmWord,
  mfaNotice,
  onConfirm,
  disabled = false,
  holdToConfirm = false,
  holdMs,
  triggerClassName = DEFAULT_TRIGGER,
  tone = "danger",
  defaultOpen = false,
  onCancel,
}: {
  triggerLabel: string;
  title: string;
  body: string;
  confirmLabel?: string;
  /** When set, the user must type this exact string to enable Confirm. */
  confirmWord?: string;
  /** Shown when the real action will additionally prompt for MFA. */
  mfaNotice?: string;
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
  /** Require press-and-hold on Confirm (opt-in). */
  holdToConfirm?: boolean;
  holdMs?: number;
  /** Replaces the trigger's look, to match the buttons beside it. */
  triggerClassName?: string;
  /** "plain" asks the same question without the warning colours. */
  tone?: "danger" | "plain";
  /** Start with the question showing, for a change already picked elsewhere. */
  defaultOpen?: boolean;
  onCancel?: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);

  const canConfirm = !busy && (!confirmWord || typed === confirmWord);

  const reduced = useReducedMotion();
  const holdTotal = clampHoldMs(holdMs);
  const [progress, setProgress] = useState(0);
  const holdStart = useRef<number | null>(null);
  const raf = useRef<number | null>(null);
  const fired = useRef(false);

  const stopHold = useCallback(() => {
    holdStart.current = null;
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
    setProgress(0);
  }, []);

  useEffect(() => stopHold, [stopHold]);

  // Focus follows the panel in and back out. It lands on a control that one
  // stray key press cannot use to confirm: the field to type in, the hold
  // button (a press alone does nothing), or else Cancel.
  useEffect(() => {
    if (open) {
      (inputRef.current ?? (holdToConfirm ? confirmRef.current : cancelRef.current))?.focus();
    } else if (wasOpen.current) {
      triggerRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open, holdToConfirm]);

  function cancel() {
    stopHold();
    setOpen(false);
    setTyped("");
    onCancel?.();
  }

  async function run() {
    if (!canConfirm) return;
    setBusy(true);
    try {
      await onConfirm();
      setOpen(false);
      setTyped("");
    } finally {
      setBusy(false);
    }
  }

  function startHold() {
    if (!canConfirm || holdStart.current !== null) return;
    fired.current = false;
    holdStart.current = performance.now();
    const tick = (now: number) => {
      if (holdStart.current === null) return;
      const p = holdProgress(now - holdStart.current, holdTotal);
      setProgress(p);
      if (p >= 1) {
        stopHold();
        if (!fired.current) {
          fired.current = true;
          void run();
        }
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }

  if (!open) {
    return (
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={triggerClassName}
      >
        {triggerLabel}
      </button>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-modal="false"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) {
          e.stopPropagation();
          cancel();
        }
      }}
      // basis-full: in a wrapping row of buttons the panel takes its own line.
      className={`settle-in flex w-full basis-full flex-col gap-2 rounded-card border p-4 text-left ${tone === "danger" ? "border-attention bg-attention-bg" : "border-border-strong bg-surface"}`}
    >
      <p className="text-sm font-semibold text-text-primary">{title}</p>
      <p className="text-sm text-text-secondary">{body}</p>
      {mfaNotice && (
        <p className="text-xs text-text-muted">{mfaNotice}</p>
      )}
      {confirmWord && (
        <label className="mt-1 flex flex-col gap-1 text-xs font-medium text-text-secondary">
          Type <span className="font-mono text-text-primary">{confirmWord}</span>
          {" "}to confirm
          <input
            ref={inputRef}
            type="text"
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="min-h-11 rounded-control border border-border-strong bg-surface px-3 py-2 text-text-primary"
          />
        </label>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {holdToConfirm ? (
          <>
            <button
              ref={confirmRef}
              type="button"
              disabled={!canConfirm}
              onPointerDown={(e) => {
                if (e.button === 0) startHold();
              }}
              onPointerUp={stopHold}
              onPointerLeave={stopHold}
              onPointerCancel={stopHold}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
                  e.preventDefault();
                  startHold();
                }
              }}
              onKeyUp={stopHold}
              onBlur={stopHold}
              onContextMenu={(e) => e.preventDefault()}
              className="relative min-h-11 touch-none select-none overflow-hidden rounded-control bg-attention px-3 text-sm font-semibold text-surface disabled:opacity-50"
            >
              {!reduced && (
                <span
                  aria-hidden="true"
                  className="hold-fill absolute inset-y-0 left-0 bg-black/30"
                  style={{ width: `${progress * 100}%` }}
                />
              )}
              <span className="relative">
                {busy
                  ? "Working…"
                  : progress > 0
                  ? "Keep holding…"
                  : `Hold to ${confirmLabel.toLowerCase()}`}
              </span>
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={run}
              className="min-h-11 rounded-control px-3 text-sm font-medium text-text-secondary underline underline-offset-2 hover:text-text-primary disabled:opacity-50"
            >
              Confirm without holding
            </button>
          </>
        ) : (
          <button
            ref={confirmRef}
            type="button"
            disabled={!canConfirm}
            onClick={run}
            className={`min-h-11 rounded-control px-3 text-sm font-semibold disabled:opacity-50 ${tone === "danger" ? "bg-attention text-surface" : "bg-accent text-accent-foreground"}`}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        )}
        <button
          ref={cancelRef}
          type="button"
          disabled={busy}
          onClick={cancel}
          className="min-h-11 rounded-control px-3 text-sm font-medium text-text-secondary hover:text-text-primary"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
