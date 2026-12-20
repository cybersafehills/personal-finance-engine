import { supabase } from "@/api/supabase";
import { getMessages } from "@/i18n/messages";

// Creating a Space. The web runs two database functions as the signed-in user
// (create_household_workspace / create_organization_workspace): each creates the
// Space and makes the caller its sole owner in one step, and a household
// inherits the caller's currency and timezone. The app calls the same functions
// under the same session, so it can do nothing the user could not already do.

export type CreatableKind = "household" | "organization";

/** The web enforces no maximum; a limit here only stops an absurd paste. */
export const MAX_SPACE_NAME_LENGTH = 80;

export type NameCheck = { ok: true; name: string } | { ok: false; message: string };

/** Trim and collapse whitespace; the database requires a non-empty name. */
export function validateSpaceName(input: string): NameCheck {
  const name = input.replace(/\s+/g, " ").trim();
  const words = getMessages().spaces.spaces.create;
  if (!name) return { ok: false, message: words.enterName };
  if (name.length > MAX_SPACE_NAME_LENGTH) {
    return { ok: false, message: words.nameTooLong(MAX_SPACE_NAME_LENGTH + 1) };
  }
  return { ok: true, name };
}

const RPC: Record<CreatableKind, string> = {
  household: "create_household_workspace",
  organization: "create_organization_workspace",
};

/** Thrown when the Space could not be created. The message is user-safe. */
export class CreateSpaceError extends Error {}

/** Creates the Space and returns its id. */
export async function createSpace(kind: CreatableKind, name: string): Promise<string> {
  const check = validateSpaceName(name);
  if (!check.ok) throw new CreateSpaceError(check.message);
  if (!supabase) throw new CreateSpaceError(getMessages().spaces.spaces.create.notConnected);

  const { data, error } = await supabase.rpc(RPC[kind], { p_name: check.name });
  if (error || typeof data !== "string" || data === "") {
    throw new CreateSpaceError(getMessages().spaces.spaces.create.createFailed);
  }
  return data;
}

type KindCopy = { title: string; description: string; nameLabel: string; placeholder: string; action: string };

/** Each kind's words, read when used, so they follow the chosen language. */
export const KIND_COPY: Record<CreatableKind, KindCopy> = Object.defineProperties({} as Record<CreatableKind, KindCopy>, {
  household: { enumerable: true, get: () => getMessages().spaces.spaces.create.household },
  organization: { enumerable: true, get: () => getMessages().spaces.spaces.create.organization },
});

/** Which kinds the user is offered: households only where Spaces is switched on, as on the web. */
export function creatableKinds(spacesEnabled: boolean): CreatableKind[] {
  return spacesEnabled ? ["household", "organization"] : ["organization"];
}
