/** The kinds of hint the instructor can give. Each gets its own colour and badge on screen. */
export type HintKind = 'task' | 'explain' | 'bug' | 'better-way' | 'security' | 'design';

/**
 * A place in the code that a hint points at, written so that it survives edits:
 * it is found by the text on the line, not by the line number.
 */
export interface SpotRef {
  /** Workspace-relative path with forward slashes, e.g. `sample/todo.js`. */
  file: string;
  /** Text that must appear on the spot's first line. This is what the spot is found by. */
  text: string;
  /**
   * Where the instructor thinks the line is (1-based). Optional. It only matters when
   * `text` appears on more than one line: the hit closest to this one wins.
   */
  line?: number;
  /** Exact text inside the line to point at precisely. */
  token?: string;
  /** Short label for the focus window, e.g. `the call`. */
  tag?: string;
}

/** A line to draw in the focus window between two spots of the same hint. Indexes into `spots`. */
export interface ArrowRef {
  from: number;
  to: number;
  /** What the connection means, shown under the code. */
  label?: string;
}

/**
 * One hint as the instructor writes it. This is the contract between the instructor
 * and everything that draws: the instructor only ever produces these, never edits.
 */
export interface HintSpec {
  id: string;
  kind: HintKind;
  /** One line, shown next to the code. */
  title: string;
  /** Markdown: the nudge. It should end with something for the learner to do or work out. */
  body: string;
  /** `spots[0]` is where the pin sits in the editor. */
  spots: SpotRef[];
  arrows?: ArrowRef[];
}

export interface Lesson {
  title: string;
  hints: HintSpec[];
}

/** A `SpotRef` once it has been matched against the real file. */
export interface Spot {
  file: string;
  /** 1-based, inclusive. */
  line: number;
  endLine: number;
  /** 1-based column of `token` on `line`, when the hint names one. */
  column?: number;
  /** 1-based, exclusive. */
  endColumn?: number;
  tag?: string;
}

export interface ResolvedHint {
  id: string;
  kind: HintKind;
  title: string;
  body: string;
  spots: Spot[];
  arrows: ArrowRef[];
  /** The same as `spots[0]`: where the pin sits in the editor. */
  pin: Spot;
}
