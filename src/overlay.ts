// ──────────────────────────────────────────────
// UI Overlay – Date & timestamp HUD rendered
// in the top-left corner of each frame.
// ──────────────────────────────────────────────

import type { CanvasRenderingContext2D } from 'canvas';

export interface OverlayConfig {
  dateDisplay: string;    // e.g. "1 MAY"
  timeDisplay: string;    // e.g. "24:00:00"
  titleDisplay?: string;  // optional project title
}

/**
 * Draw the date/time overlay in the top-left corner.
 * White bold text with a dark semi-transparent backdrop panel.
 */
export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  config: OverlayConfig,
  canvasW: number,
  canvasH: number,
): void {
  ctx.save();

  // ── Scale fonts relative to canvas height ──
  const scaleFactor = canvasH / 1080;
  const mainFontSize = Math.round(48 * scaleFactor);
  const subFontSize = Math.round(28 * scaleFactor);
  const titleFontSize = Math.round(20 * scaleFactor);
  const padX = Math.round(24 * scaleFactor);
  const padY = Math.round(16 * scaleFactor);
  const lineHeight = Math.round(12 * scaleFactor);

  // ── Measure text ──
  const mainFont = `bold ${mainFontSize}px "Noto Sans", "Inter", "Montserrat", Arial, sans-serif`;
  const subFont = `600 ${subFontSize}px "Noto Sans", "Inter", "Montserrat", Arial, sans-serif`;

  ctx.font = mainFont;
  const mainMetrics = ctx.measureText(config.dateDisplay);
  const mainWidth = mainMetrics.width;
  const mainHeight = mainFontSize;

  ctx.font = subFont;
  const subMetrics = ctx.measureText(config.timeDisplay);
  const subWidth = subMetrics.width;

  const maxTextWidth = Math.max(mainWidth, subWidth);
  const totalContentHeight = mainHeight + lineHeight + subFontSize;

  // ── Draw backdrop panel ──
  const panelX = padX;
  const panelY = padY;
  const panelW = maxTextWidth + padX * 2;
  const panelH = totalContentHeight + padY * 2;
  const cornerRadius = Math.round(8 * scaleFactor);

  ctx.globalAlpha = 0.75;
  ctx.fillStyle = '#1a1a1a';
  roundRect(ctx, panelX, panelY, panelW, panelH, cornerRadius);
  ctx.fill();

  // ── Draw main date text ──
  ctx.globalAlpha = 1;
  ctx.font = mainFont;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = Math.round(4 * scaleFactor);
  ctx.shadowOffsetX = Math.round(1 * scaleFactor);
  ctx.shadowOffsetY = Math.round(1 * scaleFactor);
  ctx.fillText(config.dateDisplay, panelX + padX, panelY + padY);

  // ── Draw time text ──
  ctx.font = subFont;
  ctx.fillStyle = '#CCCCCC';
  const timeY = panelY + padY + mainHeight + lineHeight;
  ctx.fillText(config.timeDisplay, panelX + padX, timeY);

  // ── Draw optional title ──
  if (config.titleDisplay) {
    ctx.font = `${titleFontSize}px "Noto Sans", "Inter", "Montserrat", Arial, sans-serif`;
    ctx.fillStyle = '#AAAAAA';
    const titleY = timeY + subFontSize + Math.round(8 * scaleFactor);
    ctx.fillText(config.titleDisplay, panelX + padX, titleY);
  }

  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  ctx.restore();
}

/** Draw a rounded rectangle path */
function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
