# Growth V2 reconciliation

Implementation branch: `codex/growth-v2-completion`. Production deployment and live billing are explicitly excluded.

- Review base: `ec486fb6` (`main`); unrelated brand QA commit `9f4dc20a` / PR #404 is excluded; PR #394 already included. Do not replay its migrations.
- PR #400: its exact patch is incorporated locally, preserving the approved Free 2/2/1 rules and Business owner-inclusive count. No remote merge or migration application.
- Unrelated local iOS tooling, status-bar, font-scaling, session-privacy, legal-contact and web E2E edits are excluded from the growth commit. Their originals remain untouched in the original checkout.
- PR #309: reuse its workspace ownership, settlement-versus-initiation, replay protection and audit boundaries. Its obsolete catalog, manual settlement assumptions, migration number and entitlement-disconnected schema are not imported. The current effective-dated commercial catalog remains authoritative.
- PR #331 (report authorization), #402 (web guides), #403 (deploy ordering): remain separate existing changes; this implementation does not duplicate them or rely on their unmerged behavior. No report delivery or deployment is triggered.
- Dirty console-ledger and invitation worktrees: preserved. Their conflicting migration versions are excluded. Financial oversight and early-access invitation delivery remain their own work; no replacement is created here.
- Existing auth/setup/offline worktrees overlap source already in the base. New changes extend the current routes and services, not those older copies.

- Branch-specific Vercel configuration disables automatic deployments for `codex/growth-v2-completion` across web, console and marketing. No deployment workflow is invoked.

The original audit remains a dated snapshot. The implementation report records the resulting status and verification.
