import { describe, it, expect } from 'vitest';
import {
  hexToRgb,
  formatPercent,
  formatDuration,
  interpolateOverlayText,
  fadeInOpacity,
  fadeOutOpacity,
} from '../src/utils.js';

describe('hexToRgb', () => {
  it('parses #FF0000', () => {
    const rgb = hexToRgb('#FF0000');
    expect(rgb).toEqual({ r: 255, g: 0, b: 0 });
  });

  it('parses #00FF00', () => {
    const rgb = hexToRgb('#00FF00');
    expect(rgb).toEqual({ r: 0, g: 255, b: 0 });
  });

  it('parses #0000FF', () => {
    const rgb = hexToRgb('#0000FF');
    expect(rgb).toEqual({ r: 0, g: 0, b: 255 });
  });

  it('parses without # prefix', () => {
    const rgb = hexToRgb('FF8800');
    expect(rgb).toEqual({ r: 255, g: 136, b: 0 });
  });

  it('parses lowercase hex', () => {
    const rgb = hexToRgb('#aabbcc');
    expect(rgb).toEqual({ r: 0xaa, g: 0xbb, b: 0xcc });
  });
});

describe('formatPercent', () => {
  it('formats 0/100 as 0.0%', () => {
    expect(formatPercent(0, 100)).toBe('0.0%');
  });

  it('formats 50/100 as 50.0%', () => {
    expect(formatPercent(50, 100)).toBe('50.0%');
  });

  it('formats 100/100 as 100.0%', () => {
    expect(formatPercent(100, 100)).toBe('100.0%');
  });
});

describe('formatDuration', () => {
  it('formats seconds only', () => {
    expect(formatDuration(30)).toBe('30s');
  });

  it('formats minutes and seconds', () => {
    expect(formatDuration(90)).toBe('1m 30s');
  });

  it('formats exactly one minute', () => {
    expect(formatDuration(60)).toBe('1m 0s');
  });

  it('formats zero', () => {
    expect(formatDuration(0)).toBe('0s');
  });
});

describe('interpolateOverlayText', () => {
  it('shows date A before midpoint', () => {
    const result = interpolateOverlayText('1 MAY', '2 MAY', '00:00:00', '24:00:00', 0.3);
    expect(result.dateDisplay).toBe('1 MAY');
  });

  it('shows date B after midpoint', () => {
    const result = interpolateOverlayText('1 MAY', '2 MAY', '00:00:00', '24:00:00', 0.7);
    expect(result.dateDisplay).toBe('2 MAY');
  });

  it('interpolates time at t=0', () => {
    const result = interpolateOverlayText('1 MAY', '2 MAY', '00:00:00', '24:00:00', 0);
    expect(result.timeDisplay).toBe('00:00:00');
  });

  it('interpolates time at t=0.5', () => {
    const result = interpolateOverlayText('1 MAY', '2 MAY', '00:00:00', '24:00:00', 0.5);
    // midpoint of 0s and 86400s = 43200s = 12:00:00
    expect(result.timeDisplay).toBe('12:00:00');
  });

  it('interpolates time at t=1', () => {
    const result = interpolateOverlayText('1 MAY', '2 MAY', '00:00:00', '24:00:00', 1);
    expect(result.timeDisplay).toBe('24:00:00');
  });
});

describe('fadeInOpacity', () => {
  it('returns full opacity after fade range', () => {
    expect(fadeInOpacity(0.5, 0.5)).toBe(0.5);
  });

  it('returns 0 at progress 0', () => {
    expect(fadeInOpacity(0.5, 0)).toBe(0);
  });

  it('linearly increases within fade range', () => {
    const result = fadeInOpacity(0.5, 0.05, 0.1);
    expect(result).toBeCloseTo(0.25, 1); // 0.5 * 0.5 = 0.25
  });
});

describe('fadeOutOpacity', () => {
  it('returns full opacity before fade range', () => {
    expect(fadeOutOpacity(0.5, 0.5)).toBe(0.5);
  });

  it('returns 0 at progress 1', () => {
    expect(fadeOutOpacity(0.5, 1)).toBe(0);
  });

  it('linearly decreases within fade range', () => {
    const result = fadeOutOpacity(0.5, 0.95, 0.1);
    expect(result).toBeCloseTo(0.25, 1); // 0.5 * 0.5 = 0.25
  });
});
