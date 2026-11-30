import { toLines } from '../src/instructor/context';
import type { ChatMessage, ModelSettings } from '../src/instructor/model';
import { askModel } from '../src/instructor/model';

/**
 * The learner's side of the lesson with nobody at the keyboard: a model that plays
 * someone who has never written a line of code, and does exactly what the instructor
 * says and nothing more. It exists so that a whole lesson can be shown without a person,
 * while the instructor still leads: nothing the learner writes is decided in advance.
 *
 * The learner works on several files at once. One answer may hold several changes, in
 * the order the instructor gave them.
 */

/** What the learner did after reading the instructor: created a file, changed one place in it, removed whole lines, or answered. */
export type LearnerMove =
  | { kind: 'file'; file: string; content: string }
  | { kind: 'edit'; file: string; find: string[]; replace: string[] }
  | { kind: 'delete'; file: string; from: number; to: number }
  | { kind: 'say'; text: string };

/** The learner's files, by name, with everything in them. */
export type Files = Map<string, string>;

const LEARNER_RULES = `You have never written a line of code before today. You do not know what a variable, a function, a file or a compiler is. You cannot fix mistakes, improve anything, or fill in what is missing: you would not know how.

You do exactly what your instructor says, exactly as it says it: no more, no less. If it shows you code, type that code letter for letter, with the same spacing and the same line breaks. Never add a line, a semicolon, a comment or anything else that it did not ask for. Never leave out anything it asked for. If you believe something it said is wrong, do it anyway: finding mistakes is the instructor's job, not yours.

If your instructor's step names several changes, make all of them, in the order it gives them.

Each of your files is listed with a number at the start of every line, like   12| , to help you find a line the instructor names by number. Those numbers are not part of the file. Never type them.

When it only asks you a question, or asks you to say something, answer with one line, in the words of someone who knows nothing about programming:

SAY: <what you found or think, in a sentence or two>

To create a file that you do not have yet, give the whole file:

FILE: <the name of the file>
\`\`\`
<the complete content of the file>
\`\`\`

If the file should be empty, give only the line with FILE: and its name, and nothing after it at all.

To change a file you already have, never give the whole file again. Change only the place your instructor asked about. Under FIND, copy the lines that are there now, exactly. Under REPLACE, put the lines that take their place. Everything you are not asked to touch is left alone:

EDIT: <the name of the file>
\`\`\`
FIND:
<one or more lines, exactly as they are in your file now>
REPLACE:
<the lines that take their place: the lines you copied with your change made in them, or new lines around them, or nothing at all to remove them>
\`\`\`

For example, to add a line after one that is already there, that line goes under FIND, and under REPLACE it goes again with the new line after it.

To remove whole lines, the way you would select them and press Delete, say which lines by their numbers:

DELETE: <the name of the file>
LINES: <the first line number> to <the last line number>

If the instructor says to delete everything from some line to the end of the file, the last number is the number of the file's last line.

Never say that you have made a change. A change is shown by making it, in one of these ways and nothing else.`;

interface Row {
  text: string;
  /** The row is inside a pair of three backticks. */
  fenced: boolean;
}

/**
 * The answer, line by line, with code fences taken out: a fence marks the code, and is not
 * a line of it. What is inside a fence is said to be fenced.
 */
function rowsOf(answer: string): Row[] {
  const rows: Row[] = [];
  let fenced = false;
  for (const text of answer.replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*```/.test(text)) {
      fenced = !fenced;
    } else {
      rows.push({ text, fenced });
    }
  }
  return rows;
}

const withoutBlankEnds = (lines: string[]): string[] => {
  let first = lines.length;
  let last = -1;
  lines.forEach((line, index) => {
    if (line.trim() !== '') {
      first = Math.min(first, index);
      last = Math.max(last, index);
    }
  });
  return first <= last ? lines.slice(first, last + 1) : [];
};

/** Whether a line starts with its number and a bar, as the files are listed to the learner. */
const isNumbered = (line: string): boolean => /^\s*\d+\s*\|\s?/.test(line);

/** The lines without the numbers the learner was shown, when it copied them by mistake: more than half of them carry one. */
function unnumbered(lines: string[]): string[] {
  return lines.filter(isNumbered).length > lines.length / 2
    ? lines.map((line) => line.replace(/^\s*\d+\s*\|\s?/, ''))
    : lines;
}

/** Where each form starts in the answer: a line that begins with FILE:, EDIT:, DELETE: or SAY:. */
function startsOf(rows: Row[]): number[] {
  return rows.flatMap((row, index) => (/^(FILE|EDIT|DELETE|SAY):/.test(row.text) ? [index] : []));
}

/**
 * Reads everything the learner's answer asks for, in order. Anything that cannot be made
 * sense of is left out, not guessed.
 */
export function readLearnerMoves(answer: string, previousFile: string): LearnerMove[] {
  const rows = rowsOf(answer.trim());
  const starts = startsOf(rows);
  if (starts.length === 0) {
    // No label at all: a bare block of code, and nothing but that, is taken for the file the learner already has.
    // Anything else with no label, such as the instructor's whole reply handed back, is not an answer.
    const said = rows.filter((row) => row.text.trim() !== '');
    const move = previousFile && said.length > 0 && said.every((row) => row.fenced) ? parseFile(rows, previousFile) : undefined;
    return move ? [move] : [];
  }
  const moves: LearnerMove[] = [];
  for (const [index, start] of starts.entries()) {
    let part = rows.slice(start, starts[index + 1] ?? rows.length);
    const first = part[0]?.text ?? '';
    // A change written with the label for a whole file: the lines to find and the lines that take their place follow all the same.
    if (/^FILE:/.test(first) && /^FIND:?\s*$/m.test(part.slice(1).map((row) => row.text).join('\n'))) {
      part = part.map((row, at) => (at === 0 ? { ...row, text: row.text.replace(/^FILE:/, 'EDIT:') } : row));
    }
    const label = part[0]?.text ?? '';
    const move = /^EDIT:/.test(label)
      ? parseEdit(part, previousFile)
      : /^FILE:/.test(label) ? parseFile(part, previousFile) : /^DELETE:/.test(label) ? parseDelete(part, previousFile) : parseSay(part);
    if (move) {
      moves.push(move);
    }
  }
  return moves;
}

/** Lines to remove by number: "DELETE: file" and "LINES: 19 to 35", or all of it on one line. */
function parseDelete(part: Row[], previousFile: string): LearnerMove | undefined {
  const text = part.map((row) => row.text).join('\n');
  const file = (part[0]?.text ?? '').replace(/^DELETE:/, '').replace(/`/g, '').replace(/\b(lines?)\b.*$/i, '').trim() || previousFile;
  const named = /\b(?:in|of)\s+`?([\w./\\-]+)`?/i.exec(part[0]?.text ?? '');
  const range = /LINES?:?\s*(\d+)\s*(?:to|-|–|through)\s*(\d+)/i.exec(text) ?? /LINES?:?\s*(\d+)\s*$/i.exec(text);
  if (!file || !range) {
    return undefined;
  }
  const from = Number(range[1]);
  const to = Number(range[2] ?? range[1]);
  return from >= 1 && to >= from ? { kind: 'delete', file: named?.[1] ?? file, from, to } : undefined;
}

function parseSay(part: Row[]): LearnerMove | undefined {
  const after = part[0]?.text.replace(/^SAY:/, '').trim() ?? '';
  const text = after || part.slice(1).find((row) => row.text.trim())?.text.trim() || '';
  return text ? { kind: 'say', text } : undefined;
}

function parseFile(part: Row[], previousFile: string): LearnerMove | undefined {
  const text = part.map((row) => row.text).join('\n');
  const named = /^FILE:\s*(.+)$/m.exec(text);
  const file = (named ? named[1] : previousFile).replace(/`/g, '').trim();
  const fenced = /```[^\n]*\n([\s\S]*?)```/.exec(text);
  // A model often wraps its whole answer in the block, label and all. The label is not part of the file, so a
  // copy of it on the first line of the content is taken off.
  const content = (fenced ? fenced[1] : named ? text.slice(text.indexOf(named[0]) + named[0].length) : text)
    .replace(/\r\n/g, '\n').replace(/^\n+/, '').replace(/^FILE:[^\n]*\n?/, '').replace(/\n+$/, '');
  // A file that is to be empty has nothing in it. A model asked for one gives the label alone, or the label and a
  // row of three backticks that opens a block it never closes: both are an empty file, not a file of backticks.
  const empty = content.trim() === '' || /^`{3,}$/.test(content.trim());
  // A file is only a file when it is named, or has something in it: an empty block with no name is nothing.
  if (!file || (empty && named === null)) {
    return undefined;
  }
  const lines = unnumbered(toLines(content));
  return { kind: 'file', file, content: empty ? '' : `${lines.join('\n').replace(/\n+$/, '')}\n` };
}

function parseEdit(part: Row[], previousFile: string): LearnerMove | undefined {
  const file = (part[0]?.text ?? '').replace(/^EDIT:/, '').replace(/`/g, '').trim() || previousFile;
  const findAt = part.findIndex((row) => /^FIND:?\s*$/.test(row.text));
  const replaceAt = part.findIndex((row) => /^REPLACE:?\s*$/.test(row.text));
  if (!file || findAt < 0 || replaceAt <= findAt) {
    return undefined;
  }
  // The lines of a block go on until the block ends: where the next one starts, or, once a fence has closed, where the model's talk begins.
  const block = (from: number, to = part.length): string[] => {
    const lines: string[] = [];
    let seenFence = false;
    for (const row of part.slice(from, to)) {
      if (!row.fenced && seenFence) {
        break;
      }
      seenFence ||= row.fenced;
      lines.push(row.text);
    }
    return withoutBlankEnds(lines);
  };
  const found = unnumbered(block(findAt + 1, replaceAt));
  const taking = unnumbered(block(replaceAt + 1));
  // To remove lines, they go under FIND and nothing under REPLACE. A model that puts them the other way round means the same.
  const [find, replace] = found.length === 0 && taking.length > 0 ? [taking, []] : [found, taking];
  return find.length ? { kind: 'edit', file, find, replace } : undefined;
}

/** The lines of a file as the learner has it. */
const linesOf = (content: string | undefined): string[] => toLines((content ?? '').replace(/\n$/, ''));
const indentOf = (line: string): string => /^\s*/.exec(line)?.[0] ?? '';

/**
 * Where the lines to find are in the file: the first place where they come one after
 * another. What the lines say is compared, not how far each is indented, since a line is
 * easily copied without its indentation.
 */
function placeOf(find: string[], content: string | undefined): { at: number; indent: string } | undefined {
  const lines = linesOf(content);
  const want = find.map((line) => line.trim());
  const at = lines.findIndex((_, index) => want.every((text, offset) => (lines[index + offset] ?? '').trim() === text));
  return at < 0 ? undefined : { at, indent: indentOf(lines[at]) };
}

/**
 * The file as it stands after the learner's change, or nothing if the change cannot be
 * made. When the copied lines have less indentation than the lines they are copies of,
 * the block was written without its full indentation, so all of it is moved in by what is
 * missing. A line that is in both blocks shows how far the block is indented; when there
 * is none, the first line to find does.
 */
export function contentAfter(move: Extract<LearnerMove, { kind: 'edit' }>, content: string | undefined): string | undefined {
  const place = placeOf(move.find, content);
  if (!place) {
    return undefined;
  }
  const copied = move.replace.findIndex((line) => move.find.some((found) => found.trim() === line.trim()));
  const reference = copied < 0 ? move.find[0] : move.replace[copied];
  const shift = place.indent.length - indentOf(reference).length;
  const replace = shift <= 0
    ? move.replace
    : move.replace.map((line) => (line.trim() ? ' '.repeat(shift) + line : line));
  const lines = linesOf(content);
  return [...lines.slice(0, place.at), ...replace, ...lines.slice(place.at + move.find.length)].join('\n') + '\n';
}

/**
 * Why the learner's change cannot be made as it stands, if it cannot. A learner who is
 * following a step does not end up with a file a fraction of its size, does not point at
 * lines that are not there, and does not change a file it does not have. All happen when
 * the model playing the learner slips, and the first would lose the work of the whole
 * project.
 */
export function problemWith(move: LearnerMove, files: Files): string | undefined {
  if (move.kind === 'say') {
    // Said to be done, or said to be about to be done: either way it has not been done.
    const claim = /^i (have |already )?(added|changed|moved|removed|deleted|updated|replaced|put|inserted|created|made|fixed|set|edited|need to|will|am going to|'m going to|plan to|should)\b/i;
    return claim.test(move.text)
      ? 'You wrote about the change instead of making it. Make it: with EDIT:, FIND: and REPLACE: for a file you already have, or with FILE: for a new one.'
      : undefined;
  }
  const current = files.get(move.file);
  if (move.kind === 'file') {
    if (/^\s*FILE:/m.test(move.content)) {
      return 'You wrote "FILE:" inside the file. That is only the label of your answer, not a line of code: the file must start with the code itself.';
    }
    const before = linesOf(current).length;
    const after = linesOf(move.content).length;
    // The instructor's words handed back as the file: a beginner may paste the chat into the file by mistake,
    // and that must never take the place of the code.
    const prose = toLines(move.content).filter((line) => /^(#{1,6}\s+\S|\*\*|\d+\.\s+[A-Z]|-\s`\w)/.test(line)).length;
    if (prose >= 3) {
      return 'That is your instructor\'s text, not code. Never put the instructor\'s words into a file: type only the code it shows you, in one of the four forms.';
    }
    if (current !== undefined && current.trim() !== '' && move.content.trim() === '') {
      return `That would empty ${move.file}, which has your work in it. To change a file you already have, use EDIT: with FIND: and REPLACE:, and leave everything else as it is.`;
    }
    if (current !== undefined && before >= 5 && after * 2 < before) {
      return `You gave only a small part of ${move.file}, and the rest of your work would be lost. To change a file you already have, use EDIT: with FIND: and REPLACE:, and leave everything else as it is.`;
    }
    return undefined;
  }
  if (current === undefined) {
    return `You have no file named ${move.file} yet. To create a file, use FILE: with the whole content of it.`;
  }
  if (move.kind === 'delete') {
    const lines = linesOf(current);
    if (move.from > lines.length) {
      return `${move.file} has only ${lines.length} lines, so there is no line ${move.from} to delete.`;
    }
    const last = contentLastLine(current);
    if (move.from === 1 && Math.min(move.to, last) === last) {
      return `That would delete all of ${move.file}, which has your work in it. Delete only the lines your instructor named.`;
    }
    return undefined;
  }
  if (!placeOf(move.find, current)) {
    return 'The lines under FIND: are not in your file as it is now. Copy them exactly from your file.';
  }
  const after = contentAfter(move, current);
  if (after === undefined || after === current) {
    return 'That would change nothing. Under REPLACE:, make the change your instructor asked for.';
  }
  return undefined;
}

/** The number of the last line of a file that holds anything: the empty line after its last line break is not one to delete. */
function contentLastLine(content: string): number {
  const lines = toLines(content);
  return lines.length > 1 && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
}

/** One run of lines taken out of a text and lines put in their place, at the line (from 0) where it starts in the text as it was. */
export interface LineChange {
  at: number;
  remove: number;
  insert: string[];
}

/**
 * The runs of lines that turn one text into another, found by the lines the two have in
 * common: what a person would call "these lines are new" and "these are gone". They come
 * in order from the top of the text.
 */
export function lineChanges(before: string, after: string): LineChange[] {
  const a = toLines(before);
  const b = toLines(after);
  // How many lines the two texts share from each pair of places on.
  const shared: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      shared[i][j] = a[i] === b[j] ? (shared[i + 1][j + 1] as number) + 1 : Math.max(shared[i + 1][j] as number, shared[i][j + 1] as number);
    }
  }
  const runs: LineChange[] = [];
  let run: LineChange | undefined;
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const same = i < a.length && j < b.length && a[i] === b[j];
    if (same) {
      if (run) {
        runs.push(run);
        run = undefined;
      }
      i += 1;
      j += 1;
      continue;
    }
    run ??= { at: i, remove: 0, insert: [] };
    if (i < a.length && (j >= b.length || (shared[i + 1][j] as number) >= (shared[i][j + 1] as number))) {
      run.remove += 1;
      i += 1;
    } else {
      run.insert.push(b[j] as string);
      j += 1;
    }
  }
  if (run) {
    runs.push(run);
  }
  return runs;
}

/** The files as they stand after one change, which is known to be possible. */
export function withMove(move: LearnerMove, files: Files): Files {
  if (move.kind === 'say') {
    return files;
  }
  const next = new Map(files);
  if (move.kind === 'file') {
    next.set(move.file, move.content);
  } else if (move.kind === 'delete') {
    const lines = toLines(files.get(move.file) ?? '');
    const last = contentLastLine(files.get(move.file) ?? '');
    // The lines are taken out by number, and however far past the end of the file the range goes, the last line break stays.
    next.set(move.file, [...lines.slice(0, move.from - 1), ...lines.slice(Math.min(move.to, last))].join('\n'));
  } else {
    const after = contentAfter(move, files.get(move.file));
    if (after !== undefined) {
      next.set(move.file, after);
    }
  }
  return next;
}

/** A block of code in what the instructor wrote, and the nearest line before it that says anything. */
interface Shown {
  before: string;
  lines: string[];
}

/** The blocks of code in a text, and the text without them: three backticks open and close each block. */
function shownBlocks(text: string): { blocks: Shown[]; prose: string } {
  const blocks: Shown[] = [];
  const prose: string[] = [];
  let open: Shown | undefined;
  let before = '';
  for (const line of toLines(text)) {
    if (/^\s*```/.test(line)) {
      if (open) {
        blocks.push(open);
        open = undefined;
      } else {
        open = { before, lines: [] };
      }
    } else if (open) {
      open.lines.push(line);
    } else {
      prose.push(line);
      if (line.trim()) {
        before = line;
      }
    }
  }
  return { blocks, prose: prose.join('\n') };
}

/** The lines of code an instructor showed, without the fence lines and the lines that only stand for something. */
const realLines = (block: Shown): string[] => block.lines.map((line) => line.trim()).filter((line) => line && !/^[\s{}();,]*([.]{3}|…)/.test(line));

/** A line that ends by telling the learner to type or add the block that follows. */
const TO_TYPE = /^(?!\s*[-#])((?!\b(not|never|instead of)\b).)*\b(type|add)\b[^\n]{0,60}$/i;

/** What an instructor says when the whole of a file is wanted. */
const WHOLE_FILE = /\b(whole|entire|complete) file\b|\bnew file\b|\bcreate (a |an |the )?file\b|\bfrom scratch\b|\bstart (over|again)\b|\breplace (everything|the file|all the code)\b/i;

/** A line of code with everything that could be changed taken out of it: only its shape is left. */
function shape(line: string): string {
  return line.replace(/"[^"]*"|'[^']*'/g, '"?"').replace(/[A-Za-z_]\w*|\d+(\.\d+)?/g, '_').replace(/\s+/g, '');
}

/** The names and numbers in a piece of text. */
const names = (text: string): Set<string> => new Set(text.match(/[A-Za-z_]\w*|\d+(\.\d+)?/g) ?? []);

/** The lines of code the learner put in with an answer: the whole of a new file, or the lines under REPLACE:. */
const typedLines = (moves: LearnerMove[]): string[] =>
  moves.flatMap((move) => (move.kind === 'file' ? toLines(move.content) : move.kind === 'edit' ? move.replace : [])).map((line) => line.trim());

/**
 * The code the instructor told the learner to type that is nowhere after an answer: not
 * in what was typed, and not already standing in a file. A beginner often does the first
 * part of a step and stops to look; the instructor then says what is left, so this is
 * only noted, never refused.
 */
export function leftOut(moves: LearnerMove[], instructorText: string, files: Files): string[] {
  const { blocks, prose } = shownBlocks(instructorText);
  const typed = typedLines(moves);
  // A line shown and a line typed that differ only in names the instructor named in its own words: typed as told.
  const asTold = (shownLine: string, typedLine: string): boolean => shape(shownLine) === shape(typedLine)
    && [...names(typedLine)].every((name) => names(shownLine).has(name) || names(prose).has(name));
  const standing = [...files.values()].flatMap((content) => toLines(content).map((line) => line.trim()));
  return blocks.filter((block) => TO_TYPE.test(block.before)).flatMap(realLines)
    .filter((line) => !typed.includes(line) && !standing.includes(line) && !typed.some((typedLine) => asTold(line, typedLine)));
}

/**
 * Why an answer is not taken at all: it gives a file with work in it whole again, it
 * changes code the instructor showed in a way nothing asked for, or it only talks when
 * there is code to type. A model playing a beginner does each of these now and then, and
 * each makes the lesson something other than what it is meant to show.
 */
export function unfaithful(moves: LearnerMove[], instructorText: string, files: Files): string | undefined {
  // A file with work in it is never given whole again unless the instructor asked for the whole of that very
  // file: a model playing a beginner writes it from memory, and a line or two is always lost that way.
  const whole = moves.find((move) => move.kind === 'file' && (files.get(move.file) ?? '').trim() !== ''
    && !(WHOLE_FILE.test(instructorText) && instructorText.includes(move.file)));
  if (whole && whole.kind === 'file') {
    return `${whole.file} already exists, with your work in it. Never give the whole of a file you already have: change only the place your instructor asked about, with EDIT: or DELETE:, and leave everything else as it is.`;
  }
  const { blocks } = shownBlocks(instructorText);
  const shown = blocks.flatMap(realLines);
  const said = names(instructorText);
  for (const line of typedLines(moves)) {
    // The learner's line is a changed copy of one shown when they have the same shape and the learner's holds a name the instructor never used.
    const like = shown.find((other) => shape(other).length >= 6 && shape(other) === shape(line)
      && [...names(line)].some((name) => !names(other).has(name) && !said.has(name)));
    if (line && like && !shown.includes(line)) {
      return ['You changed code your instructor gave you, in a way it did not ask for. It showed:', like, 'You typed:', line, 'Type it exactly as it was shown, changing nothing but what it named.'].join('\n');
    }
  }
  if (moves.every((move) => move.kind === 'say') && leftOut(moves, instructorText, files).length > 0) {
    return 'Your instructor gave you code to type. Type it, in one of the forms, instead of saying something.';
  }
  return undefined;
}

/**
 * The learner's changes checked one after another, each against the files as the ones
 * before it left them: a part of a step that deletes lines by number moves the lines a
 * later part names. What can be made is returned with what cannot, and why.
 */
export function inTurn(moves: LearnerMove[], files: Files): { made: LearnerMove[]; problems: [LearnerMove, string][] } {
  let trial = files;
  const made: LearnerMove[] = [];
  const problems: [LearnerMove, string][] = [];
  for (const move of moves) {
    if (move.kind === 'say') {
      made.push(move);
      continue;
    }
    const problem = problemWith(move, trial);
    if (problem) {
      problems.push([move, problem]);
      continue;
    }
    trial = withMove(move, trial);
    made.push(move);
  }
  return { made, problems };
}

/** The one line the learner is allowed about running, when nothing was asked about it. */
const ABOUT_RUNNING = /I cannot see the screen myself/i;
/** What an instructor says when it does want that line. */
const ASKED_TO_LOOK = /\b(run it|run the (program|file)|tell me what you see|what do you see|do you see|what happens|what it shows|try it|run it yourself)\b/i;

/**
 * Why an answer is not an answer to what the instructor said: a confused model may fall
 * back on a line it was given for another occasion, or describe its situation instead of
 * doing a step. Taken at face value, either has the step repeated for as long as the
 * lesson runs.
 */
export function offKeyAnswer(moves: LearnerMove[], instructorText: string): string | undefined {
  if (moves.length === 0 || moves.some((move) => move.kind !== 'say')) {
    return undefined;
  }
  const text = moves.map((move) => (move.kind === 'say' ? move.text : '')).join(' ');
  if (ABOUT_RUNNING.test(text)) {
    return ASKED_TO_LOOK.test(instructorText)
      ? undefined
      : 'Your instructor did not ask you to run anything or to say what you see. Do the step it described, in one of the four forms.';
  }
  if (/what to do|^\s*\d+[.)]\s/m.test(instructorText) && !/\?\s*$/m.test(instructorText) && /^(i (have|'ve|do not|don't|need|would|will|cannot|can't|am not|'m not|did not|didn't|have not)|there (is|was) no|my file|the file (does not|doesn't|is not))/i.test(text.trim())) {
    return ['Your instructor gave you a step to do, not a question to answer. Do it.', formFor(instructorText),
      'You never run the program or press anything: your instructor looks at your work after you answer. Do not describe what you have or cannot do.'].join(' ');
  }
  return undefined;
}

/** How an answer should be written, going by what the instructor's step asks for. */
export function formFor(instructorText: string): string {
  if (/\bdelete\b[^.\n]*\blines?\s+\d+/i.test(instructorText)) {
    return 'It asks for lines to be deleted, so answer with:\nDELETE: <the name of the file>\nLINES: <the first line number> to <the last line number>';
  }
  if (WHOLE_FILE.test(instructorText)) {
    return 'It asks for a new file, so answer with FILE:, the name of the file, and the whole of it in a block.';
  }
  return 'It asks for a change to a file you have, so answer with EDIT:, the name of the file, the lines it names under FIND: exactly as they are in your file, and the same lines with the change made under REPLACE:.';
}

/**
 * Whether all the instructor's step asks of the learner is a press of Check my work, as
 * when the program could not be started and there is nothing to change. The learner then
 * presses it, and does nothing to the files.
 */
export function onlyAPress(instructorText: string): boolean {
  const todo = instructorText.split(/\*\*What to do\*\*/i)[1]?.split(/\*\*Why\*\*/i)[0] ?? '';
  const items = todo.split(/\r?\n/).map((line) => line.trim()).filter((line) => /^\d+[.)]/.test(line));
  return items.length > 0 && items.every((item) => /\bpress\b.*\bcheck my work\b/i.test(item));
}

/**
 * Shows the learner the instructor's latest words and the files as they stand, and
 * returns what the learner does. The learner is not let to think in private: it should
 * simply follow instructions, and quickly. `note` tells it why its last answer was not
 * used.
 */
export async function learnerMoves(
  settings: ModelSettings,
  instructorText: string,
  files: Files,
  signal: AbortSignal,
  note?: string,
  onAnswer?: (answer: string) => void,
): Promise<LearnerMove[]> {
  const lines = ['This is what your instructor just wrote to you:', '', instructorText.trim(), ''];
  if (files.size === 0) {
    lines.push('You have no files yet.');
  } else {
    lines.push('Your files, as they are now (the number and the bar at the start of each line are not part of the file):', '');
    for (const [name, content] of files) {
      lines.push(`FILE: ${name}`, '```');
      if (content.trim()) {
        toLines(content.replace(/\n$/, '')).forEach((line, index) => lines.push(`${String(index + 1).padStart(4)}|${line}`));
      }
      lines.push('```', '');
    }
  }
  if (note) {
    lines.push('Your last answer could not be used.', note, 'Answer your instructor again.');
  }
  const messages: ChatMessage[] = [
    { role: 'system', content: LEARNER_RULES },
    { role: 'user', content: lines.join('\n') },
  ];
  const answer = await askModel({ ...settings, thinking: false }, messages, () => {}, signal);
  onAnswer?.(answer);
  return readLearnerMoves(answer, files.keys().next().value ?? '');
}
