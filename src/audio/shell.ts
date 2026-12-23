import { Voices } from './voices';

export interface AudioHost extends Pick<Window, 'setTimeout' | 'clearTimeout' | 'setInterval' | 'clearInterval' | 'addEventListener' | 'removeEventListener'> {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}
/** The musical part of a game. `start`/`pause` are called as the context becomes audible or not; both may repeat. */
export interface Score { start(): void; pause(): void; destroy(): void }

const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
const attempt = (action: () => Promise<void>, done = () => {}): void => {
  try { void action().then(done).catch(() => {}); } catch { /* older WebKit can throw synchronously */ }
};

/**
 * Everything around Web Audio that is hard to get right: nothing exists before a gesture, every kind of gesture retries
 * until the context really runs (iOS), mute and suspend fade out, interruptions recover, destroy releases all.
 */
export function createAudioShell<T extends Score>(build: (voices: Voices, host: AudioHost) => T, host: AudioHost | undefined = typeof window === 'undefined' ? undefined : window) {
  let graph: { v: Voices; score: T } | undefined;
  let muted = false, paused = false, dead = false;
  let timer: number | undefined;
  const enabled = (): boolean => !dead && !paused && !muted;
  const audible = (): boolean => enabled() && graph?.v.ctx.state === 'running';

  function sleep(): void {
    timer = undefined;
    const c = graph?.v.ctx;
    if (c && !enabled() && c.state !== 'closed') attempt(() => c.suspend(), () => { if (enabled() && c.state === 'suspended') retry(); });
  }
  function sync(): void {
    if (!graph) return;
    if (audible()) graph.score.start();
    else {
      graph.score.pause();
      if (graph.v.ctx.state === 'running' && timer === undefined) sleep();
    }
  }
  function retry(): void {
    const c = graph?.v.ctx;
    if (!c || !enabled() || c.state === 'closed') return;
    // A resume requested on touch press may stay pending forever: ask again on release.
    if (c.state !== 'running') attempt(() => c.resume(), sync); else sync();
  }
  function update(): void {
    if (!graph || !host) return;
    if (timer !== undefined) host.clearTimeout(timer);
    timer = undefined;
    const { ctx, master } = graph.v;
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(enabled() ? 1 : 0, t + 0.02);
    if (enabled()) retry();
    else {
      graph.score.pause();
      if (paused || ctx.state !== 'running') sleep(); else timer = host.setTimeout(sleep, 25);
    }
  }
  function dispose(): void {
    if (!graph) return;
    const { v, score } = graph;
    graph = undefined;
    if (timer !== undefined) host?.clearTimeout(timer);
    GESTURES.forEach((k) => host?.removeEventListener(k, retry, true));
    v.ctx.removeEventListener('statechange', sync);
    score.destroy();
    v.destroy();
    attempt(() => v.ctx.close());
  }

  return {
    /** Call from a user gesture. */
    unlock(): void {
      if (dead || !host) return;
      if (graph) { retry(); return; }
      const C = host.AudioContext ?? host.webkitAudioContext;
      if (!C) return;
      let c: AudioContext | undefined;
      try {
        const ctx = c = new C();
        const v = new Voices(ctx);
        graph = { v, score: build(v, host) };
        ctx.addEventListener('statechange', sync);
        GESTURES.forEach((k) => host.addEventListener(k, retry, true));
        update();
      } catch {
        if (graph) dispose(); else if (c) attempt(() => c!.close());
      }
    },
    /** The game's own sound object, only while it can be heard. */
    get score(): T | null { return audible() ? graph!.score : null; },
    /** The same object even while silent (for state such as intensity); null before unlock. */
    get silent(): T | null { return graph?.score ?? null; },
    get muted(): boolean { return muted; },
    setMuted(m: boolean): void { if (!dead && muted !== m) { muted = m; update(); } },
    suspend(): void { if (!dead && !paused) { paused = true; update(); } },
    resume(): void { if (!dead) { paused = false; update(); } },
    destroy(): void { dead = true; dispose(); },
  };
}
