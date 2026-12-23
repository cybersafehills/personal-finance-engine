"use client";

// A one-time code drawn as separate boxes over ONE real text field, so typing,
// pasting, deleting, the phone's code autofill and screen readers all behave as
// they would for any input.
export function CodeInput({
  id,
  label,
  length,
  maxLength = length,
  value,
  onChange,
  autoFocus = false,
}: {
  id: string;
  label: string;
  /** Boxes drawn: 6 for both the sign-up and the authenticator code. */
  length: number;
  /** The longest code accepted; more boxes appear only once a longer one is typed. */
  maxLength?: number;
  value: string;
  onChange: (digits: string) => void;
  autoFocus?: boolean;
}) {
  const boxes = Math.max(length, value.length);
  const active = Math.min(value.length, boxes - 1);
  return (
    <div className="group relative">
      <label htmlFor={id} className="sr-only">{label}</label>
      <div
        aria-hidden
        className={`grid ${boxes > 6 ? "gap-1.5" : "gap-2.5"}`}
        style={{ gridTemplateColumns: `repeat(${boxes}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: boxes }, (_, i) => (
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
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, maxLength))}
        className="absolute inset-0 h-full w-full cursor-text text-base opacity-0"
      />
    </div>
  );
}
