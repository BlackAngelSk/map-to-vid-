/* ═══════════════════════════════════════════════════════════
   timeline.js — Keyframe timeline, scrubbing, playback
   ═══════════════════════════════════════════════════════════ */
// @ts-nocheck
"use strict";

window.Timeline = {
  animFrameId: null, lastFrameTime: 0, interpolT: 0,

  render() {
    const track = document.getElementById('timelineTrack');
    if (!track) return;
    track.innerHTML = '';
    State.timeline.forEach((kf, i) => {
      if (i > 0) { const c = document.createElement('div'); c.className = 'timeline-connector'; c.innerHTML = '<div class="line"></div>'; track.appendChild(c); }
      const node = document.createElement('div');
      node.className = 'keyframe-node' + (i === State.activeKeyframeIndex ? ' active' : '');
      node.innerHTML = `<div class="node-dot"></div><div class="node-date">${kf.date_display}</div><div class="node-time">${kf.time_display}</div>`;
      if (State.timeline.length > 1) { const d = document.createElement('div'); d.className = 'node-delete'; d.textContent = '×'; d.onclick = e => { e.stopPropagation(); this.deleteKeyframeAt(i); }; node.appendChild(d); }
      node.onclick = () => this.seekTo(i);
      track.appendChild(node);
    });
    this.updateInfo();
    const kf = Utils.getCurrentKeyframe();
    if (kf) { document.getElementById('hudDate').textContent = kf.date_display; document.getElementById('hudTime').textContent = kf.time_display; }
  },
  updateInfo() { const e = document.getElementById('timelineInfo'); if (e) e.textContent = `Keyframe ${State.activeKeyframeIndex + 1}/${State.timeline.length}`; },
  seekTo(i) { if (i < 0 || i >= State.timeline.length) return; State.activeKeyframeIndex = i; this.render(); MapManager.updateSources(); if (window.Layers) Layers.render(); },
  addKeyframe() {
    const last = State.timeline[State.timeline.length - 1];
    const kf = Data.createKeyframe(`Day ${State.timeline.length + 1}`, '24:00:00');
    if (last) kf.polygons = Utils.clone(last.polygons);
    State.timeline.push(kf); State.activeKeyframeIndex = State.timeline.length - 1;
    this.render(); MapManager.updateSources(); Utils.toast('Keyframe added', 'success');
  },
  duplicateKeyframe() {
    const cur = Utils.getCurrentKeyframe(); if (!cur) return;
    const dup = Utils.clone(cur); dup.id = Utils.uid(); dup.date_display += ' *';
    State.timeline.splice(State.activeKeyframeIndex + 1, 0, dup); State.activeKeyframeIndex++;
    this.render(); MapManager.updateSources(); Utils.toast('Duplicated', 'success');
  },
  deleteKeyframe() { this.deleteKeyframeAt(State.activeKeyframeIndex); },
  deleteKeyframeAt(i) {
    if (State.timeline.length <= 1) { Utils.toast('Need at least 1 keyframe', 'error'); return; }
    State.timeline.splice(i, 1); State.activeKeyframeIndex = Math.min(State.activeKeyframeIndex, State.timeline.length - 1);
    this.render(); MapManager.updateSources(); Utils.toast('Deleted', 'info');
  },
  goToStart() { this.seekTo(0); }, goToEnd() { this.seekTo(State.timeline.length - 1); },
  prevFrame() { this.seekTo(State.activeKeyframeIndex - 1); }, nextFrame() { this.seekTo(State.activeKeyframeIndex + 1); },
  setSpeed(v) { State.playSpeed = parseFloat(v); },
  togglePlay() { State.isPlaying ? this.pause() : this.play(); },
  play() { State.isPlaying = true; document.getElementById('playBtn').textContent = '⏸'; this.lastFrameTime = performance.now(); this.interpolT = 0; this.animLoop(); },
  pause() { State.isPlaying = false; document.getElementById('playBtn').textContent = '▶'; if (this.animFrameId) cancelAnimationFrame(this.animFrameId); },

  animLoop() {
    if (!State.isPlaying) return;
    const now = performance.now(), dt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    this.interpolT += dt / State.playSpeed;
    if (this.interpolT >= 1.0) {
      this.interpolT = 0;
      if (State.activeKeyframeIndex < State.timeline.length - 2) { State.activeKeyframeIndex++; }
      else { this.pause(); return; }
      this.render();
    }
    this.updateInterpolatedMap();
    this.animFrameId = requestAnimationFrame(() => this.animLoop());
  },

  updateInterpolatedMap() {
    if (State.activeKeyframeIndex >= State.timeline.length - 1) { MapManager.updateSources(); return; }
    const kfA = State.timeline[State.activeKeyframeIndex], kfB = State.timeline[State.activeKeyframeIndex + 1];
    if (!kfA || !kfB) return;
    const t = Utils.easeInOut(this.interpolT);
    const fA = kfA.polygons?.features || [], fB = kfB.polygons?.features || [];
    const max = Math.max(fA.length, fB.length);
    const interp = [];
    for (let i = 0; i < max; i++) {
      if (fA[i] && fB[i] && fA[i].geometry?.type === 'Polygon' && fB[i].geometry?.type === 'Polygon') interp.push(this.interpPoly(fA[i], fB[i], t));
      else if (fA[i]) interp.push(fA[i]); else if (fB[i]) interp.push(fB[i]);
    }
    MapManager.map.getSource('polygons')?.setData({ type: 'FeatureCollection', features: interp });
    document.getElementById('hudDate').textContent = t < 0.5 ? kfA.date_display : kfB.date_display;
    this.updateInfo();
  },

  interpPoly(a, b, t) {
    const rA = a.geometry.coordinates[0] || [], rB = b.geometry.coordinates[0] || [];
    const n = Math.max(rA.length, rB.length, 6);
    const sA = this.resample(rA, n), sB = this.resample(rB, n);
    const coords = sA.map((p, i) => [p[0]+(sB[i][0]-p[0])*t, p[1]+(sB[i][1]-p[1])*t]);
    coords.push([...coords[0]]);
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] }, properties: a.properties || {} };
  },

  resample(ring, count) {
    if (ring.length === 0) return [];
    if (ring.length === 1) return Array(count).fill(ring[0]);
    const lens = [0]; let tot = 0;
    for (let i = 1; i < ring.length; i++) { const dx=ring[i][0]-ring[i-1][0], dy=ring[i][1]-ring[i-1][1]; tot += Math.sqrt(dx*dx+dy*dy); lens.push(tot); }
    if (tot === 0) return Array(count).fill(ring[0]);
    const out = [];
    for (let i = 0; i < count; i++) {
      const tgt = (i/count)*tot; let seg = 0;
      for (let j = 1; j < lens.length; j++) { if (lens[j] >= tgt) { seg = j-1; break; } seg = j-1; }
      const sL = (lens[seg+1]||tot)-lens[seg], f = sL > 0 ? (tgt-lens[seg])/sL : 0;
      const nx = (seg+1)%ring.length;
      out.push([ring[seg][0]+(ring[nx][0]-ring[seg][0])*f, ring[seg][1]+(ring[nx][1]-ring[seg][1])*f]);
    }
    return out;
  },
};
