# Decisions

Choices made in Rounds 1 and 2a (membership core). Change one only by editing this file and the code together.

## 1. React Native Firebase, not the Firebase JS SDK

`@react-native-firebase/*` gives native Play Integrity App Check, reliable FCM tokens and background message handling, which SOS and App Check need on Android. The JS SDK has no native App Check provider for Android. Cost: development builds and a `google-services.json`. All access sits in `packages/shared/src/firebase.ts`.

## 2. npm workspaces

One lockfile, no extra tool. Workspaces: `apps/*`, `packages/*`, `functions`, `firebase` (rules tests). Expo SDK 58 configures Metro for monorepos. pnpm was not used because React Native tooling needs a hoisted `node_modules` there anyway.

## 3. Managed Expo prebuild; `android/` is generated and ignored

Config lives in `apps/*/app.config.ts` and config plugins. Contributors never merge native files. Custom native code (usage stats, later) goes in a local Expo module or config plugin. If a bare workflow is ever needed, that is a new decision.

## 4. Stable application ids

`org.workboxlab.kinwren.parent` and `org.workboxlab.kinwren.child`. The id is the identity for Firebase, App Check and Play, so it must not change after a release. They are placeholders chosen by the maintainers; the owner may replace them once, before any release.

## 5. Membership documents, not custom claims, for access

`families/{familyId}/members/{uid}` holds the role. Rules read it on every request, so deleting it revokes access immediately. Custom claims refresh in up to an hour. Cost: one read per rule evaluation; rules stay within the 10-document `get()` limit.

## 6. Roles are written only by Cloud Functions

Clients cannot create or edit family or membership documents, so nobody can add themselves to a family or promote themselves. See `functions/src/index.ts` (`createFamily`).

## 7. Sign-in and pairing

Parents use email and password. Children sign in anonymously and are paired by a code a parent generates and the child types **on the child's phone**, redeemed by an App Check-enforced callable. Codes are single-use, short-lived and rate-limited. Built in Round 2a as `createPairingCode` and `redeemPairingCode` (see #14). The pairing and sign-in **screens** are not built yet.

## 8. One data inventory

[DATA-INVENTORY.md](DATA-INVENTORY.md) is the source for privacy text, the stored-records table behind the rules, and the child card. `packages/shared/src/capabilities.ts` mirrors it and `inventory.test.ts` fails if they differ.

## 9. Android permissions are an allow-list

`scripts/android-policy.mjs` keeps **one list per app** (changed in Round 2a, see #17). Both lists are `INTERNET`, `POST_NOTIFICATIONS`, `VIBRATE`. Anything else fails the check. Microphone, camera, SMS, accessibility and VPN are rejected by name. A feature that needs a permission adds it to the inventory, the allow-list and its tests in the same change.

## 10. Local checks only

`npm run check` is the gate. The three template workflows in `.github/workflows` are untouched and not used as a check. They trigger on pushes to `main`, pull requests and `v*` tags, so they will run on GitHub unless the owner disables Actions for the repository or removes the files. Do not push `v*` tags. `site/` is the unmodified template for the same reason: changing it would trigger `pages.yml`.

## 11. Functions do not import the workspace package

`functions` deploys on its own and cannot resolve `@kinwren/shared`. Round 1 repeated the few shapes it needed. Round 2a resolves the follow-up in #13.

## 12. Emulator ports

Auth 19099, Firestore 18080, Functions 15001, UI 14000, chosen to avoid common local collisions.

## 13. Functions and rules keep mirrored values, and a test compares them (review finding F8)

Options considered: (a) a build step that copies or bundles `packages/shared` into `functions/lib`; (b) keep a small mirrored file and test that it matches. Chosen: **(b)**. Reasons: the shared package imports React Native Firebase, so bundling it needs a split into a pure and a native part first; the copied values are about 60 lines of constants (roles, callable names, pairing parameters, capability ids and states, time window); and the Firestore rules cannot import anything at all, so a comparison test is needed for them either way.

- `functions/src/contract.ts` holds the functions copy. It has no imports.
- `packages/shared/src/contract.test.ts` fails if `contract.ts` differs from `schema.ts` / `capabilities.ts`, or if the allow-lists and time window in `firebase/firestore.rules` differ from the shared values.
- `firebase/tests/rules.test.ts` also builds a valid monitoring state from every id in `CAPABILITIES`, so adding a capability without updating the rules fails.
- `functions/src/index.test.ts` checks that the exported callables are exactly the names in the contract.

Upgrade to (a) when the copy grows past constants (for example shared validation functions that must not diverge), by splitting the pure part of `packages/shared` into its own package.

## 14. Pairing codes

- A parent in the family calls `createPairingCode({familyId, role})`. The role (`child` or `parent`) is stored with the code. Only a parent of that family can create a code.
- The code is 10 characters from a 31-character alphabet (no `I L O 0 1`), about 50 bits, shown as `XXXXX-XXXXX`. It is valid for **15 minutes**. Only its SHA-256 hash is stored, in `pairingCodes/{hash}`, which no client can read or write.
- `redeemPairingCode({code, displayName})` runs in one transaction that marks the code used and creates `families/{id}/members/{uid}`. The role is read from the code record. The request has no role field and any extra field is ignored.
- A parent code can only be redeemed by an email (non-anonymous) account, and a child code only by an anonymous account, so a child phone cannot become a parent. This relies on the sign-in rule in #7 (parents email, children anonymous).
- Failed redeem attempts are counted in `rateLimits`: 5 per uid and 15 per family in 15 minutes. A code creator is limited to 10 codes an hour. The counters are best effort: if a counter write fails, the caller still gets the real error.
- Codes and counters carry an `expireAt` field. `firebase/firestore.indexes.json` declares a Firestore TTL policy on it, so used and expired codes are deleted by Firestore, normally within about a day after `expireAt` (TTL deletion is not immediate). A code stops working at its 15-minute expiry whether or not it has been deleted. The TTL policy is not exercised by the emulator.
- Limits: the per-uid counter does not stop an attacker who can create many anonymous accounts. App Check is the control for that, and it is not proven by the local tests. Unknown codes are only counted against the uid, because no family is known.

## 15. Member removal

`removeMember({familyId, memberUid})` is callable by a parent of that family only. A child cannot remove anyone, including themselves.

1. In one transaction: delete the member document, unless that would leave the family with **no parent** (the last parent cannot be removed, and a parent cannot remove themselves if they are the last). Rules read the member document on every request, so access ends at this point.
2. Then delete: the member's `users/{uid}/devices` records, everything under the member document (monitoring state, activity, and the planned `location` documents), alerts in `families/{id}/alerts` whose `childUid` is the member, and the member's unused pairing codes.

Cleanup is repeatable. If it stops half way, calling again finishes it and reports `removed: false`. Device records are only deleted by the call that removed the member document, so a parent cannot use a repeat call to delete records of someone who is not in the family.

Known limits: a removed parent's device records are deleted for **all** their families, not only this one (records are per user, not per family); their app writes the record again at next sign-in. The Auth account is not deleted and refresh tokens are not revoked, so the removed person can still sign in but sees nothing. `location` and `alerts` are reserved paths: no feature writes them yet, and the cleanup is tested with seeded documents.

On the child phone, `packages/shared/src/membership.ts` watches the member document. When it disappears, or a read returns permission-denied, it stops registered monitoring tasks, clears registered local state, removes this phone's notification token and signs out, then shows a plain message. Remembering the family across app restarts is not built yet (no storage dependency); until then the guard covers the running session.

## 16. Rules bound what a child device can write

- `activity`: `kind` 1 to 40 characters, `at` within 24 hours before and 5 minutes after server time, and `data` limited to the keys `code`, `reason`, `count`, `detail` with size limits (at most about 400 characters in total). Unknown keys, nested values and long strings are denied. Later features add their own keys with tests.
- `monitoring/state`: `capabilities` may only use the ids in `capabilities.ts`, each set to `off`, `on` or `not_available`; `updatedAt` follows the same time window.
- The window allows a phone that was offline for up to a day to sync. An event queued for longer is rejected and lost.
- Rules cannot rate-limit. A child device can still write many small valid events. This is bounded per document but not per hour. A function-side path is needed if that matters.
- State is still self-reported by the child device, so the parent app must not treat it as proof that a feature is working.

## 17. Permission allow-list is per app

`ALLOWED_PERMISSIONS` is an object with a list for `parent` and one for `child`; `checkPermissions(list, app)` throws for an unknown app. The parent list can never contain location or foreground-service permissions: a test checks the names, and `npm run prebuild:check` checks the generated manifest. The child app gets no location permissions in Round 2a. They are added with the location feature, together with the Play declaration work.

## 18. Notification token records

One record per phone at `users/{uid}/devices/{deviceId}`. The id is the part of the FCM token before the colon, which normally survives a refresh, so a refresh overwrites the record. This is an undocumented token format and is marked as a shortcut in `deviceTokens.ts`; check it on a real device. On sign-out the app deletes its own record, then invalidates the token. Other phones of the same user keep their records. Sending is not built.
