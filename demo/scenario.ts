import type { MockCall } from '../support/mockModel';
import type { LearnerMove } from './learner';

/**
 * A step of a real lesson, kept as it was given on 2026-11-30 to a learner who had typed a
 * goal of their own: "i want to build a doom clone in c++". The instructor's words are that
 * lesson's, up to the part it explained afterwards, which is shortened here. It is replayed
 * by demo/replay.ts against a learner that types the way that one did, a character at a
 * time with a pause before every line, to see what Brain does to a step while it is being
 * typed. Nothing in it needs a model service.
 */

export const GOAL = 'i want to build a doom clone in c++';

/** The learner's file as it stood when the step was given: a window that shows for two seconds. */
export const START = [
  '#include <windows.h>',
  'int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE, PSTR, int)',
  '{',
  '    WNDCLASS wc = {};',
  '    HWND window = CreateWindowEx(0, "STATIC", "Doom clone", WS_OVERLAPPEDWINDOW, CW_USEDEFAULT, CW_USEDEFAULT, 640, 480, nullptr, nullptr, hInstance, nullptr);',
  '    ShowWindow(window, SW_SHOW);',
  '    Sleep(2000);',
  '    return 0;',
  '}',
  '',
].join('\n');

/** The ten lines of the step, which go on new lines above the WinMain line. */
export const TEN_LINES = [
  'LRESULT CALLBACK WindowProc(HWND window, UINT message, WPARAM wParam, LPARAM lParam)',
  '{',
  '    switch (message)',
  '    {',
  '        case WM_DESTROY:',
  '            PostQuitMessage(0);',
  '            return 0;',
  '    }',
  '    return DefWindowProc(window, message, wParam, lParam);',
  '}',
];

/** What the learner types: the ten lines, above WinMain. */
export const TYPED = [...START.split('\n').slice(0, 1), ...TEN_LINES, ...START.split('\n').slice(1)].join('\n');

/** The change the learner makes, in the stand-in's form. */
export const TYPING: LearnerMove = {
  kind: 'edit',
  file: 'main.cpp',
  find: [START.split('\n')[1] as string],
  replace: [...TEN_LINES, START.split('\n')[1] as string],
};

const RUN = {
  commands: [
    'cmd /c \'call "C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Auxiliary\\Build\\vcvars64.bat" >nul &&\' cl /EHsc /W3 /Fe:doom.exe main.cpp /link /SUBSYSTEM:WINDOWS user32.lib',
    '.\\doom.exe',
  ],
  shows: 'window',
  seconds: 2,
};

const PLAN = {
  steps: ['Print one line', 'Make it a Windows program', 'Show a window for two seconds', 'The window procedure', 'The window class', 'Create the window from it', 'The message loop', 'Draw pixels'],
  done: 3,
  decisions: [],
};

const block = (value: object): string => `\`\`\`brain\n${JSON.stringify(value)}\n\`\`\``;

/** The step as it was given: where to click, what to press, and the ten lines. */
export const STEP = [
  'Both indents are fixed: ShowWindow and Sleep now start with 4 spaces, like `return 0;`. The build is clean and the run ended as before: the window\'s 2 seconds, then code 0. What is left of the step is the last item: the WindowProc function is not typed yet, and the hint on screen marks where it goes.',
  '',
  '## Step 4 of 25 — in hand, the function left',
  '',
  '**What to do**',
  '',
  '1. main.cpp: click just in front of the word `int` on the WinMain line (line 2) and press **Enter** once — WinMain slides down and an empty line opens above it — then press the **Up arrow** once, so the cursor is on that empty line.',
  '2. Type these ten lines there. The editor indents for you inside braces; if a line lands at the wrong depth, add or delete spaces until it matches. Watch for one editor habit: when you type `{` it may add the matching `}` by itself — let it, and do not type that `}` again at the end, or you get two.',
  '',
  '```cpp',
  ...TEN_LINES,
  '```',
  '',
  '**Why**',
  '',
  'Windows tells a window everything that happens to it — a click, a key, the close button — by calling that window\'s *procedure*: a function that receives each event as a number called a message. Ours will notice the close button now, and the keyboard in later steps.',
  '',
  '**What each new thing means**',
  '',
  '- **LRESULT** — the type of the number this function hands back to Windows.',
  '- **CALLBACK** — a fixed label, like WINAPI, for the way Windows calls this function; always typed exactly like this.',
  '- **WindowProc** — the name we chose; short for "window procedure".',
  '- *(the rest of the list, to the end of the function, is left out here)*',
  '',
  '**How to check it**',
  '',
  'The build is clean and the window shows for its two seconds.',
].join('\n');

/** What was answered each time the learner paused while typing the first line: three times in that lesson. */
export const INTERRUPTIONS: { said: string; typed: string; body: string }[] = [
  {
    said: 'Line 2 is the right start of the WindowProc first line — `LRESULT CAL` is exactly how `LRESULT CALLBACK ...` begins. The build error is only the compiler reading a half-typed line: its first line, `main.cpp(3): error C2144: syntax error: \'int\' should be preceded by \';\'`, means it read `LRESULT CAL` on line 2, found no end to it, and bumped into the `int` of WinMain on line 3. Nothing to undo — the error clears by itself the moment the line is finished.',
    typed: 'LRESULT CAL',
    body: 'Click right after `CAL` and type `LBACK` to finish the word CALLBACK, then a space, then the rest of the line.',
  },
  {
    said: '`LRESULT CALLBACK` on line 2 is exactly how the window procedure\'s first line begins — two words of ten done. The build error is only the compiler reading that half-typed line: its first line, `main.cpp(3): error C2062: type \'int\' unexpected`, means it found nothing after `CALLBACK` and bumped into the `int` of WinMain on line 3. The error clears by itself once the line is finished.',
    typed: 'LRESULT CALLBACK',
    body: 'Click right after the word `CALLBACK`, type a space, then `WindowProc(HWND window, UINT message, WPARAM wParam, LPARAM lParam)`.',
  },
  {
    said: '`LRESULT CALLBACK` on line 2 is exactly how the window procedure\'s first line begins — that part is right, and nothing needs undoing. The build error is only the compiler reading a half-finished line: its first line, `main.cpp(3): error C2062: type \'int\' unexpected`, means it expected a function name after CALLBACK, found the line ending instead, and bumped into the `int` of WinMain on line 3. It clears by itself when line 2 is finished.',
    typed: 'LRESULT CALLBACK',
    body: 'Line 2: the rest of the first line, then the nine lines of the body under it.',
  },
];

/** What was said when the learner pressed Check my work with the function typed. */
export const DONE = [
  'WindowProc is typed exactly as asked, lines 2 to 11, indentation included. The build is clean and the run ended as before: 2 seconds of window, then code 0.',
  '',
  '## Step 5 of 25 — the window class',
  '',
  '**What to do**',
  '',
  '1. On line 13, change `WNDCLASS wc = {};` to `WNDCLASS wc = {}; wc.lpfnWndProc = WindowProc;`',
  '',
  '**Why**',
  '',
  'The window has to be told which procedure answers it.',
  '',
  '**How to check it**',
  '',
  'The build is clean.',
].join('\n');

let interruptions = 0;

/** What the stand-in instructor answers, by what it was asked. */
export function replayReply(call: MockCall, _index: number): string {
  const asked = call.messages.at(-1)?.content ?? '';
  const last = typeof asked === 'string' ? asked : asked.map((part) => ('text' in part ? part.text : '')).join(' ');
  if (last.includes('edited main.cpp since your last reply')) {
    const one = INTERRUPTIONS[Math.min(interruptions, INTERRUPTIONS.length - 1)] as (typeof INTERRUPTIONS)[number];
    interruptions += 1;
    return `${one.said}\n\n## Step 4 of 25 — in hand\n\n**What to do**\n\n1. ${one.body}\n\n2. On the new lines under it, type the rest of the ten lines.\n\n${block({ hints: [{ kind: 'task', title: 'The first line', body: one.body, spots: [{ file: 'main.cpp', text: one.typed, where: 'on' }] }], plan: PLAN })}`;
  }
  if (last.includes('asks you to check their work')) {
    return `${DONE}\n\n${block({ hints: [{ kind: 'task', title: 'The window class', body: 'On line 13, tell the window class which procedure answers it.', spots: [{ file: 'main.cpp', text: 'WNDCLASS wc = {};', where: 'on' }] }], plan: { ...PLAN, done: 4 } })}`;
  }
  return `${STEP}\n\n${block({ hints: [{ kind: 'task', title: 'WindowProc', body: 'On new lines immediately above the WinMain line, type the ten lines of the window procedure.', spots: [{ file: 'main.cpp', text: 'int WINAPI WinMain', where: 'above' }] }], plan: PLAN, run: RUN })}`;
}
