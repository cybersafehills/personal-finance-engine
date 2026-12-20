import { createContext, useEffect, type RefObject } from "react";
import { Keyboard, TextInput, type ScrollViewInstance } from "react-native";

/** Room left above the field for its label. */
const ABOVE = 40;
/** Room kept below the field, so the next field (label and box) shows too. */
export const NEXT_FIELD_ROOM = 90;

/**
 * Called by a field when it gains focus, so moving from one field to the next with the
 * keyboard already open (which sends no keyboard event) still brings the new one into view.
 */
export const RevealFocusedField = createContext<(() => void) | null>(null);

/**
 * Keeps the field being typed in visible once the keyboard has taken its space, with room for
 * the field below it: scrolls it, with its label, to the top of the page's own scroll view.
 * Does nothing while both already fit. Runs when the keyboard appears and whenever the
 * returned function is called (fields get it through RevealFocusedField).
 */
export function useFocusedFieldInView(scroll: RefObject<ScrollViewInstance | null>) {
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => revealIn(scroll.current));
    return () => shown.remove();
  }, [scroll]);
  return () => revealIn(scroll.current);
}

function revealIn(page: ScrollViewInstance | null) {
  const field = TextInput.State.currentlyFocusedInput();
  if (!page || !field) return;
  page.getNativeScrollRef()?.measureInWindow((_x, pageTop, _w, pageHeight) => {
    field.measureInWindow((_fx, fieldTop, _fw, fieldHeight) => {
      if (fieldTop - ABOVE >= pageTop && fieldTop + fieldHeight + NEXT_FIELD_ROOM <= pageTop + pageHeight) return;
      const inner = page.getInnerViewRef();
      if (inner) field.measureLayout(inner, (_lx, top) => page.scrollTo({ y: Math.max(0, top - ABOVE), animated: true }));
    });
  });
}
