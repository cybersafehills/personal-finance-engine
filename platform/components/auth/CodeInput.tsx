"use client";

// Six boxes drawn over ONE real text field, so typing, pasting, code autofill
// and screen readers behave as they would for any input.
export function CodeInput({ value, onChange }: { value: string; onChange: (digits: string) => void }) {
  const active = Math.min(value.length, 5);
  return (
    <div className="group relative">
      <div aria-hidden className="grid grid-cols-6 gap-2.5">
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            className={`flex h-14 items-center justify-center rounded-xl border border-border-strong bg-surface text-xl font-semibold tabular-nums ${
              i === active ? "group-focus-within:border-2 group-focus-within:border-[#8FA53A]" : ""
            }`}
          >
            {value[i] ?? ""}
          </span>
        ))}
      </div>
      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        required
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        aria-label="6-digit code"
        className="absolute inset-0 h-full w-full cursor-text text-base opacity-0"
      />
    </div>
  );
}
