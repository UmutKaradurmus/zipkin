/** The neighbours. Each is drawn around the origin in world units, facing +x. `t` is seconds. */
import { disc, oval, PAL, poly, stroke, type Ctx } from './paint';

export function jelly(g: Ctx, t: number): void {
  const pulse = Math.sin(t * 2.6);
  const w = 1.5 + pulse * 0.18;
  const h = 1.15 - pulse * 0.14;
  for (let i = 0; i < 7; i++) {
    const x = -w * 0.7 + (i / 6) * w * 1.4;
    stroke(g, [x, 0.1, x + Math.sin(t * 2 + i) * 0.5, 1.2, x - Math.sin(t * 2.3 + i) * 0.5, 2.1, x + Math.sin(t * 1.7 + i * 2) * 0.6, 3 + (i % 2) * 0.7], i % 2 ? 'rgba(255,190,205,.85)' : 'rgba(231,120,150,.8)', 0.11);
  }
  stroke(g, [0, 0.2, Math.sin(t * 1.8) * 0.4, 1.4, 0.1, 2.2], 'rgba(255,215,222,.9)', 0.42);
  g.fillStyle = 'rgba(238,150,176,.92)';
  g.beginPath();
  g.moveTo(-w, 0.15);
  g.bezierCurveTo(-w, -h * 1.5, w, -h * 1.5, w, 0.15);
  for (let i = 0; i < 6; i++) g.quadraticCurveTo(w - (w / 3) * i - w / 6, 0.62, w - (w / 3) * (i + 1), 0.15);
  g.fill();
  oval(g, 0, -h * 0.45, w * 0.55, h * 0.42, 'rgba(255,214,222,.85)');
  oval(g, -w * 0.42, -h * 0.62, w * 0.2, h * 0.16, 'rgba(255,250,240,.9)', -0.5);
  for (let i = -1; i <= 1; i++) oval(g, i * w * 0.24, -h * 0.34, 0.16, 0.3, '#c2527a', i * 0.5);
}

export function turtle(g: Ctx, t: number): void {
  const flap = Math.sin(t * 2.2);
  const flipper = (x: number, y: number, a: number, len: number, color: string): void => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, -0.35);
    g.quadraticCurveTo(len * 0.7, -0.55, len, 0.35);
    g.quadraticCurveTo(len * 0.5, 0.35, 0, 0.35);
    g.fill();
    g.restore();
  };
  flipper(0.8, 0.2, 1.1 + flap * 0.5, 2.1, '#4f6b45');
  flipper(-1.3, 0.3, 2.5 - flap * 0.25, 1.2, '#4f6b45');
  // Head.
  oval(g, 2.2, -0.05, 0.72, 0.55, '#8fa06a', -0.1);
  disc(g, 2.45, -0.18, 0.13, PAL.ink);
  disc(g, 2.49, -0.22, 0.04, PAL.foam);
  stroke(g, [2.45, 0.2, 2.85, 0.1], '#4f6b45', 0.1);
  oval(g, 0, 0.35, 1.75, 0.55, '#d9c88a');
  g.fillStyle = '#8a6a34';
  g.beginPath();
  g.moveTo(-1.9, 0.3);
  g.bezierCurveTo(-1.5, -1.5, 1.4, -1.6, 1.8, 0.25);
  g.quadraticCurveTo(0, 0.65, -1.9, 0.3);
  g.fill();
  for (const [x, y, r] of [[-1, -0.25, 0.42], [0, -0.55, 0.55], [1.05, -0.25, 0.42]] as const) {
    disc(g, x, y, r, '#b08c46');
    disc(g, x - 0.1, y - 0.1, r * 0.55, '#d3b262');
  }
  stroke(g, [-1.85, 0.3, 0, 0.62, 1.78, 0.25], '#e8d59a', 0.18);
  flipper(0.9, 0.35, 1.45 + flap * 0.6, 2.4, '#7b9060');
  flipper(-1.45, 0.4, 2.8 - flap * 0.3, 1.3, '#7b9060');
}

export function grouper(g: Ctx, t: number): void {
  const tail = Math.sin(t * 3.4) * 0.3;
  poly(g, [-1.5, 0, -2.6, -0.8 + tail, -2.35, tail, -2.6, 0.8 + tail], '#a2603e');
  g.fillStyle = '#b9704a';
  g.beginPath();
  g.moveTo(-1.6, 0);
  g.bezierCurveTo(-0.9, -1.25, 1.2, -1.25, 1.9, -0.1);
  g.quadraticCurveTo(2.0, 0.35, 1.55, 0.45);
  g.bezierCurveTo(0.6, 1.15, -0.9, 0.9, -1.6, 0);
  g.fill();
  poly(g, [-0.7, -0.85, 0.2, -1.45, 1, -0.82], '#a2603e');
  oval(g, 0.1, 0.45, 1.2, 0.35, '#e3b189', 0.05);
  for (const [x, y] of [[-0.9, -0.2], [-0.4, -0.55], [0.1, -0.2], [0.55, -0.5], [-0.2, 0.15], [-1.2, 0.1]] as const) disc(g, x, y, 0.16, '#83482f');
  disc(g, 1.25, -0.32, 0.24, PAL.foam);
  disc(g, 1.3, -0.32, 0.13, PAL.ink);
  stroke(g, [1.95, 0.02, 1.4, 0.2, 1.2, 0.12], '#7a3f2a', 0.11);
  oval(g, 0.35, 0.25, 0.5, 0.28, '#c98560', 0.5 + Math.sin(t * 5) * 0.25);
}

export function octopus(g: Ctx, t: number, scared: boolean): void {
  const body = scared ? '#8b5a86' : '#e07560';
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    const k = i % 3;
    const w = Math.sin(t * 1.8 + i * 1.3) * 0.35;
    stroke(g, [side * 0.3, 0.3, side * (0.8 + k * 0.45), 0.9 + w, side * (1.1 + k * 0.6), 1.9 - k * 0.35, side * (1.9 + k * 0.35 + w), 1.5 - k * 0.3 + w], body, 0.34 - k * 0.04);
  }
  oval(g, 0, -0.45, 0.95, 1.15, body, -0.12);
  oval(g, -0.35, -0.95, 0.28, 0.4, 'rgba(255,220,200,.55)', 0.4);
  for (const x of [-0.36, 0.36]) {
    disc(g, x, 0.05, 0.27, PAL.foam);
    disc(g, x + 0.05, 0.08, 0.13, PAL.ink);
  }
}

export function seal(g: Ctx, t: number): void {
  const wave = Math.sin(t * 2.4) * 0.25;
  g.fillStyle = '#6d6560';
  g.beginPath();
  g.moveTo(3.1, -0.15);
  g.bezierCurveTo(2.6, -1.35, 1.2, -1.4, -0.6, -1.05);
  g.bezierCurveTo(-2.2, -0.75, -3, -0.2 + wave, -3.6, -0.1 + wave);
  g.quadraticCurveTo(-4.6, -0.8 + wave, -4.5, -0.15 + wave);
  g.quadraticCurveTo(-4.7, 0.6 + wave, -3.6, 0.2 + wave);
  g.bezierCurveTo(-2, 0.9, 0.8, 1.4, 2.2, 0.7);
  g.quadraticCurveTo(3.3, 0.55, 3.1, -0.15);
  g.fill();
  stroke(g, [-3, wave * 0.7, -0.5, 1, 2.2, 0.55], '#c9bfae', 0.5);
  poly(g, [0.6, 0.5, -0.2, 1.9 - wave, 0.5, 1.8 - wave, 1.4, 0.65], '#554e4b');
  oval(g, 2.95, 0.12, 0.55, 0.42, '#a59a8c');
  disc(g, 3.38, -0.02, 0.15, PAL.ink);
  disc(g, 2.45, -0.45, 0.24, PAL.ink);
  disc(g, 2.52, -0.52, 0.08, PAL.foam);
  for (const d of [-0.25, 0, 0.25]) stroke(g, [3.1, 0.2 + d * 0.4, 3.7, 0.2 + d, 4.0, 0.45 + d], '#f1ead8', 0.045);
  oval(g, 0.2, -0.75, 1.1, 0.2, '#8a817a', 0.08);
}

/** Drawn from its hole, stretching `out` units along +x. `warn` while it is making up its mind. */
export function moray(g: Ctx, t: number, out: number, warn: boolean): void {
  oval(g, -0.6, 0, 1.1, 1.25, 'rgba(10,40,58,.85)');
  const len = Math.max(0.3, out);
  const wob = Math.sin(t * 3) * 0.2;
  stroke(g, [-0.8, 0.1, len * 0.4, 0.55 + wob, len * 0.7, -0.45, len + 0.4, -0.05], '#7d8f3f', 1.05);
  stroke(g, [-0.8, -0.2, len * 0.4, 0.2 + wob, len * 0.7, -0.8, len + 0.4, -0.4], '#d8b84a', 0.14);
  const gape = warn ? 0.35 + Math.sin(t * 12) * 0.15 : 0.18;
  g.save();
  g.translate(len + 0.5, -0.05);
  poly(g, [-0.2, -0.6, 1.25, -gape, 0.1, -0.05], '#8fa046');
  poly(g, [-0.2, 0.6, 1.05, gape + 0.08, 0.1, 0.1], '#7d8f3f');
  poly(g, [0.1, -0.05, 1.1, -gape + 0.12, 0.95, gape, 0.1, 0.1], '#c2524a');
  for (let i = 0; i < 3; i++) poly(g, [0.45 + i * 0.22, -gape * 0.75, 0.53 + i * 0.22, -gape * 0.3, 0.61 + i * 0.22, -gape * 0.72], PAL.foam);
  disc(g, 0.25, -0.35, 0.17, '#f2d15a');
  disc(g, 0.29, -0.35, 0.08, PAL.ink);
  g.restore();
  for (let i = 0; i < 6; i++) disc(g, (len * i) / 6, Math.sin(i * 2.3) * 0.25, 0.13, '#56682c');
}

export function urchin(g: Ctx, t: number): void {
  for (let i = 0; i < 17; i++) {
    const a = Math.PI + (i / 16) * Math.PI + Math.sin(t + i) * 0.03;
    const len = 0.95 + (i % 3) * 0.2;
    stroke(g, [0, 0.2, Math.cos(a) * len, 0.2 + Math.sin(a) * len], i % 2 ? '#3a2452' : '#5a3570', 0.09);
  }
  oval(g, 0, 0.12, 0.5, 0.38, '#44295c');
  disc(g, -0.16, 0.0, 0.1, '#a67ac0');
}
