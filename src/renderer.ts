// ──────────────────────────────────────────────
// Master Frame Renderer
// Composites base map + GeoJSON overlays + HUD
// into individual frames, writes raw pixels to pipe.
// ──────────────────────────────────────────────

import { createCanvas } from 'canvas';
import type { Canvas, CanvasRenderingContext2D } from 'canvas';
import { renderBaseMap, createFallbackMap } from './tile-fetcher.js';
import { renderGeoJsonLayer, buildStyleMap } from './geojson-renderer.js';
import { drawOverlay } from './overlay.js';
import {
  interpolatePolygons,
  parseGeoJsonFeatures,
  matchFeatures,
  type InterpolatedFeature,
} from './interpolator.js';
import { interpolateOverlayText, loadGeoJson } from './utils.js';
import { createEncoder, writeFrame, closeEncoder, checkFFmpegAvailable } from './encoder.js';
import { ProjectionContext } from './projection.js';
import type { ProjectConfig } from './config.js';
import { parseResolution, totalFrames } from './config.js';
import { moduleLogger, serializeError } from './logger.js';

const log = moduleLogger('renderer');

/**
 * Main render pipeline:
 * 1. Fetch & render base map tiles (once)
 * 2. Pre-compute feature matching per transition
 * 3. Check FFmpeg availability
 * 4. Create projection context
 * 5. For each frame: interpolate GeoJSON → render → pipe raw pixels to FFmpeg
 */
export async function renderVideo(
  config: ProjectConfig,
  outputPath: string,
  onProgress?: (frame: number, total: number) => void,
): Promise<void> {
  const { width, height } = parseResolution(config.resolution);
  const totalFrameCount = totalFrames(config);
  const framesPerTransition = Math.ceil(totalFrameCount / (config.timeline.length - 1));

  log.info({
    title: config.project_title,
    resolution: `${width}x${height}`,
    fps: config.frame_rate,
    timeline_entries: config.timeline.length,
    transitions: config.timeline.length - 1,
    total_frames: totalFrameCount,
    output: outputPath,
  }, 'Starting render');

  // ── Step 1: Fetch base map tiles ──
  log.info('Fetching base map tiles...');
  let baseMapCanvas: Canvas;
  try {
    baseMapCanvas = await renderBaseMap(
      config.map_center[0], config.map_center[1],
      config.zoom_level, width, height,
    );
    log.info('Base map rendered');
  } catch (err) {
    log.warn(serializeError(err), 'Tile fetch failed, using fallback map');
    baseMapCanvas = createFallbackMap(
      config.map_center[0], config.map_center[1],
      config.zoom_level, width, height,
    );
  }

  // ── Step 2: Load all GeoJSON data (with file caching) ──
  log.info('Loading GeoJSON data...');
  const layerStyleMap = buildStyleMap(config.layers);
  const allFeatures: Array<Map<string, InterpolatedFeature[]>> = [];
  const geojsonCache = new Map<string, any>();

  for (const entry of config.timeline) {
    const layerFeatures = new Map<string, InterpolatedFeature[]>();
    for (const layer of config.layers) {
      try {
        let geojson = geojsonCache.get(entry.geojson_url);
        if (!geojson) {
          geojson = loadGeoJson(entry.geojson_url);
          geojsonCache.set(entry.geojson_url, geojson);
        }
        layerFeatures.set(layer.layer_id, parseGeoJsonFeatures(geojson, layer.layer_id, layer.opacity));
      } catch (err) {
        log.warn({ file: entry.geojson_url, layer: layer.layer_id, error: (err as Error).message }, 'Failed to load GeoJSON');
        layerFeatures.set(layer.layer_id, []);
      }
    }
    allFeatures.push(layerFeatures);
  }
  console.log('   ✅ GeoJSON loaded');

  // ── Step 3: Pre-compute feature matching per transition ──
  // Feature matching depends only on the transition, not the frame index.
  // Compute once and reuse for all frames within each transition.
  const matchedPairsPerTransition: Array<Map<string, Array<{ a: InterpolatedFeature | null; b: InterpolatedFeature | null }>>> = [];
  for (let tIdx = 0; tIdx < config.timeline.length - 1; tIdx++) {
    const layerPairs = new Map<string, Array<{ a: InterpolatedFeature | null; b: InterpolatedFeature | null }>>();
    for (const layer of config.layers) {
      const featuresA = allFeatures[tIdx].get(layer.layer_id) || [];
      const featuresB = allFeatures[tIdx + 1].get(layer.layer_id) || [];
      layerPairs.set(layer.layer_id, matchFeatures(featuresA, featuresB));
    }
    matchedPairsPerTransition.push(layerPairs);
  }

  // ── Step 4: Check FFmpeg availability ──
  const ffmpegVersion = checkFFmpegAvailable();
  if (!ffmpegVersion) {
    throw new Error(
      'FFmpeg is not installed or not in your PATH.\n' +
      'Install: https://ffmpeg.org/download.html',
    );
  }
  log.info({ version: ffmpegVersion }, 'FFmpeg detected');

  // ── Step 5: Initialize FFmpeg encoder ──
  console.log('🎥 Starting video encoder...');
  const encoder = createEncoder({ width, height, frameRate: config.frame_rate, outputPath });

  // ── Step 6: Create projection context (constant across all frames) ──
  const proj = new ProjectionContext(
    config.map_center[0], config.map_center[1],
    config.zoom_level, width, height,
  );

  // ── Step 7: Render each frame ──
  log.info('Rendering frames...');
  const startTime = Date.now();

  // Reuse a single canvas across all frames to avoid allocation/GC overhead
  const frameCanvas = createCanvas(width, height);
  const ctx = frameCanvas.getContext('2d');

  // Pre-extract base map as raw pixels for fast frame restore
  const baseMapCtx = baseMapCanvas.getContext('2d');
  const baseMapPixels = baseMapCtx.getImageData(0, 0, width, height);

  for (let frameIdx = 0; frameIdx < totalFrameCount; frameIdx++) {
    const transitionIdx = Math.min(
      Math.floor(frameIdx / framesPerTransition),
      config.timeline.length - 2,
    );
    const frameInTransition = frameIdx - transitionIdx * framesPerTransition;
    const t = frameInTransition / framesPerTransition;

    const timelineA = config.timeline[transitionIdx];
    const timelineB = config.timeline[transitionIdx + 1];

    // Fast base map restore via raw pixel copy
    ctx.putImageData(baseMapPixels, 0, 0);

    // Interpolate & draw GeoJSON for each layer (using pre-computed matches)
    for (const layer of config.layers) {
      const pairs = matchedPairsPerTransition[transitionIdx].get(layer.layer_id) || [];

      const interpolatedFeatures: InterpolatedFeature[] = [];
      for (const pair of pairs) {
        if (pair.a && pair.b) {
          interpolatedFeatures.push(interpolatePolygons(pair.a, pair.b, t));
        } else if (pair.a) {
          interpolatedFeatures.push(pair.a);
        } else if (pair.b) {
          interpolatedFeatures.push(pair.b);
        }
      }

      renderGeoJsonLayer(ctx, interpolatedFeatures, layerStyleMap, proj);
    }

    // Draw date/time overlay
    const overlayText = interpolateOverlayText(
      timelineA.date_display, timelineB.date_display,
      timelineA.time_display, timelineB.time_display, t,
    );
    drawOverlay(ctx, {
      dateDisplay: overlayText.dateDisplay,
      timeDisplay: overlayText.timeDisplay,
      titleDisplay: config.project_title,
    }, width, height);

    // Write raw frame pixels to encoder (avoids expensive PNG encode/decode)
    const rawBuffer = frameCanvas.toBuffer('raw');
    await writeFrame(encoder.stdin, rawBuffer);

    // Progress
    if (onProgress) {
      onProgress(frameIdx + 1, totalFrameCount);
    } else if ((frameIdx + 1) % 10 === 0 || frameIdx === totalFrameCount - 1) {
      const elapsed = (Date.now() - startTime) / 1000;
      const fps = (frameIdx + 1) / elapsed;
      const remaining = (totalFrameCount - frameIdx - 1) / fps;
      log.info({
        frame: frameIdx + 1,
        total: totalFrameCount,
        percent: ((frameIdx + 1) / totalFrameCount * 100).toFixed(1),
        elapsed_s: elapsed.toFixed(1),
        remaining_s: remaining.toFixed(1),
        fps: fps.toFixed(2),
      }, 'Render progress');
    }
  }

  // ── Step 8: Finalize encoding ──
  log.info('Finalizing video encoding...');
  closeEncoder(encoder.stdin);
  await encoder.promise;

  const totalTime = (Date.now() - startTime) / 1000;
  log.info({
    output: outputPath,
    total_time_s: totalTime.toFixed(1),
    avg_fps: (totalFrameCount / totalTime).toFixed(2),
    total_frames: totalFrameCount,
  }, 'Video saved successfully');
}
