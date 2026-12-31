import { Platform } from "react-native";

/**
 * How a full screen makes room for the keyboard. Android needs it too: the app draws edge to edge,
 * so the window no longer shrinks by itself and the keyboard would cover the fields and buttons.
 */
export const keyboardBehavior = Platform.OS === "web" ? undefined : "padding";
