# Four-plan pricing rollout

The public USD policy is $0, $0.99, $2.49 and $5.99 per month. The annual list prices are $0, $9.99, $24.99 and $59.99. The legacy commercial key `vip` remains the stable purchase and attribution ID for **Personal Plus**. Stored tiers remain `free`, `personal_plus` (Personal), `household` (Personal Plus), `business`. Existing weekly products remain resolvable for verified renewals and restores, but new purchase selections are monthly/yearly.

The web, marketing, native UI and owner console use `web/shared/pricing-policy.ts`. The database policy and server-side counters are installed by `20270319000000_four_plan_pricing.sql`; `marketing/scripts/pricing-test.ts` checks each policy amount against the migration. No previous RWF price version or Apple product ID has been rewritten.

## Activation order

1. Apply migrations and deploy application code to a disposable staging environment. The new migration defaults `plan_enforcement_controls.four_plan_enabled` to false to avoid enforcing a commercial change before storefronts or purchase paths are ready. The legacy rollout controls stay independent.
2. Confirm App Store Connect product display names and localized prices for monthly/yearly products; keep legacy identifiers restorable and close weekly products to new sales. Android and web checkout require their own verified provider integrations. StoreKit localized prices remain authoritative at purchase time. The new USD list prices are not substituted into a StoreKit purchase or invented as RWF quotes.
3. In staging, review the active Free workspaces exceeding one wallet or containing active/draft budgets or active goals. Activation archives excess active wallets, selecting the existing primary wallet or oldest active wallet as the one to keep, and archives active/draft budgets and active goals. Existing source ingestion, transactions and documents retain their records. Confirm migration results with aggregate counts.
4. Enable the new policy in the target disposable environment:

   ```sql
   update public.plan_enforcement_controls set four_plan_enabled = true;
   ```

   This runs strict Free reconciliation. The subscription expiry worker also reconciles time-expired grants. The same flag enables all commercial credit reservations, setup counters and capability checks. Test Free, Personal, Personal Plus and Business with real sessions and grants, including cross-tenant reads, repeated requests and expiration. Do not turn this on in the live database until the planned commercial change is ready to launch.
5. Verify feature-specific runtime flags, scheduler credentials, AI provider keys and external integrations independently. In particular reports, financial statements, Bills, intelligence, and payments have existing runtime/provider controls. A new plan entitlement does not activate a provider. Use the appropriate environment and ensure scheduled report and statement workers run and bill extraction has its existing operational run ceilings.
6. Show the public pricing page (`PUBLIC_PRICING_ENABLED=true`) only with the agreed live pricing release. The marketing site and web plan screen display USD list prices and distinguish provider prices. Confirm the owner console `/revenue/pricing` displays the new USD list, active usage and activation status, and historical RWF versions separately.

## Credit enforcement

The usage table has no direct customer write grants. A service-only RPC reserves a keyed operation under the workspace plan lock, and other job/record paths charge through database triggers. Reports use a recipient + daily period key. AI is a separate reservation, only for Personal Plus; a Business document extraction reserves its own bucket. Statement/pack/accountant records charge on completion and release failed pending work. Active-cycle reservations are counted alongside completed credits; previous documents and data exports do not spend credits. Provider attempts are still subject to existing technical extraction controls. The commercial policy is audited by the disposable migration harness in `four_plan_pricing.sh`.

Native Bills can upload supported local PDF/JPEG/PNG files up to 2 MiB through the same server upload validator; web remains subject to its existing document limits. Native purchases are still contingent on a connected billing provider; the read-only plan and credit overview is accessible without one. External sync and developer API provider features remain deferred per the pricing audit.

## Rollback

Disabling `four_plan_enabled` stops the new commercial checks without changing credit history or reactivating previously archived resources. A previous Free workspace's wallet/budget/goal archival is preserved intentionally and can be reviewed/restored under an eligible plan. Do not delete usage history or change verified subscription data as part of a rollback. Disable new purchases if storefront price configuration does not match the intended rollout.
