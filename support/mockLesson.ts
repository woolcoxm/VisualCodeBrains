import { textOf } from '../src/instructor/model';
import type { MockCall } from './mockModel';

/** What the learner asks for in the end-to-end check. */
export const MOCK_GOAL = 'Add a "done" command to the to-do list';
/** The model name the check uses. It only has to be sent back the same way. */
export const MOCK_MODEL = 'mock-model';
/** What the stand-in says the first time. */
export const MOCK_FIRST_TEXT = 'Step 1 of about 4: add a branch for a new command. **Which** argument tells you what the command is?';
/** The titles of the hints of the first reply, as they end up pinned. */
export const MOCK_FIRST_PINNED = 'Add the done command';
/** The titles of the hints of every later reply. */
export const MOCK_LATER_PINNED = 'Wire up the command';
/** The title of a hint about a file that does not exist yet. */
export const MOCK_WAITING_TITLE = 'A file for later';
/** A program the check puts in the project, which the stand-in says how to run. */
export const MOCK_RUN_FILE = 'grid.py';

const brain = (body: object): string => `\`\`\`brain\n${JSON.stringify(body)}\n\`\`\``;
/** The steps of the project, as the stand-in lays them out. */
const PLAN = { steps: ['Add a branch for the new command', 'Read the number after it', 'Mark that to-do as done', 'Call the printer at the end'], done: 0 };
const block = (hints: unknown, run: object): string => brain({ hints, plan: PLAN, ...run });

/** What the stand-in says when a picture came with the request. */
export const MOCK_SEEN_PICTURE = 'A picture came with this message:';
/** What the stand-in says when the screen of a program came with the request, followed by that screen. */
export const MOCK_SEEN_SCREEN = 'The screen of the program, as it was rebuilt:';

/**
 * What the stand-in model answers in the end-to-end check: a first step the first time,
 * and a last step after that. It never looks at what it was asked, with three exceptions,
 * each there because the check is about everything around the model: it says how many
 * pictures it was shown; it repeats back the screen of a program it was handed; and when
 * the project holds the check's own little program, it says how to run that.
 */
export function mockReply(call: MockCall, index: number): string {
  const asked = textOf(call.messages.at(-1)?.content ?? '');
  const screen = /The terminal as the program left it[^\n]*\n```\n([\s\S]*?)```/.exec(asked)?.[1];
  if (screen !== undefined) {
    return `${MOCK_SEEN_SCREEN}\n\n\`\`\`\n${screen}\n\`\`\`\n\n${brain({ hints: [] })}`;
  }
  if (call.pictures > 0) {
    return `${MOCK_SEEN_PICTURE} ${call.pictures}.\n\n${brain({ hints: [] })}`;
  }
  const run = asked.includes(MOCK_RUN_FILE) ? { run: { commands: [`python ${MOCK_RUN_FILE}`], shows: 'terminal', seconds: 2 } } : {};
  if (index === 0) {
    return `${MOCK_FIRST_TEXT}\n\n${block([
      {
        kind: 'task',
        title: MOCK_FIRST_PINNED,
        body: 'A new command starts where the others are told apart.',
        spots: [{ file: 'sample/todo.js', text: 'if (args[0] === "add") {', token: 'args[0] === "add"', tag: 'the branch to copy' }],
      },
      { kind: 'task', title: MOCK_WAITING_TITLE, body: 'Not yet.', spots: [{ file: 'done.js', text: '', where: 'file' }] },
    ], run)}`;
  }
  return 'Good: the new branch is in. Last step: call the printer once, at the very end. It is right when every to-do is printed.\n\n' +
    block([
      {
        kind: 'task',
        title: MOCK_LATER_PINNED,
        body: 'One call, under the last line.',
        // A new line under the last line of the file: the marker goes on the empty line under it when there is one.
        spots: [{ file: 'sample/todo.js', text: 'printTodos(todos);', where: 'below' }],
      },
    ], run);
}

/** Whether the first request carried what it should have, for the end of the check to say. */
export function firstRequestLooksRight(call: MockCall | undefined): Record<string, boolean> {
  const messages = call?.messages ?? [];
  const last = textOf(messages.at(-1)?.content ?? '');
  return {
    'the rules for the instructor': messages[0]?.role === 'system' && textOf(messages[0]?.content ?? '').includes('You never write the program for the learner'),
    "the learner's goal": last.includes(`<learner>\nThis is what I want to build: ${MOCK_GOAL}.`),
    "the learner's files, with line numbers": last.includes('<files>') && last.includes('   1|// A tiny to-do list'),
    'what is installed on the computer, for the instructor': textOf(messages[0]?.content ?? '').includes('<tools on this computer>'),
    'the key that was entered': call?.authorization === 'Bearer test-key',
  };
}
