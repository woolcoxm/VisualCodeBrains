import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { resolveLesson } from '../src/contract/resolve';
import { chooseFiles, isShareable } from '../src/instructor/context';
import type { CandidateFile } from '../src/instructor/context';
import { askModel } from '../src/instructor/model';
import { INSTRUCTOR_PROMPT, learnerMessage } from '../src/instructor/prompt';
import { parseReply } from '../src/instructor/protocol';

/**
 * Asks a real model for the first step of a lesson, from the terminal, and shows what
 * came back: the explanation as it arrives, then the hints and where each one would be
 * pinned. It is for judging how the instructor behaves, without starting VS Code.
 *
 *   npm run try -- <address> <model> "<what you want to build>" [folder]
 *
 * The key, if the service asks for one, comes from the BRAIN_API_KEY environment variable.
 */

const [apiUrl, model, goal, folder = 'sample'] = process.argv.slice(2);
if (!apiUrl || !model || !goal) {
  console.error('Usage: npm run try -- <address> <model> "<what you want to build>" [folder]');
  process.exit(2);
}

const root = path.resolve(folder);
const snapshot = { ...chooseFiles(readFolder(root)), terminal: [], changes: [] };
const settings = { apiUrl, model, apiKey: process.env.BRAIN_API_KEY ?? '', thinking: !process.env.BRAIN_NO_THINKING };
const shown = snapshot.files.reduce((sum, file) => sum + file.lines.join('\n').length, 0);

console.log(`Asking ${model} at ${apiUrl} for the first step of: ${goal}`);
console.log(`Showing it ${snapshot.files.length} files (${shown} characters) from ${root}.\n`);

const started = Date.now();
askModel(settings, [
  { role: 'system', content: INSTRUCTOR_PROMPT },
  {
    role: 'user',
    content: learnerMessage({
      text: `This is what I want to build: ${goal}. Tell me roughly how many steps it will take, then give me the first one.`,
      snapshot,
      onScreen: [],
    }),
  },
], (piece) => process.stdout.write(piece), new AbortController().signal)
  .then((reply) => {
    const parsed = parseReply(reply);
    const lesson = resolveLesson({ title: 'Lesson', hints: parsed.hints }, (file) =>
      snapshot.files.find((entry) => entry.path === file)?.lines);
    console.log('\n\n--- what came with the explanation ---');
    for (const warning of parsed.warnings) {
      console.log(`could not use: ${warning}`);
    }
    for (const hint of lesson.hints) {
      const token = hint.pin.column ? `, underlining from column ${hint.pin.column}` : '';
      console.log(`pinned    ${hint.id} [${hint.kind}] "${hint.title}" at ${hint.pin.file}:${hint.pin.line}${token}`);
    }
    for (const hint of lesson.lost) {
      console.log(`not shown  ${hint.id} [${hint.kind}] "${hint.title}": ${hint.reason}`);
    }
    const codeBlocks = (parsed.text.match(/```/g) ?? []).length / 2;
    console.log(`\n${((Date.now() - started) / 1000).toFixed(1)} s, ${reply.length} characters, ` +
      `${parsed.hints.length} hints, ${codeBlocks} code block(s) besides the hints.`);
    if (codeBlocks > 1) {
      console.log('The instructor is allowed one command as a code block, and no other code. Check what it wrote above.');
    }
  })
  .catch((error: unknown) => {
    console.error(`\n\nThe reply did not arrive: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });

/** Every file worth showing, as the workspace reader would find them. */
function readFolder(folder: string, prefix = ''): CandidateFile[] {
  const out: CandidateFile[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const at = path.join(folder, entry.name);
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.git') {
        out.push(...readFolder(at, relative));
      }
    } else if (isShareable(relative)) {
      out.push({ path: relative, text: readFileSync(at, 'utf8'), open: false, changed: false });
    }
  }
  return out;
}
