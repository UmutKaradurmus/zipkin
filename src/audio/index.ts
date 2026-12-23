/**
 * Sound, all synthesised: cicadas and gulls in the air, a muffled rumble under water, slow pads and santur-like
 * plucks in a Hijaz-tinged scale, and small wooden and watery noises for what happens.
 */
import type { Event } from '../core/sim';
import { createAudioShell, type AudioHost, type Score } from './shell';
import type { Voices } from './voices';

export interface Scene { depth: number; submerged: boolean; breath: number; menu: boolean; diving: boolean }

/** D, E flat, F sharp, G, A, B flat, C over two octaves. */
const SCALE = [146.8, 155.6, 185, 196, 220, 233.1, 261.6, 293.7, 311.1, 370, 392, 440, 466.2, 523.3, 587.3];
const CHORDS = [[0, 2, 4], [3, 5, 7], [1, 3, 5], [0, 4, 7]];

/** A step of the scale, however far a run of finds climbs. */
const note = (i: number): number => SCALE[Math.max(0, Math.min(SCALE.length - 1, i))]!;

export class Sea implements Score {
  private timer: number | undefined;
  private next = 0;
  private beat = 0;
  private degree = 7;
  private scene: Scene = { depth: 0, submerged: false, breath: 1, menu: true, diving: false };
  private readonly nodes: AudioNode[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly under: GainNode;
  private readonly air: GainNode;
  private readonly cicada: GainNode;

  constructor(private readonly v: Voices, private readonly host: AudioHost) {
    const c = v.ctx;
    const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = noise.getChannelData(0);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      low = low * 0.96 + (Math.random() * 2 - 1) * 0.04;
      data[i] = low * 3 + (Math.random() * 2 - 1) * 0.08;
    }
    const bed = (type: BiquadFilterType, freq: number, q: number, lfoHz: number, depth: number): GainNode => {
      const source = c.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const swell = c.createGain();
      swell.gain.value = 1;
      const lfo = c.createOscillator();
      const amount = c.createGain();
      lfo.frequency.value = lfoHz;
      amount.gain.value = depth;
      lfo.connect(amount);
      amount.connect(swell.gain);
      const level = c.createGain();
      level.gain.value = 0;
      source.connect(filter);
      filter.connect(swell);
      swell.connect(level);
      level.connect(v.master);
      source.start();
      lfo.start();
      this.sources.push(source, lfo);
      this.nodes.push(source, filter, swell, lfo, amount, level);
      return level;
    };
    this.under = bed('lowpass', 260, 0.7, 0.13, 0.35);
    this.air = bed('bandpass', 620, 0.5, 0.17, 0.6);
    this.cicada = bed('bandpass', 5200, 9, 17, 0.9);
    this.mix();
  }

  private mix(): void {
    const t = this.v.ctx.currentTime;
    const { submerged, depth, menu } = this.scene;
    const up = !submerged || menu;
    this.under.gain.setTargetAtTime(up && !menu ? 0.03 : 0.12 + Math.min(0.08, depth / 4000), t, 0.25);
    this.air.gain.setTargetAtTime(up ? 0.05 : 0, t, 0.2);
    this.cicada.gain.setTargetAtTime(up ? 0.014 : 0, t, 0.3);
  }

  set(scene: Scene): void {
    const changed = scene.submerged !== this.scene.submerged || scene.menu !== this.scene.menu || Math.abs(scene.depth - this.scene.depth) > 40;
    if (changed) { this.scene = { ...scene }; this.mix(); } else { this.scene.breath = scene.breath; this.scene.diving = scene.diving; }
  }

  start(): void {
    if (this.timer !== undefined) return;
    this.next = this.v.ctx.currentTime + 0.1;
    this.timer = this.host.setInterval(() => this.schedule(), 120);
  }
  pause(): void {
    if (this.timer !== undefined) this.host.clearInterval(this.timer);
    this.timer = undefined;
  }
  destroy(): void {
    this.pause();
    for (const s of this.sources) { try { s.stop(); } catch { /* already stopped */ } }
    for (const n of this.nodes) n.disconnect();
  }

  private pluck(hz: number, level: number, delay: number): void {
    this.v.play(hz, level, 1.5, delay, hz, 0.004, 'triangle');
    this.v.play(hz * 2.003, level * 0.35, 0.8, delay, hz * 2.003, 0.004, 'sine');
  }

  private schedule(): void {
    const now = this.v.ctx.currentTime;
    if (this.next < now - 1) this.next = now + 0.05;
    while (this.next < now + 0.35) {
      const at = Math.max(0, this.next - now);
      const step = this.beat % 32;
      const bar = Math.floor(this.beat / 32);
      const deep = this.scene.submerged && !this.scene.menu;
      if (step === 0) {
        for (const d of CHORDS[bar % CHORDS.length]!) this.v.play(SCALE[d]! / (deep ? 2 : 1), 0.018, 10, at, SCALE[d]! / (deep ? 2 : 1), 2.5, 'sine');
      }
      // A wandering phrase every other pair of bars; rests are part of it.
      if (bar % 4 !== 3 && step % 4 === 0 && Math.random() < (deep ? 0.28 : 0.55)) {
        this.degree = Math.max(3, Math.min(SCALE.length - 1, this.degree + Math.floor(Math.random() * 5) - 2));
        const hz = SCALE[this.degree]!;
        this.pluck(hz, deep ? 0.022 : 0.035, at);
        if (Math.random() < 0.2) this.pluck(hz, 0.016, at + 0.14);
      }
      // Heartbeat when the air runs short.
      if (this.scene.diving && this.scene.breath < 0.28 && step % (this.scene.breath < 0.12 ? 3 : 4) === 0) {
        this.v.play(62, 0.2, 0.16, at, 44);
        this.v.play(55, 0.13, 0.16, at + 0.17, 40);
      }
      // Gulls over the harbour.
      if (!deep && step % 8 === 5 && Math.random() < 0.12) {
        for (let i = 0; i < 3; i++) this.v.play(1250 - i * 60, 0.012, 0.22, at + i * 0.27, 820, 0.05, 'triangle');
      }
      this.next += 0.3;
      this.beat++;
    }
  }

  event(e: Event): void {
    const p = (hz: number, level: number, length: number, delay = 0, end = hz, attack = 0.006, wave: OscillatorType | 'noise' = 'sine'): void => this.v.play(hz, level, length, delay, end, attack, wave);
    switch (e.type) {
      case 'fire': p(1800, 0.14, 0.18, 0, 500, 0.003, 'noise'); p(180, 0.12, 0.22, 0, 90, 0.003, 'triangle'); break;
      case 'clank': p(520, 0.07, 0.25, 0, 500, 0.002, 'triangle'); p(1130, 0.04, 0.15); break;
      case 'hook': p(240, 0.16, 0.18, 0, 140, 0.004, 'triangle'); this.pluck(SCALE[9]!, 0.05, 0.03); break;
      case 'load': for (let i = 0; i < 2 + Math.min(3, e.combo); i++) this.pluck(note(7 + i * 2), 0.06, i * 0.09); break;
      case 'bank': for (let i = 0; i < Math.min(6, e.count + 2); i++) { this.pluck(SCALE[[0, 4, 7, 9, 11, 14][i]!]!, 0.07, 0.1 + i * 0.13); p(3200, 0.018, 0.1, 0.1 + i * 0.13, 3000, 0.002, 'triangle'); } break;
      case 'set': case 'legend': for (let i = 0; i < 5; i++) this.pluck(SCALE[[7, 9, 11, 14, 11][i]!]! , 0.06, 0.55 + i * 0.11); break;
      case 'splashIn': p(900, 0.18, 0.5, 0, 200, 0.01, 'noise'); break;
      case 'splashOut': p(600, 0.16, 0.45, 0, 1600, 0.02, 'noise'); p(1500, 0.1, 0.7, 0.2, 900, 0.12, 'noise'); break;
      case 'air': p(1100, 0.12, 0.6, 0, 1700, 0.1, 'noise'); for (let i = 0; i < 5; i++) p(380 + i * 90, 0.05, 0.12, i * 0.07, 800 + i * 90); break;
      case 'startle': p(700, 0.07, 0.25, 0, 260, 0.004, 'triangle'); this.bubbles(3); break;
      case 'sting': p(230, 0.14, 0.35, 0, 120, 0.004, 'sawtooth'); this.bubbles(6); break;
      case 'bite': p(130, 0.2, 0.3, 0, 60, 0.002, 'square'); p(2500, 0.1, 0.12, 0, 800, 0.002, 'noise'); break;
      case 'prick': p(900, 0.08, 0.2, 0, 300, 0.002, 'sawtooth'); break;
      case 'drop': p(500, 0.09, 0.5, 0, 150, 0.01, 'triangle'); break;
      case 'netFull': case 'tangle': p(150, 0.12, 0.18, 0, 120, 0.004, 'triangle'); p(150, 0.1, 0.18, 0.16, 110, 0.004, 'triangle'); break;
      case 'lowBreath': p(440, 0.09, 0.3, 0, 415, 0.02, 'triangle'); p(440, 0.09, 0.3, 0.36, 415, 0.02, 'triangle'); break;
      case 'blackout': p(220, 0.14, 1.8, 0, 55, 0.05, 'sine'); this.bubbles(10); break;
      case 'bell': this.bell(0); this.bell(0.45); break;
      case 'recall': this.bell(0); this.bell(0.3); this.bell(0.6); this.bubbles(8); break;
      case 'diveEnd': break;
    }
  }

  /** The boat's bell, heard through the water. */
  private bell(delay: number): void {
    this.v.play(880, 0.09, 1.3, delay, 872, 0.003, 'sine');
    this.v.play(2112, 0.035, 0.7, delay, 2100, 0.003, 'sine');
    this.v.play(1318, 0.03, 0.9, delay, 1310, 0.003, 'triangle');
  }

  bubbles(n: number): void {
    for (let i = 0; i < n; i++) {
      const hz = 300 + Math.random() * 500;
      this.v.play(hz, 0.028, 0.09, i * 0.055 + Math.random() * 0.03, hz * 1.9, 0.008, 'sine');
    }
  }

  /** A breath out under water, or the gasp at the top. */
  breathe(): void {
    if (this.scene.submerged) this.bubbles(4); else this.v.play(800, 0.05, 0.8, 0, 500, 0.3, 'noise');
  }

  ui(): void {
    this.pluck(SCALE[11]!, 0.04, 0);
    this.v.play(1400, 0.03, 0.05, 0, 900, 0.002, 'noise');
  }
}

export function createAudio() {
  const shell = createAudioShell((v, host) => new Sea(v, host));
  return Object.assign(shell, {
    events(events: readonly Event[]): void {
      const sea = shell.score;
      if (sea) for (const e of events) sea.event(e);
    },
  });
}
