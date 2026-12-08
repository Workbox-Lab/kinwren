# Security policy

Kinwren handles information about children and families, so security reports are taken seriously.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private vulnerability reporting: open the repository's **Security** tab and choose **Report a vulnerability**. If that is not available, open a public issue that says only that you have a security report, with no details, and a maintainer will arrange a private channel.

Include what you found, how to reproduce it, and which version or commit. We aim to acknowledge a report within a few days. This is a volunteer project and there is no bounty.

## Scope

In scope: Firestore security rules, Cloud Functions, the Android apps, the scripts in this repository, and anything that exposes one family's data to another, lets a child act as a parent, or lets monitoring happen without the child being able to see it.

Out of scope: a deployer's own Firebase project settings, Google services themselves, and forks that remove the child notice.

## If you deploy Kinwren

- Use your own Firebase project and protect the owning Google account with 2-step verification.
- Never commit `google-services.json`, service-account keys, `.env` files or App Check debug tokens. `npm run check` fails if they are tracked.
- Deploy the rules from `firebase/firestore.rules` and enforce App Check in production.
- Emulator tests do not prove App Check, push delivery or Play approval. Test those on a real project and device.

## Supported versions

Pre-release. Only the latest commit on `main` is supported.
