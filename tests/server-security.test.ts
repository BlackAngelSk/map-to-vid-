import { describe, it, expect } from 'vitest';
import { sanitizeId, sanitizeFilename, safePath } from '../src/server.js';
import { resolve } from 'path';

describe('sanitizeId', () => {
  it('passes through valid IDs', () => {
    expect(sanitizeId('my_project-1')).toBe('my_project-1');
  });

  it('strips path traversal sequences', () => {
    expect(sanitizeId('../../../etc/passwd')).toBe('etcpasswd');
  });

  it('strips dots and slashes but keeps alphanumeric', () => {
    // ..%2F..%2Fetc/passwd → dots stripped, / stripped, % stripped, 2F kept as alphanumeric
    expect(sanitizeId('..%2F..%2Fetc/passwd')).toBe('2F2Fetcpasswd');
  });

  it('strips null bytes', () => {
    expect(sanitizeId('test\x00evil')).toBe('testevil');
  });

  it('truncates long IDs', () => {
    const long = 'a'.repeat(100);
    expect(sanitizeId(long).length).toBe(64);
  });

  it('returns empty string for all-special chars', () => {
    expect(sanitizeId('../../')).toBe('');
  });
});

describe('sanitizeFilename', () => {
  it('passes through valid filenames', () => {
    expect(sanitizeFilename('data.geojson')).toBe('data.geojson');
  });

  it('strips path components using basename', () => {
    expect(sanitizeFilename('../../../etc/passwd')).toBe('passwd');
  });

  it('replaces unsafe characters', () => {
    // space → _, ( → _, ) → _ => file_name__1_.geojson
    expect(sanitizeFilename('file name (1).geojson')).toBe('file_name__1_.geojson');
  });

  it('handles directory traversal in basename', () => {
    expect(sanitizeFilename('/uploads/../../etc/passwd')).toBe('passwd');
  });

  it('truncates long filenames', () => {
    const long = 'a'.repeat(200) + '.geojson';
    expect(sanitizeFilename(long).length).toBeLessThanOrEqual(128);
  });
});

describe('safePath', () => {
  const base = '/home/project/uploads';

  it('returns valid path for safe segments', () => {
    const result = safePath(base, 'file.geojson');
    expect(result).toBe(resolve(base, 'file.geojson'));
  });

  it('rejects path traversal with ..', () => {
    const result = safePath(base, '../etc/passwd');
    expect(result).toBeNull();
  });

  it('rejects absolute path segments', () => {
    const result = safePath(base, '/etc/passwd');
    expect(result).toBeNull();
  });

  it('rejects null byte injection', () => {
    const result = safePath(base, 'file\x00.geojson');
    expect(result).toBeNull();
  });

  it('accepts nested safe paths', () => {
    const result = safePath(base, 'subdir', 'file.geojson');
    expect(result).toBe(resolve(base, 'subdir/file.geojson'));
  });
});
