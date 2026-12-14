// Words for the parent screens that are not already in a guarded object (alertsModel,
// notificationRouting and locationView keep their own). One exported object so the copy test scans
// every string. Wording moved from the old screens is unchanged. Nothing here claims that help was
// sent or that anyone is coming: Kinwren is best effort and is not an emergency service.

export const PARENT_COPY = {
  alerts: {
    bestEffort:
      'Best effort: alerts can be late, repeated or missed. Kinwren is not an emergency service.',
    emptyTitle: 'No alerts yet',
    emptyBody:
      "SOS, pick-up requests, I'm OK check-ins and arrive and leave alerts for your places appear here. They are best effort and can be late or missed, so check the map as well. Kinwren is not an emergency service: in an emergency, call your local emergency number.",
    loadingTitle: 'Loading alerts',
    loadingBody: 'Checking for alerts.',
    errorTitle: 'Cannot show alerts',
    errorBody:
      'Kinwren could not read the alerts. If you were removed from this family, you no longer have access.',
    /** The label stays "A parent": it is any parent in the family, not necessarily you. */
    acknowledge: 'A parent has seen this',
    ackError: 'Could not mark this as seen. Check your connection and try again.',
    timeAgo: (rel: string) => `${rel} ago`,
    detailsShow: 'Show details',
    detailsHide: 'Hide details',
  },

  map: {
    noFamilyTitle: 'No family selected',
    noFamilyBody: 'Sign in and choose a family to see where your children are.',
    errorTitle: 'Cannot show the map',
    errorBody:
      'Kinwren could not read the family. If you were removed from this family, you no longer have access.',
    loading: 'Loading. Reading the family.',
    noChildrenTitle: 'No children yet',
    noChildrenBody:
      'Create a pairing code for a child. A child appears here after their phone shows the location notice and they have allowed location.',
    note: 'Positions are the last one each phone sent, never live. Sharing is best effort: it can pause when Android closes the app, the phone restarts or it has no signal.',
    plotLabel: 'Plot of places and children',
    plotCaption: 'Drawn without a map background. Open a child in your map app for streets.',
    openInMaps: 'Open in your map app',
    lastKnown: (name: string) => `${name}, last known`,
  },

  family: {
    noFamilyTitle: 'No family',
    noFamilyBody: 'Sign in to see your family.',
    addHeading: "Add a child's phone",
    addNote:
      'Make a code and give it to your child. The code works once and stops working after 15 minutes. When your child types it into Kinwren, their phone joins this family. Only share it with the child. Anyone who has it can join in that time.',
    expiresIn: (label: string) => `Expires in ${label}`,
    expired: 'That code has expired. Make a new one.',
    codeSpoken: (spaced: string) => `Code ${spaced}`,
    makeCode: 'Make a code for a child',
    makeNewCode: 'Make a new code',
    peopleHeading: 'People in this family',
    membersError: 'Cannot show the family. If you were removed, you no longer have access.',
    loading: 'Loading.',
    you: ' (you)',
    memberLine: (role: string, tail: string) => `${role}, ending ${tail}`,
    remove: (name: string) => `Remove ${name}`,
    removeNote:
      "Removing a child's phone stops it sharing its location with you and signs it out of Kinwren. It is the only way to stop sharing from your side.",
    accountHeading: 'Your account',
    signedInAs: (email: string) => `Signed in as ${email}`,
    emailFallback: 'your email account',
    signOut: 'Sign out',
    signOutTitle: 'Sign out?',
    signOutBody: 'You will need your email and password to sign in again.',
    cancel: 'Cancel',
  },

  auth: {
    titles: {
      'sign-in': 'Sign in',
      'sign-up': 'Create a parent account',
      reset: 'Reset your password',
    } as Record<string, string>,
    privacy:
      'Kinwren parent accounts use an email address and a password. The email stays with the sign-in service. It is not saved in your family data.',
    email: 'Email',
    password: 'Password',
    newPassword: 'Password (at least 8 characters)',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    sendReset: 'Send reset link',
    /** Same text whether or not the address has an account, on purpose. */
    resetNotice:
      'If an account exists for this email, a reset link is on its way. Check your spam folder too.',
    backToSignIn: 'Back to sign in',
    createAccount: 'Create a parent account',
    forgot: 'Forgot password',
  },

  createFamily: {
    title: 'Create your family',
    note: "You become the first parent. Next you can make a code for your child's phone. Kinwren saves the family name and the name you type here. Your email is not saved with them.",
    familyName: 'Family name',
    yourName: 'Your name',
    create: 'Create family',
    signOut: 'Sign out',
  },

  places: {
    noFamilyTitle: 'No family selected',
    noFamilyBody: 'Sign in and choose a family to set places.',
    errorTitle: 'Cannot show places',
    errorBody:
      'Kinwren could not read the places. If you were removed from this family, you no longer have access.',
    /** The limits are stated plainly: a place alert is late, and a small circle is not reliable. */
    note: (minRadius: number, maxPlaces: number) =>
      `Your child sees these places. Alerts need two position updates in a row on the other side, so they can arrive a few minutes late. The smallest radius is ${minRadius} m because phone positions are not precise enough for less. You can have up to ${maxPlaces} places.`,
    noteTitle: 'Place alerts are not instant',
    choosePosition: 'Choose a position first',
    empty: 'No places yet. Add one below.',
    subtitle: (kind: string, radius: number) => `${kind}, radius ${radius} m`,
    delete: (name: string) => `Delete ${name}`,
    deleteTitle: (name: string) => `Delete ${name}?`,
    deleteBody:
      'The place is removed for everyone in the family, and arrive and leave alerts for it stop.',
    deleteConfirm: 'Delete place',
    cancel: 'Cancel',
    addHeading: 'Add a place',
    standingHere: 'Standing at the place? Use a child\u2019s last known position:',
    useChild: (name: string, age: string) => `Use ${name}\u2019s last known position (${age})`,
    kindLabel: 'What kind of place',
    nameLabel: 'Name',
    nameHelper: (defaultName: string) => `If you leave it empty the name is ${defaultName}.`,
    enterCoords: 'Enter coordinates yourself',
    hideCoords: 'Hide coordinates',
    positionSet: (lat: string, lng: string) => `Position set: ${lat}, ${lng}`,
    latLabel: 'Latitude',
    lngLabel: 'Longitude',
    radiusLabel: 'Radius in metres',
    radiusHelper: (min: number, max: number) =>
      `At least ${min} m: phone positions are not precise enough for less. At most ${max} m.`,
    full: 'You have the most places allowed. Delete one first.',
    save: 'Save place',
    saveFailed: 'Could not save the place.',
  },

  controls: {
    title: 'No controls yet',
    body: 'Screen time limits and app limits are not built yet. Enforced app blocking is not promised: Android and Google Play restrict it.',
  },
  activity: {
    title: 'No activity yet',
    body: 'Detailed activity will be visible to parents only, and only for data the child can see is switched on. Nothing is collected in this version.',
  },
} as const;
