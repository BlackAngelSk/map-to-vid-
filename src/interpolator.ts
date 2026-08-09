// ──────────────────────────────────────────────
// Polygon Interpolator
// Smoothly morphs GeoJSON polygon shapes between
// Day(T) and Day(T+1) across sub-frames.
// Pure math — no @turf/turf dependency.
// ──────────────────────────────────────────────

export interface InterpolatedFeature {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: number[][][] | number[][][][];
  layerId: string;
  fillOpacity: number;
  strokeOpacity: number;
}

// ── Easing & math helpers ────────────────────

export function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Compute centroid via the shoelace formula — replaces turf.centroid. */
function centroid(geometry: { type: string; coordinates: any }): [number, number] {
  let totalArea = 0;
  let cLng = 0, cLat = 0;

  const processRing = (ring: number[][]) => {
    const n = ring.length;
    if (n < 3) return;
    let area = 0, cx = 0, cy = 0;
    for (let i = 0; i < n - 1; i++) {
      const [x0, y0] = ring[i];
      const [x1, y1] = ring[(i + 1) % n];
      const cross = x0 * y1 - x1 * y0;
      area += cross;
      cx += (x0 + x1) * cross;
      cy += (y0 + y1) * cross;
    }
    area /= 2;
    if (Math.abs(area) < 1e-12) {
      let sx = 0, sy = 0;
      for (const [x, y] of ring) { sx += x; sy += y; }
      cLng += sx / n; cLat += sy / n;
      totalArea += 1;
      return;
    }
    cLng += (cx / (6 * area)) * Math.abs(area);
    cLat += (cy / (6 * area)) * Math.abs(area);
    totalArea += Math.abs(area);
  };

  if (geometry.type === 'Polygon') {
    for (const ring of geometry.coordinates) processRing(ring);
  } else if (geometry.type === 'MultiPolygon') {
    for (const poly of geometry.coordinates) for (const ring of poly) processRing(ring);
  }
  return totalArea === 0 ? [0, 0] : [cLng / totalArea, cLat / totalArea];
}

/** Great-circle distance in km via Haversine — replaces turf.distance. */
function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Vertex normalization ─────────────────────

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
    let lo = 0, hi = lengths.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (lengths[mid] <= targetDist) lo = mid; else hi = mid;
    }
    const segStart = lengths[lo];
    const segEnd = lengths[lo + 1] || totalLength;
    const segLen = segEnd - segStart;
    const frac = segLen > 0 ? (targetDist - segStart) / segLen : 0;
    const next = (lo + 1) % ring.length;
    resampled.push([
      ring[lo][0] + (ring[next][0] - ring[lo][0]) * frac,
      ring[lo][1] + (ring[next][1] - ring[lo][1]) * frac,
    ]);
  }
  return resampled;
}

function interpolateRings(a: number[][], b: number[][], t: number): number[][] {
  return a.map((pt, i) => [pt[0] + (b[i][0] - pt[0]) * t, pt[1] + (b[i][1] - pt[1]) * t]);
}

// ── Core polygon interpolation ───────────────

function interpolateSinglePolygon(
  featureA: InterpolatedFeature, featureB: InterpolatedFeature, easedT: number,
): InterpolatedFeature {
  const ringsA = featureA.coordinates as number[][][];
  const ringsB = featureB.coordinates as number[][][];
  const outerA = ringsA[0] || [], outerB = ringsB[0] || [];
  const targetVerts = Math.max(6, Math.max(outerA.length, outerB.length));
  const outerInterp = interpolateRings(resampleRing(outerA, targetVerts), resampleRing(outerB, targetVerts), easedT);
  outerInterp.push([...outerInterp[0]]);
  const coords: number[][][] = [outerInterp];
  const innerA = ringsA.slice(1), innerB = ringsB.slice(1);
  for (let i = 0; i < Math.max(innerA.length, innerB.length); i++) {
    const rA = innerA[i] || innerA[0] || outerA;
    const rB = innerB[i] || innerB[0] || outerB;
    const v = Math.max(4, Math.max(rA.length, rB.length));
    const inner = interpolateRings(resampleRing(rA, v), resampleRing(rB, v), easedT);
    inner.push([...inner[0]]);
    coords.push(inner);
  }
  return {
    type: 'Polygon', coordinates: coords, layerId: featureA.layerId,
    fillOpacity: lerp(featureA.fillOpacity, featureB.fillOpacity, easedT),
    strokeOpacity: lerp(featureA.strokeOpacity, featureB.strokeOpacity, easedT),
  };
}

export function interpolatePolygons(
  featureA: InterpolatedFeature,
  featureB: InterpolatedFeature,
  t: number,
): InterpolatedFeature {
  const easedT = easeInOut(t);

  if (featureA.type === 'Polygon' && featureB.type === 'Polygon') {
    return interpolateSinglePolygon(featureA, featureB, easedT);
  }

  // MultiPolygon fallback — recursive call applies easeInOut internally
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
    type: 'MultiPolygon', coordinates: multiCoords, layerId: featureA.layerId,
    fillOpacity: lerp(featureA.fillOpacity, featureB.fillOpacity, easedT),
    strokeOpacity: lerp(featureA.strokeOpacity, featureB.strokeOpacity, easedT),
  };
}

// ── GeoJSON parsing & feature matching ───────

export function parseGeoJsonFeatures(
  geojson: any, layerId: string, fillOpacity: number,
): InterpolatedFeature[] {
  const features: InterpolatedFeature[] = [];
  const fc = geojson.type === 'FeatureCollection'
    ? geojson.features : geojson.type === 'Feature' ? [geojson] : [];
  for (const feat of fc) {
    if (!feat.geometry) continue;
    const geom = feat.geometry;
    if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
      features.push({
        type: geom.type, coordinates: geom.coordinates,
        layerId, fillOpacity, strokeOpacity: 1,
      });
    }
  }
  return features;
}

/**
 * Match features from two frames by spatial centroid proximity.
 * Pre-computes centroids for featuresB to avoid redundant computation.
 */
export function matchFeatures(
  featuresA: InterpolatedFeature[],
  featuresB: InterpolatedFeature[],
): Array<{ a: InterpolatedFeature | null; b: InterpolatedFeature | null }> {
  const pairs: Array<{ a: InterpolatedFeature | null; b: InterpolatedFeature | null }> = [];
  const usedB = new Set<number>();

  // Pre-compute centroids for featuresB (avoid redundant computation per featureA)
  const centroidsB = featuresB.map((f) => {
    const [lng, lat] = centroid({ type: f.type, coordinates: f.coordinates });
    return { lat, lng };
  });

  for (const fA of featuresA) {
    const [aLng, aLat] = centroid({ type: fA.type, coordinates: fA.coordinates });
    let bestIdx = -1, bestDist = Infinity;
    for (let i = 0; i < featuresB.length; i++) {
      if (usedB.has(i)) continue;
      const dist = haversineDistance(aLat, aLng, centroidsB[i].lat, centroidsB[i].lng);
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
