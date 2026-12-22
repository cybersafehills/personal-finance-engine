"use client";

// A one-time code drawn as separate boxes over ONE real text field, so typing,
// pasting, deleting, the phone's code autofill and screen readers all behave as
// they would for any input.
export function CodeInput({
  id,
  label,
  length,
  value,
  onChange,
  autoFocus = false,
}: {
  id: string;
  label: string;
  /** Digits in the code: 6 for both the sign-up and the authenticator code. */
  length: 6 | 8;
  value: string;
  onChange: (digits: string) => void;
  autoFocus?: boolean;
}) {
  const active = Math.min(value.length, length - 1);
  return (
    <div className="group relative">
      <label htmlFor={id} className="sr-only">{label}</label>
      <div
        aria-hidden
        className={`grid ${length === 8 ? "grid-cols-8 gap-1.5" : "grid-cols-6 gap-2.5"}`}
      >
        {Array.from({ length }, (_, i) => (
          <span
            key={i}
            className={`flex h-14 items-center justify-center rounded-xl border bg-surface text-xl font-semibold tabular-nums text-text-primary ${
              i === active
                ? "border-border-strong group-focus-within:border-2 group-focus-within:border-accent"
                : "border-border-strong"
            }`}
          >
            {value[i] ?? ""}
          </span>
        ))}
      </div>
      <input
        id={id}
        autoFocus={autoFocus}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, length))}
        className="absolute inset-0 h-full w-full cursor-text text-base opacity-0"
      />
    </div>
  );
}
