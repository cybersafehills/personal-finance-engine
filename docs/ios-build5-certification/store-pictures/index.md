# Build 5 App Store pictures

Owner's direction, 25 Dec 2026: keep the earlier look (green, orange and lime backgrounds), keep the mascot
poster first, and show the Minimal look, above all Home and the pay pages.

Order on the listing (1206 x 2622):

1. `01-hero.png`, the earlier mascot poster. It lives in App Store Connect's Asset Library, not here.
2. to 10. the files in `en-minimal/`, in number order.

- 02 to 06, 08 and 09 show the Minimal look. 07 (budget) and 10 (business) show the Classic look.
- "Paid plan" is written on budgets and goals because the Free plan has neither.
- All names, numbers and amounts are made up, from a local demo database.
- Screens come from the 22 Dec simulator shell running Build 5's code, not from the signed build. The clock is set to 09:41.
- Rebuild from the worktree root: `python3 docs/ios-build5-certification/store-pictures/build-pictures.py`.
- Review risk on picture 1: it is a drawn poster, not the app in use, and says "All-in-one MoMo & wallet companion".
  Apple may object under 2.3.3. The owner chose to keep it.
