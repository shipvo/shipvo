// What each OS's shell builder returns to the layer.
export type ShellInstance = {
  /** Opens or closes a surface: the Start menu, Launchpad or Activities ("start"), quick settings / control centre / system menu, the clock flyout. */
  toggle(name: "start" | "quick-settings" | "calendar"): void;
  /** The state changed (settings, notifications, theme): redraw what shows it. */
  update(): void;
  /** Once a second, with the real time. */
  tick(now: Date): void;
  dispose(): void;
};
