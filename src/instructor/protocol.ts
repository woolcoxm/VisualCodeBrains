import type { ArrowRef, HintKind, HintSpec, SpotRef } from '../contract/types';

const KINDS: readonly HintKind[] = ['task', 'explain', 'bug', 'better-way', 'security', 'design'];

export interface Reply {
  /** The explanation, without the block that carries the hints. */
  text: string;
  hints: HintSpec[];
  /** Parts of the reply that did not make sense, for the log. */
  warnings: string[];
}

/** Where the block that carries the hints starts. */
const BLOCK_START = /```brain[^\S\n]*\r?\n/i;
/** A hints block in a finished reply. */
const BLOCK = /```brain[^\S\n]*\r?\n([\s\S]*?)```/gi;
/** JSON hints with no block around them. */
const LOOSE = /\{\s*"hints"\s*:/;

interface Block {
  /** Where the block starts in the reply. */
  start: number;
  /** Where it ends. */
  end: number;
  /** What it holds, to be read as JSON. */
  json: string;
}

/**
 * What may be shown of a reply that is still arriving: the explanation, and none of the
 * block that carries the hints.
 */
export function visibleText(replySoFar: string): string {
  return (replySoFar.split(BLOCK_START)[0] ?? '').replace(/\n?```[a-z]*$/i, '').trimEnd();
}

/** Takes a finished reply apart into the explanation and the hints it carries. */
export function parseReply(raw: string, firstHintId = 1): Reply {
  const warnings: string[] = [];
  const blocks: Block[] = [];
  for (let match = BLOCK.exec(raw); match; match = BLOCK.exec(raw)) {
    blocks.push({ start: match.index, end: match.index + match[0].length, json: match[1] });
  }
  if (blocks.length === 0) {
    const start = BLOCK_START.exec(raw)?.index ?? LOOSE.exec(raw)?.index;
    if (start !== undefined) {
      const object = balancedObject(raw, start);
      blocks.push(object
        ? { start, end: object.end, json: object.json }
        : { start, end: raw.length, json: raw.slice(start) }); // cut off before its end
    }
  }
  if (blocks.length === 0) {
    return { text: raw.trim(), hints: [], warnings };
  }

  const last = blocks[blocks.length - 1];
  const text = `${raw.slice(0, last.start)}${raw.slice(last.end)}`.replace(/\n{3,}/g, '\n\n').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(last.json);
  } catch {
    warnings.push(`The hints block could not be read as JSON: ${last.json.slice(0, 200)}`);
    return { text, hints: [], warnings };
  }
  const list = (parsed as { hints?: unknown }).hints;
  if (!Array.isArray(list)) {
    warnings.push('The hints block has no list of hints.');
    return { text, hints: [], warnings };
  }
  const hints: HintSpec[] = [];
  for (const item of list) {
    const hint = toHint(item, `hint-${firstHintId + hints.length}`, warnings);
    if (hint) {
      hints.push(hint);
    }
  }
  return { text, hints, warnings };
}

function toHint(item: unknown, id: string, warnings: string[]): HintSpec | undefined {
  if (typeof item !== 'object' || item === null) {
    warnings.push('A hint is not an object.');
    return undefined;
  }
  const record = item as Record<string, unknown>;
  const title = words(record.title) ?? 'Hint';
  const spots = Array.isArray(record.spots)
    ? record.spots.map(toSpot).filter((spot): spot is SpotRef => spot !== undefined)
    : [];
  if (spots.length === 0) {
    warnings.push(`Hint "${title}" names no place in the code, so it cannot be pinned.`);
    return undefined;
  }
  const kind = KINDS.includes(record.kind as HintKind) ? (record.kind as HintKind) : 'explain';
  const arrows = Array.isArray(record.arrows)
    ? record.arrows.map(toArrow).filter((arrow): arrow is ArrowRef => arrow !== undefined)
      .filter((arrow) => arrow.from < spots.length && arrow.to < spots.length && arrow.from !== arrow.to)
    : [];
  return { id, kind, title, body: words(record.body) ?? '', spots, arrows };
}

function toSpot(item: unknown): SpotRef | undefined {
  if (typeof item !== 'object' || item === null) {
    return undefined;
  }
  const record = item as Record<string, unknown>;
  const file = words(record.file);
  if (file === undefined) {
    return undefined;
  }
  const spot: SpotRef = { file, text: words(record.text) ?? '' };
  const token = words(record.token);
  const tag = words(record.tag);
  if (token) {
    spot.token = token;
  }
  if (tag) {
    spot.tag = tag;
  }
  return spot;
}

function toArrow(item: unknown): ArrowRef | undefined {
  if (typeof item !== 'object' || item === null) {
    return undefined;
  }
  const record = item as Record<string, unknown>;
  if (typeof record.from !== 'number' || typeof record.to !== 'number') {
    return undefined;
  }
  const arrow: ArrowRef = { from: record.from, to: record.to };
  if (typeof record.label === 'string') {
    arrow.label = record.label;
  }
  return arrow;
}

/** The object that starts at `from`, however deeply its own braces are nested. */
function balancedObject(text: string, from: number): { json: string; end: number } | undefined {
  let depth = 0;
  let inString = false;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') {
        i++;
      } else if (ch === '"') {
        inString = false;
      }
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return { json: text.slice(from, i + 1), end: i + 1 };
      }
    }
  }
  return undefined;
}

/** A string with something in it, or nothing. */
function words(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}
