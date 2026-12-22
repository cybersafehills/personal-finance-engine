// The "advertise on OneLedger" enquiry form (home page and /advertise).
export {}; // a module, so its names stay its own

const FIELDS: Record<string, string> = {
  company: "Enter your company’s name.",
  contact_name: "Enter your name.",
  email: "Check your email address.",
  phone: "Check your phone number, or leave it empty.",
  website: "That website address is too long.",
  message: "Your message is too long.",
};
const FAILED = "That didn’t go through. Please try again in a moment.";

document.querySelectorAll<HTMLElement>("[data-advertise]").forEach((root) => {
  const form = root.querySelector<HTMLFormElement>("[data-advertise-form]")!;
  const done = root.querySelector<HTMLElement>("[data-advertise-done]")!;
  const error = form.querySelector<HTMLElement>("[data-advertise-error]")!;
  const submit = form.querySelector<HTMLButtonElement>("[type=submit]")!;
  const label = submit.textContent;
  form.hidden = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;
    submit.disabled = true;
    submit.textContent = "Sending…";
    let message = FAILED;
    try {
      const response = await fetch(form.dataset.endpoint!, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
        signal: AbortSignal.timeout(15000),
      });
      const reply = await response.json().catch(() => ({}));
      if (response.ok) {
        root.querySelector("[data-advertise-reference]")!.textContent = reply.reference ?? "on its way";
        form.hidden = true;
        done.hidden = false;
        done.focus();
        return;
      }
      if (response.status === 429) message = "Too many tries from this network. Please try again in an hour.";
      else if (response.status === 400) message = FIELDS[reply.field] ?? "Check your answers and try again.";
    } catch { /* offline or timed out */ }
    error.textContent = message;
    error.hidden = false;
    submit.disabled = false;
    submit.textContent = label;
  });
});
