// The 49 built-in icon names of the Native SDK (https://native-sdk.dev/docs/components/icon), drawn here as our own simple
// 24x24 stroke shapes. These are not the SDK's artwork. Erasable TypeScript only.

const C = (cx: number, cy: number, r: number) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
const D = (d: string) => `<path d="${d}"/>`;
const DOT = (cx: number, cy: number) => `<circle cx="${cx}" cy="${cy}" r="1" fill="currentColor"/>`;

export const ICONS: Record<string, string> = {
  alert: D("M12 3 22 20H2z M12 9v5") + DOT(12, 17),
  archive: D("M3 4h18v4H3z M5 8v12h14V8 M10 12h4"),
  "arrow-down": D("M12 4v16 M6 14l6 6 6-6"),
  "arrow-right": D("M4 12h16 M14 6l6 6-6 6"),
  "arrow-up": D("M12 20V4 M6 10l6-6 6 6"),
  check: D("M4 12l5 5L20 6"),
  "check-circle": C(12, 12, 9) + D("M8 12l3 3 5-6"),
  "chevron-down": D("M6 9l6 6 6-6"),
  "chevron-left": D("M15 6l-6 6 6 6"),
  "chevron-right": D("M9 6l6 6-6 6"),
  "chevron-up": D("M6 15l6-6 6 6"),
  "circle-dot": C(12, 12, 9) + `<circle cx="12" cy="12" r="3" fill="currentColor"/>`,
  clock: C(12, 12, 9) + D("M12 7v5l3 2"),
  copy: `<rect x="9" y="9" width="11" height="11" rx="2"/>` + D("M5 15V6a2 2 0 012-2h9"),
  download: D("M12 4v11 M7 11l5 5 5-5 M4 20h16"),
  edit: D("M4 20l1-4L16 5l3 3L8 19z M14 7l3 3"),
  ellipsis: DOT(5, 12) + DOT(12, 12) + DOT(19, 12),
  "external-link": D("M14 4h6v6 M20 4l-9 9 M18 14v5H5V6h5"),
  eye: D("M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z") + C(12, 12, 3),
  "file-text": D("M6 3h8l5 5v13H6z M14 3v5h5 M9 13h6 M9 17h6"),
  folder: D("M3 6h6l2 2h10v11H3z"),
  "folder-open": D("M3 7h6l2 2h8v3 M3 19l3-8h16l-3 8z"),
  "git-branch": C(6, 5, 2) + C(6, 19, 2) + C(18, 8, 2) + D("M6 7v10 M18 10c0 5-8 3-12 7"),
  "git-merge": C(6, 5, 2) + C(6, 19, 2) + C(18, 13, 2) + D("M6 7v10 M18 11C18 7 10 8 6 7"),
  "git-pull-request": C(6, 5, 2) + C(6, 19, 2) + C(18, 19, 2) + D("M6 7v10 M18 17V9a3 3 0 00-3-3h-3 M14 3l-2 3 2 3"),
  info: C(12, 12, 9) + D("M12 11v6") + DOT(12, 7.5),
  menu: D("M4 6h16 M4 12h16 M4 18h16"),
  moon: D("M20 14A8 8 0 1110 4a7 7 0 0010 10z"),
  music: D("M9 18V6l10-2v12") + C(7, 18, 2) + C(17, 16, 2),
  "panel-left": `<rect x="3" y="4" width="18" height="16" rx="2"/>` + D("M9 4v16"),
  "panel-right": `<rect x="3" y="4" width="18" height="16" rx="2"/>` + D("M15 4v16"),
  pause: D("M8 5v14 M16 5v14"),
  play: D("M7 4l13 8-13 8z"),
  plus: D("M12 5v14 M5 12h14"),
  "refresh-cw": D("M20 11a8 8 0 00-14-4L4 9 M4 4v5h5 M4 13a8 8 0 0014 4l2-2 M20 20v-5h-5"),
  repeat: D("M17 2l4 4-4 4 M3 11V9a3 3 0 013-3h15 M7 22l-4-4 4-4 M21 13v2a3 3 0 01-3 3H3"),
  save: D("M5 3h11l3 3v15H5z M8 3v6h8V3 M8 21v-7h8v7"),
  search: C(11, 11, 7) + D("M16 16l5 5"),
  send: D("M21 3L10 14 M21 3l-7 18-4-7-7-4z"),
  settings: C(12, 12, 3.5) + D("M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2"),
  shuffle: D("M3 6h4l10 12h4 M3 18h4l3-4 M14 10l3-4h4 M18 3l3 3-3 3 M18 15l3 3-3 3"),
  "skip-back": D("M18 5L8 12l10 7z M6 5v14"),
  "skip-forward": D("M6 5l10 7-10 7z M18 5v14"),
  sun: C(12, 12, 4) + D("M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5"),
  terminal: D("M4 6l6 6-6 6 M12 18h8"),
  trash: D("M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6"),
  volume: D("M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 010 6 M18.5 6.5a8 8 0 010 11"),
  wrench: D("M14.5 6.5a4 4 0 005 5L10 21a2.1 2.1 0 01-3-3z"),
  x: D("M6 6l12 12 M18 6L6 18"),
  "x-circle": C(12, 12, 9) + D("M9 9l6 6 M15 9l-6 6"),
};

export const KNOWN_ICONS: readonly string[] = Object.keys(ICONS);

/** The fallback for an unknown name: a slashed circle, as the docs describe. */
const MISSING = C(12, 12, 9) + D("M5.6 5.6l12.8 12.8");

/** Inline SVG markup for an icon name. `app:<name>` icons are registered by the app natively and are not available here, so they draw the fallback. */
export function iconSvg(name: string): { svg: string; known: boolean } {
  const body = ICONS[name];
  return { svg: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body ?? MISSING}</svg>`, known: body !== undefined };
}
