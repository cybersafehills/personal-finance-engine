# Paywall: mascot box options

Three interactive HTML concepts for the native plan screen, built around a small rounded mascot box. Option 2, Colour rooms, was approved and is built in `oneledger-mobile` (`/plan-billing`).

1. **Gallery:** cream page, swipeable mascot boxes with neighbours peeking, ticked benefit list, monthly/yearly price cards. Closest to the supplied reference.
2. **Colour rooms:** the page takes the selected plan's colour, with the same small box and benefits in four tiles.
3. **Three boxes:** all three plans as small mascot boxes side by side, on OneLedger green.

Open `index.html` for all three, or add `?d=1`, `?d=2`, `?d=3` for one full screen (`&plan=personal|vip|business`). `comparison.png` is a render of the board.

Prices and benefits are a snapshot of the app catalog. Yearly is exactly 12 × monthly, so there is no discount badge. Checkout stays disconnected. The compare sheet is a stand-in: the app keeps its full comparison table.

These are browser renders, not device captures. Safe areas, Dynamic Type, dark theme and screen readers need checking on the option that gets built.

`built-in-app.png` shows the built screen rendered through Expo web (VIP, Personal, Business).
