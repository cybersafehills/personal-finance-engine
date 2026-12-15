/* Direction C: one plot of ground that grows. Every step plants something, and the sky
   moves from early morning to golden evening. */
(() => {
  // Sky top and bottom for each step.
  const SKY = ["#f4d9a6,#eef2c4", "#f2dfa9,#e6f0bd", "#e9e9b0,#dcebb6", "#dfedb4,#d3e8b4", "#d5ebb8,#cbe5b8", "#cdeabf,#c4e4bd", "#c8e9c6,#c3e3bd",
    "#c9e8cc,#d2e8b8", "#d6eac6,#e2ecb4", "#e3ebbb,#eeebae", "#efe9ae,#f5e4a4", "#f7e3a2,#f8d99b", "#f9d99a,#f7cd93", "#f8cf95,#f3c592", "#f6c896,#efd9a0"];
  // Fifteen planting spots, filled from the middle outwards: x, base y.
  const SPOTS = [[196, 700], [112, 684], [284, 690], [48, 706], [344, 708], [150, 718], [244, 716], [80, 660], [314, 660], [20, 672], [372, 672], [176, 668], [222, 660], [128, 642], [264, 640]];

  const leaf = (x, y, r, flip, c) => `<path d="M${x} ${y}q${flip * r} ${-r * 0.9} ${flip * r * 1.9} ${-r * 0.35}q${-flip * r * 0.7} ${r * 1.1} ${-flip * r * 1.9} ${r * 0.35}z" fill="${c}"/>`;
  const plant = (k, x, y, size) => {
    const kind = k % 4, h = 34 + size * 5 + (k % 3) * 8;
    let top = "";
    if (kind === 0) top = `${leaf(x, y - h * 0.5, 14, 1, "#6b8522")}${leaf(x, y - h * 0.72, 12, -1, "#8aa82c")}${leaf(x, y - h, 9, 1, "#bed742")}`;
    if (kind === 1) top = `${leaf(x, y - h * 0.45, 12, -1, "#6b8522")}<g transform="translate(${x} ${y - h})">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-8" rx="5.5" ry="8" fill="#fbf6e4" transform="rotate(${a})"/>`).join("")}<circle r="5.5" fill="#c2610c"/></g>`;
    if (kind === 2) top = `<path d="M${x} ${y - h - 20}c22 16 24 46 0 50c-24-4-22-34 0-50z" fill="#566b23"/><path d="M${x} ${y - h + 26}v-30" stroke="#bed742" stroke-width="2"/>`;
    if (kind === 3) top = `${leaf(x, y - h * 0.6, 13, 1, "#8aa82c")}${leaf(x, y - h * 0.85, 13, -1, "#566b23")}<circle cx="${x}" cy="${y - h - 3}" r="7" fill="#e0972c"/>`;
    return `<path d="M${x} ${y}q${k % 2 ? 6 : -6} ${-h / 2} 0 ${-h}" fill="none" stroke="#4d5e20" stroke-width="3.5" stroke-linecap="round"/>${top}`;
  };
  const scene = (i) => {
    // The sun crosses the horizon, behind the hills and below all the text.
    const sunX = 36 + i * 23, sunY = 616 - Math.sin((i / 14) * Math.PI) * 34;
    const rays = [...Array(24)].map((_, k) => `<rect x="-1.5" y="-56" width="3" height="${k % 2 ? 8 : 14}" rx="1.5" transform="rotate(${k * 15})"/>`).join("");
    return `<svg viewBox="0 0 390 844" aria-hidden="true">
      <g class="sun" style="transform:translate(${sunX}px,${sunY}px)"><g class="rays" fill="#e0972c" opacity=".35">${rays}</g><circle r="30" fill="#f6c453" opacity=".8"/></g>
      <path d="M0 640C70 590 150 596 214 626S340 596 390 604V844H0Z" fill="#b9d06a"/>
      <path d="M0 668C90 634 180 652 250 668S350 648 390 652V844H0Z" fill="#8fab3a"/>
      <path d="M0 704C100 684 220 690 390 700V844H0Z" fill="#465719"/>
      <path d="M0 730C120 718 260 722 390 728V844H0Z" fill="#2f3b10"/>
    </svg>`;
  };
  const plants = (i, grown) => `<svg viewBox="0 0 390 844" aria-hidden="true">${SPOTS.slice(0, i + 1)
    .map(([x, y], k) => [k, x, y]).sort((a, b) => a[2] - b[2])
    .map(([k, x, y]) => `<g class="${k === i && !grown ? "sprout" : ""}" style="transform-origin:${x}px ${y}px">${plant(k, x, y, Math.min(i - k, 7))}</g>`).join("")}</svg>`;

  const at = (l, t, h) => `left:${l}px;top:${t}px;height:${h}px`;
  const CAST = [
    null, ["guide", at(230, 556, 140)], ["thinking", at(292, 548, 160)], ["review", at(6, 576, 134)], ["back", at(298, 584, 120)],
    ["seated", at(6, 590, 120)], ["side", at(304, 584, 124)], ["folder", at(232, 508, 200)], ["email", at(116, 470, 220)], ["welcome", at(304, 596, 116)],
    ["profile", at(316, 578, 130)], ["welcome", at(10, 566, 144)], ["seated", at(196, 544, 164)], ["welcome", at(312, 90, 90)], ["back", at(312, 604, 100)],
  ];

  DIRECTIONS.garden = {
    name: "The garden",
    about: "<b>Every step plants something.</b> One plot grows from a single sprout to a full garden while the day moves across the sky.",
    mark: `<svg viewBox="0 0 30 30"><ellipse class="seed" cx="15" cy="23" rx="7.5" ry="4.5"/><g class="shoot"><path class="stem" d="M15 22V10"/><path d="M15 13q-1-8-10-8q1 8 10 8zM15 11q1-8 11-8q-2 9-11 8z"/></g></svg>`,
    tone: () => "light",
    progress: (i) => `<div class="prog" aria-hidden="true">${STEPS.map((_, k) => `<i class="${k <= i ? "done" : ""}"></i>`).join("")}</div>`,
    world(el, i) {
      const [a, b] = SKY[i].split(",");
      if (!el.firstChild) el.innerHTML = `<div class="skyfill"></div><div class="land"></div><div class="beds"></div>`;
      el.querySelector(".skyfill").style.background = `linear-gradient(${a}, ${b} 74%)`;
      if (i === 0) el.querySelector(".land").innerHTML = `<img class="scene" src="assets/garden.jpg" alt="">${scene(i)}`;
      else if (el.dataset.i !== String(i)) el.querySelector(".land").innerHTML = scene(i);
      if (el.dataset.i !== String(i)) { el.querySelector(".beds").innerHTML = plants(i, el.closest(".still") !== null); el.dataset.i = i; }
    },
    cast: (i) => (CAST[i] ? fold(...CAST[i]) : ""),
  };
})();
