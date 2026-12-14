/* Shared screen body, phone player and storyboard. Each direction (trail.js, roll.js,
   garden.js) adds its own world, placement of Fold and choice marks. */
const DIRECTIONS = {};
const EMPTY = () => ({ intent: [], challenges: [], goals: [], habits: [], providers: [], first: "", last: "", email: "", country: "Rwanda", language: "English", phone: "", currency: "RWF", zone: "Kigali", interval: "monthly", plan: "vip", demo: false });
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = (n) => "RWF " + n.toLocaleString("en-US");
const label = (step, id) => (step.options.find((o) => o[0] === id) || [id, id])[1];
const picked = (stepId, state) => { const step = STEPS.find((s) => s.id === stepId); return state[stepId].map((v) => label(step, v)); };
const fold = (pose, css) => `<img class="fold" src="assets/${pose}.webp" alt="" style="${css}">`;

function field(key, name, state, placeholder, type = "text") {
  return `<label class="field"><span>${name}</span><input data-field="${key}" type="${type}" value="${esc(state[key])}" placeholder="${placeholder}" autocomplete="off"></label>`;
}
function pills(key, values, state, name) {
  return `<div class="pick"><span class="pick-name">${name}</span><div class="words" role="radiogroup" aria-label="${name}">${values.map((v) => `<button type="button" role="radio" aria-checked="${state[key] === v}" data-set="${key}" data-value="${v}">${v}</button>`).join("")}</div></div>`;
}

function body(step, state, dir) {
  switch (step.type) {
    case "single":
    case "multi": {
      const role = step.type === "single" ? "radio" : "checkbox";
      return `<div class="choices n${step.options.length}">${step.options.map(([id, text], i) =>
        `<button type="button" class="choice" role="${role}" aria-checked="${state[step.id].includes(id)}" data-pick="${id}" style="--i:${i}"><span class="mark">${DIRECTIONS[dir].mark}</span><span class="text">${text}</span></button>`).join("")}</div>`;
    }
    case "demo":
      return `<div class="demo ${state.demo ? "read" : ""}">
        <button type="button" class="sms" data-demo aria-label="Read the example MoMo message"><b>MoMo message (example)</b>TxId 4471. Your payment of 12,500 RWF to Simba Supermarket has been completed.</button>
        <div class="record" aria-live="polite">${state.demo ? `<div class="line"><span>Simba Supermarket<small>Groceries, today 18:04</small></span><strong>−12,500</strong></div>
          <div class="meter"><i style="width:62%"></i></div><p>Groceries: RWF 62,000 of 100,000 this month</p>` : `<p class="wait">Waiting for your tap</p>`}</div></div>`;
    case "account":
      return `<div class="fields">${field("email", "Email", state, "you@example.com", "email")}<label class="field"><span>Password</span><input type="password" value="${state.email ? "password" : ""}" placeholder="At least 8 characters" autocomplete="off"></label><p class="fine">By creating an account you agree to the Terms and Privacy Policy.</p></div>`;
    case "verify":
      return `<div class="fields"><p class="sent">Sent to <b>${esc(state.email || "you@example.com")}</b></p><div class="code" aria-label="Six-digit code (example)">${[..."482913"].map((d) => `<span>${d}</span>`).join("")}</div><button type="button" class="textlink">Send a new code</button></div>`;
    case "name":
      return `<div class="fields">${field("first", "First name", state, "Aline")}${field("last", "Last name (optional)", state, "Uwase")}
        ${pills("country", ["Rwanda", "Kenya", "Uganda", "Other"], state, "Country")}${pills("language", ["English", "Français"], state, "Language")}</div>`;
    case "phone": {
      const d = state.phone.replace(/\D/g, "");
      const net = /^7[89]/.test(d) ? "This looks like an MTN number." : /^7[23]/.test(d) ? "This looks like an Airtel number." : "Rwandan numbers start with 72, 73, 78 or 79.";
      return `<div class="fields"><label class="field tel"><span>Mobile number</span><div><em>+250</em><input data-field="phone" type="tel" value="${esc(state.phone)}" placeholder="7xx xxx xxx" autocomplete="off"></div></label><p class="fine net">${net}</p><p class="fine">Used on your profile. OneLedger does not read your messages at this step.</p></div>`;
    }
    case "prefs":
      return `<div class="fields">${pills("currency", ["RWF", "USD", "KES", "UGX"], state, "Currency")}${pills("zone", ["Kigali", "Nairobi", "London"], state, "Time zone")}
        <div class="sample"><span>Your money will look like this</span><strong>${state.currency} 482,350</strong></div></div>`;
    case "lock":
      return `<div class="lockart"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2 9" stroke-linecap="round"/><path d="M38 56V44a22 22 0 0 1 44 0v12" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><rect x="30" y="54" width="60" height="44" rx="14" fill="currentColor"/><circle cx="60" cy="73" r="7" class="hole"/><path d="M60 76v10" class="hole-line" stroke-width="6" stroke-linecap="round"/></svg></div>`;
    case "ready": {
      const rows = [["Name", [state.first, state.last].filter(Boolean).join(" ")], ["Mobile", state.phone ? "+250 " + state.phone : ""], ["Money reads in", `${state.currency}, ${state.zone} time`],
        ["Here to", picked("intent", state)[0]], ["First goal", picked("goals", state)[0]], ["Money lives in", picked("providers", state).join(", ")]];
      return `<dl class="summary">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd class="${v ? "" : "later"}">${esc(v || "Add later")}</dd></div>`).join("")}</dl>`;
    }
    case "plans": {
      const iv = state.interval;
      const plans = [["personal", "Personal", "5 wallets, budgets and savings goals"], ["vip", "VIP", "Unlimited, forecasting and a shared Space"], ["business", "Business", "A separate business workspace and team roles"]];
      const unit = { weekly: "week", monthly: "month", yearly: "year" }[iv];
      return `<div class="plans">${pills("interval", ["weekly", "monthly", "yearly"], state, "Billing")}
        <div role="radiogroup" aria-label="Plan">${plans.map(([id, name, what]) => `<button type="button" role="radio" class="plan" aria-checked="${state.plan === id}" data-set="plan" data-value="${id}" ${PRICES[id][iv] ? "" : "disabled"}>
          <span class="mark">${DIRECTIONS[dir].mark}</span><span class="text"><b>${name}</b><small>${what}</small></span><span class="price">${PRICES[id][iv] ? `${fmt(PRICES[id][iv])}<small>a ${unit}</small>` : `<small>Monthly or yearly</small>`}</span></button>`).join("")}</div>
        <p class="fine">${state.plan === "business" ? "Business has no free trial." : "After 7 days you pay the price shown. Cancel before then and you pay nothing."}</p></div>`;
    }
    default:
      return "";
  }
}

function ctaFor(step, state) {
  if (step.type === "plans") return state.plan === "business" ? "Choose Business" : step.cta;
  if (step.type === "multi") return state[step.id].length ? "Continue" : "Skip this";
  return step.cta || "Continue";
}
const blocked = (step, state) => (step.type === "single" && !state[step.id].length) || (step.type === "name" && !state.first.trim()) || (step.type === "plans" && !PRICES[state.plan][state.interval]);

/* Everything above the world: header, title, body and the footer button. */
function screenHTML(dirKey, i, state) {
  const dir = DIRECTIONS[dirKey], step = { ...STEPS[i], ...dir.copy?.[STEPS[i].id] };
  const title = step.title.replace("{name}", esc(state.first || "Friend"));
  const inner = `${dir.above ? dir.above(i, state) : ""}<h2 tabindex="-1">${title}</h2><p class="sub">${step.sub}</p>${dir.body?.(step, state) || body(step, state, dirKey)}`;
  return `<div class="ui s-${step.type}">
    <div class="status"><span>9:41</span><span class="batt"></span></div>
    <header><button type="button" class="back" data-back ${i ? "" : "hidden"} aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      ${dir.progress(i)}<span class="count">${i + 1} of ${STEPS.length}</span></header>
    <main><div class="sheet">${inner}</div></main>
    <footer><button type="button" class="go" data-next ${blocked(step, state) ? "disabled" : ""}>${ctaFor(step, state)}</button>
      ${step.skip ? `<button type="button" class="skip" data-next>${step.skip}</button>` : step.type === "welcome" ? `<button type="button" class="skip">I already have an account</button>` : ""}</footer></div>`;
}

function buildPhone(dirKey, i, state) {
  const dir = DIRECTIONS[dirKey];
  const el = document.createElement("div");
  el.className = `phone ${dir.cls || dirKey}`;
  if (dir.sizes && app.small) el.classList.add("small");
  el.innerHTML = `<div class="world"></div><div class="cast"></div><div class="layer"></div>`;
  paint(el, dirKey, i, state);
  return el;
}

/* Repaints a phone in place. The world and Fold persist so they can travel between steps. */
function paint(el, dirKey, i, state) {
  const dir = DIRECTIONS[dirKey];
  // A change of tone needs a longer beat, so the sky has turned before the text shows.
  el.classList.toggle("flip", !!el.dataset.tone && el.dataset.tone !== dir.tone(i));
  el.dataset.tone = dir.tone(i);
  el.dataset.step = STEPS[i].id;
  dir.world(el.querySelector(".world"), i, state);
  const cast = el.querySelector(".cast"), next = dir.cast(i, state);
  if (cast.dataset.html !== next) { cast.innerHTML = next; cast.dataset.html = next; }
  el.querySelector(".layer").innerHTML = screenHTML(dirKey, i, state);
}

/* ---------- player ---------- */
const app = { dir: "ember", step: 0, view: "play", small: false, state: EMPTY() };
let live;

function render(moved) {
  const stage = document.getElementById("stage");
  document.querySelectorAll("[data-dir]").forEach((b) => b.setAttribute("aria-selected", b.dataset.dir === app.dir));
  document.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === app.view));
  const sizes = document.getElementById("sizes");
  sizes.hidden = !DIRECTIONS[app.dir].sizes;
  sizes.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", (b.dataset.size === "small") === app.small));
  stage.classList.toggle("small", app.small && !!DIRECTIONS[app.dir].sizes);
  document.getElementById("about").innerHTML = DIRECTIONS[app.dir].about;
  if (app.view === "all") {
    live = null;
    stage.className = "board" + (app.small && DIRECTIONS[app.dir].sizes ? " small" : "");
    stage.innerHTML = "";
    STEPS.forEach((s, i) => {
      const cell = document.createElement("figure");
      const holder = document.createElement("div");
      holder.className = "thumb";
      const phone = buildPhone(app.dir, i, structuredClone(SAMPLE));
      phone.classList.add("still");
      phone.inert = true;
      holder.append(phone);
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = `${i + 1}. ${(DIRECTIONS[app.dir].copy?.[s.id]?.title || s.title).replace("{name}", "Aline")}`;
      open.onclick = () => { app.view = "play"; app.step = i; app.state = structuredClone(SAMPLE); render(); };
      holder.onclick = open.onclick;
      cell.append(holder, open);
      stage.append(cell);
    });
  } else {
    stage.className = "play";
    if (live && live.classList.contains("small") !== (app.small && !!DIRECTIONS[app.dir].sizes)) live = null;
    if (!live || live.dataset.dir !== app.dir || !live.isConnected) {
      stage.innerHTML = "";
      live = buildPhone(app.dir, app.step, app.state);
      live.dataset.dir = app.dir;
      stage.append(live);
    } else {
      paint(live, app.dir, app.step, app.state);
    }
    live.classList.toggle("moved", !!moved);
    if (moved) live.querySelector("h2").focus({ preventScroll: true });
  }
  try { history.replaceState(null, "", `#${app.dir}-${app.view === "all" ? "all" : app.step + 1}`); } catch { /* the frame may refuse; the view still works */ }
  fit();
}

function fit() {
  if (app.view !== "play" || !live) return;
  const room = window.innerHeight - document.querySelector(".top").offsetHeight - 40;
  const s = Math.min(1, Math.max(0.55, room / live.offsetHeight), (window.innerWidth - 24) / live.offsetWidth);
  document.getElementById("stage").style.setProperty("--fit", s);
}

function move(delta) {
  const next = app.step + delta;
  if (next >= STEPS.length) { app.step = 0; app.state = EMPTY(); live = null; return render(); }
  app.step = Math.max(0, next);
  render(true);
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.dir) { app.dir = t.dataset.dir; live = null; return render(); }
  if (t.dataset.view) { app.view = t.dataset.view; live = null; return render(); }
  if (t.dataset.size) { app.small = t.dataset.size === "small"; live = null; return render(); }
  if (t.id === "restart") { app.step = 0; app.view = "play"; app.state = EMPTY(); live = null; return render(); }
  if (!live || !live.contains(t)) return;
  const step = STEPS[app.step];
  if (t.hasAttribute("data-next")) return move(1);
  if (t.hasAttribute("data-back")) return move(-1);
  const keep = () => {
    const sel = t.dataset.pick ? `[data-pick="${t.dataset.pick}"]` : t.dataset.set ? `[data-set="${t.dataset.set}"][data-value="${t.dataset.value}"]` : null;
    render();
    if (sel) live.querySelector(sel)?.focus({ preventScroll: true });
  };
  if (t.dataset.pick) {
    const list = app.state[step.id];
    app.state[step.id] = step.type === "single" ? [t.dataset.pick] : list.includes(t.dataset.pick) ? list.filter((v) => v !== t.dataset.pick) : [...list, t.dataset.pick];
    live.dataset.just = t.dataset.pick;
    return keep();
  }
  if (t.dataset.set) {
    app.state[t.dataset.set] = t.dataset.value;
    // Business is not sold weekly, so the choice moves to VIP rather than leaving a dead button.
    if (step.type === "plans" && !PRICES[app.state.plan][app.state.interval]) app.state.plan = "vip";
    return keep();
  }
  if (t.hasAttribute("data-demo")) { app.state.demo = true; return keep(); }
});
document.addEventListener("input", (e) => {
  const key = e.target.dataset.field;
  if (!key || !live) return;
  app.state[key] = e.target.value;
  const step = STEPS[app.step];
  live.querySelector(".go").disabled = blocked(step, app.state);
  if (key === "phone") live.querySelector(".net").textContent = new DOMParser().parseFromString(body(step, app.state, app.dir), "text/html").querySelector(".net").textContent;
});
window.addEventListener("resize", fit);

function start() {
  const [dir, step] = location.hash.slice(1).split("-");
  if (DIRECTIONS[dir]) app.dir = dir;
  if (step === "all") app.view = "all";
  else if (+step >= 1 && +step <= STEPS.length) { app.step = +step - 1; if (app.step) app.state = structuredClone(SAMPLE); }
  render();
}
