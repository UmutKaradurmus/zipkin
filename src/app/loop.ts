/** Fixed 60 Hz steps out of real frame times. */
export const STEP = 1 / 60;
export class Accumulator {
  private acc = 0;
  /** Calls `step` for every due tick; `step` returns false to stop early. Returns 0..1 between ticks, for interpolation. */
  advance(dt: number, step: () => boolean, maxSteps = 60): number {
    this.acc += Math.max(dt, 0);
    let n = 0;
    while (this.acc >= STEP - 1e-6) {
      if (n++ === maxSteps) { this.acc = 0; break; }
      this.acc = Math.max(0, this.acc - STEP);
      if (!step()) { this.acc = 0; break; }
    }
    return Math.min(1, this.acc / STEP);
  }
  reset(): void { this.acc = 0; }
}
