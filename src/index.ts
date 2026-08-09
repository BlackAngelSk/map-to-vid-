// ──────────────────────────────────────────────
// CLI Entry Point
// Usage: npx tsx src/index.ts <config.json>
// ──────────────────────────────────────────────

import { resolve, dirname } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { loadConfig } from './config.js';
import { renderVideo } from './renderer.js';
import { moduleLogger, serializeError } from './logger.js';

const log = moduleLogger('cli');

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.log(`
🗺️  Map-to-Video — Animated Frontline Map Timelapse Generator
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Usage:
  npx tsx src/index.ts <config.json> [output.mp4]

Examples:
  npx tsx src/index.ts sample/config.json
  npx tsx src/index.ts sample/config.json output/my_video.mp4

Config format: See sample/config.json for the full schema.
`);
    process.exit(0);
  }

  const configPath = resolve(args[0]);
  if (!existsSync(configPath)) {
    log.error({ path: configPath }, 'Config file not found');
    console.error(`❌ Config file not found: ${configPath}`);
    process.exit(1);
  }

  const config = loadConfig(configPath);
  const outputPath = args[1]
    ? resolve(args[1])
    : resolve(dirname(configPath), '..', 'output', `${config.project_title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.mp4`);

  // Ensure output directory exists
  const outputDir = dirname(outputPath);
  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true });
  }

  try {
    await renderVideo(config, outputPath);
  } catch (err) {
    log.error(serializeError(err), 'Render failed');
    process.exit(1);
  }
}

main();
