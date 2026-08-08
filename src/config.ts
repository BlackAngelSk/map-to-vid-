// ──────────────────────────────────────────────
// Input Configuration Schema & Validation
// ──────────────────────────────────────────────

import { readFileSync } from 'fs';
import { resolve } from 'path';

export interface LayerConfig {
  layer_id: string;
  fill_color: string;
  opacity: number;
  stroke_color: string;
  stroke_width: number;
}

export interface TimelineEntry {
  date: string;
  date_display: string;
  time_display: string;
  geojson_url: string;
  polygons_inline?: any; // inline GeoJSON FeatureCollection (used by web UI)
}

export interface ProjectConfig {
  project_title: string;
  resolution: string;
  frame_rate: number;
  seconds_per_day: number;
  map_center: [number, number]; // [lat, lng]
  zoom_level: number;
  layers: LayerConfig[];
  timeline: TimelineEntry[];
}

export interface ParsedResolution {
  width: number;
  height: number;
}

/** Parse a resolution string like "1080x1920" into width × height */
export function parseResolution(res: string): ParsedResolution {
  const parts = res.split('x').map(Number);
  if (parts.length !== 2 || parts.some(isNaN)) {
    throw new Error(`Invalid resolution format: "${res}". Expected "WIDTHxHEIGHT" (e.g. "1920x1080").`);
  }
  return { width: parts[0], height: parts[1] };
}

/** Load and validate a project config from a JSON file */
export function loadConfig(filePath: string): ProjectConfig {
  const absPath = resolve(filePath);
  const raw = readFileSync(absPath, 'utf-8');
  const config: ProjectConfig = JSON.parse(raw);
  validateConfig(config);
  return config;
}

function validateConfig(cfg: ProjectConfig): void {
  if (!cfg.project_title) throw new Error('Missing project_title');
  if (!cfg.resolution) throw new Error('Missing resolution');
  if (!cfg.frame_rate || cfg.frame_rate <= 0) throw new Error('Invalid frame_rate');
  if (!cfg.seconds_per_day || cfg.seconds_per_day <= 0) throw new Error('Invalid seconds_per_day');
  if (!cfg.map_center || cfg.map_center.length !== 2) throw new Error('Missing or invalid map_center [lat, lng]');
  if (!cfg.zoom_level || cfg.zoom_level < 1 || cfg.zoom_level > 20) throw new Error('Invalid zoom_level (1-20)');
  if (!Array.isArray(cfg.layers) || cfg.layers.length === 0) throw new Error('At least one layer is required');
  if (!Array.isArray(cfg.timeline) || cfg.timeline.length < 2) throw new Error('At least two timeline entries are required for interpolation');

  for (const layer of cfg.layers) {
    if (!layer.layer_id) throw new Error('Layer missing layer_id');
    if (!layer.fill_color) throw new Error(`Layer ${layer.layer_id} missing fill_color`);
    if (typeof layer.opacity !== 'number' || layer.opacity < 0 || layer.opacity > 1) {
      throw new Error(`Layer ${layer.layer_id} has invalid opacity`);
    }
  }
}

/** Total number of frames needed for the entire timeline */
export function totalFrames(cfg: ProjectConfig): number {
  const transitions = cfg.timeline.length - 1;
  const totalSeconds = transitions * cfg.seconds_per_day;
  return Math.ceil(totalSeconds * cfg.frame_rate);
}
