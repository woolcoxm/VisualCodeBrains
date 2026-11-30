import { KINDS } from './kinds';
import type { HintKind, ResolvedHint } from './types';

/**
 * Where the marker of a hint goes in the editor, and what it says. A hint hangs on a
 * line of the learner's code, but what is to be done is not always on that line: it can
 * be a new line above it or under it. The marker sits on the very line the learner will
 * type on whenever there is one, so that it never points at a line that is to be left
 * alone: for "a new line under this one", it is the empty line under it.
 */

/** The longest the title in a label is allowed to be. The whole of it is in the note under the line, and in the panel. */
const MAX_TITLE = 36;

/** A line so long that a label after it would not be seen. */
const LONG_LINE = 70;

export interface Marker {
  /** The line the marker sits on, 1-based. */
  line: number;
  /** Whether the label goes after the line's code or in front of it. */
  side: 'end' | 'start';
  /** What the label says, in plain words. */
  label: string;
  /** Whether the label would run off the edge of the window on this line, and so is left out: the note under the line says it all. */
  tooLong: boolean;
  /** What the line the change is for holds now: nothing, when the line is not there yet. */
  held: string;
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
 * Works out a hint's marker. `was` is what the line the change is for held when the hint
 * first arrived: once the learner has written on that line, the marker says that it is
 * in and what to press, rather than going on asking for a line to be added.
 */
export function placeMarker(hint: ResolvedHint, lines: readonly string[], was?: string): Marker {
  const title = short(hint.title);
  const at = (line: number): string | undefined => (line >= 1 && line <= lines.length ? lines[line - 1] : undefined);
  const blank = (line: number): boolean => at(line)?.trim() === '';
  const target = targetOf(hint);
  const now = at(target);
  const held = now ?? '';

  let line = hint.pin.line;
  let side: Marker['side'] = 'end';
  let label: string;
  if (was !== undefined && now !== undefined && now.trim() !== '' && now !== was) {
    // The learner has written on the line the change is for since the hint arrived.
    line = target;
    label = hint.where === 'on' ? 'Changed. Press Check my work.' : 'Added. Press Check my work.';
  } else if (hint.where === 'above' && blank(target)) {
    // There is an empty line above the one the hint hangs on: that is where the new line goes.
    line = target;
    label = `Add a new line here: ${title}`;
  } else if (hint.where === 'above') {
    // The new line goes in front of this one, so the label is put in front of its code.
    side = 'start';
    label = `Add a new line above this one: ${title}`;
  } else if (hint.where === 'below' && blank(target)) {
    line = target;
    label = `Add a new line here: ${title}`;
  } else if (hint.where === 'below' && now !== undefined) {
    // There is code under the line the hint hangs on: the new line goes in front of that.
    line = target;
    side = 'start';
    label = `Add a new line above this one: ${title}`;
  } else if (hint.where === 'below') {
    // Nothing is under the line the hint hangs on, so that is the last line of the file.
    line = hint.pin.endLine;
    label = `Add a new line below this one: ${title}`;
  } else if (hint.where === 'file') {
    label = `Create this file: ${title}`;
  } else {
    label = ON_THE_LINE[hint.kind](title);
  }
  return { line, side, label, tooLong: side === 'end' && (at(line)?.length ?? 0) > LONG_LINE, held };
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

/** Whether a hint asks for something to be done, as against something to understand. */
export function isToDo(hint: Pick<ResolvedHint, 'kind'>): boolean {
  return hint.kind !== 'explain' && hint.kind !== 'design';
}
