/** Camera, layers and everything that moves. Reads the run, never changes it. */
import { KINDS } from '../core/items';
import { capacity, load, LOW_BREATH, reach, type Event, type Run } from '../core/sim';
import { BOAT_X, clearLine, HEIGHT, WIDTH, type World } from '../core/world';
import type { Quality } from '../contracts';
import * as animals from './animals';
import { drawDiver } from './diver';
import { paintItem } from './items';
import { canvas, disc, mix, oval, PAL, poly, seeded, smooth, stroke, type Ctx } from './paint';
import { next, range } from '../core/rng';
import { HOURS, paintBoat, paintCoast } from './surface';
import { paintTile, TILE } from './terrain';

export interface View {
  /** The quiet scene behind the menu and the panels, or a dive. */
  scene: 'menu' | 'dive';
  paused: boolean;
  /** Thumb stick in CSS pixels, while a finger steers. */
  stick: { x: number; y: number; dx: number; dy: number } | null;
  /** How far the diver is to be drawn behind her simulated place, for screens faster than the simulation. */
  lag: { x: number; y: number };
}

const WATER: readonly (readonly [number, string])[] = [[0, '#8fe3d6'], [30, '#55c9c2'], [90, '#2ba7ae'], [200, '#1b8199'], [380, '#176589'], [600, '#155378']];

interface Bubble { x: number; y: number; r: number; life: number }
interface Floater { text: string; x: number; y: number; life: number; color: string }
interface Ring { x: number; y: number; life: number; color: string }
interface Fish { x: number; y: number; vx: number; vy: number; ox: number; oy: number; phase: number }
interface School { x: number; y: number; tone: number; fish: Fish[] }
interface Clump { x: number; y: number; h: number; phase: number; sprite: number }

export function createRenderer(target: HTMLCanvasElement) {
  const main = target.getContext('2d', { alpha: false });
  if (!main) throw new Error('canvas-unavailable');
  const g: Ctx = main;

  let cssW = 1;
  let cssH = 1;
  let dpr = 1;
  /** Device pixels per world unit. */
  let s = 10;
  let viewW = 30;
  let viewH = 60;
  let camX = 0;
  let camY = -20;
  let snap = true;
  let time = 0;
  let quality: Quality = 2;
  let calm = false;
  let world: World | null = null;
  let phase = 0;
  let heading = Math.PI / 2;
  let roll = 1;
  let flash = 0;
  let bubbleWait = 0;

  const tiles = new Map<string, HTMLCanvasElement>();
  const items: (HTMLCanvasElement | undefined)[] = [];
  const bubbles: Bubble[] = Array.from({ length: 70 }, () => ({ x: 0, y: 0, r: 0, life: 0 }));
  const floaters: Floater[] = Array.from({ length: 8 }, () => ({ text: '', x: 0, y: 0, life: 0, color: '' }));
  const rings: Ring[] = Array.from({ length: 8 }, () => ({ x: 0, y: 0, life: 0, color: '' }));
  let schools: School[] = [];
  let clumps: Clump[] = [];
  let farSeed: { x: number; y: number; k: number; size: number }[] = [];
  let coast: { hour: number; image: HTMLCanvasElement } | null = null;
  let boat: ReturnType<typeof paintBoat> | null = null;
  let water: HTMLCanvasElement | null = null;
  let farSprites: HTMLCanvasElement[] = [];
  let midSprites: HTMLCanvasElement[] = [];
  let midSeed: { x: number; y: number; k: number; size: number; flip: number }[] = [];
  let clumpSprites: HTMLCanvasElement[] = [];
  let shaft: HTMLCanvasElement | null = null;
  let caustic: HTMLCanvasElement | null = null;
  let causticLayer: [HTMLCanvasElement, Ctx] | null = null;
  let causticPattern: CanvasPattern | null = null;
  let deepVignette: HTMLCanvasElement | null = null;
  let breathVignette: HTMLCanvasElement | null = null;

  const itemSprite = (kind: number): HTMLCanvasElement => (items[kind] ??= paintItem(kind, Math.min(192, Math.ceil(3.6 * s))));

  function vignette(color: string, inner: number): HTMLCanvasElement {
    const [c, k] = canvas(256, 256);
    const grad = k.createRadialGradient(128, 128, 128 * inner, 128, 128, 128);
    grad.addColorStop(0, mix(color, color, 0, 0));
    grad.addColorStop(1, mix(color, color, 0, 0.94));
    k.fillStyle = grad;
    k.fillRect(0, 0, 256, 256);
    return c;
  }

  function paintStatic(): void {
    const [w, k] = canvas(4, 1200);
    const grad = k.createLinearGradient(0, 0, 0, 1200);
    for (const [y, c] of WATER) grad.addColorStop(y / HEIGHT, c);
    k.fillStyle = grad;
    k.fillRect(0, 0, 4, 1200);
    water = w;

    // Hazy reefs far behind.
    farSprites = [0, 1, 2, 3].map((n) => {
      const [c, f] = canvas(360, 360);
      const rng = seeded(200 + n);
      const pts = [0, 360];
      for (let x = 0; x <= 360; x += 36) pts.push(x, 340 - Math.sin((x / 360) * Math.PI) * range(rng, 90, 260) * (n === 2 ? 0.5 : 1));
      pts.push(360, 360);
      smooth(f, pts);
      f.fillStyle = '#0f5b7c';
      f.fill();
      for (let i = 0; i < 16; i++) {
        const x = range(rng, 60, 300);
        const y = 340 - Math.sin((x / 360) * Math.PI) * range(rng, 40, 120);
        stroke(f, [x, y + 40, x + range(rng, -20, 20), y - 20, x + range(rng, -30, 30), y - range(rng, 30, 80)], '#0f5b7c', range(rng, 3, 9));
      }
      f.globalCompositeOperation = 'destination-out';
      const fade = f.createLinearGradient(0, 220, 0, 360);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(1, 'rgba(0,0,0,1)');
      f.fillStyle = fade;
      f.fillRect(0, 220, 360, 140);
      return c;
    });

    // Nearer reefs, still softened by the water, with fans and weed on them.
    midSprites = [0, 1, 2, 3].map((n) => {
      const [c, f] = canvas(384, 384);
      const rng = seeded(300 + n);
      const top = 170 + n * 18;
      const pts = [-20, 384, -20, top + 40];
      for (let x = 20; x <= 340; x += 40) pts.push(x, top + range(rng, -34, 30) + (x > 240 ? (x - 240) * 1.1 : 0));
      pts.push(370, 330, 340, 384);
      for (let i = 0; i < 9; i++) {
        const x = range(rng, 10, 280);
        const color = ['#2c8c8e', '#b8737a', '#c28f5c', '#47897a', '#8a6f93'][Math.floor(next(rng) * 5)]!;
        for (let k = 0; k < 7; k++) {
          const lean = range(rng, -40, 40);
          stroke(f, [x, top + 40, x + lean * 0.2, top - 10, x + lean, top - range(rng, 10, 90)], color, range(rng, 4, 9));
        }
      }
      smooth(f, pts);
      f.fillStyle = '#23788a';
      f.fill();
      f.save();
      f.clip();
      f.translate(0, 9);
      smooth(f, pts);
      f.fillStyle = '#1d6880';
      f.fill();
      for (let i = 0; i < 40; i++) oval(f, range(rng, 0, 340), range(rng, top, 370), range(rng, 5, 20), range(rng, 3, 9), i % 2 ? 'rgba(120,190,180,.22)' : 'rgba(10,60,90,.2)');
      f.restore();
      f.globalCompositeOperation = 'destination-out';
      const fade = f.createLinearGradient(0, 270, 0, 380);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(1, 'rgba(0,0,0,1)');
      f.fillStyle = fade;
      f.fillRect(0, 270, 384, 114);
      return c;
    });

    const [sh, b] = canvas(128, 512);
    for (let i = 0; i < 16; i++) {
      const fade = b.createLinearGradient(0, 0, 0, 512);
      fade.addColorStop(0, 'rgba(235,255,245,.09)');
      fade.addColorStop(1, 'rgba(235,255,245,0)');
      b.fillStyle = fade;
      b.beginPath();
      b.moveTo(52 + i, 0);
      b.lineTo(76 - i, 0);
      b.lineTo(128 - i * 3.4, 512);
      b.lineTo(i * 3.4, 512);
      b.fill();
    }
    shaft = sh;

    // A net of light: the borders between scattered cells, tileable.
    const size = 192;
    const [cc, ck] = canvas(size, size);
    const image = ck.createImageData(size, size);
    const rng = seeded(5);
    const points: number[] = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) points.push((i + next(rng) * 0.9) * (size / 4), (j + next(rng) * 0.9) * (size / 4));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Bend the lines so they look like water, not glass.
        const wx = x + Math.sin((y / size) * Math.PI * 4) * 6;
        const wy = y + Math.sin((x / size) * Math.PI * 6) * 5;
        let a = 1e9;
        let b2 = 1e9;
        for (let p = 0; p < points.length; p += 2) {
          let dx = Math.abs(wx - points[p]!) % size;
          let dy = Math.abs(wy - points[p + 1]!) % size;
          if (dx > size / 2) dx = size - dx;
          if (dy > size / 2) dy = size - dy;
          const d = dx * dx + dy * dy;
          if (d < a) { b2 = a; a = d; } else if (d < b2) b2 = d;
        }
        const edge = Math.max(0, 1 - (Math.sqrt(b2) - Math.sqrt(a)) / 9);
        const at = (y * size + x) * 4;
        image.data[at] = 230;
        image.data[at + 1] = 255;
        image.data[at + 2] = 235;
        image.data[at + 3] = Math.round(edge * edge * 255);
      }
    }
    ck.putImageData(image, 0, 0);
    caustic = cc;
    deepVignette = vignette('#0f466a', 0.24);
    breathVignette = vignette('#0b3560', 0.3);
  }

  function paintScaled(): void {
    tiles.clear();
    items.length = 0;
    coast = null;
    boat = paintBoat(s);
    // Sea grass: three clumps of ribbon leaves.
    clumpSprites = [0, 1, 2].map((n) => {
      const [c, k] = canvas(4 * s, 5 * s);
      k.scale(s, s);
      const rng = seeded(60 + n);
      for (let i = 0; i < 14; i++) {
        const x = 2 + range(rng, -0.8, 0.8);
        const lean = range(rng, -1.5, 1.5);
        const h = range(rng, 2, 4.6);
        stroke(k, [x, 5, x + lean * 0.1, 5 - h * 0.6, x + lean, 5 - h], ['#4f8a4a', '#6fa352', '#3b7652', '#8ab45c'][i % 4]!, range(rng, 0.16, 0.3));
      }
      return c;
    });
    if (causticLayer) causticLayer = null;
  }

  function resize(w: number, h: number, ratio: number): void {
    cssW = Math.max(1, w);
    cssH = Math.max(1, h);
    const cap = Math.min(quality === 0 ? 1.25 : 2, ratio || 1);
    dpr = Math.min(cap, Math.sqrt(3_200_000 / (cssW * cssH)));
    target.width = Math.round(cssW * dpr);
    target.height = Math.round(cssH * dpr);
    const portrait = cssH >= cssW;
    const perUnit = Math.max(target.width / WIDTH, portrait ? target.width / 26 : Math.min(target.width / 34, target.height / 36));
    if (Math.abs(perUnit - s) > 0.01 || !boat) {
      s = perUnit;
      paintScaled();
    }
    viewW = target.width / s;
    viewH = target.height / s;
    coast = null;
    snap = true;
  }

  function setRun(run: Run): void {
    world = run.world;
    tiles.clear();
    snap = true;
    heading = Math.PI / 2;
    for (const b of bubbles) b.life = 0;
    for (const f of floaters) f.life = 0;
    for (const r of rings) r.life = 0;
    const rng = seeded(run.seed ^ 0x77);
    farSeed = [];
    for (let y = 30; y < HEIGHT * 0.5 + 60; y += range(rng, 9, 16)) {
      farSeed.push({ x: next(rng) < 0.5 ? range(rng, -6, 20) : range(rng, 36, 62), y, k: Math.floor(next(rng) * 4), size: range(rng, 18, 34) });
    }
    midSeed = [];
    for (let y = 30, i = 0; y < HEIGHT * 0.75 + 40; y += range(rng, 11, 17), i++) {
      const flip = i % 2 ? -1 : 1;
      midSeed.push({ x: flip > 0 ? range(rng, 4, 14) : range(rng, WIDTH - 14, WIDTH - 4), y, k: Math.floor(next(rng) * 4), size: range(rng, 20, 30), flip });
    }
    schools = [];
    for (let i = 0; i < 13; i++) {
      const y = i < 2 ? 14 + i * 12 : 30 + i * 41 + range(rng, -12, 12);
      const x = range(rng, 18, 54);
      const tone = i < 2 ? i : Math.floor(next(rng) * 4);
      schools.push({
        x, y, tone,
        fish: Array.from({ length: tone === 3 ? 9 : 13 }, () => ({ x, y, vx: 0, vy: 0, ox: range(rng, -4, 4), oy: range(rng, -2.4, 2.4), phase: range(rng, 0, 6) })),
      });
    }
    clumps = [];
    for (const rock of run.world.rocks) {
      if (rock.style === 'wreck') continue;
      const len = Math.abs(rock.x2 - rock.x1);
      const y = (rock.y1 + rock.y2) / 2;
      const count = rock.style === 'floor' ? 3 : y < 110 ? Math.ceil(len / 3.5) : y < 280 ? Math.ceil(len / 9) : 0;
      for (let i = 0; i < count; i++) {
        const t = range(rng, 0.08, 0.95);
        clumps.push({ x: rock.x1 + (rock.x2 - rock.x1) * t, y: rock.y1 + (rock.y2 - rock.y1) * t - rock.r + 0.5, h: range(rng, 0.65, 1.15), phase: range(rng, 0, 6), sprite: Math.floor(next(rng) * 3) });
      }
    }
  }

  const sx = (x: number): number => (x - camX) * s;
  const sy = (y: number): number => (y - camY) * s;
  const seen = (y: number, m: number): boolean => y > camY - m && y < camY + viewH + m;

  function bubble(x: number, y: number, r: number): void {
    const b = bubbles.find((q) => q.life <= 0);
    if (b) { b.x = x; b.y = y; b.r = r; b.life = 4; }
  }
  function floater(text: string, x: number, y: number, color: string = PAL.foam): void {
    const f = floaters.find((q) => q.life <= 0) ?? floaters[0]!;
    f.text = text; f.x = x; f.y = y; f.life = 1.5; f.color = color;
  }
  function ring(x: number, y: number, color: string): void {
    const r = rings.find((q) => q.life <= 0) ?? rings[0]!;
    r.x = x; r.y = y; r.life = 0.6; r.color = color;
  }

  function consume(run: Run, events: readonly Event[]): void {
    const d = run.diver;
    for (const e of events) {
      if (e.type === 'fire') for (let i = 0; i < 4; i++) bubble(d.x, d.y, 0.14 + i * 0.03);
      else if (e.type === 'load') { floater(`+${e.value}`, d.x, d.y - 2, '#ffe9a0'); ring(d.x, d.y, '#ffe9a0'); }
      else if (e.type === 'hook') ring(run.spear.x, run.spear.y, PAL.foam);
      else if (e.type === 'startle') { const c = run.world.creatures[e.creature]!; ring(c.x, c.y, PAL.coral); floater('!', c.x, c.y - 2, PAL.coral); }
      else if (e.type === 'sting' || e.type === 'bite' || e.type === 'prick') { flash = 0.5; ring(e.x, e.y, PAL.coral); for (let i = 0; i < 6; i++) bubble(d.x + (i - 3) * 0.3, d.y, 0.22); }
      else if (e.type === 'air') { floater('O₂', d.x, d.y - 2.4); for (let i = 0; i < 14; i++) bubble(d.x + Math.sin(i * 2.4) * 2, d.y + Math.cos(i) * 1.4, 0.3); }
      else if (e.type === 'splashIn' || e.type === 'splashOut') for (let i = 0; i < 10; i++) bubble(d.x + (i - 5) * 0.28, 1 + (i % 3) * 0.6, 0.18 + (i % 4) * 0.05);
      else if (e.type === 'drop') ring(run.diver.x, run.diver.y, PAL.coral);
    }
  }

  function tile(tx: number, ty: number): HTMLCanvasElement {
    const key = `${tx},${ty}`;
    let t = tiles.get(key);
    if (t) {
      tiles.delete(key);
    } else {
      t = paintTile(world!, tx, ty, s);
      if (tiles.size > Math.max(20, (Math.ceil(viewW / TILE) + 1) * (Math.ceil(viewH / TILE) + 2))) tiles.delete(tiles.keys().next().value!);
    }
    tiles.set(key, t);
    return t;
  }

  /** Paints at most one tile just outside the view per frame, so that swimming never waits for a whole row. */
  function prefetch(down: boolean): void {
    const ty = down ? Math.floor((camY + viewH) / TILE) + 1 : Math.floor(camY / TILE) - 1;
    if (ty < 0 || ty > Math.ceil((HEIGHT + 8) / TILE)) return;
    for (let tx = Math.floor(camX / TILE); tx <= Math.floor((camX + viewW) / TILE); tx++) {
      if (tiles.has(`${tx},${ty}`)) continue;
      tile(tx, ty);
      return;
    }
  }

  /** Tiles abut exactly: an overlap would double their soft shadows into visible seams. */
  function eachTile(draw: (image: HTMLCanvasElement, x: number, y: number, w: number, h: number) => void): void {
    const last = Math.ceil((HEIGHT + 8) / TILE);
    for (let ty = Math.max(0, Math.floor(camY / TILE)); ty <= Math.min(last, Math.floor((camY + viewH) / TILE)); ty++) {
      for (let tx = Math.floor(camX / TILE); tx <= Math.floor((camX + viewW) / TILE); tx++) {
        const x = Math.round(sx(tx * TILE));
        const y = Math.round(sy(ty * TILE));
        draw(tile(tx, ty), x, y, Math.round(sx((tx + 1) * TILE)) - x, Math.round(sy((ty + 1) * TILE)) - y);
      }
    }
  }

  function drawCaustics(): void {
    const strength = Math.max(0, 1 - camY / 150);
    if (quality === 0 || strength <= 0 || !caustic) return;
    const k = 3;
    const w = Math.ceil(target.width / k);
    const h = Math.ceil(target.height / k);
    if (!causticLayer || causticLayer[0].width !== w || causticLayer[0].height !== h) {
      causticLayer = canvas(w, h);
      causticPattern = causticLayer[1].createPattern(caustic, 'repeat');
    }
    const [layer, c] = causticLayer;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, w, h);
    eachTile((image, x, y, tw, th) => c.drawImage(image, x / k, y / k, tw / k, th / k));
    c.globalCompositeOperation = 'source-in';
    // Two nets drifting against each other make the light move.
    const unit = (s / k) * 13 / 192;
    const drift = calm ? 0 : time;
    c.fillStyle = causticPattern!;
    c.save();
    c.scale(unit, unit);
    c.translate((-camX * s / k) / unit + Math.sin(drift * 0.45) * 26 + drift * 5, (-camY * s / k) / unit + Math.cos(drift * 0.6) * 18);
    c.fillRect((camX * s / k) / unit - 80 - drift * 5, (camY * s / k) / unit - 60, w / unit + 160, h / unit + 120);
    c.restore();
    g.globalAlpha = 0.13 * strength;
    g.drawImage(layer, 0, 0, w * k, h * k);
    g.globalAlpha = 1;
  }

  function drawBackground(): void {
    const top = Math.max(0, -camY * s);
    const from = Math.max(0, camY) / HEIGHT;
    const span = (viewH - top / s) / HEIGHT;
    g.drawImage(water!, 0, Math.min(1190, from * 1200), 4, Math.max(1, span * 1200), 0, top, target.width, target.height - top);

    g.save();
    g.beginPath();
    g.rect(0, top, target.width, target.height - top);
    g.clip();
    // Distant reefs move at half speed.
    for (const f of farSeed) {
      const y = (f.y - camY * 0.5) * s;
      const size = f.size * s;
      if (y < -size || y - size > target.height) continue;
      g.globalAlpha = 0.34;
      g.drawImage(farSprites[f.k]!, sx(f.x + (camX - (WIDTH - viewW) / 2) * 0.4) - size / 2, y - size * 0.8, size, size);
    }
    for (const f of midSeed) {
      const y = (f.y - camY * 0.75) * s;
      const size = f.size * s;
      if (y < -size || y - size > target.height) continue;
      g.globalAlpha = 0.5;
      g.setTransform(f.flip, 0, 0, 1, sx(f.x + (camX - (WIDTH - viewW) / 2) * 0.2), y);
      g.drawImage(midSprites[f.k]!, -size / 2, -size * 0.6, size, size);
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    const sun = Math.max(0, 1 - camY / 190);
    if (sun > 0) {
      for (let i = 0; i < 6; i++) {
        const sway = calm ? 0 : Math.sin(time * 0.23 + i * 2.1);
        g.globalAlpha = sun * (0.65 + 0.35 * (calm ? 0 : Math.sin(time * 0.6 + i * 1.7)));
        g.save();
        g.translate(sx(4 + i * 10 + sway * 2), sy(-1));
        g.rotate(0.2 + sway * 0.04);
        g.drawImage(shaft!, -s * (3 + (i % 3)), 0, s * (6 + (i % 3) * 2), s * (52 + (i % 2) * 24));
        g.restore();
      }
    }
    g.globalAlpha = 1;
    g.restore();
  }

  function drawSchools(run: Run, dt: number): void {
    const d = run.diver;
    for (let n = 0; n < schools.length; n++) {
      const school = schools[n]!;
      if (!seen(school.y, 20)) continue;
      const cx = school.x + Math.sin(time * 0.17 + n * 2) * 12;
      const cy = school.y + Math.sin(time * 0.29 + n) * 3;
      const tone = school.tone;
      const body = ['#d9eee8', '#f6c544', '#f2785c', '#2c4d6e'][tone]!;
      const trim = ['#5f9fae', '#2f4a5a', '#ffd1b0', '#8fc3d8'][tone]!;
      for (const f of school.fish) {
        let tx = cx + f.ox;
        let ty = cy + f.oy + Math.sin(time * 1.4 + f.phase) * 0.5;
        const dx = f.x - d.x;
        const dy = f.y - d.y;
        const near = dx * dx + dy * dy;
        if (near < 26 && run.submerged) {
          const push = (26 - near) / 4;
          const len = Math.sqrt(near) || 1;
          tx += (dx / len) * push;
          ty += (dy / len) * push;
        }
        f.vx += ((tx - f.x) * 3.2 - f.vx * 2.6) * dt;
        f.vy += ((ty - f.y) * 3.2 - f.vy * 2.6) * dt;
        f.x += f.vx * dt;
        f.y = Math.max(2.5, f.y + f.vy * dt);
        const x = sx(f.x);
        const y = sy(f.y);
        if (x < -40 || x > target.width + 40 || y < -40 || y > target.height + 40) continue;
        const dir = f.vx >= 0 ? 1 : -1;
        const len = s * (tone === 3 ? 0.9 : 0.74);
        const wag = Math.sin(time * 9 + f.phase) * len * 0.22;
        g.fillStyle = body;
        g.beginPath();
        g.moveTo(x + dir * len, y);
        g.quadraticCurveTo(x, y - len * 0.62, x - dir * len * 0.65, y);
        g.lineTo(x - dir * len * 1.25, y - len * 0.45 + wag);
        g.lineTo(x - dir * len * 1.25, y + len * 0.45 + wag);
        g.lineTo(x - dir * len * 0.65, y);
        g.quadraticCurveTo(x, y + len * 0.62, x + dir * len, y);
        g.fill();
        g.fillStyle = trim;
        g.fillRect(x - len * 0.1, y - len * 0.3, len * 0.18, len * 0.6);
        g.fillStyle = PAL.ink;
        g.fillRect(x + dir * len * 0.52 - 1, y - len * 0.12, Math.max(1.5, len * 0.14), Math.max(1.5, len * 0.14));
      }
    }
  }

  function drawClumps(): void {
    for (const c of clumps) {
      if (!seen(c.y, 8)) continue;
      const x = sx(c.x);
      if (x < -3 * s || x > target.width + 3 * s) continue;
      const sway = calm ? 0 : Math.sin(time * 1.1 + c.phase + c.x * 0.2) * 0.16;
      g.setTransform(c.h, 0, -sway * c.h, c.h, x, sy(c.y));
      g.drawImage(clumpSprites[c.sprite]!, -2 * s, -5 * s);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawItems(run: Run): void {
    const d = run.diver;
    const range_ = reach(run.upgrades);
    const inView = (run.phase === 'dive') && run.spear.state === 'idle';
    const lamp = run.upgrades.lamp > 0;
    const items_ = run.world.items;
    for (let i = 0; i < items_.length; i++) {
      const it = items_[i]!;
      const reeling = it.taken && run.spear.state === 'reel' && run.spear.item === i;
      if ((it.taken && !reeling) || !seen(it.y, 6)) continue;
      const kind = KINDS[it.kind]!;
      const size = (kind.group === 'legend' ? 3.7 : kind.weight === 3 ? 3.4 : kind.weight === 2 ? 3 : 2.5) * s;
      const x = sx(reeling ? run.spear.x : it.x);
      const y = sy(reeling ? run.spear.y : it.y);
      // A ring only where a shot would really get there.
      const close = inView && (it.x - d.x) * (it.x - d.x) + (it.y - d.y) * (it.y - d.y) < range_ * range_ && clearLine(run.world, d.x, d.y, it.x, it.y);
      if (close) {
        const fits = load(run) + kind.weight <= capacity(run.upgrades);
        g.strokeStyle = fits ? 'rgba(255,250,235,.85)' : 'rgba(239,122,90,.9)';
        g.lineWidth = 1.6 * dpr;
        g.setLineDash(fits ? [5 * dpr, 5 * dpr] : []);
        g.lineDashOffset = calm ? 0 : -time * 14 * dpr;
        g.beginPath();
        g.arc(x, y - size * 0.06, size * 0.52, 0, Math.PI * 2);
        // No room for it: the ring is whole and struck through.
        if (!fits) { g.moveTo(x - size * 0.37, y - size * 0.43); g.lineTo(x + size * 0.37, y + size * 0.31); }
        g.stroke();
        g.setLineDash([]);
      }
      g.drawImage(itemSprite(it.kind), x - size / 2, y + 0.85 * s - size * 0.9, size, size);
      // A glint now and then; legends shine more, and the lamp picks everything out.
      const legend = kind.group === 'legend';
      const t = (time * (legend ? 0.9 : 0.45) + i * 0.37) % 1;
      const glow = legend ? 0.5 : lamp && it.y > 250 ? 0.3 : 0.16;
      if (t < glow) {
        const r = Math.sin((t / glow) * Math.PI) * s * (legend ? 0.9 : 0.5);
        const gx = x + ((i % 3) - 1) * size * 0.18;
        const gy = y - size * 0.3;
        g.fillStyle = legend ? '#ffe28a' : PAL.foam;
        g.beginPath();
        g.moveTo(gx, gy - r);
        g.quadraticCurveTo(gx, gy, gx + r, gy);
        g.quadraticCurveTo(gx, gy, gx, gy + r);
        g.quadraticCurveTo(gx, gy, gx - r, gy);
        g.quadraticCurveTo(gx, gy, gx, gy - r);
        g.fill();
      }
    }
  }

  function world_(draw: () => void, x: number, y: number, flip = 1, angle = 0): void {
    g.save();
    g.translate(sx(x), sy(y));
    g.scale(s, s);
    if (angle) g.rotate(angle);
    if (flip < 0) g.scale(-1, 1);
    draw();
    g.restore();
  }

  function drawDangers(run: Run): void {
    const w = run.world;
    const t = run.ticks / 60 || time;
    for (const c of w.currents) {
      if (!seen(c.y, c.h)) continue;
      const dir = c.vx > 0 ? 1 : -1;
      g.lineCap = 'round';
      for (let i = 0; i < 18; i++) {
        const y = c.y + (((i * 0.618) % 1) - 0.5) * c.h * 0.85;
        const x = ((((i * 17.3 + time * c.vx * 1.6) % (WIDTH + 10)) + WIDTH + 10) % (WIDTH + 10)) - 5;
        g.strokeStyle = 'rgba(220,250,245,.34)';
        g.lineWidth = s * 0.16;
        g.beginPath();
        g.moveTo(sx(x - dir * 3), sy(y));
        g.quadraticCurveTo(sx(x - dir), sy(y + Math.sin(i + time * 2) * 0.7), sx(x + dir), sy(y));
        g.stroke();
        if (i % 3 === 0) {
          g.beginPath();
          g.moveTo(sx(x + dir * 0.3), sy(y - 0.55));
          g.lineTo(sx(x + dir * 1.2), sy(y));
          g.lineTo(sx(x + dir * 0.3), sy(y + 0.55));
          g.stroke();
        }
      }
    }
    for (const n of w.nets) {
      if (!seen(n.y + n.h / 2, n.h + 4)) continue;
      const sway = (x: number, y: number): number => (calm ? 0 : Math.sin(time * 1.3 + x * 0.4 + y * 0.2) * 0.35 * ((y - n.y) / n.h));
      g.strokeStyle = 'rgba(74,58,44,.85)';
      g.lineWidth = Math.max(1, s * 0.08);
      g.beginPath();
      for (let k = -n.h; k < n.w; k += 1.6) {
        for (const dir of [1, -1]) {
          let started = false;
          for (let v = 0; v <= n.h; v += 1) {
            const x = dir > 0 ? k + v : n.w - k - v;
            if (x < 0 || x > n.w) continue;
            const y = n.y + v + Math.sin((x / n.w) * Math.PI) * 0.8;
            const px = sx(n.x + x + sway(x, y));
            if (started) g.lineTo(px, sy(y)); else g.moveTo(px, sy(y));
            started = true;
          }
        }
      }
      g.stroke();
      g.strokeStyle = '#c9a86a';
      g.lineWidth = s * 0.22;
      g.beginPath();
      g.moveTo(sx(n.x), sy(n.y));
      g.quadraticCurveTo(sx(n.x + n.w / 2), sy(n.y + 1.6), sx(n.x + n.w), sy(n.y));
      g.stroke();
      for (let i = 0; i <= 5; i++) {
        const x = n.x + (n.w * i) / 5;
        const y = n.y + Math.sin((i / 5) * Math.PI) * 0.8;
        disc(g, sx(x), sy(y), s * 0.42, '#c9703f');
        disc(g, sx(x - 0.1), sy(y - 0.12), s * 0.17, '#f0a978');
      }
    }
    for (const p of w.pockets) {
      if (!seen(p.y, 8)) continue;
      const used = run.pockets[w.pockets.indexOf(p)]! > 0;
      const x = sx(p.x);
      const y = sy(p.y - 1);
      const pulse = calm ? 0 : Math.sin(time * 2) * 0.08;
      g.globalAlpha = used ? 0.35 : 1;
      // Silver air trapped under the roof, with a trembling lower skin.
      const r = s * (p.r + 0.6 + pulse);
      const top = y - s * 2.2;
      const skin = y + s * 0.9;
      const wave = (k: number): number => skin + (calm ? 0 : Math.sin(time * 3 + k * 1.9) * s * 0.18);
      g.fillStyle = 'rgba(222,250,244,.62)';
      g.beginPath();
      g.moveTo(x - r, wave(0));
      g.bezierCurveTo(x - r, top, x - r * 0.4, top - s * 0.4, x, top);
      g.bezierCurveTo(x + r * 0.5, top - s * 0.3, x + r, top, x + r, wave(4));
      for (let k = 3; k >= 0; k--) g.quadraticCurveTo(x - r + (r / 2) * (k + 0.5), wave(k + 0.5) + s * 0.35, x - r + (r / 2) * k, wave(k));
      g.fill();
      g.strokeStyle = PAL.foam;
      g.lineWidth = s * 0.18;
      g.beginPath();
      g.moveTo(x - r, wave(0));
      for (let k = 1; k <= 4; k++) g.quadraticCurveTo(x - r + (r / 2) * (k - 0.5), wave(k - 0.5) + s * 0.35, x - r + (r / 2) * k, wave(k));
      g.stroke();
      oval(g, x - r * 0.42, top + s * 0.9, r * 0.24, s * 0.3, 'rgba(255,255,255,.9)', -0.35);
      g.globalAlpha = 1;
      if (!used && !calm && Math.sin(time * 23 + p.y) > 0.985) bubble(p.x + Math.sin(time * 7) * 2, p.y, 0.14);
    }
    for (const c of w.creatures) {
      if (!seen(c.y, 8)) continue;
      const tt = t + c.phase;
      if (c.kind === 'jelly') world_(() => animals.jelly(g, tt), c.x, c.y);
      else if (c.kind === 'turtle') world_(() => animals.turtle(g, tt), c.x, c.y, c.dir);
      else if (c.kind === 'grouper') world_(() => animals.grouper(g, tt), c.x, c.y, c.dir);
      else if (c.kind === 'octopus') world_(() => animals.octopus(g, tt, c.timer > 0), c.x, c.y);
      else if (c.kind === 'seal') world_(() => animals.seal(g, tt), c.x, c.y, c.dir);
      else if (c.kind === 'urchin') world_(() => animals.urchin(g, tt), c.x, c.y);
      else world_(() => animals.moray(g, tt, (c.x - c.hx) * c.dir, c.timer > 0 && c.timer <= 70), c.hx, c.hy, c.dir);
    }
  }

  function drawSpear(run: Run): void {
    const sp = run.spear;
    if (sp.state === 'idle') return;
    const d = run.diver;
    const x0 = sx(d.x + d.faceX * 1.9);
    const y0 = sy(d.y + d.faceY * 1.9);
    const x1 = sx(sp.x);
    const y1 = sy(sp.y);
    const slack = sp.state === 'out' ? 0.3 : 1;
    g.strokeStyle = '#fbf0d4';
    g.lineWidth = Math.max(1.4, s * 0.1);
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2 + Math.sin(time * 14) * s * 0.35 * slack, (y0 + y1) / 2 + s * slack, x1, y1);
    g.stroke();
    if (sp.state !== 'reel') {
      const a = Math.atan2(sp.dy, sp.dx);
      world_(() => {
        stroke(g, [-1.6, 0, 0.5, 0], '#dfe8e8', 0.17);
        g.fillStyle = '#f6fbfa';
        g.beginPath();
        g.moveTo(1.1, 0);
        g.lineTo(0.3, -0.34);
        g.lineTo(0.48, 0);
        g.lineTo(0.3, 0.34);
        g.fill();
      }, sp.x, sp.y, 1, a);
    }
  }

  function drawSwimmer(x: number, y: number, fx: number, fy: number, speed: number, dt: number, aim: boolean, carry: number, atSurface: boolean): void {
    let goal = Math.atan2(fy, fx);
    // Treading water at the surface: upright, head in the air.
    if (atSurface) goal = -Math.PI / 2 + (fx >= 0 ? 0.5 : -0.5);
    let turn = goal - heading;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    heading += turn * Math.min(1, dt * 9);
    const side = Math.cos(heading);
    if (side > 0.12) roll += (1 - roll) * Math.min(1, dt * 8);
    else if (side < -0.12) roll += (-1 - roll) * Math.min(1, dt * 8);
    phase += dt * (2.4 + speed * 0.62);
    g.save();
    g.translate(sx(x), sy(y));
    g.scale(s * 1.3, s * 1.3);
    g.rotate(heading);
    g.scale(1, Math.abs(roll) < 0.15 ? (roll < 0 ? -0.15 : 0.15) : roll);
    drawDiver(g, phase, Math.min(1, 0.3 + speed / 13), aim, carry);
    g.restore();
  }

  function drawSurface(hour: number): void {
    const line = sy(0);
    if (line <= -s * 2) return;
    const wide = Math.ceil(Math.max(target.width, viewW * s));
    if (!coast || coast.hour !== hour || coast.image.width !== wide || coast.image.height !== Math.ceil(s * 24)) {
      coast = { hour, image: paintCoast(wide, Math.ceil(s * 24), s, hour) };
    }
    if (line > 0) {
      g.fillStyle = HOURS[hour]!.top;
      if (line > coast.image.height) g.fillRect(0, 0, target.width, line - coast.image.height + 1);
      g.drawImage(coast.image, 0, Math.floor(line - coast.image.height));
    }
    // Gulls.
    for (let i = 0; i < 4; i++) {
      const x = sx((((i * 23 + time * (1.6 + i * 0.3)) % 90) + 90) % 90 - 9);
      const y = line - s * (8 + i * 1.9 + Math.sin(time * 0.7 + i) * 0.8);
      const flap = calm ? 0.3 : Math.sin(time * 4 + i * 2) * 0.45;
      if (y < -s) continue;
      stroke(g, [x - s * 0.9, y - s * flap, x - s * 0.4, y - s * 0.35, x, y], PAL.foam, s * 0.18);
      stroke(g, [x, y, x + s * 0.4, y - s * 0.35, x + s * 0.9, y - s * flap], PAL.foam, s * 0.18);
    }
  }

  /** The moving skin of the sea, painted once the water itself is down. */
  function drawSeaLine(): void {
    const line = sy(0);
    if (line <= -s * 2) return;
    const band = (amp: number, speed: number, offset: number, color: string, width: number): void => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      for (let x = -20; x <= target.width + 20; x += s * 1.3) {
        const wx = x / s + camX;
        const y = line + offset + Math.sin(wx * 0.9 + time * speed) * amp + Math.sin(wx * 0.37 - time * speed * 0.6) * amp;
        if (x <= -20) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    };
    g.fillStyle = 'rgba(191,240,230,.5)';
    g.fillRect(0, line, target.width, s * 0.55);
    band(s * 0.14, 1.9, 0, PAL.foam, s * 0.3);
    band(s * 0.1, -1.4, s * 0.75, 'rgba(255,250,240,.45)', s * 0.16);
  }

  function drawBoat(): void {
    const b = boat!;
    const bob = calm ? 0 : Math.sin(time * 1.3) * 0.18;
    const x = BOAT_X;
    g.save();
    g.translate(sx(x), sy(bob - 0.1));
    g.rotate(calm ? 0 : Math.sin(time * 0.9) * 0.025);
    g.drawImage(b.image, -b.ox * s, -b.oy * s);
    const flick = calm ? 0 : Math.sin(time * 2.2) * 0.45;
    g.scale(s, s);
    stroke(g, [4.3, -1.6, 3.4, -1.5, 3.0 + flick * 0.3, -2.2, 3.4 + flick, -2.9], '#d9863c', 0.3);
    g.restore();
    // Shadow and wavering reflection under the hull.
    g.globalAlpha = 0.22;
    for (let i = 0; i < 3; i++) oval(g, sx(x + Math.sin(time * 1.7 + i * 2) * 0.4), sy(1.9 + i * 0.8), s * (5.4 - i * 1.4), s * 0.22, '#1c6f8a');
    g.globalAlpha = 1;
  }

  function particles(dt: number): void {
    g.lineWidth = Math.max(1, s * 0.07);
    for (const b of bubbles) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.y -= dt * (3 + b.r * 6);
      b.x += Math.sin(time * 5 + b.y) * dt * 0.7;
      if (b.y < 0.3) b.life = 0;
      const x = sx(b.x);
      const y = sy(b.y);
      g.strokeStyle = 'rgba(240,255,250,.85)';
      g.beginPath();
      g.arc(x, y, b.r * s, 0, Math.PI * 2);
      g.stroke();
      disc(g, x - b.r * s * 0.35, y - b.r * s * 0.35, b.r * s * 0.28, 'rgba(255,255,255,.9)');
    }
    for (const r of rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      g.globalAlpha = Math.max(0, r.life / 0.6);
      g.strokeStyle = r.color;
      g.lineWidth = s * 0.22;
      g.beginPath();
      g.arc(sx(r.x), sy(r.y), s * (3.4 - r.life * 4), 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
    }
    for (const f of floaters) {
      if (f.life <= 0) continue;
      f.life -= dt;
      f.y -= dt * 1.6;
      g.globalAlpha = Math.max(0, Math.min(1, f.life * 2));
      g.font = `700 ${Math.round(s * 1.45)}px "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif`;
      g.textAlign = 'center';
      g.lineWidth = s * 0.3;
      g.strokeStyle = PAL.ink;
      g.strokeText(f.text, sx(f.x), sy(f.y));
      g.fillStyle = f.color;
      g.fillText(f.text, sx(f.x), sy(f.y));
      g.globalAlpha = 1;
    }
  }

  function atmosphere(run: Run | null, dx: number, dy: number, hour: number): void {
    const mid = camY + viewH / 2;
    const day = HOURS[hour]!;
    if (day.washA > 0 && mid < 200) {
      g.fillStyle = mix(day.wash, day.wash, 0, day.washA * 0.7 * Math.min(1, Math.max(0, 1 - mid / 200)));
      g.fillRect(0, Math.max(0, sy(0)), target.width, target.height);
    }
    const deep = Math.max(0, Math.min(1, (mid - 150) / 300));
    if (run && deep > 0) {
      const size = Math.max(target.width, target.height) * (run.upgrades.lamp ? 3 : 1.85);
      const x = sx(dx);
      const y = sy(dy);
      const r = size / 2;
      g.globalAlpha = deep;
      g.drawImage(deepVignette!, x - r, y - r, size, size);
      g.fillStyle = 'rgba(15,70,106,.94)';
      if (y - r > 0) g.fillRect(0, 0, target.width, y - r + 1);
      if (y + r < target.height) g.fillRect(0, y + r - 1, target.width, target.height);
      g.globalAlpha = 1;
    }
    if (run && run.phase === 'dive' && run.breath < LOW_BREATH && run.submerged) {
      const need = 1 - run.breath / LOW_BREATH;
      const beat = calm ? 0.5 : Math.pow(Math.max(0, Math.sin(time * (4 + need * 4))), 3);
      const grow = 1.5 - need * 0.55 - beat * 0.05;
      const w = target.width * grow;
      const h = target.height * grow;
      g.globalAlpha = Math.min(1, need * 1.5);
      g.drawImage(breathVignette!, (target.width - w) / 2, (target.height - h) / 2, w, h);
      g.fillStyle = 'rgba(11,53,96,.9)';
      if (grow < 1) {
        g.fillRect(0, 0, target.width, (target.height - h) / 2 + 1);
        g.fillRect(0, (target.height + h) / 2 - 1, target.width, (target.height - h) / 2 + 2);
        g.fillRect(0, (target.height - h) / 2, (target.width - w) / 2 + 1, h);
        g.fillRect((target.width + w) / 2 - 1, (target.height - h) / 2, (target.width - w) / 2 + 2, h);
      }
      g.globalAlpha = 1;
    }
    if (run && run.phase === 'blackout') {
      g.fillStyle = `rgba(12,58,96,${Math.min(0.85, run.blackout / 90)})`;
      g.fillRect(0, 0, target.width, target.height);
    }
    if (flash > 0) {
      g.fillStyle = `rgba(239,122,90,${flash * 0.35})`;
      g.fillRect(0, 0, target.width, target.height);
    }
  }

  /** Dark weed and stone close to the glass: it slides faster than the sea behind. */
  function foreground(): void {
    const p = 1.35;
    const step = 34;
    const first = Math.floor((camY * p - 20) / step);
    for (let n = Math.max(2, first); n * step < camY * p + viewH + 20; n++) {
      const left = n % 2 === 0;
      const x = left ? -s * 0.6 : target.width + s * 0.6;
      const y = (n * step - camY * p) * s;
      const dir = left ? 1 : -1;
      const color = 'rgba(14,70,86,.82)';
      for (let i = 0; i < 6; i++) {
        const sway = calm ? 0 : Math.sin(time * 0.9 + i + n) * 0.5;
        stroke(g, [x, y + i * s * 0.5, x + dir * s * (0.5 + i * 0.2), y - s * (2 + i * 0.4), x + dir * s * (1 + (i % 3) * 0.7 + sway), y - s * (4 + (i % 4) * 1.2)], color, s * 0.34);
      }
      poly(g, [x - dir * s, y - s, x + dir * s * 1.3, y - s * 0.4, x + dir * s * 1.6, y + s * 1.2, x + dir * s * 2.7, y + s * 2.4, x + dir * s * 1.8, y + s * 4.6, x - dir * s, y + s * 5], color);
    }
  }

  function stick(v: View): void {
    if (!v.stick) return;
    const x = v.stick.x * dpr;
    const y = v.stick.y * dpr;
    g.strokeStyle = 'rgba(255,250,240,.65)';
    g.lineWidth = 2 * dpr;
    g.beginPath();
    g.arc(x, y, 44 * dpr, 0, Math.PI * 2);
    g.stroke();
    disc(g, x + v.stick.dx * dpr, y + v.stick.dy * dpr, 20 * dpr, 'rgba(255,250,240,.6)');
  }

  function render(run: Run, dt: number, view: View): void {
    if (!world || world !== run.world) setRun(run);
    const step = view.paused ? 0 : Math.min(0.05, dt);
    time += calm && view.scene === 'menu' ? 0 : step;
    flash = Math.max(0, flash - step);
    const menu = view.scene === 'menu';
    const d = run.diver;
    const hour = menu ? 1 : run.dive;

    let px = d.x - view.lag.x;
    let py = d.y - view.lag.y;
    let fx = d.faceX;
    let fy = d.faceY;
    let speed = Math.sqrt(d.vx * d.vx + d.vy * d.vy);
    if (menu) {
      // She waits below the boat, turning slow circles.
      const a = time * 0.45;
      // On a wide screen the buttons fill the middle: she keeps to one side of them.
      const wide = cssW > cssH;
      px = (wide ? BOAT_X - Math.min(viewW * 0.3, 19) : BOAT_X - 1) + Math.sin(a) * Math.min(wide ? 4 : 9, viewW * 0.3);
      py = 8.5 + Math.sin(a * 2) * 2.2;
      fx = Math.cos(a) * 2;
      fy = Math.cos(a * 2) * 0.8;
      speed = 5;
    }

    const lead = menu ? 0 : Math.max(-6, Math.min(6, d.vy * 0.45));
    const sky = Math.min(17, viewH * 0.34);
    const ty = menu ? -viewH * (cssW > cssH ? (cssH < 540 ? 0.66 : 0.52) : 0.39) : Math.max(-sky, Math.min(HEIGHT - viewH - 8, py + lead - viewH * 0.46));
    const tx = viewW >= WIDTH - 0.5 ? (WIDTH - viewW) / 2 : Math.max(0, Math.min(WIDTH - viewW, (menu ? BOAT_X : px + d.vx * 0.3) - viewW / 2));
    if (snap) { camX = tx; camY = ty; snap = false; heading = Math.atan2(fy, fx); }
    else {
      const k = 1 - Math.exp(-step * 5);
      camX += (tx - camX) * k;
      camY += (ty - camY) * k;
    }

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    drawSurface(hour);
    drawBackground();
    drawSeaLine();
    eachTile((image, x, y, tw, th) => g.drawImage(image, x, y, tw, th));
    prefetch(menu || d.vy >= 0);
    drawCaustics();
    drawClumps();
    drawItems(run);
    drawSchools(run, step);
    drawDangers(run);
    if (camY < 12) drawBoat();
    if (!menu) drawSpear(run);
    const carry = menu ? 0 : load(run);
    drawSwimmer(px, py, fx, fy, speed, step, !menu && run.spear.state !== 'idle', carry, !menu && d.y < 1.6);
    bubbleWait -= step;
    if (bubbleWait <= 0 && py > 3) {
      bubbleWait = run.breath < LOW_BREATH && !menu ? 0.45 : 1.6;
      for (let i = 0; i < 3; i++) bubble(px + Math.cos(heading) * 2 + i * 0.2, py + Math.sin(heading) * 2 - i * 0.3, 0.16 + i * 0.05);
    }
    particles(step);
    foreground();
    atmosphere(menu ? null : run, px, py, hour);
    if (!menu) {
      // Which way the boat lies, when the diver is at the surface away from it.
      if (run.phase === 'dive' && (run.wet || run.cargo.length > 0) && d.y < 3 && Math.abs(d.x - BOAT_X) > 9) {
        const dir = d.x < BOAT_X ? 1 : -1;
        const x = sx(d.x) + dir * s * (4.5 + Math.sin(time * 5) * 0.4);
        const y = sy(d.y - 2.5);
        stroke(g, [x - dir * s * 1.4, y, x + dir * s, y], PAL.foam, s * 0.5);
        stroke(g, [x, y - s, x + dir * s * 1.1, y, x, y + s], PAL.foam, s * 0.5);
      }
      stick(view);
    }
  }

  paintStatic();

  return {
    resize,
    setRun,
    render,
    consume,
    setCalm(on: boolean): void { calm = on; },
    setQuality(q: Quality): void { quality = q; },
    /** A find for the interface: the same painting as in the sea. */
    /** Paints every cached picture again, after the browser threw the canvases away. */
    restore(): void {
      paintStatic();
      paintScaled();
      causticLayer = null;
      coast = null;
      snap = true;
    },
    icon(kind: number, size: number): HTMLCanvasElement { return paintItem(kind, size, false); },
    toScreen(x: number, y: number): [number, number] { return [sx(x) / dpr, sy(y) / dpr]; },
    destroy(): void { tiles.clear(); },
  };
}

export type Renderer = ReturnType<typeof createRenderer>;
