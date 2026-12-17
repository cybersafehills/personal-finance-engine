// Android's back button walks back one step, like the arrow. The listener is added once,
// while the screen is in front, and reads the latest step from the ref.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { BackHandler } from "react-native";

export function useHardwareBack(back: (() => void) | undefined) {
  const latest = useRef(back);
  useEffect(() => { latest.current = back; });
  useFocusEffect(
    useCallback(() => {
      const listener = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!latest.current) return false;
        latest.current();
        return true;
      });
      return () => listener.remove();
    }, [latest]),
  );
}
