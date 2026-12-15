# iPhone 13 run sheet (user performs, Claude records)

Device: iPhone 13, iOS 27.2.1. App: me.oneledger.app 1.0.0 (1) already installed (build provenance unknown: record the commit if known).
Use the disposable test account and invented data only. Tell Claude the result of each step in one line (PASS / FAIL / what you saw). No real data in screenshots.

Safe rows (no data loss) first:
1. O0: More > Sync > "Storage on this phone". Read the encryption line and the code in brackets, if any.
2. O1: Signed in, open Transactions. List loads?
3. O3/O4: Airplane mode. Add an expense ("QA test 1", 1,000). Chip says offline and saved? Pending badge? Home totals updated?
4. O2: Force-quit with airplane mode still on, reopen. Still signed in, list present, lock (if on) asks first?
5. O5: Airplane mode off. Chip clears? On web, exactly one "QA test 1"?
6. O6: Airplane on, add 3 entries, off, force-quit within 2 s of reconnect, reopen. Count of those entries on web (expect 3).
7. O13: Sync screen counts. 
8. Face ID: More > lock on (prompt wording). Background 30 s, return: relock? Cancel Face ID: falls back to passcode? Settings > OneLedger > Face ID off: behaviour? Force-quit: still locked? (Needs a device passcode: Claude saw passcodeRequired=false.)
9. Permissions: Contacts (picker only), Scan (camera allow/deny/revoke), Profile photo (photos). Wording of each prompt.
10. Push: More > Turn on phone alerts: prompt wording, allow, then deny path. Delivery stays NOT RUN (server flag off).
11. Shortcut: More > Automatic tracking walkthrough; paste a synthetic message from docs/momo-ingest-contract.md only.

Needs your explicit yes first (loses data): O8 clock +1 day, O9 sign out with pending entry, O10 user switch, O11 expired session, O14 delete and reinstall, backup restore.
