/**
 * The day's diving at 60 ticks per second. Everything a player does enters through `step` (a move code and maybe a shot)
 * and `choose` (the upgrade between two dives).
 */
import { KINDS, SETS, type SetId } from './items';
import { cos, sin } from './math';
import { createRng, int } from './rng';
import {
  BOAT_X, clearLine, collide, DIVER_R, FLOOR, generate, solid, UNITS_PER_METRE, wallAt, WIDTH, type Creature, type Hit, type Item, type World,
} from './world';

export const DIVES = 5;
export const TICK = 1 / 60;
/** A dive is cut short after this long: the boatman hauls you in. */
export const DIVE_TICKS = 150 * 60;
/** The boat's bell rings this long before the end of a dive, and again half way through the warning. */
export const RECALL_TICKS = 20 * 60;
export const BLACKOUT_TICKS = 180;
/** Breath below which the diver is in trouble. */
export const LOW_BREATH = 12 * 60;
export const FIRE_COOLDOWN = 24;
/** How long a breathed air pocket takes to gather again. */
export const POCKET_REFILL = 20 * 60;
const SPEAR_SPEED = 72;
export const BOAT_REACH = 11;

export type UpgradeId = 'lungs' | 'fins' | 'line' | 'lamp' | 'net' | 'lead';
export const UPGRADES: readonly { id: UpgradeId; max: number }[] = [
  { id: 'lungs', max: 3 }, { id: 'fins', max: 3 }, { id: 'line', max: 2 }, { id: 'lamp', max: 1 }, { id: 'net', max: 2 }, { id: 'lead', max: 2 },
];

export const maxBreath = (u: Upgrades): number => (45 + 11 * u.lungs) * 60;
export const reach = (u: Upgrades): number => 12 + 4.5 * u.line;
export const capacity = (u: Upgrades): number => 5 + 2 * u.net;
export type Upgrades = Record<UpgradeId, number>;

export interface Cargo { kind: number; value: number; item: number }
export type SpearState = 'idle' | 'out' | 'back' | 'reel';
export interface Spear { state: SpearState; x: number; y: number; dx: number; dy: number; travelled: number; item: number; cooldown: number; /** Worth of the hooked find, fixed when it was hooked. */ value: number }
export interface Diver { x: number; y: number; vx: number; vy: number; faceX: number; faceY: number; effort: number; tangled: boolean }

export type Event =
  | { type: 'fire' | 'clank' | 'splashIn' | 'splashOut' | 'air' | 'blackout' | 'netFull' | 'lowBreath' | 'tangle' | 'legend' | 'bell' | 'recall' }
  | { type: 'hook' | 'load' | 'drop'; kind: number; value: number; combo: number }
  | { type: 'startle'; creature: number }
  | { type: 'sting' | 'bite' | 'prick'; x: number; y: number }
  | { type: 'bank'; value: number; count: number }
  | { type: 'set'; set: SetId; bonus: number }
  | { type: 'diveEnd'; lost: boolean };

export interface Summary { banked: Cargo[]; value: number; lost: number; sets: SetId[]; blackout: boolean; /** The dive's time ran out under water. */ timeout: boolean }

export interface Run {
  seed: number;
  world: World;
  phase: 'dive' | 'blackout' | 'choose' | 'over';
  /** 0..DIVES-1 */
  dive: number;
  ticks: number;
  diveTicks: number;
  diver: Diver;
  spear: Spear;
  breath: number;
  /** Has been properly under water in this dive. */
  wet: boolean;
  submerged: boolean;
  cargo: Cargo[];
  combo: number;
  score: number;
  deepest: number;
  won: boolean;
  /** Kind indexes brought to the boat today, in order. */
  found: number[];
  sets: SetId[];
  upgrades: Upgrades;
  offers: UpgradeId[];
  /** Ticks of safety after a sting. */
  safe: number;
  blackout: number;
  /** Per air pocket: ticks until it can be breathed again. */
  pockets: number[];
  summary: Summary | null;
  /** What happened in the last step; cleared by the next one. */
  events: Event[];
}

export function createRun(seed: number): Run {
  const run: Run = {
    seed, world: generate(seed), phase: 'dive', dive: 0, ticks: 0, diveTicks: 0,
    diver: { x: BOAT_X + 8, y: 0.6, vx: 0, vy: 0, faceX: 0, faceY: 1, effort: 0, tangled: false },
    spear: { state: 'idle', x: 0, y: 0, dx: 0, dy: 1, travelled: 0, item: -1, cooldown: 0, value: 0 },
    breath: 0, wet: false, submerged: false, cargo: [], combo: 0, score: 0, deepest: 0, won: false, found: [], sets: [],
    upgrades: { lungs: 0, fins: 0, line: 0, lamp: 0, net: 0, lead: 0 }, offers: [], safe: 0, blackout: 0, pockets: [], summary: null, events: [],
  };
  run.breath = maxBreath(run.upgrades);
  run.pockets = run.world.pockets.map(() => 0);
  return run;
}

/** 256 directions; y points down. */
const DIR_X: number[] = [];
const DIR_Y: number[] = [];
for (let a = 0; a < 256; a++) {
  DIR_X.push(cos((a * Math.PI) / 128));
  DIR_Y.push(sin((a * Math.PI) / 128));
}
export const dirX = (a: number): number => DIR_X[a & 255]!;
export const dirY = (a: number): number => DIR_Y[a & 255]!;

/** Move codes: strength 0..15 in the low bits, angle above them; no strength is always 0. */
export const moveCode = (angle: number, strength: number): number => (strength > 0 ? ((angle & 255) << 4) | (strength & 15) : 0);

export const load = (run: Run): number => run.cargo.reduce((s, c) => s + KINDS[c.kind]!.weight, 0);
export const depthMetres = (y: number): number => Math.floor(Math.max(0, y) / UNITS_PER_METRE);

const hit: Hit = { nx: 0, ny: 0, depth: 0 };

/** One tick. `move` is a move code, `fire` a direction 0..255 or -1. */
export function step(run: Run, move: number, fire: number): void {
  run.events.length = 0;
  if (run.phase === 'blackout') { drift(run); return; }
  if (run.phase !== 'dive') return;
  run.ticks++;
  run.diveTicks++;
  swim(run, move);
  if (fire >= 0) shoot(run, fire);
  spearStep(run);
  creatures(run);
  breathe(run, move);
  if (run.phase === 'dive') clock(run);
}

/** The boatman waits only so long. Late at the surface is fine; late under water costs the net, like a blackout. */
function clock(run: Run): void {
  const left = DIVE_TICKS - run.diveTicks;
  if (left === RECALL_TICKS || left === RECALL_TICKS / 2) run.events.push({ type: 'bell' });
  if (left > 0) return;
  if (!run.submerged) { endDive(run, false); return; }
  run.phase = 'blackout';
  run.blackout = 0;
  run.events.push({ type: 'recall' });
}

/** Whether a shot would leave the gun on the next step. Only such shots are simulated and recorded. */
export const canFire = (run: Run): boolean => run.phase === 'dive' && run.spear.state === 'idle' && run.spear.cooldown === 0;

function swim(run: Run, move: number): void {
  const d = run.diver;
  const u = run.upgrades;
  const s = (move & 15) / 15;
  const a = (move >> 4) & 255;
  const ix = s > 0 ? DIR_X[a]! * s : 0;
  const iy = s > 0 ? DIR_Y[a]! * s : 0;
  d.effort = s;
  const heavy = 1 - 0.055 * Math.min(8, load(run));
  const thrust = 37 * (1 + 0.14 * u.fins) * heavy;
  let ax = ix * thrust;
  let ay = iy * thrust * (iy > 0 ? (1 + 0.2 * u.lead) / (0.5 + heavy * 0.5) : 1);
  // A free diver floats near the top and sinks, gently, further down.
  ay += d.y < 70 ? -1.4 * (1 - d.y / 70) : Math.min(1.5, (d.y - 70) / 80);

  d.tangled = false;
  for (const n of run.world.nets) {
    if (d.x > n.x - 0.5 && d.x < n.x + n.w + 0.5 && d.y > n.y - 0.5 && d.y < n.y + n.h + 0.5) d.tangled = true;
  }
  const drag = d.tangled ? 9 : 2.5;
  let flowX = 0;
  for (const c of run.world.currents) {
    const t = 1 - Math.abs(d.y - c.y) / (c.h / 2);
    if (t > 0) flowX += c.vx * Math.min(1, t * 2);
  }
  d.vx += (ax - drag * (d.vx - flowX)) * TICK;
  d.vy += (ay - drag * d.vy) * TICK;
  const wasTangled = d.tangled && run.safe === 0;
  if (wasTangled && s > 0.5 && run.ticks % 90 === 1) run.events.push({ type: 'tangle' });
  d.x += d.vx * TICK;
  d.y += d.vy * TICK;

  for (let i = 0; i < 3; i++) {
    const h = collide(run.world, d.x, d.y, DIVER_R, hit);
    if (!h) break;
    d.x += h.nx * h.depth;
    d.y += h.ny * h.depth;
    const into = d.vx * h.nx + d.vy * h.ny;
    if (into < 0) { d.vx -= into * h.nx; d.vy -= into * h.ny; }
  }
  if (d.y < 0.6) { d.y = 0.6; if (d.vy < 0) d.vy = 0; }
  if (s > 0.1) {
    d.faceX = DIR_X[a]!;
    d.faceY = DIR_Y[a]!;
  }
  if (d.y > run.deepest) run.deepest = d.y;
}

/** The item the harpoon would go for when fired towards `angle`, or -1. */
export function aimAt(run: Run, angle: number): number {
  const d = run.diver;
  const fx = dirX(angle);
  const fy = dirY(angle);
  const range = reach(run.upgrades);
  let best = -1;
  let bestScore = 1e9;
  const items = run.world.items;
  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    const dx = it.x - d.x;
    const dy = it.y - d.y;
    if (it.taken || dy > range + 1 || dy < -range - 1 || dx > range + 1 || dx < -range - 1) continue;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > range + 0.6) continue;
    const dot = dist > 1e-6 ? (dx * fx + dy * fy) / dist : 1;
    // About thirty degrees of help, more when the target is close.
    if (dot < (dist < 4 ? 0.7 : 0.87)) continue;
    const score = dist + (1 - dot) * 60;
    if (score < bestScore && clearLine(run.world, d.x, d.y, it.x, it.y)) { best = i; bestScore = score; }
  }
  return best;
}

function shoot(run: Run, angle: number): void {
  const sp = run.spear;
  if (sp.state !== 'idle' || sp.cooldown > 0) return;
  const d = run.diver;
  const target = aimAt(run, angle);
  let fx = dirX(angle);
  let fy = dirY(angle);
  if (target >= 0) {
    const it = run.world.items[target]!;
    const dx = it.x - d.x;
    const dy = it.y - d.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 1e-6) { fx = dx / dist; fy = dy / dist; }
  }
  sp.state = 'out';
  sp.x = d.x;
  sp.y = d.y;
  sp.dx = fx;
  sp.dy = fy;
  sp.travelled = 0;
  sp.item = -1;
  sp.cooldown = FIRE_COOLDOWN;
  d.faceX = fx;
  d.faceY = fy;
  run.events.push({ type: 'fire' });
}

function valueOf(run: Run, it: Item): number {
  const depth = 1 + it.y / 420;
  const combo = 1 + 0.15 * Math.min(5, run.combo);
  return Math.round((KINDS[it.kind]!.value * depth * combo) / 5) * 5;
}

function spearStep(run: Run): void {
  const sp = run.spear;
  const d = run.diver;
  if (sp.cooldown > 0) sp.cooldown--;
  if (sp.state === 'idle') return;
  if (sp.state === 'out') {
    for (let k = 0; k < 2 && sp.state === 'out'; k++) {
      const s = SPEAR_SPEED * TICK * 0.5;
      sp.x += sp.dx * s;
      sp.y += sp.dy * s;
      sp.travelled += s;
      const items = run.world.items;
      for (let i = 0; i < items.length; i++) {
        const it = items[i]!;
        if (it.taken || (it.x - sp.x) * (it.x - sp.x) + (it.y - sp.y) * (it.y - sp.y) > 1.7) continue;
        if (load(run) + KINDS[it.kind]!.weight > capacity(run.upgrades)) {
          sp.state = 'back';
          run.events.push({ type: 'netFull' });
        } else {
          sp.state = 'reel';
          sp.item = i;
          it.taken = true;
          sp.value = valueOf(run, it);
          run.events.push({ type: 'hook', kind: it.kind, value: sp.value, combo: run.combo });
          if (KINDS[it.kind]!.group === 'legend') run.events.push({ type: 'legend' });
        }
        break;
      }
      if (sp.state !== 'out') break;
      const animals = run.world.creatures;
      for (let i = 0; i < animals.length; i++) {
        const c = animals[i]!;
        if (c.kind === 'urchin') continue;
        if ((c.x - sp.x) * (c.x - sp.x) + (c.y - sp.y) * (c.y - sp.y) > (c.kind === 'seal' || c.kind === 'turtle' ? 5 : 2.6)) continue;
        // Nothing is ever hurt: the animal takes fright and the run of finds is over.
        c.timer = 180;
        run.combo = 0;
        sp.state = 'back';
        run.events.push({ type: 'startle', creature: i });
        break;
      }
      if (sp.state === 'out' && solid(run.world, sp.x, sp.y, 0.1)) {
        sp.state = 'back';
        run.events.push({ type: 'clank' });
      }
      if (sp.state === 'out' && sp.travelled >= reach(run.upgrades)) sp.state = 'back';
    }
    return;
  }
  const dx = d.x - sp.x;
  const dy = d.y - sp.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const weight = sp.state === 'reel' ? KINDS[run.world.items[sp.item]!.kind]!.weight : 0;
  const speed = (weight === 0 ? 60 : weight === 1 ? 30 : weight === 2 ? 22 : 16) * TICK;
  if (dist <= speed + 1.2) {
    if (sp.state === 'reel') {
      const it = run.world.items[sp.item]!;
      const value = sp.value;
      run.cargo.push({ kind: it.kind, value, item: sp.item });
      run.events.push({ type: 'load', kind: it.kind, value, combo: run.combo });
      run.combo++;
    }
    sp.state = 'idle';
    sp.item = -1;
    return;
  }
  sp.x += (dx / dist) * speed;
  sp.y += (dy / dist) * speed;
}

/** Lets a find fall until it rests again. */
function dropItem(run: Run, c: Cargo): void {
  const it = run.world.items[c.item]!;
  const w = run.world;
  let x = run.diver.x;
  let y = run.diver.y;
  x = Math.max(wallAt(w.left, y) + 1, Math.min(wallAt(w.right, y) - 1, x));
  for (let i = 0; i < 1500 && y < FLOOR && !solid(w, x, y + 0.4, 0.8); i++) y += 0.4;
  it.x = x;
  it.y = y;
  it.taken = false;
  run.events.push({ type: 'drop', kind: c.kind, value: c.value, combo: 0 });
}

function sting(run: Run, seconds: number): void {
  run.breath = Math.max(1, run.breath - seconds * 60);
  run.safe = 110;
  run.combo = 0;
}

function push(run: Run, fromX: number, fromY: number, speed: number): void {
  const d = run.diver;
  const dx = d.x - fromX;
  const dy = d.y - fromY;
  const dist = Math.sqrt(dx * dx + dy * dy) || 1;
  d.vx = (dx / dist) * speed;
  d.vy = (dy / dist) * speed;
}

const near = (c: Creature, x: number, y: number, r: number): boolean => (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y) < r * r;

function creatures(run: Run): void {
  const d = run.diver;
  const t = run.ticks * TICK;
  if (run.safe > 0) run.safe--;
  const list = run.world.creatures;
  for (let i = 0; i < list.length; i++) {
    const c = list[i]!;
    // Far away animals do not matter; their paths depend only on time.
    if (Math.abs(c.hy - d.y) > 70 && c.kind !== 'seal') continue;
    const scared = c.timer > 0 && c.kind !== 'moray';
    if (c.kind === 'jelly') {
      c.x = c.hx + sin(t * 0.5 + c.phase) * c.amp * 0.6;
      c.y = c.hy + sin(t * 0.8 + c.phase * 2) * c.amp;
      if (run.safe === 0 && near(c, d.x, d.y, 2.2)) {
        sting(run, 4);
        push(run, c.x, c.y, 12);
        run.events.push({ type: 'sting', x: c.x, y: c.y });
      }
    } else if (c.kind === 'urchin') {
      if (run.safe === 0 && near(c, d.x, d.y, 1.7)) {
        sting(run, 2);
        push(run, c.x, c.y + 1, 10);
        run.events.push({ type: 'prick', x: c.x, y: c.y });
      }
    } else if (c.kind === 'turtle' || c.kind === 'grouper' || c.kind === 'octopus') {
      const speed = c.kind === 'turtle' ? 0.22 : c.kind === 'grouper' ? 0.45 : 0.3;
      const x = c.hx + sin(t * speed + c.phase) * c.amp;
      const y = c.hy + sin(t * speed * 1.7 + c.phase) * 1.2;
      c.dir = cos(t * speed + c.phase) >= 0 ? 1 : -1;
      const flee = scared ? (c.timer / 180) * 5 : 0;
      c.x = Math.max(4, Math.min(WIDTH - 4, x + (c.hx >= d.x ? flee : -flee)));
      c.y = y - flee * 0.4;
    } else if (c.kind === 'seal') {
      // Curious: drifts after the diver but keeps a polite distance.
      const dx = d.x - c.x;
      const dy = d.y - c.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      let tx = c.hx + sin(t * 0.25 + c.phase) * c.amp;
      let ty = c.hy + sin(t * 0.4 + c.phase) * 6;
      if (dist < 34 && d.y > 120) {
        tx = d.x - (dx / dist) * 7 + sin(t * 0.9) * 3;
        ty = d.y - (dy / dist) * 7 + sin(t * 1.3) * 2;
      }
      if (scared) { tx = c.x - dx; ty = c.y - dy; }
      const vx = tx - c.x;
      const vy = ty - c.y;
      const len = Math.sqrt(vx * vx + vy * vy);
      const go = Math.min(len, (scared ? 18 : 6) * TICK);
      if (len > 0.3) { c.x += (vx / len) * go; c.y += (vy / len) * go; if (Math.abs(vx) > 1) c.dir = vx > 0 ? 1 : -1; }
      c.x = Math.max(6, Math.min(WIDTH - 6, c.x));
    } else {
      // Moray: comes out of its hole when you linger, warns first, bites the net.
      // timer: 0 asleep, 1..40 warning, 41..70 lunging, 71..250 sulking.
      if (c.timer === 0) {
        if (near(c, d.x, d.y, 7.5)) c.timer = 1;
      } else {
        c.timer++;
        const out = c.timer <= 40 ? (c.timer / 40) * 0.8 : c.timer <= 70 ? 0.8 + sin(((c.timer - 40) / 30) * Math.PI) * c.amp : 0.8;
        c.x = c.hx + c.dir * (c.timer > 90 ? Math.max(0, 0.8 - (c.timer - 90) * 0.02) : out);
        if (c.timer > 40 && c.timer <= 70 && run.safe === 0 && near(c, d.x, d.y, 2)) {
          sting(run, 1);
          push(run, c.hx, c.hy, 12);
          const bitten = run.cargo.pop();
          run.events.push({ type: 'bite', x: c.x, y: c.y });
          if (bitten) dropItem(run, bitten);
        }
        if (c.timer > 250) c.timer = 0;
      }
      continue;
    }
    if (c.timer > 0) c.timer--;
  }
}

function breathe(run: Run, move: number): void {
  const d = run.diver;
  const max = maxBreath(run.upgrades);
  const submerged = d.y > 2.4;
  if (submerged !== run.submerged) {
    run.submerged = submerged;
    run.events.push({ type: submerged ? 'splashIn' : 'splashOut' });
  }
  if (d.y > 16) run.wet = true;
  if (!submerged) {
    run.breath = Math.min(max, run.breath + 40);
    run.combo = 0;
    // Home: at the boat with a finished dive behind you.
    if ((run.wet || run.cargo.length > 0) && run.spear.state !== 'reel' && Math.abs(d.x - BOAT_X) < BOAT_REACH) endDive(run, false);
    return;
  }
  for (let i = 0; i < run.world.pockets.length; i++) {
    const p = run.world.pockets[i]!;
    if (run.pockets[i]! > 0) { run.pockets[i]!--; continue; }
    if ((d.x - p.x) * (d.x - p.x) + (d.y - p.y) * (d.y - p.y) > p.r * p.r) continue;
    run.pockets[i] = POCKET_REFILL;
    run.breath = max;
    run.combo = 0;
    run.events.push({ type: 'air' });
  }
  const before = run.breath;
  const effort = (move & 15) / 15;
  run.breath -= (0.78 + 0.3 * effort) * (1 + d.y / 1500) * (d.tangled ? 1.5 : 1);
  if (before > LOW_BREATH && run.breath <= LOW_BREATH) run.events.push({ type: 'lowBreath' });
  if (run.breath <= 0) {
    run.breath = 0;
    run.phase = 'blackout';
    run.blackout = 0;
    run.events.push({ type: 'blackout' });
  }
}

/** After a blackout the boat's line draws you up. */
function drift(run: Run): void {
  run.ticks++;
  run.blackout++;
  const d = run.diver;
  d.effort = 0;
  d.x += (BOAT_X - d.x) * 0.012;
  d.y += (1 - d.y) * 0.016;
  d.vx = 0;
  d.vy = -4;
  if (run.blackout >= BLACKOUT_TICKS) endDive(run, true);
}

function endDive(run: Run, lost: boolean): void {
  const summary: Summary = { banked: [], value: 0, lost: 0, sets: [], blackout: lost, timeout: lost && run.breath > 0 };
  // A find still on the line is not aboard yet: it goes back to the sea.
  if (run.spear.state === 'reel') run.world.items[run.spear.item]!.taken = false;
  if (lost) {
    summary.lost = run.cargo.length;
  } else if (run.cargo.length) {
    summary.banked = run.cargo.slice();
    for (const c of run.cargo) {
      summary.value += c.value;
      run.found.push(c.kind);
      if (KINDS[c.kind]!.group === 'legend') run.won = true;
    }
    run.events.push({ type: 'bank', value: summary.value, count: run.cargo.length });
    for (const set of SETS) {
      if (run.sets.includes(set.id)) continue;
      const got: number[] = [];
      for (const k of run.found) if (KINDS[k]!.group === set.group && !got.includes(k)) got.push(k);
      if (got.length < set.need) continue;
      run.sets.push(set.id);
      summary.sets.push(set.id);
      summary.value += set.bonus;
      run.events.push({ type: 'set', set: set.id, bonus: set.bonus });
    }
    run.score += summary.value;
  }
  run.cargo = [];
  run.summary = summary;
  run.events.push({ type: 'diveEnd', lost });
  run.spear.state = 'idle';
  run.spear.item = -1;
  run.combo = 0;
  if (run.dive >= DIVES - 1) {
    run.phase = 'over';
    return;
  }
  run.phase = 'choose';
  run.offers = offers(run);
}

function offers(run: Run): UpgradeId[] {
  const rng = createRng((run.seed + Math.imul(run.dive + 1, 0x9e3779b1)) >>> 0);
  const pool = UPGRADES.filter((u) => run.upgrades[u.id] < u.max).map((u) => u.id);
  const out: UpgradeId[] = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(int(rng, pool.length), 1)[0]!);
  return out;
}

/** Takes the k-th offered upgrade and starts the next dive. Returns false when that is not possible now. */
export function choose(run: Run, k: number): boolean {
  const id = run.offers[k];
  if (run.phase !== 'choose' || id === undefined) return false;
  run.upgrades[id]++;
  run.events.length = 0;
  run.dive++;
  run.phase = 'dive';
  run.diveTicks = 0;
  run.pockets.fill(0);
  run.safe = 0;
  run.wet = false;
  run.submerged = false;
  run.offers = [];
  run.breath = maxBreath(run.upgrades);
  Object.assign(run.diver, { x: BOAT_X + 8, y: 0.6, vx: 0, vy: 0, faceX: 0, faceY: 1, effort: 0, tangled: false });
  for (const c of run.world.creatures) if (c.kind === 'moray') { c.timer = 0; c.x = c.hx; }
  return true;
}
