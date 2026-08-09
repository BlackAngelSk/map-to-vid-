// ──────────────────────────────────────────────
// Shared Utility Functions
// ──────────────────────────────────────────────

import { readFileSync } from 'fs';
import type { InterpolatedFeature } from './interpolator.js';

/**
 * Parse a hex color string to {r, g, b} components (0-255).
 */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.substring(0, 2), 16),
    g: parseInt(clean.substring(2, 4), 16),
    b: parseInt(clean.substring(4, 6), 16),
  };
}

/**
 * Read a JSON file from disk and parse it.
 */
export function readJsonFile(filePath: string): any {
  const raw = readFileSync(filePath, 'utf-8');
  return JSON.parse(raw);
}

/**
 * Parse a GeoJSON file and return the parsed object.
 * Supports reading from a file path with basic validation.
 */
export function loadGeoJson(filePath: string): any {
  const data = readJsonFile(filePath);
  // Basic validation
  if (!data || (data.type !== 'FeatureCollection' && data.type !== 'Feature')) {
    throw new Error(`Invalid GeoJSON in ${filePath}: expected FeatureCollection or Feature, got "${data?.type ?? 'null'}"`);
  }
  return data;
}

/**
 * Format a progress percentage string.
 */
export function formatPercent(current: number, total: number): string {
  return `${((current / total) * 100).toFixed(1)}%`;
}

/**
 * Format a duration in seconds to a human-readable string.
 */
export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

/**
 * Interpolate the overlay display text for a given frame.
 * Blends between two timeline entries based on progress t.
 */
export function interpolateOverlayText(
  dateA: string,
  dateB: string,
  timeA: string,
  timeB: string,
  t: number,
): { dateDisplay: string; timeDisplay: string } {
  // During interpolation, show the target day's date
  const displayDate = t < 0.5 ? dateA : dateB;

  // Interpolate the time as HH:MM:SS
  const timeDisplay = interpolateTime(timeA, timeB, t);

  return { dateDisplay: displayDate, timeDisplay };
}

/**
 * Interpolate between two time strings (HH:MM:SS).
 */
function interpolateTime(timeA: string, timeB: string, t: number): string {
  const secsA = parseTimeToSeconds(timeA);
  const secsB = parseTimeToSeconds(timeB);
  const secsInterp = Math.round(secsA + (secsB - secsA) * t);
  return formatSecondsToTime(secsInterp);
}

function parseTimeToSeconds(time: string): number {
  const parts = time.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function formatSecondsToTime(totalSecs: number): string {
  const s = Math.max(0, Math.min(86400, totalSecs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/**
 * Create a "fade-in" opacity value for the first frame of a feature.
 */
export function fadeInOpacity(baseOpacity: number, progress: number, fadeRange: number = 0.1): number {
  if (progress >= fadeRange) return baseOpacity;
  return baseOpacity * (progress / fadeRange);
}

/**
 * Create a "fade-out" opacity value for the last frame of a feature.
 */
export function fadeOutOpacity(baseOpacity: number, progress: number, fadeRange: number = 0.1): number {
  if (progress <= 1 - fadeRange) return baseOpacity;
  return baseOpacity * ((1 - progress) / fadeRange);
}
