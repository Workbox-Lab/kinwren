// Words for the app shell: tab labels, the About screen, the "Coming later" rows, the root
// loading, removed and signed-out screens and the foreground banner. Kept in one exported object
// so the copy test (signalCopy.test.ts) scans every string. The wording of the removed and
// signed-out screens is unchanged from before the redesign. Route names are in
// packages/ui/src/shell.ts and must not change.

export const SHELL_COPY = {
  tabs: {
    // Child
    home: 'Home',
    'check-in': 'Check in',
    sos: 'SOS',
    about: 'About',
    location: 'Location',
    'screen-time': 'Screen time',
    chat: 'Chat',
    // Parent
    map: 'Map',
    alerts: 'Alerts',
    places: 'Places',
    family: 'Family',
    controls: 'Controls',
    activity: 'Activity',
  } as Record<string, string>,

  /** The Alerts tab name while an SOS is open. States a fact (it is open), not an outcome. */
  alertsTabOpenSos: 'Alerts. An SOS is open.',

  childAbout: {
    subtitle: 'Where things are in Kinwren.',
    locationHeading: 'Location',
    locationTitle: 'Location sharing',
    locationBody: 'Start sharing your location, or see where it stands.',
    comingLaterHeading: 'Coming later',
    screenTimeTitle: 'Screen time',
    screenTimeBody: 'Not built yet. Nothing about your app use is collected.',
    chatTitle: 'Family chat',
    chatBody: 'Not built yet. No messages are sent or received.',
  },

  parentComingLater: {
    heading: 'Coming later',
    controlsTitle: 'Controls',
    controlsBody: 'Not built yet. Screen time and app limits are not available.',
    activityTitle: 'Activity',
    activityBody: 'Not built yet. Nothing is collected in this version.',
  },

  root: {
    loadingTitle: 'Loading',
    childLoadingBody: 'Starting Kinwren.',
    parentLoadingBody: 'Checking your account.',
    removedTitle: 'Removed from the family',
    childEnterCode: 'Enter a new code',
    parentSignInAgain: 'Sign in again',
    signedOutTitle: 'Signed out',
    signedOutBody:
      'This phone is no longer signed in to Kinwren, so it cannot share anything. Sharing is stopped. Ask a parent for a new code to join again.',
    recoveryTitle: 'Cannot find your family',
    recoveryBody:
      'Kinwren could not check whether your account already has a family. Check your internet connection and try again. Creating a new family now could leave your first one without a parent.',
    tryAgain: 'Try again',
    signOut: 'Sign out',
  },

  banner: {
    openHint: 'Tap to open Alerts',
    openSpoken: 'Open alerts.',
    dismiss: 'Dismiss',
  },
} as const;
