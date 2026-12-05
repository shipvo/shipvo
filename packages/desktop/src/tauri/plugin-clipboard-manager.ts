import { host } from "./_host.ts";

/** Write text to the simulated clipboard. */
export async function writeText(text: string, _opts?: { label?: string }): Promise<void> {
  host().clipboard.writeText(text);
}

export async function readText(): Promise<string> {
  return host().clipboard.readText();
}

/** The simulated clipboard holds text only, so HTML is stored as its plain-text fallback. */
export async function writeHtml(html: string, altHtml?: string): Promise<void> {
  host().clipboard.writeText(altHtml ?? html.replace(/<[^>]*>/g, ""));
}

export async function clear(): Promise<void> {
  host().clipboard.clear();
}
