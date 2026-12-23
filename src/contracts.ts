/** What the page around the game, the server and the tests rely on. Extend freely; do not change what is here. */
export type Lang = 'tr' | 'en';
export type Quality = 0 | 1 | 2;
export type Screen = 'menu' | 'playing' | 'paused' | 'result' | 'unsupported' | 'crashed';

/** Everything a server needs to replay a run. `score` is only for display: never trust it. */
export interface RunRecord {
  rules: number;
  /** One of MODES in src/core/modes.ts. */
  mode: string;
  /** UTC day for daily modes, else null. */
  day: string | null;
  seed: number;
  score: number;
  /** Base64 of the recorded inputs. */
  data: string;
}

/** postMessage contract with the embedding page. */
export type EmbedInMessage =
  | { target: 'zipkin'; type: 'pause' | 'resume' }
  | { target: 'zipkin'; type: 'mute'; muted: boolean }
  /** Sent by the host in reply to 'ready' when it can take scores. */
  | { target: 'zipkin'; type: 'host'; leaderboard: boolean };
export type EmbedOutMessage =
  | { source: 'zipkin'; type: 'ready' }
  | { source: 'zipkin'; type: 'gameover'; score: number }
  | ({ source: 'zipkin'; type: 'submit' } & RunRecord);

/** `window.__game`, present only with `?test=1`. */
export interface TestHook {
  readonly screen: Screen;
  /** Structured clone of the current run, or null in the menu. */
  snapshot(): unknown;
  /** While on, real time does not advance the simulation. */
  setManual(on: boolean): void;
  /** Starts a run directly. Daily modes ignore `seed` and use today's. */
  start(mode: string, seed?: number): void;
  tick(n: number): void;
  /** Lets a simple bot play the current run to its end through the same path as real input, so that the recording is valid. Score must be > 0. */
  autoplay(): void;
}
declare global {
  interface Window { __game?: TestHook }
}
