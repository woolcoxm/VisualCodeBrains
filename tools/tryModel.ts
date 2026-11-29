import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { resolveLesson } from '../src/contract/resolve';
import { chooseFiles, isShareable } from '../src/instructor/context';
import type { CandidateFile } from '../src/instructor/context';
import { askModel } from '../src/instructor/model';
import { INSTRUCTOR_PROMPT, learnerContent, renderTools } from '../src/instructor/prompt';
import { parseReply } from '../src/instructor/protocol';
import { FIRST_LOOK } from '../src/instructor/teacher';
import { describeTools } from '../src/instructor/toolchain';
import { capture, choosePage, findBrowser, serve } from '../src/instructor/vision';
import type { ShownPicture } from '../src/instructor/vision';

/**
 * Asks a real model for one reply, from the terminal, and shows what came back: the
 * explanation as it arrives, then the hints and where each one would be pinned. It is for
 * judging how the instructor behaves, without starting VS Code.
 *
 *   npm run try -- <address> <model> "<what you want to build>" [folder]
 *
 * The learner's goal becomes the first request. With BRAIN_TRY_CHECK=1 in the environment,
 * it is instead a request to check the work in the folder. When the folder has a web page
 * and a browser is on this computer, a picture of the page is taken and sent too, the way
 * the extension does it.
 *
 * The key, if the service asks for one, comes from the BRAIN_API_KEY environment variable.
 */

const checking = process.env.BRAIN_TRY_CHECK === '1';
// With a check there is no goal, so the folder is the third argument instead of the fourth.
const [apiUrl, model] = process.argv.slice(2, 4);
const goal = checking ? '' : process.argv[4];
const rootArg = process.argv[checking ? 4 : 5] ?? 'sample';
if (!apiUrl || !model || (!checking && !goal)) {
  console.error(checking
    ? 'Usage: BRAIN_TRY_CHECK=1 npm run try -- <address> <model> [folder]'
    : 'Usage: npm run try -- <address> <model> "<what you want to build>" [folder]');
  process.exit(2);
}

const root = path.resolve(rootArg);
const snapshot = { ...chooseFiles(readFolder(root)), terminal: [], changes: [] };
const settings = { apiUrl, model, apiKey: process.env.BRAIN_API_KEY ?? '', thinking: !process.env.BRAIN_NO_THINKING };
const shown = snapshot.files.reduce((sum, file) => sum + file.lines.join('\n').length, 0);
const names = [...snapshot.files.map((file) => file.path), ...snapshot.omitted];

console.log(checking
  ? `Asking ${model} at ${apiUrl} to check the work in ${root}.`
  : `Asking ${model} at ${apiUrl} for the first step of: ${goal}`);
console.log(`Showing it ${snapshot.files.length} files (${shown} characters).\n`);

const started = Date.now();
const shell = process.platform === 'win32' ? 'PowerShell' : process.platform === 'darwin' ? 'zsh' : 'bash';
Promise.all([pictureOfThePage(), describeTools(shell)])
  .then(([page, tools]) => {
    const text = checking ? FIRST_LOOK : `This is what I want to build: ${goal}. Tell me roughly how many steps it will take, then give me the first one.`;
    return askModel(settings, [
      { role: 'system', content: `${INSTRUCTOR_PROMPT}\n\n${renderTools(tools)}` },
      { role: 'user', content: learnerContent({ text, snapshot, onScreen: [], pictures: page ? [page] : [] }) },
    ], (piece) => process.stdout.write(piece), new AbortController().signal);
  })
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

/**
 * A picture of the page in the folder, when there is one and a browser to open it with.
 * Nothing otherwise, with a line saying why, since whether the model can see is part of
 * what is being judged.
 */
async function pictureOfThePage(): Promise<ShownPicture | undefined> {
  const page = choosePage(names);
  const browser = findBrowser(process.env.BRAIN_BROWSER);
  if (!page) {
    console.log('(No web page in the folder, so no picture is taken.)\n');
    return undefined;
  }
  if (!browser) {
    console.log(`(No browser found to open ${page} with, so no picture is taken.)\n`);
    return undefined;
  }
  const served = await serve(root);
  try {
    const picture = await capture(`${served.url}/${page}`, browser, new AbortController().signal);
    console.log(`(A picture of ${page} as it opens, taken with ${path.basename(browser)}, goes with the request.)\n`);
    return { ...picture, name: page, of: 'page' as const };
  } catch (error) {
    console.log(`(No picture of ${page}: ${error instanceof Error ? error.message : String(error)})\n`);
    return undefined;
  } finally {
    await served.close();
  }
}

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
