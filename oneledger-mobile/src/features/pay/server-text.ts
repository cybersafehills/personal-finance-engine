import { getMessages } from "@/i18n/messages";

/** A fixed sentence from the server in the current language; anything unknown stays as it is. */
export function serverText(text: string): string {
  return getMessages().pay.server(text);
}
