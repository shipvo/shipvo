// Maps, the pure side: a deterministic schematic city drawn around a coordinate. No DOM, so node can test it.
// Our own generated artwork: streets, blocks, parks and a river come from a seed, never from real map data.

/** A fast 32-bit integer hash of two cell numbers and a seed, as a number in [0, 1). */
export function hash01(seed: number, x: number, y: number): number {
  let n = (seed ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) >>> 0;
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b); n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35); n = (n ^ (n >>> 16)) >>> 0;
  return n / 4294967296;
}
/** The seed of a place: the same coordinates always give the same city. */
export function seedOf(lat: number, lon: number): number {
  const a = Math.round(lat * 100); const b = Math.round(lon * 100);
  return (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ 0x5bd1e995) >>> 0;
}

export const BLOCK = 120;       // one city block, in map units (1 unit is 1 metre in the story we tell)
export const STREET = 14;       // width of a minor street
export const MAJOR_EVERY = 4;   // every fourth street is an avenue
export const AVENUE = 26;

/** The river's centre line: y for a given x. */
export function riverY(seed: number, x: number): number {
  const ph = hash01(seed, 7, 3) * Math.PI * 2; const off = (hash01(seed, 11, 5) - 0.5) * 500 + 380;
  return off + 230 * Math.sin(x / 940 + ph) + 70 * Math.sin(x / 290 + ph * 1.7);
}
export const RIVER_HALF = 46;

export type BlockKind = "building" | "park" | "plaza" | "water";
export type Block = { kind: BlockKind; shade: number; parts: { x: number; y: number; w: number; h: number; tone: number }[] };

/** What stands on block (bx, by): its kind and, for buildings, a few footprints inside it. */
export function blockAt(seed: number, bx: number, by: number): Block {
  const cx = bx * BLOCK + BLOCK / 2; const cy = by * BLOCK + BLOCK / 2;
  if (Math.abs(cy - riverY(seed, cx)) < RIVER_HALF + BLOCK * 0.42) return { kind: "water", shade: 0, parts: [] };
  const r = hash01(seed, bx, by);
  const dist = Math.hypot(bx, by);
  if (r < 0.13) return { kind: "park", shade: hash01(seed, by, bx), parts: [] };
  if (r < 0.19) return { kind: "plaza", shade: hash01(seed, bx + 9, by), parts: [] };
  const n = 1 + Math.floor(hash01(seed, bx + 31, by - 17) * (dist < 3 ? 4 : 3));
  const parts: Block["parts"] = [];
  const pad = 9; const inner = BLOCK - STREET;
  for (let i = 0; i < n; i++) {
    const rx = hash01(seed, bx * 7 + i, by * 5 + 1); const ry = hash01(seed, bx * 3 + 2, by * 11 + i);
    const w = inner * (0.38 + 0.32 * rx); const hgt = inner * (0.34 + 0.34 * ry);
    const x = pad + (inner - w) * (n === 1 ? 0.5 : hash01(seed, i + 2, bx + by));
    const y = pad + (inner - hgt) * (n === 1 ? 0.5 : hash01(seed, bx - by, i + 5));
    parts.push({ x, y, w: Math.min(w, inner - 2), h: Math.min(hgt, inner - 2), tone: hash01(seed, bx + i * 13, by - i * 7) });
  }
  return { kind: "building", shade: hash01(seed, bx, by + 77), parts };
}

const STREET_NAMES = ["Mill", "Church", "Station", "Orchard", "Market", "Bridge", "Chapel", "High", "Park", "River", "Elm", "Cedar", "Harbour", "Garden", "School", "Union", "Meadow", "Canal"];
const STREET_KIND = ["Street", "Road", "Avenue", "Lane", "Way"];
/** The name of the avenue along grid line `i` (`vertical` true for x lines). */
export function streetName(seed: number, i: number, vertical: boolean): string {
  const a = Math.floor(hash01(seed, i * 2 + (vertical ? 1 : 0), 101) * STREET_NAMES.length);
  const k = Math.floor(hash01(seed, i * 3 + (vertical ? 5 : 0), 103) * STREET_KIND.length);
  return `${STREET_NAMES[a]} ${STREET_KIND[k]}`;
}

export type Place = { id: string; name: string; kind: string; x: number; y: number };
const PLACE_KINDS: { kind: string; names: string[] }[] = [
  { kind: "Park", names: ["Riverside Park", "Orchard Green", "Meadow Fields", "Linden Gardens"] },
  { kind: "Transport", names: ["Central Station", "North Terminal", "Harbour Stop"] },
  { kind: "Culture", names: ["City Library", "Town Museum", "Old Theatre", "Gallery Square"] },
  { kind: "Food", names: ["Corner Cafe", "Market Hall", "Bakery Row", "Noodle Kitchen"] },
  { kind: "Health", names: ["General Hospital", "Dental Clinic"] },
  { kind: "Shop", names: ["Market Square", "Hardware Store", "Book Corner"] },
];
/** Eight or so places on the map, at fixed offsets from the centre. */
export function placesFor(seed: number): Place[] {
  const out: Place[] = []; let n = 0;
  for (const g of PLACE_KINDS) {
    const count = g.kind === "Health" ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const name = g.names[Math.floor(hash01(seed, n * 5 + 1, 211) * g.names.length)];
      if (out.some((p) => p.name === name)) { n++; continue; }
      const bx = Math.round((hash01(seed, n, 223) - 0.5) * 12); const by = Math.round((hash01(seed, n, 227) - 0.5) * 8);
      const blk = blockAt(seed, bx, by);
      const p: Place = { id: `p${n}`, name, kind: g.kind, x: bx * BLOCK + BLOCK / 2, y: by * BLOCK + BLOCK / 2 };
      if (blk.kind !== "water") out.push(p);
      n++;
    }
  }
  return out;
}

/** Map units east and south of the origin for a latitude and longitude offset (a flat approximation, fine at city scale). */
export function toLatLon(lat0: number, lon0: number, x: number, y: number): { lat: number; lon: number } {
  return { lat: lat0 - y / 111_320, lon: lon0 + x / (111_320 * Math.max(0.2, Math.cos((lat0 * Math.PI) / 180))) };
}
export function distanceLabel(x: number, y: number): string {
  const m = Math.hypot(x, y);
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}
export function searchPlaces(places: Place[], q: string): Place[] {
  const t = q.trim().toLowerCase(); if (!t) return places;
  return places.filter((p) => p.name.toLowerCase().includes(t) || p.kind.toLowerCase().includes(t));
}
