# Marketing interaction motion and compact footer

Applied the Motion (Framer Motion) skill installed at
`~/.codex/skills/framer-motion/SKILL.md` from
https://github.com/secondsky/claude-skills/tree/main/plugins/motion/skills/motion.
Current API details were checked against https://motion.dev/docs/animate.

The existing Astro site uses Motion 14.14.0's DOM mini API. No React runtime or
client-side router was added. The shared motion script is about 9 KB compressed.

- Spring hover/press feedback for buttons and cards, including keyboard focus.
- Selection feedback for feature, demo and billing controls; demo panel entrances.
- Short page-heading and one-shot section-heading entrances. Text is never hidden
  behind an initial CSS state, and secondary-text contrast is preserved.
- Reversible native disclosure opening/closing with keyboard behavior and grouped
  FAQ exclusivity. Hidden/detached animation targets are canceled safely.
- Mobile menu expansion/collapse with immediate ARIA state, inert exit content,
  Escape/focus return and desktop-resize cleanup.
- Native cross-document CSS transitions enhance supported browsers. Standard links,
  history, anchors and browser Back remain native; other browsers retain normal
  navigation plus the content entrance.
- Reduced-motion preferences skip/cancel animation. In-flight containers settle to
  their intended state. Native FAQ behavior remains available without JavaScript.

Every page now has a compact badge pair in its bottom footer bar. Copyright sits
on the left and badges on the right on desktop; the bar stacks on phones. The
App Store artwork renders at 40px height, with the Google Play badge sized to match.
Badge artwork is excluded from interaction animations. Primary badges remain on
the home/app pages. Store URLs remain intentionally unwired as requested.

Verification: Astro typecheck, pricing/store URL tests, production build,
internal-link/fragment and domain/proxy QA passed. Twelve content routes were
checked at 375/768/1024/1280px with desktop/phone accessibility scans. Chrome and
Safari-engine interaction checks covered hover, press, keyboard/reversed FAQ,
filters, demo, billing, mobile menu, navigation/Back, compact badge sizing and
reduced motion. Touch checks covered no sticky hover and search interruptions.
No browser runtime errors remained in those runs.
