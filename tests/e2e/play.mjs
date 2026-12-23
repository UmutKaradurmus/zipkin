// Tests of this game's own controls and rules, with real mouse, touch and keyboard input.
import assert from 'node:assert/strict';
import { open, openHost, pause, screen, snapshot, start, waitFor } from './helpers.mjs';

const PHONE = { width: 390, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

/** Lets real time run, so that real input reaches the simulation. */
async function dive(page, seed = 7919) {
  await start(page, 'endless', seed);
  await page.evaluate(() => window.__game.setManual(false));
}

async function deeper(page, from, by, what) {
  await waitFor(page, what, (y) => window.__game.snapshot().diver.y > y, from + by);
}

/** On a slow machine one frame can cover a whole shot, so its direction counts too: it stays after the spear is back. */
const shot = (page) => waitFor(page, 'the harpoon', () => {
  const { state, dx, dy } = window.__game.snapshot().spear;
  return state !== 'idle' || dx !== 0 || dy !== 1;
});

export default [
  {
    name: 'touch: a drag swims that way and a tap shoots',
    timeout: 25000,
    async run(ctx) {
      const { page } = ctx;
      await page.setViewport(PHONE);
      await open(ctx);
      await dive(page);
      const before = (await snapshot(page)).diver;
      const finger = await page.touchscreen.touchStart(150, 500);
      await finger.move(150, 530);
      await finger.move(150, 580);
      await deeper(page, before.y, 6, 'a dive by dragging');
      assert.equal((await snapshot(page)).spear.state, 'idle', 'a drag must not shoot');
      await finger.end();
      await pause(400);
      await page.touchscreen.tap(330, 420);
      await shot(page);
      const after = (await snapshot(page)).spear;
      assert.ok(after.dx > 0, 'the shot goes towards the tap');
    },
  },
  {
    name: 'mouse: holding follows the pointer and a click shoots',
    timeout: 25000,
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await dive(page);
      const before = (await snapshot(page)).diver;
      await page.mouse.move(480, 600);
      await page.mouse.down();
      await deeper(page, before.y, 6, 'a dive by holding the button');
      await page.mouse.up();
      assert.equal((await snapshot(page)).spear.state, 'idle', 'a long press must not shoot');
      await pause(300);
      await page.mouse.click(100, 320);
      await shot(page);
      assert.ok((await snapshot(page)).spear.dx < 0);
    },
  },
  {
    name: 'keyboard: arrows swim, Space shoots, Escape and P pause and the sea stands still',
    timeout: 25000,
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await dive(page);
      const before = (await snapshot(page)).diver;
      await page.keyboard.down('ArrowDown');
      await deeper(page, before.y, 8, 'a dive by arrow key');
      await page.keyboard.up('ArrowDown');
      await page.keyboard.press('Space');
      await shot(page);
      await page.keyboard.press('Escape');
      await screen(page, 'paused');
      const held = await snapshot(page);
      await pause(400);
      assert.equal((await snapshot(page)).ticks, held.ticks);
      await page.keyboard.press('KeyP');
      await screen(page, 'playing');
      await page.keyboard.press('KeyM');
      await page.keyboard.press('KeyP');
      await screen(page, 'paused');
      assert.ok(await page.$eval('#ui', (u) => u.textContent.includes('Sound: off')));
    },
  },
  {
    name: 'surfacing at the boat brings up the card, and an upgrade starts the next dive',
    timeout: 25000,
    async run(ctx) {
      const { page } = ctx;
      await page.setViewport(PHONE);
      await open(ctx);
      await start(page, 'endless', 7919);
      // Down with a real key held, then straight back up, ticked by hand.
      await page.keyboard.down('ArrowDown');
      await page.evaluate(() => window.__game.tick(120));
      await page.keyboard.up('ArrowDown');
      await page.keyboard.down('ArrowUp');
      await page.evaluate(() => window.__game.tick(400));
      await page.keyboard.up('ArrowUp');
      await page.waitForSelector('[data-act=choose]', { visible: true });
      assert.equal((await snapshot(page)).phase, 'choose');
      // A finger still tapping when the card appears must not pick anything.
      await page.$eval('[data-act=choose]', (b) => b.click());
      assert.equal((await snapshot(page)).dive, 0);
      await pause(600);
      await page.keyboard.press('Digit2');
      await waitFor(page, 'the second dive', () => window.__game.snapshot().dive === 1);
      const run = await snapshot(page);
      assert.equal(run.phase, 'dive');
      assert.equal(Object.values(run.upgrades).reduce((a, b) => a + b, 0), 1);
    },
  },
  {
    name: 'no shot from a long still press or a second finger that wandered',
    timeout: 25000,
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await dive(page);
      await page.mouse.move(480, 600);
      await page.mouse.down();
      await pause(220);
      await page.mouse.up();
      await pause(100);
      assert.equal((await snapshot(page)).spear.state, 'idle');
      // A reload comes with the switch to a touch screen.
      await page.setViewport(PHONE);
      await open(ctx);
      await dive(page);
      const first = await page.touchscreen.touchStart(150, 500);
      await first.move(150, 560);
      const second = await page.touchscreen.touchStart(300, 300);
      await second.move(200, 420);
      await second.end();
      await first.end();
      await pause(150);
      assert.equal((await snapshot(page)).spear.cooldown, 0);
      assert.equal((await snapshot(page)).spear.state, 'idle');
    },
  },
  {
    name: 'Space on the focused pause button pauses instead of shooting',
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await dive(page);
      await page.focus('[data-act=pause]');
      await page.keyboard.press('Space');
      await screen(page, 'paused');
      assert.equal((await snapshot(page)).spear.state, 'idle');
    },
  },
  {
    name: 'a lost canvas pauses the dive and comes back',
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await dive(page);
      await page.$eval('#game', (c) => c.dispatchEvent(new Event('contextlost')));
      await screen(page, 'paused');
      await page.click('[data-act=resume]');
      assert.equal(await page.evaluate(() => window.__game.screen), 'paused');
      await page.$eval('#game', (c) => c.dispatchEvent(new Event('contextrestored')));
      await page.click('[data-act=resume]');
      await screen(page, 'playing');
    },
  },
  {
    name: 'a finished day survives an interruption and a reload until it is saved, and a closed day is not offered',
    timeout: 30000,
    async run(ctx) {
      const { page } = ctx;
      let frame = await openHost(ctx, true);
      await start(frame, 'daily');
      await frame.evaluate(() => window.__game.autoplay());
      await screen(frame, 'result');
      await frame.evaluate(() => location.reload());
      await pause(300);
      frame = page.frames().find((f) => f.name() === 'game');
      await screen(frame, 'result');
      await page.evaluate(() => document.getElementById('game-frame').contentWindow.postMessage({ target: 'zipkin', type: 'host', leaderboard: true }, location.origin));
      await frame.waitForSelector('[data-act=submit]', { visible: true });
      // Two days later the daily board is closed: the button goes away by itself.
      await frame.evaluate(() => { const now = Date.now; Date.now = () => now() + 2 * 86_400_000; });
      await frame.waitForSelector('[data-act=submit]', { hidden: true });
      assert.equal(await page.evaluate(() => window.messages.filter((m) => m.type === 'submit').length), 0);
      await pause(600);
      await (await frame.waitForSelector('[data-act=menu]')).click();
      await screen(frame, 'menu');
      assert.equal(await frame.evaluate(() => localStorage.getItem('zipkin:pending')), 'null');
    },
  },
  {
    name: 'museum cards are large enough on a narrow phone',
    async run(ctx) {
      const { page } = ctx;
      await page.setViewport({ ...PHONE, width: 360, height: 640 });
      await open(ctx);
      await (await page.waitForSelector('[data-act=museum]')).click();
      await pause(600);
      const small = await page.$$eval('.zk-cell', (cells) => cells.map((c) => c.getBoundingClientRect()).filter((r) => r.width < 46 || r.height < 46 || r.right > innerWidth).length);
      assert.equal(small, 0);
    },
  },
  {
    name: 'the museum, help and language work from the menu, and the choice is kept',
    async run(ctx) {
      const { page } = ctx;
      await page.setViewport(PHONE);
      await open(ctx);
      await (await page.waitForSelector('[data-act=museum]')).click();
      assert.equal((await page.$$('.zk-cell')).length, 30);
      await page.keyboard.press('Escape');
      await page.waitForSelector('.zk-museum', { hidden: true });
      await (await page.waitForSelector('[data-act=help]')).click();
      await page.waitForSelector('.zk-help', { visible: true });
      await page.keyboard.press('Escape');
      const buttons = await page.$$('.zk-chips button');
      await buttons[buttons.length - 1].click();
      await waitFor(page, 'Turkish', () => document.documentElement.lang === 'tr' && document.body.textContent.includes('Dalış günü'));
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('zipkin:save')).lang), 'tr');
    },
  },
];
