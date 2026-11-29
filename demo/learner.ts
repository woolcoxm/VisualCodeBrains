import type { ChatMessage, ModelSettings } from '../src/instructor/model';
import { askModel } from '../src/instructor/model';

/**
 * The learner's side of the lesson with nobody at the keyboard: a model that is told to do
 * exactly what the instructor says, and nothing more. It exists so that a whole lesson can
 * be shown without a person, while the instructor still leads: nothing the learner writes
 * is decided in advance.
 */

/** What the learner did after reading the instructor: created a file, changed one place in it, or answered. */
export type LearnerMove =
  | { kind: 'file'; file: string; content: string }
  | { kind: 'edit'; file: string; find: string[]; replace: string[] }
  | { kind: 'say'; text: string };

const LEARNER_RULES = `You are learning to code for the first time, with an instructor who guides you one small step at a time. You know only what your instructor has explained so far.

Your instructor has just written to you. Follow it to the letter, and do nothing it did not ask for: no extra tags, no extra lines, no improvements, nothing to make it nicer. If it showed you the shape of something, use exactly that shape. If you are unsure, do the part you understood and nothing else.

Your file is code, not a listing of one: when you give lines of it, give them exactly as they belong in the file. Never write line numbers in front of them, even when your instructor talks about lines by number.

You cannot run anything, and you cannot see a screen. Never say what a program printed or showed as if you had seen it. Only when your instructor asks you to run the program, or to say what it shows, answer with exactly this line and nothing else:

SAY: I ran it with Check my work. I cannot see the screen myself.

Never give that line at any other time. If you are told that your last answer could not be used, do not explain and do not apologise: answer again, in one of the three forms.

Lay the code out the way code is properly written, even when an example you were shown is short:
- One statement or one element per line.
- In a web page, an element that opens and closes around other content gets its opening tag and its closing tag on their own lines, with what is inside between them, indented two spaces further than those tags.
- A blank line between parts that do different things.
- Spaces around operators such as = and +, and after commas.
- Follow the instructor's example for what to write and in what order, never for squeezing things onto one line.

Never say that you have made a change. A change is shown by making it, in one of these two ways and nothing else.

To create a file that you do not have yet, give the whole file:

FILE: <the name of the file>
\`\`\`
<the complete content of the file>
\`\`\`

If the file should be empty, give only the line with FILE: and its name, and nothing after it at all. Never give the three backticks as what is in the file.

To change a file you already have, never give the whole file again. Change only the place your instructor asked about. Under FIND, copy the lines that are there now, exactly. Under REPLACE, put the lines that take their place. Everything you are not asked to touch is left alone:

EDIT: <the name of the file>
\`\`\`
FIND:
<one or more lines, exactly as they are in your file now>
REPLACE:
<the lines that take their place: the lines you copied with your change made in them, or new lines around them, or nothing at all to remove them>
\`\`\`

For example, to add a line after one that is already there, that line goes under FIND, and under REPLACE it goes again with the new line after it.

When it only asks you a question, or asks you to say what you see or what happens, answer with one line:

SAY: <what you found or think, in a sentence or two>`;

const withoutBlankEnds = (lines: string[]): string[] => {
  let first = lines.length;
  let last = -1;
  lines.forEach((line, index) => {
    if (line.trim() !== '') {
      first = Math.min(first, index);
      last = index;
    }
  });
  return first <= last ? lines.slice(first, last + 1) : [];
};

/**
 * The answer, line by line, with code fences taken out: a fence marks the code, and is not
 * a line of it. What is inside a fence is said to be fenced.
 */
function rowsOf(answer: string): { text: string; fenced: boolean }[] {
  const rows: { text: string; fenced: boolean }[] = [];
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

/** Reads the learner's answer. Anything it cannot make sense of is nothing, not a guess. */
export function readLearnerMove(answer: string, previousFile: string): LearnerMove | undefined {
  const clean = answer.trim();
  const rows = rowsOf(clean);
  const edit = rows.findIndex((row) => /^EDIT:/.test(row.text));
  if (edit >= 0) {
    const file = rows[edit].text.replace(/^EDIT:/, '').replace(/`/g, '').trim() || previousFile;
    const findAt = rows.findIndex((row) => /^FIND:?\s*$/.test(row.text));
    const replaceAt = rows.findIndex((row) => /^REPLACE:?\s*$/.test(row.text));
    if (!file || findAt < 0 || replaceAt <= findAt) {
      return undefined;
    }
    // The lines of a block go on until the block ends: where the next one starts, or where
    // another form starts, or, once a fence has closed, where the model's talk begins.
    const block = (from: number, to = rows.length): string[] => {
      const lines: string[] = [];
      let seenFence = false;
      for (const row of rows.slice(from, to)) {
        if (/^(SAY|FILE|EDIT):/.test(row.text) || (!row.fenced && seenFence)) {
          break;
        }
        seenFence ||= row.fenced;
        lines.push(row.text);
      }
      return withoutBlankEnds(lines);
    };
    const find = block(findAt + 1, replaceAt);
    const replace = block(replaceAt + 1);
    return find.length ? { kind: 'edit', file, find, replace } : undefined;
  }

  const say = /^SAY:\s*(.+)$/m.exec(clean);
  if (say && !/^FILE:/m.test(clean)) {
    return { kind: 'say', text: say[1].trim() };
  }
  const named = /^FILE:\s*(.+)$/m.exec(clean);
  const file = (named ? named[1] : previousFile).replace(/`/g, '').trim();
  const fenced = /```[^\n]*\r?\n([\s\S]*?)```/.exec(clean);
  // A model often wraps its whole answer in the block, label and all. The label is not part of the file, so a
  // copy of it on the first line of the content is taken off.
  const content = (fenced ? fenced[1] : named ? clean.slice(clean.indexOf(named[0]) + named[0].length) : clean)
    .replace(/\r\n/g, '\n').replace(/^\n+/, '').replace(/^FILE:[^\n]*\n?/, '').replace(/\n+$/, '');
  // A file that is to be empty has nothing in it. A model asked for one gives the label alone, or the label and a
  // row of three backticks that opens a block it never closes: both are an empty file, not a file of backticks.
  const empty = content.trim() === '' || /^`{3,}$/.test(content.trim());
  // A first file that is to be empty is a file all the same. A block with nothing in it is never a file the
  // learner already has: taking it for one would empty that file.
  if (!file || (empty && previousFile)) {
    return undefined;
  }
  return { kind: 'file', file, content: empty ? '' : `${content}\n` };
}

/** The file the learner has, as lines. */
const linesOf = (content: string | undefined): string[] => (content ?? '').replace(/\n$/, '').split('\n');
const indentOf = (line: string): string => /^\s*/.exec(line)?.[0] ?? '';
/** Whether a line starts with a line number and a colon, as a listing of code does. */
const isNumbered = (line: string): boolean => /^\s*\d+[:|.]\s*\S/.test(line);
/** Whether a model has turned the code into a listing of itself: a line number in front of most of its lines. */
function numbered(code: string | undefined): boolean {
  const lines = (code ?? '').split('\n').filter((line) => line.trim() !== '');
  return lines.length >= 3 && lines.filter(isNumbered).length * 2 > lines.length;
}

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
 * Why the learner's answer cannot be used as it stands, if it cannot. A learner who is
 * following a step does not end up with a file a fraction of its size, does not say a
 * change is made instead of making it, and does not point at lines that are not there. All
 * three happen when the model playing the learner slips, and the first would lose the work
 * of the whole lesson.
 */
export function problemWith(move: LearnerMove, current: { file?: string; content?: string }): string | undefined {  if (move.kind === 'say') {
    // Said to be done, or said to be about to be done: either way it has not been done.
    const claim = /^i (have |already )?(added|changed|moved|removed|deleted|updated|replaced|put|inserted|created|made|fixed|set|edited|need to|will|am going to|'m going to|plan to|should)\b/i;
    return claim.test(move.text)
      ? 'You wrote about the change instead of making it. Make it: with EDIT:, FIND: and REPLACE: for a file you already have, or with FILE: for a new one.'
      : undefined;
  }
  if (move.kind === 'file') {
    const before = linesOf(current.content).length;
    const after = linesOf(move.content).length;
    if (/^\s*FILE:/m.test(move.content)) {
      return 'You wrote "FILE:" inside the file. That is only the label of your answer, not a line of code: the file must start with the code itself.';
    }
    if (current.file === move.file && before >= 5 && after * 2 < before) {
      return 'You gave only a small part of the file, and the rest of your work would be lost. To change a file you already have, use EDIT: with FIND: and REPLACE:, and leave everything else as it is.';
    }
    if (numbered(move.content) && !numbered(current.content)) {
      return 'You wrote line numbers in front of the lines. They are not part of the file: give the lines exactly as they belong in it, with no numbers in front.';
    }
    return undefined;
  }
  if (move.replace.some(isNumbered) && !move.find.some(isNumbered)) {
    return 'You wrote line numbers in front of the lines. They are not part of the file: give the lines exactly as they belong in it, with no numbers in front.';
  }
  if (!placeOf(move.find, current.content)) {
    return 'The lines under FIND: are not in your file as it is now. Copy them exactly from your file.';
  }
  const after = contentAfter(move, current.content);
  if (after === undefined || after === current.content) {
    return 'That would change nothing. Under REPLACE:, make the change your instructor asked for.';
  }
  return undefined;
}

/**
 * Shows the learner the instructor's latest words and the file as it stands, and returns
 * what the learner does. The learner is not let to think in private: it should simply
 * follow instructions, and quickly. `note` tells it why its last answer was not used.
 */
export async function learnerMove(
  settings: ModelSettings,
  instructorText: string,
  current: { file?: string; content?: string },
  signal: AbortSignal,
  note?: string,
  onAnswer?: (answer: string) => void,
): Promise<LearnerMove | undefined> {
  const lines = [
    'This is what your instructor just wrote to you:',
    '',
    instructorText.trim(),
    '',
  ];
  if (current.file && current.content !== undefined) {
    lines.push(`Your file ${current.file} looks like this now:`, '', '```', current.content.replace(/\n$/, ''), '```');
  } else {
    lines.push('You have no file yet.');
  }
  if (note) {
    lines.push('', 'Your last answer could not be used.', note, 'Answer your instructor again.');
  }
  const messages: ChatMessage[] = [
    { role: 'system', content: LEARNER_RULES },
    { role: 'user', content: lines.join('\n') },
  ];
  const answer = await askModel({ ...settings, thinking: false }, messages, () => {}, signal);
  onAnswer?.(answer);
  const move = readLearnerMove(answer, current.file ?? '');
  return move ?? undefined;
}

/** The one line the learner is allowed about running, when nothing was asked about it. */
const ABOUT_RUNNING = /I cannot see the screen myself/i;
/** What an instructor says when it does want that line. */
const ASKED_TO_LOOK = /\b(run it|run the (program|file)|tell me what you see|what do you see|do you see|what happens|what it shows|try it|run it yourself)\b/i;
/** An instructor's reply that gives a step to do, and asks nothing. */
const GIVES_A_STEP = /what to do|^\s*\d+[.)]\s/m;
const ASKS = /\?\s*$/m;
/** An answer that describes the learner's situation instead of doing the step. */
const DESCRIBES = /^(i (have|'ve|do not|don't|need|would|will|cannot|can't|am not|'m not|did not|didn't|have not)|there (is|was) no|my file|the file (does not|doesn't|is not))/i;

/**
 * Why an answer is not an answer to what the instructor said. A confused model falls back
 * on the line about running, or on describing its situation when it was given a step to
 * do; taken at face value, either has the step repeated for as long as the lesson runs.
 */
export function offKeyAnswer(move: LearnerMove, instructorText: string): string | undefined {
  if (move.kind !== 'say') {
    return undefined;
  }
  if (ABOUT_RUNNING.test(move.text) && !ASKED_TO_LOOK.test(instructorText)) {
    return 'Your instructor did not ask you to run anything or to say what you see. Do the step it described, in one of the three forms.';
  }
  if (DESCRIBES.test(move.text.trim()) && GIVES_A_STEP.test(instructorText) && !ASKS.test(instructorText)) {
    return 'Your instructor gave you a step to do, not a question to answer. Do it: create the file or make the change, in one of the three forms. Do not describe what you have.';
  }
  return undefined;
}
