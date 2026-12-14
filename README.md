# Kinwren

An open-source family safety app for Android, in the spirit of Life360. A parent app and a child app, built with Expo and Firebase. No subscription, no advertising, no analytics, and no hidden monitoring.

> **Status: Round 1 foundation.** This repository has the app shells, Firebase wiring, security rules, data model and documentation. **No safety feature works yet.** Location, SOS, check-ins, screen time, app limits and chat are not built. Screens show empty states, not sample data. See [docs/PRODUCT.md](docs/PRODUCT.md) for what is and is not built.

## What it is

- **Parent app** (`apps/parent`): Map, Alerts, Places and Family tabs (Controls and Activity open from Family).
- **Child app** (`apps/child`): Home, Check in, SOS and About tabs (location sharing, screen time and family chat open from About). Home shows the child what Kinwren can see on their phone.
- **Shared package** (`packages/shared`): the data model, the list of data Kinwren handles, and all Firebase access. Apps do not talk to Firebase directly.
- **UI package** (`packages/ui`): design tokens and presentation components. Every screen in both apps is built on it; see `docs/DESIGN.md`.
- **Firebase Functions** (`functions`) and **Firestore rules** (`firebase`).

Android only. iOS is not configured and is not planned for this round.

## Privacy, stated plainly

Kinwren does not run a server and receives no data. **You run your own Firebase project**, and the apps send their data to it. Firebase is operated by Google, so Google processes that data on your behalf (Firebase Authentication, Firestore, Cloud Functions, Cloud Messaging and App Check). Map and other provider services added later will be named in [docs/PRIVACY.md](docs/PRIVACY.md) before they ship. Cloud Functions may require the Blaze (pay-as-you-go) billing plan on your Firebase project.

The child can always see what is being collected. Detailed history is visible to parents only. Read [docs/PRIVACY.md](docs/PRIVACY.md) and [docs/DATA-INVENTORY.md](docs/DATA-INVENTORY.md).

Kinwren is for families who tell their children about it. It is not for monitoring another adult. It is not an emergency service.

## Get started

You need Node 20+, JDK 21+ (for the Firebase emulators), the Android SDK, and your own Firebase project.

```bash
npm install
cp .env.example .env
cp .firebaserc.example .firebaserc      # then edit in your project id
# put your google-services.json in the repo root (git-ignored)
npm run setup:check                      # fails with a clear message if something is missing
npm run check                            # the full local check
```

Full steps, including running a development build on an Android emulator, are in [docs/SETUP.md](docs/SETUP.md). Kinwren needs development builds. Expo Go cannot run it.

## Documentation

| Document                                         | What it covers                                                         |
| ------------------------------------------------ | ---------------------------------------------------------------------- |
| [docs/PRODUCT.md](docs/PRODUCT.md)               | Feature matrix, roles, child notice, threat model, store-policy risks  |
| [docs/PRIVACY.md](docs/PRIVACY.md)               | Data, providers, retention, delete and export, what tests do not prove |
| [docs/DATA-INVENTORY.md](docs/DATA-INVENTORY.md) | The single list of data Kinwren handles. Everything else follows it    |
| [docs/SETUP.md](docs/SETUP.md)                   | Firebase project, config, emulators, development builds                |
| [docs/DECISIONS.md](docs/DECISIONS.md)           | Architecture decisions and why                                         |
| [SECURITY.md](SECURITY.md)                       | Reporting a vulnerability                                              |
| [CONTRIBUTING.md](CONTRIBUTING.md)               | Local workflow                                                         |

## Checks run locally

There is no continuous integration gate. `npm run check` is the gate. The repository still contains three GitHub Actions workflow files from the project template (`ci.yml`, `pages.yml`, `release.yml`). They trigger on pushes to `main`, pull requests and `v*` tags. They are left as they are, are not used as a check, and nobody should push `v*` tags until the owner decides what to do with them.

## Licence

MIT. See [LICENSE](LICENSE). Code of conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
