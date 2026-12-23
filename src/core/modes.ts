/** Leaderboards of this game. `id` goes into the run record. */
export const MODES: readonly { id: string; daily: boolean }[] = [
  { id: 'endless', daily: false },
  { id: 'daily', daily: true },
];
