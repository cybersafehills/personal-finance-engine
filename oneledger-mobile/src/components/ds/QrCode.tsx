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
 * `branded` draws the OneLedger version: rounded green dots on a pale lime ground, rounded corner
 * eyes and the app icon in the middle. It uses the highest error correction so the icon, which
 * covers about 5% of the code, never stops it scanning. Keep it dark on light: phones read nothing else.
 */
function QrCodeBase({ value, size = 220, label, branded = false }: { value: string; size?: number; label: string; branded?: boolean }) {
  const matrix = useMemo(() => qrMatrix(value, branded ? "H" : "L"), [value, branded]);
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
const BRAND = { ground: "rgb(246,250,230)", dot: "rgb(28,64,34)", eye: "rgb(17,17,17)", eyeDot: "rgb(28,64,34)", ring: "rgb(190,215,66)", tile: "rgb(255,255,255)" };
const ICON = require("../../../assets/branding/ios-app-icon-1024.png");

/** A rounded square as SVG path commands, so all the dots can be one path. */
function roundRect(x: number, y: number, w: number, r: number): string {
  return `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${w - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${-(w - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}v${-(w - 2 * r)}a${r},${r} 0 0 1 ${r},${-r}z`;
}

function BrandedQr({ matrix, size, label }: { matrix: boolean[][]; size: number; label: string }) {
  const n = matrix.length;
  const total = n + QUIET * 2;
  const cell = size / total;
  // The middle square left clear for the icon: an odd number of modules, about a fifth of the width.
  const hole = (Math.round(n * 0.22) | 1);
  const holeStart = (n - hole) / 2;
  const { dots, eyes } = useMemo(() => {
    const inEye = (x: number, y: number) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
    const inHole = (x: number, y: number) => x >= holeStart - 0.5 && x < holeStart + hole + 0.5 && y >= holeStart - 0.5 && y < holeStart + hole + 0.5;
    let d = "";
    matrix.forEach((row, y) => row.forEach((dark, x) => {
      if (!dark || inEye(x, y) || inHole(x, y)) return;
      d += roundRect((x + QUIET) * cell + cell * 0.08, (y + QUIET) * cell + cell * 0.08, cell * 0.84, cell * 0.3);
    }));
    return { dots: d, eyes: [[0, 0], [n - 7, 0], [0, n - 7]] as const };
  }, [matrix, n, cell, hole, holeStart]);
  const tile = hole * cell;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}
      style={{ width: size, height: size, alignSelf: "center", borderRadius: cell * 2.5, overflow: "hidden", backgroundColor: BRAND.ground }}>
      <Svg width={size} height={size}>
        <Path d={dots} fill={BRAND.dot} />
        {eyes.map(([ex, ey]) => {
          const x = (ex + QUIET) * cell, y = (ey + QUIET) * cell;
          return [
            <Rect key={`o${ex}${ey}`} x={x + cell / 2} y={y + cell / 2} width={cell * 6} height={cell * 6} rx={cell * 1.8} fill="none" stroke={BRAND.eye} strokeWidth={cell} />,
            <Rect key={`i${ex}${ey}`} x={x + cell * 2} y={y + cell * 2} width={cell * 3} height={cell * 3} rx={cell * 0.9} fill={BRAND.eyeDot} />,
          ];
        })}
        <Rect x={(holeStart + QUIET) * cell - cell * 0.2} y={(holeStart + QUIET) * cell - cell * 0.2} width={tile + cell * 0.4} height={tile + cell * 0.4}
          rx={tile * 0.28} fill={BRAND.tile} stroke={BRAND.ring} strokeWidth={cell * 0.5} />
      </Svg>
      <Image source={ICON} accessible={false}
        style={{ position: "absolute", left: (holeStart + QUIET) * cell + cell * 0.45, top: (holeStart + QUIET) * cell + cell * 0.45, width: tile - cell * 0.9, height: tile - cell * 0.9, borderRadius: (tile - cell * 0.9) * 0.24 }} />
    </View>
  );
}

export const QrCode = memo(QrCodeBase);
