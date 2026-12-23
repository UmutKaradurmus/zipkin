/**
 * The solid sea: cliffs, shelves, wrecks and everything rooted to them. It never moves, so it is painted tile by tile
 * into canvases and reused. All drawing is in world units and derived from the world itself, so tiles meet seamlessly.
 */
import { next, range, type Rng } from '../core/rng';
import { FLOOR, wallAt, WIDTH, type Rock, type World, type Wreck } from '../core/world';
import { canvas, capsulePoints, cut, disc, mix, noise, oval, PAL, poly, ramp, seeded, smooth, speckle, stroke, type Ctx } from './paint';

export const TILE = 24;

// Warm limestone in the sun, turning blue-violet as the water takes the reds away. Never grey.
const stone = (y: number): string => ramp([[0, '#d8a174'], [80, '#c58c79'], [190, '#98799a'], [340, '#69669c'], [600, '#4a4d8c']], y);
const lit = (y: number): string => ramp([[0, '#f8d9a4'], [80, '#ebba99'], [190, '#c6a2bb'], [340, '#948fc4'], [600, '#7376b3']], y);
const shade = (y: number): string => ramp([[0, '#98596c'], [80, '#80516f'], [190, '#614b7d'], [340, '#443f78'], [600, '#2f3066']], y);
/** The colours a broken face shows: ochre, rose and plum, cooling with depth. */
const FACETS: readonly (readonly (readonly [number, string])[])[] = [
  [[0, '#e3a257'], [80, '#d09068'], [190, '#a87f9e'], [340, '#737bb4'], [600, '#525f9e']],
  [[0, '#d67f76'], [80, '#c4757f'], [190, '#a36c98'], [340, '#7a61a0'], [600, '#5a488a']],
  [[0, '#a9607a'], [80, '#92557b'], [190, '#70508a'], [340, '#4f4385'], [600, '#37336f']],
  [[0, '#f3c585'], [80, '#e6ab8c'], [190, '#bd97b4'], [340, '#8a8cc2'], [600, '#6a72ad']],
];
export const sandAt = (y: number): string => ramp([[0, '#f7e4b8'], [90, '#e9dcb4'], [200, '#a9cbbd'], [380, '#99a3c6'], [600, '#8c8fbc']], y);
/** Deeper things lose their reds: blend towards the water. */
const sunk = (color: string, y: number): string => mix(color, '#2a7390', Math.min(0.62, y / 640));

function fillPath(g: Ctx, p: readonly number[], color: string, dx = 0, dy = 0): void {
  g.save();
  g.translate(dx, dy);
  smooth(g, p);
  g.fillStyle = color;
  g.fill();
  g.restore();
}

/** One outcrop: drop shadow, body, a lit upper edge, a shaded belly, strata and grit. */
/** Adds the outline to the current path without starting a new one. */
function trace(g: Ctx, p: readonly number[]): void {
  g.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
  g.closePath();
}

/** Broken planes of stone. Anchored to the world, so neighbouring shapes and tiles agree. */
function facets(g: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  const CELL_ = 3.6;
  for (let cy = Math.floor(y0 / CELL_) - 1; cy <= Math.ceil(y1 / CELL_); cy++) {
    for (let cx = Math.floor(x0 / CELL_) - 1; cx <= Math.ceil(x1 / CELL_); cx++) {
      const rng = seeded(cx * 7349 + cy * 131 + 5);
      if (next(rng) < 0.3) continue;
      const x = (cx + next(rng)) * CELL_;
      const y = (cy + next(rng)) * CELL_;
      const rx = range(rng, 1.3, 3);
      const ry = rx * range(rng, 0.5, 0.95);
      const pts: number[] = [];
      const n = 4 + Math.floor(next(rng) * 3);
      const turn = next(rng) * 6;
      for (let i = 0; i < n; i++) {
        const a = turn + (i / n) * Math.PI * 2;
        const k = range(rng, 0.6, 1.15);
        pts.push(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k);
      }
      const tone = ramp(FACETS[Math.floor(next(rng) * FACETS.length)]!, y);
      poly(g, pts, mix(tone, stone(y), 0.18, 0.88));
      // The sun catches the upper edge of each plane, and it throws a little shade below.
      for (let i = 0; i < n; i++) {
        const ax = pts[i * 2]!, ay = pts[i * 2 + 1]!;
        const bx = pts[((i + 1) % n) * 2]!, by = pts[((i + 1) % n) * 2 + 1]!;
        if ((ay + by) / 2 < y - ry * 0.3) stroke(g, [ax, ay, bx, by], mix(lit(y), tone, 0.25, 0.85), 0.2);
        else if ((ay + by) / 2 > y + ry * 0.45) stroke(g, [ax, ay, bx, by], mix(shade(y), tone, 0.3, 0.6), 0.3);
      }
    }
  }
}

/** A block of the cliff: broad in the beam, uneven, flat enough on top to hold sand. */
function boulder(g: Ctx, x: number, y: number, rx: number, ry: number, seed: number): void {
  const rng = seeded(seed);
  const pts: number[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI + (i / n) * Math.PI * 2;
    const up = Math.sin(a) < 0;
    const k = range(rng, 0.78, 1.12);
    pts.push(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * (up ? 0.75 : 1) * k);
  }
  paintMass(g, pts, y - ry, y + ry, rng, x - rx, x + rx);
  // Sand settles on some of the tops.
  if (next(rng) > 0.5) return;
  const top: number[] = [];
  for (let i = 0; i <= 8; i++) top.push(x - rx * 0.8 + (i / 8) * rx * 1.6, y - ry * (0.42 + 0.33 * Math.sin((i / 8) * Math.PI)) - range(rng, 0, 0.2));
  for (let i = 8; i >= 0; i--) top.push(x - rx * 0.8 + (i / 8) * rx * 1.6, y - ry * (0.38 + 0.18 * Math.sin((i / 8) * Math.PI)) + range(rng, 0, 0.3));
  fillPath(g, top, mix(sandAt(y), stone(y), 0.5), 0, 0.25);
  fillPath(g, top, sandAt(y));
}

function paintMass(g: Ctx, p: readonly number[], y0: number, y1: number, rng: Rng, x0: number, x1: number): void {
  const across = (f: (y: number) => string): CanvasGradient => {
    const grad = g.createLinearGradient(0, y0, 0, Math.max(y1, y0 + 1));
    for (let i = 0; i <= 3; i++) grad.addColorStop(i / 3, f(y0 + ((y1 - y0) * i) / 3));
    return grad;
  };
  g.save();
  g.translate(1.1, 1.3);
  cut(g, p);
  g.fillStyle = 'rgba(12,56,82,.28)';
  g.fill();
  g.restore();
  const body = across(stone);
  cut(g, p);
  g.fillStyle = across(lit);
  g.fill();
  g.save();
  g.clip();
  g.translate(0.15, 0.75);
  cut(g, p);
  g.fillStyle = body;
  g.fill();
  g.translate(-0.15, -0.75);
  // Belly shadow: everything outside a raised copy of the shape.
  g.beginPath();
  g.rect(x0 - 8, y0 - 8, x1 - x0 + 16, y1 - y0 + 16);
  g.save();
  g.translate(-0.5, -1.7);
  trace(g, p);
  g.restore();
  g.fillStyle = across((y) => mix(shade(y), stone(y), 0.1, 0.75));
  g.fill('evenodd');

  const w = x1 - x0;
  const h = y1 - y0;
  facets(g, x0, y0, x1, y1);
  // Encrusting patches of colour, fading with depth.
  for (let i = 0; i < (w * h) / 90; i++) {
    const x = x0 + next(rng) * w;
    const y = y0 + next(rng) * h;
    const tone = [PAL.coral, PAL.ochre, '#a86a8c', PAL.olive][Math.floor(next(rng) * 4)]!;
    for (let k = 0; k < 6; k++) disc(g, x + range(rng, -0.8, 0.8), y + range(rng, -0.5, 0.5), range(rng, 0.12, 0.42), sunk(tone, y + 60));
  }
  speckle(g, rng, x0, y0, w, h, Math.floor(w * h * 0.7), 0.1, 'rgba(10,40,70,.22)');
  speckle(g, rng, x0, y0, w, h, Math.floor(w * h * 0.45), 0.09, 'rgba(255,245,220,.28)');
  g.restore();
}

function coral(g: Ctx, x: number, y: number, size: number, color: string, rng: Rng): void {
  const branch = (bx: number, by: number, angle: number, len: number, w: number, level: number): void => {
    const ex = bx + Math.cos(angle) * len;
    const ey = by + Math.sin(angle) * len;
    stroke(g, [bx, by, ex, ey], color, w);
    if (level > 0) {
      branch(ex, ey, angle - range(rng, 0.3, 0.8), len * 0.75, w * 0.75, level - 1);
      branch(ex, ey, angle + range(rng, 0.3, 0.8), len * 0.75, w * 0.75, level - 1);
    } else disc(g, ex, ey, w * 0.7, color);
  };
  branch(x, y + 0.2, -Math.PI / 2 + range(rng, -0.3, 0.3), size * 0.45, size * 0.2, 2);
}

function tubes(g: Ctx, x: number, y: number, size: number, color: string, depth: number, rng: Rng): void {
  for (let i = 0; i < 4; i++) {
    const bx = x + (i - 1.5) * size * 0.28;
    const h = size * range(rng, 0.45, 1.1);
    const lean = (i - 1.5) * size * 0.14;
    stroke(g, [bx, y + 0.3, bx + lean, y - h], color, size * 0.3);
    stroke(g, [bx - size * 0.07, y, bx + lean - size * 0.07, y - h], mix(color, PAL.white, 0.35), size * 0.08);
    oval(g, bx + lean, y - h, size * 0.17, size * 0.08, sunk('#5a3326', depth));
  }
}

function fan(g: Ctx, x: number, y: number, size: number, color: string, rng: Rng): void {
  stroke(g, [x, y + 0.3, x, y - size * 0.3], color, size * 0.14);
  g.lineWidth = size * 0.045;
  for (let i = 0; i < 13; i++) {
    const a = -Math.PI * (0.1 + (i / 12) * 0.8);
    const len = size * range(rng, 0.8, 1.1);
    stroke(g, [x, y - size * 0.25, x + Math.cos(a) * len * 0.5 + range(rng, -0.2, 0.2), y - size * 0.25 + Math.sin(a) * len * 0.7, x + Math.cos(a) * len, y - size * 0.25 + Math.sin(a) * len], color, size * 0.055);
  }
  for (const f of [0.45, 0.72]) {
    g.beginPath();
    g.strokeStyle = color;
    g.lineWidth = size * 0.035;
    g.arc(x, y - size * 0.25, size * f, -Math.PI * 0.86, -Math.PI * 0.14);
    g.stroke();
  }
}

/** Sand settled along the top of a shelf, and what grows out of it. */
function paintCrown(g: Ctx, s: Rock, index: number): void {
  const rng = seeded(index * 31 + 7);
  const [ax, ay, bx, by] = s.x1 <= s.x2 ? [s.x1, s.y1, s.x2, s.y2] : [s.x2, s.y2, s.x1, s.y1];
  const len = bx - ax;
  if (len < 2) return;
  const at = (t: number): [number, number] => [ax + len * t, ay + (by - ay) * t - s.r];
  const top: number[] = [];
  const steps = Math.ceil(len / 1.4);
  for (let i = 0; i <= steps; i++) {
    const [x, y] = at(i / steps);
    top.push(x, y - 0.12 + noise(x * 0.8, y) * 0.16);
  }
  for (let i = steps; i >= 0; i--) {
    const [x, y] = at(i / steps);
    const edge = Math.sin((i / steps) * Math.PI);
    top.push(x, y + 0.18 + edge * (0.5 + noise(x * 0.5, y * 0.5) * 0.45));
  }
  const y = (ay + by) / 2;
  fillPath(g, top, mix(sandAt(y), stone(y), 0.55), 0, 0.22);
  fillPath(g, top, sandAt(y));
  for (let i = 0; i < len * 1.6; i++) {
    const [x, yy] = at(next(rng));
    disc(g, x, yy + range(rng, 0.05, 0.35), range(rng, 0.04, 0.12), next(rng) < 0.5 ? mix(sandAt(y), PAL.ink, 0.28) : PAL.white);
  }
  const garden = s.style === 'floor' ? 0.35 : s.style === 'cave' ? 0.3 : 0.8;
  for (let t = 0.08; t < 0.95; t += range(rng, 2.4, 4.6) / len) {
    if (next(rng) > garden) continue;
    const [x, yy] = at(t);
    const kind = next(rng);
    const size = range(rng, 1.1, 2.4);
    if (kind < 0.24) coral(g, x, yy, size * 1.5, sunk(PAL.coral, yy), rng);
    else if (kind < 0.4) tubes(g, x, yy, size, sunk(next(rng) < 0.6 ? PAL.ochre : '#b46a9a', yy), yy, rng);
    else if (kind < 0.54) fan(g, x, yy, size * 1.2, sunk(next(rng) < 0.5 ? '#c65f7c' : '#d9713f', yy), rng);
    else if (kind < 0.7) {
      for (let k = 0; k < 9; k++) {
        const a = -Math.PI * (k / 8);
        stroke(g, [x, yy, x + Math.cos(a) * size * 0.3, yy + Math.sin(a) * size * 0.7, x + Math.cos(a) * size * 0.6, yy + Math.sin(a) * size * 0.45], sunk('#e7a0a0', yy), 0.14);
        disc(g, x + Math.cos(a) * size * 0.6, yy + Math.sin(a) * size * 0.45, 0.11, sunk('#f7cfc0', yy));
      }
    } else if (kind < 0.8) {
      g.save();
      g.translate(x, yy + 0.25);
      g.rotate(range(rng, 0, 6));
      const star: number[] = [];
      for (let k = 0; k < 10; k++) star.push(Math.cos(k * 0.628) * (k % 2 ? 0.25 : 0.75), Math.sin(k * 0.628) * (k % 2 ? 0.25 : 0.75));
      poly(g, star, sunk('#e8663f', yy));
      disc(g, 0, 0, 0.16, sunk('#ffb38a', yy));
      g.restore();
    } else {
      for (let k = 0; k < 4; k++) oval(g, x + k * 0.55 - 0.8, yy + 0.05 - (k % 2) * 0.12, range(rng, 0.3, 0.6), range(rng, 0.2, 0.35), mix(stone(yy), k % 2 ? PAL.white : PAL.ink, 0.25));
    }
  }
}

/** Lumps and trailing weed under a shelf, so that no two outcrops share a silhouette. */
function paintUnder(g: Ctx, s: Rock, index: number): void {
  if (s.style === 'floor') return;
  const rng = seeded(index * 53 + 3);
  const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
  for (let d = range(rng, 0.5, 3); d < len; d += range(rng, 2.6, 5.5)) {
    const t = d / Math.max(1, len);
    const x = s.x1 + (s.x2 - s.x1) * t;
    const y = s.y1 + (s.y2 - s.y1) * t + s.r * 0.55;
    const w = range(rng, 0.8, 1.8);
    const h = range(rng, 0.8, Math.min(2, s.r));
    if (next(rng) < 0.55) {
      poly(g, [x - w, y - 0.4, x + w, y - 0.4, x + w * 0.55, y + h * 0.7, x + w * 0.1, y + h, x - w * 0.6, y + h * 0.6], shade(y));
      poly(g, [x - w, y - 0.4, x - w * 0.1, y - 0.4, x - w * 0.3, y + h * 0.66, x - w * 0.6, y + h * 0.6], stone(y));
    } else {
      const color = sunk(next(rng) < 0.6 ? '#57804a' : '#a9566a', y);
      for (let k = 0; k < 4; k++) {
        const bx = x + (k - 1.5) * 0.3;
        const drop = range(rng, 1.2, 3.2);
        stroke(g, [bx, y + 0.3, bx + range(rng, -0.7, 0.7), y + drop * 0.6, bx + range(rng, -0.5, 0.5), y + drop + s.r * 0.3], color, 0.16);
      }
    }
  }
}

function paintCracks(g: Ctx, s: Rock, index: number): void {
  const rng = seeded(index * 71 + 9);
  const len = Math.abs(s.x2 - s.x1);
  for (let d = range(rng, 1, 5); d < len; d += range(rng, 4, 8)) {
    const t = d / Math.max(1, len);
    const x = s.x1 + (s.x2 - s.x1) * t;
    const y = s.y1 + (s.y2 - s.y1) * t + s.r * 0.95;
    stroke(g, [x, y, x + range(rng, -0.6, 0.6), y - s.r * 0.4, x + range(rng, -0.5, 0.9), y - s.r * range(rng, 0.7, 1.1)], mix(shade(y), PAL.ink, 0.2, 0.6), range(rng, 0.14, 0.3));
  }
}

// ---- Wrecks, local coordinates: deck at y = 0, hull from x = -11 to 11 ----
function plank(g: Ctx, pts: number[], color: string): void { poly(g, pts, color); }

function paintWreckBack(g: Ctx, w: Wreck): void {
  const y = w.y;
  const c = (col: string): string => sunk(col, y * 0.8);
  if (w.kind === 'amphora') {
    // Ribs of a merchantman and a last row of jars.
    for (let i = 0; i < 7; i++) {
      const x = -9 + i * 3;
      stroke(g, [x, 1, x - 1.6 + i * 0.15, -3, x + 0.3, -6.5 + (i % 3) * 1.4], c('#7a5034'), 0.8);
    }
    stroke(g, [-10, -3.6, 0, -4.6, 8, -3], c('#6a4330'), 0.6);
    const rng = seeded(77);
    for (let i = 0; i < 9; i++) {
      const x = range(rng, -8, 8);
      g.save();
      g.translate(x, range(rng, -1.6, -0.4));
      g.rotate(range(rng, -0.9, 0.9));
      oval(g, 0, 0, 0.75, 1.35, mix(c('#b5744f'), '#1f5f78', 0.3));
      stroke(g, [-0.3, -1.2, -0.55, -1.9, 0.3, -1.3], mix(c('#b5744f'), '#1f5f78', 0.3), 0.25);
      g.restore();
    }
  } else if (w.kind === 'sponger') {
    stroke(g, [1, 0, 6.5, -11], c('#8a5f3c'), 0.55);
    stroke(g, [4.2, -6, 9, -5.4], c('#8a5f3c'), 0.3);
    // A torn sail still on the boom.
    poly(g, [4.4, -6, 8.8, -5.4, 7.6, -3.6, 8, -2, 6.2, -2.8, 5.4, -1.2, 4.8, -3.4], mix(c(PAL.foam), '#2a7390', 0.25));
  } else if (w.kind === 'steamer') {
    stroke(g, [-6, 0, -7, -9], c('#7c5a48'), 0.5);
    stroke(g, [-7, -9, 2, -5.5], 'rgba(30,60,70,.5)', 0.12);
    stroke(g, [-7, -9, -11, 0], 'rgba(30,60,70,.5)', 0.12);
    poly(g, [-4, 0, -3.6, -3.4, 7.6, -3.4, 8, 0], c('#c8b89a'));
    for (let i = 0; i < 5; i++) disc(g, -2.4 + i * 2.3, -1.7, 0.5, c('#2e5560'));
  } else {
    // Tail fin and the far wing of a small aircraft.
    poly(g, [-10.5, -0.4, -12.6, -6.4, -10.2, -6.6, -7, -0.8], c('#7f9089'));
    poly(g, [-1.5, -0.8, 2.6, -7.8, 4.8, -7.4, 3.4, -0.8], mix(c('#7f9089'), '#1f5f78', 0.35));
  }
}

function paintWreckFront(g: Ctx, w: Wreck): void {
  const y = w.y;
  const c = (col: string): string => sunk(col, y * 0.8);
  const rng = seeded(w.kind.length * 97);
  const clipFill = (pts: number[], color: string, detail: () => void): void => {
    poly(g, pts.map((v, i) => v + (i % 2 ? 0.8 : 0.7)), 'rgba(12,56,82,.3)');
    poly(g, pts, color);
    g.save();
    g.clip();
    detail();
    speckle(g, rng, -13, -8, 26, 18, 500, 0.12, 'rgba(10,40,60,.25)');
    speckle(g, rng, -13, -8, 26, 18, 260, 0.1, 'rgba(255,240,210,.3)');
    for (let i = 0; i < 14; i++) {
      const bx = range(rng, -10, 10);
      const by = range(rng, 2.4, 5);
      const color = c(next(rng) < 0.5 ? '#6f8a5a' : '#c8806a');
      for (let k = 0; k < 6; k++) disc(g, bx + range(rng, -0.6, 0.6), by + range(rng, -0.35, 0.35), range(rng, 0.08, 0.28), color);
    }
    g.restore();
  };
  if (w.kind === 'amphora' || w.kind === 'sponger') {
    const sponger = w.kind === 'sponger';
    const hull = [-11.5, -1.6, -9.6, -0.2, 8, -0.2, 11.4, -2.6, 10, 2.4, 6.5, 5, -7, 5, -10.4, 2.4];
    clipFill(hull, c(sponger ? '#e9e2cf' : '#9a6a42'), () => {
      if (sponger) {
        plank(g, [-13, 1.1, 13, 0.7, 13, 2.5, -13, 2.9], c(PAL.bluePaint));
        plank(g, [-13, 3, 13, 2.6, 13, 6, -13, 6], c(PAL.coral));
      }
      for (let yy = 0.9; yy < 5; yy += 1.05) stroke(g, [-12, yy, 0, yy + 0.3, 12, yy - 0.5], 'rgba(60,30,20,.4)', 0.16);
      for (let x = -9; x < 9; x += 3.4) disc(g, x, 0.55, 0.16, 'rgba(50,25,15,.55)');
      // The hole that sank her.
      smooth(g, [-3, 2, -1, 1.3, 1.8, 2.2, 1, 4.2, -1.4, 3.8, -2.4, 4.4]);
      g.fillStyle = sunk('#24495a', y);
      g.fill();
      stroke(g, [-1.8, 1.8, -1.4, 4.2], c('#7a5034'), 0.3);
      stroke(g, [0.2, 1.8, 0.4, 4.2], c('#7a5034'), 0.3);
    });
    stroke(g, [-11.6, -1.7, -9.6, -0.2, 8, -0.2, 11.5, -2.7], c('#6a3f28'), 0.55);
    if (sponger) {
      disc(g, 8.8, 0.5, 0.75, c(PAL.foam));
      disc(g, 8.8, 0.5, 0.36, c(PAL.ink));
    }
  } else if (w.kind === 'steamer') {
    clipFill([-12, -1.4, -10.6, -0.2, 11.6, -0.2, 10.4, 3.6, 8, 5.6, -8.4, 5.6, -10.6, 3], c('#41606a'), () => {
      plank(g, [-13, 3.2, 13, 3.2, 13, 7, -13, 7], c('#a9503c'));
      for (let x = -10; x < 11; x += 0.9) disc(g, x, 0.4, 0.11, 'rgba(230,220,190,.55)');
      for (let i = 0; i < 7; i++) {
        disc(g, -8 + i * 2.7, 1.8, 0.66, c('#c99546'));
        disc(g, -8 + i * 2.7, 1.8, 0.42, sunk('#163c50', y));
      }
      for (let i = 0; i < 40; i++) oval(g, range(rng, -11, 11), range(rng, 0, 5), range(rng, 0.15, 0.5), range(rng, 0.3, 1.4), 'rgba(190,100,50,.3)');
    });
    stroke(g, [-12, -1.5, -10.6, -0.2, 11.6, -0.2], c('#2c434d'), 0.5);
    // The funnel stands where the sea-bed rules say it does.
    clipFill([0.6, 0, 0.9, -7.6, 3.4, -8.2, 3.3, 0], c('#d9a03c'), () => {
      plank(g, [0, -8.4, 4, -8.4, 4, -6.4, 0, -6.4], c('#33383c'));
      plank(g, [0, -5.6, 4, -5.6, 4, -4.8, 0, -4.8], c(PAL.foam));
      plank(g, [2.5, -9, 4, -9, 4, 1, 2.5, 1], 'rgba(20,40,50,.25)');
    });
    for (let x = -10.5; x < 11; x += 1.6) stroke(g, [x, -0.3, x, -1.5], c('#2c434d'), 0.16);
    stroke(g, [-10.5, -1.5, -5, -1.4, 0, -1.5], c('#2c434d'), 0.18);
  } else {
    clipFill([-11.4, -0.8, -6, -1.2, 6, -1.3, 10, -0.6, 11.4, 1, 9.4, 2.8, 2, 3.6, -8, 2.4], c('#93a59a'), () => {
      plank(g, [-13, 1.6, 13, 1.2, 13, 6, -13, 6], c('#c3cdc0'));
      for (let x = -9; x < 10; x += 2.6) stroke(g, [x, -2, x + 0.4, 5], 'rgba(40,60,60,.35)', 0.12);
      for (let x = -10; x < 10; x += 0.7) disc(g, x, 0.6, 0.07, 'rgba(30,50,55,.5)');
      poly(g, [4.6, -1.6, 7.4, -1.4, 7, 0, 4.4, 0], sunk('#2b6b7c', y));
      disc(g, -5.5, 0.8, 1.1, c(PAL.coral));
      disc(g, -5.5, 0.8, 0.65, c(PAL.foam));
      disc(g, -5.5, 0.8, 0.3, c(PAL.bluePaint));
    });
    // Near wing, broken off at a slant.
    clipFill([-2.6, 1.6, 3.6, 1.4, 7.6, 7.4, 6.2, 8.2, 3.6, 7.6, 2.4, 8.4], c('#83968d'), () => {
      stroke(g, [-0.6, 2, 4.8, 8], 'rgba(40,60,60,.4)', 0.14);
    });
    for (const a of [-0.9, 1.2, 3.3]) stroke(g, [11.3, 0.9, 11.3 + Math.cos(a) * 1.6, 0.9 + Math.sin(a) * 2.2, 11.3 + Math.cos(a) * 1.4, 0.9 + Math.sin(a) * 3.6], c('#5d6c70'), 0.55);
    disc(g, 11.3, 0.9, 0.6, c('#46565f'));
  }
}

/** The sandy bed, as one dune following the floor rocks. */
function paintFloor(g: Ctx, world: World, x0: number, y0: number): void {
  const floor = world.rocks.filter((s) => s.style === 'floor');
  const pts: number[] = [];
  for (let x = Math.floor(x0 / 1.5) * 1.5 - 1.5; x <= x0 + TILE + 3; x += 1.5) {
    let top = FLOOR + 4;
    for (const s of floor) {
      const t = Math.max(0, Math.min(1, (x - s.x1) / (s.x2 - s.x1)));
      const px = s.x1 + (s.x2 - s.x1) * t;
      const d = s.r * s.r - (x - px) * (x - px);
      if (d > 0) top = Math.min(top, s.y1 + (s.y2 - s.y1) * t - Math.sqrt(d));
    }
    pts.push(x, top);
  }
  const band = (drop: number, color: string): void => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(pts[0]!, y0 + TILE + 2);
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]! + drop + (drop ? noise(pts[i]! * 0.2, drop) * 1.2 : 0));
    g.lineTo(pts[pts.length - 2]!, y0 + TILE + 2);
    g.fill();
  };
  band(0, sandAt(FLOOR - 100));
  band(0.8, sandAt(FLOOR));
  band(5, mix(sandAt(FLOOR), '#2d5d7c', 0.4));
  band(11, mix(sandAt(FLOOR), '#2d5d7c', 0.7));
  for (let i = 2; i < pts.length; i += 4) {
    const x = pts[i]!;
    const y = pts[i + 1]!;
    stroke(g, [x - 1.5, y + 2.4, x, y + 1.9 + noise(x, 3), x + 1.8, y + 2.5], 'rgba(255,240,200,.3)', 0.22);
    disc(g, x + noise(x, 7) * 2, y + 3.6 + noise(x, 9), 0.18, 'rgba(255,250,235,.5)');
  }
}

/** Paints the tile whose top-left corner is (tx, ty) in tiles, at `scale` pixels per unit. */
export function paintTile(world: World, tx: number, ty: number, scale: number): HTMLCanvasElement {
  const size = Math.ceil(TILE * scale);
  const [c, g] = canvas(size, size);
  const x0 = tx * TILE;
  const y0 = ty * TILE;
  g.scale(size / TILE, size / TILE);
  g.translate(-x0, -y0);
  const touches = (ax: number, ay: number, bx: number, by: number): boolean => bx > x0 && ax < x0 + TILE && by > y0 && ay < y0 + TILE;

  for (const w of world.wrecks) {
    if (!touches(w.x - 15, w.y - 13, w.x + 15, w.y + 11)) continue;
    g.save();
    g.translate(w.x, w.y);
    if (w.flip) g.scale(-1, 1);
    paintWreckBack(g, w);
    g.restore();
  }

  world.rocks.forEach((s, i) => {
    const hidden = (s.style === 'wreck' && s.r < 2.5) || s.style === 'floor';
    const top = Math.min(s.y1, s.y2) - s.r;
    const bottom = Math.max(s.y1, s.y2) + s.r;
    const l = Math.min(s.x1, s.x2) - s.r;
    const r = Math.max(s.x1, s.x2) + s.r;
    if (hidden || !touches(l - 3, top - 6, r + 3, bottom + 3)) return;
    paintUnder(g, s, i);
    paintMass(g, capsulePoints(s.x1, s.y1, s.x2, s.y2, s.r, 0.62), top, bottom, seeded(i * 13 + 1), l, r);
    paintCracks(g, s, i);
    paintCrown(g, s, i);
  });

  for (const w of world.wrecks) {
    if (!touches(w.x - 15, w.y - 13, w.x + 15, w.y + 11)) continue;
    g.save();
    g.translate(w.x, w.y);
    if (w.flip) g.scale(-1, 1);
    paintWreckFront(g, w);
    g.restore();
  }

  if (y0 + TILE > FLOOR - 6) paintFloor(g, world, x0, y0);

  // Cliffs last: the shelves grow out of them.
  for (const side of [-1, 1]) {
    const face = side < 0 ? world.left : world.right;
    const edge = side < 0 ? -12 : WIDTH + 12;
    const pts: number[] = [];
    const from = Math.max(3.5, y0 - 8);
    const to = y0 + TILE + 8;
    if (to <= from) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let y = Math.floor(from / 2) * 2; y <= to; y += 2) {
      const lip = y < 8 ? (8 - y) * 0.5 : 0;
      const x = wallAt(face, y) + (noise(y * 0.31, side * 9) * 0.7 + noise(y * 0.8, side * 17) * 0.55) - side * lip;
      pts.push(x, y);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
    if (side < 0 ? maxX + 2 < x0 : minX - 2 > x0 + TILE) continue;
    const first = pts[1]!;
    const last = pts[pts.length - 1]!;
    pts.push(edge, last, edge, last, edge, first, edge, first);
    paintMass(g, pts, from, to, seeded(Math.floor(y0 / TILE) * 5 + side + 100), side < 0 ? -12 : minX - 1, side < 0 ? maxX + 1 : WIDTH + 12);
    // Blocks of limestone stacked down the face, each its own size. They stay within a hand of the true wall.
    const STEP = 4.6;
    for (let k = Math.floor((y0 - 10) / STEP); k <= Math.ceil((y0 + TILE + 10) / STEP); k++) {
      const rng = seeded(k * 53 + side + 4000);
      const y = k * STEP + range(rng, -1.4, 1.4);
      if (y < 10 || next(rng) < 0.18) continue;
      const rx = range(rng, 1.8, 4.6);
      const ry = rx * range(rng, 0.5, 0.95);
      const reach = range(rng, -0.6, 0.8);
      boulder(g, wallAt(face, y) - side * (reach - rx), y, rx, ry, k * 97 + side + 7000);
    }
    // Weed and coral clinging to the face.
    const rng = seeded(Math.floor(y0 / TILE) * 7 + side + 900);
    for (let y = y0 + next(rng) * 4; y < y0 + TILE; y += range(rng, 3.5, 7)) {
      if (y < 12) continue;
      const x = wallAt(face, y) - side * 0.2;
      if (next(rng) < 0.5) coral(g, x, y, range(rng, 1.4, 2.6), sunk(next(rng) < 0.6 ? PAL.coral : PAL.ochre, y), rng);
      else for (let k = 0; k < 6; k++) disc(g, x + range(rng, -0.7, 0.4), y + range(rng, -0.9, 0.9), range(rng, 0.2, 0.55), sunk(PAL.olive, y));
    }
  }

  return c;
}
