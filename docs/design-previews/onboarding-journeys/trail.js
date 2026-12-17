/* Direction A: one landscape, fifteen screens wide. Each step walks further along the same
   path, from a deep olive dawn into a bright morning. */
(() => {
  const W = 390, N = 15;
  // Where the path crosses the middle of each screen.
  const PY = [660, 700, 672, 712, 668, 704, 676, 708, 664, 700, 678, 710, 672, 690, 650];
  const px = (i) => i * W + W / 2;
  let path = `M -60 ${PY[0] + 40} C 40 ${PY[0] + 40}, 90 ${PY[0]}, ${px(0)} ${PY[0]}`;
  for (let i = 1; i < N; i++) path += ` C ${px(i - 1) + 190} ${PY[i - 1]}, ${px(i) - 190} ${PY[i]}, ${px(i)} ${PY[i]}`;
  path += ` S ${N * W + 60} ${PY[N - 1] - 60}, ${N * W + 80} ${PY[N - 1] - 80}`;

  const hill = (base, amp, period, fill, shift = 0) => {
    let d = `M 0 844 L 0 ${base}`;
    for (let x = 0; x < N * W; x += period) d += ` Q ${x + period / 2} ${base - amp * (((x / period + shift) % 3) + 1) / 2}, ${x + period} ${base}`;
    return `<path d="${d} L ${N * W} 844 Z" fill="${fill}"/>`;
  };
  // Contour rings, like a map of the way ahead.
  const rings = (cx, cy, color) => [34, 58, 84, 112, 142].map((r, k) =>
    `<ellipse cx="${cx}" cy="${cy}" rx="${r * 1.25}" ry="${r}" fill="none" stroke="${color}" stroke-width="1.3" transform="rotate(${k * 9} ${cx} ${cy})"/>`).join("");
  const tree = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0V-34" stroke="#5a4a22" stroke-width="5" stroke-linecap="round"/><path d="M0 -92C26 -66 30 -30 0 -26C-30 -30 -26 -66 0 -92Z" fill="${c}"/></g>`;

  const map = () => {
    let marks = "", trees = "", contour = "";
    for (let i = 0; i < N; i++) {
      const light = i >= 7;
      contour += rings(i * W + (i % 2 ? 40 : 350), 90 + ((i * 97) % 320), light ? "rgba(56,71,23,.11)" : "rgba(190,215,66,.13)");
      const x = i * W + 332, y = PY[i] - 6;
      marks += `<g transform="translate(${x} ${y})"><path d="M0 0V-46" stroke="${light ? "#384717" : "#faf7ef"}" stroke-width="2.5"/><path d="M1 -46L27 -38L1 -30Z" fill="${i % 4 === 3 ? "#c2610c" : "#bed742"}"/></g>`;
      trees += tree(i * W + 24, PY[i] - 30 + (i % 3) * 12, 0.55 + (i % 4) * 0.12 + i * 0.012, light ? "#6b7f26" : "#4d5e20");
      if (i % 2) trees += tree(i * W + 62, PY[i] - 14, 0.4 + i * 0.015, light ? "#8aa32e" : "#5d7126");
    }
    return `<svg width="${N * W}" height="844" viewBox="0 0 ${N * W} 844" aria-hidden="true">
      <defs><linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${N * W}" y2="0">
        <stop offset="0" stop-color="#1c2609"/><stop offset="${3 / N}" stop-color="#2b3810"/><stop offset="${(7 * W - 34) / (N * W)}" stop-color="#384717"/>
        <stop offset="${(7 * W + 22) / (N * W)}" stop-color="#e3ecb4"/><stop offset="${11 / N}" stop-color="#eef2c9"/><stop offset="1" stop-color="#f6ecc6"/></linearGradient></defs>
      <rect width="${N * W}" height="844" fill="url(#sky)"/>${contour}
      <circle cx="${7 * W + 318}" cy="128" r="30" fill="#f0b44a" opacity=".9"/>
      ${hill(628, 62, 460, "rgba(107,127,38,.45)")}
      ${hill(668, 48, 330, "rgba(77,94,32,.72)", 1)}
      ${trees}
      <path d="${path}" fill="none" stroke="#d9cfa9" stroke-width="34" stroke-linecap="round"/>
      <path d="${path}" fill="none" stroke="#384717" stroke-width="3" stroke-dasharray="3 13" stroke-linecap="round"/>
      ${marks}
      ${hill(770, 26, 390, "#25300d", 2)}
    </svg>`;
  };

  // pose, left, top, height. Fold walks, waits, looks back and arrives.
  const at = (l, t, h) => `left:${l}px;top:${t}px;height:${h}px`;
  const CAST = [
    ["door", at(64, 392, 290)], ["guide", at(218, 552, 140)], ["thinking", at(286, 566, 134)], ["side", at(20, 588, 108)], ["profile", at(300, 586, 112)],
    ["back", at(44, 590, 108)], ["welcome", at(286, 584, 112)], ["folder", at(214, 500, 190)], ["email", at(108, 450, 230)], ["side", at(302, 598, 98)],
    ["profile", at(296, 572, 122)], ["back", at(172, 578, 112)], ["seated", at(196, 540, 150)], ["welcome", at(304, 92, 92)], ["back", at(296, 616, 80)],
  ];

  DIRECTIONS.trail = {
    name: "The trail",
    about: "<b>One continuous path.</b> Every step walks further through the same landscape, from dawn to morning, and your progress is the distance covered.",
    mark: `<svg viewBox="0 0 30 30"><circle class="ring" cx="15" cy="15" r="11"/><path class="flag" d="M9.5 15.5l4 4 7.5-8.5"/></svg>`,
    tone: (i) => (i < 7 ? "dark" : "light"),
    progress: (i) => `<div class="prog" aria-hidden="true">${STEPS.map((_, k) => `<i class="${k < i ? "done" : k === i ? "now" : ""}"></i>`).join("")}</div>`,
    world(el, i) {
      if (!el.firstChild) el.innerHTML = map();
      el.firstElementChild.style.transform = `translateX(${-i * W}px)`;
    },
    cast: (i) => fold(...CAST[i]),
  };
})();
