// Design tokens and the stylesheet for the Native markup components (https://native-sdk.dev/docs/theming).
// The token NAMES, the two packs (`house`, `geist`), the radius scale and the structure follow the docs. The numeric values of
// the house pack are not published, so the values below are our own; the stand-in does not claim pixel parity. Fonts are the
// system stacks of each OS (the real SDK bundles the Geist typeface; we do not ship it). Erasable TypeScript only.
import type { DesktopOS } from "../types.ts";

export const COLOR_TOKEN_NAMES = [
  "background", "surface", "surface_subtle", "surface_pressed", "text", "text_muted",
  "syntax_plain", "syntax_comment", "syntax_keyword", "syntax_literal", "syntax_function", "syntax_property", "syntax_constant",
  "border", "accent", "accent_text", "destructive", "destructive_text", "success", "success_text", "warning", "warning_text",
  "info", "info_text", "focus_ring", "shadow", "scrim", "disabled",
] as const;
export type ColorName = (typeof COLOR_TOKEN_NAMES)[number];
export type ColorTokens = Record<ColorName, string>;
export const RADIUS_NAMES = ["sm", "md", "lg", "xl", "none"] as const;
export type RadiusName = (typeof RADIUS_NAMES)[number];

export type ThemePack = "house" | "geist";
export type ThemeOptions = {
  pack?: ThemePack;
  scheme?: "light" | "dark";
  /** `#rrggbb`, replaces the pack's accent (ignored under high contrast, as documented). */
  accent?: string;
  highContrast?: boolean;
  reduceMotion?: boolean;
  os?: DesktopOS;
};

export type Tokens = {
  pack: ThemePack;
  scheme: "light" | "dark";
  colors: ColorTokens;
  radius: Record<RadiusName, number>;
  /** Control heights: sm, default, lg. */
  heights: { sm: number; default: number; lg: number };
  typography: { body: number; label: number; title: number; button: number; heading: number; display: number };
  reduceMotion: boolean;
  highContrast: boolean;
};

const HOUSE_LIGHT: ColorTokens = {
  background: "#ffffff", surface: "#fafafa", surface_subtle: "#f4f4f5", surface_pressed: "#e4e4e7", text: "#18181b", text_muted: "#6b6b76",
  syntax_plain: "#18181b", syntax_comment: "#6b7280", syntax_keyword: "#b4005a", syntax_literal: "#0a5ec2", syntax_function: "#6d28d9", syntax_property: "#0f766e", syntax_constant: "#b45309",
  border: "#e4e4e7", accent: "#18181b", accent_text: "#fafafa", destructive: "#dc2626", destructive_text: "#fef2f2", success: "#15803d", success_text: "#f0fdf4",
  warning: "#b45309", warning_text: "#fffbeb", info: "#7c3aed", info_text: "#f5f3ff", focus_ring: "#71717a", shadow: "rgba(0,0,0,0.14)", scrim: "rgba(0,0,0,0.42)", disabled: "#d4d4d8",
};
const HOUSE_DARK: ColorTokens = {
  background: "#0a0a0a", surface: "#141414", surface_subtle: "#1c1c1f", surface_pressed: "#2a2a2e", text: "#fafafa", text_muted: "#a1a1aa",
  syntax_plain: "#f4f4f5", syntax_comment: "#8b8b95", syntax_keyword: "#ff7ab6", syntax_literal: "#6cb6ff", syntax_function: "#b794f6", syntax_property: "#4fd1c5", syntax_constant: "#f6ad55",
  border: "#2a2a2e", accent: "#fafafa", accent_text: "#18181b", destructive: "#ef4444", destructive_text: "#fef2f2", success: "#22c55e", success_text: "#052e16",
  warning: "#f59e0b", warning_text: "#1c1202", info: "#a78bfa", info_text: "#1e1033", focus_ring: "#a1a1aa", shadow: "rgba(0,0,0,0.6)", scrim: "rgba(0,0,0,0.6)", disabled: "#3f3f46",
};
const GEIST_LIGHT: ColorTokens = { ...HOUSE_LIGHT, background: "#ffffff", surface: "#fafafa", surface_subtle: "#f2f2f2", surface_pressed: "#ebebeb", text: "#171717", text_muted: "#666666", border: "#ebebeb", accent: "#171717", focus_ring: "#0072f5", info: "#8e4ec6" };
const GEIST_DARK: ColorTokens = { ...HOUSE_DARK, background: "#000000", surface: "#0a0a0a", surface_subtle: "#111111", surface_pressed: "#1f1f1f", text: "#ededed", text_muted: "#a1a1a1", border: "#1f1f1f", accent: "#ededed", accent_text: "#0a0a0a", focus_ring: "#52a8ff", info: "#bf7af0" };
const HC_LIGHT: Partial<ColorTokens> = { text: "#000000", text_muted: "#303030", border: "#000000", focus_ring: "#0000ee" };
const HC_DARK: Partial<ColorTokens> = { text: "#ffffff", text_muted: "#e0e0e0", border: "#ffffff", focus_ring: "#ffff00" };

function contrastInk(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? "#18181b" : "#fafafa";
}

export function tokensFor(o: ThemeOptions = {}): Tokens {
  const pack = o.pack ?? "house";
  const scheme = o.scheme ?? "light";
  let colors = pack === "geist" ? (scheme === "dark" ? GEIST_DARK : GEIST_LIGHT) : scheme === "dark" ? HOUSE_DARK : HOUSE_LIGHT;
  colors = { ...colors };
  if (o.highContrast) Object.assign(colors, scheme === "dark" ? HC_DARK : HC_LIGHT);
  else if (o.accent && /^#[0-9a-fA-F]{6}$/.test(o.accent)) { colors.accent = o.accent; colors.accent_text = contrastInk(o.accent); }
  const os = o.os ?? "linux";
  const corner = pack === "geist" ? 6 : os === "windows" ? 4 : 6;
  return {
    pack, scheme, colors,
    radius: { sm: Math.max(2, corner - 2), md: corner, lg: corner + 2, xl: corner + 6, none: 0 },
    heights: pack === "geist" ? { sm: 32, default: 40, lg: 48 } : { sm: 28, default: 32, lg: 40 },
    typography: { body: 14, label: 13, title: 16, button: 14, heading: 20, display: 32 },
    reduceMotion: Boolean(o.reduceMotion), highContrast: Boolean(o.highContrast),
  };
}

/** The system font stack of each simulated OS. */
export function fontStack(os: DesktopOS = "linux"): string {
  if (os === "windows") return '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  if (os === "mac") return '-apple-system, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif';
  return '"Cantarell", "Ubuntu", "Noto Sans", system-ui, sans-serif';
}
export const MONO_STACK = 'ui-monospace, "Cascadia Mono", "SF Mono", "DejaVu Sans Mono", Menlo, Consolas, monospace';

export function cssVariables(t: Tokens): string {
  let s = "";
  for (const k of COLOR_TOKEN_NAMES) s += `--ns-${k.replace(/_/g, "-")}:${t.colors[k]};`;
  for (const k of RADIUS_NAMES) s += `--ns-r-${k}:${t.radius[k]}px;`;
  s += `--ns-h-sm:${t.heights.sm}px;--ns-h:${t.heights.default}px;--ns-h-lg:${t.heights.lg}px;`;
  s += `--ns-fs:${t.typography.body}px;--ns-fs-sm:${t.typography.label - 1}px;--ns-fs-title:${t.typography.title}px;--ns-fs-heading:${t.typography.heading}px;--ns-fs-display:${t.typography.display}px;`;
  return s;
}

/** The CSS variable for a documented color token name (`text_muted` -> `var(--ns-text-muted)`), or null for an unknown name. */
export function colorVar(name: string): string | null {
  return (COLOR_TOKEN_NAMES as readonly string[]).includes(name) ? `var(--ns-${name.replace(/_/g, "-")})` : null;
}
export function radiusVar(name: string): string | null {
  return (RADIUS_NAMES as readonly string[]).includes(name) ? `var(--ns-r-${name})` : null;
}

/** The whole stylesheet. Every rule starts with `.ns-app`, so it cannot leak into the app page. */
export function stylesheet(o: ThemeOptions = {}): string {
  const t = tokensFor(o);
  const os = o.os ?? "linux";
  const A = ".ns-app";
  const motion = t.reduceMotion ? "none" : "background-color .12s, border-color .12s, opacity .12s, transform .12s";
  return `
${A}{${cssVariables(t)}position:relative;box-sizing:border-box;width:100%;height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden;background:var(--ns-background);color:var(--ns-text);font:var(--ns-fs)/1.4 ${fontStack(os)};-webkit-font-smoothing:antialiased}
${A} *,${A} *::before,${A} *::after{box-sizing:border-box}
${A} .ns-view{flex:1;min-height:0;display:flex;flex-direction:column;position:relative}
${A} .ns-root{flex:1;min-height:0}
${A} [data-ns]{min-width:0}
${A} .ns-row,${A} .ns-tabs,${A} .ns-toggle-group,${A} .ns-radio-group,${A} .ns-breadcrumb,${A} .ns-pagination,${A} .ns-input-group-actions,${A} .ns-table-row{display:flex;flex-direction:row;align-items:stretch}
${A} .ns-row{align-items:stretch}
${A} .ns-column,${A} .ns-list,${A} .ns-tree,${A} .ns-table,${A} .ns-timeline,${A} .ns-scroll-inner,${A} .ns-dropdown-menu,${A} .ns-menu-surface{display:flex;flex-direction:column;align-items:stretch}
${A} .ns-stack,${A} .ns-panel,${A} .ns-card,${A} .ns-bubble,${A} .ns-alert,${A} .ns-input-group,${A} .ns-resizable{display:grid;grid-template:1fr/1fr;position:relative}
${A} .ns-stack>*,${A} .ns-panel>*,${A} .ns-card>*,${A} .ns-bubble>*,${A} .ns-alert>*,${A} .ns-resizable>*{grid-area:1/1;min-width:0}
${A} .ns-grid{display:grid}
${A} .ns-stack{position:relative}
${A} .ns-scroll{overflow:auto;min-height:0;display:flex;flex-direction:column}
${A} .ns-spacer{flex:0 0 auto}
${A} .ns-separator{background:var(--ns-border);flex:0 0 1px;align-self:stretch;height:1px}
${A} .ns-row>.ns-separator,${A} .ns-tabs>.ns-separator,${A} .ns-breadcrumb>.ns-separator{width:1px;height:auto}
${A} .ns-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
${A} .ns-text[data-wrap="true"]{white-space:normal;overflow:visible;overflow-wrap:anywhere}
${A} .ns-text[data-overflow="clip"]{text-overflow:clip}
${A} .ns-text[data-size="heading"]{font-size:var(--ns-fs-heading);font-weight:600;line-height:1.25}
${A} .ns-text[data-size="display"]{font-size:var(--ns-fs-display);font-weight:700;line-height:1.15}
${A} .ns-text[data-size="sm"],${A} .ns-table-cell[data-size="sm"]{font-size:var(--ns-fs-sm)}
${A} .ns-text[data-size="lg"]{font-size:var(--ns-fs-title)}
${A} .ns-text[data-pressable],${A} [data-pressable]{cursor:pointer}
${A} .ns-text[data-align="center"],${A} .ns-status-bar[data-align="center"],${A} .ns-table-cell[data-align="center"]{text-align:center}
${A} .ns-text[data-align="end"],${A} .ns-status-bar[data-align="end"],${A} .ns-table-cell[data-align="end"]{text-align:end}
${A} .ns-span-mono{font-family:${MONO_STACK}}
${A} .ns-button,${A} .ns-toggle,${A} .ns-toggle-button,${A} .ns-segmented-control,${A} .ns-select{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:var(--ns-h);padding:0 14px;border-radius:var(--ns-r-md);border:1px solid var(--ns-border);background:var(--ns-surface-subtle);color:var(--ns-text);font:inherit;font-size:var(--ns-fs);cursor:pointer;white-space:nowrap;transition:${motion};user-select:none}
${A} .ns-button:hover,${A} .ns-toggle-button:hover,${A} .ns-segmented-control:hover,${A} .ns-toggle:hover,${A} .ns-select:hover{background:var(--ns-surface-pressed)}
${A} .ns-button[data-variant="primary"]{background:var(--ns-accent);color:var(--ns-accent-text);border-color:var(--ns-accent)}
${A} .ns-button[data-variant="primary"]:hover{filter:brightness(1.12)}
${A} .ns-button[data-variant="secondary"]{background:var(--ns-surface-subtle);border-color:transparent}
${A} .ns-button[data-variant="outline"]{background:transparent}
${A} .ns-button[data-variant="ghost"]{background:transparent;border-color:transparent}
${A} .ns-button[data-variant="ghost"]:hover{background:var(--ns-surface-subtle)}
${A} .ns-button[data-variant="destructive"]{background:var(--ns-destructive);color:var(--ns-destructive-text);border-color:var(--ns-destructive)}
${A} .ns-button:active{transform:translateY(.5px)}
${A} [data-size="sm"].ns-button,${A} [data-size="sm"].ns-select,${A} [data-size="sm"].ns-segmented-control,${A} [data-size="sm"].ns-toggle-button{height:var(--ns-h-sm);padding:0 10px;font-size:var(--ns-fs-sm)}
${A} [data-size="lg"].ns-button,${A} [data-size="lg"].ns-select{height:var(--ns-h-lg);padding:0 20px;font-size:var(--ns-fs-title)}
${A} [data-size="icon"].ns-button{width:var(--ns-h);padding:0}
${A} [data-selected="true"].ns-button[data-variant="outline"],${A} [data-selected="true"].ns-toggle-button,${A} [data-selected="true"].ns-segmented-control,${A} [data-checked="true"].ns-toggle{background:var(--ns-surface-pressed);border-color:var(--ns-text-muted)}
${A} .ns-button-group{display:inline-flex}
${A} .ns-button-group[data-gap="0"]>.ns-button{border-radius:0;margin-left:-1px}
${A} .ns-button-group[data-gap="0"]>.ns-button:first-child{border-radius:var(--ns-r-md) 0 0 var(--ns-r-md);margin-left:0}
${A} .ns-button-group[data-gap="0"]>.ns-button:last-child{border-radius:0 var(--ns-r-md) var(--ns-r-md) 0}
${A} .ns-tabs{gap:2px;padding:3px;background:var(--ns-surface-subtle);border-radius:var(--ns-r-lg);align-self:flex-start}
${A} .ns-tabs>.ns-button{background:transparent;border-color:transparent;height:calc(var(--ns-h-sm))}
${A} .ns-tabs>.ns-button[data-selected="true"]{background:var(--ns-background);border-color:var(--ns-border);box-shadow:0 1px 2px var(--ns-shadow)}
${A} [data-disabled="true"]{opacity:.5;pointer-events:none}
${A} :focus-visible{outline:2px solid var(--ns-focus-ring);outline-offset:1px}
${A} .ns-card{background:var(--ns-background);border:1px solid var(--ns-border);border-radius:var(--ns-r-xl);box-shadow:0 1px 3px var(--ns-shadow);padding:24px}
${A} .ns-card[data-size="sm"]{padding:16px}
${A} .ns-panel{background:var(--ns-surface);border:1px solid var(--ns-border);border-radius:var(--ns-r-lg)}
${A} .ns-alert{border:1px solid var(--ns-border);border-radius:var(--ns-r-lg);padding:12px 16px;background:var(--ns-background)}
${A} .ns-alert-title{display:flex;align-items:center;gap:8px;font-weight:600}
${A} .ns-alert[data-variant="destructive"]{color:var(--ns-destructive);border-color:var(--ns-destructive)}
${A} .ns-alert-body{display:flex;flex-direction:column;gap:4px;padding-left:24px}
${A} .ns-bubble{background:var(--ns-surface-subtle);border-radius:var(--ns-r-xl);padding:10px 12px;max-width:80%;width:fit-content;position:relative}
${A} .ns-bubble[data-variant="primary"]{background:var(--ns-accent);color:var(--ns-accent-text)}
${A} .ns-bubble[data-variant="outline"]{background:transparent;border:1px solid var(--ns-border)}
${A} .ns-bubble[data-variant="ghost"]{background:transparent;max-width:none;width:auto}
${A} .ns-bubble[data-variant="destructive"]{background:var(--ns-destructive);color:var(--ns-destructive-text)}
${A} .ns-reactions{position:absolute;bottom:-10px;right:8px;background:var(--ns-background);color:var(--ns-text);border:1px solid var(--ns-border);border-radius:999px;padding:0 6px;font-size:var(--ns-fs-sm)}
${A} .ns-badge{display:inline-flex;align-items:center;gap:4px;align-self:flex-start;padding:1px 8px;border-radius:999px;font-size:var(--ns-fs-sm);font-weight:600;background:var(--ns-accent);color:var(--ns-accent-text);border:1px solid transparent}
${A} .ns-badge[data-variant="secondary"]{background:var(--ns-surface-pressed);color:var(--ns-text)}
${A} .ns-badge[data-variant="outline"]{background:transparent;color:var(--ns-text);border-color:var(--ns-border)}
${A} .ns-badge[data-variant="destructive"]{background:var(--ns-destructive);color:var(--ns-destructive-text)}
${A} .ns-badge[data-variant="ghost"]{background:transparent;color:var(--ns-text)}
${A} .ns-avatar{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;background:var(--ns-surface-pressed);color:var(--ns-text);font-weight:600;font-size:var(--ns-fs-sm);flex:0 0 auto}
${A} .ns-status-bar{padding:6px 12px;border-top:1px solid var(--ns-border);background:var(--ns-surface);color:var(--ns-text-muted);font-size:var(--ns-fs-sm);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:0 0 auto}
${A} .ns-checkbox,${A} .ns-switch,${A} .ns-radio{display:inline-flex;align-items:center;gap:8px;cursor:pointer;user-select:none}
${A} .ns-box{width:16px;height:16px;border:1px solid var(--ns-text-muted);border-radius:4px;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;background:var(--ns-background);color:var(--ns-accent-text)}
${A} [data-checked="true"]>.ns-box{background:var(--ns-accent);border-color:var(--ns-accent)}
${A} .ns-box svg{width:12px;height:12px;display:none}
${A} [data-checked="true"]>.ns-box svg{display:block}
${A} .ns-dot{width:16px;height:16px;border:1px solid var(--ns-text-muted);border-radius:50%;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto}
${A} .ns-dot::after{content:"";width:8px;height:8px;border-radius:50%;background:var(--ns-accent);display:none}
${A} [data-checked="true"]>.ns-dot::after{display:block}
${A} .ns-track{width:34px;height:20px;border-radius:999px;background:var(--ns-disabled);position:relative;flex:0 0 auto;transition:${motion}}
${A} .ns-track::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--ns-background);box-shadow:0 1px 2px var(--ns-shadow);transition:${t.reduceMotion ? "none" : "left .12s"}}
${A} [data-checked="true"]>.ns-track{background:var(--ns-accent)}
${A} [data-checked="true"]>.ns-track::after{left:16px}
${A} .ns-input,${A} .ns-text-field,${A} .ns-search-field,${A} .ns-combobox,${A} .ns-textarea{height:var(--ns-h);padding:0 10px;border-radius:var(--ns-r-md);border:1px solid var(--ns-border);background:var(--ns-background);color:var(--ns-text);font:inherit;min-width:0;width:100%}
${A} .ns-textarea{height:auto;min-height:72px;padding:8px 10px;resize:none;display:block}
${A} .ns-input:focus,${A} .ns-text-field:focus,${A} .ns-search-field:focus,${A} .ns-combobox:focus,${A} .ns-textarea:focus{outline:2px solid var(--ns-focus-ring);outline-offset:0}
${A} .ns-input-group{border:1px solid var(--ns-border);border-radius:var(--ns-r-lg);background:var(--ns-background);grid-template-rows:1fr auto}
${A} .ns-input-group>*{grid-area:auto}
${A} .ns-input-group .ns-textarea{border:0;outline:0;background:transparent;height:100%}
${A} .ns-input-group-actions{padding:6px;gap:6px;align-items:center}
${A} .ns-slider{appearance:none;-webkit-appearance:none;height:20px;margin:0;background:transparent;width:100%;accent-color:var(--ns-accent)}
${A} .ns-progress{height:8px;border-radius:999px;background:var(--ns-surface-pressed);overflow:hidden;min-width:60px}
${A} .ns-progress>span{display:block;height:100%;background:var(--ns-accent);border-radius:999px}
${A} .ns-skeleton{background:var(--ns-surface-pressed);border-radius:var(--ns-r-md);min-height:12px;min-width:24px;${t.reduceMotion ? "" : "animation:ns-pulse 1.6s ease-in-out infinite"}}
@keyframes ns-pulse{50%{opacity:.5}}
${A} .ns-spinner{width:20px;height:20px;border-radius:50%;border:2px solid var(--ns-surface-pressed);border-top-color:var(--ns-text-muted);${t.reduceMotion ? "" : "animation:ns-spin .8s linear infinite"};flex:0 0 auto}
@keyframes ns-spin{to{transform:rotate(360deg)}}
${A} .ns-icon{display:inline-flex;width:16px;height:16px;flex:0 0 auto;color:var(--ns-text)}
${A} .ns-icon svg,${A} .ns-button svg,${A} .ns-menu-item svg,${A} .ns-list-item svg{width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
${A} .ns-button .ns-icon,${A} .ns-list-item .ns-icon,${A} .ns-menu-item .ns-icon{width:16px;height:16px;color:inherit}
${A} .ns-list-item,${A} .ns-menu-item{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:var(--ns-r-md);cursor:pointer;min-height:28px;user-select:none}
${A} .ns-list-item:hover,${A} .ns-menu-item:hover{background:var(--ns-surface-subtle)}
${A} [data-selected="true"].ns-list-item,${A} [data-selected="true"].ns-menu-item{background:var(--ns-surface-pressed)}
${A} .ns-dropdown-menu,${A} .ns-menu-surface,${A} .ns-popover{background:var(--ns-background);border:1px solid var(--ns-border);border-radius:var(--ns-r-lg);box-shadow:0 8px 24px var(--ns-shadow);padding:4px;z-index:50;min-width:120px}
${A} .ns-dropdown-menu[data-anchor],${A} .ns-popover[data-anchor],${A} .ns-tooltip[data-anchor]{position:absolute;left:0}
${A} [data-anchor="below"]{top:100%;margin-top:var(--ns-anchor-offset,4px)}
${A} [data-anchor="above"]{bottom:100%;margin-bottom:var(--ns-anchor-offset,4px)}
${A} [data-anchor-align="end"]{left:auto;right:0}
${A} [data-anchor-align="stretch"]{right:0;min-width:100%}
${A} .ns-tooltip{background:var(--ns-text);color:var(--ns-background);padding:4px 8px;border-radius:var(--ns-r-md);font-size:var(--ns-fs-sm);white-space:nowrap;z-index:60;pointer-events:none}
${A} .ns-tooltip[data-anchor]{display:none}
${A} .ns-tooltip[data-open="true"]{display:block}
${A} .ns-scrim{position:absolute;inset:0;background:var(--ns-scrim);z-index:90;display:flex}
${A} .ns-dialog,${A} .ns-drawer,${A} .ns-sheet{background:var(--ns-background);border:1px solid var(--ns-border);box-shadow:0 12px 40px var(--ns-shadow);display:grid;grid-template:1fr/1fr;position:relative;max-width:100%;max-height:100%;overflow:auto}
${A} .ns-scrim[data-kind="dialog"]{align-items:center;justify-content:center}
${A} .ns-scrim[data-kind="drawer"]{align-items:flex-end}
${A} .ns-scrim[data-kind="sheet"]{justify-content:flex-end}
${A} .ns-dialog{border-radius:var(--ns-r-xl);min-width:260px}
${A} .ns-drawer{width:100%;border-radius:var(--ns-r-xl) var(--ns-r-xl) 0 0}
${A} .ns-sheet{height:100%;border-radius:var(--ns-r-xl) 0 0 var(--ns-r-xl)}
${A} .ns-surface-title{position:absolute;top:16px;left:24px;font-weight:600;font-size:var(--ns-fs-title);z-index:1}
${A} .ns-accordion{display:flex;flex-direction:column;border-bottom:1px solid var(--ns-border)}
${A} .ns-accordion-head{display:flex;align-items:center;justify-content:space-between;padding:12px 0;cursor:pointer;font-weight:500;background:none;border:0;color:inherit;font:inherit;width:100%;text-align:start}
${A} .ns-accordion-body{padding-bottom:12px}
${A} .ns-table-row{border-bottom:1px solid var(--ns-border);align-items:center;min-height:32px}
${A} .ns-table-row:hover{background:var(--ns-surface-subtle)}
${A} [data-selected="true"].ns-table-row{background:var(--ns-surface-pressed)}
${A} .ns-table-cell{padding:6px 8px;flex:1 1 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
${A} .ns-breadcrumb{align-items:center;gap:8px}
${A} .ns-pagination{align-items:center;gap:4px;justify-content:center}
${A} .ns-stepper{display:flex;align-items:center;gap:8px}
${A} .ns-step{display:flex;align-items:center;gap:8px;color:var(--ns-text-muted)}
${A} .ns-step[data-state="active"]{color:var(--ns-text);font-weight:600}
${A} .ns-step[data-state="done"]{color:var(--ns-text)}
${A} .ns-step-dot{width:20px;height:20px;border-radius:50%;border:1px solid var(--ns-text-muted);display:inline-flex;align-items:center;justify-content:center;font-size:11px;flex:0 0 auto}
${A} .ns-step[data-state="done"] .ns-step-dot,${A} .ns-step[data-state="active"] .ns-step-dot{background:var(--ns-accent);color:var(--ns-accent-text);border-color:var(--ns-accent)}
${A} .ns-step-line{flex:1 1 16px;height:1px;background:var(--ns-border);min-width:16px}
${A} .ns-timeline-item{display:flex;gap:12px;padding-bottom:16px;position:relative}
${A} .ns-timeline-item[data-pressable]:hover{background:var(--ns-surface-subtle)}
${A} .ns-tl-dot{width:22px;height:22px;border-radius:50%;background:var(--ns-surface-pressed);display:inline-flex;align-items:center;justify-content:center;font-size:11px;flex:0 0 auto}
${A} .ns-timeline-item[data-variant="primary"] .ns-tl-dot{background:var(--ns-accent);color:var(--ns-accent-text)}
${A} .ns-timeline-item[data-variant="destructive"] .ns-tl-dot{background:var(--ns-destructive);color:var(--ns-destructive-text)}
${A} .ns-timeline-item:not([data-connector="false"])::before{content:"";position:absolute;left:10px;top:24px;bottom:2px;width:1px;background:var(--ns-border)}
${A} .ns-tl-title{font-weight:600}
${A} .ns-tl-desc,${A} .ns-tl-meta{color:var(--ns-text-muted);font-size:var(--ns-fs-sm)}
${A} .ns-code{font-family:${MONO_STACK};font-size:13px;color:var(--ns-syntax-plain);margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
${A} .ns-code[data-wrap="false"]{white-space:pre;overflow:auto}
${A} .ns-code .ln{display:inline-block;width:2.5em;color:var(--ns-text-muted);user-select:none;text-align:right;padding-right:1em}
${A} .ns-code .add{background:color-mix(in srgb,var(--ns-success) 18%,transparent);display:inline-block;width:100%}
${A} .ns-code .del{background:color-mix(in srgb,var(--ns-destructive) 18%,transparent);display:inline-block;width:100%}
${A} .tk-c{color:var(--ns-syntax-comment)}${A} .tk-k{color:var(--ns-syntax-keyword)}${A} .tk-s{color:var(--ns-syntax-literal)}${A} .tk-n{color:var(--ns-syntax-constant)}${A} .tk-f{color:var(--ns-syntax-function)}
${A} .ns-markdown{display:flex;flex-direction:column;gap:8px}
${A} .ns-markdown h1,${A} .ns-markdown h2,${A} .ns-markdown h3{margin:8px 0 0;line-height:1.25}
${A} .ns-markdown p,${A} .ns-markdown ul,${A} .ns-markdown ol{margin:0}
${A} .ns-markdown code{font-family:${MONO_STACK};background:var(--ns-surface-subtle);padding:0 4px;border-radius:4px}
${A} .ns-markdown pre{background:var(--ns-surface-subtle);padding:10px;border-radius:var(--ns-r-md);overflow:auto;margin:0}
${A} .ns-chart{display:block;width:100%}
${A} .ns-chart svg{width:100%;height:100%;display:block}
${A} .ns-placeholder{display:flex;align-items:center;justify-content:center;border:1px dashed var(--ns-text-muted);border-radius:var(--ns-r-md);color:var(--ns-text-muted);font-size:var(--ns-fs-sm);padding:8px;text-align:center;background:repeating-linear-gradient(135deg,transparent 0 8px,var(--ns-surface-subtle) 8px 16px)}
${A} .ns-split{display:flex;flex-direction:row}
${A} .ns-split-bar{flex:0 0 auto;background:var(--ns-border);cursor:col-resize;width:var(--ns-split-gap,6px)}
${A} .ns-split>.ns-split-pane{min-width:0;display:flex;flex-direction:column;overflow:hidden}
${A} .ns-ctx{position:absolute;z-index:99;pointer-events:auto}
${A} .ns-scrim{pointer-events:auto}
${A} .ns-surface-body{min-width:0}
`;
}
