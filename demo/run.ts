import { appendFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { Instructor } from '../src/extension';
import type { ModelSettings } from '../src/instructor/model';
import { contentAfter, learnerMove, offKeyAnswer, problemWith, type LearnerMove } from './learner';

/**
 * Runs a whole lesson in a real VS Code window against a real model, with nobody at the
 * keyboard: the instructor is the model, and the learner is the same model told to do
 * exactly what the instructor says and nothing more. Nothing about the lesson is decided
 * in advance. After each step it pauses until a file says that a picture has been taken.
 *
 * The lesson goes on until whoever is watching writes build/demo/stop, once the thing
 * being built works, or until MAX_STEPS steps. What is written in that file is pressed
 * as keys for the pictures at the end, in the form SendKeys takes: `{RIGHT} {UP}`.
 *
 * `BRAIN_API_KEY=<key> npm run demo -- <address> <model>` starts it, and
 * demo/pictures.ps1 takes the pictures.
 */

const RESULT = path.join(__dirname, '..', '..', 'build', 'demo-result.txt');
const PICTURES = path.join(__dirname, '..', '..', 'build', 'demo');
/** Writing this file ends the lesson after the step it is on. */
const STOP = path.join(PICTURES, 'stop');
/** The most steps the learner takes, so that a lesson that never ends is still left with something to show. */
const MAX_STEPS = 60;
/** What the learner asks for, unless BRAIN_GOAL says otherwise: the lesson for pictures is whichever one is being photographed. */
const GOAL = process.env.BRAIN_GOAL
  ?? 'A snake game I can play in the browser. Put everything in one web page. I have never written code before, so explain everything as we go.';
/** The step on which the learner is stuck, when BRAIN_STUCK_AT says: the hint button is pressed three times before it is done. */
const STUCK_AT = Number(process.env.BRAIN_STUCK_AT ?? 0);
/**
 * To continue a lesson that has already run: the learner's file is in the folder when the
 * window opens (tools/smoke.ts puts it there from BRAIN_CONTINUE_FILE), and this is what
 * the learner opens with, which is usually what they have seen on the page.
 */
const OPENING = process.env.BRAIN_CONTINUE;

function say(text: string): void {
  mkdirSync(path.dirname(RESULT), { recursive: true });
  writeFileSync(RESULT, `${text}\n`);
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Polls until `read` has something. Fails rather than waiting forever. */
async function until<T>(read: () => T | undefined, what: string, timeoutMs = 180_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error(`gave up waiting for ${what}`);
    }
    await pause(100);
  }
}

/** The running extension, waited for until VS Code has it ready. */
async function instructor(): Promise<Instructor> {
  // VS Code can take a moment to register an extension after the window has opened.
  const extension = await until(() => vscode.extensions.getExtension<Instructor>('woolc.brain'), 'VS Code to load Brain', 60_000);
  return extension.activate();
}

/**
 * Waits for the instructor's reply to what the learner just did. A reply that did not
 * arrive leaves the instructor idle with nothing new said, which is when it is asked again.
 */
async function answered(app: Instructor, turns: number): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const deadline = Date.now() + 180_000;
    while (app.teacher.thinking && Date.now() < deadline) {
      await pause(250);
    }
    if (app.teacher.turnCount >= turns) {
      return;
    }
    await app.teacher.check();
  }
  throw new Error(`gave up waiting for reply ${turns}`);
}

/** Asks for a picture of the window, and waits until it has been taken. */
async function shot(number: number, label: string): Promise<void> {
  mkdirSync(PICTURES, { recursive: true });
  say(`SHOT ${number} ${label}`);
  await until(() => (existsSync(path.join(PICTURES, `shot-${number}.done`)) ? true : undefined), `picture ${number} to be taken`, 300_000);
}

/** The instructor's latest words. */
function lastInstructorText(app: Instructor): string {
  const latest = [...app.chat.conversation].reverse().find((item) => item.kind === 'teacher');
  return latest?.kind === 'teacher' ? latest.text : '';
}

function modelSettings(): ModelSettings {
  return { apiUrl: process.env.BRAIN_API_URL ?? '', model: process.env.BRAIN_MODEL ?? '', apiKey: process.env.BRAIN_API_KEY ?? '' };
}

/** The file the learner has, after their move. An answer leaves it as it is. */
function fileAfter(move: LearnerMove, current: { file?: string; content?: string }): { file?: string; content?: string } {
  if (move.kind === 'say') {
    return current;
  }
  if (move.kind === 'file') {
    return { file: move.file, content: move.content };
  }
  const content = contentAfter(move, current.content);
  return content === undefined ? current : { file: move.file, content };
}

/**
 * The learner's answer, with the file as it stands after it. Asked for again when the model
 * behind it did not answer properly, or slipped in a way that would lose work; what was
 * wrong is told to it, so that it can put it right. After three tries, an answer that is
 * anything at all is gone with, and what it changes is only what it safely can.
 */
const NOT_A_FORM = 'Your answer was not in one of the three forms. To create a file: a line reading FILE: and its name, then a line of three backticks, the content of the file, and a line of three backticks. To change a file you have: EDIT: with FIND: and REPLACE:. To answer a question: SAY:.';

/** Keeps every answer the learner model gave, as it came, so that a slip is seen for what it is. */
function noted(attempt: number, answer: string, problem: string | undefined): void {
  mkdirSync(PICTURES, { recursive: true });
  appendFileSync(path.join(PICTURES, 'learner-answers.md'),
    `## attempt ${attempt}${problem ? ' (not used)' : ''}\n\n${answer.trim().slice(0, 2000)}\n${problem ? `\n> ${problem}\n` : ''}\n`);
}

async function askLearner(
  app: Instructor,
  current: { file?: string; content?: string },
): Promise<{ move: LearnerMove; after: { file?: string; content?: string } }> {
  const instructorText = lastInstructorText(app);
  let note: string | undefined;
  for (let attempt = 1; ; attempt++) {
    let answer = '';
    let move: LearnerMove | undefined;
    try {
      move = await learnerMove(modelSettings(), instructorText, current, new AbortController().signal, note, (text) => { answer = text; });
    } catch (error) {
      if (attempt >= 3) {
        throw error;
      }
    }
    // The line about running is never taken for an answer when nothing was asked about it: a model that
    // falls back on it would have the step repeated for as long as the lesson ran.
    const offKey = move ? offKeyAnswer(move, instructorText) : undefined;
    const problem = offKey ?? (move ? problemWith(move, current) : NOT_A_FORM);
    noted(attempt, answer, problem);
    if (move && (!problem || (attempt >= 3 && !offKey))) {
      return { move, after: fileAfter(move, current) };
    }
    if (attempt >= 4) {
      throw new Error(`The learner could not answer in a form that could be used. Its last answer began: ${answer.trim().slice(0, 160)}`);
    }
    note = problem;
    await pause(2000);
  }
}

/** Keeps what was said and made so far, so that both can be quoted and shown accurately afterwards. */
function keep(app: Instructor, folder: vscode.Uri, current: { file?: string; content?: string }): void {
  mkdirSync(PICTURES, { recursive: true });
  const spoken = app.chat.conversation.map((item) => {
    if (item.kind === 'teacher') {
      // The hints the reply pinned, and where each ended up: said here so that a hint that could not be pinned is seen to be one.
      const hints = item.hints.map((hint) => `    - [${hint.kind}] ${hint.title}${hint.line !== undefined ? ` at ${hint.file}:${hint.line}` : ''}${hint.reason ? ` (${hint.reason})` : ''}`);
      return `**Brain:** ${item.text}${hints.length ? `\n\nHints:\n${hints.join('\n')}` : ''}`;
    }
    if (item.kind === 'run') {
      // A run of the program Brain made: what was run, how each ended, and the last of what it printed.
      const ran = item.steps.map((step) =>
        `\`${step.command}\` (${step.stopped ? 'stopped after a few seconds' : step.exitCode === undefined ? 'no end code' : `ended with code ${step.exitCode}`})`).join(', then ');
      return `Brain ran ${ran}, to look at the program. Nothing was changed.${item.output ? ` The last of what it printed:\n\n\`\`\`\n${item.output}\n\`\`\`` : ''}`;
    }
    return item.kind === 'learner' ? `**Learner:** ${item.text}` : `*${item.text}*`;
  });
  if (current.file && current.content !== undefined) {
    spoken.push(`**${current.file}, as the learner left it:**`, '', '```', current.content.replace(/\n$/, ''), '```');
  }
  writeFileSync(path.join(PICTURES, 'conversation.md'), `${spoken.join('\n\n')}\n`);
  // The model's latest reply as it came, block and all, for looking into what it does; and the block it
  // sent when it was asked for the block alone, the last time that happened.
  writeFileSync(path.join(PICTURES, 'last-reply.md'), `${app.teacher.lastReply}\n${app.teacher.lastBlock ? `\n\n(asked for the block alone; it sent:)\n${app.teacher.lastBlock}\n` : ''}`);
  readdirSync(folder.fsPath)
    .filter((name) => /\.(html?|css|js|ts|py|cpp|cc|c|h|hpp|rs|go|java|cs)$/.test(name))
    .forEach((name) => {
      writeFileSync(path.join(PICTURES, name), readFileSync(path.join(folder.fsPath, name)));
    });
}

/** Serves the learner's folder to the browser that VS Code has built in, on a port of its own. */
function serve(folder: string): Promise<http.Server> {
  const types: [string, string][] = [
    ['.html', 'text/html; charset=utf-8'],
    ['.css', 'text/css; charset=utf-8'],
    ['.js', 'text/javascript; charset=utf-8'],
  ];
  const server = http.createServer((request, response) => {
    // Only the kinds of file a web page is made of, and only from inside the folder.
    const asked = decodeURIComponent((request.url ?? '/').split('?')[0]).replace(/^[/\\]+/, '') || 'index.html';
    const file = path.resolve(folder, asked);
    const type = types.find(([ending]) => file.endsWith(ending))?.[1];
    if (!type || !file.startsWith(folder + path.sep) || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function portOf(server: http.Server): number {
  const address = server.address();
  return typeof address === 'object' && address ? address.port : 0;
}

export async function run(): Promise<void> {
  say('STARTED');
  const folder = vscode.workspace.workspaceFolders?.[0].uri;
  try {
    // Out of the way: VS Code's own chat pane on the right and the window frame. Its
    // first-run sign-in box is closed by whoever takes the pictures, once it is on top.
    await Promise.resolve(vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar')).catch(() => undefined);
    await Promise.resolve(vscode.commands.executeCommand('workbench.action.toggleFullScreen')).catch(() => undefined);
    await pause(1500);
    if (!folder) {
      throw new Error('The window has no folder open.');
    }

    const app = await instructor();
    await app.chat.reveal();
    await pause(2500);

    let current: { file?: string; content?: string } = {};
    let editor: vscode.TextEditor | undefined;
    if (OPENING) {
      // The learner's file is open, as they would have left it, and is what the learner is shown.
      const file = vscode.Uri.joinPath(folder, 'index.html');
      current = { file: 'index.html', content: readFileSync(file.fsPath, 'utf8') };
      editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file), { viewColumn: vscode.ViewColumn.One, preview: false });
      await pause(1500);
    }

    // The learner says what they want to build, and gets the first step.
    await app.teacher.start(OPENING ?? GOAL);
    await answered(app, 1);
    await pause(1500);
    let picture = 1;
    await shot(picture, OPENING ? 'what the learner has seen, and the instructor' : 'the goal, and the first step');

    let steps = 0;

    for (let step = 1; step <= MAX_STEPS && !existsSync(STOP); step++) {
      steps = step;
      // A learner who is stuck on one step, to show what the hint button does: before that step is
      // done, the button is pressed three times, and a picture is taken after each reply.
      if (step === STUCK_AT) {
        for (let press = 1; press <= 3; press++) {
          // The press is answered before the next, and nothing else is pressed in between.
          await app.teacher.hint();
          await pause(1500);
          picture += 1;
          await shot(picture, `stuck on step ${step}: the hint button, press ${press}`);
        }
      }
      const { move, after } = await askLearner(app, current);
      let expected = app.teacher.turnCount + 1;
      if (move.kind === 'say') {
        await app.teacher.say(move.text);
      } else {
        current = after;
        const file = vscode.Uri.joinPath(folder, move.file);
        const firstTime = !existsSync(file.fsPath);
        await vscode.workspace.fs.writeFile(file, Buffer.from(after.content ?? ''));
        if (!editor || editor.document.uri.toString() !== file.toString()) {
          const document = await vscode.workspace.openTextDocument(file);
          editor = await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.One, preview: false });
        }
        if (firstTime) {
          // A new file is not an edit, so the learner asks for it to be looked at, which runs it.
          await pause(1500);
          await app.teacher.check();
        } else {
          // The open file is loaded again from the disk, and the instructor looks by itself:
          // it runs the program first, and answers once. If it has not after a moment, the learner asks.
          await pause(14000);
          if (!app.teacher.thinking && app.teacher.turnCount < expected) {
            await app.teacher.check();
          }
        }
      }
      await answered(app, expected);
      keep(app, folder, current);
      await pause(1500);
      picture += 1;
      await shot(picture, move.kind === 'say' ? 'a question was answered' : `after step ${step}`);
    }

    // The focus window, on the first hint that is on screen.
    const first = app.brain.pinned[0];
    if (first) {
      await app.brain.focus(first.id);
      await pause(2500);
      picture += 1;
      await shot(picture, 'the focus window for a hint');
      for (const group of vscode.window.tabGroups.all) {
        for (const tab of group.tabs) {
          if (tab.input instanceof vscode.TabInputWebview && tab.input.viewType === 'brain.focus') {
            await vscode.window.tabGroups.close(tab);
          }
        }
      }
    }

    // What was made, running next to its code. The keys written in the stop file are pressed
    // for its pictures, since a game that nobody plays is soon game over.
    const keys = existsSync(STOP) ? readFileSync(STOP, 'utf8').trim() : '';
    const page = current.file && /\.html?$/i.test(current.file);
    if (current.file && page) {
      try {
        const server = await serve(folder.fsPath);
        await vscode.commands.executeCommand('workbench.action.splitEditor');
        await pause(800);
        await vscode.commands.executeCommand('simpleBrowser.show', `http://127.0.0.1:${portOf(server)}/${current.file}`);
        await pause(2500);
        for (let attempt = 0; attempt < 3; attempt++) {
          picture += 1;
          await shot(picture, `the game running beside its code${keys ? ` KEYS=${keys}` : ''}`);
        }
        server.close();
      } catch (error) {
        say(`NOTE the game could not be shown: ${error instanceof Error ? error.message : String(error)}`);
        await pause(1500);
      }
    } else if (app.teacher.howToRun) {
      // A program that is not a page is shown running in Brain's own terminal, under its code.
      // It is left running for its pictures, then stopped as after any run.
      const controller = new AbortController();
      const run = app.runner.run({ ...app.teacher.howToRun, seconds: 20 }, controller.signal);
      await pause(4000);
      for (let attempt = 0; attempt < 3; attempt++) {
        picture += 1;
        await shot(picture, 'the program running under its code');
      }
      controller.abort();
      await run.catch(() => undefined);
    }

    say(`DONE ${JSON.stringify({ turns: app.teacher.turnCount, steps, pinned: app.brain.pinned.map((hint) => hint.title), file: current.file })}`);
  } catch (error) {
    say(`FAILED ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    return;
  }
  // The window stays open until whoever is taking the pictures says they have what they need.
  await until(() => (existsSync(path.join(PICTURES, 'finish')) ? true : undefined), 'the signal that the pictures are finished', 300_000);
  await vscode.commands.executeCommand('workbench.action.closeWindow');
}
