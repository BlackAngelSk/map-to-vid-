// ──────────────────────────────────────────────
// Video Encoder – Pipes raw pixel frames into
// FFmpeg for H.264 MP4 encoding.
// ──────────────────────────────────────────────

import { spawn, execSync, ChildProcess } from 'child_process';
import type { Writable } from 'stream';

export interface EncoderOptions {
  width: number;
  height: number;
  frameRate: number;
  outputPath: string;
  codec?: string;       // default: libx264
  crf?: number;         // quality: 18=high 23=default 28=low
  pixelFormat?: string; // default: yuv420p
}

/** Check if FFmpeg is installed and return its version string, or null. */
export function checkFFmpegAvailable(): string | null {
  try {
    const version = execSync('ffmpeg -version', { encoding: 'utf-8', timeout: 5000 });
    const match = version.match(/ffmpeg version (\S+)/);
    return match ? match[1] : 'unknown';
  } catch {
    return null;
  }
}

/**
 * Create an FFmpeg process that accepts raw BGRA pixel frames on stdin
 * and produces an H.264 MP4 video.
 */
export function createEncoder(opts: EncoderOptions): {
  process: ChildProcess;
  stdin: Writable;
  promise: Promise<void>;
} {
  const {
    width,
    height,
    frameRate,
    outputPath,
    codec = 'libx264',
    crf = 20,
    pixelFormat = 'yuv420p',
  } = opts;

  // Ensure even dimensions for H.264
  const safeW = width % 2 === 0 ? width : width + 1;
  const safeH = height % 2 === 0 ? height : height + 1;
  const needsScale = safeW !== width || safeH !== height;

  const args = [
    '-y',
    '-f', 'rawvideo',
    '-pix_fmt', 'bgra',
    '-s', `${width}x${height}`,
    '-framerate', String(frameRate),
    '-i', 'pipe:0',
  ];

  // Only add scale filter when dimensions actually need adjustment
  if (needsScale) {
    args.push('-vf', `scale=${safeW}:${safeH}`);
  }

  args.push(
    '-c:v', codec,
    '-crf', String(crf),
    '-preset', 'fast',
    '-pix_fmt', pixelFormat,
    '-movflags', '+faststart',
    '-an',
    outputPath,
  );

  const proc = spawn('ffmpeg', args, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stderrData = '';
  if (proc.stderr) {
    proc.stderr.on('data', (chunk: Buffer) => {
      stderrData += chunk.toString();
      // Keep buffer bounded to prevent unbounded memory growth
      if (stderrData.length > 65536) {
        stderrData = stderrData.slice(-32768);
      }
    });
  }

  const promise = new Promise<void>((resolve, reject) => {
    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `FFmpeg exited with code ${code}\n` +
            `Command: ffmpeg ${args.join(' ')}\n` +
            `Last output:\n${stderrData.slice(-3000)}`,
          ),
        );
      }
    });

    proc.on('error', (err) => {
      reject(
        new Error(
          `FFmpeg spawn error: ${err.message}\n` +
          'Make sure FFmpeg is installed and available in your PATH.\n' +
          'Install: https://ffmpeg.org/download.html',
        ),
      );
    });
  });

  return { process: proc, stdin: proc.stdin!, promise };
}

/** Write a raw pixel buffer to the encoder's stdin. */
export function writeFrame(stdin: Writable, frameBuffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = stdin.write(frameBuffer, (err) => {
      if (err) reject(err);
      else resolve();
    });
    if (!ok) {
      stdin.once('drain', resolve);
    }
  });
}

/** Close the encoder's stdin to signal end of frames. */
export function closeEncoder(stdin: Writable): void {
  stdin.end();
}
