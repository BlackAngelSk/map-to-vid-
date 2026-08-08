/* ═══════════════════════════════════════════════════════════
   annotation-tools.js — Arrows, pins, text labels on map
   ═══════════════════════════════════════════════════════════ */
// @ts-nocheck
"use strict";

window.Annotations = {
  arrowStart: null,

  addPin(lngLat) {
    const label = prompt('Pin label:', 'Pin');
    if (label === null) return;
    State.annotations.push({
      id: Utils.uid(),
      geometry: { type: 'Point', coordinates: [lngLat.lng, lngLat.lat] },
      properties: { type: 'pin', label, color: '#f85149' },
    });
    MapManager.updateSources();
    Utils.toast('Pin added', 'success');
  },

  addText(lngLat) {
    const text = prompt('Text label:', 'Label');
    if (text === null) return;
    State.annotations.push({
      id: Utils.uid(),
      geometry: { type: 'Point', coordinates: [lngLat.lng, lngLat.lat] },
      properties: { type: 'text', label: text, color: '#ffffff' },
    });
    MapManager.updateSources();
    Utils.toast('Text label added', 'success');
  },

  handleArrowClick(lngLat) {
    if (!this.arrowStart) {
      this.arrowStart = [lngLat.lng, lngLat.lat];
      Utils.toast('Click to set arrow end', 'info', 1500);
    } else {
      const end = [lngLat.lng, lngLat.lat];
      State.annotations.push({
        id: Utils.uid(),
        geometry: { type: 'LineString', coordinates: [this.arrowStart, end] },
        properties: { type: 'arrow', color: '#f85149' },
      });
      this.arrowStart = null;
      MapManager.updateSources();
      Utils.toast('Arrow added', 'success');
    }
  },

  removeAnnotation(id) {
    State.annotations = State.annotations.filter(a => a.id !== id);
    MapManager.updateSources();
  },
};
