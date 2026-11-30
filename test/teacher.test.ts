import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatPort, ChatStatus, RunCard, StepCard, Thinking, TurnResult } from '../src/contract/chat';
import type { Plan } from '../src/contract/plan';
import { resolveLesson } from '../src/contract/resolve';
import type { HintSpec, PinRole } from '../src/contract/types';
import type { Snapshot } from '../src/instructor/context';
import { ModelError, textOf, type ChatMessage, type ContentPart, type Picture } from '../src/instructor/model';
import { INSTRUCTOR_PROMPT } from '../src/instructor/prompt';
import { sentPicture, shownToLearner, Teacher, wordsForAnEdit, type AskModel, type LessonState, type TeacherPorts } from '../src/instructor/teacher';
import type { RunSpec } from '../src/instructor/protocol';
import type { RunResult } from '../src/instructor/runner';
import { Screen } from '../src/instructor/screen';
import type { ShownPicture } from '../src/instructor/vision';

const CODE = ['const fs = require("fs");', '', 'function saveTodos(todos) {', '  const text = JSON.stringify(todos);', '}', '', 'saveTodos(todos);'];
const SNAPSHOT: Snapshot = {
  files: [{ path: 'sample/todo.js', lines: CODE, open: true, changed: false, truncated: false }],
  omitted: [],
  terminal: [],
  changes: [],
};
const GOAL = 'A to-do list that saves to a file';
const reply = (text: string, hints: unknown[]): string => `${text}\n\n\`\`\`brain\n${JSON.stringify({ hints })}\n\`\`\``;

/** A stand-in for the conversation panel that only remembers what it was told. */
class FakeChat implements ChatPort {
  resets: string[] = [];
  goals: string[] = [];
  shown: (readonly { role: string; content: string }[])[] = [];
  notes: string[] = [];
  learners: { text: string; action: boolean; picture?: string }[] = [];
  ends: TurnResult[] = [];
  /** Each run of the program as it was shown in the conversation. */
  runs: RunCard[] = [];
  /** The model's private thinking as it was shown, each time more of it had come. */
  thinks: { id: string; thought: Thinking }[] = [];
  statuses: ChatStatus[] = [];
  /** What was said while thinking, such as that the page is being looked at. */
  statusTexts: string[] = [];
  streams: string[] = [];
  /** The steps of the project as they were last shown. */
  plans: (Plan | undefined)[] = [];
  /** How many hints the learner had been given, each time the button was named. */
  hints: number[] = [];

  reset(goal: string): void { this.resets.push(goal); }
  setGoal(goal: string): void { this.goals.push(goal); }
  show(_goal: string, history: readonly { role: string; content: string }[]): void { this.shown.push(history); }
  note(text: string): void { this.notes.push(text); }
  learner(text: string, action = false, picture?: string): void {
    this.learners.push(picture ? { text, action, picture } : { text, action });
  }
  begin(): string { return 'reply'; }
  think(id: string, thought: Thinking): void { this.thinks.push({ id, thought }); }
  stream(_id: string, markdown: string): void { this.streams.push(markdown); }
  end(_id: string, result: TurnResult): void { this.ends.push(result); }
  status(state: ChatStatus, text?: string): void { this.statuses.push(state); this.statusTexts.push(text ?? ''); }
  ran(run: RunCard): void { this.runs.push(run); }
  plan(plan: Plan | undefined): void { this.plans.push(plan); }
  hint(level: number): void { this.hints.push(level); }
  /** The step shown at the top of the panel, each time it was set or cleared. */
  steps: (StepCard | undefined)[] = [];
  /** How the places of the step were last named. */
  placesAt: { id: string; line?: number }[][] = [];
  nudges: boolean[] = [];
  step(card: StepCard | undefined): void { this.steps.push(card); }
  places(places: { id: string; line?: number }[]): void { this.placesAt.push(places); }
  nudge(on: boolean): void { this.nudges.push(on); }
}

/** A stand-in for what happens when the program is run, and for what is installed: both only remember and answer. */
function harness(ask: AskModel, look?: TeacherPorts['look'], run?: TeacherPorts['run'], tools?: TeacherPorts['tools']) {
  const chat = new FakeChat();
  const pinned: HintSpec[][] = [];
  /** How each reply's hints were pinned: as the step, or beside it. */
  const roles: (PinRole | undefined)[] = [];
  const teacher = new Teacher({
    ask,
    snapshot: async () => SNAPSHOT,
    look,
    run,
    tools,
    onScreen: () => [],
    pin: async (hints, role) => {
      pinned.push(hints);
      roles.push(role);
      return resolveLesson({ title: 'Lesson', hints }, (file) => (file === 'sample/todo.js' ? CODE : undefined));
    },
    chat,
  });
  return { teacher, chat, pinned, roles };
}

function deferred(): { promise: Promise<string>; resolve: (text: string) => void } {
  let resolve!: (text: string) => void;
  const promise = new Promise<string>((done) => { resolve = done; });
  return { promise, resolve };
}

test('a goal becomes the first request, and the reply\'s hints are pinned and shown', async () => {
  const requests: ChatMessage[][] = [];
  const full = reply('Step 1 of about 5: create **storage.js**. What does a module need to export?', [
    { kind: 'task', title: 'Move saving out', body: 'Cut this function.', spots: [{ file: 'sample/todo.js', text: 'saveTodos(todos);', token: 'saveTodos' }] },
  ]);
  const { teacher, chat, pinned } = harness(async (messages, onText) => {
    requests.push(messages);
    onText(full.slice(0, 30));
    onText(full.slice(30));
    return full;
  });
  const saved: ({ goal: string } | undefined)[] = [];
  teacher.onChanged = (state) => saved.push(state);

  await teacher.start(GOAL);

  assert.equal(requests.length, 1);
  const [system, sent] = requests[0];
  assert.equal(system.role, 'system');
  assert.ok(String(system.content).startsWith(INSTRUCTOR_PROMPT), 'the rules come first');
  assert.match(String(system.content), /\n\n<tools on this computer>\n\(Brain could not find out what is installed\.\)\n<\/tools on this computer>\n\n<project>\nWhat the learner is building: A to-do list that saves to a file\nThe steps have not been laid out yet\.\n<\/project>$/,
    'with what is on the computer after them, and then the project as it stands');
  assert.equal(sent.role, 'user');
  const shown = textOf(sent.content);
  assert.match(shown, /<learner>\nThis is what I want to build: A to-do list that saves to a file\./);
  assert.match(shown, /<hints_on_screen>\nNo hints are on screen\./);
  assert.match(shown, /<files>\n--- sample\/todo\.js \(7 lines; open in the editor\) ---\n   1\|const fs = require\("fs"\);/);
  assert.doesNotMatch(shown, /<picture/, 'no picture was taken, so none is mentioned');
  assert.equal(pinned.length, 1);
  assert.equal(pinned[0][0].id, 'hint-1');
  assert.deepEqual(chat.resets, [GOAL]);
  assert.equal(chat.ends.length, 1);
  assert.equal(chat.ends[0].state, 'done');
  assert.equal(chat.ends[0].text, 'Step 1 of about 5: create **storage.js**. What does a module need to export?');
  assert.equal(chat.steps.at(-1)?.places[0]?.line, 7, "the step's place is named with the line its hint sits on");
  assert.deepEqual(chat.ends[0].hints, [], "a step's places are not said a second time under the reply");
  assert.ok(chat.streams.length >= 2, 'the explanation was shown while it arrived');
  assert.ok(chat.streams.every((text) => !text.includes('brain')), 'but never the part that carries the hints');
  assert.deepEqual(chat.statuses, ['thinking', 'idle']);
  assert.equal(teacher.turnCount, 1);
  assert.equal(teacher.active, true);
  assert.equal(saved[0]?.goal, GOAL);
});

test('a hint about a file that does not exist yet waits on the step instead of being pinned, and keeps its words', async () => {
  const { teacher, chat } = harness(async () => reply('Create `storage.js`.', [
    { kind: 'task', title: 'New file', body: 'Make it.', spots: [{ file: 'storage.js', text: '', where: 'file' }] },
  ]));
  await teacher.start(GOAL);
  const [place] = chat.steps.at(-1)?.places ?? [];
  assert.equal(place?.line, undefined);
  assert.equal(place?.file, 'storage.js');
  assert.equal(place?.newFile, true);
  assert.equal(place?.title, 'New file', 'the instruction is still shown');
  assert.match(chat.steps.at(-1)?.body ?? '', /Make it\./, 'with what to do in it');

  // A hint whose line is not there yet says so, instead of "could not find the line".
  const later = harness(async () => reply('Add a function.', [
    { kind: 'task', title: 'function render()', body: 'Under the loop.', spots: [{ file: 'sample/todo.js', text: 'function render() {' }] },
  ]));
  await later.teacher.start(GOAL);
  assert.match(later.chat.steps.at(-1)?.places[0]?.reason ?? '', /no longer anywhere in sample\/todo\.js/);
});

test('a request that fails is explained, and the lesson goes on', async () => {
  let calls = 0;
  const { teacher, chat } = harness(async () => {
    calls += 1;
    throw new ModelError('The model service refused the request (401).', 401, 'Choose the model again.');
  });
  await teacher.start(GOAL);
  assert.equal(chat.ends[0].state, 'failed');
  assert.match(chat.ends[0].error ?? '', /401/);
  assert.match(chat.ends[0].error ?? '', /Choose the model again\./);
  assert.equal(chat.statuses.at(-1), 'idle');
  assert.equal(teacher.thinking, false);

  await teacher.say('try again');
  assert.equal(calls, 2);
  assert.deepEqual(chat.learners, [{ text: 'try again', action: false }]);
});

test('only the learner\'s words are kept between turns; what can be seen is sent afresh each time', async () => {
  const requests: ChatMessage[][] = [];
  let count = 0;
  const { teacher } = harness(async (messages) => {
    requests.push(messages);
    count += 1;
    return reply(`Reply ${count}`, []);
  });
  await teacher.start(GOAL);
  await teacher.nextStep();
  await teacher.say('why?');

  assert.equal(requests.length, 3);
  assert.deepEqual(requests[1].map((message) => [message.role, textOf(message.content).includes('--- sample/todo.js')]), [
    ['system', false],
    ['user', false],
    ['assistant', false],
    ['user', true],
  ]);
  assert.match(textOf(requests[1][1].content), /^This is what I want to build: A to-do list that saves to a file\.$/);
  assert.equal(textOf(requests[1][2].content), 'Reply 1');
  assert.match(textOf(requests[1][3].content), /I have finished this step\. What is the next one\?/);
  assert.equal(textOf(requests[2][4].content), 'Reply 2');
  assert.match(textOf(requests[2][5].content), /<learner>\nwhy\?/);
  assert.match(textOf(requests[2][5].content), /<files>/, 'the third turn sees the files again');
});

test('the buttons send the words they stand for, and are shown as buttons', async () => {
  const { teacher, chat } = harness(async () => reply('ok', []));
  await teacher.start(GOAL);
  await teacher.check();
  await teacher.hint();
  assert.deepEqual(chat.learners, [{ text: 'Check my work', action: true }, { text: 'I need a hint', action: true }]);
});

test('requests that arrive while the instructor is thinking are held, and bursts of one kind become one', async () => {
  const first = deferred();
  const requests: ChatMessage[][] = [];
  const ask: AskModel = (messages) => {
    requests.push(messages);
    return requests.length === 1 ? first.promise : Promise.resolve(reply('later', []));
  };
  const { teacher } = harness(ask);

  const running = teacher.start(GOAL);
  await Promise.resolve();
  void teacher.say('second');
  void teacher.check();
  void teacher.check();
  void teacher.reviewAutomatically('edited a.js');
  void teacher.say('third');
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(requests.length, 1, 'nothing else is asked while the first reply is being waited for');

  first.resolve(reply('first', []));
  await running;

  assert.equal(requests.length, 3, 'then one look and one say follow');
  const followed = `${textOf(requests[1].at(-1)?.content ?? '')}\n${textOf(requests[2].at(-1)?.content ?? '')}`;
  assert.match(followed, /third/, 'the last thing said, not every thing said');
  assert.match(followed, /edited a\.js/, 'the last thing that happened, not every look asked for');
  assert.doesNotMatch(followed, /check their work/, 'a later look replaces an earlier one that never ran');
});

test('stopping drops the reply being waited for, and the learner can go on', async () => {
  const ask: AskModel = (_messages, _onText, signal) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Stopped.', 'AbortError')), { once: true });
  });
  const { teacher, chat } = harness(ask);
  const running = teacher.start(GOAL);
  await Promise.resolve();
  assert.equal(teacher.thinking, true);

  teacher.interrupt();
  await running;

  assert.equal(chat.ends[0].state, 'stopped');
  assert.equal(chat.ends[0].error, undefined);
  assert.equal(chat.statuses.at(-1), 'idle');
  assert.equal(teacher.turnCount, 0, 'a stopped turn is not a reply');
});

test('ending the lesson forgets it and empties the conversation', async () => {
  const { teacher, chat } = harness(async () => reply('ok', []));
  const saved: ({ goal: string } | undefined)[] = [];
  teacher.onChanged = (state) => saved.push(state);
  await teacher.start(GOAL);
  teacher.end();
  assert.equal(teacher.active, false);
  assert.equal(chat.resets.at(-1), '');
  assert.equal(saved.at(-1), undefined);
});

test('a saved conversation comes back, with a note on how to get the hints again', async () => {
  const { teacher, chat } = harness(async () => reply('ok', []));
  const history: ChatMessage[] = [{ role: 'user', content: 'the goal' }, { role: 'assistant', content: 'step one' }];
  teacher.restore({ goal: GOAL, history, turns: 1, hintsSoFar: 1 });
  assert.equal(teacher.active, true);
  assert.equal(teacher.turnCount, 1);
  assert.deepEqual(chat.shown, [history]);
  assert.match(chat.notes[0], /Check my work/);
  teacher.restore(undefined);
  assert.equal(teacher.active, true, 'nothing to restore leaves the lesson alone');
});

test('a restored conversation shows the learner\'s presses as presses, not the notes Brain sent the model for them', () => {
  assert.equal(shownToLearner('The learner asks you to check their work. Look at the files, at anything under <run> and <terminal>, and at any picture.'), 'Check my work');
  assert.equal(shownToLearner('The learner has not said what they want to build, and has asked you to check their work. Look at <files>.'), 'Check my work');
  assert.equal(shownToLearner('I have finished this step. What is the next one?'), 'Next step');
  assert.equal(shownToLearner('The learner is stuck on the current step and asks for a hint. Point at the place in the code.'), 'I need a hint');
  assert.equal(shownToLearner('The learner is still stuck, and asks for a clearer hint. Say in plain words.'), 'A clearer hint');
  assert.equal(shownToLearner('The learner is completely stuck, and asks you to say exactly what to change. Give the change.'), 'Tell me exactly what to change');
  assert.equal(shownToLearner('The learner edited main.cpp, engine.cpp since your last reply. Look at what changed.'), '(edited main.cpp, engine.cpp)');
  // What the learner really said is kept word for word, even when it begins like a note of Brain's.
  assert.equal(shownToLearner('The learner asks you to check their work, but I typed this myself: why is it red?'), 'The learner asks you to check their work, but I typed this myself: why is it red?',
    'only the whole sentence is a note');
});

test('"Check my work" before any goal begins the lesson with a look at the work', async () => {
  const requests: ChatMessage[][] = [];
  const { teacher, chat } = harness(async (messages) => {
    requests.push(messages);
    return reply('This is a small to-do list. What do you want to add to it?', []);
  });
  assert.equal(teacher.active, false);

  await teacher.check();

  assert.equal(requests.length, 1, 'a look was asked for');
  const asked = textOf(requests[0].at(-1)?.content ?? '');
  assert.match(asked, /has not said what they want to build/);
  assert.match(asked, /--- sample\/todo\.js/, 'the work is shown to the model');
  assert.equal(teacher.active, true, 'the lesson has begun');
  assert.equal(teacher.hasGoal, false);
  assert.deepEqual(chat.learners, [{ text: 'Check my work', action: true }]);
  assert.deepEqual(chat.resets, [''], 'nothing is said to be the goal yet');

  await teacher.say('A way to mark a task as done');

  assert.equal(requests.length, 2);
  assert.match(textOf(requests[1].at(-1)?.content ?? ''), /This is what I want to build: A way to mark a task as done\./);
  assert.match(textOf(requests[1][1].content), /check of the work before saying/, 'the earlier look is remembered');
  assert.equal(teacher.hasGoal, true);
  assert.deepEqual(chat.goals, ['A way to mark a task as done']);
});

test('before any lesson, "Next step" and the hint button say what to do first instead of ignoring the press', async () => {
  let asked = 0;
  const { teacher, chat } = harness(async () => {
    asked += 1;
    return reply('x', []);
  });
  await teacher.nextStep();
  await teacher.hint();
  assert.equal(asked, 0);
  assert.equal(chat.notes.length, 2);
  assert.match(chat.notes[0], /First say what you want to build/);
});

test('a hint comes in three presses, each saying more than the last, and starts over with each new step', async () => {
  const requests: ChatMessage[][] = [];
  const { teacher, chat } = harness(async (messages) => {
    requests.push(messages);
    return reply('A hint.', []);
  });
  await teacher.start(GOAL);
  assert.deepEqual(chat.hints, [0], 'the button asks for a hint');

  await teacher.hint();
  assert.equal(chat.learners.at(-1)?.text, 'I need a hint');
  let asked = textOf(requests[1].at(-1)?.content ?? '');
  assert.match(asked, /asks for a hint\. Point at the place in the code and say what to look for/);
  assert.match(asked, /Do not say yet what is wrong/);
  assert.deepEqual(chat.hints, [0, 1]);

  await teacher.hint();
  assert.equal(chat.learners.at(-1)?.text, 'A clearer hint');
  asked = textOf(requests[2].at(-1)?.content ?? '');
  assert.match(asked, /Say in plain words what is wrong or missing, and what should happen instead/);
  assert.deepEqual(chat.hints.slice(-1), [2]);

  await teacher.hint();
  assert.equal(chat.learners.at(-1)?.text, 'Tell me exactly what to change');
  asked = textOf(requests[3].at(-1)?.content ?? '');
  assert.match(asked, /which file, which line, what to remove and what to type/);
  assert.match(asked, /The learner types it themselves/);

  // A fourth press asks for the exact change again, and goes no further.
  await teacher.hint();
  assert.equal(chat.learners.at(-1)?.text, 'Tell me exactly what to change');

  // Any reply that is not a hint is a new step.
  await teacher.check();
  assert.deepEqual(chat.hints.slice(-2), [2, 0], 'the button asks for a hint again');
});

test('the steps of the project are shown as the instructor lays them out, kept from reply to reply, and saved with the lesson', async () => {
  const STEPS = ['Create the file', 'Print one line', 'Make it repeat'];
  const withPlan = (text: string, done: number): string => `${text}\n\n\`\`\`brain\n${JSON.stringify({ hints: [], plan: { steps: STEPS, done } })}\n\`\`\``;
  const kept: (LessonState | undefined)[] = [];
  let replies = 0;
  const { teacher, chat } = harness(async () => {
    replies += 1;
    return replies === 1 ? withPlan('Step 1.', 0) : replies === 2 ? withPlan('Step 2.', 1) : reply('A hint.', []);
  });
  teacher.onChanged = (state) => kept.push(state);

  await teacher.start(GOAL);
  assert.deepEqual(chat.plans, [undefined, { steps: STEPS, done: 0, decisions: [] }], 'nothing is shown until the instructor lays them out');

  await teacher.nextStep();
  await teacher.hint();
  assert.deepEqual(teacher.project, { steps: STEPS, done: 1, decisions: [] }, 'a reply that brings no plan leaves the steps as they were');
  assert.deepEqual(kept.at(-1)?.plan, { steps: STEPS, done: 1, decisions: [] }, 'and they are saved with the lesson');

  teacher.end();
  assert.equal(teacher.project, undefined);
  assert.deepEqual(chat.plans.at(-1), undefined, 'and gone when the lesson ends');
});

test('a reply that comes without the block that marks the places has it asked for on its own, and its words stand', async () => {
  const requests: ChatMessage[][] = [];
  let replies = 0;
  const { teacher, chat } = harness(async (messages) => {
    requests.push(messages);
    replies += 1;
    return replies === 1
      ? 'Step 2: replace the call at the end.'
      : reply('', [{ kind: 'task', title: 'for i in range(10):', body: 'Under the call.', spots: [{ file: 'sample/todo.js', text: 'saveTodos(todos);', where: 'below' }] }]);
  });
  await teacher.start(GOAL);
  assert.equal(requests.length, 2, 'asked again for the block alone');
  assert.match(textOf(requests[1].at(-1)?.content ?? ''), /had no `brain` block at its end/);
  assert.equal(textOf(requests[1].at(-2)?.content ?? ''), 'Step 2: replace the call at the end.', 'the reply is sent back to be marked');
  assert.equal(textOf(requests[1].at(-3)?.content ?? ''), `This is what I want to build: ${GOAL}.`, 'after the words that were answered');
  assert.equal(chat.ends[0]?.text, 'Step 2: replace the call at the end.', 'the words are shown as they came');
  assert.equal(chat.steps.at(-1)?.places[0]?.line, 7, 'the step names the line the new step is about: the last line, since the new line goes under it');
  assert.ok(chat.statusTexts.includes('Marking the places in your code'), 'the learner is told why there is a wait');
  assert.equal(teacher.lastReply, 'Step 2: replace the call at the end.');
});

test('the step in hand follows the step the reply announces, and never goes back', async () => {
  let replies = 0;
  const { teacher } = harness(async () => {
    replies += 1;
    return replies === 1
      ? `${'## Step 1: Create the file'}\n\n\`\`\`brain\n${JSON.stringify({ hints: [], plan: { steps: ['Create the file', 'Print one line', 'Make it repeat'], done: 0 } })}\n\`\`\``
      : 'All good.\n\n## Step 2: Print one line';
  });
  await teacher.start(GOAL);
  await teacher.nextStep();
  assert.deepEqual(teacher.project, { steps: ['Create the file', 'Print one line', 'Make it repeat'], done: 1, decisions: [] }, 'the reply says Step 2, so one step is done');
});

/** A picture of the learner's page, as taking one gives it. */
const PAGE: ShownPicture = { mime: 'image/png', base64: 'cGFnZQ==', name: 'index.html', of: 'page' };
/** A picture the learner pasted in. */
const SENT: Picture = { mime: 'image/jpeg', base64: 'c2VudA==' };
const pagePart = { type: 'image_url', image_url: { url: 'data:image/png;base64,cGFnZQ==' } } as ContentPart;
const sentPart = { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,c2VudA==' } } as ContentPart;

/** The words and the pictures of a message that carries pictures. */
function parts(content: ChatMessage['content'] | undefined): { words: string; pictures: ContentPart[] } {
  assert.ok(Array.isArray(content), `the message should carry pictures, but is ${JSON.stringify(content)?.slice(0, 80)}`);
  return {
    words: textOf(content as ContentPart[]),
    pictures: (content as ContentPart[]).filter((part) => part.type === 'image_url'),
  };
}

test('the learner\'s page is shown to the model with its words, and not again until the page changes', async () => {
  const requests: ChatMessage[][] = [];
  let looks = 0;
  const { teacher, chat } = harness(async (messages) => {
    requests.push(messages);
    return reply('The page is red.', []);
  }, async () => (looks++ === 0 ? [PAGE] : []));

  await teacher.start(GOAL);
  assert.equal(looks, 1, 'the page was looked at');
  const first = parts(requests[0].at(-1)?.content);
  assert.match(first.words, /<picture of their page>\nThe attached picture is the learner's page, index\.html, as a browser shows it the moment it opens\.\n<\/picture of their page>\n\n<files>/);
  assert.deepEqual(first.pictures, [pagePart]);
  assert.deepEqual(chat.statusTexts, ['', 'Looking at your work', '', ''], 'the learner is told what is happening, and nothing is said when there is nothing to say');
  assert.equal(chat.ends[0].state, 'done');

  await teacher.nextStep();
  const second = requests[1].at(-1)?.content;
  assert.equal(typeof second, 'string', 'the page has not changed, so no picture is sent again');
  // A picture is never repeated through the history: only the learner's words are kept.
  assert.equal(requests[1].length, 4);
  assert.equal(typeof requests[1][1].content, 'string');
  assert.equal(typeof requests[1][2].content, 'string');
});

test('a picture the learner sends goes with their words, and is shown in the conversation', async () => {
  const requests: ChatMessage[][] = [];
  const { teacher, chat } = harness(async (messages) => {
    requests.push(messages);
    return reply('Look near the end of drawSnake.', []);
  });

  await teacher.start(GOAL);
  await teacher.say('Why is my background red?', SENT);
  const sent = parts(requests[1].at(-1)?.content);
  assert.match(sent.words, /<learner>\nWhy is my background red\?\n<\/learner>/);
  assert.match(sent.words, /<picture from the learner>\n[\s\S]*<\/picture from the learner>/);
  assert.deepEqual(sent.pictures, [sentPart]);
  assert.deepEqual(chat.learners.at(-1), { text: 'Why is my background red?', action: false, picture: 'data:image/jpeg;base64,c2VudA==' });
  assert.equal(typeof requests[1][1].content, 'string', 'only the words are remembered for later turns');

  // A picture can come with the very first words, and the page can come with it.
  let looks = 0;
  const withPage = harness(async (messages) => {
    requests.push(messages);
    return reply('ok', []);
  }, async () => (looks++ === 0 ? [PAGE] : []));
  await withPage.teacher.say('A page like this one', SENT);
  const both = parts(requests.at(-1)?.at(-1)?.content);
  assert.match(both.words, /<picture from the learner>/);
  assert.match(both.words, /<picture of their page>/);
  assert.deepEqual(both.pictures, [sentPart, pagePart], 'what the learner sent first, then the page');
  assert.deepEqual(withPage.chat.learners, [{ text: 'A page like this one', action: false, picture: 'data:image/jpeg;base64,c2VudA==' }]);
  assert.deepEqual(withPage.chat.resets, ['A page like this one'], 'it is the goal');
});

test('a model that cannot see is asked again without the picture, told about once, and shown no more', async () => {
  const requests: ChatMessage[][] = [];
  let looks = 0;
  const { teacher, chat } = harness(async (messages) => {
    requests.push(messages);
    if (Array.isArray(messages.at(-1)?.content)) {
      throw new ModelError(
        'The model service refused the request (400). {"error":{"message":"this model does not support image input"}}',
        400,
        'The service did not like the request.',
      );
    }
    return reply('From the code, then.', []);
  }, async () => (looks++ === 0 ? [PAGE] : []));

  await teacher.start(GOAL);
  assert.equal(requests.length, 2, 'asked again at once');
  const again = textOf(requests[1].at(-1)?.content ?? '');
  assert.match(again, /<files>/);
  assert.doesNotMatch(again, /<picture/, 'nothing about pictures the second time');
  assert.equal(chat.notes.length, 1);
  assert.match(chat.notes[0], /^This model cannot look at pictures, so the instructor goes by your code and what the program printed\./);
  assert.deepEqual(chat.ends.map((end) => end.state), ['done'], 'the reply arrived, and only one was begun');
  assert.equal(teacher.showsPicturesToModel, false);

  await teacher.check();
  assert.equal(requests.length, 3, 'one request, with nothing in it to refuse');
  assert.equal(typeof requests[2].at(-1)?.content, 'string');
  assert.equal(looks, 1, 'the page was not photographed again');
  assert.equal(chat.notes.length, 1, 'and the learner was not told twice');
});

test('a refusal that is not about the picture is not tried again', async () => {
  for (const [status, message] of [[500, 'image input'], [400, 'The model name may be wrong.'], [401, 'bad key']] as const) {
    let calls = 0;
    let looks = 0;
    const { teacher, chat } = harness(async () => {
      calls += 1;
      throw new ModelError(`The model service refused the request (${status}). ${message}`, status);
    }, async () => (looks++ === 0 ? [PAGE] : []));
    await teacher.start(GOAL);
    assert.equal(calls, 1, `${status} ${message}: asked once`);
    assert.deepEqual(chat.ends.map((end) => end.state), ['failed']);
    assert.deepEqual(chat.notes, []);
    assert.equal(teacher.showsPicturesToModel, true, 'nothing has said that the model cannot see');
  }
});

test('stopping while the page is being photographed stops the turn', async () => {
  const { teacher, chat } = harness(async () => reply('never shown', []), (_snapshot, signal) =>
    new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Stopped.', 'AbortError')), { once: true });
    }));
  const running = teacher.start(GOAL);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(teacher.thinking, true);
  assert.deepEqual(chat.statusTexts, ['', 'Looking at your work']);

  teacher.interrupt();
  await running;

  assert.deepEqual(chat.ends.map((end) => end.state), ['stopped']);
  assert.equal(chat.statuses.at(-1), 'idle');
  assert.equal(teacher.turnCount, 0);
});

test('a picture from the panel is taken only when it is a picture, and small enough', () => {
  assert.deepEqual(sentPicture('data:image/png;base64,aGVsbG8='), { mime: 'image/png', base64: 'aGVsbG8=' });
  assert.equal(sentPicture('data:image/svg+xml;base64,aGVsbG8='), undefined, 'a page that draws itself is not simply a picture');
  assert.equal(sentPicture('data:image/png;base64,aGVsbG8" onerror="x'), undefined);
  assert.equal(sentPicture('data:text/plain;base64,aGVsbG8='), undefined);
  assert.equal(sentPicture(`data:image/png;base64,${'A'.repeat(8_000_000)}`), undefined, 'too large to send');
  assert.equal(sentPicture('https://elsewhere.example/picture.png'), undefined, 'only what is inside the panel');
  assert.equal(sentPicture(undefined), undefined);
});

test('the model\'s private thinking is shown as it comes, and how long it took is kept with the reply', async () => {
  const { teacher, chat } = harness(async (_messages, onText, _signal, onThinking) => {
    onThinking?.('The page is red. Why?');
    await new Promise((resolve) => setTimeout(resolve, 15));
    onThinking?.('The page is red. Why? Line 48 sets the color.');
    onText(reply('Look near the end of drawSnake.', []));
    return reply('Look near the end of drawSnake.', []);
  });
  await teacher.start(GOAL);
  assert.deepEqual(chat.thinks.map((shown) => shown.thought.text),
    ['The page is red. Why?', 'The page is red. Why? Line 48 sets the color.'], 'each time more of it has come');
  assert.ok((chat.thinks[1]?.thought.ms ?? 0) >= 10, 'measured from the first of it to the last');
  assert.deepEqual(chat.ends[0]?.thought, { text: 'The page is red. Why? Line 48 sets the color.', ms: chat.thinks[1]?.thought.ms });
  // It is not part of the reply the learner reads, nor of what is kept for later turns.
  assert.equal(chat.ends[0]?.text.includes('Line 48 sets the color'), false);
  assert.equal(chat.streams.some((text) => text.includes('The page is red')), false);
});

test('a reply with no thinking behind it is shown thinking only as a waiting sign', async () => {
  const { teacher, chat } = harness(async (_messages, onText) => {
    onText(reply('Step.', []));
    return reply('Step.', []);
  });
  await teacher.start(GOAL);
  assert.deepEqual(chat.thinks, []);
  assert.equal(chat.ends[0]?.thought, undefined);
});

/** How the instructor says to run the work, as its block carries it. */
const RUN: RunSpec = { commands: ['cl /EHsc snake.cpp', 'snake.exe'], shows: 'terminal', seconds: 3 };
const withRun = (text: string): string => `${text}\n\n\`\`\`brain\n${JSON.stringify({ hints: [], run: RUN })}\n\`\`\``;
/** What came of running it, as the runner reports it. */
const RAN: RunResult = { steps: [{ command: 'snake.exe', stopped: true, output: 'Score: 1' }], screen: Screen.of('\u001b[H+--+\r\n|::|\r\n+--+') };

test('once the instructor has said how to run the work, a check runs it first, shows that, and tells the instructor what happened', async () => {
  const requests: ChatMessage[][] = [];
  const ranWith: RunSpec[] = [];
  const { teacher, chat } = harness(async (messages) => {
    requests.push(messages);
    return withRun('Build it, then choose Check my work.');
  }, undefined, async (spec) => {
    ranWith.push(spec);
    return RAN;
  });

  // Until the instructor has said how, there is nothing to run: the first look runs nothing.
  await teacher.check();
  assert.equal(ranWith.length, 0);
  assert.doesNotMatch(textOf(requests[0].at(-1)?.content ?? ''), /<run>\nBrain ran/, 'nothing about a run reaches the model');
  assert.deepEqual(teacher.howToRun, RUN);

  await teacher.check();
  assert.deepEqual(ranWith, [RUN], 'the way the instructor last said');
  assert.deepEqual(chat.runs, [{ steps: [{ command: 'snake.exe', stopped: true }], output: 'Score: 1' }], 'the learner sees what was run');
  assert.deepEqual(chat.statusTexts.slice(-3), ['', 'Running your program', ''], 'the learner is told what is happening at each moment');
  const words = textOf(requests[1].at(-1)?.content ?? '');
  assert.match(words, /<run>\n[\s\S]*\$ snake\.exe\nScore: 1\n\(stopped on purpose[\s\S]*\+--\+\n\|::\|\n\+--\+\n```\n<\/run>/, 'and the instructor is told what came of it');

  // A look after an edit runs it too, so that there is one reply about what the program really did.
  await teacher.reviewAutomatically('The learner edited sample/todo.js since your last reply.');
  assert.equal(ranWith.length, 2, 'the program was run before the look');
  assert.match(textOf(requests[2].at(-1)?.content ?? ''), /edited sample\/todo\.js[\s\S]*<run>/, 'and the instructor is told both');
  assert.match(textOf(wordsForAnEdit(['a.js', 'b.js'])), /The learner edited a\.js, b\.js since your last reply\./);
  assert.match(wordsForAnEdit(['a.js']), /in the middle of a step: if so, say what is done so far and what is left, without calling the unfinished part a mistake/);

  // Asking for the next step, or saying something, does not run anything.
  await teacher.nextStep();
  await teacher.say('why?');
  assert.equal(ranWith.length, 2);
});

test('nothing is run when the learner switched that off, when the run could not be made, or when a saved one would do harm', async () => {
  const requests: ChatMessage[][] = [];
  const off = harness(async (messages) => {
    requests.push(messages);
    return withRun('Step.');
  }, undefined, async () => undefined);
  await off.teacher.start(GOAL);
  await off.teacher.check();
  assert.equal(textOf(requests[1].at(-1)?.content ?? '').includes('<run>\nBrain ran'), false, 'nothing about a run reaches the model');
  assert.deepEqual(off.chat.runs, []);
  assert.deepEqual(off.teacher.howToRun, RUN, 'the way to run is still known, for when it is switched back on');

  const broken = harness(async () => withRun('Step.'), undefined, async () => ({ steps: [], problem: 'Your program could not be run: no terminal.' }));
  await broken.teacher.start(GOAL);
  await broken.teacher.check();
  assert.equal(broken.chat.runs[0]?.problem, 'Your program could not be run: no terminal.', 'what went wrong is shown');

  // A saved lesson brings its way of running back only if every command of it can still be run.
  const saved = new Teacher({
    ask: async () => withRun('Step.'),
    snapshot: async () => SNAPSHOT,
    onScreen: () => [],
    pin: async (hints) => resolveLesson({ title: 'Lesson', hints }, () => CODE),
    chat: new FakeChat(),
  });
  saved.restore({ goal: GOAL, history: [], turns: 1, hintsSoFar: 0, run: { commands: ['cargo run && del *'], shows: 'terminal', seconds: 3 } });
  assert.equal(saved.howToRun, undefined);
  saved.restore({ goal: GOAL, history: [], turns: 1, hintsSoFar: 0, run: { commands: ['cargo run'], shows: 'window' } as RunSpec });
  assert.deepEqual(saved.howToRun, { commands: ['cargo run'], shows: 'window', seconds: 3 });
});

test('what is on the computer is found out once, and given to the instructor with its rules', async () => {
  const requests: ChatMessage[][] = [];
  let asked = 0;
  const { teacher } = harness(async (messages) => {
    requests.push(messages);
    return reply('Step.', []);
  }, undefined, undefined, async () => {
    asked += 1;
    return ['- C++: Microsoft\'s compiler, cl, version 19.44.', '- Python (3.14.2).'];
  });
  await teacher.start(GOAL);
  await teacher.nextStep();
  assert.equal(asked, 1);
  assert.match(textOf(requests[1][0].content), /\n\n<tools on this computer>\n- C\+\+: Microsoft's compiler, cl, version 19\.44\.\n- Python \(3\.14\.2\)\.\n<\/tools on this computer>\n\n<project>\nWhat the learner is building: A to-do list that saves to a file\nThe steps have not been laid out yet\.\n<\/project>$/);
  assert.ok(textOf(requests[0][0].content).startsWith('You are Brain'), 'the rules come first');
});

test('the goal and the plan go with every request, long after they have dropped out of what is remembered of the conversation', async () => {
  const requests: ChatMessage[][] = [];
  let replies = 0;
  const { teacher } = harness(async (messages) => {
    requests.push(messages);
    replies += 1;
    return replies === 1
      ? `${'Step 1.'.padEnd(3900, '.')}\n\n\`\`\`brain\n${JSON.stringify({ hints: [], plan: { steps: ['One', 'Two', 'Three'], done: 0, decisions: ['The walls are red'] } })}\n\`\`\``
      : `Answer ${replies}.`.padEnd(3900, '.');
  });
  await teacher.start(GOAL);
  for (let turn = 1; turn <= 12; turn++) {
    await teacher.say(`question ${turn}`);
  }
  const last = requests.at(-1) as ChatMessage[];
  const rules = textOf(last[0].content);
  assert.match(rules, /<project>\nWhat the learner is building: A to-do list that saves to a file\n/);
  assert.match(rules, /1\. \[in hand\] One\n2\. \[to do\] Two\n3\. \[to do\] Three\nWhat the learner has asked for along the way, which later steps must respect:\n- The walls are red\n<\/project>$/);
  // What is remembered of the conversation is kept within a size, the last exchanges always.
  const remembered = last.slice(1, -1).reduce((sum, message) => sum + textOf(message.content).length, 0);
  assert.ok(remembered <= 24_000 + 4 * 4_000, `${remembered} characters of the conversation were remembered`);
  assert.ok(last.length >= 5, 'the last exchange is always there in whole');
  assert.doesNotMatch(textOf(last.at(-1)?.content ?? ''), /Step 1\./, 'the first reply itself is no longer repeated');
});

test('a decision is never dropped by a later plan that leaves it out', async () => {
  let replies = 0;
  const { teacher } = harness(async () => {
    replies += 1;
    const plan = replies === 1 ? { steps: ['One', 'Two'], done: 0, decisions: ['The walls are red', 'The game is called DOOMED'] } : { steps: ['One', 'Two', 'Three'], done: 1 };
    return `Step.\n\n\`\`\`brain\n${JSON.stringify({ hints: [], plan })}\n\`\`\``;
  });
  await teacher.start(GOAL);
  await teacher.nextStep();
  assert.deepEqual(teacher.project, { steps: ['One', 'Two', 'Three'], done: 1, decisions: ['The walls are red', 'The game is called DOOMED'] });
});

test('when more is sent than the model can take in, less of the files is shown and it is asked again', async () => {
  const budgets: (number | undefined)[] = [];
  let calls = 0;
  const chat = new FakeChat();
  const teacher = new Teacher({
    ask: async () => {
      calls += 1;
      if (calls === 1) {
        throw new ModelError('The model service refused the request (400). {"error":{"message":"This model\'s maximum context length is 8192 tokens. However, you requested 12000 tokens."}}', 400);
      }
      return reply('Step.', []);
    },
    snapshot: async (choice) => {
      budgets.push(choice?.budget);
      return SNAPSHOT;
    },
    onScreen: () => [],
    pin: async (hints) => resolveLesson({ title: 'Lesson', hints }, () => CODE),
    contextSize: () => 8192,
    chat,
  });
  await teacher.start(GOAL);
  assert.equal(calls, 2, 'asked again at once');
  assert.deepEqual(budgets, [16_384, 8192], 'the budget follows the model\'s size, and is halved');
  assert.ok(chat.statusTexts.includes('Showing the instructor less of the project, and asking again'), 'the learner is told why there is a wait');
  assert.equal(chat.ends[0]?.state, 'done');

  // A refusal for any other reason is not retried, and keeps the model's answer.
  let other = 0;
  const unhappy = new Teacher({
    ask: async () => {
      other += 1;
      throw new ModelError('The model service refused the request (401). bad key', 401);
    },
    snapshot: async () => SNAPSHOT,
    onScreen: () => [],
    pin: async (hints) => resolveLesson({ title: 'Lesson', hints }, () => CODE),
    chat: new FakeChat(),
  });
  await unhappy.start(GOAL);
  assert.equal(other, 1);
});

test('a reply that only asks to see a file is sent that file whole, and asked again', async () => {
  const requests: ChatMessage[][] = [];
  const whole: (readonly string[] | undefined)[] = [];
  let replies = 0;
  const chat = new FakeChat();
  const teacher = new Teacher({
    ask: async (messages) => {
      requests.push(messages);
      replies += 1;
      return replies === 1 ? '```brain\n{"show":["sample/todo.js"]}\n```' : reply('Now the step.', []);
    },
    snapshot: async (choice) => {
      whole.push(choice?.whole);
      return SNAPSHOT;
    },
    onScreen: () => [],
    pin: async (hints) => resolveLesson({ title: 'Lesson', hints }, () => CODE),
    chat,
  });
  await teacher.start(GOAL);
  assert.deepEqual(whole, [[], ['sample/todo.js']], 'the second look shows the file that was asked for, whole');
  assert.equal(requests.length, 2, 'asked again at once');
  assert.match(textOf(requests[1].at(-1)?.content ?? ''), /\(You asked to see sample\/todo\.js\. They are in <files> now, marked "shown whole, as you asked"\. Give your reply now\.\)/);
  assert.equal(chat.ends[0]?.text, 'Now the step.', 'the reply the learner sees is the second one');
  assert.equal(teacher.turnCount, 1, 'asking to see a file is not a turn of its own');
});

test('a step that came with nothing about its new lines has that part asked for, and the step is shown whole', async () => {
  const requests: ChatMessage[][] = [];
  let replies = 0;
  const step = ['## Next step: add an enemy', '', '**What to do**', '1. Above line 19, type:', '', '```cpp', 'int enemyX = 700;', '```', '', '**Why**', 'A place to shoot at.', '', '**What each new thing means**', '', '**How to check it**', 'A white rectangle.'].join('\n');
  const { teacher, chat } = harness(async (messages) => {
    requests.push(messages);
    replies += 1;
    return replies === 1
      ? `${step}\n\n\`\`\`brain\n${JSON.stringify({ hints: [{ kind: 'task', title: 'enemy', body: 'Above.', spots: [{ file: 'sample/todo.js', text: 'saveTodos(todos);', where: 'above' }] }] })}\n\`\`\``
      : '**What each new thing means**\n- `int` makes a whole number.';
  });
  await teacher.start(GOAL);
  assert.equal(requests.length, 2, 'asked again for the part alone');
  assert.match(textOf(requests[1].at(-1)?.content ?? ''), /part "What each new thing means" is empty/);
  assert.ok(chat.statusTexts.includes('Asking the instructor what the new lines mean'), 'the learner is told why there is a wait');
  const shown = chat.ends[0]?.text ?? '';
  assert.match(shown, /\*\*What each new thing means\*\*\n- `int` makes a whole number\.\n\n\*\*How to check it\*\*/, 'the part sits where its empty heading was');
  // What the instructor is reminded of next time is the step as shown, part and all.
  const remembered = teacher.save()?.history.at(-1)?.content;
  assert.equal(typeof remembered === 'string' && remembered.includes('- `int` makes a whole number.'), true);
});

test('a step takes the screen for itself and is shown whole at the top; an answer to a question, or a hint, is said beside the step and leaves it there', async () => {
  const stepText = '## Step 2: add the pause\n\n**What to do**\n\n1. Under the print line, type `time.sleep(0.2)`.\n\n**Why**\n\nA pause lets the line be read.';
  const spot = { file: 'sample/todo.js', text: 'saveTodos(todos);', where: 'below' };
  let replies = 0;
  const { teacher, chat, roles } = harness(async () => {
    replies += 1;
    if (replies === 1) {
      return `${stepText}\n\n${reply('', [{ kind: 'task', title: 'time.sleep(0.2)', body: 'Under the print line.', spots: [spot] }]).slice(2)}`;
    }
    if (replies === 2) {
      // An answer to a question, with a hint pointing at the place it is about.
      return `A loop repeats the lines inside it.\n\n${reply('', [{ kind: 'explain', title: 'The loop', body: 'It repeats.', spots: [spot] }]).slice(2)}`;
    }
    // A hint that says what to change: it is still said beside the step.
    return `**What to do**\n\n1. Look under the print line.\n\n${reply('', [{ kind: 'task', title: 'Look', body: 'Under the print line.', spots: [spot] }]).slice(2)}`;
  });
  await teacher.start(GOAL);
  assert.deepEqual(roles, ['step']);
  assert.equal(chat.steps.at(-1)?.title, 'Step 2: add the pause');
  assert.equal(chat.steps.at(-1)?.body, '1. Under the print line, type `time.sleep(0.2)`.');
  assert.deepEqual(chat.steps.at(-1)?.places.map((place) => [place.id, place.line]), [['hint-1', 7]], 'the place of the step, with its line');
  await teacher.say('why do we need a loop here');
  assert.deepEqual(roles, ['step', 'note'], 'an answer is not a new step');
  assert.equal(chat.steps.filter((card) => card !== undefined).length, 1, 'and the step in hand is left as it was');
  await teacher.hint();
  assert.deepEqual(roles, ['step', 'note', 'note'], 'a hint is never a new step, whatever it says');
  assert.equal(chat.steps.filter((card) => card !== undefined).length, 1);
});
