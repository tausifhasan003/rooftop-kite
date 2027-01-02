// TEMPORARY, while the iPad stutter is being measured: makes the page for the link, with a meter in
// it. The upload zip is made from index.html, which never has it. Delete this file and its test
// before upload.   node meter.js out.html
function meter() {
  const box = document.body.appendChild(document.createElement('div'));
  box.id = 'meter';
  box.style.cssText = 'position:fixed;left:4px;top:4px;z-index:9;pointer-events:none;white-space:pre-wrap;max-width:46vw;' +
    'font:12px/1.4 monospace;color:#fff;background:rgba(0,0,0,.72);padding:4px 6px;border-radius:4px';
  // A frame that arrives over FREEZE ms after the one before is a freeze. What delayed it happened
  // since that one started: its update and drawing, sounds, presses, and the browser's own work.
  const FREEZE = 40;
  let steps = 0, drew = 0, last = null, shown = 0, recent = []; // [time, milliseconds, steps or null outside play]
  let freezes = 0, worst = null, work = null, happened = [], sounded = null, level = sharpness;
  const seen = new WeakSet();
  const realStep = step, realDraw = draw, realPlay = play, game = frame;
  step = () => { steps++; realStep(); }; // counted, otherwise untouched
  draw = () => { const from = performance.now(); realDraw(); drew = performance.now() - from; }; // timed
  play = name => { if (audio?.state === 'running') happened.push(`sound ${name}`); realPlay(name); };
  addEventListener('pointerdown', () => happened.push('press'), true);
  addEventListener('keydown', () => happened.push('press'), true);
  frame = now => {
    const ms = last === null ? 0 : now - last;
    last = now;
    if (ms > FREEZE && ms <= 1000 && work) { freezes++; worst = { at: now, ms, ...work, after: [...new Set([...work.after, ...happened])] }; }
    happened = []; steps = 0;
    const was = { cuts, bossCuts, cracker, blast, boss, state };
    const from = performance.now();
    game(now);
    const total = performance.now() - from;
    if (cuts > was.cuts || bossCuts > was.bossCuts) happened.push('cut');
    for (const r of rivals) if (!seen.has(r)) { seen.add(r); happened.push('spawn'); }
    if (boss && !was.boss) happened.push('boss arrives');
    if (cracker && cracker !== was.cracker) happened.push('firecracker lit');
    if (blast && blast !== was.blast) happened.push('burst');
    if (state === 'over' && was.state !== 'over') happened.push('death');
    if (audio && !sounded) { sounded = audio; happened.push('sound set up'); }
    if (sharpness !== level) { level = sharpness; happened.push('resolution changed'); }
    work = { update: total - drew, draw: drew, after: happened };
    happened = [];
    if (ms <= 0 || ms > 1000) return; // the first frame, or back from another tab
    const taken = steps;
    recent.push([now, ms, state === 'play' ? taken : null]);
    recent = recent.filter(([at]) => now - at < 5000);
    if (now - shown < 250) return;
    shown = now;
    const second = recent.filter(([at]) => now - at < 1000), counts = {};
    for (const [, , n] of recent) if (n !== null) counts[n] = (counts[n] || 0) + 1;
    box.textContent = [
      `fps ${Math.round(1000 * second.length / second.reduce((sum, f) => sum + f[1], 0))} · worst ${Math.round(Math.max(...recent.map(f => f[1])))} ms (5 s)`,
      `steps now ${state === 'play' ? taken : '-'}${state === 'play' && pace() < 1 ? ' (slow motion)' : ''}`,
      `steps 5 s: ${Object.entries(counts).map(([n, of]) => `${n}×${of}`).join(' ') || '-'}`,
      `canvas ${canvas.width}x${canvas.height}`,
      `${+(canvas.width / canvas.clientWidth).toFixed(2)}x, step ${sharpness + 1} of ${SHARPNESS.length}${judging ? '' : ' (held sharp)'}`,
      `freezes (over ${FREEZE} ms): ${freezes}`,
      ...worst ? [`last: ${Math.round(worst.ms)} ms, ${Math.round((now - worst.at) / 1000)} s ago`,
        ` update ${worst.update.toFixed(1)} ms · draw ${worst.draw.toFixed(1)} ms`,
        ` after: ${worst.after.join(', ') || 'nothing new'}`] : [],
    ].join('\n');
  };
}
const fs = require('fs');
fs.writeFileSync(process.argv[2], fs.readFileSync(__dirname + '/index.html', 'utf8')
  .replace('</body>', () => `<script>\n(${meter})();\n</script>\n</body>`));
