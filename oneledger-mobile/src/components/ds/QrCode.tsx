import { memo, useMemo } from "react";
import { Image, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { qrMatrix } from "@/lib/qr";

const QUIET = 4; // modules of white border a scanner needs

/**
 * A QR code drawn from squares. Always dark-on-white (not themed) so every
 * scanner reads it. Exposed to screen readers as an image with `label`; the
 * same information must also be available as text next to it.
 *
 * `branded` draws the OneLedger version: dark green modules on a pale lime ground and the app
 * icon in the middle. Phone cameras reading a screen see a blurred image, so the design stays close
 * to a plain code: full square modules (barely rounded), square-ish corner eyes, error correction Q
 * (a smaller code than H) and an icon covering under 5% of it. Tested against Apple's Vision reader
 * at small, blurred sizes: it reads as well as a plain black-and-white code.
 */
function QrCodeBase({ value, size = 220, label, branded = false }: { value: string; size?: number; label: string; branded?: boolean }) {
  const matrix = useMemo(() => qrMatrix(value, branded ? "Q" : "L"), [value, branded]);
  if (branded) return <BrandedQr matrix={matrix} size={size} label={label} />;
  const total = matrix.length + QUIET * 2;
  const cell = size / total;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ width: size, height: size, backgroundColor: "#ffffff", alignSelf: "center" }}
    >
      {matrix.map((row, y) => (
        <View key={y} style={{ flexDirection: "row", position: "absolute", top: (y + QUIET) * cell, left: QUIET * cell }}>
          {row.map((dark, x) => (
            <View key={x} style={{ width: cell, height: cell, backgroundColor: dark ? "#000000" : "#ffffff" }} />
          ))}
        </View>
      ))}
    </View>
  );
}

// Fixed brand colours, the same in light and dark mode so scanners always see dark on light.
const BRAND = { ground: "rgb(246,250,230)", ink: "rgb(16,40,22)", ring: "rgb(190,215,66)", tile: "rgb(255,255,255)" };
const ICON = require("../../../assets/branding/ios-app-icon-1024.png");

/** A rounded square as SVG path commands, so all the modules can be one path. */
function roundRect(x: number, y: number, w: number, r: number): string {
  return `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${w - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${-(w - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}v${-(w - 2 * r)}a${r},${r} 0 0 1 ${r},${-r}z`;
}

function BrandedQr({ matrix, size, label }: { matrix: boolean[][]; size: number; label: string }) {
  const n = matrix.length;
  const cell = size / (n + QUIET * 2);
  // The middle square left clear for the icon: an odd number of modules, under a fifth of the width.
  const hole = Math.round(n * 0.18) | 1;
  const holeStart = (n - hole) / 2;
  const { modules, eyes } = useMemo(() => {
    const inEye = (x: number, y: number) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
    const inHole = (x: number, y: number) => x >= holeStart && x < holeStart + hole && y >= holeStart && y < holeStart + hole;
    let d = "";
    matrix.forEach((row, y) => row.forEach((dark, x) => {
      // Full-size modules touch their neighbours, as in a plain code; the slight rounding only shows at the edges.
      if (dark && !inEye(x, y) && !inHole(x, y)) d += roundRect((x + QUIET) * cell, (y + QUIET) * cell, cell, cell * 0.18);
    }));
    let e = "";
    for (const [ex, ey] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      const x = (ex + QUIET) * cell, y = (ey + QUIET) * cell;
      e += roundRect(x, y, cell * 7, cell * 0.9) + roundRect(x + cell * 2, y + cell * 2, cell * 3, cell * 0.36);
    }
    return { modules: d, eyes: e };
  }, [matrix, n, cell, hole, holeStart]);
  const tile = hole * cell, at = (holeStart + QUIET) * cell;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}
      style={{ width: size, height: size, alignSelf: "center", borderRadius: cell * 2, overflow: "hidden", backgroundColor: BRAND.ground }}>
      <Svg width={size} height={size}>
        <Path d={modules} fill={BRAND.ink} />
        <Path d={eyes} fill={BRAND.ink} />
        {/* Each eye's light ring, drawn over the solid square. */}
        {[[0, 0], [n - 7, 0], [0, n - 7]].map(([ex, ey]) => (
          <Rect key={`${ex}-${ey}`} x={(ex + QUIET + 1.5) * cell} y={(ey + QUIET + 1.5) * cell} width={cell * 4} height={cell * 4} rx={cell * 0.45} fill="none" stroke={BRAND.ground} strokeWidth={cell} />
        ))}
        <Rect x={at} y={at} width={tile} height={tile} rx={tile * 0.24} fill={BRAND.tile} stroke={BRAND.ring} strokeWidth={Math.max(2, cell * 0.4)} />
      </Svg>
      <Image source={ICON} accessible={false}
        style={{ position: "absolute", left: at + cell * 0.45, top: at + cell * 0.45, width: tile - cell * 0.9, height: tile - cell * 0.9, borderRadius: (tile - cell * 0.9) * 0.22 }} />
    </View>
  );
}

export const QrCode = memo(QrCodeBase);
