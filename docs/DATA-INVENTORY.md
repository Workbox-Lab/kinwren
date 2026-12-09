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

| Id            | Child text                                                                                                                                                                                                                                      | Seen by           | Permission                                | Status  | Purpose                                     | Retention                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ----------------------------------------- | ------- | ------------------------------------------- | --------------------------------------------------------------------------------- |
| `account`     | Your name and your family membership are stored so your parents can add you to the family.                                                                                                                                                      | child-and-parents | none                                      | built   | Sign-in, family membership, roles           | Until a parent removes the member (cleanup runs at once) or the family is deleted |
| `pushToken`   | This phone gets a notification address from Google (Firebase Cloud Messaging) so the app can notify you.                                                                                                                                        | child-and-parents | `android.permission.POST_NOTIFICATIONS`   | built   | Deliver notifications to this device        | Replaced on refresh; deleted on sign-out or member removal                        |
| `location`    | Your parents can see where this phone is, how fast it is moving and its battery level, even when the app is closed. There is no pause button. A parent can stop it by removing this phone from the family. A notification shows while it is on. | child-and-parents | `android.permission.ACCESS_FINE_LOCATION` | built   | Family map, places, arrive and leave alerts | Latest position only (overwritten). Place alerts are deleted after about 30 days  |
| `sos`         | When you press SOS, your parents are alerted. Nothing is sent unless you press it.                                                                                                                                                              | child-and-parents | none                                      | planned | Alert parents. Best-effort, not 112         | Planned: with the alert history, with a TTL                                       |
| `checkIns`    | Check-ins are sent only when you tap them.                                                                                                                                                                                                      | child-and-parents | none                                      | planned | "I'm OK" and "Pick me up" messages          | Planned: short TTL                                                                |
| `screenTime`  | Your parents will see how long you use apps on this phone. Not built yet.                                                                                                                                                                       | parents-only      | `android.permission.PACKAGE_USAGE_STATS`  | planned | Screen time report                          | Planned: rolling window with a TTL                                                |
| `appBlocking` | Your parents will be able to limit or block apps. You will see when a limit is on.                                                                                                                                                              | child-and-parents | none                                      | planned | Parent-set limits. Not guaranteed           | Planned: until the parent removes the limit                                       |
| `familyChat`  | Messages in the family chat are visible to the family members in that chat.                                                                                                                                                                     | child-and-parents | none                                      | planned | Family messages                             | Planned: until deleted by a participant or family deletion                        |

## Stored records (Firestore)

| Path                                                      | Contents                                                                                                                                                | Read by             | Written by                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------- |
| `families/{familyId}`                                     | Family name, creator, created time                                                                                                                      | Family members      | Cloud Functions only                                                   |
| `families/{familyId}/members/{uid}`                       | Role (`parent` or `child`), name, joined time. The role comes from the pairing code                                                                     | Family members      | Cloud Functions only                                                   |
| `families/{familyId}/members/{childUid}/monitoring/state` | What is switched on for this child: known capability ids set to `off`, `on` or `not_available`                                                          | That child, parents | That child's device (bounded by the rules)                             |
| `families/{familyId}/members/{childUid}/activity/{id}`    | Event kind, time (within 24 h of server time) and a small `data` map (`code`, `reason`, `count`, `detail`). No feature writes it yet                    | Parents only        | That child's device, no edits                                          |
| `families/{familyId}/members/{childUid}/location/latest`  | The one latest position: latitude, longitude, accuracy, speed, battery percent, time of the fix, time received. Overwritten by each new fix, no history | That child, parents | `reportLocation` function only (client writes are denied by the rules) |
| `families/{familyId}/members/{childUid}/internal/places`  | Server-side arrive/leave state per place (inside, outside or unknown, and a count of fixes on the other side). No positions                             | Nobody (functions)  | `reportLocation` function only                                         |
| `families/{familyId}/places/{placeId}`                    | Place name, kind (home, school, grandma, other), latitude, longitude, radius (150 to 2000 m). At most 10 per family                                     | Family members      | `savePlace` and `deletePlace` functions (parents)                      |
| `families/{familyId}/alerts/{id}`                         | Arrive or leave alert: child, place, time of the confirming fix, whether it was reported late, `expireAt`                                               | Parents only        | `reportLocation` function only                                         |
| `users/{uid}/devices/{deviceId}`                          | Notification token, updated time, one record per phone                                                                                                  | The owner only      | The owner only                                                         |
| `pairingCodes/{hash}`                                     | SHA-256 hash of a pairing code (never the code), family, role, creator, expiry, used by                                                                 | Nobody (functions)  | Cloud Functions only                                                   |
| `rateLimits/{key}`                                        | Counter and window start for failed pairing attempts and code creation, keyed by uid or family (checked and counted in one transaction)                 | Nobody (functions)  | Cloud Functions only                                                   |

Location is written only by the `reportLocation` function, not by the child app directly: rules cannot count writes or compare a position with a place, and the function checks membership and a per-child write limit (20 accepted calls per 10 minutes) first. The child can read its own latest position; parents read the position of every child in the family. Detailed alert history is parent-only. Member removal deletes the position, the tracking state and the alerts about the member.

On the child phone (not in Firestore): `kinwren.familyId`, the id of the family the phone belongs to, and `kinwren.locationSharing`, the family id the location task was started for (the task guard), both in `expo-secure-store`. Both are deleted by the removal handler and read only by the app on that phone. The phone keeps no copy of positions.

On the parent phone (not in Firestore): `kinwren.familyId`, the id of the family whose map, places and alerts the parent app shows, in `expo-secure-store`. It is deleted by the same removal handler when the parent is removed from the family, and it is read only by the app on that phone.

Everything else is denied by default.

## Expiry and cleanup (membership data)

| Data                           | When it goes                                                                                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pairing code                   | Stops working 15 minutes after creation, or at first use. The hashed record is deleted by a Firestore TTL policy on `expireAt` (set 24 h after creation), normally within about a day after that. TTL deletion is not immediate.      |
| Rate-limit counters            | Window is 15 minutes (1 hour for code creation). Deleted by the TTL policy on `expireAt`.                                                                                                                                             |
| Member removed by a parent     | The member document is deleted first, so rules deny access at once. Then the device records, monitoring state, activity, location, alerts about the member and the member's unused pairing codes are deleted by the removal function. |
| Notification token on sign-out | The phone deletes its own record and invalidates the token. If the phone is offline, the record stays until the member is removed or the app next signs in and replaces it.                                                           |
| Location                       | Only the latest position exists. Each new fix overwrites it. There is no history and no offline queue on the phone: only the newest position of a batch is sent, and a failed send is dropped.                                        |
| Place alerts                   | Deleted by a Firestore TTL policy on `expireAt`, set 30 days after the alert. TTL deletion is not immediate and runs only after a deployer deploys the policy.                                                                        |
| Location limit counters        | Window is 10 minutes. Deleted by the TTL policy on `expireAt`.                                                                                                                                                                        |
| Family deleted                 | Not built. Delete the family in your Firebase console; sub-collections are not deleted automatically.                                                                                                                                 |

The TTL policy is declared in `firebase/firestore.indexes.json` and takes effect when a deployer deploys it. The local tests do not run it.

## Never collected

Kinwren does not collect, and later rounds must not add: microphone or ambient audio, camera,
screen capture, message or SMS content, browser, search, YouTube, TikTok or other social history,
contacts. There is no hidden mode: no hidden icon, no disabled notice, no remote enrolment of a phone.
