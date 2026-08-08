/* ═══════════════════════════════════════════════════════════
   map-manager.js — MapLibre GL JS initialization & controls
   ═══════════════════════════════════════════════════════════ */
// @ts-nocheck
"use strict";

const MAP_STYLES = {
  dark: 'https://tiles.openfreemap.org/styles/liberty',
  light: 'https://tiles.openfreemap.org/styles/bright',
  satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  streets: 'https://tiles.openfreemap.org/styles/positron',
  topo: 'https://tiles.openfreemap.org/styles/liberty',
};

window.MapManager = {
  map: null,

  init() {
    const s = State.project;
    this.map = new maplibregl.Map({
      container: 'map', center: s.map_center, zoom: s.zoom,
      pitch: s.pitch, bearing: s.bearing,
      style: this.getStyleUrl('dark'), preserveDrawingBuffer: true, maxPitch: 60,
    });
    this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    this.map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
    this.map.on('load', () => { this.setupSources(); this.updateSources(); });
    this.map.on('move', Utils.debounce(() => {
      const c = this.map.getCenter(), z = this.map.getZoom();
      State.project.map_center = [c.lng, c.lat]; State.project.zoom = z;
      const ze = document.getElementById('statusZoom'); if(ze) ze.textContent = `Zoom: ${z.toFixed(1)}`;
      const ce = document.getElementById('statusCoords'); if(ce) ce.textContent = `${Math.abs(c.lat).toFixed(2)}°${c.lat>=0?'N':'S'}, ${Math.abs(c.lng).toFixed(2)}°${c.lng>=0?'E':'W'}`;
    }, 100));
  },

  getStyleUrl(name) {
    if (name === 'satellite') {
      return { version: 8, sources: { esri: { type: 'raster', tiles: [MAP_STYLES.satellite], tileSize: 256 } }, layers: [{ id: 'esri', type: 'raster', source: 'esri' }] };
    }
    return MAP_STYLES[name] || MAP_STYLES.dark;
  },

  setStyle(name) {
    const c = this.map.getCenter(), z = this.map.getZoom(), p = this.map.getPitch(), b = this.map.getBearing();
    this.map.setStyle(this.getStyleUrl(name));
    this.map.once('style.load', () => { this.map.setCenter(c); this.map.setZoom(z); this.map.setPitch(p); this.map.setBearing(b); this.setupSources(); this.updateSources(); });
  },

  setupSources() {
    if (this.map.getSource('polygons')) return;
    this.map.addSource('polygons', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    this.map.addSource('drawing', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    this.map.addSource('annotations', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    State.layers.forEach(layer => this.addMapLayer(layer));
    this.map.addLayer({ id: 'drawing-fill', type: 'fill', source: 'drawing', paint: { 'fill-color': '#58a6ff', 'fill-opacity': 0.3 } });
    this.map.addLayer({ id: 'drawing-line', type: 'line', source: 'drawing', paint: { 'line-color': '#58a6ff', 'line-width': 2 } });
    this.map.addLayer({ id: 'annotation-fill', type: 'fill', source: 'annotations', paint: { 'fill-color': '#f85149', 'fill-opacity': 0.3 } });
    this.map.addLayer({ id: 'annotation-line', type: 'line', source: 'annotations', paint: { 'line-color': '#f85149', 'line-width': 2, 'line-dasharray': [2, 1] } });
  },

  addMapLayer(layer) {
    if (this.map.getLayer(`fill-${layer.id}`)) return;
    this.map.addLayer({ id: `fill-${layer.id}`, type: 'fill', source: 'polygons', paint: { 'fill-color': layer.fill_color, 'fill-opacity': layer.opacity }, filter: ['==', ['get', 'layer_id'], layer.id] });
    this.map.addLayer({ id: `line-${layer.id}`, type: 'line', source: 'polygons', paint: { 'line-color': layer.stroke_color, 'line-width': layer.stroke_width }, filter: ['==', ['get', 'layer_id'], layer.id] });
  },

  removeMapLayer(layerId) {
    if (this.map.getLayer(`fill-${layerId}`)) this.map.removeLayer(`fill-${layerId}`);
    if (this.map.getLayer(`line-${layerId}`)) this.map.removeLayer(`line-${layerId}`);
  },

  updateLayerStyle(layer) {
    if (this.map.getLayer(`fill-${layer.id}`)) { this.map.setPaintProperty(`fill-${layer.id}`, 'fill-color', layer.fill_color); this.map.setPaintProperty(`fill-${layer.id}`, 'fill-opacity', layer.opacity); }
    if (this.map.getLayer(`line-${layer.id}`)) { this.map.setPaintProperty(`line-${layer.id}`, 'line-color', layer.stroke_color); this.map.setPaintProperty(`line-${layer.id}`, 'line-width', layer.stroke_width); }
  },

  updateSources() {
    const kf = Utils.getCurrentKeyframe();
    if (!kf || !this.map.getSource('polygons')) return;
    this.map.getSource('polygons')?.setData(kf.polygons || { type: 'FeatureCollection', features: [] });
    const annFeatures = State.annotations.map(a => ({ type: 'Feature', geometry: a.geometry, properties: a.properties || {} }));
    this.map.getSource('annotations')?.setData({ type: 'FeatureCollection', features: annFeatures });
    const fc = kf.polygons?.features?.length || 0;
    const el = document.getElementById('statusFeatures'); if (el) el.textContent = `${fc} feature${fc !== 1 ? 's' : ''}`;
  },

  updateDrawingSource(geojson) {
    if (!this.map.getSource('drawing')) return;
    this.map.getSource('drawing')?.setData(geojson || { type: 'FeatureCollection', features: [] });
  },

  captureFrame() { return this.map.getCanvas().toDataURL('image/png'); },
};
