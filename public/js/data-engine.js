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
    try {
      const text = await file.text();
      const isKml = file.name.toLowerCase().endsWith('.kml');
      const geojson = isKml ? this.parseKmlBrowser(text) : JSON.parse(text);
      const kf = Utils.getCurrentKeyframe();
      if (kf && geojson.features && geojson.features.length > 0) {
        geojson.features.forEach(f => {
          if(!f.properties) f.properties={};
          f.properties.layer_id = State.activeLayerId;
          f.properties.id = f.properties.id||Utils.uid();
          kf.polygons.features.push(f);
        });
        Utils.toast(`Imported ${geojson.features.length} features from ${isKml ? 'KML' : 'GeoJSON'}`,'success');
        if(window.MapManager) MapManager.updateSources();
      } else {
        Utils.toast('No polygon features found in file','error');
      }
    } catch(e) { Utils.toast('Import failed: '+e.message,'error'); }
    event.target.value = '';
  },

  /** Parse KML in-browser using native DOMParser. */
  parseKmlBrowser(kmlText) {
    const doc = new DOMParser().parseFromString(kmlText, 'application/xml');
    const features = [];
    for (const pm of doc.querySelectorAll('Placemark')) {
      const name = (pm.querySelector('name')?.textContent || '').trim();
      const style = this._extractKmlStyleEl(pm);
      const allPolygons = [...pm.querySelectorAll('Polygon')];
      const mg = pm.querySelector('MultiGeometry');
      if (mg) allPolygons.push(...mg.querySelectorAll('Polygon'));
      for (const poly of allPolygons) {
        const geom = this._extractKmlPolygonEl(poly);
        if (geom) features.push({ type:'Feature', properties:{ name, ...style }, geometry: geom });
      }
    }
    return { type:'FeatureCollection', features };
  },
  _extractKmlStyleEl(pm) {
    const r = {};
    const s = pm.querySelector('Style'); if (!s) return r;
    const ps = s.querySelector('PolyStyle');
    if (ps) { const c = ps.querySelector('color'); if (c) { const p = this._kmlColor(c.textContent.trim()); if(p) { r.fill_color=p.color; r.fill_opacity=p.opacity; } } }
    const ls = s.querySelector('LineStyle');
    if (ls) { const c = ls.querySelector('color'); if (c) { const p = this._kmlColor(c.textContent.trim()); if(p) r.stroke_color=p.color; }
      const w = ls.querySelector('width'); if (w) { const v=parseFloat(w.textContent); if(!isNaN(v)&&v>0) r.stroke_width=v; } }
    return r;
  },
  _extractKmlPolygonEl(poly) {
    const rings = [];
    const outer = poly.querySelector('outerBoundaryIs coordinates');
    if (outer) { const ring = this._parseKmlCoords(outer.textContent); if(ring.length>=4) rings.push(ring); }
    for (const inner of poly.querySelectorAll('innerBoundaryIs coordinates')) { const ring = this._parseKmlCoords(inner.textContent); if(ring.length>=4) rings.push(ring); }
    if (rings.length===0) return null;
    return { type:'Polygon', coordinates: rings };
  },
  _parseKmlCoords(raw) {
    const coords = [];
    for (const pair of raw.trim().replace(/\s+/g,' ').split(' ')) {
      const p = pair.split(',');
      if (p.length>=2) { const lng=parseFloat(p[0]),lat=parseFloat(p[1]); if(!isNaN(lng)&&!isNaN(lat)) coords.push([lng,lat]); }
    }
    if (coords.length>=3) { const f=coords[0],l=coords[coords.length-1]; if(f[0]!==l[0]||f[1]!==l[1]) coords.push([f[0],f[1]]); }
    return coords;
  },
  _kmlColor(kc) {
    if (!kc || kc.length<8) return null;
    const a=parseInt(kc.substring(0,2),16),b=parseInt(kc.substring(2,4),16),g=parseInt(kc.substring(4,6),16),r=parseInt(kc.substring(6,8),16);
    if(isNaN(r)||isNaN(g)||isNaN(b)||isNaN(a)) return null;
    return { color:'#'+[r,g,b].map(c=>c.toString(16).padStart(2,'0')).join(''), opacity:Math.round((a/255)*100)/100 };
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
