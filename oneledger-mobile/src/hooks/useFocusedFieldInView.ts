import { useEffect, type RefObject } from "react";
import { Keyboard, TextInput, type ScrollViewInstance } from "react-native";

/** Room left above the field for its label. */
const ABOVE = 40;

/**
 * Keeps the field being typed in visible once the keyboard (or iPhone's taller Strong Password
 * panel) has taken its space: scrolls it, with its label, to the top of the page's own scroll view.
 * Does nothing while the field already fits.
 */
export function useFocusedFieldInView(scroll: RefObject<ScrollViewInstance | null>) {
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => {
      const page = scroll.current;
      const field = TextInput.State.currentlyFocusedInput();
      if (!page || !field) return;
      page.getNativeScrollRef()?.measureInWindow((_x, pageTop, _w, pageHeight) => {
        field.measureInWindow((_fx, fieldTop, _fw, fieldHeight) => {
          if (fieldTop - ABOVE >= pageTop && fieldTop + fieldHeight <= pageTop + pageHeight) return;
          const inner = page.getInnerViewRef();
          if (inner) field.measureLayout(inner, (_lx, top) => page.scrollTo({ y: Math.max(0, top - ABOVE), animated: true }));
        });
      });
    });
    return () => shown.remove();
  }, [scroll]);
}
