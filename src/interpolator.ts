// ──────────────────────────────────────────────
// Polygon Interpolator
// Smoothly morphs GeoJSON polygon shapes between
// Day(T) and Day(T+1) across sub-frames.
// ──────────────────────────────────────────────

import * as turf from '@turf/turf';

export interface InterpolatedFeature {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: number[][][] | number[][][][];
  layerId: string;
  fillOpacity: number;
  strokeOpacity: number;
}

// ── Easing functions ─────────────────────────

export function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

// ── Vertex normalization ─────────────────────

/**
 * Resample a ring to have exactly `targetCount` evenly-spaced vertices.
 * Uses linear interpolation along the ring path.
 */
function resampleRing(ring: number[][], targetCount: number): number[][] {
  if (ring.length === 0) return [];
  if (ring.length === 1) return Array(targetCount).fill(ring[0]);

  const lengths: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i < ring.length; i++) {
    const dx = ring[i][0] - ring[i - 1][0];
    const dy = ring[i][1] - ring[i - 1][1];
    totalLength += Math.sqrt(dx * dx + dy * dy);
    lengths.push(totalLength);
  }

  if (totalLength === 0) return Array(targetCount).fill(ring[0]);

  const resampled: number[][] = [];
  for (let i = 0; i < targetCount; i++) {
    const targetDist = (i / targetCount) * totalLength;
    // Binary search for the segment containing targetDist (O(log n) vs O(n))
    let lo = 0;
    let hi = lengths.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (lengths[mid] <= targetDist) lo = mid;
      else hi = mid;
    }
    const segIdx = lo;
    const segStart = lengths[segIdx];
    const segEnd = lengths[segIdx + 1] || totalLength;
    const segLen = segEnd - segStart;
    const frac = segLen > 0 ? (targetDist - segStart) / segLen : 0;
    const next = (segIdx + 1) % ring.length;
    resampled.push([
      ring[segIdx][0] + (ring[next][0] - ring[segIdx][0]) * frac,
      ring[segIdx][1] + (ring[next][1] - ring[segIdx][1]) * frac,
    ]);
  }
  return resampled;
}

/** Interpolate between two same-length rings */
function interpolateRings(a: number[][], b: number[][], t: number): number[][] {
  return a.map((pt, i) => [
    pt[0] + (b[i][0] - pt[0]) * t,
    pt[1] + (b[i][1] - pt[1]) * t,
  ]);
}

// ── Core polygon interpolation ───────────────

export function interpolatePolygons(
  featureA: InterpolatedFeature,
  featureB: InterpolatedFeature,
  t: number,
): InterpolatedFeature {
  const easedT = easeInOut(t);

  if (featureA.type === 'Polygon' && featureB.type === 'Polygon') {
    const ringsA = featureA.coordinates as number[][][];
    const ringsB = featureB.coordinates as number[][][];

    const outerA = ringsA[0] || [];
    const outerB = ringsB[0] || [];
    const targetVerts = Math.max(6, Math.max(outerA.length, outerB.length));

    const resampledA = resampleRing(outerA, targetVerts);
    const resampledB = resampleRing(outerB, targetVerts);
    const outerInterp = interpolateRings(resampledA, resampledB, easedT);
    outerInterp.push([...outerInterp[0]]);

    const coords: number[][][] = [outerInterp];
    const innerA = ringsA.slice(1);
    const innerB = ringsB.slice(1);
    const maxInner = Math.max(innerA.length, innerB.length);

    for (let i = 0; i < maxInner; i++) {
      const rA = innerA[i] || innerA[0] || outerA;
      const rB = innerB[i] || innerB[0] || outerB;
      const v = Math.max(4, Math.max(rA.length, rB.length));
      const inner = interpolateRings(resampleRing(rA, v), resampleRing(rB, v), easedT);
      inner.push([...inner[0]]);
      coords.push(inner);
    }

    return {
      type: 'Polygon',
      coordinates: coords,
      layerId: featureA.layerId,
      fillOpacity: lerp(featureA.fillOpacity, featureB.fillOpacity, easedT),
      strokeOpacity: lerp(featureA.strokeOpacity, featureB.strokeOpacity, easedT),
    };
  }

  // MultiPolygon fallback
  const coordsA = (featureA.type === 'MultiPolygon'
    ? (featureA.coordinates as number[][][][])
    : [(featureA.coordinates as number[][][])]);
  const coordsB = (featureB.type === 'MultiPolygon'
    ? (featureB.coordinates as number[][][][])
    : [(featureB.coordinates as number[][][])]);

  const maxParts = Math.max(coordsA.length, coordsB.length);
  const multiCoords: number[][][][] = [];
  for (let p = 0; p < maxParts; p++) {
    const polyA = coordsA[p] || coordsA[0];
    const polyB = coordsB[p] || coordsB[0];
    const interp = interpolatePolygons(
      { ...featureA, type: 'Polygon', coordinates: polyA },
      { ...featureB, type: 'Polygon', coordinates: polyB },
      t,
    );
    multiCoords.push(interp.coordinates as number[][][]);
  }

  return {
    type: 'MultiPolygon',
    coordinates: multiCoords,
    layerId: featureA.layerId,
    fillOpacity: lerp(featureA.fillOpacity, featureB.fillOpacity, easedT),
    strokeOpacity: lerp(featureA.strokeOpacity, featureB.strokeOpacity, easedT),
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ── GeoJSON parsing & feature matching ───────

/** Convert InterpolatedFeature to turf GeoJSON for distance calculations */
function toTurfGeoJson(f: InterpolatedFeature): any {
  return {
    type: 'Feature',
    geometry: { type: f.type, coordinates: f.coordinates },
    properties: {},
  };
}

/**
 * Parse a GeoJSON and extract polygon features with styling metadata.
 */
export function parseGeoJsonFeatures(
  geojson: any,
  layerId: string,
  fillOpacity: number,
): InterpolatedFeature[] {
  const features: InterpolatedFeature[] = [];
  const fc = geojson.type === 'FeatureCollection'
    ? geojson.features
    : geojson.type === 'Feature' ? [geojson] : [];

  for (const feat of fc) {
    if (!feat.geometry) continue;
    const geom = feat.geometry;
    if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
      features.push({
        type: geom.type,
        coordinates: geom.coordinates,
        layerId,
        fillOpacity,
        strokeOpacity: 1,
      });
    }
  }
  return features;
}

/**
 * Match features from two frames by spatial centroid proximity.
 * Returns matched pairs + unmatched features from each side.
 */
export function matchFeatures(
  featuresA: InterpolatedFeature[],
  featuresB: InterpolatedFeature[],
): Array<{ a: InterpolatedFeature | null; b: InterpolatedFeature | null }> {
  const pairs: Array<{ a: InterpolatedFeature | null; b: InterpolatedFeature | null }> = [];
  const usedB = new Set<number>();

  for (const fA of featuresA) {
    const centroidA = turf.centroid(toTurfGeoJson(fA));
    let bestIdx = -1;
    let bestDist = Infinity;

    for (let i = 0; i < featuresB.length; i++) {
      if (usedB.has(i)) continue;
      const centroidB = turf.centroid(toTurfGeoJson(featuresB[i]));
      const dist = turf.distance(centroidA, centroidB, { units: 'kilometers' });
      if (dist < bestDist) { bestDist = dist; bestIdx = i; }
    }

    if (bestIdx >= 0 && bestDist < 100) {
      pairs.push({ a: fA, b: featuresB[bestIdx] });
      usedB.add(bestIdx);
    } else {
      pairs.push({ a: fA, b: null });
    }
  }

  for (let i = 0; i < featuresB.length; i++) {
    if (!usedB.has(i)) pairs.push({ a: null, b: featuresB[i] });
  }
  return pairs;
}
