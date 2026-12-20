import * as T from './vendor/three.module.min.js';
import { Instances, randomSource, surface } from './scenery.js';

const { lerp, clamp } = T.MathUtils;

function texture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function tarmac() {
  const rng = randomSource(4);
  const map = texture(768, 768, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; ++y) {
      for (let x = 0; x < w; ++x) {
        const d = Math.abs(x / w - 0.5);
        const tracks = Math.cos(42 * d) * 2 + 5 * Math.sin(15 * d) - Math.pow(2 * d, 8) * 18;
        const shade = 98 + tracks + (rng() - 0.5) * 19 + (rng() - 0.5) * 8;
        img.data.set([shade, shade + 5, shade + 16, 255], 4 * (w * y + x));
      }
    }
    ctx.putImageData(img, 0, 0);
    for (let i = 0; i < 1500; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#1b233111' : '#f9eaea11';
      ctx.fillRect(rng() * w, rng() * h, rng() * 2, rng() * 6);
    }
    ctx.fillStyle = '#fffced';
    ctx.fillRect(10, 0, 10, h);
    ctx.fillRect(w - 20, 0, 10, h);
    ctx.fillStyle = '#fffbe6df';
    for (let i = 0; i < 2; i++) ctx.fillRect(w / 2 - 5, (i * h) / 2 + 40, 10, 147);
  });
  map.wrapT = T.RepeatWrapping;
  return map;
}

// Piecewise interpolation through the *exact* integer samples from LaneEnv.
// The collider in Python compares the kart center with center(tick) ± halfWidth.
export function roadFunction({ centers, first }) {
  return (tick) => {
    const k = clamp(tick - first, 0, centers.length - 1);
    const i = Math.floor(k);
    return lerp(centers[i], centers[Math.min(i + 1, centers.length - 1)], k - i);
  };
}

function road(group, center, half, length) {
  const positions = [],
    uv = [],
    edges = [],
    colors = [];
  function quad(a, b, c, d, col) {
    edges.push(...a, ...b, ...c, ...a, ...c, ...d);
    const color = new T.Color(col).toArray();
    for (let i = 0; i < 6; i++) colors.push(...color);
  }
  for (let t = -26; t < length + 85; t++) {
    const x = center(t),
      n = center(t + 1);
    const l = [x - half, 0, -t],
      r = [x + half, 0, -t],
      ll = [n - half, 0, -t - 1],
      rr = [n + half, 0, -t - 1];
    positions.push(...l, ...r, ...rr, ...l, ...rr, ...ll);
    const a = t / 5,
      b = (t + 1) / 5;
    uv.push(0, a, 1, a, 1, b, 0, a, 1, b, 0, b);
    for (const s of [-1, 1]) {
      const curb = t % 2 ? 0xff3631 : 0xfff8ed;
      const strip = (d1, d2, y1, y2, col) => {
        const pair = (d, y) => [
          [x + s * (half + d), y, -t],
          [n + s * (half + d), y, -t - 1],
        ];
        const [u, v] = pair(d1, y1),
          [w, z] = pair(d2, y2);
        if (s === 1) quad(u, w, z, v, col);
        else quad(w, u, v, z, col);
      };
      strip(0, 0.2, 0.006, 0.045, curb);
      strip(0.2, 0.26, 0.045, -0.02, curb);
      strip(0.26, 0.41, -0.018, -0.018, 0xdac4a2);
    }
  }
  const asphalt = surface(positions, null, new T.MeshLambertMaterial({ map: tarmac() }), uv);
  asphalt.receiveShadow = true;
  const curb = surface(edges, colors, new T.MeshLambertMaterial({ vertexColors: true }));
  curb.receiveShadow = true;
  group.add(asphalt, curb);
  for (const t of [0, length]) {
    const map = texture(1024, 128, (ctx, w, h) => {
      ctx.fillStyle = '#fffdf5';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#262731';
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 24; i++)
          if ((j + i) % 2) ctx.fillRect((i * w) / 24, (j * h) / 3, w / 24 + 1, h / 3 + 1);
      }
    });
    const line = new T.Mesh(new T.PlaneGeometry(2 * half - 0.24, 0.57), new T.MeshLambertMaterial({ map }));
    line.rotation.x = -Math.PI / 2;
    line.position.set(center(t), 0.009, -t);
    line.receiveShadow = true;
    group.add(line);
  }
}

function grassHeight(distance, t, side) {
  const edge = Math.max(0, distance - 4.65);
  const rolling = 0.25 + 0.15 * Math.sin(t * 0.104 + side * 2) + 0.09 * Math.sin(t * 0.33);
  if (side === 1 && distance > 5) return -0.05 - (distance - 5) * 0.41;
  return -0.042 + edge * rolling * (0.75 + 0.25 * Math.cos(0.53 * distance));
}

function landscape(group, center, length) {
  const rng = randomSource(421);
  const vertices = [],
    colors = [];
  const banks = [2.3, 3.65, 4.75, 5.7, 7.7, 10, 14, 19, 27, 40, 65];
  function corner(t, side, d) {
    return [center(t) + side * d, grassHeight(d, t, side), -t];
  }
  function triangle(a, b, c, t, i) {
    vertices.push(...a, ...b, ...c);
    const color = new T.Color(i < 3 ? 0x85ce47 : 0x61bb52);
    color.multiplyScalar(0.875 + 0.13 * rng() + 0.09 * Math.sin(t * 0.65));
    const shade = color.toArray();
    colors.push(...shade, ...shade, ...shade);
  }
  for (const s of [-1, 1]) {
    for (let t = -26; t < length + 80; t += 1) {
      for (let i = 0; i < banks.length - 1; ++i) {
        const a = corner(t, s, banks[i]),
          b = corner(t, s, banks[i + 1]);
        const c = corner(t + 1, s, banks[i + 1]),
          d = corner(t + 1, s, banks[i]);
        if (s === 1) {
          triangle(a, b, c, t, i);
          triangle(a, c, d, t, i);
        } else {
          triangle(a, c, b, t, i);
          triangle(a, d, c, t, i);
        }
      }
    }
  }
  const terrain = surface(vertices, colors, new T.MeshLambertMaterial({ vertexColors: true }));
  terrain.receiveShadow = true;
  group.add(terrain);
  const lake = new T.Mesh(
    new T.PlaneGeometry(180, length + 230),
    new T.MeshBasicMaterial({ color: 0x38c4de })
  );
  lake.rotation.x = -Math.PI * 0.5;
  lake.position.set(30, -1.21, -length / 2);
  group.add(lake);
  const world = new Instances();
  const dots = new Instances();
  function pine(x, y, z, h) {
    world.add('pole', 0x71432d, x, y + 0.16 * h, z, 0.047 * h, 0.42 * h, 0.047 * h);
    const dark = rng() > 0.55;
    const foliage = dark ? [0x17684d, 0x168555, 0x2f9c59] : [0x288149, 0x39a446, 0x62bb4b];
    for (let j = 0; j < 3; j++) {
      const radius = h * (0.245 - j * 0.05);
      world.add('fir', foliage[j], x, y + h * (0.4 + 0.196 * j), z, radius, h * 0.473, radius, rng());
    }
  }
  for (let t = -16; t < length + 72; t++) {
    const c = center(t);
    // A steep grassy hillside on the left, a lakeshore on the right.
    for (let j = 0; j < 3; j++) {
      const d = 5.9 + 22 * rng();
      const h = (0.6 + rng()) * Math.min(6.1, d * 0.44);
      if (rng() < 0.76) pine(c - d, grassHeight(d, t, -1) - 0.32, -t, h);
      else
        world.add(
          'stone',
          rng() < 0.5 ? 0x939b92 : 0x87999b,
          c - d,
          grassHeight(d, t, -1) - 0.4,
          -t,
          h * 0.37,
          h * 0.29,
          h * 0.45,
          rng(),
          rng() * 0.7
        );
    }
    if (rng() < 0.175 && (t < 0 || t > 10)) {
      const d = 5.65 + rng() * 1.1;
      pine(c + d, grassHeight(d, t, 1) - 0.3, -t, 1.8 + rng() * 2.9);
    }
    if (t % 3 === 0) {
      const x = 31 + 12 * rng();
      const h = 4 + 6 * rng();
      world.add('stone', 0x459966, x, -2, -t, 12, h, 8);
      for (let j = 0; j < 6; j++) pine(x - 6 * rng(), h * 0.53 - 1.8, -t + 2 * rng(), 2 + 5 * rng());
    }
    for (const s of [-1, 1]) {
      if (rng() < 0.2) {
        const d = 5.15 + rng() * 1.7;
        const r = 0.13 + rng() * 0.45;
        world.add(
          'stone',
          rng() < 0.5 ? 0xacb3a3 : 0x868d90,
          c + s * d,
          grassHeight(d, t, s),
          -t,
          r * 1.35,
          r,
          r * 1.13,
          rng(),
          rng() * 0.66
        );
      }
      for (let j = 0; j < 12; j++) {
        const a = t + rng(),
          d = 2.94 + rng() * 2.48;
        const x = center(a) + s * d,
          y = grassHeight(d, a, s);
        const h = 0.05 + 0.14 * rng();
        dots.add(
          'fir',
          rng() < 0.5 ? 0x4ba538 : 0x91de3e,
          x,
          y + 0.35 * h,
          -a,
          0.051,
          h,
          0.042,
          rng(),
          rng() - 0.5
        );
        if (rng() < 0.19)
          dots.add('stone', rng() < 0.5 ? 0xfffaf0 : 0xffcc15, x, y + h, -a, 0.038, 0.029, 0.04);
      }
    }
    for (let j = 0; j < 4; j++) {
      dots.add(
        'box',
        rng() > 0.6 ? 0xaff6fa : 0x74e3ea,
        c + 7 + 19 * rng(),
        -1.195,
        -t - rng(),
        0.22 + 1.8 * rng(),
        0.012,
        0.042 + 0.07 * rng()
      );
    }
  }
  world.build(group);
  dots.build(group, false);
}

function signs(group, center, half, length) {
  const items = new Instances();
  const overhead = new T.Group();
  const beams = new Instances();
  overhead.name = 'beams';
  group.add(overhead);
  const panels = new Map();
  function panel(name, canvas, w, h, x, y, z, yaw = 0, roll = 0) {
    if (!panels.has(name))
      panels.set(
        name,
        new T.MeshBasicMaterial({
          map: canvas(),
          side: T.DoubleSide,
          alphaTest: 0.4,
        })
      );
    const p = new T.Mesh(new T.PlaneGeometry(w, h), panels.get(name));
    p.position.set(x, y, z);
    p.rotation.set(0, yaw, roll, 'YXZ');
    return p;
  }
  function arch(t, title) {
    const x = center(t),
      z = -t;
    const gradient = (center(t + 1) - center(t - 1)) / 2;
    const yaw = -Math.atan(gradient);
    const w = (half + 2.2) * Math.cos(yaw);
    const at = (d) => [x + Math.cos(yaw) * d, z - Math.sin(yaw) * d];
    for (const side of [-1, 1]) {
      const [xx, zz] = at(side * w);
      items.add('box', 0x202c39, xx, 1.6, zz, 0.24, 3.25, 0.38, yaw);
      items.add('box', 0xf7faf7, xx, 0.14, zz, 0.41, 1.2, 0.55, yaw);
      items.add('box', 0xff3324, xx, 0.6, zz, 0.425, 0.19, 0.57, yaw);
      for (let i = 0; i < 4; i++)
        items.add('box', 0xd8fa41, xx, 1.1 + 0.32 * i, zz, 0.27, 0.13, 0.42, yaw, side * 0.26);
    }
    beams.add('box', 0x172333, x, 3.08, z, 2 * w + 0.45, 0.85, 0.48, yaw);
    beams.add('box', 0xdfff48, x, 3.53, z, 2 * w + 0.47, 0.08, 0.5, yaw);
    const [px, pz] = [x + 0.25 * Math.sin(yaw), z + 0.25 * Math.cos(yaw)];
    overhead.add(
      panel(
        title,
        () =>
          texture(1536, 192, (ctx, width, height) => {
            ctx.fillStyle = '#182335';
            ctx.fillRect(0, 0, width, height);
            for (const start of [-12, width - 228]) {
              for (let i = 0; i < 5; i++)
                for (let j = 0; j < 4; j++) {
                  ctx.fillStyle = (i + j) % 2 ? '#25364b' : '#fbfff0';
                  ctx.fillRect(start + 48 * i, j * 48, 48, 48);
                }
            }
            ctx.fillStyle = '#fafff7';
            ctx.textAlign = 'center';
            ctx.font = 'italic 900 147px Barlow, sans-serif';
            ctx.fillText(title, width / 2, 147, 945);
          }),
        2 * w + 0.41,
        0.824,
        px,
        3.08,
        pz,
        yaw
      )
    );
  }
  arch(9, 'ALPINE PASS');
  arch(length, 'FINISH');
  function chevron(s) {
    return texture(256, 210, (ctx, w, h) => {
      ctx.fillStyle = '#1e2937';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ebff47';
      if (s === 1) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      for (const start of [12, 123]) {
        ctx.beginPath();
        ctx.moveTo(start, 16);
        ctx.lineTo(start + 60, 16);
        ctx.lineTo(start + 121, 105);
        ctx.lineTo(start + 60, 194);
        ctx.lineTo(start, 194);
        ctx.lineTo(start + 62, 105);
        ctx.fill();
      }
    });
  }
  for (let t = -15; t < length + 28; t++) {
    const x = center(t),
      next = center(t + 1);
    const curve = center(t + 4) + center(t - 4) - 2 * x;
    for (const s of [-1, 1]) {
      if (s === 1 || (t % 42 > 12 && t % 42 < 34)) {
        const d = s * (half + 2.15);
        const mid = (x + next) / 2 + d,
          len = Math.hypot(1, next - x);
        const yaw = -Math.atan(next - x);
        items.add('box', 0x6f7d84, x + d, 0.15, -t, 0.09, 0.58, 0.09, yaw);
        items.add('box', 0xe8ede4, mid, 0.32, -t - 0.5, 0.097, 0.188, len + 0.03, yaw);
        items.add('box', 0x889da6, mid, 0.205, -t - 0.5, 0.103, 0.044, len + 0.028, yaw);
        if (t % 4 === 0) items.add('box', 0xff4e18, x + d - s * 0.056, 0.33, -t, 0.03, 0.095, 0.11, yaw);
      }
      if (t > 11 && t % 3 === 0 && curve * s < -0.72 && t < length - 3) {
        const xx = x + s * (half + 2.28);
        items.add('box', 0x424950, xx, 0.4, -t, 0.066, 0.84, 0.066);
        group.add(panel('turn' + s, () => chevron(s), 0.86, 0.7, xx, 0.956, -t, -s * 0.56));
      }
      // Tall fabric course markers alongside the grid and at intervals along the route.
      if (t === (s === -1 ? 3 : 7) || [37, 41, 74, 78, 112, 116, 159, 163, 192, 196].includes(t)) {
        const xx = x + s * (half + 2.28),
          hue = [3, 7, 37, 74, 112, 159, 192].includes(t);
        const h = 2.63;
        items.add('pole', 0x383d49, xx, h * 0.46, -t, 0.025, h * 1.1, 0.025);
        group.add(
          panel(
            'flag' + hue,
            () =>
              texture(128, 512, (ctx, w, h) => {
                const bg = hue ? '#ccff39' : '#ff4433';
                ctx.fillStyle = bg;
                ctx.fillRect(0, 0, w, h);
                ctx.fillStyle = hue ? '#182436' : '#ffffff';
                for (let j = 0; j < 3; j++)
                  for (let i = 0; i < 4; i++) {
                    if ((i + j) % 2) ctx.fillRect(i * 32, j * 32, 32, 32);
                  }
                ctx.translate(95, 485);
                ctx.rotate(-Math.PI / 2);
                ctx.font = 'italic 900 88px Barlow,sans-serif';
                ctx.fillText('KARTLAB', 0, 0, 357);
              }),
            0.48,
            1.98,
            xx + s * 0.218,
            h - 0.99,
            -t,
            -s * 0.39,
            -s * 0.034
          )
        );
      }
    }
  }
  items.build(group);
  beams.build(overhead);
}

export function makeCourse(track, config) {
  const group = new T.Group();
  const center = roadFunction(track);
  road(group, center, config.halfWidth, config.length);
  landscape(group, center, config.length);
  signs(group, center, config.halfWidth, config.length);
  return group;
}

export function disposeCourse(group) {
  const materials = new Set(),
    geometries = new Set();
  group.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) materials.add(obj.material);
    if (obj.isInstancedMesh) obj.dispose();
  });
  for (const g of geometries) g.dispose();
  for (const mat of materials) {
    if (mat.map) mat.map.dispose();
    mat.dispose();
  }
}
