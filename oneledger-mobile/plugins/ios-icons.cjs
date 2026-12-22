// The app's own icons (plugins/icons/outlines.json) as iOS assets. Controls accept only
// symbol images, so widgets and controls share custom symbols; the icon hold menu takes a
// plain 35-point template image instead.
const fs = require('node:fs/promises');
const path = require('node:path');
const OUTLINES = require('./icons/outlines.json');

const INFO = { info: { author: 'xcode', version: 1 } };
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';

// Control Center enlarges a symbol until its ink fills the button, so a small icon such as the
// expense arrow came out oversized. Specks too small to see give every icon the same extent.
const EXTENT = 'M1 1L1.05 1L1.05 1.05L1 1.05ZM22.95 22.95L23 22.95L23 23L22.95 23Z';

/** SF Symbols template. One drawing serves every weight; iOS derives the M and L scales. */
function symbolSvg(name) {
  const scale = 4; // a 24-unit icon is 96 units tall beside 70.459-unit capitals, like Apple's own
  const scaled = (OUTLINES[name] + EXTENT).replace(/-?[\d.]+/g, n => String(Math.round(n * scale * 1000) / 1000));
  const [baseline, capline] = [696, 625.541];
  const top = (baseline + capline) / 2 - 12 * scale;
  const weights = [['Ultralight', 559.711], ['Regular', 1449.84], ['Black', 2933.4]];
  const lines = [['S', 696, 625.541], ['M', 1126, 1055.54], ['L', 1556, 1485.54]].map(([size, base, cap]) =>
    `  <line id="Baseline-${size}" style="fill:none;stroke:#27AAE1;opacity:1;stroke-width:0.5;" x1="263" x2="3036" y1="${base}" y2="${base}"/>
  <line id="Capline-${size}" style="fill:none;stroke:#27AAE1;opacity:1;stroke-width:0.5;" x1="263" x2="3036" y1="${cap}" y2="${cap}"/>`);
  const margins = weights.flatMap(([weight, centre]) => [['left', centre - 12 * scale - 4], ['right', centre + 12 * scale + 4]].map(([side, x]) =>
    `  <line id="${side}-margin-${weight}-S" style="fill:none;stroke:#00AEEF;stroke-width:0.5;opacity:1.0;" x1="${x.toFixed(3)}" x2="${x.toFixed(3)}" y1="600.785" y2="720.121"/>`));
  return `${HEAD}<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="3300" height="2200">
 <g id="Notes">
  <rect height="2200" id="artboard" style="fill:white;opacity:1" width="3300" x="0" y="0"/>
  <text id="template-version" style="stroke:none;fill:black;font-family:sans-serif;font-size:13;text-anchor:end;" transform="matrix(1 0 0 1 3036 1933)">Template v.3.0</text>
 </g>
 <g id="Guides">
${lines.join('\n')}
${margins.join('\n')}
 </g>
 <g id="Symbols">
${weights.toReversed().map(([weight, centre]) => `  <g id="${weight}-S" transform="matrix(1 0 0 1 ${(centre - 12 * scale).toFixed(3)} ${top.toFixed(3)})">
   <path d="${scaled}"/>
  </g>`).join('\n')}
 </g>
</svg>
`;
}

const menuSvg = name =>
  `${HEAD}<svg xmlns="http://www.w3.org/2000/svg" width="35" height="35" viewBox="-1 -1 26 26"><path d="${OUTLINES[name]}"/></svg>\n`;

const json = value => JSON.stringify(value, null, 2) + '\n';

/** Asset names are namespaced so they cannot meet one of the app's own images. */
const symbolName = name => `ledger.${name}`;
const menuName = name => `LedgerMenu-${name}`;

async function writeSet(dir, files) {
  await fs.mkdir(dir, { recursive: true });
  for (const [file, contents] of Object.entries(files)) await fs.writeFile(path.join(dir, file), contents);
}

async function writeSymbols(catalog, names) {
  await writeSet(catalog, { 'Contents.json': json(INFO) });
  for (const name of names) {
    const file = `${symbolName(name)}.svg`;
    await writeSet(path.join(catalog, `${symbolName(name)}.symbolset`), {
      [file]: symbolSvg(name), 'Contents.json': json({ ...INFO, symbols: [{ filename: file, idiom: 'universal' }] }),
    });
  }
}

async function writeMenuImages(catalog, names) {
  for (const name of names) {
    const file = `${menuName(name)}.svg`;
    await writeSet(path.join(catalog, `${menuName(name)}.imageset`), {
      [file]: menuSvg(name),
      'Contents.json': json({ ...INFO, images: [{ filename: file, idiom: 'universal' }], properties: { 'template-rendering-intent': 'template' } }),
    });
  }
}

module.exports = { OUTLINES, symbolSvg, menuSvg, symbolName, menuName, writeSymbols, writeMenuImages };
