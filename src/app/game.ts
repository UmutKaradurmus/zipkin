import { createAudio } from '../audio';
import type { Lang, RunRecord, Screen, TestHook } from '../contracts';
import { playOn } from '../core/bot';
import { dailySeed } from '../core/daily';
import { KINDS, SETS } from '../core/items';
import { MODES } from '../core/modes';
import { MAX_RECORDING, Recorder, replay, RULES_VERSION } from '../core/replay';
import { canFire, capacity, choose, createRun, depthMetres, load, LOW_BREATH, maxBreath, step, type Run } from '../core/sim';
import { BOAT_X, clearLine } from '../core/world';
import { createRenderer, type Renderer, type View } from '../render';
import { createUi, type MenuState, type ResultState } from '../ui';
import type { Key } from '../ui/strings';
import { fromBase64, toBase64 } from './base64';
import { createControls } from './controls';
import { createEmbed } from './embed';
import { Accumulator } from './loop';
import { parseParams, randomSeed } from './params';
import { QualityController } from './quality';
import { createStore } from './store';

/** The scores of a day are still taken a little after midnight UTC. */
const GRACE_MS = 55 * 60_000;
/** A browser that threw the picture away gets this long to give it back. */
const RESTORE_MS = 6000;
/** A moment to watch the net come aboard before the card appears. */
const AFTER_DIVE = 1.3;

export interface Game { destroy(): void }

interface Saved { best: number; dailyDay: string; dailyBest: number; museum: string[]; muted: boolean; calm: boolean | null; lang: Lang | null; learned: string[] }

export function createGame(canvas: HTMLCanvasElement, root: HTMLElement): Game {
  const params = parseParams(location.search);
  const store = createStore(() => window.localStorage);
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const saved = load_();

  let lang: Lang = params.lang ?? saved.lang ?? (navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en');
  let calm = saved.calm ?? systemMotion.matches;
  let screen: Screen = 'menu';
  let run: Run | null = null;
  let recorder = new Recorder();
  let mode = MODES[0]!.id;
  let day: string | null = null;
  let seed = 0;
  let lastRecord: RunRecord | null = null;
  /** The finished day beat the best so far. */
  let record = false;
  let hostLeaderboard = false;
  let hostPaused = false;
  let manual = false;
  let destroyed = false;
  let frameId = 0;
  let last = 0;
  /** Counts down after a dive ended, before the card or the result. */
  let after = 0;
  let between = false;
  let dirty = true;
  let tip: Key | null = null;
  let tipFor = 0;
  let breathFor = 0;
  let skip = false;
  let lost = false;
  let lostTimer = 0;
  /** What the result on screen was last told. */
  let offered = false;

  /** The bay behind the menu. */
  const backdrop = createRun(params.seed ?? 1964);
  const view: View = { scene: 'menu', paused: false, stick: null, lag: { x: 0, y: 0 } };
  /** Where the diver was a tick ago. */
  const before = { x: 0, y: 0 };
  const clock = new Accumulator();
  const quality = new QualityController(params.quality ?? (coarse ? 1 : 2));
  const audio = createAudio();
  audio.setMuted(saved.muted);
  let renderer: Renderer | null = null;

  function load_(): Saved {
    const raw = store.read('save');
    const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    const count = (x: unknown): number => (typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 1e9 ? x : 0);
    const list = (x: unknown): string[] => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string'))].slice(0, 80) : []);
    return {
      best: count(r.best), dailyDay: typeof r.dailyDay === 'string' ? r.dailyDay : '', dailyBest: count(r.dailyBest),
      museum: list(r.museum).filter((id) => KINDS.some((k) => k.id === id)), learned: list(r.learned),
      muted: r.muted === true, calm: typeof r.calm === 'boolean' ? r.calm : null, lang: r.lang === 'tr' || r.lang === 'en' ? r.lang : null,
    };
  }
  const save = (): void => store.write('save', saved);

  const ui = createUi(root, {
    play: () => begin('endless', params.seed ?? randomSeed()),
    daily: () => begin('daily', 0),
    again: () => begin(mode, randomSeed()),
    pause: () => pause(),
    resume: () => resume(),
    menu: () => toMenu(),
    choose: (k) => pick(k),
    submit: () => {
      // The day may have closed while the result stood on screen.
      if (!canSubmit()) { ui.setSubmittable(false); return; }
      post({ source: 'zipkin', type: 'submit', ...lastRecord! });
      forget();
    },
    toggleMute: () => mute(!audio.muted, true),
    toggleMotion: () => { calm = !calm; saved.calm = calm; save(); applyMotion(); },
    lang: (l) => { lang = l; saved.lang = l; save(); ui.setLang(l); label(); },
    click: () => { audio.unlock(); audio.score?.ui(); },
  }, { lang, muted: saved.muted, reducedMotion: calm, icon: (kind, size) => renderer!.icon(kind, size) });

  const controls = createControls(canvas, {
    playing: () => screen === 'playing' && !between && run?.phase === 'dive',
    diver: () => renderer!.toScreen(run!.diver.x, run!.diver.y),
    key: (action) => {
      if (action === 'mute') mute(!audio.muted, true);
      else if (action === 'pause') {
        if (ui.closeSheet()) return;
        if (screen === 'paused') resume(); else pause();
      } else if (between && screen === 'playing') pick(Number(action.slice(4)) - 1);
    },
  }, signal, coarse);

  function label(): void {
    canvas.tabIndex = -1;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', ui.seaLabel());
  }

  function applyMotion(): void { renderer?.setCalm(calm); ui.setReducedMotion(calm); dirty = true; }

  function mute(on: boolean, persist: boolean): void {
    audio.setMuted(on);
    ui.setMuted(on);
    if (persist) { saved.muted = on; save(); }
  }

  function menuState(): MenuState {
    return { best: saved.best, dailyBest: saved.dailyDay === utcDay() ? saved.dailyBest : 0, museum: saved.museum };
  }

  // ---- Screens ----
  function go(next: Screen, state?: Parameters<typeof ui.setScreen>[1]): void {
    screen = next;
    hostPaused = false;
    controls.reset();
    clock.reset();
    dirty = true;
    tip = null;
    view.scene = next === 'menu' ? 'menu' : 'dive';
    view.lag.x = view.lag.y = 0;
    view.paused = next === 'paused';
    if (next === 'paused') audio.suspend(); else if (!document.hidden) audio.resume();
    if (next === 'playing') quality.restart();
    ui.setScreen(next, state);
    if (next === 'playing') canvas.focus({ preventScroll: true });
  }

  function toMenu(): void {
    if (screen === 'result') forget();
    run = null;
    lastRecord = null;
    between = false;
    renderer?.setRun(backdrop);
    go('menu', { menu: menuState() });
  }

  function pause(): void {
    if (screen !== 'playing' || !run) return;
    // A finished day has nothing to pause: an interruption goes straight to what was earned.
    if (run.phase === 'over') showAfterDive(run);
    else go('paused');
  }
  function resume(): void {
    if (screen !== 'paused' || lost) return;
    go('playing');
    if (between) ui.setBetween(run);
  }

  // ---- A day of diving ----
  function begin(nextMode: string, nextSeed: number): void {
    if (screen === 'result') forget();
    // Inside an iframe, key events only arrive once the frame has focus.
    window.focus();
    audio.unlock();
    mode = MODES.some((m) => m.id === nextMode) ? nextMode : MODES[0]!.id;
    day = MODES.find((m) => m.id === mode)!.daily ? utcDay() : null;
    seed = day ? dailySeed(day) : nextSeed >>> 0;
    run = createRun(seed);
    recorder = new Recorder();
    lastRecord = null;
    after = 0;
    before.x = run.diver.x;
    before.y = run.diver.y;
    between = false;
    tipFor = breathFor = 0;
    renderer?.setRun(run);
    ui.reset();
    ui.setBetween(null);
    go('playing');
    ui.updateHud(run);
  }

  function learn(id: string): void {
    if (saved.learned.includes(id)) return;
    saved.learned.push(id);
    save();
  }

  function flashTip(key: Key, seconds = 3.2): void { tip = key; tipFor = seconds; }

  /** One tick, exactly as recorded. */
  function advance(r: Run, move: number, fire: number): void {
    if (fire >= 0 && !canFire(r)) fire = -1;
    step(r, move, fire);
    recorder.tick(move, fire);
    if (r.events.length) react(r);
  }

  function react(r: Run): void {
    renderer?.consume(r, r.events);
    audio.events(r.events);
    for (const e of r.events) {
      if (e.type === 'load') { learn('hook'); if (!saved.learned.includes('home')) flashTip('tipHome', 5); else if (e.combo > 0 && !saved.learned.includes('combo')) { learn('combo'); flashTip('comboTip'); } }
      else if (e.type === 'air') flashTip('tipAir');
      else if (e.type === 'recall') flashTip('diveLate');
      else if (e.type === 'netFull') flashTip('tipFull');
      else if (e.type === 'drop') flashTip('tipDrop');
      else if (e.type === 'startle') flashTip('tipStartle');
      else if (e.type === 'tangle') flashTip('tipNet');
      else if (e.type === 'bank') {
        learn('home');
        // Kept at once: closing the tab during the celebration must not lose it.
        for (const c of r.summary!.banked) {
          const id = KINDS[c.kind]!.id;
          if (!saved.museum.includes(id)) saved.museum.push(id);
        }
        save();
      } else if (e.type === 'diveEnd') diveEnded(r);
    }
  }

  function diveEnded(r: Run): void {
    controls.reset();
    tip = null;
    tipFor = 0;
    after = AFTER_DIVE;
    if (r.phase === 'over') finish(r);
  }

  /** The day is over: keep what was earned right away, show it after a moment. */
  function finish(r: Run): void {
    const bytes = recorder.finish();
    lastRecord = r.score > 0 && bytes.length <= MAX_RECORDING ? { rules: RULES_VERSION, mode, day, seed, score: r.score, data: toBase64(bytes) } : null;
    record = r.score > (day ? (saved.dailyDay === day ? saved.dailyBest : 0) : saved.best);
    if (day) {
      if (saved.dailyDay !== day) { saved.dailyDay = day; saved.dailyBest = 0; }
      saved.dailyBest = Math.max(saved.dailyBest, r.score);
    } else saved.best = Math.max(saved.best, r.score);
    save();
    if (lastRecord) store.write('pending', { mode, day, seed, data: lastRecord.data, found: r.found, sets: r.sets, record });
    else forget();
    post({ source: 'zipkin', type: 'gameover', score: r.score });
  }

  /** The finished day has been saved, put aside or has expired. */
  function forget(): void { store.write('pending', null); }

  const fresh = (d: string | null): boolean => d === null || [utcDay(), utcDay(Date.now() - GRACE_MS)].includes(d);

  /** A finished day that was never saved: the tab closed over it. Nothing stored is trusted without replaying it. */
  function recover(): ResultState | null {
    const p = store.read('pending') as Partial<Record<string, unknown>> | null;
    if (typeof p !== 'object' || p === null) return null;
    const m = MODES.find((x) => x.id === p.mode);
    const d = typeof p.day === 'string' ? p.day : null;
    if (!m || m.daily !== (d !== null) || !fresh(d) || typeof p.seed !== 'number' || typeof p.data !== 'string' || (d && p.seed !== dailySeed(d))) { forget(); return null; }
    const got = replay(m.id, p.seed, fromBase64(p.data));
    if (!got || got.score <= 0) { forget(); return null; }
    mode = m.id;
    day = d;
    seed = p.seed;
    lastRecord = { rules: RULES_VERSION, mode, day, seed, score: got.score, data: p.data };
    const found = Array.isArray(p.found) ? p.found.filter((k): k is number => Number.isInteger(k) && KINDS[k as number] !== undefined).slice(0, 100) : [];
    const sets = Array.isArray(p.sets) ? SETS.map((s) => s.id).filter((id) => (p.sets as unknown[]).includes(id)) : [];
    return { score: got.score, deepest: got.reached, found, sets, won: got.won, record: p.record === true, submittable: canSubmit(), daily: day !== null };
  }

  function canSubmit(): boolean {
    return hostLeaderboard && lastRecord !== null && fresh(lastRecord.day);
  }

  function result(r: Run): ResultState {
    offered = canSubmit();
    return { score: r.score, deepest: depthMetres(r.deepest), found: r.found, sets: r.sets, won: r.won, record: record && r.score > 0, submittable: offered, daily: day !== null };
  }

  function showAfterDive(r: Run): void {
    after = 0;
    if (r.phase === 'over') go('result', { result: result(r) });
    else if (r.phase === 'choose') {
      between = true;
      controls.reset();
      ui.setTip(null);
      ui.setBetween(r);
    }
  }

  function pick(k: number): void {
    if (!run || !between || screen !== 'playing' || !choose(run, k)) return;
    recorder.choose(k);
    between = false;
    after = 0;
    before.x = run.diver.x;
    before.y = run.diver.y;
    clock.reset();
    controls.reset();
    ui.setBetween(null);
    ui.updateHud(run);
    renderer?.setRun(run);
    canvas.focus({ preventScroll: true });
  }

  // ---- Time ----
  function currentTip(r: Run, dt: number): Key | null {
    if (r.phase !== 'dive') return null;
    if (tipFor > 0) { tipFor -= dt; return tip; }
    const d = r.diver;
    if (r.breath < LOW_BREATH && r.submerged) return 'tipBreath';
    if ((r.wet || r.cargo.length) && d.y < 3 && Math.abs(d.x - BOAT_X) > 12) return 'tipBoat';
    if (r.cargo.length && load(r) >= capacity(r.upgrades)) return 'tipFull';
    if (!saved.learned.includes('move')) {
      if (d.y > 10) learn('move');
      return controls.kind === 'keys' ? 'tipMoveKeys' : controls.kind === 'mouse' ? 'tipMoveMouse' : 'tipMove';
    }
    if (!saved.learned.includes('hook') && r.spear.state === 'idle' && r.world.items.some((i) => !i.taken && Math.hypot(i.x - d.x, i.y - d.y) < 12 && clearLine(r.world, d.x, d.y, i.x, i.y))) return 'tipHook';
    return null;
  }

  function frame(now: number): void {
    frameId = requestAnimationFrame(frame);
    const dt = Math.min(1, Math.max(0, (now - last) / 1000));
    // Behind a panel half the frames are enough.
    skip = !skip && screen !== 'playing';
    if (skip) return;
    last = now;
    try { tickFrame(dt); } catch (err) {
      cancelAnimationFrame(frameId);
      go('crashed');
      audio.suspend();
      throw err;
    }
  }

  function tickFrame(dt: number): void {
    if (lost) return;
    if (screen === 'result' && canSubmit() !== offered) { offered = canSubmit(); ui.setSubmittable(offered); }
    const r = renderer!;
    const current = run ?? backdrop;
    if (screen === 'playing' && run) {
      const live = run;
      if (!manual && !between) {
        const share = clock.advance(dt, () => {
          if (live.phase !== 'dive' && live.phase !== 'blackout') return false;
          before.x = live.diver.x;
          before.y = live.diver.y;
          const input = controls.read(live);
          advance(live, input.move, input.fire);
          return true;
        });
        const moving = live.phase === 'dive' || live.phase === 'blackout';
        view.lag.x = moving ? (live.diver.x - before.x) * (1 - share) : 0;
        view.lag.y = moving ? (live.diver.y - before.y) * (1 - share) : 0;
      }
      if (after > 0 && (after -= manual ? 1 : dt) <= 0) showAfterDive(live);
      if (screen === ('playing' as Screen) && !between) {
        ui.updateHud(live);
        ui.setTip(currentTip(live, dt));
        breathFor += dt;
        if (breathFor > 4.2) { breathFor = 0; audio.score?.breathe(); }
        if (quality.frame(dt)) { r.setQuality(quality.level); r.resize(innerWidth, innerHeight, devicePixelRatio || 1); }
      }
    }
    audio.score?.set({
      menu: screen === 'menu', depth: current.diver.y, submerged: screen !== 'menu' && current.submerged,
      breath: current.breath / maxBreath(current.upgrades), diving: screen === 'playing' && !between && current.phase === 'dive',
    });
    view.stick = screen === 'playing' ? controls.stick : null;
    // A covered sea need not be painted again and again.
    if (screen === 'paused' && !dirty) return;
    dirty = false;
    r.render(current, dt, view);
  }

  // ---- Page ----
  const post = createEmbed(window, (m) => {
    if (m.type === 'host') hostLeaderboard = m.leaderboard;
    else if (m.type === 'mute') mute(m.muted, false);
    else if (m.type === 'pause') { if (screen === 'playing') { pause(); hostPaused = screen === ('paused' as Screen); } }
    else if (hostPaused && !document.hidden) resume();
  }, signal);

  const away = (): void => { pause(); controls.reset(); };
  // Not prevented: for a 2D canvas that would forbid the browser to give it back.
  canvas.addEventListener('contextlost', () => {
    lost = true;
    away();
    lostTimer = window.setTimeout(() => go('crashed'), RESTORE_MS);
  }, { signal });
  canvas.addEventListener('contextrestored', () => {
    window.clearTimeout(lostTimer);
    lost = false;
    renderer?.restore();
    renderer?.resize(innerWidth, innerHeight, devicePixelRatio || 1);
    dirty = true;
  }, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { away(); audio.suspend(); } else if (screen !== 'paused' && screen !== 'crashed') audio.resume();
  }, { signal });
  window.addEventListener('blur', away, { signal });
  window.addEventListener('pagehide', away, { signal });
  for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => audio.unlock(), { signal });
  window.addEventListener('resize', () => {
    renderer?.resize(innerWidth, innerHeight, devicePixelRatio || 1);
    dirty = true;
  }, { signal });
  systemMotion.addEventListener('change', () => {
    if (saved.calm === null) { calm = systemMotion.matches; applyMotion(); }
  }, { signal });

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(frameId);
    lifetime.abort();
    audio.destroy();
    ui.destroy();
    renderer?.destroy();
    delete window.__game;
  }

  try {
    renderer = createRenderer(canvas);
  } catch (err) {
    console.error(err);
    screen = 'unsupported';
    ui.setScreen('unsupported');
    return { destroy };
  }
  renderer.setQuality(quality.level);
  renderer.setCalm(calm);
  renderer.resize(innerWidth, innerHeight, devicePixelRatio || 1);
  renderer.setRun(backdrop);
  label();
  go('menu', { menu: menuState() });
  const unsaved = recover();
  if (unsaved) {
    offered = unsaved.submittable;
    go('result', { result: unsaved, menu: menuState() });
  }

  if (params.test) {
    const hook: TestHook = {
      get screen() { return screen; },
      snapshot: () => (run ? structuredClone({ ...run, world: run.world, between }) : null),
      setManual: (on) => { manual = on; },
      start: (m, s) => begin(m, s ?? randomSeed()),
      tick: (n) => {
        if (!run || screen !== 'playing') return;
        for (let i = 0; i < n && !between && (run.phase === 'dive' || run.phase === 'blackout'); i++) {
          const input = controls.read(run);
          advance(run, input.move, input.fire);
        }
        if (after > 0) showAfterDive(run);
        if (run && !between) ui.updateHud(run);
      },
      autoplay: () => {
        if (!run || (screen !== 'playing' && screen !== 'paused') || run.phase === 'over') return;
        if (screen === 'paused') go('playing');
        playOn(run, recorder);
        between = false;
        ui.setBetween(null);
        finish(run);
        go('result', { result: result(run) });
      },
    };
    window.__game = hook;
  }

  last = performance.now();
  frameId = requestAnimationFrame(frame);
  post({ source: 'zipkin', type: 'ready' });
  return { destroy };
}

function utcDay(at = Date.now()): string {
  return new Date(at).toISOString().slice(0, 10);
}
