# Contributing

Issues and small, focused pull requests are welcome.

- Run `npm run check` and `npm run test:e2e -- --build` before sending a change.
- `src/core` must stay deterministic: no DOM, no clock, no `Math.random`, trigonometry only from `math.ts`.
- A change that can alter a run raises `RULES_VERSION` in `src/core/replay.ts`.
- Texts exist in English and Turkish; change both.
