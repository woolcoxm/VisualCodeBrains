import type { Plan } from '../../contract/plan';
import { progressOf } from '../../contract/plan';
import type { ChatItem, HintCard, StepCard, StepPlace } from '../../contract/chat';
import { KINDS } from '../../contract/kinds';
import { isToDo } from '../../contract/place';
import { escapeHtml } from '../highlight';
import { inlineMarkdown, paragraphs } from '../markdown';
import { PREVIEW_THEME } from '../previewTheme';

export interface ChatPageOptions {
  css: string;
  /** The panel's script, pasted in. */
  client: string;
  /** Lets the inline style and script past the content security policy. Omit only outside VS Code. */
  nonce?: string;
  /** Defines the theme variables that VS Code would normally provide. For previewing in a browser. */
  previewTheme?: 'dark' | 'light';
}

/** What the button that asks for a hint is called, by how many hints the learner has had on the step in hand. */
export const HINT_BUTTONS = ['I need a hint', 'A clearer hint', 'Tell me exactly what to change'] as const;

export function hintButton(level: number): string {
  return HINT_BUTTONS[Math.min(Math.max(level, 0), HINT_BUTTONS.length - 1)];
}

/** The whole chat panel as one self-contained page. Messages arrive afterwards. */
export function renderChatPage(options: ChatPageOptions): string {
  const nonce = options.nonce ? ` nonce="${options.nonce}"` : '';
  const theme = options.previewTheme ? PREVIEW_THEME[options.previewTheme] : '';
  const bodyClass = options.previewTheme ? ` class="vscode-${options.previewTheme}"` : '';
  // Pictures the learner sends are shown from inside the page itself, and from nowhere else.
  const csp = options.nonce
    ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${options.nonce}'; script-src 'nonce-${options.nonce}'; img-src data:;">`
    : '';
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    csp,
    `<style${nonce}>${theme}\n${options.css}</style>`,
    '</head>',
    `<body${bodyClass}>`,
    '<div class="chat">',
    '<header class="chat-head">',
    '<div class="goal" id="goal"></div>',
    '<div class="status" id="status" data-state="idle">',
    '<span id="status-text"></span>',
    '<button class="link" data-action="configure" hidden>Choose the model</button>',
    '</div>',
    '<section class="project open" id="project" hidden></section>',
    // What the learner is to do now stays here, above the conversation, until the next step.
    '<section class="step" id="step" hidden></section>',
    '</header>',
    '<main class="thread" id="thread" aria-live="polite"></main>',
    '<footer class="composer">',
    '<div class="actions">',
    '<button class="btn" data-action="check">Check my work</button>',
    '<button class="btn" data-action="next" disabled>Next step</button>',
    `<button class="btn hint" data-action="hint" disabled>${HINT_BUTTONS[0]}</button>`,
    '<button class="btn stop" data-action="stop" hidden>Stop</button>',
    '</div>',
    '<div class="attachment" id="attachment" hidden>',
    '<img id="attachment-picture" alt="The picture that will be sent">',
    '<button class="link" data-action="detach">Remove picture</button>',
    '</div>',
    '<div class="box">',
    `<button class="clip" data-action="pick" title="Send a picture: paste one, drop one here, or choose a file">${CLIP}</button>`,
    '<textarea id="input" rows="1" placeholder="Type what you want to build, then press Enter"></textarea>',
    '<button class="send" data-action="send" title="Send (Enter; Shift+Enter for a new line)">Send</button>',
    '<input id="picture-file" type="file" accept="image/*" hidden>',
    '</div>',
    '</footer>',
    '</div>',
    `<script${nonce}>${options.client}</script>`,
    '</body>',
    '</html>',
  ]
    .filter(Boolean)
    .join('\n');
}

/** The steps of the project and how far the learner has got, as a list to work through. */
export function renderPlan(plan: Plan | undefined): string {
  if (!plan) {
    return '';
  }
  /** How many finished steps are shown before the step in hand, and how many coming ones after it. */
  const BEFORE = 2;
  const AFTER = 4;
  const from = Math.max(0, plan.done - BEFORE);
  const to = Math.min(plan.steps.length, plan.done + 1 + AFTER);
  const earlier = from > 0 ? `<li class="more">${from} step${from === 1 ? '' : 's'} done before these</li>` : '';
  const later = plan.steps.length - to > 0 ? `<li class="more">${plan.steps.length - to} more step${plan.steps.length - to === 1 ? '' : 's'} after this</li>` : '';
  const rows = plan.steps.slice(from, to).map((step, index) => {
    const number = from + index;
    const state = number < plan.done ? 'done' : number === plan.done ? 'now' : 'later';
    return `<li class="${state}"><span class="mark">${state === 'done' ? '&#10003;' : state === 'now' ? '&#9679;' : '&#9675;'}</span>${escapeHtml(step)}</li>`;
  });
  const finished = plan.done >= plan.steps.length;
  // The steps fold away under their heading, since the step in hand is what matters once there is one.
  return '<div class="project-head"><b>Your project</b><span class="quiet">' +
    (finished ? 'Finished' : progressOf(plan)) + '</span>' +
    '<button class="link plan-toggle" data-action="toggle-plan" title="Show or hide the steps of the project">Steps</button></div>' +
    `<ul class="steps">${earlier}${rows.join('')}${later}</ul>`;
}

/**
 * The step in hand, kept at the top of the panel until the next step: what to do, exactly
 * as the instructor wrote it, and for each place it changes a button that takes the cursor
 * there. The line numbers are brought up to date as the learner's edits move them.
 */
export function renderStep(card: StepCard): string {
  const places = card.places.map((place, index) => renderPlace(place, card.places.length > 1 ? index + 1 : 0)).join('');
  // The places come first, under the title: a long instruction makes the card scroll, and the way to the line must stay in sight.
  return '<div class="step-head"><span class="kicker">Now do this</span><h3>' + escapeHtml(card.title) + '</h3></div>' +
    (places ? `<div class="step-places">${places}</div>` : '') +
    `<div class="step-body">${renderStepBody(card.body)}</div>` +
    '<div class="step-done">When you have done this, press <b>Check my work</b>. Stuck? Press <b>I need a hint</b>.</div>';
}

/**
 * The step's instruction: its words as Markdown, and the lines to type each on a row of
 * its own with a number in front. In the narrow panel a long line wraps, and a row that
 * has no number in front of it is plainly the rest of the one above, not another line.
 */
export function renderStepBody(body: string): string {
  const out: string[] = [];
  const fence = /```[^\n]*\n([\s\S]*?)(?:```|$)/g;
  let last = 0;
  for (let match = fence.exec(body); match; match = fence.exec(body)) {
    const before = body.slice(last, match.index).trim();
    if (before) {
      out.push(renderChatMarkdown(before));
    }
    out.push(renderCodeRows(match[1].replace(/\n$/, '')));
    last = fence.lastIndex;
  }
  const after = body.slice(last).trim();
  if (after) {
    out.push(renderChatMarkdown(after));
  }
  return out.join('');
}

/** Lines to type, one row each, numbered. */
function renderCodeRows(code: string): string {
  const rows = code.split('\n').map((line, index) =>
    `<div class="cl"><span class="no">${index + 1}</span><span class="tx">${escapeHtml(line) || ' '}</span></div>`).join('');
  return `<div class="code-rows">${rows}</div>`;
}

/** One place a step changes: a button that puts the cursor where the change starts. Its line is named where the panel can bring it up to date. */
function renderPlace(place: StepPlace, number: number): string {
  const waiting = place.newFile === true || place.line === undefined;
  const file = escapeHtml(place.file.split('/').pop() ?? place.file);
  const sign = place.where === 'above' ? '▲' : place.where === 'below' ? '▼' : place.where === 'on' ? '●' : '◦';
  const how = place.where === 'above' ? 'new lines go above it' : place.where === 'below' ? 'new lines go under it' : place.where === 'on' ? 'change this line' : 'look at this line';
  return `<button class="place" data-action="goto" data-hint="${escapeHtml(place.id)}" data-place="${escapeHtml(place.id)}" data-file="${escapeHtml(file)}" data-how="${escapeHtml(how)}" title="Put the cursor there"${waiting ? ' disabled' : ''}>` +
    `<span class="number">${number || ''}</span><span class="sign" data-kind="${place.kind}">${sign}</span>` +
    `<span class="where">${waiting ? (place.newFile ? `the file ${file} is not there yet` : escapeHtml(place.reason ?? 'this place is not in the file right now')) : `${file} · line ${place.line}`}</span>` +
    `<span class="how">${place.newFile ? HOW_TO_MAKE_A_FILE : waiting ? '' : how}</span></button>`;
}

const HOW_TO_MAKE_A_FILE = 'To make it: at the top of the bar on the left, click the Explorer icon (two sheets of paper), then choose New File..., type the name and press Enter.';

/** One message as a whole element. Sending it again with the same id replaces the earlier one. */
export function renderChatItem(item: ChatItem): string {
  switch (item.kind) {
    case 'note':
      return `<article class="msg note" data-id="${item.id}"><div class="bubble">${paragraphs(item.text)}</div></article>`;
    case 'learner':
      return `<article class="msg learner${item.action ? ' action' : ''}" data-id="${item.id}">` +
        `<div class="bubble">${escapeHtml(item.text)}${pictureIn(item.picture)}</div></article>`;
    case 'teacher': {
      const text = item.text
        ? `<div class="bubble">${renderChatMarkdown(item.text)}</div>`
        : item.state === 'streaming' && !item.thought
          ? '<div class="thinking">Thinking&hellip;</div>'
          : '';
      const problem = item.error
        ? `<div class="problem">${escapeHtml(item.error)}</div>`
        : item.state === 'stopped'
          ? '<div class="problem quiet">Stopped. Your work is safe: nothing was written.</div>'
          : '';
      // Brain's own words, under every reply that asks for something to be done: what to press when it is done, and when stuck.
      // An instructor that has just said to press Check my work is not repeated.
      const saidIt = /check my work/i.test(item.text.trim().slice(-240));
      const next = item.state === 'done' && item.hints.some(isToDo)
        ? saidIt
          ? '<div class="what-next">Stuck? Press <b>I need a hint</b>.</div>'
          : '<div class="what-next">When you have done this, press <b>Check my work</b>. Stuck? Press <b>I need a hint</b>.</div>'
        : '';
      return `<article class="msg teacher" data-id="${item.id}" data-state="${item.state}">` +
        `${thoughtOf(item)}${text}${item.hints.map(renderCard).join('')}${next}${problem}</article>`;
    }
    case 'run':
      return renderRun(item);
  }
}

/** How a command ended, in plain words. */
function ended(step: { exitCode?: number; stopped?: boolean }): string {
  if (step.stopped) {
    return 'stopped after a few seconds, as planned';
  }
  if (step.exitCode === 0) {
    return 'ran without an error';
  }
  return step.exitCode === undefined ? 'did not say how it ended' : `stopped with an error (code ${step.exitCode})`;
}

/** A run of the program as it happened: each command and how it ended, then the last of what was printed. */
function renderRun(run: Extract<ChatItem, { kind: 'run' }>): string {
  const steps = run.steps.map((step) =>
    `<div class="run-step"><code>${escapeHtml(step.command)}</code><span class="how">${ended(step)}</span></div>`).join('');
  return `<article class="msg run" data-id="${run.id}">` +
    `<div class="run-head"><b>Ran your program to look at it</b><span class="quiet">${run.saved ? 'your open files were saved first; nothing else was changed' : 'nothing was changed'}</span></div>` +
    `${steps}${run.output ? `<pre class="run-output">${escapeHtml(run.output)}</pre>` : ''}` +
    `${run.problem ? `<div class="problem">${escapeHtml(run.problem)}</div>` : ''}</article>`;
}

/** How much of the thinking is shown while it goes on: the latest of it, since it is read as it comes. */
const LIVE_THOUGHT_CHARS = 700;

/**
 * The model's private thinking, when it sent any: live while it goes on, so that the wait
 * is seen for what it is, and folded away into a line once the answer has begun.
 */
function thoughtOf(item: Extract<ChatItem, { kind: 'teacher' }>): string {
  const thought = item.thought?.text.trim();
  if (!thought || !item.thought) {
    return '';
  }
  const seconds = item.thought.ms < 1000 ? 'under a second' : `${Math.round(item.thought.ms / 1000)} seconds`;
  if (!item.text) {
    if (item.state !== 'streaming') {
      return ''; // no answer came, and the reply says why
    }
    const latest = item.thought.text.trimEnd().slice(-LIVE_THOUGHT_CHARS);
    return '<div class="thought live">' +
      `<div class="thought-head">Thinking <span class="quiet">${seconds} so far</span></div>` +
      `<div class="thought-text">${escapeHtml(latest)}</div></div>`;
  }
  return `<details class="thought"><summary>Thought for ${seconds} before answering</summary>` +
    `<div class="thought-text">${escapeHtml(thought)}</div></details>`;
}

/**
 * The Markdown the instructor is allowed to use: paragraphs, headings, lists, `code`, **bold**
 * and fenced code blocks (a command to run, mostly). Everything is escaped, so nothing a
 * model writes can become part of the page.
 */
export function renderChatMarkdown(markdown: string): string {
  const out: string[] = [];
  const fence = /```[^\n]*\n([\s\S]*?)(?:```|$)/g;
  let last = 0;
  for (let match = fence.exec(markdown); match; match = fence.exec(markdown)) {
    const before = markdown.slice(last, match.index).trim();
    if (before) {
      out.push(blocks(before));
    }
    out.push(`<pre class="code-block"><code>${escapeHtml(match[1].replace(/\n$/, ''))}</code></pre>`);
    last = fence.lastIndex;
  }
  const after = markdown.slice(last).trim();
  if (after) {
    out.push(blocks(after));
  }
  return out.join('');
}

/** Paragraphs, runs of lines that start the same way as a list item, and lines that are headings. */
function blocks(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n').filter((line) => line.trim() !== '');
      const ordered = lines.length > 0 && lines.every((line) => /^\s*\d+[.)]\s/.test(line));
      const bulleted = lines.length > 0 && lines.every((line) => /^\s*[-*]\s/.test(line));
      const headings = lines.length > 0 && lines.every((line) => /^\s*#{1,6}\s+\S/.test(line));
      // A heading is only a title for what follows, whatever its level: one size suits the narrow panel.
      if (headings) {
        return lines.map((line) => `<h4>${inlineMarkdown(line.replace(/^\s*#{1,6}\s+/, ''))}</h4>`).join('');
      }
      if (!ordered && !bulleted) {
        return `<p>${inlineMarkdown(block).replace(/\n/g, '<br>')}</p>`;
      }
      const items = lines.map((line) => `<li>${inlineMarkdown(line.replace(/^\s*(?:\d+[.)]|[-*])\s/, ''))}</li>`).join('');
      // A list carries on with the numbers its items were written with: one that a blank line broke in two does not start again at 1.
      const first = ordered ? Number(/^\s*(\d+)/.exec(lines[0])?.[1]) : 1;
      return ordered ? `<ol${Number.isFinite(first) && first > 1 ? ` start="${first}"` : ''}>${items}</ol>` : `<ul>${items}</ul>`;
    })
    .join('');
}

/** A picture the learner sent, as they sent it: from inside the page, and only as a picture. */
function pictureIn(address: string | undefined): string {
  return typeof address === 'string' && address.startsWith('data:image/')
    ? `<img class="picture" src="${escapeHtml(address)}" alt="The picture you sent">`
    : '';
}

/** The paperclip by the box, for sending a picture. */
const CLIP = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M4 6.5v5a3 3 0 0 0 6 0V4a2 2 0 1 0-4 0v7a1 1 0 0 0 2 0V6.5h1V11a2 2 0 0 1-4 0V4a3 3 0 0 1 6 0v7.5a4 4 0 0 1-8 0v-5H4z"/></svg>';

/** The file a hint is in, named shortly for its card: the line is said by the link that goes to it. */
function placeOf(card: HintCard): string {
  return escapeHtml(card.file.split('/').pop() ?? card.file);
}

function renderCard(card: HintCard): string {
  const kind = KINDS[card.kind];
  const placed = card.line !== undefined;
  const actions = [
    placed ? `<button class="link" data-action="open" data-file="${escapeHtml(card.file)}" data-line="${card.line}">Go to line ${card.line}</button>` : '',
    placed ? `<button class="link" data-action="focus" data-hint="${escapeHtml(card.id)}">Show me</button>` : '',
  ].filter(Boolean).join('');
  return `<div class="card" data-kind="${card.kind}">` +
    `<div class="card-head"><span class="card-kind">${kind.label}</span>${placed ? `<span class="card-place" title="${escapeHtml(card.file)}">${placeOf(card)}</span>` : ''}</div>` +
    `<div class="card-title">${escapeHtml(card.title)}</div>` +
    (card.body ? `<div class="card-body">${paragraphs(card.body)}</div>` : '') +
    // How to make a file is said by Brain only when the instructor has not said it in so many words.
    (card.newFile && !/explorer|new file/i.test(card.body) ? `<div class="card-wait">To make a new file: at the top of the bar on the left, click the Explorer icon (two sheets of paper), then choose <b>New File...</b>, type the name and press Enter. The hint appears inside the file once it is there.</div>` : '') +
    (card.newFile && /explorer|new file/i.test(card.body) ? '<div class="card-wait">The hint appears inside the file once it is there.</div>' : '') +
    (card.reason ? `<div class="card-wait">${escapeHtml(card.reason)}</div>` : '') +
    (actions ? `<div class="card-actions">${actions}</div>` : '') +
    '</div>';
}
