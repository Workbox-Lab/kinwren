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

| Area     | Feature                                | Round 1 (this version) | Notes                                                                             |
| -------- | -------------------------------------- | ---------------------- | --------------------------------------------------------------------------------- |
| Platform | Android parent and child apps          | Shell                  | Expo development builds. Android only.                                            |
| Account  | Family, roles, membership              | Data model and rules   | `createFamily` Cloud Function exists. Pairing and sign-in screens are not built.  |
| Child    | Transparency card and permission state | Built                  | Lists every item in the data inventory with its current state.                    |
| Child    | SOS button                             | Not built              | Shell screen explains this. Round 2.                                              |
| Child    | "I'm OK", "Pick me up" check-ins       | Not built              | Round 2.                                                                          |
| Child    | Screen time left                       | Not built              | Round 3.                                                                          |
| Child    | Family chat                            | Not built              | Round 2 or 3.                                                                     |
| Parent   | Map (live location)                    | Not built              | Round 2. Needs foreground and background location, Play declaration.              |
| Parent   | Alerts, places, geofences              | Not built              | Round 2. Android limits geofences and delays delivery, so timing is not promised. |
| Parent   | Controls (screen time, app limits)     | Not built              | Round 3. Needs Usage Access. Enforced app blocking is not promised (see below).   |
| Parent   | Activity (usage reports)               | Not built              | Round 3. Parent-only.                                                             |
| Both     | Push notifications                     | Token only             | The device registers for notifications; no notification is sent in this version.  |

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

- **Parents** sign in with email and password (Firebase Authentication). `createFamily` makes the signed-in user the first parent. This is implemented in the function; the sign-in screens are a later round.
- **Children** do not need an email address. The child app signs in anonymously. A parent creates a pairing code in the parent app. The code is typed on the **child's phone**. A callable Function (App Check enforced) checks the code and creates the child's membership document.
- Pairing codes must be single-use, expire quickly, be rate-limited and be stored where clients cannot list them. **Not built in this round.**
- Removing a child or parent: delete the membership document (access ends immediately), and revoke the user's refresh tokens through the Admin SDK.

## Child notice and permission state

The child app's Home tab shows a card (`packages/shared/src/TransparencyCard.tsx`) that, for every item in the data inventory, shows:

- a plain-language sentence about what happens;
- whether it is on, off, or not in this version, based on the real Android permission state where one exists (notifications today);
- whether parents only, or parents and the child, can see it.

The card is generated from the same registry as the inventory, so adding collection without telling the child fails a test.

## Threat model

| Threat                                      | Mitigation in Round 1                                                                                                 | Not covered                              |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Kinwren used to stalk an adult or a partner | Child notice cannot be turned off; pairing needs the monitored phone; docs state intended use.                        | A determined fork can remove the notice. |
| A stranger reads a family's data            | Default-deny rules, membership checks, cross-family and unscoped-query tests.                                         | Misconfigured production project.        |
| A child escalates to parent                 | Roles are written only by Cloud Functions. Tested.                                                                    | —                                        |
| A removed member keeps access               | Membership documents are read on every request. Tested.                                                               | Cached data already on a device.         |
| Guessable pairing code                      | Design rule: single-use, expiring, rate-limited, server-side.                                                         | Not built yet.                           |
| A modified app calls the backend            | App Check (Play Integrity) is wired and enforced on callables.                                                        | Not proven by emulator tests.            |
| Leaked credentials                          | `google-services.json`, service accounts, `.env` and `.firebaserc` are git-ignored; the local check fails if tracked. | A developer pasting secrets elsewhere.   |
| Abuse of SOS or notifications               | Not built. Rate limits are required when it is.                                                                       | —                                        |
| Compromised Firebase or Google account      | Out of scope. Deployers should use 2-step verification on the owning Google account.                                  | Everything in the project.               |

## Store-policy risks

Distributing a build through Google Play is the deployer's choice and responsibility. Risks to plan for, to be re-checked against current Play policy before each release:

- **Monitoring and stalkerware policy.** Apps that monitor people must be disclosed to the person monitored. The visible child notice is designed for this.
- **Background location** needs a declaration, a prominent in-app disclosure and a foreground service with a notification. Approval is not guaranteed.
- **Usage access** (`PACKAGE_USAGE_STATS`) and **Accessibility** are restricted to approved uses.
- **SMS and call-log** permissions are not used and are rejected by the local check.
- **Data safety form and privacy policy** must match [PRIVACY.md](PRIVACY.md) for the deployer's own build.
- Apps directed at children have extra requirements (Families policy, COPPA, GDPR, POPIA). The deployer is the responsible party for their family's data.

No one has submitted Kinwren to Play review. Approval is unknown.

## Rounds

1. **Foundation (this version).** Shells, Firebase wiring, rules and tests, data model, docs, local checks.
2. **Safety core.** Sign-in and pairing, location, places, SOS (best-effort), check-ins, chat.
3. **Screen time.** Usage reports and parent-set limits, subject to Play policy.
