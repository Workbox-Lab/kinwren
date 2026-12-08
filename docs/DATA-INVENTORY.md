# Data inventory

This is the single list of what Kinwren can collect or do. The child transparency card
(`packages/shared/src/capabilities.ts`), the Firestore rules (`firebase/firestore.rules`),
[PRIVACY.md](PRIVACY.md) and [PRODUCT.md](PRODUCT.md) all follow it. A test
(`packages/shared/src/inventory.test.ts`) fails when the table below and the code disagree.

To add a data class: add a row here first, then the code entry, then the rules and their tests.
A data class that is not in this table must not be collected.

## Capabilities

Columns `Child text`, `Seen by`, `Permission` and `Status` are checked against the code.
`Status` is `built` when the data flow exists in this version and `planned` when it does not.
Nothing marked `planned` collects anything today.

| Id            | Child text                                                                                               | Seen by           | Permission                                | Status  | Purpose                              | Retention                                                  |
| ------------- | -------------------------------------------------------------------------------------------------------- | ----------------- | ----------------------------------------- | ------- | ------------------------------------ | ---------------------------------------------------------- |
| `account`     | Your name and your family membership are stored so your parents can add you to the family.               | child-and-parents | none                                      | built   | Sign-in, family membership, roles    | Until the member is removed or the family is deleted       |
| `pushToken`   | This phone gets a notification address from Google (Firebase Cloud Messaging) so the app can notify you. | child-and-parents | `android.permission.POST_NOTIFICATIONS`   | built   | Deliver notifications to this device | Replaced on refresh; deleted on sign-out or member removal |
| `location`    | Your parents will be able to see where this phone is. Not built yet.                                     | child-and-parents | `android.permission.ACCESS_FINE_LOCATION` | planned | Live map, places                     | Planned: latest fix plus short history with a TTL          |
| `sos`         | When you press SOS, your parents are alerted. Nothing is sent unless you press it.                       | child-and-parents | none                                      | planned | Alert parents. Best-effort, not 112  | Planned: with the alert history, with a TTL                |
| `checkIns`    | Check-ins are sent only when you tap them.                                                               | child-and-parents | none                                      | planned | "I'm OK" and "Pick me up" messages   | Planned: short TTL                                         |
| `screenTime`  | Your parents will see how long you use apps on this phone. Not built yet.                                | parents-only      | `android.permission.PACKAGE_USAGE_STATS`  | planned | Screen time report                   | Planned: rolling window with a TTL                         |
| `appBlocking` | Your parents will be able to limit or block apps. You will see when a limit is on.                       | child-and-parents | none                                      | planned | Parent-set limits. Not guaranteed    | Planned: until the parent removes the limit                |
| `familyChat`  | Messages in the family chat are visible to the family members in that chat.                              | child-and-parents | none                                      | planned | Family messages                      | Planned: until deleted by a participant or family deletion |

## Stored records (Firestore)

| Path                                                      | Contents                                 | Read by             | Written by                    |
| --------------------------------------------------------- | ---------------------------------------- | ------------------- | ----------------------------- |
| `families/{familyId}`                                     | Family name, creator, created time       | Family members      | Cloud Functions only          |
| `families/{familyId}/members/{uid}`                       | Role (`parent` or `child`), name, joined | Family members      | Cloud Functions only          |
| `families/{familyId}/members/{childUid}/monitoring/state` | What is switched on for this child       | That child, parents | That child's device           |
| `families/{familyId}/members/{childUid}/activity/{id}`    | Detailed history (future rounds)         | Parents only        | That child's device, no edits |
| `users/{uid}/devices/{deviceId}`                          | Notification token, updated time         | The owner only      | The owner only                |

Everything else is denied by default.

## Never collected

Kinwren does not collect, and later rounds must not add: microphone or ambient audio, camera,
screen capture, message or SMS content, browser, search, YouTube, TikTok or other social history,
contacts. There is no hidden mode: no hidden icon, no disabled notice, no remote enrolment of a phone.
