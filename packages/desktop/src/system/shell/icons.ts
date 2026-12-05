// The shell's own glyphs: 24x24 viewBox, 1.5px strokes, round caps, currentColor. Drawn for this project.
const S = 'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';

export const GLYPHS: Record<string, string> = {
  search: '<circle cx="10.8" cy="10.8" r="6"/><path d="M15.4 15.4 20 20"/>',
  wifi: '<path d="M2.6 9.2a14 14 0 0 1 18.8 0"/><path d="M5.6 12.4a9.6 9.6 0 0 1 12.8 0"/><path d="M8.7 15.6a5.2 5.2 0 0 1 6.6 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
  "wifi-off": '<path d="M2.6 9.2a14 14 0 0 1 4-2.6M10 5.2a14 14 0 0 1 11.4 4M5.6 12.4a9.6 9.6 0 0 1 3.2-1.9M14 10.6a9.6 9.6 0 0 1 4.4 1.8M8.7 15.6a5.2 5.2 0 0 1 6.6 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/><path d="M3.5 3.5l17 17"/>',
  volume: '<path d="M4 9.6h3.4L12 6v12l-4.6-3.6H4z"/><path d="M15.6 9.2a4 4 0 0 1 0 5.6"/><path d="M18.2 6.6a7.6 7.6 0 0 1 0 10.8"/>',
  "volume-low": '<path d="M4 9.6h3.4L12 6v12l-4.6-3.6H4z"/><path d="M15.6 9.2a4 4 0 0 1 0 5.6"/>',
  "volume-mute": '<path d="M4 9.6h3.4L12 6v12l-4.6-3.6H4z"/><path d="M16 9.5l4.5 5M20.5 9.5 16 14.5"/>',
  battery: '<rect x="2.5" y="7" width="16" height="10" rx="2.5"/><path d="M21 10.4v3.2"/>',
  bolt: '<path d="M13 3 5.5 13.2h5.3L10 21l7.5-10.2h-5.3z"/>',
  bluetooth: '<path d="M7 7.6l10 8.8-5 4.4V3.2l5 4.4-10 8.8"/>',
  airplane: '<path d="M21 14.2 13.5 10V4.6a1.5 1.5 0 0 0-3 0V10L3 14.2v1.8l7.5-2v4.4l-2 1.5v1.4l3.5-1 3.5 1v-1.4l-2-1.5V14l7.5 2z"/>',
  moon: '<path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/>',
  "night-light": '<path d="M3.5 17h17"/><path d="M7.2 17a4.8 4.8 0 0 1 9.6 0"/><path d="M12 6.4v2.4M5.2 10.2l1.6 1.6M18.8 10.2l-1.6 1.6"/>',
  focus: '<circle cx="12" cy="12" r="8.2"/><path d="M8.4 12h7.2"/>',
  bell: '<path d="M6 16.2V11a6 6 0 0 1 12 0v5.2l1.6 2H4.4z"/><path d="M10 20.8a2.2 2.2 0 0 0 4 0"/>',
  power: '<path d="M12 3.2v8.2"/><path d="M6.6 6.6a8 8 0 1 0 10.8 0"/>',
  restart: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4.4 4.2v4.3h4.3"/>',
  sleep: '<path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2.2"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/>',
  user: '<circle cx="12" cy="8.4" r="3.6"/><path d="M4.6 20a7.4 7.4 0 0 1 14.8 0"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  "chevron-up": '<path d="M6 14.5 12 8.5l6 6"/>',
  "chevron-down": '<path d="M6 9.5l6 6 6-6"/>',
  "chevron-left": '<path d="M14.5 6 8.5 12l6 6"/>',
  "chevron-right": '<path d="M9.5 6l6 6-6 6"/>',
  check: '<path d="M5 12.6 9.8 17.4 19 7.6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  grid: '<rect x="4" y="4" width="6.4" height="6.4" rx="1.6"/><rect x="13.6" y="4" width="6.4" height="6.4" rx="1.6"/><rect x="4" y="13.6" width="6.4" height="6.4" rx="1.6"/><rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.6"/>',
  home: '<path d="M4 11 12 4l8 7"/><path d="M6 9.6V20h4.4v-5.4h3.2V20H18V9.6"/>',
  folder: '<path d="M3.5 7.2a1.7 1.7 0 0 1 1.7-1.7h4l2 2.2h7.6a1.7 1.7 0 0 1 1.7 1.7v7.6a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7z"/>',
  computer: '<rect x="3.5" y="4.5" width="17" height="11.5" rx="2"/><path d="M8.5 20h7M12 16v4"/>',
  trash: '<path d="M4.5 6.8h15M9.6 6.8V4.6h4.8v2.2"/><path d="M6.4 6.8l.9 12.2a1.6 1.6 0 0 0 1.6 1.5h6.2a1.6 1.6 0 0 0 1.6-1.5l.9-12.2"/><path d="M10 10.6v6M14 10.6v6"/>',
  info: '<circle cx="12" cy="12" r="8.2"/><path d="M12 11v5.2"/><circle cx="12" cy="7.9" r=".6" fill="currentColor"/>',
  screenshot: '<path d="M4 8V6.2A1.7 1.7 0 0 1 5.7 4.5H8M16 4.5h2.3A1.7 1.7 0 0 1 20 6.2V8M20 16v1.8a1.7 1.7 0 0 1-1.7 1.7H16M8 19.5H5.7A1.7 1.7 0 0 1 4 17.8V16"/><circle cx="12" cy="12" r="2.6"/>',
  controls: '<rect x="3.5" y="5" width="17" height="5.6" rx="2.8"/><circle cx="16.6" cy="7.8" r="1.4" fill="currentColor" stroke="none"/><rect x="3.5" y="13.4" width="17" height="5.6" rx="2.8"/><circle cx="7.4" cy="16.2" r="1.4" fill="currentColor" stroke="none"/>',
  eye: '<path d="M2.8 12S6.2 6 12 6s9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z"/><circle cx="12" cy="12" r="2.6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  dots: '<circle cx="5.5" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
};

/** The markup of a glyph at a size. Unknown names draw a plain square so nothing is ever blank. */
export function svg(name: string, size = 20): string {
  const body = GLYPHS[name] ?? '<rect x="5" y="5" width="14" height="14" rx="3"/>';
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false" ${S}>${body}</svg>`;
}

/** The launcher glyph on the Start button: four rounded tiles, drawn filled with the accent. */
export function startGlyph(size = 20): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false"><g fill="currentColor"><rect x="3.5" y="3.5" width="7.6" height="7.6" rx="1.8"/><rect x="12.9" y="3.5" width="7.6" height="7.6" rx="1.8"/><rect x="3.5" y="12.9" width="7.6" height="7.6" rx="1.8"/><rect x="12.9" y="12.9" width="7.6" height="7.6" rx="1.8"/></g></svg>`;
}

/** A battery with a fill bar for the level. */
export function batterySvg(level: number, charging: boolean, size = 20): string {
  const w = Math.max(0, Math.min(11.6, (level / 100) * 11.6));
  const low = level <= 15 && !charging;
  const fill = w > 0 ? `<rect x="4.7" y="9.2" width="${w.toFixed(1)}" height="5.6" rx="1.2" fill="${low ? "#e5484d" : "currentColor"}" stroke="none"/>` : "";
  const bolt = charging ? `<path d="M11.6 8.4 8.6 12.3h2.4l-.6 3.3 3-3.9h-2.4z" fill="var(--sd-bat-bolt,#fff)" stroke="none"/>` : "";
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false" ${S}>${GLYPHS.battery}${fill}${bolt}</svg>`;
}

/** An app tile for apps that ship no icon: a rounded square with the first letter. */
export function fallbackAppIcon(name: string): string {
  const letter = (String(name).trim()[0] ?? "?").toUpperCase().replace(/[<>&"']/g, "?");
  return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="currentColor" opacity=".16"/><text x="12" y="16.6" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor" font-family="system-ui,sans-serif">${letter}</text></svg>`;
}
