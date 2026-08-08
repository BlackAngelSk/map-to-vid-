/* ═══════════════════════════════════════════════════════════
   utils.js — Shared utility functions
   ═══════════════════════════════════════════════════════════ */
// @ts-nocheck
"use strict";
window.Utils = {
  /** Generate a unique ID */
  uid() { return 'f_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); },

  /** Deep clone an object */
  clone(obj) { return JSON.parse(JSON.stringify(obj)); },

  /** Debounce a function */
  debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; },

  /** Easing: ease-in-out cubic */
  easeInOut(t) { return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2; },

  /** Linear interpolation */
  lerp(a, b, t) { return a + (b - a) * t; },

  /** Format date string like "1 MAY" */
  formatDate(d) { return d || '1 JAN'; },

  /** Show a toast notification */
  toast(msg, type = 'info', duration = 3000) {
    const c = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 300); }, duration);
  },

  /** Get current keyframe data from state */
  getCurrentKeyframe() {
    const s = window.State;
    if (!s || !s.timeline.length) return null;
    return s.timeline[s.activeKeyframeIndex] || s.timeline[0];
  },

  /** Count total features in current keyframe */
  countFeatures() {
    const kf = this.getCurrentKeyframe();
    if (!kf || !kf.polygons) return 0;
    const fc = kf.polygons;
    return fc.features ? fc.features.length : 0;
  }
};
