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

export interface TurnResult {
  /** The explanation, as Markdown. */
  text: string;
  hints: HintCard[];
  state: ReplyState;
  /** What went wrong, for the learner to read, when the reply failed. */
  error?: string;
}

export type ChatItem =
  | { id: string; kind: 'note'; text: string }
  /** Something the learner typed, or a button they pressed. */
  | { id: string; kind: 'learner'; text: string; action: boolean }
  /** A reply from the instructor. `streaming` while it is still arriving. */
  | { id: string; kind: 'teacher'; text: string; hints: HintCard[]; state: ReplyState | 'streaming'; error?: string };

/** What the instructor needs from the conversation window. */
export interface ChatPort {
  /** Empties the conversation for a new goal. */
  reset(goal: string): void;
  /** Says at the top what the learner is building, once that becomes known. */
  setGoal(goal: string): void;
  /** Puts a saved conversation back on screen. */
  show(goal: string, history: readonly { role: string; content: string }[]): void;
  note(text: string): void;
  learner(text: string, action?: boolean): void;
  /** Starts a reply and returns its id. */
  begin(): string;
  /** Replaces the text of a reply while it is arriving. */
  stream(id: string, markdown: string): void;
  end(id: string, result: TurnResult): void;
  status(state: ChatStatus, text?: string): void;
}
