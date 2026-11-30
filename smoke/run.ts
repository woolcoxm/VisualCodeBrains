import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { ChatItem } from '../src/contract/chat';
import type { Lesson } from '../src/contract/types';
import type { Instructor } from '../src/extension';
import { SAMPLE_FILE, sampleLesson } from '../src/instructor/sampleLesson';
import { msvcEnvironment } from '../src/instructor/toolchain';
import {
  MOCK_FIRST_PINNED, MOCK_FIRST_TEXT, MOCK_GOAL, MOCK_LATER_PINNED, MOCK_RUN_FILE, MOCK_SEEN_PICTURE, MOCK_SEEN_SCREEN, MOCK_WAITING_TITLE,
} from '../support/mockLesson';

/**
 * A short end-to-end check inside a real VS Code with the extension loaded. It pins the
 * sample lesson, opens the focus window, edits the file, and then runs a whole lesson.
 * `npm run smoke` starts it with a stand-in model; with BRAIN_LIVE=1 in the environment
 * it talks to whatever model BRAIN_API_URL, BRAIN_MODEL and BRAIN_API_KEY point to, and
 * quotes what that model said. With BRAIN_NO_LESSON=1 the lesson steps are skipped.
 * The result goes to build/smoke-result.txt, one line per step as it goes. Nothing here
 * is saved to disk: every edit is undone at the end.
 */

const LIVE = process.env.BRAIN_LIVE === '1';
const LESSON = process.env.BRAIN_NO_LESSON !== '1';
const EXTENSION_ID = 'woolc.brain';
const RESULT_FILE = path.join(__dirname, '..', '..', 'build', 'smoke-result.txt');
/** Longer than the pause before hints are matched again after an edit. */
const SETTLE_MS = 900;
const STEP_TIMEOUT_MS = 10_000;
/** A real model can take a while to answer. The stand-in answers at once. */
const TURN_TIMEOUT_MS = LIVE ? 150_000 : STEP_TIMEOUT_MS;

type TeacherItem = Extract<ChatItem, { kind: 'teacher' }>;

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Polls until `read` has something. Fails rather than waiting forever. */
async function until<T>(read: () => T | undefined, what: string, timeoutMs = STEP_TIMEOUT_MS): Promise<T> {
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

/**
 * The running extension. It is reached through VS Code's own handle for it, because code
 * loaded by this file would be a second copy that never activated.
 */
async function instructor(): Promise<Instructor> {
  const extension = vscode.extensions.getExtension<Instructor>(EXTENSION_ID);
  expect(extension, `${EXTENSION_ID} is not loaded`);
  return extension.activate();
}

function sampleEditor(): vscode.TextEditor {
  const editor = vscode.window.visibleTextEditors.find((candidate) => candidate.document.uri.path.endsWith(SAMPLE_FILE));
  expect(editor, `${SAMPLE_FILE} is not showing`);
  return editor;
}

/** Undoes the last edit in the sample editor. That also takes the file back to being unmodified. */
async function undoLastEdit(): Promise<void> {
  const editor = sampleEditor();
  const undo = async (): Promise<void> => {
    await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, preview: false });
    // The focus takes a moment to arrive, and undo goes to whatever has it.
    await pause(300);
    await vscode.commands.executeCommand('undo');
    await pause(SETTLE_MS);
  };
  const before = editor.document.getText();
  await undo();
  if (editor.document.getText() === before) {
    console.log('Brain smoke: the first undo did not reach the editor, so it was tried again');
    await undo();
  }
}

function pinnedTitles(app: Instructor): string {
  return app.brain.pinned.map((hint) => hint.title).join('|');
}

function pinnedLines(app: Instructor): number[] {
  return app.brain.pinned.map((hint) => hint.pin.line);
}

function replies(app: Instructor): TeacherItem[] {
  return app.chat.conversation.filter((item): item is TeacherItem => item.kind === 'teacher');
}

/** Waits for what an edit leads to: Brain looks at an edit a moment after it is made, and a moment is longer on a busy computer. */
async function expectSoon(holds: () => boolean, says: () => string, timeoutMs = STEP_TIMEOUT_MS): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end && !holds()) {
    await pause(100);
  }
  expect(holds(), says());
}

/** Waits until the instructor has finished replying and has replied at least `turns` times, saying why not when it never does. */
async function settled(app: Instructor, turns: number, what: string, timeoutMs = TURN_TIMEOUT_MS): Promise<number> {
  try {
    return await until(
      () => (!app.teacher.thinking && app.teacher.turnCount >= turns ? app.teacher.turnCount : undefined),
      what,
      timeoutMs,
    );
  } catch (error) {
    const last = app.chat.conversation.filter((item) => item.kind === 'note').at(-1);
    const reply = replies(app).at(-1);
    const said = last ? `the panel last said: "${last.text.slice(0, 240)}"` : 'the panel said nothing';
    const state = reply ? `the last reply is ${reply.state}${reply.error ? ` (${reply.error.slice(0, 240)})` : ''}` : 'there is no reply';
    throw new Error(`${error instanceof Error ? error.message : String(error)}; the instructor is ${app.teacher.thinking ? 'still thinking' : 'not thinking'}; ${said}; ${state}`);
  }
}

async function setAutomaticLooks(on: boolean): Promise<void> {
  // The setting belongs to the person, not to a folder, so it can only be written there.
  await vscode.workspace.getConfiguration().update('brain.autoReview', on, vscode.ConfigurationTarget.Global);
}

/** The start of what the instructor said, so that a real model's words can be read in the report. */
function indented(text: string): string {
  return text.trim().split('\n').slice(0, 14).map((line) => `      ${line.slice(0, 160)}`).join('\n');
}

/** With BRAIN_PICTURES=1, a picture of the window is taken at a few points, so that what is drawn can be looked at afterwards. */
async function picture(name: string): Promise<void> {
  if (process.env.BRAIN_PICTURES !== '1' || process.platform !== 'win32') {
    return;
  }
  await new Promise<void>((resolve) => execFile('powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', '..', 'smoke', 'picture.ps1'), path.join(path.dirname(RESULT_FILE), name)],
    { windowsHide: true }, (error, stdout, stderr) => {
      // A picture that was not taken is said, with what the script said: otherwise a missing picture is only noticed later.
      if (error || !String(stdout).includes('taken')) {
        console.log(`Brain smoke: ${name} was not taken: ${String(stderr || stdout).trim().split('\n').slice(-2).join(' ').slice(0, 300)}`);
      }
      resolve();
    }));
}

export async function run(): Promise<void> {
  const report: string[] = [];
  let passed = true;
  const autoLooksBefore = vscode.workspace.getConfiguration().get<boolean>('brain.autoReview', true);

  // The report goes to disk after every step, so that a run that is cut short still shows how far it got.
  const save = (state: string): void => {
    mkdirSync(path.dirname(RESULT_FILE), { recursive: true });
    writeFileSync(RESULT_FILE, [...report, state].join('\n') + '\n');
  };

  const check = async (name: string, body: (app: Instructor) => Promise<string | undefined>): Promise<void> => {
    try {
      const detail = await body(await instructor());
      report.push(`ok    ${name}${detail ? `  (${detail})` : ''}`);
    } catch (error) {
      report.push(`FAIL  ${name}: ${error instanceof Error ? error.message : String(error)}`);
      passed = false;
    }
    save('RUNNING');
  };

  try {
    const loaded = vscode.extensions.getExtension(EXTENSION_ID);
    report.push(`extension ${EXTENSION_ID} ${loaded?.packageJSON.version ?? '?'} loaded from ${loaded?.extensionPath ?? 'nowhere'}`);
    if (!LESSON) {
      report.push('the lesson steps are skipped, as asked (BRAIN_NO_LESSON)');
    }
    save('RUNNING');

    await check('the sample lesson pins its hints on the right lines', async (app) => {
      await app.brain.openLesson(sampleLesson);
      const hints = app.brain.pinned;
      expect(hints.length === sampleLesson.hints.length,
        `only ${hints.length} of ${sampleLesson.hints.length} hints fit: ${JSON.stringify(app.brain.misplaced)}`);
      for (const hint of hints) {
        const spot = sampleLesson.hints.find((spec) => spec.id === hint.id)?.spots[0];
        const expected = spot?.token ?? spot?.text;
        const line = sampleEditor().document.lineAt(hint.pin.line - 1).text;
        expect(expected !== undefined && line.includes(expected), `"${hint.id}" sits on a line without "${expected}": ${line}`);
      }
      return `${hints.length} hints`;
    });

    await check('hovering a pinned line offers "Show me"', async (app) => {
      const hint = app.brain.pinned[0];
      expect(hint, 'no hint is pinned');
      const position = new vscode.Position(hint.pin.line - 1, hint.pin.column ?? 1);
      const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
        'vscode.executeHoverProvider', sampleEditor().document.uri, position);
      const text = (hovers ?? []).map((hover) =>
        hover.contents.map((part) => (part instanceof vscode.MarkdownString ? part.value : String(part))).join('')).join('\n');
      expect(text.includes(`command:brain.focusHint?"${hint.id}"`), 'no hover carries a "Show me" link for the hint');
    });

    let geometryText = '';
    await check('the focus window opens, draws its arrows, and they sit on their lines', async (app) => {
      await app.brain.focus('loop-stops-early');
      const drawn = await until(() => app.brain.focusWindow?.report, 'the popup to report in');
      expect(app.brain.focusWindow?.hintId === 'loop-stops-early', `the window shows ${app.brain.focusWindow?.hintId}`);
      expect(drawn.arrows === 1 && drawn.blocks === 2, `unexpected report: ${JSON.stringify(drawn)}`);
      // The page can be sized a moment after it opens, so give it time to settle before believing it.
      await pause(1500);
      const geometry = app.brain.focusWindow?.geometry;
      expect(geometry, 'the popup did not say where it drew');
      geometryText = JSON.stringify(geometry);
      for (const arrow of geometry.arrows) {
        for (const [end, row] of [[arrow.from, arrow.fromRow], [arrow.to, arrow.toRow]] as const) {
          expect(row !== undefined && Math.abs(end - row) <= 1.5,
            `an arrow end is at ${end} but the middle of its line is at ${row}`);
        }
      }
      return `${drawn.arrows} arrow, ${drawn.blocks} blocks`;
    });
    report.push(`      the popup measured itself: ${geometryText}`);
    save('RUNNING');

    await check('the same window is reused for another hint', async (app) => {
      await app.brain.focus('where-todos-come-from');
      const drawn = await until(() => app.brain.focusWindow?.report, 'the popup to report in');
      expect(app.brain.focusWindow?.hintId === 'where-todos-come-from', `the window shows ${app.brain.focusWindow?.hintId}`);
      expect(drawn.arrows === 2 && drawn.blocks === 3, `unexpected report: ${JSON.stringify(drawn)}`);
      return `${drawn.arrows} arrows, ${drawn.blocks} blocks`;
    });

    await check('an action on a pinned note finds its hint', async (app) => {
      await vscode.commands.executeCommand('brain.focusHint', { contextValue: 'brain-hint:unescaped-html' });
      expect(app.brain.focusWindow?.hintId === 'unescaped-html', `the window shows ${app.brain.focusWindow?.hintId}`);
    });

    await check('adding a line moves the pins and the popup with it', async (app) => {
      const before = pinnedLines(app);
      const moved = before.map((line) => line + 1).join(',');
      await sampleEditor().edit((builder) => builder.insert(new vscode.Position(0, 0), '// a line added by the smoke test\n'));
      await pause(SETTLE_MS);
      await expectSoon(() => pinnedLines(app).join(',') === moved, () => `pins went from ${before} to ${pinnedLines(app)}`);
      expect(app.brain.focusWindow?.hintId === 'unescaped-html', 'the popup stopped showing its hint');
      await undoLastEdit();
      await expectSoon(() => pinnedLines(app).join(',') === before.join(','), () => `pins did not come back: ${pinnedLines(app)} instead of ${before}`);
    });

    await check('a rewritten line keeps its hint on that line, and so does undo', async (app) => {
      const editor = sampleEditor();
      const hint = app.brain.pinned.find((candidate) => candidate.id === 'shorter-not-done');
      expect(hint, 'the hint "shorter-not-done" is not pinned');
      const line = hint.pin.line;
      // The learner is changing the very line the hint is about: that is the step, and the hint must not vanish under their hands.
      await editor.edit((builder) => builder.replace(editor.document.lineAt(line - 1).range, '// rewritten by the smoke test'));
      await expectSoon(() => editor.document.lineAt(line - 1).text.startsWith('// rewritten'), () => 'the line was not rewritten');
      const still = app.brain.pinned.find((candidate) => candidate.id === 'shorter-not-done');
      expect(still?.pin.line === line, `the hint moved or went: ${still?.pin.line} instead of ${line}`);
      expect(still?.markerLine === line, 'its marker is not on the line');
      await undoLastEdit();
      await expectSoon(() => app.brain.pinned.find((candidate) => candidate.id === 'shorter-not-done')?.pin.line === line, () => 'the hint did not come back with its line after undo');
    });

    await check('a hint for a new line marks the line it hangs on, at its end, and follows that line as the learner types above it', async (app) => {
      const place = (id: string, text: string, where: 'above' | 'below'): Lesson['hints'][number] =>
        ({ id, kind: 'task', title: 'const next = 1;', body: 'Somewhere near.', spots: [{ file: SAMPLE_FILE, text, where }] });
      await app.brain.pin({ title: 'Places', hints: [
        place('under', 'const fs = require("fs");', 'below'),
        place('over', 'const FILE = "todos.json";', 'above'),
        place('front', '  return JSON.parse(raw);', 'below'),
        place('end', 'printTodos(todos);', 'below'),
      ] });
      const marked = (): string => app.brain.pinned.map((hint) => `${hint.id}:${hint.markerLine}`).join(' ');
      // Each marker is on the line the hint hangs on, never on the line under or above it and never in front of the code.
      expect(marked() === 'under:6 over:8 front:15 end:55', `marked lines: ${marked()}`);
      await picture('smoke-places.png');
      // Enter at the very start of the first line: every line goes down one, and so does every marker.
      await sampleEditor().edit((builder) => builder.insert(new vscode.Position(0, 0), '\n'));
      await expectSoon(() => marked() === 'under:7 over:9 front:16 end:56', () => `marked lines after Enter: ${marked()}`);
      // Typing on a marked line changes what it holds, not where it is: nothing is lost for having been typed on.
      await sampleEditor().edit((builder) => builder.insert(new vscode.Position(6, 0), '// typed by the smoke test'));
      await expectSoon(() => marked() === 'under:7 over:9 front:16 end:56', () => `marked lines after typing: ${marked()}`);
      await picture('smoke-typed.png');
      await undoLastEdit();
      await undoLastEdit();
      await expectSoon(() => marked() === 'under:6 over:8 front:15 end:55', () => `marked lines after undo: ${marked()}`);
      await app.brain.openLesson(sampleLesson);
    });

    await check('a hint pinned where the last one was, twice in a row, is still on screen a moment later', async (app) => {
      const onLine = (id: string): Lesson => ({ title: 'Twice', hints: [{ id, kind: 'task', title: 'On the same line', body: '...', spots: [{ file: SAMPLE_FILE, text: 'function loadTodos() {' }] }] });
      await app.brain.pin(onLine('first'));
      await pause(SETTLE_MS);
      await app.brain.pin(onLine('second'));
      await pause(2500);
      expect(app.brain.pinned.map((hint) => `${hint.id}:${hint.markerLine}`).join(' ') === 'second:10',
        `on screen: ${app.brain.pinned.map((hint) => `${hint.id}:${hint.markerLine}`).join(' ')}`);
      await picture('smoke-twice.png');
      await app.brain.openLesson(sampleLesson);
    });

    await check('a step about a file that is not open opens it, and its line is marked there', async (app) => {
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
      await pause(SETTLE_MS);
      const sample = (): vscode.TextEditor | undefined => vscode.window.visibleTextEditors.find((editor) => editor.document.uri.path.endsWith(SAMPLE_FILE));
      expect(!sample(), 'the file is still open, so there is nothing to open');
      await app.brain.pin({ title: 'Closed', hints: [{ id: 'closed', kind: 'task', title: 'Where the list is saved', body: 'Look here.', spots: [{ file: SAMPLE_FILE, text: 'saveTodos(todos);' }] }] });
      const opened = await until(sample, 'the file to be opened for its step');
      await expectSoon(() => app.brain.pinned.map((hint) => hint.id).join(' ') === 'closed', () => `on screen: ${app.brain.pinned.map((hint) => hint.id).join(' ')}`);
      const marked = app.brain.pinned[0]?.markerLine ?? 0;
      const inView = (): boolean => opened.visibleRanges.some((range) => range.start.line < marked && marked <= range.end.line + 1);
      await expectSoon(inView, () => `line ${marked} is not in view`);
      return `opened, with line ${marked} in view`;
    });

    await check('the chat panel opens and shows how to start', async (app) => {
      await app.chat.reveal();
      const drawn = await until(() => (app.chat.lastReport && app.chat.lastReport.items > 0 ? app.chat.lastReport : undefined),
        'the chat panel to draw');
      expect(app.chat.conversation.some((item) => item.kind === 'note' && item.text.includes('Type what you want to build')),
        'the panel does not say how to start');
      return `${drawn.items} message`;
    });

    await check('ending the lesson clears the hints', async (app) => {
      await vscode.commands.executeCommand('brain.endLesson');
      expect(app.brain.pinned.length === 0, 'hints are still pinned after clearing');
      await app.brain.openLesson(sampleLesson);
      expect(app.brain.pinned.length === sampleLesson.hints.length, 'the hints did not come back');
    });

    if (LESSON) {
      await lessonSteps(check, report, save);
    }

    // Anyone looking at the window from outside can ask for it to be held open on a known picture.
    const holdSeconds = Number(process.env.BRAIN_HOLD_SECONDS ?? 0);
    if (holdSeconds > 0) {
      const app = await instructor();
      await app.chat.reveal();
      await app.brain.openLesson(sampleLesson);
      await app.brain.focus('loop-stops-early');
      report.push(`holding on hint: ${app.brain.focusWindow?.hintId}`);
      save('HOLDING');
      await pause(holdSeconds * 1000);
    }
  } catch (error) {
    report.push(`FAIL  the check itself broke: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    passed = false;
  }

  for (const document of vscode.workspace.textDocuments.filter((candidate) => candidate.isDirty)) {
    // A save prompt would stop the window from closing, so nothing may be left unsaved.
    await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand('workbench.action.files.revert');
    report.push(`FAIL  ${document.uri.toString()} still had unsaved changes; they were discarded`);
    passed = false;
  }
  // Leave every setting as it was found.
  if (vscode.workspace.getConfiguration().get<boolean>('brain.autoReview') !== autoLooksBefore) {
    await setAutomaticLooks(autoLooksBefore);
  }

  save(passed ? 'PASSED' : 'FAILED');
  await vscode.commands.executeCommand('workbench.action.closeWindow');
}

type Check = (name: string, body: (app: Instructor) => Promise<string | undefined>) => Promise<void>;

/** A whole lesson: a goal goes to the model, the reply is shown, and the instructor follows an edit. */
async function lessonSteps(check: Check, report: string[], save: (state: string) => void): Promise<void> {
  let firstReply = '';
  await check(LIVE
    ? 'a lesson: the goal goes to the model, and a reply comes back'
    : 'a lesson: the goal is sent, the reply is shown, and its hints are pinned', async (app) => {
    await setAutomaticLooks(true);
    await app.chat.reveal();
    await app.teacher.start(MOCK_GOAL);
    await settled(app, 1, 'the first reply');
    const first = replies(app)[0];
    expect(first, 'no reply is in the conversation');
    firstReply = first.text;
    expect(first.state === 'done', `the reply did not arrive: ${first.error ?? first.state}`);
    if (!LIVE) {
      expect(first.text === MOCK_FIRST_TEXT, 'the first reply is not in the conversation');
      expect(pinnedTitles(app) === MOCK_FIRST_PINNED, `pinned: ${pinnedTitles(app)}`);
      // A hint for a file that is not there yet waits on the step's card, which says how to make the file.
      const waiting = app.chat.stepCard?.places.find((place) => place.title === MOCK_WAITING_TITLE);
      expect(waiting?.line === undefined && waiting?.newFile === true, 'the hint about a file that does not exist yet is not waiting on the step');
      expect(app.chat.stepCard?.title === 'Do this' && app.chat.stepCard.body.includes('**Add the done command**'), `the step is not shown whole: ${JSON.stringify(app.chat.stepCard)}`);
    }
    return `${app.brain.pinned.length} hint(s) pinned, ${app.chat.stepCard?.places.filter((place) => place.line === undefined).length} waiting`;
  });
  if (LIVE && firstReply) {
    report.push('', 'What the instructor said first:', indented(firstReply), '');
    save('RUNNING');
  }

  await check('the chat panel really drew the whole conversation', async (app) => {
    const drawn = await until(() => {
      const size = app.chat.conversation.length;
      return size > 0 && app.chat.lastReport?.items === size ? app.chat.lastReport : undefined;
    }, 'the chat panel to draw the conversation');
    return `${drawn.items} messages`;
  });

  await check('after the learner opens the Explorer and comes back, the conversation is still there', async (app) => {
    // What a learner does on the first step that needs a new file: the Explorer is opened, and Brain is come back to for the rest.
    const before = app.chat.conversation.length;
    const loads = app.chat.resolutions;
    await vscode.commands.executeCommand('workbench.view.explorer');
    await pause(1500);
    await app.chat.reveal();
    // The page is a new one, so it has to say of every message again that it is on screen.
    const drawn = await until(() => (app.chat.lastReport?.items === before ? app.chat.lastReport : undefined), 'the panel to draw the conversation again', 5000);
    await picture('smoke-came-back.png');
    return `${drawn.items} messages again (VS Code asked for the page ${app.chat.resolutions - loads} more time${app.chat.resolutions - loads === 1 ? '' : 's'})`;
  });

  let secondReply = '';
  await check('editing a file does not make the instructor look: the step stays until Check my work, and its markers follow their lines', async (app) => {
    const before = app.teacher.turnCount;
    const marked = (): string => app.brain.pinned.map((hint) => `${hint.id}@${hint.pin.line}`).join(' ');
    const step = marked();
    await sampleEditor().edit((builder) => builder.insert(new vscode.Position(0, 0), '// a line added by the smoke test\n'));
    // Longer than the pause after which Check my work is pointed out, and nothing else happens.
    await pause(10_000);
    expect(app.teacher.turnCount === before && !app.teacher.thinking, 'the instructor looked at the edit by itself');
    const moved = step.replace(/@(\d+)/g, (_whole, line: string) => `@${Number(line) + 1}`);
    expect(marked() === moved, `the step's markers after the edit: ${marked()} instead of ${moved}`);
    await app.chat.reveal();
    await pause(1500);
    await picture('smoke-stays.png');
    // The learner asks for the look, and only then is the program run and the reply made.
    await app.teacher.check();
    await settled(app, before + 1, 'the reply to Check my work');
    const after = replies(app).at(-1);
    secondReply = after?.text ?? '';
    expect(after?.state === 'done', `the second reply did not arrive: ${after?.error ?? after?.state}`);
    if (!LIVE) {
      expect(pinnedTitles(app) === MOCK_LATER_PINNED, `pinned after the check: ${pinnedTitles(app)}`);
    }
    await picture('smoke-lesson.png');
    await setAutomaticLooks(false);
    await undoLastEdit();
    return `${app.brain.pinned.length} hint(s) pinned after the check`;
  });
  if (LIVE && secondReply) {
    report.push('', 'What the instructor said after the edit:', indented(secondReply), '');
    save('RUNNING');
  }

  await check('a button asks the instructor for a reply, and so does the hover over a marked line', async (app) => {
    const before = app.teacher.turnCount;
    await app.teacher.check();
    await settled(app, before + 1, 'the reply to the button');
    expect(replies(app).at(-1)?.state === 'done', `the reply did not arrive: ${replies(app).at(-1)?.error}`);
    expect(app.chat.conversation.some((item) => item.kind === 'learner' && item.action && item.text === 'Check my work'),
      'the press is not in the conversation');
    // The hover over a marked line offers the same thing as a link, which runs this command.
    const again = app.teacher.turnCount;
    await vscode.commands.executeCommand('brain.checkWork');
    await settled(app, again + 1, 'the reply to the note');
    expect(replies(app).at(-1)?.state === 'done', `the reply to the note did not arrive: ${replies(app).at(-1)?.error}`);
  });

  await check('the hint button asks for more with each press', async (app) => {
    const labels: string[] = [];
    for (const label of ['I need a hint', 'A clearer hint', 'Tell me exactly what to change', 'Tell me exactly what to change']) {
      const before = app.teacher.turnCount;
      await app.teacher.hint();
      await settled(app, before + 1, 'the reply to the hint');
      labels.push(app.chat.conversation.filter((item) => item.kind === 'learner').at(-1)?.text ?? '');
      expect(label === labels.at(-1), `the press was shown as "${labels.at(-1)}"`);
    }
    const before = app.teacher.turnCount;
    await vscode.commands.executeCommand('brain.askHint');
    await settled(app, before + 1, 'the reply to the note');
    // Any reply that is not a hint starts the count again.
    await app.teacher.check();
    await settled(app, before + 2, 'the reply to the check');
    await app.teacher.hint();
    await settled(app, before + 3, 'the reply to the hint');
    expect(app.chat.conversation.filter((item) => item.kind === 'learner').at(-1)?.text === 'I need a hint', 'the count did not start again');
    return labels.join(', ');
  });

  await check('ending the lesson clears the hints and the conversation', async (app) => {
    await vscode.commands.executeCommand('brain.endLesson');
    expect(!app.teacher.active, 'the lesson is still running');
    expect(app.brain.pinned.length === 0, 'hints are still pinned');
    expect(app.chat.conversation.every((item) => item.kind === 'note'), 'the conversation is still there');
  });

  await check('"Check my work" before any goal still gets an answer', async (app) => {
    await setAutomaticLooks(true);
    await app.chat.reveal();
    await app.teacher.check();
    await settled(app, 1, 'the first reply');
    expect(app.teacher.active, 'the look did not begin a lesson');
    expect(replies(app)[0]?.state === 'done', `the reply did not arrive: ${replies(app)[0]?.error}`);
    expect(app.chat.conversation.some((item) => item.kind === 'learner' && item.action && item.text === 'Check my work'),
      'the press is not in the conversation');
    await vscode.commands.executeCommand('brain.endLesson');
    return 'the work was looked at';
  });

  await check('a page in the project is photographed and shown to the instructor', async (app) => {
    const folder = vscode.workspace.workspaceFolders?.[0].uri;
    expect(folder, 'the window has no folder open');
    const page = vscode.Uri.joinPath(folder, 'index.html');
    await vscode.workspace.fs.writeFile(page, Buffer.from(
      '<!DOCTYPE html>\n<html>\n  <body style="margin:0;background:red">\n    <h1>Hello</h1>\n  </body>\n</html>\n'));
    try {
      const before = app.teacher.turnCount;
      await app.teacher.check();
      await settled(app, before + 1, 'the look at the page', TURN_TIMEOUT_MS + 30_000);
      const reply = replies(app).at(-1);
      expect(reply?.state === 'done', `the reply did not arrive: ${reply?.error ?? reply?.state}`);
      if (!LIVE) {
        expect(reply.text.startsWith(`${MOCK_SEEN_PICTURE} 1.`), `the model was not shown the page: ${reply.text.slice(0, 80)}`);
        return 'the page was photographed, and the picture went with the request';
      }
      const said = reply.text.split('\n').find((line) => /red/i.test(line));
      report.push('', 'What the instructor said about the red page:', indented(reply.text), '');
      save('RUNNING');
      return said ? `it saw it: "${said.trim().slice(0, 120)}"` : 'it said nothing about the page being red';
    } finally {
      await vscode.commands.executeCommand('brain.endLesson');
      await vscode.workspace.fs.delete(page);
    }
  });

  await check('a program that draws in the terminal is run when the work is checked, and the screen it drew reaches the instructor', async (app) => {
    const folder = vscode.workspace.workspaceFolders?.[0].uri as vscode.Uri;
    const program = vscode.Uri.joinPath(folder, MOCK_RUN_FILE);
    // The sample program is put out of sight for this step, so that the project holds nothing but the game: a real model,
    // asked to look at a project with two programs in it, picks one of them to run.
    const sampleFile = vscode.Uri.joinPath(folder, SAMPLE_FILE);
    const sampleHidden = vscode.Uri.joinPath(folder, 'sample', 'todo.hidden.bin');
    await vscode.workspace.fs.rename(sampleFile, sampleHidden);
    // A game in miniature: it clears the terminal, hides the cursor, draws with colors by moving the cursor, and never ends.
    await vscode.workspace.fs.writeFile(program, Buffer.from([
      'import sys, time',
      'sys.stdout.write("\\x1b[2J\\x1b[?25l")',
      'sys.stdout.write("\\x1b[1;1H\\x1b[32m@@@\\x1b[0m")',
      'sys.stdout.write("\\x1b[2;3H\\x1b[41m*\\x1b[0m")',
      'sys.stdout.write("\\x1b[3;1H+--+")',
      'sys.stdout.flush()',
      'while True:',
      '    time.sleep(1)',
      '',
    ].join('\n')));
    try {
      await app.teacher.check();
      await settled(app, 1, 'the first reply', TURN_TIMEOUT_MS + 30_000);
      const first = replies(app)[0];
      expect(first?.state === 'done', `the first reply did not arrive: ${first?.error ?? first?.state}`);
      expect(app.teacher.howToRun !== undefined, `the instructor said no way to run the program: ${first.text.slice(0, 160)}`);
      await app.teacher.check();
      await settled(app, 2, 'the reply after the run', TURN_TIMEOUT_MS + 30_000);
      const reply = replies(app).at(-1);
      expect(reply?.state === 'done', `the reply did not arrive: ${reply?.error ?? reply?.state}`);
      const run = app.chat.conversation.find((item) => item.kind === 'run');
      expect(run?.kind === 'run', 'nothing was run before the look');
      if (run.kind === 'run') {
        expect(run.steps.length === 1 && run.steps[0]?.command.includes(MOCK_RUN_FILE), `ran ${run.steps.map((step) => step.command).join('; ')}`);
        expect(run.steps[0]?.stopped === true, 'a program that keeps running should have been stopped after its time');
      }
      if (!LIVE) {
        expect(run.kind === 'run' && run.steps[0]?.command === `python ${MOCK_RUN_FILE}`, `ran ${run.kind === 'run' ? run.steps.map((step) => step.command).join('; ') : ''}`);
        expect(reply.text.startsWith(MOCK_SEEN_SCREEN), `the instructor was not shown the screen: ${reply.text.slice(0, 120)}`);
        const screen = reply.text.split('```')[1] ?? '';
        expect(screen.includes('\n@@@') && screen.includes('+--+') && screen.includes('*'), `the screen came out wrong:\n${screen}`);
        return 'the program ran, was stopped, and its screen went with the request';
      }
      report.push('', 'How the instructor said to run it:', indented(first.text), '', 'What the instructor said after the program ran:', indented(reply.text), '');
      save('RUNNING');
      const about = reply.text.split('\n').find((line) => /@@@|\+--\+|\*|green|red|box|square|snake|screen|grid|draw/i.test(line));
      return about ? `it saw the screen: "${about.trim().slice(0, 120)}"` : 'it said nothing about what the program drew';
    } finally {
      await vscode.commands.executeCommand('brain.endLesson');
      await Promise.resolve(vscode.workspace.fs.delete(program)).catch(() => undefined);
      await vscode.workspace.fs.rename(sampleHidden, sampleFile);
    }
  });

  await check('a C++ program is built with the compiler on this computer, run, and what it printed reaches the end', async (app) => {
    const vars = process.platform === 'win32' ? await msvcEnvironment() : undefined;
    if (!vars) {
      report.push('      (not tried here: Microsoft\'s compiler is not on this computer)');
      return 'not tried on this computer';
    }
    const folder = vscode.workspace.workspaceFolders?.[0].uri;
    const made = ['hello.cpp', 'hello.exe', 'hello.obj'].map((name) => vscode.Uri.joinPath(folder as vscode.Uri, name));
    await vscode.workspace.fs.writeFile(made[0] as vscode.Uri, Buffer.from(
      '#include <iostream>\n\nint main() {\n  std::cout << "hello from C++" << std::endl;\n  return 0;\n}\n'));
    try {
      const result = await app.runner.run({
        commands: [`cmd /c 'call "${vars}" >nul && cl /EHsc /Fe:hello.exe hello.cpp'`, '.\\hello.exe'],
        shows: 'terminal',
        seconds: 2,
      }, new AbortController().signal);
      expect(result.problem === undefined, result.problem ?? 'the run stopped early');
      const build = result.steps[0];
      const ran = result.steps[1];
      expect(build?.exitCode === 0, `the build did not work (code ${build?.exitCode}): ${build?.output.slice(0, 500)}`);
      expect(ran?.exitCode === 0 && ran.output.includes('hello from C++'), `the program did not say hello: ${ran?.output.slice(0, 300)}`);
      return `built with cl (${build.output.split('\n')[0]?.trim() || 'nothing to say'}) and run`;
    } finally {
      for (const file of made) {
        await Promise.resolve(vscode.workspace.fs.delete(file)).catch(() => undefined);
      }
    }
  });

  await check('a window program built in the project is started by its name alone, as an instructor writes it, and its window is photographed', async (app) => {
    if (process.platform !== 'win32') {
      report.push('      (not tried here: photographing a window works on Windows only, for now)');
      return 'not tried on this computer';
    }
    const vars = await msvcEnvironment();
    if (!vars) {
      report.push('      (not tried here: Microsoft\'s compiler is not on this computer)');
      return 'not tried on this computer';
    }
    const folder = vscode.workspace.workspaceFolders?.[0].uri;
    const made = ['brain-window.cpp', 'brain-window.exe', 'brain-window.obj'].map((name) => vscode.Uri.joinPath(folder as vscode.Uri, name));
    await vscode.workspace.fs.writeFile(made[0] as vscode.Uri, Buffer.from(
      '#include <windows.h>\n#pragma comment(lib, "user32.lib")\n\nint main() {\n  MessageBox(NULL, "hello from a window program that was built here and started by its name alone", "Brain test window", MB_OK);\n  return 0;\n}\n'));
    try {
      const result = await app.runner.run({
        commands: [`cmd /c 'call "${vars}" >nul && cl /EHsc /Fe:brain-window.exe brain-window.cpp'`, 'brain-window.exe'],
        shows: 'window',
        seconds: 1,
      }, new AbortController().signal);
      expect(result.steps[0]?.exitCode === 0, `the build did not work: ${result.steps[0]?.output.slice(0, 500)}`);
      expect(result.window, `no window was photographed: ${result.steps[1]?.output.slice(0, 300) || result.problem || 'nothing came of it'}`);
      return `started as \`${result.steps[1]?.command}\` and photographed`;
    } finally {
      for (const file of made) {
        await Promise.resolve(vscode.workspace.fs.delete(file)).catch(() => undefined);
      }
    }
  });

  await check('a program that opens a window has that window photographed, and is closed afterwards', async (app) => {
    if (process.platform !== 'win32') {
      report.push('      (not tried here: photographing a window works on Windows only, for now)');
      return 'not tried on this computer';
    }
    const folder = vscode.workspace.workspaceFolders?.[0].uri;
    const script = vscode.Uri.joinPath(folder as vscode.Uri, 'brain-test-window.ps1');
    await vscode.workspace.fs.writeFile(script, Buffer.from([
      'Add-Type -AssemblyName System.Windows.Forms',
      'Add-Type -AssemblyName System.Drawing',
      '$form = New-Object System.Windows.Forms.Form',
      '$form.Text = "Brain test window"',
      '$form.Width = 460',
      '$form.Height = 320',
      '$form.BackColor = [System.Drawing.Color]::FromArgb(200, 40, 40)',
      '$label = New-Object System.Windows.Forms.Label',
      '$label.Text = "hello from a window"',
      '$label.ForeColor = [System.Drawing.Color]::White',
      '$label.AutoSize = $true',
      '$label.Location = New-Object System.Drawing.Point(110, 130)',
      '$form.Controls.Add($label)',
      '# It closes by itself if nobody closes it, so that nothing is left running.',
      '$timer = New-Object System.Windows.Forms.Timer',
      '$timer.Interval = 30000',
      '$timer.Add_Tick({ $form.Close() })',
      '$timer.Start()',
      '[System.Windows.Forms.Application]::Run($form) | Out-Null',
      '',
    ].join('\n')));
    try {
      const result = await app.runner.run({ commands: ['powershell -NoProfile -ExecutionPolicy Bypass -File brain-test-window.ps1'], shows: 'window', seconds: 1 }, new AbortController().signal);
      expect(result.window, `no window was photographed: ${result.problem ?? 'nothing came of it'}`);
      expect(result.window.base64.length > 2000, 'the picture is too small to be a window');
      writeFileSync(path.join(path.dirname(RESULT_FILE), 'smoke-window.png'), Buffer.from(result.window.base64, 'base64'));
      await pause(1500);
      // Counted by its command line, and not the process that does the counting, which holds the same words.
      const left = await new Promise<number>((resolve) => execFile('powershell.exe', ['-NoProfile', '-Command',
        "(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'powershell.exe' -and $_.ProcessId -ne $PID -and $_.CommandLine -like '*brain-test-window*' } | Measure-Object).Count"],
        { windowsHide: true }, (error, stdout) => resolve(error ? -1 : Number(String(stdout).trim()))));
      expect(left === 0, `the program is still running (${left} processes)`);
      return `a ${Math.round(Buffer.from(result.window.base64, 'base64').length / 1024)} KB picture, in build/smoke-window.png`;
    } finally {
      await Promise.resolve(vscode.workspace.fs.delete(script)).catch(() => undefined);
    }
  });
}
