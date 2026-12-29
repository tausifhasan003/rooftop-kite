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
    rivals.push({ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: them ? Math.PI / 2 : 0, cut: false });
    step();
    return { state, score };
  }, [meRising, rivalRising]);

  assert.deepStrictEqual(await duel(true, false), { state: 'play', score: 1 }, 'I rise: cut');
  assert.deepStrictEqual(await duel(false, true), { state: 'over', score: 0 }, 'rival rises: run ends');
  assert.deepStrictEqual(await duel(false, false), { state: 'play', score: 0 }, 'both falling: nothing');
  assert.deepStrictEqual(await duel(true, true), { state: 'play', score: 1 }, 'both rising: I win the tie');

  // Strings already crossed, harmlessly, then the rival starts rising.
  assert.strictEqual(await page.evaluate(() => {
    reset(); state = 'play'; spawnIn = 1e9; held = false; kite.y = 300; kite.vy = 100;
    rivals.push({ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: Math.PI / 2, cut: false });
    step();
    return state;
  }), 'over', 'rival turns rising while crossed: run ends');

  // Rising at any time while crossed cuts the rival, even if the first touch was while falling.
  assert.deepStrictEqual(await page.evaluate(() => {
    const meet = (atTopUsed) => {
      reset(); held = false; state = 'play'; spawnIn = 1e9; kite.y = 300; kite.vy = 100;
      rivals.push({ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: 0, cut: false });
      step(); // first touch: I am falling, so is the rival
      const first = [state, score];
      if (atTopUsed) { kite.y = TOP; kite.vy = 0; held = true; atTop = 1; } else press();
      for (let i = 0; i < 12; i++) step();
      const seen = [...first, state, score, rivals[0].cut];
      release();
      return seen;
    };
    return { later: meet(false), ceilingUsedUp: meet(true) };
  }), { later: ['play', 0, 'play', 1, true], ceilingUsedUp: ['play', 0, 'play', 0, false] }, 'cut at any time while crossed');

  // A player who is always falling is cut by the first or second rival to reach them.
  assert.strictEqual(await page.evaluate(() => {
    let survived = 0;
    for (let n = 0; n < 300; n++) {
      reset(); state = 'play';
      const met = new Set();
      for (let i = 0; i < 3600 && state === 'play' && met.size <= 2; i++) {
        held = false; kite.y = 300; kite.vy = 100;
        step();
        rivals.forEach(r => intersect(ANCHOR, kite, anchorOf(r), r) && met.add(r));
      }
      if (state !== 'over') survived++;
    }
    return survived;
  }), 0, 'falling player is cut');

  assert.strictEqual(await page.evaluate(() => {
    reset(); state = 'play'; spawnIn = 1e9; held = true;
    for (let i = 0; i < 600; i++) step();
    held = false;
    return kite.vy;
  }), 0, 'the ceiling stops the kite');

  assert.strictEqual(await page.evaluate(() => {
    let missed = 0;
    for (let n = 0; n < 200; n++) {
      reset(); state = 'play'; spawnIn = 1e9;
      rivals.push(makeRival());
      let touched = false;
      for (let i = 0; i < 1200 && rivals.length && state === 'play'; i++) {
        held = kite.y > 300; // hover mid-screen
        step();
        touched = touched || rivals.some(r => intersect(ANCHOR, kite, anchorOf(r), r));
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

  // Text drawn on screen right now.
  const shown = () => page.evaluate(() => {
    const said = [], fill = ctx.fillText;
    ctx.fillText = t => said.push(String(t));
    draw();
    ctx.fillText = fill;
    return said;
  });
  // One step into a rising rival's string.
  const die = (hold, y, vy, used = 0) => page.evaluate(([hold, y, vy, used]) => {
    reset(); state = 'play'; spawnIn = 1e9; held = hold; kite.y = y; kite.vy = vy; atTop = used;
    rivals.push({ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: Math.PI / 2, cut: false });
    step();
  }, [hold, y, vy, used]);
  const at = () => page.evaluate(() => [state, kite.x, kite.y, clock]);

  await page.evaluate(() => reset());
  assert((await shown()).includes('Hold to be rising when strings cross'), 'hint before the first run');

  await die(true, 70, 0, 1); // held too long at the top
  assert((await shown()).includes("You weren't rising, rival was rising"), 'reason at the top');

  // Cut while falling: frozen for half a second, reason shown, a press does not skip it.
  await die(false, 300, 100);
  const frozenAt = await at();
  assert((await shown()).includes('You were falling, rival was rising'), 'reason');
  await page.waitForTimeout(250);
  await page.keyboard.press('Space');
  assert.deepStrictEqual(await at(), frozenAt, 'frozen at the crossing');
  await page.waitForTimeout(500);
  assert(await page.evaluate(() => kite.spin > 0), 'animation resumes');
  await page.keyboard.press('Space');
  assert.strictEqual((await at())[0], 'play', 'restart after the freeze');

  // A cut kite spins away after the run ends.
  await page.evaluate(() => { reset(); state = 'over'; hit = { x: 100, y: 400 }; });
  await page.waitForTimeout(300);
  assert(await page.evaluate(() => kite.spin > 1 && kite.y > 320), 'cut kite spins away');

  await page.evaluate(() => { reset(); state = 'over'; score = 3; hit = { x: 0, y: 0 }; });
  await page.keyboard.down('Space');
  assert.deepStrictEqual(await page.evaluate(() => [state, score, held]), ['play', 0, true], 'restart on one press');
  await page.keyboard.up('Space');
  assert.strictEqual(await page.evaluate(() => held), false, 'release');

  // Holding counts as rising from the instant of the press, even while momentum still drops the kite.
  assert.deepStrictEqual(await page.evaluate(() => {
    reset(); state = 'play'; spawnIn = 1e9; held = true; kite.y = 300; kite.vy = MAX_V;
    rivals.push({ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: Math.PI / 2, cut: false });
    step();
    return [state, score, kite.vy > 0];
  }), ['play', 1, true], 'holding is rising');

  // At the ceiling a hold is worth half a second; only a 0.2s release earns it again.
  assert.deepStrictEqual(await page.evaluate(() => {
    reset(); held = false; state = 'play'; spawnIn = 1e9; kite.y = TOP; press();
    const after = seconds => { for (let i = 0; i < Math.round(seconds * 120); i++) step(); return rising(); };
    const let_go = seconds => { release(); after(seconds); press(); };
    const seen = { allowance: after(0.45), usedUp: after(0.1) };
    press(); seen.secondFinger = after(0.02);
    release(); press(); seen.instantFlick = after(0.02);
    let_go(0.19); seen.climbingBackBelowTop = after(0.01); seen.shortRelease = after(0.5);
    let_go(0.21); seen.longRelease = after(0.4); seen.usedUpAgain = after(0.4);
    release();
    return seen;
  }), { allowance: true, usedUp: false, secondFinger: false, instantFlick: false,
        climbingBackBelowTop: true, shortRelease: false, longRelease: true, usedUpAgain: false });

  // No warning blink below the ceiling.
  assert.strictEqual(await page.evaluate(() => {
    reset(); state = 'play'; spawnIn = 1e9; held = true; kite.y = TOP + 10; atTop = 0.6;
    let colour; const paint = drawKite;
    drawKite = (k, c, ...rest) => { if (k === kite) colour = c; paint(k, c, ...rest); };
    const seen = [];
    for (atTop of [0.26, 0.6, 0.67]) { draw(); seen.push(colour); }
    drawKite = paint; held = false;
    return seen.join();
  }), '#ffd23f,#ffd23f,#ffd23f', 'blink only at the ceiling');

  // The kite blinks white just before it turns blue.
  assert.deepStrictEqual(await page.evaluate(() => [0.1, 0.26, 0.35, 0.42, 0.6].map(seconds => {
    reset(); state = 'play'; spawnIn = 1e9; held = true; kite.y = TOP; atTop = seconds;
    let colour; const paint = drawKite;
    drawKite = (k, c, ...rest) => { if (k === kite) colour = c; paint(k, c, ...rest); };
    draw(); drawKite = paint; held = false;
    return colour;
  })), ['#ffd23f', '#ffffff', '#ffd23f', '#ffffff', '#4fc3f7'], 'flash before blue');

  assert.deepStrictEqual(await page.evaluate(() => {
    const notCut = [];
    for (let n = 0; n < 200; n++) {
      reset(); held = false; press();
      for (let i = 0; i < 120 * 60 && state === 'play'; i++) step();
      if (!(state === 'over' && hit)) notCut.push(n);
    }
    held = false;
    return notCut;
  }), [], 'holding for a whole run without releasing ends in a cut');

  // Variety: swing centres spread over the whole usable sky, gaps and the first arrival vary.
  const spread = await page.evaluate(() => {
    const rivalsMade = Array.from({ length: 5000 }, makeRival);
    const random = Math.random;
    const at = v => {
      Math.random = () => v;
      reset(); const first = spawnIn;
      state = 'play'; elapsed = 40; spawnIn = 0; step();
      return [first, spawnIn / gapFactor(elapsed)].map(n => +n.toFixed(2));
    };
    const [shortest, longest] = [at(0), at(0.999999)];
    Math.random = random;
    return {
      top: Math.min(...rivalsMade.map(r => r.base - r.amp)), bottom: Math.max(...rivalsMade.map(r => r.base + r.amp)),
      highest: Math.min(...rivalsMade.map(r => r.base)), lowest: Math.max(...rivalsMade.map(r => r.base)),
      shortest, longest,
    };
  });
  assert(spread.top >= 60 && spread.bottom <= 480, `swings stay in the sky: ${spread.top} to ${spread.bottom}`);
  assert(spread.highest < 110 && spread.lowest > 430, `centres vary widely: ${spread.highest} to ${spread.lowest}`);
  assert.deepStrictEqual([spread.shortest, spread.longest], [[0.3, 1.9], [1.2, 3.5]], 'first arrival and gaps vary');

  // Difficulty ramp. Math.random is fixed at 0.5: base speed 75, base gap 2.7s.
  const rivalAt = t => page.evaluate(t => {
    const random = Math.random; Math.random = () => 0.5;
    reset(); state = 'play'; elapsed = t; spawnIn = 0; step();
    Math.random = random;
    return [+rivals[0].vx.toFixed(3), +spawnIn.toFixed(3)];
  }, t);
  const expected = n => [+(75 * (1 + 0.05 * n)).toFixed(3), +(2.7 * (1 - 0.05 * n)).toFixed(3)];
  // The first 30s are gentler: 30% slower and 50% longer gaps at the start, easing away.
  for (const [t, speed, gap] of [[0, 52.5, 4.05], [15, 63.75, 3.375], [20, 70.875, 2.993]]) {
    const got = await rivalAt(t); // measured one physics step after t, hence the tolerance
    assert(Math.abs(got[0] - speed) < 0.02 && Math.abs(got[1] - gap) < 0.002, `easy start at ${t}s: ${got}`);
  }
  for (const [t, n] of [[30, 1], [34.9, 1], [35, 2], [50, 3], [65, 4], [80, 5], [95, 6], [110, 7]]) {
    assert.deepStrictEqual(await rivalAt(t), expected(n), `ramp at ${t}s`);
  }
  let last = [0, Infinity];
  for (let t = 0; t <= 130; t += 0.5) {
    const now = await rivalAt(t);
    assert(now[0] >= last[0] && now[1] <= last[1], `never gets easier again, at ${t}s`);
    last = now;
  }
  for (const t of [119, 120, 125, 600]) assert.deepStrictEqual(await rivalAt(t), expected(7), `cap at ${t}s`);

  assert.deepStrictEqual(await page.evaluate(() => {
    reset();
    const before = elapsed;
    state = 'play'; spawnIn = 1e9; held = false;
    for (let i = 0; i < 60; i++) step();
    return [before, +elapsed.toFixed(3)];
  }), [0, 0.5], 'only play time counts');

  await page.evaluate(() => { reset(); elapsed = 200; state = 'over'; });
  await page.keyboard.press('Space');
  assert(await page.evaluate(() => elapsed < 1 && level(elapsed) === 0), 'restart resets the difficulty');

  // Fairness: search for any way through, changing the button at most every 0.2s.
  await page.evaluate(() => {
    let seed;
    Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    window.reseed = n => { seed = n; };
    const snap = () => ({ kite: { ...kite }, rivals: rivals.map(r => ({ ...r })), score, spawnIn, elapsed, seed, held, atTop, offFor });
    const load = s => {
      kite = { ...s.kite }; rivals = s.rivals.map(r => ({ ...r }));
      ({ score, spawnIn, elapsed, seed, held, atTop, offFor } = s); state = 'play'; frozen = 0;
    };
    window.survives = seconds => {
      let paths = [snap()];
      for (let n = 0; n < seconds * 5; n++) {
        const next = new Map();
        for (const path of paths) for (const hold of [true, false]) {
          load(path); if (hold) press(); else release();
          for (let i = 0; i < 24 && state === 'play'; i++) step();
          if (state !== 'play') continue;
          const key = [Math.round(kite.y / 15), Math.round(kite.vy / 60), score, held, Math.round(atTop * 5), Math.round(offFor * 10)].join();
          if (!next.has(key)) next.set(key, snap());
        }
        paths = [...next.values()]
          .sort((a, b) => b.score - a.score || Math.abs(a.kite.y - 300) - Math.abs(b.kite.y - 300))
          .slice(0, 40);
        if (!paths.length) return false;
      }
      return true;
    };
  });

  // The search must be able to say no: at the top (not rising), already crossed by a rising rival.
  assert.strictEqual(await page.evaluate(() => {
    reset(); reseed(1); state = 'play'; spawnIn = 1e9; kite.y = TOP; held = true; atTop = 1;
    rivals.push({ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: Math.PI / 2, cut: false });
    return survives(2);
  }), false, 'search detects a hopeless position');

  assert.deepStrictEqual(await page.evaluate(() => {
    const stuck = [];
    for (let n = 1; n <= 40; n++) {
      for (const y of [90, 300, 470]) for (const vy of [-220, 0, 220]) {
        reset(); reseed(n * 7919); state = 'play'; elapsed = 120; spawnIn = 1e9;
        rivals.push(makeRival()); kite.y = y; kite.vy = vy;
        if (!survives(8)) stuck.push({ n, y, vy });
      }
    }
    return stuck;
  }), [], 'every fastest rival can be beaten from any position');

  // The awkward cases at top speed: extreme heights, alone and in pairs at the shortest gap.
  assert.deepStrictEqual(await page.evaluate(() => {
    const speed = 90 * speedFactor(RAMP_END), gap = 1.9 * gapFactor(RAMP_END);
    const rival = (high, amp, w, t, behind = 0) => {
      const base = high ? 60 + amp : 480 - amp;
      return { x: W + 30 + speed * behind, base, y: base, vy: 0, vx: speed, amp, w, t, cut: false };
    };
    const stuck = [];
    const tryOut = (make, y, vy, label) => {
      reseed(1); reset(); state = 'play'; elapsed = RAMP_END; spawnIn = 1e9;
      rivals.push(...make()); kite.y = y; kite.vy = vy;
      if (!survives(10)) stuck.push(label);
    };
    for (const high of [true, false]) for (const amp of [40, 90]) for (const w of [1.5, 3]) {
      for (let t = 0; t < 6; t++) for (const y of [90, 300, 470]) for (const vy of [-220, 0, 220]) {
        tryOut(() => [rival(high, amp, w, t)], y, vy, ['one', high, amp, w, t, y, vy].join());
      }
    }
    for (const first of [true, false]) for (const second of [true, false]) {
      for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) for (const y of [90, 300, 470]) {
        tryOut(() => [rival(first, 90, 3, a), rival(second, 90, 3, b, gap)], y, 0, ['two', first, second, a, b, y].join());
      }
    }
    for (let n = 1; n <= 300; n++) {
      reseed(n * 15485863);
      const pair = [makeRival(), makeRival()];
      pair.forEach((r, i) => { r.vx = speed; r.x += speed * gap * i; });
      tryOut(() => pair.map(r => ({ ...r })), 300, 0, 'random ' + n);
    }
    return stuck;
  }), [], 'extreme and close rivals can always be beaten or avoided');

  assert.deepStrictEqual(await page.evaluate(() => {
    const stuck = [];
    for (let n = 1; n <= 10; n++) {
      reseed(n * 104729); reset(); state = 'play';
      if (!survives(180) || elapsed < RAMP_END) stuck.push(n);
    }
    return stuck;
  }), [], 'whole games through the ramp and cap have a way through');

  // Sky: sunset, night from 10, dawn from 25, fading; restart goes back to sunset.
  const sky = () => page.evaluate(() => skyAt);
  const scoreAndWait = async (n, ms) => { await page.evaluate(n => { score = n; }, n); await page.waitForTimeout(ms); return sky(); };
  await page.evaluate(() => reset());
  assert.strictEqual(await scoreAndWait(9, 300), 0, 'sunset below 10');
  const mid = await scoreAndWait(10, 1200);
  assert(mid > 0.2 && mid < 0.8, `fading to night, not jumping: ${mid}`);
  assert.strictEqual(await scoreAndWait(10, 2400), 1, 'night');
  assert.strictEqual(await scoreAndWait(24, 300), 1, 'night below 25');
  assert.strictEqual(await scoreAndWait(25, 3600), 2, 'dawn');
  await page.evaluate(() => { state = 'over'; });
  await page.keyboard.press('Space');
  assert.strictEqual(await sky(), 0, 'restart is sunset');
  assert.deepStrictEqual(await page.evaluate(() => [0, 1, 2].map(n => skyColors(n).join())),
    await page.evaluate(() => SKIES.map(c => c.join())), 'each sky is reached exactly');

  // Readability: every colour stands out from the dark edge drawn around it, whatever the sky.
  const luminance = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ink = await page.evaluate(() => INK);
  for (const colour of ['#ffd23f', '#4fc3f7', '#ff5a4f', '#c9d0da', '#8a8a9c', '#d8d8e0', '#ffffff']) {
    assert((luminance(colour) + 0.05) / (luminance(ink) + 0.05) >= 4.5, `${colour} against its edge`);
  }
  assert.deepStrictEqual(await page.evaluate(() => {
    reset();
    const strokes = [], stroke = ctx.stroke;
    ctx.stroke = function () { strokes.push(this.strokeStyle); stroke.call(this); };
    string(ANCHOR, kite, 5, '#4fc3f7', 3);
    ctx.stroke = stroke;
    return strokes;
  }), [ink, '#4fc3f7'], 'strings have the edge');

  // My string starts in the flyer's hand: one point, both drawn and checked for cuts.
  const grip = await page.evaluate(() => {
    reset(); state = 'play'; spawnIn = 1e9; rivals.push(makeRival());
    let checked, drawn; const fists = [];
    const cross = intersect, cord = string, arc = ctx.arc;
    intersect = (a, ...rest) => { checked = a; return cross(a, ...rest); };
    string = (a, b, sag, colour, width) => { if (b === kite) drawn = a; cord(a, b, sag, colour, width); };
    ctx.arc = function (x, y, radius, ...rest) { if (radius === 4.5) fists.push({ x, y }); arc.call(this, x, y, radius, ...rest); };
    step(); draw();
    intersect = cross; string = cord; ctx.arc = arc;
    return { checked, drawn, held: fists.some(f => Math.hypot(f.x - checked.x, f.y - checked.y) <= 4.5), above: H - checked.y };
  });
  assert.deepStrictEqual(grip.drawn, grip.checked, 'drawn from the point that decides cuts');
  assert(grip.held && grip.above > 20, `that point is in the hand: ${JSON.stringify(grip)}`);
  assert.deepStrictEqual(await page.evaluate(() => {
    reset();
    const order = [], person = drawFlyer, kiteString = string;
    drawFlyer = (...args) => { order.push('flyer'); person(...args); };
    string = (...args) => { order.push('string'); kiteString(...args); };
    draw();
    drawFlyer = person; string = kiteString;
    return order;
  }), ['flyer', 'string'], 'drawn behind the string, so no crossing is ever hidden');

  // Kite-flyer animation: alternate tugs while holding, relaxed arms and a turning spool on release.
  const motion = await page.evaluate(() => {
    reset(); state = 'play'; held = false; Object.assign(flyer, { pose: 0, phase: 0, spool: 0 });
    const frames = [];
    const run = (seconds, hold) => {
      held = hold;
      for (let i = 0; i < seconds * 60; i++) {
        animateFlyer(1 / 60);
        frames.push({ hold, pose: flyer.pose, spool: flyer.spool, tilt: headTilt(), hands: handsOf() });
      }
    };
    run(0.5, false); run(1.2, true); run(0.5, false); run(0.1, true); run(0.1, false); run(0.3, true);
    held = false;
    let uncovered = 0;
    for (let pose = 0; pose <= 1; pose += 0.05) {
      for (let phase = 0; phase < 7; phase += 0.05) {
        Object.assign(flyer, { pose, phase });
        if (!handsOf().some(h => Math.hypot(h.x - ANCHOR.x, h.y - ANCHOR.y) <= 4.5)) uncovered++;
      }
    }
    return { frames, uncovered, grip: ANCHOR };
  });
  assert.strictEqual(motion.uncovered, 0, 'a hand always holds the point the string starts from');
  const jumps = motion.frames.slice(1).flatMap((f, i) =>
    f.hands.map((h, k) => Math.hypot(h.x - motion.frames[i].hands[k].x, h.y - motion.frames[i].hands[k].y)));
  assert(Math.max(...jumps) <= 2, `smooth: a hand moved ${Math.max(...jumps).toFixed(1)}px in one frame`);
  const pulling = motion.frames.slice(50, 102), resting = motion.frames.slice(130, 132)[0];
  for (const k of [0, 1]) {
    const back = pulling.map(f => motion.grip.x - f.hands[k].x);
    assert(Math.max(...back) > 7 && Math.min(...back) < 1, 'short tugs toward the chest');
    const tugs = back.filter((v, i) => i > 0 && i < back.length - 1 && v > back[i - 1] && v >= back[i + 1]).length;
    assert(tugs >= 2, `quick tugs, got ${tugs}`);
  }
  assert(pulling.some(f => Math.abs(f.hands[0].x - f.hands[1].x) > 6), 'hand over hand, not together');
  assert(pulling.every(f => f.tilt < -0.4 && f.spool === pulling[0].spool), 'looks up at the kite, spool still');
  assert(resting.pose < 0.05 && resting.tilt > -0.2, 'relaxed after release');
  assert(motion.frames[131].spool > motion.frames[110].spool + 1, 'spool turns as string goes out');

  await page.evaluate(() => { reset(); state = 'play'; spawnIn = 1e9; });
  await page.keyboard.down('Space');
  await page.waitForTimeout(400);
  assert(await page.evaluate(() => flyer.pose > 0.9), 'the game loop runs the animation');
  await page.keyboard.up('Space');
  await page.waitForTimeout(400);
  assert(await page.evaluate(() => flyer.pose < 0.1), 'and lets it relax');

  // Reactions: a hop on a cut, a slump when cut, neither in the way of the next run.
  await page.evaluate(() => {
    // Where the head is actually drawn, and whether a fist covers the string's starting point.
    window.drawnFlyer = () => {
      const arc = ctx.arc; let head, holding = false;
      ctx.arc = function (x, y, radius, ...rest) {
        const at = this.getTransform().transformPoint({ x, y });
        const wx = (at.x - offX) / scale, wy = (at.y - offY) / scale;
        if (radius === 6 && x === 0 && y === 0) head = wy;
        if (radius === 4.5 && Math.hypot(wx - ANCHOR.x, wy - ANCHOR.y) <= 4.5) holding = true;
        arc.call(this, x, y, radius, ...rest);
      };
      draw();
      ctx.arc = arc;
      return { head, holding };
    };
    window.watch = seconds => Array.from({ length: Math.round(seconds * 60) }, () => { react(1 / 60); return drawnFlyer(); });
    window.cutOne = () => {
      reset(); held = false; state = 'play'; spawnIn = 1e9; kite.y = 300; kite.vy = -100;
      react(0);
      rivals.push({ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: 0, cut: false });
      step();
    };
    window.getCut = () => { reset(); held = false; react(0); state = 'over'; hit = { x: 100, y: 400 }; };
  });
  const reactions = () => page.evaluate(() => {
    reset(); const still = drawnFlyer().head;
    cutOne(); const hop = watch(0.6).map(f => ({ up: still - f.head, holding: f.holding }));
    getCut(); const slump = watch(0.6).map(f => ({ down: f.head - still, holding: f.holding }));
    reset(); state = 'play'; state = 'over'; hit = null; const fall = watch(0.3).map(f => f.head - still);
    reset(); const after = drawnFlyer().head - still;
    return { score: 1, hop, slump, fall, after };
  });
  const moving = await reactions();
  const ups = moving.hop.map(f => f.up);
  assert(Math.max(...ups) > 5, `jumps on a cut: ${Math.max(...ups)}`);
  assert(ups.slice(24).every(u => Math.abs(u) < 0.01), 'and lands within 0.4s');
  assert(moving.slump[2].down < moving.slump[18].down && moving.slump[18].down > 3, 'slumps quickly, not instantly');
  assert([...moving.hop, ...moving.slump].every(f => f.holding), 'never lets go of the string');
  assert(moving.fall.every(d => Math.abs(d) < 0.01), 'no slump for hitting the roof');
  assert(Math.abs(moving.after) < 0.01, 'restart is upright at once');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const calmed = await reactions();
  assert(calmed.hop.every(f => Math.abs(f.up) < 0.01), 'reduced motion: no jump');
  assert(calmed.slump[0].down > 3 && calmed.slump.every(f => f.down === calmed.slump[0].down), 'reduced motion: still pose, no movement');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // In the running game the slump plays during the death freeze, and restart is no later than before.
  await page.evaluate(() => { getCut(); frozen = 0.5; });
  await page.waitForTimeout(350);
  assert(await page.evaluate(() => frozen > 0 && flyer.slump > 0.8), 'slumps while the crossing is shown');
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  assert.deepStrictEqual(await page.evaluate(() => [state, flyer.slump]), ['play', 0], 'restart at once');

  // Reduced motion: scenery, tails, tugs, spool and tumbling hold still; the game itself still moves.
  const moves = async reducedMotion => {
    await page.emulateMedia({ reducedMotion });
    await page.evaluate(() => { reset(); state = 'play'; spawnIn = 1e9; kite.y = 300; held = true; });
    await page.waitForTimeout(100);
    const look = () => page.evaluate(() => ({ clock, phase: flyer.phase, spool: flyer.spool, y: kite.y }));
    const a = await look(); await page.waitForTimeout(200);
    const b = await look();
    await page.evaluate(() => { held = false; }); await page.waitForTimeout(300);
    const c = await look();
    return page.evaluate(([a, b, c]) => {
      // Angles kites are drawn at, and colours of mine, in set situations.
      const drawn = () => {
        const list = [], paint = drawKite;
        drawKite = (k, colour, angle) => { list.push([+angle.toFixed(3), colour]); };
        draw(); drawKite = paint;
        return list;
      };
      reset(); state = 'over'; hit = { x: 100, y: 400 }; kite.spin = 2; kite.vy = 0;
      rivals.push({ x: 100, y: 300, vy: 0, w: 2, cut: true, spin: 3 });
      const tumbling = drawn().map(d => d[0]);
      reset(); state = 'over'; kite.y = ROOF + 30;
      const flutter = drawn()[0][0]; afterDeath(0.2); const sway = +(kite.x - KITE_X).toFixed(3), fell = kite.y > ROOF + 40;
      const warning = [0.26, 0.35, 0.42, 0.6].map(t => { reset(); state = 'play'; held = true; kite.y = TOP; atTop = t; return drawn()[0][1]; });
      reset(); held = false;
      return { scenery: b.clock - a.clock, tugs: b.phase - a.phase, spool: c.spool - b.spool, kiteMoved: b.y !== a.y, tumbling, flutter, sway, fell, warning };
    }, [a, b, c]);
  };
  const normal = await moves('no-preference');
  for (const key of ['scenery', 'tugs', 'spool']) assert(normal[key] > 0, `${key} moves normally`);
  assert.deepStrictEqual(normal.tumbling, [3, 2], 'cut kites spin normally');
  assert(normal.sway !== 0 && normal.flutter !== 0, 'flutters normally');
  assert.deepStrictEqual(await moves('reduce'), {
    scenery: 0, tugs: 0, spool: 0, kiteMoved: true, tumbling: [0, 0], flutter: 0, sway: 0, fell: true,
    warning: ['#ffffff', '#ffffff', '#ffffff', '#4fc3f7'], // steady, not blinking
  }, 'reduced motion');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Every screen: filled edge to edge, nothing stretched, same game, readable text.
  const SCREENS = [[390, 844], [820, 1180], [1180, 820], [800, 450], [1920, 1080]];
  const results = [];
  for (const [width, height] of SCREENS) {
    const size = `${width}x${height}`;
    const screen = await browser.newPage({ viewport: { width, height } });
    screen.on('pageerror', e => errors.push(e.message));
    await screen.goto('file://' + __dirname + '/index.html');
    const seen = await screen.evaluate(() => {
      reset(); draw();
      const paint = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
      const w = canvas.width - 1, h = canvas.height - 1;
      const filled = [[0, 0], [w, 0], [0, h], [w, h], [0, h >> 1], [w, h >> 1], [w >> 1, 0]].every(([x, y]) => paint(x, y) === 255);
      // Words in each situation: CSS size, and whether they stay on screen and off each other.
      const problems = [], fill = ctx.fillText, dpr = canvas.width / innerWidth;
      const read = (name, setup) => {
        reset(); for (const tip of TIPS) tip.left = null;
        setup();
        const boxes = [];
        ctx.fillText = function (s, x, y) {
          const m = this.measureText(s), t = this.getTransform(), px = parseFloat(this.font.match(/([\d.]+)px/)[1]) * t.a / dpr;
          if (px < 13.95) problems.push(`${name}: "${s}" is ${px.toFixed(1)}px`);
          const left = (x - m.width / 2) * t.a + t.e, right = (x + m.width / 2) * t.a + t.e;
          const top = (y - m.actualBoundingBoxAscent) * t.d + t.f, bottom = (y + m.actualBoundingBoxDescent) * t.d + t.f;
          if (left < 0 || right > canvas.width || top < 0 || bottom > canvas.height) problems.push(`${name}: "${s}" runs off screen`);
          for (const b of boxes) if (top < b.bottom && bottom > b.top) problems.push(`${name}: "${s}" overlaps "${b.s}"`);
          boxes.push({ s, top, bottom });
          fill.call(this, s, x, y);
        };
        draw();
        ctx.fillText = fill;
      };
      read('ready', () => {});
      read('lessons', () => { state = 'play'; beaten = true; for (const tip of TIPS) tip.left = 1; });
      for (const y of [300, 600]) read('cut at ' + y, () => { state = 'over'; beaten = true; hit = { x: 100, y }; });
      read('roof', () => { state = 'over'; kite.y = 520; });
      // The same seeded game, played by the same rule of thumb.
      let seed = 4242; const random = Math.random;
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      reset(); state = 'play'; const log = [];
      for (let i = 0; i < 60 * 120; i++) {
        held = kite.y > 300; step();
        if (state === 'over') { log.push(i); state = 'play'; hit = null; }
      }
      Math.random = random; held = false;
      return { filled, problems, game: JSON.stringify([log, score, kite, rivals]),
        play: [W * scale <= canvas.width + 1, H * scale <= canvas.height + 1] };
    });
    assert(seen.filled, `${size}: picture reaches every edge`);
    assert.deepStrictEqual(seen.problems, [], `${size}: text`);
    assert.deepStrictEqual(seen.play, [true, true], `${size}: the whole playing area is visible`);
    // Rivals appear at the same moment everywhere: a wider screen gives no earlier warning.
    assert.deepStrictEqual(await screen.evaluate(() => [W + 30, W + 14, W - 10, 100, -110, -180].map(x => +visibility({ x }).toFixed(2))),
      [0, 0, 1, 1, 1, 0], `${size}: rivals fade in at the edge of play`);
    results.push(seen.game);
    await screen.close();
  }
  assert(results.every(r => r === results[0]), 'the same game on every screen');
  const big = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 2 });
  await big.goto('file://' + __dirname + '/index.html');
  assert(await big.evaluate(() => canvas.width * canvas.height < 4.1e6 && canvas.width >= innerWidth), 'big monitors: pixels capped');
  await big.close();

  // Long-press on a phone: nothing selectable, browser defaults cancelled, holding still works.
  const context = await browser.newContext({ hasTouch: true, isMobile: true, deviceScaleFactor: 3, viewport: { width: 390, height: 844 } });
  const phone = await context.newPage();
  phone.on('pageerror', e => errors.push(e.message));
  await phone.goto('file://' + __dirname + '/index.html');
  assert.deepStrictEqual(await phone.evaluate(() => [document.documentElement, document.body, canvas]
    .map(el => [getComputedStyle(el).userSelect, getComputedStyle(el).touchAction])),
    Array(3).fill(['none', 'none']), 'no selection or gestures anywhere');
  assert(await phone.evaluate(() => document.querySelector('style').textContent.includes('-webkit-touch-callout: none')), 'no callout');
  assert.deepStrictEqual(await phone.evaluate(() => ['touchstart', 'touchmove', 'touchend', 'contextmenu', 'selectstart']
    .filter(type => document.body.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })))), [], 'defaults cancelled');
  const touch = await context.newCDPSession(phone);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 190, y: 400 }] });
  await phone.waitForTimeout(1000);
  assert.deepStrictEqual(await phone.evaluate(() => [held, String(getSelection())]), [true, ''], 'touch hold');
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.strictEqual(await phone.evaluate(() => held), false, 'touch release');

  // Frame cost: resolution capped, nothing piling up over 3 minutes.
  assert.strictEqual(await phone.evaluate(() => canvas.width), 780, 'canvas capped at 2x');
  assert(await phone.evaluate(() => {
    reset(); state = 'play'; let most = 0;
    for (let i = 0; i < 180 * 120; i++) {
      held = kite.y > 300; step();
      if (state === 'over') { state = 'play'; hit = null; }
      most = Math.max(most, rivals.length);
    }
    return most <= 7;
  }), 'rivals do not pile up');

  // Colour lessons: on the first rise and first fall, for 3s of play, once per visit.
  const fresh = await browser.newPage();
  fresh.on('pageerror', e => errors.push(e.message));
  await fresh.goto('file://' + __dirname + '/index.html');
  const tips = () => fresh.evaluate(() => {
    const said = [], fill = ctx.fillText;
    ctx.fillText = t => said.push(String(t));
    draw();
    ctx.fillText = fill;
    return said.filter(t => t.includes('='));
  });
  const YELLOW = 'YELLOW = you can cut', BLUE = 'BLUE = you can be cut';
  const dieAndRestart = async () => {
    await fresh.evaluate(() => { state = 'over'; hit = { x: 100, y: 400 }; });
    assert.deepStrictEqual(await tips(), [], 'no lesson over the death message');
    await fresh.waitForTimeout(3500);
    await fresh.keyboard.up('Space'); // a key already down cannot be pressed again
    await fresh.keyboard.down('Space');
    await fresh.waitForTimeout(100);
  };
  assert.deepStrictEqual(await tips(), [], 'nothing before playing');
  await fresh.keyboard.down('Space');
  await fresh.waitForTimeout(300);
  assert.deepStrictEqual(await tips(), [YELLOW], 'first rise');
  assert(await fresh.evaluate(() => state === 'play' && elapsed > 0.1), 'the game keeps running');
  await dieAndRestart();
  assert.deepStrictEqual(await tips(), [YELLOW], 'a lesson cut short by death carries on');
  // Keep the kite alive for the rest of the check.
  await fresh.evaluate(() => setInterval(() => { kite.y = 250; spawnIn = 1e9; rivals = []; }, 100));
  await fresh.keyboard.up('Space');
  await fresh.waitForTimeout(600);
  assert.deepStrictEqual(await tips(), [YELLOW, BLUE], 'first fall');
  await fresh.waitForTimeout(3200);
  assert.deepStrictEqual(await tips(), [], 'short');
  await dieAndRestart();
  assert.deepStrictEqual(await tips(), [], 'not repeated after restart');

  // Best score: saved on the device, announced when beaten, and harmless when storage fails.
  const openGame = async setup => {
    const context = await browser.newContext();
    if (setup) await context.addInitScript(setup);
    // Served from a web address: Chromium sometimes drops file:// storage on a quick reload.
    await context.route('http://kite.test/**', route => route.fulfill({ path: __dirname + '/index.html', contentType: 'text/html' }));
    const game = await context.newPage();
    game.on('pageerror', e => errors.push(e.message));
    await game.goto('http://kite.test/');
    return game;
  };
  const bestLine = game => game.evaluate(() => {
    const said = [], fill = ctx.fillText;
    ctx.fillText = t => said.push(String(t));
    draw();
    ctx.fillText = fill;
    return said.find(t => t.startsWith('Best'))
      + (said.includes('New best!') ? ' | New best!' : '');
  });
  // A new run that reaches this score, with the game loop doing the bookkeeping.
  const scoreRun = async (game, n) => {
    await game.evaluate(n => { reset(); state = 'play'; spawnIn = 1e9; kite.y = 200; score = n; }, n);
    await game.waitForTimeout(100);
    return bestLine(game);
  };
  const saver = await openGame();
  assert.strictEqual(await bestLine(saver), 'Best: 0', 'nothing saved yet');
  assert.strictEqual(await scoreRun(saver, 3), 'Best: 3 | New best!', 'beating it');
  await saver.evaluate(() => { state = 'over'; hit = { x: 100, y: 400 }; });
  assert.strictEqual(await bestLine(saver), 'Best: 3 | New best!', 'still announced on the death screen');
  await saver.reload();
  assert.strictEqual(await bestLine(saver), 'Best: 3', 'kept after closing');
  assert.strictEqual(await scoreRun(saver, 2), 'Best: 3', 'lower score');
  assert.strictEqual(await scoreRun(saver, 3), 'Best: 3', 'a tie does not beat it');
  assert.strictEqual(await scoreRun(saver, 4), 'Best: 4 | New best!');
  for (const junk of ['abc', '-5', '']) {
    await saver.evaluate(junk => localStorage.setItem(BEST_KEY, junk), junk);
    await saver.reload();
    assert.strictEqual(await bestLine(saver), 'Best: 0', `damaged save ${JSON.stringify(junk)}`);
  }
  const blocked = () => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  const full = () => { Storage.prototype.setItem = () => { throw new Error('quota'); }; };
  for (const [name, setup] of [['blocked', blocked], ['full', full]]) {
    const game = await openGame(setup);
    assert.strictEqual(await scoreRun(game, 2), 'Best: 2 | New best!', `${name} storage`);
    const before = await game.evaluate(() => elapsed);
    await game.waitForTimeout(200);
    assert(await game.evaluate(t => elapsed > t, before), `the game keeps running, ${name} storage`);
  }

  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log('all checks passed');
})().catch(e => { console.error(e.message); process.exit(1); });
