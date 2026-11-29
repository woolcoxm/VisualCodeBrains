import type { ChatPort, HintCard, RunCard, Thinking } from '../contract/chat';
import type { ResolvedLesson } from '../contract/resolve';
import type { HintSpec, ResolvedHint } from '../contract/types';
import type { Snapshot } from './context';
import { ModelError, refusesPictures, textOf, type ChatMessage, type OnThinking, type Picture } from './model';
import { INSTRUCTOR_PROMPT, learnerContent, renderTools } from './prompt';
import type { PinSummary } from './prompt';
import { commandProblem, parseReply, visibleText } from './protocol';
import type { RunSpec } from './protocol';
import type { RunResult } from './runner';
import type { ShownPicture } from './vision';

export type AskModel = (messages: ChatMessage[], onText: (piece: string) => void, signal: AbortSignal, onThinking?: OnThinking) => Promise<string>;

/** What the instructor needs from the editor to work. */
export interface TeacherPorts {
  ask: AskModel;
  /** What there is to see of the learner's work right now. */
  snapshot: () => Promise<Snapshot>;
  /** Puts hints on screen in place of those already there. */
  pin: (hints: HintSpec[]) => Promise<ResolvedLesson>;
  /** Where the hints on screen are now, after the learner may have moved code around. */
  onScreen: () => PinSummary[];
  /**
   * Pictures for this turn, of the page as it looks right now (only when it has changed
   * since the last picture), and of the program when it has just been run.
   */
  look?: (snapshot: Snapshot, signal: AbortSignal, run?: RunResult) => Promise<ShownPicture[]>;
  /**
   * Builds and runs the learner's program when they ask for a look at their work. It
   * changes no file. Nothing when the learner has switched that off.
   */
  run?: (spec: RunSpec, signal: AbortSignal) => Promise<RunResult | undefined>;
  /** What is installed on the computer to build and run with, as lines for the instructor. */
  tools?: () => Promise<string[]>;
  chat: ChatPort;
}

/** Enough to pick a lesson up again after the editor was closed. */
export interface LessonState {
  /** What the learner wants to build. Empty when they asked for a look before saying. */
  goal: string;
  history: ChatMessage[];
  turns: number;
  hintsSoFar: number;
  /** How the instructor last said to build and run the work, when it has said. */
  run?: RunSpec;
}

/** One request for a reply. `remember` is what later turns are told the learner said, when that is shorter than `text`. `picture` is a picture they sent with their words. `runIt` builds and runs the program first, when there is a way to. */
type Turn = { kind: 'say' | 'review'; text: string; remember?: string; picture?: Picture; runIt?: boolean };

/** The most messages kept from earlier turns. */
const HISTORY_MESSAGES = 20;
const MESSAGE_CHARS = 4_000;

const NEXT_STEP = 'I have finished this step. What is the next one?';
const BIGGER_HINT = 'I am stuck on this step. Give me a more specific hint, but still do not write the code for me.';
const CHECK = 'The learner asks you to check their work. Look at the files, at anything under <terminal> and <run>, and at any picture. Say what is right so far, then give the next step or the next question.';
export const FIRST_LOOK = 'The learner has not said what they want to build, and has asked you to check their work. Look at <files> and at any picture. Say in one or two sentences what the code does as it stands and anything that stands out, without writing code. Then ask what they want to build or change.';
const SAY_THE_GOAL_FIRST = 'Tell me first what you want to build: type it in the box below and press Enter. I will then guide you step by step.';
const CANNOT_SEE = 'This model does not take pictures, so the instructor goes by your code alone. When something on the page looks wrong to you, tell it what you see.';

/**
 * The instructor. It runs a lesson: takes what the learner wants to build, asks the model
 * for the next step, shows the reply, and pins the hints that came with it. It never
 * touches the learner's files: it only reads them, to show them to the model.
 *
 * A lesson starts either with what the learner wants to build, or with a look at work
 * they already have. Either way, every button always answers.
 */
export class Teacher {
  /** Told whenever the lesson changes in a way worth saving. No lesson means `undefined`. */
  onChanged: ((state: LessonState | undefined) => void) | undefined;

  private goal = '';
  /** A conversation has begun, whether or not the goal has been said yet. */
  private started = false;
  private history: ChatMessage[] = [];
  private turns = 0;
  private hintsSoFar = 0;
  private running: { generation: number; controller: AbortController } | undefined;
  private queued: Turn[] = [];
  private generation = 0;
  /** False once the model has shown that it cannot take pictures. */
  private showsPictures = true;
  /** How the instructor last said to build and run the work. It is run when the learner asks for a look. */
  private lastRun: RunSpec | undefined;
  /** The rules the model is given, with what is on the computer added once it is known. */
  private rules: string = INSTRUCTOR_PROMPT;
  private askingTools: Promise<void> | undefined;

  constructor(private readonly ports: TeacherPorts) {}

  /** Whether a lesson is under way. */
  get active(): boolean {
    return this.started;
  }

  /** How the instructor last said to build and run the work, when it has said. */
  get howToRun(): RunSpec | undefined {
    return this.lastRun;
  }

  /** Whether the learner has said what they want to build. */
  get hasGoal(): boolean {
    return this.goal !== '';
  }

  /** Whether pictures are being shown to the model: so far as it has shown, it can take them. */
  get showsPicturesToModel(): boolean {
    return this.showsPictures;
  }

  /** Whether a reply is being waited for. */
  get thinking(): boolean {
    return this.running !== undefined;
  }

  /** How many replies the lesson has had. */
  get turnCount(): number {
    return this.turns;
  }

  /** Starts a lesson from what the learner wants to build, and asks for the first step. `picture` is one they sent with it. */
  start(goal: string, picture?: Picture): Promise<void> {
    const words = goal.trim();
    if (!words) {
      return Promise.resolve();
    }
    this.freshStart();
    this.goal = words;
    this.ports.chat.reset(words);
    if (picture) {
      this.ports.chat.learner(words, false, dataAddress(picture));
    }
    this.changed();
    return this.run({
      kind: 'say',
      text: `This is what I want to build: ${words}. Tell me roughly how many steps it will take, then give me the first one.`,
      remember: `This is what I want to build: ${words}.`,
      picture,
    });
  }

  /** Something the learner typed, with a picture they sent with it. With no lesson yet, it becomes the goal. */
  say(text: string, picture?: Picture): Promise<void> {
    const words = text.trim();
    if (!words) {
      return Promise.resolve();
    }
    if (!this.started) {
      return this.start(words, picture);
    }
    this.ports.chat.learner(words, false, picture ? dataAddress(picture) : undefined);
    if (!this.goal) {
      // The lesson began with a look; this is the goal.
      this.goal = words;
      this.ports.chat.setGoal(words);
      return this.run({
        kind: 'say',
        text: `This is what I want to build: ${words}. Tell me roughly how many steps it will take, then give the next step.`,
        remember: `This is what I want to build: ${words}.`,
        picture,
      });
    }
    return this.run({ kind: 'say', text: words, picture });
  }

  nextStep(): Promise<void> {
    return this.askFor('Next step', NEXT_STEP);
  }

  biggerHint(): Promise<void> {
    return this.askFor('Bigger hint', BIGGER_HINT);
  }

  /** Looks at the work because the learner asked. Before any goal, that is how a lesson begins. */
  check(): Promise<void> {
    if (!this.started) {
      this.freshStart();
      this.ports.chat.reset('');
      this.ports.chat.learner('Check my work', true);
      this.changed();
      return this.run({
        kind: 'review',
        text: FIRST_LOOK,
        remember: 'The learner asked for a check of the work before saying what they want to build.',
      });
    }
    this.ports.chat.learner('Check my work', true);
    // The program is built and run first, when there is a way to: what it did is half of what there is to see.
    return this.run({ kind: 'review', text: CHECK, runIt: true });
  }

  /** Looks at the work without being asked, after an edit or a command. */
  reviewAutomatically(text: string): Promise<void> {
    if (!this.started) {
      return Promise.resolve();
    }
    return this.run({ kind: 'review', text });
  }

  /** Drops the reply being waited for. The learner can then say something else. */
  interrupt(): void {
    this.queued = [];
    this.running?.controller.abort();
  }

  /** Ends the lesson and forgets it. */
  end(): void {
    this.interrupt();
    this.generation += 1;
    this.running = undefined;
    this.started = false;
    this.goal = '';
    this.history = [];
    this.turns = 0;
    this.queued = [];
    this.showsPictures = true;
    this.lastRun = undefined;
    this.ports.chat.reset('');
    this.ports.chat.status('idle', 'Ready. Type what you want to build');
    this.changed();
  }

  save(): LessonState {
    return { goal: this.goal, history: this.history, turns: this.turns, hintsSoFar: this.hintsSoFar, ...(this.lastRun ? { run: this.lastRun } : {}) };
  }

  /** Brings back a saved conversation. The hints are not saved: the learner asks for a look to get them again. */
  restore(state: LessonState | undefined): void {
    if (!state?.goal || !Array.isArray(state.history)) {
      return;
    }
    this.goal = state.goal;
    this.started = true;
    this.history = state.history.filter((message) => message && typeof message.content === 'string');
    this.turns = state.turns ?? 0;
    this.hintsSoFar = state.hintsSoFar ?? 0;
    // Only a run as it was checked is brought back: the saved state comes from a file.
    this.lastRun = validRun(state.run);
    this.ports.chat.show(this.goal, this.history.map((message) => ({ role: message.role, content: textOf(message.content) })));
    this.ports.chat.note('This is where the conversation stood. The hints are not on screen any more: choose **Check my work** to get them back.');
    this.ports.chat.status('idle', 'Watching for your edits');
  }

  /** Forgets any earlier lesson so that a new one can begin. */
  private freshStart(): void {
    this.generation += 1;
    this.running?.controller.abort();
    this.running = undefined;
    this.goal = '';
    this.started = true;
    this.history = [];
    this.turns = 0;
    this.hintsSoFar = 0;
    this.queued = [];
    this.lastRun = undefined;
    // The model may have been changed since the last lesson, so it is given a chance to see again.
    this.showsPictures = true;
  }

  private askFor(label: string, words: string): Promise<void> {
    if (!this.started) {
      this.ports.chat.note(SAY_THE_GOAL_FIRST);
      return Promise.resolve();
    }
    this.ports.chat.learner(label, true);
    return this.run({ kind: 'say', text: words });
  }

  private async run(input: Turn): Promise<void> {
    if (this.running) {
      // One of each kind is kept, so that a burst of edits leads to one look, not ten.
      this.queued = [...this.queued.filter((turn) => turn.kind !== input.kind), input];
      return;
    }
    const generation = this.generation;
    const controller = new AbortController();
    this.running = { generation, controller };
    // A turn whose lesson was ended or restarted while it waited is left to finish quietly.
    const overtaken = (): boolean => generation !== this.generation;
    const id = this.ports.chat.begin();
    this.ports.chat.status('thinking');
    let raw = '';
    /** The model's private thinking so far in this turn, and how long it has gone on. */
    let thought: Thinking | undefined;

    try {
      // What there is on the computer is found out once, and put with the rules the model is given.
      await this.knowTheComputer();
      if (overtaken()) {
        return;
      }
      let result: RunResult | undefined;
      if (input.runIt && this.lastRun && this.ports.run) {
        // The learner asked for a look at their work: the program is built and run first, and nothing is changed.
        this.ports.chat.status('thinking', 'Running your program');
        result = await this.ports.run(this.lastRun, controller.signal);
        if (overtaken()) {
          return;
        }
        if (result) {
          this.ports.chat.ran(cardOf(result));
        }
      }
      const snapshot = await this.ports.snapshot();
      if (overtaken()) {
        return;
      }
      const seen = { text: input.text, snapshot, onScreen: this.ports.onScreen(), run: result };
      const pictures = this.showsPictures ? await this.look(snapshot, controller.signal, result) : [];
      if (overtaken()) {
        return;
      }
      const askOnce = (content: ChatMessage['content']): Promise<string> => {
        // The learner may have pressed Stop while the work was being looked at.
        if (controller.signal.aborted) {
          return Promise.reject(new DOMException('Stopped.', 'AbortError'));
        }
        const request: ChatMessage[] = [
          { role: 'system', content: this.rules },
          ...this.history,
          { role: 'user', content },
        ];
        raw = '';
        thought = undefined;
        let thoughtSince: number | undefined;
        // The thinking is shown as it comes: half a minute of it is a long time to watch a dot pulse.
        const onThinking: OnThinking = (text) => {
          const now = Date.now();
          thoughtSince ??= now;
          thought = { text, ms: now - thoughtSince };
          if (!overtaken()) {
            this.ports.chat.think(id, thought);
          }
        };
        return this.ports.ask(request, (piece) => {
          raw += piece;
          if (!overtaken()) {
            this.ports.chat.stream(id, visibleText(raw));
          }
        }, controller.signal, onThinking);
      };
      const withPictures = learnerContent({ ...seen, pictures, sent: input.picture });
      try {
        raw = await askOnce(withPictures);
      } catch (error) {
        // A model that cannot see refuses the pictures. It is asked the same thing without
        // them, and shown no more of them for the rest of the lesson.
        if (overtaken() || typeof withPictures === 'string' || !refusesPictures(error)) {
          throw error;
        }
        this.showsPictures = false;
        this.ports.chat.note(CANNOT_SEE);
        raw = await askOnce(learnerContent(seen));
      }
      if (overtaken()) {
        return;
      }
      const reply = parseReply(raw, this.hintsSoFar + 1);
      this.hintsSoFar += reply.hints.length;
      const lesson = await this.ports.pin(reply.hints);
      if (overtaken()) {
        return;
      }
      for (const warning of reply.warnings) {
        console.warn(`Brain: ${warning}`);
      }
      if (reply.run) {
        this.lastRun = reply.run;
      }
      this.history = trimHistory([
        ...this.history,
        { role: 'user', content: input.remember ?? input.text },
        { role: 'assistant', content: reply.text },
      ]);
      this.turns += 1;
      this.ports.chat.end(id, {
        text: reply.text,
        hints: [...lesson.hints.map(toCard), ...lesson.lost.map(toWaitingCard)],
        state: 'done',
        ...(thought ? { thought } : {}),
      });
      this.changed();
    } catch (error) {
      if (overtaken()) {
        return;
      }
      const stopped = controller.signal.aborted;
      if (!stopped) {
        console.warn('Brain: a reply did not arrive.', error);
      }
      this.ports.chat.end(id, {
        text: visibleText(raw),
        hints: [],
        state: stopped ? 'stopped' : 'failed',
        error: stopped ? undefined : describe(error),
      });
    } finally {
      if (!overtaken()) {
        this.running = undefined;
        this.ports.chat.status('idle', 'Watching for your edits');
        const next = this.queued.shift();
        if (next) {
          await this.run(next);
        }
      }
    }
  }

  private changed(): void {
    this.onChanged?.(this.started ? this.save() : undefined);
  }

  /**
   * The learner's page, when there is one to show. The learner is told that it is being
   * looked at, because opening it takes a moment.
   */
  /**
   * What there is to see beyond the text: the learner's page, or their program running.
   * The learner is told that it is being looked at, because opening it takes a moment.
   */
  private async look(snapshot: Snapshot, signal: AbortSignal, run: RunResult | undefined): Promise<ShownPicture[]> {
    if (!this.ports.look) {
      return [];
    }
    this.ports.chat.status('thinking', 'Looking at your work');
    try {
      return (await this.ports.look(snapshot, signal, run)) ?? [];
    } finally {
      if (!signal.aborted) {
        this.ports.chat.status('thinking');
      }
    }
  }

  /** Finds out what is on the computer the first time it matters, and adds it to the rules. */
  private knowTheComputer(): Promise<void> {
    this.askingTools ??= (async () => {
      try {
        this.rules = `${INSTRUCTOR_PROMPT}\n\n${renderTools(await (this.ports.tools?.() ?? []))}`;
      } catch (error) {
        console.warn('Brain: what is installed on this computer could not be found out.', error);
      }
    })();
    return this.askingTools;
  }
}

/** How a run is shown in the conversation: the commands, how each ended, and the last of what was printed. */
function cardOf(result: RunResult): RunCard {
  const last = [...result.steps].reverse().find((step) => step.output.trim());
  const lines = (last?.output ?? '').trimEnd().split('\n');
  return {
    steps: result.steps.map((step) => ({ command: step.command, ...(step.exitCode !== undefined ? { exitCode: step.exitCode } : {}), ...(step.stopped ? { stopped: true } : {}) })),
    output: lines.slice(-RUN_CARD_LINES).join('\n'),
    ...(result.problem ? { problem: result.problem } : {}),
  };
}

/** The most lines of what was printed that the run's card shows. */
const RUN_CARD_LINES = 10;

/**
 * The run as it was saved with a lesson, taken back only if it is still a run that can be
 * made: what is saved comes from a file, and is read like anything else from one.
 */
function validRun(value: unknown): RunSpec | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const commands = Array.isArray(record.commands) ? record.commands.filter((item): item is string => typeof item === 'string') : [];
  if (commands.length === 0 || commands.some((command) => commandProblem(command))) {
    return undefined;
  }
  return { commands, shows: record.shows === 'window' ? 'window' : 'terminal', seconds: typeof record.seconds === 'number' ? record.seconds : 3 };
}

function toCard(hint: ResolvedHint): HintCard {
  return { id: hint.id, kind: hint.kind, title: hint.title, body: hint.body, file: hint.pin.file, line: hint.pin.line };
}

/** A hint that could not be pinned: usually one about a file the learner has yet to create. */
function toWaitingCard(hint: ResolvedLesson['lost'][number]): HintCard {
  return {
    id: hint.id,
    kind: hint.kind,
    title: hint.title,
    body: '',
    file: hint.file,
    reason: hint.missingFile ? `Waiting for "${hint.file}" to exist.` : 'Brain could not find the line this is about.',
  };
}

function trimHistory(history: ChatMessage[]): ChatMessage[] {
  return history.slice(-HISTORY_MESSAGES).map((message) =>
    typeof message.content === 'string' && message.content.length > MESSAGE_CHARS
      ? { ...message, content: `${message.content.slice(0, MESSAGE_CHARS)}...` }
      : message);
}

/** A picture as a page can show it: inside its own address. */
export function dataAddress(picture: Picture): string {
  return `data:${picture.mime};base64,${picture.base64}`;
}

/**
 * Reads a picture the learner sent, as the panel gives it: an address that holds the
 * picture itself. Nothing when it is not one, or is too large to send.
 */
export function sentPicture(address: string | undefined): Picture | undefined {
  const match = typeof address === 'string' && address.length < 8_000_000
    ? /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(address)
    : null;
  return match ? { mime: match[1] as Picture['mime'], base64: match[2] } : undefined;
}

function describe(error: unknown): string {
  if (error instanceof ModelError) {
    return error.advice ? `${error.message} ${error.advice}` : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}
