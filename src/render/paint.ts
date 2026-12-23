/** Small tools for the gouache look: colours, hand-cut outlines, grain. */
import { createRng, next, type Rng } from '../core/rng';

export const PAL = {
  foam: '#fffaf0', surface: '#bff0e6', turquoise: '#37bdb5', mid: '#1b8fa0', deep: '#155a7a', abyss: '#12496a',
  sand: '#f2ddb0', coral: '#ef7a5a', ochre: '#d8a03c', white: '#fffaf0', ink: '#163c50', terracotta: '#c4673f', olive: '#6f8a3a',
  bluePaint: '#2f7fae', skin: '#d99a6c', red: '#d94f3d',
};

export type Ctx = CanvasRenderingContext2D;

export function canvas(width: number, height: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(width));
  c.height = Math.max(1, Math.ceil(height));
  return [c, c.getContext('2d')!];
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export function mix(a: string, b: string, t: number, alpha = 1): string {
  const x = rgb(a);
  const y = rgb(b);
  const u = Math.max(0, Math.min(1, t));
  const c = x.map((v, i) => Math.round(v + (y[i]! - v) * u));
  return alpha >= 1 ? `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

/** Colour along a list of stops given as [position, colour]. */
export function ramp(stops: readonly (readonly [number, string])[], at: number): string {
  let i = 0;
  while (i < stops.length - 2 && at > stops[i + 1]![0]) i++;
  const [p0, c0] = stops[i]!;
  const [p1, c1] = stops[i + 1]!;
  return mix(c0, c1, (at - p0) / (p1 - p0));
}

/** Repeatable noise in -1..1 for a point of the world. */
export function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const h = (a: number, b: number): number => {
    let n = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1);
    n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
    return ((n ^ (n >>> 13)) >>> 0) / 2147483648 - 1;
  };
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * sx;
  const bottom = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * sx;
  return top + (bottom - top) * sy;
}

/** A smooth closed path through the points (x, y pairs). */
export function smooth(g: Ctx, p: readonly number[]): void {
  const n = p.length;
  g.beginPath();
  g.moveTo((p[n - 2]! + p[0]!) / 2, (p[n - 1]! + p[1]!) / 2);
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    g.quadraticCurveTo(p[i]!, p[i + 1]!, (p[i]! + p[j]!) / 2, (p[i + 1]! + p[j + 1]!) / 2);
  }
  g.closePath();
}

/** A closed path with slightly eased corners: cut with a knife rather than drawn with a compass. */
export function cut(g: Ctx, p: readonly number[], soft = 0.22): void {
  const n = p.length;
  g.beginPath();
  for (let i = 0; i < n; i += 2) {
    const x = p[i]!;
    const y = p[i + 1]!;
    const px = p[(i - 2 + n) % n]!;
    const py = p[(i - 1 + n) % n]!;
    const qx = p[(i + 2) % n]!;
    const qy = p[(i + 3) % n]!;
    if (i === 0) g.moveTo(x + (px - x) * soft, y + (py - y) * soft);
    else g.lineTo(x + (px - x) * soft, y + (py - y) * soft);
    g.quadraticCurveTo(x, y, x + (qx - x) * soft, y + (qy - y) * soft);
  }
  g.closePath();
}

/** Outline of a thick segment with a brush-cut wobble. */
export function capsulePoints(x1: number, y1: number, x2: number, y2: number, r: number, wobble: number): number[] {
  const out: number[] = [];
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = len > 1 ? (x2 - x1) / len : 1;
  const uy = len > 1 ? (y2 - y1) / len : 0;
  const base = Math.atan2(uy, ux);
  const push = (x: number, y: number, nx: number, ny: number): void => {
    const n = noise(x * 0.55, y * 0.55) * wobble + noise(x * 1.7, y * 1.7) * wobble * 0.55;
    out.push(x + nx * (r + n), y + ny * (r + n));
  };
  const steps = Math.max(2, Math.ceil(len / 2.1));
  // Top side (to the left of travel), end cap, bottom side, start cap.
  for (let i = 0; i <= steps; i++) push(x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps, uy, -ux);
  for (let i = 1; i < 6; i++) { const a = base - Math.PI / 2 + (Math.PI * i) / 6; push(x2, y2, Math.cos(a), Math.sin(a)); }
  for (let i = steps; i >= 0; i--) push(x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps, -uy, ux);
  for (let i = 1; i < 6; i++) { const a = base + Math.PI / 2 + (Math.PI * i) / 6; push(x1, y1, Math.cos(a), Math.sin(a)); }
  return out;
}

export function disc(g: Ctx, x: number, y: number, r: number, fill: string): void {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

export function oval(g: Ctx, x: number, y: number, rx: number, ry: number, fill: string, turn = 0): void {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  g.fill();
}

export function poly(g: Ctx, p: readonly number[], fill: string): void {
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
  g.closePath();
  g.fill();
}

export function stroke(g: Ctx, p: readonly number[], color: string, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(p[0]!, p[1]!);
  if (p.length === 6) g.quadraticCurveTo(p[2]!, p[3]!, p[4]!, p[5]!);
  else if (p.length === 8) g.bezierCurveTo(p[2]!, p[3]!, p[4]!, p[5]!, p[6]!, p[7]!);
  else for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
  g.stroke();
}

/** Speckles inside the current clip: the tooth of the paper and the paint. */
export function speckle(g: Ctx, rng: Rng, x: number, y: number, w: number, h: number, count: number, size: number, color: string): void {
  g.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const s = size * (0.5 + next(rng));
    g.fillRect(x + next(rng) * w, y + next(rng) * h, s, s * (0.6 + next(rng)));
  }
}

export const seeded = (n: number): Rng => createRng(Math.imul(n | 0, 0x9e3779b1) ^ 0x1234);
