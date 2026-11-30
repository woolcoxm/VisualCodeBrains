import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { problemWith, readLearnerMoves, withMove, type Files } from '../demo/learner';

/**
 * Rebuilds the learner's files from the answers the model playing the learner gave, in
 * the order it gave them: every answer that was used, read again and applied again. It
 * is for when the test rig lost or damaged the learner's work, so that the lesson goes on
 * from what the learner really wrote, and nothing is written on the learner's behalf.
 *
 *   node out/tools/replayLearner.js <project folder> <learner-answers.md>...
 *
 * An answer that would not be used today, because reading it has been made stricter since,
 * is left out, and said so.
 */

const [folder, ...logs] = process.argv.slice(2);
if (!folder || logs.length === 0) {
  console.error('Usage: node out/tools/replayLearner.js <project folder> <learner-answers.md>...');
  process.exit(2);
}

/** Each answer with what it was for, in the order they were given. */
function answersOf(log: string): { step: string; attempt: string; used: boolean; answer: string }[] {
  const out: { step: string; attempt: string; used: boolean; answer: string }[] = [];
  for (const part of readFileSync(log, 'utf8').split(/^## /m).slice(1)) {
    const head = /^step (\d+), attempt (\d+)( \(not used\))?/.exec(part);
    if (!head) {
      continue;
    }
    out.push({ step: head[1], attempt: head[2], used: head[3] === undefined, answer: part.slice(head[0].length).replace(/\n\n> [\s\S]*$/m, '\n').trim() });
  }
  return out;
}

// The learner's files start empty, so that the result is only what the learner made.
const files: Files = new Map();
let lastFile = '';
for (const log of logs) {
  for (const { step, attempt, used, answer } of answersOf(log)) {
    if (!used) {
      console.log(`step ${step}, attempt ${attempt}: not used at the time, and not now`);
      continue;
    }
    const moves = readLearnerMoves(answer, lastFile);
    const changes = moves.filter((move) => move.kind !== 'say');
    const problem = changes.map((move) => problemWith(move, files)).find((found) => found !== undefined);
    if (moves.length === 0 || problem) {
      console.log(`step ${step}, attempt ${attempt}: LEFT OUT (${problem ?? 'not an answer in one of the forms'})`);
      continue;
    }
    for (const move of changes) {
      const next = withMove(move, files);
      for (const [name, content] of next) {
        if (content !== files.get(name)) {
          files.set(name, content);
        }
      }
      lastFile = move.file;
      console.log(`step ${step}, attempt ${attempt}: ${move.kind} ${move.file}`);
    }
  }
}

for (const name of readdirSync(folder, { recursive: true }) as string[]) {
  if (/\.(cpp|h|py|js|html?)$/i.test(name) && !files.has(name.replace(/\\/g, '/'))) {
    throw new Error(`${name} is in the folder but no answer of the learner made it; remove it by hand first.`);
  }
}
for (const [name, content] of files) {
  const file = path.join(folder, ...name.split('/'));
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
  console.log(`wrote ${name} (${content.split('\n').length} lines)`);
}
