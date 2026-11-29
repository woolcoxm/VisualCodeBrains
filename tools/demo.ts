import { existsSync, readdirSync, rmSync } from 'node:fs';
import * as path from 'node:path';

/**
 * Starts the scripted lesson (demo/run.ts) in a real VS Code window, against a real model.
 * The lesson pauses after each step until a picture of the window has been taken;
 * demo/pictures.ps1 takes them. Run it in a second terminal while this runs.
 *
 *   BRAIN_API_KEY=<key> npm run demo -- <address> <model>
 *
 * To continue a lesson from the file it ended with, also set BRAIN_CONTINUE_FILE to that
 * file and BRAIN_CONTINUE to what the learner says to open with.
 */

const [apiUrl, model] = process.argv.slice(2);
if (!apiUrl || !model) {
  console.error('Usage: npm run demo -- <address> <model>   (the key comes from the BRAIN_API_KEY environment variable)');
  process.exit(2);
}

// Notes from an earlier run would make the lesson rush past its pauses, or end at once.
const pictures = path.join(__dirname, '..', '..', 'build', 'demo');
if (existsSync(pictures)) {
  for (const name of readdirSync(pictures, { recursive: true })) {
    if (String(name).endsWith('.done') || /^(finish|stop)$/.test(String(name).split(path.sep).pop() ?? '')) {
      rmSync(path.join(pictures, String(name)), { force: true });
    }
  }
}

process.env.BRAIN_DEMO = '1';
process.env.BRAIN_API_URL = apiUrl;
process.env.BRAIN_MODEL = model;
void import('./smoke.js');
