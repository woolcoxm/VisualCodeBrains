import type { ChatItem, HintCard } from '../../contract/chat';
import { KINDS } from '../../contract/kinds';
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
  const csp = options.nonce
    ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${options.nonce}'; script-src 'nonce-${options.nonce}';">`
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
    '<div class="box">',
    '<textarea id="input" rows="1" placeholder="Ask something, or say what to do next"></textarea>',
    '<button class="send" data-action="send" title="Send (Enter; Shift+Enter for a new line)">Send</button>',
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
        `<div class="bubble">${escapeHtml(item.text)}</div></article>`;
    case 'teacher': {
      const text = item.text
        ? `<div class="bubble">${renderChatMarkdown(item.text)}</div>`
        : item.state === 'streaming'
          ? '<div class="thinking">Thinking&hellip;</div>'
          : '';
      const problem = item.error
        ? `<div class="problem">${escapeHtml(item.error)}</div>`
        : item.state === 'stopped'
          ? '<div class="problem quiet">Stopped. Your work is safe: nothing was written.</div>'
          : '';
      return `<article class="msg teacher" data-id="${item.id}" data-state="${item.state}">` +
        `${text}${item.hints.map(renderCard).join('')}${problem}</article>`;
    }
  }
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
