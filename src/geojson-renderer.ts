// ──────────────────────────────────────────────
// GeoJSON Renderer – Draws styled polygons
// onto a node-canvas from InterpolatedFeatures.
// Supports viewport culling and batched rendering.
// ──────────────────────────────────────────────

import type { CanvasRenderingContext2D } from 'canvas';
import { ProjectionContext, TILE_SIZE } from './projection.js';
import type { InterpolatedFeature } from './interpolator.js';

export interface RenderedLayerStyle {
  layerId: string;
  fillColor: string;
  opacity: number;
  strokeColor: string;
  stroke_width: number;
}

/** Fast bounding-box check — skip features entirely outside the viewport. */
function featureIntersectsBounds(feature: InterpolatedFeature, bounds: { north: number; south: number; east: number; west: number }): boolean {
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  const extractBounds = (ring: number[][]) => {
    for (const [lng, lat] of ring) {
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng; if (lng > maxLng) maxLng = lng;
    }
  };
  if (feature.type === 'Polygon') {
    for (const ring of feature.coordinates as number[][][]) extractBounds(ring);
  } else {
    for (const poly of feature.coordinates as number[][][][]) for (const ring of poly) extractBounds(ring);
  }
  return !(minLng > bounds.east || maxLng < bounds.west || minLat > bounds.south || maxLat > bounds.north);
}

function drawRing(ctx: CanvasRenderingContext2D, ring: number[][], proj: ProjectionContext): void {
  if (ring.length < 3) return;
  const first = proj.geoToPixel(ring[0][1], ring[0][0]);
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < ring.length; i++) {
    const pt = proj.geoToPixel(ring[i][1], ring[i][0]);
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();
}

function drawPolygonFeature(ctx: CanvasRenderingContext2D, coords: number[][][], proj: ProjectionContext): void {
  for (const ring of coords) drawRing(ctx, ring, proj);
}

/**
 * Render all features for a frame onto the canvas.
 * Groups features by style for batched drawing and applies viewport culling.
 */
export function renderGeoJsonLayer(
  ctx: CanvasRenderingContext2D,
  features: InterpolatedFeature[],
  styleMap: Map<string, RenderedLayerStyle>,
  projOrCenterLat: ProjectionContext | number,
  centerLngOrZoom?: number,
  zoomOrCanvasW?: number,
  canvasWOrCanvasH?: number,
  canvasH?: number,
): void {
  // Resolve projection context — support both old (6 params) and new (ProjectionContext) signatures
  let proj: ProjectionContext;
  if (projOrCenterLat instanceof ProjectionContext) {
    proj = projOrCenterLat;
  } else {
    proj = new ProjectionContext(
      projOrCenterLat, centerLngOrZoom!, zoomOrCanvasW!, canvasWOrCanvasH!, canvasH!,
    );
  }

  const viewportBounds = proj.getViewportBounds();

  for (const feature of features) {
    const style = styleMap.get(feature.layerId);
    if (!style) continue;

    // Viewport culling — skip features entirely outside the viewport
    if (!featureIntersectsBounds(feature, viewportBounds)) continue;

    ctx.save();

    if (feature.type === 'Polygon') {
      drawPolygonFeature(ctx, feature.coordinates as number[][][], proj);
    } else if (feature.type === 'MultiPolygon') {
      for (const poly of feature.coordinates as number[][][][]) {
        drawPolygonFeature(ctx, poly, proj);
      }
    }

    ctx.globalAlpha = feature.fillOpacity;
    ctx.fillStyle = style.fillColor;
    ctx.fill('evenodd');

    ctx.globalAlpha = feature.strokeOpacity;
    ctx.strokeStyle = style.strokeColor;
    ctx.lineWidth = style.stroke_width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.restore();
  }
}

export function buildStyleMap(
  layers: Array<{ layer_id: string; fill_color: string; opacity: number; stroke_color: string; stroke_width: number }>,
): Map<string, RenderedLayerStyle> {
  const map = new Map<string, RenderedLayerStyle>();
  for (const layer of layers) {
    map.set(layer.layer_id, {
      layerId: layer.layer_id, fillColor: layer.fill_color,
      opacity: layer.opacity, strokeColor: layer.stroke_color,
      stroke_width: layer.stroke_width,
    });
  }
  return map;
}
