// The kart points along -Z. All parts, including the crash helmet, are built locally.
import * as T from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

const PI = Math.PI;
const paint = (color, shine = 25, gloss = 0x242424) =>
  new T.MeshPhongMaterial({ color, shininess: shine, specular: gloss });

function part(parent, shape, material, x, y, z) {
  const p = new T.Mesh(shape, material);
  p.position.set(x, y, z);
  p.castShadow = true;
  p.receiveShadow = true;
  parent.add(p);
  return p;
}
function block(base, mat, x, y, z, w, h, l, r = 0.025) {
  return part(base, new RoundedBoxGeometry(w, h, l, 2, r), mat, x, y, z);
}
function oval(base, mat, x, y, z, a, b, c) {
  const p = part(base, new T.SphereGeometry(1, 32, 20), mat, x, y, z);
  p.scale.set(a, b, c);
  return p;
}
function pipe(base, mat, x, y, z, radius, length, axis = 'x') {
  const p = part(base, new T.CylinderGeometry(radius, radius, length, 28), mat, x, y, z);
  if (axis === 'x') p.rotation.z = PI / 2;
  if (axis === 'z') p.rotation.x = PI / 2;
  return p;
}
function decal(base, x, y, z, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fffaed';
  ctx.beginPath();
  ctx.roundRect(0, 0, 256, 128, 30);
  ctx.fill();
  ctx.fillStyle = '#172234';
  ctx.font = 'italic 1000 130px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('07', 124, 111);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const plate = part(
    base,
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      alphaTest: 0.3,
    }),
    x,
    y,
    z
  );
  plate.castShadow = false;
  return plate;
}

export function buildKart() {
  const kart = new T.Group();
  const red = paint(0xf12719, 55, 0x555555);
  const scarlet = paint(0xc41614, 36);
  const cream = paint(0xfff9eb, 40);
  const black = paint(0x181b27);
  const rubber = paint(0x30303b, 16, 0x191919);
  // Lathe UVs wrap once around the circumference. Shoulder grooves move with the wheels.
  const rubberCanvas = document.createElement('canvas');
  rubberCanvas.width = 512;
  rubberCanvas.height = 128;
  const tireCtx = rubberCanvas.getContext('2d');
  tireCtx.fillStyle = '#ffffff';
  tireCtx.fillRect(0, 0, 512, 128);
  tireCtx.strokeStyle = '#a0a0a0';
  tireCtx.lineWidth = 2;
  for (let i = -1; i <= 16; ++i) {
    for (const s of [-1, 1]) {
      tireCtx.beginPath();
      tireCtx.moveTo(i * 32, 64 + 38 * s);
      tireCtx.lineTo(i * 32 + 9, 64 + 17 * s);
      tireCtx.stroke();
    }
  }
  tireCtx.fillStyle = '#505050';
  for (const y of [49, 79]) tireCtx.fillRect(0, y - 2, 512, 4);
  rubber.map = new T.CanvasTexture(rubberCanvas);
  rubber.map.colorSpace = T.SRGBColorSpace;
  rubber.map.wrapS = T.RepeatWrapping;
  rubber.map.anisotropy = 4;
  const tread = paint(0x10121a, 10, 0x080808);
  const steel = paint(0x8f9eae, 35, 0x555555);
  const chrome = paint(0xd7e3ed, 45, 0x777777);
  const gold = paint(0xffad18, 45);
  const light = new T.MeshBasicMaterial({ color: 0xff4820 });
  const wheels = [];

  // Chassis, floor, side pods and the driver's tub.
  block(kart, black, 0, 0.17, 0, 0.82, 0.12, 1.36);
  block(kart, red, 0, 0.254, -0.02, 0.72, 0.19, 1.31, 0.08);
  block(kart, black, 0, 0.385, 0.16, 0.56, 0.4, 0.55, 0.1);
  block(kart, red, 0, 0.3, -0.625, 1.05, 0.2, 0.265, 0.07);
  block(kart, cream, 0, 0.403, -0.626, 0.185, 0.02, 0.256, 0.008);
  for (const s of [-1, 1]) {
    block(kart, red, 0.461 * s, 0.277, 0, 0.25, 0.23, 0.448, 0.06);
    block(kart, cream, 0.463 * s, 0.398, 0, 0.076, 0.01, 0.322, 0.005);
    block(kart, black, 0.45 * s, 0.19, 0, 0.29, 0.065, 0.49);
    for (const z of [-0.455, 0.461]) {
      const rear = z > 0;
      const radius = rear ? 0.231 : 0.184;
      const w = rear ? 0.267 : 0.207;
      const wheel = new T.Group();
      const hub = new T.Group();
      kart.add(hub);
      hub.add(wheel);
      hub.position.set(s * (rear ? 0.492 : 0.475), radius, z);
      wheels.push({ wheel, hub, radius, rear });
      // Lathed tread profile with rounded shoulders and two recessed grooves.
      const profile = [
        [0, -0.5],
        [0.8, -0.5],
        [0.95, -0.474],
        [1, -0.39],
        [1, -0.23],
        [0.975, -0.206],
        [1, -0.178],
        [1, 0.178],
        [0.975, 0.206],
        [1, 0.23],
        [1, 0.39],
        [0.95, 0.474],
        [0.8, 0.5],
        [0, 0.5],
      ];
      const tire = new T.LatheGeometry(
        profile.map(([r, t]) => new T.Vector2(radius * r, w * t)),
        36
      );
      part(wheel, tire, rubber, 0, 0, 0).rotation.z = PI / 2;
      pipe(wheel, tread, s * w * 0.498, 0, 0, radius * 0.8, 0.01);
      pipe(wheel, steel, s * w * 0.52, 0, 0, radius * 0.59, 0.012);
      pipe(wheel, black, s * w * 0.55, 0, 0, radius * 0.46, 0.008);
      pipe(wheel, gold, s * w * 0.59, 0, 0, radius * 0.26, 0.024);
      for (let i = 0; i < 5; i++) {
        const a = (2 * PI * i) / 5;
        pipe(
          wheel,
          chrome,
          s * w * 0.575,
          Math.sin(a) * radius * 0.38,
          Math.cos(a) * radius * 0.38,
          0.009,
          0.01
        );
      }
    }
  }

  // Rear bodywork, light bar, bumper and twin tailpipes.
  block(kart, scarlet, 0, 0.333, 0.479, 0.687, 0.315, 0.4, 0.069);
  block(kart, red, 0, 0.462, 0.49, 0.679, 0.123, 0.355, 0.048);
  block(kart, black, 0, 0.175, 0.69, 0.72, 0.107, 0.117, 0.036);
  block(kart, steel, 0, 0.124, 0.707, 0.71, 0.028, 0.1, 0.01);
  block(kart, black, 0, 0.366, 0.673, 0.642, 0.156, 0.065);
  block(kart, red, 0, 0.366, 0.704, 0.328, 0.182, 0.04);
  decal(kart, 0, 0.366, 0.726, 0.272, 0.137);
  for (const s of [-1, 1]) {
    block(kart, light, s * 0.237, 0.38, 0.709, 0.11, 0.061, 0.014, 0.006);
    block(kart, cream, s * 0.237, 0.393, 0.718, 0.089, 0.014, 0.004, 0.002);
    pipe(kart, black, s * 0.251, 0.244, 0.677, 0.072, 0.185, 'z');
    pipe(kart, chrome, s * 0.251, 0.244, 0.768, 0.066, 0.033, 'z');
    pipe(kart, tread, s * 0.251, 0.244, 0.787, 0.049, 0.015, 'z');
    block(kart, black, s * 0.247, 0.539, 0.443, 0.045, 0.132, 0.124);
  }
  block(kart, red, 0, 0.596, 0.483, 0.868, 0.058, 0.186).rotation.x = -0.09;
  block(kart, cream, 0, 0.598, 0.576, 0.826, 0.016, 0.008, 0.003);
  for (const s of [-1, 1]) {
    block(kart, red, s * 0.429, 0.595, 0.49, 0.033, 0.108, 0.23, 0.014);
  }

  // Steering column, gloves, jacket, helmet with a wrapping two-tone stripe.
  const torso = new T.Group();
  kart.add(torso);
  torso.position.set(0, 0.395, 0.035);
  oval(torso, scarlet, 0, 0.111, -0.03, 0.214, 0.255, 0.172);
  pipe(torso, cream, 0, 0.313, -0.03, 0.165, 0.061, 'y');
  part(torso, new T.TorusGeometry(0.161, 0.022, 10, 28), black, 0, 0.13, -0.317).rotation.x = -0.58;
  for (const s of [-1, 1]) {
    oval(torso, red, 0.207 * s, 0.152, -0.105, 0.091, 0.099, 0.19).rotation.x = 0.19;
    oval(torso, cream, 0.205 * s, 0.152, -0.2, 0.085, 0.081, 0.049);
    oval(torso, black, 0.161 * s, 0.158, -0.293, 0.077, 0.085, 0.074);
  }
  const head = new T.Group();
  torso.add(head);
  head.position.set(0, 0.51, -0.036);
  oval(head, red, 0, 0, 0, 0.28, 0.266, 0.281);
  // Rotate a section of a sphere so the racing stripes run front to back.
  function stripe(width, color, scale) {
    const geo = new T.SphereGeometry(1, 56, 10, 0, 2 * PI, PI / 2 - width, 2 * width);
    const band = part(head, geo, color, 0, 0, 0);
    band.rotation.z = PI / 2;
    band.scale.set(0.267 * scale, 0.281 * scale, 0.282 * scale);
  }
  stripe(0.23, cream, 1);
  stripe(0.075, red, 1.006);
  oval(head, black, 0, -0.034, -0.025, 0.29, 0.119, 0.276);
  oval(head, paint(0x214566, 40, 0x888888), 0, -0.032, -0.062, 0.291, 0.095, 0.256);
  oval(head, black, 0, -0.171, 0.002, 0.222, 0.066, 0.224);
  for (const s of [-1, 1]) {
    pipe(head, black, 0.272 * s, -0.037, 0.016, 0.072, 0.037);
    pipe(head, steel, 0.292 * s, -0.037, 0.016, 0.043, 0.009);
    pipe(head, black, 0.299 * s, -0.037, 0.016, 0.018, 0.01);
    for (const y of [0.067, 0.09]) {
      const vent = oval(head, black, 0.148 * s, y, 0.234 - (y - 0.067) * 0.34, 0.035, 0.007, 0.009);
      vent.rotation.y = s * 0.56;
    }
  }
  const shadow = document.createElement('canvas');
  shadow.width = shadow.height = 128;
  const ctx = shadow.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, '#08091cec');
  gradient.addColorStop(0.55, '#080a1f8f');
  gradient.addColorStop(1, '#0c0b1800');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const contact = part(
    kart,
    new T.PlaneGeometry(1.88, 2.04),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(shadow), transparent: true, depthWrite: false }),
    0,
    0.026,
    0.01
  );
  contact.rotation.x = -PI / 2;
  contact.castShadow = false;

  function animate(tick, velocity, steering) {
    kart.rotation.y = -Math.atan(velocity);
    head.rotation.y = -steering * 0.42;
    torso.rotation.z = -0.13 * steering;
    torso.position.y = 0.395 + 0.004 * Math.sin(tick * 4.2);
    for (const { wheel, hub, radius, rear } of wheels) {
      wheel.rotation.x = -tick / radius;
      if (!rear) hub.rotation.y = -steering * 0.39;
    }
  }
  return { kart, animate };
}
