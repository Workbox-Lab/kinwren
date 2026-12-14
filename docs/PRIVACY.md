# Privacy

This describes what Kinwren does in this version and what it is designed to do. It is not legal advice. A deployer who runs Kinwren for their family is the person responsible for that family's data and should review local law (for example POPIA, GDPR or COPPA) and Google Play requirements for their own build.

## Who processes the data

Kinwren the project runs no servers and receives no data from you.

When you deploy Kinwren you create **your own Firebase project**. The apps send data to that project. Firebase is operated by Google, so **Google processes the data you store there** under your account and Google's terms. The services in use:

| Provider service                    | Used for                                                                                                                | Data it handles                                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Firebase Authentication             | Parent sign-in (email and password, reset by email), anonymous child sign-in                                            | Email address (parents), user ids, sign-in timestamps |
| Cloud Firestore                     | Family, membership, monitoring state, activity                                                                          | Everything in [DATA-INVENTORY.md](DATA-INVENTORY.md)  |
| Cloud Functions for Firebase        | Creating families, pairing codes, removing members, receiving locations, places, place alerts, SOS and check-in signals | Request data and function logs                        |
| Firebase Cloud Messaging            | Delivering notifications                                                                                                | A per-device notification token                       |
| Firebase App Check (Play Integrity) | Checking that requests come from the genuine app                                                                        | Attestation data exchanged with Google                |

Not used: Firebase Analytics, Crashlytics, advertising SDKs, Remote Config, Storage, or any other Firebase product. The parent app draws positions without map tiles, so no map or place-name provider is used; it can open a position in whichever map app the parent has installed, which is then that app's own data flow.

Cloud Functions may require the **Blaze (pay-as-you-go)** billing plan, so a deployer may need a billing account. Costs are the deployer's.

Do not read this as "no third parties" or "no privacy risk". Data goes to Google. The project's claim is narrower: no data goes to the Kinwren maintainers, nothing is sold or used for advertising, and the child can see what is collected.

## What is collected

[DATA-INVENTORY.md](DATA-INVENTORY.md) is the complete list, with purpose, who can see it, the Android permission and retention for each item. In this version three items are live: the account and membership record, the device's notification token, and location (the child's latest position, with speed and battery percent, plus places and arrive/leave alerts). Parent accounts also have a recovery pointer, `users/{uid}/families/{familyId}`, so a parent who reinstalls or changes phone can find the family again (no name, no email). Pairing and member removal also store short-lived technical records: a hash of each pairing code and counters of failed attempts (see [DATA-INVENTORY.md](DATA-INVENTORY.md)). The server side of SOS, pick-up and I'm OK check-ins exists since Round 4a (a status record, a parent alert and, for SOS, a copy of the child's latest stored position), but the child app has no button yet, so nothing can be sent from it. Screen time, app limits and chat are planned and collect nothing today.

Never collected, now or later: microphone, camera, screen capture, SMS or message content, browser, search or social-app history, contacts.

## Who can see what

- **The child** can see their own account, their own monitoring state, and the child notice card listing every data class and who sees it.
- **Parents** in the same family can see members, each child's monitoring state, each child's latest position, speed and battery, the places and the arrive/leave alerts, and detailed activity.
- **The child** can also read their own latest position and the family's places, and the status of their own SOS and check-ins (sent, acknowledged by "a parent", with times; no coordinates). Alerts about the child, including the position copied into an SOS alert, are parent-only.
- **Detailed activity is parent-only.** Rules deny the child read access to it.
- Other families and signed-out users can see nothing. Default is deny.
- The deployer (the owner of the Firebase project) and Google can technically access stored data. A deployer should not use that access for anything other than running the service.

## Retention

- Account and membership: kept until a parent removes the member or the family is deleted.
- Pairing codes: usable for 15 minutes and once. The hashed record is removed by a Firestore TTL policy, normally within about a day after it expires (TTL deletion is not immediate, and it only runs once the deployer has deployed the policy). The code itself is never stored.
- Failed-attempt counters: removed by the same TTL policy.
- Recovery pointer: kept while the parent is in the family. Deleted when that parent is removed from the family. Signing out does not delete it.
- Parent email address: held by Firebase Authentication only. Kinwren never writes it to Firestore. Google sends password-reset emails, so the address is processed for that.
- Family id on a parent phone: the parent app saves the family id (`kinwren.familyId`, `expo-secure-store`) to know which family to show. It is deleted when the parent is removed from the family and the app notices (same handler as the child).
- Family id on the child phone: saved in the phone's keystore-backed storage (`expo-secure-store`) so the app can check at start whether it was removed. Deleted when the child is removed or signs out through the removal handler. It stays if the app is uninstalled only until Android clears app data.
- Notification token: replaced on refresh and deleted on sign-out or member removal. A phone that is offline at sign-out keeps its record until the next sign-in or removal.
- Location: only the latest position is kept and each new one overwrites it. Nothing is kept as history. The phone sends one position about every 3 minutes while sharing runs, even when it is still (needed so that arriving at a place and then staying put is noticed), and at most 20 per 10 minutes are accepted. When a parent removes the child, the position is deleted. Other child-written data (monitoring state, activity) is bounded in size and keys by the rules but not in rate.
- Place alert notifications show the child's name and the place name, so they can appear on a parent's locked screen. An alert is stored before it is sent; if the push fails the alert stays in the Alerts tab but is not pushed again.
- Place alerts: deleted after about 30 days by a Firestore TTL policy (not immediate, and only once the policy is deployed).
- SOS and pick-up (Round 4a): the status record and the parent alert are deleted after 30 days by the same kind of TTL policy, or at once when the child is removed. **An SOS alert holds a copy of the child's latest stored position** (latitude, longitude, accuracy, fix time and its age at press time), so a position exists outside "latest only" for 30 days, readable by parents only. I'm OK check-ins are kept 7 days and carry no position.
- SOS and pick-up notification text: the child's name, "SOS" or "pick up" and how long ago. **No coordinates and no place name**, because it can show on a locked screen. The position is only inside the app. The push goes through Google (FCM) with a time to live of at most one hour, so a late push for an old SOS is not delivered; the stored alert remains. I'm OK is never pushed. There is no automatic re-send: nobody is notified again if no parent acknowledges.
- SOS and check-in queue on the child phone (Round 4b): `kinwren.signalQueue` in the phone's keystore-backed storage (`expo-secure-store`). It holds presses that were not stored by the family service yet (at most four), plus the last press of each kind with its id, time and outcome. No position and no text. It is deleted on removal and sign-out, and an unsent press is dropped after 23 hours. A press that is only in this queue is **not** known to the family service or to any parent.
- Planned data ( activity, usage): each will have a fixed retention and will be removed by a Firestore TTL policy. Defaults are set when each feature ships and recorded in the inventory first.

## Deletion and export

Member removal is built (below). Family deletion and export are design for later rounds and **not implemented**, apart from deleting documents in your own Firebase console.

- **Delete a member:** built in Round 2a, with a screen in the parent app from Round 3a. A parent removes a member; the function deletes the membership document first (new reads and writes are refused from then on), then the member's family recovery pointer, device records, monitoring state, activity, location and alert documents, and the member's unused pairing codes. It does **not** delete the member's sign-in account or revoke their sessions, and a removed parent's device records are deleted for all their families. Data already copied to a phone is not recalled; the child app clears its own local state and signs out when it notices the removal, which needs the phone to be online and the app to be running or opened.
- **Delete a family:** a Function recursively deletes the family and everything under it, and deletes the Auth users who belong only to it.
- **Export:** a Function returns a JSON archive of the family's stored data to a parent. A child can ask a parent for their own data.
- Backups and logs held by Google follow Google's retention for your project.

## Permissions

The parent app declares only `INTERNET`, `POST_NOTIFICATIONS` and `VIBRATE`. The child app declares those and, for location sharing, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION` (Android 8 and later, built for Android 14 and later). The child sees an in-app notice before the system asks for background location, and Android shows a notification while sharing runs. There is one allow-list per app; the parent app can never be given location or foreground-service permissions without changing a test. A local test rejects microphone, camera, SMS, accessibility and VPN permissions, and any permission outside the app's list. Location and usage-access permissions will be added with the features that need them, together with an in-app explanation.

The check inspects the manifest generated by `expo prebuild`. It cannot see permissions that libraries add during a full Gradle build. Round 4a ran `processReleaseMainManifest` for both apps once and recorded the merged lists in DECISIONS.md (decision 23); inspect a release build's merged manifest again before publishing. The parent app's SOS notification channel is created by a small config plugin, not a library, and adds no permission.

## What the automated tests do not prove

The local checks run against the Firebase Emulator Suite and static analysis. They prove security-rule behaviour, function input validation, the data-inventory match and the permission allow-list. They do **not** prove:

- **App Check** enforcement or Play Integrity attestation. The emulator does not enforce them. Test with a real project and a real device.
- **Pairing and removal on real phones.** The tests call the function logic against the Firestore emulator. They do not run the deployed callables, real sign-in tokens, or the apps. The manual steps are in [TEST-PLAN-ANDROID.md](TEST-PLAN-ANDROID.md) and have **not been run**.
- **The Firestore TTL policy.** It is declared but the emulator does not run it.
- **The child SOS button and queue on a phone (Round 4b).** The tests prove the rules (hold, cancel window, one id per press, retry with the same id, restart restore, expiry, refusals) with fakes. They do not prove that Android lets Kinwren run to retry while the app is closed, that a press survives a reboot or a force stop, that the secure store write succeeds on every phone, or that the child understands the wording. See TEST-PLAN-ANDROID.md section I, all result cells empty.
- **Push (FCM) delivery**, timing or behaviour under Doze and manufacturer battery settings. The tests use a fake sender and prove only who is sent to, the payload (channel, priority, time to live, no coordinates) and that dead tokens are deleted. That the SOS channel shows a heads-up, that a tap opens the Alerts tab, and that the permission dialog appears on a parent phone are unproven (TEST-PLAN-ANDROID.md section H).
- **Background location** behaviour on real devices: that the service starts, keeps running, survives Doze or the phone maker's task killer, or stops cleanly when a permission is turned off. The unit tests cover the decisions the task makes, not Android.
- **Place alert accuracy.** The hysteresis is tested with made-up position sequences, not with real GPS noise.
- **The callable wrappers over HTTP.** `createFamily`, the pairing callables and `removeMember` are run through their real `onCall` wrappers in the tests (`firebase/tests/callables.test.ts`, using the function's `run` method and the Firestore emulator). That covers the caller checks and error mapping. It does not cover App Check, ID-token verification, the HTTP layer or the deployed region. `reportLocation`, `savePlace` and `deletePlace` still have no wrapper test. `sendSignal` and `ackSignal` do (unauthenticated, child send, duplicate, bad id, wrong role, parent acknowledge and repeat).
- **Email delivery.** Whether the password-reset email arrives, and what it says, depends on the Firebase console templates and Google's delivery.
- **Email enumeration protection and the password policy.** These are Firebase console settings (see [SETUP.md](SETUP.md)). The tests cannot see them.
- **Google Play approval** of any build.
- That a deployer's production Firebase project is configured like the emulator. Deploy the rules and verify.
- That the apps run on a device. The local check typechecks the apps and generates the native manifest; it does not build or run an APK.

## Contact and reports

Privacy or security concerns about the code: see [SECURITY.md](SECURITY.md).
