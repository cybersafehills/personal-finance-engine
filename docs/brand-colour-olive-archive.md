# Olive/cream colour-system exploration (archived, not adopted)

In early December 2026 an alternative colour system (olive `#384717`, cream `#F8F6ED`,
amber `#D98B32`, generated from one token JSON into web, mobile, console, marketing and
the Android companion) was built on `codex/oneledger-brand-colour-system`.

**Decision (2026-12-10): `main` keeps the Steady identity with the amber accent system
(`design-system/oneledger-brand-accent.json`, PRs #339, #344, #368).** The olive system was not
merged because it replaces the same theme files (`colors.ts`, `tokens.ts`, both `globals.css`) with
a different palette.

The complete work is preserved on the local branch `backup/brand-colour-wip-2026-12-10`
(commit `bac59c4b`): token generator and CI drift check, contrast validator, accessibility
validation report, Android `BrandColors.kt`, evidence screenshots, and the audit documents.

Ported to `main` because they do not depend on a palette:

- `scripts/check-brand-browser.cjs`: local-only Playwright + axe visual check of public pages
  (sign-in, console login, pricing) at five widths. Start web :3418, console :3111 and
  marketing :4322 first. Writes to `docs/brand-colour-evidence/`.

Not ported (palette-specific): the token generator, `validate-design-contrast.py` (reads the olive
token JSON), generated colour files, the design-tokens workflow and the Android companion theme.
