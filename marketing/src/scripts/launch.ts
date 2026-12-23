// The site is static and does not know when OneLedger opens: a person flips
// the launch switch in the platform console. Until then (and whenever the
// app cannot be reached) the built HTML stands: "Get early access" and
// "Launching soon". Once the app answers {"launched": true}, every start link
// (data-start) goes to sign-up, and pre-launch bits (data-launch-hide) go away.
const APP_URL = (import.meta.env.PUBLIC_APP_URL || "https://app.oneledger.me").replace(/\/+$/, "");
const WAITLIST_ON = import.meta.env.PUBLIC_WAITLIST_ENABLED === "true";
const LABEL: Record<string, string> = { label: "Get started", account: "Create your account" };

function showLaunched() {
  document.querySelectorAll<HTMLAnchorElement>("a[data-start]").forEach((link) => {
    link.href = `${APP_URL}/signup`;
    const text = link.dataset.startText ?? LABEL[link.dataset.start ?? ""] ?? LABEL.label;
    // Keep any trailing icon (e.g. the ↗ on /download).
    const icon = link.querySelector("[aria-hidden]");
    link.textContent = icon ? `${text} ` : text;
    if (icon) link.append(icon);
  });
  document.querySelectorAll<HTMLElement>("[data-launch-hide]").forEach((el) => { el.hidden = true; });
  document.querySelectorAll<HTMLElement>("[data-launch-show]").forEach((el) => { el.hidden = false; });
}

if (WAITLIST_ON) {
  fetch(`${APP_URL}/api/launch-status`, { signal: AbortSignal.timeout(5000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((body: { launched?: unknown } | null) => { if (body?.launched === true) showLaunched(); })
    .catch(() => { /* unreachable: stay on early access */ });
}
