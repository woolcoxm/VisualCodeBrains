/**
 * The steps of what the learner is building, as the instructor lays them out and keeps
 * them up to date. It is shown at the top of the panel as a list to work through, and
 * sent to the instructor with every reply, so that the goal is never lost however long
 * the project goes on.
 */
export interface Plan {
  /** The steps, in order, each in a few words: "Create the file and an empty list". */
  steps: string[];
  /** How many of the steps at the front are finished. The next one is the step in hand. */
  done: number;
  /** What the learner has asked for along the way, which later steps have to respect: "The walls are red". Nothing, until something is asked for. */
  decisions?: string[];
}

/** The most steps and decisions a plan is allowed, and the longest each may be written. */
const MAX_STEPS = 80;
const MAX_DECISIONS = 40;
const MAX_STEP_CHARS = 120;
const MAX_DECISION_CHARS = 200;

/** A list of words out of what a model wrote, each trimmed and not too long. */
function wordsOf(value: unknown, length: number): string[] {
  const source = Array.isArray(value) ? value : [];
  return source.flatMap((item) => {
    const text = typeof item === 'string' ? item : typeof item === 'object' && item !== null ? (item as { title?: unknown }).title : undefined;
    return typeof text === 'string' && text.trim() ? [text.trim().replace(/\s+/g, ' ').slice(0, length)] : [];
  });
}

/** Reads a plan out of the block that carries the hints, leaving out anything that is not a list of steps. */
export function readPlan(value: unknown): Plan | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const source = Array.isArray(record.steps) ? record.steps : Array.isArray(record) ? record : [];
  const steps = wordsOf(source, MAX_STEP_CHARS);
  // No steps is no plan, and a list too long to be the steps of one project is not taken for one.
  if (steps.length === 0 || steps.length > MAX_STEPS) {
    return undefined;
  }
  const done = typeof record.done === 'number' && Number.isFinite(record.done) ? Math.min(steps.length, Math.max(0, Math.floor(record.done))) : 0;
  const decisions = wordsOf(record.decisions, MAX_DECISION_CHARS).slice(0, MAX_DECISIONS);
  return { steps, done, decisions };
}

/** The step in hand: the first one that is not finished. */
export function stepInHand(plan: Plan): string | undefined {
  return plan.steps[plan.done];
}

/** A decision as it is compared with the others: spacing, case and a full stop do not make it a different one. */
const sameDecision = (decision: string): string => decision.toLowerCase().replace(/[\s.]+/g, ' ').trim();

/** The small words that say nothing about what a decision is about. */
const STOP_WORDS = new Set(['the', 'a', 'an', 'is', 'are', 'and', 'or', 'to', 'of', 'in', 'on', 'at', 'with', 'for', 'by', 'as', 'use', 'used', 'will', 'be', 'it', 'its', 'that', 'this']);

/** The words that carry a decision's meaning, with the case and punctuation taken off. */
const wordsCarrying = (decision: string): Set<string> =>
  new Set(decision.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((word) => word && !STOP_WORDS.has(word)));

/** The words a decision is about, without its numbers. */
const says = (decision: string): Set<string> => new Set([...wordsCarrying(decision)].filter((word) => !/\d/.test(word)));

/** The numbers in a decision, in order. */
const nums = (decision: string): string => [...wordsCarrying(decision)].filter((word) => /\d/.test(word)).sort().join(' ');

/**
 * Whether two decisions are the same decision, said in other words: the same words,
 * or one saying everything the other says and more; or the same words with different
 * numbers in it, which is a newer value for the same thing.
 */
function reworded(one: string, other: string): boolean {
  const a = says(one);
  const b = says(other);
  const within = (inner: Set<string>, outer: Set<string>): boolean => inner.size >= 2 && [...inner].every((word) => outer.has(word));
  const sameWords = a.size === b.size && [...a].every((word) => b.has(word));
  const numbersOfOne = nums(one);
  const numbersOfOther = nums(other);
  const newerValue = sameWords && numbersOfOne !== '' && numbersOfOther !== '' && numbersOfOne !== numbersOfOther;
  return within(a, b) || within(b, a) || newerValue;
}

/** Whether a newer decision says less than an older one it restates, and has the same numbers. */
const narrower = (older: string, newer: string): boolean => {
  const old = says(older);
  const fresh = says(newer);
  return old.size > fresh.size && [...fresh].every((word) => old.has(word)) && nums(older) === nums(newer);
};

/**
 * The decisions as they stand after a new list arrives: a decision that restates an
 * earlier one in other words takes its place, so that "the window is 640 by 480" gives
 * way to "the window is 800 by 600" instead of standing beside it. When the list is full,
 * the newest are kept, since they are the ones later steps must respect.
 */
export function decisionsAfter(previous: readonly string[], next: readonly string[]): string[] {
  const kept = [...previous];
  for (const decision of next) {
    // The earlier ones it restates: the first gives way and takes its place, and any other that said the same thing goes.
    const alike = kept.flatMap((old, at) => (sameDecision(old) === sameDecision(decision) || reworded(old, decision) ? [at] : []));
    if (alike.length === 0) {
      kept.push(decision);
      continue;
    }
    // Among several, one that says more than the new one stays, since the new one says nothing it does not.
    const richer = (at: number): boolean => alike.length > 1 && narrower(kept[at] as string, decision);
    const changed = alike.filter((at) => !richer(at));
    if (changed.length === 0) {
      continue;
    }
    kept[changed[0] as number] = decision;
    for (const at of changed.slice(1).reverse()) {
      kept.splice(at, 1);
    }
  }
  return kept.slice(-MAX_DECISIONS);
}

/**
 * Keeps a plan from one reply to the next when a reply brings none: a hint or a check
 * does not redraw the whole project. A new plan replaces the steps, but the decisions are
 * only ever added to, never dropped: what the learner asked for in step 3 still holds in
 * step 30, unless a later decision restates it or gives a newer value, which takes its place.
 */
export function keepPlan(previous: Plan | undefined, next: Plan | undefined): Plan | undefined {
  if (!next) {
    return previous;
  }
  // The decisions come together once, so that a list with the same thing said twice is said once, whether it is
  // the model's own doing or a lesson saved before it could be tidied.
  const decisions = decisionsAfter(previous?.decisions ?? [], next.decisions ?? []);
  const own = next.decisions ?? [];
  const unchanged = decisions.length === own.length && decisions.every((decision, index) => decision === own[index]);
  return unchanged ? next : { ...next, decisions };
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
  return done === plan.done ? plan : { ...plan, done };
}

/** How far the learner has got, in a few words: "Step 3 of 6", or that the project is finished. */
export function progressOf(plan: Plan): string {
  if (plan.done >= plan.steps.length) {
    return `Finished: all ${plan.steps.length} steps done`;
  }
  return `Step ${plan.done + 1} of ${plan.steps.length}`;
}

/**
 * The project as the instructor is told it stands at the start of every reply: what is
 * being built, the steps, and what the learner has decided along the way.
 */
export function renderProject(goal: string, plan: Plan | undefined): string {
  const out = ['<project>'];
  out.push(goal ? `What the learner is building: ${goal}` : 'The learner has not said what they want to build yet.');
  if (!plan) {
    out.push('The steps have not been laid out yet.');
  } else {
    out.push('The steps, as you laid them out:');
    plan.steps.forEach((step, index) => {
      out.push(`${index + 1}. [${index < plan.done ? 'done' : index === plan.done ? 'in hand' : 'to do'}] ${step}`);
    });
    const decisions = plan.decisions ?? [];
    if (decisions.length > 0) {
      out.push('What the learner has asked for along the way, which later steps must respect:');
      decisions.forEach((decision) => out.push(`- ${decision}`));
    }
  }
  out.push('</project>');
  return out.join('\n');
}
