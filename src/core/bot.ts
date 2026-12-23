/**
 * A simple diver for balancing, tests and the autoplay hook. It only does what a player can: a move code, a shot and
 * an upgrade choice.
 */
import { KINDS } from './items';
import { atan2 } from './math';
import { createRng, next } from './rng';
import { Recorder } from './replay';
import {
  aimAt, canFire, capacity, choose, createRun, load, maxBreath, moveCode, reach, step, type Run, type UpgradeId,
} from './sim';
import { BOAT_X, cellOf, CELL, clearLine, COLS, flood, freeGrid, type World } from './world';

export type Skill = 'weak' | 'average' | 'good';

/** Direction 0..255 of a vector. */
export const angleOf = (x: number, y: number): number => Math.round((atan2(y, x) * 128) / Math.PI) & 255;

const cellX = (c: number): number => (c % COLS) * CELL + 1;
const cellY = (c: number): number => Math.floor(c / COLS) * CELL + 1;

type Field = ReturnType<typeof flood>;
/** A place to make for: an air pocket, the spot a legend is shot from, or home. */
interface Stop { field: Field; cell: number; pocket: number }
interface Expedition { item: number; stops: Stop[] }

/** The grid without the water around urchins, moray holes, nets and jellyfish, for planning a careful route. */
function carefulGrid(w: World, grid: Uint8Array): Uint8Array {
  const g = grid.slice();
  const block = (x0: number, y0: number, x1: number, y1: number): void => {
    for (let y = y0; y <= y1; y += CELL) for (let x = x0; x <= x1; x += CELL) g[cellOf(x, y)] = 0;
  };
  for (const c of w.creatures) {
    if (c.kind === 'urchin') block(c.x - 1, c.y - 1, c.x + 1, c.y + 1);
    else if (c.kind === 'moray') block(c.hx - 5, c.hy - 4, c.hx + 5, c.hy + 4);
    else if (c.kind === 'jelly') block(c.hx - 2, c.hy - c.amp * 0.6, c.hx + 2, c.hy + c.amp * 0.6);
  }
  for (const n of w.nets) block(n.x - 1, n.y - 1, n.x + n.w + 1, n.y + n.h + 1);
  return g;
}

/** Length of the way from the field's source to a cell, or Infinity. */
function wayTo(field: Field, cell: number): number {
  if (field.dist[cell]! < 0) return Infinity;
  let length = 0;
  for (let c = cell; field.from[c]! >= 0; c = field.from[c]!) {
    const p = field.from[c]!;
    length += c % COLS !== p % COLS && Math.floor(c / COLS) !== Math.floor(p / COLS) ? CELL * 1.41 : CELL;
  }
  return length;
}

/** Ordered choices of distinct pockets, the empty one first. */
function chains(free: number[]): number[][] {
  const out: number[][] = [[]];
  for (const p of free) for (const rest of chains(free.filter((q) => q !== p))) out.push([p, ...rest]);
  return out;
}

/** The shortest way to a legend and back on one dive, breathing at pockets, with today's gear; null when there is none. */
function expedition(run: Run, grid: Uint8Array, item: number): Expedition | null {
  const w = run.world;
  const it = w.items[item]!;
  const boat = cellOf(BOAT_X, 2);
  const home = flood(grid, boat);
  const range = reach(run.upgrades) * 0.7;
  let spot = -1;
  let near = Infinity;
  for (const c of home.order) {
    const d = (cellX(c) - it.x) * (cellX(c) - it.x) + (cellY(c) - it.y) * (cellY(c) - it.y);
    if (d < near && d <= range * range && clearLine(w, cellX(c), cellY(c), it.x, it.y)) { spot = c; near = d; }
  }
  if (spot < 0) return null;
  const pockets = w.pockets.map((p) => cellOf(p.x, p.y));
  const fields = pockets.map((c) => flood(grid, c));
  const legend: Stop = { field: flood(grid, spot), cell: spot, pocket: -1 };
  const stop = (i: number): Stop => ({ field: fields[i]!, cell: pockets[i]!, pocket: i });
  const air = maxBreath(run.upgrades) / 60;
  const speed = 13 * (1 + 0.14 * run.upgrades.fins);
  /** Total length of a leg by leg journey, Infinity when one leg is longer than a breath. */
  const cost = (from: Field, stops: Stop[], weight: number): number => {
    let total = 0;
    let field = from;
    for (const s of stops) {
      const length = wayTo(field, s.cell);
      const drain = 1.08 * (1 + cellY(s.cell) / 1500);
      // A few seconds spare for stings and the odd wrong turn.
      if ((length / (speed * (1 - 0.055 * weight))) * drain > air - 5) return Infinity;
      total += length;
      field = s.field;
    }
    return total;
  };
  const weight = KINDS[it.kind]!.weight;
  const homeStop: Stop = { field: home, cell: boat, pocket: -1 };
  let best: Stop[] | null = null;
  let bestLength = Infinity;
  const all = chains(pockets.map((_, i) => i));
  for (const out of all) {
    const there = [...out.map(stop), legend];
    const a = cost(home, there, 0);
    if (a >= bestLength) continue;
    for (const back of all) {
      // The pocket breathed last on the way down has not gathered again yet.
      if (back[0] !== undefined && back[0] === out[out.length - 1]) continue;
      const b = cost(legend.field, [...back.map(stop), homeStop], weight);
      if (a + b < bestLength) { bestLength = a + b; best = [...there, ...back.map(stop), homeStop]; }
    }
  }
  // Both ways must also fit before the boat's bell.
  return best && bestLength / (speed * 0.85) < 125 ? { item, stops: best } : null;
}

export function createBot(run: Run, skill: Skill = 'good'): { input(): { move: number; fire: number }; upgrade(): number } {
  const grid = freeGrid(run.world);
  const home = flood(grid, cellOf(BOAT_X, 2));
  const rng = createRng(run.seed ^ 0xb07);
  // Seconds per grid step, a little pessimistic.
  const pace = (): number => CELL / (12 * (1 + 0.12 * run.upgrades.fins));
  const margin = skill === 'good' ? 1.25 : skill === 'average' ? 1.45 : 1.7;
  let path: number[] = [];
  let target = -1;
  let think = 0;
  let age = 0;
  let move = 0;
  let dawdle = 0;
  const failed = new Map<number, number>();
  let returning = false;
  let dive = -1;
  let trip: Expedition | null = null;
  let leg = 0;
  let careful: Uint8Array | null = null;
  /** Each legend gets one expedition: a diver who has failed once earns a living first. */
  const tried = new Set<number>();

  /** At the start of a dive: is there a legend within reach? Only the good diver knows the way. */
  function scout(): void {
    trip = null;
    leg = 0;
    if (skill !== 'good') return;
    careful ??= carefulGrid(run.world, grid);
    const items = run.world.items;
    for (let i = 0; i < items.length && !trip; i++) {
      if (items[i]!.taken || KINDS[items[i]!.kind]!.group !== 'legend' || tried.has(i)) continue;
      trip = expedition(run, careful, i) ?? expedition(run, grid, i);
      if (trip) tried.add(i);
    }
  }

  /** Follows the expedition; false once it is over or given up. */
  function travel(): boolean {
    if (!trip) return false;
    const d = run.diver;
    const got = run.cargo.some((c) => c.item === trip!.item);
    let stop = trip.stops[leg]!;
    const reached = stop.pocket >= 0 ? run.pockets[stop.pocket]! > 0
      : leg < trip.stops.length - 1 && got;
    if (reached) stop = trip.stops[++leg]!;
    const spot = trip.stops.findIndex((s) => s.pocket < 0);
    // Missed and lost: go home the ordinary way.
    if (leg > spot && !got) return false;
    target = leg === spot ? trip.item : -1;
    let start = cellOf(d.x, d.y);
    if (stop.field.dist[start]! < 0) start = [start - 1, start + 1, start - COLS, start + COLS].find((c) => stop.field.dist[c]! >= 0) ?? start;
    path = [start];
    for (let c = stop.field.from[start]!; c >= 0; c = stop.field.from[c]!) path.push(c);
    returning = leg === trip.stops.length - 1;
    return true;
  }

  const trace = (from: Int32Array, end: number): number[] => {
    const out: number[] = [];
    for (let c = end; c >= 0; c = from[c]!) out.push(c);
    return out.reverse();
  };

  function plan(): void {
    if (travel()) return;
    const d = run.diver;
    let start = cellOf(d.x, d.y);
    if (!grid[start]) start = [start - 1, start + 1, start - COLS, start + COLS].find((c) => grid[c]) ?? start;
    const here = flood(grid, start);
    const seconds = run.breath / 60;
    const upTime = (c: number): number => Math.max(0, home.dist[c]!) * pace() * (1 + 0.05 * load(run));
    if (seconds < upTime(start) * margin + 5 || load(run) >= capacity(run.upgrades)) returning = true;
    target = -1;
    if (!returning) {
      const range = reach(run.upgrades) * 0.75;
      const room = capacity(run.upgrades) - load(run);
      let best = 0;
      let bestCell = -1;
      const items = run.world.items;
      for (let i = 0; i < items.length; i++) {
        const it = items[i]!;
        const kind = KINDS[it.kind]!;
        if (it.taken || kind.weight > room || (failed.get(i) ?? 0) >= 3) continue;
        // Nearest open cell from which the find is in sight.
        let cell = -1;
        const r = Math.floor(range / CELL);
        for (let dj = -r; dj <= r; dj++) {
          for (let di = -r; di <= r; di++) {
            const x = it.x + di * CELL;
            const y = it.y + dj * CELL;
            const c = cellOf(x, y);
            if (x < 0 || y < 2 || here.dist[c]! < 0 || (cell >= 0 && here.dist[c]! >= here.dist[cell]!)) continue;
            const cx = (c % COLS) * CELL + 1;
            const cy = Math.floor(c / COLS) * CELL + 1;
            if ((cx - it.x) * (cx - it.x) + (cy - it.y) * (cy - it.y) > range * range || !clearLine(run.world, cx, cy, it.x, it.y)) continue;
            cell = c;
          }
        }
        if (cell < 0 || home.dist[cell]! < 0) continue;
        const there = here.dist[cell]! * pace();
        if ((there + upTime(cell)) * margin + 6 > seconds) continue;
        const worth = skill === 'weak' ? 1 / (there + 1) : (kind.value * (1 + it.y / 420) / (kind.weight + 0.6)) / (there + 3);
        if (worth > best) { best = worth; target = i; bestCell = cell; }
      }
      if (target >= 0) path = trace(here.from, bestCell);
      else if (load(run) > 0 || run.wet) returning = true;
      else {
        // Nothing fits the breath: take a short look down and come back.
        path = trace(here.from, here.order[Math.min(here.order.length - 1, 600)]!);
      }
    }
    if (returning) {
      path = [start];
      for (let c = home.from[start]!; c >= 0; c = home.from[c]!) path.push(c);
    }
  }

  function steer(): number {
    const d = run.diver;
    // Head for the furthest point of the path that is in sight.
    let at = 0;
    let best = 1e9;
    for (let i = 0; i < path.length; i++) {
      const x = (path[i]! % COLS) * CELL + 1;
      const y = Math.floor(path[i]! / COLS) * CELL + 1;
      const dist = (x - d.x) * (x - d.x) + (y - d.y) * (y - d.y);
      if (dist < best) { best = dist; at = i; }
    }
    let gx = d.x;
    let gy = d.y;
    for (let i = at; i < Math.min(path.length, at + 6); i++) {
      const x = (path[i]! % COLS) * CELL + 1;
      const y = Math.floor(path[i]! / COLS) * CELL + 1;
      if (i > at + 1 && !clearLine(run.world, d.x, d.y, x, y, 0.9)) break;
      gx = x;
      gy = y;
    }
    if (returning && d.y < 14) { gx = BOAT_X; gy = -4; }
    const dx = gx - d.x;
    const dy = gy - d.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 0.5) return 0;
    let strength = skill === 'weak' ? 12 : 15;
    if (!returning && at >= path.length - 2) strength = 6;
    return moveCode(angleOf(dx, dy), strength);
  }

  return {
    input() {
      if (run.phase !== 'dive') return { move: 0, fire: -1 };
      if (run.dive !== dive) { dive = run.dive; returning = false; think = 0; failed.clear(); scout(); }
      let fire = -1;
      // Inputs change at most every third tick, like the controls of a player.
      if (run.ticks % 3 === 0) {
        if (think-- <= 0) { plan(); think = 14; }
        if (dawdle > 0) dawdle--;
        else if (skill === 'weak' && next(rng) < 0.008) dawdle = 25;
        move = dawdle > 0 ? 0 : steer();
        age++;
        // Standing there without a clear shot: give this one up.
        if (target >= 0 && run.spear.state === 'idle' && age > (trip ? 600 : 90)) {
          trip = null;
          failed.set(target, 3);
          age = 0;
          think = 0;
        }
        if (target >= 0 && run.spear.state === 'idle' && run.spear.cooldown === 0 && age > (skill === 'good' ? 2 : skill === 'average' ? 6 : 14)) {
          const it = run.world.items[target]!;
          let a = angleOf(it.x - run.diver.x, it.y - run.diver.y);
          const got = aimAt(run, a);
          if (got >= 0 && (!trip || got === target) && load(run) + KINDS[run.world.items[got]!.kind]!.weight <= capacity(run.upgrades)) {
            if (skill === 'weak' && next(rng) < 0.3) a = (a + 40) & 255;
            fire = a;
            age = 0;
            if (!trip) failed.set(target, (failed.get(target) ?? 0) + 1);
            think = 0;
          }
        }
      }
      return { move, fire };
    },
    upgrade() {
      const order: UpgradeId[] = skill === 'weak' ? ['lamp', 'line', 'lead', 'lungs', 'net', 'fins'] : ['lungs', 'net', 'fins', 'line', 'lead', 'lamp'];
      for (const id of order) if (run.offers.includes(id)) return run.offers.indexOf(id);
      return 0;
    },
  };
}

/** Plays the run to its end, recording every input into `recorder`. */
export function playOn(run: Run, recorder: Recorder, skill: Skill = 'good'): void {
  const bot = createBot(run, skill);
  for (let guard = 0; guard < 100_000 && run.phase !== 'over'; guard++) {
    if (run.phase === 'choose') {
      const k = bot.upgrade();
      choose(run, k);
      recorder.choose(k);
      continue;
    }
    let { move, fire } = bot.input();
    if (!canFire(run)) fire = -1;
    step(run, move, fire);
    recorder.tick(move, fire);
  }
}

export function playBot(_mode: string, seed: number, skill: Skill = 'good'): { score: number; data: Uint8Array } {
  const run = createRun(seed);
  const recorder = new Recorder();
  playOn(run, recorder, skill);
  return { score: run.score, data: recorder.finish() };
}

