import en from "@/i18n/messages/en";

// The journey's own words for the shared option ids (web/shared/growth-flow.ts), in English.
// Screens read the current language with useMessages().wording and .sign; an id with no
// entry shows the shared label.
export const WORDING: Record<string, string> = en.wording;

/** Short forms, painted on the signpost beside the path. */
export const SIGN: Record<string, string> = en.sign;
