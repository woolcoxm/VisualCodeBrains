import type { HintKind } from './types';

/** What the instructor is doing, shown at the top of the chat. */
export type ChatStatus = 'idle' | 'thinking' | 'error' | 'unconfigured';

/** A hint as the chat shows it: pinned to a line, or waiting for its file to exist. */
export interface HintCard {
  id: string;
  kind: HintKind;
  title: string;
  body: string;
  file: string;
  /** The line it is pinned to. Left out when it could not be placed. */
  line?: number;
  /** Why it could not be placed, when it could not. */
  reason?: string;
}

/** How a reply from the instructor ended. */
export type ReplyState = 'done' | 'stopped' | 'failed';

/** The model's private thinking before a reply, and how long it went on. */
export interface Thinking {
  text: string;
  ms: number;
}

export interface TurnResult {
  /** The explanation, as Markdown. */
  text: string;
  hints: HintCard[];
  state: ReplyState;
  /** What went wrong, for the learner to read, when the reply failed. */
  error?: string;
  /** The model's private thinking before the reply, when it sent any. */
  thought?: Thinking;
}

/** A run of the program that Brain made, to look at it. Shown in the conversation as it happened. */
export interface RunCard {
  /** Each command as it ran, and how it ended. */
  steps: { command: string; exitCode?: number; stopped?: boolean }[];
  /** The last of what was printed, so that the learner sees what Brain saw. */
  output: string;
  /** Why it stopped early, when it did. */
  problem?: string;
}

export type ChatItem =
  | { id: string; kind: 'note'; text: string }
  /** Something the learner typed, or a button they pressed. `picture` is a picture they sent with it, as its own data address. */
  | { id: string; kind: 'learner'; text: string; action: boolean; picture?: string }
  /** A reply from the instructor. `streaming` while it is still arriving; `thought` is the model's private thinking so far, while it sends any. */
  | { id: string; kind: 'teacher'; text: string; hints: HintCard[]; state: ReplyState | 'streaming'; error?: string; thought?: Thinking }
  /** A run of the program Brain made before looking at it. */
  | ({ id: string; kind: 'run' } & RunCard);

/** What the instructor needs from the conversation window. */
export interface ChatPort {
  /** Empties the conversation for a new goal. */
  reset(goal: string): void;
  /** Says at the top what the learner is building, once that becomes known. */
  setGoal(goal: string): void;
  /** Puts a saved conversation back on screen. */
  show(goal: string, history: readonly { role: string; content: string }[]): void;
  note(text: string): void;
  /** What the learner said, with a picture they sent with it, if they did. */
  learner(text: string, action?: boolean, picture?: string): void;
  /** A run of the program Brain made, to look at it. */
  ran(run: RunCard): void;
  /** Starts a reply and returns its id. */
  begin(): string;
  /** Shows the model's private thinking while the reply is still being thought. */
  think(id: string, thought: Thinking): void;
  /** Replaces the text of a reply while it is arriving. */
  stream(id: string, markdown: string): void;
  end(id: string, result: TurnResult): void;
  status(state: ChatStatus, text?: string): void;
}
