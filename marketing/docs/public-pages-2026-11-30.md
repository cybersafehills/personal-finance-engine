# Marketing page expansion

Added eight public pages: `/how-it-works`, `/use-cases`, the `/personal`, `/shared`
and `/business` detail pages under that hub, `/about`, `/help`, and `/your-data`.
The header and footer connect them; existing homepage demo/setup anchors and
customer-app redirects remain available.

Reusable page introductions, closing sections and fictional finance illustrations
follow the existing white/black visual system. Fold appears on guidance and about
sections using the approved renders. Use-case feature labels read the plan catalog;
shared questions use the same pricing configuration as the existing pricing page.
The data overview links the existing mobile privacy policy and its published email
contact. No general web policy, legal terms, team biographies or unsupported
availability claims were invented.

Validation: 25 Astro files passed typecheck without diagnostics; pricing tests,
12-page production build, local links/fragments and existing domain/proxy QA passed.
Eleven public content routes passed browser layout checks at 375, 768, 1024 and
1280px. Desktop/phone scans found no serious/critical axe violations. Help search,
empty/reset/focus behavior, mobile menu/Escape/navigation and no-JavaScript FAQ
content passed. A feature-filter count contrast issue was corrected.
