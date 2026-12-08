# Decisions

Choices made in Round 1. Change one only by editing this file and the code together.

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

Parents use email and password. Children sign in anonymously and are paired by a code a parent generates and the child types **on the child's phone**, redeemed by an App Check-enforced callable. Codes are single-use, short-lived and rate-limited. Not built in Round 1; documented in [PRODUCT.md](PRODUCT.md).

## 8. One data inventory

[DATA-INVENTORY.md](DATA-INVENTORY.md) is the source for privacy text, the stored-records table behind the rules, and the child card. `packages/shared/src/capabilities.ts` mirrors it and `inventory.test.ts` fails if they differ.

## 9. Android permissions are an allow-list

`scripts/android-policy.mjs`: `INTERNET`, `POST_NOTIFICATIONS`, `VIBRATE`. Anything else fails the check. Microphone, camera, SMS, accessibility and VPN are rejected by name. A feature that needs a permission adds it to the inventory, the allow-list and its tests in the same change.

## 10. Local checks only

`npm run check` is the gate. The three template workflows in `.github/workflows` are untouched and not used as a check. They trigger on pushes to `main`, pull requests and `v*` tags, so they will run on GitHub unless the owner disables Actions for the repository or removes the files. Do not push `v*` tags. `site/` is the unmodified template for the same reason: changing it would trigger `pages.yml`.

## 11. Functions do not import the workspace package

`functions` deploys on its own and cannot resolve `@kinwren/shared`, so `functions/src/family.ts` repeats the few shapes it needs (marked with a `shortcut:` comment). Bundle the shared package into `functions/lib` when a second function needs it.

## 12. Emulator ports

Auth 19099, Firestore 18080, Functions 15001, UI 14000, chosen to avoid common local collisions.
