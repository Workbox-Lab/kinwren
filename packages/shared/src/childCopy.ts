// Words for the child screens that are not about SOS or check-ins (those are in signalCopy.ts).
// One exported object so the copy test scans every string. Wording of the notice, the location
// disclosure and the capability texts stays in PAIRING_NOTICE, DISCLOSURE and CAPABILITIES: these
// strings are only headings, labels and short lines around them. Nothing here says there is a
// child pause or a parent switch (there is neither). Sharing stops when a parent removes the phone
// or the child changes Android settings, and the notice says so in its own words.

export const CHILD_COPY = {
  home: {
    subtitle: 'Your parents set this up. This shows what Kinwren does on this phone.',
    sharingTitle: (state: string) => `Sharing your location: ${state}`,
    parentsCanSee: 'Parents can see it',
    openLocation: 'Open location sharing',
    canSeeHeading: 'What Kinwren can see on this phone',
    canSeeIntro:
      'Your parents can see the items marked "Parents and you". Items marked "Parents only" are details only they can open. You can ask them about any of it.',
    notInVersionHeading: 'Not in this version',
    whoBoth: 'Parents and you',
    whoParents: 'Parents only',
  },

  location: {
    startFailed:
      'Android did not let Kinwren start sharing. Nothing is shared. Open the app again to retry.',
    seeHeading: 'What your parents can see',
    stopHeading: 'How sharing stops',
    notHeading: 'What Kinwren does not do',
    actions: {
      notifications: 'Allow notifications',
      foreground: 'Allow location',
      background: 'Allow all the time',
      ready: 'Start sharing',
    } as Record<string, string>,
    openSettings: 'Open Android settings',
  },

  pair: {
    nameLabel: 'Your name (your parents will see it)',
    codeLabel: 'Code from a parent',
    join: 'Join the family',
    readAgain: 'Read the notice again',
  },

  about: {
    noticeHeading: 'The notice you read when you joined',
  },

  screenTime: {
    title: 'Screen time is not tracked',
    body: 'Nothing about your app use is collected in this version. If that changes, this app will ask you first and show it here.',
  },
  chat: {
    title: 'Family chat is not available yet',
    body: 'No messages are sent or received in this version.',
  },
} as const;
