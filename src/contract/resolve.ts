import { agreeing, placeMarker } from './place';
import type { ArrowRef, HintKind, Lesson, ResolvedHint, Spot, SpotRef, Where } from './types';

/** A hint that could not be placed, and why. */
export interface LostHint {
  id: string;
  kind: HintKind;
  title: string;
  body: string;
  /** The file the hint is about. */
  file: string;
  /** Why, in one sentence. */
  reason: string;
  /** The file does not exist yet. That is normal while a project is being built. */
  missingFile: boolean;
  /** The hint is for a file to be created. */
  newFile: boolean;
}

export interface ResolvedLesson {
  hints: ResolvedHint[];
  lost: LostHint[];
}

/** Anything that can hand over the lines of a file: the workspace, a test fixture, a fake. */
export type LineReader = (file: string) => string[] | undefined;

export type SpotResult = { spot: Spot } | { error: string };

/** The places a hint allows for a change: on its line, a new line above, a new line under, or a new file. */
const PLACES: readonly Where[] = ['on', 'above', 'below', 'file'];

/** Reads how a hint's change sits against its line, taking anything else as "on the line itself". */
export function whereOf(value: unknown): Where | undefined {
  return typeof value === 'string' && (PLACES as readonly string[]).includes(value) ? (value as Where) : undefined;
}

/** The lines a piece of text is on, counting from one. */
export function linesWith(text: string, lines: string[]): number[] {
  return lines.flatMap((line, index) => (line.includes(text) ? [index + 1] : []));
}

/**
 * Finds a spot in the real file by its text rather than its line number, so that it
 * survives the learner adding or removing lines above it. Nothing found, or found in
 * more than one place with nothing to choose between them, is an error: a hint is
 * better dropped than pinned to the wrong line.
 */
export function resolveSpot(ref: SpotRef, lines: string[]): SpotResult {
  if (ref.where === 'file') {
    // A hint for a file that has to be created hangs on the whole file once there is one.
    const spot: Spot = { file: ref.file, line: 1, endLine: 1 };
    if (ref.say) {
      spot.say = ref.say;
    }
    return { spot };
  }
  const hits = linesWith(ref.text, lines);
  if (hits.length === 0) {
    // For a new line above or under another one, a model now and then names the new line
    // itself as the place, and that is not in the file yet. The line it says it means is
    // then taken for the line the new line hangs on.
    if ((ref.where === 'above' || ref.where === 'below') && ref.line !== undefined && ref.line >= 1 && ref.line <= lines.length) {
      return { spot: { file: ref.file, line: ref.line, endLine: ref.line } };
    }
    return { error: `"${ref.text}" is no longer anywhere in ${ref.file}` };
  }

  const guessed = ref.line;
  let line = hits[0];
  if (guessed !== undefined) {
    line = hits.reduce((best, hit) =>
      Math.abs(hit - guessed) < Math.abs(best - guessed) ? hit : best,
    );
  } else if (hits.length > 1) {
    return {
      error: `"${ref.text}" appears on ${hits.length} lines of ${ref.file} (lines ${hits.join(', ')}), so the hint needs more text or a line number to choose`,
    };
  }

  const spot: Spot = { file: ref.file, line, endLine: line };
  if (ref.tag) {
    spot.tag = ref.tag;
  }
  if (ref.say) {
    spot.say = ref.say;
  }
  if (ref.token) {
    const column = lines[line - 1].indexOf(ref.token) + 1;
    if (column > 0) {
      spot.column = column;
      spot.endColumn = column + ref.token.length;
    }
  }
  return { spot };
}

/**
 * Matches every hint of a lesson against the real files. Hints that no longer fit are
 * reported, not placed. `arrived` says what the line of each hint's change held when the
 * hint first arrived, when that is known: a line written on since is a change made.
 */
export function resolveLesson(lesson: Lesson, readLines: LineReader, arrived?: (id: string) => string | undefined): ResolvedLesson {
  const result: ResolvedLesson = { hints: [], lost: [] };
  const files = new Map<string, string[] | undefined>();
  const linesOf = (file: string): string[] | undefined => {
    if (!files.has(file)) files.set(file, readLines(file));
    return files.get(file);
  };

  for (const spec of lesson.hints) {
    const where: Where = spec.spots[0]?.where ?? 'on';
    const anchor = spec.spots[0];
    if (!anchor) {
      result.lost.push(lostOf(spec, '', 'the hint names no place in the code', false, false));
      continue;
    }
    const lines = linesOf(anchor.file);
    if (!lines) {
      // A hint for a file that is not there yet waits for it. That is the usual state of a project being built.
      result.lost.push(lostOf(spec, anchor.file, `"${anchor.file}" does not exist yet, or cannot be read.`, true, where === 'file'));
      continue;
    }
    if (where === 'file') {
      continue; // the file is there already, so there is nothing left to point at
    }
    // A hint that points at the same words more than once, when they are on just as many
    // lines, means those lines in order: the first place is the first of them.
    const repeated = new Map<string, number>();
    for (const ref of spec.spots) {
      repeated.set(ref.text, (repeated.get(ref.text) ?? 0) + 1);
    }
    const used = new Map<string, number[]>();
    const spots: Spot[] = [];
    /** Which of the hint's places are on screen, so that arrows between them can be followed across the ones that are not. */
    const kept: number[] = [];
    for (const [index, given] of spec.spots.entries()) {
      let ref = given;
      const count = repeated.get(given.text) ?? 0;
      if (count > 1 && given.line === undefined && linesOf(given.file) === lines) {
        const hits = linesWith(given.text, lines);
        const taken = used.get(given.text) ?? [];
        const next = hits.length === count ? hits.find((hit) => !taken.includes(hit)) : undefined;
        if (next !== undefined) {
          taken.push(next);
          used.set(given.text, taken);
          ref = { ...given, line: next };
        }
      }
      const found = resolveSpot(ref, linesOf(ref.file) ?? lines);
      if ('error' in found) {
        // The line the hint hangs on has to be found, or the hint is nowhere. A place it
        // only refers to can be lost on its own: the hint keeps its line, and the arrow that led there goes.
        if (index === 0) {
          spots.length = 0;
          kept.length = 0;
          break;
        }
        continue;
      }
      spots.push(found.spot);
      kept.push(index);
    }
    if (spots.length === 0) {
      const failed = resolveSpot(anchor, lines);
      result.lost.push(lostOf(spec, anchor.file, 'error' in failed ? failed.error : 'the hint names no place in the code', false, false));
      continue;
    }
    const hint: ResolvedHint = {
      id: spec.id,
      kind: spec.kind,
      title: spec.title,
      body: spec.body,
      spots,
      arrows: (spec.arrows ?? []).flatMap((arrow: ArrowRef) => {
        const from = kept.indexOf(arrow.from);
        const to = kept.indexOf(arrow.to);
        return from >= 0 && to >= 0 && from !== to && farApart(spots[from], spots[to]) ? [{ ...arrow, from, to }] : [];
      }),
      pin: spots[0],
      where,
      markerLine: 1,
      held: '',
    };
    // The words of a hint about one line carry the number of the line it hangs on, as that line is now.
    if (spots.length === 1) {
      hint.title = agreeing(hint.title, spots[0].line);
      hint.body = agreeing(hint.body, spots[0].line);
      if (spots[0].say) {
        spots[0].say = agreeing(spots[0].say, spots[0].line);
      }
    }
    const marker = placeMarker(hint, linesOf(hint.pin.file) ?? [], arrived?.(hint.id));
    hint.markerLine = marker.line;
    hint.held = marker.held;
    result.hints.push(hint);
  }
  return result;
}

function lostOf(spec: Lesson['hints'][number], file: string, reason: string, missingFile: boolean, newFile: boolean): LostHint {
  return { id: spec.id, kind: spec.kind, title: spec.title, body: spec.body, file, reason, missingFile, newFile };
}

/**
 * Whether an arrow between two places is worth drawing. Places that the Show me window
 * puts in one block of code are seen together as it is, and an arrow between them only
 * crosses the code. So an arrow is kept for places in different files, or further apart
 * than one block holds: a line of context around each, and up to three lines between.
 */
const ONE_BLOCK_HOLDS = 4;

function farApart(from: Spot, to: Spot): boolean {
  return from.file !== to.file || Math.abs(from.line - to.line) > ONE_BLOCK_HOLDS;
}
