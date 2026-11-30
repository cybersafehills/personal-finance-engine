import { NextRequest } from "next/server";

import {
  getAccountDeletionRequest,
  isAccountDeletionEnabled,
} from "../../../../../lib/account-deletion";
import {
  cancelDeletion,
  parseDeletionCommand,
  scheduleDeletion,
} from "../../../../../lib/account/deletion-core";
import {
  MobileApiError,
  mobileGet,
  mobilePost,
  mobilePostOptions,
} from "../../../../../lib/mobile-request";
import { supabaseSession } from "../../../../../lib/supabase-session-server";

// /api/mobile/account/deletion - the app's version of /settings/privacy/data.
// GET says whether deletion is offered and what is scheduled; POST schedules
// (only while ACCOUNT_DELETION_ENABLED, like the web action) or cancels
// (always allowed). Scheduling erases nothing: erasure is the separate
// ACCOUNT_DELETION_EXECUTE_ENABLED cron. The second factor is required by the
// shared mobile guard whenever the account has one.

export const OPTIONS = mobilePostOptions;

async function state() {
  const request = await getAccountDeletionRequest({ throwOnError: true });
  return { enabled: isAccountDeletionEnabled(), request };
}

export function GET(request: NextRequest) {
  return mobileGet(request, "account-deletion", state);
}

export function POST(request: NextRequest) {
  return mobilePost(request, "account-deletion", async (raw) => {
    const command = parseDeletionCommand(raw);
    if (!command) throw new MobileApiError(400, "invalid_request");
    if (command.action === "schedule" && !isAccountDeletionEnabled()) {
      throw new MobileApiError(403, "not_enabled", "Account deletion isn't available yet.");
    }
    const client = await supabaseSession();
    const outcome = command.action === "schedule"
      ? await scheduleDeletion(client, command.reason)
      : await cancelDeletion(client);
    if (!outcome.ok) {
      throw new MobileApiError(
        outcome.code === "shared_space_owner" ? 409 : 422,
        outcome.code,
        outcome.error,
      );
    }
    return await state();
  });
}
