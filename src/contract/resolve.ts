import type { ArrowRef, HintKind, Lesson, ResolvedHint, Spot, SpotRef } from './types';

/** A hint that could not be placed, and why. */
export interface LostHint {
  id: string;
  kind: HintKind;
  title: string;
  /** The file the hint is about. */
  file: string;
  /** Why, in one sentence. */
  reason: string;
  /** The file does not exist yet. That is normal while a project is being built. */
  missingFile: boolean;
}

export interface ResolvedLesson {
  hints: ResolvedHint[];
  lost: LostHint[];
}

/** Anything that can hand over the lines of a file: the workspace, a test fixture, a fake. */
export type LineReader = (file: string) => string[] | undefined;

export type SpotResult = { spot: Spot } | { error: string };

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
  const hits = linesWith(ref.text, lines);
  if (hits.length === 0) {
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
  if (ref.token) {
    const column = lines[line - 1].indexOf(ref.token) + 1;
    if (column > 0) {
      spot.column = column;
      spot.endColumn = column + ref.token.length;
    }
  }
  return { spot };
}

/** Matches every hint of a lesson against the real files. Hints that no longer fit are reported, not placed. */
export function resolveLesson(lesson: Lesson, readLines: LineReader): ResolvedLesson {
  const result: ResolvedLesson = { hints: [], lost: [] };
  const files = new Map<string, string[] | undefined>();
  const linesOf = (file: string): string[] | undefined => {
    if (!files.has(file)) files.set(file, readLines(file));
    return files.get(file);
  };

  for (const spec of lesson.hints) {
    const spots: Spot[] = [];
    let failure: { file: string; reason: string; missingFile: boolean } | undefined;
    // A hint that points at the same words more than once, when they are on just as many
    // lines, means those lines in order: the first place is the first of them.
    const repeated = new Map<string, number>();
    for (const ref of spec.spots) {
      repeated.set(ref.text, (repeated.get(ref.text) ?? 0) + 1);
    }
    const used = new Map<string, number[]>();
    for (const given of spec.spots) {
      const lines = linesOf(given.file);
      if (!lines) {
        failure = { file: given.file, reason: `"${given.file}" does not exist yet, or cannot be read.`, missingFile: true };
        break;
      }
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
      const found = resolveSpot(ref, lines);
      if ('error' in found) {
        failure = { file: ref.file, reason: found.error, missingFile: false };
        break;
      }
      spots.push(found.spot);
    }
    if (failure || spots.length === 0) {
      result.lost.push({
        id: spec.id,
        kind: spec.kind,
        title: spec.title,
        file: failure?.file ?? spec.spots[0]?.file ?? '',
        reason: failure?.reason ?? 'the hint names no spots',
        missingFile: failure?.missingFile ?? false,
      });
      continue;
    }
    result.hints.push({
      id: spec.id,
      kind: spec.kind,
      title: spec.title,
      body: spec.body,
      spots,
      arrows: (spec.arrows ?? []).filter((arrow: ArrowRef) =>
        arrow.from < spots.length && arrow.to < spots.length && arrow.from !== arrow.to),
      pin: spots[0],
    });
  }
  return result;
}
