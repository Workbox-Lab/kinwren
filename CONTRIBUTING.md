# Contributing to Kinwren

Thank you for helping. Kinwren is a family safety app, so changes get extra care about privacy and honesty. This project is maintained by [Workbox Lab](https://github.com/Workbox-Lab).

## Ground rules

- Be kind. We follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- Keep changes focused. One problem per pull request.
- Do not invent usage numbers, star counts or testimonials. Do not show fake data in screens: use an honest empty state.
- Do not add covert monitoring. No hidden icon, no setting that hides the child notice, no remote enrolment of a phone.
- Do not add a data class, Android permission or third-party service without updating [docs/DATA-INVENTORY.md](docs/DATA-INVENTORY.md) first. See [docs/DECISIONS.md](docs/DECISIONS.md).
- Never commit credentials: `google-services.json`, service-account keys, `.env`, `.firebaserc`, keystores. Use your own Firebase project.
- Do not use another company's trademark as a project, package or binary name.

## Local workflow

Setup is in [docs/SETUP.md](docs/SETUP.md). In short:

```bash
npm install
npm run check          # format, lint, typecheck, unit tests, Android validation, rules tests
```

`npm run check` needs JDK 21 for the Firestore emulator. Useful commands:

| Command                    | What it does                                                               |
| -------------------------- | -------------------------------------------------------------------------- |
| `npm run check`            | The full local check. Run it before every push.                            |
| `npm run format`           | Rewrite files with Prettier.                                               |
| `npm run test:rules`       | Firestore rules and function-logic tests in the emulator.                  |
| `npm run validate:android` | Static Android config and permission checks.                               |
| `npm run prebuild:check`   | Also runs `expo prebuild` with a throwaway config and checks the manifest. |
| `npm run setup:check`      | Checks your own Firebase configuration. Not part of `check`.               |
| `npm run emulators`        | Starts the Firebase emulators.                                             |

### Continuous integration

There is no CI gate; `npm run check` is it. The repository still has three template GitHub Actions workflows (`ci.yml`, `pages.yml`, `release.yml`). They run on pushes to `main`, pull requests and `v*` tags. Do not edit them, do not rely on them, and do not push `v*` tags. The maintainers will decide whether to disable or remove them.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Make your change. Update docs and the data inventory when behaviour changes.
3. Run `npm run check` and paste what you ran in the pull request.
4. Open a pull request with the template filled in. Never push to `main`.

## Report a bug or propose a feature

Use the issue templates. For a security problem, follow [SECURITY.md](SECURITY.md) instead.

## Licence

By contributing, you agree that your work is licensed under the MIT Licence in [LICENSE](LICENSE).
