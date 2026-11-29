import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import type { ChatItem, HintCard } from '../src/contract/chat';
import { resolveLesson } from '../src/contract/resolve';
import { toLines } from '../src/instructor/context';
import { CHAT_CSS } from '../src/display/chat/chatCss';
import { hintButton, renderChatItem, renderChatPage, renderPlan } from '../src/display/chat/chatHtml';
import { FOCUS_CSS } from '../src/display/focusCss';
import { buildFocusModel, renderFocusHtml } from '../src/display/focusView';
import { escapeHtml } from '../src/display/highlight';
import { sampleLesson } from '../src/instructor/sampleLesson';

/**
 * Writes the focus window and the chat panel as plain web pages, so that their looks can
 * be checked in a browser without starting VS Code. What VS Code would add (theme
 * colours, the page's own messages) is approximated.
 * Run with `npm run preview`, then open the files in build/preview.
 */

const project = path.join(__dirname, '..', '..');
const readLines = (file: string): string[] | undefined =>
  toLines(readFileSync(path.join(project, file), 'utf8'));
const script = (name: string): string =>
  readFileSync(path.join(__dirname, '..', 'src', 'display', 'webview', name), 'utf8');

const result = resolveLesson(sampleLesson, readLines);
if (result.lost.length > 0) {
  throw new Error(`The sample lesson no longer fits:\n${result.lost.map((hint) => `${hint.id}: ${hint.reason}`).join('\n')}`);
}

const out = path.join(project, 'build', 'preview');
mkdirSync(out, { recursive: true });

/** The chat panel's page with a conversation already in it, which the real panel fills in afterwards. */
function chatPage(theme: 'dark' | 'light', goal: string, plan: Parameters<typeof renderPlan>[0], hintLevel: number, conversation: ChatItem[]): string {
  const state = theme === 'dark' ? 'idle' : 'unconfigured';
  const started = goal !== '';
  return renderChatPage({ css: CHAT_CSS, client: script('chatClient.js'), previewTheme: theme })
    .replace('<div class="goal" id="goal"></div>', `<div class="goal" id="goal">${escapeHtml(goal)}</div>`)
    .replace('<div class="status" id="status" data-state="idle">', `<div class="status" id="status" data-state="${state}">`)
    .replace('<span id="status-text"></span>', `<span id="status-text">${state === 'idle' ? 'Watching for your changes' : 'No model chosen yet'}</span>`)
    .replace('<button class="link" data-action="configure" hidden>', state === 'unconfigured' ? '<button class="link" data-action="configure">' : '$&')
    .replace('<section class="project" id="project" hidden></section>', `<section class="project" id="project">${renderPlan(plan)}</section>`)
    .replace(/<button class="btn" data-action="next" disabled>/, `<button class="btn" data-action="next"${started ? '' : 'disabled'}>`)
    .replace(/<button class="btn hint" data-action="hint" disabled>[^<]*<\/button>/,
      `<button class="btn hint" data-action="hint" data-level="${hintLevel}"${started ? '' : ' disabled'}>${hintButton(hintLevel)}</button>`)
    .replace('<main class="thread" id="thread" aria-live="polite"></main>',
      `<main class="thread" id="thread" aria-live="polite">${conversation.map(renderChatItem).join('\n')}</main>`);
}

const GOAL = 'A to-do list that runs in the terminal and saves to a file';
const PLAN = { steps: ['Create the file and an empty list', 'Add the "add" command', 'Fix this: the last to-do is skipped', 'Save the list into a file', 'Load the list when the program starts', 'Write the list to a web page'], done: 2 };
const loop = result.hints.find((hint) => hint.id === 'loop-stops-early')!;
const fixIt: HintCard = { id: loop.id, kind: loop.kind, title: loop.title, body: loop.body, file: loop.pin.file, line: loop.markerLine, where: loop.where };
const under: HintCard = { id: 'hint-9', kind: 'task', title: 'saveTodos(todos)', body: 'On this empty line, inside the `if`, type `saveTodos(todos)`. Indent it two spaces, like the line above, so it is part of the "add" branch.', file: 'sample/todo.js', line: 51, where: 'below' };

const midLesson: ChatItem[] = [
  { id: 'm1', kind: 'learner', text: GOAL, action: false },
  { id: 'm2', kind: 'teacher', text: 'About six steps. Here is the first.', hints: [], state: 'done' },
  { id: 'm3', kind: 'learner', text: 'Check my work', action: true },
  {
    id: 'm4', kind: 'run', saved: true,
    steps: [{ command: 'node sample/todo.js', exitCode: 0 }],
    output: '[x] buy milk\n[x] walk the dog',
  },
  {
    id: 'm5',
    kind: 'teacher',
    text: [
      'Something needs fixing before the next step: only 2 of your 3 to-dos are printed.',
      '#### What to do',
      '1. Open **sample/todo.js** and go to line 38.\n2. Find `todos.length - 1` at the end of that line.\n3. Delete `- 1`, so that part reads `i < todos.length`.',
      '#### Why this works',
      'Your list has 3 to-dos, at positions 0, 1 and 2. `todos.length` is 3, so `i < 3` goes up to position 2 and stops: the last one is printed. With `- 1` it stopped at position 1.',
      '#### How to check it',
      'Run `node sample/todo.js` again. You should see all 3 to-dos.',
    ].join('\n\n'),
    hints: [fixIt],
    state: 'done',
  },
];
const nextStep: ChatItem[] = [
  ...midLesson,
  { id: 'm6', kind: 'learner', text: 'Check my work', action: true },
  {
    id: 'm7', kind: 'run',
    steps: [{ command: 'node sample/todo.js', exitCode: 0 }],
    output: '[ ] buy milk\n[ ] walk the dog\n[ ] feed the cat',
  },
  {
    id: 'm8',
    kind: 'teacher',
    text: [
      'All 3 to-dos print now, so the loop is right.',
      '#### What to do',
      '1. In **sample/todo.js**, go to the empty line 51, under `todos = addTodo(...)`, inside the "add" branch.\n2. On that line, type `saveTodos(todos)`. Indent it two spaces, like the line above.',
      '#### Why this works',
      'Until now the list was forgotten when the program ended. This line hands the list to `saveTodos`, which writes it to `todos.json`.',
      '#### What each new thing means',
      '`saveTodos` is a function further down the same file: it turns the list into text and writes the text to a file.',
      '#### How to check it',
      'Run `node sample/todo.js add "buy milk"`, then look for a file named `todos.json` in the file list.',
    ].join('\n\n'),
    hints: [under],
    state: 'done',
  },
];
const start: ChatItem[] = [
  { id: 'm1', kind: 'learner', text: GOAL, action: false },
  {
    id: 'm2',
    kind: 'teacher',
    text: [
      'The project takes about six steps. Here is the first.',
      '#### What to do',
      '1. On the left of the window, click the **Explorer** icon (it looks like two sheets of paper) to open the file list.\n2. At the top of that list, click **New File**.\n3. Type `todo.js` and press Enter. A new, empty file opens.',
      '#### Why this works',
      'A program lives in a file. `.js` on the end tells the computer the file is written in JavaScript.',
      '#### How to check it',
      'The file list shows `todo.js`, and the editor shows an empty file.',
    ].join('\n\n'),
    hints: [{ id: 'hint-1', kind: 'task', title: 'todo.js', body: 'In the file list on the left: **New File**, type the name, press Enter.', file: 'todo.js', newFile: true }],
    state: 'done',
  },
];
const stuck: ChatItem[] = [
  ...nextStep,
  { id: 'm9', kind: 'learner', text: 'I need a hint', action: true },
  {
    id: 'm10',
    kind: 'teacher',
    text: [
      'You can do this with what is already in your file.',
      '#### Where to look',
      'Go to line 50, where the list is changed after `add`. The line under it is empty, and the list is never saved.',
      '#### What to notice',
      '`saveTodos` is already in the file, further down, and does exactly the saving. Nothing calls it here yet.',
    ].join('\n\n'),
    hints: [under],
    state: 'done',
  },
  { id: 'm11', kind: 'learner', text: 'A clearer hint', action: true },
  {
    id: 'm12',
    kind: 'teacher',
    text: [
      'What is missing: nothing saves the list after a to-do is added.',
      '#### What to do',
      '1. Go to the empty line 51, the one under `todos = addTodo(...)`.\n2. Type a call to `saveTodos` there, and give it `todos` between its brackets, because it needs the list to save.',
      '#### How to check it',
      'Run `node sample/todo.js add "test"`, then look for `todos.json` in the file list.',
    ].join('\n\n'),
    hints: [under],
    state: 'done',
  },
];

const pages: string[] = [];
const themes = ['dark', 'light'] as const;
for (const theme of themes) {
  for (const hint of result.hints) {
    const name = `${hint.id}-${theme}.html`;
    writeFileSync(path.join(out, name),
      renderFocusHtml(buildFocusModel(hint, readLines), { css: FOCUS_CSS, client: script('focusClient.js'), previewTheme: theme }));
    pages.push(name);
  }
  // A hint for a new line, each way it can go: on an empty line above, under the last line, in front of code.
  const places = resolveLesson({ title: 'Places', hints: [
    { id: 'above-empty', kind: 'task', title: 'const args = process.argv.slice(2);', body: 'Add a line above `const args`...', spots: [{ file: 'sample/todo.js', text: 'const args = process.argv.slice(2);', where: 'above' }] },
    { id: 'below-last', kind: 'task', title: 'saveTodos(todos);', body: 'Under the last line, add `saveTodos(todos);` so the list is saved at the end.', spots: [{ file: 'sample/todo.js', text: 'printTodos(todos);', where: 'below' }] },
    { id: 'before-code', kind: 'task', title: 'const title = args.slice(1).join(" ");', body: 'A new line goes in front of `todos = addTodo(...)`: the words the user typed are gathered there first.', spots: [{ file: 'sample/todo.js', text: 'todos = addTodo(todos, args.slice(1).join(" "));', where: 'above' }] },
  ] }, readLines);
  for (const hint of places.hints) {
    const name = `${hint.id}-${theme}.html`;
    writeFileSync(path.join(out, name),
      renderFocusHtml(buildFocusModel(hint, readLines), { css: FOCUS_CSS, client: script('focusClient.js'), previewTheme: theme }));
    pages.push(name);
  }
  writeFileSync(path.join(out, `chat-lesson-${theme}.html`), chatPage(theme, GOAL, PLAN, 0, nextStep));
  writeFileSync(path.join(out, `chat-stuck-${theme}.html`), chatPage(theme, GOAL, PLAN, 1, stuck));
  writeFileSync(path.join(out, `chat-start-${theme}.html`), chatPage(theme, GOAL, { steps: PLAN.steps, done: 0 }, 0, start));
  writeFileSync(path.join(out, `chat-empty-${theme}.html`), chatPage(theme, '', undefined, 0, []));
  pages.push(`chat-lesson-${theme}.html`, `chat-stuck-${theme}.html`, `chat-start-${theme}.html`, `chat-empty-${theme}.html`);
}

console.log(`Wrote ${pages.length} pages to ${out}`);
