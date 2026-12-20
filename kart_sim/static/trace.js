// Both traces are labels for the same observation (the state just before each move).
// Completed runs fit the full chart, including short runs that end at a road edge.
export function drawTrace(frames, cursor, seek) {
  const canvas = document.getElementById('trace');
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  if (!width || !height || frames.length < 2) return;
  const dpr = Math.min(devicePixelRatio * 1.5, 3);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const last = frames.length - 1;
  const start = frames[last].outcome ? 1 : Math.max(1, Math.min(cursor - 32, last - 47));
  const end = frames[last].outcome ? last : Math.min(start + 47, last);
  const span = Math.max(1, end - start);
  const x = (i) => 5 + ((width - 10) * (i - start)) / span;
  const y = (a) => height / 2 - (height / 2 - 5) * a;
  const tick = (e) => {
    const bounds = canvas.getBoundingClientRect();
    const f = (((e.clientX - bounds.left) * width) / bounds.width - 5) / (width - 10);
    return Math.min(end, Math.max(start, Math.round(start + f * span)));
  };
  document.getElementById('firstTick').textContent = start;
  document.getElementById('lastTick').textContent = end;
  canvas.onclick = (e) => seek(tick(e));
  canvas.onpointermove = (e) => {
    const i = tick(e),
      frame = frames[i];
    canvas.title =
      'Tick ' + i + ' · Steering ' + frame.steering.toFixed(3) + ' · Expert ' + frame.expert.toFixed(3);
  };
  ctx.strokeStyle = '#ffffff40';
  ctx.beginPath();
  ctx.moveTo(0, y(0));
  ctx.lineTo(width, y(0));
  ctx.stroke();
  ctx.lineJoin = 'round';
  if (cursor >= start && cursor <= end) {
    ctx.strokeStyle = '#ffffff66';
    ctx.beginPath();
    ctx.moveTo(x(cursor), 0);
    ctx.lineTo(x(cursor), height);
    ctx.stroke();
  }
  function series(field, color, radius) {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = start; i <= end; i++) ctx.lineTo(x(i), y(frames[i][field]));
    ctx.stroke();
    if (cursor < start || cursor > end) return;
    ctx.beginPath();
    ctx.arc(x(cursor), y(frames[cursor][field]), radius, 0, 2 * Math.PI);
    ctx.fill();
  }
  series('expert', '#ffffff', 3.2);
  series('steering', '#d1ff46', 2.55);
}
