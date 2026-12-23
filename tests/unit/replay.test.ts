import { describe, expect, it } from 'vitest';
import { playBot, playOn, type Skill } from '../../src/core/bot';
import { dailySeed } from '../../src/core/daily';
import { CHOOSE, MAX_RECORDING, MAX_TICKS, Recorder, replay } from '../../src/core/replay';
import { createRng, int, next } from '../../src/core/rng';
import { canFire, FIRE_COOLDOWN, createRun, depthMetres, moveCode, step, choose } from '../../src/core/sim';

describe('replay', () => {
  it('recomputes what was played, for every kind of diver', () => {
    for (const skill of ['weak', 'average', 'good'] as Skill[]) {
      for (const seed of [1, 77, 4_000_000_000]) {
        const run = createRun(seed);
        const recorder = new Recorder();
        playOn(run, recorder, skill);
        const data = recorder.finish();
        expect(run.phase).toBe('over');
        expect(run.score).toBeGreaterThan(0);
        expect(data.length).toBeLessThan(12_000);
        expect(replay('endless', seed, data)).toEqual({ score: run.score, reached: depthMetres(run.deepest), won: run.won, ticks: run.ticks });
      }
    }
  });

  it('works for the daily seed', () => {
    const seed = dailySeed('2026-12-23');
    const { score, data } = playBot('daily', seed);
    expect(replay('daily', seed, data)?.score).toBe(score);
  });

  it('holds even the most restless honest run', () => {
    // A new heading every third tick and a shot at every chance, for the longest possible day.
    const run = createRun(5);
    const recorder = new Recorder();
    const rng = createRng(8);
    let move = 0;
    let fires = 0;
    while (run.phase !== 'over') {
      if (run.phase === 'choose') { choose(run, 0); recorder.choose(0); continue; }
      // Stay near the surface so that no dive ends early.
      if (run.ticks % 3 === 0) move = moveCode((run.ticks % 6 ? 0 : 128) + int(rng, 4), 15);
      // A shot at every single chance, as tapping without pause would give.
      const fire = canFire(run) ? 64 + int(rng, 128) : -1;
      if (fire >= 0) fires++;
      step(run, move, fire);
      recorder.tick(move, fire);
    }
    const data = recorder.finish();
    expect(run.ticks).toBeGreaterThan(MAX_TICKS * 0.95);
    expect(fires).toBeGreaterThan(1000);
    // Even if every record took its largest form the bound holds: see MAX_RECORDING.
    expect((MAX_TICKS / 3) * 3 + (MAX_TICKS / FIRE_COOLDOWN) * 8 + 16).toBeLessThan(MAX_RECORDING);
    expect(data.length).toBeLessThan(MAX_RECORDING);
    expect(replay('endless', 5, data)?.ticks).toBe(run.ticks);
  });

  it('rejects anything that is not a whole honest day', () => {
    const { data } = playBot('endless', 42);
    expect(replay('nope', 42, data)).toBeNull();
    expect(replay('endless', -1, data)).toBeNull();
    expect(replay('endless', 1.5, data)).toBeNull();
    expect(replay('endless', 42, new Uint8Array())).toBeNull();
    expect(replay('endless', 42, data.slice(0, data.length >> 1))).toBeNull();
    expect(replay('endless', 42, Uint8Array.from([...data, 2, 0]))).toBeNull();
    expect(replay('endless', 42, new Uint8Array(MAX_RECORDING + 1))).toBeNull();
    expect(replay('endless', 42, data, () => true)).toBeNull();
    for (const bad of [[0, 0], [2, 3 << 4], [3, 0, 200, 3], [255, 255, 255, 255, 255, 255], [4, (CHOOSE & 127) | 128, CHOOSE >> 7]]) {
      expect(replay('endless', 42, Uint8Array.from(bad))).toBeNull();
    }
  });

  it('refuses a shot the gun could not have made', () => {
    const recorder = new Recorder();
    recorder.tick(0, 64);
    recorder.tick(0, 64);
    const { data } = playBot('endless', 9);
    expect(replay('endless', 9, Uint8Array.from([...recorder.finish(), ...data]))).toBeNull();
  });

  it('refuses a number that overflows 32 bits', () => {
    const { data } = playBot('endless', 9);
    expect(replay('endless', 9, data)).not.toBeNull();
    expect(data[0]).toBeLessThan(128);
    expect(replay('endless', 9, Uint8Array.from([data[0]! | 128, 128, 128, 128, 16, ...data.slice(1)]))).toBeNull();
  });

  it('survives garbage and tampering without throwing', () => {
    const { data } = playBot('endless', 9);
    const rng = createRng(99);
    for (let n = 0; n < 150; n++) {
      const bytes = n % 2 ? data.slice() : new Uint8Array(1 + int(rng, 300));
      if (n % 2) for (let k = 0; k < 4; k++) bytes[int(rng, bytes.length)] = int(rng, 256);
      else for (let i = 0; i < bytes.length; i++) bytes[i] = int(rng, next(rng) < 0.5 ? 8 : 256);
      const out = replay('endless', 9, bytes);
      if (out) expect(Number.isInteger(out.score) && out.score >= 0).toBe(true);
    }
  });
});
