import type { ChatItem, HintCard } from '../../contract/chat';import { KINDS } from '../../contract/kinds';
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
    '</header>',
    '<main class="thread" id="thread" aria-live="polite"></main>',
    '<footer class="composer">',
    '<div class="actions">',
    '<button class="btn" data-action="check">Check my work</button>',
    '<button class="btn" data-action="next">Next step</button>',
    '<button class="btn" data-action="hint">Bigger hint</button>',
    '<button class="btn stop" data-action="stop" hidden>Stop</button>',
    '</div>',
    '<div class="attachment" id="attachment" hidden>',
    '<img id="attachment-picture" alt="The picture that will be sent">',
    '<button class="link" data-action="detach">Remove picture</button>',
    '</div>',
    '<div class="box">',
    `<button class="clip" data-action="pick" title="Send a picture: paste one, drop one here, or choose a file">${CLIP}</button>`,
    '<textarea id="input" rows="1" placeholder="Ask something, or say what to do next"></textarea>',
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
      return `<article class="msg teacher" data-id="${item.id}" data-state="${item.state}">` +
        `${thoughtOf(item)}${text}${item.hints.map(renderCard).join('')}${problem}</article>`;
    }
    case 'run':
      return renderRun(item);
  }
}

/** A run of the program as it happened: each command and how it ended, then the last of what was printed. */
function renderRun(run: Extract<ChatItem, { kind: 'run' }>): string {
  const steps = run.steps.map((step) => {
    const how = step.stopped
      ? 'stopped after a few seconds'
      : step.exitCode === undefined ? 'did not say how it ended' : `ended with code ${step.exitCode}`;
    return `<div class="run-step"><code>${escapeHtml(step.command)}</code><span class="how">${how}</span></div>`;
  }).join('');
  return `<article class="msg run" data-id="${run.id}">` +
    '<div class="run-head"><b>Ran your program to look at it</b><span class="quiet">nothing was changed</span></div>' +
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
      return ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`;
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

function renderCard(card: HintCard): string {
  const kind = KINDS[card.kind];
  const pinned = card.line !== undefined;
  const actions = [
    pinned ? `<button class="link" data-action="open" data-file="${escapeHtml(card.file)}" data-line="${card.line}">${escapeHtml(card.file)}:${card.line}</button>` : '',
    pinned ? `<button class="link" data-action="focus" data-hint="${escapeHtml(card.id)}">Show me</button>` : '',
  ].filter(Boolean).join('');
  return `<div class="card" data-kind="${card.kind}">` +
    `<div class="card-head"><span class="badge">${kind.icon} ${kind.label}</span><span class="card-title">${escapeHtml(card.title)}</span></div>` +
    (card.body ? `<div class="card-body">${paragraphs(card.body)}</div>` : '') +
    (card.reason ? `<div class="card-wait">${escapeHtml(card.reason)}</div>` : '') +
    (actions ? `<div class="card-actions">${actions}</div>` : '') +
    '</div>';
}
