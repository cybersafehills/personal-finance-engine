import { inject, track } from "@vercel/analytics";

// Explicit release switch: no analytics network traffic unless enabled.
const enabled = import.meta.env.PUBLIC_CONVERSION_ANALYTICS_ENABLED === "true";
if (enabled && navigator.doNotTrack !== "1") {
  inject({ beforeSend: event => {
    const url = new URL(event.url);
    const routes = new Set(["/", "/features", "/pricing", "/download", "/how-it-works", "/use-cases", "/use-cases/personal", "/use-cases/shared", "/use-cases/business", "/about", "/help", "/your-data", "/compatibility", "/product-tour", "/waitlist"]);
    if (!routes.has(url.pathname.replace(/\/$/, "") || "/")) return null;
    url.search = ""; url.hash = "";
    return { ...event, url: url.toString() };
  }});
  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : null;
    const control = target?.closest<HTMLAnchorElement | HTMLButtonElement>("a,button");
    if (!control || (control instanceof HTMLButtonElement && control.disabled)) return;
    const area = control.closest("footer") ? "footer" : control.closest("header") ? "header" : "content";
    const href = control instanceof HTMLAnchorElement ? new URL(control.href) : null;
    const store = control.dataset.store;
    try {
      if (store === "ios" || store === "android") track("store_download_clicked", { store, area });
      else if (href?.pathname === "/signup" && href.origin === new URL(import.meta.env.PUBLIC_APP_URL || "https://app.oneledger.me").origin) track("signup_started", { area });
      else if (control.matches("[data-tour-next],[data-tour-step]")) track("product_tour_interacted", { area });
    } catch { /* Measurement must never block navigation. */ }
  });
}
