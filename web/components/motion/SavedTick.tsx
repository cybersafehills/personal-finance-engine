// A tick that draws itself, with words beside it. Show it only after the
// server has accepted the change - it reports a result, it never predicts one.
export function SavedTick({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p className={`flex items-center gap-2 text-sm font-semibold text-money-positive ${className}`}>
      <svg
        width="18"
        height="18"
        viewBox="0 0 18 18"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="saved-tick shrink-0"
      >
        <path d="M3.5 9.5 7.5 13.5 14.5 5" />
      </svg>
      {children}
    </p>
  );
}
