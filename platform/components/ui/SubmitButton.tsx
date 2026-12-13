"use client";

import { useEffect, useRef, useState, type ButtonHTMLAttributes } from "react";
import { useFormStatus } from "react-dom";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  // A plain HTML form (GET filters) does a full page load, which
  // useFormStatus does not see. Set this so the button still shows it.
  native?: boolean;
};

// Submit button that says it was pressed: spinner and no double submit until
// the server action (or page load) finishes.
export function SubmitButton({ children, className = "", disabled, native, name, value, ...rest }: Props) {
  const { pending, data } = useFormStatus();
  const [leaving, setLeaving] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const button = ref.current;
    const form = button?.form;
    if (!native || !button || !form) return;
    const onSubmit = (event: SubmitEvent) => {
      if (!event.submitter || event.submitter === button) setLeaving(true);
    };
    // Coming back with the Back button restores the old page as it was.
    const onShow = () => setLeaving(false);
    form.addEventListener("submit", onSubmit);
    window.addEventListener("pageshow", onShow);
    return () => {
      form.removeEventListener("submit", onSubmit);
      window.removeEventListener("pageshow", onShow);
    };
  }, [native]);

  // In a form with several buttons (approve / reject) only the pressed one spins.
  const pressed = pending && (!name || data?.get(name) === String(value ?? ""));
  const busy = pressed || leaving;

  return (
    <button
      {...rest}
      ref={ref}
      type="submit"
      name={name}
      value={value}
      className={className}
      disabled={disabled || pending}
      aria-busy={busy || undefined}
    >
      {busy ? (
        <span aria-hidden className="mr-1.5 inline-block size-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent align-[-2px]" />
      ) : null}
      {children}
    </button>
  );
}
