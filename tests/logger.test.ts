import { describe, it, expect, vi } from 'vitest';
import { logger, moduleLogger, serializeError, requestLogger } from '../src/logger.js';

describe('logger', () => {
  it('exports a pino logger instance', () => {
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe('function');
    expect(typeof logger.warn).toBe('function');
    expect(typeof logger.error).toBe('function');
    expect(typeof logger.debug).toBe('function');
  });

  it('creates child loggers with module name', () => {
    const child = moduleLogger('test-module');
    expect(child).toBeDefined();
    expect(typeof child.info).toBe('function');
  });

  it('serializes Error objects', () => {
    const err = new Error('test error');
    const serialized = serializeError(err);
    expect(serialized.err.type).toBe('Error');
    expect(serialized.err.message).toBe('test error');
    expect(serialized.err.stack).toBeDefined();
  });

  it('serializes unknown error types', () => {
    const serialized = serializeError('string error');
    expect(serialized.err.type).toBe('Unknown');
    expect(serialized.err.message).toBe('string error');
  });

  it('serializes null/undefined errors', () => {
    const serialized = serializeError(null);
    expect(serialized.err.type).toBe('Unknown');
    expect(serialized.err.message).toBe('null');
  });
});

describe('requestLogger middleware', () => {
  it('returns a function', () => {
    const middleware = requestLogger();
    expect(typeof middleware).toBe('function');
  });

  it('calls next()', () => {
    const middleware = requestLogger();
    const next = vi.fn();
    const on = vi.fn();
    const res: any = { on, statusCode: 200 };
    const req: any = { method: 'GET', originalUrl: '/test', ip: '127.0.0.1' };

    middleware(req, res, next);

    expect(next).toHaveBeenCalled();
  });

  it('logs on response finish', () => {
    const middleware = requestLogger();
    const next = vi.fn();
    const res: any = { on: vi.fn(), statusCode: 200 };
    const req: any = { method: 'GET', originalUrl: '/test', ip: '127.0.0.1' };

    middleware(req, res, next);

    // Simulate response finish
    const finishCb = res.on.mock.calls.find((c: any[]) => c[0] === 'finish')?.[1];
    expect(finishCb).toBeDefined();

    // Should not throw
    if (finishCb) finishCb();
  });
});
