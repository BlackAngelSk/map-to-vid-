/* ═══════════════════════════════════════════════════════════
   data-engine.js — Project state management & data operations
   ═══════════════════════════════════════════════════════════ */
// @ts-nocheck
"use strict";

window.State = {
  project: {
    title: 'Frontline Update', resolution: '1920x1080', frame_rate: 60,
    seconds_per_day: 1.5, map_center: [36.93, 50.29],
    zoom: 11, pitch: 0, bearing: 0,
  },
  hud: { position: 'top-left', show_timestamp: true, show_legend: true, show_title: true, watermark_url: '' },
  layers: [
    { id: 'controlled', name: 'Controlled Territory', fill_color: '#e53e3e', stroke_color: '#9b2c2c', stroke_width: 2, opacity: 0.6, visible: true },
    { id: 'contested', name: 'Contested Zone', fill_color: '#ed8936', stroke_color: '#c05621', stroke_width: 1.5, opacity: 0.5, visible: true },
  ],
  timeline: [],
  annotations: [],
  activeKeyframeIndex: 0,
  activeTool: 'select',
  activeLayerId: 'controlled',
  isPlaying: false,
  playSpeed: 1.5,
};

window.Data = {
  createKeyframe(dateDisplay, timeDisplay) {
    return {
      id: Utils.uid(),
      date_display: dateDisplay || `Day ${State.timeline.length + 1}`,
      time_display: timeDisplay || '24:00:00',
      polygons: { type: 'FeatureCollection', features: [] },
    };
  },
  initDefault() {
    State.timeline = [
      this.createKeyframe('1 MAY', '24:00:00'),
      this.createKeyframe('2 MAY', '24:00:00'),
    ];
    State.activeKeyframeIndex = 0;
  },
  toProjectJSON() {
    return {
      project_info: { title: State.project.title, aspect_ratio: '16:9', resolution: State.project.resolution, frame_rate: State.project.frame_rate, seconds_per_day: State.project.seconds_per_day },
      map_view: { center: State.project.map_center, zoom: State.project.zoom, pitch: State.project.pitch, bearing: State.project.bearing },
      hud_settings: Utils.clone(State.hud),
      layers: Utils.clone(State.layers),
      timeline: Utils.clone(State.timeline),
      annotations: Utils.clone(State.annotations),
    };
  },
  fromProjectJSON(json) {
    if (json.project_info) { Object.assign(State.project, { title: json.project_info.title||'Untitled', resolution: json.project_info.resolution||'1920x1080', frame_rate: json.project_info.frame_rate||60, seconds_per_day: json.project_info.seconds_per_day||1.5 }); }
    if (json.map_view) { Object.assign(State.project, { map_center: json.map_view.center||[36.93,50.29], zoom: json.map_view.zoom||11, pitch: json.map_view.pitch||0, bearing: json.map_view.bearing||0 }); }
    if (json.hud_settings) Object.assign(State.hud, json.hud_settings);
    if (json.layers) State.layers = json.layers;
    if (json.timeline) { State.timeline = json.timeline.map(kf => ({ id: kf.id||Utils.uid(), date_display: kf.date_display||'Day', time_display: kf.time_display||'24:00:00', polygons: kf.polygons||{type:'FeatureCollection',features:[]} })); }
    if (json.annotations) State.annotations = json.annotations;
    State.activeKeyframeIndex = Math.min(State.activeKeyframeIndex, Math.max(0, State.timeline.length - 1));
  },
  async saveToServer() {
    const id = State.project.title.replace(/[^a-zA-Z0-9 ]/g,'').replace(/\s+/g,'_').toLowerCase();
    try { await fetch(`/api/projects/${id}`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(this.toProjectJSON()) }); Utils.toast('Project saved','success'); }
    catch(e) { Utils.toast('Save failed: '+e.message,'error'); }
  },
  async loadProjectList() {
    try { const r = await fetch('/api/projects'); const p = await r.json(); const s = document.getElementById('projectSelect'); s.innerHTML = '<option value="">— Load Project —</option>'; p.forEach(x => { s.innerHTML += `<option value="${x.id}">${x.title}</option>`; }); } catch(e) {}
  },
  async loadFromServer(id) {
    try { const r = await fetch(`/api/projects/${id}`); const j = await r.json(); this.fromProjectJSON(j); Utils.toast('Project loaded','success'); return true; }
    catch(e) { Utils.toast('Load failed: '+e.message,'error'); return false; }
  },
  uploadFile() { document.getElementById('geojsonFileInput').click(); },
  async handleFileUpload(event) {
    const file = event.target.files[0]; if (!file) return;
    try { const geojson = JSON.parse(await file.text()); const kf = Utils.getCurrentKeyframe();
      if (kf && geojson.features) { geojson.features.forEach(f => { if(!f.properties) f.properties={}; f.properties.layer_id = State.activeLayerId; f.properties.id = f.properties.id||Utils.uid(); kf.polygons.features.push(f); });
        Utils.toast(`Imported ${geojson.features.length} features`,'success'); if(window.MapManager) MapManager.updateSources(); }
    } catch(e) { Utils.toast('Invalid GeoJSON: '+e.message,'error'); }
    event.target.value = '';
  },
  addFeatureToKeyframe(feature) {
    const kf = Utils.getCurrentKeyframe(); if(!kf) return;
    if(!feature.properties) feature.properties={};
    feature.properties.layer_id = feature.properties.layer_id || State.activeLayerId;
    feature.properties.id = feature.properties.id || Utils.uid();
    kf.polygons.features.push(feature);
  },
  removeFeature(featureId) {
    const kf = Utils.getCurrentKeyframe(); if(!kf) return;
    kf.polygons.features = kf.polygons.features.filter(f => f.properties?.id !== featureId);
  },
};
