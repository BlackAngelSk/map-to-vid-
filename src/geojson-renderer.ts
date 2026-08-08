// ──────────────────────────────────────────────
// GeoJSON Renderer – Draws styled polygons
// onto a node-canvas from InterpolatedFeatures.
// ──────────────────────────────────────────────

import type { CanvasRenderingContext2D } from 'canvas';
import { geoToPixel } from './projection.js';
import type { InterpolatedFeature } from './interpolator.js';

export interface RenderedLayerStyle {
  layerId: string;
  fillColor: string;
  opacity: number;
  strokeColor: string;
  stroke_width: number;
}

/**
 * Draw a single ring of coordinates onto the canvas context.
 * Converts each [lng, lat] to pixel coordinates.
 */
function drawRing(
  ctx: CanvasRenderingContext2D,
  ring: number[][],
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): void {
  if (ring.length < 3) return;

  const first = geoToPixel(ring[0][1], ring[0][0], centerLat, centerLng, zoom, canvasW, canvasH);
  ctx.moveTo(first.x, first.y);

  for (let i = 1; i < ring.length; i++) {
    const pt = geoToPixel(ring[i][1], ring[i][0], centerLat, centerLng, zoom, canvasW, canvasH);
    ctx.lineTo(pt.x, pt.y);
  }

  ctx.closePath();
}

/**
 * Draw a polygon feature onto the canvas with fill and stroke.
 */
function drawPolygonFeature(
  ctx: CanvasRenderingContext2D,
  coords: number[][][],
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): void {
  for (const ring of coords) {
    drawRing(ctx, ring, centerLat, centerLng, zoom, canvasW, canvasH);
  }
}

/**
 * Draw a single interpolated feature onto the canvas.
 */
export function drawFeature(
  ctx: CanvasRenderingContext2D,
  feature: InterpolatedFeature,
  style: RenderedLayerStyle,
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): void {
  ctx.save();

  if (feature.type === 'Polygon') {
    drawPolygonFeature(
      ctx,
      feature.coordinates as number[][][],
      centerLat, centerLng, zoom, canvasW, canvasH,
    );
  } else if (feature.type === 'MultiPolygon') {
    for (const poly of feature.coordinates as number[][][][]) {
      drawPolygonFeature(ctx, poly, centerLat, centerLng, zoom, canvasW, canvasH);
    }
  }

  // Fill
  ctx.globalAlpha = feature.fillOpacity;
  ctx.fillStyle = style.fillColor;
  ctx.fill('evenodd');

  // Stroke
  ctx.globalAlpha = feature.strokeOpacity;
  ctx.strokeStyle = style.strokeColor;
  ctx.lineWidth = style.stroke_width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();
}

/**
 * Render all features for a frame onto the canvas.
 *
 * @param ctx            Canvas 2D context
 * @param features       Array of interpolated features to draw
 * @param styleMap       Map from layerId to rendering style
 * @param centerLat      Viewport center latitude
 * @param centerLng      Viewport center longitude
 * @param zoom           Map zoom level
 * @param canvasW        Canvas width
 * @param canvasH        Canvas height
 */
export function renderGeoJsonLayer(
  ctx: CanvasRenderingContext2D,
  features: InterpolatedFeature[],
  styleMap: Map<string, RenderedLayerStyle>,
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): void {
  // Features are already grouped by layer from the caller — sort is unnecessary
  for (const feature of features) {
    const style = styleMap.get(feature.layerId);
    if (!style) continue;
    drawFeature(ctx, feature, style, centerLat, centerLng, zoom, canvasW, canvasH);
  }
}

/**
 * Extract a style map from the project config's layer definitions.
 */
export function buildStyleMap(
  layers: Array<{ layer_id: string; fill_color: string; opacity: number; stroke_color: string; stroke_width: number }>,
): Map<string, RenderedLayerStyle> {
  const map = new Map<string, RenderedLayerStyle>();
  for (const layer of layers) {
    map.set(layer.layer_id, {
      layerId: layer.layer_id,
      fillColor: layer.fill_color,
      opacity: layer.opacity,
      strokeColor: layer.stroke_color,
      stroke_width: layer.stroke_width,
    });
  }
  return map;
}
