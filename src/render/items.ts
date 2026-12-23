/** Every find, painted once into a small canvas. Drawn in a 100 x 100 box, standing on y = 88. */
import { KINDS } from '../core/items';
import { canvas, disc, oval, PAL, poly, seeded, smooth, speckle, stroke, type Ctx } from './paint';

/** Half widths of a vessel, top to bottom, at the given heights; mirrored into a silhouette. */
function vase(g: Ctx, profile: readonly (readonly [number, number])[], fill: string, shade: string, light: string): void {
  const pts: number[] = [];
  for (const [y, w] of profile) pts.push(50 + w, y);
  for (let i = profile.length - 1; i >= 0; i--) pts.push(50 - profile[i]![1], profile[i]![0]);
  smooth(g, pts);
  g.fillStyle = fill;
  g.fill();
  g.save();
  g.clip();
  // Screen-print layers: a shadow flank, a lit stripe, grit.
  g.fillStyle = shade;
  g.beginPath();
  g.ellipse(82, 58, 30, 52, -0.15, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 0.75;
  oval(g, 39, 46, 5, 24, light, 0.12);
  g.globalAlpha = 1;
  speckle(g, seeded(profile.length * 7), 15, 5, 70, 85, 70, 1.6, 'rgba(70,30,20,.28)');
  speckle(g, seeded(profile.length * 11), 15, 5, 70, 85, 40, 1.4, 'rgba(255,240,210,.35)');
  g.restore();
}

const handle = (g: Ctx, side: number, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, color: string, w = 6): void =>
  stroke(g, [50 + side * x0, y0, 50 + side * cx, cy, 50 + side * x1, y1], color, w);

interface Jar { profile: [number, number][]; fill: string; shade: string; light: string; arm: [number, number, number, number, number, number]; double?: boolean; band?: string }
const JARS: Record<string, Jar> = {
  rhodian: { profile: [[8, 9], [12, 8], [26, 9], [34, 20], [46, 22], [66, 14], [82, 6], [90, 4]], fill: '#d98552', shade: '#b0603a', light: '#f0b07a', arm: [8, 14, 24, 8, 17, 36] },
  knidian: { profile: [[9, 11], [13, 8], [28, 9], [36, 17], [50, 19], [68, 14], [82, 5], [86, 8], [90, 6]], fill: '#c96a45', shade: '#9b4a32', light: '#e89a6c', arm: [8, 14, 27, 14, 14, 36] },
  koan: { profile: [[10, 8], [14, 8], [28, 10], [36, 21], [52, 23], [70, 15], [86, 7], [90, 5]], fill: '#e3a66e', shade: '#bd7c4c', light: '#f7cc98', arm: [8, 15, 23, 10, 18, 38], double: true },
  chian: { profile: [[6, 10], [10, 7], [34, 8], [42, 17], [56, 18], [74, 10], [88, 6], [92, 8]], fill: '#e8cba0', shade: '#c49c70', light: '#fbe8c6', arm: [7, 12, 26, 16, 14, 44], band: '#a8482f' },
  thasian: { profile: [[14, 12], [18, 9], [28, 10], [36, 26], [46, 28], [62, 17], [80, 7], [86, 9], [90, 6]], fill: '#b85a3c', shade: '#8a3d2c', light: '#dd8660', arm: [9, 20, 30, 16, 22, 38] },
  samian: { profile: [[14, 10], [18, 8], [24, 9], [34, 22], [52, 27], [72, 22], [84, 12], [90, 8]], fill: '#cf7c58', shade: '#a45840', light: '#eca884', arm: [8, 19, 26, 16, 20, 34], band: '#f2ddb0' },
};

const gold = (g: Ctx, x: number, y: number, r: number): void => {
  disc(g, x, y, r, '#c98d22');
  disc(g, x - r * 0.12, y - r * 0.14, r * 0.82, '#f0bd45');
  disc(g, x - r * 0.3, y - r * 0.36, r * 0.24, '#ffe9a8');
};

const PAINT: Record<string, (g: Ctx) => void> = {
  lamp(g) {
    oval(g, 46, 72, 29, 15, '#b9653f');
    oval(g, 45, 68, 27, 13, '#d9895a');
    poly(g, [66, 64, 90, 62, 92, 72, 68, 78], '#c8764a');
    disc(g, 86, 67, 4, '#5a2b1e');
    oval(g, 44, 66, 11, 6, '#9c5233');
    disc(g, 44, 65, 4, '#4a2318');
    stroke(g, [20, 68, 6, 58, 22, 54], '#c8764a', 6);
  },
  cup(g) {
    poly(g, [24, 48, 76, 48, 68, 80, 60, 84, 40, 84, 32, 80], '#2c3540');
    oval(g, 50, 48, 26, 6, '#c96a45');
    oval(g, 50, 48, 21, 3.6, '#20262e');
    stroke(g, [26, 54, 8, 48, 27, 66], '#2c3540', 5);
    stroke(g, [74, 54, 92, 48, 73, 66], '#2c3540', 5);
    stroke(g, [34, 66, 50, 70, 66, 66], '#c96a45', 4);
    poly(g, [40, 84, 60, 84, 64, 90, 36, 90], '#2c3540');
    stroke(g, [33, 55, 36, 70, 40, 76], 'rgba(255,255,255,.45)', 3);
  },
  coins(g) {
    for (const [x, y] of [[34, 80], [56, 82], [70, 74], [44, 72], [26, 70], [60, 66], [40, 60]] as const) {
      oval(g, x, y, 13, 9, '#8d9ba2');
      oval(g, x - 1, y - 2, 11.5, 7.5, '#dbe4e4');
      oval(g, x - 2, y - 3, 6, 4, '#aebcc0');
      disc(g, x - 3, y - 4, 1.8, '#f7fbfa');
    }
  },
  glass(g) {
    g.globalAlpha = 0.9;
    smooth(g, [16, 52, 84, 52, 78, 74, 62, 86, 38, 86, 22, 74]);
    g.fillStyle = '#7fd6c4';
    g.fill();
    g.globalAlpha = 1;
    oval(g, 50, 53, 33, 7, '#c9f4e6');
    oval(g, 50, 54, 27, 4.4, '#4aa89c');
    for (let x = 30; x <= 70; x += 10) stroke(g, [x, 62, x + (x - 50) * 0.1, 72, x - (x - 50) * 0.15, 82], 'rgba(255,255,255,.55)', 3);
  },
  stock(g) {
    g.save();
    g.translate(50, 62);
    g.rotate(-0.5);
    // The wooden shank has mostly gone; the lead crossbar stays.
    poly(g, [-6, -26, 6, -26, 8, 30, -8, 30], '#7a5034');
    poly(g, [-6, -26, -1, -26, -3, 30, -8, 30], '#9c6c46');
    poly(g, [-46, -2, -12, -9, 12, -9, 46, -2, 46, 4, 12, 11, -12, 11, -46, 4], '#5f7078');
    poly(g, [-46, -2, -12, -9, 12, -9, 46, -2, 12, -1, -12, -1], '#a3b4b8');
    g.fillStyle = '#3b4a52';
    g.fillRect(-10, -10, 4, 22);
    g.fillRect(6, -10, 4, 22);
    disc(g, 0, 1, 4, '#c99546');
    g.restore();
  },
  arm(g) {
    stroke(g, [18, 84, 30, 66, 46, 62, 62, 44], '#4f7f6c', 16);
    stroke(g, [18, 81, 30, 63, 46, 59, 62, 41], '#76a88c', 9);
    oval(g, 66, 38, 11, 9, '#5f907a', -0.7);
    for (const [a, b] of [[76, 22], [82, 30], [84, 40], [64, 22]] as const) stroke(g, [66, 38, (66 + a) / 2 + 2, (38 + b) / 2 - 2, a, b], '#5f907a', 5);
    speckle(g, seeded(3), 18, 30, 60, 55, 26, 2.6, 'rgba(214,160,60,.6)');
  },
  marble(g) {
    poly(g, [32, 90, 36, 74, 64, 74, 70, 90], '#cfc9ba');
    oval(g, 50, 46, 22, 27, '#eee8da');
    oval(g, 58, 50, 13, 23, '#d5cebf');
    oval(g, 46, 46, 13, 21, '#f6f1e6');
    for (let i = 0; i < 9; i++) disc(g, 30 + i * 5, 28 - Math.sin((i / 8) * Math.PI) * 10, 7.5, i % 2 ? '#e2dccd' : '#d2cbbb');
    stroke(g, [37, 42, 42, 39, 47, 42], '#8e887a', 2.4);
    stroke(g, [55, 42, 59, 39, 63, 42], '#8e887a', 2.4);
    stroke(g, [50, 42, 48, 55, 53, 56], '#a9a294', 2.4);
    stroke(g, [44, 63, 50, 65, 57, 62], '#a9786a', 2.6);
    speckle(g, seeded(5), 30, 20, 40, 65, 30, 1.8, 'rgba(90,130,110,.4)');
  },
  stone(g) {
    smooth(g, [8, 76, 24, 62, 70, 58, 92, 68, 88, 82, 54, 90, 18, 88]);
    g.fillStyle = '#b9b2a0';
    g.fill();
    smooth(g, [12, 72, 26, 62, 68, 59, 86, 67, 66, 74, 30, 76]);
    g.fillStyle = '#e4dcc6';
    g.fill();
    oval(g, 30, 68, 6, 4, '#54656b');
    stroke(g, [30, 68, 18, 40, 50, 36, 46, 52], '#c9a86a', 4);
    stroke(g, [46, 52, 56, 66, 74, 46], '#c9a86a', 4);
    speckle(g, seeded(13), 14, 60, 70, 26, 30, 2, 'rgba(90,80,60,.45)');
  },
  sponge(g) {
    for (const [x, y, r] of [[36, 72, 19], [62, 74, 17], [50, 56, 20]] as const) {
      disc(g, x, y, r, '#b9822f');
      disc(g, x - 3, y - 4, r - 4, '#e0ad4e');
    }
    speckle(g, seeded(2), 26, 44, 50, 42, 46, 3.4, 'rgba(92,52,14,.55)');
  },
  knife(g) {
    g.save();
    g.translate(50, 68);
    g.rotate(-0.55);
    poly(g, [-4, -7, 36, -5, 46, 0, 36, 5, -4, 7], '#b6c6c9');
    poly(g, [-4, -7, 36, -5, 46, 0, -4, 0], '#e6efee');
    g.fillStyle = '#7a4a2b';
    g.fillRect(-36, -7, 30, 14);
    g.fillStyle = PAL.ochre;
    g.fillRect(-9, -11, 7, 22);
    for (let x = -30; x < -10; x += 7) disc(g, x, 0, 2, '#e3b86a');
    g.restore();
  },
  helmet(g) {
    oval(g, 50, 82, 36, 10, '#8a5a24');
    g.fillStyle = '#b87c30';
    g.fillRect(22, 68, 56, 14);
    oval(g, 50, 68, 28, 8, '#d9a048');
    disc(g, 50, 44, 30, '#c98d38');
    oval(g, 42, 34, 13, 11, '#f0c46c');
    for (const [x, y, r] of [[52, 48, 14], [24, 46, 7], [76, 46, 7]] as const) {
      disc(g, x, y, r, '#7a5020');
      disc(g, x, y, r - 3.4, '#245766');
      stroke(g, [x - r + 4, y, x + r - 4, y], '#c98d38', 2);
      disc(g, x - r * 0.3, y - r * 0.3, r * 0.14 + 0.6, '#cfeee8');
    }
    for (let x = 28; x <= 72; x += 11) disc(g, x, 75, 2.6, '#f0c46c');
    disc(g, 50, 13, 5, '#8a5a24');
  },
  bell(g) {
    smooth(g, [42, 22, 58, 22, 68, 40, 70, 64, 82, 82, 18, 82, 30, 64, 32, 40]);
    g.fillStyle = '#b98a3a';
    g.fill();
    smooth(g, [42, 26, 52, 26, 46, 44, 44, 66, 32, 78, 34, 62, 36, 40]);
    g.fillStyle = '#e8bd62';
    g.fill();
    oval(g, 50, 82, 33, 7, '#8d6326');
    disc(g, 50, 88, 6, '#6b4a1c');
    stroke(g, [42, 22, 50, 6, 58, 22], '#8d6326', 6);
    stroke(g, [31, 62, 50, 67, 69, 62], '#8d6326', 3);
    speckle(g, seeded(4), 34, 34, 32, 44, 18, 3, 'rgba(70,140,110,.6)');
  },
  porthole(g) {
    disc(g, 50, 56, 34, '#8a6128');
    disc(g, 49, 54, 32, '#c99546');
    disc(g, 50, 56, 22, '#6b4a1c');
    disc(g, 50, 56, 19, '#2b7b8c');
    poly(g, [36, 50, 46, 40, 52, 42, 40, 58], '#a9e3dd');
    for (let i = 0; i < 8; i++) disc(g, 50 + Math.cos(i * 0.785) * 27.5, 56 + Math.sin(i * 0.785) * 27.5, 3, '#f0c875');
  },
  plate(g) {
    oval(g, 50, 70, 38, 20, '#b9c6c6');
    oval(g, 50, 67, 36, 18, '#fbf7ec');
    g.strokeStyle = PAL.bluePaint;
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(50, 67, 29, 13.5, 0, 0, Math.PI * 2);
    g.stroke();
    stroke(g, [38, 67, 50, 58, 62, 67], PAL.bluePaint, 3);
    stroke(g, [36, 71, 50, 76, 64, 71], PAL.bluePaint, 3);
    disc(g, 50, 66, 3, PAL.bluePaint);
  },
  watch(g) {
    stroke(g, [62, 40, 90, 46, 78, 74, 92, 86], '#c99546', 3);
    disc(g, 45, 62, 27, '#a9761f');
    disc(g, 44, 60, 25, '#e9b64e');
    disc(g, 45, 62, 19, '#fbf4e0');
    for (let i = 0; i < 12; i++) disc(g, 45 + Math.cos(i * 0.5236) * 15, 62 + Math.sin(i * 0.5236) * 15, 1.4, PAL.ink);
    stroke(g, [45, 62, 45, 50], PAL.ink, 2.6);
    stroke(g, [45, 62, 54, 66], PAL.ink, 2.6);
    disc(g, 45, 32, 6, '#c99546');
  },
  spyglass(g) {
    g.save();
    g.translate(50, 66);
    g.rotate(-0.42);
    g.fillStyle = '#7a4a2b';
    g.fillRect(-40, -10, 36, 20);
    g.fillStyle = '#e9b64e';
    g.fillRect(-4, -8, 26, 16);
    g.fillStyle = '#c99546';
    g.fillRect(22, -6, 22, 12);
    for (const x of [-40, -8, 20, 42]) { g.fillStyle = '#f7d583'; g.fillRect(x, -11, 4, 22); }
    g.fillStyle = 'rgba(255,255,255,.4)';
    g.fillRect(-38, -7, 78, 3);
    g.restore();
  },
  compass(g) {
    oval(g, 50, 70, 32, 20, '#7a4a2b');
    disc(g, 50, 58, 27, '#c99546');
    disc(g, 50, 58, 21, '#fbf4e0');
    poly(g, [50, 40, 56, 58, 50, 55], PAL.red);
    poly(g, [50, 40, 44, 58, 50, 55], '#f08b74');
    poly(g, [50, 76, 56, 58, 50, 61], PAL.ink);
    poly(g, [50, 76, 44, 58, 50, 61], '#49728a');
    disc(g, 50, 58, 3.4, '#c99546');
  },
  propeller(g) {
    g.save();
    g.translate(50, 56);
    for (let i = 0; i < 3; i++) {
      g.rotate((Math.PI * 2) / 3);
      smooth(g, [-5, -4, -9, -26, -2, -44, 8, -40, 9, -20, 5, -4]);
      g.fillStyle = '#6d7f86';
      g.fill();
      stroke(g, [0, -8, -2, -26, 0, -38], '#a9bbbf', 3);
    }
    disc(g, 0, 0, 10, '#46565f');
    disc(g, -2, -2, 5, '#c9d5d6');
    g.restore();
    speckle(g, seeded(6), 20, 20, 60, 70, 24, 3, 'rgba(216,120,60,.55)');
  },
  goggles(g) {
    stroke(g, [12, 56, 50, 34, 88, 56], '#7a4a2b', 7);
    for (const x of [34, 66]) {
      disc(g, x, 64, 17, '#8d6a3a');
      disc(g, x, 63, 14, '#d8b06a');
      disc(g, x, 64, 10, '#2b7b8c');
      stroke(g, [x - 6, 62, x - 2, 57, x + 3, 56], '#d6f4ee', 2.6);
    }
    stroke(g, [47, 62, 50, 58, 53, 62], '#8d6a3a', 4);
  },
  radio(g) {
    g.fillStyle = '#566a52';
    g.fillRect(18, 46, 64, 42);
    g.fillStyle = '#76906c';
    g.fillRect(18, 46, 64, 9);
    disc(g, 36, 70, 11, '#2c3830');
    disc(g, 36, 70, 7, '#e8ddb8');
    stroke(g, [36, 70, 40, 65], PAL.red, 2.4);
    disc(g, 62, 63, 5, '#e9b64e');
    disc(g, 62, 77, 5, '#e9b64e');
    g.fillStyle = '#2c3830';
    for (let y = 62; y < 82; y += 5) g.fillRect(70, y, 8, 2.4);
    stroke(g, [72, 46, 84, 16], '#46565f', 3);
  },
  youth(g) {
    poly(g, [28, 90, 36, 68, 64, 68, 76, 90], '#3f6e5e');
    oval(g, 50, 46, 21, 27, '#5f9a7e');
    oval(g, 43, 44, 11, 22, '#8cc3a0');
    for (let i = 0; i < 14; i++) disc(g, 30 + (i % 7) * 6.6, 24 + Math.floor(i / 7) * 7 + Math.abs((i % 7) - 3) * 2.2, 6.4, i % 2 ? '#3f6e5e' : '#4c7f6a');
    stroke(g, [36, 43, 42, 40, 47, 43], '#24483d', 2.6);
    stroke(g, [54, 43, 59, 40, 64, 43], '#24483d', 2.6);
    disc(g, 41.5, 44, 2.2, '#f4ead0');
    disc(g, 59, 44, 2.2, '#f4ead0');
    stroke(g, [50, 43, 48, 56, 53, 57], '#376657', 2.6);
    stroke(g, [43, 63, 50, 66, 57, 63], '#24483d', 3);
    speckle(g, seeded(8), 30, 25, 40, 60, 16, 3, 'rgba(240,189,69,.8)');
  },
  wreath(g) {
    for (let i = 0; i < 22; i++) {
      const a = Math.PI * 0.72 + (i / 21) * Math.PI * 1.56;
      const x = 50 + Math.cos(a) * 30;
      const y = 58 + Math.sin(a) * 28;
      oval(g, x, y, 11, 4.6, i % 2 ? '#f0bd45' : '#d39a2a', a + (i % 2 ? 2.2 : 1));
      oval(g, x - 1.5, y - 1.5, 6, 1.6, '#ffe9a8', a + (i % 2 ? 2.2 : 1));
    }
    gold(g, 38, 84, 4);
    gold(g, 62, 84, 4);
    gold(g, 50, 30, 4.6);
  },
  gear(g) {
    disc(g, 46, 56, 34, '#4f7666');
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      poly(g, [46 + Math.cos(a - 0.08) * 33, 56 + Math.sin(a - 0.08) * 33, 46 + Math.cos(a) * 39, 56 + Math.sin(a) * 39, 46 + Math.cos(a + 0.08) * 33, 56 + Math.sin(a + 0.08) * 33], '#4f7666');
    }
    disc(g, 45, 54, 27, '#79a690');
    disc(g, 46, 56, 21, '#3d6355');
    for (let i = 0; i < 4; i++) stroke(g, [46, 56, 46 + Math.cos(i * 1.5708 + 0.5) * 23, 56 + Math.sin(i * 1.5708 + 0.5) * 23], '#79a690', 6);
    disc(g, 46, 56, 7, '#e9b64e');
    disc(g, 72, 76, 14, '#8cc3a0');
    disc(g, 72, 76, 5, '#3d6355');
    speckle(g, seeded(10), 16, 26, 66, 62, 24, 2.6, 'rgba(240,189,69,.7)');
  },
  ram(g) {
    smooth(g, [12, 46, 46, 42, 70, 50, 92, 60, 88, 68, 92, 74, 66, 76, 44, 84, 14, 82]);
    g.fillStyle = '#4f7f6c';
    g.fill();
    smooth(g, [16, 50, 46, 47, 68, 54, 46, 58, 18, 58]);
    g.fillStyle = '#86bb9c';
    g.fill();
    for (const y of [61, 68, 75]) stroke(g, [54, y, 90, y - 1], '#2f584a', 4);
    disc(g, 30, 68, 8, '#2f584a');
    disc(g, 30, 68, 3.6, '#e9b64e');
    speckle(g, seeded(12), 14, 44, 70, 38, 26, 3, 'rgba(240,189,69,.7)');
  },
};

/** A find on a transparent square canvas of the given size, with a soft ink edge and a contact shadow. */
export function paintItem(kind: number, size: number, shadow = true): HTMLCanvasElement {
  const [c, g] = canvas(size, size);
  const id = KINDS[kind]!.id;
  const [art, a] = canvas(size, size);
  a.scale(size / 100, size / 100);
  const jar = JARS[id];
  if (jar) {
    for (const side of [-1, 1]) {
      const [x0, y0, cx, cy, x1, y1] = jar.arm;
      handle(a, side, x0, y0, cx, cy, x1, y1, side < 0 ? jar.fill : jar.shade);
      if (jar.double) handle(a, side, x0 + 1, y0 + 5, cx - 6, cy + 4, x1 - 4, y1, jar.shade, 4);
    }
    vase(a, jar.profile, jar.fill, jar.shade, jar.light);
    const [ty, tw] = jar.profile[0]!;
    oval(a, 50, ty, tw, 2.6, jar.shade);
    oval(a, 50, ty, tw - 3, 1.4, '#53261a');
    if (jar.band) {
      stroke(a, [33, 48, 50, 52, 67, 48], jar.band, 3.4);
      stroke(a, [34, 55, 50, 59, 66, 55], jar.band, 1.8);
    }
  } else PAINT[id]!(a);
  if (shadow) oval(g, size / 2, size * 0.9, size * 0.3, size * 0.06, 'rgba(10,50,70,.32)');
  // Offset print: a dark copy peeking out below and to the right.
  const [ink, k] = canvas(size, size);
  k.drawImage(art, 0, 0);
  k.globalCompositeOperation = 'source-in';
  k.fillStyle = 'rgba(18,48,66,.55)';
  k.fillRect(0, 0, size, size);
  const o = size * 0.022;
  g.drawImage(ink, o, o);
  g.drawImage(art, 0, 0);
  return c;
}
