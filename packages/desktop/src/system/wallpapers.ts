// The built-in wallpapers. The artwork is CSS in @shipvo/sim/desktop-frame.mjs (keyed by `data-wallpaper` on the desktop root);
// this list names them so Settings can offer them. A test keeps the two in step.
export const WALLPAPERS: { id: string; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "aurora", label: "Aurora" },
  { id: "dunes", label: "Dunes" },
  { id: "midnight", label: "Midnight" },
  { id: "meadow", label: "Meadow" },
  { id: "peaks", label: "Peaks" },
  { id: "bloom", label: "Bloom" },
  { id: "paper", label: "Paper" },
];

export const ACCENTS: { id: string; label: string; color: string }[] = [
  { id: "default", label: "System default", color: "" },
  { id: "blue", label: "Blue", color: "#2f6fe4" },
  { id: "teal", label: "Teal", color: "#0e8f8f" },
  { id: "green", label: "Green", color: "#2e9d57" },
  { id: "orange", label: "Orange", color: "#e5731f" },
  { id: "pink", label: "Pink", color: "#d6457c" },
  { id: "purple", label: "Purple", color: "#7a4fd1" },
];
