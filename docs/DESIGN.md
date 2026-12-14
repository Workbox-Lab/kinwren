# Design system (`@kinwren/ui`)

Status: every screen in both apps is built on this package (design PRs 1 to 5, DECISIONS 26 to 30). **Nothing here has run on a phone**: TEST-PLAN section M lists every check still waiting for a device.

## Where it lives and what it may do

- `packages/ui`, package `@kinwren/ui`. Pure presentation: React Native components, tokens and icons. No Firebase, no copy.
- The old `packages/shared/src/ui.tsx` (white page, five hard-coded colours) was removed in PR 5, when the last screen moved off it.
- Peer dependencies: `react`, `react-native`, `react-native-svg`, `react-native-safe-area-context`. The root `workspaces` glob already covers `packages/*`. Both apps list `react-native-svg` (installed with `npx expo install`, SDK version 15.16.0). It adds no permission, but a native module needs **one new dev-client build per app** before any screen can use it.
- English only. Strings are not translated in this redesign. Every visible string is a prop, and the words live in scanned copy objects, so a later extraction is mechanical.
- Icon and spacing props use `start` and `end`, never `left` and `right`, and no fixed `textAlign` left or right or `row-reverse` (tests fail on these), so right-to-left needs no rewrite.

## Words: where they come from (copy guard)

Components contain **no hard-coded visible text**. A test parses every `.tsx` in `packages/ui/src` and fails on JSX text or a literal `accessibilityLabel`, `accessibilityHint`, `placeholder`, `title`, `label` or `alt`. Screens pass strings from exported copy objects (`SIGNAL_COPY`, `PAIRING_NOTICE`, `DISCLOSURE`, `CAPABILITIES`, and a new object for any new wording).

`packages/shared/src/signalCopy.test.ts` scans for `FORBIDDEN_PHRASES`:

- the source of `packages/ui/src/**` and `apps/child/src/**` (new);
- `home.tsx`, `location.tsx`, `about.tsx`, `pair.tsx` (child) and `family.tsx` (parent). **What the scan does and does not do:** it checks for forbidden phrases only. It does not stop a hard-coded string in a screen or in `apps/child/src`; only the `packages/ui` parser test (JSX text, literal label props, default and fallback words for label props) does that, and only for components. A new screen's words must be put in a scanned copy object by convention and review. `about.tsx` does not exist yet and is scanned from the day it is added. `home.tsx` currently says "always shows" and that phrase is **pinned** in the test (it fails when the phrase is removed, so the pin gets deleted then);
- `GALLERY_COPY`, the sample words the gallery and component tests use.

## Colour

Two schemes (light, dark) and two personalities. Neutrals, status colours and SOS are shared; only `primary`, `primaryPressed` and `primarySoft` differ.

| Personality | Light primary | Dark primary |
| ----------- | ------------- | ------------ |
| parent      | `#1C5A44`     | `#6FCBA3`    |
| child       | `#0F6B73`     | `#5FD0D8`    |

Values are in `packages/ui/src/tokens.ts`. Changes from the first design spec:

- `border` light is `#7C8796` (was `#8A95A3`, which is 2.81:1 on the background and 2.61:1 on soft primary). It now passes 3:1 on every surface, soft primary and soft status backgrounds included (lowest 3.13).
- Child dark `primarySoft` is `#0F3034` so the border passes 3:1 on it. Other dark soft and pressed values the spec left open were chosen and are tested.
- `sun` (`#F2B84B`, 1.79:1 on white) is **decoration only**. It is not in the palette components read from. It lives in `DECORATION`, and a test allows it in `tokens.ts` and the empty-state illustration only and rejects it as a `color`.

### Contrast is data, and tested

`packages/ui/src/contrast.ts` lists every pair as data (`PAIRS`, 41 rows: use, foreground, background, kind). Each row is checked in all four combinations (164 checks). Text needs 4.5:1. Non-text (borders, focus ring, the SOS fill) needs 3:1. A new component that puts a colour on another surface adds its pair there first. The three groups the review found missing are in the list: border on the background and on soft primary, muted text on the soft status backgrounds, and `sun` (its ratios are asserted to stay under 3:1).

Rules: no opacity to express state (a test rejects `opacity:` in the source); a status is an icon, a word and a colour, never colour alone (`StatusChip` requires `icon`).

## Type, spacing, shape, targets

- Type scale: `display h1 h2 body bodyStrong small caption`; the child personality is one step larger. System font. Nothing under 12.
- **Font scaling:** body text is never capped. Only fixed-size chrome (`StatusChip`, later tab labels and the word in the SOS circle) passes `chrome` and stops at 1.3 (`CHROME_FONT_CAP`). A test checks that a chip is capped and body text is not. Text containers use `minHeight`, not `height`.
- Spacing 4, 8, 12, 16, 24, 32, 48. Radii step up one size for the child. Cards are flat with a 1 dp border.
- **Targets:** every `Touchable` is at least 48 dp tall and wide whatever it is asked for (`touchableStyle`). Parent buttons 48 and 56, child buttons 56 and 64. This is asserted **on style props** in a DOM. It is not measured layout: a parent view that squeezes a target is not caught, and nothing was measured on a phone.
- `Screen` caps content at 560 dp wide. **Before PR 2 uses `Screen`, check keyboard resize on an Android device:** `Screen` sets no keyboard behaviour on Android (edge-to-edge in SDK 58 may let the keyboard cover fields unless `softwareKeyboardLayoutMode` is `resize`). Not tested.

## Icons

32 Lucide icons are vendored in `src/icons/elements.ts` as element lists (paths, circles, rects, lines) on a 24 dp grid, 2 dp round stroke. Three names changed in Lucide, so local names map to current ones (`alert-octagon` is `octagon-alert`, `alert-triangle` is `triangle-alert`, `check-circle` is `circle-check`; `home` is `house`, `trash` is `trash-2`). `NOTICE` carries the Lucide ISC licence and the Feather MIT notice. Icons are decorative: hidden from TalkBack (`importantForAccessibility="no-hide-descendants"`). A standalone icon button is a `Touchable` with a label.

## Components

`ThemeProvider` and `useTheme`, `Text`, `Touchable`, `Button` (primary, secondary, quiet, danger, sos), `Card`, `ListRow`, `StatusChip`, `Banner`, `AlertCard`, `SignalCard`, `HoldRing`, `EmptyState`, `StateView`, `TextField`, `ChipGroup`, `Screen`, `Icon`. `TabBar` and `ConfirmDialog` are not built yet.

### SOS: Cancel and the hold ring (binding for the SOS screen)

- **No behaviour change to `armStep`.** Hold time, cancel window and effects stay as in DECISIONS 24.
- During the cancel window Cancel is a **secondary-style** button, **placed away from where the SOS button sat** (top of the card). The countdown ("sends in N seconds", `SIGNAL_COPY.cancelWindow`) is the focal element, not Cancel. Reason (review M3): the SOS press and an immediate second tap land on the same spot, and a large primary Cancel there would cancel a real SOS by accident. Spec item 6.1.1 ("large filled Cancel, 64 dp, in the SOS button's place") is replaced by this.
- `HoldRing` is presentation only. It takes `heldMs` and `holdMs` as props and keeps **no timer**: the screen derives them from the arm state it already keeps. `armStep` alone decides when the hold ends. No animation, so reduced motion needs no special case. Hidden from screen readers; the live region says what is happening.

### Status cards: qualifiers stay visible

`SignalCard` (child) and `AlertCard` (parent) show **every line without a tap** until the press or alert is finished (review M5). Only a finished one (`acknowledged` for a press; `seen` and `old` for an alert) may fold lines after the first behind a "details" toggle. **`not_sent` never folds**: its lines end with "Call a parent or your local emergency number now.", and a child whose SOS failed must see that without a tap (a test renders every not_sent outcome through `SignalCard` and asserts it). An `acknowledged` press folds because the headline already says a parent opened it; what stays visible is "Stored by the family service.", and the folded lines (`pushOrNone`, `parentOpened`) are qualifiers about a push that no longer matters once a parent has opened it. An unknown stage counts as not finished. This keeps "a push was sent ... does not mean a parent has seen it" and "it sends only while Kinwren can run" next to the headline. Both the exact time and the time since are shown, because a relative time goes stale on an open screen.

## Gallery and screenshots (not part of `npm run check`)

- `npm run preview -w @kinwren/ui` builds `packages/ui/preview/dist`.
- `npm run screenshots -w @kinwren/ui` photographs parent and child, light and dark, at 320, 360 and 411 wide into `packages/ui/preview/screenshots`. It needs Chrome (set `CHROME_PATH` if it is not the macOS default).
- Output is gitignored and excluded from prettier, eslint and typecheck. Comparison is by eye, not asserted. The page runs under `react-native-web`, so it shows hierarchy, colour and wrapping, not TalkBack, real font scale or a real display.

## Tests

`packages/ui` has its own vitest setup: `react-native` is aliased to `react-native-web`, the DOM is jsdom, and `@testing-library/react` renders. Two native libraries use their ESM build and two Flow-only internals are stubbed in `packages/ui/test` (test-only). The dev dependencies are in `packages/ui` only.

## App shell (design PR 2)

Both apps now sit inside `ThemeProvider` (parent and child personality) and follow the phone's light or dark setting. There is no switch in the app.

- **Tabs:** four per app. Child: Home, Check in, SOS, About. Parent: Map, Alerts, Places, Family. The bar is `TabBar` (56 dp, 72 dp for the child, labels wrap and stop growing at 1.3, bar grows with the text). The child SOS tab is a raised round item. **Tapping a tab only opens the screen; it sends nothing.** There is no SOS shortcut anywhere else.
- **Extra screens are stack routes, not hidden tabs.** Expo Router 58 sends a focused hidden tab back to the first tab, so a hidden Location tab could not be opened. Location, Screen time and Chat (child) and Controls and Activity (parent) are now files in `app/` next to `(tabs)`. Their URLs (`/location`, `/controls`, ...) are unchanged. They open from rows on About (child) and a "Coming later" block on Family (parent), with a back arrow in the header and no tab bar. Child location sharing is two taps from Home: About, then Location sharing. The Location screen itself is unchanged.
- **Alerts dot:** the Alerts tab shows a dot only while at least one SOS is open (`alertsDot`), and TalkBack reads "Alerts. An SOS is open." It reads open SOS only (`watchOpenSos`), so it adds one small query. No unseen count: that needs a stored "seen" marker and is a later decision.
- **Root states** (loading, removed, signed out, parent recovery failed) use the new components and are dark-capable. Their wording is unchanged (`SHELL_COPY.root`).
- **Foreground banner:** safe-area top, 48 dp Dismiss button, themed colours. An SOS banner stays until acted on; others go after 10 seconds.
- **Window background** follows the theme (`expo-system-ui`, new in both apps, no permission), and `userInterfaceStyle` is `automatic`. Needs a new dev-client build.
- **Stale text:** Map and Places no longer say the sign-in screens are "not built yet".

### Dark mode (history: screens that were not rebuilt yet)

Between PR 2 and PR 5 the screens that still used the old `ui.tsx` could not go dark (the old `colors` constant is read when a file loads), so they sat on a white scene with a dark status bar (`LEGACY_LIGHT_ROUTES`), and only the chrome and the new screens were dark. Each left the list when it was rebuilt; **PR 5 emptied it and deleted the list**. Every screen now follows the phone's setting, and a test fails if a legacy list or white scene comes back.

### Keyboard on Android (review S5, still unchecked)

`Screen` sets no keyboard behaviour on Android. With edge-to-edge in SDK 58 the keyboard may cover a field unless `softwareKeyboardLayoutMode` is `resize`. **Check on a device** (TEST-PLAN M5). Every form (pairing, sign in, create family, Places) is on `Screen` now. Not tested.

### Deep links to the stack routes, and text boxes on legacy screens

- A link straight to a stack route (`kinwren-child://location`, `/controls`) opens that screen with no tab behind it, so the header has no back arrow and the Android back button leaves the app. In-app opens from About and Family are fine, and no code opens such a link today (notification taps use `/(tabs)/alerts`, which still exists). If a link to one of these screens is ever needed, give it a parent route first.
- A `TextInput` with no colour takes the Android theme's text colour, which is light in dark mode. The only `TextInput` left is inside the themed `TextField`, which sets `color` and `placeholderTextColor`; a test scans for it and fails if any other `TextInput` appears.
- The Alerts dot has a white (`onSos`) ring, not a surface-coloured one. In dark mode the SOS red is only 2.4:1 against the active tab pill, and the ring separates the two.

## Child screens (design PR 3)

Home, SOS, Check in, Location, the pairing notice, About, Screen time and Chat are rebuilt on `@kinwren/ui` with the child look. The child app no longer has any legacy white scene: the list is gone, every screen follows the phone's light or dark setting, and the status bar is `auto` everywhere. No wording of the notice, the disclosure, the capability texts or the SOS and check-in copy changed.

- **SOS.** The 200 dp red circle with a hold ring is first on the screen, below one line of intro. Holding fills the ring (it only reads the held time; `armStep` still decides the hold, the cancel window and every effect, and no timer was added). When SOS arms, the circle stays where it was but is no longer a control, so a second tap on the same spot does nothing. The countdown card appears **below** it: the number in display type, the existing sentence ("It is saved on this phone and sends in N seconds. Press Cancel to stop it..."), a shrinking bar, and **Cancel as a secondary-style button** at the bottom of the card. The "How SOS works" card holds the best-effort text and stays visible. The position card holds the age or absence of the stored position.
- **Status card.** Every line is visible until the press is finished. A press that was not sent never folds, so "Call a parent or your local emergency number now." is always on screen for an unsent SOS. Both the exact time and the time since are shown.
- **Vibration.** One short buzz (40 ms) when SOS arms, by `shouldVibrateOnArm`. Nothing buzzes on a result ("stored", "push sent", "a parent opened it"): a buzz reads as "help is coming" and the copy promises none. No sound anywhere; the app has no audio dependency.
- **Home.** A status card ("Sharing your location: On or Off", "Parents can see it", and an "Open location sharing" button while it is off), then every capability with its full text and who sees it (nothing is collapsed behind a tap), then the not-built ones under "Not in this version". No SOS shortcut. The old line that said "always" is gone.
- **Location and the pairing notice.** The disclosure is three cards (what your parents can see, how sharing stops, what Kinwren does not do), the pairing notice is one card and a warning card for "Only continue if you know and trust...". `disclosureGroups` and `pairingGroups` decide only which card a paragraph goes in and a test proves none is dropped or reordered. **The accept button is the last element in the scrolling content, not pinned**, so a child cannot press it without scrolling past the whole notice. A pinned button would allow skipping.
- **Notice title and Home chip.** The location notice keeps its own title ("Share this phone's location with your family") as the heading of the first card, so the page still says what the child is agreeing to. The Home chip "Parents can see it" shows only while sharing is on, so it cannot read as "parents see my location now" when it is off.
- **Not done from the spec:** the "Step N of M" indicator and the one-sentence reasons beside each permission step (new words that need the owner's wording), grouping the code in fours, and moving the permission steps into Home (Location keeps its own screen, two taps from Home).
- **Keyboard (S5, still unchecked).** The pairing entry screen has two text fields on the new `Screen`, which sets no keyboard behaviour on Android. Check TEST-PLAN J9 and K7 on a device.

## Parent screens (design PR 4)

Map, Alerts, Family, sign in, reset password, create family, Controls and Activity are rebuilt on `@kinwren/ui` with the parent forest-green look. Only **Places** is still a legacy white page (a later change); `LEGACY_LIGHT_ROUTES` in the parent app is now `['places']` and the root stack and status bar follow the theme. No backend, rules, signal logic or permission changed. The words moved into `PARENT_COPY` (scanned) and are unchanged except where noted.

- **Alerts.** An open SOS or pick-up is an `AlertCard`: soft red with a thick start edge and an SOS icon, exact time and time since, every line visible, and the one "A parent has seen this" button (label unchanged: it is any parent, not necessarily you). Acknowledging calls the same `ackSignal`. A seen SOS or pick-up keeps every line too (`keepLines`): the position and "Call ..." are still what a parent needs. Only a seen "I'm OK" may fold its later lines. The best-effort note stays on the screen, as a blue info banner. The notification warning is an amber banner, never red, so it cannot look like an SOS. The unsent states of the child's SignalCard do not exist on the parent side: a parent alert is already stored by the server.
- **Map.** The plot is square and as wide as the screen (up to 420 dp). Names sit on a small pill, 12 sp or larger. An old position is a muted dot and a warning chip with the phone's own words, no opacity. "Open in your map app" is a 48 dp button. The "never live" note stays. The stale "sign-in screens are not built yet" sentence is gone.
- **Family.** Code in a card in large monospace type, not selectable, read out character by character, dropped on leaving the tab. Members are rows with a full-width outlined Remove button under the name (the old filled red button beside it squeezed the name). Removal and sign out still ask first. "Coming later" sits between people and account.
- **Sign in, reset, create family.** Same checks, calls and messages. The password gets a show or hide control. The reset message is the same for a known and an unknown address on purpose.
- **Not done:** an app mark or logo, day grouping in the Alerts feed, the "unseen" count on the Alerts tab, and a map picker. Places keeps its typed coordinates until its own change.
- **Keyboard (S5, still unchecked).** Sign in, create family and Places have text fields. `Screen` sets no Android keyboard behaviour. Check TEST-PLAN L9 and J9 on a device.
- **`StatusChip` now wraps** a long label inside the screen (the Map showed a cut-off chip for an old position).

### Announcements and the Map chip (review of PR 14)

- `Banner` takes `announce`: a polite live region, so TalkBack reads it when it appears. Every banner that shows the result of what the user just did sets it: wrong password, failed code, failed removal, failed acknowledge, the reset confirmation, the notification-off warning on Alerts, and the child's save and pairing errors. A banner that is on screen from the start (the best-effort note, a position notice) does not. An urgent banner always announces. Tests fail if an error banner is left silent.
- The Map chip is green only for a fresh position. No position yet is neutral, an old one is a warning. The plot places markers with `left`, not `start`: it is geography, so east stays east in any language.

## Places and polish (design PR 5)

The parent Places screen is on the design system and nothing in either app uses the old UI any more: `packages/shared/src/ui.tsx` is deleted and `LEGACY_LIGHT_ROUTES` is gone. No backend, rules or signal logic changed.

- **Places.** The geofence limits stay on the screen as a banner: alerts need two position updates in a row so they can be a few minutes late, the smallest radius is 150 m, up to 10 places. The radius field repeats the limits next to the field. Places are rows with a kind icon, the name, "kind, radius N m" and a 48 dp trash button that **asks before deleting** (new: it used to delete on one tap). "Add a place" offers a child's last known position first, then the kind chips (48 dp), a named field, the coordinates behind "Enter coordinates yourself", and the radius. All four fields are the themed `TextField` with a visible label. Saving is disabled at the limit and a save error is announced.
- **A place needs a position.** Saving with an empty latitude or longitude used to save 0, 0 (a valid point off West Africa). The screen now says "Choose a position first", opens the coordinate fields and does not call `savePlace` (`hasPosition`, tested). The limits banner has a short title ("Place alerts are not instant") and the full text as its body.
- **Map card.** The child name row opens the accuracy line only when there is one.
- **Contrast pair labels** in `contrast.ts` describe what is drawn.
- **Left for later (needs the owner or a device):** a logo and app icon, day grouping and an unseen count on Alerts, step-by-step permission help on the child Location screen, a map picker for Places, and everything in TEST-PLAN section M.
