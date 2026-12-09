# Kinwren product definition

Kinwren is an Android family safety app: a parent app and a child app that share a Firebase backend you run yourself. This document says what is built, what is planned, what is not promised, and the rules every later round must follow.

## Principles (binding on later rounds)

1. **Visible, never covert.** The child app shows what is collected and which permissions are on. There is no hidden icon, no "stealth" mode, no setting that turns the notice off, and no way for a parent to enrol a phone remotely. Pairing needs an action on the child's phone.
2. **Detailed history is parent-only.** The child sees _that_ a data class is on and who can see it. Parents see the detailed history. The split is enforced by Firestore rules and tested.
3. **Honest empty states.** A feature that is not built says so. No fabricated map pins, alerts or numbers.
4. **Nothing is collected unless it is in [DATA-INVENTORY.md](DATA-INVENTORY.md).** Adding a data class means editing that file first. A test keeps it in step with the code that drives the child card.
5. **No promises Android cannot keep.** See the limits below.

Record of the owner request: the original brief wanted detailed history hidden from the child. Detailed history stays parent-only, but the existence of monitoring and permission state is shown to the child. This is a design rule, not a preference, because covert monitoring of a person is stalkerware under Google Play policy and is hard to defend legally. A fork that removes the child notice is outside what this project supports.

## Feature matrix (Android)

| Area     | Feature                                                  | Status (Round 2a)      | Notes                                                                                                                                                                               |
| -------- | -------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Platform | Android parent and child apps                            | Shell                  | Expo development builds. Android only.                                                                                                                                              |
| Account  | Family, roles, membership                                | Functions and rules    | Create family, create and redeem pairing codes, remove member. Parent screens (sign-in, create family, child code, member list) are built in Round 3a. Child screens are not built. |
| Child    | Transparency card and permission state                   | Built                  | Lists every item in the data inventory with its current state.                                                                                                                      |
| Child    | SOS button                                               | Not built              | Shell screen explains this. Round 2.                                                                                                                                                |
| Child    | "I'm OK", "Pick me up" check-ins                         | Not built              | Round 2.                                                                                                                                                                            |
| Child    | Screen time left                                         | Not built              | Round 3.                                                                                                                                                                            |
| Child    | Family chat                                              | Not built              | Round 2 or 3.                                                                                                                                                                       |
| Child    | Background location sharing                              | Built, not on a device | Foreground service with a visible notification, in-app notice, no child pause and no parent switch (a parent removes the phone to stop it). Android can still stop it (see below).  |
| Parent   | Family map: last position, speed, battery                | Built, not on a device | Last known position with its age, never shown as live. Drawn without map tiles; opens the parent's own map app for streets.                                                         |
| Parent   | Places (Home, School, Grandma's) and arrive/leave alerts | Built, not on a device | Detected on the server from the position stream, with notifications through FCM. Best effort, can be late or missed.                                                                |
| Parent   | Controls (screen time, app limits)                       | Not built              | Round 3. Needs Usage Access. Enforced app blocking is not promised (see below).                                                                                                     |
| Parent   | Activity (usage reports)                                 | Not built              | Round 3. Parent-only.                                                                                                                                                               |
| Both     | Push notifications                                       | Place alerts           | Parents get a notification for an arrive or leave alert. Delivery is best effort.                                                                                                   |

## What is not promised

- **SOS is best-effort and is not an emergency service.** It will need mobile data, can be delayed or dropped by battery optimisation, Doze, manufacturer task killers or a force-stopped app, and does not contact emergency services. Parents are told to also phone. It is **not implemented** in this round.
- **Enforced app blocking is not promised.** Blocking apps needs an Accessibility service, device administration or a VPN. Google Play restricts all three. The most likely Round 3 outcome is usage reports and parent-set limits with a visible notice, not guaranteed enforcement.
- **Silent-mode and Do Not Disturb override is not promised.** A "loud ping" can use a high-priority notification channel, but the user controls the channel after it is created.
- **Pausing the internet and web-filter categories** need a VPN or DNS layer. Not planned for Rounds 1 or 2.
- **No history from other apps.** No browser, search, YouTube, TikTok or message history. Android has no public API for it, and Kinwren will not use workarounds.
- **No ambient or one-way listening, no screen capture, no camera.** Not now, not later.
- **iOS** needs Apple's Family Controls entitlement and is out of scope.

## Roles and family membership

| Role     | Who                                               | Can                                                                                                                          |
| -------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `parent` | An adult who created or was invited to the family | Read the family, members, each child's monitoring state and detailed activity.                                               |
| `child`  | A child whose phone was paired                    | Read the family and members, read and write their own monitoring state, add their own activity events. Cannot read activity. |

Access is controlled by a **membership document** at `families/{familyId}/members/{uid}`. Rules read it on each request, so deleting it removes access at once. Custom claims are not used, because they refresh slowly (up to an hour) and revocation matters here. Only Cloud Functions write family and membership documents; clients cannot create, edit or delete them, so nobody can promote themselves.

### Sign-in and pairing model

- **Parents** sign in with email and password (Firebase Authentication). `createFamily` makes the signed-in user the first parent. Only an email-and-password account can create a family (checked in the function), at most 10 per hour. The parent app has sign-up, sign-in, sign-out and password reset (Round 3a).
- **Children** do not need an email address. The child app signs in anonymously. A parent creates a pairing code in the parent app. The code is typed on the **child's phone**. A callable Function (App Check enforced) checks the code and creates the child's membership document.
- **Pairing codes** (functions built in Round 2a; the parent app shows child codes with a 15-minute countdown in Round 3a, and the child entry screen is Round 3b): a parent in the family creates a code for a `child` or a second `parent`. The parent app makes child codes only. There is no second-parent join screen. The code is shown once, works once, and expires after 15 minutes. Only its hash is stored. Failed attempts are rate-limited per phone and per family, and the limit holds when many requests arrive at once. The role comes from the code, so a child's phone cannot join as a parent. Parents have to be signed in with email and children anonymously for this check to work.
- **Removing a member** (function in Round 2a, parent member list with Remove and a confirmation in Round 3a): a parent removes a child or another parent. The last parent cannot be removed. New reads and writes are refused from then on because rules read the membership document (an already-open listener on production was not tested); the member's data is then deleted (see [DATA-INVENTORY.md](DATA-INVENTORY.md)). The sign-in account itself is not deleted and sessions are not revoked.
- **On the child phone**, when the family membership disappears, the app stops its monitoring tasks, clears local family data, removes its notification token, signs out, and shows a plain message. This needs the phone to be online and the app running or opened; it is not instant. The child app saves the family id on the phone, so after a restart the check starts again at app start. This is covered by unit tests and has not been run on a device. A removal is only acted on when the server confirms it, so being offline or an unrelated error never signs the child out.
- **Location sharing is best effort, never "always on".** It runs as an Android foreground service that Kinwren starts when the child taps Start sharing. Android, battery savers and some phone makers can stop it. It does not restart after a phone restart or a force stop until the child opens the app (the boot permission is blocked on purpose). The parent app shows each position with its age: after 15 minutes it is greyed and marked possibly out of date, after an hour it is marked "may be off".
- **There is no child pause and no parent on/off switch.** The child app shows that sharing is on and who sees it, and cannot pause it from inside Kinwren. A parent stops sharing for good by removing the phone from the family. The child can still stop it outside Kinwren: turning off location or notifications for Kinwren in Android settings, or stopping the app from the Android 13+ Task Manager. After a settings change Kinwren stops, tells the parents that sharing is off, and does not start again until the child opens Kinwren and starts it. After a Task Manager stop nothing is written, so parents see the last position getting older (greyed after 15 minutes, "may be off" after an hour). Nothing restarts silently.
- **Place alerts** are decided on the server from consecutive positions: two usable fixes in a row on the other side of the place edge, with an extra margin so a position on the edge does not count. The first side seen for a place never raises an alert. A phone that was offline sends only its newest position, so alerts can be late (marked "reported late") or missed. The smallest place radius is 150 m. Position accuracy worse than 100 m is ignored for places. Alerts are not an emergency service and not a guarantee that someone arrived.
- **Notification tokens** are stored per phone and refreshed when Google rotates them. Nothing is sent to them in this version.
- **Parents can leave no family empty.** Parent-removal works only while another parent remains.

## Child notice and permission state

The child app's Home tab shows a card (`packages/shared/src/TransparencyCard.tsx`) that, for every item in the data inventory, shows:

- a plain-language sentence about what happens;
- whether it is on, off, or not in this version, based on the real Android permission state where one exists (notifications today);
- whether parents only, or parents and the child, can see it.

The card is generated from the same registry as the inventory, so adding collection without telling the child fails a test.

## Threat model

| Threat                                      | Mitigation in Round 1                                                                                                                                        | Not covered                                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Kinwren used to stalk an adult or a partner | Child notice cannot be turned off; pairing needs the monitored phone; docs state intended use.                                                               | A determined fork can remove the notice.                                                                   |
| A stranger reads a family's data            | Default-deny rules, membership checks, cross-family and unscoped-query tests.                                                                                | Misconfigured production project.                                                                          |
| A child escalates to parent                 | Roles are written only by Cloud Functions, and the role comes from the pairing code record, never the request. A parent code needs an email account. Tested. | —                                                                                                          |
| A removed member keeps access               | Membership documents are read on every request, and removal deletes the document first. Tested.                                                              | Cached data already on a device. A removed phone that is offline keeps running until it connects.          |
| A child device floods or fakes its own data | Rules bound event size and keys, require times near server time, and allow only known capability keys and values.                                            | Many small valid writes. State is self-reported by the child phone.                                        |
| Guessable pairing code                      | About 50 bits, 15 minutes, single use, hashed at rest, 5 failed attempts per phone and 15 per family per 15 minutes.                                         | Someone creating many anonymous accounts is limited only by App Check, which the local tests do not prove. |
| A modified app calls the backend            | App Check (Play Integrity) is wired and enforced on callables.                                                                                               | Not proven by emulator tests.                                                                              |
| Leaked credentials                          | `google-services.json`, service accounts, `.env` and `.firebaserc` are git-ignored; the local check fails if tracked.                                        | A developer pasting secrets elsewhere.                                                                     |
| Abuse of SOS or notifications               | Place alerts are written by the server only, so a child or parent cannot forge one. A child phone is limited to 20 accepted location writes per 10 minutes.  | SOS is not built. A child phone can still send false positions (self-reported by the phone).               |
| Compromised Firebase or Google account      | Out of scope. Deployers should use 2-step verification on the owning Google account.                                                                         | Everything in the project.                                                                                 |

## Store-policy risks

Distributing a build through Google Play is the deployer's choice and responsibility. Risks to plan for, to be re-checked against current Play policy before each release:

- **Monitoring and stalkerware policy.** Apps that monitor people must be disclosed to the person monitored. The visible child notice is designed for this.
- **Background location** needs a declaration, a prominent in-app disclosure and a foreground service with a notification. Approval is not guaranteed. The child app has the in-app notice and the notification; the Play Console declaration and the Android 17 fine-location declaration are the deployer's to file. Whether the child app falls under the Families policy is undecided.
- **Usage access** (`PACKAGE_USAGE_STATS`) and **Accessibility** are restricted to approved uses.
- **SMS and call-log** permissions are not used and are rejected by the local check.
- **Data safety form and privacy policy** must match [PRIVACY.md](PRIVACY.md) for the deployer's own build.
- Apps directed at children have extra requirements (Families policy, COPPA, GDPR, POPIA). The deployer is the responsible party for their family's data.

No one has submitted Kinwren to Play review. Approval is unknown.

## Rounds

1. **Foundation.** Shells, Firebase wiring, rules and tests, data model, docs, local checks.
2. **Safety core.** Split into pull requests: **2a membership core** (pairing codes, member removal, rules hardening, per-app permissions; this version, no screens), then **location and places** (this version: child location sharing, family map, places, arrive/leave alerts), then SOS and check-ins. Sign-in and pairing screens are needed before any of it can be used by a person.
3. **Screen time.** Usage reports and parent-set limits, subject to Play policy.
