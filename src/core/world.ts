/** Builds one bay from a seed: cliffs, ledges, caves, wrecks, finds and the animals that live there. */
import { kindIndex, KINDS } from './items';
import { createRng, int, next, range, type Rng } from './rng';

export const WIDTH = 56;
export const HEIGHT = 600;
export const FLOOR = 578;
export const BOAT_X = 28;
/** World units per displayed metre. */
export const UNITS_PER_METRE = 8;
export const DIVER_R = 1.05;

export type RockStyle = 'ledge' | 'boulder' | 'cave' | 'wreck' | 'floor';
/** A thick segment: the only solid shape in the sea besides the two cliffs. */
export interface Rock { x1: number; y1: number; x2: number; y2: number; r: number; style: RockStyle }
export type WreckKind = 'sponger' | 'amphora' | 'steamer' | 'plane';
export interface Wreck { kind: WreckKind; x: number; y: number; flip: boolean }
export interface Pocket { x: number; y: number; r: number }
export interface Current { y: number; h: number; vx: number }
export interface Net { x: number; y: number; w: number; h: number }
export type CreatureKind = 'jelly' | 'turtle' | 'moray' | 'octopus' | 'seal' | 'grouper' | 'urchin';
export interface Creature { kind: CreatureKind; x: number; y: number; hx: number; hy: number; phase: number; amp: number; dir: number; timer: number }
export interface Item { kind: number; x: number; y: number; taken: boolean }

export interface World {
  seed: number;
  /** Cliff faces, one x per WALL_STEP of depth. */
  left: number[];
  right: number[];
  rocks: Rock[];
  wrecks: Wreck[];
  pockets: Pocket[];
  currents: Current[];
  nets: Net[];
  creatures: Creature[];
  items: Item[];
  /** Rocks touching each band of BAND units of depth. */
  bands: number[][];
}

export const WALL_STEP = 10;
const BAND = 20;

export function wallAt(side: number[], y: number): number {
  const f = Math.max(0, Math.min(side.length - 1.001, y / WALL_STEP));
  const i = Math.floor(f);
  return side[i]! + (side[i + 1]! - side[i]!) * (f - i);
}

export interface Hit { nx: number; ny: number; depth: number }

/** Deepest overlap of a circle with the solid world, or null. */
export function collide(w: World, x: number, y: number, r: number, out: Hit): Hit | null {
  let best = 0;
  let nx = 0;
  let ny = 0;
  const l = wallAt(w.left, y) + r - x;
  if (l > best) { best = l; nx = 1; ny = 0; }
  const rr = x - (wallAt(w.right, y) - r);
  if (rr > best) { best = rr; nx = -1; ny = 0; }
  const band = w.bands[Math.max(0, Math.min(w.bands.length - 1, Math.floor(y / BAND)))]!;
  for (let i = 0; i < band.length; i++) {
    const s = w.rocks[band[i]!]!;
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len = dx * dx + dy * dy;
    let t = len > 0 ? ((x - s.x1) * dx + (y - s.y1) * dy) / len : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = x - (s.x1 + dx * t);
    const py = y - (s.y1 + dy * t);
    const lim = s.r + r;
    const d2 = px * px + py * py;
    if (d2 >= lim * lim) continue;
    const d = Math.sqrt(d2);
    const depth = lim - d;
    if (depth > best) {
      best = depth;
      if (d > 1e-6) { nx = px / d; ny = py / d; } else { nx = 0; ny = -1; }
    }
  }
  if (best <= 0) return null;
  out.nx = nx;
  out.ny = ny;
  out.depth = best;
  return out;
}

const probe: Hit = { nx: 0, ny: 0, depth: 0 };
export const solid = (w: World, x: number, y: number, r: number): boolean => collide(w, x, y, r, probe) !== null;

/** Whether the straight line between two points stays in open water. */
export function clearLine(w: World, x0: number, y0: number, x1: number, y1: number, r = 0.3): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 0.6);
  for (let i = 1; i < n; i++) if (solid(w, x0 + (dx * i) / n, y0 + (dy * i) / n, r)) return false;
  return true;
}

// ---- Navigation grid, shared by the generator (reachability) and the bot ----
export const CELL = 2;
export const COLS = WIDTH / CELL;
export const ROWS = HEIGHT / CELL;

export function freeGrid(w: World): Uint8Array {
  const g = new Uint8Array(COLS * ROWS);
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) g[j * COLS + i] = solid(w, i * CELL + 1, j * CELL + 1, DIVER_R) ? 0 : 1;
  }
  return g;
}

export const cellOf = (x: number, y: number): number =>
  Math.max(0, Math.min(ROWS - 1, Math.floor(y / CELL))) * COLS + Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL)));

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;

/** Breadth first from one cell. `dist` is in steps (-1: unreachable), `from` leads back to the start, `order` is nearest first. */
export function flood(g: Uint8Array, start: number): { dist: Int32Array; from: Int32Array; order: number[] } {
  const dist = new Int32Array(g.length).fill(-1);
  const from = new Int32Array(g.length).fill(-1);
  const order = [start];
  dist[start] = 0;
  for (let head = 0; head < order.length; head++) {
    const c = order[head]!;
    const i = c % COLS;
    const j = (c - i) / COLS;
    for (const [di, dj] of STEPS) {
      const a = i + di;
      const b = j + dj;
      if (a < 0 || b < 0 || a >= COLS || b >= ROWS) continue;
      const n = b * COLS + a;
      if (dist[n] !== -1 || !g[n]) continue;
      // No squeezing diagonally between two rocks.
      if (di && dj && (!g[j * COLS + a] || !g[b * COLS + i])) continue;
      dist[n] = dist[c]! + 1;
      from[n] = c;
      order.push(n);
    }
  }
  return { dist, from, order };
}

// ---- Generation ----
export function generate(seed: number): World {
  // A bay whose depths are walled off, or that hides no legend, is drawn again. Deterministic, like everything here.
  let w = build(seed, 0);
  for (let attempt = 1; attempt < 12 && !sound(w); attempt++) w = build(seed, attempt);
  return w;
}

function sound(w: World): boolean {
  const reach = flood(freeGrid(w), cellOf(BOAT_X, 2)).dist;
  const floorRow = Math.floor((FLOOR - 4) / CELL);
  let bottom = false;
  for (let i = 0; i < COLS; i++) bottom ||= reach[floorRow * COLS + i]! >= 0;
  return bottom && w.items.filter((i) => KINDS[i.kind]!.group === 'legend').length === 2;
}

function build(seed: number, attempt: number): World {
  const rng = createRng(seed ^ (0x5ea5a17 + Math.imul(attempt, 0x3779b9)));
  const w: World = { seed, left: [], right: [], rocks: [], wrecks: [], pockets: [], currents: [], nets: [], creatures: [], items: [], bands: [] };

  let l = 3;
  let r = 3;
  for (let y = 0; y <= HEIGHT + WALL_STEP; y += WALL_STEP) {
    l = Math.max(1, Math.min(8, l + range(rng, -2.5, 2.5)));
    r = Math.max(1, Math.min(8, r + range(rng, -2.5, 2.5)));
    w.left.push(y < 20 ? 1.5 : l);
    w.right.push(WIDTH - (y < 20 ? 1.5 : r));
  }

  const rock = (x1: number, y1: number, x2: number, y2: number, rad: number, style: RockStyle): Rock => {
    const s = { x1, y1, x2, y2, r: rad, style };
    w.rocks.push(s);
    return s;
  };
  const wallX = (side: number, y: number): number => side < 0 ? wallAt(w.left, y) : wallAt(w.right, y);
  /** A shelf growing out of one cliff. */
  const ledge = (side: number, y: number, length: number, rad: number, style: RockStyle = 'ledge'): Rock => {
    const x = wallX(side, y) + side * 3;
    const cave = style === 'cave';
    return rock(x, y + range(rng, -1, 1) * (cave ? 0.3 : 1), x - side * (length + 3), y + range(rng, -2.5, 3.5) * (cave ? 0.2 : 1), rad, style);
  };

  // Depths already claimed by wrecks and caves, so that plain ledges keep clear of them.
  const claimed: [number, number][] = [];
  const perches: { x: number; y: number; wreck: WreckKind | null; cave: boolean }[] = [];

  const wrecks: [WreckKind, number][] = [['sponger', 126], ['amphora', 232], ['steamer', 356], ['plane', 482]];
  let side = next(rng) < 0.5 ? -1 : 1;
  for (const [kind, depth] of wrecks) {
    const y = depth + Math.floor(range(rng, -10, 11));
    const x = BOAT_X + side * range(rng, 4, 8);
    const flip = side > 0;
    w.wrecks.push({ kind, x, y, flip });
    claimed.push([y - 22, y + 14]);
    // The sand shelf the wreck rests on, joined to its cliff.
    ledge(side, y + 6, Math.abs(wallX(side, y) - x) + 9, 3, 'wreck');
    const deck = kind === 'plane' ? 1.4 : 1.8;
    rock(x - 9, y + 1.6, x + 9, y + 1.6, deck, 'wreck');
    if (kind === 'steamer') rock(x - side * 2, y - 7, x - side * 2, y - 1, 1.5, 'wreck');
    if (kind === 'amphora' || kind === 'sponger') rock(x + side * 9, y - 3, x + side * 10, y + 1, 1.2, 'wreck');
    for (let i = 0; i < 9; i++) perches.push({ x: x - 8 + i * 2, y: y - 0.4 - deck + 1.6, wreck: kind, cave: false });
    side = -side;
  }

  for (const depth of [176, 300, 430, 528]) {
    const s = next(rng) < 0.5 ? -1 : 1;
    let y = depth + Math.floor(range(rng, -8, 9));
    // Slide the cave off any wreck it would grow into.
    for (const [a, b] of claimed) if (y + 22 > a && y - 6 < b) y = y < (a + b) / 2 ? a - 22 : b + 8;
    claimed.push([y - 8, y + 22]);
    const roof = ledge(s, y, 17, 2.6, 'cave');
    rock(roof.x2, roof.y2, roof.x2 + s * 0.6, roof.y2 + 5.5, 1.6, 'cave');
    ledge(s, y + 17, 21, 2.4, 'cave');
    const px = wallX(s, y) - s * 7;
    w.pockets.push({ x: px, y: y + 6, r: 3.2 });
    for (let i = 0; i < 3; i++) perches.push({ x: px - s * (i * 3 - 1), y: y + 13.4, wreck: null, cave: true });
  }

  // Plain ledges, alternating sides, with a boulder now and then in the open.
  side = next(rng) < 0.5 ? -1 : 1;
  for (let y = 24; y < FLOOR - 20; y += Math.floor(range(rng, 14, 19))) {
    if (claimed.some(([a, b]) => y > a && y < b)) continue;
    const length = range(rng, 10, y < 90 ? 16 : 23);
    const s = ledge(side, y, length, range(rng, 2, 3.2));
    for (let i = 0; i < 4; i++) {
      const t = range(rng, 0.25, 1);
      perches.push({ x: s.x1 + (s.x2 - s.x1) * t, y: s.y1 + (s.y2 - s.y1) * t - s.r, wreck: null, cave: false });
    }
    if (y > 30 && next(rng) < 0.6) {
      const bx = BOAT_X - side * range(rng, 6, 18);
      const by = y + range(rng, 6, 10);
      if (!claimed.some(([a, b]) => by + 4 > a && by - 4 < b)) {
        const b = rock(bx - 1.5, by, bx + range(rng, 0, 3), by + range(rng, -1, 1), range(rng, 1.5, 2.5), 'boulder');
        perches.push({ x: (b.x1 + b.x2) / 2, y: by - b.r, wreck: null, cave: false });
      }
    }
    side = -side;
  }

  // The sandy bottom.
  for (let x = 0; x < WIDTH; x += 12) rock(x, FLOOR + 6 + range(rng, -1.5, 1.5), x + 12, FLOOR + 6 + range(rng, -1.5, 1.5), 7, 'floor');
  for (let i = 0; i < 18; i++) perches.push({ x: 6 + i * 2.6, y: FLOOR - 2.2, wreck: null, cave: false });

  for (let b = 0; b * BAND <= HEIGHT; b++) {
    const list: number[] = [];
    w.rocks.forEach((s, i) => {
      if (Math.min(s.y1, s.y2) - s.r - 4 < (b + 1) * BAND && Math.max(s.y1, s.y2) + s.r + 4 > b * BAND) list.push(i);
    });
    w.bands.push(list);
  }

  placeItems(w, rng, perches);
  placeDangers(w, rng, claimed);
  return w;
}

const WRECK_LOOT: Record<WreckKind, string[]> = {
  sponger: ['helmet', 'stone', 'sponge', 'knife', 'stone', 'sponge'],
  amphora: ['rhodian', 'knidian', 'koan', 'chian', 'thasian', 'samian', 'rhodian', 'lamp'],
  steamer: ['bell', 'porthole', 'plate', 'watch', 'spyglass', 'compass', 'plate'],
  plane: ['propeller', 'goggles', 'radio', 'goggles', 'compass'],
};

function placeItems(w: World, rng: Rng, perches: { x: number; y: number; wreck: WreckKind | null; cave: boolean }[]): void {
  const reach = flood(freeGrid(w), cellOf(BOAT_X, 2)).dist;
  /** Rests the find on whatever lies under the perch; null when it is crowded or cut off. */
  const settle = (x: number, y: number): { x: number; y: number } | null => {
    let yy = y - 1;
    if (x < wallAt(w.left, yy) + 1.5 || x > wallAt(w.right, yy) - 1.5) return null;
    for (let i = 0; i < 12 && solid(w, x, yy, 0.8); i++) yy -= 0.5;
    for (let i = 0; i < 24 && !solid(w, x, yy + 0.25, 0.8); i++) yy += 0.25;
    if (solid(w, x, yy, 0.8) || !solid(w, x, yy + 0.5, 0.8)) return null;
    if (w.items.some((it) => (it.x - x) * (it.x - x) + (it.y - yy) * (it.y - yy) < 5.3)) return null;
    for (let dj = -4; dj <= 1; dj++) {
      for (let di = -3; di <= 3; di++) {
        const c = cellOf(x + di * CELL, yy + dj * CELL);
        const cx = (c % COLS) * CELL + 1;
        const cy = Math.floor(c / COLS) * CELL + 1;
        if (reach[c]! >= 0 && clearLine(w, cx, cy, x, yy)) return { x, y: yy };
      }
    }
    return null;
  };
  const put = (id: string, at: { x: number; y: number } | null): boolean => {
    if (at) w.items.push({ kind: kindIndex(id), x: at.x, y: at.y, taken: false });
    return at !== null;
  };
  const shuffle = <T>(a: T[]): T[] => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = int(rng, i + 1);
      const t = a[i]!;
      a[i] = a[j]!;
      a[j] = t;
    }
    return a;
  };

  // Two legends a day: one in a cave or on a shelf half way down, one on the steamer or the aircraft.
  const legends = shuffle(['youth', 'wreath', 'gear', 'ram']);
  const deep = shuffle(perches.filter((p) => !p.wreck && p.y > 215 && p.y < 340));
  const hulls = shuffle(perches.filter((p) => p.wreck === 'plane' || p.wreck === 'steamer'));
  deep.some((p) => put(legends[0]!, settle(p.x, p.y)));
  hulls.some((p) => put(legends[1]!, settle(p.x, p.y)));

  for (const kind of ['sponger', 'amphora', 'steamer', 'plane'] as const) {
    const spots = shuffle(perches.filter((p) => p.wreck === kind));
    const loot = WRECK_LOOT[kind];
    let n = 0;
    for (const p of spots) {
      if (n >= loot.length) break;
      if (put(loot[n]!, settle(p.x + range(rng, -0.6, 0.6), p.y))) n++;
    }
  }

  const shallow = ['lamp', 'cup', 'sponge', 'stone', 'plate', 'knife', 'cup', 'lamp', 'rhodian', 'knidian'];
  const middle = ['rhodian', 'knidian', 'koan', 'chian', 'cup', 'glass', 'lamp', 'coins', 'stock', 'thasian', 'sponge'];
  const low = ['chian', 'thasian', 'samian', 'coins', 'glass', 'marble', 'arm', 'stock', 'compass', 'watch', 'koan'];
  for (const p of shuffle(perches.filter((q) => !q.wreck))) {
    if (w.items.length >= 90) break;
    if (p.y > 100 && !p.cave && next(rng) < 0.2) continue;
    const table = p.y < 130 ? shallow : p.y < 330 ? middle : low;
    put(table[int(rng, table.length)]!, settle(p.x, p.y));
  }
  // Something easy to find right under the boat: the first hook of the day.
  if (!w.items.some((i) => i.y < 45)) {
    for (const p of perches) if (p.y < 60 && put('lamp', settle(p.x, p.y))) break;
  }
  // Keep the array ordered by depth: it makes drawing and searching predictable.
  w.items.sort((a, b) => a.y - b.y || a.x - b.x);
  if (!w.items.every((i) => KINDS[i.kind])) throw new Error('unknown kind');
}

function placeDangers(w: World, rng: Rng, claimed: [number, number][]): void {
  const free = (x: number, y: number, r: number): boolean => !solid(w, x, y, r);
  const add = (kind: CreatureKind, x: number, y: number, amp: number): void => {
    w.creatures.push({ kind, x, y, hx: x, hy: y, phase: range(rng, 0, 6.28), amp, dir: next(rng) < 0.5 ? -1 : 1, timer: 0 });
  };
  /** Tries a few places in a depth range for an animal that needs open water. */
  const scatter = (kind: CreatureKind, count: number, y0: number, y1: number, r: number, amp: number): void => {
    for (let n = 0, tries = 0; n < count && tries < 80; tries++) {
      const x = range(rng, 10, WIDTH - 10);
      const y = range(rng, y0, y1);
      if (!free(x, y, r) || w.items.some((i) => (i.x - x) * (i.x - x) + (i.y - y) * (i.y - y) < 20)) continue;
      add(kind, x, y, amp);
      n++;
    }
  };
  scatter('jelly', 3, 80, 180, 2.5, 4);
  scatter('jelly', 5, 180, 360, 2.5, 5);
  scatter('jelly', 6, 360, 550, 2.5, 6);
  scatter('turtle', 1, 60, 140, 3, 14);
  scatter('turtle', 1, 200, 320, 3, 14);
  scatter('grouper', 4, 100, 540, 2, 5);
  scatter('octopus', 3, 90, 520, 2, 2);
  scatter('seal', 1, 260, 400, 3, 16);

  // Morays live in holes in the cliffs; urchins sit on the shelves.
  for (const y of [150, 270, 390, 455, 525]) {
    const side = next(rng) < 0.5 ? -1 : 1;
    for (let dy = 0; dy < 40; dy += 4) {
      const x = side < 0 ? wallAt(w.left, y + dy) + 0.6 : wallAt(w.right, y + dy) - 0.6;
      if (free(x - side * 2.5, y + dy, 1.5)) {
        add('moray', x, y + dy, 4.5);
        w.creatures[w.creatures.length - 1]!.dir = -side;
        break;
      }
    }
  }
  let urchins = 0;
  for (const s of w.rocks) {
    if (urchins >= 14 || s.style === 'floor' || s.style === 'wreck' || next(rng) < 0.55) continue;
    const t = range(rng, 0.3, 0.9);
    const x = s.x1 + (s.x2 - s.x1) * t;
    const y = s.y1 + (s.y2 - s.y1) * t - s.r - 0.4;
    if (y < 40 || !free(x, y - 0.6, 0.6) || w.items.some((i) => (i.x - x) * (i.x - x) + (i.y - y) * (i.y - y) < 9)) continue;
    add('urchin', x, y, 0);
    urchins++;
  }

  for (const depth of [196, 330, 505]) {
    const y = depth + range(rng, -12, 12);
    w.currents.push({ y, h: range(rng, 10, 14), vx: (next(rng) < 0.5 ? -1 : 1) * range(rng, 4.5, 7) });
  }
  for (const depth of [270, 390, 525]) {
    for (let tries = 0; tries < 12; tries++) {
      const x = range(rng, 7, WIDTH - 20);
      const y = depth + range(rng, -20, 20);
      if (claimed.some(([a, b]) => y + 12 > a && y < b)) continue;
      w.nets.push({ x, y, w: range(rng, 8, 12), h: range(rng, 7, 10) });
      break;
    }
  }
}
