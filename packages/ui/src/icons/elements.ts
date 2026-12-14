// Vendored from Lucide (lucide-static 1.91.0, ISC). See ../../NOTICE. Generated once from the SVG
// files; each icon is a list of elements on a 24x24 grid, drawn with a 2 dp round stroke.
// Local names follow the design spec; Lucide renamed three of them (see LUCIDE_NAME).

export type IconElement =
  | { t: 'path'; d: string }
  | { t: 'circle'; cx: number; cy: number; r: number }
  | { t: 'rect'; x: number; y: number; width: number; height: number; rx?: number }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { t: 'polyline'; points: string };

export const ICON_ELEMENTS = {
  home: [
    { t: 'path', d: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' },
    {
      t: 'path',
      d: 'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    },
  ],
  'map-pin': [
    {
      t: 'path',
      d: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0',
    },
    { t: 'circle', cx: 12, cy: 10, r: 3 },
  ],
  bell: [
    { t: 'path', d: 'M10.268 21a2 2 0 0 0 3.464 0' },
    {
      t: 'path',
      d: 'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326',
    },
  ],
  users: [
    { t: 'path', d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' },
    { t: 'path', d: 'M16 3.128a4 4 0 0 1 0 7.744' },
    { t: 'path', d: 'M22 21v-2a4 4 0 0 0-3-3.87' },
    { t: 'circle', cx: 9, cy: 7, r: 4 },
  ],
  shield: [
    {
      t: 'path',
      d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
    },
  ],
  heart: [
    {
      t: 'path',
      d: 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5',
    },
  ],
  battery: [
    { t: 'path', d: 'M22 14v-4' },
    { t: 'rect', x: 2, y: 6, width: 16, height: 12, rx: 2 },
  ],
  gauge: [
    { t: 'path', d: 'm12 14 4-4' },
    { t: 'path', d: 'M3.34 19a10 10 0 1 1 17.32 0' },
  ],
  clock: [
    { t: 'circle', cx: 12, cy: 12, r: 10 },
    { t: 'path', d: 'M12 6v6l4 2' },
  ],
  lock: [
    { t: 'rect', x: 3, y: 11, width: 18, height: 11, rx: 2 },
    { t: 'path', d: 'M7 11V7a5 5 0 0 1 10 0v4' },
  ],
  eye: [
    {
      t: 'path',
      d: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0',
    },
    { t: 'circle', cx: 12, cy: 12, r: 3 },
  ],
  'eye-off': [
    {
      t: 'path',
      d: 'M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49',
    },
    { t: 'path', d: 'M14.084 14.158a3 3 0 0 1-4.242-4.242' },
    {
      t: 'path',
      d: 'M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143',
    },
    { t: 'path', d: 'm2 2 20 20' },
  ],
  phone: [
    {
      t: 'path',
      d: 'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384',
    },
  ],
  'message-circle': [
    {
      t: 'path',
      d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
    },
  ],
  hourglass: [
    { t: 'path', d: 'M5 22h14' },
    { t: 'path', d: 'M5 2h14' },
    { t: 'path', d: 'M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22' },
    { t: 'path', d: 'M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2' },
  ],
  check: [{ t: 'path', d: 'M20 6 9 17l-5-5' }],
  'check-circle': [
    { t: 'circle', cx: 12, cy: 12, r: 10 },
    { t: 'path', d: 'm16 9-5.5 5.5L8 12' },
  ],
  'alert-triangle': [
    { t: 'path', d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' },
    { t: 'path', d: 'M12 9v4' },
    { t: 'path', d: 'M12 17h.01' },
  ],
  'alert-octagon': [
    { t: 'path', d: 'M12 16h.01' },
    { t: 'path', d: 'M12 8v4' },
    {
      t: 'path',
      d: 'M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z',
    },
  ],
  info: [
    { t: 'circle', cx: 12, cy: 12, r: 10 },
    { t: 'path', d: 'M12 16v-4' },
    { t: 'path', d: 'M12 8h.01' },
  ],
  'wifi-off': [
    { t: 'path', d: 'M12 20h.01' },
    { t: 'path', d: 'M8.5 16.429a5 5 0 0 1 7 0' },
    { t: 'path', d: 'M5 12.859a10 10 0 0 1 5.17-2.69' },
    { t: 'path', d: 'M19 12.859a10 10 0 0 0-2.007-1.523' },
    { t: 'path', d: 'M2 8.82a15 15 0 0 1 4.177-2.643' },
    { t: 'path', d: 'M22 8.82a15 15 0 0 0-11.288-3.764' },
    { t: 'path', d: 'm2 2 20 20' },
  ],
  navigation: [
    {
      t: 'path',
      d: 'M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z',
    },
  ],
  plus: [
    { t: 'path', d: 'M5 12h14' },
    { t: 'path', d: 'M12 5v14' },
  ],
  trash: [
    { t: 'path', d: 'M10 11v6' },
    { t: 'path', d: 'M14 11v6' },
    { t: 'path', d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' },
    { t: 'path', d: 'M3 6h18' },
    { t: 'path', d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' },
  ],
  'chevron-right': [{ t: 'path', d: 'm9 18 6-6-6-6' }],
  'chevron-down': [{ t: 'path', d: 'm6 9 6 6 6-6' }],
  x: [
    { t: 'path', d: 'M18 6 6 18' },
    { t: 'path', d: 'm6 6 12 12' },
  ],
  'log-out': [
    { t: 'path', d: 'm16 17 5-5-5-5' },
    { t: 'path', d: 'M21 12H9' },
    { t: 'path', d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' },
  ],
  car: [
    {
      t: 'path',
      d: 'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2',
    },
    { t: 'circle', cx: 7, cy: 17, r: 2 },
    { t: 'path', d: 'M9 17h6' },
    { t: 'circle', cx: 17, cy: 17, r: 2 },
  ],
  smile: [
    { t: 'path', d: 'M15 10V9' },
    { t: 'path', d: 'M16.472 15a6 6 0 0 1-8.943 0' },
    { t: 'path', d: 'M9 10V9' },
    { t: 'circle', cx: 12, cy: 12, r: 10 },
  ],
  mail: [
    { t: 'path', d: 'm22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7' },
    { t: 'rect', x: 2, y: 4, width: 20, height: 16, rx: 2 },
  ],
  key: [
    { t: 'path', d: 'm2 21 9.6-9.6' },
    { t: 'path', d: 'm7.5 15.5 2.3 2.3a1 1 0 0 1 0 1.4l-2.1 2.1a1 1 0 0 1-1.4 0L4 19' },
    { t: 'circle', cx: 15.5, cy: 7.5, r: 5.5 },
  ],
} as const satisfies Record<string, readonly IconElement[]>;

export type IconName = keyof typeof ICON_ELEMENTS;

/** Local name to the current Lucide name, where they differ. */
export const LUCIDE_NAME: Partial<Record<IconName, string>> = {
  home: 'house',
  'check-circle': 'circle-check',
  'alert-triangle': 'triangle-alert',
  'alert-octagon': 'octagon-alert',
  trash: 'trash-2',
};
