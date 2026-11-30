import { KINDS } from '../contract/kinds';
import { placeMarker, targetOf } from '../contract/place';
import type { Marker } from '../contract/place';
import type { LineReader } from '../contract/resolve';
import type { ArrowRef, HintKind, ResolvedHint, Spot } from '../contract/types';
import { escapeHtml, freshState, langFor, tokenize } from './highlight';
import type { Token } from './highlight';
import { paragraphs } from './markdown';
import { PREVIEW_THEME, type PreviewTheme } from './previewTheme';

/** Lines shown on each side of a spot so that it has a little context. */
const CONTEXT_LINES = 1;
/** Spots this close together are shown in one block instead of two. */
const MAX_GAP = 3;

export interface FocusLine {
  ln: number;
  /** The code of the line, as HTML. */
  html: string;
  /** What the place on this line is. Shown after the line, when the hint says. */
  tag?: string;
  /** Index into the model's spots when this line is inside one, otherwise null. */
  spot: number | null;
  /** Index into the model's spots when this is the first line of one, otherwise null. */
  entry: number | null;
}

/** One run of lines from one file. The popup is a stack of these. */
export interface FocusBlock {
  file: string;
  /** First and last line of the file that the block shows. */
  from: number;
  to: number;
  /** Lines of this file above the block that the popup leaves out. */
  skipped: number;
  lines: FocusLine[];
}

/** Everything the focus window shows, worked out but not yet turned into HTML. */
export interface FocusModel {
  kind: HintKind;
  title: string;
  /** Markdown. The whole instruction for the place. */
  body: string;
  /** The hint's places in the code. A line's `entry` is an index into this. */
  spots: Spot[];
  /** The line the learner works on, and what is to be done there: the same line the editor marks. */
  marker: Marker;
  /** The places the window shows, in a sentence each. */
  plain: string[];
  blocks: FocusBlock[];
  arrows: ArrowRef[];
}

/**
 * Works out which lines the popup shows for a hint: the line the learner works on, every
 * other place the hint mentions, with a line of context around each, and the rest left out.
 */
export function buildFocusModel(hint: ResolvedHint, readLines: LineReader): FocusModel {
  const file = readLines(hint.pin.file) ?? [];
  const marker = placeMarker(hint, file);
  // For a new line above or under another, the empty line it goes on, when there is one, is shown as well and says so.
  const target = hint.where === 'above' || hint.where === 'below' ? targetOf(hint) : undefined;
  const empty = target !== undefined && target >= 1 && target <= file.length && (file[target - 1] ?? '').trim() === '' ? target : undefined;
  const placed = hint.spots
    .map((spot, index) => ({ spot, index }))
    .filter((entry) => readLines(entry.spot.file) !== undefined);
  // The line the learner works on comes first, wherever it is in the file, so that it is never left out.
  placed.sort((a, b) =>
    a.spot.file.localeCompare(b.spot.file) || a.spot.line - b.spot.line ||
    (a.spot.column ?? 0) - (b.spot.column ?? 0));

  // Every line to be shown, in order, with the line the learner works on among them wherever it is in the file.
  const wanted = [...placed.map(({ spot }) => ({ file: spot.file, line: spot.line })), { file: hint.pin.file, line: marker.line }, ...(empty ? [{ file: hint.pin.file, line: empty }] : [])]
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  const runs: { file: string; from: number; to: number }[] = [];
  for (const { file, line } of wanted) {
    const total = (readLines(file) as string[]).length;
    const from = Math.max(1, line - CONTEXT_LINES);
    const to = Math.min(total, line + CONTEXT_LINES);
    const last = runs[runs.length - 1];
    if (last && last.file === file && line - last.to <= MAX_GAP) {
      last.to = Math.max(last.to, to);
    } else {
      runs.push({ file, from, to });
    }
  }

  const shownUpTo = new Map<string, number>();
  const blocks = runs.map((run): FocusBlock => {
    const lines = readLines(run.file) as string[];
    const lang = langFor(run.file);
    const state = freshState();
    const block: FocusBlock = {
      file: run.file,
      from: run.from,
      to: run.to,
      skipped: run.from - 1 - (shownUpTo.get(run.file) ?? 0),
      lines: [],
    };
    shownUpTo.set(run.file, run.to);

    for (let ln = run.from; ln <= run.to; ln++) {
      const text = lines[ln - 1];
      const inside = placed.filter((entry) =>
        entry.spot.file === run.file && ln >= entry.spot.line && ln <= entry.spot.endLine);
      const starts = placed.find((entry) => entry.spot.file === run.file && ln === entry.spot.line);
      // Arrows attach to the first character that is not indentation.
      const indent = text.length - text.trimStart().length;
      block.lines.push({
        ln,
        html: renderTokens(tokenize(text, lang, state), {
          insertAt: { pos: indent, html: '<i class="start"></i>' },
          mark: starts && starts.spot.column !== undefined
            ? { start: starts.spot.column - 1, end: (starts.spot.endColumn ?? starts.spot.column) - 1, html: '<mark class="tok">' }
            : undefined,
        }),
        // The line the hint hangs on says which way the change goes, the way it does in the editor; an empty line that
        // the new line goes on says so too.
        tag: run.file === hint.pin.file && ln === marker.line
          ? marker.label
          : run.file === hint.pin.file && ln === empty ? 'Type the new line here' : starts?.spot.tag,
        spot: inside.length > 0 ? inside[0].index : null,
        entry: starts ? starts.index : null,
      });
    }
    return block;
  });

  const anchor = `line ${hint.pin.line} of ${hint.pin.file}`;
  const way = hint.where === 'above' ? 'above' : 'under';
  const plain = [
    hint.where === 'above' || hint.where === 'below'
      ? empty
        ? `The new line goes on line ${empty}, the empty line ${way} ${anchor}.`
        : `The new line goes on a new line ${way} ${anchor}: put the cursor at the ${hint.where === 'above' ? 'start' : 'end'} of ${anchor} and press Enter.`
      : `This is about ${anchor}.`,
    ...hint.spots.slice(1).flatMap((spot) =>
      (spot.say ?? spot.tag) ? [`Line ${spot.line} of ${spot.file} (${spot.say ?? spot.tag}).`] : []),
  ];
  return { kind: hint.kind, title: hint.title, body: hint.body, spots: hint.spots, marker, plain, blocks, arrows: hint.arrows };
}

interface RenderOptions {
  /** Wrap the characters from `start` to `end` (0-based, end exclusive) in `html` and `</mark>`. */
  mark?: { start: number; end: number; html: string };
  /** Put `html` in front of the character at `pos`. */
  insertAt?: { pos: number; html: string };
}

/** Turns tokens into HTML. Positions are counted on the original line, so callers never see the escaping. */
export function renderTokens(tokens: Token[], options: RenderOptions = {}): string {
  let mark = options.mark;
  const insertAt = options.insertAt;
  if (mark && mark.start >= mark.end) {
    mark = undefined;
  }
  let html = '';
  let pos = 0;
  let open = false;
  const boundariesAt = (position: number): void => {
    if (insertAt && insertAt.pos === position) {
      html += insertAt.html;
    }
    if (mark && !open && mark.start === position) {
      html += mark.html;
      open = true;
    }
  };

  for (const token of tokens) {
    let rest = token.text;
    while (rest.length > 0) {
      boundariesAt(pos);
      // Stop this piece where the mark opens or closes, so that it lands on an exact position.
      const stop = mark ? (open ? mark.end : mark.start) : Infinity;
      const take = stop > pos ? Math.min(rest.length, stop - pos) : rest.length;
      const piece = rest.slice(0, take);
      html += token.cls ? `<span class="t-${token.cls}">${escapeHtml(piece)}</span>` : escapeHtml(piece);
      rest = rest.slice(take);
      pos += take;
      if (open && mark && pos >= mark.end) {
        html += '</mark>';
        open = false;
        mark = undefined;
      }
    }
  }
  boundariesAt(pos);
  if (open) {
    html += '</mark>';
  }
  return html;
}

/** The handful of Markdown that hints use: paragraphs, `code` and **bold**. */
export function renderMarkdown(markdown: string): string {
  return paragraphs(markdown);
}

export interface FocusHtmlOptions {
  css: string;
  /** The popup's script, pasted in. */
  client: string;
  /** Lets the inline style and script past the content security policy. Omit only outside VS Code. */
  nonce?: string;
  /** Defines the theme variables that VS Code would normally provide. For previewing in a browser. */
  previewTheme?: PreviewTheme;
  /** Goes into the page for its script to send back with its report, so that a report from an older page can be told apart. */
  renderId?: string;
}

/** JSON that is safe to paste between script tags, whatever the code being shown contains. */
function jsonForHtml(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003C').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** The whole focus window as one self-contained page. */
export function renderFocusHtml(model: FocusModel, options: FocusHtmlOptions): string {
  const nonce = options.nonce ? ` nonce="${options.nonce}"` : '';
  const kind = KINDS[model.kind];
  const theme = options.previewTheme ? PREVIEW_THEME[options.previewTheme] : '';
  const bodyClass = options.previewTheme ? ` class="vscode-${options.previewTheme}"` : '';

  const blocks = model.blocks
    .map((block) => {
      const first = block.lines.find((line) => line.entry !== null);
      const lines = block.lines
        .map((line) => {
          const entry = line.entry !== null
            ? ` data-spot="${line.entry}" data-col="${model.spots[line.entry].column ?? 1}"`
            : '';
          const work = block.file === model.spots[0]?.file && line.ln === model.marker.line ? ' work' : '';
          const tag = line.tag ? `<span class="tag">${escapeHtml(line.tag)}</span>` : '';
          return `<div class="ln${line.spot !== null ? ' spot' : ''}${work}" data-ln="${line.ln}"${entry}>` +
            `<span class="no">${line.ln}</span><span class="chan"></span><span class="tx">${line.html}${tag}</span></div>`;
        })
        .join('\n');
      const elided = block.skipped > 0
        ? `<div class="elided">${block.skipped} ${block.skipped === 1 ? 'line' : 'lines'} above, not shown</div>`
        : '';
      const range = block.from === block.to ? `line ${block.from}` : `lines ${block.from} to ${block.to}`;
      return `<section class="block" data-file="${escapeHtml(block.file)}">${elided}` +
        `<div class="block-head"><span class="file">${escapeHtml(block.file)}</span><span>${range}</span>` +
        `<button class="jump" data-line="${first ? first.ln : block.from}">Open in editor</button></div>` +
        `<div class="code">${lines}</div></section>`;
    })
    .join('\n');

  const legend = model.arrows
    .map((arrow, index) => `<li><span class="num">${index + 1}</span><span>${escapeHtml(arrow.label ?? '')}</span></li>`)
    .join('');

  const csp = options.nonce
    ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${options.nonce}'; script-src 'nonce-${options.nonce}';">`
    : '';
  const file = model.spots[0]?.file ?? '';
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    csp,
    `<style${nonce}>${theme}\n.focus { --kind: ${kind.color}; }\n${options.css}</style>`,
    '</head>',
    `<body${bodyClass}>`,
    '<div class="focus">',
    '<header class="focus-header">',
    `<span class="kind"><i class="dot"></i>${kind.label}</span>`,
    `<span class="focus-title">${escapeHtml(model.title)}</span>`,
    '<button class="btn popout" title="Open this window on its own, beside your code">Open in a window of its own</button>',
    '</header>',
    '<div class="columns">',
    `<section class="column"><h3>In plain words</h3>${model.plain.map((text) => `<p>${escapeHtml(text)}</p>`).join('')}</section>`,
    `<section class="column"><h3>What to do</h3>${renderMarkdown(model.body)}` +
      `<p class="go"><button class="jump" data-file="${escapeHtml(file)}" data-line="${model.marker.line}">Go to line ${model.marker.line}</button></p></section>`,
    '</div>',
    '<div class="scroll">',
    '<div id="diagram" class="diagram">',
    '<svg id="arrows" class="arrows" aria-hidden="true"></svg>',
    blocks,
    '</div>',
    `<ol class="legend">${legend}</ol>`,
    '</div>',
    '</div>',
    `<script type="application/json" id="brain-data">${jsonForHtml({ arrows: model.arrows, renderId: options.renderId })}</script>`,
    `<script${nonce}>${options.client}</script>`,
    '</body>',
    '</html>',
  ]
    .filter(Boolean)
    .join('\n');
}
