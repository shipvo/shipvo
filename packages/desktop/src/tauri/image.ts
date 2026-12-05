import { host } from "./_host.ts";
import { Resource } from "./core.ts";

let rids = 0;

/** An RGBA image. The simulator keeps the bytes in memory and never decodes a file format. */
export class Image extends Resource {
  #rgba: Uint8Array;
  #w: number;
  #h: number;
  constructor(rgba: Uint8Array, width: number, height: number) {
    super(++rids);
    this.#rgba = rgba;
    this.#w = width;
    this.#h = height;
  }
  static async new(rgba: number[] | Uint8Array | ArrayBuffer, width: number, height: number): Promise<Image> {
    return new Image(rgba instanceof ArrayBuffer ? new Uint8Array(rgba) : Uint8Array.from(rgba), width, height);
  }
  /** Reads the bytes as raw RGBA of a square image; the simulator cannot decode PNG or ICO. */
  static async fromBytes(bytes: number[] | Uint8Array | ArrayBuffer): Promise<Image> {
    const b = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : Uint8Array.from(bytes);
    const side = Math.max(1, Math.floor(Math.sqrt(b.length / 4)));
    return new Image(b, side, side);
  }
  static async fromPath(path: string): Promise<Image> {
    const r = host().fs.readFile(path);
    return Image.fromBytes(typeof r === "string" ? new TextEncoder().encode(r) : r);
  }
  async rgba(): Promise<Uint8Array> {
    return this.#rgba;
  }
  async size(): Promise<{ width: number; height: number }> {
    return { width: this.#w, height: this.#h };
  }
}

export async function transformImage<T>(image: Image | string | Uint8Array | ArrayBuffer | number[] | null | undefined): Promise<Image | null> {
  if (image == null) return null;
  if (image instanceof Image) return image;
  if (typeof image === "string") return Image.fromPath(image);
  return Image.fromBytes(image as Uint8Array);
}
