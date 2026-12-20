// Canvas-only overhead view for browsers without WebGL2.
import { roadFunction } from './course.js';
import { randomSource } from './scenery.js';

function coursePaths(centers, first, half, length) {
  function edge(offset, start = 0, end = centers.length - 1) {
    const path = new Path2D();
    for (let i = start; i <= end; i++) path.lineTo(centers[i] + offset, -i - first);
    return path;
  }
  function band(left, right, start = 0, end = centers.length - 1) {
    const path = edge(left, start, end);
    for (let i = end; i >= start; i--) path.lineTo(centers[i] + right, -i - first);
    path.closePath();
    return path;
  }
  const shapes = [
    [band(5, 52), '#55cbe2'],
    [band(-half - 0.35, half + 0.35), '#d9c39d'],
    [band(-half - 0.21, half + 0.21), '#fff8e5'],
  ];
  const stripes = new Path2D();
  for (let i = 0; i < centers.length - 1; i += 2) stripes.addPath(band(-half - 0.21, half + 0.21, i, i + 1));
  shapes.push([stripes, '#ff4034'], [band(-half, half), '#606576']);
  for (const s of [-1, 1]) shapes.push([band(s * (half - 0.15), s * (half - 0.064)), '#fff9ec']);
  const rng = randomSource(26);
  const layout = [];
  for (let t = -8; t < length + 30; t++) {
    for (let k = 0; k < 4; k++) {
      const side = k === 0 ? 1 : -1;
      const x = centers[t - first] + side * (4.36 + (side === 1 ? 0.54 : 13) * rng());
      layout.push({ x, t: t + rng(), r: 0.35 + rng() * (side === 1 ? 0.39 : 0.81) });
    }
  }
  return { shapes, dashes: edge(0), layout };
}

function topKart(ctx, steering) {
  const rect = (x, y, w, h, fill, radius = 0.025) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
  };
  function ellipse(x, y, rx, ry, color) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  const red = '#fb3720',
    navy = '#182133',
    white = '#fff6e2';
  ellipse(0.125, 0.12, 0.73, 0.89, '#21234266');
  rect(-0.52, -0.59, 1.04, 1.21, navy, 0.12);
  rect(-0.54, -0.42, 1.08, 0.91, red, 0.15);
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) {
      ctx.save();
      ctx.translate(s * 0.495, d * 0.44);
      if (d < 0) ctx.rotate(steering * 0.37);
      rect(-0.14, -0.21, 0.28, 0.42, '#121621', 0.055);
      rect(-0.092, -0.196, 0.025, 0.39, '#323544');
      ctx.restore();
    }
  }
  rect(-0.39, -0.715, 0.78, 1.36, red, 0.08);
  rect(-0.54, -0.78, 1.08, 0.204, red, 0.06);
  rect(-0.104, -0.76, 0.208, 1.44, white);
  rect(-0.302, -0.37, 0.604, 0.82, navy, 0.12);
  ellipse(0, 0.01, 0.292, 0.299, red);
  rect(-0.058, -0.272, 0.116, 0.568, white);
  rect(-0.226, -0.222, 0.452, 0.107, navy, 0.05);
  rect(-0.46, 0.512, 0.92, 0.17, '#b91f14');
  rect(-0.39, 0.54, 0.78, 0.042, white);
}

export function overhead(canvas, pose) {
  const ctx = canvas.getContext('2d');
  let center, config, paths;
  function load(track, settings) {
    center = roadFunction(track);
    config = settings;
    paths = coursePaths(track.centers, track.first, config.halfWidth, config.length);
  }
  function render(frame, next, fraction) {
    const { x, tick, speed, steering } = pose(center, frame, next, fraction);
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#88c849';
    ctx.fillRect(0, 0, w, h);
    const scale = Math.min(h / 15, w / 11);
    ctx.translate(w / 2, h * 0.73);
    ctx.scale(scale, scale);
    ctx.translate(-x, tick);
    for (const [path, color] of paths.shapes) {
      ctx.fillStyle = color;
      ctx.fill(path);
    }
    ctx.save();
    ctx.lineWidth = 0.068;
    ctx.strokeStyle = '#fff9ea';
    ctx.setLineDash([0.9, 1.5]);
    ctx.stroke(paths.dashes);
    ctx.restore();
    for (const { x, t, r } of paths.layout) {
      if (t < tick - 11 || t > tick + 28) continue;
      for (const [dx, dy, rad, color] of [
        [0.22, 0.28, r, '#16462859'],
        [0, 0, r, '#1b704a'],
        [-0.08, -0.11, r * 0.78, '#319851'],
        [-0.13, -0.14, r * 0.49, '#54b649'],
      ]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x + dx, -t + dy, rad, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    const half = config.halfWidth;
    for (const t of [0, config.length]) {
      const step = (2 * half - 0.32) / 24;
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < 24; i++) {
          ctx.fillStyle = (i + row) % 2 ? '#fffdf3' : '#171f30';
          ctx.fillRect(
            center(t) - half + 0.16 + step * i,
            -t + (row - 1.5) * step,
            step + 0.006,
            step + 0.006
          );
        }
    }
    ctx.translate(x, -tick);
    ctx.rotate(Math.atan(speed));
    topKart(ctx, steering);
  }
  return { load, render, threeD: false };
}
