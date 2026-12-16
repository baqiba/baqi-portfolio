'use strict';
const M = IntervalModel, $ = id => document.getElementById(id);
const fmt = n => { n = Math.max(0, Math.floor(n)); return `${Math.floor(n / 60).toString().padStart(2, '0')}:${(n % 60).toString().padStart(2, '0')}`; };
const seconds = n => `${Number(n.toFixed(1))}s`, trackLeft = 174;
let tracks = [M.makeTrack('Track 1')];
let clips = [M.makeClip('video', tracks[0].id), M.makeClip('live', tracks[0].id, 30)];
let selected = clips[0].id, position = 0, running = false, busy = false, anchor = 0, revision = 0, stream = null, streamPromise = null;
let pixelsPerSecond = 10, dragging = false, replaceId = null, insertion = null, trackSerial = 1, mediaSyncAt = 0;
const layers = new Map();
let previewRequest = 0, requestedPosition = 0, scrubPointer = false;
const timecode = n => `${fmt(n)}.${String(Math.floor(Math.max(0, n) * 1000) % 1000).padStart(3, '0')}`;
function previewTime() { return !running && position >= total() && total() > 0 ? Math.max(0, total() - .001) : position; }
function applyPreviewSeek(l) {
  const v = l.video;
  if (running || l.seekTarget === null || v.readyState < 1 || v.seeking) return;
  const at = Math.max(0, Math.min(l.seekTarget, Number.isFinite(v.duration) ? Math.max(0, v.duration - .001) : l.seekTarget));
  if (Math.abs(v.currentTime - at) > .0001) { try { v.currentTime = at; } catch {} }
}
function requestPreview(time) {
  requestedPosition = M.clamp(time, 0, total());
  if (running) pause();
  if (!previewRequest) previewRequest = requestAnimationFrame(() => { previewRequest = 0; seek(requestedPosition, true); });
}
function finishPreview() {
  if (previewRequest) { cancelAnimationFrame(previewRequest); previewRequest = 0; seek(requestedPosition, true); }
  say('Preview position set. Press Play to continue. Live Camera shows the present, not recorded history.');
}
const total = () => M.total(clips), selectedClip = () => clips.find(c => c.id === selected);
const trackName = id => tracks.find(t => t.id === id)?.name || 'Track';
function say(s) { $('message').textContent = s; }
function button(text, action, parent, props = {}) { const el = document.createElement('button'); el.textContent = text; el.onclick = action; Object.assign(el, props); parent.append(el); return el; }
function releaseCamera() { if (stream) stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); stream = null; for (const l of layers.values()) if (l.video.srcObject) l.video.srcObject = null; }
function pause() { if (running && !busy) position = Math.min(total(), (performance.now() - anchor) / 1000); running = false; revision++; for (const l of layers.values()) l.video.pause(); $('screen').classList.remove('is-playing'); $('play').textContent = position ? 'Resume' : 'Play sequence'; clock(); }
function stop() { if (previewRequest) { cancelAnimationFrame(previewRequest); previewRequest = 0; } pause(); position = 0; releaseCamera(); compose(); clock(); $('play').textContent = 'Play sequence'; say('Stopped. Select a node to edit its frame.'); }
function edit(fn, scale) { pause(); $('insert-menu').hidden = true; fn(); position = Math.min(position, Math.max(0, total() - .001)); cleanupLayers(); render(scale); }
function clock() { $('clock').textContent = `${timecode(position)} / ${timecode(total())}`; $('seek').max = total(); $('seek').value = position; $('position-label').textContent = timecode(position); $('playhead').style.left = `${trackLeft + position * pixelsPerSecond}px`; $('playhead').setAttribute('aria-valuemax', String(total())); $('playhead').setAttribute('aria-valuenow', String(Number(position.toFixed(3)))); $('playhead').setAttribute('aria-valuetext', timecode(position)); highlight(); }
function highlight() { const activeIds = new Set(M.active(clips, position).map(c => c.id)); document.querySelectorAll('.node').forEach(el => { el.classList.toggle('selected', el.dataset.id === selected); el.classList.toggle('active', running && activeIds.has(el.dataset.id)); }); }
function selectNode(id) { pause(); selected = id; const c = selectedClip(); if (c && !(position >= c.at && position < c.at + c.duration)) position = c.at; renderInspector(); compose(); clock(); }
function cleanupLayers() { for (const [id, l] of layers) if (!clips.some(c => c.id === id)) { l.video.pause(); l.video.removeAttribute('src'); l.video.srcObject = null; l.video.load(); l.el.remove(); layers.delete(id); } }
function ensureLayer(c) {
  let l = layers.get(c.id); if (l) return l;
  const el = document.createElement('div'); el.className = `layer ${c.type}`; el.dataset.id = c.id;
  const video = document.createElement('video'); video.playsInline = true; video.preload = 'auto'; video.hidden = true;
  const empty = document.createElement('div'); empty.className = 'layer-empty';
  const label = document.createElement('strong'), detail = document.createElement('span'); empty.append(label, detail);
  const controls = document.createElement('button'); controls.className = 'frame-controls'; controls.setAttribute('aria-label', `Move ${c.type === 'live' ? 'Live Camera' : 'Video'} frame. Use arrow keys.`);
  const resize = document.createElement('button'); resize.className = 'frame-resize'; resize.setAttribute('aria-label', `Resize ${c.type === 'live' ? 'Live Camera' : 'Video'} frame. Use arrow keys.`);
  controls.onpointerdown = e => frameDrag(e, c, controls, false); resize.onpointerdown = e => frameDrag(e, c, resize, true);
  function frameKey(e, sizing) { const delta = e.shiftKey ? 5 : 1; if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return; e.preventDefault(); edit(() => { const f = { ...c.frame }; if (sizing) { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) f.width += e.key === 'ArrowRight' ? delta : -delta; else f.height += e.key === 'ArrowDown' ? delta : -delta; } else { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) f.x += e.key === 'ArrowRight' ? delta : -delta; else f.y += e.key === 'ArrowDown' ? delta : -delta; } c.frame = M.normalizeFrame(f); }); }
  controls.onkeydown = e => frameKey(e, false); resize.onkeydown = e => frameKey(e, true);
  video.onerror = () => { if (running && !el.hidden && c.type === 'video') { pause(); say(`Could not play ${c.name}. Try a compatible MP4 or WebM.`); } };
  el.append(video, empty, controls, resize); $('layers').append(el); l = { el, video, empty, label, detail, controls, resize, url: null, seekTarget: null }; video.onloadedmetadata = () => applyPreviewSeek(l); video.onseeked = () => applyPreviewSeek(l); layers.set(c.id, l); return l;
}
function applyFrame(c, l) { const f = c.frame; Object.assign(l.el.style, { left: `${f.x}%`, top: `${f.y}%`, width: `${f.width}%`, height: `${f.height}%`, zIndex: String(tracks.findIndex(t => t.id === c.trackId) + 1) }); l.video.style.objectFit = c.fit; l.controls.hidden = l.resize.hidden = running || c.id !== selected; l.controls.dataset.label = `${trackName(c.trackId)} · ${c.type === 'live' ? 'Live Camera' : 'Video'}`; l.el.classList.toggle('selected', !running && selected === c.id); }
function compose() {
  const at = previewTime(), active = M.active(clips, at), ids = new Set(active.map(c => c.id));
  for (const [id, l] of layers) { l.el.hidden = !ids.has(id); if (l.el.hidden) l.video.pause(); }
  for (const c of active) {
    const l = ensureLayer(c); l.el.hidden = false; applyFrame(c, l); l.video.muted = c.type === 'live' || c.muted;
    if (c.type === 'video' && c.url) {
      if (l.url !== c.url) { l.video.src = c.url; l.url = c.url; l.video.load(); }
      l.empty.hidden = true; l.video.hidden = false;
      if (!running) { l.seekTarget = c.inPoint + at - c.at; applyPreviewSeek(l); }
    } else if (c.type === 'live' && stream) { if (l.video.srcObject !== stream) l.video.srcObject = stream; l.video.hidden = false; l.empty.hidden = true; }
    else { l.video.hidden = true; l.empty.hidden = false; l.label.textContent = c.type === 'live' ? 'LIVE CAMERA' : 'VIDEO'; l.detail.textContent = c.type === 'live' ? 'Camera preview starts on Play' : 'Choose footage in Node settings'; }
  }
  $('placeholder').hidden = active.length > 0; $('preview-label').textContent = running ? `${active.length} active layer${active.length === 1 ? '' : 's'}` : 'Drag a selected frame to position it';
}
function frameDrag(e, c, handle, size) {
  if (running || dragging || e.button !== 0) return; e.preventDefault(); e.stopPropagation(); pause(); selected = c.id; dragging = true;
  const rect = $('screen').getBoundingClientRect(), initial = { ...c.frame }, x = e.clientX, y = e.clientY;
  handle.setPointerCapture(e.pointerId);
  const move = ev => { const dx = (ev.clientX - x) / rect.width * 100, dy = (ev.clientY - y) / rect.height * 100;
    c.frame = size ? { ...initial, width: M.clamp(initial.width + dx, 5, 100 - initial.x), height: M.clamp(initial.height + dy, 5, 100 - initial.y) } : { ...initial, x: M.clamp(initial.x + dx, 0, 100 - initial.width), y: M.clamp(initial.y + dy, 0, 100 - initial.height) }; applyFrame(c, ensureLayer(c));
  };
  const finish = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', finish); handle.removeEventListener('pointercancel', finish); dragging = false; renderInspector(); say(size ? 'Frame size updated.' : 'Frame position updated.'); };
  handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', finish); handle.addEventListener('pointercancel', finish);
}
function renderTimeline(scale) {
  const viewport = $('timeline-viewport'); pixelsPerSecond = scale || Math.max(.15, (viewport.clientWidth - trackLeft - 64) / Math.max(60, total())) * Number($('zoom').value);
  $('timeline-canvas').style.width = `${Math.max(viewport.clientWidth, trackLeft + total() * pixelsPerSecond + 90)}px`;
  $('track').replaceChildren(); $('ruler').replaceChildren();
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600, 7200, 14400].find(n => n * pixelsPerSecond >= 75 && total() / n <= 500) || 21600;
  for (let t = 0; t <= Math.max(60, total()); t += step) { const tick = document.createElement('span'); tick.className = 'tick'; tick.style.left = `${24 + t * pixelsPerSecond}px`; tick.textContent = fmt(t); $('ruler').append(tick); }
  [...tracks].reverse().forEach(track => {
    const index = tracks.indexOf(track), row = document.createElement('div'); row.className = 'track-row'; row.dataset.track = track.id;
    const header = document.createElement('div'); header.className = 'track-header'; const name = document.createElement('strong'); name.textContent = track.name; header.append(name);
    const subtitle = document.createElement('small'); subtitle.textContent = index === 0 ? 'Bottom layer' : `Layer ${index + 1} · overlays below`; header.append(subtitle);
    const actions = document.createElement('div'); actions.className = 'track-buttons';
    button('Raise', () => edit(() => [tracks[index], tracks[index + 1]] = [tracks[index + 1], tracks[index]]), actions, { disabled: index === tracks.length - 1, title: `Raise ${track.name}` });
    button('Lower', () => edit(() => [tracks[index], tracks[index - 1]] = [tracks[index - 1], tracks[index]]), actions, { disabled: index === 0, title: `Lower ${track.name}` });
    const del = button('×', () => edit(() => { const gone = clips.filter(c => c.trackId === track.id); clips = clips.filter(c => c.trackId !== track.id); gone.forEach(c => c.url && URL.revokeObjectURL(c.url)); tracks.splice(index, 1); if (!selectedClip()) selected = clips[0]?.id; }), actions, { disabled: tracks.length === 1, title: `Delete ${track.name} and its nodes` }); del.setAttribute('aria-label', `Delete ${track.name}`);
    header.append(actions); row.append(header);
    const nodes = clips.filter(c => c.trackId === track.id).sort((a, b) => a.at - b.at);
    for (const c of nodes) {
      const node = document.createElement('div'); node.className = `node ${c.type}`; node.dataset.id = c.id; node.style.left = `${trackLeft + c.at * pixelsPerSecond}px`; node.style.width = `${Math.max(4, c.duration * pixelsPerSecond - 2)}px`;
      const body = document.createElement('button'); body.className = 'node-body'; body.setAttribute('aria-label', `Select ${c.type === 'live' ? 'Live Camera' : 'Video'} on ${track.name}, ${seconds(c.duration)}`); body.title = `${c.name} · ${fmt(c.at)}–${fmt(c.at + c.duration)}. Drag to move. Double-click Video to attach footage.`;
      const label = document.createElement('strong'), detail = document.createElement('span'); label.textContent = c.type === 'live' ? 'LIVE CAMERA' : 'VIDEO'; detail.textContent = `${seconds(c.duration)} · ${c.type === 'live' ? 'Device camera' : c.url ? c.name : 'Attach video'}`; body.append(label, detail);
      body.onpointerdown = e => moveNode(e, c, body, node); body.onclick = () => { if (!body.dataset.dragged) selectNode(c.id); delete body.dataset.dragged; }; body.ondblclick = () => { selectNode(c.id); if (c.type === 'video') chooseVideo(c.id); };
      const handle = document.createElement('button'); handle.className = 'resize'; handle.title = 'Drag to set duration. Arrow keys adjust by 1 second.'; handle.setAttribute('aria-label', `Resize ${c.type === 'live' ? 'Live Camera' : 'Video'} on ${track.name}`);
      handle.onpointerdown = e => resizeNode(e, c, handle, node); handle.onkeydown = e => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault(); edit(() => { selected = c.id; M.setDuration(clips, c, Math.max(.1, M.round(c.duration + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1)))); }, pixelsPerSecond); };
      node.append(body, handle); row.append(node);
    }
    if (!nodes.length) { const hint = document.createElement('span'); hint.className = 'empty-track-label'; hint.textContent = 'Empty track · add a node here'; row.append(hint); }
    const add = button('+ Add node', () => openInsert(track.id, Math.max(position, nodes.length ? Math.max(...nodes.map(c => c.at + c.duration)) : 0), add), row); add.className = 'track-add'; add.style.left = `${trackLeft}px`; add.setAttribute('aria-label', `Add node to ${track.name}`);
    row.ondblclick = e => { if (e.target !== row) return; const rect = row.getBoundingClientRect(); openInsert(track.id, Math.max(0, M.round((e.clientX - rect.left - trackLeft) / pixelsPerSecond)), e); };
    $('track').append(row);
  }); clock();
}
function openInsert(trackId, at, target) { insertion = { trackId, at: M.clamp(at, 0, M.MAX - .1) }; const menu = $('insert-menu'); menu.hidden = false; const r = target.getBoundingClientRect ? target.getBoundingClientRect() : { left: target.clientX, bottom: target.clientY }; menu.style.left = `${M.clamp(r.left, 8, innerWidth - 218)}px`; menu.style.top = `${M.clamp(r.bottom + 8, 8, innerHeight - 228)}px`; $('insert-video').focus(); }
function insertNode(type) { if (!insertion) return; edit(() => { const overlay = tracks.findIndex(t => t.id === insertion.trackId) > 0, c = M.makeClip(type, insertion.trackId, insertion.at, overlay); const at = M.place(clips, c.trackId, c.at, c.duration); if (at === undefined) { say('No room for another node on this track.'); return; } c.at = at; clips.push(c); selected = c.id; position = c.at; }); say('Node added. Drag it in time or onto another track.'); }
function moveNode(e, c, handle, node) {
  if (dragging || e.button !== 0) return; e.preventDefault(); pause(); selected = c.id; highlight();
  const x = e.clientX, y = e.clientY, scale = pixelsPerSecond, scroll = $('timeline-viewport').scrollLeft; let moved = false, at = c.at, trackId = c.trackId;
  handle.setPointerCapture(e.pointerId);
  const move = ev => {
    if (!moved && Math.hypot(ev.clientX - x, ev.clientY - y) < 5) return; moved = dragging = true; handle.dataset.dragged = 'yes'; node.classList.add('dragging');
    const row = [...document.querySelectorAll('.track-row')].find(r => { const b = r.getBoundingClientRect(); return ev.clientY >= b.top && ev.clientY <= b.bottom; });
    trackId = row?.dataset.track || c.trackId; const desired = Math.max(0, M.round(c.at + (ev.clientX - x + $('timeline-viewport').scrollLeft - scroll) / scale));
    at = M.place(clips, trackId, desired, c.duration, c.id) ?? c.at;
    node.style.left = `${trackLeft + at * scale}px`; const targetRect = row?.getBoundingClientRect(), originRect = node.parentElement.getBoundingClientRect(); node.style.top = `${9 + (targetRect ? targetRect.top - originRect.top : 0)}px`;
    document.querySelectorAll('.track-row').forEach(r => r.classList.toggle('drop-target', r.dataset.track === trackId));
  };
  const finish = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', finish); handle.removeEventListener('pointercancel', cancel); dragging = false; if (moved) { c.at = at; c.trackId = trackId; position = at; render(scale); say(`Node moved to ${trackName(trackId)} at ${seconds(at)}.`); } else selectNode(c.id); };
  const cancel = () => { moved = false; finish(); render(scale); };
  handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', finish); handle.addEventListener('pointercancel', cancel);
}
function resizeNode(e, c, handle, node) {
  if (dragging || e.button !== 0) return; e.preventDefault(); pause(); selected = c.id; dragging = true; highlight(); const x = e.clientX, duration = c.duration, scale = pixelsPerSecond; handle.setPointerCapture(e.pointerId);
  const move = ev => { M.setDuration(clips, c, Math.max(.1, M.round(duration + (ev.clientX - x) / scale))); document.querySelectorAll('.node').forEach(el => { const n = clips.find(n => n.id === el.dataset.id); if (n) el.style.left = `${trackLeft + n.at * scale}px`; }); node.style.width = `${Math.max(4, c.duration * scale - 2)}px`; node.querySelector('.node-body span').textContent = seconds(c.duration); $('total').textContent = fmt(total()); $('timeline-canvas').style.width = `${Math.max($('timeline-viewport').clientWidth, trackLeft + total() * scale + 90)}px`; clock(); };
  const finish = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', finish); handle.removeEventListener('pointercancel', finish); dragging = false; render(scale); say('Duration updated. Following nodes on this track move with it; other tracks keep their timing.'); };
  handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', finish); handle.addEventListener('pointercancel', finish);
}
function renderInspector() {
  const pane = $('inspector'); pane.replaceChildren(); const c = selectedClip(); $('node-index').textContent = c ? trackName(c.trackId) : '';
  if (!c) { const p = document.createElement('p'); p.textContent = 'Select a node, or add a node to a track.'; pane.append(p); return; }
  const kind = document.createElement('div'); kind.className = `kind ${c.type}`; kind.textContent = c.type === 'live' ? 'LIVE INPUT' : 'RECORDED FOOTAGE'; const title = document.createElement('h3'); title.textContent = c.type === 'live' ? 'Live Camera' : 'Video'; const range = document.createElement('div'); range.className = 'range'; range.textContent = `${fmt(c.at)} — ${fmt(c.at + c.duration)}`; pane.append(kind, title, range);
  if (c.type === 'video') { const box = document.createElement('div'); box.className = 'filebox'; const p = document.createElement('p'); p.textContent = c.url ? c.name : 'Attach a local video to this node.'; box.append(p); button(c.url ? 'Replace video' : 'Choose video', () => chooseVideo(c.id), box); pane.append(box); }
  else { const p = document.createElement('p'); p.textContent = 'Uses this device’s camera. All Live Camera nodes share the same live input, with no microphone audio.'; pane.append(p); }
  function number(label, value, min, max, action, parent = pane) { const l = document.createElement('label'); l.className = 'field'; l.textContent = label; const input = document.createElement('input'); input.type = 'number'; input.min = min; input.max = max; input.step = 'any'; input.value = String(value); let committed = value; const commit = () => { if (!input.isConnected || input.value.trim() === '') return; const n = Number(input.value); if (!Number.isFinite(n) || n < min || n > max) { input.value = String(value); say(`Enter a value between ${min} and ${Number(max.toFixed(3))}.`); return; } if (n === committed) return; committed = n; action(n); }; input.onchange = commit; input.onblur = commit; input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); commit(); if (input.isConnected) input.blur(); } }; l.append(input); parent.append(l); return input; }
  number('Timeline start (seconds)', c.at, 0, M.MAX - c.duration, n => { if (M.overlaps(clips, c.trackId, n, c.duration, c.id)) { say('That position overlaps another node on this track. Use a different track or start time.'); renderInspector(); return; } edit(() => { c.at = n; position = n; }); });
  number('Duration (seconds)', c.duration, .1, M.durationLimit(clips, c), n => edit(() => M.setDuration(clips, c, n))); const durationHint = document.createElement('p'); durationHint.className = 'hint'; durationHint.textContent = 'Press Enter to apply. Following nodes on this track move with duration changes.'; pane.append(durationHint);
  if (c.type === 'video') { number('Video in point (seconds)', c.inPoint, 0, c.sourceDuration ? Math.max(0, c.sourceDuration - .1) : M.MAX, n => edit(() => { c.inPoint = n; M.setDuration(clips, c, c.duration); })); if (c.sourceDuration) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = `Source length: ${seconds(c.sourceDuration)}`; pane.append(p); button('Use remaining footage', () => edit(() => M.setDuration(clips, c, c.sourceDuration - c.inPoint)), pane); } }
  const trackLabel = document.createElement('label'); trackLabel.className = 'field'; trackLabel.textContent = 'Track'; const select = document.createElement('select'); [...tracks].reverse().forEach(t => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; o.selected = t.id === c.trackId; select.append(o); }); select.onchange = () => edit(() => { const at = M.place(clips, select.value, c.at, c.duration, c.id); if (at === undefined) return; c.trackId = select.value; c.at = at; position = at; }); trackLabel.append(select); pane.append(trackLabel);
  const geometry = document.createElement('section'); geometry.className = 'composition-fields'; const h = document.createElement('h4'); h.textContent = 'Frame size & position'; geometry.append(h); const presets = document.createElement('div'); presets.className = 'presets'; button('Full frame', () => edit(() => c.frame = M.frame(false)), presets); button('Picture in picture', () => edit(() => c.frame = M.frame(true)), presets); geometry.append(presets);
  const grid = document.createElement('div'); grid.className = 'field-grid'; ['width', 'height', 'x', 'y'].forEach(key => number(({ width: 'Width (%)', height: 'Height (%)', x: 'Position X (%)', y: 'Position Y (%)' })[key], c.frame[key], ['width', 'height'].includes(key) ? 5 : 0, 100, n => edit(() => { c.frame = M.normalizeFrame({ ...c.frame, [key]: n }); }), grid)); geometry.append(grid);
  const fitLabel = document.createElement('label'); fitLabel.className = 'field'; fitLabel.textContent = 'Fit'; const fit = document.createElement('select'); ['contain', 'cover'].forEach(value => { const o = document.createElement('option'); o.value = value; o.textContent = value === 'contain' ? 'Fit whole image' : 'Fill frame (crop)'; o.selected = c.fit === value; fit.append(o); }); fit.onchange = () => edit(() => c.fit = fit.value); fitLabel.append(fit); geometry.append(fitLabel); pane.append(geometry);
  if (c.type === 'video') { const label = document.createElement('label'); label.className = 'check-field'; const input = document.createElement('input'); input.type = 'checkbox'; input.checked = c.muted; input.onchange = () => edit(() => c.muted = input.checked); label.append(input, document.createTextNode('Mute this video')); pane.append(label); }
  const actions = document.createElement('div'); actions.className = 'actions'; button('Delete node', () => edit(() => { if (c.url) URL.revokeObjectURL(c.url); clips = clips.filter(n => n.id !== c.id); selected = clips[0]?.id; }), actions, { className: 'danger' }); pane.append(actions);
}
function render(scale) { $('total').textContent = fmt(total()); $('count').textContent = `${tracks.length} track${tracks.length === 1 ? '' : 's'} · ${clips.length} node${clips.length === 1 ? '' : 's'}`; renderTimeline(scale); renderInspector(); compose(); clock(); }
function chooseVideo(id) { replaceId = id; $('files').click(); }
async function cameraReady(token) {
  if (stream?.getVideoTracks().some(t => t.readyState === 'live')) return;
  if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera access requires HTTPS and a supported browser.');
  if (!streamPromise) streamPromise = navigator.mediaDevices.getUserMedia({ video: true, audio: false }).finally(() => streamPromise = null);
  const s = await streamPromise; if (token !== revision) { s.getTracks().forEach(t => t.stop()); return; } stream = s; s.getVideoTracks()[0].onended = () => { pause(); releaseCamera(); compose(); say('Camera disconnected. Reconnect it, then resume.'); };
}
async function syncMedia(token, force = false) {
  compose(); const active = M.active(clips, position); const promises = [];
  for (const c of active) { const l = ensureLayer(c), v = l.video; if (c.type === 'video' && c.url) { const desired = c.inPoint + position - c.at; if (force || v.paused || Math.abs(v.currentTime - desired) > .4) { try { v.currentTime = desired; } catch {} } } if (!v.hidden && v.paused) promises.push(v.play()); }
  await Promise.all(promises); if (token !== revision || !running) for (const l of layers.values()) l.video.pause();
}
async function play() {
  if (busy || dragging || scrubPointer) return; if (previewRequest) finishPreview(); if (running) { pause(); compose(); say('Paused. Drag a frame to adjust the composition.'); return; }
  if (!clips.length) { say('Add a node to a track first.'); return; }
  const missing = clips.find(c => c.type === 'video' && !c.url); if (missing) { selectNode(missing.id); say(`Attach footage to the Video node on ${trackName(missing.trackId)} before playing.`); return; }
  busy = true; $('play').disabled = true; const token = ++revision;
  try { if (position >= total()) position = 0; if (clips.some(c => c.type === 'live' && c.at + c.duration > position)) await cameraReady(token); if (token !== revision) return; running = true; $('screen').classList.add('is-playing'); await syncMedia(token, true); if (token !== revision || !running) return; anchor = performance.now() - position * 1000; mediaSyncAt = 0; $('play').textContent = 'Pause'; say('Playing all tracks. Upper tracks cover lower tracks.'); }
  catch (e) { running = false; for (const l of layers.values()) l.video.pause(); releaseCamera(); $('screen').classList.remove('is-playing'); compose(); say(e.name === 'NotAllowedError' ? 'Playback or camera access was blocked. Allow access in your browser, then press Play.' : e.message); }
  finally { busy = false; $('play').disabled = false; }
}
function seek(time, quiet = false) { pause(); position = M.clamp(time, 0, total()); compose(); clock(); $('preview-label').textContent = `Preview · ${timecode(position)}`; if (!quiet) say('Position updated. Press Play to continue.'); }
async function tick(now) {
  if (running && !busy) { position = (performance.now() - anchor) / 1000; if (position >= total()) { stop(); say('Sequence complete.'); }
    else { const activeIds = M.active(clips, position).map(c => c.id).sort().join(','), visibleIds = [...layers].filter(([, l]) => !l.el.hidden).map(([id]) => id).sort().join(','); if (activeIds !== visibleIds || now - mediaSyncAt > 500) { busy = true; mediaSyncAt = now; const token = revision; try { await syncMedia(token); } catch (e) { pause(); say(e.message); } finally { busy = false; } } clock(); }
  } requestAnimationFrame(tick);
}
$('add-track').onclick = () => { if (tracks.length >= 32) { say('A project supports up to 32 tracks.'); return; } edit(() => tracks.push(M.makeTrack(`Track ${++trackSerial}`))); say('New upper track added. Add a Video or Live Camera node, then choose Picture in picture for a small overlay.'); };
$('play').onclick = play; $('stop').onclick = stop; $('seek').onchange = e => { requestPreview(Number(e.target.value)); finishPreview(); }; $('seek').oninput = e => requestPreview(Number(e.target.value)); $('zoom').oninput = () => renderTimeline();
// Scrub the ruler, blank track space, or the playhead without moving clips.
function beginScrub(event, origin) {
  if (event.button !== 0 || dragging || scrubPointer) return;
  event.preventDefault(); event.stopPropagation(); scrubPointer = true; pause();
  origin.setPointerCapture(event.pointerId);
  const update = e => { const rect = $('timeline-canvas').getBoundingClientRect(); requestPreview((e.clientX - rect.left - trackLeft) / pixelsPerSecond); };
  update(event);
  const finish = () => { origin.removeEventListener('pointermove', update); origin.removeEventListener('pointerup', finish); origin.removeEventListener('pointercancel', finish); scrubPointer = false; finishPreview(); };
  origin.addEventListener('pointermove', update); origin.addEventListener('pointerup', finish); origin.addEventListener('pointercancel', finish);
}
$('ruler').onpointerdown = e => beginScrub(e, $('ruler'));
$('playhead').onpointerdown = e => beginScrub(e, $('playhead'));
$('track').addEventListener('pointerdown', e => { if (e.target.classList.contains('track-row') || e.target.classList.contains('empty-track-label')) { const row = e.target.closest('.track-row'); if (e.clientX >= row.getBoundingClientRect().left + 150) beginScrub(e, $('track')); } });
$('playhead').onkeydown = e => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const at = e.key === 'Home' ? 0 : e.key === 'End' ? total() : position + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 1 : .1);
  seek(at);
};
$('insert-video').onclick = () => insertNode('video'); $('insert-live').onclick = () => insertNode('live'); $('insert-cancel').onclick = () => $('insert-menu').hidden = true;
document.addEventListener('pointerdown', e => { if (!e.target.closest('.insert-menu') && !e.target.closest('.track-add') && !e.target.closest('.track-row')) $('insert-menu').hidden = true; });
$('files').onchange = async e => {
  const file = e.target.files[0], target = replaceId; e.target.value = ''; if (!file) return; const url = URL.createObjectURL(file); say('Reading video…');
  try { const duration = await new Promise((resolve, reject) => { const v = document.createElement('video'); const clean = () => { clearTimeout(timer); v.onloadedmetadata = v.onerror = null; v.removeAttribute('src'); v.load(); }; const timer = setTimeout(() => { clean(); reject(Error('Video took too long to load.')); }, 15000); v.onloadedmetadata = () => { const d = v.duration; clean(); Number.isFinite(d) && d >= .1 ? resolve(d) : reject(Error('Could not read the video duration.')); }; v.onerror = () => { clean(); reject(Error('Unsupported video. Try MP4 or WebM.')); }; v.src = url; });
    const c = clips.find(n => n.id === target); if (!c) { URL.revokeObjectURL(url); return; } edit(() => { const l = layers.get(c.id); if (l) { l.video.pause(); l.video.removeAttribute('src'); l.video.load(); } if (c.url) URL.revokeObjectURL(c.url); c.url = url; c.name = file.name; c.sourceDuration = duration; if (c.restoreTiming) { c.inPoint = Math.min(c.inPoint, Math.max(0, duration - .1)); M.setDuration(clips, c, c.duration); } else { c.inPoint = 0; M.setDuration(clips, c, duration); } delete c.restoreTiming; selected = c.id; position = c.at; }); say(`Video length detected: ${seconds(duration)}. Node duration: ${seconds(c.duration)}. Following nodes on this track have been adjusted.`);
  } catch (e) { URL.revokeObjectURL(url); say(e.message); }
};
$('fullscreen').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('screen').requestFullscreen(); } catch { say('Fullscreen is unavailable in this browser.'); } };
$('save').onclick = () => { const data = { version: 2, title: $('title').value, tracks, clips: clips.map(({ url, sourceDuration, restoreTiming, ...c }) => c) }; const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'interval-project.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); say('Project exported with tracks, timing and frame layout. Reattach local video files after importing.'); };
$('load').onclick = () => $('json').click(); $('json').onchange = async e => { try { const f = e.target.files[0]; if (!f) return; const data = M.parse(JSON.parse(await f.text())); edit(() => { releaseCamera(); clips.forEach(c => c.url && URL.revokeObjectURL(c.url)); tracks = data.tracks; clips = data.clips; trackSerial = tracks.length; selected = clips[0]?.id; position = 0; $('title').value = data.title; }); say('Project imported. Tracks and frame layout restored. Select Video nodes to reattach footage.'); } catch (e) { say(e.message); } e.target.value = ''; };
window.addEventListener('pagehide', () => { pause(); releaseCamera(); }); window.addEventListener('resize', () => { if (!dragging) renderTimeline(); $('insert-menu').hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('insert-menu').hidden = true; if (e.code === 'Space' && !['INPUT', 'BUTTON', 'SELECT'].includes(e.target.tagName) && !e.target.isContentEditable) { e.preventDefault(); play(); } });
render(); requestAnimationFrame(tick);
