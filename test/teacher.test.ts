import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatPort, ChatStatus, TurnResult } from '../src/contract/chat';
import { resolveLesson } from '../src/contract/resolve';
import type { HintSpec } from '../src/contract/types';
import type { Snapshot } from '../src/instructor/context';
import { ModelError, type ChatMessage } from '../src/instructor/model';
import { INSTRUCTOR_PROMPT } from '../src/instructor/prompt';
import { Teacher, type AskModel } from '../src/instructor/teacher';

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
  learners: { text: string; action: boolean }[] = [];
  ends: TurnResult[] = [];
  statuses: ChatStatus[] = [];
  streams: string[] = [];

  reset(goal: string): void { this.resets.push(goal); }
  setGoal(goal: string): void { this.goals.push(goal); }
  show(_goal: string, history: readonly { role: string; content: string }[]): void { this.shown.push(history); }
  note(text: string): void { this.notes.push(text); }
  learner(text: string, action = false): void { this.learners.push({ text, action }); }
  begin(): string { return 'reply'; }
  stream(_id: string, markdown: string): void { this.streams.push(markdown); }
  end(_id: string, result: TurnResult): void { this.ends.push(result); }
  status(state: ChatStatus): void { this.statuses.push(state); }
}

function harness(ask: AskModel) {
  const chat = new FakeChat();
  const pinned: HintSpec[][] = [];
  const teacher = new Teacher({
    ask,
    snapshot: async () => SNAPSHOT,
    onScreen: () => [],
    pin: async (hints) => {
      pinned.push(hints);
      return resolveLesson({ title: 'Lesson', hints }, (file) => (file === 'sample/todo.js' ? CODE : undefined));
    },
    chat,
  });
  return { teacher, chat, pinned };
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
  assert.equal(system.content, INSTRUCTOR_PROMPT);
  assert.equal(sent.role, 'user');
  assert.match(sent.content, /<learner>\nThis is what I want to build: A to-do list that saves to a file\./);
  assert.match(sent.content, /<hints_on_screen>\nNo hints are on screen\./);
  assert.match(sent.content, /<files>\n--- sample\/todo\.js \(7 lines; open in the editor\) ---\n   1\|const fs = require\("fs"\);/);
  assert.equal(pinned.length, 1);
  assert.equal(pinned[0][0].id, 'hint-1');
  assert.deepEqual(chat.resets, [GOAL]);
  assert.equal(chat.ends.length, 1);
  assert.equal(chat.ends[0].state, 'done');
  assert.equal(chat.ends[0].text, 'Step 1 of about 5: create **storage.js**. What does a module need to export?');
  assert.equal(chat.ends[0].hints[0].line, 7, 'the hint sits on the line whose text the model copied');
  assert.ok(chat.streams.length >= 2, 'the explanation was shown while it arrived');
  assert.ok(chat.streams.every((text) => !text.includes('brain')), 'but never the part that carries the hints');
  assert.deepEqual(chat.statuses, ['thinking', 'idle']);
  assert.equal(teacher.turnCount, 1);
  assert.equal(teacher.active, true);
  assert.equal(saved[0]?.goal, GOAL);
});

test('a hint about a file that does not exist yet waits in the chat instead of being pinned', async () => {
  const { teacher, chat } = harness(async () => reply('Create `storage.js`.', [
    { kind: 'task', title: 'New file', body: 'Make it.', spots: [{ file: 'storage.js', text: '' }] },
  ]));
  await teacher.start(GOAL);
  const [card] = chat.ends[0].hints;
  assert.equal(card.line, undefined);
  assert.equal(card.file, 'storage.js');
  assert.match(card.reason ?? '', /Waiting for "storage.js" to exist\./);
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
  assert.deepEqual(requests[1].map((message) => [message.role, message.content.includes('--- sample/todo.js')]), [
    ['system', false],
    ['user', false],
    ['assistant', false],
    ['user', true],
  ]);
  assert.match(requests[1][1].content, /^This is what I want to build: A to-do list that saves to a file\.$/);
  assert.equal(requests[1][2].content, 'Reply 1');
  assert.match(requests[1][3].content, /I have finished this step\. What is the next one\?/);
  assert.equal(requests[2][4].content, 'Reply 2');
  assert.match(requests[2][5].content, /<learner>\nwhy\?/);
  assert.match(requests[2][5].content, /<files>/, 'the third turn sees the files again');
});

test('the buttons send the words they stand for, and are shown as buttons', async () => {
  const { teacher, chat } = harness(async () => reply('ok', []));
  await teacher.start(GOAL);
  await teacher.check();
  await teacher.biggerHint();
  assert.deepEqual(chat.learners, [{ text: 'Check my work', action: true }, { text: 'Bigger hint', action: true }]);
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
  const followed = `${requests[1].at(-1)?.content}\n${requests[2].at(-1)?.content}`;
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

test('"Check my work" before any goal begins the lesson with a look at the work', async () => {
  const requests: ChatMessage[][] = [];
  const { teacher, chat } = harness(async (messages) => {
    requests.push(messages);
    return reply('This is a small to-do list. What do you want to add to it?', []);
  });
  assert.equal(teacher.active, false);

  await teacher.check();

  assert.equal(requests.length, 1, 'a look was asked for');
  const asked = requests[0].at(-1)?.content ?? '';
  assert.match(asked, /has not said what they want to build/);
  assert.match(asked, /--- sample\/todo\.js/, 'the work is shown to the model');
  assert.equal(teacher.active, true, 'the lesson has begun');
  assert.equal(teacher.hasGoal, false);
  assert.deepEqual(chat.learners, [{ text: 'Check my work', action: true }]);
  assert.deepEqual(chat.resets, [''], 'nothing is said to be the goal yet');

  await teacher.say('A way to mark a task as done');

  assert.equal(requests.length, 2);
  assert.match(requests[1].at(-1)?.content ?? '', /This is what I want to build: A way to mark a task as done\./);
  assert.match(requests[1][1].content, /check of the work before saying/, 'the earlier look is remembered');
  assert.equal(teacher.hasGoal, true);
  assert.deepEqual(chat.goals, ['A way to mark a task as done']);
});

test('before any lesson, "Next step" and "Bigger hint" say what to do first instead of ignoring the press', async () => {
  let asked = 0;
  const { teacher, chat } = harness(async () => {
    asked += 1;
    return reply('x', []);
  });
  await teacher.nextStep();
  await teacher.biggerHint();
  assert.equal(asked, 0);
  assert.equal(chat.notes.length, 2);
  assert.match(chat.notes[0], /Tell me first what you want to build/);
});
