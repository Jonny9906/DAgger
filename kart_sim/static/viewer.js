import { makeRenderer } from './renderer.js';
import { drawTrace } from './trace.js';

const $ = (id) => document.getElementById(id);
const format = (value) => (value == null ? '—' : (value >= 0 ? '+' : '−') + Math.abs(value).toFixed(3));
const tickRate = 10;
const keys = new Set();
let renderer,
  config,
  track,
  replay,
  driver,
  frames = [];
let generation = 0,
  pending = null,
  failed = false,
  busy = false,
  settle = false;
let cursor = 0,
  playing = false,
  lastTime = 0,
  elapsed = 0,
  dirty = true;
let noticeTimer;

async function request(url, data) {
  let response;
  try {
    response = await fetch(
      url,
      data === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          }
    );
  } catch {
    throw new Error('Connection lost. Check the local Python server and reload.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result;
}
function notice(text, persistent = false) {
  clearTimeout(noticeTimer);
  $('message').textContent = text;
  $('message').hidden = !text;
  if (text && !persistent)
    noticeTimer = setTimeout(() => {
      $('message').hidden = true;
    }, 4200);
}
function problem(error) {
  failed = true;
  playing = false;
  busy = false;
  notice(error.message || 'Unable to connect to the simulator.', true);
  if (frames.length) update();
  else status('Error');
}
function status(label) {
  $('status').textContent = label;
  $('status').dataset.status = label;
}

function drawMap() {
  const canvas = $('map');
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(3, window.devicePixelRatio * 1.5);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const scale = (w - 24) / 15;
  const at = (t) => [
    w * 0.5 + scale * track.centers[t - track.first],
    h - 13 - ((h - 39) * t) / config.length,
  ];
  const line = (until, color, size) => {
    ctx.beginPath();
    for (let i = 0; i <= until; i++) ctx.lineTo(...at(i));
    ctx.strokeStyle = color;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = size;
    ctx.stroke();
  };
  const stroke = Math.max(5, w * 0.071);
  line(config.length, '#152134ba', stroke + 4);
  line(config.length, '#fffefaed', stroke);
  if (cursor) line(cursor, '#d1ff46', stroke);
  const [x, y] = at(config.length);
  ctx.fillStyle = '#151b23';
  ctx.fillRect(x - 1, y - 20, 2, 18);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#141a21' : '#ffffff';
      ctx.fillRect(x + i * 4, y - 20 + j * 4, 4, 4);
    }
  const current = at(cursor);
  ctx.translate(...current);
  ctx.fillStyle = '#d1ff46';
  ctx.strokeStyle = '#142128';
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(8.5, 8);
  ctx.lineTo(0, 5);
  ctx.lineTo(-8.5, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function update() {
  const state = frames[cursor];
  if (!state) return;
  const last = frames.length - 1;
  const reviewing = cursor < last - Number(playing);
  const done = state.outcome;
  const endLabel = { off_road: 'Off road', finished: 'Finished', replay_end: 'Replay ended' };
  if (failed) status('Error');
  else if (busy) status('Loading');
  else if (done) status(endLabel[done]);
  else if (playing) status(reviewing || driver === 'replay' ? 'Replay' : 'Running');
  else status(cursor ? 'Paused' : 'Ready');
  $('ticks').textContent = String(cursor).padStart(3, '0');
  $('offset').textContent = format(state.offset);
  $('speed').textContent = format(state.lateral_speed);
  $('ahead').textContent = format(state.road_ahead);
  $('action').textContent = format(state.steering);
  $('expert').textContent = format(state.expert);
  $('compare').hidden = driver === 'expert';
  $('history').hidden = last === 0;
  $('expertMark').hidden = driver === 'expert' || !cursor;
  $('expertMark').style.left = 50 + 50 * state.expert + '%';
  $('needle').style.left = 50 + 50 * state.steering + '%';
  $('bar').style.left = 50 + 50 * Math.min(0, state.steering) + '%';
  $('bar').style.width = 50 * Math.abs(state.steering) + '%';
  $('offset').style.color = state.outcome === 'off_road' ? '#ff917d' : '';
  $('result').hidden = !done;
  if (done) {
    $('resultTitle').textContent = done === 'finished' ? 'Course complete' : endLabel[done];
    $('resultTitle').style.color = done === 'off_road' ? '#ff856b' : '';
    const error = frames.slice(1).reduce((sum, f) => sum + Math.abs(f.steering - f.expert), 0) / cursor;
    const peak = Math.max(...frames.map((f) => Math.abs(f.offset)));
    const detail =
      driver === 'expert' ? 'Peak offset ' + peak.toFixed(3) : 'Steering MAE ' + error.toFixed(3);
    $('stats').textContent = cursor + ' / ' + config.length + ' ticks  ·  ' + detail;
  }
  $('manual').hidden = driver !== 'manual' || !!done;
  $('previous').disabled = !cursor || busy;
  $('next').disabled = !!done || busy || failed;
  $('play').disabled = busy || failed;
  const name = playing ? 'Pause' : done ? 'Replay' : 'Play';
  $('play').setAttribute('aria-label', name);
  $('play').title = name + ' (Space)';
  $('play')
    .querySelector('use')
    .setAttribute('href', playing ? '#pauseIcon' : done ? '#resetIcon' : '#playIcon');
  $('save').disabled = !last || busy;
  const percent = (cursor / config.length) * 100;
  $('percent').textContent = Math.floor(percent + 0.00001) + '%';
  $('scrub').value = cursor;
  $('scrub').setAttribute('aria-valuetext', 'Tick ' + cursor + ' of ' + config.length);
  $('scrub').style.setProperty('--played', percent + '%');
  $('scrub').style.setProperty('--loaded', (last / config.length) * 100 + '%');
  drawMap();
  drawTrace(frames, cursor, seek);
  dirty = true;
}

function clearKeys() {
  keys.clear();
  $('left').classList.remove('pressed');
  $('right').classList.remove('pressed');
}
function direction(side, down) {
  if (down) keys.add(side);
  else keys.delete(side);
  $(side).classList.toggle('pressed', down);
}

async function reset() {
  const chosen = $('driver').value;
  const data = { driver: chosen, seed: $('seed').value.trim() };
  if (chosen === 'replay') {
    data.seed = replay.seed;
    data.actions = replay.actions;
  } else if (!/^-?[0-9]+$/.test(data.seed)) {
    // Keep the active rollout, including any in-flight step, untouched.
    $('seed').value = track?.seed ?? config.seed;
    $('driver').value = driver || chosen;
    notice('Enter an integer seed.');
    return;
  }
  const token = ++generation;
  clearKeys();
  playing = false;
  busy = true;
  pending = null;
  elapsed = 0;
  failed = false;
  settle = false;
  notice('');
  if (frames.length) update();
  try {
    const newTrack = await request('/start', data);
    if (token !== generation) return;
    renderer.load(newTrack, config);
    driver = chosen;
    track = newTrack;
    frames = [track.state];
    cursor = 0;
    $('seed').value = track.seed;
    $('seed').disabled = $('shuffle').disabled = driver === 'replay';
    busy = false;
    update();
  } catch (e) {
    if (token !== generation) return;
    if (track) {
      $('seed').value = track.seed;
      $('driver').value = driver;
      busy = false;
      notice(e.message);
      update();
    } else problem(e);
  }
}

// Exactly one request may be in flight. Previously recorded states never query a policy.
function advance() {
  if (pending) return pending;
  const token = generation;
  const tick = frames.length - 1;
  const steering = Number(keys.has('right')) - Number(keys.has('left'));
  pending = request('/step', { episode: track.episode, tick, steering })
    .then((state) => {
      if (token !== generation) return;
      frames.push(state);
      // A paused live request can finish after the button was pressed.
      if (settle) {
        cursor = state.tick;
        settle = false;
      }
      if (!playing) update();
    })
    .catch((e) => {
      if (token === generation) problem(e);
    })
    .finally(() => {
      if (token === generation) pending = null;
    });
  return pending;
}
function seek(index) {
  if (!frames.length || busy) return;
  playing = false;
  elapsed = 0;
  settle = false;
  cursor = Math.max(0, Math.min(index, frames.length - 1));
  update();
}
function toggle() {
  if (!frames.length || busy || failed) return;
  if (playing) {
    // A live step has already been issued. Finish that step before resting.
    const live = cursor >= frames.length - 2;
    seek(live ? frames.length - 1 : cursor + Number(elapsed >= 0.5));
    settle = live && !!pending;
    return;
  }
  if (frames[cursor].outcome) cursor = 0;
  playing = true;
  settle = false;
  elapsed = 0;
  lastTime = performance.now();
  if (cursor === frames.length - 1) advance();
  update();
}
async function nextTick() {
  if (!frames.length || frames[cursor].outcome || busy || failed) return;
  const token = generation,
    index = cursor + 1;
  seek(cursor);
  if (index >= frames.length) await advance();
  if (token === generation && !playing && !failed) seek(index);
}
function animate(time) {
  if (playing) {
    const delta = Math.min(0.15, Math.max(0, (time - lastTime) / 1000));
    lastTime = time;
    elapsed = Math.min(1.5, elapsed + delta * tickRate * Number($('rate').value));
    if (elapsed >= 1 && cursor < frames.length - 1) {
      cursor++;
      elapsed -= 1;
      if (frames[cursor].outcome) {
        playing = false;
        elapsed = 0;
      }
      update();
    }
    if (playing && cursor === frames.length - 1) advance();
    dirty = true;
  }
  if (dirty && frames.length) {
    const frame = frames[cursor],
      next = frames[cursor + 1] || frame;
    renderer.render(frame, next, playing ? Math.min(1, elapsed) : 0, $('camera').value);
    dirty = false;
  }
  requestAnimationFrame(animate);
}
function save() {
  if (frames.length < 2 || busy) return;
  const data = {
    seed: track.seed,
    driver,
    actions: frames.slice(1).map((f) => f.steering),
    states: frames,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kart-' + driver + '-' + track.seed + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function openFile() {
  const file = $('file').files[0];
  if (!file) return;
  $('file').value = '';
  try {
    if (file.size > 256000) throw Error('Run files must be smaller than 256 KB.');
    const data = JSON.parse(await file.text());
    if (
      !data ||
      !['number', 'string'].includes(typeof data.seed) ||
      !/^-?\d+$/.test(String(data.seed)) ||
      String(data.seed).length > 64 ||
      (typeof data.seed === 'number' && !Number.isSafeInteger(data.seed)) ||
      !Array.isArray(data.actions) ||
      !data.actions.length ||
      data.actions.length > config.length ||
      !data.actions.every((a) => Number.isFinite(a) && Math.abs(a) <= 1)
    ) {
      throw Error('Choose a run with a seed and 1–200 numeric steering actions in [−1, 1].');
    }
    replay = data;
    if (!$('driver').querySelector('[value=replay]')) $('driver').add(new Option('Replay', 'replay'));
    $('driver').value = 'replay';
    await reset();
  } catch (e) {
    notice('Could not open run. ' + e.message);
  }
}
function changeCamera() {
  if (!renderer.threeD) {
    notice('WebGL 2 is unavailable. Using top view.');
    return;
  }
  $('camera').selectedIndex = ($('camera').selectedIndex + 1) % $('camera').length;
  dirty = true;
}
function toggleHud() {
  const hidden = $('hud').classList.toggle('collapsed');
  $('hideHud').setAttribute('aria-expanded', String(!hidden));
  if (!hidden && frames.length) drawTrace(frames, cursor, seek);
}
async function fullScreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    notice('Full screen is unavailable in this browser.');
  }
}
function showHelp() {
  if (playing) toggle();
  clearKeys();
  $('guide').showModal();
}

function controls() {
  $('play').onclick = toggle;
  $('restart').onclick = reset;
  $('next').onclick = nextTick;
  $('previous').onclick = () => seek(cursor - 1);
  for (const select of document.querySelectorAll('select')) {
    select.addEventListener('change', () => select.blur());
  }
  $('driver').onchange = reset;
  $('seed').onchange = reset;
  $('seed').onkeydown = (e) => {
    if (e.key === 'Enter') $('seed').blur();
  };
  $('shuffle').onclick = () => {
    $('seed').value = Math.floor(Math.random() * 10000);
    reset();
  };
  $('scrub').oninput = (e) => seek(Number(e.target.value));
  $('camera').onchange = () => (dirty = true);
  $('hideHud').onclick = toggleHud;
  $('help').onclick = showHelp;
  $('full').onclick = fullScreen;
  $('save').onclick = () => {
    if (playing) toggle();
    if (pending) pending.then(save);
    else save();
  };
  $('load').onclick = () => {
    if (playing) toggle();
    $('file').click();
  };
  $('file').onchange = openFile;
  for (const side of ['left', 'right']) {
    $(side).onpointerdown = (e) => {
      $(side).setPointerCapture(e.pointerId);
      direction(side, true);
    };
    $(side).onlostpointercapture = () => direction(side, false);
  }
  document.addEventListener('keydown', (e) => {
    if ($('guide').open || e.target === $('seed') || e.altKey || e.metaKey || e.ctrlKey) return;
    if (
      e.target.tagName === 'SELECT' &&
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(e.key)
    )
      return;
    const key = e.key.toLowerCase();
    if ((key === 'a' || key === 'd') && driver === 'manual') {
      direction(key === 'a' ? 'left' : 'right', true);
      return;
    }
    const commands = {
      ' ': toggle,
      arrowright: nextTick,
      arrowleft: () => seek(cursor - 1),
      r: reset,
      c: changeCamera,
      t: toggleHud,
      f: fullScreen,
      '?': showHelp,
    };
    if (Object.hasOwn(commands, key)) {
      e.preventDefault();
      if (!e.repeat || key.startsWith('arrow')) commands[key]();
    }
  });
  document.addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    if (key === 'a' || key === 'd') direction(key === 'a' ? 'left' : 'right', false);
  });
  window.addEventListener('blur', clearKeys);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) toggle();
  });
  new ResizeObserver(() => {
    dirty = true;
    if (track) {
      drawMap();
      drawTrace(frames, cursor, seek);
    }
  }).observe($('stage'));
}

async function init() {
  [config] = await Promise.all([request('/config'), document.fonts.load('italic 900 32px Barlow')]);
  renderer = makeRenderer($('stage'));
  if (!renderer.threeD) {
    $('camera').value = 'top';
    $('camera').disabled = true;
  }
  $('seed').value = config.seed;
  $('total').textContent = config.length;
  $('scrub').max = config.length;
  if (config.model) {
    $('driver').add(new Option('Model', 'model'), 0);
    $('driver').value = 'model';
  }
  if (window.innerWidth < 600 || window.innerHeight < 450) toggleHud();
  controls();
  await reset();
  requestAnimationFrame(animate);
  if (!renderer.threeD) notice('WebGL 2 is unavailable. Using top view.');
}
init().catch(problem);
