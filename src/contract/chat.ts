import type { Plan } from './plan';
import type { HintKind, Where } from './types';

/** What the instructor is doing, shown at the top of the chat. */
export type ChatStatus = 'idle' | 'thinking' | 'error' | 'unconfigured';

/** A hint as the chat shows it: placed on a line, or waiting for its file or line. */
export interface HintCard {
  id: string;
  kind: HintKind;
  /** The change itself, in a few words. */
  title: string;
  /** The whole instruction for that place, in plain words. */
  body: string;
  file: string;
  /** The line the learner works on, when it could be placed: the line to change, or the empty line a new line goes on. */
  line?: number;
  /** How the change sits against that line, when it could be placed. */
  where?: Where;
  /** Why it could not be placed, in plain words, when it could not. */
  reason?: string;
  /** The hint is for a file the learner has yet to create. */
  newFile?: boolean;
}

/** How a reply from the instructor ended. */
export type ReplyState = 'done' | 'stopped' | 'failed';

/** A place a step changes, as the step's card names it, with a way to its line. */
export interface StepPlace {
  id: string;
  kind: HintKind;
  file: string;
  /** The change itself, in a few words. */
  title: string;
  /** How the change sits against its line, and the line, when it could be placed. */
  where?: Where;
  line?: number;
  /** The hint is for a file the learner has yet to create. */
  newFile?: boolean;
  /** Why the place could not be found in the file, in plain words, when it could not. */
  reason?: string;
}

/**
 * What the learner is to do now: the step's instruction, whole, from the instructor's
 * reply. It stays at the top of the panel until the next step, so that it is always in
 * sight while they type, and never scrolls away with the conversation.
 */
export interface StepCard {
  /** The step's name, from its heading. */
  title: string;
  /** The "What to do" part, as the instructor wrote it. */
  body: string;
  /** Where the step changes the code, each with a way to its line. */
  places: StepPlace[];
}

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

/** How a command ended when Brain ran the program. `exitCode` is 0 when all went well. */
export interface RunStepCard {
  command: string;
  exitCode?: number;
  /** The command was stopped on purpose, because a program that keeps running had had its time. */
  stopped?: boolean;
}

/** A run of the program that Brain made, to look at it. Shown in the conversation as it happened. */
export interface RunCard {
  /** Each command as it ran, and how it ended. */
  steps: RunStepCard[];
  /** The last of what was printed, so that the learner sees what Brain saw. */
  output: string;
  /** Why it stopped early, when it did. */
  problem?: string;
  /** The learner's open files were saved first, so that the program is the one they see. */
  saved?: boolean;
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
  /** Shows the steps of the project at the top, and how far the learner has got. Nothing clears it. */
  plan(plan: Plan | undefined): void;
  /** Names the button that asks for a hint by how much of one the learner has had: 0, 1 or 2 so far. */
  hint(level: number): void;
  /** Shows at the top of the panel what the learner is to do now, in place of the last step. Nothing but another step, or the project being finished, clears it. */
  step(card: StepCard | undefined): void;
  /** Says where the places of the step are now, as the learner's edits move their lines. */
  places(places: { id: string; line?: number }[]): void;
  /** Draws the learner's eye to Check my work once they have stopped typing: nothing else happens until they press it. */
  nudge(on: boolean): void;
}
