import { describe, expect, it } from 'vitest';
import { KINDS, kindIndex, SETS } from '../../src/core/items';
import {
  aimAt, BLACKOUT_TICKS, canFire, capacity, choose, createRun, DIVES, DIVE_TICKS, load, POCKET_REFILL, RECALL_TICKS, maxBreath, moveCode, reach, step, UPGRADES, type Run,
} from '../../src/core/sim';
import { BOAT_X, cellOf, CELL, clearLine, COLS, flood, freeGrid, generate, ROWS, solid, DIVER_R } from '../../src/core/world';

const DOWN = moveCode(64, 15);
const UP = moveCode(192, 15);

/** An empty sea: rules can be tried without terrain in the way. */
function calm(): Run {
  const run = createRun(1);
  Object.assign(run.world, { rocks: [], nets: [], currents: [], creatures: [], items: [], pockets: [] });
  run.pockets = [];
  run.world.bands = run.world.bands.map(() => []);
  run.diver.x = 28;
  return run;
}
const put = (run: Run, id: string, x: number, y: number): number => run.world.items.push({ kind: kindIndex(id), x, y, taken: false }) - 1;
const place = (run: Run, x: number, y: number): void => { Object.assign(run.diver, { x, y, vx: 0, vy: 0 }); };
const idle = (run: Run, n: number): void => { for (let i = 0; i < n; i++) step(run, 0, -1); };
/** Fires downwards and waits until the line is in again. */
const shoot = (run: Run, angle = 64): void => { step(run, 0, angle); for (let i = 0; i < 200 && run.spear.state !== 'idle'; i++) step(run, 0, -1); idle(run, 30); };
/** Puts the diver back at the boat, having been under water. */
const surface = (run: Run): void => { run.wet = true; place(run, BOAT_X, 0.6); step(run, 0, -1); };

describe('breath', () => {
  it('runs down under water, faster with effort, and fills at the surface', () => {
    const still = calm();
    const busy = calm();
    place(still, 28, 40);
    place(busy, 28, 40);
    for (let i = 0; i < 120; i++) { step(still, 0, -1); step(busy, DOWN, -1); }
    expect(still.breath).toBeLessThan(maxBreath(still.upgrades));
    expect(busy.breath).toBeLessThan(still.breath);
    place(still, 5, 0.6);
    idle(still, 90);
    expect(still.breath).toBe(maxBreath(still.upgrades));
  });

  it('ends the dive with a blackout and the net is lost', () => {
    const run = calm();
    put(run, 'bell', 28, 46);
    place(run, 28, 40);
    shoot(run);
    expect(run.cargo).toHaveLength(1);
    run.breath = 3;
    idle(run, 5);
    expect(run.phase).toBe('blackout');
    idle(run, BLACKOUT_TICKS);
    expect(run.phase).toBe('choose');
    expect(run.score).toBe(0);
    expect(run.summary).toMatchObject({ blackout: true, lost: 1 });
  });

  it('is refilled by an air pocket, which takes a while to gather again', () => {
    const run = calm();
    run.world.pockets.push({ x: 28, y: 100, r: 3 });
    run.pockets = [0];
    place(run, 28, 100);
    run.breath = 600;
    step(run, 0, -1);
    expect(run.breath).toBeGreaterThan(maxBreath(run.upgrades) - 5);
    run.breath = 600;
    step(run, 0, -1);
    expect(run.breath).toBeLessThan(600);
    for (let i = 0; i < POCKET_REFILL; i++) { place(run, 28, 100); run.breath = 600; step(run, 0, -1); if (run.breath > 600) break; }
    expect(run.breath).toBeGreaterThan(600);
  });
});

describe('the boat’s patience', () => {
  const late = (y: number): Run => {
    const run = calm();
    run.cargo = [{ kind: kindIndex('gear'), value: 750, item: put(run, 'gear', 28, 300) }];
    run.diveTicks = DIVE_TICKS - RECALL_TICKS - 1;
    place(run, 6, y);
    return run;
  };

  it('rings a bell twenty and ten seconds ahead', () => {
    const run = late(60);
    let bells = 0;
    for (let i = 0; i < RECALL_TICKS / 2 + 1; i++) { place(run, 6, 60); run.breath = 2000; step(run, 0, -1); bells += run.events.filter((e) => e.type === 'bell').length; }
    expect(bells).toBe(2);
  });

  it('costs the net when time runs out under water', () => {
    const run = late(60);
    run.diveTicks = DIVE_TICKS - 1;
    step(run, 0, -1);
    expect(run.phase).toBe('blackout');
    idle(run, BLACKOUT_TICKS);
    expect(run.summary).toMatchObject({ timeout: true, lost: 1, value: 0 });
    expect(run.score).toBe(0);
    expect(run.won).toBe(false);
  });

  it('takes the net aboard when time runs out at the surface', () => {
    const run = late(0.6);
    run.diveTicks = DIVE_TICKS - 1;
    step(run, 0, -1);
    expect(run.score).toBe(750);
  });
});

describe('harpoon and net', () => {
  it('counts a net brought home from the shallows', () => {
    const run = calm();
    put(run, 'sponge', BOAT_X, 14);
    place(run, BOAT_X, 8);
    shoot(run);
    expect(run.cargo).toHaveLength(1);
    expect(run.wet).toBe(false);
    place(run, BOAT_X, 0.6);
    step(run, 0, -1);
    expect(run.score).toBeGreaterThan(0);
  });

  it('fixes the worth of a find when it is hooked, and leaves the sea bed alone while reeling', () => {
    const run = calm();
    put(run, 'bell', 28, 110);
    place(run, 28, 100);
    step(run, 0, 64);
    let value = 0;
    for (let i = 0; i < 300 && run.cargo.length === 0; i++) {
      if (run.spear.state === 'reel') { run.diver.y += 0.6; run.diver.vy = 0; }
      step(run, 0, -1);
      for (const e of run.events) if (e.type === 'hook') value = e.value;
    }
    expect(value).toBeGreaterThan(0);
    expect(run.cargo[0]!.value).toBe(value);
    expect(run.world.items[0]!.y).toBe(110);
  });

  it('says when a shot can leave the gun', () => {
    const run = calm();
    place(run, 28, 40);
    expect(canFire(run)).toBe(true);
    step(run, 0, 64);
    expect(canFire(run)).toBe(false);
    idle(run, 100);
    expect(canFire(run)).toBe(true);
  });

  it('hooks, reels and banks only at the boat', () => {
    const run = calm();
    put(run, 'coins', 28, 46);
    place(run, 28, 40);
    shoot(run);
    expect(run.cargo).toHaveLength(1);
    const value = run.cargo[0]!.value;
    place(run, 6, 0.6);
    run.wet = true;
    step(run, 0, -1);
    expect(run.phase).toBe('dive');
    expect(run.score).toBe(0);
    surface(run);
    expect(run.phase).toBe('choose');
    expect(run.score).toBe(value);
  });

  it('helps the aim, but not through rock or beyond the line', () => {
    const run = calm();
    const i = put(run, 'cup', 30, 48);
    place(run, 28, 40);
    expect(aimAt(run, 64)).toBe(i);
    expect(aimAt(run, 192)).toBe(-1);
    run.world.items[i]!.y = 40 + reach(run.upgrades) + 3;
    expect(aimAt(run, 64)).toBe(-1);
    run.world.items[i]!.y = 48;
    run.world.rocks.push({ x1: 22, y1: 44, x2: 36, y2: 44, r: 1, style: 'ledge' });
    run.world.bands = run.world.bands.map(() => [0]);
    expect(aimAt(run, 64)).toBe(-1);
  });

  it('refuses what does not fit', () => {
    const run = calm();
    place(run, 28, 40);
    put(run, 'bell', 28, 46);
    shoot(run);
    put(run, 'marble', 28, 46);
    shoot(run);
    expect(load(run)).toBe(3);
    expect(run.cargo).toHaveLength(1);
    expect(load(run)).toBeLessThanOrEqual(capacity(run.upgrades));
  });

  it('pays more for several finds in one breath and for depth', () => {
    const run = calm();
    for (let n = 0; n < 3; n++) put(run, 'coins', 28, 46);
    place(run, 28, 40);
    shoot(run);
    place(run, 28, 40);
    shoot(run);
    expect(run.cargo[1]!.value).toBeGreaterThan(run.cargo[0]!.value);
    const deep = calm();
    put(deep, 'coins', 28, 406);
    place(deep, 28, 400);
    shoot(deep);
    expect(deep.cargo[0]!.value).toBeGreaterThan(run.cargo[0]!.value);
  });

  it('only startles animals and breaks the run of finds', () => {
    const run = calm();
    run.world.creatures.push({ kind: 'grouper', x: 28, y: 45, hx: 28, hy: 45, phase: 0, amp: 0, dir: 1, timer: 0 });
    run.combo = 3;
    place(run, 28, 40);
    step(run, 0, 64);
    let startled = false;
    for (let i = 0; i < 40; i++) { step(run, 0, -1); startled ||= run.events.some((e) => e.type === 'startle'); }
    expect(startled).toBe(true);
    expect(run.combo).toBe(0);
    expect(run.world.creatures).toHaveLength(1);
    expect(run.cargo).toHaveLength(0);
  });

  it('adds a set bonus once', () => {
    const run = calm();
    const need = SETS.find((s) => s.id === 'amphorae')!;
    const jars = KINDS.filter((k) => k.group === 'amphora').slice(0, need.need);
    run.cargo = jars.map((k) => ({ kind: kindIndex(k.id), value: 10, item: 0 }));
    surface(run);
    expect(run.score).toBe(10 * need.need + need.bonus);
    choose(run, 0);
    run.cargo = jars.map((k) => ({ kind: kindIndex(k.id), value: 10, item: 0 }));
    surface(run);
    expect(run.score).toBe(20 * need.need + need.bonus);
  });
});

describe('dangers', () => {
  it('a jellyfish costs four seconds, then there is a moment of safety', () => {
    const run = calm();
    run.world.creatures.push({ kind: 'jelly', x: 28, y: 40, hx: 28, hy: 40, phase: 0, amp: 0, dir: 1, timer: 0 });
    place(run, 28, 40);
    step(run, 0, -1);
    expect(maxBreath(run.upgrades) - run.breath).toBeGreaterThan(4 * 60 - 1);
    const after = run.breath;
    place(run, 28, 40);
    step(run, 0, -1);
    expect(after - run.breath).toBeLessThan(5);
  });

  it('the moray warns, then pulls one find out of the net, which comes to rest', () => {
    const run = calm();
    put(run, 'cup', 28, 46);
    place(run, 28, 40);
    shoot(run);
    run.world.creatures.push({ kind: 'moray', x: 24, y: 80, hx: 24, hy: 80, phase: 0, amp: 4.5, dir: 1, timer: 0 });
    let bitten = -1;
    for (let i = 0; i < 90 && bitten < 0; i++) {
      place(run, 29, 80);
      step(run, 0, -1);
      if (run.events.some((e) => e.type === 'bite')) bitten = i;
    }
    expect(bitten).toBeGreaterThan(30);
    expect(run.cargo).toHaveLength(0);
    expect(run.world.items[0]!.taken).toBe(false);
  });
});

describe('the day', () => {
  it('is five dives with an upgrade between them', () => {
    const run = calm();
    expect(choose(run, 0)).toBe(false);
    for (let dive = 0; dive < DIVES; dive++) {
      surface(run);
      if (dive === DIVES - 1) break;
      expect(run.offers).toHaveLength(3);
      expect(choose(run, 3)).toBe(false);
      expect(choose(run, 1)).toBe(true);
    }
    expect(run.phase).toBe('over');
    expect(choose(run, 0)).toBe(false);
    for (const u of UPGRADES) expect(run.upgrades[u.id]).toBeLessThanOrEqual(u.max);
  });

  it('cannot go on for ever', () => {
    const run = createRun(9);
    let guard = 0;
    while (run.phase !== 'over' && guard++ < DIVES * (DIVE_TICKS + BLACKOUT_TICKS) + 10) {
      if (run.phase === 'choose') choose(run, 0);
      else step(run, 0, -1);
    }
    expect(run.phase).toBe('over');
  });

  it('lets a diver go down and come back', () => {
    const run = createRun(3);
    for (let i = 0; i < 200; i++) step(run, DOWN, -1);
    const depth = run.diver.y;
    expect(depth).toBeGreaterThan(8);
    for (let i = 0; i < 100; i++) step(run, UP, -1);
    expect(run.diver.y).toBeLessThan(depth);
  });
});

describe('the bay', () => {
  it('is the same for the same seed', () => {
    expect(generate(1234)).toEqual(generate(1234));
    expect(generate(1234)).not.toEqual(generate(1235));
  });

  it('is open to the bottom, with every find in sight of open water and two legends', () => {
    for (let n = 0; n < 40; n++) {
      const w = generate(Math.imul(n, 2654435761) >>> 0);
      const grid = freeGrid(w);
      const { dist } = flood(grid, cellOf(BOAT_X, 2));
      expect(w.items.filter((i) => KINDS[i.kind]!.group === 'legend')).toHaveLength(2);
      expect(w.items.length).toBeGreaterThan(60);
      expect(w.wrecks).toHaveLength(4);
      const open: [number, number][] = [];
      for (let c = 0; c < COLS * ROWS; c++) if (dist[c]! >= 0) open.push([(c % COLS) * CELL + 1, Math.floor(c / COLS) * CELL + 1]);
      for (const it of w.items) {
        expect(solid(w, it.x, it.y, 0.7)).toBe(false);
        expect(open.some(([x, y]) => Math.abs(x - it.x) < 10 && Math.abs(y - it.y) < 10 && clearLine(w, x, y, it.x, it.y))).toBe(true);
      }
      for (const p of w.pockets) expect(solid(w, p.x, p.y, DIVER_R)).toBe(false);
    }
  });
});
