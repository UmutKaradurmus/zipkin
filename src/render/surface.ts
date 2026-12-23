/** Above the water: the sky of the hour, the island village, the boat and its cat. */
import { next, range } from '../core/rng';
import { canvas, disc, mix, oval, PAL, poly, seeded, smooth, speckle, stroke, type Ctx } from './paint';

/** The five dives of a day: morning to sunset. */
export const HOURS = [
  { top: '#8fd0d8', low: '#ffeacb', sun: '#fff3c4', sunX: 0.16, sunY: 0.46, far: '#9fc3c8', wash: '#ffd9a8', washA: 0.08 },
  { top: '#6fc4dd', low: '#e8f8e6', sun: '#fffbe0', sunX: 0.34, sunY: 0.2, far: '#8dbcc6', wash: '#ffffff', washA: 0 },
  { top: '#4fb4da', low: '#d5f4ee', sun: '#ffffff', sunX: 0.56, sunY: 0.13, far: '#84b4c4', wash: '#ffffff', washA: 0 },
  { top: '#79b6c9', low: '#ffe2a6', sun: '#ffe9a0', sunX: 0.74, sunY: 0.3, far: '#a5b4b4', wash: '#ffb454', washA: 0.12 },
  { top: '#7d86b8', low: '#ffb488', sun: '#ffd27a', sunX: 0.84, sunY: 0.58, far: '#a58aa6', wash: '#ff7a54', washA: 0.2 },
] as const;

function house(g: Ctx, x: number, base: number, w: number, h: number, u: number, seed: number): void {
  const rng = seeded(seed);
  g.fillStyle = 'rgba(30,60,80,.22)';
  g.fillRect(x + u * 0.35, base - h + u * 0.35, w, h);
  g.fillStyle = '#fbf4e4';
  g.fillRect(x, base - h, w, h);
  g.fillStyle = '#d8d3c8';
  g.fillRect(x + w * 0.68, base - h, w * 0.32, h);
  if (next(rng) < 0.3) {
    // A low tiled roof now and then.
    poly(g, [x - u * 0.2, base - h, x + w / 2, base - h - u * 0.9, x + w + u * 0.2, base - h], '#cf7450');
  } else {
    g.fillStyle = '#fffaf0';
    g.fillRect(x - u * 0.12, base - h - u * 0.22, w + u * 0.24, u * 0.28);
  }
  const blue = next(rng) < 0.8 ? PAL.bluePaint : '#3f9a8c';
  const cols = Math.max(1, Math.floor(w / (u * 1.3)));
  for (let i = 0; i < cols; i++) {
    const wx = x + ((i + 0.5) * w) / cols - u * 0.28;
    const wy = base - h + u * 0.6;
    g.fillStyle = blue;
    g.fillRect(wx, wy, u * 0.56, u * 0.7);
    g.fillStyle = mix(blue, '#0e3550', 0.5);
    g.fillRect(wx + u * 0.26, wy, u * 0.05, u * 0.7);
  }
  const dx = x + w * range(rng, 0.15, 0.6);
  g.fillStyle = blue;
  g.beginPath();
  g.moveTo(dx, base);
  g.lineTo(dx, base - u * 0.9);
  g.arc(dx + u * 0.34, base - u * 0.9, u * 0.34, Math.PI, 0);
  g.lineTo(dx + u * 0.68, base);
  g.fill();
}

function bougainvillea(g: Ctx, x: number, y: number, r: number, seed: number): void {
  const rng = seeded(seed);
  for (let i = 0; i < 70; i++) {
    const a = next(rng) * Math.PI * 2;
    const d = Math.sqrt(next(rng)) * r;
    disc(g, x + Math.cos(a) * d * 1.3, y + Math.sin(a) * d * 0.75, r * range(rng, 0.1, 0.24), ['#d9468c', '#c23a7a', '#ea6aa4', '#6f8a3a'][Math.floor(next(rng) * 4)]!);
  }
}

function cypress(g: Ctx, x: number, base: number, h: number): void {
  smooth(g, [x - h * 0.13, base, x - h * 0.15, base - h * 0.45, x, base - h, x + h * 0.14, base - h * 0.45, x + h * 0.12, base]);
  g.fillStyle = '#3f6650';
  g.fill();
  stroke(g, [x - h * 0.04, base - h * 0.1, x - h * 0.07, base - h * 0.5, x, base - h * 0.85], '#59835f', h * 0.05);
}

/**
 * Sky and coast as one picture, `w` x `h` pixels with the sea line at the bottom edge. `u` is the size of a world unit.
 */
export function paintCoast(w: number, h: number, u: number, hour: number): HTMLCanvasElement {
  const [c, g] = canvas(w, h);
  const day = HOURS[hour]!;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, day.top);
  sky.addColorStop(1, day.low);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const rng = seeded(41);

  const sx = w * day.sunX;
  const sy = h * day.sunY;
  for (let i = 3; i > 0; i--) {
    g.globalAlpha = 0.16;
    disc(g, sx, sy, u * (1.5 + i * 0.9), day.sun);
  }
  g.globalAlpha = 1;
  disc(g, sx, sy, u * 1.5, day.sun);

  // Brushed clouds.
  for (let i = 0; i < 7; i++) {
    const x = next(rng) * w;
    const y = next(rng) * h * 0.5;
    const s = u * range(rng, 1.5, 3.4);
    g.globalAlpha = 0.55;
    oval(g, x, y, s * 1.7, s * 0.22, PAL.foam);
    oval(g, x - s * 0.3, y - s * 0.18, s * 0.8, s * 0.34, PAL.foam);
    oval(g, x + s * 0.55, y - s * 0.1, s * 0.6, s * 0.24, PAL.foam);
  }
  g.globalAlpha = 1;

  // Far islands in the haze.
  const range_ = (base: number, amp: number, color: string, seed: number): void => {
    const r = seeded(seed);
    const pts = [-u * 4, h + u];
    for (let x = -u * 4; x <= w + u * 4; x += u * 4.5) pts.push(x, h - base - next(r) * amp);
    pts.push(w + u * 4, h + u);
    smooth(g, pts);
    g.fillStyle = color;
    g.fill();
  };
  range_(u * 1.4, u * 3.6, mix(day.far, day.low, 0.35), 3);
  range_(u * 0.2, u * 2.2, day.far, 8);

  const coast = Math.max(w * 0.46, u * 17);
  // The hill the village climbs, on the left.
  const hill = (color: string, lift: number, dy: number): void => {
    smooth(g, [-u * 3, h + u, -u * 3, h - lift, u * 3, h - lift - u * 1.4, coast * 0.45, h - lift * 0.86 + dy, coast * 0.78, h - lift * 0.38 + dy, coast * 1.08, h - u * 0.2, coast * 1.1, h + u]);
    g.fillStyle = color;
    g.fill();
  };
  const lift = Math.min(h * 0.45, u * 5.6);
  hill('#b9a56a', lift, 0);
  g.save();
  g.clip();
  speckle(g, rng, 0, h - lift - u * 3, coast * 1.2, lift + u * 3, 380, u * 0.14, 'rgba(90,110,55,.6)');
  for (let i = 0; i < 40; i++) oval(g, next(rng) * coast, h - next(rng) * lift, u * range(rng, 0.3, 0.8), u * 0.32, mix('#7d9450', '#b9a56a', next(rng)));
  g.restore();

  // Terraces of white houses, back row first.
  const rows: [number, number, number][] = [[lift * 0.84, 0.04, 0.42], [lift * 0.52, 0.1, 0.62], [lift * 0.2, 0.0, 0.8]];
  rows.forEach(([base, from, to], row) => {
    let x = coast * from;
    let i = 0;
    while (x < coast * to) {
      const hw = u * range(rng, 1.7, 3);
      const hh = u * range(rng, 1.5, 2.5);
      house(g, x, h - base + next(rng) * u * 0.5, hw, hh, u, row * 20 + i);
      x += hw + u * range(rng, -0.25, 0.7);
      i++;
    }
    if (row === 1) cypress(g, x + u * 0.4, h - base + u * 0.6, u * 3.6);
  });
  // Chapel with its blue dome on the crest.
  const cx = coast * 0.5;
  const cb = h - lift * 0.82;
  g.fillStyle = '#fbf4e4';
  g.fillRect(cx, cb - u * 1.8, u * 3, u * 2.1);
  g.fillStyle = PAL.bluePaint;
  g.beginPath();
  g.arc(cx + u * 1.5, cb - u * 1.75, u * 1.25, Math.PI, 0);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.4)';
  g.beginPath();
  g.arc(cx + u * 1.2, cb - u * 2.2, u * 0.4, 0, Math.PI * 2);
  g.fill();
  stroke(g, [cx + u * 1.5, cb - u * 3, cx + u * 1.5, cb - u * 3.8], PAL.ink, u * 0.12);
  stroke(g, [cx + u * 1.2, cb - u * 3.5, cx + u * 1.8, cb - u * 3.5], PAL.ink, u * 0.12);
  g.fillStyle = PAL.bluePaint;
  g.fillRect(cx + u * 1.15, cb - u * 0.6, u * 0.7, u * 0.9);
  bougainvillea(g, coast * 0.18, h - lift * 0.52 - u * 1.6, u * 1.2, 5);
  bougainvillea(g, coast * 0.52, h - lift * 0.2 - u * 1.8, u * 0.95, 9);
  cypress(g, coast * 0.06, h - lift * 0.66, u * 3);
  cypress(g, coast * 0.71, h - u * 0.9, u * 2.6);

  // Shore rocks and a plank jetty.
  for (let x = -u; x < coast; x += u * 1.7) oval(g, x, h - u * 0.2, u * range(rng, 0.8, 1.6), u * range(rng, 0.45, 0.85), mix('#b98d76', '#8a7a82', next(rng)));
  g.fillStyle = '#8a5f3c';
  g.fillRect(coast * 0.74, h - u * 0.75, u * 5, u * 0.3);
  for (let i = 0; i < 4; i++) g.fillRect(coast * 0.74 + i * u * 1.5, h - u * 0.6, u * 0.22, u * 0.8);

  // A headland with a windmill on the right, when there is room.
  if (w > u * 30) {
    smooth(g, [w - u * 12, h + u, w - u * 9, h - u * 0.9, w - u * 4, h - u * 3, w + u * 3, h - u * 3.6, w + u * 3, h + u]);
    g.fillStyle = '#a8955f';
    g.fill();
    const mx = w - u * 3.6;
    const my = h - u * 2.9;
    poly(g, [mx - u, my, mx - u * 0.75, my - u * 2.6, mx + u * 0.75, my - u * 2.6, mx + u, my], '#fbf4e4');
    poly(g, [mx - u * 0.95, my - u * 2.55, mx, my - u * 3.5, mx + u * 0.95, my - u * 2.55], '#a96a45');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const ex = mx + Math.cos(a) * u * 2.1;
      const ey = my - u * 2.5 + Math.sin(a) * u * 2.1;
      stroke(g, [mx, my - u * 2.5, ex, ey], '#7a5a40', u * 0.1);
      poly(g, [mx + Math.cos(a) * u * 0.7, my - u * 2.5 + Math.sin(a) * u * 0.7, ex, ey, mx + Math.cos(a + 0.4) * u * 1.6, my - u * 2.5 + Math.sin(a + 0.4) * u * 1.6], 'rgba(255,250,240,.9)');
    }
    cypress(g, w - u * 7, h - u * 1.6, u * 2.8);
  }

  if (day.washA > 0) {
    g.fillStyle = mix(day.wash, day.wash, 0, day.washA);
    g.fillRect(0, 0, w, h);
  }
  speckle(g, rng, 0, 0, w, h, Math.floor((w * h) / 160), Math.max(1, u * 0.07), 'rgba(255,250,235,.28)');
  speckle(g, rng, 0, 0, w, h, Math.floor((w * h) / 220), Math.max(1, u * 0.07), 'rgba(20,60,90,.12)');
  return c;
}

/** The boat, in world units with the water line at y = 0. */
export function paintBoat(scale: number): { image: HTMLCanvasElement; w: number; h: number; ox: number; oy: number } {
  const w = 17;
  const h = 10;
  const ox = 8.5;
  const oy = 7.6;
  const [c, g] = canvas(w * scale, h * scale);
  g.scale(scale, scale);
  g.translate(ox, oy);
  // Mast, furled sail and a little pennant.
  stroke(g, [-0.6, -0.6, -0.6, -7], '#8a5f3c', 0.28);
  stroke(g, [-0.6, -6.6, 3.6, -1.9], 'rgba(60,50,40,.55)', 0.07);
  stroke(g, [-0.6, -6.6, -6.4, -1.9], 'rgba(60,50,40,.55)', 0.07);
  smooth(g, [-0.5, -5.8, 0.2, -5.4, 0.3, -2.6, -0.4, -2.2, -0.7, -3.8]);
  g.fillStyle = '#f4ead0';
  g.fill();
  for (const y of [-4.8, -3.6]) stroke(g, [-0.9, y, 0.4, y + 0.15], '#b98d55', 0.12);
  poly(g, [-0.55, -7, 1.6, -6.5, -0.55, -6], PAL.red);

  const hull = [-6.6, -2.1, -4.6, -1.35, 0, -1.15, 4.4, -1.5, 7, -2.6, 6, -0.2, 4, 1.25, -3.6, 1.3, -5.8, 0.1];
  poly(g, hull, '#f2bd3e');
  g.save();
  g.clip();
  g.fillStyle = PAL.bluePaint;
  g.fillRect(-7, -0.15, 15, 2);
  g.fillStyle = PAL.foam;
  g.fillRect(-7, -0.4, 15, 0.27);
  g.fillStyle = 'rgba(20,50,80,.22)';
  g.fillRect(-7, 0.65, 15, 1);
  speckle(g, seeded(5), -7, -3, 15, 5, 130, 0.09, 'rgba(255,250,230,.5)');
  g.restore();
  stroke(g, [-6.7, -2.15, -4.6, -1.38, 0, -1.18, 4.4, -1.53, 7.05, -2.65], PAL.coral, 0.34);
  // Eye on the bow, to see the way.
  disc(g, 4.9, -0.75, 0.42, PAL.foam);
  disc(g, 4.98, -0.75, 0.2, PAL.ink);
  // Basket and a coil of rope on deck.
  oval(g, -3.6, -1.5, 0.9, 0.55, '#b98d55');
  stroke(g, [-4.3, -1.6, -3.6, -2.5, -2.9, -1.6], '#8a5f3c', 0.16);
  oval(g, 1.4, -1.35, 0.8, 0.22, '#d9c08a');
  // The cat, sitting on the bow (the tail is drawn live).
  const cat = '#d9863c';
  smooth(g, [4.1, -1.45, 4.2, -2.5, 4.8, -2.9, 5.35, -2.3, 5.4, -1.55]);
  g.fillStyle = cat;
  g.fill();
  disc(g, 5.1, -3.05, 0.55, cat);
  poly(g, [4.62, -3.3, 4.66, -3.95, 5.02, -3.52], cat);
  poly(g, [5.18, -3.52, 5.55, -3.95, 5.58, -3.3], cat);
  oval(g, 5.25, -2.9, 0.3, 0.2, '#fbe9cc');
  oval(g, 5.0, -2.05, 0.28, 0.5, '#fbe9cc');
  disc(g, 4.98, -3.14, 0.07, PAL.ink);
  disc(g, 5.38, -3.14, 0.07, PAL.ink);
  for (const d of [-0.14, 0, 0.14]) stroke(g, [4.4, -2.35 + d, 4.75, -2.25 + d], '#a85d24', 0.07);
  return { image: c, w, h, ox, oy };
}
