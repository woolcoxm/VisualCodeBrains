import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import type { ChatItem, HintCard } from '../src/contract/chat';
import { resolveLesson } from '../src/contract/resolve';
import { CHAT_CSS } from '../src/display/chat/chatCss';
import { renderChatItem, renderChatPage } from '../src/display/chat/chatHtml';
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
  readFileSync(path.join(project, file), 'utf8').split(/\r\n|\r|\n/);
const script = (name: string): string =>
  readFileSync(path.join(__dirname, '..', 'src', 'display', 'webview', name), 'utf8');

const result = resolveLesson(sampleLesson, readLines);
if (result.lost.length > 0) {
  throw new Error(`The sample lesson no longer fits:\n${result.lost.map((hint) => `${hint.id}: ${hint.reason}`).join('\n')}`);
}

const out = path.join(project, 'build', 'preview');
mkdirSync(out, { recursive: true });

/** The chat panel's page with a conversation already in it, which the real panel fills in afterwards. */
function chatPage(theme: 'dark' | 'light', goal: string, conversation: ChatItem[]): string {
  const state = theme === 'dark' ? 'idle' : 'unconfigured';
  return renderChatPage({ css: CHAT_CSS, client: script('chatClient.js'), previewTheme: theme })
    .replace('<div class="goal" id="goal"></div>', `<div class="goal" id="goal">${escapeHtml(goal)}</div>`)
    .replace('<div class="status" id="status" data-state="idle">', `<div class="status" id="status" data-state="${state}">`)
    .replace('<span id="status-text"></span>', `<span id="status-text">${state === 'idle' ? 'Watching for your edits' : 'No model chosen yet'}</span>`)
    .replace('<button class="link" data-action="configure" hidden>', state === 'unconfigured' ? '<button class="link" data-action="configure">' : '$&')
    .replace('<main class="thread" id="thread" aria-live="polite"></main>',
      `<main class="thread" id="thread" aria-live="polite">${conversation.map(renderChatItem).join('\n')}</main>`);
}

const pages: string[] = [];
for (const theme of ['dark', 'light'] as const) {
  for (const hint of result.hints) {
    const name = `${hint.id}-${theme}.html`;
    writeFileSync(path.join(out, name),
      renderFocusHtml(buildFocusModel(hint, readLines), { css: FOCUS_CSS, client: script('focusClient.js'), previewTheme: theme }));
    pages.push(name);
  }
  writeFileSync(path.join(out, `chat-${theme}.html`), chatPage(theme, 'A to-do list that runs in the terminal and saves to a file', conversation()));
  pages.push(`chat-${theme}.html`);
}

// Every hint in dark mode, one under another, for a quick look at the whole set.
writeFileSync(
  path.join(out, 'index.html'),
  '<!DOCTYPE html><html><body style="margin:0;background:#444">' +
    result.hints
      .map((hint) => `<iframe src="${hint.id}-dark.html" style="display:block;width:820px;height:600px;border:0"></iframe>`)
      .join('') +
    '</body></html>',
);

console.log(`Wrote ${pages.length} pages to build/preview`);

/** A conversation as a real lesson might go, using the sample lesson's own hints. */
function conversation(): ChatItem[] {
  const loop = result.hints.find((hint) => hint.id === 'loop-stops-early');
  const pinned: HintCard = loop
    ? { id: loop.id, kind: loop.kind, title: loop.title, body: loop.body, file: loop.pin.file, line: loop.pin.line }
    : { id: 'hint-1', kind: 'bug', title: 'The loop stops one item early', body: '', file: 'sample/todo.js', line: 38 };
  const waiting: HintCard = { id: 'hint-2', kind: 'task', title: 'Move saving into its own file', body: '', file: 'storage.js', reason: 'Waiting for "storage.js" to exist.' };
  return [
    { id: 'm1', kind: 'note', text: '**Brain guides you through building a project, one step at a time, and never writes the code for you.**' },
    { id: 'm2', kind: 'learner', text: 'A to-do list that runs in the terminal and saves to a file', action: false },
    {
      id: 'm3',
      kind: 'teacher',
      text: [
        'About 4 steps: fix the printing, add a `done` action, connect it to the command line, then test.',
        'First: look at the loop in `printTodos`. A list of 3 items has indexes 0, 1 and 2.',
        '- Where does `todos.length - 1` make it stop?\n- Which item does it never look at?',
        'Run this after adding two tasks:\n```sh\nnode sample/todo.js\n```\nIt is right when both tasks print.',
      ].join('\n\n'),
      hints: [pinned, waiting],
      state: 'done',
    },
    { id: 'm4', kind: 'learner', text: 'Check my work', action: true },
    {
      id: 'm5',
      kind: 'teacher',
      text: 'Both tasks print now, so the loop is right. Next: a `done` command needs to find *one* task. What could the learner type after `done` to say which one?',
      hints: [],
      state: 'done',
    },
  ];
}
