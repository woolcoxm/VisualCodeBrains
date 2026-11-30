import * as vscode from 'vscode';
import { Brain } from './brain';
import { ChatView } from './display/chat/chatView';
import type { ChatAction } from './display/chat/chatView';
import { hintIdFrom } from './display/noteContext';
import type { Snapshot } from './instructor/context';
import { askModel, ModelError } from './instructor/model';
import { sampleLesson } from './instructor/sampleLesson';
import { ModelConfig } from './instructor/settings';
import { sentPicture, Teacher } from './instructor/teacher';
import type { LessonState } from './instructor/teacher';
import { choosePage, captureScreen, findBrowser, PageLook, stampOf } from './instructor/vision';
import type { ShownPicture } from './instructor/vision';
import { Runner } from './instructor/runner';
import type { RunResult } from './instructor/runner';
import { stripAnsi } from './instructor/screen';
import { describeTools, terminalName } from './instructor/toolchain';
import { WorkspaceReader } from './instructor/workspace';

/** Everything the running extension is made of. */
export interface Instructor {
  brain: Brain;
  teacher: Teacher;
  chat: ChatView;
  /** Builds and runs the learner's program, to look at it. */
  runner: Runner;
}

/**
 * How long after the learner stops typing to point out Check my work, once they have
 * made a start on the step. Nothing else happens when they stop: a beginner pauses
 * between every line of a step to read the instruction, and a look in the middle of a
 * step told them their half-typed line was wrong, once for every line. The step stays
 * on screen until they ask for the look.
 */
const LOOK_AFTER_EDIT_MS = 15_000;
/** How many edits count as a start on the step: one key does not, so the reminder does not come after an Enter. */
const EDITS_FOR_A_START = 3;
/** Where a lesson is kept between sessions. */
const LESSON_STATE = 'brain.lesson';
/** The most of a command's output that is kept. */
const MAX_OUTPUT_CHARS = 4_000;
/** What the panel sends with a picture that the learner sent without words. */
const ONLY_A_PICTURE = 'Look at this picture.';

/** The folder a page is in, and its path from there, when the project has more than one folder open. */
function placeOf(page: string): { folder: string; file: string } | undefined {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length < 2) {
    return folders[0] ? { folder: folders[0].uri.fsPath, file: page } : undefined;
  }
  const [name, ...rest] = page.split('/');
  const home = folders.find((folder) => folder.name === name);
  return home && rest.length ? { folder: home.uri.fsPath, file: rest.join('/') } : undefined;
}

export function activate(context: vscode.ExtensionContext): Instructor {
  const chat = new ChatView();
  const brain = new Brain(context);
  const work = new WorkspaceReader();
  const config = new ModelConfig(context.secrets);

  // The instructor's eyes: the learner's program when it has just been run, and their page,
  // opened in a browser on this computer and photographed. Only those are ever opened, and
  // a problem is said once, not on every look.
  const pageLook = new PageLook();
  const said = new Set<string>();
  const complain = (about: string, text: string): void => {
    if (!said.has(about)) {
      said.add(about);
      chat.note(text);
    }
  };
  const look = async (snapshot: Snapshot, signal: AbortSignal, run?: RunResult): Promise<ShownPicture[]> => {
    const settings = vscode.workspace.getConfiguration();
    if (!settings.get<boolean>('brain.vision', true)) {
      return [];
    }
    const pictures: ShownPicture[] = [];
    if (run?.window) {
      pictures.push({ ...run.window, name: 'the window your program opened', of: 'window' });
    }
    const browser = (): string | undefined => {
      const found = findBrowser(settings.get<string>('brain.browserPath', ''));
      if (!found) {
        complain('browser', 'Brain found no browser to take pictures with, so the instructor goes by your code and what your program printed. Edge or Chrome is needed, or the setting `brain.browserPath` pointing at one.');
      }
      return found;
    };
    if (run?.screen) {
      const found = browser();
      if (found) {
        try {
          pictures.push({ ...(await captureScreen(run.screen, found, signal)), name: 'the screen your program drew', of: 'screen' });
        } catch (error) {
          if (signal.aborted) {
            return pictures;
          }
          complain('picture', `Brain could not take a picture of your program's screen, so the instructor reads it as text. (${error instanceof Error ? error.message : String(error)})`);
        }
      }
    }
    const address = settings.get<string>('brain.pageAddress', '').trim();
    const open = snapshot.files.find((file) => file.open)?.path;
    const page = choosePage([...snapshot.files.map((file) => file.path), ...snapshot.omitted], open);
    if (!address && !page) {
      return pictures; // there is no page to open
    }
    const found = browser();
    if (!found) {
      return pictures;
    }
    if (address) {
      // A page that is not being served would come out as the browser's own error page.
      const reachable = await fetch(address, { signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]) })
        .then((response) => response.ok, () => false);
      if (!reachable) {
        complain('address', `Brain could not open ${address}, so the instructor goes by your code alone. Is the server that shows your page running?`);
        return pictures;
      }
    }
    const place = address ? undefined : placeOf(page as string);
    if (!address && !place) {
      return pictures;
    }
    try {
      const taken = await pageLook.take(
        { folder: place?.folder ?? '', page: place?.file, address: address || undefined, browser: found, stamp: stampOf(snapshot) },
        signal,
      );
      return taken ? [...pictures, taken] : pictures;
    } catch (error) {
      if (signal.aborted) {
        return pictures;
      }
      const reason = error instanceof Error ? error.message : String(error);
      complain('picture', `Brain could not take a picture of your page this time, so the instructor goes by your code alone. (${reason})`);
      return pictures;
    }
  };

  // Builds and runs the learner's program when they ask for a look at their work. It only
  // builds and runs: nothing in it changes a file of theirs.
  const projectFolder = (): string | undefined => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const learnerShell = (): string => terminalName(vscode.workspace.getConfiguration('terminal.integrated')
    .get<string>(`defaultProfile.${process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux'}`));
  const runner = new Runner(projectFolder, learnerShell);
  let toolsKnown: Promise<string[]> | undefined;
  const tools = (): Promise<string[]> => (toolsKnown ??= describeTools(learnerShell()));

  // The instructor itself. It is given ways out, and none of them can write: asking the
  // model, reading the work, running the program, photographing it, and pinning hints.
  const teacher = new Teacher({
    ask: async (messages, onText, signal, onThinking) => {
      const settings = await config.read();
      if (!settings.apiUrl || !settings.model) {
        throw new ModelError(
          'No model has been chosen yet.',
          undefined,
          'Choose the model: the link is at the top of the Brain panel, or run "Brain: Choose the model".',
        );
      }
      return askModel(settings, messages, onText, signal, onThinking);
    },
    snapshot: (choice) => work.snapshot(choice),
    look,
    run: async (spec, signal) => {
      if (!vscode.workspace.getConfiguration().get<boolean>('brain.runOnCheck', true)) {
        return undefined;
      }
      // What the learner has typed and not saved is saved first, so that the program that
      // runs is the one on their screen, and not the one from before they typed.
      const unsaved = vscode.workspace.textDocuments.filter((document) => document.isDirty && document.uri.scheme === 'file').length;
      if (unsaved > 0) {
        await vscode.workspace.saveAll(false);
      }
      try {
        return { ...await runner.run(spec, signal), ...(unsaved > 0 ? { saved: true } : {}) };
      } catch (error) {
        if (signal.aborted) {
          return undefined;
        }
        return { steps: [], problem: `Your program could not be run: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
    tools,
    contextSize: () => vscode.workspace.getConfiguration().get<number>('brain.contextSize', 128_000),
    pin: (hints, role) => brain.pin({ title: 'Lesson', hints }, role),
    onScreen: () => brain.onScreen(),
    chat,
  });
  /** How many edits the learner has made since the instructor last replied: a start on the step in hand. */
  let editsSinceReply = 0;
  teacher.onChanged = (state) => {
    editsSinceReply = 0;
    void context.workspaceState.update(LESSON_STATE, state);
  };
  // As the learner's edits move the lines of the step, the places named at the top of the panel are told their new lines.
  brain.onMoved = (hints) => chat.places(hints.map((hint) => ({ id: hint.id, line: hint.markerLine })));
  teacher.restore(context.workspaceState.get<LessonState>(LESSON_STATE));
  void config.isReady().then((ready) => {
    if (!ready) {
      chat.status('unconfigured');
    }
  });

  /** Whether the instructor looks at what a command printed when the learner runs one in the terminal themselves. */
  const looksAfterCommands = (): boolean => vscode.workspace.getConfiguration().get<boolean>('brain.autoReview', true);
  /** What each command the learner runs is printing, read from its first character. */
  const printing = new Map<vscode.TerminalShellExecution, Promise<string>>();

  // When the learner stops typing, nothing happens to the step: no run, no reply, no marker
  // moved. A beginner pauses between every line to read the instruction, and a look in the
  // middle of a step told them their half-typed line was wrong, once for every line. Only
  // Check my work, which they press, asks for a look; after a pause, once they have made a
  // start, it is pointed out.
  let nudgeTimer: NodeJS.Timeout | undefined;
  const stoppedTyping = (): void => {
    chat.nudge(false);
    if (nudgeTimer) {
      clearTimeout(nudgeTimer);
    }
    if (!looksAfterCommands() || !teacher.active) {
      return;
    }
    nudgeTimer = setTimeout(() => {
      nudgeTimer = undefined;
      if (teacher.active && !teacher.thinking && editsSinceReply >= EDITS_FOR_A_START) {
        chat.nudge(true);
      }
    }, LOOK_AFTER_EDIT_MS);
  };

  const startLesson = async (): Promise<void> => {
    if (!(await config.isReady()) && !(await config.choose())) {
      return;
    }
    chat.status('idle', 'Ready');
    const goal = await vscode.window.showInputBox({
      title: 'Brain: what do you want to build?',
      prompt: 'Describe the project. Brain will guide you through it one step at a time, and never write the code for you.',
      placeHolder: 'For example: a to-do list that runs in the terminal and saves to a file',
      ignoreFocusOut: true,
    });
    if (!goal?.trim()) {
      return;
    }
    await chat.reveal();
    await teacher.start(goal);
  };

  const chooseModel = async (): Promise<void> => {
    chat.status((await config.choose()) ? 'idle' : 'unconfigured');
  };

  const toggleAutoLooks = async (): Promise<void> => {
    await vscode.workspace.getConfiguration().update('brain.autoReview', !looksAfterCommands(), vscode.ConfigurationTarget.Global);
    chat.note(looksAfterCommands()
      ? 'When you run a command in the terminal, the instructor will look at what it printed.'
      : 'The instructor will not look at what you run in the terminal. Press Check my work when you want a look.');
  };

  const endLesson = (): void => {
    teacher.end();
    brain.clear();
    pageLook.reset();
  };

  chat.onAction = (action: ChatAction): void => {
    switch (action.type) {
      case 'send': {
        const picture = action.picture === undefined ? undefined : sentPicture(action.picture);
        if (action.picture !== undefined && !picture) {
          chat.note('That picture could not be sent: it is too large, or it is not a picture.');
        }
        // The panel's own words for a picture sent alone must not become a question when the picture is lost.
        const words = picture || action.text !== ONLY_A_PICTURE ? action.text : '';
        void teacher.say(words, picture);
        break;
      }
      case 'check':
        void teacher.check();
        break;
      case 'next':
        void teacher.nextStep();
        break;
      case 'hint':
        void teacher.hint();
        break;
      case 'stop':
        teacher.interrupt();
        break;
      case 'configure':
        void chooseModel();
        break;
      case 'open':
        void brain.jumpTo(action.file, action.line);
        break;
      case 'focus':
        void brain.focus(action.hint);
        break;
      case 'goto':
        void brain.goTo(action.hint);
        break;
    }
  };

  context.subscriptions.push(
    brain,
    chat,
    vscode.commands.registerCommand('brain.startLesson', startLesson),
    vscode.commands.registerCommand('brain.chooseModel', chooseModel),
    vscode.commands.registerCommand('brain.toggleAutoReview', toggleAutoLooks),
    vscode.commands.registerCommand('brain.showSample', () => brain.openLesson(sampleLesson)),
    vscode.commands.registerCommand('brain.endLesson', endLesson),
    vscode.commands.registerCommand('brain.openFocus', () => brain.pickHint()),
    vscode.commands.registerCommand('brain.focusHint', (argument: unknown) => brain.focus(hintIdFrom(argument))),
    // Puts the cursor where a hint's change starts; the link in a hover and the button on the step's card run it.
    vscode.commands.registerCommand('brain.goToHint', (argument: unknown) => brain.goTo(hintIdFrom(argument))),
    // The two things a note under a line offers: these are what its links run.
    vscode.commands.registerCommand('brain.checkWork', () => void teacher.check()),
    vscode.commands.registerCommand('brain.askHint', () => void teacher.hint()),
    vscode.window.registerWebviewViewProvider(ChatView.VIEW_ID, chat),
    vscode.workspace.onDidChangeTextDocument((event) => {
      // The markers of the step move with their lines, and nothing else happens until the learner asks for a look.
      brain.edited(event);
      work.noteChanged(event.document);
      if (teacher.active && event.document.uri.scheme === 'file') {
        editsSinceReply += 1;
        stoppedTyping();
      }
    }),
    vscode.window.onDidStartTerminalShellExecution((event) => {
      // Reading starts the moment a command starts: a terminal only gives what was printed
      // after it was asked, so a long program would come out empty if it were read at its end.
      printing.set(event.execution, (async () => {
        let text = '';
        for await (const piece of event.execution.read()) {
          text += piece;
        }
        return stripAnsi(text);
      })());
    }),
    vscode.window.onDidEndTerminalShellExecution((event) => {
      // A run Brain made itself is looked at by Brain: it must not set off a second look.
      if (event.terminal === runner.own) {
        return;
      }
      const command = event.execution.commandLine.value.trim();
      const printed = printing.get(event.execution) ?? Promise.resolve('');
      printing.delete(event.execution);
      if (!command) {
        return;
      }
      void (async () => {
        work.noteTerminal({ command, output: (await printed).slice(-MAX_OUTPUT_CHARS), exitCode: event.exitCode });
        if (looksAfterCommands()) {
          await teacher.reviewAutomatically(
            `The learner ran \`${command}\` in the terminal. What it printed is under <terminal>. Start from what it says: if it failed, ask what the message points at before explaining it.`,
          );
        }
      })();
    }),
    runner,
  );

  return { brain, teacher, chat, runner };
}

export function deactivate(): void {
  // Nothing to clean up: everything the extension created is disposed with its subscriptions.
}
