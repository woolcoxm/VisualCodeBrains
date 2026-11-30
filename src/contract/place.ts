import { KINDS } from './kinds';
import type { HintKind, ResolvedHint } from './types';

/**
 * Where the marker of a hint goes in the editor, and what it says. The marker sits on the
 * line the hint hangs on, at the end of it, and never in front of the code: a label before
 * the line reads as if it were part of it. A short label says which way the change goes,
 * and the whole instruction is in the panel's card for the step and in the hover. The
 * label stays the same while the learner types: it is the instruction, and they still need
 * it halfway through.
 */

/** The longest the title in a label is allowed to be. The whole of it is in the panel. */
const MAX_TITLE = 36;

/** A line so long that a label after it would not be seen: the line is still tinted and marked in the margin. */
const LONG_LINE = 100;

export interface Marker {
  /** The line the marker sits on, 1-based. */
  line: number;
  /** What the label says, in plain words. */
  label: string;
  /** The line is so long that the label would run off the edge of the window: the line is tinted and marked in the margin only. */
  tooLong: boolean;
}

/**
 * The line a hint's change is for: the line the hint hangs on, the line above it, or the
 * line under it. It may not exist yet.
 */
export function targetOf(hint: Pick<ResolvedHint, 'where' | 'pin'>): number {
  if (hint.where === 'above') {
    return hint.pin.line - 1;
  }
  return hint.where === 'below' ? hint.pin.endLine + 1 : hint.pin.line;
}

/**
 * Works out a hint's marker from the file as it is now. `lines` is the file the hint is in.
 * A hint for a new file is marked on line 1 of a file that is not there yet, which is only
 * shown once it is.
 */
export function placeMarker(hint: Pick<ResolvedHint, 'where' | 'kind' | 'title' | 'pin'>, lines: readonly string[]): Marker {
  const title = short(hint.title);
  const length = lines[hint.pin.line - 1]?.length ?? 0;
  const label = hint.where === 'above'
    ? `New lines go above this one: ${title}`
    : hint.where === 'below'
      ? `New lines go under this one: ${title}`
      : hint.where === 'file'
        ? `Create this file: ${title}`
        : ON_THE_LINE[hint.kind](title);
  return { line: hint.pin.line, label, tooLong: length > LONG_LINE };
}

/** The label of a hint about the line itself: the kind's name, then the change. */
const ON_THE_LINE: Record<HintKind, (title: string) => string> = {
  task: (title) => `Do this: ${title}`,
  explain: (title) => `${KINDS.explain.label}: ${title}`,
  bug: (title) => `Fix this: ${title}`,
  'better-way': (title) => `A better way: ${title}`,
  security: (title) => `Not safe: ${title}`,
  design: (title) => `Think about: ${title}`,
};

/** The title as plain words for a label: no Markdown, and not too long. */
export function short(title: string): string {
  const plain = title.replace(/[`*]/g, '').replace(/\s+/g, ' ').trim();
  return plain.length > MAX_TITLE ? `${plain.slice(0, MAX_TITLE - 1)}…` : plain;
}

/** Whether a hint asks for something to be done, as against something to understand. */
export function isToDo(hint: Pick<ResolvedHint, 'kind'>): boolean {
  return hint.kind !== 'explain' && hint.kind !== 'design';
}

/** A line spoken of by its number in what the instructor wrote: one number, or two as a range ("lines 21 to 23"). */
const LINE_NUMBERS = /\blines?\s+(\d+)(?:\s*(?:to|through|and|[-–])\s*(\d+))?/gi;

/**
 * The words of a hint about one line, with the number of that line as it is now. An
 * instructor says "above line 59" and hangs the hint on line 73, and the pin is the one
 * that is right; and the learner adding lines above moves the pin while its words stand
 * still. Only one number, used for one line, is changed: a range, or several numbers,
 * is about several lines and is left as it is.
 */
export function agreeing(text: string, line: number): string {
  const found = [...text.matchAll(LINE_NUMBERS)];
  const one = found[0];
  if (!one || found.some((match) => match[2] !== undefined || match[1] !== one[1])) {
    return text;
  }
  return text.replace(LINE_NUMBERS, (whole) => whole.replace(one[1] as string, String(line)));
}

/** A range of text in a file, as VS Code describes an edit: lines and characters counted from zero. */
export interface LineRange {
  start: { line: number; character: number };
  end: { line: number; character: number };
}

/**
 * The line a hint is on after an edit, given the lines as they were before it. The
 * changes of one event are all measured from the same text, the one before the edit.
 * A line moves when whole lines are put in or taken out above it, and when Enter is
 * pressed at its very start, which sends its text down. A change to the line itself
 * leaves it where it is, whatever it now holds; a line inside a run of lines that was
 * replaced from above ends where the new text put its end.
 */
export function carried(line: number, changes: readonly { range: LineRange; text: string }[]): number {
  let delta = 0;
  let ends: number | undefined;
  for (const change of changes) {
    const start = change.range.start.line + 1;
    const end = change.range.end.line + 1;
    const added = (change.text.match(/\n/g) ?? []).length;
    if (end < line) {
      delta += added - (end - start);
      continue;
    }
    if (start <= line && line <= end) {
      const atTheVeryStart = change.range.start.line === change.range.end.line && change.range.start.character === 0 && change.range.end.character === 0;
      if (start < line) {
        ends = start + added;
      } else if (atTheVeryStart && added > 0) {
        ends = line + added;
      }
    }
  }
  return (ends ?? line) + delta;
}
