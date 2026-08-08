/* ═══════════════════════════════════════════════════════════
   export-pipeline.js — Client frame capture + server render
   ═══════════════════════════════════════════════════════════ */
// @ts-nocheck
"use strict";

window.ExportPipeline = {
  pollInterval: null,

  /** Send project to server for headless rendering */
  async startServerRender() {
    const project = Data.toProjectJSON();
    // Convert timeline entries to server-expected format with inline GeoJSON
    const serverConfig = {
      project_title: project.project_info.title,
      resolution: project.map_view.center ? State.project.resolution : '1920x1080',
      frame_rate: project.project_info.frame_rate,
      seconds_per_day: project.project_info.seconds_per_day,
      map_center: project.map_view.center.map((v,i) => i === 0 ? project.map_view.center[1] : project.map_view.center[0]), // [lat, lng] for server
      zoom_level: project.map_view.zoom,
      layers: project.layers.map(l => ({
        layer_id: l.id, fill_color: l.fill_color, opacity: l.opacity,
        stroke_color: l.stroke_color, stroke_width: l.stroke_width,
      })),
      timeline: project.timeline.map(kf => ({
        date: kf.date_display, date_display: kf.date_display,
        time_display: kf.time_display, geojson_url: '',
        polygons_inline: kf.polygons,
      })),
    };

    document.getElementById('renderModal').classList.remove('hidden');
    document.getElementById('renderStatus').textContent = 'Starting render...';
    document.getElementById('renderProgress').style.width = '0%';

    try {
      const res = await fetch('/api/render', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(serverConfig),
      });
      const data = await res.json();
      if (!data.ok) {
        document.getElementById('renderStatus').textContent = 'Error: ' + (data.error || 'Failed');
        return;
      }
      this.pollInterval = setInterval(() => this.pollProgress(), 500);
    } catch (e) {
      document.getElementById('renderStatus').textContent = 'Error: ' + e.message;
    }
  },

  async pollProgress() {
    try {
      const res = await fetch('/api/render/progress');
      const p = await res.json();
      document.getElementById('renderProgress').style.width = `${(p.progress * 100).toFixed(1)}%`;
      document.getElementById('renderDetails').textContent = `${p.currentFrame}/${p.totalFrames} frames · ${p.fps} fps · ${p.elapsed}s elapsed`;

      if (p.status === 'done') {
        clearInterval(this.pollInterval);
        document.getElementById('renderStatus').textContent = '✅ Render complete!';
        document.getElementById('renderDetails').innerHTML = `<a href="${p.outputUrl}" target="_blank" style="color:var(--accent)">Download Video</a>`;
        document.getElementById('renderModalFooter').innerHTML = `<button class="secondary" onclick="App.closeRenderModal()">Close</button><a href="${p.outputUrl}" download class="primary">⬇ Download</a>`;
        Utils.toast('Render complete!', 'success');
      } else if (p.status === 'error') {
        clearInterval(this.pollInterval);
        document.getElementById('renderStatus').textContent = '❌ Render failed: ' + (p.error || 'Unknown');
      }
    } catch (e) { /* retry */ }
  },

  cancelRender() {
    if (this.pollInterval) clearInterval(this.pollInterval);
    fetch('/api/render/cancel', { method: 'POST' });
    document.getElementById('renderModal').classList.add('hidden');
  },
};
