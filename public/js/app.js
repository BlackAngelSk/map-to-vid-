/* ═══════════════════════════════════════════════════════════
   app.js — Main application controller, initialization, wiring
   ═══════════════════════════════════════════════════════════ */
// @ts-nocheck
"use strict";

window.App = {
  init() {
    Data.initDefault();
    document.getElementById('propsPanel').innerHTML = Layers.buildPropsPanel();
    // Initialize UI immediately — no map dependency
    Layers.render(); Timeline.render(); HUD.init(); HUD.renderLegend(); Data.loadProjectList();
    // Wire toolbar buttons
    document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        DrawingTools.setTool(btn.dataset.tool);
      });
    });
    // Global keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'Escape') DrawingTools.cancelDraw();
      if ((e.key === 'Delete' || e.key === 'Backspace') && DrawingTools.selectedFeatureId) {
        Data.removeFeature(DrawingTools.selectedFeatureId); DrawingTools.selectedFeatureId = null; MapManager.updateSources();
      }
      // Ctrl/Cmd shortcuts
      if (e.ctrlKey || e.metaKey) {
        if (e.key === 's') { e.preventDefault(); this.saveProject(); return; }
        if (e.key === 'e') { e.preventDefault(); ExportPipeline.startServerRender(); return; }
      }
      const tm = { v:'select', p:'polygon', f:'freehand', b:'brush', h:'pan' };
      if (tm[e.key.toLowerCase()]) {
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        const btn = document.querySelector(`.tool-btn[data-tool="${tm[e.key.toLowerCase()]}"]`);
        if (btn) btn.classList.add('active');
        DrawingTools.setTool(tm[e.key.toLowerCase()]);
      }
    });
    // Project select
    document.getElementById('projectSelect').addEventListener('change', async (e) => {
      if (e.target.value) { const ok = await Data.loadFromServer(e.target.value); if (ok) this.refreshAll(); }
    });
    // Initialize map
    MapManager.init();
    MapManager.map.on('load', () => { this.wireMapEvents(); });
    MapManager.map.on('error', (e) => console.warn('Map error:', e.error?.message || e));
  },

  wireMapEvents() {
    const mapEl = document.getElementById('map');
    mapEl.addEventListener('mousemove', (e) => DrawingTools.handleMouseMove(e));
    mapEl.addEventListener('mouseup', (e) => DrawingTools.handleMapMouseUp(e));
    MapManager.map.on('click', (e) => DrawingTools.handleMapClick(e));
    MapManager.map.on('dblclick', (e) => { e.preventDefault(); DrawingTools.handleDblClick(e); });
    MapManager.map.on('mousedown', (e) => DrawingTools.handleMapMouseDown(e));
  },

  refreshAll() {
    document.getElementById('projectTitle').value = State.project.title;
    const r = document.getElementById('cfgResolution'); if (r) r.value = State.project.resolution;
    const f = document.getElementById('cfgFps'); if (f) f.value = State.project.frame_rate;
    const s = document.getElementById('cfgSpd'); if (s) { s.value = State.project.seconds_per_day; document.getElementById('spdVal').textContent = State.project.seconds_per_day; }
    Layers.render(); Timeline.render(); HUD.init(); HUD.renderLegend();
    MapManager.updateSources();
    if (MapManager.map) MapManager.map.flyTo({ center: State.project.map_center, zoom: State.project.zoom, pitch: State.project.pitch, bearing: State.project.bearing });
  },

  toggleSection(header) {
    const body = header.nextElementSibling;
    if (body) body.classList.toggle('collapsed');
  },

  async saveProject() {
    State.project.title = document.getElementById('projectTitle').value;
    await Data.saveToServer();
    Data.loadProjectList();
  },

  importProject() { document.getElementById('projectFileInput').click(); },
  handleProjectImport(event) {
    const file = event.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try { const json = JSON.parse(e.target.result); Data.fromProjectJSON(json); this.refreshAll(); Utils.toast('Project imported', 'success'); }
      catch (err) { Utils.toast('Import failed: ' + err.message, 'error'); }
    };
    reader.readAsText(file);
    event.target.value = '';
  },

  exportProject() {
    const json = Data.toProjectJSON();
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = (State.project.title || 'project').replace(/[^a-z0-9]/gi, '_') + '.json';
    a.click(); URL.revokeObjectURL(url);
    Utils.toast('Project exported', 'success');
  },

  exportGeoJSON() {
    const kf = Utils.getCurrentKeyframe(); if (!kf) return;
    const blob = new Blob([JSON.stringify(kf.polygons, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `keyframe_${kf.date_display.replace(/\s+/g, '_')}.geojson`;
    a.click(); URL.revokeObjectURL(url);
    Utils.toast('GeoJSON exported', 'success');
  },

  importGeoJSON() { Data.uploadFile(); },

  startRender() { ExportPipeline.startServerRender(); },
  cancelRender() { ExportPipeline.cancelRender(); },
  closeRenderModal() { document.getElementById('renderModal').classList.add('hidden'); },
};

// ── Global error handlers ────────────────────
window.addEventListener('error', (e) => {
  // Suppress known noisy errors (e.g. MapLibre resize, CDN race conditions)
  const msg = e.message || e.error?.message || '';
  if (msg.includes('ResizeObserver') || msg.includes('maplibregl')) return;
  console.error('Unhandled error:', e.error || e.message);
});

window.addEventListener('unhandledrejection', (e) => {
  const msg = e.reason?.message || String(e.reason);
  // Suppress known noisy rejections
  if (msg.includes('ResizeObserver') || msg.includes('maplibregl') || msg.includes('AbortError')) return;
  console.error('Unhandled promise rejection:', e.reason);
});

// Boot the application
document.addEventListener('DOMContentLoaded', () => App.init());
