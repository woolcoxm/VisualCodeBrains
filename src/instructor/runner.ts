import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { Picture } from './model';
import { commandForTerminal } from './protocol';
import type { RunSpec } from './protocol';
import { Screen, stripAnsi } from './screen';
import { captureWindow } from './vision';

/**
 * Runs the learner's program when they ask for a look at their work, and shows the
 * instructor what happened. It only builds and runs: nothing here changes a file of the
 * learner's, and every command is first checked by `commandProblem`.
 *
 * A program that draws in the terminal runs in a terminal of Brain's own, which the learner
 * can see. What it prints is read from the first character, and the screen is rebuilt from
 * it. A program that opens a window is started by Brain itself, so that the window can be
 * found by the program that made it, photographed, and closed.
 */

/** How long a command that should end is given to end. A first build can be slow. */
const BUILD_TIMEOUT_MS = 240_000;
/** How long a program is given to notice that it should stop. */
const STOP_TIMEOUT_MS = 4000;
/** How long the terminal is given to be ready to say when a command has ended. */
const READY_TIMEOUT_MS = 12_000;
/** The most of what the commands printed that is kept for the instructor to read. */
const MAX_OUTPUT_CHARS = 12_000;
/** What a program prints when it moves the cursor about, which is what makes a screen rather than lines. */
const DRAWS = /\u001b\[[0-9;]*[HfJK]|\u001b\[[0-9;]*[ABCD]|\u001b\[\?[0-9;]*[hl]/;
/** The size the terminal screen is rebuilt at, larger than any terminal the learner is likely to have showing. */
const SCREEN_COLUMNS = 200;
const SCREEN_ROWS = 60;

export interface RunStep {
  command: string;
  /** 0 when the command worked. Nothing when the program was stopped, or when the terminal could not tell. */
  exitCode?: number;
  /** The command was stopped on purpose, because a program that keeps running had had its time. */
  stopped?: boolean;
  /** What it printed, without the instructions to the terminal. */
  output: string;
}

export interface RunResult {
  steps: RunStep[];
  /** The terminal as the program left it, when the program drew one by moving the cursor. */
  screen?: Screen;
  /** The window the program opened, when it opened one. */
  window?: Picture;
  /** Why the run stopped early, when it did, or what could not be done. */
  problem?: string;
  /** The learner's open files were saved before the run, so that the program is the one they see. */
  saved?: boolean;
}

/** How the terminal ended, and what it printed. */
interface Ended {
  raw: string;
  /** What had been printed at the moment the program was asked to stop, when it was. */
  shown?: string;
  exitCode?: number;
  stopped: boolean;
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The program to run a command in, for the terminal the learner has: so that the same command works for both. */
export function shellFor(profile: string | undefined, platform = process.platform): string | true {
  const name = (profile ?? '').toLowerCase();
  if (platform !== 'win32') {
    return true;
  }
  if (/powershell|pwsh/.test(name)) {
    return existsSync('C:\\Program Files\\PowerShell\\7\\pwsh.exe') && /pwsh/.test(name) ? 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' : 'powershell.exe';
  }
  if (/bash/.test(name)) {
    return 'C:\\Program Files\\Git\\bin\\bash.exe';
  }
  return true; // cmd, and whatever else: the default
}

export class Runner implements vscode.Disposable {
  private terminal: vscode.Terminal | undefined;
  /** The number of the process of a program that is still running, to close it. */
  private running: ChildProcess | undefined;

  constructor(
    private readonly folder: () => string | undefined,
    private readonly profile: () => string | undefined,
  ) {}

  /** The terminal runs are made in, when it is open: so that what is run there is not taken for the learner's own command. */
  get own(): vscode.Terminal | undefined {
    return this.terminal;
  }

  async run(spec: RunSpec, signal: AbortSignal): Promise<RunResult> {
    const steps: RunStep[] = [];
    let raw = '';
    let onScreen = '';
    if (spec.shows === 'window') {
      // Everything but the last command is the building of the program.
      const build = spec.commands.slice(0, -1);
      for (const command of build) {
        const ended = await this.execute(command, signal, { kind: 'ends', timeoutMs: BUILD_TIMEOUT_MS });
        raw += ended.raw;
        steps.push({ command, exitCode: ended.exitCode, ...(ended.stopped ? { stopped: true } : {}), output: shown(stripAnsi(ended.raw)) });
        if (signal.aborted) {
          return { steps };
        }
        if (ended.exitCode !== 0) {
          return { steps, problem: ended.exitCode === undefined
            ? `\`${command}\` never said it had ended, so the program was not started.`
            : `\`${command}\` ended with code ${ended.exitCode}, so the program was not started.` };
        }
      }
      const launched = await this.launch(spec.commands[spec.commands.length - 1], spec.seconds, signal);
      steps.push({ command: launched.command, stopped: true, output: shown(stripAnsi(launched.raw)) });
      return { steps, ...(launched.window ? { window: launched.window } : {}), ...(launched.problem ? { problem: launched.problem } : {}) };
    }
    for (const [index, command] of spec.commands.entries()) {
      const last = index === spec.commands.length - 1;
      const ended = await this.execute(command, signal, last
        ? { kind: 'runs', seconds: spec.seconds }
        : { kind: 'ends', timeoutMs: BUILD_TIMEOUT_MS });
      raw += ended.raw;
      onScreen += ended.shown ?? ended.raw;
      steps.push({ command, exitCode: ended.exitCode, ...(ended.stopped ? { stopped: true } : {}), output: shown(stripAnsi(ended.raw)) });
      const failed = ended.exitCode !== undefined && ended.exitCode !== 0;
      if (signal.aborted || failed) {
        break;
      }
    }
    // What was on the terminal as the program left it, without anything it printed while being stopped.
    return DRAWS.test(onScreen) ? { steps, screen: Screen.of(onScreen, ...this.size()) } : { steps };
  }

  dispose(): void {
    this.stopProgram();
    this.terminal?.dispose();
  }

  /** Starts a program that opens a window, waits for the window, photographs it, and closes the program. */
  private async launch(command: string, seconds: number, signal: AbortSignal): Promise<{ command: string; raw: string; window?: Picture; problem?: string }> {
    const folder = this.folder();
    if (!folder) {
      return { command, raw: '', problem: 'The window has no folder open.' };
    }
    let child: ChildProcess;
    // The program is started by the learner's shell, so a program built in the project's folder is named the way that shell needs.
    const toRun = commandForTerminal(command, this.profile(), (name) => existsSync(path.join(folder, name)));
    try {
      child = spawn(toRun, { shell: shellFor(this.profile()), cwd: folder, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      return { command: toRun, raw: '', problem: `The program could not be started: ${error instanceof Error ? error.message : String(error)}` };
    }
    this.running = child;
    let raw = '';
    child.stdout?.on('data', (chunk: Buffer) => { raw += chunk.toString(); });
    child.stderr?.on('data', (chunk: Buffer) => { raw += chunk.toString(); });
    const exited = new Promise<number>((resolve) => child.once('exit', (code) => resolve(code ?? 0)));
    let window: Picture | undefined;
    let problem: string | undefined;
    try {
      // Either the window comes, or the program ends first: a program that closes on its own opened nothing.
      const first = await Promise.race([
        captureWindow(child.pid as number, seconds * 1000, signal).then((picture) => ({ picture })),
        exited.then((code) => ({ code })),
      ]);
      if ('picture' in first) {
        window = first.picture;
      } else {
        problem = `It closed by itself before it opened a window, with code ${first.code}.`;
      }
    } catch (error) {
      if (signal.aborted) {
        throw error;
      }
      problem = error instanceof Error ? error.message : String(error);
    } finally {
      this.stopProgram();
    }
    return { command: toRun, raw, ...(window ? { window } : {}), ...(problem ? { problem } : {}) };
  }

  /**
   * Runs a command where the learner can see it, and reads what it prints from the first
   * character. A command that should end is waited for; a program that keeps going is
   * stopped once it has had its time.
   */
  private async execute(command: string, signal: AbortSignal, wait: { kind: 'ends'; timeoutMs: number } | { kind: 'runs'; seconds: number }): Promise<Ended> {
    const terminal = await this.ready(signal);
    if (!terminal) {
      return { raw: '', stopped: false };
    }
    const folder = this.folder();
    const toRun = commandForTerminal(command, this.profile(), (name) => Boolean(folder) && existsSync(path.join(folder as string, name)));
    const execution = terminal.shellIntegration?.executeCommand(toRun);
    if (!execution) {
      return { raw: '', stopped: false };
    }
    let raw = '';
    // Reading starts at once: a terminal only gives what was printed after it was asked.
    const reading = (async () => {
      for await (const piece of execution.read()) {
        raw += piece;
      }
    })();
    const ended = new Promise<number | undefined>((resolve) => {
      const listener = vscode.window.onDidEndTerminalShellExecution((event) => {
        if (event.execution === execution) {
          listener.dispose();
          resolve(event.exitCode);
        }
      });
    });
    const state = { outcome: 'time' as 'time' | 'ended', code: undefined as number | undefined };
    await Promise.race([
      ended.then((code) => {
        state.outcome = 'ended';
        state.code = code;
      }),
      pause(wait.kind === 'ends' ? wait.timeoutMs : wait.seconds * 1000),
    ]);
    if (state.outcome !== 'ended' || signal.aborted) {
      // A program that keeps going has had its time: it is asked to stop, twice if need be.
      // What it had on the screen at that moment is kept apart, since being stopped makes a program print more.
      const shown = raw;
      terminal.sendText('\u0003');
      await Promise.race([ended, pause(STOP_TIMEOUT_MS)]);
      terminal.sendText('\u0003');
      await Promise.race([ended, pause(STOP_TIMEOUT_MS)]);
      await Promise.race([reading, pause(2000)]);
      return { raw, shown, stopped: true };
    }
    await Promise.race([reading, pause(2000)]);
    return { raw, exitCode: state.code ?? 0, stopped: false };
  }

  /** The terminal of Brain's own, opened and ready to say when a command has ended. Nothing if that never comes. */
  private async ready(signal: AbortSignal): Promise<vscode.Terminal | undefined> {
    if (this.terminal && this.terminal.exitStatus !== undefined) {
      this.terminal = undefined; // the learner closed it
    }
    this.terminal ??= vscode.window.createTerminal({
      name: 'Brain: run',
      cwd: this.folder(),
      message: 'Brain builds and runs your program here when you ask it to look at your work. It changes none of your files.',
    });
    const terminal = this.terminal;
    // Shown without taking the pointer's place away from the editor.
    terminal.show(true);
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (!terminal.shellIntegration) {
      if (signal.aborted || Date.now() > deadline) {
        return undefined;
      }
      await pause(200);
    }
    return terminal;
  }

  /**
   * The size the screen is rebuilt at. VS Code does not say how big a terminal is, so a
   * large screen is assumed and its blank edges are cut off: a screen drawn larger than
   * the real terminal comes out whole, where a smaller one would fold it.
   */
  private size(): [number, number] {
    return [SCREEN_COLUMNS, SCREEN_ROWS];
  }

  /** Closes a program Brain started, with everything it started. */
  private stopProgram(): void {
    const child = this.running;
    this.running = undefined;
    if (!child || child.pid === undefined || child.exitCode !== null) {
      return;
    }
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      child.kill();
    }
  }
}

/** What a command printed, for the instructor to read: the beginning and the end, when it is long. */
function shown(text: string): string {
  const clean = text.trim();
  if (clean.length <= MAX_OUTPUT_CHARS) {
    return clean;
  }
  const head = clean.slice(0, MAX_OUTPUT_CHARS * 0.4);
  const tail = clean.slice(-MAX_OUTPUT_CHARS * 0.6);
  return `${head}\n(${clean.length - MAX_OUTPUT_CHARS} characters left out)\n${tail}`;
}
