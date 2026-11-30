import type { ChatPort, HintCard, RunCard, Thinking } from '../contract/chat';
import { keepPlan, readPlan, renderProject, withStepInHand } from '../contract/plan';
import type { Plan } from '../contract/plan';
import type { LostHint, ResolvedLesson } from '../contract/resolve';
import { stepIn, stepRole } from '../contract/step';
import type { HintSpec, PinRole, ResolvedHint } from '../contract/types';
import type { Choice } from './context';
import { MAX_TOTAL_CHARS } from './context';
import type { Snapshot } from './context';
import { ModelError, isTooLong, refusesPictures, textOf, type ChatMessage, type OnThinking, type Picture } from './model';
import { INSTRUCTOR_PROMPT, learnerContent, renderTools } from './prompt';
import type { PinSummary, TurnInput } from './prompt';
import { commandProblem, EXPLANATIONS_ONLY, explanationsIn, explanationsMissing, parseReply, visibleText, withExplanations } from './protocol';
import type { RunSpec } from './protocol';
import type { RunResult } from './runner';
import type { ShownPicture } from './vision';

export type AskModel = (messages: ChatMessage[], onText: (piece: string) => void, signal: AbortSignal, onThinking?: OnThinking) => Promise<string>;

/** What the instructor needs from the editor to work. */
export interface TeacherPorts {
  ask: AskModel;
  /**
   * What there is to see of the learner's work right now. `choice` says how much of the
   * files to show and which to show whole.
   */
  snapshot: (choice?: Choice) => Promise<Snapshot>;
  /**
   * Puts a reply's hints on screen. A step takes the screen for itself; something said
   * beside the step in hand is added to its markers.
   */
  pin: (hints: HintSpec[], role: PinRole) => Promise<ResolvedLesson>;
  /** Where the hints on screen are now, after the learner may have moved code around. */
  onScreen: () => PinSummary[];
  /**
   * Pictures for this turn, of the page as it looks right now (only when it has changed
   * since the last picture), and of the program when it has just been run.
   */
  look?: (snapshot: Snapshot, signal: AbortSignal, run?: RunResult) => Promise<ShownPicture[]>;
  /**
   * Builds and runs the learner's program before their work is looked at. It changes no
   * file beyond saving what they have typed. Nothing when the learner has switched that off.
   */
  run?: (spec: RunSpec, signal: AbortSignal) => Promise<RunResult | undefined>;
  /** What is installed on the computer to build and run with, as lines for the instructor. */
  tools?: () => Promise<string[]>;
  /** How much the model can take in at once, in tokens. What it is shown is kept well within it. */
  contextSize?: () => number;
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
  /** The steps of the project, when the instructor has laid them out. */
  plan?: Plan;
}

/**
 * One request for a reply. `remember` is what later turns are told the learner said, when
 * that is shorter than `text`. `picture` is a picture they sent with it. `runIt` builds
 * and runs the program first, when there is a way to: the work is then looked at as it
 * really is. `hint` marks a turn that only asks for a hint, which does not start a new step.
 */
type Turn = { kind: 'say' | 'review'; text: string; remember?: string; picture?: Picture; runIt?: boolean; hint?: boolean };

/** The most of earlier turns that is kept, in characters: about six thousand tokens. The goal and the plan are not kept here; they go with every request. */
const HISTORY_CHARS = 24_000;
/** The least of an earlier turn that is kept, so that the last exchange is never cut. */
const HISTORY_MIN_MESSAGES = 4;
/** A message of the history is cut to this, so that one long reply does not take the whole room. */
const MESSAGE_CHARS = 4_000;
/** How much of the files is shown at the most when a request turns out too long for the model, as a share of the budget. */
const LEAST_SHOWN = 0.12;

const NEXT_STEP = 'I have finished this step. What is the next one?';
const BLOCK_ONLY = 'Your reply had no `brain` block at its end, so nothing could be marked in the learner\'s code. Send that block now, and nothing else: the JSON with "hints" for each place the step changes, with "plan" and "run". For each hint, "spots"[0] is the line the change hangs on, with its "text" copied from a line that is in the file already (never the new line), and "where" saying whether the change is "on" that line, or a new line "above" or "below" it. The new line\'s own words go in "title".';

/**
 * How much of a hint the learner asks for, in three presses. The first points the way,
 * the second says what is the matter, and the third says exactly what to change. The
 * learner types it all themselves.
 */
const HINTS = [
  {
    label: 'I need a hint',
    ask: 'The learner is stuck on the current step and asks for a hint. Point at the place in the code and say what to look for there. Do not say yet what is wrong, and do not write the code.',
  },
  {
    label: 'A clearer hint',
    ask: 'The learner is still stuck, and asks for a clearer hint. Say in plain words what is wrong or missing, and what should happen instead. Still do not write the lines.',
  },
  {
    label: 'Tell me exactly what to change',
    ask: 'The learner is completely stuck, and asks you to say exactly what to change. Give the change as numbered steps: which file, which line, what to remove and what to type, one line at a time. The learner types it themselves. Then say what each new line does, and how to check it.',
  },
] as const;

const CHECK = 'The learner asks you to check their work. Look at the files, at anything under <run> and <terminal>, and at any picture. Start with what is right, then anything that is wrong and how to fix it, then give the next step.';
const EDITED = 'The learner edited {files} since your last reply. Look at what changed, at anything under <run> and <terminal>, and at any picture. The learner may be in the middle of a step: if so, say what is done so far and what is left, without calling the unfinished part a mistake. Otherwise start with what is right, then anything that is wrong and how to fix it, then give the next step.';
export const FIRST_LOOK = 'The learner has not said what they want to build, and has asked you to check their work. Look at <files>, at anything under <run>, and at any picture. Say in one or two sentences what the code does as it stands and anything that stands out, without writing code. Then ask what they want to build or change.';
export const SAY_THE_GOAL_FIRST = 'First say what you want to build. Type it in the box below and press Enter, and I will guide you through it one small step at a time.';
export const CANNOT_SEE = 'This model cannot look at pictures, so the instructor goes by your code and what the program printed. If something on the screen looks wrong to you, tell it what you see.';
export const RESTORED = 'This is where the conversation stood. The hints are not on screen any more: choose **Check my work** and they come back.';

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
  /** How many hints the learner has asked for on the step in hand. */
  private hintsGiven = 0;
  private running: { generation: number; controller: AbortController } | undefined;
  private queued: Turn[] = [];
  private generation = 0;
  /** False once the model has shown that it cannot take pictures. */
  private showsPictures = true;
  /** How the instructor last said to build and run the work. It is run before the work is looked at. */
  private lastRun: RunSpec | undefined;
  /** The steps of the project, as the instructor last laid them out. */
  private plan: Plan | undefined;
  /** The rules the model is given, with what is on the computer added once it is known. */
  private rules: string = INSTRUCTOR_PROMPT;
  private askingTools: Promise<void> | undefined;
  private lastReplySeen = '';
  private lastBlockSeen = '';
  /** How much of the files is shown, as a share of the budget. It is halved each time a request turns out too long for the model. */
  private shrink = 1;
  /** Files the instructor has asked to see whole, for its next request only. */
  private askedFor: string[] = [];

  /** How much of the files to show, and which of them to show whole. */
  private view(): Choice {
    const room = Math.min(MAX_TOTAL_CHARS, (this.ports.contextSize?.() || 128_000) * 2);
    return { budget: Math.round(room * this.shrink), whole: this.askedFor };
  }

  constructor(private readonly ports: TeacherPorts) {}

  /** Whether a lesson is under way. */
  get active(): boolean {
    return this.started;
  }

  /** How the instructor last said to build and run the work, when it has said. */
  get howToRun(): RunSpec | undefined {
    return this.lastRun;
  }

  /** The steps of the project, when the instructor has laid them out. */
  get project(): Plan | undefined {
    return this.plan;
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

  /** The model's latest reply exactly as it came, for anyone looking into what the model does. */
  get lastReply(): string {
    return this.lastReplySeen;
  }

  /** The block the model sent when it was asked for the block alone, the last time that happened. */
  get lastBlock(): string {
    return this.lastBlockSeen;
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
      text: `This is what I want to build: ${words}. Lay out the steps of the project, then give me the first one.`,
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
        text: `This is what I want to build: ${words}. Lay out the steps of the project, then give me the next one.`,
        remember: `This is what I want to build: ${words}.`,
        picture,
      });
    }
    return this.run({ kind: 'say', text: words, picture });
  }

  nextStep(): Promise<void> {
    return this.askFor('Next step', NEXT_STEP);
  }

  /**
   * Asks for a hint on the step in hand. Each press asks for more than the last, up to
   * the exact change; the count starts again with each new step.
   */
  hint(): Promise<void> {
    const level = Math.min(this.hintsGiven, HINTS.length - 1);
    // Past the last press there is no more to say, so the count stops there.
    this.hintsGiven = level + (this.hintsGiven < HINTS.length - 1 ? 1 : 0);
    return this.askFor(HINTS[level].label, HINTS[level].ask, true);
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
    return this.run({ kind: 'review', text: CHECK, runIt: true });
  }

  /**
   * Looks at the work without being asked, after an edit or a command. The program is run
   * first when there is a way to: there is then one reply for each change, and it is about
   * what the program really did.
   */
  reviewAutomatically(text: string): Promise<void> {
    if (!this.started) {
      return Promise.resolve();
    }
    return this.run({ kind: 'review', text, runIt: true });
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
    this.hintsGiven = 0;
    this.showsPictures = true;
    this.lastRun = undefined;
    this.plan = undefined;
    this.shrink = 1;
    this.askedFor = [];
    this.ports.chat.reset('');
    this.ports.chat.plan(undefined);
    this.ports.chat.step(undefined);
    this.ports.chat.hint(0);
    this.ports.chat.status('idle', 'Ready. Type what you want to build');
    this.changed();
  }

  save(): LessonState {
    return {
      goal: this.goal,
      history: this.history,
      turns: this.turns,
      hintsSoFar: this.hintsSoFar,
      ...(this.lastRun ? { run: this.lastRun } : {}),
      ...(this.plan ? { plan: this.plan } : {}),
    };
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
    // What was saved may hold the same decision more than once, in other words: it comes back said once.
    this.plan = keepPlan(undefined, readPlan(state.plan));
    this.ports.chat.show(this.goal, this.history.flatMap((message) => {
      // What was sent for a turn may have been Brain's own note (a press of a button, a look after an edit): the
      // learner is shown the press or the edit, never the note.
      const content = textOf(message.content);
      return [{ role: message.role, content: message.role === 'user' ? shownToLearner(content) : content }];
    }));
    this.ports.chat.plan(this.plan);
    this.ports.chat.hint(0);
    this.ports.chat.note(RESTORED);
    this.ports.chat.status('idle');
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
    this.hintsGiven = 0;
    this.queued = [];
    this.lastRun = undefined;
    this.plan = undefined;
    this.shrink = 1;
    this.askedFor = [];
    this.ports.chat.plan(undefined);
    this.ports.chat.step(undefined);
    // The model may have been changed since the last lesson, so it is given a chance to see again.
    this.showsPictures = true;
  }

  private askFor(label: string, words: string, hint = false): Promise<void> {
    if (!this.started) {
      this.ports.chat.note(SAY_THE_GOAL_FIRST);
      return Promise.resolve();
    }
    this.ports.chat.learner(label, true);
    return this.run({ kind: 'say', text: words, hint });
  }

  private async run(input: Turn): Promise<void> {
    if (this.running) {
      // One of each kind is kept, so that a burst of edits leads to one look, not ten.
      this.queued = [...this.queued.filter((turn) => turn.kind !== input.kind), input];
      return;
    }
    // A reply that is not a hint is a new step, and the hints start over for it.
    if (!input.hint) {
      this.hintsGiven = 0;
    }
    this.ports.chat.hint(this.hintsGiven);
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
        // The work is looked at as it really is: the program is built and run first.
        this.ports.chat.status('thinking', 'Running your program');
        result = await this.ports.run(this.lastRun, controller.signal);
        if (overtaken()) {
          return;
        }
        if (result) {
          this.ports.chat.ran(cardOf(result));
        }
      }
      let snapshot = await this.ports.snapshot(this.view());
      if (overtaken()) {
        return;
      }
      const seen: TurnInput = { text: input.text, snapshot, onScreen: this.ports.onScreen(), run: result };
      const pictures = this.showsPictures ? await this.look(snapshot, controller.signal, result) : [];
      if (overtaken()) {
        return;
      }
      /** The rules, and with them the project as it stands. The goal is in every request, so it is never lost. */
      const rules = (): string => `${this.rules}\n\n${renderProject(this.goal, this.plan)}`;
      const askOnce = (content: ChatMessage['content']): Promise<string> => {
        // The learner may have pressed Stop while the work was being looked at.
        if (controller.signal.aborted) {
          return Promise.reject(new DOMException('Stopped.', 'AbortError'));
        }
        const request: ChatMessage[] = [
          { role: 'system', content: rules() },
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
      /**
       * Asks once; and, when more was sent than the model can take in at once, asks again
       * with less of the files shown, until it fits.
       */
      const askFitting = async (build: (seen: TurnInput) => ChatMessage['content']): Promise<string> => {
        for (let attempt = 0; ; attempt++) {
          try {
            return await askOnce(build(seen));
          } catch (error) {
            if (attempt >= 3 || overtaken() || !isTooLong(error)) {
              throw error;
            }
            this.shrink = Math.max(LEAST_SHOWN, this.shrink / 2);
            console.warn(`Brain: more was sent than the model can take in. Asking again with ${Math.round(this.shrink * 100)}% of the files.`);
            this.ports.chat.status('thinking', 'Showing the instructor less of the project, and asking again');
            seen.snapshot = snapshot = await this.ports.snapshot(this.view());
            if (overtaken()) {
              throw error;
            }
          }
        }
      };
      const withPictures = learnerContent({ ...seen, pictures, sent: input.picture });
      try {
        raw = await askFitting(() => withPictures);
      } catch (error) {
        // A model that cannot see refuses the pictures. It is asked the same thing without
        // them, and shown no more of them for the rest of the lesson.
        if (overtaken() || typeof withPictures === 'string' || !refusesPictures(error)) {
          throw error;
        }
        this.showsPictures = false;
        this.ports.chat.note(CANNOT_SEE);
        raw = await askFitting((current) => learnerContent(current));
      }
      if (overtaken()) {
        return;
      }
      this.lastReplySeen = raw;
      let reply = parseReply(raw, this.hintsSoFar + 1);
      if (reply.show && reply.show.length > 0 && reply.hints.length === 0) {
        // The instructor asked to see some files whole before it answers. They are shown, and it is asked again.
        this.askedFor = reply.show;
        seen.snapshot = snapshot = await this.ports.snapshot(this.view());
        if (overtaken()) {
          return;
        }
        this.ports.chat.status('thinking', 'Reading the files it asked for');
        const asked = reply.show.join(', ');
        raw = await askFitting((current) => learnerContent({
          ...current,
          text: `${current.text}\n\n(You asked to see ${asked}. They are in <files> now, marked "shown whole, as you asked". Give your reply now.)`,
        }));
        this.askedFor = [];
        if (overtaken()) {
          return;
        }
        this.lastReplySeen = raw;
        reply = parseReply(raw, this.hintsSoFar + 1);
      }
      if (!reply.hadBlock && reply.text.trim()) {
        // The reply came without the block that marks the places of its changes, so nothing
        // could be pinned. The words stand, and the block is asked for on its own.
        console.warn('Brain: a reply came without its block; asking for the block alone.');
        this.ports.chat.status('thinking', 'Marking the places in your code');
        const again = await this.ports.ask([
          { role: 'system', content: rules() },
          ...this.history,
          { role: 'user', content: input.remember ?? input.text },
          { role: 'assistant', content: raw },
          { role: 'user', content: BLOCK_ONLY },
        ], () => {}, controller.signal);
        const block = parseReply(again, this.hintsSoFar + 1);
        this.lastBlockSeen = again;
        if (overtaken()) {
          return;
        }
        if (block.hadBlock) {
          reply = { ...reply, hints: block.hints, run: block.run ?? reply.run, plan: block.plan ?? reply.plan, warnings: [...reply.warnings, ...block.warnings] };
        } else {
          reply.warnings.push('The reply had no block that marks the places, and none came when it was asked for.');
        }
      }
      if (reply.hints.length > 0 && explanationsMissing(reply.text)) {
        // A step with lines to type came with nothing about them, and to a beginner that part is the step. It is asked for on its own.
        console.warn('Brain: a step came with nothing about its new lines; asking for that part.');
        this.ports.chat.status('thinking', 'Asking the instructor what the new lines mean');
        const said = await this.ports.ask([
          { role: 'system', content: rules() },
          ...this.history,
          { role: 'user', content: input.remember ?? input.text },
          { role: 'assistant', content: raw },
          { role: 'user', content: EXPLANATIONS_ONLY },
        ], () => {}, controller.signal);
        if (overtaken()) {
          return;
        }
        const part = explanationsIn(parseReply(said).text);
        if (part) {
          reply = { ...reply, text: withExplanations(reply.text, part) };
        } else {
          reply.warnings.push('The step said nothing about its new lines, and nothing came when that part was asked for.');
        }
      }
      if (reply.hints.length === 0) {
        // Nothing to pin is worth knowing about: a step with no marks has nothing to point at.
        console.warn(`Brain: the reply pinned no hint. ${reply.warnings.join(' ')}`);
      }
      this.hintsSoFar += reply.hints.length;
      // A step takes the screen for itself. An answer to a question or a hint is said beside the step in hand, and the step's markers stay.
      const role = stepRole(reply, input.hint === true);
      const lesson = await this.ports.pin(reply.hints, role);
      if (overtaken()) {
        return;
      }
      for (const warning of reply.warnings) {
        console.warn(`Brain: ${warning}`);
      }
      if (reply.run) {
        this.lastRun = reply.run;
      }
      // A reply that brings no plan leaves the steps of the project as they were: a hint, or a check, does not redraw them.
      this.plan = keepPlan(this.plan, reply.plan);
      // The step in hand is also read from the reply's own words ("Step 3: …"), since a model that gives the next
      // step does not always say so in the plan.
      this.plan = withStepInHand(this.plan, reply.text);
      this.ports.chat.plan(this.plan);
      // What the learner is to do now stays at the top of the panel until the next step; when the project is finished, it goes.
      const finished = this.plan !== undefined && this.plan.done >= this.plan.steps.length;
      if (role === 'step') {
        this.ports.chat.step(stepIn(reply, lesson));
      } else if (finished) {
        this.ports.chat.step(undefined);
      }
      this.history = trimHistory([
        ...this.history,
        { role: 'user', content: input.remember ?? input.text },
        { role: 'assistant', content: reply.text },
      ]);
      this.turns += 1;
      this.ports.chat.end(id, {
        text: reply.text,
        // A step's places are named on its card at the top of the panel, which stays; cards under the reply would only say it twice, and scroll away. Something said beside the step keeps its cards.
        hints: role === 'step' ? [] : [...lesson.hints.map(toCard), ...lesson.lost.map(toWaitingCard)],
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
        this.ports.chat.status('idle');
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

/** What the learner is told after an edit, with the names of the files that changed. */
export function wordsForAnEdit(files: readonly string[]): string {
  return EDITED.replace('{files}', files.join(', '));
}

/** How a run is shown in the conversation: the commands, how each ended, and the last of what was printed. */
function cardOf(result: RunResult): RunCard {
  const last = [...result.steps].reverse().find((step) => step.output.trim());
  const lines = (last?.output ?? '').trimEnd().split('\n');
  return {
    steps: result.steps.map((step) => ({ command: step.command, ...(step.exitCode !== undefined ? { exitCode: step.exitCode } : {}), ...(step.stopped ? { stopped: true } : {}) })),
    output: lines.slice(-RUN_CARD_LINES).join('\n'),
    ...(result.problem ? { problem: result.problem } : {}),
    ...(result.saved ? { saved: true } : {}),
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
  return { id: hint.id, kind: hint.kind, title: hint.title, body: hint.body, file: hint.pin.file, line: hint.markerLine, where: hint.where };
}

/** A hint that could not be placed: one about a file or a line the learner has yet to write. Its words are still the instruction. */
function toWaitingCard(hint: LostHint): HintCard {
  const card: HintCard = { id: hint.id, kind: hint.kind, title: hint.title, body: hint.body, file: hint.file };
  if (hint.newFile) {
    card.newFile = true;
  } else if (hint.missingFile) {
    card.reason = `Nothing can be marked until "${hint.file}" exists.`;
  } else {
    card.reason = `This is about a line that is not in ${hint.file} right now. It is marked on its line as soon as the line is there.`;
  }
  return card;
}

/**
 * The most recent turns, kept from the end until the room for them is used: the last few
 * exchanges always, and as many more as fit. What was decided earlier is not lost with
 * them, since the goal and the plan go with every request, and the learner's decisions
 * are kept in the plan.
 */
function trimHistory(history: ChatMessage[]): ChatMessage[] {
  const clipped = history.map((message) =>
    typeof message.content === 'string' && message.content.length > MESSAGE_CHARS
      ? { ...message, content: `${message.content.slice(0, MESSAGE_CHARS)}...` }
      : message);
  const kept: ChatMessage[] = [];
  let used = 0;
  for (const message of [...clipped].reverse()) {
    const size = textOf(message.content).length;
    if (kept.length >= HISTORY_MIN_MESSAGES && used + size > HISTORY_CHARS) {
      break;
    }
    kept.push(message);
    used += size;
  }
  return kept.reverse();
}

/** A picture as a page can show it: inside its own address. */
export function dataAddress(picture: Picture): string {
  return `data:${picture.mime};base64,${picture.base64}`;
}

/**
 * What the panel shows for a turn of a restored conversation, when what was sent to the
 * model for it was Brain's own note rather than the learner's words: the press of a
 * button is shown as that press, and a look after an edit as the edit. Without this, the
 * learner would come back to find the instructor's instructions shown as their own words.
 */
export function shownToLearner(sent: string): string {
  const file = /^The learner (?:edited (.+?) since your last reply|ran `([^`]+)` in the terminal\.)/.exec(sent);
  const shown = file?.[1] ? `(edited ${file[1]})` : file?.[2] ? `(ran ${file[2]})` : undefined;
  const presses: [RegExp, string][] = [
    [/^The learner asks you to check their work\./, 'Check my work'],
    [/^The learner has not said what they want to build, and has asked you to check their work\./, 'Check my work'],
    [/^I have finished this step\./, 'Next step'],
    [/^The learner is stuck on the current step and asks for a hint\./, 'I need a hint'],
    [/^The learner is still stuck, and asks for a clearer hint\./, 'A clearer hint'],
    [/^The learner is completely stuck, and asks you to say exactly what to change\./, 'Tell me exactly what to change'],
  ];
  return presses.find(([pattern]) => pattern.test(sent))?.[1] ?? shown ?? sent;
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
