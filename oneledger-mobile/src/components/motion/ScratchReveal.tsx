import { useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type GestureResponderEvent } from "react-native";

import { Button } from "@/components/ds/Button";
import { Text } from "@/components/ds/Text";
import { haptic } from "@/motion/haptics";
import { gesture } from "@/motion/tokens";
import { useDrag } from "@/motion/useDrag";
import { makeStyles } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

const COLUMNS = 16;
const ROWS = 8;

/** Which cells a finger at (x, y) uncovers, for a surface of this size. */
export function scratchedCells(x: number, y: number, width: number, height: number, brush: number): number[] {
  if (width <= 0 || height <= 0) return [];
  const w = width / COLUMNS, h = height / ROWS;
  const cells: number[] = [];
  for (let row = Math.max(0, Math.floor((y - brush) / h)); row <= Math.min(ROWS - 1, Math.floor((y + brush) / h)); row++) {
    for (let col = Math.max(0, Math.floor((x - brush) / w)); col <= Math.min(COLUMNS - 1, Math.floor((x + brush) / w)); col++) {
      if (Math.hypot((col + 0.5) * w - x, (row + 0.5) * h - y) <= brush) cells.push(row * COLUMNS + col);
    }
  }
  return cells;
}

/**
 * A cover the user rubs away. For discovery and celebration only: the content
 * underneath is merely hidden from sight, so never put a secret, a balance, a
 * warning or required terms under it. A reward's eligibility belongs to the
 * server; `onReveal` only reports that the cover is gone, once.
 */
export function ScratchReveal({ children, height = 140, brush = 22, threshold = gesture.scratchReveal, revealed: initiallyRevealed = false, onReveal }: {
  children: ReactNode;
  height?: number;
  brush?: number;
  threshold?: number;
  revealed?: boolean;
  onReveal?: () => void;
}) {
  const styles = useStyles();
  const t = useMessages().insights.ds;
  const [cleared, setCleared] = useState<ReadonlySet<number>>(() => new Set());
  const [revealed, setRevealed] = useState(initiallyRevealed);
  const done = useRef(initiallyRevealed);
  const set = useRef(new Set<number>());
  const size = useRef({ width: 0, height });

  const reveal = () => {
    if (done.current) return;
    done.current = true;
    setRevealed(true);
    haptic("success");
    onReveal?.();
  };

  const scratch = (event: GestureResponderEvent) => {
    if (done.current) return;
    const { locationX, locationY } = event.nativeEvent;
    const before = set.current.size;
    for (const cell of scratchedCells(locationX, locationY, size.current.width, size.current.height, brush)) set.current.add(cell);
    if (set.current.size === before) return; // Nothing new: no re-render.
    if (set.current.size / (COLUMNS * ROWS) >= threshold) reveal();
    else setCleared(new Set(set.current));
  };
  const drag = useDrag({ claimOnStart: true, claim: () => true, onStart: scratch, onMove: (_, event) => scratch(event) });

  return (
    <View style={styles.wrapper}>
      <View style={[styles.surface, { height }]} onLayout={({ nativeEvent: { layout } }) => { size.current = { width: layout.width, height: layout.height }; }}>
        <View style={styles.content} accessibilityElementsHidden={!revealed} importantForAccessibility={revealed ? "auto" : "no-hide-descendants"}>{children}</View>
        {revealed ? null : (
          <View testID="scratch-cover" style={StyleSheet.absoluteFill} {...drag}>
            <View style={styles.grid} pointerEvents="none">
              {Array.from({ length: COLUMNS * ROWS }, (_, cell) => (
                <View key={cell} style={[styles.cell, cleared.has(cell) && styles.gone]} />
              ))}
            </View>
            <View style={styles.hint} pointerEvents="none"><Text variant="label" color="onSolid">{t.scratch}</Text></View>
          </View>
        )}
      </View>
      {revealed ? null : <Button label={t.reveal} variant="ghost" size="sm" onPress={reveal} />}
    </View>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  wrapper: { gap: space[2], alignSelf: "stretch" },
  surface: { borderRadius: radii.card, overflow: "hidden", backgroundColor: c.surface, borderWidth: 1, borderColor: c.borderSubtle },
  content: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[4] },
  grid: { flex: 1, flexDirection: "row", flexWrap: "wrap" },
  cell: { width: `${100 / COLUMNS}%`, height: `${100 / ROWS}%`, backgroundColor: c.accentSolid },
  gone: { opacity: 0 },
  hint: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
}));
