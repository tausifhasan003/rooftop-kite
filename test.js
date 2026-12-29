// Run: node test.js   (needs Playwright + Chromium)
const { chromium } = require('playwright');
const assert = require('assert');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + __dirname + '/index.html');

  // One physics step with a rival whose string already overlaps mine.
  const duel = (meRising, rivalRising) => page.evaluate(([me, them]) => {
    reset();
    state = 'play'; spawnIn = 1e9; held = me; kite.y = 300; kite.vy = me ? -100 : 100;
    rivals.push({ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: them ? Math.PI / 2 : 0, touching: false, cut: false });
    step();
    return { state, score };
  }, [meRising, rivalRising]);

  assert.deepStrictEqual(await duel(true, false), { state: 'play', score: 1 }, 'I rise: cut');
  assert.deepStrictEqual(await duel(false, true), { state: 'over', score: 0 }, 'rival rises: run ends');
  assert.deepStrictEqual(await duel(false, false), { state: 'play', score: 0 }, 'both falling: nothing');
  assert.deepStrictEqual(await duel(true, true), { state: 'play', score: 1 }, 'both rising: I win the tie');

  assert.strictEqual(await page.evaluate(() => {
    reset(); state = 'play'; spawnIn = 1e9; held = true;
    for (let i = 0; i < 600; i++) step();
    return kite.vy;
  }), 0, 'holding at the ceiling is not rising');

  assert.strictEqual(await page.evaluate(() => {
    let missed = 0;
    for (let n = 0; n < 200; n++) {
      reset(); state = 'play'; spawnIn = 1e9;
      rivals.push(makeRival());
      let touched = false;
      for (let i = 0; i < 1200 && rivals.length && state === 'play'; i++) {
        held = kite.y > 300; // hover mid-screen
        step();
        touched = touched || rivals.some(r => r.touching);
      }
      if (!touched && state === 'play' && score === 0) missed++;
    }
    return missed;
  }), 0, 'every rival reaches my string');

  await page.evaluate(() => { reset(); state = 'over'; score = 3; hit = { x: 0, y: 0 }; });
  await page.keyboard.down('Space');
  assert.deepStrictEqual(await page.evaluate(() => [state, score, held]), ['play', 0, true], 'restart on one press');
  await page.keyboard.up('Space');
  assert.strictEqual(await page.evaluate(() => held), false, 'release');

  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log('all checks passed');
})().catch(e => { console.error(e.message); process.exit(1); });
