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

  // Strings already crossed, harmlessly, then the rival starts rising.
  assert.strictEqual(await page.evaluate(() => {
    reset(); state = 'play'; spawnIn = 1e9; kite.y = 300; kite.vy = 100;
    rivals.push({ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: Math.PI / 2, touching: true, cut: false });
    step();
    return state;
  }), 'over', 'rival turns rising while crossed: run ends');

  // A player who is always falling is cut by the first or second rival to reach them.
  assert.strictEqual(await page.evaluate(() => {
    let survived = 0;
    for (let n = 0; n < 300; n++) {
      reset(); state = 'play';
      const met = new Set();
      for (let i = 0; i < 3600 && state === 'play' && met.size <= 2; i++) {
        held = false; kite.y = 300; kite.vy = 100;
        step();
        rivals.forEach(r => r.touching && met.add(r));
      }
      if (state !== 'over') survived++;
    }
    return survived;
  }), 0, 'falling player is cut');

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

  // Dropping below the rooftop line ends the run.
  assert.deepStrictEqual(await page.evaluate(() => {
    reset(); state = 'play'; spawnIn = 1e9; held = false;
    for (let i = 0; i < 600 && state === 'play'; i++) step();
    return [state, hit, kite.y > ROOF, kite.y < ROOF + 5];
  }), ['over', null, true, true], 'roof ends the run');

  // It then flutters down, even if the button is held, and the next press restarts.
  const y0 = await page.evaluate(() => { held = true; return kite.y; });
  await page.waitForTimeout(400);
  assert(await page.evaluate(y => kite.y > y + 20 && kite.x !== KITE_X, y0), 'flutters down');
  await page.keyboard.press('Space');
  assert.deepStrictEqual(await page.evaluate(() => [state, kite.x, kite.y < ROOF]), ['play', 200, true], 'restart mid-flutter');

  // A cut kite spins away after the run ends.
  await page.evaluate(() => { reset(); state = 'over'; hit = { x: 100, y: 400 }; });
  await page.waitForTimeout(300);
  assert(await page.evaluate(() => kite.spin > 1 && kite.y > 320), 'cut kite spins away');

  await page.evaluate(() => { reset(); state = 'over'; score = 3; hit = { x: 0, y: 0 }; });
  await page.keyboard.down('Space');
  assert.deepStrictEqual(await page.evaluate(() => [state, score, held]), ['play', 0, true], 'restart on one press');
  await page.keyboard.up('Space');
  assert.strictEqual(await page.evaluate(() => held), false, 'release');

  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log('all checks passed');
})().catch(e => { console.error(e.message); process.exit(1); });
