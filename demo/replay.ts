import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { Instructor } from '../src/extension';
import { lineChanges } from './learner';
import { GOAL, START, TYPED } from './scenario';
import { pause, typeLines } from './typing';

/**
 * Replays one step of a real lesson in a real VS Code window, to see what Brain does to a
 * step while it is being typed. The instructor is a stand-in on this computer that answers
 * with the words of that lesson (demo/scenario.ts), so nothing needs a model service; the
 * learner types the way that one did, a character at a time with a pause before every line.
 * Whatever Brain does during those pauses is left to happen, and a picture is asked for
 * before a key is typed, nine seconds into the first pause, when the typing is done, and
 * after Check my work is pressed.
 *
 * `BRAIN_REPLAY=1 node out/tools/smoke.js` starts it, and demo/pictures.ps1 takes the
 * pictures. The notes go to build/demo-result.txt, one line at a time.
 */

const EXTENSION_ID = 'woolc.brain';
const BUILD = path.join(__dirname, '..', '..', 'build');
const RESULT = path.join(BUILD, 'demo-result.txt');
const PICTURES = path.join(BUILD, 'demo');
const PICTURES_WANTED = process.env.BRAIN_NO_PICTURES !== '1';

function say(text: string): void {
  mkdirSync(BUILD, { recursive: true });
  writeFileSync(RESULT, `${text}\n`);
}

async function until<T>(read: () => T | undefined, what: string, timeoutMs: number): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error(`gave up waiting for ${what}`);
    }
    await pause(200);
  }
}

async function shot(number: number, label: string): Promise<void> {
  if (!PICTURES_WANTED) {
    return;
  }
  mkdirSync(PICTURES, { recursive: true });
  say(`SHOT ${number} ${label}`);
  await until(() => (existsSync(path.join(PICTURES, `shot-${number}.done`)) ? true : undefined), `picture ${number} to be taken`, 300_000);
}

async function instructor(): Promise<Instructor> {
  const extension = vscode.extensions.getExtension<Instructor>(EXTENSION_ID);
  if (!extension) {
    throw new Error(`${EXTENSION_ID} is not loaded`);
  }
  return extension.activate();
}

/** Waits until the instructor has replied at least `turns` times and is not thinking. */
async function answered(app: Instructor, turns: number, timeoutMs: number): Promise<void> {
  await until(() => (!app.teacher.thinking && app.teacher.turnCount >= turns ? app.teacher.turnCount : undefined), `reply ${turns}`, timeoutMs);
}

export async function run(): Promise<void> {
  say('STARTED');
  try {
    await Promise.resolve(vscode.commands.executeCommand('workbench.action.toggleFullScreen')).catch(() => undefined);
    const folder = vscode.workspace.workspaceFolders?.[0].uri;
    if (!folder) {
      throw new Error('The window has no folder open.');
    }
    const file = vscode.Uri.joinPath(folder, 'main.cpp');
    await vscode.workspace.fs.writeFile(file, Buffer.from(START));
    const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file), { viewColumn: vscode.ViewColumn.One, preview: false });

    const app = await instructor();
    await app.chat.reveal();
    await pause(2000);
    await app.teacher.start(GOAL);
    await answered(app, 1, 60_000);
    await pause(2500);
    let picture = 1;
    await shot(picture, 'the step on screen, before a key is typed');

    const looksAtStart = app.teacher.turnCount;
    let pauses = 0;
    await typeLines(editor, lineChanges(START, TYPED), async () => {
      pauses += 1;
      if (pauses === 1) {
        // Sixteen seconds into the first pause, after a single key: longer than the pause after which Check my work is pointed out, and longer than Brain once waited before looking by itself.
        await pause(16_000);
        picture += 1;
        await shot(picture, 'sixteen seconds into the first pause, after one key');
      }
      if (pauses === 5) {
        // Half way through the ten lines, paused as a learner does to read the next one.
        await pause(16_000);
        picture += 1;
        await shot(picture, 'half way: four lines typed, paused before the fifth');
      }
    });
    const typed = editor.document.getText().replace(/\r\n/g, '\n');
    if (typed !== TYPED) {
      say('NOTE what was typed came out different from what the learner meant to type');
    }
    // Whatever the pauses brought is waited for.
    await until(() => (app.teacher.thinking ? undefined : app.teacher.turnCount), 'the instructor to be quiet', 10 * 60_000);
    await pause(2000);
    const whileTyping = app.teacher.turnCount - looksAtStart;
    const stepMark = app.brain.pinned.map((hint) => `${hint.title} at line ${hint.pin.line}`).join(' | ');
    picture += 1;
    await shot(picture, `typed: ${whileTyping} look(s) by Brain while the learner typed`);

    // Only now does the learner ask for the look. The build, the run and the reply take a while.
    const target = app.teacher.turnCount + 1;
    await app.teacher.check();
    await answered(app, target, 240_000);
    await pause(2500);
    picture += 1;
    await shot(picture, 'after Check my work');
    // The card's button puts the cursor where the next step's change starts, and types nothing.
    const next = app.brain.pinned[0];
    const before = editor.document.getText();
    if (next) {
      await app.brain.goTo(next.id);
    }
    const cursor = editor.selection.active;
    const cursorAt = next ? `${cursor.line + 1}:${cursor.character}` : 'nowhere';
    if (editor.document.getText() !== before) {
      say('NOTE going to the line changed the file');
    }
    picture += 1;
    await shot(picture, 'after Go to the line');
    say(`DONE {"repliesWhileTyping":${whileTyping},"stepMarker":"${stepMark}","nextMarker":"${next ? `${next.title} at line ${next.pin.line}` : 'none'}","cursorAfterGo":"${cursorAt}","fileChangedByGo":${editor.document.getText() !== before}}`);
  } catch (error) {
    say(`FAILED ${error instanceof Error ? error.message : String(error)}`);
  }
}
