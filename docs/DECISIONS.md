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
- Failed redeem attempts are counted in `rateLimits`: 5 per uid and 15 per family in 15 minutes. A code creator is limited to 10 codes an hour. Since the review fix (#19) the limit check and the count are **one transaction** (`consume` in `functions/src/limits.ts`): an attempt is reserved first and given back on success, so a parallel burst cannot all pass the check. Under a burst of 40 simultaneous wrong codes from one uid exactly 5 are evaluated. The refund after a success is best effort: if it fails, the counter is one too high until the window ends.
- Codes and counters carry an `expireAt` field. `firebase/firestore.indexes.json` declares a Firestore TTL policy on it, so used and expired codes are deleted by Firestore, normally within about a day after `expireAt` (TTL deletion is not immediate). A code stops working at its 15-minute expiry whether or not it has been deleted. The TTL policy is not exercised by the emulator.
- Limits: the per-uid counter does not stop an attacker who can create many anonymous accounts. App Check is the control for that, and it is not proven by the local tests. Unknown codes are only counted against the uid, because no family is known.

## 15. Member removal

`removeMember({familyId, memberUid})` is callable by a parent of that family only. A child cannot remove anyone, including themselves.

1. In one transaction: delete the member document, unless that would leave the family with **no parent** (the last parent cannot be removed, and a parent cannot remove themselves if they are the last). Rules read the member document on every request, so access ends at this point.
2. Then delete: the member's `users/{uid}/devices` records, everything under the member document (monitoring state, activity, and the planned `location` documents), alerts in `families/{id}/alerts` whose `childUid` is the member, and the member's unused pairing codes.

Cleanup is repeatable. If it stops half way, calling again finishes it and reports `removed: false`. Device records are only deleted by the call that removed the member document, so a parent cannot use a repeat call to delete records of someone who is not in the family.

Known limits: a removed parent's device records are deleted for **all** their families, not only this one (records are per user, not per family); their app writes the record again at next sign-in. The Auth account is not deleted and refresh tokens are not revoked, so the removed person can still sign in but sees nothing. `location`, `internal` and `alerts` are written by the location feature (#21); the cleanup is tested with real reports.

On the child phone, `packages/shared/src/membership.ts` watches the member document. When the server reports it gone, or the watch is refused and a server read confirms it (see #20), it stops registered monitoring tasks, clears registered local state (including the saved family id), removes this phone's notification token and signs out, then shows a plain message. The family id is saved across restarts (#19), so the watch starts at app start.

## 16. Rules bound what a child device can write

- `activity`: `kind` 1 to 40 characters, `at` within 24 hours before and 5 minutes after server time, and `data` limited to the keys `code`, `reason`, `count`, `detail` with size limits (at most about 400 characters in total). Unknown keys, nested values and long strings are denied. Later features add their own keys with tests.
- `monitoring/state`: `capabilities` may only use the ids in `capabilities.ts`, each set to `off`, `on` or `not_available`; `updatedAt` follows the same time window.
- The window allows a phone that was offline for up to a day to sync. An event queued for longer is rejected and lost.
- Rules cannot rate-limit. A child device can still write many small valid events. This is bounded per document but not per hour. A function-side path is needed if that matters.
- State is still self-reported by the child device, so the parent app must not treat it as proof that a feature is working.

## 17. Permission allow-list is per app

`ALLOWED_PERMISSIONS` is an object with a list for `parent` and one for `child`; `checkPermissions(list, app)` throws for an unknown app. The parent list can never contain location or foreground-service permissions: a test checks the names, and `npm run prebuild:check` checks the generated manifest. The child app gets the location and foreground-service permissions with the location feature (#21).

## 18. Notification token records

One record per phone at `users/{uid}/devices/{deviceId}`. The id is the part of the FCM token before the colon, which normally survives a refresh, so a refresh overwrites the record. This is an undocumented token format and is marked as a shortcut in `deviceTokens.ts`; check it on a real device. On sign-out the app deletes its own record, then invalidates the token. Other phones of the same user keep their records. Sending is not built.

## 19. Review fixes after PR #2: persisted family id and atomic rate limits

**Persistence.** The child saves its family id with `expo-secure-store` (`apps/child/src/familyStorage.ts`). Options considered: AsyncStorage (a community package outside the Expo SDK set, so a version to track), `expo-file-system` (more API than a single string needs), keeping the id on the server and reading it back after sign-in (needs a new callable, and breaks when the member document is already gone). `expo-secure-store` is the smallest official Expo module: no config plugin, no Android permission, and its values are not restored from cloud backup onto another phone. The id is not a secret, so the keystore is not the reason; the small surface is. `createFamilyStore` (pure, tested) holds it, and the lost-membership handler registers a cleaner that deletes it. At app start the child app loads the id, then `useMembershipGuard` starts the watch once Firebase Auth has restored the user. One id means one family: a phone paired to two families only guards the last one. Not run on a device.

**Later location task.** The location task is not a React component, so it calls `verifyMembership` (membership.ts) when its own write is refused. That function reads the member document from the server and signs out only when the document is missing or that read is denied. It never trusts the task's own error.

**Atomic rate limits.** `consume` checks and counts in one transaction (up to 30 attempts under contention). Redemption reserves a uid attempt before anything else and refunds it on success. A redemption blocked by the family limit is also refunded to the uid. Tests run 40 parallel wrong codes and 30 parallel code creations against the emulator.

## 20. When the child treats itself as removed

Only the watch on this phone's own member document can start removal handling, in two cases: the server (not the local cache) reports the document missing, or the watch is refused with permission-denied **and** a server read of the document is also missing or denied. A cache-only "missing" snapshot (first start, offline) is ignored. A permission-denied from anywhere else (a location write, a callable, App Check) never signs the child out on its own. Limit: a read denied for a reason other than removal (for example an App Check failure on that read) is still treated as removal. A phone that is wrongly signed out can pair again with a new code.

Listener revocation on production Firestore was not tested. The local tests prove that new reads and writes are denied after the member document is deleted (rules tests) and, in the earlier review, that an emulator listener received permission-denied at the next change. How quickly an already-open production listener is cut off is unproven.

## 21. Location and places (Round 2b)

**Owner decision (2026-12-09): no child pause.** The child app has no pause, no stop and no hidden state, and nothing restarts silently. There is **no parent on/off switch in this version**: a parent ends sharing by removing the phone from the family, and the consent text and status say exactly that (review M1). A parent remote switch is not built and would be a separate decision. Detailed activity stays parent-only, and the child app still shows monitoring and permission status. The child can still stop sharing outside Kinwren: turning off location **or notifications** for Kinwren in Android settings, or stopping the app from the Android 13+ Task Manager. In the settings cases the task notices at its next update, stops itself, writes `location: off` to the monitoring state so the parents see it, and stays stopped until the child opens Kinwren and starts it again. A Task Manager stop ends the process without running our code, so nothing is written: the parent sees the last position ageing (greyed after 15 minutes, "may be off" after 60) and nothing restarts silently. Notifications count because without the permission Android does not show the sharing notice in the drawer, and the notice is what makes sharing visible; the text does not claim the notice cannot be hidden.

**Writes go through a function, not Firestore rules.** The child calls `reportLocation`. Rules deny every client write to `location/latest`, `places`, `alerts` and `internal`. Reasons: rules cannot count writes (the per-child limit), cannot read the places to decide a transition, and cannot send FCM. The function reads the member document on every call, so a removed child is refused on the next call, then spends one attempt of the limit (20 per 10 minutes per child, one transaction, same `consume` as pairing), validates the fix (ranges, time within 24 h back and 5 min ahead), and in one transaction replaces the single latest position, advances the place state and writes alerts. Cost: one function call per position, at most about 20 per child per 10 minutes, usually about 20 per hour.

**Latest only.** `location/latest` is overwritten. A fix older than the stored one is ignored. There is no history and no queue on the phone. Place alerts are the only record, with a 30-day TTL.

**Place transitions on the server, with hysteresis** (`functions/src/transitions.ts`, pure and table-tested): a fix with accuracy worse than 100 m is ignored; inside is within the radius; outside is the radius plus the larger of 50 m and the fix accuracy; between is neither. A change needs 2 consecutive usable fixes, a gap of more than 30 minutes cancels a half-confirmed change, and the first confirmed side for a place sets state without an alert. A moved or resized place starts over. Alert ids are `{child}_{place}_{kind}_{fixTime}` and written with `create`, so a repeat cannot add a second alert. An alert confirmed by a fix more than 10 minutes old is marked `late`. Radius 150 to 2000 m, at most 10 places per family (counted inside a transaction in `savePlace`).

**FCM.** After the transaction commits, `notifyParents` sends one high-priority multicast to every token of every parent in the family, and deletes tokens FCM reports as unregistered or invalid. A failure to notify never fails the position report. Notifications use the default Android channel: creating a high-importance channel needs a native module (`expo-notifications` adds boot and wake permissions) and is parked, so the parent can mute or lower the default channel. FCM acceptance is not display.

**Background task** (`apps/child/src/locationTask.ts`, decisions in `packages/shared/src/locationSharing.ts`): before every write it reads the persisted family id and the persisted task guard (`kinwren.locationSharing`), and they must match; it needs a signed-in user (waiting for Firebase Auth to restore after a cold start); it re-reads the OS permissions, location and notifications (approximate-only counts as not granted); and it reads the member document from the server and runs the lost handler when it is missing or denied. A `permission-denied` from `reportLocation` triggers the same server read and signs out only if the member is really gone (#20). `resource-exhausted` and network errors keep the task running. There is no in-memory family id fallback. The task also runs these checks with no samples when Expo reports an error, so a revoked permission stops it. A headless start calls `initFirebase` itself, because App Check is otherwise set up only by the layout.

**Foreground service.** `expo-location` with `foregroundService` (title says Kinwren is sharing the location with the family), balanced accuracy, **time interval only** (every 3 minutes, `distanceInterval` 0), `killServiceOnDestroy: false`. A distance filter is not used because Android needs the time and the distance to both pass before it delivers an update: a child who walks into a place and then stops would give only one inside fix, and the server needs two in a row (review follow-up 1). Cost: about 20 fixes an hour even when the phone is still, so a little more battery; the server limit of 20 per 10 minutes is far above this. `transitions.test.ts` covers arriving and then standing still. Started only from a user action or while the app is open (Android 14 does not allow starting it from the background). At most one start attempt per time the app comes to the front. A start that throws clears the task guard and the Location screen says Android refused. `RECEIVE_BOOT_COMPLETED` is blocked in the child manifest, so the service does not come back after a restart until the child opens the app; the Location screen then resumes it if the guard is still set.

**Permissions.** Child only: `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`. minSdk 26 and target SDK 36 are checked by `validate:android`. The `foregroundServiceType="location"` entries come from the `expo-location` library manifest (merged by Gradle, so not visible in the prebuilt manifest), and `validate:android --prebuild` checks that the library declares them. The order shown to the child is notice, notifications, location, "Allow all the time" (Android sends the child to Settings), then Start sharing.

**No map SDK.** The parent map draws children and place circles on a plain square (`plot` in `locationView.ts`) and opens `geo:` links in the parent's own map app. A map SDK needs a Google Maps API key and sends tile requests to a third party, which PRIVACY.md would have to name. Upgrade when the owner wants streets in the app.

**Stale and best effort.** Positions are never labelled live. Age is always shown; after 15 minutes the card is greyed and says it may be out of date; after 60 minutes it says the phone may be off.

**Parent removal.** The parent app runs the same membership guard as the child (`useMembershipGuard` in its root layout). When the parent's member document is gone, it clears the saved family id (`kinwren.familyId` on the parent phone), removes the notification token, signs out and replaces the screens with a plain message, which unmounts and so stops the map, places and alerts listeners. Tested in `familyStore.test.ts`; not run on a device.

**The parent screens were missing when this was written and are built in Round 3a (#22). The child screens are still missing.**

## 22. Parent sign-in, family creation and recovery (Round 3a)

**`createFamily` is limited and email-only.** It needs a password sign-in (checked from the token's `sign_in_provider`, not from the request) and allows 10 families per uid per hour, counted with the same `consume` transaction as pairing. An anonymous account or another provider enabled in the console is refused. `redeemPairingCode` now accepts a parent code only from a `password` account and a child code only from an `anonymous` one, so another provider cannot redeem either (review F-11). `Caller` carries the provider string instead of an `anonymous` flag.

**Recovery rule (option a from the Round 3 plan review).** `createFamily` and a parent-code redeem also write `users/{uid}/families/{familyId}` (owner-read, function-write, rules-tested). The parent sign-in flow reads it from the server when the phone has no saved family id (reinstall, new phone, cleared data) and restores the id. `removeMember` deletes the pointer for that family. A failed lookup shows "try again" and never "create a family", because creating a second family would orphan the first. Alternatives: a `myFamilies` callable (a new function for the same data), or a server cap of one family per account with no recovery (leaves a parent with no way back). Cost: one small record per parent, listed in DATA-INVENTORY and PRIVACY. A parent in several families gets the newest one restored (one family is shown at a time).

**The parent email stays in Firebase Auth.** It is never written to Firestore. The app reads it from Auth to show "Signed in as".

**Sign-out, account switch and removal use one clearing path.** `handleSignOut` clears the saved family id, stops monitoring tasks, removes the notification token while still signed in, then signs out. A failing step never stops the next. Two review fixes (PR #5):

- **Token removal is time-limited (5 s).** A Firestore delete does not finish while the phone is offline, so an unbounded wait would never reach `signOut`. The step now counts as failed after 5 s and sign-out goes ahead, offline included. The token record then stays until the next sign-in or removal (DATA-INVENTORY). `handleMembershipLost` has the same limit. The recovery-failed screen also has a Sign out button.
- **Recovery is suppressed during sign-out.** `signOutAndClear` sets a flag (`signOutGate`) before `handleSignOut`. The recovery step (`runRecovery`) checks the flag at the moment it would save the family id, so a pointer read that answers during sign-out cannot write the cleared id back. The flag clears when the auth state moves off that account, or when `signOut` itself failed. Not timing-based: the check happens at the write. `removal` (`handleMembershipLost`) does not use the flag; it relies on the removed parent's pointer already being deleted, and a leftover pointer can loop (follow-up).

Tested as pure functions (`signOutGate.test.ts`, `membership.test.ts`), including a full sequence with a real family store. The React hook itself and a device run are not tested. Removal (`handleMembershipLost`) keeps its own order (tasks first), because stopping a background task matters most there. After removal the parent sees wording for a parent ("Your account was removed from this family"), and a "Sign in again" button clears the message. `useMembershipGuard` now returns `{ message, dismiss }`.

**Routes are gated in the root layout** with `Stack.Protected`, driven by the pure `parentRoute` decision (loading, sign-in, recovery-failed, family-setup, app). An anonymous or non-email user counts as signed out. `index.tsx` is reachable only inside the signed-in guard.

**Codes.** The parent app makes child codes only. There is no second-parent join screen. The code is held in screen state only, shown with a countdown from the server's expiry time, dropped when it expires or the screen loses focus, and never saved or logged. A parent code can still be made through the callable and redeemed by an email account, but no screen does either.

**Error text.** `friendlyError` maps Auth and callable codes to fixed text. A wrong password and an unknown email give the same message. A password-reset request for an unknown email looks the same as a known one. Raw server text is never shown.

**Not changed.** `useMonitoringState` still returned `account: 'on'` in this round; Round 3b changed it (decision 22). No Android permissions were added.

**Not proven.** Nothing here ran on a device. The wrapper tests use the function's `run` method with the Firestore emulator: App Check, token verification and the deployed region are not covered.

## 22. Child entry and states (Round 3b)

**Routes.** The child root layout gates screens with `Stack.Protected` from one pure function, `childRoute`: loading, unpaired (notice and code entry), paired (tabs), removed (message and "Enter a new code") and signed-out (saved family id but no sign-in; "Enter a new code" clears local family state with the same clearing path as removal). `index.tsx` stays a redirect inside the paired group only.

**Account line.** `useMonitoringState` derives `account` with `accountCapability`: on only when signed in and a family id is saved. The SOS and check-in lines are unchanged and belong to the SOS round. The tabs, including SOS, are unreachable while unpaired.

**Errors.** `not-found` gives one message for wrong, used and expired codes. `resource-exhausted` gives a 15-minute wait message. Any other failure (offline, App Check, permission, unknown) never calls the code wrong and says a parent can check the list and make a new code. A callable failure never runs the removed handler (#20).

**Residual, not built.** A redeem can succeed on the server and be lost before the id is saved. Uninstall loses the anonymous sign-in and leaves a member that never reports. Only a parent removing that member and making a new code fixes it. Unpaired anonymous accounts keep a token record. App Check is not proven by any local test.

## 23. SOS, pick-up and I'm OK: server and parent side (Round 4a)

**Transport: a callable, not child-written documents.** The child calls `sendSignal` with `kind` `sos`, `pickup` or `ok`; a parent calls `ackSignal`. A callable does not queue offline (Firestore queues document writes, not callables), so there is no offline queue in this PR and nothing claims one. The durable queue on the phone is 4b. Child-written signal documents were rejected: rules cannot rate limit, dedupe a repeat or send FCM, Firestore writes are not covered by the callables' App Check, and a trigger would add its own at-least-once dedupe. Same pattern as decision 21. All signals and alerts are written by functions; rules deny every client write.

**Idempotency before the rate limit.** The phone makes up the id (16 to 64 letters, digits, `_`, `-`). The status document is `members/{child}/signals/{id}`, so the id is per child. Order in `sendSignal`: shape, child membership, existing id (a repeat returns the stored state and consumes nothing; a different kind for a known id is `failed-precondition`; see the retry rule below), press time within 24 hours back and 5 minutes forward, one counted attempt, then one transaction that rechecks membership and creates the records. A parallel duplicate that loses the race refunds its attempt. Limits per child and kind per hour: 5 SOS, 5 pick-up, 20 I'm OK. A limit that blocks a real SOS is worse than a duplicate, so the numbers are generous for a human and the child (4b) shows the existing status on `resource-exhausted`. No "merge a second press into the open SOS" logic: a second press with a new id is a second SOS, up to the limit.

**Constants.** `SIGNAL` in `functions/src/contract.ts` mirrored in `packages/shared/src/schema.ts`, compared by `contract.test.ts`: id lengths, limits, `holdMs` 2000 and `cancelWindowMs` 5000 (used by the child app in 4b), `unacknowledgedAfterMs` 5 minutes, TTLs (SOS 30 days, I'm OK 7 days), `pushTtlMs` one hour, and the channel id `sos_v1`. The same test checks that the parent plugin uses that channel id and that every collection group with an `expireAt` (`alerts`, `signals`, `rateLimits`, `pairingCodes`) has a TTL override. `signals` is new.

**Records.** `members/{child}/signals/{id}`: kind, status (`accepted`, `acknowledged`, `cancelled`), press and receive times, ack time, safe time, `pushAttempted`, `expireAt`. The child and parents read it. No coordinates, no parent identity. Parent alert: `alerts/sig_{child}_{id}` with `type` (`sos`, `pickup`, `ok`). The `sig_` prefix keeps a child-chosen id from colliding with a place alert id. A parent alert with no `type` is a place alert and the parent app treats it so; place alerts are not rewritten. The alert `at` is the press time, so the feed sorts by it.

**Position.** For an SOS the function reads `location/latest` and `monitoring/state` inside the transaction and copies the position, its age at press time and the sharing state into the parent alert. The request is never read for coordinates (a test sends some and checks they are ignored). No stored position gives `locationState: 'none'`. This is a new retained position (30 days) and is listed in DATA-INVENTORY.md and PRIVACY.md.

**Push policy.** SOS and pick-up push on the SOS channel. I'm OK is stored and shown, not pushed, so parents are not spammed and one channel is enough. Text: name, kind, how long ago, "not an emergency service" for SOS; no coordinates. FCM `priority: high`, `ttl` one hour, `android.notification.channelId: sos_v1`, data `type`, `familyId`, `alertId`, `signalId`, `childUid`, `at`. `pushAttempted` is true when FCM accepted the push for at least one parent phone (`sent > 0`). Zero tokens and all-fail give false, and the child is never told how many parent phones exist. A failed push never fails the stored write. Messages say "stored" and "sent to FCM", never that parents "have been alerted".

**No escalation.** Nothing is re-sent when nobody acknowledges. After 5 minutes the parent's Alerts tab says "Not acknowledged yet" and tells the parent to call. A scheduled re-notify is an owner decision and out of scope.

**Acknowledgement.** The first acknowledgement wins (transaction); a repeat or a second parent returns the stored state with `changed: false`. Which parent is kept on the parent-only alert (`ackBy`), never on the child-readable status document. The child sees "a parent". An I'm OK cannot be acknowledged.

**I'm safe.** An `ok` with `resolvesId` marks the followed signal and its alert safe. A not-yet-acknowledged signal becomes `cancelled`; an acknowledged one stays acknowledged with a safe time. It creates no alert of its own and sends no push. The child's local cancel window (4b) is separate: before send, no network.

**Parent app.** Android 13 and later need a runtime request for `POST_NOTIFICATIONS`. `requestPermission` in React Native Firebase is a no-op on Android, so the app uses `PermissionsAndroid` (no new library, the permission was already declared). The request runs once per launch when not granted; the Alerts tab always shows the state with a button (ask again, or Android settings after `never_ask_again`). It cannot detect a muted system setting or a muted channel. The foreground banner, tap routing and cold-start handling use `onMessage`, `onNotificationOpenedApp` and `getInitialNotification`; routing and wording are pure functions with tests (`notificationRouting.ts`, `alertsModel.ts`). Open SOS come from a second query (`type == sos` and `status == accepted`, two equality filters, no composite index) and are pinned above the newest 50. Pickups are not pinned.

**Channel.** FCM does not create channels, and without one Android shows the push at default importance. `apps/parent/plugins/withSosChannel.js` is a small Expo config plugin that adds a Kotlin function to `MainApplication` creating `sos_v1` ("SOS and pick-up alerts", `IMPORTANCE_HIGH`, vibration). No library (`expo-notifications` and Notifee were not installed or evaluated further), no permission. Importance is fixed once a phone has created the channel and the user can change it, so a different behaviour needs a new id (`sos_v2`) and a new push. `npm run prebuild:check` fails if the generated `MainApplication.kt` lacks the channel. Place alerts keep FCM's default channel.

**Android permissions: no change.** `ALLOWED_PERMISSIONS` is untouched and no named exception was needed. Merged release manifests from a real Gradle `:app:processReleaseMainManifest` (Java 21, Android SDK 36), requested permissions only:

- Parent: `ACCESS_NETWORK_STATE`, `INTERNET`, `POST_NOTIFICATIONS`, `USE_BIOMETRIC`, `USE_FINGERPRINT`, `VIBRATE`, `WAKE_LOCK`, `com.google.android.c2dm.permission.RECEIVE`, `com.google.android.providers.gsf.permission.READ_GSERVICES`, and the app's own `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`. No location, no foreground service.
- Child: the same, plus `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION`.

`ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `USE_BIOMETRIC`, `USE_FINGERPRINT`, the c2dm and gsf entries come from libraries (messaging, auth, app-check) and are outside the prebuild allow-list check, as PRIVACY.md already warns. They were not added by this round; no dependency changed. The debug variant additionally merges `SYSTEM_ALERT_WINDOW` for the dev client; the release manifest does not have it.

**Removal.** `removeMember` now also counts and deletes the child's `signals` (under the member document, covered by `recursiveDelete`) and the child's alerts of every type (already queried by `childUid`). `RemoveMemberResponse.deleted` gains `signals`.

**Test route before the button exists.** `scripts/fire-test-sos.mjs` runs the same `sendSignal` code for a child of your own project, so a person can see the heads-up, tap and acknowledge on a real parent phone (TEST-PLAN-ANDROID.md section H). It is a dry run unless `--confirm`, writes a real alert into the named family and is not part of either app.

**Child side unchanged.** The SOS tab still says it is not available, `useMonitoringState` still reports `sos` and `checkIns` as `off`, and the capability texts (`When you press SOS, your parents are alerted.`) are unchanged because the inventory test ties them to the transparency card. Their wording over-promises and is rewritten with the button in 4b.

**Not proven.** Nothing ran on a device: not the FCM heads-up, the channel importance, the permission dialog, tap routing from a closed app, App Check on the new callables, the TTL policies or delivery under Doze and battery savers. A force-stopped parent app gets no push.

**Retry re-push (hardening after PR #7).** A repeat of a stored SOS or pick-up is not always silent. If the signal is still `accepted`, its `pushAttempted` is false and fewer than `pushTtlMs` (one hour) have passed since `receivedAt`, the retry pushes to the parents again and updates the flag. That finishes a first call that died between the commit and FCM, or one made before any parent phone had registered. Nothing else changes: the retry creates no record, uses no rate-limit attempt, and repeats of an `ok`, an acknowledged, a cancelled or an older-than-one-hour signal send nothing and return the stored state. Zero tokens and all-fail still report `pushAttempted: false`, and the next retry inside the hour tries again. **Accepted limit:** if the first push reached FCM but the flag update failed, or two retries run at once, parents can get a second notification inside that hour. A claim document would close it; not worth the writes now. The push text says "pressed N min ago" from the retry time, so it stays truthful.

**One id, one kind.** Reusing an id with a different kind (for example an `ok` id for an SOS) is `failed-precondition` and creates nothing, so a client bug cannot be told "accepted" for the wrong record.

**Tests added.** The in-transaction child recheck (a child removed after the first read is denied, leaves no signal or alert and gets the attempt refunded), the retry cases above, and real `onCall` wrapper tests for `sendSignal` and `ackSignal` in `callables.test.ts`. App Check, the HTTP layer and ID-token verification are still not covered.

## 24. SOS, pick-up and I'm OK: the child side (Round 4b)

**Transport: a durable queue on the phone, then the callable.** Decision 23 chose a callable, and a callable does not queue offline. The child app therefore writes every press to a small queue in `expo-secure-store` (`kinwren.signalQueue`) before anything is sent, then calls `sendSignal` for what is due. The phone makes up the signal id (`sos-<time>-<random>`, 16 to 64 characters, not secret, only unique). Every try for one press uses that id, so a retry, a call that landed but whose answer was lost, and a restart before the entry was removed all end the same way: the server returns the stored state and pushes nothing new. Entries leave the queue only on success, a refusal that waiting cannot fix, a cancel before the first try, age (23 hours) or another sign-in. Not chosen: child-written signal documents (decision 23), and background sync with a new library (a new permission or dependency; the check-in must work while the app is open, and the copy says it does not send while Android has stopped the app).

**Sending starts at app start, not on a screen.** `SignalSync` is mounted by the root layout while the phone is signed in and paired. It sends once at start, each time the app comes to the front, and on a tick while an entry waits (`startSignalSync`). The SOS and Check in screens only read the queue. Review of the first PR found the sender started only by those two tabs, so a saved press waited for a tab visit after a restart; a test fails if the layout stops mounting it.

**One writer, one step at a time.** The queue store runs every change one after another and saves before it returns. The sender marks an entry "in flight" inside that same sequence, so a cancel either happens first (nothing is sent) or sees the call running and is refused. A press made while the sender is working is not lost. A failed save rejects, and the screen says the press was not saved instead of showing "saved on this phone".

**Arming.** SOS is armed by holding the button for `holdMs` (2 s). A shorter touch sends nothing. At the end of the hold the entry is written with `notBefore = now + cancelWindowMs` (5 s). The cancel window is therefore also protected from an app kill: if the phone dies during the window, the press is still on disk and is sent at the next start. "Send now" (foreground, new press) never moves `notBefore`. Cancel removes the entry only while no call has started or failed. After a failed try that call may have reached the server, so there is no cancel and the copy never says "nothing was sent". A cancel pressed before the queue answered is remembered and applied. The state machine is a pure function with a table test.

**Check-ins.** "I'm OK" is one tap (stored, no push, decision 23). "Pick me up" asks once ("Send Pick me up?") because it pushes every parent phone and an accidental tap costs a parent a scare. There is no hold for check-ins.

**Duplicates and rapid repeats.** A press of a kind that is still queued is merged into it. After it is stored, a second press of the same kind inside `REPEAT_GUARD_MS` (SOS 60 s, Pick me up 60 s, I'm OK 10 s) shows the first press instead of creating one. A press after a cancel is new. The server limits (5, 5, 20 per hour) stay the last guard. An entry refused as `resource-exhausted` ends as "not sent" with the earlier press stored.

**Size.** At most 4 unsent entries (`QUEUE_CAP`). If a fifth would be added, the oldest I'm OK goes first, then the oldest Pick me up, and an SOS last. The entry being added is never the one dropped. Serialised, a full queue with real-size ids is about 1.1 KB; the store refuses to write above 2 KB.

**Ending a press.** `permission-denied` (a removed child), `resource-exhausted`, `invalid-argument`, `failed-precondition` and `not-found` drop the entry and record why (`refused`, `limited`, `invalid`). Everything else (unavailable, deadline, internal, `unauthenticated` from App Check or sign-in not ready yet, unknown) is retried with the same id. A call that gets no answer in 15 s counts as failed. Backoff 5 s, 15 s, 30 s, 1 min, 2 min, then 5 min. Tried on a 1 s tick while an entry waits, when the app comes to the front, and at once for a new press. A queue entry from another family or another sign-in is dropped without a call.

**Sign-out and removal.** The queue registers a local-state cleaner, so `handleSignOut` and `handleMembershipLost` delete it. **A press that was never sent is lost then.** That is deliberate: the phone can no longer send for that family, and keeping the entry would send it under a later sign-in. Tested through the real handlers.

**What the child is told** (`SIGNAL_COPY`, `describeSignal`), one stage at a time and only what was confirmed: saved on this phone (with the cancel window, or the tries so far); sending; stored by the family service; a push was sent to parent phones, "that means Google accepted it, not that a parent has seen it", or no push was sent because no parent phone may be set up; a parent opened it; not opened after 5 minutes (`unacknowledgedAfterMs`, counted from the server's receipt time); not sent (cancelled, too old, over the limit, refused, not accepted, another sign-in). SOS and Pick me up always end with "Call a parent or your local emergency number now." where the child has no confirmation. The child sees "a parent", never which one and never how many phones. The state comes from the status document the phone is allowed to read (`members/{child}/signals/{id}`), or from the answer to the send call until the document is read. A document read from the cache can be older than the server; every stage claims only what that stage proved.

**"I'm safe".** Offered once the family service has stored the press (an `ok` with `resolvesId`, decision 23). Not offered while the press is only on the phone: there the button is "Cancel this, it is not sent yet". It is queued like any press. Its own state ("saved on this phone, will send when it can", then "You told your family you are safe.").

**Position.** Unchanged server rule: the server copies the last stored position into the parent alert. The SOS screen shows the age of that position, from `location/latest` (the child can read it), or that none is stored, and that sharing is off. The phone never sends coordinates with an SOS.

**Capabilities.** `sos` and `checkIns` are `built`. Their card state follows the account line: `on` while signed in, paired and not removed (the buttons exist), else `off`. The state stays on the phone like `account`; it is not written to `monitoring/state` (parents do not read it for these two). The child texts in `capabilities.ts` and `DATA-INVENTORY.md` changed together (the inventory test checks they are equal) and no longer say "your parents are alerted".

**Copy test.** `FORBIDDEN_PHRASES` (in `signalCopy.ts`) are scanned over every child string in every state, every parent alert string, the push text, the capability texts, the child notice and the source of each screen and function that shows SOS text. It catches "have been alerted", "parents are notified", "help is on the way", "guarantee", "always", "will arrive", "delivered", "your parents know" and similar. A second check rejects wording that says sharing stops only when a parent removes the phone (the corrected wording in `DISCLOSURE` is reused, not changed).

**Android permissions: no change.** The child app declares exactly the permissions it declared before this round. `npm run prebuild:check` prints the same child list (INTERNET, POST_NOTIFICATIONS, ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION, ACCESS_BACKGROUND_LOCATION, FOREGROUND_SERVICE, FOREGROUND_SERVICE_LOCATION in the config, plus VIBRATE in the manifest) and the same parent list (INTERNET, POST_NOTIFICATIONS, VIBRATE). No dependency was added, no config plugin changed. The merged Gradle manifest was not rebuilt in this round (no dependency or manifest change); decision 23 holds.

**Wrong phone clock.** The server refuses a press time more than 5 minutes ahead or 24 hours behind (`invalid-argument`), the sender ends the press as not accepted and does not retry. A hand-set clock can therefore lose an SOS; the child is told to call. Left as is (a server change); listed in PRODUCT "not promised" and TEST-PLAN I31.

**Not built and not proven.** Auto-escalation, a full-screen intent, Do Not Disturb override, an emergency-number shortcut, parent-to-child messages are out of scope. Screen-reader users can arm SOS with an accessibility action ("Send SOS (starts the 5 second cancel window)", same cancel window, announced politely when armed); not yet tried with TalkBack (TEST-PLAN I30). Nothing ran on a phone: real push heads-up, Doze, sound and vibration, the cold-start tap route, App Check on `sendSignal` and `ackSignal`, and a queue that must survive a reboot, a force stop or a killed app are unproven (TEST-PLAN-ANDROID.md section I, results empty). The device gate in section H was run by a person for H1, H4, H5 and H9 only, with the child button absent.

## 25. Android toolchain alignment (compileSdk 37, Kotlin 2.4.0)

`@react-native-firebase/auth` 27.2 pulls `firebase-auth` 25.0.0, whose Kotlin metadata is 2.4.0. Expo SDK 58 and React Native 0.88 build with Kotlin 2.2.0, which cannot read it. Both apps now set `kotlinVersion: '2.4.0'` in `expo-build-properties`, which is the same version React Native Firebase itself defaults to. No `-Xskip-metadata-version-check` or other bypass is used. Several Expo 58 modules also require `compileSdk` 37, so `compileSdkVersion` is 37 while `targetSdkVersion` stays 36 (target behaviour is unchanged). `.gitignore` now covers `google-services*.json` except `google-services.example.json`.

## 26. Design system foundation (`@kinwren/ui`)

**One new package, no visible change.** The redesign starts with `packages/ui`: tokens, themes, 16 components and 32 icons, tested under `react-native-web`. It is added beside `packages/shared/src/ui.tsx`, which stays as it is. No screen imports it, no screen file changed, and `userInterfaceStyle`, `expo-system-ui`, the `StatusBar` change and a `ui.tsx` shim are **not** part of this step (they would change what users see: a dark phone would get a dark header over white screens). They move to the shell change. The only app changes are `react-native-svg` (SDK-pinned, `npx expo install`) in both `package.json` files and the lockfile. It adds no permission but needs a new dev-client build per app before a screen can use it.

**Two personalities, one family.** The parent app keeps forest green, the child app gets teal and rounder shapes and larger body text. Neutrals, status colours, SOS red and type are shared. Light and dark both exist; the apps follow the phone later.

**Contrast is data.** Every colour pair a component draws is a row in `contrast.ts` and is tested in all four themes. `border` was darkened (the first value failed 3:1 on the background and soft primary). `sun` is decoration only and is kept out of the palette.

**Copy cannot hide in components.** Components take every visible string as a prop (a parser test enforces it). The forbidden-phrase scan now covers `packages/ui/src`, `apps/child/src`, the screens the redesign will rebuild and the gallery sample words. `home.tsx` already contains "always" and is pinned in the test until it is rebuilt.

**SOS Cancel (owner ruling).** Cancel stays a secondary-style button placed away from where the SOS button sat, and the countdown is the focal element, so a second tap on the same spot cannot cancel an SOS by accident. `armStep` is unchanged. `HoldRing` is presentation only and derives progress from props; it has no timer.

**Status cards show every qualifier.** `SignalCard` and `AlertCard` keep all lines visible until a press or alert is finished, and show both the exact and relative time. A `not_sent` press never folds, because its last line tells the child to call.

**Font scaling.** Only fixed-size chrome is capped (1.3). Body text is never capped.

**Limits.** English only. Targets are asserted on style props, not measured. Nothing ran on a phone; TalkBack, font scale on a device, dark-mode flash and real insets are unproven. The gallery is a browser rendering, compared by eye. Details: `docs/DESIGN.md`.

## 27. App shell: tabs, theme, dark mode (design PR 2)

**Four tabs per app.** Child: Home, Check in, SOS, About. Parent: Map, Alerts, Places, Family. Location, Screen time and Chat (child) and Controls and Activity (parent) lose their tab and open from rows ("Coming later" on Family and About). Every URL is unchanged. Child location sharing is not dropped: About, then Location sharing opens the same screen, with the same notice and permission steps. Not chosen: hidden tabs, because Expo Router 58 redirects a focused hidden tab to the first tab. The five screens moved from `app/(tabs)/` to `app/`, so they open with a back arrow and no tab bar.

**SOS is not touched.** No SOS screen, queue, copy or `armStep` change. The SOS tab is a raised round item that only navigates. There is no SOS shortcut on Home. `callNow` stays in the SOS screen as before (the `not_sent` fix from decision 26 applies to the component for later).

**Alerts badge.** A dot while an SOS is open, from its own `watchOpenSos` query. No count: an unseen count needs a stored marker (per-device, not Firestore) and is a later decision.

**Dark mode follows the phone.** `ThemeProvider` at both roots, `userInterfaceStyle: 'automatic'`, `expo-system-ui` for the window background, `StatusBar` auto. Because the screens not yet rebuilt cannot go dark (hard-coded colours read at load), they stay on a white scene until rebuilt, and only chrome and new screens are dark. This is a deliberate partial state, listed in `docs/DESIGN.md`. A `ui.tsx` shim was not added for the same reason.

**No new permission.** `expo-system-ui` and `react-native-svg` are native modules and need a new dev-client build per app. `npm run prebuild:check` shows the same permission lists.

**Not proven.** Nothing ran on a phone: tab bar, TalkBack, dark mode, window background flash, keyboard resize and the banner are all unverified (TEST-PLAN section J).

## 28. Child screens on the design system (design PR 3)

**What changed.** Every child screen (Home, SOS, Check in, Location, the pairing notice, About, Screen time, Chat) is built on `@kinwren/ui`. The child app has no legacy white scene left. No behaviour, queue, `armStep` or copy changed, and there is no new permission or dependency.

**SOS.** The cancel window keeps decision 26's ruling: Cancel is a secondary-style button away from where the SOS circle sat, the countdown is the focal element, and the circle is not a control while armed. The status card never folds for a press that was not sent. One short vibration when SOS arms, none on a result and no sound (a buzz on "stored" or "push sent" would read as a promise of help). There is still no SOS shortcut on Home.

**Notices.** The location disclosure and the pairing notice keep their exact wording and put the accept button last in the scrolling content. Not a pinned footer (the review's M7). Not a button that unlocks after scrolling: reaching the button already means scrolling past everything, and the screen needs no scroll tracking. A screen-reader user can still jump straight to the button. That is a limit of this choice, not solved.

**Home.** Every capability keeps its full text and who sees it on screen (the review's M8). `PRODUCT.md` is updated.

**Still to decide.** Wording for step-by-step permission help ("Step 2 of 4" and one sentence of why), and whether Android needs `softwareKeyboardLayoutMode` set to `resize` for the pairing fields. Neither was guessed.

**Not proven.** Nothing ran on a phone: hold and cancel feel, vibration, TalkBack on the hold and the arm action, font scale, dark mode, the keyboard, and the layout at 320 dp. See TEST-PLAN section K.

## 29. Parent screens on the design system (design PR 4)

**What changed.** Map, Alerts, Family, sign in, reset, create family, Controls and Activity are built on `@kinwren/ui`. Places stays legacy until its own change. No backend, rules, signal logic, acknowledge behaviour or permission changed.

**Alerts keep every qualifier.** An open alert shows every line without a tap. A seen SOS or pick-up also keeps every line (a parent still needs the position and the call line). The acknowledge button still says "A parent has seen this": it is a parent in the family, and the screen never claims help is coming. The Alerts dot is only for an open SOS (decision 27). The notification-permission state is an amber warning banner, so it cannot be mistaken for an SOS.

**Old data is shown with words, not opacity.** A stale child position gets a warning chip with the phone's own wording and a muted marker. Faded text failed contrast.

**Not decided.** Day grouping and an unseen count on Alerts (needs a stored marker), a logo, and how to handle the Android keyboard on the forms (check TEST-PLAN L9).

**Not proven.** Nothing ran on a phone: TalkBack on the cards and the code, font scale, dark mode, the keyboard, the plot at 320 dp, the acknowledge flow with two parents. See TEST-PLAN section L.

## 30. Places and polish: the last screen moves (design PR 5)

**What changed.** The parent Places screen is on `@kinwren/ui`. No screen uses the old UI, so `packages/shared/src/ui.tsx` and the parent `LEGACY_LIGHT_ROUTES` are deleted. A test fails if either returns, or if a `TextInput` appears outside the themed `TextField`. No backend, rules, signal logic, permission or dependency changed.

**Places.** Deleting a place now asks first (it deleted on one tap). The geofence limits are on the screen in plain words (a few minutes late, 150 m smallest radius, up to 10 places) and again beside the radius field. A child's last known position is the first way to set a place, and typed coordinates sit behind a disclosure.

**The redesign is complete.** Decisions 26 to 30 record each step. What was never decided or never done, so it is not hidden: a logo and app icon (no mark exists), day grouping and an unseen count on Alerts (needs a stored marker), step-by-step permission help on the child Location screen (needs the owner's wording), a map picker for Places (the product draws no map), and a child look that is more playful than teal and rounder corners.

**Still unproven.** Nothing in decisions 26 to 30 has run on a phone. TEST-PLAN section M collects every check in one place, in the order a person should run it.
