// Writes dist-verify/sample-run.json: a recorded bot run of the first non-daily mode. Hosts use it to test their score API.
// src/core/bot.ts must export playBot(mode, seed) → { score, data: Uint8Array }.
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true } });
try {
  const { playBot } = await server.ssrLoadModule('/src/core/bot.ts');
  const { MODES } = await server.ssrLoadModule('/src/core/modes.ts');
  const { replay, RULES_VERSION } = await server.ssrLoadModule('/src/core/replay.ts');
  const mode = MODES.find((m) => !m.daily).id;
  const seed = 20261223;
  const run = playBot(mode, seed);
  if (replay(mode, seed, run.data)?.score !== run.score || run.score <= 0) throw new Error('The bot run does not replay to its score');
  const data = Buffer.from(run.data).toString('base64');
  writeFileSync('dist-verify/sample-run.json', `${JSON.stringify({ rules: RULES_VERSION, mode, day: null, seed, score: run.score, data })}\n`);
  console.log(`sample run: score ${run.score}, ${data.length} base64 characters`);
} finally { await server.close(); }
