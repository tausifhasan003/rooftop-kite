// TEMPORARY, while the iPad stutter is being measured: makes the page for the link, with a meter in
// it. The upload zip is made from index.html, which never has it. Delete this file and its test
// before upload.   node meter.js out.html
function meter() {
  const box = document.body.appendChild(document.createElement('div'));
  box.id = 'meter';
  box.style.cssText = 'position:fixed;left:4px;top:4px;z-index:9;pointer-events:none;white-space:pre;' +
    'font:12px/1.4 monospace;color:#fff;background:rgba(0,0,0,.72);padding:4px 6px;border-radius:4px';
  let steps = 0, last = null, shown = 0, recent = []; // [time, milliseconds, steps or null outside play]
  const real = step;
  step = () => { steps++; real(); }; // counted, otherwise untouched
  requestAnimationFrame(function tick(now) { // after the game's own frame, every time
    requestAnimationFrame(tick);
    const ms = last === null ? 0 : now - last, taken = steps;
    last = now; steps = 0;
    if (ms <= 0 || ms > 1000) return; // the first frame, or back from another tab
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
    ].join('\n');
  });
}
const fs = require('fs');
fs.writeFileSync(process.argv[2], fs.readFileSync(__dirname + '/index.html', 'utf8')
  .replace('</body>', () => `<script>\n(${meter})();\n</script>\n</body>`));
