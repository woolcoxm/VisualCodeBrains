import { existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import * as path from 'node:path';

/**
 * Starts the scripted lesson (demo/run.ts) in a real VS Code window, against a real model.
 * Unless BRAIN_NO_PICTURES=1 is set, the lesson pauses after each step until a picture of
 * the window has been taken; demo/pictures.ps1 takes them, in a second terminal.
 *
 *   BRAIN_API_KEY=<key> npm run demo -- <address> <model>
 *
 * What the run leaves behind (its pictures, the transcript, the learner's answers, the
 * goal checks) goes into build/demo. Each run starts that folder empty, after moving what
 * the run before left into build/demo/run-1, run-2, and so on.
 *
 * To go on with a lesson that an earlier run began, set BRAIN_PROJECT_DIR to the folder
 * it named then, and BRAIN_CONTINUE=1. Everything else the run can be told is described
 * at the top of demo/run.ts.
 */

const [apiUrl, model] = process.argv.slice(2);
if (!apiUrl || !model) {
  console.error('Usage: npm run demo -- <address> <model>   (the key comes from the BRAIN_API_KEY environment variable)');
  process.exit(2);
}

// What the run before left is kept, run by run, and the notes of this one start empty.
const pictures = path.join(__dirname, '..', '..', 'build', 'demo');
if (existsSync(pictures)) {
  const earlier = readdirSync(pictures).flatMap((name) => /^run-(\d+)$/.exec(name)?.[1] ?? []);
  const last = earlier.reduce((most, number) => Math.max(most, Number(number)), 0);
  const kept = path.join(pictures, `run-${last + 1}`);
  let moved = false;
  for (const name of readdirSync(pictures)) {
    if (!/^run-\d+$/.test(name)) {
      mkdirSync(kept, { recursive: true });
      renameSync(path.join(pictures, name), path.join(kept, name));
      moved = true;
    }
  }
  if (moved) {
    console.log(`What the run before left is now in build/demo/run-${last + 1}`);
  }
}
mkdirSync(pictures, { recursive: true });

process.env.BRAIN_DEMO = '1';
process.env.BRAIN_API_URL = apiUrl;
process.env.BRAIN_MODEL = model;
void import('./smoke.js');
