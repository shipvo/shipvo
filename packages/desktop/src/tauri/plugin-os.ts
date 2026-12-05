import { desktopConfig, host } from "./_host.ts";

export type Platform = "linux" | "macos" | "ios" | "freebsd" | "dragonfly" | "netbsd" | "openbsd" | "solaris" | "android" | "windows";
export type OsType = "linux" | "windows" | "macos" | "ios" | "android";
export type Arch = "x86" | "x86_64" | "arm" | "aarch64" | "mips" | "powerpc" | "riscv64" | "s390x" | "sparc64";
export type Family = "unix" | "windows";

const NAME = { windows: "windows", mac: "macos", linux: "linux" } as const;

export function platform(): Platform {
  return NAME[host().os];
}
export function type(): OsType {
  return NAME[host().os];
}
export function arch(): Arch {
  return host().os === "mac" ? "aarch64" : "x86_64";
}
export function version(): string {
  const os = host().os;
  return os === "windows" ? "10.0.22631" : os === "mac" ? "14.5.0" : "6.8.0";
}
export function family(): Family {
  return host().os === "windows" ? "windows" : "unix";
}
export function eol(): string {
  return host().os === "windows" ? "\r\n" : "\n";
}
export function exeExtension(): string {
  return host().os === "windows" ? "exe" : "";
}
export async function locale(): Promise<string | null> {
  return host().locale || "en-US";
}
export async function hostname(): Promise<string | null> {
  return `shipvo-${desktopConfig().app ?? host().os}`.toLowerCase().replace(/[^a-z0-9-]/g, "-");
}
