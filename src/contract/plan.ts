/**
 * The steps of what the learner is building, as the instructor lays them out and keeps
 * them up to date. It is shown at the top of the panel as a list to work through, so
 * that the goal is never lost however long the project goes on.
 */
export interface Plan {
  /** The steps, in order, each in a few words: "Create the file and an empty list". */
  steps: string[];
  /** How many of the steps at the front are finished. The next one is the step in hand. */
  done: number;
}

/** The most steps a plan is allowed, and the longest each may be written. */
const MAX_STEPS = 40;
const MAX_STEP_CHARS = 120;

/** Reads a plan out of the block that carries the hints, leaving out anything that is not a list of steps. */
export function readPlan(value: unknown): Plan | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const source = Array.isArray(record.steps) ? record.steps : Array.isArray(record) ? record : [];
  const steps = source.flatMap((step) => {
    const text = (typeof step === 'string' ? step : typeof step === 'object' && step !== null ? (step as { title?: unknown }).title : undefined);
    return typeof text === 'string' && text.trim() ? [text.trim().replace(/\s+/g, ' ').slice(0, MAX_STEP_CHARS)] : [];
  });
  if (steps.length === 0 || steps.length > MAX_STEPS) {
    return undefined;
  }
  const done = typeof record.done === 'number' && Number.isFinite(record.done) ? Math.min(steps.length, Math.max(0, Math.floor(record.done))) : 0;
  return { steps, done };
}

/** The step in hand: the first one that is not finished. */
export function stepInHand(plan: Plan): string | undefined {
  return plan.steps[plan.done];
}

/** Keeps a plan from one reply to the next when a reply brings none: a hint or a check does not redraw the whole project. */
export function keepPlan(previous: Plan | undefined, next: Plan | undefined): Plan | undefined {
  return next ?? previous;
}

/** A step announced in a reply, such as "## Step 3: Make it fall" or "**Step 2 of 5**". */
const ANNOUNCED_STEP = /^[ \t]*(?:#{1,6}[ \t]+|\*\*)?[ \t]*step[ \t]+(\d+)\b/im;

/**
 * The step in hand, as the reply itself announces it. A model that gives the next step
 * does not always keep the count in the plan up to date, so its own heading is read too.
 * The count only ever goes forward, and never past the last step.
 */
export function withStepInHand(plan: Plan | undefined, reply: string): Plan | undefined {
  const said = ANNOUNCED_STEP.exec(reply.slice(0, 400));
  const step = said ? Number(said[1]) : NaN;
  if (!plan || !Number.isFinite(step)) {
    return plan;
  }
  const done = Math.min(plan.steps.length, Math.max(plan.done, step - 1));
  return done === plan.done ? plan : { steps: plan.steps, done };
}

/** How far the learner has got, in a few words: "Step 3 of 6", or that the project is finished. */
export function progressOf(plan: Plan): string {
  if (plan.done >= plan.steps.length) {
    return `Finished: all ${plan.steps.length} steps done`;
  }
  return `Step ${plan.done + 1} of ${plan.steps.length}`;
}
