# Home and Transactions live data

Home follows the selected Space on preview/live. It uses `/api/mobile/accounts` for wallet balances and `/api/mobile/insights/overview` for settled cash flow, spending and monthly trends. These authenticated endpoints retain their feature gates and workspace echo checks. No prototype balances, growth rates, categories or merchants ship in the screen.

The balance card sums only wallets in the selected currency. Partial, estimated and stale totals carry their provenance, with the oldest contributing timestamp. If the wallet endpoint is unavailable, an RWF transaction snapshot is labelled “Last reported balance”, never an aggregate available balance. Missing data shows an unavailable state instead of fabricated zeroes.

Monthly comparisons use month to date and the same elapsed point in the previous calendar month, clamped for shorter months. Reporting uses Africa/Kigali; the profile avatar uses the authenticated profile name. Income/expense/category calculations come from the canonical server analytics, which excludes internal transfers and unconfirmed transactions. Currencies are never added together.

Recent activity is limited to three entries. View all clears previous search, category and period filters in Transactions. Both lists explicitly scope SQLite and Supabase reads to the active Space. Requests from an old Space or old search cannot overwrite the current view. Failed, reversed, pending and unsynced entries retain visible status; nominal amounts and fees retain their actual currency. Settled lifetime header totals are RWF only.

Focus, foreground, sync notifications and 60-second refreshes update the screens. Pull to refresh attempts a sync before reading transactions. Offline transactions retain their Space and sync status. Network errors retain same-Space cached figures with a warning, or show an unavailable state. This is recorded account data, not a direct query to a bank or MoMo balance service.

Validation covers scope changes, stale responses, filter reset, privacy, mixed currencies, partial balances, calendar boundaries, exact bigint parsing and transaction states. Expo Go includes the added SVG module; previously compiled custom clients need rebuilding to include that native dependency. Native bundle compilation and automated screen tests do not replace a signed-in physical-device visual test.

## Compact overview and wallet details

Recent transactions now appear immediately after monthly cash flow. Cash flow includes separate received/spent-today figures from a Kigali-day Insights request; its API failure is shown as unavailable, not zero. Income uses a green tint and spending an amber tint. Chart and category breakdown headers expand independently and start pinned and expanded. Card typography, gutters and wallet rows use a smaller scale while retaining the shared accessibility font scaling and 44-point controls. The balance gradient uses measured native dimensions so it fills the card.

The budget banner under the balance card (formerly the "Budget forecast" card) selects an active budget in the displayed currency and reports canonical allocation totals, remaining amount, period-end projection and data-quality warnings. It never mixes budgets or currencies or invents a projection where the server provides none.

Each wallet opens `/wallet/[id]`. That page validates the wallet against the current Space's wallet list, shows balance provenance and freshness, supports recording a checked balance, loads account-filtered monthly Insights and the latest ten wallet transactions, and links to the complete wallet-filtered Transactions list. The Add transaction form selects the wallet by account ID. The full list suppresses whole-Space lifetime totals while viewing a single wallet. Both online and SQLite reads apply the account filter alongside the Space filter.

## Separate landing wallet cards

Home now presents one wallet balance per swipeable card, with pager dots above the card and wallet-specific Add transaction/View wallet actions. No wallet balances are combined. The first card defaults to the primary wallet until the user chooses Make default. That preference is stored on this phone under a user-and-Space-scoped key; choosing it does not change the financial account’s primary status. A removed wallet falls back to the primary available wallet. Failed preference writes display an error and retain the prior default. Late preference reads cannot override an ongoing user selection.

The Space selector and search/notification/profile controls share the compact top row. The brand banner is removed. Cash flow leads with the larger received/spent-today totals, with monthly income and expenses shown as secondary figures. Monthly income/expense comparisons and retention are restored beneath those figures, using month-to-date versus the same elapsed point last month. Spending breakdown precedes cash flow trends; both start pinned and expanded.


The wallet dots form a compact, single 44-point tap target that cycles wallets; swiping remains available. The default-wallet action is inside the top of each balance card, beside the account name and visibility control. Each wallet's update timestamp is inset to align with its balance text. Recent transactions use compact two-line rows with full-width metadata, red settled expenses and green settled income; pending/failed attempts remain neutral and labelled. Dense cards remove gaps between recent entries without dropping fees or sync status.


## Verified trends and search entry

The greeting model is removed from Home. The Space selector is an intrinsic-width tinted chip inside a 44-point button in the top row. Wallet dots sit directly above the card. Search resets old list filters and passes a one-use focus request to Transactions. The input autofocuses and receives a delayed focus after navigation; the request is then cleared so normal tab visits do not repeatedly summon the keyboard.

Monthly comparisons use canonical settled amounts in the same currency and Space for matching month-to-date windows. Zero/nonpositive prior denominators or a failed prior request produce no percentage. Retention is `(income - expenses) / income`; no income means no ratio, and overspending reports the actual excess with the bar clamped at zero. Privacy masks the percentages and progress values too.

Wallet balance trends compare two real provider snapshots for that account and currency under the signed-in user's RLS. Current balances must be provider-confirmed; manual, estimated, stale and unavailable amounts have no growth percentage. The earlier snapshot must be in the prior calendar month, at or before the matching point and within seven days of it. The UI names its actual date instead of pretending it is a month-end balance. Merged, unsettled and implausible received-balance rows are excluded. Missing history, zero/negative prior balances or query failures yield an unavailable comparison, never a fabricated baseline. A current-value/as-of check prevents an old query result from displaying against a refreshed balance.


## Analysis controls and persistent payment access

Monthly settled activity has a subtle shaded background beneath the larger daily figures. Wallet timestamps use “Last updated on”. Analysis pin choices persist on this device per signed-in user and Space; missing preferences open expanded. Unpinning collapses and saves that choice; a temporary expansion does not pin the card again. The spending donut retains its diameter while the category legend uses a compact grid.

Trend ranges support one, three, six and twelve months plus inclusive custom calendar dates, up to the server’s 400-day limit. Day/week/month buckets adapt to the selected duration. Only successful, matching-Space and matching-range responses produce a chart; failed requests are not converted into zero activity. Partial weeks include only transactions within the selected bounds.

Native Reanimated transitions compact the tab bar to icons while scrolling down and restore labels when scrolling up or returning to the top. The Pay launcher belongs to the signed-in app shell, remaining centred on every tab with the menu visible, then moving to the lower right without a caption on pushed screens where the menu is absent. It respects payment gates, hold preferences, the keyboard and system Reduce Motion. Payment-entry screens suppress the duplicate launcher. Signed-out and locked flows retain their existing protection.

The Home toolbar is fixed outside the scrolling content, inside the top safe area. Space, search, notifications and profile stay available as cards scroll beneath. Switching between Home, Transactions, Plan and More preserves the standard tab positions and centred Pay action.

Confirmed wallet badges and empty comparison messages are omitted from the Home balance card. A balance comparison appears only when a real, eligible pair of snapshots exists; privacy mode hides the comparison entirely. Estimated/stale/unavailable amounts retain their provenance.

## Layout update (2026-11-28)

Home order: balance card, today's received/spent, budget, then the rest. The monthly
cash flow card moved to its own screen (`/cash-flow`), opened with "See cash flow
details" under the trend graph. This supersedes the ordering notes above.

## Layout update 2 (2026-11-28)

- Order: balance card, today's received/spent, monthly report banner, Quick transfer,
  recent transactions, then the rest.
- The budget is a ring on the balance card that opens Plan; the Home budget card is
  gone. Remaining, projection and the uncategorised warning are in the ring's
  accessibility label and on Plan.
- Quick transfer (Pay and assisted pay on) lists payees with a full number from the
  user's own data: past payments (`payAgainTarget`) and saved contacts. Its first tile
  records a transaction, which the balance card's plus button used to do.
- The report banner is the newest ready statement spanning about one month, generated
  in the last 45 days. "Seen" is stored per phone, user and Space. It appears only if
  such a statement exists; monthly generation is a statement schedule, set up on the web.

