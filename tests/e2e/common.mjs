// Behaviour every game of this family shares. Game-specific tests live in play.mjs.
import assert from 'node:assert/strict';
import { capture, open, openHost, pause, screen, start, waitFor } from './helpers.mjs';

const verifier = () => import('../../dist-verify/zipkin-verify.js');
const { MODES } = await verifier();
const send = (page, message, from = 'main') => (from === 'main' ? page.mainFrame() : page.frames().find((f) => f.name() === 'sibling'))
  .evaluate((m) => { window.parent.document.getElementById('game-frame').contentWindow.postMessage(m, location.origin); }, message);
const VIEWS = [
  ['desktop', 'en', { width: 1280, height: 760 }],
  ['phone', 'tr', { width: 390, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['small', 'tr', { width: 360, height: 600, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['landscape', 'tr', { width: 740, height: 360, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
];

export default [
  ...MODES.map(({ id, daily }) => ({
    name: `${id}: a finished run is submitted and replays to the same score`,
    timeout: 25000,
    async run(ctx) {
      const { page } = ctx;
      const frame = await openHost(ctx, true);
      await start(frame, id, 77);
      await frame.evaluate(() => window.__game.autoplay());
      await screen(frame, 'result');
      await pause(700);
      await (await frame.waitForSelector('[data-act=submit]', { visible: true })).click();
      await waitFor(page, 'submit message', () => window.messages.some((m) => m.type === 'submit'));
      const run = await page.evaluate(() => window.messages.find((m) => m.type === 'submit'));
      const { dailySeed, replay, RULES_VERSION } = await verifier();
      assert.equal(run.mode, id);
      assert.equal(run.rules, RULES_VERSION);
      assert.equal(run.seed, daily ? dailySeed(run.day) : 77);
      const again = replay(run.mode, run.seed, new Uint8Array(Buffer.from(run.data, 'base64')));
      assert.ok(again && again.score > 0 && again.score === run.score, JSON.stringify([run.score, again]));
      assert.deepEqual((await page.evaluate(() => window.messages.filter((m) => m.type !== 'submit').map((m) => m.type))), ['ready', 'gameover']);
    },
  })),
  {
    name: 'no save button without a leaderboard',
    timeout: 25000,
    async run(ctx) {
      await open(ctx);
      await start(ctx.page, MODES[0].id, 5);
      await ctx.page.evaluate(() => window.__game.autoplay());
      await screen(ctx.page, 'result');
      assert.equal(await ctx.page.$eval('#ui', (u) => [...u.querySelectorAll('[data-act=submit]')].some((b) => b.offsetParent)), false);
    },
  },
  {
    name: 'host commands: only the parent, only this game; blur pauses',
    async run(ctx) {
      const { page } = ctx;
      const frame = await openHost(ctx, false);
      await start(frame, MODES[0].id, 3);
      await send(page, { target: 'zipkin', type: 'pause' }, 'sibling');
      await send(page, { target: 'other', type: 'pause' });
      await pause(200);
      assert.equal(await frame.evaluate(() => window.__game.screen), 'playing');
      await send(page, { target: 'zipkin', type: 'pause' });
      await screen(frame, 'paused');
      await send(page, { target: 'zipkin', type: 'resume' });
      await screen(frame, 'playing');
      await frame.evaluate(() => window.dispatchEvent(new Event('blur')));
      await screen(frame, 'paused');
      await (await frame.waitForSelector('[data-act=resume]', { visible: true })).click();
      await screen(frame, 'playing');
    },
  },
  ...VIEWS.map(([name, lang, viewport]) => ({
    name: `${name}: every screen draws, fits and has large enough buttons`,
    timeout: 30000,
    async run(ctx) {
      const { page, artifacts } = ctx;
      await page.setViewport(viewport);
      await open(ctx, { lang });
      assert.equal(await page.$eval('html', (h) => h.lang), lang);
      const check = async (where) => {
        const bad = await page.evaluate(() => [...document.querySelectorAll('#ui button')].filter((b) => b.offsetParent && !b.disabled).map((b) => [b, b.getBoundingClientRect()])
          .filter(([, r]) => r.width < 44 || r.height < 44 || r.left < -1 || r.right > innerWidth + 1).map(([b, r]) => `${b.textContent || b.getAttribute('aria-label')} ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)}`));
        assert.deepEqual(bad, [], `Buttons too small or outside the screen on ${where}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} is wider than the screen`);
      };
      await pause(900);
      await check('menu');
      await capture(page, artifacts, `${name}-menu`);
      await (await page.waitForSelector('[data-act=play]', { visible: true })).click();
      await screen(page, 'playing');
      await pause(1800);
      await check('playing');
      await capture(page, artifacts, `${name}-play`);
      await page.keyboard.press('Escape');
      await screen(page, 'paused');
      await pause(300);
      await check('paused');
      await capture(page, artifacts, `${name}-paused`);
      await start(page, MODES[0].id, 11);
      await page.evaluate(() => window.__game.autoplay());
      await screen(page, 'result');
      await pause(900);
      await check('result');
      await capture(page, artifacts, `${name}-result`);
    },
  })),
  {
    name: 'blocked storage does not stop the game, sound waits for a gesture',
    async run(ctx) {
      const { page } = ctx;
      await page.evaluateOnNewDocument(() => {
        Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });
        window.contexts = [];
        const Native = window.AudioContext;
        window.AudioContext = class extends Native { constructor(...a) { super(...a); window.contexts.push(this); } };
      });
      await open(ctx);
      assert.equal(await page.evaluate(() => window.contexts.length), 0);
      await (await page.waitForSelector('[data-act=play]', { visible: true })).click();
      await screen(page, 'playing');
      await waitFor(page, 'running sound', () => window.contexts[0]?.state === 'running');
    },
  },
];
