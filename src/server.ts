// ──────────────────────────────────────────────
// Web UI Server
// Express backend for the map-to-vid web interface.
// ──────────────────────────────────────────────

import express from 'express';
import { resolve, join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import {
  existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync,
  unlinkSync, statSync,
} from 'fs';
import { spawn, ChildProcess } from 'child_process';
import type { Request, Response, NextFunction } from 'express';
import { ProjectConfig, parseResolution, totalFrames } from './config.js';
import { logger, moduleLogger, serializeError, requestLogger } from './logger.js';

const log = moduleLogger('server');

// ── Security helpers ──────────────────────────

/** Sanitize a project ID — strip anything not alphanumeric, dash, or underscore. */
export function sanitizeId(id: string | string[]): string {
  const raw = Array.isArray(id) ? id[0] : id;
  return (raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

/** Sanitize a filename — strip path separators and null bytes, restrict to safe characters. */
export function sanitizeFilename(name: string | string[]): string {
  const raw = Array.isArray(name) ? name[0] : name;
  if (!raw) return '';
  // Use basename to strip any directory components
  const base = basename(raw);
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 128);
}

/** Resolve a path and verify it stays within the allowed base directory. */
export function safePath(baseDir: string, ...segments: string[]): string | null {
  // Reject null bytes — they can truncate paths at the OS level
  for (const seg of segments) {
    if (seg.includes('\0')) return null;
  }
  const resolved = resolve(baseDir, ...segments);
  const normalizedBase = resolve(baseDir);
  if (!resolved.startsWith(normalizedBase)) return null; // path traversal attempt
  return resolved;
}

// ── Auth middleware ────────────────────────────

const API_KEY = process.env.MAPTOVID_API_KEY;

function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Skip auth if no API key is configured (local development mode)
  if (!API_KEY) { next(); return; }
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (token !== API_KEY) {
    res.status(401).json({ error: 'Unauthorized — set MAPTOVID_API_KEY env var' });
    return;
  }
  next();
}

// ── App setup ─────────────────────────────────

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

const ROOT = resolve(__dirname, '..');
const PUBLIC_DIR = join(ROOT, 'public');
const UPLOADS_DIR = join(ROOT, 'uploads');
const OUTPUT_DIR = join(ROOT, 'output');
const PROJECTS_DIR = join(ROOT, 'projects');

[UPLOADS_DIR, OUTPUT_DIR, PROJECTS_DIR].forEach((d) => {
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
});

app.use(express.json({ limit: '50mb' }));
app.use(requestLogger());
app.use(express.static(PUBLIC_DIR));
app.use('/output', express.static(OUTPUT_DIR));
app.use('/uploads', express.static(UPLOADS_DIR));

// ── Render state ──────────────────────────────
interface RenderJob {
  id: string;
  status: 'idle' | 'rendering' | 'done' | 'error';
  progress: number;
  totalFrames: number;
  currentFrame: number;
  startTime: number;
  outputPath: string;
  outputFilename: string;
  error?: string;
  process?: ChildProcess;
}

let currentJob: RenderJob = {
  id: '', status: 'idle', progress: 0, totalFrames: 0,
  currentFrame: 0, startTime: 0, outputPath: '', outputFilename: '',
};

// ── Projects API (authenticated) ──────────────
app.get('/api/projects', authMiddleware, (_req, res) => {
  try {
    const files = readdirSync(PROJECTS_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('_'));
    const projects = files.map((f) => {
      const id = f.replace('.json', '');
      let title = id;
      try { title = JSON.parse(readFileSync(join(PROJECTS_DIR, f), 'utf-8')).project_title || id; } catch { /* use id */ }
      return { id, title };
    });
    res.json(projects);
  } catch { res.json([]); }
});

app.get('/api/projects/:id', authMiddleware, (req, res) => {
  const id = sanitizeId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid project ID' });
  const fp = safePath(PROJECTS_DIR, `${id}.json`);
  if (!fp || !existsSync(fp)) return res.status(404).json({ error: 'Not found' });
  res.json(JSON.parse(readFileSync(fp, 'utf-8')));
});

app.post('/api/projects/:id', authMiddleware, (req, res) => {
  const id = sanitizeId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid project ID' });
  const fp = safePath(PROJECTS_DIR, `${id}.json`);
  if (!fp) return res.status(400).json({ error: 'Invalid path' });
  writeFileSync(fp, JSON.stringify(req.body, null, 2));
  res.json({ ok: true });
});

app.delete('/api/projects/:id', authMiddleware, (req, res) => {
  const id = sanitizeId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid project ID' });
  const fp = safePath(PROJECTS_DIR, `${id}.json`);
  if (fp && existsSync(fp)) unlinkSync(fp);
  res.json({ ok: true });
});

// ── Upload GeoJSON (authenticated) ────────────
app.post('/api/upload', authMiddleware, (req, res) => {
  if (!req.body?.filename || !req.body?.content) {
    return res.status(400).json({ error: 'Missing filename or content' });
  }
  const safeName = sanitizeFilename(req.body.filename);
  if (!safeName) return res.status(400).json({ error: 'Invalid filename' });
  const fp = safePath(UPLOADS_DIR, safeName);
  if (!fp) return res.status(400).json({ error: 'Invalid path' });
  writeFileSync(fp, req.body.content);
  res.json({ ok: true, path: `uploads/${safeName}`, filename: safeName });
});

app.get('/api/uploads', authMiddleware, (_req, res) => {
  try {
    res.json(readdirSync(UPLOADS_DIR).filter((f) => f.endsWith('.geojson')));
  } catch { res.json([]); }
});

app.delete('/api/uploads/:filename', authMiddleware, (req, res) => {
  const name = sanitizeFilename(req.params.filename);
  if (!name) return res.status(400).json({ error: 'Invalid filename' });
  const fp = safePath(UPLOADS_DIR, name);
  if (fp && existsSync(fp)) unlinkSync(fp);
  res.json({ ok: true });
});

// ── Videos (authenticated) ────────────────────
app.get('/api/videos', authMiddleware, (_req, res) => {
  try {
    const files = readdirSync(OUTPUT_DIR).filter((f) => f.endsWith('.mp4'));
    res.json(files.map((f) => ({
      name: f, url: `/output/${f}`, size: statSync(join(OUTPUT_DIR, f)).size,
    })));
  } catch { res.json([]); }
});

app.delete('/api/videos/:filename', authMiddleware, (req, res) => {
  const name = sanitizeFilename(req.params.filename);
  if (!name) return res.status(400).json({ error: 'Invalid filename' });
  const fp = safePath(OUTPUT_DIR, name);
  if (fp && existsSync(fp)) unlinkSync(fp);
  res.json({ ok: true });
});

// ── Render API (authenticated) ────────────────
app.post('/api/render', authMiddleware, (req, res) => {
  if (currentJob.status === 'rendering') {
    return res.status(409).json({ error: 'A render is already in progress' });
  }

  const config: ProjectConfig = req.body;
  if (!config?.timeline || config.timeline.length < 2) {
    return res.status(400).json({ error: 'Need at least 2 timeline entries' });
  }

  // Resolve geojson paths — support both geojson_url and inline polygons
  for (const entry of config.timeline) {
    if ((entry as any).polygons_inline) {
      // Write inline polygons to a temp file (with sanitized name)
      const tmpName = `_inline_${Date.now()}_${Math.random().toString(36).slice(2,6)}.geojson`;
      const tmpPath = safePath(UPLOADS_DIR, tmpName);
      if (!tmpPath) return res.status(400).json({ error: 'Invalid inline data path' });
      writeFileSync(tmpPath, JSON.stringify((entry as any).polygons_inline));
      entry.geojson_url = tmpPath;
    } else if (entry.geojson_url && !entry.geojson_url.startsWith('/')) {
      const safeBasename = sanitizeFilename(basename(entry.geojson_url));
      if (safeBasename) {
        const uploadPath = safePath(UPLOADS_DIR, safeBasename);
        const rootPath = safePath(ROOT, entry.geojson_url);
        if (uploadPath && existsSync(uploadPath)) {
          entry.geojson_url = uploadPath;
        } else if (rootPath && existsSync(rootPath)) {
          entry.geojson_url = rootPath;
        }
      }
    }
  }

  const safeName = (config.project_title || 'output')
    .replace(/[^a-zA-Z0-9 ]/g, '').replace(/\s+/g, '_').toLowerCase();
  const ts = Date.now();
  const outputFilename = `${safeName}_${ts}.mp4`;
  const outputPath = join(OUTPUT_DIR, outputFilename);
  const configPath = join(PROJECTS_DIR, '_last_render.json');

  writeFileSync(configPath, JSON.stringify(config, null, 2));

  const { width, height } = parseResolution(config.resolution);
  const totalFrameCount = totalFrames(config);

  currentJob = {
    id: `render_${ts}`, status: 'rendering', progress: 0,
    totalFrames: totalFrameCount, currentFrame: 0, startTime: Date.now(),
    outputPath, outputFilename,
  };

  const child = spawn('npx', ['tsx', 'src/index.ts', configPath, outputPath], {
    cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'],
  });
  currentJob.process = child;

  let buf = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    buf += chunk.toString();
    const m = buf.match(/Frame (\d+)\/(\d+)/);
    if (m) {
      currentJob.currentFrame = parseInt(m[1], 10);
      currentJob.totalFrames = parseInt(m[2], 10);
      currentJob.progress = currentJob.currentFrame / currentJob.totalFrames;
    }
    if (buf.length > 4096) buf = buf.slice(-2048);
  });

  child.on('close', (code) => {
    currentJob.status = code === 0 ? 'done' : 'error';
    if (code !== 0) currentJob.error = `Exit code ${code}`;
    currentJob.progress = code === 0 ? 1 : currentJob.progress;
    currentJob.process = undefined;

    if (code === 0) {
      log.info({ jobId: currentJob.id, outputFilename: currentJob.outputFilename }, 'Render completed successfully');
    } else {
      log.error({ jobId: currentJob.id, exitCode: code, error: currentJob.error }, 'Render process failed');
    }
  });

  child.on('error', (err) => {
    currentJob.status = 'error';
    currentJob.error = err.message;
    currentJob.process = undefined;
    log.error(serializeError(err), 'Failed to spawn render process');
  });

  res.json({ ok: true, jobId: currentJob.id, totalFrames: currentJob.totalFrames });
});

app.get('/api/render/progress', authMiddleware, (_req, res) => {
  const elapsed = currentJob.status === 'rendering' ? (Date.now() - currentJob.startTime) / 1000 : 0;
  const fps = currentJob.currentFrame > 0 && elapsed > 0 ? currentJob.currentFrame / elapsed : 0;
  const remaining = fps > 0 ? (currentJob.totalFrames - currentJob.currentFrame) / fps : 0;

  res.json({
    status: currentJob.status,
    progress: currentJob.progress,
    currentFrame: currentJob.currentFrame,
    totalFrames: currentJob.totalFrames,
    elapsed: Math.round(elapsed),
    remaining: Math.round(remaining),
    fps: Math.round(fps * 10) / 10,
    outputFilename: currentJob.status === 'done' ? currentJob.outputFilename : null,
    outputUrl: currentJob.status === 'done' ? `/output/${currentJob.outputFilename}` : null,
    error: currentJob.error,
  });
});

app.post('/api/render/cancel', authMiddleware, (_req, res) => {
  if (currentJob.process) {
    currentJob.process.kill('SIGTERM');
    currentJob.status = 'idle';
    currentJob.process = undefined;
  }
  res.json({ ok: true });
});

// ── Start ─────────────────────────────────────
app.listen(PORT, () => {
  log.info({ port: PORT, auth: !!API_KEY }, 'Map-to-Video UI started');
  console.log(`\n🌐 Map-to-Video UI running at http://localhost:${PORT}`);
  if (API_KEY) {
    console.log('🔐 API key authentication enabled');
  } else {
    console.log('🔓 No API key set — running in open mode (set MAPTOVID_API_KEY to enable auth)');
  }
  console.log('');
});



