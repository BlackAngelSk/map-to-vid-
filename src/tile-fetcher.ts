// ──────────────────────────────────────────────
// Tile Fetcher – Fetches & composites OSM map
// tiles onto a node-canvas.
// ──────────────────────────────────────────────

import { createCanvas, Image } from 'canvas';
import { ProjectionContext, TILE_SIZE } from './projection.js';
import { readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import { moduleLogger, serializeError } from './logger.js';

const log = moduleLogger('tiles');

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const USER_AGENT = 'MapToVid/1.0 (timelapse-renderer)';
const CACHE_DIR = join(process.cwd(), '.tile-cache');
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 500;
const BATCH_SIZE = 2; // OSM policy: max 2 concurrent connections
const BATCH_DELAY_MS = 200;

interface TileCoord {
  x: number;
  y: number;
  z: number;
}

function tileUrl(coord: TileCoord): string {
  return TILE_URL
    .replace('{z}', String(coord.z))
    .replace('{x}', String(coord.x))
    .replace('{y}', String(coord.y));
}

function tileCachePath(coord: TileCoord): string {
  return join(CACHE_DIR, `${coord.z}_${coord.x}_${coord.y}.png`);
}

async function ensureCacheDir(): Promise<void> {
  if (!existsSync(CACHE_DIR)) {
    await mkdir(CACHE_DIR, { recursive: true });
  }
}

/** Fetch a single tile with retry logic and async I/O. */
async function fetchTile(coord: TileCoord): Promise<Buffer> {
  const cachePath = tileCachePath(coord);

  // Check cache first (async read — no event loop blocking)
  try {
    return await readFile(cachePath);
  } catch {
    // Cache miss — fetch from network
  }

  const url = tileUrl(coord);
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
      });

      if (response.status === 429 || response.status >= 500) {
        // Rate limited or server error — retry with backoff
        log.warn({ tile: `${coord.z}/${coord.x}/${coord.y}`, status: response.status, attempt: attempt + 1 }, 'Tile fetch rate limited, retrying');
        await sleep(RETRY_DELAY_MS * Math.pow(2, attempt));
        continue;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url}`);
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      await writeFile(cachePath, buffer); // async cache write
      return buffer;
    } catch (err) {
      lastError = err as Error;
      if (attempt < MAX_RETRIES - 1) {
        log.debug({ tile: `${coord.z}/${coord.x}/${coord.y}`, attempt: attempt + 1, error: (err as Error).message }, 'Tile fetch retry');
        await sleep(RETRY_DELAY_MS * Math.pow(2, attempt));
      }
    }
  }

  log.error({ tile: `${coord.z}/${coord.x}/${coord.y}`, attempts: MAX_RETRIES }, 'Failed to fetch tile after retries');
  throw new Error(
    `Failed to fetch tile ${coord.z}/${coord.x}/${coord.y} after ${MAX_RETRIES} attempts: ${lastError?.message}`,
  );
}

function bufferToImage(buf: Buffer): Image {
  const img = new Image();
  img.src = buf;
  return img;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Render the base map onto a canvas by fetching and compositing tiles.
 */
export async function renderBaseMap(
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): Promise<ReturnType<typeof createCanvas>> {
  await ensureCacheDir();

  const proj = new ProjectionContext(centerLat, centerLng, zoom, canvasW, canvasH);
  const { startX, startY, endX, endY } = proj.getTileRange();

  const canvas = createCanvas(canvasW, canvasH);
  const ctx = canvas.getContext('2d');

  // Fill background with a neutral base color
  ctx.fillStyle = '#E8E4DE';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Collect all tile coordinates
  const tiles: TileCoord[] = [];
  for (let y = startY; y <= endY; y++) {
    for (let x = startX; x <= endX; x++) {
      tiles.push({ x, y, z: zoom });
    }
  }

  // Fetch tiles in small batches with rate limiting
  const tileImages: Array<{ coord: TileCoord; img: Image }> = [];
  for (let i = 0; i < tiles.length; i += BATCH_SIZE) {
    const batch = tiles.slice(i, i + BATCH_SIZE);
    const buffers = await Promise.all(batch.map(fetchTile));

    for (let j = 0; j < batch.length; j++) {
      tileImages.push({ coord: batch[j], img: bufferToImage(buffers[j]) });
    }

    if (i + BATCH_SIZE < tiles.length) {
      await sleep(BATCH_DELAY_MS);
    }
  }

  // Composite tiles onto canvas
  for (const { coord, img } of tileImages) {
    const px = (coord.x - proj.centerTileX) * TILE_SIZE + proj.halfCanvasW;
    const py = (coord.y - proj.centerTileY) * TILE_SIZE + proj.halfCanvasH;
    ctx.drawImage(img, px, py, TILE_SIZE, TILE_SIZE);
  }

  return canvas;
}

/**
 * Create a simple fallback map when tiles can't be fetched.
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

  ctx.fillStyle = '#D4D0CA';
  ctx.fillRect(0, 0, canvasW, canvasH);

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
