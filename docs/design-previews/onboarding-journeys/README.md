# Onboarding journeys: three directions

Design preview only. Nothing here is wired into the app.

Open `index.html` in a browser. Pick a direction, click through it, or choose **All 15 screens**.
`content.js` holds the 15 steps all three share; `trail.js`, `roll.js` and `garden.js` hold what differs.

`summit.js` is direction A developed further after it was chosen: its own sky for each step, one mountain that draws nearer, answers that leave marks beside the path, a different way of answering each question, and a small-phone (360 by 640) view. It uses only the five Fold poses already in the app. `trail.js` is kept as the first version for comparison.

Before building the chosen one:

- **Mobile number** has no profile field or save function yet.
- **Free trial and checkout** are not available in the app yet (`features/plan/billing.ts`).
- **Order** differs from today's app: questions come before the account, profile after it.
- Prices and option ids were copied from `marketing/src/data/plans.ts` and `web/shared/growth-flow.ts`.
- Art is from the supplied Fold kits. This repository is public, so check which files may be committed.


## Options A and B

After the trail was chosen, the preview shows two options. Option A (`summit.js`) is the developed trail, frozen. Option B (`option-b.js`) is the same journey polished in the brand amber. The earlier concepts (`trail.js`, `roll.js`, `garden.js`) stay in the folder; `roll.js` and `garden.js` are no longer loaded. Option A borrows its tick mark from `trail.js`, so that file is still needed.
