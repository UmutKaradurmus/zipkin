/**
 * Recording and replaying a day. The stream is a list of runs: `uint(count * 2 + shot)`, `uint(code)`, and a shot angle
 * when the flag is set (the shot belongs to the first tick of the run). A code of CHOOSE + k takes the k-th upgrade.
 */
import { ByteReader, ByteWriter } from './bytes';
import { canFire, choose, createRun, depthMetres, DIVES, DIVE_TICKS, BLACKOUT_TICKS, step, type Run } from './sim';

export const RULES_VERSION = 1;
export const MAX_RECORDING = 72_000;
export const CHOOSE = 4096;
export const MAX_TICKS = DIVES * (DIVE_TICKS + BLACKOUT_TICKS);

export class Recorder {
  private readonly out = new ByteWriter();
  private count = 0;
  private code = 0;
  private shot = -1;

  private flush(): void {
    if (!this.count) return;
    this.out.uint(this.count * 2 + (this.shot >= 0 ? 1 : 0));
    this.out.uint(this.code);
    if (this.shot >= 0) this.out.uint(this.shot);
    this.count = 0;
    this.shot = -1;
  }

  /** Call once for every simulated tick, with exactly what was simulated. */
  tick(code: number, fire: number): void {
    if (this.count && (code !== this.code || fire >= 0)) this.flush();
    if (!this.count) { this.code = code; this.shot = fire; }
    this.count++;
  }

  choose(k: number): void {
    this.flush();
    this.out.uint(2);
    this.out.uint(CHOOSE + k);
  }

  finish(): Uint8Array {
    this.flush();
    return this.out.finish();
  }
}

export interface Replayed { score: number; reached: number; won: boolean; ticks: number }

export function replay(mode: string, seed: number, data: Uint8Array, cancelled?: () => boolean): Replayed | null {
  if ((mode !== 'endless' && mode !== 'daily') || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return null;
  if (!(data instanceof Uint8Array) || data.length === 0 || data.length > MAX_RECORDING) return null;
  let run: Run;
  try { run = createRun(seed); } catch { return null; }
  const input = new ByteReader(data);
  while (!input.done) {
    if (cancelled?.()) return null;
    const head = input.uint();
    const code = input.uint();
    if (head === null || code === null) return null;
    const count = head >>> 1;
    let fire = -1;
    if (head & 1) {
      const a = input.uint();
      if (a === null || a > 255) return null;
      fire = a;
    }
    if (code >= CHOOSE) {
      if (count !== 1 || fire >= 0 || !choose(run, code - CHOOSE)) return null;
      continue;
    }
    if (count < 1 || count > MAX_TICKS || (code !== 0 && (code & 15) === 0)) return null;
    for (let i = 0; i < count; i++) {
      // Input after a dive has ended is not something an honest recording contains.
      if (run.phase !== 'dive' && run.phase !== 'blackout') return null;
      // A shot that could not leave the gun is never recorded by an honest game.
      if (i === 0 && fire >= 0 && !canFire(run)) return null;
      step(run, code, i === 0 ? fire : -1);
    }
  }
  if (run.phase !== 'over') return null;
  return { score: run.score, reached: depthMetres(run.deepest), won: run.won, ticks: run.ticks };
}
