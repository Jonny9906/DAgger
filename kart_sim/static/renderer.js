import * as T from './vendor/three.module.min.js';
import { buildKart } from './kart.js';
import { sky } from './scenery.js';
import { overhead } from './overhead.js';
import { makeCourse, disposeCourse, roadFunction } from './course.js';

const { lerp, clamp } = T.MathUtils;

// All camera modes use these same interpolated display coordinates. Only Python steps.
function pose(center, frame, next, fraction) {
  const tick = frame.tick + (next.tick - frame.tick) * fraction;
  const x = center(tick) + lerp(frame.offset, next.offset, fraction);
  const speed = lerp(frame.lateral_speed, next.lateral_speed, fraction);
  const steering = lerp(frame.steering || 0, next.steering || 0, fraction);
  return { tick, x, speed, steering };
}

export function makeRenderer(stage) {
  const canvas = document.createElement('canvas');
  stage.prepend(canvas);
  const context = canvas.getContext('webgl2', { alpha: false, antialias: true });
  if (!context) return overhead(canvas, pose);
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  scene.background = new T.Color(0xbbeafd);
  scene.fog = new T.Fog(0xc3e5f6, 15, 78);
  const camera = new T.PerspectiveCamera(56, 1, 0.055, 440);
  const sun = new T.DirectionalLight(0xfff1d6, 2.2);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 17, bottom: -14, near: 0.1, far: 62 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.014;
  const ambient = new T.HemisphereLight(0xfffcfa, 0xa6b0d0, 1.93);
  const skyline = sky();
  const { kart, animate } = buildKart();
  scene.add(ambient, sun, sun.target, kart, skyline);
  let trackGroup, center, seed;
  let width = 0,
    height = 0;
  function load(track, config) {
    if (seed === track.seed) return;
    if (trackGroup) {
      scene.remove(trackGroup);
      disposeCourse(trackGroup);
    }
    center = roadFunction(track);
    seed = track.seed;
    trackGroup = makeCourse(track, config);
    scene.add(trackGroup);
  }
  function render(frame, next, fraction, mode) {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    if (width !== w || height !== h) {
      renderer.setSize(w, h, false);
      width = w;
      height = h;
    }
    const aspect = w / h,
      { x, tick, speed, steering } = pose(center, frame, next, fraction);
    kart.position.set(x, 0.01, -tick);
    animate(tick, speed, steering);
    const heading = Math.atan((center(tick + 5) - center(tick - 3)) / 8);
    const angle = 0.82 * heading + 0.18 * Math.atan(clamp(speed, -0.86, 0.86));
    const wide = clamp(1.35 / aspect, 1, 1.55);
    const distance = mode === 'wide' ? 5.45 : 3.4;
    // The roof of the gantry would hide the kart when viewed from above.
    trackGroup.getObjectByName('beams').visible = mode !== 'top';
    if (mode === 'top') {
      camera.position.set(0.6 * x + 0.4 * center(tick + 4), 13, -tick - 4);
      camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
      camera.fov = 65;
    } else {
      camera.position.set(
        x - Math.sin(angle) * distance,
        mode === 'wide' ? 2.46 : 1.58,
        -tick + Math.cos(angle) * distance
      );
      camera.rotation.set(mode === 'wide' ? -0.274 : -0.167, -angle, 0, 'YXZ');
      camera.fov = 56 + (wide - 1) * 32;
    }
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    skyline.position.set(camera.position.x * 0.75, 0, camera.position.z * 0.945);
    // Snap the shadow volume to texels as the chase camera travels.
    const tx = Math.round(x * 64) / 64,
      tz = -Math.round(tick * 64) / 64 - 6;
    sun.position.set(tx - 13, 23, tz - 10);
    sun.target.position.set(tx, 0, tz);
    renderer.render(scene, camera);
  }
  return { load, render, threeD: true };
}
