// Low-poly alpine skyline. Seeded decoration keeps a replay visually repeatable.
import * as T from './vendor/three.module.min.js';

export function randomSource(seed) {
  let n = seed | 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

export function surface(vertices, colors, material, uv) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  if (colors) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  if (uv) geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return new T.Mesh(geo, material);
}

// Group thousands of repeated shapes into just a few GPU draw calls.
export class Instances {
  constructor() {
    this.bins = new Map();
    this.base = new T.Object3D();
  }
  add(shape, color, x, y, z, sx, sy, sz, yaw = 0, roll = 0, pitch = 0) {
    if (!this.bins.has(shape)) this.bins.set(shape, []);
    const p = this.base;
    p.position.set(x, y, z);
    p.rotation.set(pitch, yaw, roll, 'YXZ');
    p.scale.set(sx, sy, sz);
    p.updateMatrix();
    this.bins.get(shape).push([p.matrix.clone(), new T.Color(color)]);
  }
  build(group, shadow = true, material = new T.MeshLambertMaterial()) {
    const shapes = {
      box: () => new T.BoxGeometry(),
      fir: () => new T.ConeGeometry(1, 1, 8),
      stone: () => new T.DodecahedronGeometry(1, 0),
      cloud: () => new T.SphereGeometry(1, 12, 9),
      cone: () => new T.CylinderGeometry(0.35, 1, 1, 8),
      pole: () => new T.CylinderGeometry(1, 1, 1, 9),
    };
    for (const [key, entries] of this.bins) {
      const g = new T.InstancedMesh(shapes[key](), material, entries.length);
      entries.forEach(([matrix, color], i) => {
        g.setMatrixAt(i, matrix);
        g.setColorAt(i, color);
      });
      g.castShadow = g.receiveShadow = shadow;
      group.add(g);
    }
  }
}

// An uneven snow line and radial ridges make every mountain silhouette different.
function peaks(group, rng, far) {
  const vertices = [],
    colors = [];
  function tri(a, b, c, color) {
    vertices.push(...a, ...b, ...c);
    const col = new T.Color(color).toArray();
    colors.push(...col, ...col, ...col);
  }
  for (let m = -6; m <= 6; m++) {
    const x = (m + (far ? 0.3 : -0.3) + 0.3 * rng()) * (far ? 36 : 32);
    const z = far ? -134 : -96;
    const h = far ? 24 + rng() * 26 : 13 + rng() * 20;
    const w = 27 + rng() * 18;
    const summit = [x + (rng() - 0.5) * 13, h, z];
    const palette = far ? [0x8fb8d6, 0xa5cce4, 0x769eca, 0xb4d6ed] : [0x6391b3, 0x7ea4c1, 0x557fa6, 0x91b4c7];
    const snow = [0xeaf9ff, 0xffffff, 0xbad8f1, 0xd0e8f5];
    const rings = [[], [], []];
    for (let j = 0; j < 16; ++j) {
      const a = (j * Math.PI) / 8;
      const radius = w * (0.68 + 0.44 * rng());
      const base = [x + radius * Math.cos(a), -15, z + radius * Math.sin(a)];
      const edge = (far ? 0.22 : 0.13) + rng() * 0.23;
      const at = (f, spread) => [
        T.MathUtils.lerp(summit[0], base[0], f) + (rng() - 0.5) * spread,
        T.MathUtils.lerp(h, -15, f),
        T.MathUtils.lerp(z, base[2], f) + (rng() - 0.5) * spread,
      ];
      rings[0].push(at(edge, 3));
      rings[1].push(at(0.5 + rng() * 0.16, 6));
      rings[2].push(base);
    }
    for (let j = 0; j < 16; j++) {
      const k = (j + 1) % 16;
      const shade = (j % 2 ? 0 : 1) + (Math.cos((j * Math.PI) / 8) > 0 ? 2 : 0);
      tri(summit, rings[0][j], rings[0][k], snow[shade]);
      for (let i = 0; i < 2; i++) {
        const one = rings[i],
          two = rings[i + 1];
        tri(one[j], two[j], one[k], palette[shade]);
        tri(two[j], two[k], one[k], palette[(shade + (rng() > 0.6 ? 1 : 0)) % 4]);
      }
    }
  }
  group.add(
    surface(
      vertices,
      colors,
      new T.MeshBasicMaterial({
        side: T.DoubleSide,
        vertexColors: true,
        fog: false,
      })
    )
  );
}

function balloon(group, x, y, z, scale, primary, secondary) {
  const g = new T.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  group.add(g);
  const vertices = [],
    colors = [];
  const shape = [
    [0.23, -1.17],
    [0.4, -0.89],
    [0.74, -0.45],
    [0.94, -0.07],
    [1, 0.34],
    [0.955, 0.59],
    [0.78, 0.89],
    [0.47, 1.08],
    [0.1, 1.15],
    [0, 1.15],
  ];
  const point = (row, i) => {
    const [r, h] = shape[row],
      a = (Math.PI * i) / 16;
    const radius = r * (i % 2 ? 1 : 0.969);
    return [radius * Math.cos(a), h, radius * Math.sin(a)];
  };
  for (let i = 0; i < 32; i++) {
    for (let row = 0; row < shape.length - 1; row++) {
      const a = point(row, i),
        b = point(row, i + 1),
        c = point(row + 1, i + 1),
        d = point(row + 1, i);
      vertices.push(...a, ...d, ...c, ...a, ...c, ...b);
      const shade = row === 0 ? 0x39374b : Math.floor(i / 2) % 2 === 0 ? primary : secondary;
      const col = new T.Color(shade).toArray();
      for (let n = 0; n < 6; n++) colors.push(...col);
    }
  }
  g.add(surface(vertices, colors, new T.MeshLambertMaterial({ vertexColors: true, fog: false })));
  const parts = new Instances();
  for (const s of [-1, 1]) parts.add('box', 0x3b4055, s * 0.145, -1.385, 0, 0.028, 0.45, 0.028, 0, -s * 0.15);
  parts.add('box', 0xa55425, 0, -1.66, 0, 0.38, 0.29, 0.34);
  parts.add('box', 0xffbf4b, 0, -1.535, 0, 0.42, 0.064, 0.38);
  parts.build(g, false, new T.MeshLambertMaterial({ fog: false }));
}

export function sky() {
  const group = new T.Group();
  const dome = new T.Mesh(
    new T.SphereGeometry(330, 40, 26),
    new T.ShaderMaterial({
      depthWrite: false,
      side: T.BackSide,
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        float t=smoothstep(-.08,.45,d.y);
        vec3 c=mix(vec3(.87,.976,1.),vec3(.17,.65,.987),pow(t,.57));
        c=mix(c,vec3(.045,.35,.85),smoothstep(.35,1.,d.y));
        float sun=max(0., dot(d,normalize(vec3(-.53,.41,-1.))));
        c+=vec3(.40,.34,.17)*pow(sun,45.);
        gl_FragColor=vec4(c,1.);
      }`,
    })
  );
  dome.renderOrder = -5;
  group.add(dome);
  const rng = randomSource(584);
  peaks(group, rng, true);
  peaks(group, rng, false);
  const clouds = new Instances();
  for (let i = -7; i <= 7; i++) {
    const x = i * 28 + 18 * rng(),
      y = 17 + 30 * rng(),
      z = -102 - 27 * rng();
    for (let j = -3; j < 4; j++) {
      const r = 3 + rng() * 6;
      clouds.add(
        'cloud',
        0xffffff,
        x + j * 4,
        y + 2 * rng(),
        z + 3 * rng(),
        r * 1.35,
        r * (1 - Math.abs(j) * 0.17),
        r
      );
    }
    clouds.add('cloud', 0xfffdfa, x, y - 2, z, 22, 2, 8);
  }
  clouds.build(group, false, new T.MeshLambertMaterial({ fog: false, emissive: 0x999da6 }));
  balloon(group, 19, 15.8, -72, 3.32, 0xff492f, 0xfff3d4);
  balloon(group, -41, 18.0, -76, 2.38, 0xffaa13, 0xfff8dd);
  balloon(group, 32, 10.9, -71, 1.86, 0x08b5bd, 0xfff5cd);
  return group;
}
