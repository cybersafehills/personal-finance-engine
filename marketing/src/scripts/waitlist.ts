// Dialog and sign-up for the pre-launch waitlist.

document.querySelectorAll<HTMLAnchorElement>("[data-waitlist-open]").forEach((link) => {
  const dialog = document.getElementById(link.dataset.waitlistOpen!) as HTMLDialogElement | null;
  if (!dialog?.showModal) return;
  link.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    dialog.showModal();
  });
  dialog.querySelector("[data-waitlist-close]")?.addEventListener("click", () => dialog.close());
  // A click on the backdrop lands on the dialog element itself.
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
});

// The link tag (?src= or ?utm_source=) records which post brought someone.
const query = new URLSearchParams(location.search);
const campaign = query.get("src") ?? query.get("utm_source") ?? "";

const MESSAGES: Record<number, string> = {
  400: "Check your email address and answer all three questions.",
  429: "Too many tries from this network. Please try again in an hour.",
};
const FAILED = "That didn’t go through. Please try again in a moment.";

document.querySelectorAll<HTMLElement>("[data-waitlist]").forEach((root) => {
  const form = root.querySelector<HTMLFormElement>("[data-waitlist-form]")!;
  const done = root.querySelector<HTMLElement>("[data-waitlist-done]")!;
  const error = form.querySelector<HTMLElement>("[data-waitlist-error]")!;
  const submit = form.querySelector<HTMLButtonElement>("[type=submit]")!;
  form.hidden = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;
    submit.disabled = true;
    submit.textContent = "Adding you…";
    let message = FAILED;
    try {
      const response = await fetch(form.dataset.endpoint!, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), campaign }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.ok) {
        form.hidden = true;
        done.hidden = false;
        done.focus();
        return;
      }
      message = MESSAGES[response.status] ?? FAILED;
    } catch { /* offline or timed out */ }
    error.textContent = message;
    error.hidden = false;
    submit.disabled = false;
    submit.textContent = "Request early access";
  });
  root.querySelector<HTMLButtonElement>("[data-waitlist-copy]")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    try {
      await navigator.clipboard.writeText(button.dataset.waitlistCopy!);
      button.textContent = "Link copied";
    } catch {
      button.textContent = button.dataset.waitlistCopy!;
    }
  });
});
