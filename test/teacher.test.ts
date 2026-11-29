import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatPort, ChatStatus, RunCard, Thinking, TurnResult } from '../src/contract/chat';
import { resolveLesson } from '../src/contract/resolve';
import type { HintSpec } from '../src/contract/types';
import type { Snapshot } from '../src/instructor/context';
import { ModelError, textOf, type ChatMessage, type ContentPart, type Picture } from '../src/instructor/model';
import { INSTRUCTOR_PROMPT } from '../src/instructor/prompt';
import { sentPicture, Teacher, type AskModel, type TeacherPorts } from '../src/instructor/teacher';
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
}

/** A stand-in for what happens when the program is run, and for what is installed: both only remember and answer. */
function harness(ask: AskModel, look?: TeacherPorts['look'], run?: TeacherPorts['run'], tools?: TeacherPorts['tools']) {
  const chat = new FakeChat();
  const pinned: HintSpec[][] = [];
  const teacher = new Teacher({
    ask,
    snapshot: async () => SNAPSHOT,
    look,
    run,
    tools,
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
  assert.ok(String(system.content).startsWith(INSTRUCTOR_PROMPT), 'the rules come first');
  assert.match(String(system.content), /\n\n<tools on this computer>\n\(Brain could not find out what is installed\.\)\n<\/tools on this computer>$/, 'with what is on the computer after them');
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
  assert.deepEqual(chat.statusTexts, ['', 'Looking at your work', '', 'Watching for your edits'], 'the learner is told what is happening');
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
  assert.match(chat.notes[0], /^This model does not take pictures, so the instructor goes by your code alone\./);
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
  assert.doesNotMatch(textOf(requests[0].at(-1)?.content ?? ''), /<run>/);
  assert.deepEqual(teacher.howToRun, RUN);

  await teacher.check();
  assert.deepEqual(ranWith, [RUN], 'the way the instructor last said');
  assert.deepEqual(chat.runs, [{ steps: [{ command: 'snake.exe', stopped: true }], output: 'Score: 1' }], 'the learner sees what was run');
  assert.deepEqual(chat.statusTexts.slice(-3), ['', 'Running your program', 'Watching for your edits'], 'the learner is told what is happening at each moment');
  const words = textOf(requests[1].at(-1)?.content ?? '');
  assert.match(words, /<run>\n[\s\S]*\$ snake\.exe\nScore: 1\n\(stopped on purpose[\s\S]*\+--\+\n\|::\|\n\+--\+\n```\n<\/run>/, 'and the instructor is told what came of it');

  // Asking for the next step, or saying something, does not run anything.
  await teacher.nextStep();
  await teacher.say('why?');
  assert.equal(ranWith.length, 1);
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
  assert.match(textOf(requests[1][0].content), /\n\n<tools on this computer>\n- C\+\+: Microsoft's compiler, cl, version 19\.44\.\n- Python \(3\.14\.2\)\.\n<\/tools on this computer>$/);
  assert.ok(textOf(requests[0][0].content).startsWith('You are Brain'), 'the rules come first');
});
