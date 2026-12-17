/* Direction B: a ledger roll fed by a press. Each answer is printed and stays on the tape,
   so the person watches their own first page being written. */
(() => {
  // Four chapters, four grounds.
  const chapter = (i) => (i < 2 ? "olive" : i < 7 ? "amber" : i < 12 ? "moss" : "olive");
  const GROUND = { olive: ["#384717", "#bed742"], amber: ["#a4520a", "#ffd9a0"], moss: ["#5b6b21", "#e4f29c"] };

  // Concentric dashes, after the brand's sign-in pattern. The wheel turns one notch per step.
  const wheel = (color, r0, n) => {
    let out = "";
    for (let ring = 0; ring < 6; ring++) {
      const r = r0 + ring * 34, count = 14 + ring * 6;
      for (let k = 0; k < count; k++) out += `<rect x="-7" y="${-r}" width="3.4" height="15" rx="1.7" transform="rotate(${(k * 360) / count + ring * n})" fill="${color}"/>`;
    }
    return out;
  };
  const world = (i) => {
    const [bg, ink] = GROUND[chapter(i)];
    return `<div class="ground" style="background:${bg}"><svg viewBox="0 0 390 844" aria-hidden="true">
      <g class="wheel" style="transform:translate(390px,150px) rotate(${i * 11}deg)" opacity=".34">${wheel(ink, 60, 7)}</g>
      <g class="wheel" style="transform:translate(0px,780px) rotate(${-i * 14}deg)" opacity=".26">${wheel(ink, 30, 11)}</g>
      <path d="M-10 ${610 - i * 26} C 70 ${560 - i * 26}, 40 ${420 - i * 14}, 16 ${330 - i * 10}" fill="none" stroke="${ink}" stroke-width="3" stroke-dasharray="1 12" stroke-linecap="round" opacity=".7"/>
    </svg></div>`;
  };

  const at = (css, h) => `${css};height:${h}px`;
  const CAST = [
    ["welcome", at("left:196px;top:512px", 210)], ["review", at("right:2px;top:596px", 150)], ["thinking", at("left:18px;top:556px", 196)],
    ["side", at("right:22px;top:598px", 150)], ["seated", at("left:24px;top:616px", 134)], ["back", at("right:46px;top:634px", 124)], ["welcome", at("left:44px;top:610px", 148)],
    ["folder", at("right:18px;top:572px", 178)], ["email", at("left:112px;top:494px", 196)], ["profile", at("right:40px;top:650px", 112)], ["guide", at("right:18px;top:556px", 136)],
    ["thinking", at("left:30px;top:588px", 170)], ["seated", at("left:110px;top:492px", 172)], ["welcome", at("right:36px;top:586px", 164)], null,
  ];

  // The answers already given, printed above the current question.
  const printed = (i, state) => {
    if (i < 3 || i > 11) return "";
    const lines = STEPS.slice(2, Math.min(i, 7)).map((s) => [s.short, state[s.id].length ? picked(s.id, state) : null]).filter(([, v]) => v);
    if (i > 9 && state.first) lines.push(["Name", [state.first]]);
    if (i > 10 && state.phone) lines.push(["Mobile", ["+250 " + state.phone]]);
    if (!lines.length) return "";
    return `<div class="printed" aria-label="Printed so far">${lines.slice(-2).map(([k, v]) => `<div><span>${k}</span><i></i><b>${esc(v[0])}${v.length > 1 ? ` +${v.length - 1}` : ""}</b></div>`).join("")}</div>`;
  };

  DIRECTIONS.roll = {
    name: "The ledger roll",
    about: "<b>Your first page prints as you go.</b> A press feeds a paper roll; answers stay printed on it, and the last steps tear it off as your profile.",
    mark: `<svg viewBox="0 0 30 30"><circle class="ring" cx="15" cy="15" r="11.5"/><g class="stamp"><circle cx="15" cy="15" r="13.5"/><path d="M9 15.5l4 4 8-9"/></g></svg>`,
    tone: () => "dark",
    above: printed,
    progress: (i) => `<div class="prog" aria-hidden="true"><i style="width:${((i + 1) / STEPS.length) * 100}%"></i></div>`,
    world(el, i) {
      if (el.dataset.i !== String(i)) { el.innerHTML = world(i); el.dataset.i = i; }
    },
    cast: (i) => (CAST[i] ? fold(...CAST[i]) : ""),
  };
})();
