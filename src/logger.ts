// ──────────────────────────────────────────────
// Structured Logger
// Pino-based logger with file + console output,
// configurable log levels, and request context.
// ──────────────────────────────────────────────

import pino from 'pino';

const isTest = process.env.NODE_ENV === 'test' || process.argv.some(a => a.includes('vitest'));
const isDev = process.env.NODE_ENV !== 'production';

// Only enable pretty transport if pino-pretty is installed.
// We try to detect it, but always fall back gracefully.
let prettyTransport: pino.TransportSingleOptions | undefined;
if (isDev && !isTest) {
  try {
    // Try to resolve the module path — throws if not found
    const { createRequire } = await import('module');
    const require = createRequire(import.meta.url);
    require.resolve('pino-pretty');
    prettyTransport = {
      target: 'pino-pretty',
      options: { colorize: true, translateTime: 'HH:MM:ss.l', ignore: 'pid,hostname' },
    };
  } catch {
    // pino-pretty not installed — fall back to plain JSON
  }
}

/** Root logger — import this in all modules. */
export const logger = pino({
  level: process.env.LOG_LEVEL || (isTest ? 'silent' : 'info'),
  transport: prettyTransport,
  // Base context attached to every log line
  base: { pid: process.pid, service: 'map-to-vid' },
});

/**
 * Create a child logger with a module name for contextual logging.
 * Usage: const log = moduleLogger('renderer');
 *        log.info({ frame: 42 }, 'Rendering frame');
 */
export function moduleLogger(module: string): pino.Logger {
  return logger.child({ module });
}

/**
 * Error serializer that extracts stack traces and error context.
 * Use as: log.error(serializeError(err), 'Render failed');
 */
export function serializeError(err: unknown): { err: { type: string; message: string; stack?: string } } {
  if (err instanceof Error) {
    return {
      err: {
        type: err.constructor.name,
        message: err.message,
        stack: err.stack,
      },
    };
  }
  return {
    err: {
      type: 'Unknown',
      message: String(err),
    },
  };
}

/**
 * Create an Express request logger middleware.
 * Logs method, URL, status code, and response time.
 */
export function requestLogger(): (req: any, res: any, next: any) => void {
  return (req: any, res: any, next: any) => {
    const start = Date.now();
    const child = logger.child({ module: 'http' });

    res.on('finish', () => {
      const duration = Date.now() - start;
      const level = res.statusCode >= 400 ? 'warn' : 'info';
      child[level]({
        method: req.method,
        url: req.originalUrl || req.url,
        status: res.statusCode,
        duration_ms: duration,
        ip: req.ip,
      }, `${req.method} ${req.originalUrl || req.url} ${res.statusCode} ${duration}ms`);
    });

    next();
  };
}

export default logger;
