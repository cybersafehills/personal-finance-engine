"use client";

import { useEffect, useId, useRef } from "react";
import { useSheetClose } from "../motion/useSheetClose";

/**
 * A pop-up over the page: a bottom sheet on a phone, a centred dialog above.
 * The browser's own modal dialog gives the focus trap, Escape to close, an
 * inert page behind and focus returning to what opened it. Every way out
 * (Escape, the backdrop, the buttons) ends in onClose,
 * after a short slide out.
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
  /** Pinned under the content, so the way out is always in reach. A
   * function receives `close`, which plays the exit before onClose. */
  footer?: React.ReactNode | ((close: () => void) => React.ReactNode);
  /** Escape and the backdrop do nothing while something is being saved. */
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { closing, requestClose } = useSheetClose(onClose);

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
        if (!busy) requestClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) requestClose();
      }}
      data-closing={closing || undefined}
      className="sheet-panel m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/45 sm:m-auto sm:max-w-lg"
    >
      <div className="flex max-h-[88vh] flex-col overflow-hidden rounded-t-[2rem] bg-surface text-text-primary sm:rounded-card">
        <h2 id={titleId} className="sr-only">{title}</h2>
        <div className="flex-1 overflow-y-auto px-5 pb-3 pt-6">{children}</div>
        {footer && (
          <div className="flex flex-col gap-2 border-t border-border-subtle px-5 py-3">
            {typeof footer === "function" ? footer(requestClose) : footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
