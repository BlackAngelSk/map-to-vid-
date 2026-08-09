import { describe, it, expect } from 'vitest';
import {
  ProjectionContext,
  TILE_SIZE,
  lngToTileX,
  latToTileY,
  tileXToLng,
  tileYToLat,
  geoToPixel,
  getViewportBounds,
  getTileRange,
} from '../src/projection.js';

describe('ProjectionContext', () => {
  it('precomputes pow2zoom correctly', () => {
    const ctx = new ProjectionContext(0, 0, 10, 1920, 1080);
    expect(ctx.pow2zoom).toBe(1024); // 2^10
  });

  it('precomputes center tile coordinates', () => {
    const ctx = new ProjectionContext(50, 37, 11, 1920, 1080);
    expect(ctx.centerTileX).toBeGreaterThan(0);
    expect(ctx.centerTileY).toBeGreaterThan(0);
  });

  it('center of canvas maps to pixel (0,0) offset from center', () => {
    const ctx = new ProjectionContext(50, 37, 11, 1920, 1080);
    const center = ctx.geoToPixel(50, 37);
    expect(center.x).toBeCloseTo(1920 / 2, 0);
    expect(center.y).toBeCloseTo(1080 / 2, 0);
  });

  it('point east of center has larger x', () => {
    const ctx = new ProjectionContext(50, 37, 11, 1920, 1080);
    const east = ctx.geoToPixel(50, 38);
    const center = ctx.geoToPixel(50, 37);
    expect(east.x).toBeGreaterThan(center.x);
  });

  it('point south of center has larger y', () => {
    const ctx = new ProjectionContext(50, 37, 11, 1920, 1080);
    const south = ctx.geoToPixel(49, 37);
    const center = ctx.geoToPixel(50, 37);
    expect(south.y).toBeGreaterThan(center.y);
  });

  it('getViewportBounds returns valid bounds', () => {
    const ctx = new ProjectionContext(50, 37, 11, 1920, 1080);
    const bounds = ctx.getViewportBounds();
    expect(bounds.north).toBeGreaterThan(bounds.south);
    expect(bounds.east).toBeGreaterThan(bounds.west);
    expect(bounds.north).toBeGreaterThan(49);
    expect(bounds.south).toBeLessThan(51);
  });

  it('getTileRange returns valid ranges', () => {
    const ctx = new ProjectionContext(50, 37, 11, 1920, 1080);
    const range = ctx.getTileRange();
    expect(range.startX).toBeGreaterThanOrEqual(0);
    expect(range.endX).toBeGreaterThanOrEqual(range.startX);
    expect(range.startY).toBeGreaterThanOrEqual(0);
    expect(range.endY).toBeGreaterThanOrEqual(range.startY);
    expect(range.endX).toBeLessThan(ctx.pow2zoom);
    expect(range.endY).toBeLessThan(ctx.pow2zoom);
  });
});

describe('Legacy API functions', () => {
  it('lngToTileX matches context', () => {
    const ctx = new ProjectionContext(0, 37, 10, 1920, 1080);
    const legacy = lngToTileX(37, 10);
    expect(legacy).toBeCloseTo(ctx.centerTileX, 5);
  });

  it('latToTileY matches context', () => {
    const ctx = new ProjectionContext(50, 0, 10, 1920, 1080);
    const legacy = latToTileY(50, 10);
    expect(legacy).toBeCloseTo(ctx.centerTileY, 5);
  });

  it('tileXToLng is inverse of lngToTileX', () => {
    const x = 512;
    const zoom = 10;
    const lng = tileXToLng(x, zoom);
    const back = lngToTileX(lng, zoom);
    expect(back).toBeCloseTo(x, 5);
  });

  it('tileYToLat is inverse of latToTileY', () => {
    const y = 512;
    const zoom = 10;
    const lat = tileYToLat(y, zoom);
    const back = latToTileY(lat, zoom);
    expect(back).toBeCloseTo(y, 5);
  });

  it('geoToPixel matches ProjectionContext', () => {
    const ctx = new ProjectionContext(50, 37, 11, 1920, 1080);
    const legacy = geoToPixel(50, 37, 50, 37, 11, 1920, 1080);
    expect(legacy.x).toBeCloseTo(ctx.geoToPixel(50, 37).x, 1);
    expect(legacy.y).toBeCloseTo(ctx.geoToPixel(50, 37).y, 1);
  });
});
