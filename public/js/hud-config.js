/* ═══════════════════════════════════════════════════════════
   hud-config.js — HUD overlay positioning & configuration
   ═══════════════════════════════════════════════════════════ */
// @ts-nocheck
"use strict";

window.HUD = {
  setPosition(pos) {
    State.hud.position = pos;
    const overlay = document.getElementById('hudOverlay');
    const legend = document.getElementById('hudLegend');
    ['pos-top-left','pos-top-right','pos-bottom-left','pos-bottom-right'].forEach(c => { overlay.classList.remove(c); legend.classList.remove(c); });
    overlay.classList.add('pos-' + pos);
    legend.classList.add('pos-' + pos);
  },

  update() {
    const ts = document.getElementById('hudShowTimestamp')?.checked ?? true;
    const lg = document.getElementById('hudShowLegend')?.checked ?? true;
    const tt = document.getElementById('hudShowTitle')?.checked ?? true;
    State.hud.show_timestamp = ts; State.hud.show_legend = lg; State.hud.show_title = tt;
    document.getElementById('hudOverlay').style.display = ts ? 'block' : 'none';
    document.getElementById('hudDate').style.display = ts ? 'block' : 'none';
    document.getElementById('hudTime').style.display = ts ? 'block' : 'none';
    document.getElementById('hudTitle').style.display = tt ? 'block' : 'none';
    document.getElementById('hudLegend').style.display = lg ? 'block' : 'none';
    this.renderLegend();
  },

  renderLegend() {
    const el = document.getElementById('hudLegend');
    el.innerHTML = State.layers.map(l => `<div class="legend-item"><span class="legend-swatch" style="background:${l.fill_color}"></span>${l.name}</div>`).join('');
  },

  init() {
    this.setPosition(State.hud.position);
    this.update();
    document.getElementById('projectTitle').addEventListener('input', (e) => {
      State.project.title = e.target.value;
      document.getElementById('hudTitle').textContent = e.target.value;
    });
  },
};
