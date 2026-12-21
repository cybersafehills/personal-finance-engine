# SMS verification launch and rollback

Status: local implementation and readiness work. No live SMS, production change, secret setup or remote publish has been authorized. This runbook must be rehearsed with the stand-in and accepted before launch.

## 1. Prerequisites

- Review #491 and #490 together. The earlier migration publishes owner-supplied MTN airtime and electricity templates independently of SMS. The follow-up migration holds the new fixed templates and restores the prior self-airtime menu. Confirm the codes against MTN and approve their release separately using the restricted `set_phone_utility_release(true)` operation and `UTILITY_FIXED_CODES_ENABLED=true`. These are independent of SMS. Explicit airtime recipients now remain named even if the number is primary; the self route targets the dialing SIM.
- Confirm the final `20270401000000` through `20270401000005` migrations are collision-free against the final migration chain and are applied after the already merged `20270328000000` and `20270330000000` migrations. The new runtime control defaults off. Old send/check and authenticated primary/remove RPCs lose execution privileges during this migration. Keep the deployment eligibility flag off while migrating and deploying. PR #491 was separately merged and deployed before the readiness follow-ups. Have the authorized release operator review the existing published fixed templates and prevent utility/directory traffic during the forward hold migration. Verify the fixed templates are held before admitting traffic. Do not release them until carrier and owner approval.
- Complete local web, mobile and database QA, independent review and authorized green CI. Confirm actual iOS and Android OTP suggestions on devices and all English/French copy with a native reader. Record omissions as release blockers for the relevant platform.
- In the Pindo dashboard, arrange approval for the exact OneLedger sender ID for transactional verification on Rwanda MTN and Airtel. Obtain Pindo's documented forms, fees, approval lead time and per-network status. Confirm actual approval before transmission. The public guide requires an approved sender but does not establish Rwanda-specific procedure. [Dashboard](https://docs.pindo.ai/docs/platform/overview).
- Confirm the billed currency, maximum cost per message segment including tax and automatic retries, rate/throughput, whether any refusal codes definitively mean no delivery and no charge, and how to look up an ambiguous submission. Obtain authenticated delivery reporting, retention terms and account isolation/balance controls. No guessing of provider behavior. [Billing](https://docs.pindo.ai/docs/start/billing), [Authentication](https://docs.pindo.ai/docs/start/authentication), [Webhooks](https://docs.pindo.ai/docs/start/webhooks), [Pricing](https://pindo.ai/pricing).
- Resolve unknown sends before launch. If Pindo cannot guarantee exactly-once acceptance or establish no charge for ambiguous responses, owner must explicitly accept conservative pending reservations and manual reconciliation. Never automatically retry the same outbound POST.

## 2. Configuration (owner enters secrets directly)

| Configuration | Purpose |
| --- | --- |
| `PHONE_VERIFICATION_ENABLED` | Deployment eligibility; initially false. |
| `PHONE_OTP_SECRET` | Server-only, at least 32 characters of cryptographically random material. Changing invalidates outstanding codes. |
| `PHONE_RATE_LIMIT_SECRET` | Separate server-only random secret, at least 32 characters. Keep stable across instances and limit windows. Changing it resets pseudonymous quota identities. |
| `PHONE_VERIFICATION_USER_ALLOWLIST` | Comma-separated existing pilot user UUIDs. Use `*` only with later explicit approval. Empty fails closed. |
| `PINDO_API_TOKEN` | Approved Pindo account token, server-only. Rotation immediately revokes the former token. |
| `PINDO_SENDER_ID` | Exact approved sender ID. No implicit default. |
| `PINDO_COST_CURRENCY` | Actual account currency, matching `phone_sms_control.currency`. |
| `PINDO_COST_MINOR_SCALE` | Integer scale converting provider units to configured minor units (e.g. 1 for RWF if confirmed, 100 for USD if confirmed). |
| `PINDO_NONCHARGE_HTTP_STATUSES` | Comma-separated 4xx statuses explicitly confirmed by provider as definitive noncharged refusals. Empty treats all uncertain. |
| `PINDO_DLR_UTC_OFFSET` | UTC offset for provider timestamps without an explicit zone, only after confirmation from Pindo. Otherwise offset-less callbacks are refused. |
| `PINDO_DLR_SECRET` | Separate random bearer secret, minimum 32 characters, configured as an authorization header for delivery receipts. |
| `PHONE_SMS_TRANSPORT` | Blank or `pindo` in authorized production. `stand-in` for isolated local tests only. No raw code log option. |
| `PINDO_BASE_URL` | Unset for authorized real provider. Only allowed for loopback stand-in with dummy token `e2e-stand-in`; production refuses overrides. |

Never copy production secrets into the local workspace or chat. Set the Pindo DLR endpoint to `/api/phone-sms/delivery` over HTTPS with the configured bearer header. Configure only the receipt callback; the outbound message webhook includes OTP text and must remain disabled for this sender.

## 3. Spending and enablement

The operator configures the protected singleton while `enabled=false`, after confirming the provider contract. The daily cap is exposure for submissions during a Kigali calendar day, carrying forward unresolved reservations. Example **illustration only**, using RWF 10 confirmed maximum per segment and RWF 1000 pilot cap:

```sql
update public.phone_sms_control
set currency='RWF', max_charge_minor=10, daily_cap_minor=1000,
    daily_send_cap=100, consecutive_failures=0
where singleton and not enabled;
```

Do not run this example until price, scope, environment and budget have been authorized. The value must cover all provider charges. The database reserves the upper bound before handing work to one dispatcher. Definite no-charge refusal releases success quota/cost, while unresolved operations retain maximum exposure. A provider price overrun or unknown accepted cost pauses new dispatches. Three consecutive unsuccessful/unknown finishes pause the service. Unresolved dispatch after a worker crash requires operator reconciliation, not repeated sending. Keep provider-side credit and retry controls aligned to the cap and monitor provider actuals independently.

After owner approval, enable environment eligibility for the existing pilot account, verify correct scope/config, then enable the protected runtime control in an authorized production session. This is the final switch:

```sql
update public.phone_sms_control set enabled=true where singleton;
```

While the signup hold is active, use the owner's pre-existing verified-email account which is not tagged `prelaunch_hold`. A newly registered held user cannot test. Confirm that the pilot UUID works on both web and app and that an unauthorized account has no send access. The owner handles all credential inputs.

## 4. First real proof and staged rollout

After separate explicit permission for each send and any primary-number removal, use the owner's number with web settings, receive the six-digit code and enter it directly in OneLedger. Verify result and Pindo delivery and actual charge. Then repeat via mobile settings (a separate authorized proof, because the first challenge is single-use and an already verified number short-circuits). If removing a primary is needed, confirm recent sign-in and exact consequences before removal. Check both languages using the stand-in first; use the actual handset for native autofill evidence. Record timestamps, anonymized outcome and amount, never a code, full number or credential in the test report.

- Pilot: one pre-existing owner account, two independently approved successful proofs, reconciled delivery and charge.
- Small cohort only after further owner approval; observe 24h without unexpected costs, duplicate sends, unknown dispatch backlog, OTP exposure or wrong-recipient routing. Aim for at least 95% receipts among 20 or more accepted messages only if natural approved traffic permits.
- Expand allowlist only with owner approval and adequate confirmed capacity; continue to respect the signup hold.

## 5. Monitoring and reconciliation

Designate an operator to review the control, alert thresholds and provider dashboard before enabling. The protected `GET /api/admin/phone-sms-health` endpoint uses the existing `x-report-cron-secret` operator header, returns aggregate counts and exposure, and responds HTTP 503 on critical health. Connect approved monitoring to its `notice` (50%), `warning` (80% or unknown charge), and `critical` (100%, stale dispatch, overcharge or circuit-breaker) states. Never put the header value in chat or a command shared with others. Rehearse alerts in staging before enabling. The following aggregate read query is for an authorized operator and includes no OTP or number. Set alerts using the same metrics (50%, 80%, 100% of configured cap), and any three consecutive failures, charge above maximum, unknown accepted charge, receipt mismatch or unexpected balance drop. Monitor pending/unknown, delivery rate, status latency and circuit-breaker state. A delivery receipt is not billing evidence.

```sql
select state, coalesce(delivery,'no_receipt') as delivery,
       count(*) as messages, sum(actual_charge) as known_cost,
       sum(coalesce(actual_charge,maximum_charge)) as reserved_exposure
from public.phone_sms_operations
where created_at >= date_trunc('day', now() at time zone 'Africa/Kigali') at time zone 'Africa/Kigali'
   or state in ('reserved','dispatching','unknown')
   or (state='accepted' and actual_charge is null)
group by state, delivery order by state, delivery;
select enabled,currency,daily_cap_minor,max_charge_minor,daily_send_cap,consecutive_failures
from public.phone_sms_control where singleton;
```

When an operation is stuck in `dispatching`, confirm worker termination and look up the provider's actual report through the approved mechanism. Unknown submissions without conclusive evidence must remain reserved. The service-role-only `reconcile_phone_sms(operation_id, kind, provider_id, charge)` function records the resolution. Use `execution_ended` (both last arguments null) only after confirming the dispatcher has terminated and its dispatch deadline has passed; it preserves maximum exposure. Use `provider_charge` with the confirmed provider ID and actual charge, or `provider_noncharge` with null provider ID and zero only on definite provider evidence. The latter invalidates the challenge. Only an authorized operator may do this with evidence, and any manual operation must be recorded in the incident log without OTP text or personal phone data. Do not adjust quota records to force through a live test. Provider DLR is correlated automatically by identifier and updates delivery state even for receipts arriving before finalization. Report retrieval and exact ambiguous-reconciliation interface are pending provider confirmation. There is no automated external report polling until that contract is established.

Check the existing security notice scheduler is active. It also calls the history purge: expiry plus 24h for OTP hashes, 24h for check counters, 30 days for settled pseudonymous operations and receipts. Unresolved exposure remains until reconciled. Check cleanup and queue lag, including transactional security notices on primary change and displaced number ownership.

## 6. Emergency shutdown

**One runtime step:** authorized operator executes the protected control update:

```sql
update public.phone_sms_control set enabled=false where singleton;
```

A new reservation or dispatch claim observes this control, including on already running app instances. Requests already handed to Pindo can still complete and must be reconciled. Verify mobile config and web phone entry reflect disabled state and all start/confirm/change paths refuse. As a secondary deployment control, set `PHONE_VERIFICATION_ENABLED=false` and deploy only with owner permission. Do not restore the previous database permissions on rollback. Old server start/check calls must fail closed under the new migration.

If stopping the fixed utility templates is necessary, run the independent `set_phone_utility_release(false)` operator RPC and set `UTILITY_FIXED_CODES_ENABLED=false` after authorization. The previous directory self-airtime menu remains available. No existing payment or verification history should be deleted as part of rollback. Record incident timeline, finish provider reconciliation and require new launch authorization before reopening the switch.
