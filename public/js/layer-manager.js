/* ═══════════════════════════════════════════════════════════
   layer-manager.js — Layer CRUD, styling, categories
   ═══════════════════════════════════════════════════════════ */
// @ts-nocheck
"use strict";

window.Layers = {
  render() {
    const list = document.getElementById('layerList'); if (!list) return;
    list.innerHTML = '';
    State.layers.forEach(l => {
      const d = document.createElement('div'); d.className = 'layer-item' + (l.id === State.activeLayerId ? ' active' : '');
      d.innerHTML = `<div class="swatch" style="background:${l.fill_color}"></div><div class="name">${l.name}</div><div class="actions"><button onclick="event.stopPropagation();Layers.toggleVis('${l.id}')">👁</button><button class="del" onclick="event.stopPropagation();Layers.removeLayer('${l.id}')">✕</button></div>`;
      d.onclick = () => this.selectLayer(l.id); list.appendChild(d);
    });
  },
  selectLayer(id) { State.activeLayerId = id; this.render(); const l = State.layers.find(x => x.id === id); if (l) this.showEditor(l); },
  showEditor(l) {
    document.getElementById('layerStyleEditor').style.display = 'block';
    document.getElementById('layerFill').value = l.fill_color; document.getElementById('layerStroke').value = l.stroke_color;
    document.getElementById('layerOpacity').value = l.opacity; document.getElementById('strokeWidth').value = l.stroke_width;
    document.getElementById('opacityVal').textContent = l.opacity; document.getElementById('strokeVal').textContent = l.stroke_width;
  },
  addLayer() {
    const fills = ['#e53e3e','#ed8936','#3b82f6','#6b7280','#8b5cf6','#10b981'];
    const strokes = ['#9b2c2c','#c05621','#1d4ed8','#4b5563','#6d28d9','#065f46'];
    const i = State.layers.length % fills.length;
    const id = 'layer_' + Utils.uid();
    const l = { id, name: 'Layer ' + (State.layers.length + 1), fill_color: fills[i], stroke_color: strokes[i], stroke_width: 2, opacity: 0.6, visible: true };
    State.layers.push(l); if (MapManager.map) MapManager.addMapLayer(l);
    this.render(); this.selectLayer(id); Utils.toast('Layer added', 'success');
  },
  removeLayer(id) {
    if (State.layers.length <= 1) { Utils.toast('Need at least 1 layer', 'error'); return; }
    State.layers = State.layers.filter(l => l.id !== id); if (MapManager.map) MapManager.removeMapLayer(id);
    if (State.activeLayerId === id) State.activeLayerId = State.layers[0]?.id; this.render();
  },
  toggleVis(id) {
    const l = State.layers.find(x => x.id === id); if (!l) return; l.visible = !l.visible;
    if (MapManager.map) { const v = l.visible ? 'visible' : 'none'; MapManager.map.setLayoutProperty(`fill-${id}`, 'visibility', v); MapManager.map.setLayoutProperty(`line-${id}`, 'visibility', v); }
    this.render();
  },
  updateActiveStyle() {
    const l = State.layers.find(x => x.id === State.activeLayerId); if (!l) return;
    l.fill_color = document.getElementById('layerFill').value; l.stroke_color = document.getElementById('layerStroke').value;
    l.opacity = parseFloat(document.getElementById('layerOpacity').value); l.stroke_width = parseFloat(document.getElementById('strokeWidth').value);
    document.getElementById('opacityVal').textContent = l.opacity.toFixed(2); document.getElementById('strokeVal').textContent = l.stroke_width;
    if (MapManager.map) MapManager.updateLayerStyle(l); this.render();
  },
  setStyle(name, el) {
    MapManager.setStyle(name);
    document.querySelectorAll('#styleSelector .style-option').forEach(o => o.classList.remove('active')); el.classList.add('active');
  },

  buildPropsPanel() {
    return `
    <div class="panel-section"><div class="panel-header" onclick="App.toggleSection(this)"><h3>🗺 Map Style</h3><span class="toggle">▼</span></div>
    <div class="panel-body"><div class="style-selector" id="styleSelector">
      <div class="style-option active" onclick="Layers.setStyle('dark',this)">Dark</div>
      <div class="style-option" onclick="Layers.setStyle('light',this)">Light</div>
      <div class="style-option" onclick="Layers.setStyle('satellite',this)">Satellite</div>
      <div class="style-option" onclick="Layers.setStyle('streets',this)">Streets</div>
      <div class="style-option" onclick="Layers.setStyle('topo',this)">Topo</div>
    </div></div></div>
    <div class="panel-section"><div class="panel-header" onclick="App.toggleSection(this)"><h3>⚙ Settings</h3><span class="toggle">▼</span></div>
    <div class="panel-body">
      <div class="form-grid cols-2">
        <div class="form-row"><label>Resolution</label><select id="cfgResolution" onchange="State.project.resolution=this.value"><option value="1920x1080">1920×1080</option><option value="3840x2160">3840×2160</option><option value="1080x1920">1080×1920</option></select></div>
        <div class="form-row"><label>FPS</label><select id="cfgFps" onchange="State.project.frame_rate=+this.value"><option value="30">30</option><option value="60" selected>60</option></select></div>
      </div>
      <div class="form-row"><label>Seconds/Day: <span id="spdVal" style="color:var(--accent)">1.5</span></label>
        <input id="cfgSpd" type="range" min="0.5" max="5" step="0.1" value="1.5" oninput="document.getElementById('spdVal').textContent=this.value;State.project.seconds_per_day=+this.value"></div>
    </div></div>
    <div class="panel-section"><div class="panel-header" onclick="App.toggleSection(this)"><h3>🎨 Layers</h3><span class="toggle">▼</span></div>
    <div class="panel-body"><div class="layer-list" id="layerList"></div>
      <button class="secondary" style="width:100%;justify-content:center" onclick="Layers.addLayer()">+ Add Layer</button>
      <div id="layerStyleEditor" style="margin-top:10px;display:none">
        <div class="form-grid cols-2"><div class="form-row"><label>Fill</label><input type="color" id="layerFill" onchange="Layers.updateActiveStyle()"></div><div class="form-row"><label>Stroke</label><input type="color" id="layerStroke" onchange="Layers.updateActiveStyle()"></div></div>
        <div class="form-row"><label>Opacity: <span id="opacityVal">0.6</span></label><input id="layerOpacity" type="range" min="0" max="1" step="0.05" value="0.6" oninput="Layers.updateActiveStyle()"></div>
        <div class="form-row"><label>Stroke Width: <span id="strokeVal">2</span></label><input id="strokeWidth" type="range" min="0" max="10" step="0.5" value="2" oninput="Layers.updateActiveStyle()"></div>
      </div></div></div>
    <div class="panel-section"><div class="panel-header" onclick="App.toggleSection(this)"><h3>📺 HUD</h3><span class="toggle">▼</span></div>
    <div class="panel-body">
      <div class="form-row"><label>Position</label><select id="hudPosition" onchange="HUD.setPosition(this.value)"><option value="top-left">Top Left</option><option value="top-right">Top Right</option><option value="bottom-left">Bottom Left</option><option value="bottom-right">Bottom Right</option></select></div>
      <div class="form-grid cols-2"><div class="form-row"><label><input type="checkbox" id="hudShowTimestamp" checked onchange="HUD.update()"> Timestamp</label></div><div class="form-row"><label><input type="checkbox" id="hudShowLegend" checked onchange="HUD.update()"> Legend</label></div></div>
      <div class="form-row"><label><input type="checkbox" id="hudShowTitle" checked onchange="HUD.update()"> Title</label></div>
    </div></div>
    <div class="panel-section"><div class="panel-header" onclick="App.toggleSection(this)"><h3>📦 Data</h3><span class="toggle">▼</span></div>
    <div class="panel-body">
      <button class="secondary" style="width:100%;justify-content:center;margin-bottom:6px" onclick="Data.uploadFile()">⬆ Upload GeoJSON / KML</button>
      <button class="secondary" style="width:100%;justify-content:center" onclick="App.exportGeoJSON()">⬇ Export Keyframe</button>
    </div></div>`;
  },
};
