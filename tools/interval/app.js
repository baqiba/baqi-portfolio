'use strict';
const $ = id => document.getElementById(id);
const film = $('film'), camera = $('camera');
const uid = () => crypto.randomUUID();
const makeNode = type => ({ id: uid(), type, name: type === 'video' ? 'Video' : 'Live Camera', duration: 30, ...(type === 'video' ? { start: 0, sourceDuration: 0 } : {}) });
let clips = [makeNode('video'), makeNode('live')];
let selected = clips[0].id, running = false, busy = false, position = 0, anchor = 0, current = -1;
let stream = null, cameraPromise = null, revision = 0, replaceId = null, insertAt = 0, pixelsPerSecond = 10, resizing = false;
const total = () => clips.reduce((n, c) => n + c.duration, 0);
const fmt = n => { n = Math.max(0, Math.floor(n)); return `${Math.floor(n / 60).toString().padStart(2, '0')}:${(n % 60).toString().padStart(2, '0')}`; };
const precise = n => `${Number(n.toFixed(1))}s`;
const round = n => Math.round(n * 10) / 10;
function say(text) { $('message').textContent = text; }
function locate(t) { let start = 0; for (let i = 0; i < clips.length; i++) { if (t < start + clips[i].duration) return { i, offset: t - start }; start += clips[i].duration; } return { i: -1, offset: 0 }; }
function clampDuration(c, value) { const max = c.type === 'video' && c.sourceDuration ? c.sourceDuration - c.start : 86400; return Math.max(.1, Math.min(value, max)); }
function nodeStart(i) { return clips.slice(0, i).reduce((s, c) => s + c.duration, 0); }
function release() { if (stream) stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); stream = null; camera.srcObject = null; }
function clock() {
  $('clock').textContent = `${fmt(position)} / ${fmt(total())}`;
  $('position-label').textContent = fmt(position);
  $('seek').max = total(); $('seek').value = position;
  $('playhead').style.left = `${24 + position * pixelsPerSecond}px`;
}
function highlights() {
  document.querySelectorAll('.node').forEach(el => { el.classList.toggle('selected', el.dataset.id === selected); el.classList.toggle('active', el.dataset.id === clips[current]?.id); });
}
function pause() { if (running && !busy) position = Math.min(total(), (performance.now() - anchor) / 1000); running = false; revision++; film.pause(); camera.pause(); $('play').textContent = position ? 'Resume' : 'Play sequence'; clock(); }
function resetPlayback() { pause(); position = 0; current = -1; release(); film.hidden = true; camera.hidden = true; $('placeholder').hidden = false; $('preview-label').textContent = 'Ready to play'; $('play').textContent = 'Play sequence'; clock(); highlights(); }
function edit(fn) { resetPlayback(); $('insert-menu').hidden = true; fn(); render(); }
function chooseVideo(id) { replaceId = id; $('files').click(); }
function selectNode(id) { selected = id; highlights(); renderInspector(); }
function insertNode(type) { edit(() => { const c = makeNode(type); clips.splice(insertAt, 0, c); selected = c.id; }); say('Node inserted. Drag its right edge to set the duration.'); }
function openInsert(index, button) {
  insertAt = index; const menu = $('insert-menu'); menu.hidden = false;
  const rect = button.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(innerWidth - 218, rect.left - 80))}px`;
  menu.style.top = `${Math.max(8, Math.min(innerHeight - 228, rect.bottom + 8))}px`;
  $('insert-video').focus();
}
function renderTimeline(fixedScale) {
  const viewport = $('timeline-viewport');
  pixelsPerSecond = fixedScale || Math.max(2, (viewport.clientWidth - 64) / Math.max(60, total())) * Number($('zoom').value);
  $('timeline-canvas').style.width = `${Math.max(viewport.clientWidth, total() * pixelsPerSecond + 72)}px`;
  $('track').replaceChildren(); $('ruler').replaceChildren();
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600, 7200].find(n => n * pixelsPerSecond >= 75) || 14400;
  for (let t = 0; t <= total(); t += step) { const tick = document.createElement('span'); tick.className = 'tick'; tick.style.left = `${24 + t * pixelsPerSecond}px`; tick.textContent = fmt(t); $('ruler').append(tick); }
  let start = 0;
  function plus(index, t) { const b = document.createElement('button'); b.className = 'insert'; b.textContent = '+'; b.style.left = `${24 + t * pixelsPerSecond}px`; b.setAttribute('aria-label', index === clips.length ? 'Insert node at end' : `Insert node before node ${index + 1}`); b.onclick = () => openInsert(index, b); $('track').append(b); }
  plus(0, 0);
  clips.forEach((c, i) => {
    const node = document.createElement('div'); node.className = `node ${c.type}`; node.dataset.id = c.id;
    node.style.left = `${24 + start * pixelsPerSecond}px`; node.style.width = `${Math.max(2, c.duration * pixelsPerSecond - 2)}px`;
    const body = document.createElement('button'); body.className = 'node-body'; body.setAttribute('aria-label', `Select ${c.name}, ${precise(c.duration)}`); body.title = `${c.name} · ${fmt(start)}–${fmt(start + c.duration)} · ${precise(c.duration)}`;
    const name = document.createElement('strong'); name.textContent = c.type === 'video' ? 'VIDEO' : 'LIVE CAMERA';
    const sub = document.createElement('span'); sub.textContent = `${precise(c.duration)} · ${c.type === 'video' ? (c.url ? c.name : 'Attach video') : 'Device camera'}`;
    body.append(name, sub); body.onclick = () => selectNode(c.id); body.ondblclick = () => { selectNode(c.id); if (c.type === 'video') chooseVideo(c.id); }; node.append(body);
    const handle = document.createElement('button'); handle.className = 'resize'; handle.setAttribute('aria-label', `Resize ${c.name}. Use Left and Right arrow keys to change duration.`); handle.title = 'Drag to resize. Arrow keys: 1 second. Shift + arrow: 10 seconds.';
    handle.onpointerdown = event => beginResize(event, c, handle);
    handle.onkeydown = event => { if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return; event.preventDefault(); selected = c.id; resetPlayback(); c.duration = clampDuration(c, round(c.duration + (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 10 : 1))); render(pixelsPerSecond); document.querySelector(`[data-id="${c.id}"] .resize`)?.focus(); };
    node.append(handle); $('track').append(node); start += c.duration; plus(i + 1, start);
  });
  highlights(); clock();
}
function beginResize(event, c, handle) {
  if (event.button !== 0 || resizing) return;
  event.preventDefault(); resetPlayback(); selected = c.id; highlights(); renderInspector(); $('insert-menu').hidden = true;
  const origin = event.clientX, initial = c.duration, scale = pixelsPerSecond, scroll = $('timeline-viewport').scrollLeft;
  resizing = true; handle.setPointerCapture(event.pointerId);
  const move = e => {
    const delta = (e.clientX - origin + $('timeline-viewport').scrollLeft - scroll) / scale;
    c.duration = clampDuration(c, round(initial + delta));
    // Keep the captured handle in the DOM until pointerup; move every node with a fixed scale.
    let time = 0;
    document.querySelectorAll('.node').forEach((node, i) => { node.style.left = `${24 + time * scale}px`; node.style.width = `${Math.max(2, clips[i].duration * scale - 2)}px`; node.querySelector('.node-body span').textContent = `${precise(clips[i].duration)} · ${clips[i].type === 'video' ? (clips[i].url ? clips[i].name : 'Attach video') : 'Device camera'}`; time += clips[i].duration; });
    document.querySelectorAll('.insert').forEach((b, i) => b.style.left = `${24 + nodeStart(i) * scale}px`);
    $('timeline-canvas').style.width = `${Math.max($('timeline-viewport').clientWidth, total() * scale + 72)}px`;
    $('total').textContent = fmt(total()); renderInspector(); clock();
  };
  const finish = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', finish); handle.removeEventListener('pointercancel', finish); resizing = false; render(scale); say(`${c.type === 'live' ? 'Live Camera' : 'Video'} duration set to ${precise(c.duration)}. Following nodes shift automatically.`); };
  handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', finish); handle.addEventListener('pointercancel', finish);
}
function renderInspector() {
  const pane = $('inspector'); pane.replaceChildren(); const i = clips.findIndex(c => c.id === selected), c = clips[i];
  $('node-index').textContent = c ? `Node ${i + 1} of ${clips.length}` : '';
  if (!c) { const p = document.createElement('p'); p.textContent = 'Use + on the timeline to insert a Video or Live Camera node.'; pane.append(p); return; }
  const kind = document.createElement('div'); kind.className = `kind ${c.type}`; kind.textContent = c.type === 'live' ? 'LIVE INPUT' : 'RECORDED FOOTAGE';
  const title = document.createElement('h3'); title.textContent = c.type === 'live' ? 'Live Camera' : 'Video';
  const range = document.createElement('div'); range.className = 'range'; range.textContent = `${fmt(nodeStart(i))} — ${fmt(nodeStart(i) + c.duration)}`;
  pane.append(kind, title, range);
  function button(text, action, parent = pane) { const b = document.createElement('button'); b.textContent = text; b.onclick = action; parent.append(b); return b; }
  if (c.type === 'video') {
    const box = document.createElement('div'); box.className = 'filebox'; const file = document.createElement('p'); file.textContent = c.url ? c.name : 'No footage attached. Choose a local video for this node.'; box.append(file); button(c.url ? 'Replace video' : 'Choose video', () => chooseVideo(c.id), box); pane.append(box);
  } else { const p = document.createElement('p'); p.textContent = 'Displays this device’s camera in the same playback window. Camera permission is requested when you play.'; pane.append(p); }
  function number(label, key, min, max) {
    const l = document.createElement('label'); l.className = 'field'; l.textContent = label; const input = document.createElement('input'); input.type = 'number'; input.min = min; input.max = max; input.step = '.1'; input.value = Number(c[key].toFixed(1)); input.onchange = () => {
      const value = Number(input.value); if (!Number.isFinite(value) || value < min) { input.value = c[key]; return; }
      edit(() => { c[key] = value; if (key === 'start') c.start = Math.min(c.start, c.sourceDuration ? Math.max(0, c.sourceDuration - .1) : 86400); c.duration = clampDuration(c, c.duration); });
    }; l.append(input); pane.append(l);
  }
  number('Duration (seconds)', 'duration', .1, c.sourceDuration ? c.sourceDuration - c.start : 86400);
  if (c.type === 'video') {
    number('Video in point (seconds)', 'start', 0, c.sourceDuration ? Math.max(0, c.sourceDuration - .1) : 86400);
    if (c.sourceDuration) { const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = `Source length: ${precise(c.sourceDuration)}. Duration is limited to the remaining footage.`; pane.append(hint); button('Use remaining footage', () => edit(() => c.duration = clampDuration(c, c.sourceDuration - c.start))); }
  }
  const actions = document.createElement('div'); actions.className = 'actions'; actions.style.marginTop = '20px';
  button('Move earlier', () => edit(() => [clips[i - 1], clips[i]] = [clips[i], clips[i - 1]]), actions).disabled = i === 0;
  button('Move later', () => edit(() => [clips[i + 1], clips[i]] = [clips[i], clips[i + 1]]), actions).disabled = i === clips.length - 1;
  button('Delete node', () => edit(() => { if (c.url) URL.revokeObjectURL(c.url); clips.splice(i, 1); selected = clips[Math.min(i, clips.length - 1)]?.id; }), actions).className = 'danger'; pane.append(actions);
}
function render(scale) { $('total').textContent = fmt(total()); $('count').textContent = `${clips.length} nodes`; renderTimeline(scale); renderInspector(); }
async function cameraReady() {
  if (stream?.getVideoTracks().some(t => t.readyState === 'live')) return;
  if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera access requires HTTPS and a supported browser.');
  if (!cameraPromise) cameraPromise = navigator.mediaDevices.getUserMedia({ video: true, audio: false }).then(s => { stream = s; camera.srcObject = s; s.getVideoTracks()[0].onended = () => { pause(); release(); say('Camera disconnected. Reconnect it, then resume.'); }; }).finally(() => cameraPromise = null);
  await cameraPromise;
}
async function switchTo(i, offset, token) {
  film.pause(); camera.pause(); film.hidden = true; camera.hidden = true; $('placeholder').hidden = true;
  const c = clips[i];
  if (c.type === 'live') { await cameraReady(); if (token !== revision || !running) return; camera.hidden = false; await camera.play(); }
  else {
    if (!c.url) throw Error(`Attach footage to Video node ${i + 1} before playing.`);
    if (film.dataset.clip !== c.id) { film.src = c.url; film.dataset.clip = c.id; film.load(); }
    film.currentTime = c.start + offset; film.hidden = false; await film.play();
  }
  if (token !== revision || !running) { film.pause(); camera.pause(); return; }
  current = i; $('preview-label').textContent = `${c.type === 'live' ? 'LIVE CAMERA' : 'VIDEO'} · Node ${i + 1}`; highlights();
}
async function play() {
  if (busy || resizing) return;
  if (running) { pause(); say('Paused. Resume to continue from this position.'); return; }
  if (!clips.length) { say('Insert a node on the timeline first.'); return; }
  const missing = clips.findIndex(c => c.type === 'video' && !c.url);
  if (missing !== -1) { selectNode(clips[missing].id); say(`Choose a video for node ${missing + 1} before playing.`); return; }
  busy = true; $('play').disabled = true; const token = ++revision;
  try {
    if (position >= total()) position = 0;
    if (clips.some(c => c.type === 'live')) await cameraReady();
    if (token !== revision) { release(); return; }
    running = true; const p = locate(position); await switchTo(p.i, p.offset, token);
    if (token !== revision || !running) return;
    anchor = performance.now() - position * 1000; $('play').textContent = 'Pause'; say('Playing your sequence.');
  } catch (e) { running = false; film.pause(); camera.pause(); release(); say(e.name === 'NotAllowedError' ? 'Playback or camera access was blocked. Allow the camera in your browser, then press Play.' : e.message); }
  finally { busy = false; $('play').disabled = false; }
}
function seek(time) { const was = running; pause(); position = Math.min(total(), Math.max(0, time)); current = -1; clock(); highlights(); if (was && !busy) play(); else say('Playback position set. Press Play to preview from here.'); }
async function tick() {
  if (running && !busy) {
    position = (performance.now() - anchor) / 1000;
    if (position >= total()) { resetPlayback(); say('Sequence complete.'); }
    else { const p = locate(position); if (p.i !== current) { busy = true; const token = revision; try { await switchTo(p.i, p.offset, token); } catch (e) { pause(); release(); say(e.message); } finally { busy = false; } } clock(); }
  }
  requestAnimationFrame(tick);
}
$('play').onclick = play; $('stop').onclick = resetPlayback; $('seek').onchange = e => seek(Number(e.target.value));
$('seek').oninput = e => $('position-label').textContent = fmt(Number(e.target.value));
$('zoom').oninput = () => renderTimeline();
$('insert-video').onclick = () => insertNode('video'); $('insert-live').onclick = () => insertNode('live'); $('insert-cancel').onclick = () => $('insert-menu').hidden = true;
document.addEventListener('pointerdown', e => { if (!e.target.closest('.insert-menu') && !e.target.closest('.insert')) $('insert-menu').hidden = true; });
$('files').onchange = async e => {
  const file = e.target.files[0], target = replaceId; e.target.value = ''; if (!file) return;
  const url = URL.createObjectURL(file); say('Reading video…');
  try {
    const duration = await new Promise((resolve, reject) => {
      const v = document.createElement('video'); const clean = () => { clearTimeout(timer); v.onloadedmetadata = null; v.onerror = null; v.removeAttribute('src'); v.load(); };
      const timer = setTimeout(() => { clean(); reject(Error('Video took too long to load. Try another file.')); }, 15000);
      v.onloadedmetadata = () => { const d = v.duration; clean(); Number.isFinite(d) && d >= .1 ? resolve(d) : reject(Error('Could not read the video duration.')); };
      v.onerror = () => { clean(); reject(Error('Unsupported video. Try an MP4 or WebM your browser can play.')); }; v.src = url;
    });
    const c = clips.find(n => n.id === target); if (!c) { URL.revokeObjectURL(url); return; }
    edit(() => { if (c.url) URL.revokeObjectURL(c.url); c.url = url; c.name = file.name; c.sourceDuration = duration; c.start = Math.min(c.start, Math.max(0, duration - .1)); c.duration = clampDuration(c, c.duration); selected = c.id; });
    say('Footage attached. Your planned duration is kept where the source allows it. Drag the edge, or use remaining footage in Node settings.');
  } catch (err) { URL.revokeObjectURL(url); say(err.message); }
};
$('fullscreen').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('screen').requestFullscreen(); } catch { say('Fullscreen is unavailable in this browser.'); } };
$('save').onclick = () => {
  const data = { version: 1, title: $('title').value, clips: clips.map(({ url, ...c }) => c) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'interval-project.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); say('Project exported. Keep your video files and reattach them after importing.');
};
$('load').onclick = () => $('json').click();
$('json').onchange = async e => {
  try {
    const file = e.target.files[0]; if (!file) return; const d = JSON.parse(await file.text());
    if (d.version !== 1 || !Array.isArray(d.clips) || d.clips.length > 1000 || d.clips.some(c => !['video', 'live'].includes(c.type) || !Number.isFinite(c.duration) || c.duration < .1 || c.duration > 86400 || c.type === 'video' && (!Number.isFinite(c.start) || c.start < 0 || c.start > 86400))) throw Error('Invalid Interval project file.');
    edit(() => { clips.forEach(c => c.url && URL.revokeObjectURL(c.url)); clips = d.clips.map(c => ({ id: uid(), type: c.type, name: typeof c.name === 'string' ? c.name : (c.type === 'live' ? 'Live Camera' : 'Video'), duration: c.duration, ...(c.type === 'video' ? { start: c.start, sourceDuration: 0 } : {}) })); selected = clips[0]?.id; $('title').value = typeof d.title === 'string' ? d.title : 'Untitled sequence'; }); say('Project imported. Select each Video node to reattach its footage. Timing and order are preserved.');
  } catch (err) { say(err.message); } e.target.value = '';
};
film.onerror = () => { if (running) { pause(); release(); say('Video playback failed. Try a browser-compatible MP4 or WebM.'); } };
window.addEventListener('pagehide', () => { pause(); release(); });
window.addEventListener('resize', () => { if (!resizing) renderTimeline(); $('insert-menu').hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('insert-menu').hidden = true; if (e.code === 'Space' && !['INPUT', 'BUTTON'].includes(e.target.tagName) && !e.target.isContentEditable) { e.preventDefault(); play(); } });
render(); requestAnimationFrame(tick);
