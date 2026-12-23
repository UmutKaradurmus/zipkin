/**
 * Turns fingers, a mouse or keys into what the simulation takes: a move code and, now and then, a shot.
 * A finger is a relative stick: drag to swim, a quick tap shoots. A mouse is followed while held; a click shoots.
 */
import { aimAt, moveCode, reach, type Run } from '../core/sim';

export interface Controls {
  /** The input for the next tick. */
  read(run: Run): { move: number; fire: number };
  readonly stick: { x: number; y: number; dx: number; dy: number } | null;
  /** What the player last used. */
  readonly kind: 'touch' | 'mouse' | 'keys';
  reset(): void;
}

export interface ControlHost {
  playing(): boolean;
  /** Screen position of the diver in CSS pixels. */
  diver(): [number, number];
  key(action: 'pause' | 'mute' | 'pick1' | 'pick2' | 'pick3'): void;
}

const TAP_MS = 260;
const DRAG_PX = 12;
const STICK_PX = 46;
const HOLD_MS = 170;

const angle = (x: number, y: number): number => Math.round((Math.atan2(y, x) * 128) / Math.PI) & 255;

export function createControls(canvas: HTMLCanvasElement, host: ControlHost, signal: AbortSignal, coarse: boolean): Controls {
  let kind: Controls['kind'] = coarse ? 'touch' : 'mouse';
  let pointer: { id: number; x0: number; y0: number; x: number; y: number; at: number; drag: boolean; mouse: boolean } | null = null;
  const taps = new Map<number, { x: number; y: number; at: number }>();
  const keys = new Set<string>();
  /** A shot waiting for the next tick: a screen point, or null for auto aim. */
  let shot: { x: number; y: number } | 'auto' | null = null;
  let move = 0;
  const stick = { x: 0, y: 0, dx: 0, dy: 0 };
  let showStick = false;

  canvas.addEventListener('pointerdown', (e) => {
    if (!host.playing()) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    const mouse = e.pointerType === 'mouse';
    kind = mouse ? 'mouse' : 'touch';
    if (mouse && e.button === 2) { shot = { x: e.clientX, y: e.clientY }; return; }
    if (mouse && e.button !== 0) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    // A second finger while swimming shoots at once.
    if (pointer) { taps.set(e.pointerId, { x: e.clientX, y: e.clientY, at: e.timeStamp }); return; }
    pointer = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, at: e.timeStamp, drag: false, mouse };
  }, { signal });
  canvas.addEventListener('pointermove', (e) => {
    if (pointer?.id !== e.pointerId) return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (Math.hypot(pointer.x - pointer.x0, pointer.y - pointer.y0) > DRAG_PX) pointer.drag = true;
  }, { signal });
  const up = (e: PointerEvent): void => {
    const tap = taps.get(e.pointerId);
    if (tap) {
      taps.delete(e.pointerId);
      const still = Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= DRAG_PX;
      if (e.type === 'pointerup' && still && e.timeStamp - tap.at < TAP_MS) shot = { x: e.clientX, y: e.clientY };
      return;
    }
    if (pointer?.id !== e.pointerId) return;
    if (e.type === 'pointerup' && !pointer.drag && e.timeStamp - pointer.at < (pointer.mouse ? HOLD_MS : TAP_MS)) shot = { x: e.clientX, y: e.clientY };
    pointer = null;
  };
  canvas.addEventListener('pointerup', up, { signal });
  canvas.addEventListener('pointercancel', up, { signal });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });

  const MOVES: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM') { if (!e.repeat) host.key('mute'); return; }
    if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) host.key('pause'); return; }
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') { if (!e.repeat) host.key(`pick${e.code.slice(5) as '1' | '2' | '3'}`); return; }
    if (!host.playing()) return;
    if (MOVES[e.code]) { keys.add(e.code); kind = 'keys'; e.preventDefault(); }
    // A focused button keeps Space and Enter for itself.
    else if ((e.code === 'Space' || e.code === 'Enter') && !(e.target instanceof HTMLButtonElement)) {
      if (!e.repeat) shot = 'auto';
      kind = 'keys';
      e.preventDefault();
    }
  }, { signal });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); }, { signal });

  /** The nearest find the harpoon can actually reach, else straight ahead. */
  function auto(run: Run): number {
    const d = run.diver;
    let best = angle(d.faceX, d.faceY);
    let nearest = reach(run.upgrades) + 1;
    run.world.items.forEach((it, i) => {
      if (it.taken) return;
      const dist = Math.hypot(it.x - d.x, it.y - d.y);
      if (dist >= nearest) return;
      const a = angle(it.x - d.x, it.y - d.y);
      if (aimAt(run, a) === i) { best = a; nearest = dist; }
    });
    return best;
  }

  function wanted(): number {
    showStick = false;
    let kx = 0;
    let ky = 0;
    for (const code of keys) { kx += MOVES[code]![0]; ky += MOVES[code]![1]; }
    if (kx || ky) return moveCode(angle(kx, ky), 15);
    const p = pointer;
    if (!p) return 0;
    if (p.mouse) {
      if (!p.drag && performance.now() - p.at < HOLD_MS) return 0;
      const [x, y] = host.diver();
      const dist = Math.hypot(p.x - x, p.y - y);
      return dist < 14 ? 0 : moveCode(angle(p.x - x, p.y - y), Math.max(1, Math.min(15, Math.round(dist / 6))));
    }
    if (!p.drag) return 0;
    let dx = p.x - p.x0;
    let dy = p.y - p.y0;
    let len = Math.hypot(dx, dy);
    // The stick follows a finger that runs far, so turning back is immediate.
    const limit = STICK_PX * 1.25;
    if (len > limit) {
      p.x0 = p.x - (dx / len) * limit;
      p.y0 = p.y - (dy / len) * limit;
      dx = p.x - p.x0;
      dy = p.y - p.y0;
      len = limit;
    }
    const out = Math.min(1, len / STICK_PX);
    stick.x = p.x0;
    stick.y = p.y0;
    stick.dx = (dx / (len || 1)) * out * STICK_PX;
    stick.dy = (dy / (len || 1)) * out * STICK_PX;
    showStick = true;
    return len < 5 ? 0 : moveCode(angle(dx, dy), Math.max(1, Math.round(out * 15)));
  }

  return {
    read(run) {
      const next = wanted();
      // The heading changes at most every third tick, which keeps recordings small.
      if (run.ticks % 3 === 0) move = next;
      let fire = -1;
      if (shot === 'auto') fire = auto(run);
      else if (shot) {
        const [x, y] = host.diver();
        fire = angle(shot.x - x, shot.y - y);
      }
      shot = null;
      return { move, fire };
    },
    get stick() { return showStick && pointer ? stick : null; },
    get kind() { return kind; },
    reset() {
      pointer = null;
      taps.clear();
      keys.clear();
      // The heading is not cleared: it may only change on every third tick, also across a pause.
      shot = null;
      showStick = false;
    },
  };
}
