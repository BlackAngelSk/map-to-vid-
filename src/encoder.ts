// ──────────────────────────────────────────────
// Video Encoder – Pipes raw pixel frames into
// FFmpeg for H.264 MP4 encoding.
// ──────────────────────────────────────────────

import { spawn, ChildProcess } from 'child_process';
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

  const args = [
    '-y',                            // overwrite output
    '-f', 'rawvideo',              // input format: raw pixels (avoids PNG encode/decode)
    '-pix_fmt', 'bgra',            // BGRA byte order (matches Cairo ARGB32 on little-endian)
    '-s', `${width}x${height}`,    // raw frame dimensions
    '-framerate', String(frameRate), // input frame rate
    '-i', 'pipe:0',                 // read from stdin
    '-vf', `scale=${safeW}:${safeH}`, // ensure even dimensions for H.264
    '-c:v', codec,                  // video codec
    '-crf', String(crf),           // quality level
    '-preset', 'fast',             // faster encoding (was 'medium')
    '-pix_fmt', pixelFormat,       // output pixel format (H.264 compatibility)
    '-movflags', '+faststart',     // web-optimized MP4
    '-an',                          // no audio stream
    outputPath,
  ];

  const proc = spawn('ffmpeg', args, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stderrData = '';
  if (proc.stderr) {
    proc.stderr.on('data', (chunk: Buffer) => {
      stderrData += chunk.toString();
    });
  }

  const promise = new Promise<void>((resolve, reject) => {
    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}\n${stderrData.slice(-2000)}`));
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`FFmpeg spawn error: ${err.message}`));
    });
  });

  return {
    process: proc,
    stdin: proc.stdin!,
    promise,
  };
}

/**
 * Write a raw pixel buffer to the encoder's stdin.
 */
export function writeFrame(stdin: Writable, frameBuffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = stdin.write(frameBuffer, (err) => {
      if (err) reject(err);
      else resolve();
    });
    if (!ok) {
      // Backpressure: wait for drain
      stdin.once('drain', resolve);
    }
  });
}

/**
 * Close the encoder's stdin to signal end of frames.
 */
export function closeEncoder(stdin: Writable): void {
  stdin.end();
}
