import { describe, it, expect } from 'vitest';
import {
  easeInOut,
  matchFeatures,
  parseGeoJsonFeatures,
  interpolatePolygons,
  type InterpolatedFeature,
} from '../src/interpolator.js';

describe('easeInOut', () => {
  it('returns 0 at t=0', () => {
    expect(easeInOut(0)).toBe(0);
  });

  it('returns 1 at t=1', () => {
    expect(easeInOut(1)).toBe(1);
  });

  it('returns approximately 0.5 at t=0.5', () => {
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 5);
  });

  it('is monotonically increasing', () => {
    let prev = 0;
    for (let t = 0; t <= 1; t += 0.05) {
      const v = easeInOut(t);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });

  it('is symmetric around (0.5, 0.5)', () => {
    for (let t = 0; t <= 0.5; t += 0.1) {
      expect(easeInOut(t) + easeInOut(1 - t)).toBeCloseTo(1, 5);
    }
  });
});

describe('parseGeoJsonFeatures', () => {
  const fc = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Test Polygon' },
        geometry: {
          type: 'Polygon',
          coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
        },
      },
      {
        type: 'Feature',
        properties: { name: 'Test MultiPolygon' },
        geometry: {
          type: 'MultiPolygon',
          coordinates: [
            [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
            [[[2, 2], [3, 2], [3, 3], [2, 3], [2, 2]]],
          ],
        },
      },
      {
        type: 'Feature',
        properties: { name: 'Ignored Point' },
        geometry: {
          type: 'Point',
          coordinates: [0, 0],
        },
      },
    ],
  };

  it('parses Polygon features', () => {
    const features = parseGeoJsonFeatures(fc, 'layer1', 0.5);
    expect(features.length).toBe(2); // Polygon + MultiPolygon, Point ignored
  });

  it('sets layerId and opacity', () => {
    const features = parseGeoJsonFeatures(fc, 'myLayer', 0.7);
    expect(features[0].layerId).toBe('myLayer');
    expect(features[0].fillOpacity).toBe(0.7);
  });

  it('handles single Feature input', () => {
    const feature = {
      type: 'Feature' as const,
      geometry: {
        type: 'Polygon' as const,
        coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
      },
    };
    const features = parseGeoJsonFeatures(feature, 'l', 0.5);
    expect(features.length).toBe(1);
  });

  it('returns empty array for invalid input', () => {
    const features = parseGeoJsonFeatures({ type: 'Invalid' }, 'l', 0.5);
    expect(features.length).toBe(0);
  });
});

describe('matchFeatures', () => {
  function makeFeature(coords: number[][][], id?: string): InterpolatedFeature {
    return {
      type: 'Polygon',
      coordinates: coords,
      layerId: 'test',
      fillOpacity: 0.5,
      strokeOpacity: 1,
    };
  }

  const squareA = [[[37, 50], [37.1, 50], [37.1, 50.1], [37, 50.1], [37, 50]]];
  const nearbySquare = [[[37.01, 50.01], [37.11, 50.01], [37.11, 50.11], [37.01, 50.11], [37.01, 50.01]]];
  const farSquare = [[[100, 0], [101, 0], [101, 1], [100, 1], [100, 0]]];

  it('matches nearby features', () => {
    const fA = [makeFeature(squareA)];
    const fB = [makeFeature(nearbySquare)];
    const pairs = matchFeatures(fA, fB);
    expect(pairs.length).toBe(1);
    expect(pairs[0].a).not.toBeNull();
    expect(pairs[0].b).not.toBeNull();
  });

  it('does not match distant features (>100km)', () => {
    const fA = [makeFeature(squareA)];
    const fB = [makeFeature(farSquare)];
    const pairs = matchFeatures(fA, fB);
    expect(pairs.length).toBe(2); // 1 unmatched A + 1 unmatched B
    expect(pairs[0].b).toBeNull();
    expect(pairs[1].a).toBeNull();
  });

  it('handles empty input', () => {
    const pairs = matchFeatures([], []);
    expect(pairs.length).toBe(0);
  });

  it('handles unmatched features in both directions', () => {
    const fA = [makeFeature(squareA)];
    const fB = [makeFeature(farSquare)];
    const pairs = matchFeatures(fA, fB);
    // Should have one pair with a=null (B unmatched) and one with b=null (A unmatched)
    const unmatchedA = pairs.filter((p) => p.a && !p.b);
    const unmatchedB = pairs.filter((p) => !p.a && p.b);
    expect(unmatchedA.length).toBe(1);
    expect(unmatchedB.length).toBe(1);
  });
});

describe('interpolatePolygons', () => {
  const featureA: InterpolatedFeature = {
    type: 'Polygon',
    coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
    layerId: 'test',
    fillOpacity: 0.3,
    strokeOpacity: 1,
  };

  const featureB: InterpolatedFeature = {
    type: 'Polygon',
    coordinates: [[[2, 2], [3, 2], [3, 3], [2, 3], [2, 2]]],
    layerId: 'test',
    fillOpacity: 0.8,
    strokeOpacity: 1,
  };

  it('at t=0, result is featureA (eased)', () => {
    const result = interpolatePolygons(featureA, featureB, 0);
    expect(result.fillOpacity).toBeCloseTo(0.3, 1);
  });

  it('at t=1, result is featureB (eased)', () => {
    const result = interpolatePolygons(featureA, featureB, 1);
    expect(result.fillOpacity).toBeCloseTo(0.8, 1);
  });

  it('at t=0.5, opacity is interpolated with easing', () => {
    const result = interpolatePolygons(featureA, featureB, 0.5);
    // easeInOut(0.5) ≈ 0.5, so opacity ≈ 0.3 + (0.8-0.3)*0.5 = 0.55
    expect(result.fillOpacity).toBeCloseTo(0.55, 1);
  });

  it('output is always a Polygon with resampled vertices', () => {
    const result = interpolatePolygons(featureA, featureB, 0.5);
    expect(result.type).toBe('Polygon');
    // Both inputs have 5 vertices; output should have at least 4 (min resample target)
    const ring = result.coordinates as number[][][];
    expect(ring[0].length).toBeGreaterThanOrEqual(4);
  });
});
