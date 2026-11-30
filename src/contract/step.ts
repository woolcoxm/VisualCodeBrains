import type { StepCard, StepPlace } from './chat';
import { isToDo } from './place';
import type { ResolvedLesson } from './resolve';
import type { HintSpec } from './types';

/**
 * The step in an instructor's reply: the part the learner follows while they type. It is
 * kept apart from the rest of the reply (the reason for the step and what each new thing
 * means, which are read once) so that it can stay in sight at the top of the panel until
 * the next step, and never scroll away.
 */

/** The heading of one of the four parts of a step, as an instructor writes it: in bold, or with hashes. */
const PART = /(?:^|\n)[ \t]*(?:#{1,6}[ \t]+|\*\*)[ \t]*(what to do|why|what each new thing means|how to check it)(?:\*\*)?:?[ \t]*(?=\r?\n|$)/gi;

/** A heading, as a title for what follows it. */
const TITLE = /(?:^|\n)[ \t]*(?:#{1,6}[ \t]+(.+)|\*\*([^*\n]{3,100})\*\*)[ \t]*(?=\r?\n|$)/g;

/** A section of the reply that is not a part of the step, such as "How to play it" after the last step. */
const SECTION = /(?:^|\n)##[ \t]+/;

/** A reply as far as its step is concerned. */
export interface StepReply {
  text: string;
  hints: HintSpec[];
}

/**
 * Whether a reply gives a step: it has a "What to do" part, or hints that ask for
 * something to be done. Anything else (an answer to a question, an explanation) is said
 * beside the step in hand, and leaves that step where it is.
 */
export function stepRole(reply: StepReply, askedForHint: boolean): 'step' | 'note' {
  return !askedForHint && stepIn(reply, { hints: [], lost: [] }) ? 'step' : 'note';
}

/**
 * The step in a reply: its title, its "What to do" part, and the places it changes with
 * their lines. Nothing when the reply has no step. When an instructor leaves the part out
 * but marks places, what its hints say stands in for the part, as a numbered list.
 */
export function stepIn(reply: StepReply, placed: ResolvedLesson): StepCard | undefined {
  const parts = [...reply.text.matchAll(PART)];
  const toDo = parts.find((part) => part[1].toLowerCase() === 'what to do');
  let body: string | undefined;
  if (toDo) {
    const start = toDo.index + toDo[0].length;
    const after = reply.text.slice(start);
    const part = parts.find((other) => other.index > toDo.index);
    const section = SECTION.exec(after);
    const end = Math.min(part ? part.index : reply.text.length, section ? start + section.index : reply.text.length);
    body = reply.text.slice(start, end).trim();
  } else if (reply.hints.some((hint) => isToDo({ kind: hint.kind }))) {
    body = reply.hints.map((hint, index) => `${index + 1}. **${hint.title}**${hint.body ? ` ${hint.body}` : ''}`).join('\n\n');
  }
  if (!body) {
    return undefined;
  }
  const titles = [...reply.text.matchAll(TITLE)];
  const at = toDo ? toDo.index : 0;
  const above = titles.filter((title) => (title.index ?? 0) + title[0].length <= at).pop();
  // "Step 4 of 25 — in hand, the function left" reads better as "Step 4 of 25: the function left".
  const named = (above ? (above[1] ?? above[2] ?? '') : '')
    .replace(/\s*[-–—:]+\s*in hand[,:]?\s*/i, ': ')
    .replace(/^next step\s*[:. -]+/i, '')
    .trim();
  const title = named.charAt(0).toUpperCase() + named.slice(1);
  return { title: title || 'Do this', body, places: placesOf(placed) };
}

/** The places of the hints that are on screen, and of those that could not be placed, with why. */
export function placesOf(placed: ResolvedLesson): StepPlace[] {
  return [
    ...placed.hints.map((hint) => ({ id: hint.id, kind: hint.kind, file: hint.pin.file, title: hint.title, where: hint.where, line: hint.markerLine })),
    ...placed.lost.map((lost) => ({ id: lost.id, kind: lost.kind, file: lost.file, title: lost.title, newFile: lost.newFile, reason: lost.newFile ? undefined : lost.reason })),
  ];
}
