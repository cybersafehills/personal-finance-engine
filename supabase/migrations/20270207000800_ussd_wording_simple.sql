-- OneLedger notifications: simpler, accurate Life After *182# wording.
--
-- DECISION (owner, 2026-12-09): the Send flow already removes the long USSD menu.
-- The user picks who and how much; OneLedger prepares the code, opens the phone's
-- dialer, and the user approves with their PIN on the phone's own screen. So the
-- copy may say the long USSD process is gone. It must NOT claim payments happen
-- fully inside OneLedger or that the phone's PIN screen is gone.
--
-- Because the copy no longer makes that stronger claim, the campaign no longer
-- needs `capability.mobile_money_pay`. That control stays in place (off) as the
-- gate for any future "fully in-app payment" claim. Only drafts are touched:
-- approved templates and approved campaigns are immutable. Kinyarwanda copy stays
-- an unreviewed draft and is not changed here.

update public.notification_campaigns
   set requires_capability = null,
       objective = 'Invite people to try a OneLedger payment and skip the long USSD process: pick who and how much, OneLedger prepares the code, the user approves with their PIN. Playful marketing only: OneLedger does not observe or claim to observe USSD use.'
 where campaign_key = 'life_after_182' and status = 'draft';

update public.notification_templates
   set title = 'No more long USSD process',
       body = 'Pick who and how much. OneLedger prepares the code and you approve with your PIN.'
 where template_key = 'l182_still_dialing' and locale = 'en' and status = 'draft';
