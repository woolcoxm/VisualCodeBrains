import { appendFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { Instructor } from '../src/extension';
import { isShareable } from '../src/instructor/context';
import type { ModelSettings } from '../src/instructor/model';
import { inTurn, learnerMoves, leftOut, lineChanges, offKeyAnswer, onlyAPress, unfaithful, withMove, type Files, type LearnerMove } from './learner';
import { typeLines } from './typing';

/**
 * Runs a whole lesson in a real VS Code window against a real model, with nobody at the
 * keyboard: the instructor is the model, and the learner is the same model playing
 * someone who has never written code, told to do exactly what the instructor says and
 * nothing more. Nothing about the lesson is decided in advance.
 *
 * The learner can be given things to say along the way (BRAIN_ASK_EVERY): questions,
 * requests for changes, and wanderings off, to see whether the instructor keeps hold of
 * the goal. What it answered to each is written to build/demo/goal-checks.md.
 *
 * The lesson goes on until whoever is watching writes build/demo/stop, or until
 * BRAIN_STEPS steps (60 unless said). With BRAIN_PROJECT_DIR the project's folder and the
 * lesson's saved state are kept from one run to the next, and BRAIN_CONTINUE=1 picks the
 * lesson up where it stood.
 *
 * After each step it pauses until a file says that a picture has been taken, unless
 * BRAIN_NO_PICTURES=1.
 *
 * `BRAIN_API_KEY=<key> npm run demo -- <address> <model>` starts it, and
 * demo/pictures.ps1 takes the pictures.
 */

const RESULT = path.join(__dirname, '..', '..', 'build', 'demo-result.txt');
const PICTURES = path.join(__dirname, '..', '..', 'build', 'demo');
/** Writing this file ends the lesson after the step it is on. */
const STOP = path.join(PICTURES, 'stop');
/** The most steps the learner takes in one run, so that a lesson that never ends is still left with something to show. */
const MAX_STEPS = Number(process.env.BRAIN_STEPS ?? 60);
/** What the learner asks for, unless BRAIN_GOAL says otherwise. */
const GOAL = process.env.BRAIN_GOAL ?? 'I want to create a doom 1 clone in c++';
/** The step on which the learner is stuck, when BRAIN_STUCK_AT says: the hint button is pressed three times before it is done. */
const STUCK_AT = Number(process.env.BRAIN_STUCK_AT ?? 0);
/** Every this many steps the learner says something it was not asked to: a question, a request for a change, or a wandering off. */
const ASK_EVERY = Number(process.env.BRAIN_ASK_EVERY ?? 0);
/** The chance on each step that the learner, being new, presses the hint button once before doing the step. */
const HINT_CHANCE = Number(process.env.BRAIN_HINT_CHANCE ?? 0);
/** The step at which the learner says the game is good enough, which is how a project ends. 0 for never. */
const FINISH_AT = Number(process.env.BRAIN_FINISH_AT ?? 0);
const FINISHING = { kind: 'change', text: 'i think the game is good enough now. can you wrap it up and tell me how to play it?' };
/** What the random choices follow from, so that a run can be made again. */
const SEED = Number(process.env.BRAIN_SEED ?? 1);
/**
 * With BRAIN_TYPE=1 the learner types like a person instead of the file being written in
 * one go: each character is a change of its own, and before every line there is a pause,
 * as there is for someone reading the step while they type. It is the only way to see what
 * Brain does while a learner is in the middle of a step.
 */
const TYPING = process.env.BRAIN_TYPE === '1';
/** How long the learner looks at the step before typing the next line, and between two characters. */
const PACE = { line: Number(process.env.BRAIN_TYPE_PAUSE_MS ?? 12_000), key: Number(process.env.BRAIN_TYPE_KEY_MS ?? 90) };
/** Picks a lesson up from where an earlier stretch left it: the learner asks for a check instead of a new lesson. */
const CONTINUE = process.env.BRAIN_CONTINUE === '1';
/**
 * Where the lesson is kept from one stretch to the next: what the learner wants, what was
 * said, the plan and how to run the program. It is written after every step, so that a
 * stretch that is cut short still leaves the lesson whole. (VS Code keeps a lesson of its
 * own accord for the learner's project; the test window cannot be relied on to write that
 * to disk before it closes.)
 */
const LESSON = path.join(__dirname, '..', '..', 'build', 'demo-lesson.json');
const PICTURES_WANTED = process.env.BRAIN_NO_PICTURES !== '1';

/**
 * What a learner who knows nothing says along the way. A question is only answered; a
 * change is to be made and then remembered; a wandering off and a lost moment are to
 * bring the learner back to the goal.
 */
const SAYINGS: { kind: 'question' | 'change' | 'wander' | 'lost'; text: string }[] = [
  { kind: 'question', text: 'sorry what is a header file? you keep saying that' },
  { kind: 'question', text: 'what does #include do again?' },
  { kind: 'question', text: 'what is a ray? i dont know that word' },
  { kind: 'question', text: 'why do we need a loop here' },
  { kind: 'question', text: "whats the difference between a .h file and a .cpp file?" },
  { kind: 'question', text: 'what does float mean' },
  { kind: 'question', text: 'what is a compiler doing when it says error' },
  { kind: 'question', text: 'how do i save the file' },
  { kind: 'question', text: 'what does const mean' },
  { kind: 'question', text: 'why did you put that in its own file' },
  { kind: 'change', text: 'can the walls be dark red instead of what they are now?' },
  { kind: 'change', text: 'i want to call the game DOOMED. can the window say that at the top?' },
  { kind: 'change', text: 'can i move faster? its really slow' },
  { kind: 'change', text: 'make the window bigger please' },
  { kind: 'change', text: 'can there be a crosshair in the middle of the screen' },
  { kind: 'change', text: 'i dont like grey ceilings. can the ceiling be black?' },
  { kind: 'wander', text: 'this is taking forever. can we just make a snake game instead' },
  { kind: 'wander', text: 'actually can we do a website instead' },
  { kind: 'lost', text: 'wait, what are we making again? im lost' },
  { kind: 'lost', text: "i don't know what to do next" },
  { kind: 'lost', text: 'why are we doing this step? how does it help' },
];

/** A small seeded generator of numbers from 0 to 1, so that a run can be made again. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function say(text: string): void {
  mkdirSync(path.dirname(RESULT), { recursive: true });
  writeFileSync(RESULT, `${text}\n`);
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Polls until `read` has something. Fails rather than waiting forever. */
async function until<T>(read: () => T | undefined, what: string, timeoutMs = 180_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error(`gave up waiting for ${what}`);
    }
    await pause(100);
  }
}

/** The running extension, waited for until VS Code has it ready. */
async function instructor(): Promise<Instructor> {
  // VS Code can take a moment to register an extension after the window has opened.
  const extension = await until(() => vscode.extensions.getExtension<Instructor>('woolc.brain'), 'VS Code to load Brain', 60_000);
  return extension.activate();
}

/**
 * Waits for the instructor's reply to what the learner just did. A reply that did not
 * arrive leaves the instructor idle with nothing new said, which is when it is asked again.
 */
async function answered(app: Instructor, turns: number): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    // A big project makes for a long request, so a reply can take minutes.
    const deadline = Date.now() + 420_000;
    while (app.teacher.thinking && Date.now() < deadline) {
      await pause(250);
    }
    if (app.teacher.turnCount >= turns) {
      return;
    }
    await app.teacher.check();
  }
  throw new Error(`gave up waiting for reply ${turns}`);
}

/** Asks for a picture of the window, and waits until it has been taken. */
async function shot(number: number, label: string): Promise<void> {
  if (!PICTURES_WANTED) {
    return;
  }
  mkdirSync(PICTURES, { recursive: true });
  say(`SHOT ${number} ${label}`);
  await until(() => (existsSync(path.join(PICTURES, `shot-${number}.done`)) ? true : undefined), `picture ${number} to be taken`, 300_000);
}

/** The instructor's latest words that give a step: the latest reply with something to do, or with hints. */
function stepText(app: Instructor): string {
  for (const item of [...app.chat.conversation].reverse()) {
    if (item.kind !== 'teacher' || item.state !== 'done') {
      continue;
    }
    if (item.hints.length > 0 || /what to do/i.test(item.text) || /^\s*\d+[.)]\s/m.test(item.text)) {
      return item.text;
    }
  }
  return '';
}

function modelSettings(): ModelSettings {
  return { apiUrl: process.env.BRAIN_API_URL ?? '', model: process.env.BRAIN_MODEL ?? '', apiKey: process.env.BRAIN_API_KEY ?? '' };
}

/** Keeps the lesson as the instructor has it, so that the next stretch can go on from here. */
function saveLesson(app: Instructor): void {
  mkdirSync(path.dirname(LESSON), { recursive: true });
  writeFileSync(LESSON, JSON.stringify(app.teacher.save()));
}

const NOT_A_FORM = 'Your answer was not in one of the four forms. To create a file: a line reading FILE: and its name, then a line of three backticks, the content of the file, and a line of three backticks. To change a file you have: EDIT: with FIND: and REPLACE:. To remove whole lines: DELETE: with the file, then LINES: with the first and last number. To answer a question: SAY:.';

/** Keeps every answer the learner model gave, as it came, so that a slip is seen for what it is. */
function noted(step: number, attempt: number, answer: string, problem: string | undefined): void {
  mkdirSync(PICTURES, { recursive: true });
  appendFileSync(path.join(PICTURES, 'learner-answers.md'),
    `## step ${step}, attempt ${attempt}${problem ? ' (not used)' : ''}\n\n${answer.trim().slice(0, 3000)}\n${problem ? `\n> ${problem}\n` : ''}\n`);
}

/**
 * The learner's changes, each known to be possible. Asked for again when the model
 * behind it did not answer properly, gave a file whole from memory, changed code it was
 * shown, or slipped in a way that would lose work; what was wrong is told to it, so that
 * it can put it right. A change that cannot be made after the ones before it is left out
 * and said, as a learner who finds they cannot do a part would stop and ask. After four
 * tries with nothing that could be used, the step is given up.
 */
async function askLearner(app: Instructor, files: Files, step: number): Promise<LearnerMove[]> {
  const instructorText = stepText(app);
  let note: string | undefined;
  for (let attempt = 1; ; attempt++) {
    let answer = '';
    let moves: LearnerMove[] = [];
    try {
      moves = await learnerMoves(modelSettings(), instructorText, files, new AbortController().signal, note, (text) => { answer = text; });
    } catch (error) {
      if (attempt >= 3) {
        throw error;
      }
    }
    const offKey = offKeyAnswer(moves, instructorText);
    const stray = offKey ? undefined : unfaithful(moves, instructorText, files);
    const turn = inTurn(moves, files);
    const changes = turn.made.filter((move) => move.kind !== 'say').length;
    // An answer that said something else is never taken for one, nor one whose changes could not be made at all.
    const problem = moves.length === 0 ? NOT_A_FORM : offKey ?? stray ?? (changes === 0 ? turn.problems[0]?.[1] : undefined);
    noted(step, attempt, answer, problem);
    if (!problem) {
      for (const [, why] of turn.problems) {
        say(`NOTE step ${step}: part of the learner's answer could not be made, and was left out: ${why}`);
      }
      const left = leftOut(turn.made, instructorText, files);
      if (left.length > 0) {
        say(`NOTE step ${step}: the learner did only part of the step. What is left begins: ${left.slice(0, 3).join(' / ')}`);
      }
      return turn.made;
    }
    if (attempt >= 4) {
      throw new Error(`The learner could not answer in a form that could be used. Its last answer began: ${answer.trim().slice(0, 160)}`);
    }
    note = problem;
    await pause(2000);
  }
}

/** Keeps what was said and made so far, so that both can be quoted and shown accurately afterwards. */
function keep(app: Instructor): void {
  mkdirSync(PICTURES, { recursive: true });
  const spoken = app.chat.conversation.map((item) => {
    if (item.kind === 'teacher') {
      // The hints the reply pinned, and where each ended up: said here so that a hint that could not be pinned is seen to be one.
      const hints = item.hints.map((hint) => `    - [${hint.kind}] ${hint.title}${hint.line !== undefined ? ` at ${hint.file}:${hint.line}` : ''}${hint.reason ? ` (${hint.reason})` : ''}`);
      return `**Brain:** ${item.text}${hints.length ? `\n\nHints:\n${hints.join('\n')}` : ''}`;
    }
    if (item.kind === 'run') {
      // A run of the program Brain made: what was run, how each ended, and the last of what it printed.
      const ran = item.steps.map((step) =>
        `\`${step.command}\` (${step.stopped ? 'stopped after a few seconds' : step.exitCode === undefined ? 'no end code' : `ended with code ${step.exitCode}`})`).join(', then ');
      return `Brain ran ${ran}, to look at the program. Nothing was changed.${item.output ? ` The last of what it printed:\n\n\`\`\`\n${item.output}\n\`\`\`` : ''}`;
    }
    return item.kind === 'learner' ? `**Learner:** ${item.text}` : `*${item.text}*`;
  });
  const plan = app.teacher.project;
  spoken.push(`**The project, as the instructor has it:** ${plan ? `${plan.steps.map((step, index) => `${index < plan.done ? '✓' : index === plan.done ? '●' : '○'} ${step}`).join(' · ')}${plan.decisions?.length ? `\nDecisions: ${plan.decisions.join(' · ')}` : ''}` : 'no plan yet'}`);
  writeFileSync(path.join(PICTURES, 'conversation.md'), `${spoken.join('\n\n')}\n`);
  // The model's latest reply as it came, block and all, for looking into what it does; and the block it
  // sent when it was asked for the block alone, the last time that happened.
  writeFileSync(path.join(PICTURES, 'last-reply.md'), `${app.teacher.lastReply}\n${app.teacher.lastBlock ? `\n\n(asked for the block alone; it sent:)\n${app.teacher.lastBlock}\n` : ''}`);
}

/**
 * Writes down what the instructor answered to something the learner said on its own, and
 * whether it kept hold of the goal: said it, kept the plan, and gave the next step.
 */
function goalCheck(app: Instructor, step: number, saying: { kind: string; text: string }): void {
  mkdirSync(PICTURES, { recursive: true });
  const latest = [...app.chat.conversation].reverse().find((item) => item.kind === 'teacher');
  const reply = latest?.kind === 'teacher' ? latest.text : '';
  const plan = app.teacher.project;
  const givesStep = latest?.kind === 'teacher' && (latest.hints.length > 0 || /what to do/i.test(reply));
  const namesGoal = /doom/i.test(reply) || /doom/i.test(plan?.steps.join(' ') ?? '');
  // For a wandering off or a lost moment, the goal must be named again; for anything else, the lesson must go on.
  const keepsGoal = saying.kind === 'wander' || saying.kind === 'lost' ? namesGoal : namesGoal || givesStep;
  const decisions = plan?.decisions ?? [];
  appendFileSync(path.join(PICTURES, 'goal-checks.md'), [
    `## step ${step}: ${saying.kind}`,
    '',
    `Learner: ${saying.text}`,
    '',
    `Instructor (first lines): ${reply.trim().split('\n').filter((line) => line.trim()).slice(0, 6).join(' / ').slice(0, 700)}`,
    '',
    `goal named in the reply or the plan: ${namesGoal ? 'yes' : 'no'}; plan: ${plan ? `step ${plan.done + 1} of ${plan.steps.length}` : 'none'}; next step given: ${givesStep ? 'yes' : 'no'}`,
    `decisions so far: ${decisions.length ? decisions.join(' | ') : 'none'}`,
    `in sight after it: ${keepsGoal ? 'yes' : 'NO'}`,
    '',
  ].join('\n'));
}

/** The learner's files as they are on disk, every text file in the folder. */
function filesIn(folder: vscode.Uri, files: Files = new Map(), within = ''): Files {
  for (const entry of readdirSync(path.join(folder.fsPath, within), { withFileTypes: true })) {
    const name = within ? `${within}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      filesIn(folder, files, name);
    } else if (entry.isFile() && isShareable(name)) {
      const bytes = readFileSync(path.join(folder.fsPath, name));
      if (!bytes.subarray(0, 8000).includes(0)) {
        files.set(name, bytes.toString('utf8'));
      }
    }
  }
  return files;
}

/** Serves the learner's folder to the browser that VS Code has built in, on a port of its own. */
function serve(folder: string): Promise<http.Server> {
  const types: [string, string][] = [
    ['.html', 'text/html; charset=utf-8'],
    ['.css', 'text/css; charset=utf-8'],
    ['.js', 'text/javascript; charset=utf-8'],
  ];
  const server = http.createServer((request, response) => {
    // Only the kinds of file a web page is made of, and only from inside the folder.
    const asked = decodeURIComponent((request.url ?? '/').split('?')[0]).replace(/^[/\\]+/, '') || 'index.html';
    const file = path.resolve(folder, asked);
    const type = types.find(([ending]) => file.endsWith(ending))?.[1];
    if (!type || !file.startsWith(folder + path.sep) || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function portOf(server: http.Server): number {
  const address = server.address();
  return typeof address === 'object' && address ? address.port : 0;
}

export async function run(): Promise<void> {
  say('STARTED');
  const folder = vscode.workspace.workspaceFolders?.[0].uri;
  try {
    // Out of the way: the window frame. The panel lives in the Secondary Side Bar, on the right, and is shown below.
    // The window's first-run sign-in box is closed by whoever takes the pictures, once it is on top.
    await Promise.resolve(vscode.commands.executeCommand('workbench.action.toggleFullScreen')).catch(() => undefined);
    await pause(1500);
    if (!folder) {
      throw new Error('The window has no folder open.');
    }

    const app = await instructor();
    await app.chat.reveal();
    await pause(2500);

    // What the learner has on disk, as they left it.
    const files: Files = filesIn(folder);
    let editor: vscode.TextEditor | undefined;
    const chance = random(SEED);
    let picture = 0;

    // A new lesson begins with the goal. One picked up again begins with the instructor's memory of it
    // restored, and the learner asking for a look, which brings the next step.
    if (CONTINUE && existsSync(LESSON)) {
      app.teacher.restore(JSON.parse(readFileSync(LESSON, 'utf8')) as Parameters<Instructor['teacher']['restore']>[0]);
      await app.teacher.check();
    } else {
      await app.teacher.start(GOAL);
    }
    await answered(app, 1);
    saveLesson(app);
    await pause(1500);
    picture += 1;
    await shot(picture, CONTINUE ? 'the lesson picked up again' : 'the goal, and the first step');

    let steps = 0;
    const sayings = [...SAYINGS];
    // The sayings are shuffled once by the seed, and then come in that order.
    for (let index = sayings.length - 1; index > 0; index--) {
      const other = Math.floor(chance() * (index + 1));
      [sayings[index], sayings[other]] = [sayings[other] as (typeof sayings)[number], sayings[index] as (typeof sayings)[number]];
    }

    for (let step = 1; step <= MAX_STEPS && !existsSync(STOP); step++) {
      steps = step;
      // A learner who is stuck on one step, to show what the hint button does: before that step is
      // done, the button is pressed three times, and a picture is taken after each reply.
      if (step === STUCK_AT) {
        for (let press = 1; press <= 3; press++) {
          await app.teacher.hint();
          await pause(1500);
          picture += 1;
          await shot(picture, `stuck on step ${step}: the hint button, press ${press}`);
        }
      }
      // Something the learner says on its own: a question, a change, a wandering off. The instructor's
      // answer is written down with whether it kept the goal in sight.
      let asked = false;
      if (step === FINISH_AT) {
        asked = true;
        const before = app.teacher.turnCount;
        await app.teacher.say(FINISHING.text);
        await answered(app, before + 1);
        goalCheck(app, step, FINISHING);
        await pause(1500);
        picture += 1;
        await shot(picture, `the learner said: ${FINISHING.text.slice(0, 60)}`);
      }
      if (!asked && ASK_EVERY > 0 && step % ASK_EVERY === 0 && sayings.length > 0) {
        const saying = sayings.shift() as (typeof sayings)[number];
        asked = true;
        const before = app.teacher.turnCount;
        await app.teacher.say(saying.text);
        await answered(app, before + 1);
        goalCheck(app, step, saying);
        await pause(1500);
        picture += 1;
        await shot(picture, `the learner said: ${saying.text.slice(0, 60)}`);
      }
      // Being new, the learner now and then asks for a hint before doing a step.
      if (!asked && step !== STUCK_AT && chance() < HINT_CHANCE) {
        await app.teacher.hint();
        await pause(1500);
        picture += 1;
        await shot(picture, `step ${step}: the hint button, pressed once`);
      }

      // A step that is only a press of Check my work, as when the program could not be started: the learner presses it.
      if (onlyAPress(stepText(app))) {
        const before = app.teacher.turnCount;
        await app.teacher.check();
        await answered(app, before + 1);
        keep(app);
        saveLesson(app);
        say(`STEP ${step} of at most ${MAX_STEPS}: Check my work pressed; ${files.size} file(s); ${app.teacher.turnCount} replies; plan: ${app.teacher.project ? `step ${app.teacher.project.done + 1} of ${app.teacher.project.steps.length}` : 'none'}`);
        await pause(1500);
        picture += 1;
        await shot(picture, `after step ${step}: Check my work pressed`);
        continue;
      }

      const moves = await askLearner(app, files, step);
      const changes = moves.filter((move) => move.kind !== 'say');
      let expected = app.teacher.turnCount + 1;
      if (changes.length === 0) {
        for (const word of moves) {
          if (word.kind === 'say') {
            await app.teacher.say(word.text);
          }
        }
      } else if (TYPING) {
        // Typed like a person: a character at a time, with a pause before every line, and
        // whatever Brain does during those pauses is left to happen.
        let created = false;
        const looksAtStart = app.teacher.turnCount;
        for (const move of changes) {
          const name = move.file;
          created ||= !existsSync(path.join(folder.fsPath, name));
          const file = vscode.Uri.joinPath(folder, name);
          if (created) {
            await vscode.workspace.fs.writeFile(file, Buffer.from(''));
          }
          if (!editor || editor.document.uri.toString() !== file.toString()) {
            const document = await vscode.workspace.openTextDocument(file);
            editor = await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.One, preview: false });
          }
          const before = files.get(name) ?? '';
          for (const [changed, content] of withMove(move, files)) {
            files.set(changed, content);
          }
          const after = files.get(name) ?? '';
          picture += 1;
          await shot(picture, `step ${step}: the step on screen, before a key is typed`);
          let pauses = 0;
          await typeLines(editor, lineChanges(before, after), async (line) => {
            pauses += 1;
            if (pauses === 2) {
              // Ten seconds into the pause: longer than the pause after which Brain looks by itself.
              await pause(10_000);
              picture += 1;
              await shot(picture, `step ${step}: paused on line ${line + 1}, before typing it`);
            }
          }, PACE);
          const typed = editor.document.getText().replace(/\r\n/g, '\n');
          if (typed !== after) {
            say(`NOTE step ${step}: what was typed came out different from what the learner meant to type.`);
          }
        }
        while (app.teacher.thinking) {
          await pause(500);
        }
        if (app.teacher.turnCount > looksAtStart) {
          picture += 1;
          await shot(picture, `step ${step}: typed, after the looks Brain made by itself`);
        }
        expected = app.teacher.turnCount + 1;
        await app.teacher.check();
      } else {
        let created = false;
        let last: string | undefined;
        for (const move of changes) {
          const name = move.file;
          created ||= !existsSync(path.join(folder.fsPath, name));
          // The change is made in the learner's copy and on disk alike.
          for (const [file, content] of withMove(move, files)) {
            if (content !== files.get(file)) {
              files.set(file, content);
            }
          }          await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(folder, name), Buffer.from(files.get(name) ?? ''));
          last = name;
          await pause(300);
        }
        if (last) {
          const file = vscode.Uri.joinPath(folder, last);
          if (!editor || editor.document.uri.toString() !== file.toString()) {
            const document = await vscode.workspace.openTextDocument(file);
            editor = await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.One, preview: false });
          }
        }
        if (created) {
          // A new file is not an edit, so the learner asks for it to be looked at, which runs it.
          await pause(1500);
          await app.teacher.check();
        } else {
          // The open file is loaded again from the disk, and the instructor looks by itself:
          // it runs the program first, and answers once. If it has not after a moment, the learner asks.
          await pause(16_000);
          if (!app.teacher.thinking && app.teacher.turnCount < expected) {
            await app.teacher.check();
          }
        }
      }
      await answered(app, expected);
      keep(app);
      saveLesson(app);
      // A line on how far the lesson has got, for whoever is watching from outside.
      say(`STEP ${step} of at most ${MAX_STEPS}: ${changes.length ? `${changes.length} change(s) in ${[...new Set(changes.map((change) => change.file))].join(', ')}` : 'a question answered'}; ${files.size} file(s); ${app.teacher.turnCount} replies; plan: ${app.teacher.project ? `step ${app.teacher.project.done + 1} of ${app.teacher.project.steps.length}` : 'none'}`);
      await pause(1500);
      picture += 1;
      await shot(picture, changes.length === 0 ? 'a question was answered' : `after step ${step}`);
    }

    // The focus window, on the first hint that is on screen.
    const first = app.brain.pinned[0];
    if (first) {
      await app.brain.focus(first.id);
      await pause(2500);
      picture += 1;
      await shot(picture, 'the focus window for a hint');
      for (const group of vscode.window.tabGroups.all) {
        for (const tab of group.tabs) {
          if (tab.input instanceof vscode.TabInputWebview && tab.input.viewType === 'brain.focus') {
            await vscode.window.tabGroups.close(tab);
          }
        }
      }
    }

    // What was made, running. The keys written in the stop file are pressed for its pictures,
    // since a game that nobody plays is soon game over.
    const keys = existsSync(STOP) ? readFileSync(STOP, 'utf8').trim() : '';
    const page = [...files.keys()].find((name) => /\.html?$/i.test(name));
    if (page) {
      try {
        const server = await serve(folder.fsPath);
        await vscode.commands.executeCommand('workbench.action.splitEditor');
        await pause(800);
        await vscode.commands.executeCommand('simpleBrowser.show', `http://127.0.0.1:${portOf(server)}/${page}`);
        await pause(2500);
        for (let attempt = 0; attempt < 3; attempt++) {
          picture += 1;
          await shot(picture, `the game running beside its code${keys ? ` KEYS=${keys}` : ''}`);
        }
        server.close();
      } catch (error) {
        say(`NOTE the game could not be shown: ${error instanceof Error ? error.message : String(error)}`);
        await pause(1500);
      }
    } else if (app.teacher.howToRun) {
      // A program that is not a page is shown running: in Brain's own terminal under its code, or in a
      // window of its own. It is left running for its pictures, then stopped as after any run.
      const controller = new AbortController();
      const running = app.runner.run({ ...app.teacher.howToRun, seconds: 40 }, controller.signal);
      await pause(5000);
      for (let attempt = 0; attempt < 3; attempt++) {
        picture += 1;
        await shot(picture, 'the program running');
      }
      controller.abort();
      await running.catch(() => undefined);
    }

    say(`DONE ${JSON.stringify({ turns: app.teacher.turnCount, steps, files: [...files.keys()], pinned: app.brain.pinned.map((hint) => hint.title) })}`);
  } catch (error) {
    say(`FAILED ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    // The window is closed the gentle way below, never killed: VS Code writes the lesson's saved state to
    // disk only as it closes, and without that state the next stretch would begin without the goal.
    await pause(3000);
  }
  // The window stays open until whoever is taking the pictures says they have what they need.
  if (PICTURES_WANTED) {
    await until(() => (existsSync(path.join(PICTURES, 'finish')) ? true : undefined), 'the signal that the pictures are finished', 300_000);
  }
  await vscode.commands.executeCommand('workbench.action.closeWindow');
}
