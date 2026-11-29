import type { Plan } from '../contract/plan';
import { readPlan } from '../contract/plan';
import { whereOf } from '../contract/resolve';
import type { ArrowRef, HintKind, HintSpec, SpotRef } from '../contract/types';

const KINDS: readonly HintKind[] = ['task', 'explain', 'bug', 'better-way', 'security', 'design'];

/** How a program is built and started, as the instructor describes it in its reply. */
export interface RunSpec {
  /** Shell commands run one after another in the project's folder, each only if the one before it worked. */
  commands: string[];
  /** Whether the program draws in the terminal, or opens a window of its own. */
  shows: 'terminal' | 'window';
  /** How long a program that keeps running, such as a game, is left before it is looked at and stopped. */
  seconds: number;
}

export interface Reply {
  /** The explanation, without the block that carries the hints. */
  text: string;
  hints: HintSpec[];
  /** How to build and run the work, when the reply says. */
  run?: RunSpec;
  /** The steps of the project and how far the learner has got, when the reply says. */
  plan?: Plan;
  /** Parts of the reply that did not make sense, for the log. */
  warnings: string[];
  /** Whether the reply ended with the block at all, read or not. Without it there is nothing to mark. */
  hadBlock: boolean;
}

/** The most commands a run may have, and the longest each may be. */
const MAX_COMMANDS = 4;
const MAX_COMMAND_CHARS = 400;
/** How long a program may be left running before it is stopped, at most and by default. */
const MAX_SECONDS = 20;
const DEFAULT_SECONDS = 3;

/**
 * Why Brain will not run a command, when it will not. Commands come from a model, and run
 * on the learner's computer when the learner asks for a look at their work: this is a net
 * under the instructor's own rule to only build and run the project, not a wall. It catches
 * what would plainly delete files or change how the computer works.
 */
export function commandProblem(command: string): string | undefined {
  const text = command.trim();
  if (!text) {
    return 'it is empty';
  }
  if (text.length > MAX_COMMAND_CHARS) {
    return 'it is too long to read';
  }
  if (/[\r\n]/.test(text)) {
    return 'it holds more than one command';
  }
  const harmful: [RegExp, string][] = [
    [/\b(del|erase|rd|rmdir|rm|remove-item|delete-item)\b/i, 'it can delete files'],
    [/\b(format|diskpart|bcdedit|regsvr32|vssadmin|schtasks|mkfs|takeown|cipher\s+\/w)\b/i, 'it can change how this computer starts or runs'],
    [/\b(reg(\.exe)?\s+(add|delete|import)|net\s+user|netsh|set-executionpolicy|attrib\b[^\n]*\+\/s|taskkill|shutdown)\b/i, 'it can change how this computer works'],
    [/\bdd\s+if=|>\s*\/dev\/[sh]d|>\s*\\\\\.\\physicaldrive/i, 'it can wipe a disk'],
    [/\b(sudo|runas|psexec)\b/i, 'it asks for powers the learner did not give'],
    [/\b(curl|wget|iwr|invoke-webrequest)\b[^\n]*\|\s*\w*(ba)?sh\b/i, 'it runs whatever it downloads'],
    [/\b(pip3?|python[^\n]*-m\s+pip|npm|pnpm|yarn|bun|cargo|apt(-get)?|dnf|yum|pacman|zypper|brew|choco|scoop|winget|gem|nuget)\s+(install|add|i)\b|\bgo\s+(get|install)\b|\bdotnet\s+(tool\s+install|add\s+package)\b/i, 'it installs software'],
    [/\b(powershell|pwsh|cmd)\b[^\n]*-(enc|encodedcommand)\b/i, 'it hides what it does'],
    [/\b(cd|chdir|pushd|set-location)\s+("?\.\.|\/|[a-z]:|~)/i, 'it leaves the project folder'],
    [/>{1,2}\s*("?[a-z]:|~|\.\.[\\/])/i, 'it writes to a file outside the project folder'],
  ];
  return harmful.find(([pattern]) => pattern.test(text))?.[1];
}

/** Reads the run description out of the block, leaving out anything that cannot be run. */
function toRun(value: unknown, warnings: string[]): RunSpec | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const commands = Array.isArray(record.commands) ? record.commands.filter((item): item is string => typeof item === 'string') : [];
  if (commands.length === 0 || commands.length > MAX_COMMANDS) {
    warnings.push(`The run needs between 1 and ${MAX_COMMANDS} commands, and has ${commands.length}.`);
    return undefined;
  }
  for (const command of commands) {
    const problem = commandProblem(command);
    if (problem) {
      warnings.push(`Brain will not run "${command.slice(0, 80)}": ${problem}.`);
      return undefined;
    }
  }
  const asked = typeof record.seconds === 'number' ? record.seconds : DEFAULT_SECONDS;
  return {
    commands: commands.map((command) => command.trim()),
    shows: record.shows === 'window' ? 'window' : 'terminal',
    seconds: Math.min(MAX_SECONDS, Math.max(1, asked)),
  };
}

/**
 * Where the block that carries the hints starts, and a whole block in a finished reply. The
 * closing fence is the one at the start of a line: the JSON inside can hold three backticks
 * itself, when the hint is about a line of a Markdown file, and that is not the end.
 */
const BLOCK_START = /```brain[^\S\n]*\r?\n/i;
const BLOCK = /```brain[^\S\n]*\r?\n([\s\S]*?)\r?\n```/gi;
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
  return (replySoFar.split(BLOCK_START)[0] ?? '').replace(/\r?\n?```[a-z]*$/i, '').trimEnd();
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
    return { text: raw.trim(), hints: [], warnings, hadBlock: false };
  }

  const last = blocks[blocks.length - 1];
  const text = `${raw.slice(0, last.start)}${raw.slice(last.end)}`.replace(/\n{3,}/g, '\n\n').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(last.json);
  } catch {
    warnings.push(`The hints block could not be read as JSON: ${last.json.slice(0, 200)}`);
    return { text, hints: [], warnings, hadBlock: true };
  }
  const list = (parsed as { hints?: unknown }).hints;
  if (!Array.isArray(list)) {
    warnings.push('The hints block has no list of hints.');
    return { text, hints: [], warnings, hadBlock: true };
  }
  const hints: HintSpec[] = [];
  for (const item of list) {
    const hint = toHint(item, `hint-${firstHintId + hints.length}`, warnings);
    if (hint) {
      hints.push(hint);
    }
  }
  // The run belongs at the top of the block, beside the hints. A model sometimes puts it inside one of the hints, and it means the same.
  const run = (parsed as { run?: unknown }).run
    ?? list.map((item) => (typeof item === 'object' && item !== null ? (item as { run?: unknown }).run : undefined)).find((value) => value !== undefined);
  return { text, hints, run: toRun(run, warnings), plan: readPlan((parsed as { plan?: unknown }).plan), warnings, hadBlock: true };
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
  const say = words(record.say);
  if (token) {
    spot.token = token;
  }
  if (tag) {
    spot.tag = tag;
  }
  if (say) {
    spot.say = say;
  }
  // How the change sits against the line: on it, a new line above it, under it, or a new file.
  const where = whereOf(record.where);
  if (where) {
    spot.where = where;
  }
  // The line the instructor says it means, which settles it when the same words are on more than one line.
  if (typeof record.line === 'number' && Number.isInteger(record.line) && record.line > 0) {
    spot.line = record.line;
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
