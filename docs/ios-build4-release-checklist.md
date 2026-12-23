# iPhone release checklist: version 1.0.0, build 4

For OneLedger (`me.oneledger.app`, App Store Connect app 6846672560). Work from top to bottom.
Tick a box only when you have seen the result yourself. **(Owner)** marks a step that needs the
owner's sign-in or decision.

| Fill in | Value |
|---|---|
| Release commit (full SHA) | |
| Web commit live in production | |
| EAS build ID | |
| Build number | 4 |
| Checked by, date | |

## 1. Freeze

- [ ] All fixes for this build are merged into `main`.
- [ ] Write the full SHA above. Build, web and tests all use this one commit. `release/ios-1.0-rc` is out of date: do not build from it.
- [ ] Tag it: `git tag ios-1.0.0-4 <sha>` and push the tag. (Owner approves the push.)
- [ ] Anything merged later waits. If a fix must go in, choose a new commit and start again from section 2.

## 2. Checks on that commit

- [ ] GitHub shows green for **CI**, **Mobile App** and **Security**. Open each run: a skipped job is not a pass.
- [ ] In `oneledger-mobile`, on a clean checkout of the commit:

```sh
git status --short        # must print nothing
npm ci
npm run typecheck && npm run lint && npm test -- --ci
node --test plugins/tests/native-actions.check.cjs plugins/tests/system-actions.check.mjs
npx expo-doctor
```

- [ ] `app.json` says version `1.0.0`, `ios.buildNumber` `4`. The number is not raised for you (`appVersionSource` is `local`). Apple accepts each number once: after a failed upload that Apple received, use 5.
- [ ] `eas.json`, `production` has `ONELEDGER_IOS_ACTIONS=1` and `EXPO_PUBLIC_PUSH_ENABLED=true`. To ship without Siri actions and widgets, remove the first one **before** freezing.
- [ ] The database and the website this build needs are ready to go live (section 6).

## 3. Signing (Owner, once for this build)

Build 4 adds two things Apple has not signed before: the widget `me.oneledger.app.budget` and the App Group `group.me.oneledger.app`.

- [ ] In the Apple Developer account, accept any waiting agreement.
- [ ] Run the first build **in a terminal, signed in with the Apple Account**, not from the GitHub workflow. EAS does not create or link App Groups when it signs in with an API key, and the workflow cannot ask for a sign-in.

```sh
cd oneledger-mobile
npx eas-cli@latest whoami
npx eas-cli@latest build --platform ios --profile production --message "1.0.0 (4) <sha>"
```

- [ ] Answer **yes** to "Do you want to log in to your Apple account?" and let EAS manage the certificate and profiles. If it asks to reuse a profile made before this build, choose a new one for `me.oneledger.app` and `me.oneledger.app.budget`.
- [ ] Before the upload starts, EAS shows credentials for three targets: `OneLedger`, `OneLedgerActions`, `OneLedgerBudget`.
- [ ] Then check [Identifiers](https://developer.apple.com/account/resources/identifiers/list):

| Identifier | Must have |
|---|---|
| `me.oneledger.app` | Push Notifications, In-App Purchase, App Groups → `group.me.oneledger.app` |
| `me.oneledger.app.actions` | Nothing extra |
| `me.oneledger.app.budget` | App Groups → `group.me.oneledger.app`, and Data Protection → Complete |

If the build stops with "provisioning profile doesn't include the … entitlement", correct that row by hand, run `npx eas-cli@latest credentials -p ios`, remove that target's profile, and build again. Do not set `EXPO_NO_CAPABILITY_SYNC`.

## 4. Build

- [ ] The build page on expo.dev says **Finished**, and shows the commit from section 1 with no uncommitted changes.
- [ ] Copy the build ID above. Download the `.ipa` and check it (Mac):

```sh
unzip -q OneLedger.ipa -d ipa && cd ipa/Payload/OneLedger.app
plutil -p Info.plist | grep -E 'ShortVersion|CFBundleVersion|NonExempt'
ls PlugIns                                   # OneLedgerActions.appex, OneLedgerBudget.appex
codesign -d --entitlements - .                       # aps-environment production, the App Group
codesign -d --entitlements - PlugIns/OneLedgerBudget.appex   # the App Group, NSFileProtectionComplete
```

- [ ] Both extensions show the same version and build number as the app.

The Data Protection line matters most: without it the budget could be read on a locked iPhone. If it is missing, do not send the build to anyone.

## 5. Upload (Owner)

- [ ] `npx eas-cli@latest submit --platform ios --profile production --id <build ID>`. This sends it to App Store Connect. It does not submit it to App Review.
- [ ] Wait for Apple's processing email. Read any warning in it.
- [ ] TestFlight shows **1.0.0 (4)**, ready to test. Answer the encryption question if asked (section 9).

## 6. Website and server (Owner approves each)

- [ ] Database changes are live before the web version that needs them.
- [ ] The website runs the commit from section 1. Write the old deployment's address down first: it is the way back.
- [ ] Supabase, Authentication → Email → code length is 6, changed at the same time as the web deployment. Build 3 cannot type a 6-digit code; the link in the email still works there.
- [ ] A new sign-up works on the web and in build 4.

## 7. Test on a real iPhone

- [ ] Install build 4 from TestFlight and run every mandatory test in the device test register.
- [ ] A simulator cannot show these. Look at them on the iPhone:
  - Left to spend is off until you turn it on. With amounts on, lock the phone: the Lock Screen, Today View and StandBy show no amount until you unlock.
  - Turn on Hide amounts: the widget says "Hidden in OneLedger". Do it again in Airplane Mode after closing and reopening the app.
  - Sign out: the widget says "Tap to turn on".
  - Each Siri phrase, Control Center button, Lock Screen button and Home Screen quick action opens the right page after Face ID, and never pays or saves by itself.
- [ ] A failure that blocks release means a new commit and a new build number. Go back to section 1.

## 8. Read back before submitting (Owner)

Open each page in App Store Connect again and read what is saved, not what was typed.

- [ ] Version page: build **4** is attached. Release is **manual**.
- [ ] Description, pictures, support and privacy addresses, countries, and age rating.
- [ ] All six subscriptions are attached to this version, each with a picture, text and the right countries.
- [ ] Reviewer sign-in works on a phone that has never had OneLedger.
- [ ] The notes describe the Siri actions, controls and widgets, and say this correctly: *"The Left to spend widget is off by default. When a person turns it on, it shows the amount left in their budget. iOS hides it while the iPhone is locked, and it is cleared at sign-out. The other widgets and controls only open a page in the app and show no amounts."*
- [ ] App Privacy answers match the privacy policy.
- [ ] The owner says yes. Then submit.
- [ ] While Apple reviews, change no server switch, price or website text.

## 9. The encryption question (Owner answers)

The app tells Apple `ITSAppUsesNonExemptEncryption = false`. Whether that is right is the owner's answer, not the engineer's. The facts:

| Where | What | Who supplies the encryption |
|---|---|---|
| Talking to the server | HTTPS | iOS |
| Records kept on the phone | SQLCipher, an open-source library built into the app. AES-256. The key is 32 random bytes in the iPhone's Keychain | SQLCipher's own code calls iOS (CommonCrypto) for AES, key derivation and hashing. It does not bring its own copy |
| Sign-in details | iPhone Keychain | iOS |
| Identifiers and one-way codes | SHA-256 and random numbers (`expo-crypto`) | iOS |
| Also inside `expo-crypto`, not used by OneLedger | AES-GCM | iOS (CryptoKit) |

- No encryption was invented for OneLedger. All of it is a published standard.
- Its purpose is to protect the person's own records and connection. It is not a messaging, VPN or security product.
- Apple says an app that uses only encryption inside iOS needs no documents. One that uses a standard algorithm **not** supplied by iOS needs a French declaration if it is sold in France. France is not one of the five chosen countries. Ask again before adding it.
- Apple also says exempt apps may still owe a yearly self-classification report to the US government. Ask an adviser if unsure.

Read: [Apple's rules](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations) and [which documents are needed](https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption/).

- [ ] The owner has read this and confirms the answer. Date: ________

## 10. After approval, and going back

- [ ] Release by hand, only when the server and website are ready.
- [ ] For the first days look at Xcode → Organizer → Crashes, or App Store Connect → TestFlight → Crashes, every day. A page that fails now shows "Something went wrong" instead of closing the app, so Apple does not count it. Ask support to pass on every report of that page.

| Problem | Way back |
|---|---|
| Found before upload | Do not upload. Fix, new commit |
| Found in TestFlight | Expire the build in TestFlight. Fix, build number 5 |
| Found during review | Remove from review in App Store Connect |
| Approved, not released | Do not release it. It stays private |
| Already released | Apple cannot put an old build back. Send a fixed build and ask for an expedited review; if it is serious, remove the app from sale meanwhile |
| Website | Point production to the deployment written down in section 6, and put the code length back with it |
| Database | Leave additive changes in place: the older website works with them. Never undo them by hand |
| Phone alerts | Run `supabase/scheduling/deactivate_push_notifications.sql` |
| Siri actions or widgets | They cannot be turned off from the server. Remove `ONELEDGER_IOS_ACTIONS` from `eas.json` and send a new build |
