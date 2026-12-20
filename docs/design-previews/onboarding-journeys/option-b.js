/* Option B: the same journey as Option A (summit.js), with the brand amber carrying it.
   The way already walked turns orange, actions and choices are amber (black on amber, the app's light-theme pairing), the horizon glows, and Fold stands on the path with a shadow, on small phones too. */
(() => {
  const W = 390, H = 844, N = 15;
  // [top of sky, horizon]. Steps 1-7 are dark with light text, 8-15 light with dark text.
  const SKY = [["#0e1608", "#2a3611", .34], ["#0f1809", "#2b3811", .38], ["#111a0a", "#2d3a12", .42], ["#121c0a", "#303d12", .48], ["#141f0b", "#333f12", .54], ["#16220b", "#374212", .60], ["#18250c", "#3b4512", .68],
    ["#f8e9bd", "#f8d9a4", .62], ["#f4efc6", "#f8dcaa", .52], ["#e8f0c6", "#f7dfae", .46], ["#dcedcb", "#f7dcaa", .46], ["#d3eacf", "#f7d9a4", .52], ["#e4edbf", "#f6d49c", .60], ["#f7e3a8", "#f5c98c", .70], ["#f9d794", "#f4bd7c", .78]];
  const PY = [668, 700, 676, 710, 670, 704, 678, 712, 668, 702, 680, 708, 674, 696, 664];
  const dark = (i) => i < 7;
  const px = (i) => i * W + W / 2;
  let path = `M -60 ${PY[0] + 40} C 40 ${PY[0] + 40}, 90 ${PY[0]}, ${px(0)} ${PY[0]}`;
  for (let i = 1; i < N; i++) path += ` C ${px(i - 1) + 190} ${PY[i - 1]}, ${px(i) - 190} ${PY[i]}, ${px(i)} ${PY[i]}`;
  path += ` S ${N * W + 60} ${PY[N - 1] - 60}, ${N * W + 80} ${PY[N - 1] - 80}`;

  const INK = (i) => (dark(i) ? "#faf7ef" : "#2a3611");
  const at = (i, x, dy, inner, cls = "lm") => `<g class="${cls}" transform="translate(${i * W + x} ${PY[i] + dy})">${inner}</g>`;
  const post = (h, c) => `<path d="M0 0V${-h}" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`;
  const flag = (h, fill, c) => `${post(h, c)}<path d="M2 ${-h}l30 10-30 11z" fill="${fill}"/>`;
  const tag = (text, y, fill = "#faf7ef", ink = "#1c2408") => {
    const w = Math.round(text.length * 7.4) + 22;
    return `<rect x="${-w / 2}" y="${y - 15}" width="${w}" height="22" rx="11" fill="${fill}"/><text x="0" y="${y}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${ink}" font-family="Geist, sans-serif">${esc(text)}</text>`;
  };

  // One thing to walk up to at each step.
  const LANDMARKS = [
    () => at(0, 214, -8, `<path d="M0 0V-92a46 46 0 0 1 92 0V0" fill="none" stroke="#c2610c" stroke-width="15" stroke-linecap="round"/><path d="M14 0V-90a32 32 0 0 1 64 0V0z" fill="#ffc46b" opacity=".85"/>`),
    () => at(1, 70, -12, `${post(54, "#8a7440")}<path d="M-26 -96h52a10 10 0 0 1 10 10v20a10 10 0 0 1-10 10h-34l-14 12v-12h-4a10 10 0 0 1-10-10v-20a10 10 0 0 1 10-10z" fill="#faf7ef"/><path d="M-20 -82h40M-20 -70h26" stroke="#566b23" stroke-width="4" stroke-linecap="round"/>`),
    () => at(2, 80, -10, `<g class="sign">${post(96, "#8a7440")}<path d="M-44 -112h78l14 14-14 14h-78z" fill="#d9cfa9"/></g>`),
    () => "", // rocks are drawn from the answers
    () => at(4, 270, -10, `<path d="M-60 6q60-52 130 0z" fill="#6b7f26"/>`),
    () => at(5, 300, -12, `${post(64, "#8a7440")}<circle cx="0" cy="-74" r="15" fill="#f6c453"/><circle cx="0" cy="-74" r="27" fill="#f6c453" opacity=".22"/>`),
    () => at(6, 62, -10, `<path d="M-40 0v-44h80V0z" fill="#d9cfa9"/><path d="M-50 -44l12-24h76l12 24z" fill="#c2610c"/><path d="M-26 -68l-6 24M2 -68v24M28 -68l6 24" stroke="#faf7ef" stroke-width="7" opacity=".55"/>`),
    // a bridge: crossing into an account
    () => at(7, 196, 6, `<path d="M-86 22q86-22 172 0" fill="none" stroke="#7fb8b0" stroke-width="30" opacity=".75" stroke-linecap="round"/><path d="M-70 -14q70-46 140 0" fill="none" stroke="#8a5a26" stroke-width="10" stroke-linecap="round"/><path d="M-52 -26v24M-18 -36v24M18 -36v24M52 -26v24" stroke="#8a5a26" stroke-width="5"/>`),
    () => at(8, 310, -10, `${post(40, "#5a4a22")}<path d="M-26 -40v-26a26 22 0 0 1 52 0v26z" fill="#c2610c"/><path d="M-14 -58h28" stroke="#faf7ef" stroke-width="5" stroke-linecap="round"/><path d="M24 -66v-24h18v12h-18" fill="#bed742" stroke="#566b23" stroke-width="2"/>`),
    () => at(9, 74, -6, `<path d="M-44 0v-44a44 30 0 0 1 88 0V0z" fill="#d9cfa9" stroke="#8a7440" stroke-width="3"/>`),
    () => at(10, 68, -12, `<path d="M-20 0L0 -108L20 0M-13 -36h26M-8 -68h16" fill="none" stroke="#56601f" stroke-width="4" stroke-linejoin="round"/><circle cx="0" cy="-112" r="6" fill="#c2610c"/>`),
    () => at(11, 312, -10, `${post(72, "#8a7440")}<rect x="-30" y="-92" width="60" height="30" rx="5" fill="#384717"/>`),
    () => at(12, 82, -8, `<path d="M-42 0v-64M42 0v-64" stroke="#56601f" stroke-width="9" stroke-linecap="round"/><path d="M-42 -20h84M-42 -44h84" stroke="#56601f" stroke-width="5"/><path d="M-9 -44v-10a9 9 0 0 1 18 0v10" fill="none" stroke="#c2610c" stroke-width="4"/><rect x="-14" y="-46" width="28" height="22" rx="6" fill="#c2610c"/>`),
    () => at(13, 92, -4, `<path d="M-58 0L-6 -82L46 0z" fill="#c2610c"/><path d="M-6 -82L10 0h-34z" fill="#7d3d06"/><path d="M66 -2l18-8M66 -10l18 8" stroke="#5a4a22" stroke-width="5" stroke-linecap="round"/><path d="M75 -10c-12-10 0-22 0-30c10 12 16 20 0 30z" fill="#f6b23c"/>`),
    () => at(14, 316, -8, `<path d="M-20 0q4-18 20-18t20 18zM-13 -16q2-14 13-14t13 14zM-7 -29q1-10 7-10t7 10z" fill="#d9cfa9" stroke="#8a7440" stroke-width="2"/>`),
  ];

  const tree = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0V-34" stroke="#5a4a22" stroke-width="5" stroke-linecap="round"/><path d="M0 -92C26 -66 30 -30 0 -26C-30 -30 -26 -66 0 -92Z" fill="${c}"/></g>`;
  const hill = (base, amp, period, fill, shift = 0) => {
    let d = `M 0 ${H} L 0 ${base}`;
    for (let x = 0; x < N * W; x += period) d += ` Q ${x + period / 2} ${base - amp * (((x / period + shift) % 3) + 1) / 2}, ${x + period} ${base}`;
    return `<path d="${d} L ${N * W} ${H} Z" fill="${fill}"/>`;
  };
  let walks = 0;
  const land = () => {
    const walk = `walk-${++walks}`;
    let trees = "";
    for (let i = 0; i < N; i++) {
      trees += tree(i * W + 22, PY[i] - 30 + (i % 3) * 12, 0.45 + i * 0.038, i % 3 === 1 ? "#c2610c" : dark(i) ? "#4d5e20" : "#6b7f26");
      if (i > 2) trees += tree(i * W + 366, PY[i] - 26, 0.3 + i * 0.03, i % 3 === 2 ? "#d9771c" : dark(i) ? "#5d7126" : "#8aa32e");
    }
    return `<svg class="land" width="${N * W}" height="${H}" viewBox="0 0 ${N * W} ${H}" aria-hidden="true">
      ${hill(640, 52, 460, "rgba(107,127,38,.55)")}${hill(674, 40, 330, "rgba(77,94,32,.85)", 1)}${trees}
      <path d="${path}" fill="none" stroke="#d9cfa9" stroke-width="32" stroke-linecap="round"/>
      <path d="${path}" fill="none" stroke="#384717" stroke-width="3" stroke-dasharray="3 13" stroke-linecap="round"/>
      <clipPath id="${walk}"><rect class="walked" x="-80" y="0" width="0" height="${H}"/></clipPath>
      <path d="${path}" fill="none" stroke="#c2610c" stroke-width="13" stroke-linecap="round" clip-path="url(#${walk})"/>
      ${LANDMARKS.map((draw) => draw()).join("")}
      ${CAST.map(([pose, x, drop, h], i) => `<ellipse class="shadow" cx="${(i * W + x + (FEET[pose][0] - 0.5) * h * RATIO[pose]).toFixed(0)}" cy="${PY[i] + drop - 4}" rx="${(h * RATIO[pose] * FEET[pose][1] * 0.5).toFixed(0)}" ry="7" fill="#161b08" opacity=".26"/>`).join("")}
      ${hill(772, 24, 390, "#25300d", 2)}
    </svg>`;
  };

  const SHORT_INTENT = { personal_finances: "My money", understand_spending: "Spending", household: "Home", business: "Business", multiple_wallets: "Wallets", build_habits: "Habits" };
  const SHORT_GOAL = { spend_intentionally: "Spend well", save_more: "Save more", understand_patterns: "Patterns", organise_accounts: "In order", prepare_future: "Be ready" };
  const COIN = { mtn_momo: "#f4c430", airtel_money: "#d4402f", bank: "#7fb8b0", cash: "#bed742", other: "#d9cfa9" };

  // What the person has told us, planted where they said it.
  const marks = (state) => {
    let out = "";
    const intent = state.intent[0];
    if (intent) out += at(2, 80, -10, `<g class="sign"><path d="M-44 -112h78l14 14-14 14h-78z" fill="#d9cfa9"/><text x="-4" y="-93" text-anchor="middle" font-size="13" font-weight="700" fill="#1c2408" font-family="Geist, sans-serif">${SHORT_INTENT[intent]}</text></g>`);
    state.challenges.slice(0, 6).forEach((_, k) => { out += at(3, [58, 96, 128, 300, 334, 28][k], [-12, -8, -18, -10, -16, -20][k], `<path d="M-22 0q-4-22 14-28q22-4 26 14q8 8 2 14z" fill="#a9a27f"/><path d="M-10 -22q10-6 18 2" fill="none" stroke="#d9d3b0" stroke-width="3" stroke-linecap="round"/>`); });
    state.goals.forEach((_, k) => { out += at(4, 236 + k * 30, -28 - (k % 2) * 16, flag(46, k % 2 ? "#f4a340" : "#c2610c", "#faf7ef")); });
    state.providers.forEach((id, k) => { out += at(6, 26 + k * 22, -22 - (k % 2) * 8, `<circle r="11" fill="${COIN[id]}" stroke="#1c2408" stroke-width="2"/>`); });
    const name = state.first.trim().slice(0, 12);
    if (name) out += at(9, 74, -6, `<text y="-34" text-anchor="middle" font-size="13" font-weight="700" fill="#1c2408" font-family="Geist, sans-serif"${name.length > 8 ? ' textLength="72" lengthAdjust="spacingAndGlyphs"' : ""}>${esc(name)}</text>`);
    if (state.phone.replace(/\D/g, "").length >= 9) out += at(10, 68, -12, `<path d="M-18 -126q18-18 36 0M-28 -136q28-28 56 0" fill="none" stroke="#c2610c" stroke-width="4" stroke-linecap="round"/>`);
    out += at(11, 312, -10, `<text y="-72" text-anchor="middle" font-size="14" font-weight="700" fill="#faf7ef" font-family="Geist, sans-serif">${state.currency}</text>`);
    if (state.goals[0]) out += at(14, 226, -6, post(30, "#8a7440") + tag(`Goal: ${SHORT_GOAL[state.goals[0]].toLowerCase()}`, -36));
    // Flowers: one patch for every question answered, from sunrise onwards.
    const answered = ["intent", "challenges", "goals", "habits", "providers"].filter((k) => state[k].length).length;
    for (let i = 7; i < N; i++) for (let k = 0; k < answered + (i - 7); k++) {
      const x = i * W + 24 + ((k * 67 + i * 29) % 344), y = PY[i] + 26 + ((k * 31) % 22);
      out += `<g transform="translate(${x} ${y})"><path d="M0 8V0" stroke="#8aa32e" stroke-width="2"/><circle r="4.5" fill="${["#faf7ef", "#f4a340", "#bed742"][k % 3]}"/><circle r="1.6" fill="#7d3d06"/></g>`;
    }
    return `<svg class="marks" width="${N * W}" height="${H}" viewBox="0 0 ${N * W} ${H}" aria-hidden="true">${out}</svg>`;
  };

  // The destination: far and small at first, close at the end. It carries the person's first goal.
  const mountain = (i, state) => {
    const s = 0.22 + 0.78 * (i / (N - 1)) ** 1.25;
    const fill = dark(i) ? "#0c1206" : "#7f9440";
    return { s, x: 320 - i * 4, svg: `<path d="M-230 0L-70 -150L-38 -128L0 -186L52 -120L76 -136L230 0z" fill="${fill}" opacity="${dark(i) ? 0.55 : 0.5}"/>
      <path d="M-28 -150L0 -186L27 -152L10 -158L0 -146L-12 -160z" fill="#faf7ef" opacity="${dark(i) ? 0.55 : 0.9}"/>
      ${i > 3 ? `<path d="M0 -186v-30" stroke="${INK(i)}" stroke-width="3"/><path d="M1 -216l24 8-24 9z" fill="#c2610c"/>` : ""}` };
  };

  // One closed, uneven line, like a height line on a walking map.
  const contour = (cx, cy, r, seed) => {
    const pts = Array.from({ length: 14 }, (_, k) => {
      const t = (k / 14) * Math.PI * 2, d = r * (1 + 0.15 * Math.sin(3 * t + seed) + 0.09 * Math.cos(2 * t + seed * 2));
      return [cx + d * Math.cos(t), cy + d * Math.sin(t)];
    });
    const mid = (k) => [(pts[k % 14][0] + pts[(k + 1) % 14][0]) / 2, (pts[k % 14][1] + pts[(k + 1) % 14][1]) / 2].map((v) => v.toFixed(1));
    return `M${mid(13)}` + pts.map((p, k) => `Q${p.map((v) => v.toFixed(1))} ${mid(k)}`).join("") + "Z";
  };

  const skyExtras = (i) => {
    let out = "";
    if (dark(i)) for (let k = 0; k < 34 - i * 4; k++) out += `<circle cx="${(k * 113 + 17) % 390}" cy="${(k * 71) % 560 + 40}" r="${k % 5 ? 1 : 1.7}" fill="#faf7ef" opacity="${k % 3 ? 0.35 : 0.6}"/>`;
    // By day the sky carries faint contour lines, placed differently at every step.
    else {
      const side = i % 2 ? [W - 6, 14] : [14, W - 6];
      [[side[0], 330 + ((i * 53) % 150), 6], [side[1], 96 + ((i * 37) % 90), 4]].forEach(([cx, cy, n], c) => {
        for (let k = 0; k < n; k++) out += `<path d="${contour(cx, cy, 30 + k * 27, i * 1.7 + c * 2.3 + k * 0.12)}" fill="none" stroke="#c2610c" stroke-width="1.5" opacity=".26"/>`;
      });
    }
    return out;
  };
  const skies = () => `<div class="skies">${SKY.map(([a, b, g], i) => `<div style="background:radial-gradient(125% 36% at 74% 78%, rgba(${dark(i) ? "214,103,12" : "236,124,30"},${g}), transparent 100%), linear-gradient(${a} 0, ${a} 36%, ${b} 82%)"><svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${skyExtras(i)}</svg></div>`).join("")}</div>`;

  // pose, centre x, feet (distance below the path's middle), height
  const CAST = [["welcome", 126, 8, 232], ["guide", 268, 6, 138], ["thinking", 312, 6, 138], ["review", 214, 6, 112], ["welcome", 78, 6, 116],
    ["review", 66, 6, 116], ["guide", 278, 6, 122], ["welcome", 82, 4, 128], ["guide", 144, 6, 132], ["welcome", 298, 6, 122],
    ["thinking", 296, 6, 138], ["review", 76, 6, 118], ["seated", 270, 8, 110], ["seated", 262, 10, 122], ["welcome", 106, 6, 100]];
  const RATIO = { welcome: 266 / 402, guide: 401 / 408, thinking: 0.58, review: 228 / 396, seated: 1.02 };

  // where the feet are in each pose: centre and width, as parts of the picture's width
  const FEET = { welcome: [0.44, 0.84], guide: [0.31, 0.56], thinking: [0.54, 0.9], review: [0.51, 0.95], seated: [0.62, 0.73] };

  /* ---------- five questions, five different ways to answer ---------- */
  const icon = (d) => `<svg viewBox="0 0 48 48"><g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${d}</g></svg>`;
  const HABIT_ICON = {
    momo_messages: icon(`<rect x="13" y="5" width="22" height="38" rx="5"/><path d="M19 17h10M19 24h10M19 31h6"/>`),
    bank_app: icon(`<path d="M7 18L24 7l17 11zM12 22v13M20 22v13M28 22v13M36 22v13M7 41h34"/>`),
    notes_spreadsheet: icon(`<rect x="8" y="9" width="32" height="30" rx="3"/><path d="M8 19h32M8 29h32M21 9v30"/>`),
    other_app: icon(`<rect x="8" y="8" width="13" height="13" rx="4"/><rect x="27" y="8" width="13" height="13" rx="4"/><rect x="8" y="27" width="13" height="13" rx="4"/><circle cx="33.5" cy="33.5" r="6.5"/>`),
    manual_records: icon(`<path d="M12 7h24v34H12zM18 7v34M24 16h7M24 23h7"/>`),
    no_tracking: icon(`<circle cx="24" cy="24" r="17" stroke-dasharray="4 6"/><path d="M19 19a5 5 0 1 1 7 6q-2 1-2 4M24 34v.5"/>`),
  };
  const COIN_GLYPH = { mtn_momo: "<text x='24' y='31' text-anchor='middle'>M</text>", airtel_money: "<text x='24' y='31' text-anchor='middle'>A</text>",
    bank: `<path d="M13 21l11-8 11 8zM17 24v9M24 24v9M31 24v9M13 36h22"/>`, cash: `<rect x="10" y="15" width="28" height="18" rx="3"/><circle cx="24" cy="24" r="4.5"/>`, other: `<path d="M14 24h.5M24 24h.5M34 24h.5" stroke-width="5"/>` };
  const STONE = `<svg viewBox="0 0 34 34"><ellipse class="ring" cx="17" cy="19" rx="14" ry="11"/><path class="flag" d="M10.5 18.5l4.5 4 8-8.5"/></svg>`;
  const ROCK = `<svg viewBox="0 0 76 48"><path class="ring" d="M6 42q-6-24 20-33q30-9 40 12q10 13 3 21z"/><path class="flag" d="M27 29l8 7 15-16"/></svg>`;
  const FLAG = `<svg viewBox="0 0 34 34"><path class="pole" d="M8 31V4"/><path class="ring" d="M10 5h20l-6 7 6 7H10z"/></svg>`;
  const ZIG = [0, 40, 68, 40, 6, 34];

  const choice = (step, state, [id, text], i, mark, style = "") =>
    `<button type="button" class="choice" role="${step.type === "single" ? "radio" : "checkbox"}" aria-checked="${state[step.id].includes(id)}" data-pick="${id}" style="${style}"><span class="mark">${mark}</span><span class="text">${text}</span></button>`;
  const body = (step, state) => {
    const list = (cls, mark, style = () => "", extra = "") => `<div class="choices ${cls}">${extra}${step.options.map((o, i) => choice(step, state, o, i, mark(o, i), style(i))).join("")}</div>`;
    switch (step.id) {
      case "intent": return list("stones", () => STONE, (i) => `margin-left:${ZIG[i]}px`,
        `<svg class="way" aria-hidden="true"><polyline points="${ZIG.map((x, i) => `${x + 17},${i * 50 + 25}`).join(" ")}"/></svg>`);
      case "challenges": return list("rocks", () => ROCK);
      case "goals": return list("climb", () => FLAG, (i) => `margin-left:${i * 17}px`);
      case "habits": return list("icons", ([id]) => HABIT_ICON[id]);
      case "providers": return list("coins", ([id]) => `<svg viewBox="0 0 48 48"><circle class="ring" cx="24" cy="24" r="22"/><g class="glyph">${COIN_GLYPH[id]}</g></svg>`);
      default: return "";
    }
  };

  DIRECTIONS.ember = {
    name: "Option B",
    cls: "trail summit ember",
    sizes: true,
    about: "<b>Option B.</b> The same journey in the brand orange: the way you have walked lights up, and every action and choice is amber.",
    mark: DIRECTIONS.trail.mark,
    body,
    copy: {
      intent: { title: "Which way are you heading?" },
      challenges: { title: "What's in your way?" },
      ready: { title: "{name}, you've reached camp", sub: "Your profile so far. Automatic recording can wait until you want it." },
      plans: { title: "Choose how far to climb" },
    },
    tone: (i) => (dark(i) ? "dark" : "light"),
    progress: (i) => `<div class="track" aria-hidden="true"><i style="width:${(i / (N - 1)) * 100}%"></i><b style="left:${(i / (N - 1)) * 100}%"></b></div>`,
    world(el, i, state) {
      if (!el.firstChild) el.innerHTML = `${skies()}<div class="ground-box"><svg class="mount" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><g class="lm peak"></g></svg><div class="slide">${land()}<div class="marks-box"></div></div></div>`;
      el.querySelectorAll(".skies > div").forEach((d, k) => d.classList.toggle("on", k === i));
      el.querySelector(".slide").style.transform = `translateX(${-i * W}px)`;
      const m = mountain(i, state), peak = el.querySelector(".peak");
      peak.style.transform = `translate(${m.x}px, 668px) scale(${m.s})`;
      peak.innerHTML = m.svg;
      el.querySelector(".marks-box").innerHTML = marks(state);
      el.querySelector(".walked").style.width = `${i * W + CAST[i][1] + 80}px`;
    },
    cast(i) {
      const [pose, x, drop, h] = CAST[i];
      return fold(pose, `left:${Math.round(x - (h * RATIO[pose]) / 2)}px;top:${PY[i] + drop - h}px;height:${h}px`);
    },
  };
})();
