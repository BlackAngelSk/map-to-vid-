/* ═══════════════════════════════════════════════════════════
   drawing-tools.js — Polygon drawing, freehand, brush, select
   ═══════════════════════════════════════════════════════════ */
// @ts-nocheck
"use strict";

window.DrawingTools = {
  isDrawing: false, currentPoints: [], selectedFeatureId: null,
  freehandPoints: [], isFreehanding: false,

  setTool(tool) {
    this.cancelDraw(); this.deselectAll();
    State.activeTool = tool;
    const cursor = document.getElementById('drawCursor');
    cursor.className = 'draw-cursor' + (tool === 'brush' ? ' brush' : '');
    const isDraw = ['polygon','freehand','brush','arrow','pin','text'].includes(tool);
    cursor.classList.toggle('visible', isDraw);
    if (MapManager.map) { MapManager.map.dragPan = !isDraw || tool === 'brush'; }
    document.getElementById('statusTool').textContent = `Tool: ${tool.charAt(0).toUpperCase()+tool.slice(1)}`;
  },

  handleMouseMove(e) {
    const cursor = document.getElementById('drawCursor');
    const rect = document.getElementById('map').getBoundingClientRect();
    cursor.style.left = (e.clientX - rect.left) + 'px';
    cursor.style.top = (e.clientY - rect.top) + 'px';
    if (State.activeTool === 'polygon' && this.isDrawing) {
      this.updateDrawingPreview(MapManager.map.unproject([e.clientX - rect.left, e.clientY - rect.top]));
    }
    if (State.activeTool === 'freehand' && this.isFreehanding) {
      const ll = MapManager.map.unproject([e.clientX - rect.left, e.clientY - rect.top]);
      this.freehandPoints.push([ll.lng, ll.lat]); this.updateFreehandPreview();
    }
    if (State.activeTool === 'brush' && e.buttons === 1) {
      this.brushPaint(MapManager.map.unproject([e.clientX - rect.left, e.clientY - rect.top]));
    }
  },

  handleMapClick(e) {
    const t = State.activeTool;
    if (t === 'polygon') this.addPolygonPoint(e.lngLat);
    else if (t === 'freehand') this.startFreehand(e.lngLat);
    else if (t === 'brush') this.brushPaint(e.lngLat);
    else if (t === 'arrow') Annotations.handleArrowClick(e.lngLat);
    else if (t === 'pin') Annotations.addPin(e.lngLat);
    else if (t === 'text') Annotations.addText(e.lngLat);
    else if (t === 'select') this.selectAtPoint(e.point);
  },

  selectAtPoint(point) {
    const layers = State.layers.filter(l => l.visible).map(l => `fill-${l.id}`);
    if (!MapManager.map || !layers.length) return;
    const features = MapManager.map.queryRenderedFeatures(point, { layers });
    if (features.length > 0) this.selectFeature(features[0].properties?.id);
    else this.deselectAll();
  },

  handleDblClick() { if (State.activeTool === 'polygon' && this.isDrawing) this.finishPolygon(); },
  handleKeyDown(e) {
    if (e.key === 'Escape') this.cancelDraw();
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedFeatureId) {
      Data.removeFeature(this.selectedFeatureId); this.selectedFeatureId = null; MapManager.updateSources();
    }
  },

  addPolygonPoint(lngLat) {
    this.currentPoints.push([lngLat.lng, lngLat.lat]);
    this.isDrawing = true;
    this.updateDrawingPreview(lngLat);
  },

  updateDrawingPreview(hover) {
    const pts = this.currentPoints.slice();
    if (hover) pts.push([hover.lng, hover.lat]);
    if (pts.length < 2) { MapManager.updateDrawingSource({ type: 'FeatureCollection', features: pts.length === 1 ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: pts[0] }, properties: {} }] : [] }); return; }
    MapManager.updateDrawingSource({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} }] });
  },

  finishPolygon() {
    if (this.currentPoints.length < 3) { this.cancelDraw(); return; }
    const coords = [...this.currentPoints, this.currentPoints[0]];
    Data.addFeatureToKeyframe({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] }, properties: { layer_id: State.activeLayerId } });
    this.cancelDraw(); MapManager.updateSources(); Utils.toast('Polygon added', 'success');
  },

  cancelDraw() { this.isDrawing = false; this.currentPoints = []; this.freehandPoints = []; this.isFreehanding = false; MapManager.updateDrawingSource(null); },

  /** Handle mouseup on the map element — finish freehand drawing if active. */
  handleMapMouseUp(e) {
    if (State.activeTool === 'freehand' && this.isFreehanding) {
      this.finishFreehand();
    }
    if (State.activeTool === 'brush') {
      // Brush painting is handled via mousemove, nothing to do on mouseup
    }
  },

  /** Handle mousedown on the map — used for select tool highlighting. */
  handleMapMouseDown(e) {
    // Reserved for future drag-to-select / move functionality
  },

  startFreehand(ll) { this.freehandPoints = [[ll.lng, ll.lat]]; this.isFreehanding = true; },

  updateFreehandPreview() {
    if (this.freehandPoints.length < 3) return;
    MapManager.updateDrawingSource({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...this.freehandPoints, this.freehandPoints[0]]] }, properties: {} }] });
  },

  finishFreehand() {
    this.isFreehanding = false;
    if (this.freehandPoints.length < 3) { this.cancelDraw(); return; }
    const step = Math.max(1, Math.floor(this.freehandPoints.length / 50));
    const simplified = [];
    for (let i = 0; i < this.freehandPoints.length; i += step) simplified.push(this.freehandPoints[i]);
    simplified.push(simplified[0]);
    if (simplified.length < 4) { this.cancelDraw(); return; }
    Data.addFeatureToKeyframe({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [simplified] }, properties: { layer_id: State.activeLayerId } });
    this.cancelDraw(); MapManager.updateSources(); Utils.toast('Freehand polygon added', 'success');
  },

  brushPaint(ll) {
    if (!ll) return;
    const r = 0.01 / Math.pow(2, State.project.zoom - 5);
    const pts = []; for (let i = 0; i < 16; i++) { const a = (i/16)*Math.PI*2; pts.push([ll.lng+Math.cos(a)*r, ll.lat+Math.sin(a)*r]); }
    pts.push(pts[0]);
    Data.addFeatureToKeyframe({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: { layer_id: State.activeLayerId } });
    MapManager.updateSources();
  },

  selectFeature(id) { this.selectedFeatureId = id; Utils.toast('Feature selected', 'info', 1000); },
  deselectAll() { this.selectedFeatureId = null; },
};
