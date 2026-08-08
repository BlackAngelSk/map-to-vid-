// ──────────────────────────────────────────────
// Tile Fetcher – Fetches & composites OSM map
// tiles onto a node-canvas.
// ──────────────────────────────────────────────

import { createCanvas, Image } from 'canvas';
import { getTileRange } from './projection.js';
import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_SIZE = 256;
const USER_AGENT = 'MapToVid/1.0 (timelapse-renderer)';
const CACHE_DIR = join(process.cwd(), '.tile-cache');

interface TileCoord {
  x: number;
  y: number;
  z: number;
}

/** Build the URL for a single map tile */
function tileUrl(coord: TileCoord): string {
  return TILE_URL
    .replace('{z}', String(coord.z))
    .replace('{x}', String(coord.x))
    .replace('{y}', String(coord.y));
}

/** Cache key for a tile */
function tileCacheKey(coord: TileCoord): string {
  return `${coord.z}_${coord.x}_${coord.y}.png`;
}

/** Download a single tile image as a Buffer */
async function fetchTile(coord: TileCoord): Promise<Buffer> {
  // Check cache first
  if (!existsSync(CACHE_DIR)) mkdirSync(CACHE_DIR, { recursive: true });
  const cachePath = join(CACHE_DIR, tileCacheKey(coord));
  if (existsSync(cachePath)) {
    const { readFileSync } = await import('fs');
    return readFileSync(cachePath);
  }

  const url = tileUrl(coord);
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch tile ${coord.z}/${coord.x}/${coord.y}: ${response.status}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());

  // Cache to disk
  writeFileSync(cachePath, buffer);
  return buffer;
}

/** Load a Buffer into a node-canvas Image */
function bufferToImage(buf: Buffer): Image {
  const img = new Image();
  img.src = buf;
  return img;
}

/** Add a small delay to be polite to tile servers */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Render the base map onto a canvas by fetching and compositing tiles.
 *
 * @param centerLat   Center latitude of the viewport
 * @param centerLng   Center longitude of the viewport
 * @param zoom        Map zoom level
 * @param canvasW     Canvas width in pixels
 * @param canvasH     Canvas height in pixels
 * @returns           The canvas with the base map rendered
 */
export async function renderBaseMap(
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): Promise<ReturnType<typeof createCanvas>> {
  const { startX, startY, endX, endY } = getTileRange(centerLat, centerLng, zoom, canvasW, canvasH);

  const canvas = createCanvas(canvasW, canvasH);
  const ctx = canvas.getContext('2d');

  // Fill background with a neutral base color
  ctx.fillStyle = '#E8E4DE';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Calculate the center tile for positioning
  const { lngToTileX, latToTileY } = await import('./projection.js');
  const centerTileX = lngToTileX(centerLng, zoom);
  const centerTileY = latToTileY(centerLat, zoom);

  // Collect all tile coordinates
  const tiles: TileCoord[] = [];
  for (let y = startY; y <= endY; y++) {
    for (let x = startX; x <= endX; x++) {
      tiles.push({ x, y, z: zoom });
    }
  }

  // Fetch tiles with rate limiting (max 6 concurrent)
  const BATCH_SIZE = 6;
  const tileImages: Array<{ coord: TileCoord; img: Image }> = [];

  for (let i = 0; i < tiles.length; i += BATCH_SIZE) {
    const batch = tiles.slice(i, i + BATCH_SIZE);
    const buffers = await Promise.all(batch.map(fetchTile));

    for (let j = 0; j < batch.length; j++) {
      tileImages.push({ coord: batch[j], img: bufferToImage(buffers[j]) });
    }

    // Rate limit: pause between batches (be polite to OSM servers)
    if (i + BATCH_SIZE < tiles.length) {
      await delay(100);
    }
  }

  // Composite tiles onto canvas
  for (const { coord, img } of tileImages) {
    const px = (coord.x - centerTileX) * TILE_SIZE + canvasW / 2;
    const py = (coord.y - centerTileY) * TILE_SIZE + canvasH / 2;
    ctx.drawImage(img, px, py, TILE_SIZE, TILE_SIZE);
  }

  return canvas;
}

/**
 * Create a simple fallback map when tiles can't be fetched.
 * Renders a neutral grey background with grid lines.
 */
export function createFallbackMap(
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): ReturnType<typeof createCanvas> {
  const canvas = createCanvas(canvasW, canvasH);
  const ctx = canvas.getContext('2d');

  // Neutral background
  ctx.fillStyle = '#D4D0CA';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Subtle grid
  ctx.strokeStyle = '#C8C4BE';
  ctx.lineWidth = 0.5;
  const gridSize = 50;
  for (let x = 0; x <= canvasW; x += gridSize) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvasH);
    ctx.stroke();
  }
  for (let y = 0; y <= canvasH; y += gridSize) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvasW, y);
    ctx.stroke();
  }

  // Center crosshair
  ctx.strokeStyle = '#AAA8A2';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(canvasW / 2 - 20, canvasH / 2);
  ctx.lineTo(canvasW / 2 + 20, canvasH / 2);
  ctx.moveTo(canvasW / 2, canvasH / 2 - 20);
  ctx.lineTo(canvasW / 2, canvasH / 2 + 20);
  ctx.stroke();

  return canvas;
}
