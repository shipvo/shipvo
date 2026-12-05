import { host, state } from "./_host.ts";
import { need } from "./_caps.ts";
import { Image } from "./image.ts";

const perm = (op: string): [string, string] => [`clipboard-manager:allow-${op}`, `plugin:clipboard-manager|${op.replace(/-/g, "_")}`];
const check = (op: string) => need(...perm(op));

/** Write text to the simulated clipboard. */
export async function writeText(text: string, _opts?: { label?: string }): Promise<void> {
  check("write-text");
  state().bag.clipImage = null;
  host().clipboard.writeText(text);
}

export async function readText(): Promise<string> {
  check("read-text");
  return host().clipboard.readText();
}

/** The simulated clipboard holds text, so HTML is stored as its plain-text fallback. */
export async function writeHtml(html: string, altText?: string): Promise<void> {
  check("write-html");
  state().bag.clipImage = null;
  host().clipboard.writeText(altText ?? html.replace(/<[^>]*>/g, ""));
}

/** Put an image on the clipboard. It lives beside the text slot until text is written or the clipboard is cleared. */
export async function writeImage(image: Image | Uint8Array | ArrayBuffer | number[] | string): Promise<void> {
  check("write-image");
  const img = image instanceof Image ? image : typeof image === "string" ? await Image.fromPath(image) : await Image.fromBytes(image as Uint8Array);
  state().bag.clipImage = img;
  host().clipboard.clear();
}

export async function readImage(): Promise<Image> {
  check("read-image");
  const img = state().bag.clipImage as Image | null | undefined;
  if (!img) throw "The clipboard does not contain an image";
  return img;
}

/** Writes text that clipboard history tools should not keep. Stored as plain text here. */
export async function writeSecret(text: string): Promise<void> {
  check("write-secret");
  state().bag.clipImage = null;
  host().clipboard.writeText(text);
}

export async function clear(): Promise<void> {
  check("clear");
  state().bag.clipImage = null;
  host().clipboard.clear();
}
