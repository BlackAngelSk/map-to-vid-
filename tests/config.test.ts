import { describe, it, expect } from 'vitest';
import { parseResolution, totalFrames, loadConfig } from '../src/config.js';
import { resolve } from 'path';

describe('parseResolution', () => {
  it('parses standard 1920x1080', () => {
    const res = parseResolution('1920x1080');
    expect(res.width).toBe(1920);
    expect(res.height).toBe(1080);
  });

  it('parses vertical 1080x1920', () => {
    const res = parseResolution('1080x1920');
    expect(res.width).toBe(1080);
    expect(res.height).toBe(1920);
  });

  it('parses 4K 3840x2160', () => {
    const res = parseResolution('3840x2160');
    expect(res.width).toBe(3840);
    expect(res.height).toBe(2160);
  });

  it('throws on invalid format', () => {
    expect(() => parseResolution('invalid')).toThrow('Invalid resolution');
  });

  it('throws on non-numeric values', () => {
    expect(() => parseResolution('abcxdef')).toThrow('Invalid resolution');
  });
});

describe('totalFrames', () => {
  const baseConfig = {
    project_title: 'Test',
    resolution: '1920x1080',
    frame_rate: 30,
    seconds_per_day: 1.5,
    map_center: [50, 37] as [number, number],
    zoom_level: 11,
    layers: [{ layer_id: 'a', fill_color: '#fff', opacity: 0.5, stroke_color: '#000', stroke_width: 2 }],
    timeline: [
      { date: '2026-01-01', date_display: '1 JAN', time_display: '00:00:00', geojson_url: 'a.json' },
      { date: '2026-01-02', date_display: '2 JAN', time_display: '00:00:00', geojson_url: 'b.json' },
    ],
  };

  it('calculates correct frame count for 2 entries', () => {
    // 1 transition × 1.5s × 30fps = 45 frames
    expect(totalFrames(baseConfig)).toBe(45);
  });

  it('calculates correct frame count for 3 entries', () => {
    const cfg = {
      ...baseConfig,
      timeline: [
        ...baseConfig.timeline,
        { date: '2026-01-03', date_display: '3 JAN', time_display: '00:00:00', geojson_url: 'c.json' },
      ],
    };
    // 2 transitions × 1.5s × 30fps = 90 frames
    expect(totalFrames(cfg)).toBe(90);
  });

  it('handles different fps', () => {
    const cfg = { ...baseConfig, frame_rate: 60 };
    // 1 transition × 1.5s × 60fps = 90 frames
    expect(totalFrames(cfg)).toBe(90);
  });

  it('handles different seconds_per_day', () => {
    const cfg = { ...baseConfig, seconds_per_day: 2.0 };
    // 1 transition × 2.0s × 30fps = 60 frames
    expect(totalFrames(cfg)).toBe(60);
  });
});

describe('loadConfig', () => {
  it('loads and validates the sample config', () => {
    const config = loadConfig(resolve('sample/config.json'));
    expect(config.project_title).toBe('Frontline Update — Sample');
    expect(config.resolution).toBe('1920x1080');
    expect(config.frame_rate).toBe(30);
    expect(config.seconds_per_day).toBe(1.5);
    expect(config.layers.length).toBe(2);
    expect(config.timeline.length).toBe(3);
  });

  it('throws on missing config file', () => {
    expect(() => loadConfig('nonexistent.json')).toThrow();
  });
});
