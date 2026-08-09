import { describe, it, expect } from 'vitest';
import { parseFFmpegError } from '../src/encoder.js';

describe('parseFFmpegError', () => {
  it('returns empty string for empty input', () => {
    expect(parseFFmpegError('')).toBe('');
  });

  it('extracts error lines', () => {
    const stderr = `frame=   1 fps=0.0 q=28.0 size=      12kB time=00:00:00.03 bitrate= 3276.8kbits/s speed=0.1x
[libx264 @ 0x...] error: cannot open file output.mp4
frame=   2 fps=0.0 q=28.0 size=      24kB`;
    const result = parseFFmpegError(stderr);
    expect(result).toContain('cannot open file');
  });

  it('extracts "No such file" errors', () => {
    const stderr = 'ffmpeg: /tmp/output.mp4: No such file or directory';
    const result = parseFFmpegError(stderr);
    expect(result).toContain('No such file');
  });

  it('extracts "codec not found" errors', () => {
    const stderr = 'Encoder (libx264_custom) not found';
    const result = parseFFmpegError(stderr);
    expect(result).toContain('not found');
  });

  it('returns empty when no errors found', () => {
    const stderr = `frame=  60 fps=30 q=28.0 size=    1024kB time=00:00:02.00 bitrate=4194.3kbits/s speed=1x`;
    const result = parseFFmpegError(stderr);
    expect(result).toBe('');
  });

  it('caps output at 10 unique lines', () => {
    const lines = Array.from({ length: 20 }, (_, i) => `error: something went wrong ${i % 5}`).join('\n');
    const result = parseFFmpegError(lines);
    // 20 lines, 5 unique after dedup (0-4), but cap is 10 so all 5 come through
    expect(result.split('\n').length).toBe(5);
  });
});
