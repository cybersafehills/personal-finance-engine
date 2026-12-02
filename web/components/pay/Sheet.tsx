"use client";

import { useEffect, useId, useRef } from "react";

/**
 * A pop-up over the page: a bottom sheet on a phone, a centred dialog above.
 * The browser's own modal dialog gives the focus trap, Escape to close, an
 * inert page behind and focus returning to what opened it. Every way out
 * (Escape, the backdrop, the buttons) ends in onClose.
 */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  busy = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Pinned under the content, so the way out is always in reach. */
  footer?: React.ReactNode;
  /** Escape and the backdrop do nothing while something is being saved. */
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onClose();
      }}
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/45 sm:m-auto sm:max-w-lg"
    >
      <div className="flex max-h-[88vh] flex-col overflow-hidden rounded-t-[2rem] bg-surface text-text-primary sm:rounded-card">
        <h2 id={titleId} className="sr-only">{title}</h2>
        <div className="flex-1 overflow-y-auto px-5 pb-3 pt-6">{children}</div>
        {footer && (
          <div className="flex flex-col gap-2 border-t border-border-subtle px-5 py-3">{footer}</div>
        )}
      </div>
    </dialog>
  );
}
