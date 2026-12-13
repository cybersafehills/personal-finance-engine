// Maps database error codes (raised by the console_* functions) to messages a
// staff member can act on. Unknown errors become a generic message; the raw
// database text is never shown.
const MESSAGES: Record<string, string> = {
  not_authorized: "Your role does not allow this action.",
  mfa_required: "Your session needs multi-factor verification again. Sign in and verify.",
  not_found: "That record no longer exists.",
  invalid_transition: "That status change is not allowed from the current status.",
  note_required: "A short note is required for this change.",
  empty_note: "The note cannot be empty.",
  invalid_assignee: "That person cannot take support tickets.",
  customer_not_found: "No customer with that reference.",
  invalid_status: "That status is not valid.",
  invalid_kind: "That option is not valid.",
  reason_required: "Give a reason of at least 10 characters.",
  target_not_found: "No account exists with that email. They must sign up in the customer app first.",
  cannot_target_self: "You cannot request a change to your own access.",
  already_staff: "That person already has console access.",
  not_staff: "That person does not have console access.",
  already_suspended: "That person is already suspended.",
  already_active: "That person is already active.",
  already_pending: "A request for that change is already waiting for a decision.",
  not_pending: "This request has already been decided.",
  not_requester: "Only the person who made the request can cancel it.",
  self_approval_forbidden: "You cannot approve a request you made. A different owner must decide it.",
  cannot_decide_own_access: "You cannot decide a request about your own access.",
  invalid_decision: "That decision is not valid.",
  invalid_end_date: "The end date must be today or later.",
  financial_pairing: "A financial provider must submit a Banking offer, and Banking offers must come from a financial provider.",
  advertiser_kind_mismatch: "That advertiser already exists with a different type.",
  offer_expired: "This offer has passed its end date.",
  offer_not_approved: "Only approved offers can be chosen for a placement.",
  invalid_setting: "One of the placement settings is not valid.",
  separation_of_duties: "A different person must approve this. You cannot approve what you wrote, edited or submitted.",
  template_invalid: "The wording is not allowed: check for unknown variables, markup, money amounts or a bad destination.",
  translation_review_required: "Confirm a fluent reviewer has checked this translation before approving it.",
  no_approved_template: "Approve at least one template for this campaign before turning it on.",
  template_not_approved: "Every variant template must be approved before an experiment can start.",
  experiment_already_running: "This campaign already has a running experiment. Stop it first.",
  invalid_variants: "Variants must be 1–5 templates of this campaign, each with a positive weight.",
  only_draft_is_editable: "Only a draft campaign can be edited.",
  offer_locked: "This offer is live. Pause it, change the banner, then resume it so it is reviewed again.",
  approved_template_is_immutable: "An approved template cannot be changed. Save a new version instead.",
  channel_disabled: "WhatsApp replies are switched off, so nothing can be sent.",
  window_closed: "The 24-hour reply window has closed. Only an approved template message can be sent until the customer writes again.",
  reply_template_unavailable: "That template is not approved yet, so it cannot be sent.",
  ticket_closed: "This ticket is resolved or closed. Reopen it before replying.",
  conversation_closed: "This conversation has ended. A new message from the customer starts a new one.",
  contact_blocked: "This number is blocked.",
  no_inbound_history: "This number has not written to us, so we cannot message it.",
  invalid_body: "Write a message of 1 to 1000 characters.",
  invalid_token: "That send could not be recognised. Reload the page and try again.",
  staff_account: "Console staff accounts cannot be reset here.",
  mfa_not_enrolled: "This customer does not have two-step verification on.",
  ticket_required: "Choose this customer's open account access ticket that is unassigned or assigned to you.",
  already_approved: "This customer already has a reset waiting.",
  verification_required: "Record at least two identity checks, including a call back, video or in-person check.",
  email_unverified: "This account has no confirmed email address, so it cannot be reset here.",
  rate_limited: "The reset limit has been reached. Raise it with the platform owner.",
  not_open: "That reset has already been used or withdrawn.",
};

export const FAILURE_REASONS: Record<string, string> = {
  target_no_longer_exists: "The account no longer exists.",
  target_already_staff: "The person already had access when this was approved.",
  target_not_staff: "The person no longer has console access.",
  target_already_suspended: "The person was already suspended.",
  target_already_active: "The person was already active.",
  would_remove_last_owner: "Blocked: this would leave the console with no active Platform Owner.",
  role_unchanged: "The person already has that role.",
};

export function friendlyError(message: string | undefined | null): string {
  const m = message ?? "";
  for (const key of Object.keys(MESSAGES)) if (m.includes(key)) return MESSAGES[key];
  if (m.includes("violates check constraint")) return "One of the values is not valid. Check the fields and try again.";
  return "Something went wrong. Nothing was changed; try again.";
}
