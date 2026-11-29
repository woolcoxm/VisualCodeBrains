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
import { choosePage, findBrowser, PageLook, stampOf } from './instructor/vision';
import type { ShownPicture } from './instructor/vision';
import { WorkspaceReader } from './instructor/workspace';

/** Everything the running extension is made of. */
export interface Instructor {
  brain: Brain;
  teacher: Teacher;
  chat: ChatView;
}

/** How long to wait after the learner stops typing before the instructor looks at the work. */
const LOOK_AFTER_EDIT_MS = 4000;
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

  // The instructor's eyes: the learner's page, opened in a browser on this computer and
  // photographed. Only the page is ever opened, and a problem is said once, not on every look.
  const pageLook = new PageLook();
  const said = new Set<string>();
  const complain = (about: string, text: string): void => {
    if (!said.has(about)) {
      said.add(about);
      chat.note(text);
    }
  };
  const look = async (snapshot: Snapshot, signal: AbortSignal): Promise<ShownPicture | undefined> => {
    const settings = vscode.workspace.getConfiguration();
    if (!settings.get<boolean>('brain.vision', true)) {
      return undefined;
    }
    const address = settings.get<string>('brain.pageAddress', '').trim();
    const open = snapshot.files.find((file) => file.open)?.path;
    const page = choosePage([...snapshot.files.map((file) => file.path), ...snapshot.omitted], open);
    if (!address && !page) {
      return undefined; // nothing has been made yet that a browser could show
    }
    const browser = findBrowser(settings.get<string>('brain.browserPath', ''));
    if (!browser) {
      complain('browser', 'Brain found no browser to open your page with, so the instructor goes by your code alone. Edge or Chrome is needed, or the setting `brain.browserPath` pointing at one.');
      return undefined;
    }
    if (address) {
      // A page that is not being served would come out as the browser's own error page.
      const reachable = await fetch(address, { signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]) })
        .then((response) => response.ok, () => false);
      if (!reachable) {
        complain('address', `Brain could not open ${address}, so the instructor goes by your code alone. Is the server that shows your page running?`);
        return undefined;
      }
    }
    const place = address ? undefined : placeOf(page as string);
    if (!address && !place) {
      return undefined;
    }
    try {
      return await pageLook.take(
        { folder: place?.folder ?? '', page: place?.file, address: address || undefined, browser, stamp: stampOf(snapshot) },
        signal,
      );
    } catch (error) {
      if (signal.aborted) {
        return undefined;
      }
      const reason = error instanceof Error ? error.message : String(error);
      complain('picture', `Brain could not take a picture of your page this time, so the instructor goes by your code alone. (${reason})`);
      return undefined;
    }
  };

  // The instructor itself. It is given ways out, and none of them can write: asking the
  // model, reading the work, photographing the page, and pinning hints.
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
    snapshot: () => work.snapshot(),
    look,
    pin: (hints) => brain.pin({ title: 'Lesson', hints }),
    onScreen: () => brain.onScreen(),
    chat,
  });
  teacher.onChanged = (state) => void context.workspaceState.update(LESSON_STATE, state);
  teacher.restore(context.workspaceState.get<LessonState>(LESSON_STATE));
  void config.isReady().then((ready) => {
    if (!ready) {
      chat.status('unconfigured');
    }
  });

  const autoLooks = (): boolean => vscode.workspace.getConfiguration().get<boolean>('brain.autoReview', true);
  const idleText = (): string => (autoLooks() ? 'Watching for your edits' : 'Paused: ask for a look when you want one');

  // After an edit the instructor waits for the learner to stop typing, then looks once.
  let lookTimer: NodeJS.Timeout | undefined;
  const edited = new Set<string>();
  const lookSoon = (): void => {
    if (!autoLooks() || !teacher.active) {
      return;
    }
    if (lookTimer) {
      clearTimeout(lookTimer);
    }
    lookTimer = setTimeout(() => {
      lookTimer = undefined;
      const files = [...edited];
      edited.clear();
      void teacher.reviewAutomatically(
        `The learner edited ${files.join(', ')} since your last reply. Look at what changed. Say whether it does what the step asked for, then give the next step or the next question.`,
      );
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
    await vscode.workspace.getConfiguration().update('brain.autoReview', !autoLooks(), vscode.ConfigurationTarget.Global);
    chat.status('idle', teacher.active ? idleText() : 'Ready');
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
        void teacher.biggerHint();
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
    vscode.window.registerWebviewViewProvider(ChatView.VIEW_ID, chat),
    vscode.workspace.onDidChangeTextDocument((event) => {
      brain.edited();
      work.noteChanged(event.document);
      if (teacher.active && event.document.uri.scheme === 'file') {
        edited.add(vscode.workspace.asRelativePath(event.document.uri, false).replace(/\\/g, '/'));
        lookSoon();
      }
    }),
    vscode.window.onDidEndTerminalShellExecution((event) => {
      const command = event.execution.commandLine.value.trim();
      if (!command) {
        return;
      }
      void (async () => {
        let output = '';
        for await (const piece of event.execution.read()) {
          output += piece;
        }
        work.noteTerminal({ command, output: output.slice(-MAX_OUTPUT_CHARS), exitCode: event.exitCode });
        if (autoLooks()) {
          await teacher.reviewAutomatically(
            `The learner ran \`${command}\` in the terminal. What it printed is under <terminal>. Start from what it says: if it failed, ask what the message points at before explaining it.`,
          );
        }
      })();
    }),
  );

  return { brain, teacher, chat };
}

export function deactivate(): void {
  // Nothing to clean up: everything the extension created is disposed with its subscriptions.
}
