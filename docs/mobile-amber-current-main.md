# Amber accents on the current mobile preview

2026-12-04. Verified upstream main with `git fetch origin main`: `938ff2ff445e3dea056f9cbb0d2adf09da99fdc7` (PR #343). The existing port-8090 server runs this checkout (`codex/mobile-foundation`) with additional local startup, tracking, payment-draft and offline fixes documented in CODEX_MOBILE_HANDOFF.md. Those changes are preserved. The older parent checkout at 9bc9112 was not merged or copied wholesale. A clean detached main worktree was created during diagnosis but is not the active preview.

Reassessment: this version already contains green/cream branding, compact currency typography, a diagonal wallet pattern and real Pay/Request actions. Preserve its existing theme values and current screen structure. Add amber through a generated extension instead of replacing its palette with an older file.

Source: `design-system/oneledger-brand-accent.json`. Run `python3 scripts/generate-brand-accent.py` and `--check` to generate/verify `oneledger-mobile/src/theme/brand-accent.ts`. Both existing palettes spread these additive roles; their original tokens remain unchanged.

Visible changes on the existing preview:

- Wallet-card Pay: Automatic Tracking orange #C2610C in light mode / #B85A0C in dark mode, accessible contrasting label/icon, darker pressed state. Existing enabled/account gates and route selection remain unchanged. Request stays secondary. The central bottom-navigation Pay button now uses the same Tracking orange, per the latest owner request.
- Default-wallet star: amber; wallet selection/default behavior unchanged.
- Money-outlook recommendation rows: light amber background and amber icon container with dark glyphs. Existing insight visibility and privacy rules remain.
- Create a goal: opt-in amber Button variant; existing destructive, urgent and primary variants retained.
- Goal progress: accessible dark amber in light mode and brighter amber in dark mode, retaining numeric labels and completion semantics.

No API, auth, payment calculation, native configuration, dependency or asset replacement. No production deployment or remote push. Runtime continues at exp://192.168.1.14:8090; use Expo Go Reload to get the updated bundle. Keep using the established Node 22.22.3 toolchain and start:go script if a restart is necessary.

Validation: Node 22 typecheck and lint passed; 163 targeted tests across 10 suites passed (themes, Home, payment review, goals and insights). A directly requested full iOS development bundle from port 8090 compiled successfully and was checked for the new amber roles and wallet Pay pressed styling. No real payment was initiated. Device rendering remains for the user to confirm by reloading their existing Expo Go session.
