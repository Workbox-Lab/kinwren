# Android test plan

Manual steps for a person with a real Android phone (or an emulator image) and a Firebase project of
their own. **None of the sections below has been run.** Every "Result" cell is empty on purpose: the
person who runs a step fills it in. The automated checks (`npm run check`) do not replace these
steps. They do not run the apps, App Check with Play Integrity, deployed Cloud Functions or
Firebase Cloud Messaging.

Status of this file: written in Round 2a (membership core). Later rounds add sections for location,
SOS and check-ins.

## Before you start

- A Firebase project set up as in [SETUP.md](SETUP.md), with Authentication (email and anonymous),
  Firestore, Functions deployed (`createFamily`, `createPairingCode`, `redeemPairingCode`,
  `removeMember`), the rules from `firebase/firestore.rules` and the indexes file deployed (it
  declares the TTL policy).
- App Check configured for the debug provider (development builds) or Play Integrity (release builds).
  Note which one you used in each result.
- A parent account (email and password) and a family created with `createFamily`.
- **Not built:** sign-in, create-family, pairing and member screens. Until they exist, drive the
  callables with the Firebase console, the emulator UI, or a throwaway script, and use the apps only
  to observe what they do. Record how you called each function.

Record for every run: date, tester, app build, phone model and Android version, Firebase project
(emulator or real), App Check provider.

## A. Pairing

| #   | Step                                                                                                                                           | Expected result                                                                                                                                                                                             | Result (not run) |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| A1  | As the parent, call `createPairingCode` with the family id and role `child`.                                                                   | Returns a code like `XXXXX-XXXXX` and an expiry about 15 minutes ahead. In Firestore, `pairingCodes/` has one document named by a 64-character hash. The code text is not anywhere in it.                   |                  |
| A2  | Call `createPairingCode` as a signed-in user who is not a parent of that family.                                                               | Refused with a permission error. No new `pairingCodes` document.                                                                                                                                            |                  |
| A3  | On the child phone, sign in anonymously and call `redeemPairingCode` with the code (lower case, with or without the dash) and a name.          | Succeeds. `families/{id}/members/{childUid}` exists with role `child` and the name given. The code document shows `usedBy` and `usedAt`.                                                                    |                  |
| A4  | Redeem the same code again from a second phone or a second anonymous account.                                                                  | Refused with "not valid or has expired". No second member.                                                                                                                                                  |                  |
| A5  | Create a code and wait more than 15 minutes. Redeem it.                                                                                        | Refused with "not valid or has expired".                                                                                                                                                                    |                  |
| A6  | Create a code with role `parent`. Redeem it from the anonymous child account.                                                                  | Refused ("cannot be used with this account"). No member created. The code still works for an email account.                                                                                                 |                  |
| A7  | Redeem a role `parent` code from a second parent's email account.                                                                              | Succeeds with role `parent`.                                                                                                                                                                                |                  |
| A8  | Redeem a role `child` code from an email account.                                                                                              | Refused.                                                                                                                                                                                                    |                  |
| A9  | Send `redeemPairingCode` with an extra `role: "parent"` field alongside a child code.                                                          | Member is created with role `child`.                                                                                                                                                                        |                  |
| A10 | From one phone, enter six wrong codes in a row, then the correct code. Then repeat with a script that sends 30 wrong codes at the same moment. | The sixth sequential attempt and the correct code are refused with "Too many attempts". In the parallel burst only 5 are evaluated and the rest are refused. After about 15 minutes the correct code works. |                  |
| A11 | Call the functions with App Check missing or invalid (for example from a script with no token).                                                | Refused by App Check. (Only provable on a deployed project, not the emulator.)                                                                                                                              |                  |
| A12 | After a day or more, look at `pairingCodes/` and `rateLimits/`.                                                                                | Used and expired records are gone (Firestore TTL, which can lag). If they remain after several days, the TTL policy was not deployed.                                                                       |                  |

## B. Removal

| #   | Step                                                                                                                                                           | Expected result                                                                                                                                                                                 | Result (not run) |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| B1  | With the paired child phone online and the child app open, the parent calls `removeMember` for the child.                                                      | Within a few seconds the child app shows "Removed from the family" with a plain message, and is signed out. No error codes are shown.                                                           |                  |
| B2  | In Firestore after B1: look at the child's member document, `monitoring/state`, `activity`, `users/{childUid}/devices`.                                        | All gone. Alerts with `childUid` = the child are gone (none exist yet, so seed one by hand to check). Other children's data is untouched.                                                       |                  |
| B3  | After B1, try to open the child app again.                                                                                                                     | It does not show family data and has nothing to sync. It is not signed in to the family.                                                                                                        |                  |
| B4  | Put the child phone in airplane mode, remove the child, wait, then reconnect.                                                                                  | Nothing happens while offline. Soon after reconnect the child app stops and signs out. Note how long it took and whether the app had to be opened.                                              |                  |
| B5  | Remove the child while the child app is closed (swipe it away first). Open it later.                                                                           | After the app opens, the removed message appears and the phone is signed out, because the saved family id starts the watch at app start. Note the delay. Nothing family-related is shown first. |                  |
| B11 | Pair the child phone, force-stop the app, open it again without removing anyone.                                                                               | The app opens normally. It does not show the removed message and is not signed out (a cache-only "missing" reading must be ignored). Repeat in airplane mode.                                   |                  |
| B12 | With the child phone paired, cause a refused request for another reason (for example call a function with an invalid App Check token) and watch the child app. | The child app is not signed out.                                                                                                                                                                |                  |
| B6  | With one parent in the family, the parent calls `removeMember` on themselves.                                                                                  | Refused: "This is the only parent in the family. Add another parent first." The parent is still a member.                                                                                       |                  |
| B7  | With two parents, parent 1 removes parent 2.                                                                                                                   | Succeeds. Parent 2's app loses family data. Parent 1 now cannot remove themselves (as B6).                                                                                                      |                  |
| B8  | The child calls `removeMember` on another member, or on themselves.                                                                                            | Refused with a permission error.                                                                                                                                                                |                  |
| B9  | Remove a parent who had created a pairing code that was not yet used.                                                                                          | That code no longer works and its record is deleted.                                                                                                                                            |                  |
| B10 | Re-pair the removed child phone with a new code.                                                                                                               | Works as A3 with a new member record. No old data is back.                                                                                                                                      |                  |

## C. Notification tokens

Nothing is sent to these tokens in this version. This section only checks that records are kept
and removed correctly.

| #   | Step                                                                        | Expected result                                                                                                                             | Result (not run) |
| --- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| C1  | Sign in on a phone. Look at `users/{uid}/devices`.                          | One record with a token and a time. The record id is the part of the token before the colon.                                                |                  |
| C2  | Clear the app's data or trigger a token refresh (reinstall). Sign in again. | Note whether the record id stayed the same (record overwritten) or a second record appeared. This checks the shortcut in `deviceTokens.ts`. |                  |
| C3  | Sign in as the same parent on two phones.                                   | Two records, one per phone.                                                                                                                 |                  |
| C4  | Sign out on one phone using the app's sign-out that removes the token.      | That phone's record is gone. The other phone's record stays.                                                                                |                  |

## D. Permissions and data on the phone

| #   | Step                                                                                           | Expected result                                                                                                                 | Result (not run) |
| --- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| D1  | Install the parent app. Open Settings, App info, Permissions.                                  | Only notifications can be requested. No location, microphone, camera, contacts or SMS entries.                                  |                  |
| D2  | Install the child app. Open Settings, App info, Permissions.                                   | Only notifications. No location in this version.                                                                                |                  |
| D3  | Run `aapt dump permissions` (or Android Studio's APK analyzer) on a release build of each app. | Matches the lists printed by `npm run prebuild:check`. Libraries may add permissions during a full build, so record any extras. |                  |

## What this plan does not cover

Location, geofences, SOS, check-ins, background behaviour, battery, Doze and manufacturer app
killers, FCM delivery, Play Console declarations and Play approval. They belong to later rounds.
