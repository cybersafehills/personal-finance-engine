# Paywall with a 7-day trial: preview

A browser preview of the proposal to extend the "Colour rooms" paywall. It is not app code, and nothing here is built.

Open `index.html`. The buttons above the phone switch screen, plan, trial eligibility and phone size. The screen can also be set by address: `?screen=choose|timeline|done|home&plan=personal|vip|business&elig=yes|no&size=844|667`.

Prices and benefits are copied from `main` on 2026-12-09 (`marketing/src/data/plans.ts`, `oneledger-mobile/src/features/plan/catalog.ts`).

Before any of this can ship:

- No trial, purchase, restore or reminder exists. "We remind you" needs reminders to be built.
- No Terms of Use page was found for the Terms link.
- Prices on a store build come from the store, which may not charge in RWF.
- The headline and feature claims need checking against what is built (`docs/first-release-planned-features.md`).
- One trial per customer must be enforced by the stores and the server.
