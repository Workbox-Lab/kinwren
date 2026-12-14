// The route structure of each app, as data, so a test can hold it. Words live in SHELL_COPY
// (packages/shared/src/shellCopy.ts) under the same route name. URLs are part of push notification
// routes, TEST-PLAN rows and deep links: do not rename a route.
//
// Why the extra screens are stack routes next to (tabs), not hidden tabs: in Expo Router 58 a tab
// that is hidden cannot be opened. If one becomes focused the navigator sends the user back to the
// first tab. A stack route keeps its URL (/location) and opens with a back arrow.

import type { IconName } from './icons/elements';

export interface RouteSpec {
  /** File name, also the URL path. */
  route: string;
  icon: IconName;
}

/** Child app tabs, in order: Home, Check in, SOS, About. Files are in app/(tabs). */
export const CHILD_TABS: readonly RouteSpec[] = [
  { route: 'home', icon: 'home' },
  { route: 'check-in', icon: 'smile' },
  { route: 'sos', icon: 'alert-octagon' },
  { route: 'about', icon: 'info' },
];

/** Child screens with no tab, opened from rows on About. Files are in app/. */
export const CHILD_EXTRA_ROUTES: readonly RouteSpec[] = [
  { route: 'location', icon: 'map-pin' },
  { route: 'screen-time', icon: 'hourglass' },
  { route: 'chat', icon: 'message-circle' },
];

/** Parent app tabs, in order: Map, Alerts, Places, Family. Files are in app/(tabs). */
export const PARENT_TABS: readonly RouteSpec[] = [
  { route: 'map', icon: 'map-pin' },
  { route: 'alerts', icon: 'bell' },
  { route: 'places', icon: 'home' },
  { route: 'family', icon: 'users' },
];

/** Parent screens with no tab, opened from "Coming later" rows on Family. Files are in app/. */
export const PARENT_EXTRA_ROUTES: readonly RouteSpec[] = [
  { route: 'controls', icon: 'gauge' },
  { route: 'activity', icon: 'clock' },
];

/** An urgent banner (an SOS) stays until someone acts on it. Others go after this long. */
export const BANNER_AUTO_DISMISS_MS = 10_000;
export const bannerAutoDismissMs = (urgent: boolean): number | null =>
  urgent ? null : BANNER_AUTO_DISMISS_MS;

/** The Alerts tab shows a dot only while at least one SOS is open. Nothing else lights it. */
export const alertsDot = (openSosCount: number): boolean => openSosCount > 0;
