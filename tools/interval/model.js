(function (root) {
  'use strict';
  const MAX = 86400;
  const finite = n => typeof n === 'number' && Number.isFinite(n);
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const round = n => Math.round(n * 10) / 10;
  const uid = () => crypto.randomUUID();
  const frame = overlay => overlay ? { x: 64, y: 5, width: 32, height: 32 } : { x: 0, y: 0, width: 100, height: 100 };
  const makeTrack = name => ({ id: uid(), name });
  const makeClip = (type, trackId, at = 0, overlay = false) => ({ id: uid(), trackId, type, name: type === 'video' ? 'Video' : 'Live Camera', at, duration: 30, inPoint: 0, sourceDuration: 0, frame: frame(overlay), fit: 'contain', muted: overlay });
  const total = clips => Math.max(0, ...clips.map(c => c.at + c.duration));
  const active = (clips, time) => clips.filter(c => time >= c.at && time < c.at + c.duration);
  const overlaps = (clips, trackId, at, duration, except) => clips.some(c => c.id !== except && c.trackId === trackId && at < c.at + c.duration - .00001 && at + duration > c.at + .00001);
  function place(clips, trackId, desired, duration, except) {
    const others = clips.filter(c => c.trackId === trackId && c.id !== except);
    const options = [clamp(desired, 0, MAX - duration), 0, ...others.flatMap(c => [c.at + c.duration, c.at - duration])];
    return options.filter(t => t >= 0 && t + duration <= MAX && !overlaps(clips, trackId, t, duration, except)).sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired))[0];
  }
  function maxDuration(clips, c) {
    const next = clips.filter(n => n.trackId === c.trackId && n.id !== c.id && n.at >= c.at + .00001).sort((a, b) => a.at - b.at)[0];
    return Math.max(.1, Math.min(MAX - c.at, next ? next.at - c.at : MAX, c.type === 'video' && c.sourceDuration ? c.sourceDuration - c.inPoint : MAX));
  }
  function durationLimit(clips, c) {
    const end = c.at + c.duration;
    const tail = clips.filter(n => n.id !== c.id && n.trackId === c.trackId && n.at >= end - .00001);
    const lastEnd = Math.max(end, ...tail.map(n => n.at + n.duration));
    return Math.max(.1, Math.min(c.type === 'video' && c.sourceDuration ? c.sourceDuration - c.inPoint : MAX, c.duration + MAX - lastEnd));
  }
  function setDuration(clips, c, value) {
    if (!finite(value) || value < .1) throw Error('Duration must be at least 0.1 seconds.');
    const oldEnd = c.at + c.duration;
    const duration = Math.min(value, durationLimit(clips, c));
    const delta = duration - c.duration;
    for (const n of clips) if (n.id !== c.id && n.trackId === c.trackId && n.at >= oldEnd - .00001) n.at += delta;
    c.duration = duration;
    return duration;
  }
  function normalizeFrame(f) {
    const width = clamp(f.width, 5, 100), height = clamp(f.height, 5, 100);
    return { x: clamp(f.x, 0, 100 - width), y: clamp(f.y, 0, 100 - height), width, height };
  }
  function parse(data) {
    if (!data || ![1, 2].includes(data.version) || !Array.isArray(data.clips) || data.clips.length > 1000) throw Error('Invalid Interval project.');
    let tracks, clips;
    if (data.version === 1) {
      tracks = [makeTrack('Track 1')]; let at = 0;
      clips = data.clips.map(c => { const n = { ...c, id: uid(), trackId: tracks[0].id, at, inPoint: c.start, frame: frame(false), fit: 'contain', muted: false }; at += c.duration; return n; });
    } else {
      if (!Array.isArray(data.tracks) || !data.tracks.length || data.tracks.length > 32) throw Error('Projects support 1 to 32 tracks.');
      const ids = new Map(); tracks = data.tracks.map((t, i) => { if (!t || typeof t.id !== 'string' || ids.has(t.id)) throw Error('Invalid track.'); const id = uid(); ids.set(t.id, id); return { id, name: typeof t.name === 'string' ? t.name.slice(0, 120) : `Track ${i + 1}` }; });
      clips = data.clips.map(c => ({ ...c, id: uid(), trackId: ids.get(c.trackId) }));
    }
    clips = clips.map(c => {
      if (!c || !['video', 'live'].includes(c.type) || !finite(c.at) || c.at < 0 || !finite(c.duration) || c.duration < .1 || c.at + c.duration > MAX || !c.trackId) throw Error('Invalid node timing.');
      if (c.type === 'video' && (!finite(c.inPoint) || c.inPoint < 0 || c.inPoint > MAX)) throw Error('Invalid video in point.');
      if (!c.frame || !['x', 'y', 'width', 'height'].every(k => finite(c.frame[k]))) throw Error('Invalid frame size or position.');
      return { id: c.id, trackId: c.trackId, type: c.type, name: typeof c.name === 'string' ? c.name.slice(0, 500) : (c.type === 'live' ? 'Live Camera' : 'Video'), at: c.at, duration: c.duration, inPoint: c.type === 'video' ? c.inPoint : 0, sourceDuration: 0, restoreTiming: true, frame: normalizeFrame(c.frame), fit: c.fit === 'cover' ? 'cover' : 'contain', muted: !!c.muted };
    });
    if (clips.some(c => overlaps(clips, c.trackId, c.at, c.duration, c.id))) throw Error('Nodes cannot overlap on the same track. Move overlapping nodes onto separate tracks.');
    return { title: typeof data.title === 'string' ? data.title.slice(0, 500) : 'Untitled sequence', tracks, clips };
  }
  const api = { MAX, clamp, round, frame, uid, makeTrack, makeClip, total, active, overlaps, place, maxDuration, durationLimit, setDuration, normalizeFrame, parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IntervalModel = api;
})(typeof window !== 'undefined' ? window : globalThis);
