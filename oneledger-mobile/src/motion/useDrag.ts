import { useRef } from "react";
import type { GestureResponderEvent, ViewProps } from "react-native";

export type Drag = { dx: number; dy: number; vy: number };

/**
 * Drag handling on React Native's responder props. `claim` decides, from the
 * travel so far, whether this view takes the touch; until then a surrounding
 * scroll view keeps it. `vy` is points per millisecond.
 */
export function useDrag({ claimOnStart = false, claim, onStart, onMove, onEnd, onCancel }: {
  claimOnStart?: boolean;
  claim: (dx: number, dy: number) => boolean;
  onStart?: (event: GestureResponderEvent) => void;
  onMove: (drag: Drag, event: GestureResponderEvent) => void;
  onEnd?: (drag: Drag) => void;
  onCancel?: () => void;
}): ViewProps {
  const origin = useRef({ x: 0, y: 0 });
  const last = useRef({ y: 0, t: 0, vy: 0 });

  const measure = (event: GestureResponderEvent): Drag => {
    const { pageX, pageY, timestamp } = event.nativeEvent;
    const elapsed = timestamp - last.current.t;
    if (elapsed > 0) last.current = { y: pageY, t: timestamp, vy: (pageY - last.current.y) / elapsed };
    return { dx: pageX - origin.current.x, dy: pageY - origin.current.y, vy: last.current.vy };
  };
  const remember = (event: GestureResponderEvent) => {
    const { pageX, pageY, timestamp } = event.nativeEvent;
    origin.current = { x: pageX, y: pageY };
    last.current = { y: pageY, t: timestamp, vy: 0 };
  };

  return {
    // Asked of every press, touch or mouse, before anything claims it: where the drag began.
    onStartShouldSetResponderCapture: (event) => { if (event?.nativeEvent) remember(event); return false; },
    onStartShouldSetResponder: () => claimOnStart,
    // Test renderers ask this without an event; a real touch always has one.
    onMoveShouldSetResponder: (event) => !!event?.nativeEvent && claim(event.nativeEvent.pageX - origin.current.x, event.nativeEvent.pageY - origin.current.y),
    onResponderTerminationRequest: () => false,
    onResponderGrant: (event) => onStart?.(event),
    onResponderMove: (event) => onMove(measure(event), event),
    onResponderRelease: (event) => onEnd?.(measure(event)),
    onResponderTerminate: () => onCancel?.(),
  };
}
