/**
 * Entry of the server-side verifier (npm run build:verify). It must export exactly this:
 *   RULES_VERSION: number            raised with every change that can alter a run
 *   MAX_RECORDING: number            longest accepted recording in bytes
 *   MODES                            see core/modes.ts
 *   dailySeed(day)                   see core/daily.ts
 *   replay(mode, seed, data, cancelled?) → { score, reached, won, ticks } | null
 *     null for anything malformed, too long or unfinished. Never throws, never hangs. All results are whole numbers >= 0 (won: boolean).
 */
export { dailySeed } from './core/daily';
export { MODES } from './core/modes';
export { MAX_RECORDING, replay, RULES_VERSION } from './core/replay';
