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
  const named = async () => { const said = await shown(); return ['Chader Ghuri', 'Rooftop Kite Fight'].filter(line => said.includes(line)).length; };
  assert.strictEqual(await page.title(), 'Chader Ghuri: Rooftop Kite Fight', 'name in the tab');
  assert((await page.getAttribute('meta[name="claude:search"]', 'content')).startsWith('Chader Ghuri: Rooftop Kite Fight is'), 'name in the description');
  assert.strictEqual(await named(), 2, 'name on the start screen');
  await page.evaluate(() => { state = 'play'; });
  assert.strictEqual(await named(), 0, 'name gone in play');
  await page.evaluate(() => reset());
  for (const line of ['Click, tap or hold Space', 'to be rising when strings cross']) assert((await shown()).includes(line), 'hint before the first run');

  // A cut says why, beside the crossing, for the first three cuts of each game.
  const teller = await browser.newPage();
  teller.on('pageerror', e => errors.push(e.message));
  await teller.goto('file://' + __dirname + '/index.html');
  var told = await teller.evaluate(() => {
    const meet = (rising) => {
      kite.y = 300; kite.vy = rising ? -100 : 100; held = rising;
      rivals = [{ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: Math.PI / 2, cut: false }];
      step();
    };
    const shows = () => { const said = [], fill = ctx.fillText; ctx.fillText = s => said.push(String(s)); draw(); ctx.fillText = fill; return said.includes('Cut! You were rising'); };
    const start = () => { reset(); state = 'play'; spawnIn = 1e9; };
    const out = {};
    start(); meet(true);
    const at = intersect(ANCHOR, kite, anchorOf(rivals[0]), rivals[0]);
    out.where = Math.hypot(note.x - at.x, note.y - at.y);
    out.firstGame = [shows()];
    for (let i = 0; i < 3; i++) { note = null; meet(true); out.firstGame.push(shows()); }
    start(); out.afterRestart = shows(); meet(true); out.nextGame = shows();
    meet(false); out.whenCut = [state, shows()];
    start(); meet(false); out.neverForTheirs = [state, note];
    start(); meet(true);
    return out;
  });
  assert(told.where < 1, 'at the crossing');
  delete told.where;
  assert.deepStrictEqual(told, { firstGame: [true, true, true, false], afterRestart: false, nextGame: true, whenCut: ['over', false], neverForTheirs: ['over', null] });
  await teller.waitForTimeout(400);
  assert(await teller.evaluate(() => note !== null), 'still up after 0.4 s');
  await teller.waitForTimeout(1100);
  assert(await teller.evaluate(() => note === null && state === 'play'), 'gone after about a second');
  await teller.close();

  // Cut kites flutter down, each its own way. Only the picture does: the game drops them straight.
  const falls = await browser.newPage();
  falls.on('pageerror', e => errors.push(e.message));
  await falls.goto('file://' + __dirname + '/index.html');
  const fall = () => falls.evaluate(() => {
    frame = () => {};
    const paint = drawKite;
    let seen;
    drawKite = (k, color, angle) => seen.push([k.x, k.y, angle]);
    const run = () => {
      reset(); state = 'over'; hit = { x: 100, y: 400 }; kite.vy = 0;
      rivals.push({ x: 250, y: 200, vy: 0, vx: 60, w: 2, cut: true });
      const path = [], logic = [];
      for (let i = 0; i < 40; i++) {
        afterDeath(1 / 30); seen = []; draw(); path.push(seen);
        logic.push([rivals[0].x, rivals[0].y, kite.x, kite.y]);
      }
      return { path, logic };
    };
    const one = run(), two = run();
    drawKite = paint;
    // How far a drawn path strays from the straight line between its ends.
    const bent = (path, who) => {
      const p = path.map(s => s[who]), a = p[0], b = p[p.length - 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return Math.max(...p.map(q => Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / len));
    };
    const apart = who => Math.max(...one.path.map((s, i) => Math.hypot(s[who][0] - two.path[i][who][0], s[who][1] - two.path[i][who][1])));
    const step = (p, who) => Math.max(...p.slice(1).map((s, i) => Math.hypot(s[who][0] - p[i][who][0], s[who][1] - p[i][who][1])));
    return {
      bent: [bent(one.path, 0), bent(one.path, 1)], apart: [apart(0), apart(1)], jump: Math.max(step(one.path, 0), step(one.path, 1)),
      sinks: one.path.every((s, i) => i === 0 || s[0][1] > one.path[i - 1][0][1] && s[1][1] > one.path[i - 1][1][1]),
      sameLogic: JSON.stringify(one.logic) === JSON.stringify(two.logic),
      end: one.logic[39].map(Math.round),
      angles: one.path[39].map(s => s[2]),
      offLogic: Math.max(...one.path.map((s, i) => Math.hypot(s[0][0] - one.logic[i][0], s[0][1] - one.logic[i][1]))),
    };
  });
  const lively = await fall();
  assert(Math.min(...lively.bent) > 5 && Math.min(...lively.apart) > 5, `not a straight line, not the same twice: ${JSON.stringify(lively)}`);
  assert(lively.sinks && lively.jump < 25, `always sinking, no jumps: ${lively.jump}`);
  // The game itself: 40 thirtieths of a second at 60 and 70 px/s across and 180 px/s down.
  assert(lively.sameLogic && JSON.stringify(lively.end) === JSON.stringify([170, 440, 107, 540]), `the game still drops them straight: ${lively.end}`);
  await falls.emulateMedia({ reducedMotion: 'reduce' });
  var still = await fall();
  assert(still.offLogic === 0 && still.angles.every(a => a === 0) && Math.max(...still.apart) === 0, 'reduced motion: straight down, no turning');
  await falls.close();

  // A cut string goes slack, falls and fades within a second; the other piece trails the kite.
  const strings = await browser.newPage();
  strings.on('pageerror', e => errors.push(e.message));
  await strings.goto('file://' + __dirname + '/index.html');
  const slice = () => strings.evaluate(() => {
    frame = () => {};
    const paint = trace;
    let calls;
    trace = (line, color, width) => { calls.push({ line, color, width, alpha: ctx.globalAlpha }); paint(line, color, width); };
    reset(); state = 'play'; spawnIn = 1e9; held = true; kite.y = 260; kite.vy = -100;
    rivals.push({ x: 100, base: 250, y: 250, vy: 0, vx: 60, amp: 40, w: 2, t: Math.PI / 2, cut: false });
    step();
    const r = rivals[0];
    // The whole string as it was drawn, and how far a point is from it.
    const whole = along(anchorOf(r), r, sagOf(r.vy), 1000), off = q => Math.min(...whole.map(w => Math.hypot(w.x - q.x, w.y - q.y)));
    const shot = () => { calls = []; draw(); return { piece: dropped.length ? calls[0] : null, tail: calls[calls.length - 1], n: calls.length }; };
    const first = shot();
    const out = { score, reel: Math.hypot(first.piece.line[0].x - anchorOf(r).x, first.piece.line[0].y - H), fits: Math.max(...first.piece.line.map(off), ...first.tail.line.map(off)),
                  met: Math.hypot(first.piece.line[20].x - first.tail.line[10].x, first.piece.line[20].y - first.tail.line[10].y), steps: [] };
    // Fall for a second and a bit, with my kite not rising, so a live string would end the run.
    held = false;
    let crossedMine = 0;
    for (let i = 1; i <= 132; i++) {
      kite.y = 260; kite.vy = 100; step();
      for (const d of dropped) { const p = fallingPiece(d); if (p.slice(1).some((q, j) => intersect(ANCHOR, kite, p[j], q))) crossedMine++; }
      if (i % 12) continue;
      const s = shot(), k = falling(r), tail = s.tail.line, end = tail[10];
      // How far a piece bows off the straight line between its ends, to one side or the other.
      const bow = line => { const a = line[0], b = line[line.length - 1], len = Math.hypot(b.x - a.x, b.y - a.y);
        return line.reduce((most, q) => { const d = ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / len; return Math.abs(d) > Math.abs(most) ? d : most; }, 0); };
      out.steps.push({ pieces: s.n, alpha: s.piece && +s.piece.alpha.toFixed(3), endY: s.piece && s.piece.line[20].y, shape: s.piece && JSON.stringify(s.piece.line),
        bow: s.piece && +bow(s.piece.line).toFixed(1), behind: [end.x - k.x, end.y - k.y], tied: Math.hypot(tail[0].x - k.x, tail[0].y - k.y),
        long: Math.hypot(end.x - tail[0].x, end.y - tail[0].y), ripple: Math.abs(bow(tail)) });
    }
    out.after = [state, score, dropped.length]; out.crossedMine = crossedMine;
    reset(); out.cleared = dropped.length;
    trace = paint;
    return out;
  });
  var slack = await slice(), seen = JSON.stringify(slack, (k, v) => k === 'shape' ? undefined : v);
  assert(slack.score === 1 && slack.reel < 1e-6 && slack.fits < 1 && slack.met < 0.01, `starts exactly where the string was, in two pieces: ${seen}`);
  const fallingSteps = slack.steps.filter(s => s.shape);
  assert(fallingSteps.length === 9 && slack.steps.slice(9).every(s => !s.shape && s.pieces === 1), `gone in about a second: ${seen}`);
  assert(fallingSteps.every((s, i) => !i || s.endY > fallingSteps[i - 1].endY && s.alpha <= fallingSteps[i - 1].alpha) && fallingSteps[8].alpha < 0.2, 'falls and fades');
  assert(new Set(fallingSteps.map(s => Math.sign(s.bow))).size > 1 || Math.max(...fallingSteps.map(s => Math.abs(s.bow))) > 12, `sags and whips: ${fallingSteps.map(s => s.bow)}`);
  assert(slack.steps.slice(4).every(s => s.behind[0] > 0 && s.behind[1] < 0 && s.tied < 1e-6 && s.long <= 131) && slack.steps.some(s => s.ripple > 1), `the kite's piece trails behind it: ${seen}`);
  assert(slack.crossedMine > 0 && JSON.stringify(slack.after) === '["play",1,0]' && slack.cleared === 0, `a falling string cuts nothing: ${seen}`);
  // No two falls are alike. Each is rolled apart from the game's own dice, and leans with a gust.
  const rollFalls = () => strings.evaluate(() => {
    frame = () => {};
    const dice = Math.random;
    let used = 0;
    const roll = (level, t) => {
      reset(); state = 'play'; storm = level; windTime = t;
      Math.random = () => { used++; return dice(); };
      const rolled = Array.from({ length: 300 }, () => {
        dropped = [];
        const r = { x: 200, base: 250, y: 250, vy: 0, vx: 60, amp: 0, w: 2, t: 0, cut: true };
        breakString(r, along(anchorOf(r), r, sagOf(0), 100)[60]);
        const d = dropped[0], at = age => { d.age = age; return fallingPiece(d); };
        const start = at(0)[20], line = at(0.5), end = at(0.9)[20], a = line[0], b = line[20];
        const bow = line.reduce((most, q) => { const v = ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
          return Math.abs(v) > Math.abs(most) ? v : most; }, 0);
        return { side: end.x - start.x, drop: end.y - start.y, bow, shape: JSON.stringify(line) };
      });
      Math.random = dice;
      return rolled;
    };
    return { calm: roll(0, 0), left: roll(2, 3), right: roll(2, 9), used };
  });
  const rolls = await rollFalls();
  var range = (list, key) => [Math.min(...list.map(key)), Math.max(...list.map(key))];
  const lefts = rolls.calm.filter(f => f.side < 0).length, side = range(rolls.calm, f => Math.abs(f.side)), drop = range(rolls.calm, f => f.drop), deep = range(rolls.calm, f => Math.abs(f.bow));
  const measured = JSON.stringify({ lefts, side, drop, deep, left: range(rolls.left, f => f.side), right: range(rolls.right, f => f.side), used: rolls.used });
  assert(lefts > 110 && lefts < 190 && new Set(rolls.calm.map(f => f.shape)).size === 300, `swings both ways, no two alike: ${measured}`);
  assert(side[0] > 10 && side[1] < 55 && side[1] - side[0] > 35 && drop[0] > 175 && drop[1] < 325 && drop[1] - drop[0] > 110, `swing and fall speed vary within limits: ${measured}`);
  assert(deep[0] > 8 && deep[1] < 90 && deep[1] - deep[0] > 25, `depth and whip vary within limits: ${measured}`);
  assert(rolls.left.every(f => f.side < -60) && rolls.right.every(f => f.side > 60), `leans with the gust: ${measured}`);
  assert.strictEqual(rolls.used, 0, 'none of the game\'s own dice');

  await strings.emulateMedia({ reducedMotion: 'reduce' });
  const unmoved = await rollFalls();
  assert([...unmoved.calm, ...unmoved.left, ...unmoved.right].every(f => f.side === 0 && f.drop === 0), 'reduced motion: no swing, fall or lean');
  const hush = await slice();
  const kept = hush.steps.filter(s => s.shape);
  assert(new Set(kept.map(s => s.shape)).size === 1 && kept[8].alpha < kept[0].alpha, 'reduced motion: it stays put and fades');
  assert(hush.steps.every(s => s.ripple < 0.01 && Math.abs(s.behind[0] - hush.steps[0].behind[0]) < 0.01 && Math.abs(s.behind[1] - hush.steps[0].behind[1]) < 0.01), 'and the trailing piece holds its shape');
  await strings.close();

  // The crash line and the tails a best score earns.
  const goals = await browser.newPage({ viewport: { width: 320, height: 568 } });
  goals.on('pageerror', e => errors.push(e.message));
  await goals.goto('file://' + __dirname + '/index.html');
  const still_ = () => goals.evaluate(() => {
    frame = () => {};
    window.said = () => { const list = [], fill = ctx.fillText; ctx.fillText = function (s) { list.push(String(s)); fill.apply(this, arguments); }; draw(); ctx.fillText = fill; return list; };
  });
  await still_();
  const line = await goals.evaluate(() => {
    const drawn = () => {
      const paint = { moveTo: ctx.moveTo, lineTo: ctx.lineTo, stroke: ctx.stroke }, strokes = [];
      let path = [];
      ctx.moveTo = (x, y) => { path = [[x, y]]; }; ctx.lineTo = (x, y) => path.push([x, y]);
      ctx.stroke = () => strokes.push({ path, dash: ctx.getLineDash()[0] / cssPx, width: ctx.lineWidth / cssPx, alpha: ctx.globalAlpha });
      drawCrashLine(); Object.assign(ctx, paint);
      return strokes;
    };
    const at = (mode, above, where = null) => { reset(); state = mode; kite.y = ROOF - above; hit = where; return drawn(); };
    const ends = [at('ready', 20), at('play', 150), at('over', 20, { x: 100, y: 300 })].map(s => s.length);
    const fade = [110, 90, 70, 50, 10].map(above => at('play', above).at(-1)?.alpha);
    const crashed = at('over', -30).at(-1), shown = at('play', 10);
    const fate = above => { reset(); state = 'play'; spawnIn = 1e9; kite.y = ROOF - above; kite.vy = 0; held = false; step(); return state; };
    return { ends, fade, crashed: crashed.alpha, heights: [...new Set(shown.flatMap(s => s.path.map(p => p[1])))], roof: ROOF,
      spans: shown.every(s => s.path[0][0] <= view.left && s.path.at(-1)[0] >= view.right), dash: shown.at(-1).dash, width: shown.at(-1).width,
      fates: [fate(0.1), fate(-0.1)] };
  });
  const lineSeen = JSON.stringify(line);
  assert.deepStrictEqual(line.ends, [0, 0, 0], `no line far from the roof, before a run or after a cut: ${lineSeen}`);
  assert(line.fade.every((a, i) => a > 0 && a <= 1 && (!i || a >= line.fade[i - 1])) && line.fade[0] < 0.2 && line.fade.at(-1) === 1 && line.crashed === 1, `fades in as the kite nears: ${lineSeen}`);
  assert.deepStrictEqual([line.heights, line.fates], [[line.roof], ['play', 'over']], 'drawn at the very height that ends the run');
  assert(line.spans && line.dash >= 8 && line.width >= 2.5, `dashed, right across, readable on a small phone: ${lineSeen}`);

  const tails = await goals.evaluate(() => {
    const colour = c => { ctx.fillStyle = c; return ctx.fillStyle; };
    const styles = [0, 1, 2, 3, 4, 5].map(style => {
      const used = new Set(), real = {};
      for (const [name, key] of [['fill', 'fillStyle'], ['stroke', 'strokeStyle'], ['fillRect', 'fillStyle'], ['strokeRect', 'strokeStyle']]) {
        real[name] = ctx[name]; ctx[name] = function (...a) { used.add(ctx[key]); return real[name].apply(this, a); };
      }
      ctx.setTransform(4, 0, 0, 4, 0, 0); ctx.clearRect(0, 0, 100, 120);
      drawKite({ x: 40, y: 30 }, '#4fc3f7', 0, 0, style);
      Object.assign(ctx, real);
      const data = ctx.getImageData(0, 0, 320, 440).data;
      let sum = 0, low = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 200) { sum = (sum * 31 + i) % 1000003; low = Math.floor(i / 4 / 320) / 4; }
      return { sum, long: low - 30, extra: [...used].filter(c => c !== colour('#4fc3f7') && c !== colour(INK)) };
    });
    const earned = [[0, 9], [9, 10], [24, 25], [49, 50], [99, 100], [30, 40], [9, 60], [100, 130], [149, 150], [148, 153], [199, 203], [296, 301], [497, 502], [150, 190], [500, 900]].map(([old, now]) => {
      reset(); state = 'play'; best = old; score = now; keepBest(); return unlocked && unlocked.name;
    });
    const over = [0, 9, 10, 25, 50, 99, 100, 150, 200, 300, 499, 500, 900].map(b => { reset(); state = 'over'; best = b; return said().find(s => /reward|unlocked/.test(s)) || ''; });
    reset(); state = 'play'; best = 9; score = 10; keepBest(); const banner = said().filter(s => /New tail/.test(s));
    state = 'over'; const afterwards = said().filter(s => /New tail/.test(s));
    reset(); const cleared = unlocked;
    const bests = [0, 9, 10, 24, 25, 49, 50, 99, 100, 149, 150, 199, 200, 299, 300, 499, 500, 900];
    return { tiers: bests.map(tailFor), outfits: bests.map(outfitFor), styles, earned, over, banner, afterwards, cleared };
  });
  assert.deepStrictEqual(tails.tiers, [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 5, 5]);
  assert.deepStrictEqual(tails.outfits, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 3, 3]);
  assert(new Set(tails.styles.map(s => s.sum)).size === 6 && tails.styles.every(s => s.long >= tails.styles[0].long && s.long < tails.styles[0].long + 8), `six tails, none much longer: ${JSON.stringify(tails.styles)}`);
  assert(tails.styles.every(s => !s.extra.length), `only the kite's own colour, so yellow and blue mean what they did: ${JSON.stringify(tails.styles)}`);
  assert.deepStrictEqual(tails.earned, [null, 'Twin tail', 'Bead tail', 'Flag tail', 'Grand tail', null, 'Flag tail', null, 'Red panjabi', 'Red panjabi', 'White cap', 'Festival dress', 'Star tail', null, null], 'celebrates each reward once, even when a golden kite jumps past it');
  assert.deepStrictEqual(tails.over, ['Next reward at 10', 'Next reward at 10', 'Next reward at 25', 'Next reward at 50', 'Next reward at 100', 'Next reward at 100', 'Next reward at 150', 'Next reward at 200', 'Next reward at 300', 'Next reward at 500', 'Next reward at 500', '', '']);
  assert.deepStrictEqual([tails.banner, tails.afterwards, tails.cleared], [['New tail: Twin tail!'], [], null]);
  const ring = () => goals.evaluate(() => {
    reset(); state = 'play'; best = 9; score = 10; keepBest(); unlocked.left -= 0.3;
    let arcs = 0; const arc = ctx.arc; ctx.arc = function (...a) { arcs++; arc.apply(this, a); }; drawUnlock(); ctx.arc = arc;
    return arcs;
  });
  const rings = [await ring()];
  await goals.emulateMedia({ reducedMotion: 'reduce' });
  rings.push(await ring());
  await goals.emulateMedia({ reducedMotion: 'no-preference' });
  assert.deepStrictEqual(rings, [1, 0], 'reduced motion: words only, no ring');

  // A best saved before there were tails counts, quietly. Rivals keep the plain one.
  await goals.evaluate(() => localStorage.setItem('rooftop-kite-best', 60));
  await goals.reload(); await still_();
  assert.deepStrictEqual(await goals.evaluate(() => {
    const worn = [], paint = drawKite;
    drawKite = (k, ...rest) => { worn.push([k === kite, rest[3] || 0]); paint(k, ...rest); };
    reset(); rivals = [makeRival()]; rivals[0].x = 250; const words = said(); drawKite = paint;
    return [worn, words.filter(s => /New tail/.test(s))];
  }), [[[false, 0], [true, 3]], []], 'an old best wears its tail');

  // Outfits: each one looks different, none borrows my kite's yellow or blue, and an old best wears it.
  const worn = await goals.evaluate(() => {
    const colour = c => { ctx.fillStyle = c; return ctx.fillStyle; };
    return [0, 100, 150, 200, 300, 500].map(b => {
      reset(); best = b; const used = new Set(), real = {};
      for (const [name, key] of [['fill', 'fillStyle'], ['stroke', 'strokeStyle']]) {
        real[name] = ctx[name]; ctx[name] = function (...a) { used.add(ctx[key]); return real[name].apply(this, a); };
      }
      ctx.setTransform(4, 0, 0, 4, 0, 0); ctx.clearRect(0, 0, 400, 700);
      ctx.translate(100 - ANCHOR.x, 120 - ANCHOR.y); drawFlyer(); Object.assign(ctx, real);
      return { look: ctx.getImageData(0, 0, 800, 800).data.reduce((sum, v, i) => (sum * 31 + v * (i % 7 + 1)) % 1000003, 0),
               kite: [...used].filter(c => c === colour('#ffd23f') || c === colour('#4fc3f7')) };
    });
  });
  assert.strictEqual(worn[0].look, worn[1].look, 'the first outfit lasts to 149');
  assert.strictEqual(worn[4].look, worn[5].look, 'the last one stays past 500');
  assert.strictEqual(new Set(worn.map(w => w.look)).size, 4, `four looks: ${JSON.stringify(worn)}`);
  assert(worn.every(w => !w.kite.length), `no outfit uses the kite's yellow or blue: ${JSON.stringify(worn)}`);
  // Clothes are whole pieces, in every pose: no outline crosses the tunic, the lungi from waist to
  // thigh, or the shoulder where a sleeve begins. The tunic ends above the knees, the headband at the head.
  const seams = await goals.evaluate(() => {
    const wrong = [], Z = 4, real = flyerPose;
    canvas.width = 160 * Z; canvas.height = 130 * Z; // room for a close-up, whatever the screen
    const poses = { standing: () => { state = 'ready'; }, pulling: () => { state = 'play'; held = true; }, reaching: () => { state = 'play'; held = false; },
      crashed: () => { state = 'over'; }, cut: () => { state = 'over'; hit = { x: 100, y: 300 }; } };
    for (const [n, b] of [0, 150, 200, 300].entries()) for (const [pose, set] of Object.entries(poses)) {
      reset(); best = b; held = false; set(); for (let i = 0; i < 90; i++) animateFlyer(1 / 60);
      const wear = OUTFITS[n], p = real(), look = () => {
        ctx.setTransform(Z, 0, 0, Z, 0, 0); ctx.clearRect(0, 0, 200, 200); ctx.translate(60, 110 - FLOOR); drawFlyer();
        const { data } = ctx.getImageData(0, 0, 160 * Z, 130 * Z);
        return q => { const i = (Math.round((q.y + 110 - FLOOR) * Z) * 160 * Z + Math.round((q.x + 60) * Z)) * 4; return '#' + [0, 1, 2].map(k => data[i + k].toString(16).padStart(2, '0')).join(''); };
      };
      const near = (a, b) => [1, 3, 5].every(k => Math.abs(parseInt(a.slice(k, k + 2), 16) - parseInt(b.slice(k, k + 2), 16)) < 4); // rounding
      const whole = (at, what, color, from, to) => { for (let t = 0; t <= 1; t += 0.02) { const c = at(towards(from, to, t)); if (!near(c, color)) { wrong.push(`${n} ${pose}: ${what} ${c}`); break; } } };
      const dressed = look();
      if (!wear.garland) for (const x of [-3.8, 3.8]) whole(dressed, 'shoulder', wear.shirt, offset(p.near.top, 0, 2.5, p.lean), offset(p.near.top, x, 2.5, p.lean));
      if (wear.band) for (let x = -20; x < 20; x += 0.25) for (let y = -20; y < 20; y += 0.25) if (Math.hypot(x, y) > 14 && dressed({ x: p.skull.x + x, y: p.skull.y + y }) === wear.band) { wrong.push(`${n} ${pose}: band off his head`); x = y = 20; }
      const aside = arm => ({ ...arm, elbow: { x: arm.top.x - 30, y: arm.top.y }, hand: { x: arm.top.x - 50, y: arm.top.y } });
      flyerPose = () => ({ ...p, near: aside(p.near) }); const bare = look(); flyerPose = real; // his near arm out of the way
      const thighs = [p.nearLeg, p.farLeg].map(l => towards(l.top, l.knee, 0.6)), knees = towards(p.nearLeg.knee, p.farLeg.knee, 0.5);
      if (n === 1) {
        whole(bare, 'tunic, above', wear.shirt, offset(p.shoulder, 0, 11, p.lean), p.hip);
        for (const thigh of thighs) whole(bare, 'tunic, below', wear.shirt, p.hip, thigh);
        if (near(bare({ x: knees.x, y: knees.y + 3 }), wear.shirt)) wrong.push(`${pose}: tunic over the knees`);
      } else whole(bare, 'lungi', wear.lungi, offset(p.hip, -2, -1, p.lean), thighs[0]);
    }
    resize();
    return wrong;
  });
  assert.deepStrictEqual(seams, [], 'clothes in whole pieces');
  // A new outfit rings the flyer, not the kite; reduced motion keeps to the words.
  const where = () => goals.evaluate(() => {
    reset(); state = 'play'; best = 149; score = 153; keepBest(); unlocked.left -= 0.3;
    const at = [], arc = ctx.arc; ctx.arc = function (x, y, ...a) { at.push(Math.hypot(x - ANCHOR.x, y - ANCHOR.y) < 45); arc.call(this, x, y, ...a); };
    const said = [], fill = ctx.fillText; ctx.fillText = function (s, ...a) { said.push(String(s)); fill.call(this, s, ...a); };
    drawUnlock(); ctx.arc = arc; ctx.fillText = fill;
    return [at, said];
  });
  assert.deepStrictEqual(await where(), [[true], ['New outfit: Red panjabi!']]);
  await goals.emulateMedia({ reducedMotion: 'reduce' });
  assert.deepStrictEqual(await where(), [[], ['New outfit: Red panjabi!']]);
  await goals.emulateMedia({ reducedMotion: 'no-preference' });

  // Unlocking in a real run: play carries on, and the words leave by themselves.
  await goals.evaluate(() => localStorage.setItem('rooftop-kite-best', 9));
  await goals.reload();
  await goals.keyboard.down('Space');
  const during = await goals.evaluate(() => new Promise(done => { spawnIn = 1e9; score = 10; setTimeout(() => { const t = elapsed; setTimeout(() => done([state, !!unlocked, elapsed > t, frozen]), 200); }, 100); }));
  assert.deepStrictEqual(during, ['play', true, true, 0], 'no pause for the celebration');
  await goals.waitForTimeout(2500);
  assert.deepStrictEqual(await goals.evaluate(() => [state, unlocked, localStorage.getItem('rooftop-kite-best')]), ['play', null, '10']);
  await goals.keyboard.up('Space');
  await goals.evaluate(() => localStorage.removeItem('rooftop-kite-best'));
  await goals.close();

  // The golden kite: when it comes, what it is worth, and what it says.
  const gilt = await browser.newPage({ viewport: { width: 390, height: 844 } });
  gilt.on('pageerror', e => errors.push(e.message));
  await gilt.goto('file://' + __dirname + '/index.html');
  const rules = await gilt.evaluate(() => {
    frame = () => {};
    const dice = Math.random;
    let used = 0;
    const said = () => { const list = [], fill = ctx.fillText; ctx.fillText = function (s) { list.push(String(s)); fill.apply(this, arguments); }; draw(); ctx.fillText = fill; return list; };
    const fresh = () => { reset(); state = 'play'; spawnIn = 1e9; held = false; kite.y = 300; kite.vy = -100; };
    // Appears after the 5th cut, then 8 to 16 cuts later each time, without a roll of the game's dice.
    Math.random = () => { used++; return dice(); };
    const gaps = [], firsts = [], bases = [];
    for (let game = 0; game < 40; game++) {
      reset(); Math.random = () => { used++; return dice(); }; used = 0;
      state = 'play'; spawnIn = 1e9; held = false;
      let last = null;
      for (let n = 0; n <= 200; n++) {
        cuts = n; kite.y = 300; kite.vy = -100; step();
        const gold = rivals.find(r => r.gold);
        if (gold) { if (last === null) firsts.push(n); else gaps.push(n - last); last = n; bases.push(gold.base); }
        rivals = [];
      }
    }
    Math.random = dice;
    fresh(); cuts = 4; step(); const early = rivals.length;
    cuts = 5; step(); step(); const one = rivals.filter(r => r.gold).length, arrival = said().filter(s => /Golden/.test(s));
    // Escaping costs nothing.
    let gone = 0;
    const meets = crossing; crossing = () => null; // nothing touches it
    for (; rivals.length && gone < 3000; gone++) { kite.y = 300; kite.vy = 0; held = false; step(); }
    crossing = meets;
    const escaped = [rivals.length, score, state, gone < 3000];
    // Cut by me: five points, one cut. An ordinary one: one point.
    const meet = (gold, rise, theirs) => {
      fresh(); held = rise; kite.y = 260; kite.vy = rise ? -100 : 100;
      const r = { x: 100, base: 250, y: 250, vy: 0, vx: 60, amp: 40, w: 2, t: theirs ? Math.PI / 2 : 0, cut: false, gold };
      rivals = [r]; step();
      return [state, score, cuts, frozen > 0];
    };
    const outcomes = [meet(true, true, true), meet(false, true, true), meet(true, false, true)];
    meet(true, true, false); const news = said().filter(s => /Golden|\+5/.test(s)); const after = [frozen, state];
    state = 'over'; const quiet = said().filter(s => /Golden|^\+5/.test(s));
    reset(); const cleared = [shout, cuts, goldAt];

    // Its string warns like any other.
    const strings = [false, true].map(rising => {
      fresh(); const colours = [], cord = string;
      rivals = [{ x: 250, base: 250, y: 250, vy: rising ? -50 : 50, vx: 0, amp: 0, w: 2, t: 0, cut: false, gold: true }];
      string = (a, b, sag, color, ...rest) => { if (b === rivals[0]) colours.push(color); cord(a, b, sag, color, ...rest); };
      draw(); string = cord; return colours[0];
    });
    // It looks nothing like my kite: bigger, rimmed and sparkling.
    const painted = paint => { ctx.setTransform(3, 0, 0, 3, 0, 0); ctx.clearRect(0, 0, 100, 100); paint();
      const d = ctx.getImageData(0, 0, 300, 300).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; };
    const size = painted(() => drawGolden({ x: 50, y: 40 }, 0, 0)) / painted(() => drawKite({ x: 50, y: 40 }, '#ffd23f', 0, 0));
    // It darts and hovers, always onward, and stays within the sky.
    fresh(); cuts = 5; step(); goldAt = 1e9; const r = rivals[0], speeds = [], heights = [];
    for (let i = 0; i < 600 && rivals.length; i++) { const x = r.x; kite.y = 300; kite.vy = 0; const keep = r.x; step(); speeds.push((keep - r.x) / DT); heights.push(r.y); r.cut = false; state = 'play'; hit = null; }
    return { firsts: [...new Set(firsts)], gaps: [...new Set(gaps)].sort((a, b) => a - b), bases: [...new Set(bases)].sort(), used, early, one, arrival, escaped, outcomes, news, after, quiet, cleared, strings, size,
             speeds: [Math.min(...speeds), Math.max(...speeds)], heights: [Math.min(...heights), Math.max(...heights)] };
  });
  const goldSeen = JSON.stringify(rules);
  assert.deepStrictEqual([rules.firsts, rules.gaps, rules.used, rules.early, rules.one], [[5], [8, 9, 10, 11, 12, 13, 14, 15, 16], 0, 0, 1], `after 5 cuts, then a fresh 8 to 16, apart from the game's dice: ${goldSeen}`);
  assert.deepStrictEqual(rules.bases, [180, 250, 340], 'at three heights in turn');
  assert.deepStrictEqual(rules.arrival, ['Golden kite! Worth 5'], 'announced as it arrives');
  assert.deepStrictEqual(rules.escaped, [0, 0, 'play', true], 'no penalty if it gets away');
  assert.deepStrictEqual(rules.outcomes, [['play', 5, 1, false], ['play', 1, 1, false], ['over', 0, 0, true]], `the same cutting rule, worth five: ${goldSeen}`);
  assert.deepStrictEqual([rules.news, rules.after, rules.quiet, rules.cleared], [['+5', 'Golden kite cut! +5'], [0, 'play'], [], [null, 0, 5]], `celebrated without a pause: ${goldSeen}`);
  assert.deepStrictEqual(rules.strings, ['#c9d0da', '#ff5a4f'], 'its string is grey when safe and red when rising');
  assert(rules.size > 1.6, `clearly not my kite: ${rules.size}`);
  assert(rules.speeds[0] > 15 && rules.speeds[1] < 120 && rules.speeds[1] > rules.speeds[0] * 2 && rules.heights[0] > 60 && rules.heights[1] < 480, `lively but bounded: ${goldSeen}`);
  const fuss = () => gilt.evaluate(() => {
    reset(); state = 'play'; const stars = [], star = sparkle, ys = [], fill = ctx.fillText;
    sparkle = (...a) => { stars.push(1); star(...a); };
    ctx.fillText = function (s, x, y) { if (s === '+5') ys.push(y); fill.apply(this, arguments); };
    for (const age of [0.2, 0.6]) { shout = { words: 'Golden kite cut! +5', points: '+5', total: 1.8, left: 1.8 - age, at: { x: 120, y: 300 } }; drawGoldNews(); }
    sparkle = star; ctx.fillText = fill; reset();
    return [stars.length, ys[0] - ys[1]];
  });
  const flashy = await fuss();
  await gilt.emulateMedia({ reducedMotion: 'reduce' });
  const plain = await fuss();
  assert(flashy[0] >= 16 && flashy[1] > 5, `stars fly and +5 rises: ${flashy}`);
  assert.deepStrictEqual(plain, [0, 0], 'reduced motion: the words only, holding still');
  await gilt.close();

  // Firecrackers: when they come, what they catch, and what they say.
  const night = await browser.newPage({ viewport: { width: 390, height: 844 } });
  night.on('pageerror', e => errors.push(e.message));
  await night.goto('file://' + __dirname + '/index.html');
  const crack = await night.evaluate(() => {
    frame = () => {};
    const dice = Math.random; let used = 0;
    const said = () => { const list = [], fill = ctx.fillText; ctx.fillText = function (s) { list.push(String(s)); fill.apply(this, arguments); }; draw(); ctx.fillText = fill; return list; };
    const fresh = n => { reset(); state = 'play'; spawnIn = 1e9; score = n; bossNext = 1e9; held = false; kite.y = 300; kite.vy = 0; };
    // Twenty minutes at each score, the kite kept above every ring: the quiet between them.
    const quiet = n => {
      crackSeed = 7; fresh(n); used = 0; Math.random = () => (used++, dice());
      const list = []; let calmFor = 0, was = false;
      for (let i = 0; i < 120 * 1200 && state === 'play'; i++) {
        kite.y = 100; kite.vy = 0; step();
        if (cracker && !was) { list.push(calmFor); calmFor = 0; }
        if (!cracker) calmFor += DT;
        was = !!cracker;
      }
      Math.random = dice;
      const mean = list.reduce((a, b) => a + b, 0) / list.length;
      return list.length ? { mean: Math.round(mean), least: Math.min(...list), most: Math.max(...list), state, used } : { none: true, state };
    };
    const often = [19, 20, 50, 80, 500].map(quiet);
    // Held at the height of the ring, it catches me 1.2 s after it shows, not sooner.
    const sit = (y, offset = 0) => {
      fresh(20); cracker = { x: kite.x, y, age: 0 };
      let t = 0; while (state === 'play' && cracker && t < 3) { kite.y = y + offset; kite.vy = 0; step(); t += DT; }
      return [state, +t.toFixed(2)];
    };
    const reach = CRACK_R + 18; // to the kite's middle, from a ring above or below it
    const caught = sit(300), clear = [sit(300, -reach - 3)[0], sit(300, reach + 3)[0]], graze = [sit(300, -reach + 3)[0], sit(300, reach - 3)[0]];
    const words = (sit(300), said()), ending = [hit.burst, frozen > 0];
    // Out of it in time by holding, or by letting go.
    const dodge = hold => {
      fresh(20); cracker = { x: kite.x, y: 300, age: 0 };
      for (let i = 0; i < 120 * 1.7 && state === 'play'; i++) { held = hold && i < 180; if (!hold && i > 60) { kite.y = 420; kite.vy = 0; } step(); }
      return [state, cracker];
    };
    const dodged = [dodge(true), dodge(false)];
    // Aimed near my kite but never high up, and where the wind will have carried it by then.
    const heights = [];
    for (let n = 0; n < 500; n++) { fresh(20); kite.y = 70 + n % 430; launch(); heights.push(cracker.y); }
    let drift = 0;
    for (let n = 0; n < 24; n++) {
      fresh(150); storm = 2; windTime = n / 2; kite.y = 100; launch(); const at = cracker.x;
      while (cracker.age < CRACK_WARN) { kite.y = 100; kite.vy = 0; step(); }
      drift = Math.max(drift, Math.abs(kite.x - at));
    }
    reset(); const cleared = [cracker, fuse];
    return { often, caught, clear, graze, words: words.filter(s => /Firecracker|ring|String|rival|roof/.test(s)), ending, dodged,
             lowest: Math.max(...heights), highest: Math.min(...heights), drift, cleared };
  });
  const crackTold = JSON.stringify(crack);
  const [none, at20, at50, at80, at500] = crack.often;
  assert.deepStrictEqual(none, { none: true, state: 'play' }, 'none before 20');
  for (const [name, o, mean] of [['20', at20, 20], ['50', at50, 14], ['80', at80, 7], ['500', at500, 7]]) {
    assert(Math.abs(o.mean - mean) <= 1 && o.least > 0.65 * mean && o.most < 1.35 * mean && o.state === 'play' && !o.used, `at ${name}, about every ${mean} s, one at a time: ${crackTold}`);
  }
  assert.deepStrictEqual([crack.caught, crack.clear, crack.graze], [['over', 1.21], ['play', 'play'], ['over', 'over']], `deadly after 1.2 s, only where the ring is: ${crackTold}`);
  assert.deepStrictEqual([crack.words, crack.ending], [['Firecracker!', 'Get out of the ring before it bursts'], [true, true]], `says why: ${crackTold}`);
  assert.deepStrictEqual(crack.dodged, [['play', null], ['play', null]], 'rise or fall out of it');
  assert(crack.highest - 66 > 150 && crack.lowest + 66 < 500, `the top of the sky is never touched: ${crackTold}`);
  assert(crack.drift < 6 && !crack.cleared[0] && !crack.cleared[1], `aimed for the wind, cleared on restart: ${crackTold}`);
  // What it looks like. Each part is painted alone on a clear canvas and read back.
  const looks = () => night.evaluate(() => {
    frame = () => {};
    const X = 180, Y = 300, R = CRACK_R;
    const paint = what => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); what(); return ctx.getImageData(0, 0, W, H).data; };
    const scan = (data, see) => { for (let i = 0; i < data.length; i += 4) if (data[i + 3]) see(Math.hypot(i / 4 % W - X, Math.floor(i / 4 / W) - Y), data[i + 3], data[i] + data[i + 1] + data[i + 2], Math.floor(i / 4 / W)); };
    const farthest = data => { let most = 0; scan(data, (d, a) => { if (a > 30) most = Math.max(most, d); }); return most; };
    const full = data => { let n = 0; scan(data, (d, a) => { if (d < R - 3 && a > 80) n++; }); return n / (Math.PI * (R - 3) ** 2); };
    const light = data => { let sum = 0, n = 0; scan(data, (d, a, rgb) => { if (d < R - 8) { sum += rgb / 3 * a / 255; n++; } }); return n ? sum / (Math.PI * (R - 8) ** 2) : 0; };
    const painted = data => { let n = 0, top = H, bottom = 0; scan(data, (d, a, rgb, y) => { n++; top = Math.min(top, y); bottom = Math.max(bottom, y); }); return { n, top, bottom }; };
    const out = {};
    reset(); state = 'play';
    // The ring fills as the time runs out.
    out.filling = [0.1, 0.45, 0.8, 1.18].map(age => { cracker = { x: X, y: Y, age }; return full(paint(drawCracker)); });
    // The rocket climbs from the rooftops, smoke behind it that thins away.
    out.rocket = [0.1, 0.5].map(age => painted(paint(() => drawRocket(X, Y, age))));
    out.trail = [painted(paint(() => drawTrail(X, Y, 0.5))).n, painted(paint(() => drawTrail(X, Y, CRACK_WARN + 0.7))).n];
    cracker = null;
    const at = (age, turn = 1) => { blast = { x: X, y: Y, age, turn }; return paint(drawBlast); };
    const part = (draw, age, turn) => { blast = { x: X, y: Y, age, turn }; const it = blast; return paint(() => draw(it)); };
    let bright = 0, deadly = 0, emberAlpha = 0, early = 0;
    for (let age = 0; age < BLAST_SECONDS; age += 0.03) for (let turn = 0; turn < 6.3; turn += 0.7) {
      bright = Math.max(bright, farthest(part(drawSparks, age, turn)));
      if (age < CRACK_BANG) { deadly = Math.max(deadly, farthest(at(age, turn))); early += painted(part(drawEmbers, age, turn)).n; }
      else scan(part(drawEmbers, age, turn), (d, a) => { emberAlpha = Math.max(emberAlpha, a); });
    }
    const sparkly = data => { let n = 0; scan(data, (d, a) => { if (a > 200) n++; }); return n; };
    out.inside = { bright, deadly, early, emberAlpha, sparks: sparkly(part(drawSparks, 0.25, 1)) };
    out.embers = painted(part(drawEmbers, 0.9, 1));
    out.smoke = [0.5, 1.4].map(age => painted(part(drawSmoke, age, 1)).n);
    // The flash is a soft glow: full in the middle, faint by the edge. No solid disc.
    out.flash = [[0, 0], [0, R - 6], [0, -(R - 6)]].map(([dx, dy]) => at(0.001)[((Y + dy) * W + X + dx) * 4 + 3]);
    const used = new Set(), stroke = ctx.stroke, fill = ctx.fill;
    ctx.stroke = function () { used.add(ctx.strokeStyle); stroke.apply(this, arguments); };
    ctx.fill = function () { used.add(ctx.fillStyle); fill.apply(this, arguments); };
    for (const age of [0.01, 0.2, 0.7]) at(age);
    ctx.stroke = stroke; ctx.fill = fill;
    out.meaning = [...used].filter(c => c === '#ffd23f' || c === '#4fc3f7');
    out.colours = SPARKS.filter(c => used.has(c)).length;
    out.glow = [[0.05, 0, 10], [0.25, 0, 10], [0.31, 0, 10], [0.05, 150, 10], [0.05, 0, -140]].map(([age, dx, dy]) => { blast = { x: X, y: Y, age, turn: 0 }; return paint(drawGlow)[((ROOF + dy) * W + X + dx) * 4 + 3]; });
    // It outlasts the danger by a moment, once per firecracker, and a restart clears it.
    reset(); state = 'play'; cracker = { x: X, y: Y, age: CRACK_WARN + 0.01 };
    let shown = 0; for (let i = 0; i < 300; i++) { animateBlast(1 / 100); if (blast) shown++; }
    out.lasts = shown / 100;
    cracker = { x: X, y: Y, age: CRACK_WARN + 0.01 }; animateBlast(0); const made = !!blast; reset(); out.cleared = [made, blast];
    // Caught by it, the sparks wait out the pause; a rival's cut does not wind them back.
    state = 'play'; cracker = { x: X, y: Y, age: CRACK_WARN }; animateBlast(0); state = 'over'; hit = { x: X, y: Y, burst: true }; frozen = 0.5;
    for (let i = 0; i < 100; i++) animateBlast(1 / 100);
    out.held = blast && blast.age;
    blast.age = 0.6; hit = { x: X, y: Y }; animateBlast(0.01); out.kept = blast && blast.age;
    reset();
    // What reduced motion is shown.
    cracker = { x: X, y: Y, age: CRACK_WARN + 0.05 }; blast = { x: X, y: Y, age: 0.01, turn: 1 }; state = 'play';
    const one = paint(drawCracker); cracker.age = CRACK_WARN + 0.3; blast.age = 0.3; const two = paint(drawCracker);
    out.still = one.every((v, i) => v === two[i]);
    out.calmLight = light(one); out.calmGlow = painted(paint(drawGlow)).n;
    let rockets = 0; const r = drawRocket, tr = drawTrail; drawRocket = drawTrail = () => rockets++;
    cracker = { x: X, y: Y, age: 0.6 }; paint(drawCracker); drawRocket = r; drawTrail = tr;
    out.rockets = rockets;
    reset();
    return out;
  });
  var look = await looks(), shows = JSON.stringify(look), CRACK_REACH = 48;
  assert(look.filling.every((v, i) => !i || v > look.filling[i - 1] + 0.1) && look.filling[0] < 0.2 && look.filling[3] > 0.9, `the ring fills up: ${shows}`);
  assert(look.rocket[0].bottom > 480 && look.rocket[1].top < look.rocket[0].top - 60 && look.trail[0] > 100 && !look.trail[1], `a rocket climbs from the rooftops and its smoke fades: ${shows}`);
  assert(look.inside.bright > CRACK_REACH - 8, `the sparks fill the ring: ${shows}`);
  assert(look.flash[0] > 240 && look.flash.slice(1).every(a => a > 5 && a < 90), `a soft flash, brightest in the middle: ${shows}`);
  const { bright, deadly, early, emberAlpha, sparks } = look.inside;
  assert(bright <= CRACK_REACH + 1.5 && deadly <= CRACK_REACH + 1.5 && !early && emberAlpha > 0 && emberAlpha <= 140, `nothing that looks dangerous leaves the ring: ${shows}`);
  assert(sparks > 1200 && look.smoke[0] > 2500 && look.smoke[1] > 6000 && look.embers.bottom > 300 + CRACK_REACH + 15, `full strength: thick sparks and smoke, embers falling: ${shows}`);
  assert(!look.meaning.length && look.colours >= 4, `coloured sparks, none in my kite's yellow or blue: ${shows}`);
  assert(look.glow[0] > 60 && look.glow[0] < 100 && look.glow[1] > 5 && !look.glow[2] && look.glow[3] > 15 && look.glow[3] < look.glow[0] && !look.glow[4], `the rooftops below light up gently and are dark again within 0.3 s: ${shows}`);
  assert(look.lasts > 1.6 && look.lasts < 2 && look.cleared[0] && !look.cleared[1], `sparks and smoke last a moment: ${shows}`);
  assert(Math.abs(look.held - 0.2) < 0.001 && look.kept > 0.6, `held through the pause: ${shows}`);
  // Never over the danger: every effect is painted before any string or kite.
  assert.deepStrictEqual(await night.evaluate(() => {
    reset(); state = 'play'; cracker = { x: 180, y: 300, age: CRACK_WARN + 0.02 }; blast = { x: 180, y: 300, age: 0.02, turn: 1 };
    rivals = [makeRival()]; rivals[0].x = 200;
    const order = [], real = [drawGlow, drawCracker, string, drawKite];
    const note = (name, f) => (...a) => { if (order.at(-1) !== name) order.push(name); f(...a); };
    drawGlow = note('effect', real[0]); drawCracker = note('effect', real[1]); string = note('danger', real[2]); drawKite = note('danger', real[3]);
    draw(); [drawGlow, drawCracker, string, drawKite] = real; reset();
    return order;
  }), ['effect', 'danger'], 'strings and kites are painted over the burst');
  await night.emulateMedia({ reducedMotion: 'reduce' });
  const hushed = await looks();
  assert(hushed.still && hushed.calmLight < 160 && !hushed.calmGlow && !hushed.rockets, `reduced motion: a still burst, no flash, glow or rocket: ${JSON.stringify(hushed)}`);
  assert(hushed.filling[3] > 0.9 && hushed.filling[0] < 0.2, 'the ring still fills');
  // Out of the game, my string goes slack and falls, a different way each time, and the ring fades.
  await night.emulateMedia({ reducedMotion: 'no-preference' });
  const deaths = () => night.evaluate(() => {
    frame = () => {};
    const out = {};
    const die = kind => {
      reset(); state = 'play'; kite.y = kind === 'crash' ? ROOF + 1 : 260; kite.vy = 60;
      state = 'over';
      if (kind === 'cut') hit = along(ANCHOR, kite, sagOf(kite.vy), 10)[6];
      if (kind === 'burst') hit = { x: kite.x, y: kite.y, burst: true };
      frozen = kind === 'crash' ? 0 : 0.5;
    };
    const run = seconds => { for (let t = 0; t < seconds - 0.001; t += 0.05) { if (frozen) frozen = Math.max(0, frozen - 0.05); else afterDeath(0.05); } };
    const look = () => { // my string (the only one 3 wide): how far it bows from straight; the ring; flames
      const real = { string, trace, drawKite, drawFlame }, arc = ctx.arc, seen = { bow: null, ring: 0, flames: 0, kite: null, end: null };
      const bow = points => {
        const a = points[0], b = points.at(-1), len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        seen.bow = Math.max(...points.map(p => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / len));
        seen.end = [b.x, b.y];
      };
      string = (a, b, sag, color, width, b2) => { if (width === 3) bow(along(a, b, sag, 20)); real.string(a, b, sag, color, width, b2); };
      trace = (points, color, width) => { if (width === 3) bow(points); real.trace(points, color, width); };
      drawKite = (k, color, ...rest) => { if (k !== null && Math.abs(k.x - KITE_X) < 200) seen.kite = color; real.drawKite(k, color, ...rest); };
      drawFlame = (...a) => { seen.flames++; real.drawFlame(...a); };
      ctx.arc = function (x, y, r, ...rest) { if (r === 12 && hit && x === hit.x && y === hit.y) seen.ring = +ctx.globalAlpha.toFixed(2); arc.call(this, x, y, r, ...rest); };
      draw();
      ({ string, trace, drawKite, drawFlame } = real); ctx.arc = arc;
      return seen;
    };
    for (const kind of ['cut', 'burst', 'crash']) {
      die(kind);
      const paused = look(); run(0.65); const early = look(); run(0.3); const falling = look(); run(1.2); const gone = look();
      const shapes = [0, 1, 2, 3, 4, 5].map(() => { die(kind); run(kind === 'crash' ? 0.6 : 1.1); return look().bow; });
      out[kind] = { paused, early, falling, gone, shapes };
    }
    reset(); out.cleared = look().bow;
    return out;
  });
  const died = await deaths(), told2 = JSON.stringify(died, (k, v) => ['paused', 'early', 'gone'].includes(k) ? undefined : v);
  for (const kind of ['cut', 'burst', 'crash']) {
    const { paused, falling, gone, shapes } = died[kind];
    assert(paused.bow < 10, `${kind}: taut while the game pauses on it: ${told2}`);
    assert(falling.bow > 25, `${kind}: then the string goes slack: ${told2}`);
    assert(gone.bow === null && !gone.ring, `${kind}: and it is gone, ring and all: ${told2}`);
    assert(Math.max(...shapes) - Math.min(...shapes) > 2, `${kind}: a different fall each time: ${told2}`);
  }
  for (const kind of ['cut', 'burst']) {
    const { paused, early, falling } = died[kind];
    assert(paused.ring === 1 && early.ring < 1 && early.ring > falling.ring, `${kind}: the ring fades away: ${told2}`);
    assert(falling.end[1] > paused.end[1] + 30, `${kind}: the loose end falls: ${told2}`);
  }
  assert(died.burst.paused.flames === 1 && died.burst.falling.flames === 1 && !died.cut.falling.flames && !died.crash.falling.flames, `only a firecracker sets it alight, with one flame: ${told2}`);
  assert(died.burst.falling.kite === null && died.cut.falling.kite === '#4fc3f7', `the burnt kite is drawn burnt: ${told2}`);
  assert(died.cleared < 10, 'a restart has its string back');
  // The burnt kite blackens from one edge, holes, shrinks and is gone in 1.5 s, shedding smoke and embers.
  const burning = () => night.evaluate(() => {
    const X = 180, Y = 300;
    const paint = what => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); what(); return ctx.getImageData(0, 0, W, H).data; };
    const kite0 = u => paint(() => drawBurnt({ x: X, y: Y }, 0, u));
    const count = (data, see) => { let n = 0; for (let i = 0; i < data.length; i += 4) if (see(data[i + 3], data[i] + data[i + 1] + data[i + 2], Math.floor(i / 4 / W))) n++; return n; };
    const out = {};
    out.size = [0, 0.3, 0.6, 0.85, 1].map(u => count(kite0(u), a => a > 200));
    const early = kite0(0.25), black = (a, rgb) => a > 200 && rgb < 60;
    out.black = [count(early, (a, rgb, y) => black(a, rgb) && y > Y), count(early, (a, rgb, y) => black(a, rgb) && y < Y - 4)];
    const alpha = (data, x, y) => data[(Math.round(y) * W + Math.round(x)) * 4 + 3];
    out.hole = [0, 0.5].map(u => { const s = calm.matches ? 1 : 1 - 0.35 * u; return alpha(kite0(u), X + 5 * s, Y - 7 * s); });
    const flame = u => paint(() => drawFlame({ x: X, y: Y }, 0, u));
    air = 0; const one = flame(0.3); air = 0.11; const two = flame(0.3);
    out.flickers = one.some((v, i) => v !== two[i]);
    out.flame = [count(one, a => a > 100), count(flame(1), a => a > 0)];
    const run = seconds => { for (let t = 0; t < seconds - 0.001; t += 0.05) { if (frozen) frozen = Math.max(0, frozen - 0.05); else afterDeath(0.05); } };
    const burst = () => { reset(); state = 'play'; kite.y = 260; state = 'over'; hit = { x: kite.x, y: kite.y, burst: true }; frozen = 0.5; };
    const shed = () => [soot.filter(p => !p.ember).length, soot.filter(p => p.ember).length];
    burst(); run(0.5); out.paused = shed();
    run(0.8); out.during = shed(); out.puffs = soot.filter(p => !p.ember).map(p => Math.round(p.x));
    let drawn = 0; const real = drawBurnt; drawBurnt = (k, a, u) => { if (u < 1) drawn++; real(k, a, u); };
    run(0.65); draw(); out.nearEnd = drawn; run(0.1); draw(); out.after = drawn - out.nearEnd; drawBurnt = real;
    run(1.5); out.settled = shed();
    burst(); run(1.3); out.again = soot.filter(p => !p.ember).map(p => Math.round(p.x));
    reset(); out.cleared = soot.length;
    return out;
  });
  // Each game differs: the gap, the height and the side the rocket comes from. The burst stays dodgeable.
  const picks = await night.evaluate(() => {
    const game = () => {
      reset(); state = 'play'; score = 20; spawnIn = 1e9;
      const list = [];
      let was = null, since = 0;
      for (let i = 0; i < 120 * 90 && list.length < 3; i++) {
        kite.y = 300; kite.vy = 0; held = false; stepCracker(DT); since += DT;
        if (cracker && cracker !== was) { was = cracker; const before = [cracker.x, cracker.y]; drawCracker(); list.push({ gap: +since.toFixed(1), y: Math.round(cracker.y), from: Math.round(takeoff()), moved: cracker.x !== before[0] || cracker.y !== before[1] }); since = 0; }
      }
      return list;
    };
    const many = Array.from({ length: 40 }, () => game()).flat();
    const paint = from => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); drawRocket(180, 300, 0.05, from); const d = ctx.getImageData(0, 0, W, H).data; let x = 0, n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) { x += (i - 3) / 4 % W; n++; } return x / n; };
    const lands = from => { ctx.clearRect(0, 0, W, H); drawRocket(180, 300, CRACK_WARN, from); const d = ctx.getImageData(0, 0, W, H).data; let x = 0, n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) { x += (i - 3) / 4 % W; n++; } return x / n; };
    const out = { gaps: new Set(many.map(m => m.gap)).size, heights: new Set(many.map(m => m.y)).size, froms: many.map(m => m.from), moved: many.some(m => m.moved),
                  starts: [paint(-100), paint(100)], lands: [lands(-100), lands(100)] };
    reset(); return out;
  });
  const picked = JSON.stringify(picks);
  assert(picks.gaps > 20 && picks.heights > 20, `the gap and height differ from game to game: ${picked}`);
  assert(picks.froms.filter(f => f < -40).length > 20 && picks.froms.filter(f => f > 40).length > 20 && new Set(picks.froms).size > 40 && !picks.moved, `the rocket comes from either side, and the burst does not move: ${picked}`);
  assert(picks.starts[0] < 120 && picks.starts[1] > 240 && picks.lands.every(x => Math.abs(x - 180) < 6), `it flies across to the ring: ${picked}`);
  const fire = await burning(), fired = JSON.stringify(fire);
  assert(fire.size[0] > fire.size[1] && fire.size[1] > fire.size[2] && fire.size[2] > fire.size[3] && fire.size[3] > 0 && !fire.size[4], `it shrinks away: ${fired}`);
  assert(fire.black[0] > 30 && fire.black[0] > 3 * fire.black[1], `black from the burning edge first: ${fired}`);
  assert(fire.hole[0] > 200 && fire.hole[1] < 60, `and holed: ${fired}`);
  assert(fire.flickers && fire.flame[0] > 80 && !fire.flame[1], `a flickering flame, out when the kite is: ${fired}`);
  assert(!fire.paused[0] && fire.during[0] > 4 && fire.during[1] > 1 && !fire.settled[0] && !fire.settled[1] && !fire.cleared, `smoke and embers while it burns: ${fired}`);
  assert(fire.nearEnd === 1 && !fire.after, `burnt out 1.5 s after it starts to fall: ${fired}`);
  assert(JSON.stringify(fire.puffs) !== JSON.stringify(fire.again), `smoke drifts differently each time: ${fired}`);
  await night.emulateMedia({ reducedMotion: 'reduce' });
  const hung = await deaths(), cold = await burning();
  assert(!cold.flickers && !cold.during[0] && !cold.during[1] && cold.size[1] > 0 && !cold.size[4], `reduced motion: a still flame, no smoke or embers: ${JSON.stringify(cold)}`);
  for (const kind of ['cut', 'burst', 'crash']) {
    assert(hung[kind].falling.bow < 10 && hung[kind].gone.bow === null && !hung[kind].gone.ring, `reduced motion: nothing swings, string and ring just fade: ${JSON.stringify(hung[kind])}`);
  }
  await night.close();

  // While someone's best is under 10, words beside the kite say what its colour means.
  const words = await browser.newPage({ viewport: { width: 390, height: 844 } });
  words.on('pageerror', e => errors.push(e.message));
  await words.goto('file://' + __dirname + '/index.html');
  const tags = await words.evaluate(() => {
    frame = () => {};
    const said = () => {
      const list = [], fill = ctx.fillText;
      ctx.fillText = function (s) { if (/CUT|DANGER/.test(s)) list.push(String(s)); fill.apply(this, arguments); };
      draw(); ctx.fillText = fill; return list.join();
    };
    const look = (now, rise, record) => { reset(); state = now; held = rise; best = record; kite.vy = rise ? -100 : 100; return said(); };
    const which = [look('play', true, 0), look('play', false, 0), look('play', true, 9), look('play', true, 10), look('play', false, 10), look('ready', false, 0), look('over', false, 0)];

    // Over many games, against what is really drawn: never on a string or a kite.
    let seed = 99; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const paintString = string, paintKite = drawKite, paintPiece = trace, fill = ctx.fillText;
    let points, box;
    trace = (line, color, width) => {
      for (let i = 1; i < line.length; i++) for (let j = 0; j <= 20; j++) points.push({ x: line[i - 1].x + (line[i].x - line[i - 1].x) * j / 20, y: line[i - 1].y + (line[i].y - line[i - 1].y) * j / 20 });
      paintPiece(line, color, width);
    };
    string = (a, b, sag, color, width) => {
      const c = bend(a, b, sag);
      for (let i = 0; i <= 300; i++) { const t = i / 300, u = 1 - t; points.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y }); }
      paintString(a, b, sag, color, width);
    };
    drawKite = (k, color, angle, phase) => {
      const at = (x, y) => points.push({ x: k.x + x * Math.cos(angle) - y * Math.sin(angle), y: k.y + x * Math.sin(angle) + y * Math.cos(angle) });
      for (let y = -18; y <= 18; y += 2) { const half = 14 * (1 - Math.abs(y) / 18); for (let x = -half; x <= half; x += 3.5) at(x, y); }
      for (let i = 1; i <= 8; i++) at(Math.sin(clock * 8 + phase - i * 0.8) * i * 0.9, 18 + i * 5.5);
      paintKite(k, color, angle, phase);
    };
    ctx.fillText = function (s, x, y) {
      if (/CUT$|DANGER$/.test(s)) { const m = this.measureText(s); box = [x - m.width / 2, x + m.width / 2, y - m.actualBoundingBoxAscent, y + m.actualBoundingBoxDescent]; }
      fill.apply(this, arguments);
    };
    best = 0;
    let looked = 0, shown = 0, covered = 0;
    for (let g = 0; g < 30; g++) {
      reset(); state = 'play';
      for (let i = 0; i < 2400; i++) {
        held = kite.y > 220 + g * 8; step();
        if (state === 'over') { state = 'play'; hit = null; }
        if (i % 6) continue;
        note = null; points = []; box = null; draw(); looked++; // other words stand the label aside
        if (!box) continue;
        shown++;
        if (points.some(p => p.x > box[0] && p.x < box[1] && p.y > box[2] && p.y < box[3])) covered++;
      }
    }
    return { which, looked, shown, covered };
  });
  assert.deepStrictEqual(tags.which, ['\u25b2 CUT', '\u25bc DANGER', '\u25b2 CUT', '', '', '', '']);
  assert(tags.covered === 0 && tags.shown > 0.97 * tags.looked, `words clear of strings and kites: ${JSON.stringify(tags)}`);
  console.log(`colour words shown ${tags.shown}/${tags.looked}`);
  // From a best of 10, the start hint and the cut message go too.
  const help = await words.evaluate(() => {
    const said = () => {
      const list = [], fill = ctx.fillText;
      ctx.fillText = function (s) { list.push(String(s)); fill.apply(this, arguments); };
      draw(); ctx.fillText = fill; return list.filter(s => /CUT|DANGER|Click|rising when|Cut!/.test(s));
    };
    return [9, 10, 250].map(record => {
      reset(); best = record; const ready = said();
      state = 'play'; held = true; kite.vy = -100; score = 1; note = { x: 100, y: 400, left: 1 };
      return [ready, said().sort()];
    });
  });
  const hint = ['Click, tap or hold Space', 'to be rising when strings cross'];
  assert.deepStrictEqual(help, [[hint, ['Cut! You were rising']], [[], []], [[], []]]);
  await words.close();

  // A newcomer's lessons: large words beside the kite, and the game slowed while they are new.
  const learner = await browser.newPage({ viewport: { width: 390, height: 844 } });
  learner.on('pageerror', e => errors.push(e.message));
  await learner.goto('file://' + __dirname + '/index.html');
  await learner.evaluate(() => {
    window.tick = frame; frame = () => {}; requestAnimationFrame = () => 0;
    window.pass = seconds => { for (let i = 0; i < Math.round(seconds * 20); i++) tick(last + 50); };
    window.said = () => {
      const list = [], fill = ctx.fillText;
      ctx.fillText = function (s) { list.push({ s: String(s), px: parseFloat(this.font.match(/([\d.]+)px/)[1]) }); fill.apply(this, arguments); };
      let fingers = 0; const real = drawFinger; drawFinger = (...a) => { fingers++; real(...a); };
      draw(); ctx.fillText = fill; drawFinger = real;
      const big = list.filter(w => w.px >= LESSON_SIZE && !/^\d+$/.test(w.s));
      return { words: big.map(w => w.s).join(' '), px: [...new Set(big.map(w => w.px))], fingers, small: list.filter(w => /\u25b2|\u25bc|=.*you/.test(w.s)).length };
    };
    window.start = (record, holding) => { reset(); best = record; state = 'play'; held = holding; spawnIn = 1e9; kite.y = 250; kite.vy = 0; };
  });
  // A still rival that stays red or grey, well clear of my string's end, so nothing is cut, and a
  // kite held in place, so it is yellow while the button is down and blue while it is not.
  const HOLD = 'HOLD to go up and CUT', RED = 'Red rising: stay yellow!', NOW = 'Red rising: HOLD!', DANGER = 'Blue = DANGER';
  const lessons = await learner.evaluate(() => {
    const real = step; let red = false;
    step = () => { real(); kite.y = 250; kite.vy = 0; atTop = 0; for (const r of rivals) r.vy = red ? -40 : 40; };
    const rival = (isRed, x = KITE_X + 100) => { red = isRed; rivals = [{ x, base: 120, y: 120, vy: isRed ? -40 : 40, vx: 0, amp: 0, w: 0, t: 0, cut: false }]; };
    const out = {}, sizes = new Set();
    // One frame, as the player sees it: the words, and how fast the game ran in it (by the clock).
    const see = name => {
      const from = elapsed; tick(last + 50);
      const seen = said(); if (state === 'play') seen.px.forEach(px => sizes.add(px));
      out[name] = [seen.words, pace(), (elapsed - from) / 0.05 > 0.9 ? 'full' : 'slowed', seen.small, seen.fingers];
    };
    const game = (best, holding) => { for (const tip of TIPS) tip.left = null; start(best, holding); };

    game(0, false); rival(false, 500); see('far');
    rival(false); see('first'); pass(3); see('waits');
    rival(true); see('redBlue'); held = true; see('redYellow'); held = false; see('redBlueAgain'); pass(2); see('redBlueRead');

    game(0, false); rival(false); see('fresh'); held = true; see('holdYellow'); held = false; see('holdBlue'); held = true; see('holdBack');
    pass(1.2); see('holdDone');
    held = false; see('danger'); held = true; see('pressed'); held = false; see('dangerBack');
    rival(true); see('redBeatsDanger'); rival(false); pass(2); see('dangerRead'); held = true; pass(0.1); held = false; see('dangerNotAgain');

    game(0, true); rival(true); see('redBeatsHold'); rival(false); see('thenHold');
    game(10, false); rival(true); see('expert');
    game(0, false); rival(false); see('before'); state = 'over'; hit = { x: 100, y: 400 }; frozen = 0; see('dead'); out.deadLesson = lesson;
    press(); out.oneTap = state; release(); reset(); out.cleared = lesson;
    out.sizes = sizes.size;
    step = real;
    return out;
  });
  const slowed = (words, fingers = 0) => [words, 0.3, 'slowed', 0, fingers], brisk = words => [words, 1, 'full', 0, 0];
  const unsaid = name => assert(!lessons[name][0] && lessons[name][1] === 1 && lessons[name][2] === 'full', `${name}: no lesson, full speed: ${JSON.stringify(lessons[name])}`);
  const is = (name, want) => assert.deepStrictEqual(lessons[name], want, `${name}: ${JSON.stringify(lessons[name])}`);
  unsaid('far');
  // 1. HOLD: before the first hold, and after that only while yellow.
  is('first', slowed(HOLD, 1)); is('waits', slowed(HOLD, 1));
  is('fresh', slowed(HOLD, 1)); is('holdYellow', slowed(HOLD, 1)); unsaid('holdBlue'); is('holdBack', slowed(HOLD, 1)); unsaid('holdDone');
  // 2 and 3. A red kite rising: by my colour, and ahead of everything else.
  is('redBlue', slowed(NOW)); is('redYellow', brisk(RED)); is('redBlueAgain', slowed(NOW));
  is('redBlueRead', brisk(NOW)); // said every time, slowed only until it has been read
  is('redBeatsDanger', slowed(NOW)); is('redBeatsHold', brisk(RED)); is('thenHold', slowed(HOLD, 1));
  // 4. DANGER: only while blue, gone with the slow motion the moment I press, until it has been read.
  is('danger', slowed(DANGER)); unsaid('pressed'); is('dangerBack', slowed(DANGER)); unsaid('dangerRead'); unsaid('dangerNotAgain');
  unsaid('expert'); assert.strictEqual(lessons.deadLesson, null, 'gone on death');
  assert(lessons.sizes === 1 && lessons.oneTap === 'play' && lessons.cleared === null, `all as large, one tap restarts: ${JSON.stringify(lessons)}`);

  // Real flight, every frame of many games: the words always agree with the colour on screen.
  const agree = await learner.evaluate(() => {
    let dice = 9; const roll = () => (dice = dice * 16807 % 2147483647) / 2147483647;
    const random = Math.random; Math.random = roll;
    const cord = string, fill = ctx.fillText;
    const lines = Object.values(LESSONS).flat().map(([w]) => w);
    const wrong = [], count = {};
    let frames = 0, ceiling = 0;
    for (let g = 0; g < 300; g++) {
      for (const tip of TIPS) tip.left = null; start(0, true); spawnIn = 0.5; note = null;
      for (let i = 0; i < 600 && state === 'play'; i++) {
        best = 0; // stay a newcomer
        if (kite.y > 430) held = true; else if (roll() < 0.08) held = !held;
        tick(last + 50);
        if (state !== 'play') break;
        let mine; const big = [], small = [];
        string = (a, ...rest) => { if (a === ANCHOR) mine = rest[2]; cord(a, ...rest); };
        ctx.fillText = function (w) { if (lines.includes(w)) big.push(w); else if (/CUT|DANGER|you can|Cut!/.test(w)) small.push(w); fill.apply(this, arguments); };
        draw(); string = cord; ctx.fillText = fill;
        const words = big.join(' '), yellow = mine === '#ffd23f', red = rivals.some(r => nearMe(r) && r.vy < 0);
        const fits = { 'HOLD to go up and CUT': !red && (yellow || !taught.held), 'Red rising: stay yellow!': red && yellow,
                       'Red rising: HOLD!': red && !yellow, 'Blue = DANGER': !red && !yellow, '': !red };
        const bad = !fits[words] ? 'words' : big.length && small.length || small.length > 1 ? 'two at once'
          : small.some(w => /YELLOW|\u25b2/.test(w) ? !yellow : /BLUE|\u25bc/.test(w) ? yellow : false) ? 'label colour'
          : !words && pace() !== 1 ? 'slow with nothing to read' : '';
        if (bad) wrong.push({ bad, g, i, words, small, yellow, red });
        frames++; count[words] = (count[words] || 0) + 1; ceiling += held && !yellow;
      }
    }
    Math.random = random; reset();
    return { wrong: wrong.length, first: wrong.slice(0, 3), frames, ceiling, count };
  });
  assert(!agree.wrong, `words and colour always agree: ${JSON.stringify(agree)}`);
  assert([HOLD, RED, NOW, DANGER].every(w => agree.count[w] > 20) && agree.ceiling > 20, `each was put to the test: ${JSON.stringify(agree)}`);
  console.log('lesson frames checked', JSON.stringify(agree));

  // Never over a string or a kite: drawn under them all, and beside them where there is room.
  const placed = await learner.evaluate(() => {
    let dice = 5; Math.random = () => (dice = dice * 16807 % 2147483647) / 2147483647;
    const paint = [string, trace, drawKite, drawLesson], fill = ctx.fillText;
    let points, boxes, order;
    const note = name => { if (order.at(-1) !== name) order.push(name); };
    string = (a, b, sag, color, width) => {
      const c = bend(a, b, sag);
      for (let i = 0; i <= 300; i++) { const t = i / 300, u = 1 - t; points.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y }); }
      note('danger'); paint[0](a, b, sag, color, width);
    };
    trace = (line, color, width) => { for (const p of line) points.push(p); note('danger'); paint[1](line, color, width); };
    drawKite = (k, color, angle, phase) => {
      for (let y = -18; y <= 18; y += 3) { const half = 14 * (1 - Math.abs(y) / 18); for (let x = -half; x <= half; x += 3.5) points.push({ x: k.x + x * Math.cos(angle) - y * Math.sin(angle), y: k.y + x * Math.sin(angle) + y * Math.cos(angle) }); }
      note('danger'); paint[2](k, color, angle, phase);
    };
    drawLesson = () => {
      ctx.fillText = function (s, x, y) { const m = this.measureText(s); boxes.push([x - m.width / 2, x + m.width / 2, y - m.actualBoundingBoxAscent, y + m.actualBoundingBoxDescent]); note('words'); fill.apply(this, arguments); };
      paint[3](); ctx.fillText = fill;
    };
    let looked = 0, covered = 0, under = 0, off = 0, far = 0;
    for (let g = 0; g < 30; g++) {
      reset(); best = 0; state = 'play';
      for (let i = 0; i < 2400; i++) {
        held = kite.y > 220 + g * 8; step();
        if (state === 'over') { state = 'play'; hit = null; }
        if (i % 12) continue;
        lesson = { kind: ['hold', 'red', 'blue', 'redHold'][g % 4], age: 0 };
        points = []; boxes = []; order = []; draw(); looked++;
        if (boxes.length !== 2) continue;
        if (order[0] === 'words') under++;
        if (points.some(p => boxes.some(b => p.x > b[0] && p.x < b[1] && p.y > b[2] && p.y < b[3]))) covered++;
        if (boxes.some(b => b[0] < view.left || b[1] > view.right || b[2] < view.top || b[3] > ROOF)) off++;
        if (lessonSpot >= 40) far++; // 40 places beside the kite, then the corners
      }
    }
    [string, trace, drawKite, drawLesson] = paint; lesson = null; reset();
    return { looked, covered, under, off, far };
  });
  assert(placed.under === placed.looked && !placed.off, `always drawn, on screen, and under every string and kite: ${JSON.stringify(placed)}`);
  assert(placed.covered < 0.02 * placed.looked && placed.far < 0.1 * placed.looked, `clear of them, and beside my kite: ${JSON.stringify(placed)}`);
  console.log(`lesson words ${JSON.stringify(placed)}`);
  await learner.emulateMedia({ reducedMotion: 'reduce' });
  assert(await learner.evaluate(() => {
    const paint = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); drawFinger(100, 100); return ctx.getImageData(70, 60, 60, 80).data.join(); };
    air = 0; const one = paint(); air = 0.3; return one === paint();
  }), 'reduced motion: the finger holds still');
  await learner.close();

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

  // Room between rivals: none within 2s of the one before, golden or not, and no big jump in height.
  const room = await page.evaluate(() => {
    const dice = Math.random; let seed = 5;
    Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const meets = crossing; crossing = () => null; // nothing touches, so a long run can be watched
    reset(); state = 'play'; score = cuts = 200; elapsed = RAMP_END; bossNext = 1e9;
    const seen = new Set(), waits = [], jumps = [];
    let golden = 0, last = null;
    for (let i = 0; i < 120 * 600; i++) {
      kite.y = 300; kite.vy = 0; held = false; fuse = 0;
      if (!(i % 1000)) goldAt = cuts; // a golden kite wanted every 8s or so
      step();
      for (const r of rivals) if (!seen.has(r)) {
        seen.add(r); golden += !!r.gold;
        if (last) { waits.push(i * DT - last.at); if (!r.gold) jumps.push(Math.abs(r.base - last.base)); }
        last = { at: i * DT, base: r.base };
      }
    }
    crossing = meets; Math.random = dice;
    return { shortest: Math.min(...waits), furthest: Math.max(...jumps), golden, all: seen.size };
  });
  assert(room.shortest > 1.99, `two seconds at least between rivals: ${JSON.stringify(room)}`);
  assert(room.furthest <= 120, `no big jump from the one before: ${JSON.stringify(room)}`);
  assert(room.golden > 40 && room.all > 200, `golden kites still come: ${JSON.stringify(room)}`);

  // Variety: swing centres spread over the whole usable sky, gaps and the first arrival vary.
  const spread = await page.evaluate(() => {
    // One after another, as in play: each may only be so far from the one before.
    const rivalsMade = Array.from({ length: 5000 }, () => { const r = makeRival(); rivals = [r]; return r; });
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
    window.reseed = n => { seed = n; goldSeed = n; crackSeed = n; };
    const snap = () => ({ kite: { ...kite }, rivals: rivals.map(r => ({ ...r })), score, spawnIn, elapsed, seed, held, atTop, offFor, storm, windTime, cuts, goldAt, golds, goldsCame, goldSeed, cracker: cracker && { ...cracker }, fuse, fuseDue, crackSeed, boss: boss && { ...boss }, bossNext, bosses, bossCuts });
    const load = s => {
      kite = { ...s.kite }; rivals = s.rivals.map(r => ({ ...r }));
      ({ score, spawnIn, elapsed, seed, held, atTop, offFor, storm, windTime, cuts, goldAt, golds, goldsCame, goldSeed, fuse, fuseDue, crackSeed, bossNext, bosses, bossCuts } = s);
      boss = s.boss && { ...s.boss };
      cracker = s.cracker && { ...s.cracker }; state = 'play'; frozen = 0;
    };
    window.survives = seconds => {
      let paths = [snap()];
      for (let n = 0; n < seconds * 5; n++) {
        const next = new Map();
        for (const path of paths) for (const hold of [true, false]) {
          load(path); if (hold) press(); else release();
          for (let i = 0; i < 24 && state === 'play'; i++) step();
          if (state !== 'play') continue;
          const key = [Math.round(kite.y / 15), Math.round(kite.vy / 60), score, held, Math.round(atTop * 5), Math.round(offFor * 10), boss && [boss.phase, boss.hearts, Math.round(boss.x / 10), Math.round(boss.base / 20)]].join();
          if (!next.has(key)) next.set(key, snap());
        }
        paths = [...next.values()]
          .sort((a, b) => b.score - a.score || (a.boss?.hearts ?? 9) - (b.boss?.hearts ?? 9) || Math.abs(a.kite.y - 300) - Math.abs(b.kite.y - 300))
          .slice(0, window.beam || 40); // too few can miss a way through, never invent one
        if (!paths.length) return false;
      }
      load(paths[0]); window.snapshot = () => paths[0]; // carry on from the best line, if asked
      window.most = paths[0].score; // the best any surviving line of play reached
      return true;
    };
  });

  // The search must be able to say no: at the top (not rising), already crossed by a rising rival.
  assert.strictEqual(await page.evaluate(() => {
    reset(); reseed(1); state = 'play'; spawnIn = 1e9; kite.y = TOP; held = true; atTop = 1;
    rivals.push({ x: 100, base: 300, y: 300, vy: 0, vx: 60, amp: 50, w: 2, t: Math.PI / 2, cut: false });
    return survives(2);
  }), false, 'search detects a hopeless position');
  assert.strictEqual(await page.evaluate(() => { // a burst a moment away, too near to leave
    reset(); reseed(1); state = 'play'; spawnIn = 1e9; kite.y = 300; kite.vy = 0;
    cracker = { x: kite.x, y: 300, age: CRACK_WARN - 0.1 };
    return survives(2);
  }), false, 'search sees firecrackers');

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

  // From 50 cuts: a stronger wind, uneven rivals and heavier gravity; more again from 100.
  const hard = await page.evaluate(() => {
    const random = Math.random;
    // One full gust to the left, at a given strength of storm.
    const at = (n, level) => {
      let rolls = 0; Math.random = () => (rolls++, 0.9);
      reset(); state = 'play'; score = n; bossNext = 1e9; storm = level; windTime = GUST_SECONDS / 2; spawnIn = 0; held = false;
      step();
      const made = rolls, moved = rivals[0].vx, vx = moved / quicken(), from = rivals[0].x, gravity = kite.vy / DT, x = kite.x;
      step();
      Math.random = random;
      return { rolls: made, vx, gravity, x, drift: (from - rivals[0].x) / DT - moved };
    };
    const out = { calm: [at(0, 0), at(49, 0)], from50: at(70, 1), from100: at(130, 2) };
    // How it arrives: nothing at 49, then over five seconds from 50, and again from 100.
    reset(); state = 'play'; spawnIn = 1e9;
    bossNext = 1e9; // no boss: this is about the wind
    out.phase = [[49, 5], [50, 2.5], [50, 2.5], [99, 5], [100, 2.5], [100, 5]].map(([n, seconds]) => {
      score = n;
      for (let i = 0; i < seconds * 120; i++) { held = kite.y > 300; step(); }
      return +storm.toFixed(3);
    });
    reset();
    return out;
  });
  assert.deepStrictEqual(hard.phase, [0, 0.5, 1, 1, 1.5, 2]);
  const near = (a, b) => assert(Math.abs(a - b) < 0.01, `${a} should be ${b}`);
  for (const c of hard.calm) { assert.deepStrictEqual([c.rolls, c.vx, c.x], [hard.calm[0].rolls, hard.calm[0].vx, 200], 'as before below 50'); near(c.gravity, 700); near(c.drift, 0); }
  for (const [got, reach, spread, gravity, drift] of [[hard.from50, 36, 0.2, 0.15, 18], [hard.from100, 64.8, 0.3, 0.25, 27]]) {
    near(got.x, 200 - reach);
    near(got.vx, hard.calm[0].vx * (1 + spread * 0.8)); // a roll of 0.9 is 0.8 of the way up
    near(got.gravity, 700 * (1 + gravity));
    near(got.drift, drift);
  }

  // Gusts take turns left and right, smoothly, each warned of beforehand, and never off screen.
  const gusts = await page.evaluate(() => {
    reset(); state = 'play'; score = 150; bossNext = 1e9; storm = 2; spawnIn = 1e9;
    const xs = [], winds = [], warnings = [], turns = [];
    let way = 0;
    for (let i = 0; i < 120 * GUST_SECONDS * 5; i++) {
      held = kite.y > 300; step();
      xs.push(kite.x); winds.push(wind()); warnings.push(turning());
      const now = Math.sign(winds[i]);
      if (!now || now === way) continue;
      way = now;
      let j = i - 1, told = 0;
      while (j >= 0 && !winds[j] && warnings[j] !== now) j--;
      while (j >= 0 && warnings[j] === now) { told++; j--; }
      turns.push([now, +(told / 120).toFixed(1)]);
    }
    const jump = Math.max(...xs.slice(1).map((x, i) => Math.abs(x - xs[i])));
    return { left: Math.min(...xs), right: Math.max(...xs), jump, turns: turns.slice(0, 5), full: winds.filter(w => Math.abs(w) > 0.99).length / winds.length };
  });
  near(gusts.left, 200 - 64.8); near(gusts.right, 200 + 64.8);
  assert(gusts.jump < 0.6, `smooth: ${gusts.jump}px in a step`);
  assert.deepStrictEqual(gusts.turns.map(t => t[0]), [-1, 1, -1, 1, -1], 'left and right in turn');
  assert(gusts.turns.every(t => t[1] >= 1.4), `warned each time: ${JSON.stringify(gusts.turns)}`);
  assert(gusts.full > 0.4, `at full strength much of the time: ${gusts.full}`);

  // Still beatable at full strength: fastest rivals, at different points of the wind.
  assert.deepStrictEqual(await page.evaluate(() => {
    const stuck = [];
    for (let n = 1; n <= 40; n++) {
      for (const y of [90, 300, 470]) for (const vy of [-220, 0, 220]) {
        reset(); reseed(n * 7919); state = 'play'; score = 150; bossNext = 1e9; storm = 2; windTime = n % 24 / 2; elapsed = 120; spawnIn = 1e9;
        const r = makeRival(); r.vx = 90 * speedFactor(RAMP_END) * 1.3 * quicken();
        rivals.push(r); kite.x = homeX(); kite.y = y; kite.vy = vy;
        if (!survives(8)) stuck.push({ n, y, vy });
      }
    }
    return stuck;
  }), [], 'every rival can still be beaten in the strongest wind');
  // And in ordinary play at full strength, rivals arriving as they do, for a minute.
  assert.deepStrictEqual(await page.evaluate(() => {
    const stuck = [];
    for (let n = 1; n <= 24; n++) {
      reset(); reseed(n * 104729); state = 'play'; score = 150; bossNext = 1e9; storm = 2; windTime = n % 12; elapsed = 130;
      if (!survives(60)) stuck.push(n);
    }
    return stuck;
  }), [], 'a minute of the hardest play can be survived');

  // The same speeds whatever the screen's refresh rate.
  const rates = [];
  for (const hz of [60, 144, 165]) {
    const timed = await browser.newPage();
    timed.on('pageerror', e => errors.push(e.message));
    await timed.goto('file://' + __dirname + '/index.html');
    rates.push(await timed.evaluate(async hz => {
      const real = frame; requestAnimationFrame = () => 0; frame = () => {};
      await new Promise(done => setTimeout(done, 100));
      reset(); state = 'play'; score = 130; bossNext = 1e9; elapsed = 130; spawnIn = 1e9; kite.y = 400; kite.vy = 0;
      rivals.push({ x: 1500, base: 250, y: 250, vy: 0, vx: 100, amp: 60, w: 2, t: 0, cut: false });
      held = false; acc = DT / 2; last = 0;
      let now = 0;
      const run = seconds => { for (let i = 0; i < seconds * hz; i++) real(now += 1000 / hz); };
      held = true; run(1); const up = kite.y; held = false; run(1); const down = kite.y; held = true; run(3);
      return [up, down, kite.x, rivals[0].x, rivals[0].y, elapsed, storm, windTime, streakRun];
    }, hz));
    await timed.close();
  }
  for (const other of rates.slice(1)) other.forEach((v, i) => assert(Math.abs(v - rates[0][i]) < 1e-6, `same at every refresh rate: ${JSON.stringify(rates)}`));

  // In a storm the cut check follows the strings exactly as drawn: compare with the canvas itself.
  const matched = await page.evaluate(() => {
    let seed = 31; const roll = (a, b) => a + (seed = seed * 16807 % 2147483647) / 2147483647 * (b - a);
    const real = { move: ctx.moveTo, curve: ctx.quadraticCurveTo, stroke: ctx.stroke };
    let drawn, from, path;
    ctx.moveTo = function (x, y) { from = { x, y }; path = null; real.move.call(this, x, y); };
    ctx.quadraticCurveTo = function (cx, cy, x, y) { path = { a: from, c: { x: cx, y: cy }, b: { x, y } }; real.curve.call(this, cx, cy, x, y); };
    ctx.stroke = function () { if (path && (this.lineWidth === 5 || this.lineWidth === 4) && (path.a.x === ANCHOR.x || path.a.y === H)) drawn[this.lineWidth] = path; real.stroke.call(this); };
    const points = ({ a, b, c }) => Array.from({ length: 401 }, (_, i) => { const t = i / 400, u = 1 - t; return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y }; });
    const cross = (p, q) => {
      // Only segments whose boxes overlap can meet.
      for (let i = 1; i < p.length; i++) for (let j = 1; j < q.length; j++) {
        if (Math.max(p[i - 1].x, p[i].x) < Math.min(q[j - 1].x, q[j].x) || Math.min(p[i - 1].x, p[i].x) > Math.max(q[j - 1].x, q[j].x)) continue;
        if (intersect(p[i - 1], p[i], q[j - 1], q[j])) return true;
      }
      return false;
    };
    const out = { tried: 0, crossed: 0, wrong: 0, curveOnly: 0 };
    for (let n = 0; n < 1500; n++) {
      const mine = n % 2 === 0;
      reset(); state = 'play'; score = 130; bossNext = 1e9; storm = 2; windTime = roll(0, 4 * GUST_SECONDS); spawnIn = 1e9;
      held = mine; kite.y = roll(90, 470); kite.vy = mine ? -100 : 100;
      const r = { x: roll(-40, 300), base: roll(100, 420), vy: 0, vx: 0, amp: 40, w: 2, t: Math.PI / 2, cut: false };
      rivals.push(r); step();
      const found = r.cut || state === 'over';
      const straight = !!intersect(ANCHOR, kite, anchorOf(r), r);
      r.cut = false; state = 'play'; score = 130; hit = null; frozen = 0; note = null;
      drawn = {}; draw();
      if (!drawn[5] || !drawn[4]) continue;
      const seen = cross(points(drawn[5]), points(drawn[4]));
      out.tried++; out.crossed += seen; out.wrong += seen !== found; out.curveOnly += found !== straight;
    }
    Object.assign(ctx, { moveTo: real.move, quadraticCurveTo: real.curve, stroke: real.stroke });
    reset(); held = false;
    return out;
  });
  assert(matched.tried > 1400 && matched.crossed > 100 && matched.curveOnly > 20, `enough to judge: ${JSON.stringify(matched)}`);
  assert(matched.wrong <= 1, `cuts happen where the drawn strings cross: ${JSON.stringify(matched)}`);
  console.log('drawn strings against cut checks', JSON.stringify(matched));

  // Kites and tails follow each gust; the streaks flow with it, longer and quicker when stronger.
  const follow = () => page.evaluate(() => {
    const real = { rotate: ctx.rotate, move: ctx.moveTo, line: ctx.lineTo, arc: ctx.arc };
    const look = (level, t) => {
      reset(); storm = level; windTime = t; clock = 0; streakRun = 0;
      let turn, curl; const points = [];
      ctx.rotate = function (a) { turn = a; real.rotate.call(this, a); };
      ctx.lineTo = function (x, y) { points.push(x); real.line.call(this, x, y); };
      drawKite({ x: 100, y: 300 }, '#fff', 0, 0);
      const tail = points.slice(0, 8), tip = tail[7];
      points.length = 0;
      ctx.moveTo = function (x, y) { points.push(x); real.move.call(this, x, y); };
      ctx.arc = function (x, ...rest) { curl ??= x; real.arc.call(this, x, ...rest); };
      drawWind();
      Object.assign(ctx, { rotate: real.rotate, moveTo: real.move, lineTo: real.line, arc: real.arc });
      const streak = points.slice(0, 11);
      return { turn, tip, long: streak.length ? Math.abs(streak[10] - streak[0]) : 0, ahead: streak.length ? Math.sign(curl - streak[0]) : 0,
               faint: streak.length ? +ctx.strokeStyle.match(/([\d.]+)\)$/)[1] : 0 };
    };
    // How far the streaks travel in a tenth of a second.
    const speed = t => { reset(); state = 'play'; score = 150; bossNext = 1e9; storm = 2; windTime = t; spawnIn = 1e9; for (let i = 0; i < 12; i++) step(); return streakRun; };
    const half = GUST_SECONDS / 2;
    const out = { calm: look(0, half), left: look(2, half), right: look(2, half + GUST_SECONDS), weak: look(2, 0.6), speeds: [speed(half), speed(0.6), speed(half + GUST_SECONDS)] };
    reset();
    return out;
  });
  var moving = await follow(), shows = JSON.stringify(moving);
  assert(moving.calm.turn === 0 && moving.calm.long === 0, `nothing without a storm: ${shows}`);
  assert(moving.left.turn < moving.weak.turn && moving.weak.turn < 0 && moving.right.turn > 0, `kites tip with the gust: ${shows}`);
  assert(moving.left.tip < moving.weak.tip - 5 && moving.right.tip > 20 && moving.left.tip < -20, `tails stream with it: ${shows}`);
  assert(moving.left.long > moving.weak.long + 15 && moving.left.ahead === -1 && moving.right.ahead === 1, `streaks lengthen, curl in front: ${shows}`);
  assert(moving.left.faint > moving.weak.faint && moving.left.faint < 0.45, `faint: ${shows}`);
  assert(moving.speeds[0] < moving.speeds[1] && moving.speeds[1] < 0 && moving.speeds[2] > 0, `faster when stronger, either way: ${shows}`);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const quiet = await follow();
  assert(quiet.left.turn === 0 && quiet.right.turn === 0 && quiet.left.tip === quiet.weak.tip, `reduced motion: kites do not tip: ${JSON.stringify(quiet)}`);
  assert(quiet.left.long === quiet.weak.long && quiet.left.faint > quiet.weak.faint && quiet.left.ahead === -1 && quiet.right.ahead === 1, 'the streaks still say which way and how hard');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // The warning and the streaks are behind every string and kite.
  const layers = await page.evaluate(() => {
    const real = { drawWind, string, drawKite, fill: ctx.fillText };
    const order = [];
    drawWind = () => { order.push('wind'); real.drawWind(); };
    string = (...a) => { order.push('string'); real.string(...a); };
    drawKite = (...a) => { order.push('kite'); real.drawKite(...a); };
    ctx.fillText = function (s) { if (/Wind/.test(s)) order.push(String(s)); real.fill.apply(this, arguments); };
    const see = (level, t, now) => { reset(); state = now; storm = level; windTime = t; order.length = 0; draw(); return order.join(); };
    const out = [see(1, -1, 'play'), see(1, GUST_SECONDS - 1, 'play'), see(1, 2 * GUST_SECONDS - 1, 'play'), see(1, 3, 'play'), see(0, -1, 'play'), see(1, -1, 'over')];
    drawWind = real.drawWind; string = real.string; drawKite = real.drawKite; ctx.fillText = real.fill;
    reset();
    return out;
  });
  assert.deepStrictEqual(layers.slice(0, 4), ['wind,\u25c0 Wind coming,string,kite', 'wind,Wind turning \u25b6,string,kite', 'wind,\u25c0 Wind turning,string,kite', 'wind,string,kite']);
  assert(!layers[4].includes('Wind') && !layers[5].includes('Wind '), `no warning without a storm or after the run: ${layers.slice(4)}`);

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

  // From 20, rivals fly faster: 10% more by each of 40, 60 and 80. Nothing else about them changes.
  const quickened = await page.evaluate(() => {
    const dice = Math.random;
    const at = n => {
      let rolls = 0; Math.random = () => (rolls++, 0.5);
      reset(); state = 'play'; score = n; bossNext = 1e9; storm = 0; elapsed = 130; spawnIn = 0; step();
      const ordinary = rivals[0], wait = spawnIn, used = rolls;
      reset(); state = 'play'; score = n; bossNext = 1e9; storm = 0; elapsed = 130; spawnIn = 1e9; cuts = 5; step();
      return [ordinary.vx / (1 + 0.01 * notches()), wait / (1 - 0.02 * notches()), used, rivals[0].vx];
    };
    const made = [0, 19, 20, 30, 40, 60, 80, 100, 500].map(at); Math.random = dice;
    const [vx, wait, used, gold] = made[0];
    return made.map(m => [+(m[0] / vx).toFixed(3), +(m[3] / gold).toFixed(3), +(m[1] / wait).toFixed(3), m[2] - used]);
  });
  assert.deepStrictEqual(quickened, [1, 1, 1, 1.05, 1.1, 1.2, 1.3, 1.3, 1.3].map((f, i) => [f, f, 1, i > 4 ? 1 : 0]), 'ordinary and golden alike, with the same gaps and dice'); // the wind from 50 has its own roll

  // Beyond 100: shorter gaps and quicker rivals in small notches, up to 1600 and no further.
  const beyond = await page.evaluate(() => {
    const dice = Math.random;
    const at = n => { // one spawn at this score, on fixed dice
      let rolls = 0; Math.random = () => (rolls++, 0.5);
      reset(); state = 'play'; score = n; bossNext = 1e9; storm = 2; windTime = 0; elapsed = 130; spawnIn = 0; step();
      return [notches(), spawnIn, rivals[0].vx / quicken(), rolls];
    };
    const scores = [0, 99, 100, 149, 150, 153, 199, 200, 299, 300, 349, 350, 1599, 1600, 5000];
    const made = scores.map(at); Math.random = dice;
    const plain = made[2];
    reset(); const restarted = notches();
    return { restarted, rows: made.map(([k, gap, vx, rolls]) => [k, +(gap / plain[1]).toFixed(3), +(vx / plain[2]).toFixed(3), rolls - plain[3]]) };
  });
  const notch = k => [k, +(1 - 0.02 * k).toFixed(3), +(1 + 0.01 * k).toFixed(3), 0];
  assert.deepStrictEqual(beyond.rows, [0, 0, 0, 0, 3, 3, 3, 6, 6, 9, 9, 10, 34, 35, 35].map(notch), 'gaps and speed step up at 150, 200, 300 and every 50, and stop at 1600');
  assert.strictEqual(beyond.restarted, 0, 'restart begins again');
  // At the hardest there is, a way through remains: with ordinary luck, and with every gap the
  // shortest and every rival at its fastest or slowest.
  assert.deepStrictEqual(await page.evaluate(() => {
    const stuck = [], make = makeRival, one = step;
    window.beam = 150; // this dense, 40 lines of play can all run into the same trap
    for (const worst of [false, true]) {
      if (worst) {
        makeRival = () => { const r = make(); r.vx = 90 * speedFactor(elapsed) * (1 + 0.01 * notches()) * quicken() * (Math.random() < 0.5 ? 0.7 : 1.3); return r; };
        step = () => { one(); spawnIn = Math.min(spawnIn, GAP_MIN * gapFactor(elapsed) * (1 - 0.02 * notches())); };
      }
      for (let n = 1; n <= (worst ? 8 : 16); n++) {
        reset(); reseed(n * 104729); state = 'play'; score = 1600; bossNext = 1e9; storm = 2; windTime = n % 12; elapsed = 130;
        if (!survives(60)) stuck.push({ worst, n });
      }
    }
    makeRival = make; step = one; window.beam = 0;
    return stuck;
  }), [], 'the top difficulty can still be survived');

  // A firecracker, the wind and the fastest rival together: always a way through, wherever each is.
  const trio = await page.evaluate(() => {
    const stuck = []; let tried = 0;
    for (const [n, level] of [[20, 0], [50, 1], [150, 2], [1600, 2]]) for (const cy of CRACK_Y.concat(300)) {
      for (const later of [-60, 0, 60, 120, 200, 280]) for (const y of [90, 200, 300, 400, 480]) {
        reset(); reseed(++tried); state = 'play'; score = n; bossNext = 1e9; storm = level; windTime = tried % 24 / 2; elapsed = 130; spawnIn = 1e9;
        const r = makeRival(); r.vx = 90 * speedFactor(RAMP_END) * (1 + 0.01 * notches()) * quicken() * (level ? 1.3 : 1); r.x += later; rivals.push(r);
        kite.x = homeX(); kite.y = y; kite.vy = [-220, 0, 220][tried % 3];
        cracker = { x: KITE_X + wind(windTime + CRACK_WARN) * byStorm(REACH), y: cy, age: 0 };
        if (!survives(5)) stuck.push({ n, cy, later, y, vy: kite.vy });
      }
    }
    return { tried, stuck: stuck.slice(0, 5) };
  });
  assert.deepStrictEqual(trio, { tried: 360, stuck: [] }, 'firecracker, wind and rival together can always be survived');
  assert.deepStrictEqual(await page.evaluate(() => {
    const stuck = [];
    for (const n of [20, 80]) for (let g = 1; g <= 8; g++) {
      reset(); reseed(g * 104729); state = 'play'; score = n; bossNext = 1e9; storm = n >= 50 ? 1 : 0; elapsed = 130;
      if (!survives(60)) stuck.push({ n, g });
    }
    return stuck;
  }), [], 'a minute with firecrackers can be survived');

  // The boss: when it comes, what it takes to beat it, and that it can always be beaten.
  const bossy = await page.evaluate(() => {
    const out = {}, run = seconds => { for (let i = 0; i < seconds * 120 && state === 'play'; i++) { step(); kite.y = 250; kite.vy = 0; kite.x = homeX(); } };
    const fresh = score_ => { reset(); reseed(3); state = 'play'; score = score_; held = false; kite.y = 250; kite.vy = 0; };
    fresh(29); spawnIn = 1e9; run(3); out.before = boss;
    fresh(33); run(0.1); out.jumped = [boss?.phase, boss?.hearts, rivals.length];
    fresh(29); rivals.push({ x: 300, base: 150, y: 150, vy: 0, vx: 60, amp: 0, w: 0, t: 0, cut: false }); spawnIn = 1e9; score = 30; run(1);
    out.waits = [boss, rivals.length]; rivals = []; run(0.1); out.then = boss?.phase;
    fresh(30); cuts = goldAt = 5; fuse = 1e9; spawnIn = 0; run(0.1); run(1.8); out.warning = [boss.phase, rivals.length, cracker]; run(0.5); out.attacks = boss.phase;
    // Each heart: the same rule, then it pulls back out of reach and comes again, faster.
    const meet = (rise, red) => { boss.phase = 'attack'; boss.x = 110; boss.base = boss.y = 300; boss.t = red ? Math.PI / boss.w - 0.001 : 0; held = false; kite.y = 300; kite.vy = rise ? -100 : 100; step(); };
    boss.w = 1.6; meet(false, false); out.bothFall = [state, boss.hearts];
    const speeds = [], waits = [];
    for (let n = 0; n < 2; n++) {
      speeds.push(boss.vx); meet(true, n === 1);
      waits.push([boss.phase, boss.hearts, score]);
      for (let i = 0; i < 600 && boss.phase === 'back'; i++) { step(); kite.y = 90; kite.vy = 0; if (crossing(boss) && boss.x >= BOSS_BACK) waits.push('reach'); }
    }
    speeds.push(boss.vx); out.hearts = waits; out.faster = speeds[0] < speeds[1] && speeds[1] < speeds[2];
    meet(true, false); out.won = [boss, score, bosses, bossNext, rivals.length, rivals[0]?.cut, fuse, rivals.filter(r => !r.cut).length];
    run(1); out.calmAfter = rivals.filter(r => !r.cut && !r.gold).length;
    fresh(30); run(2.5); meet(false, true); out.cutMe = [state, !!hit];
    fresh(30); run(2.5); reset(); out.restart = [boss, bossNext, bosses];
    out.counts = [0, 1, 2, 3].map(n => { fresh(30 + 50 * n); bosses = n; bossNext = 30 + 50 * n; run(0.1); return [boss.hearts, bossNext]; });
    fresh(30); run(2.5); out.leaves = (() => { boss.x = -129.9; step(); return [boss.phase, boss.x > W]; })();
    return out;
  });
  assert.deepStrictEqual([bossy.before, bossy.jumped, bossy.waits, bossy.then], [null, ['warn', 3, 0], [null, 1], 'warn'], `when the boss comes: ${JSON.stringify(bossy)}`);
  assert.deepStrictEqual([bossy.warning, bossy.attacks], [['warn', 0, null], 'attack'], `a short warning, and nothing else in the sky: ${JSON.stringify(bossy)}`);
  assert.deepStrictEqual([bossy.bothFall, bossy.hearts, bossy.faster], [['play', 3], [['back', 2, 30], ['back', 1, 30]], true], `hearts, a pull back out of reach, then faster: ${JSON.stringify(bossy)}`);
  assert.deepStrictEqual([bossy.won.slice(0, 6), bossy.calmAfter, bossy.cutMe, bossy.restart, bossy.leaves], [[null, 40, 1, 80, 1, true], 0, ['over', true], [null, 30, 0], ['attack', true]], `winning, losing, restarting: ${JSON.stringify(bossy)}`);
  assert.deepStrictEqual(bossy.counts, [[3, 30], [4, 80], [5, 130], [5, 180]], 'three hearts, then four, then five');
  // Whatever my kite was doing when it charged, a way to the next heart exists, and a way
  // through the whole fight.
  const beaten_ = await page.evaluate(() => {
    const stuck = []; let tried = 0;
    for (const [n, level] of [[30, 0], [80, 1], [130, 2], [1600, 2]]) for (let taken = 0; taken < 5; taken++) {
      for (const y of [80, 200, 300, 400, 480]) for (const vy of [-220, 0, 220]) {
        reset(); reseed(++tried); state = 'play'; score = n; storm = level; windTime = tried % 24 / 2; elapsed = 130; spawnIn = 1e9;
        kite.x = homeX(); kite.y = y; kite.vy = vy; atTop = tried % 3 ? 0 : CEILING_GRACE; bossNext = n;
        boss = { phase: 'warn', wait: 0, hearts: 5 - taken, max: 5, taken, x: 0, y: 0, vy: 0, cut: false };
        step();
        const left = boss.hearts;
        let out = false;
        for (let s = 0; s < 12 && !out; s++) { if (!survives(1)) break; const at = snapshot(); out = !at.boss || at.boss.hearts < left; }
        if (!out) stuck.push({ n, taken, y, vy });
      }
    }
    const whole = [];
    for (const [n, b] of [[30, 0], [80, 1], [130, 2], [1600, 6]]) for (let g = 1; g <= 4; g++) {
      reset(); reseed(g * 104729); state = 'play'; score = n; bosses = b; bossNext = n; storm = n >= 100 ? 2 : n >= 50 ? 1 : 0; elapsed = 130; windTime = g * 3;
      if (!survives(45) || window.most < n + BOSS_POINTS) whole.push({ n, g, most: window.most });
    }
    return { tried, stuck: stuck.slice(0, 5), whole };
  });
  assert.deepStrictEqual(beaten_, { tried: 300, stuck: [], whole: [] }, 'a perfect player can always beat the boss');

  // Its hearts are pinned left of the score, from its first charge until it is beaten or a restart.
  const pins = await page.evaluate(() => {
    const look = () => {
      const real = drawHearts, fill = ctx.fillText, hearts = []; let score_;
      drawHearts = (...a) => { hearts.push(a); real(...a); };
      ctx.fillText = function (w, x, y) { if (String(w) === String(score) && y === 45) score_ = x - this.measureText(w).width / 2; fill.apply(this, arguments); };
      draw(); drawHearts = real; ctx.fillText = fill;
      // [x, y, left, max], and whether the row ends short of the score and starts on screen.
      return hearts.map(([x, y, left, max]) => [x, y, left, max, x + 10.5 * max + 3 < score_ && x - 10.5 * max - 3 > view.left]);
    };
    const boss_ = (phase, hearts, x, y) => { boss = { phase, hearts, max: 5, taken: 5 - hearts, x, y, vy: 0, cut: false }; };
    const out = {};
    reset(); state = 'play'; score = 9999; bossNext = 30;
    boss_('warn', 5, 390, 250); out.warn = look();
    boss_('attack', 5, 300, 250); out.attack = look(); boss_('attack', 5, 40, 70); out.elsewhere = look();
    boss_('back', 4, 330, 300); out.back = look();
    state = 'over'; hit = { x: 100, y: 400 }; out.dead = look();
    reset(); state = 'play'; out.restarted = look();
    score = 30; bossNext = 30; boss_('attack', 1, KITE_X + 40, 250); boss.max = 3; boss = null; out.beaten = look();
    reset();
    return out;
  });
  const row = left => [[360 / 2 - 56 - 10.5 * 5, 35, left, 5, true]], pinShown = JSON.stringify(pins);
  assert.deepStrictEqual(pins.warn, [[360 / 2, 222, 5, 5, false]], `the warning as it was, and nothing pinned yet: ${pinShown}`);
  assert.deepStrictEqual([pins.attack, pins.elsewhere, pins.back, pins.dead], [row(5), row(5), row(4), row(4)], `pinned beside the score: ${pinShown}`);
  assert.deepStrictEqual([pins.restarted, pins.beaten], [[], []], `gone after a restart or a win: ${pinShown}`);

  // For the last 1.2 s of the warning those same hearts fly to their place: one set, no jump.
  const flight = () => page.evaluate(() => {
    const frames = [], real = drawHearts;
    let calls = [];
    drawHearts = (x, y, left, max) => { calls.push([x, y]); real(x, y, left, max); };
    const runs = {};
    for (const hearts of [3, 5]) {
      reset(); state = 'play'; score = 30; bossNext = 30; bosses = hearts - 3;
      let steps = 0, charged = 0;
      const one = () => { step(); steps++; kite.y = 300; kite.vy = 0; if (boss?.phase === 'attack') charged ||= steps - 1; };
      const run = [];
      one();
      while (!charged || steps < charged + 20) { // as at 60 frames a second
        calls = []; draw(); run.push({ phase: boss.phase, wait: boss.wait, calls, left: view.left });
        one(); one();
      }
      runs[hearts] = { run, charged };
    }
    drawHearts = real; reset();
    return runs;
  });
  for (const calm of [false, true]) {
    await page.emulateMedia({ reducedMotion: calm ? 'reduce' : 'no-preference' });
    for (const [hearts, { run, charged }] of Object.entries(await flight())) {
      const told = what => `${what} (${hearts} hearts${calm ? ', reduced motion' : ''})`;
      const home = [180, 222], pin = [180 - 56 - 10.5 * hearts, 35];
      assert(run.every(f => f.calls.length === 1), told('one set of hearts in every frame, never two'));
      assert.strictEqual(charged, 241, told('the boss charges after two seconds, as before'));
      const at = run.map(f => f.calls[0]), warn = run.filter(f => f.phase === 'warn');
      assert(warn.filter(f => f.wait > 1.2).every(f => `${f.calls[0]}` === `${home}`), told('still under the title until the last 1.2 s'));
      assert(run.filter(f => f.phase === 'attack').every(f => `${f.calls[0]}` === `${pin}`), told('beside the score from the charge on'));
      if (calm) {
        assert.deepStrictEqual([...new Set(at.map(String))], [`${home}`, `${pin}`], told('a plain switch, no flying'));
        continue;
      }
      const moves = at.slice(1).map((p, i) => Math.hypot(p[0] - at[i][0], p[1] - at[i][1])).filter(d => d > 1e-9);
      const longest = Math.max(...moves);
      assert(moves.length >= 68 && moves.length <= 73 && longest < 6, told(`no jump: ${moves.length} moves, the longest ${longest.toFixed(1)}`));
      assert(moves[0] < longest / 4 && moves.at(-1) < longest / 4, told(`eased in and out: ${moves[0].toFixed(1)} and ${moves.at(-1).toFixed(1)}`));
      assert(at.slice(1).every((p, i) => p[1] <= at[i][1]), told('always on the way up'));
      // How far the path bows from the straight line between its ends.
      const bow = Math.max(...at.map(([x, y]) => Math.abs((pin[0] - home[0]) * (home[1] - y) - (home[0] - x) * (pin[1] - home[1])) / Math.hypot(pin[0] - home[0], pin[1] - home[1])));
      assert(bow > 12 && bow < 40, told(`a slight curve: ${bow.toFixed(1)}`));
      assert(run.every(f => f.calls[0][0] - 10.5 * hearts - 3 > f.left), told('never off the screen'));
    }
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Its sounds, and reduced motion: no flapping, no pulse, no paper rain.
  const bossLooks = () => page.evaluate(() => {
    reset(); state = 'play';
    const paint = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
      boss = { phase: 'warn', hearts: 3, max: 3 }; drawWarning(); drawBoss({ x: 180, y: 400 }, '#fff', 0, 0);
      shout = { words: 'Boss beaten!', total: 2.4, left: 1.6, party: true }; boss = null; drawBossNews(); shout = null;
      return ctx.getImageData(0, 0, W, H).data;
    };
    clock = air = 0; const one = paint(); clock = air = 0.33; const two = paint();
    let changed = 0; for (let i = 0; i < one.length; i += 4) if (one[i] !== two[i] || one[i + 3] !== two[i + 3]) changed++;
    ctx.clearRect(0, 0, W, H); shout = { total: 2.4, left: 1.6, party: true }; drawBossNews(); shout = null;
    const rain = ctx.getImageData(0, 0, W, H).data.some(v => v);
    const real = play, played = []; play = name => played.push(name);
    reset(); Object.assign(heard, { score: 0, state: 'play', beaten: false, golds: 0, bosses: 0, bossCuts: 0 }); state = 'play';
    bossCuts = 1; listen(); bossCuts = 3; bosses = 1; score = 10; listen();
    play = real; reset(); clock = air = 0;
    return { changed, rain, played: played.filter(n => n !== 'best') };
  });
  const lit_ = await bossLooks();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const calm_ = await bossLooks();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert(lit_.changed > 200 && lit_.rain && calm_.changed === 0 && !calm_.rain, `reduced motion holds the boss still: ${JSON.stringify([lit_, calm_])}`);
  assert.deepStrictEqual(lit_.played, ['cut', 'gold'], 'a cut for each heart, the big one for the win');

  // A colour to each boss: red, green, then black with gold. The rim round it keeps saying what
  // it is doing, as its string does, and a beaten one stays itself as it falls.
  const coats = await page.evaluate(() => {
    const dot = (max, signal, x, y) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); drawBoss({ x: 180, y: 300 }, signal, 0, 0, max);
      return '#' + [...ctx.getImageData(180 + x, 300 + y, 1, 1).data].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
    };
    const looks = [3, 4, 5].map(max => [dot(max, '#ff5a4f', 0, 24), dot(max, '#ff5a4f', 0, -30), dot(max, '#c9d0da', 0, -30), dot(max, '#8a8a9c', 0, 24) !== dot(max, '#ff5a4f', 0, 24)]);
    const gold = dot(5, '#c9d0da', 0, -26);
    const real = drawBoss, worn = []; drawBoss = (...a) => { worn.push(a[4]); real(...a); };
    reset(); state = 'play'; boss = { phase: 'attack', hearts: 4, max: 4, x: 250, y: 250, vy: 0 }; draw();
    boss = null; rivals = [{ x: 250, y: 250, vy: 0, cut: true, max: 4 }]; draw();
    drawBoss = real; reset();
    return { looks, gold, worn };
  });
  assert.deepStrictEqual(coats, { looks: ['#d93636', '#2fa84f', '#17151f'].map(paper => [paper, '#ff5a4f', '#c9d0da', true]), gold: '#ffc83d', worn: [4, 4] }, 'each boss its own colours, the rim still the signal');

  // The golden kite, at every time it appears and in the strongest wind: never a trap, always catchable.
  const golden = await page.evaluate(() => {
    const stuck = [], missed = [];
    let tried = 0;
    for (const [time, level, at] of [[0, 0, 5], [20, 0, 17], [RAMP_END, 0, 29], [RAMP_END, 2, 41], [RAMP_END, 2, 1600]]) {
      for (let n = 0; n < 6; n++) for (const y of [90, 300, 470]) for (const vy of [-220, 0, 220]) {
        reset(); reseed(n + 1); state = 'play'; elapsed = time; spawnIn = 1e9; storm = level; score = level ? 150 : at; bossNext = 1e9; windTime = n;
        cuts = at; goldAt = at; step(); goldAt = 1e9;
        const r = rivals[0]; r.t = n * 0.45; kite.x = homeX(); kite.y = y; kite.vy = vy;
        const had = score; tried++;
        if (!survives(9)) stuck.push({ time, level, n, y, vy }); else if (most < had + 5) missed.push({ time, level, n, y, vy });
      }
    }
    // Beside a fast ordinary rival, arriving together or just behind.
    for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) for (const lag of [0, 1]) {
      reset(); reseed(a * 7 + b + 1); state = 'play'; elapsed = RAMP_END; spawnIn = 1e9; cuts = 5; goldAt = 5; step(); goldAt = 1e9;
      rivals[0].t = a * 0.45;
      const other = makeRival(); other.vx = 90 * speedFactor(RAMP_END); other.t = b; other.x += lag * 90; rivals.push(other); tried++;
      if (!survives(10)) stuck.push({ a, b, lag });
    }
    return { tried, stuck: stuck.slice(0, 5), missed: missed.length, first: missed.slice(0, 5) };
  });
  assert.deepStrictEqual(golden.stuck, [], 'the golden kite can always be survived');
  assert(golden.missed <= golden.tried * 0.02, `and caught: ${JSON.stringify(golden)}`);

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
    let checked, drawn;
    const cross = intersect, cord = string;
    intersect = (a, ...rest) => { checked = a; return cross(a, ...rest); };
    string = (a, b, sag, colour, width) => { if (b === kite) drawn = a; cord(a, b, sag, colour, width); };
    step(); draw();
    intersect = cross; string = cord; const p = flyerPose(), fists = [p.near.hand, p.far.hand];
    return { checked, drawn, held: fists.some(f => Math.hypot(f.x - checked.x, f.y - checked.y) <= FIST), above: H - checked.y };
  });
  assert.deepStrictEqual(grip.drawn, grip.checked, 'drawn from the point that decides cuts');
  assert(grip.held && grip.above > 20, `that point is in the hand: ${JSON.stringify(grip)}`);
  assert.deepStrictEqual(await page.evaluate(() => {
    reset();
    const order = [], person = drawFlyer, kiteString = string, fists = drawGrip;
    drawGrip = (...args) => { order.push('fists'); fists(...args); };
    drawFlyer = (...args) => { order.push('flyer'); person(...args); };
    string = (...args) => { order.push('string'); kiteString(...args); };
    draw();
    drawFlyer = person; string = kiteString; drawGrip = fists;
    return order;
  }), ['flyer', 'string', 'fists'], 'the string is in front of the flyer, the fingers in front of the string');

  // Holding: both fists on the string, its end and the spool's thread inside the lower one, arms below the chin.
  const hold = await page.evaluate(() => {
    const out = {}, { stroke } = ctx;
    const cord = (q, end) => { // how far q is from the string as drawn, from its end through ANCHOR to the kite
      const c = bend(ANCHOR, kite, sagOf(kite.vy)), path = [end, ANCHOR]; let best = 1e9;
      for (let i = 1; i <= 400; i++) { const u = i / 400, v = 1 - u; path.push({ x: v * v * ANCHOR.x + 2 * u * v * c.x + u * u * kite.x, y: v * v * ANCHOR.y + 2 * u * v * c.y + u * u * kite.y }); }
      for (let i = 1; i < path.length; i++) for (let j = 0; j <= 20; j++) { const p = towards(path[i - 1], path[i], j / 20); best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y)); }
      return best;
    };
    for (const [name, playing, hold, vy] of [['idle', false, false, 0], ['pull', true, true, -200], ['release', true, false, 200]]) for (const y of [70, 280, 480]) {
      reset(); held = false; state = playing ? 'play' : 'ready'; held = hold; kite.y = y; kite.vy = vy;
      for (let i = 0; i < 120; i++) animateFlyer(1 / 60);
      const frames = out[`${name} ${y}`] = [];
      for (let i = 0; i < 48; i++) {
        clock += 1 / 60; animateFlyer(1 / 60);
        const p = flyerPose(), low = p.near.hand.y > p.far.hand.y ? p.near : p.far;
        frames.push({ off: Math.max(cord(p.near.hand, p.end), cord(p.far.hand, p.end)), apart: Math.hypot(p.near.hand.x - p.far.hand.x, p.near.hand.y - p.far.hand.y),
          joined: Math.hypot(p.end.x - low.hand.x, p.end.y - low.hand.y), grip: Math.hypot(p.far.hand.x - ANCHOR.x, p.far.hand.y - ANCHOR.y),
          chin: Math.min(...[p.near, p.far].flatMap(a => [a.hand.y - FIST, a.elbow.y - 4])) - (p.skull.y + 12.5) });
      }
      // No string colour left showing where the string ends: every pixel near the end is under the fist.
      const count = () => { const [x, y] = [offX + ANCHOR.x * scale, offY + ANCHOR.y * scale], r = Math.round(2.5 * scale);
        const { data } = ctx.getImageData(x - r, y - r, 2 * r, 2 * r); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i + 2] > 200 && data[i] < 120 || data[i] > 235 && data[i + 1] > 190 && data[i + 2] < 90) n++; return n; };
      draw(); frames[0].blunt = count();
    }
    reset(); return out;
  });
  for (const [pose, frames] of Object.entries(hold)) {
    const worst = (key, pick) => pick(...frames.map(f => f[key]));
    assert(worst('off', Math.max) < 1.5, `${pose}: both fists on the string: ${worst('off', Math.max).toFixed(2)}`);
    assert(worst('apart', Math.min) > 8 && worst('apart', Math.max) < 16, `${pose}: two separate fists, close together: ${worst('apart', Math.min).toFixed(1)}-${worst('apart', Math.max).toFixed(1)}`);
    assert(worst('joined', Math.max) < 0.01, `${pose}: string and spool thread meet in the lower fist: ${worst('joined', Math.max)}`);
    assert(worst('grip', Math.max) === 0, `${pose}: a fist exactly on the grip point`);
    assert(worst('chin', Math.min) >= 0, `${pose}: arms below the chin: ${worst('chin', Math.min).toFixed(1)}`);
    assert.strictEqual(frames[0].blunt, 0, `${pose}: no string end showing over the hand`);
  }

  // The flyer: every frame of a long, random game, with holds, releases, cuts, deaths and restarts.
  await page.evaluate(() => {
    window.film = (seconds, each = () => {}) => Array.from({ length: Math.round(seconds * 60) }, (_, i) => {
      each(i); if (!calm.matches) { clock += 1 / 60; air += 1 / 60; } animateFlyer(1 / 60); // as frame() does
      const p = flyerPose();
      return { p, arms: flyer.arms.pull, spool: flyer.spool, holding: [p.near, p.far].some(a => Math.hypot(a.hand.x - ANCHOR.x, a.hand.y - ANCHOR.y) <= FIST) };
    });
    window.rest = () => { reset(); held = false; film(2); };
  });
  const dropped = await page.evaluate(() => {
    let seed = 99; const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    rest();
    const frames = film(400, () => {
      if (chance() < 0.05) held = !held;
      if (state === 'play') { if (chance() < 0.02) score++; if (chance() < 0.005) { state = 'over'; hit = chance() < 0.8 ? { x: 100, y: 400 } : null; } }
      else if (chance() < 0.03) { reset(); state = 'play'; }
    });
    rest();
    return [frames.filter(f => !f.holding).length, frames.filter(f => !Object.values(f.p.skull).every(Number.isFinite)).length];
  });
  assert.deepStrictEqual(dropped, [0, 0], 'a hand always holds the point the string starts from');

  const acts = await page.evaluate(() => {
    const angle = (a, j, b) => Math.abs(Math.atan2(a.y - j.y, a.x - j.x) - Math.atan2(b.y - j.y, b.x - j.x)) * 180 / Math.PI;
    const bend = v => Math.min(v, 360 - v);
    const brief = f => ({ ...f, elbow: bend(angle(f.p.shoulder, f.p.near.elbow, f.p.near.hand)),
      otherElbow: bend(angle(f.p.shoulder, f.p.far.elbow, f.p.far.hand)),
      knee: bend(angle(f.p.nearLeg.top, f.p.nearLeg.knee, f.p.nearLeg.foot)) });
    rest(); const idle = film(1).map(brief);
    state = 'play'; kite.y = 200; held = true; const pull = film(1.5).map(brief);
    // Order and shape of the change of pose after letting go.
    held = false; const parts = [];
    const release = film(1, () => parts.push(FOLLOW.map(([part]) => flyer[part].reach))).map(brief);
    rest(); return { idle, pull, release, parts, tall: FLOOR - (idle[30].p.skull.y - 13), grip: ANCHOR };
  });
  assert(acts.tall / 47 > 1.4 && acts.tall / 47 < 1.6, `about 1.5x the old 47: ${acts.tall.toFixed(1)}`);
  const mean = (list, key) => list.reduce((sum, f) => sum + f[key], 0) / list.length;
  const settled = { pull: acts.pull.slice(40), release: acts.release.slice(40) };
  assert(mean(settled.release, 'elbow') > 160 && mean(settled.release, 'otherElbow') > 160 && mean(settled.pull, 'elbow') < 110, 'elbows bend to pull, straighten to let out');
  const lean = f => Math.atan2(f.p.shoulder.x - f.p.hip.x, f.p.hip.y - f.p.shoulder.y) * 180 / Math.PI;
  const leans = [acts.idle, settled.pull, settled.release].map(list => list.reduce((sum, f) => sum + lean(f), 0) / list.length);
  assert(leans[1] < leans[0] - 10 && leans[1] > leans[0] - 22 && Math.abs(leans[2] - leans[0]) < 6, `upper body leans back a little to pull: ${leans.map(v => v.toFixed(0))}`);
  var range = pick => { const v = [...acts.idle, ...acts.pull, ...acts.release].map(f => pick(f.p)); return Math.max(...v) - Math.min(...v); };
  assert(range(p => p.hip.x) < 1.5 && range(p => p.hip.y) < 2, 'hips almost still');
  for (const leg of ['nearLeg', 'farLeg']) assert(range(p => p[leg].foot.x) + range(p => p[leg].foot.y) < 0.01, 'feet planted');
  assert(mean(acts.idle, 'knee') < 175, 'knees bent');
  const back = settled.pull.map(f => acts.grip.x - f.p.near.hand.x);
  assert(Math.max(...back) > 12 && Math.max(...back) - Math.min(...back) > 3, 'short tugs toward the belly');
  assert(back.filter((v, i) => i && v > back[i - 1] && v >= back[i + 1]).length >= 2, 'quick tugs');
  assert(settled.pull.every(f => f.p.nod < -0.4 && f.spool === settled.pull[0].spool), 'looks up at the kite, spool still');
  assert(settled.release.at(-1).p.nod > -0.1 && settled.release.at(-1).spool > settled.release[0].spool + 2, 'relaxed, spool turning');
  const halfway = [0, 1, 2, 3].map(i => acts.parts.findIndex(f => f[i] > 0.5));
  assert(halfway.every((f, i) => !i || f > halfway[i - 1]) && halfway[3] < 30, `arms, then body, head, scarf: frames ${halfway}`);
  const change = acts.parts.slice(1).map((f, i) => f[0] - acts.parts[i][0]), peak = change.indexOf(Math.max(...change));
  assert(peak > 0 && change[0] < change[peak] * 0.9 && change[peak + 8] < change[peak] / 2 && Math.min(...change) >= 0, 'eases in and out');
  const steps = [...acts.idle, ...acts.pull, ...acts.release].map(f => f.p);
  for (const point of [p => p.near.hand, p => p.skull, p => p.hip, p => p.near.elbow]) {
    const jumpiest = Math.max(...steps.slice(1).map((p, i) => Math.hypot(point(p).x - point(steps[i]).x, point(p).y - point(steps[i]).y)));
    assert(jumpiest <= 5, `smooth: moved ${jumpiest.toFixed(1)}px in one frame`);
  }

  // Reactions: a hop on a cut, a slump when cut, a flinch on a crash; none in the way of the next run.
  const reactions = () => page.evaluate(() => {
    rest(); const still = flyerPose();
    state = 'play'; kite.y = 200; film(0.6); const ready = flyerPose();
    score++; const hop = film(0.8).map(f => ({ up: still.nearLeg.foot.y - f.p.nearLeg.foot.y, fist: ready.far.hand.y - f.p.far.hand.y, holding: f.holding,
      gap: Math.min(...[f.p.far.elbow, f.p.far.hand].map(q => Math.hypot(q.x - f.p.skull.x, q.y - f.p.skull.y))) }));
    state = 'over'; hit = { x: 100, y: 400 }; const slump = film(0.8).map(f => ({ down: f.p.skull.y - ready.skull.y, nod: f.p.nod, holding: f.holding }));
    reset(); state = 'play'; const back = film(0.6).at(-1).p.skull.y - ready.skull.y;
    const look = f => ({ face: f.p.face, x: f.p.skull.x - still.skull.x, down: f.p.skull.y - still.skull.y, holding: f.holding, up: still.nearLeg.foot.y - f.p.nearLeg.foot.y,
      behind: f.p.near.hand.x - f.p.skull.x, above: f.p.near.hand.y - f.p.shoulder.y, free: Math.hypot(f.p.near.hand.x - ANCHOR.x, f.p.near.hand.y - ANCHOR.y),
      held: Math.hypot(f.p.far.hand.x - ANCHOR.x, f.p.far.hand.y - ANCHOR.y), pose: JSON.stringify([f.p.hip, f.p.near, f.p.far, f.p.nod]) });
    rest(); state = 'over'; hit = null; const fall = film(0.9).map(look);
    // Restarting stands him up before a single frame has passed.
    const fresh = () => { const p = flyerPose(); return { face: p.face, x: p.skull.x - still.skull.x, down: p.skull.y - still.skull.y, left: FOLLOW.reduce((sum, [part]) => sum + flyer[part].slump, 0) }; };
    press(); release(); const crashReset = { ...fresh(), state };
    rest(); state = 'over'; hit = { x: 100, y: 400 }; const cut = film(0.9).map(look);
    press(); release(); const cutReset = { ...fresh(), state };
    // Lost in the middle of a cheer: the jump and the raised arm end at once.
    const stopped = [null, { x: 100, y: 400 }].map(where => {
      rest(); state = 'play'; kite.y = 200; film(0.1); score++; film(0.25);
      state = 'over'; hit = where; return film(0.5).map(look);
    });
    rest(); return { hop, slump, back, fall, cut, crashReset, cutReset, stopped };
  });
  var moving = await reactions();
  assert(Math.max(...moving.hop.map(f => f.up)) > 7, 'both feet leave the ledge on a cut');
  assert(Math.max(...moving.hop.map(f => f.fist)) > 25, 'throws an arm up');
  const top = moving.hop.reduce((a, b) => b.fist > a.fist ? b : a);
  assert(top.gap > 15, `raised arm clear of the head, elbow and all: ${top.gap.toFixed(1)}`);
  assert(moving.hop.slice(34).every(f => Math.abs(f.up) < 0.01), 'and lands within 0.6s');
  assert(moving.slump[2].down < moving.slump[24].down && moving.slump[24].down > 4 && moving.slump[24].nod > 0.3, 'slumps within 0.4s, not instantly');
  assert([...moving.hop, ...moving.slump].every(f => f.holding), 'never lets go of the string');
  assert(Math.abs(moving.back) < 1.5, 'stands up again as the next run starts');
  // Hitting the roof: a flinch first, then a slump of its own.
  const faces = list => list.map(f => f.face).filter((f, i, all) => f !== all[i - 1]);
  var told = JSON.stringify([faces(moving.fall), faces(moving.cut), moving.fall[8], moving.fall.at(-1), moving.cut.at(-1)], (k, v) => k === 'pose' ? undefined : v);
  assert.deepStrictEqual([faces(moving.fall), faces(moving.cut)], [['startled', 'wince'], ['smile', 'sad']], `no smile after a crash; a cut as before: ${told}`);
  assert(moving.fall[8].x < -3 && moving.fall[8].free > 15, `jerks back and lets go with one hand: ${told}`);
  const rueful = moving.fall.at(-1), beaten = moving.cut.at(-1);
  assert(rueful.down > 4 && rueful.behind < -3 && rueful.above < -8 && beaten.above > 8, `slumps with a hand behind his head, unlike after a cut: ${told}`);
  assert(moving.fall.every(f => f.held < 5.5), 'one hand keeps the string');
  for (const [name, after] of [['crash', moving.crashReset], ['cut', moving.cutReset]])
    assert(after.state === 'play' && after.face === 'smile' && after.left === 0 && Math.abs(after.x) < 1.5 && Math.abs(after.down) < 1.5, `${name}: restart resets him at once: ${JSON.stringify(after)}`);
  for (const list of moving.stopped) assert(list.slice(8).every(f => f.up === 0 && f.face !== 'cheer' && f.face !== 'smile' && f.held < 5.5), `cheering stops: ${JSON.stringify(list.slice(8, 12), (k, v) => k === 'pose' ? undefined : v)}`);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const calmed = await reactions();
  assert(calmed.hop.every(f => f.up === 0) && calmed.hop[0].fist > 25, 'reduced motion: cheers without jumping');
  assert(calmed.slump[0].down > 4 && calmed.slump.every(f => f.down === calmed.slump[0].down), 'reduced motion: still pose, no movement');
  assert(calmed.fall[0].face === 'wince' && calmed.fall[0].behind < -3 && new Set(calmed.fall.map(f => f.pose)).size === 1, 'reduced motion: the rueful pose at once, no flinch');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // In the running game: the loop drives it, the slump plays during the death freeze, restart is no later.
  await page.evaluate(() => { rest(); state = 'play'; spawnIn = 1e9; });
  await page.keyboard.down('Space');
  await page.waitForTimeout(400);
  assert(await page.evaluate(() => flyer.arms.pull > 0.9), 'the game loop runs the animation');
  await page.keyboard.up('Space');
  await page.evaluate(() => { reset(); state = 'over'; hit = { x: 100, y: 400 }; frozen = 0.5; });
  await page.waitForTimeout(350);
  assert(await page.evaluate(() => frozen > 0 && flyer.arms.slump > 0.8), 'slumps while the crossing is shown');
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  assert.strictEqual(await page.evaluate(() => state), 'play', 'restart at once');
  await page.evaluate(() => { rest(); state = 'play'; spawnIn = 1e9; kite.y = 499.5; kite.vy = 100; });
  await page.waitForTimeout(100);
  assert.deepStrictEqual(await page.evaluate(() => [state, flyerPose().face]), ['over', 'startled'], 'flinches as the kite hits the roof');
  await page.keyboard.press('Space');
  assert.deepStrictEqual(await page.evaluate(() => [state, flyerPose().face]), ['play', 'smile'], 'restart mid-flinch, at once');

  // Reduced motion: scenery, tails, tugs, spool and tumbling hold still; the game itself still moves.
  const moves = async reducedMotion => {
    await page.emulateMedia({ reducedMotion });
    await page.evaluate(() => { reset(); state = 'play'; spawnIn = 1e9; kite.y = 300; held = true; });
    await page.waitForTimeout(100);
    const look = () => page.evaluate(() => ({ clock, air, phase: flyer.phase, spool: flyer.spool, y: kite.y }));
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
      return { scenery: b.clock - a.clock + b.air - a.air, tugs: b.phase - a.phase, spool: c.spool - b.spool, kiteMoved: b.y !== a.y, tumbling, flutter, sway, fell, warning };
    }, [a, b, c]);
  };
  const normal = await moves('no-preference');
  for (const key of ['scenery', 'tugs', 'spool']) assert(normal[key] > 0, `${key} moves normally`);
  assert(normal.tumbling.every(angle => angle !== 0), 'cut kites turn normally');
  assert(normal.sway !== 0 && normal.flutter !== 0, 'flutters normally');
  assert.deepStrictEqual(await moves('reduce'), {
    scenery: 0, tugs: 0, spool: 0, kiteMoved: true, tumbling: [0, 0], flutter: 0, sway: 0, fell: true,
    warning: ['#ffffff', '#ffffff', '#ffffff', '#4fc3f7'], // steady, not blinking
  }, 'reduced motion');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // The first firecracker a player ever sees is explained: slowed while the kite is in the
  // circle, with an arrow out. Once is enough, and it is remembered.
  const spark = await browser.newPage({ viewport: { width: 390, height: 844 } });
  spark.on('pageerror', e => errors.push(e.message));
  const openSpark = async page_ => {
    await page_.goto('file://' + __dirname + '/index.html');
    await page_.evaluate(() => {
      window.tick = frame; frame = () => {}; requestAnimationFrame = () => 0;
      window.pass = seconds => { for (let i = 0; i < Math.round(seconds * 20); i++) tick(last + 50); };
      window.fire = (kiteY, y) => { reset(); state = 'play'; held = false; best = score = 25; bossNext = 1e9; spawnIn = 1e9; kite.y = kiteY; kite.vy = 0; cracker = { x: KITE_X, y, age: 0 }; };
      const real = step; window.at = 0; step = () => { kite.y = at || kite.y; kite.vy = 0; real(); kite.y = at || kite.y; };
      window.look = () => {
        const list = [], fill = ctx.fillText, arrow = drawArrow, ways = [];
        ctx.fillText = function (s) { if (parseFloat(this.font.match(/([\d.]+)px/)[1]) >= LESSON_SIZE && !/^\d+$/.test(s)) list.push(String(s)); fill.apply(this, arguments); };
        drawArrow = (x, y, way) => { ways.push(way); arrow(x, y, way); };
        draw(); ctx.fillText = fill; drawArrow = arrow;
        const from = cracker ? cracker.age : 0; pass(0.3);
        return { words: list.join(' '), ways: ways.join(), pace: cracker ? +((cracker.age - from) / 0.3).toFixed(1) : null };
      };
    });
  };
  await openSpark(spark);
  const taught_ = await spark.evaluate(() => {
    const out = {};
    fire(at = 300, 320); pass(0.1); out.first = look(); pass(0.6); out.stays = look(); out.saved = localStorage.getItem('rooftopKite.firecrackerSeen');
    at = 150; pass(0.1); out.out = look(); at = 320; pass(0.1); out.back = look(); at = 150; pass(5); out.gone = lesson;
    fire(at = 300, 320); pass(0.1); out.second = look();
    return out;
  });
  await openSpark(spark);
  taught_.reloaded = await spark.evaluate(() => { fire(at = 300, 320); pass(0.1); const seen = look(); localStorage.clear(); return seen; });
  await openSpark(spark);
  Object.assign(taught_, await spark.evaluate(() => {
    fire(at = 340, 320); pass(0.1); const below = look(); at = 280; pass(0.1); const crossed = look();
    localStorage.clear(); return { below, crossed };
  }));
  await openSpark(spark);
  Object.assign(taught_, await spark.evaluate(() => {
    fire(at = 120, 300); pass(0.1); const clear = look(); pass(1.2); const clearLater = look(); // already out of it
    state = 'over'; hit = null; pass(0.1); const dead = lesson; press(); release();
    return { clear, clearLater, dead, tap: state };
  }));
  const shown_ = way => ({ words: 'FIRECRACKER! Get out of the circle', ways: String(way), pace: 0.3 });
  const gone_ = { words: '', ways: '', pace: 1 }, told_ = JSON.stringify(taught_);
  assert.deepStrictEqual(taught_, { first: shown_(-1), stays: shown_(-1), saved: '1', out: gone_, back: shown_(-1), gone: null, second: gone_,
    reloaded: gone_, below: shown_(1), crossed: shown_(-1), clear: shown_(-1), clearLater: gone_, dead: null, tap: 'play' }, told_);
  // It never covers the circle, and the strings and kites are drawn over it and the arrow.
  const clearOf = [];
  for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1280, height: 720 }]) {
    await spark.setViewportSize(size);
    await openSpark(spark);
    clearOf.push(await spark.evaluate(() => {
      resize();
      const fill = ctx.fillText, lessonDraw = drawLesson, stringDraw = string;
      let looked = 0, bad = 0;
      for (const y of [225, 260, 300, 340, 390]) for (const off of [-60, -30, 0, 30, 60]) {
        const boxes = [], order = [];
        fire(at = y + off, y); lesson = { kind: 'crack', age: 0, way: off > 0 ? 1 : -1, slow: true };
        string = (...a) => { order.push('string'); stringDraw(...a); };
        drawLesson = () => {
          order.push('lesson');
          ctx.fillText = function (s, x, y) { const m = this.measureText(s); boxes.push([x - m.width / 2, x + m.width / 2, y - m.actualBoundingBoxAscent, y + m.actualBoundingBoxDescent]); fill.apply(this, arguments); };
          lessonDraw(); ctx.fillText = fill;
        };
        draw(); looked++;
        const onRing = boxes.some(([l, r, t, b]) => Math.hypot(Math.max(l - cracker.x, 0, cracker.x - r), Math.max(t - cracker.y, 0, cracker.y - b)) < CRACK_R);
        const off_ = boxes.some(([l, r, t, b]) => l < view.left || r > view.right || t < view.top || b > ROOF);
        if (boxes.length !== 3 || onRing || off_ || order.join() !== 'lesson,string') bad++;
        drawLesson = lessonDraw; string = stringDraw;
      }
      return [looked, bad];
    }));
  }
  assert.deepStrictEqual(clearOf, Array(3).fill([25, 0]), 'on screen, clear of the circle, under the string');
  const arrowStill = () => spark.evaluate(() => {
    const paint = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); drawArrow(100, 100, -1); return ctx.getImageData(60, 20, 80, 160).data.join(); };
    air = 0; const one = paint(); air = 0.2; return one === paint();
  });
  assert.strictEqual(await arrowStill(), false, 'the arrow nudges');
  await spark.emulateMedia({ reducedMotion: 'reduce' });
  assert.strictEqual(await arrowStill(), true, 'reduced motion: it holds still');
  await spark.close();
  // Storage that fails: still explained once, and nothing breaks.
  const locked_ = await browser.newPage();
  locked_.on('pageerror', e => errors.push(e.message));
  await locked_.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
  await openSpark(locked_);
  assert.deepStrictEqual(await locked_.evaluate(() => [1, 2].map(() => { fire(at = 300, 320); pass(0.1); return look().pace; })), [0.3, 1], 'once a visit without storage');
  await locked_.close();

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
          const mute = document.getElementById('mute').getBoundingClientRect();
          if (mute.width < 44 || mute.right > innerWidth || mute.top < 0) problems.push(`${name}: mute button too small or off screen`);
          if (right > mute.left * dpr && top < mute.bottom * dpr) problems.push(`${name}: "${s}" is under the mute button`);
          if (m.width > W) problems.push(`${name}: "${s}" is wider than the playing area`);
          for (const b of boxes) if (top < b.bottom && bottom > b.top && left < b.right && right > b.left) problems.push(`${name}: "${s}" overlaps "${b.s}"`);
          const { skull } = flyerPose(), reach = 14 * scale;
          if (left < offX + skull.x * scale + reach && bottom > offY + skull.y * scale - reach) problems.push(`${name}: "${s}" touches the flyer`);
          if (note && String(s).startsWith('Cut!')) { // beside its crossing, never on it
            const px = note.x * t.a + t.e, py = note.y * t.d + t.f;
            if (px > left - 6 * t.a && px < right + 6 * t.a && py > 110 * t.d + t.f && py < 510 * t.d + t.f) problems.push(`${name}: covers the crossing`);
          }
          boxes.push({ s, top, bottom, left, right });
          fill.call(this, s, x, y);
        };
        draw();
        ctx.fillText = fill;
      };
      read('ready', () => {});
      read('lessons', () => { state = 'play'; beaten = true; for (const tip of TIPS) tip.left = 1; });
      for (const [x, y] of [[60, 560], [100, 470], [160, 350], [188, 250], [200, 75], [45, 595]]) read(`cut note at ${x},${y}`, () => { state = 'play'; score = 1; note = { x, y, left: 1 }; });
      for (const y of [300, 600]) read('cut at ' + y, () => { state = 'over'; beaten = true; hit = { x: 100, y }; });
      for (const y of [70, 300, 500]) for (const rise of [true, false]) read(`colour words at ${y}`, () => { state = 'play'; best = 0; held = rise; kite.y = y; kite.vy = rise ? -100 : 100; });
      read('roof', () => { state = 'over'; kite.y = 520; });
      read('roof line and no reward yet', () => { state = 'over'; hit = null; best = 3; kite.y = 520; });
      read('all tails', () => { state = 'over'; hit = { x: 100, y: 600 }; best = 120; });
      read('firecracker', () => { state = 'play'; best = 30; score = 30; cracker = { x: 180, y: 230, age: 0.5 }; });
      read('caught by one', () => { state = 'over'; best = 30; score = 30; hit = { x: 200, y: 380, burst: true }; cracker = null; });
      read('golden news', () => { state = 'play'; best = 100; score = 100; unlocked = { kind: 'outfit', name: 'White cap', left: 1 }; shout = { words: 'Golden kite cut! +5', points: '+5', total: 1.8, left: 1, at: { x: 40, y: 130 } }; });
      read('new tail', () => { state = 'play'; best = 100; score = 100; unlocked = { kind: 'tail', name: 'Grand tail', left: 1 }; });
      read('new outfit', () => { state = 'play'; best = 200; score = 200; unlocked = { kind: 'outfit', name: 'White cap', left: 1 }; });
      read('everything unlocked', () => { state = 'over'; hit = { x: 100, y: 600 }; best = 620; });
      for (const at of [-1, GUST_SECONDS - 1]) read(`wind warning at ${at}`, () => { state = 'play'; best = 60; score = 60; storm = 1; windTime = at; });
      // The same seeded game, played by the same rule of thumb.
      let seed = 4242; const random = Math.random;
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      goldSeed = crackSeed = 4242; reset(); state = 'play'; const log = [];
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
  // Wide-screen scenery: there, and never a single changed pixel inside the playing area.
  for (const [width, height] of [[390, 844], [820, 1180], [1180, 820], [1920, 1080]]) {
    const wide = await browser.newPage({ viewport: { width, height } });
    wide.on('pageerror', e => errors.push(e.message));
    await wide.goto('file://' + __dirname + '/index.html');
    const changed = await wide.evaluate(() => {
      frame = () => {}; reset();
      const real = [drawAside, drawSides], out = { play: 0, beside: 0 };
      for (const [at, time] of [[0, 0], [1, 40], [2, 95]]) {
        skyAt = at; clock = air = time;
        draw(); const a = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        drawAside = drawSides = () => {};
        draw(); const b = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        [drawAside, drawSides] = real;
        for (let i = 0; i < a.length; i += 4) {
          const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
          if (d < 2) continue; // rounding where edges are smoothed
          const x = (i / 4 % canvas.width - offX) / scale;
          out[x >= 0 && x < W ? 'play' : 'beside']++;
        }
      }
      // The sway, the birds and the far kites move; far kites keep away from where rivals show.
      out.moves = sides ? sides.lines.length : 0;
      out.kitesApart = FAR_KITES.every(([x, , , size]) => size <= 6 && (x + 16 < -180 || x - 16 > W + 14));
      out.heights = new Set(SIDES.map(b => b[1])).size;
      return out;
    });
    assert.strictEqual(changed.play, 0, `${width}x${height}: scenery stays out of the playing area`);
    // Reduced motion: the real loop paints the same waiting screen again and again.
    await wide.reload(); await wide.emulateMedia({ reducedMotion: 'reduce' }); await wide.waitForTimeout(400);
    const before = await wide.evaluate(() => canvas.toDataURL()); await wide.waitForTimeout(250);
    assert(await wide.evaluate(old => canvas.toDataURL() === old, before), `${width}x${height}: birds and all hold still`);
    if (width > height) assert(changed.beside > 50000 && changed.moves >= 1 && changed.kitesApart && changed.heights >= 5, `${width}x${height}: ${JSON.stringify(changed)}`);
    await wide.close();
  }

  // Wind blows across the whole screen: as thick beside the play as in it, each line keeping its
  // height as it goes, and where it starts over is out of sight. A phone has the lines it always had.
  for (const [width, height] of [[390, 844], [820, 1180], [1180, 820], [1920, 1080], [2560, 1080]]) {
    const gusty = await browser.newPage({ viewport: { width, height } }), size = `${width}x${height}`;
    gusty.on('pageerror', e => errors.push(e.message));
    await gusty.goto('file://' + __dirname + '/index.html');
    const wind = await gusty.evaluate(() => {
      frame = () => {}; reset(); storm = 2; windTime = GUST_SECONDS / 2;
      const real = [ctx.moveTo, ctx.lineTo], at = run => { // each line's two ends
        const lines = []; streakRun = run;
        ctx.moveTo = (x, y) => lines.push([x, x]); ctx.lineTo = x => { lines.at(-1)[1] = x; };
        drawWind(); [ctx.moveTo, ctx.lineTo] = real; return lines;
      };
      const wide = view.right - view.left, thirds = [0, 0, 0], jumps = []; let was = at(0), gap = 0;
      for (let run = 0; run > -1500; run -= 3) {
        const now = at(run), middle = now.map(([a, b]) => (a + b) / 2);
        for (const x of middle) { const t = Math.floor((x - view.left) / wide * 3); if (t >= 0 && t < 3) thirds[t]++; }
        const seen = [view.left, ...middle.filter(x => x > view.left && x < view.right).sort((a, b) => a - b), view.right];
        gap = Math.max(gap, ...seen.slice(1).map((x, i) => x - seen[i]));
        now.forEach(([a, b], i) => { if (Math.abs(a - was[i][0]) > 20) jumps.push([was[i], now[i]].every(l => Math.max(...l) + 5 < view.left || Math.min(...l) - 5 > view.right)); });
        was = now;
      }
      const old = [[30, 135], [210, 180], [120, 245], [300, 300], [60, 360], [240, 410]].map(([x]) => ((x - 50) % W + W) % W);
      return { thirds, gap, lines: was.length, unseen: jumps.every(Boolean), jumps: jumps.length, phone: wide < W + 4 && at(-50).every(([a, b], i) => Math.abs((a + b) / 2 - old[i]) < 0.01), narrow: wide < W + 4 };
    });
    const shown = `${size}: ${JSON.stringify(wind)}`;
    assert(Math.min(...wind.thirds) > 0.8 * Math.max(...wind.thirds), `wind is even across the screen, ${shown}`);
    assert(wind.gap < 130 && wind.jumps > 0, `no empty stretch, ${shown}`);
    assert(wind.narrow ? wind.phone && wind.lines === 6 : wind.unseen, `a phone as before, elsewhere no line vanishes in view, ${shown}`);
    await gusty.close();
  }

  // The foreground rooftop: low, dimmer than the flyer, reacting to cuts, still under reduced motion.
  for (const [width, height, friend] of [[390, 844, false], [820, 1180, true], [1180, 820, true], [800, 450, true]]) {
    const roof = await browser.newPage({ viewport: { width, height } }), size = `${width}x${height}`;
    roof.on('pageerror', e => errors.push(e.message));
    await roof.goto('file://' + __dirname + '/index.html');
    const found = await roof.evaluate(() => {
      frame = () => {}; reset();
      const picture = (...draws) => { // what these paint, on nothing
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.setTransform(scale, 0, 0, scale, offX, offY);
        for (const d of draws) d();
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height); let top = canvas.height, bright = 0, end = 0, sum = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) {
          const y = Math.floor(i / 4 / canvas.width), x = i / 4 % canvas.width;
          top = Math.min(top, y); end = Math.max(end, x); bright = Math.max(bright, 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
          sum = (sum * 31 + data[i] + data[i + 1] * 3 + data[i + 2] * 7 + i) % 1000003;
        }
        return { top, bright, end: (end - offX) / scale, sum };
      };
      const realFriend = drawFriend; let shown = false, lifts = [];
      const out = { roofs: [], flyer: picture(drawFlyer) };
      drawFriend = x => { shown = true; realFriend(x); };
      for (air = 0; air < 9; air += 0.3) out.roofs.push(picture(drawRoof));
      air = 4.05; score = 1;
      const friendTop = () => picture(() => shown && realFriend(-29)).top;
      const rest = friendTop(); for (let i = 0; i < 40; i++) { animateFlyer(1 / 60); lifts.push(rest - friendTop()); }
      const lose = where => { reset(); air = 4.05; for (let i = 0; i < 40; i++) animateFlyer(1 / 60); const idle = picture(() => realFriend(-29)).sum;
        score = 1; for (let i = 0; i < 20; i++) animateFlyer(1 / 60);
        state = 'over'; hit = where; for (let i = 0; i < 60; i++) animateFlyer(1 / 60); return [idle, picture(() => realFriend(-29)).sum]; };
      const lost = [lose(null), lose({ x: 100, y: 400 })];
      drawFriend = realFriend;
      return { ...out, lost, shown, jump: Math.max(...lifts) / scale, landed: Math.abs(lifts.at(-1)) / scale, middle: canvas.height / 2, edge: ROOF_END };
    });
    assert.strictEqual(found.shown, friend, `${size}: friend`);
    const [[idle, crashed], [, cut]] = found.lost;
    if (friend) assert(crashed === cut && crashed !== idle, `${size}: friend stops cheering after a crash as after a cut: ${found.lost}`);
    assert(found.roofs.every(r => r.top > found.middle), `${size}: all below the middle of the screen`);
    assert(found.roofs.every(r => r.bright < found.flyer.bright - 60), `${size}: dimmer than the flyer: ${found.roofs[0].bright.toFixed(0)} against ${found.flyer.bright.toFixed(0)}`);
    assert(found.roofs.every(r => r.end <= found.edge + 2), `${size}: stays in its corner`);
    assert(new Set(found.roofs.map(r => r.sum)).size > 5, `${size}: gently alive`);
    if (friend) assert(found.jump > 7 && found.landed < 1.5, `${size}: friend jumps on a cut and lands: ${found.jump}, ${found.landed}`);
    await roof.close();
  }

  // Buildings never scroll; clouds and birds never stop, not even while a cut is frozen or after it.
  var still = await browser.newPage({ viewport: { width: 1180, height: 820 } });
  await still.goto('file://' + __dirname + '/index.html');
  const paint = () => still.evaluate(() => {
    const only = (...keep) => { // a picture of just these
      const real = [drawAside, drawClouds, drawRooftops, drawSides, drawFlyer, drawGrip, drawRoof, drawKite, text, string, outlined], none = () => {};
      const [a, c, r, s] = real; drawFlyer = drawGrip = drawRoof = drawKite = text = string = outlined = none;
      drawAside = keep.includes('sky') ? a : none; drawClouds = keep.includes('sky') ? c : none;
      drawRooftops = keep.includes('roofs') ? r : none; drawSides = keep.includes('roofs') ? () => { const l = sides.lines; sides.lines = []; s(); sides.lines = l; } : none;
      draw(); const picture = canvas.toDataURL();
      [drawAside, drawClouds, drawRooftops, drawSides, drawFlyer, drawGrip, drawRoof, drawKite, text, string, outlined] = real;
      return picture;
    };
    skyAt = 0; return { roofs: only('roofs'), sky: only('sky'), frozen, state };
  });
  await still.evaluate(() => { reset(); state = 'play'; held = false; spawnIn = 1e9; });
  var seen = [await paint()]; await still.waitForTimeout(250); seen.push(await paint());
  await still.evaluate(() => { state = 'over'; hit = { x: 100, y: 400 }; frozen = 0.5; });
  seen.push(await paint()); await still.waitForTimeout(200); seen.push(await paint());
  assert(seen[3].frozen > 0, 'still inside the freeze');
  await still.waitForTimeout(600); seen.push(await paint()); await still.waitForTimeout(200); seen.push(await paint());
  assert(seen[5].state === 'over' && !seen[5].frozen);
  assert(seen.every(s => s.roofs === seen[0].roofs), 'buildings and rooftops stand still');
  for (const [i, when] of [[1, 'in play'], [3, 'during the freeze'], [5, 'on the cut screen']]) assert(seen[i].sky !== seen[i - 1].sky, `clouds and birds move ${when}`);
  await still.close();

  // Speed on tablets. The sky is a stretched strip, painted again only when it changes: the same
  // colours a gradient over the whole screen would give, without one made every frame.
  const pad = await browser.newPage({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2 });
  pad.on('pageerror', e => errors.push(e.message));
  await pad.goto('file://' + __dirname + '/index.html');
  const skies = await pad.evaluate(() => {
    frame = () => {}; reset(); drawClouds = () => {};
    let made = 0; const real = ctx.createLinearGradient;
    ctx.createLinearGradient = (...a) => { made++; return real.apply(ctx, a); };
    const right = () => { // the sky beside the play, top to horizon, against a gradient painted here
      const ref = document.createElement('canvas'); ref.width = 1; ref.height = canvas.height;
      const g = ref.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, offY + ROOF * scale);
      skyColors(skyAt).forEach((color, i) => sky.addColorStop([0, 0.6, 1][i], color));
      g.fillStyle = sky; g.fillRect(0, 0, 1, canvas.height);
      const want = g.getImageData(0, 0, 1, canvas.height).data;
      let worst = 0;
      for (const x of [0, canvas.width - 1]) {
        const got = ctx.getImageData(x, 0, 1, canvas.height).data;
        for (let i = 0; i < canvas.height * 0.4 * 4; i += 4) for (let c = 0; c < 4; c++) worst = Math.max(worst, Math.abs(got[i + c] - want[i + c]));
      }
      return worst;
    };
    const out = [];
    for (const at of [0, 0.5, 1, 2]) { skyAt = at; draw(); out.push(right()); }
    made = 0; for (let i = 0; i < 5; i++) draw();
    return { off: out, madeInFiveFrames: made };
  });
  assert(skies.off.every(d => d <= 2), `sky colours as before: ${skies.off}`);
  assert.strictEqual(skies.madeInFiveFrames, 0, 'no gradient made while the sky is not changing');
  await pad.setViewportSize({ width: 1180, height: 820 });
  assert(await pad.evaluate(() => { resize(); draw(); return ctx.getImageData(canvas.width - 1, canvas.height >> 2, 1, 1).data[3]; }) === 255, 'and it fills a turned screen');
  await pad.close();

  // When most frames of a stretch of play run late, fewer pixels are drawn: 2x, then 1.5x, then 1.25x.
  const slow = await browser.newPage({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2 });
  slow.on('pageerror', e => errors.push(e.message));
  const widths = async (...stretches) => { // [milliseconds a frame, frames, state]; the canvas width after each
    await slow.goto('file://' + __dirname + '/index.html');
    return slow.evaluate(stretches => {
      const tick = frame; frame = () => {}; requestAnimationFrame = () => 0;
      reset(); last = 0; let at = 0;
      return stretches.map(([ms, frames, now = 'play']) => {
        for (let i = 0; i < frames; i++) { state = now; kite.y = 300; kite.vy = 0; spawnIn = 1e9; tick(at += typeof ms === 'number' ? ms : ms[i % ms.length]); }
        return canvas.width;
      });
    }, stretches);
  };
  assert.deepStrictEqual(await widths([16.7, 600]), [1640], 'a fast tablet stays sharp');
  assert.deepStrictEqual(await widths([[...Array(9).fill(16.7), 60], 600]), [1640], 'the odd late frame changes nothing');
  assert.deepStrictEqual(await widths([40, 300, 'ready'], [40, 300, 'over'], [3000, 100]), [1640, 1640, 1640], 'nor do frames outside play, or pauses');
  assert.deepStrictEqual(await widths([25, 60], [25, 60], [16.7, 600]), [1230, 1025, 1025], 'late frames: down a step, then another, and no further');
  assert.deepStrictEqual(await widths([25, 60], [16.7, 600]), [1230, 1230], 'one step is enough if it helps');
  assert.deepStrictEqual(await widths([33.4, 60], [33.4, 60], [33.4, 60], [33.4, 600]), [1230, 1025, 1640, 1640],
    'no faster with fewer pixels (a 30 a second screen, as in Low Power Mode): sharp again, for good');
  await widths([25, 120]); // down to the bottom step
  assert(await slow.evaluate(() => {
    let least = 99; const fill = ctx.fillText;
    ctx.fillText = function (s) { least = Math.min(least, parseFloat(this.font.match(/([\d.]+)px/)[1]) * scale / (canvas.width / canvas.clientWidth)); fill.apply(this, arguments); };
    reset(); draw(); ctx.fillText = fill;
    return least >= MIN_TEXT - 0.1 && canvas.getBoundingClientRect().width === innerWidth;
  }), 'less sharp, but the same size, words and all');
  await slow.close();

  // A screen never times frames exactly, so a frame holds one physics step more or fewer than the
  // last. What is drawn still moves evenly, in slow motion too, and the game runs at the same speed.
  const jitter = await browser.newPage({ viewport: { width: 744, height: 1133 }, deviceScaleFactor: 2 });
  jitter.on('pageerror', e => errors.push(e.message));
  await jitter.addInitScript(() => { window.queue = []; window.requestAnimationFrame = f => queue.push(f); });
  await jitter.goto('file://' + __dirname + '/index.html');
  const motion = await jitter.evaluate(() => {
    let at = 10000, seed = 5; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const pump = ms => { at += ms; for (const f of queue.splice(0)) f(at); };
    const seen = []; judging = false; coach = matchColour = drawLesson = () => {};
    const real = draw; draw = () => { seen.push({ rival: rivals[0]?.x, boss: boss?.x, kite: kite.y }); real(); };
    const run = (slow, frames) => {
      reset(); state = 'play'; best = 100; spawnIn = 1e9; last = at; acc = 0; seen.length = 0;
      lesson = slow ? { kind: 'blue', age: 0, slow: true } : null;
      rivals.push({ x: 300, base: 300, y: 300, vy: 0, vx: 60, amp: 0, w: 2, t: 0, cut: false });
      let time = 0, off = 0; const moves = [];
      for (let i = 0; i < frames; i++) {
        const now = (i + 1) * 1000 / 60 + (rand() - 0.5) * 2, ms = now - time; time = now; // up to 1 ms out
        kite.y = 300; kite.vy = 0; pump(ms);
        if (i > 1) moves.push((seen[i - 1].rival - seen[i].rival) / (60 * (slow ? SLOW : 1) * ms / 1000));
      }
      const steps = (300 - rivals[0].x) / (60 * DT); // the game itself, not the picture
      return { least: Math.min(...moves), most: Math.max(...moves), steps, due: time / 1000 * (slow ? SLOW : 1) / DT };
    };
    const normal = run(false, 240), slow = run(true, 240);
    // The boss that got past starts again from the right: never drawn part of the way there.
    reset(); state = 'play'; spawnIn = 1e9; lesson = null; last = at; acc = DT / 2; seen.length = 0; score = bossNext;
    boss = { phase: 'attack', x: BOSS_GONE + 65 * DT * 1.5, base: 200, y: 200, vx: 65, vy: 0, w: 2, t: 0, hearts: 3, max: 3, taken: 0, wait: 0, cut: false };
    kite.y = 450; pump(1000 / 60); const back = seen[0].boss;
    // Pressed against the ceiling with its time used up, my kite is drawn where its colour says.
    reset(); state = 'play'; spawnIn = 1e9; held = true; last = at; acc = DT / 2; seen.length = 0; atTop = CEILING_GRACE; kite.y = TOP + 3; kite.vy = -MAX_V;
    pump(1000 / 60); const ceiling = seen[0].kite;
    return { normal, slow, back, ceiling, right: W, top: TOP };
  });
  for (const [name, run] of [['normal', motion.normal], ['slow motion', motion.slow]]) {
    assert(run.least > 0.99 && run.most < 1.01, `${name}: even movement, frame by frame: ${run.least.toFixed(2)} to ${run.most.toFixed(2)} of what is due`);
    assert(Math.abs(run.steps - run.due) < 1.01 && Math.abs(run.steps - Math.round(run.steps)) < 1e-6, `${name}: same speed, whole steps: ${run.steps} of ${run.due}`);
  }
  assert(motion.back > motion.right, `the boss comes back from off screen: ${motion.back}`);
  assert.strictEqual(motion.ceiling, motion.top, 'at the ceiling');
  await jitter.close();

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
  assert.deepStrictEqual(await tips(), [BLUE], 'first fall: only the colour my kite is');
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

  // Sound: made in code, starts with the first press, stops when hidden, and can be muted.
  const strict = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
  const running = p => p.waitForFunction(() => audio?.state === 'running', null, { timeout: 3000 });
  // How loud what reaches the speaker is, over a moment of real playback.
  const level = (p, name) => p.evaluate(async name => {
    const meter = audio.createAnalyser(); meter.fftSize = 2048; speaker.connect(meter);
    const data = new Float32Array(meter.fftSize); let most = 0;
    if (name) play(name);
    for (let i = 0; i < 12; i++) { await new Promise(r => setTimeout(r, 60)); meter.getFloatTimeDomainData(data); for (const v of data) most = Math.max(most, Math.abs(v)); }
    speaker.disconnect(meter);
    return most;
  }, name);
  const desk = await strict.newContext({ viewport: { width: 390, height: 844 } });
  const ear = await desk.newPage();
  ear.on('pageerror', e => errors.push(e.message));
  await ear.goto('file://' + __dirname + '/index.html');
  const game = () => ear.evaluate(() => [state, held, muted]);
  assert.strictEqual(await ear.evaluate(() => audio), null, 'silent until the player presses');
  await ear.mouse.click(362, 30); // the button, as the very first press
  assert.deepStrictEqual(await game(), ['ready', false, true], 'mute is not a game tap');
  await running(ear);
  assert(await level(ear, 'cut') < 0.001, 'muted: nothing comes out');
  await ear.reload();
  assert.deepStrictEqual(await ear.evaluate(() => [muted, muteButton.getAttribute('aria-pressed')]), [true, 'true'], 'mute is remembered');
  await ear.click('#mute');
  assert.deepStrictEqual(await game(), ['ready', false, false], 'unmuted, still not a game tap');
  await running(ear);
  assert(await level(ear) < 0.001, 'no music: silent between effects');
  const effect = await level(ear, 'cut');
  assert(effect > 0.03 && effect < 0.25, `an effect is heard, softly: ${effect}`);
  await ear.keyboard.down('Space'); // after clicking the button
  assert.deepStrictEqual(await game(), ['play', true, false], 'Space still flies');
  await ear.keyboard.up('Space');
  await ear.evaluate(() => { reset(); held = false; });
  await ear.focus('#mute');
  await ear.keyboard.press('Space');
  assert.deepStrictEqual(await game(), ['ready', false, true], 'Space on the focused button only mutes');
  assert.strictEqual(await ear.evaluate(() => { held = true; muteButton.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return held; }), true, 'a finger leaving the button does not drop a held kite');
  await ear.click('#mute');
  const hide = hidden => ear.evaluate(hidden => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
  await hide(true);
  await ear.waitForFunction(() => audio.state === 'suspended', null, { timeout: 3000 });
  await hide(false);
  await running(ear);

  // Something took the sound away. The next press brings it back, in a new context if need be.
  const audible = async why => { await running(ear); assert(await level(ear, 'cut') > 0.03, `heard again after ${why}`); };
  const mark = () => ear.evaluate(() => { window.old = audio; });
  const replaced = () => ear.evaluate(() => [audio !== old, old.state]);
  await ear.evaluate(() => { frame = () => {}; reset(); });
  await ear.mouse.click(200, 600); await running(ear); // takes care of the hiding just now
  await mark(); await ear.mouse.click(200, 600);
  assert.deepStrictEqual(await replaced(), [false, 'running'], 'nothing wrong: the same one stays');
  await ear.evaluate(() => audio.close()); await ear.mouse.click(200, 600);
  await audible('closing'); assert.deepStrictEqual(await replaced(), [true, 'closed'], 'closed: a new one');
  await mark(); await hide(true); await ear.waitForFunction(() => audio.state === 'suspended'); await hide(false); await running(ear);
  await ear.mouse.click(200, 600); await audible('another app'); assert.deepStrictEqual(await replaced(), [true, 'closed'], 'the old one is let go');
  await mark(); await ear.setViewportSize({ width: 844, height: 390 }); await ear.waitForTimeout(100);
  await ear.mouse.click(200, 300); await audible('turning'); assert((await replaced())[0], 'turned: a new one');
  await ear.setViewportSize({ width: 390, height: 844 }); await ear.waitForTimeout(100);

  // What only iOS does, with a stand-in for its audio: interrupted, a resume that never comes, and
  // "running" with a clock that has stopped. The button is showing on throughout.
  const ios = await desk.newPage();
  ios.on('pageerror', e => errors.push(e.message));
  await ios.addInitScript(() => {
    window.made = []; window.stubborn = false; window.requestAnimationFrame = () => 0;
    const node = () => ({ connect() {}, start() { window.played = (window.played || 0) + 1; }, gain: {} });
    window.AudioContext = class {
      constructor() { made.push(this); this.state = 'suspended'; }
      get currentTime() { return window.stopped ?? performance.now() / 1000; }
      go(state) { this.state = state; this.onstatechange?.(); }
      resume() { if (this.state === 'closed') return Promise.reject(new Error('closed')); if (!stubborn) this.go('running'); return stubborn ? new Promise(() => {}) : Promise.resolve(); }
      suspend() { this.go('suspended'); return Promise.resolve(); }
      close() { this.go('closed'); return Promise.resolve(); }
      createGain() { return node(); } createBufferSource() { return node(); }
      createBuffer(n, length) { return { getChannelData: () => new Float32Array(length) }; }
    };
  });
  await ios.goto('file://' + __dirname + '/index.html');
  await ios.evaluate(() => {
    localStorage.clear(); muted = false;
    window.tapped = () => { for (const type of ['pointerdown', 'pointerup', 'touchend']) canvas.dispatchEvent(type[0] === 'p' ? new PointerEvent(type, { bubbles: true, pointerType: 'touch' }) : new Event(type, { bubbles: true })); state = 'ready'; held = false;
      const was = window.played; play('cut'); return [made.length, made.filter(a => a.state !== 'closed').length, audio.state, window.played > was]; };
    canvas.setPointerCapture = () => {};
  });
  const tapIos = (set = () => {}) => ios.evaluate(`(${set})(); tapped()`);
  assert.deepStrictEqual(await tapIos(), [1, 1, 'running', true], 'first tap');
  assert.deepStrictEqual(await tapIos(), [1, 1, 'running', true], 'playing on: left alone');
  assert.deepStrictEqual(await tapIos(() => audio.go('interrupted')), [2, 1, 'running', true], 'interrupted, by a call or a recording');
  assert.deepStrictEqual(await tapIos(() => { audio.go('interrupted'); audio.go('running'); }), [3, 1, 'running', true], 'interrupted and back by itself: not trusted');
  await ios.evaluate(() => { window.stopped = performance.now() / 1000; }); await ios.waitForTimeout(700);
  assert.deepStrictEqual(await tapIos(), [4, 1, 'running', true], 'says running, but its clock has stopped');
  assert.deepStrictEqual(await tapIos(() => { delete window.stopped; dispatchEvent(new Event('blur')); }), [5, 1, 'running', true], 'control centre, where recording starts');
  assert.deepStrictEqual(await tapIos(() => { audio.close(); }), [6, 1, 'running', true], 'closed');
  assert.deepStrictEqual(await tapIos(() => { stubborn = true; audio.go('interrupted'); }), [7, 1, 'suspended', false], 'still in the call: no sound to be had');
  assert.deepStrictEqual(await tapIos(), [7, 1, 'suspended', false], 'no pile of new ones while it lasts');
  await ios.waitForTimeout(1100);
  assert.deepStrictEqual(await tapIos(() => { stubborn = false; }), [8, 1, 'running', true], 'the call over, the next tap');
  assert.strictEqual(await ios.evaluate(() => muteButton.getAttribute('aria-pressed')), 'false', 'the button still says on');
  assert.deepStrictEqual(await ios.evaluate(() => { audio.go('interrupted'); return made.length; }), 8, 'never without a tap');
  await ios.close();

  // Which sound, when.
  const heardNow = await ear.evaluate(() => {
    frame = () => {};
    return new Promise(done => setTimeout(() => {
      const log = [], real = play; play = name => { log.push(name); real(name); };
      const after = (setup, frames = 1) => { setup(); log.length = 0; for (let i = 0; i < frames; i++) listen(); return log.join(); };
      reset(); held = false; best = 0; beaten = false; listen();
      done({
        ready: after(() => {}, 30),
        hold: after(() => press(), 60),
        letGo: after(() => release(), 60),
        firstCut: after(() => { score = 1; keepBest(); }),
        nextCut: after(() => { score = 2; keepBest(); }),
        cutMe: after(() => { state = 'over'; hit = { x: 100, y: 400 }; }, 30),
        restart: after(() => { press(); release(); }),
        roof: after(() => { state = 'over'; hit = null; }),
      });
    }, 100));
  });
  assert.deepStrictEqual(heardNow, { ready: '', hold: '', letGo: '', firstCut: 'cut,best', nextCut: 'cut', cutMe: 'lost', restart: '', roof: '' });
  // Length and loudness of each.
  const loud = await ear.evaluate(() => Object.fromEntries(Object.entries(SCORES).map(([name, score]) => {
    const wave = tune(...score); let peak = 0;
    for (const v of wave) peak = Math.max(peak, Math.abs(v));
    return [name, { peak, seconds: score[0] }];
  })));
  assert.deepStrictEqual(Object.keys(loud), ['cut', 'gold', 'lost', 'best'], 'only these four sounds');
  assert(loud.gold.seconds > loud.cut.seconds * 2, 'the golden cut sounds bigger');
  for (const [name, { peak, seconds }] of Object.entries(loud)) assert(peak > 0.05 && peak < 0.2 && seconds <= 0.6, `${name} is short and soft: ${seconds} s, peak ${peak.toFixed(2)}`);
  await desk.close();

  // On a phone, the first tap starts it: nothing until the finger lifts, as iOS requires.
  const hand = await strict.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const mobile = await hand.newPage();
  mobile.on('pageerror', e => errors.push(e.message));
  await mobile.goto('file://' + __dirname + '/index.html');
  const finger = await hand.newCDPSession(mobile);
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 190, y: 400 }] });
  assert.deepStrictEqual(await mobile.evaluate(() => [held, audio]), [true, null], 'finger down: flying, no sound yet');
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await running(mobile);
  assert(await level(mobile, 'lost') > 0.03, 'heard after the first tap');
  await mobile.evaluate(() => { reset(); held = false; });
  await mobile.tap('#mute');
  await mobile.waitForFunction(() => muted, null, { timeout: 3000 });
  assert.deepStrictEqual(await mobile.evaluate(() => [state, held]), ['ready', false], 'tapping mute is not a game tap');
  await strict.close();

  // Embedded in another site's frame: after a click, Space plays and the page around stays put.
  const serve = handler => new Promise(done => { const s = require('http').createServer(handler).listen(0, () => done(s)); });
  const inner = await serve((q, a) => { a.setHeader('content-type', 'text/html'); a.end(require('fs').readFileSync(__dirname + '/index.html')); });
  const outer = await serve((q, a) => { a.setHeader('content-type', 'text/html'); a.end(`<body style="margin:0;height:3000px"><iframe src="http://localhost:${inner.address().port}/" style="border:0;display:block;width:907px;height:510px"></iframe>`); });
  const site = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await site.goto(`http://127.0.0.1:${outer.address().port}/`);
  const frame = site.frames()[1];
  await frame.waitForFunction(() => typeof state !== 'undefined');
  await site.mouse.click(450, 200);
  await frame.evaluate(() => reset());
  await site.keyboard.down('Space');
  await site.waitForTimeout(150);
  assert.strictEqual(await frame.evaluate(() => state), 'play', 'framed: Space plays after a click');
  await site.keyboard.up('Space');
  await site.waitForTimeout(400);
  assert.strictEqual(await site.evaluate(() => scrollY), 0, 'framed: Space does not scroll the page around');
  // A frame only hears the mouse let go outside it if the press captured the pointer. A scripted
  // mouse can't drag out of an isolated frame, so this checks the capture.
  await frame.evaluate(() => { reset(); addEventListener('gotpointercapture', () => window.captured = true, true); });
  await site.mouse.move(450, 200);
  await site.mouse.down();
  await site.mouse.move(460, 210); // capture is taken up with the next pointer event
  await site.waitForTimeout(100);
  assert.deepStrictEqual(await frame.evaluate(() => [held, !!window.captured]), [true, true], 'framed: a press holds and captures the mouse');
  await site.mouse.up();
  assert.strictEqual(await frame.evaluate(() => held), false, 'framed: and letting go releases');
  await site.close(); inner.close(); outer.close();

  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log('all checks passed');
})().catch(e => { console.error(e.message); process.exit(1); });
