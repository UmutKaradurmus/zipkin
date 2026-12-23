import { describe, expect, it } from 'vitest';
import { Sea } from '../../src/audio';
import type { Voices } from '../../src/audio/voices';

describe('sound', () => {
  it('has a note for any run of finds', () => {
    const played: number[] = [];
    // A stand-in audio graph: every node accepts every call.
    const node = (): unknown => {
      const n: unknown = new Proxy(function () {}, {
        get: (_t, key) => (key === 'getChannelData' ? () => new Float32Array(16) : key === 'sampleRate' ? 8 : key === 'currentTime' || key === 'value' ? 0 : n),
        apply: () => n,
        set: () => true,
      });
      return n;
    };
    const voices = { ctx: node(), master: node(), play: (hz: number) => played.push(hz) } as unknown as Voices;
    const sea = new Sea(voices, {} as never);
    for (let combo = 0; combo < 12; combo++) sea.event({ type: 'load', kind: 0, value: 1, combo });
    sea.event({ type: 'bank', value: 1, count: 30 });
    expect(played.length).toBeGreaterThan(30);
    expect(played.every((hz) => Number.isFinite(hz) && hz > 0)).toBe(true);
  });
});
