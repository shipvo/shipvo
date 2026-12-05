// Open menus drawn as DOM in the overlay: popup menus, the menus that drop from the menu bar, and tray menus.
// One menu session is open at a time; submenus are further levels of the same session.
import type { DesktopOS, MenuItem } from "../types.ts";
import { ariaShortcut, formatAccelerator } from "./accel.ts";
import { css, h, layoutSize } from "./dom.ts";
import type { Pt } from "./dom.ts";
import { acceleratorOf, hasSubmenu, idOf, isEnabled, isSeparator, isVisible, kindOf, labelOf, submenuOf } from "./menu-model.ts";

export type MenuAnchor = {
  x: number; y: number;
  /** Open upward from y (for a tray in the bottom bar). */
  up?: boolean;
  /** The menu's accessible name. */
  label?: string;
  /** The label path that leads to this menu (for a menu that drops from a top level item). */
  path?: string[];
};

export type MenuLayerCtx = {
  doc: Document;
  root: HTMLElement;
  overlay(): HTMLElement;
  os(): DesktopOS;
  /** Runs an item's click or role. `siblings` is the list it sits in; `path` is the label path to it. */
  activate(item: MenuItem, siblings: MenuItem[], path: string[]): void;
  log(kind: string, detail: Record<string, unknown>): void;
};

type Level = { el: HTMLElement; items: MenuItem[]; path: string[]; rows: HTMLElement[]; owner: HTMLElement | null };
type Session = { resolve: (id: string | null) => void; backdrop: HTMLElement; levels: Level[]; rootItems: MenuItem[] };

export function createMenuLayer(ctx: MenuLayerCtx) {
  let session: Session | null = null;

  function closeLevelsFrom(s: Session, depth: number) {
    while (s.levels.length > depth) { const l = s.levels.pop() as Level; l.el.remove(); l.owner?.setAttribute("aria-expanded", "false"); }
  }

  function closeAll(result: string | null = null) {
    const s = session; if (!s) return;
    session = null;
    for (const l of s.levels) l.el.remove();
    s.backdrop.remove();
    s.levels.length = 0;
    ctx.log("menu.close", { chosen: result });
    s.resolve(result);
  }

  function place(level: Level, at: { x: number; y: number; up?: boolean; leftOf?: number }) {
    const size = layoutSize(level.el, { width: 220, height: 30 * Math.max(1, level.rows.length) });
    const area = layoutSize(ctx.root, { width: 1280, height: 800 });
    let x = at.x; let y = at.y;
    if (at.up) y = y - size.height;
    if (x + size.width > area.width - 4) x = at.leftOf !== undefined ? at.leftOf - size.width : area.width - size.width - 4;
    if (y + size.height > area.height - 4) y = area.height - size.height - 4;
    css(level.el, { left: Math.max(0, Math.round(x)) + "px", top: Math.max(0, Math.round(y)) + "px" });
  }

  function renderLevel(s: Session, items: MenuItem[], at: { x: number; y: number; up?: boolean; leftOf?: number }, path: string[], label: string, owner: HTMLElement | null): Level {
    // A submenu is an sd-menu nested inside its item; a top level menu sits in the overlay.
    const doc = ctx.doc; const os = ctx.os();
    const el = h(doc, "div", { "data-part": "menu", role: "menu", class: "sd-menu", "aria-label": label || "Menu", tabindex: "-1" });
    css(el, owner ? { position: "absolute", left: "100%", top: "-5px", pointerEvents: "auto" } : { position: "absolute", zIndex: "20", pointerEvents: "auto", minWidth: "160px" });
    const level: Level = { el, items, path, rows: [], owner };
    const shown = items.filter((i) => isVisible(i));
    for (const item of shown) {
      if (isSeparator(item)) { el.appendChild(h(doc, "hr", { role: "separator", class: "sd-menu-sep" })); continue; }
      const kind = kindOf(item, os);
      const enabled = isEnabled(item);
      const label = labelOf(item);
      const acc = acceleratorOf(item, os);
      const role = kind === "checkbox" ? "menuitemcheckbox" : kind === "radio" ? "menuitemradio" : "menuitem";
      const row = h(doc, "button", {
        type: "button", role, class: "sd-menu-item", "data-item-id": idOf(item),
        "aria-disabled": enabled ? undefined : "true",
        "aria-checked": kind === "checkbox" || kind === "radio" ? String(!!item.checked) : undefined,
        "aria-haspopup": kind === "submenu" ? "menu" : undefined,
        "aria-expanded": kind === "submenu" ? "false" : undefined,
        "aria-keyshortcuts": acc ? ariaShortcut(acc, os) || undefined : undefined,
        "data-accelerator": acc,
      });
      css(row, { display: "flex", width: "100%", textAlign: "left" });
      row.appendChild(h(doc, "span", { class: "sd-menu-label", text: label }));
      if (acc) row.appendChild(h(doc, "span", { class: "sd-menu-accel", "aria-hidden": "true", text: formatAccelerator(acc, os) }));
      if (kind === "submenu") row.appendChild(h(doc, "span", { class: "sd-menu-arrow", "aria-hidden": "true", text: "›" }));
      row.addEventListener("click", (ev: Event) => {
        ev.stopPropagation?.();
        if (!enabled) return;
        if (kind === "submenu") { openSub(s, level, row, item); return; }
        const itemPath = [...path, label];
        const id = idOf(item);
        const siblings = items;
        closeAll(id);
        ctx.activate(item, siblings, itemPath);
      });
      row.addEventListener("mouseenter", () => {
        const depth = s.levels.indexOf(level) + 1;
        if (s.levels.length > depth) closeLevelsFrom(s, depth);
        if (kind === "submenu" && enabled) openSub(s, level, row, item);
      });
      level.rows.push(row);
      el.appendChild(row);
    }
    (owner ?? ctx.overlay()).appendChild(el);
    s.levels.push(level);
    if (!owner) place(level, at);
    return level;
  }

  function openSub(s: Session, parent: Level, row: HTMLElement, item: MenuItem) {
    const depth = s.levels.indexOf(parent) + 1;
    closeLevelsFrom(s, depth);
    const sub = submenuOf(item, ctx.os()) ?? [];
    row.setAttribute("aria-expanded", "true");
    renderLevel(s, sub, { x: 0, y: 0 }, [...parent.path, labelOf(item)], labelOf(item), row);
  }

  /** Shows a menu and resolves with the id of the item chosen, or null when it is dismissed. */
  function show(items: MenuItem[], anchor: MenuAnchor): Promise<string | null> {
    closeAll(null);
    return new Promise((resolve) => {
      const backdrop = h(ctx.doc, "div", { "data-part": "menu-backdrop" });
      css(backdrop, { position: "absolute", left: "0", top: "0", right: "0", bottom: "0", zIndex: "19", pointerEvents: "auto" });
      backdrop.addEventListener("pointerdown", () => closeAll(null));
      backdrop.addEventListener("click", () => closeAll(null));
      backdrop.addEventListener("contextmenu", (e: Event) => { e.preventDefault?.(); closeAll(null); });
      ctx.overlay().appendChild(backdrop);
      const s: Session = { resolve, backdrop, levels: [], rootItems: items };
      session = s;
      const level = renderLevel(s, items, anchor, anchor.path ?? [], anchor.label ?? "Menu", null);
      ctx.log("menu.open", { label: anchor.label ?? null, items: items.filter(isVisible).filter((i) => !isSeparator(i)).map(labelOf) });
      const first = level.rows.find((r) => r.getAttribute("aria-disabled") !== "true");
      (first ?? level.el).focus?.();
    });
  }

  /** Arrow keys, Escape and Enter for an open menu. Returns true when the key was used. */
  function handleKey(e: { key?: string; preventDefault?: () => void }): boolean {
    const s = session; if (!s) return false;
    const top = s.levels[s.levels.length - 1];
    const enabledRows = top.rows.filter((r) => r.getAttribute("aria-disabled") !== "true");
    const cur = Math.max(0, enabledRows.indexOf(ctx.doc.activeElement as HTMLElement));
    const hasFocus = enabledRows.includes(ctx.doc.activeElement as HTMLElement);
    switch (e.key) {
      case "Escape": e.preventDefault?.(); if (s.levels.length > 1) { closeLevelsFrom(s, s.levels.length - 1); (top.owner)?.focus?.(); } else closeAll(null); return true;
      case "ArrowDown": e.preventDefault?.(); enabledRows[hasFocus ? (cur + 1) % enabledRows.length : 0]?.focus?.(); return true;
      case "ArrowUp": e.preventDefault?.(); enabledRows[hasFocus ? (cur - 1 + enabledRows.length) % enabledRows.length : enabledRows.length - 1]?.focus?.(); return true;
      case "ArrowRight": {
        const row = ctx.doc.activeElement as HTMLElement;
        const idx = top.rows.indexOf(row);
        const visible = top.items.filter((i) => isVisible(i) && !isSeparator(i));
        const item = idx >= 0 ? visible[idx] : undefined;
        if (item && hasSubmenu(item, ctx.os()) && isEnabled(item)) { e.preventDefault?.(); openSub(s, top, row, item); const sub = s.levels[s.levels.length - 1]; sub.rows[0]?.focus?.(); }
        return true;
      }
      case "ArrowLeft": if (s.levels.length > 1) { e.preventDefault?.(); closeLevelsFrom(s, s.levels.length - 1); top.owner?.focus?.(); } return true;
      default: return false;
    }
  }

  return {
    show, closeAll, handleKey,
    isOpen: () => session !== null,
    /** The items of the deepest open level, with the label path to it. Used by `menu.click` and `describe`. */
    openLevel(): { items: MenuItem[]; path: string[]; root: MenuItem[] } | null {
      const s = session; if (!s) return null;
      const l = s.levels[s.levels.length - 1];
      return { items: l.items, path: l.path, root: s.rootItems };
    },
  };
}

export type MenuLayer = ReturnType<typeof createMenuLayer>;
export type { Pt };
