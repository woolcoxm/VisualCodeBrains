import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { startMockModel, type MockModel } from '../support/mockModel';
import { replayReply } from '../demo/scenario';
import { firstRequestLooksRight, MOCK_MODEL, mockReply } from '../support/mockLesson';

/**
 * Starts a real VS Code window with the extension in it and something for it to do, then
 * prints what that reported. A window opens on screen; leave it be.
 *
 * On its own, it runs the check (smoke/run.ts) against a stand-in model on this computer,
 * so that everything around the model is tested without a key.
 *
 * With BRAIN_LIVE=1 in the environment the check talks to a real model instead, named by
 * BRAIN_API_URL, BRAIN_MODEL and BRAIN_API_KEY, and quotes what that model said.
 *
 * With BRAIN_INSTALLED=1 it loads the copy of the extension that is installed in VS Code
 * rather than the project's working copy, and skips the lesson steps.
 *
 * With BRAIN_DEMO=1 it does not check anything: it runs a whole scripted lesson
 * (demo/run.ts) against the model named in the environment, for taking pictures of.
 * With BRAIN_PROJECT_DIR naming a folder and BRAIN_CONTINUE=1, the lesson goes on from
 * where an earlier run left it, in that folder.
 *
 * With BRAIN_REPLAY=1 it replays one step of a real lesson (demo/replay.ts) with a learner
 * that types like a person, against a stand-in instructor that answers with that lesson's
 * words, so that what Brain does to a step while it is typed can be seen and photographed.
 * Nothing needs a model service for it.
 *
 * The exit code is 1 when anything failed or the run never finished.
 */

const LIVE = process.env.BRAIN_LIVE === '1';
/** Load the extension as it was installed, rather than the project's working copy. */
const INSTALLED = process.env.BRAIN_INSTALLED === '1';
/** Run the scripted lesson for pictures, rather than the check. */
const DEMO = process.env.BRAIN_DEMO === '1';
/** Replay one step of a real lesson as it is typed, for pictures. */
const REPLAY = process.env.BRAIN_REPLAY === '1';
const project = path.join(__dirname, '..', '..');
const resultFile = path.join(project, 'build', DEMO || REPLAY ? 'demo-result.txt' : 'smoke-result.txt');
/**
 * With BRAIN_PROJECT_DIR naming a folder, the learner's project lives there for good, and VS Code's
 * own state for the run lives beside it: a lesson can then be picked up where it stood
 * (BRAIN_CONTINUE=1 in demo/run.ts), over many runs. Without it, everything is made in a
 * temporary place and thrown away at the end.
 */
const PROJECT_DIR = process.env.BRAIN_PROJECT_DIR ? path.resolve(process.env.BRAIN_PROJECT_DIR) : undefined;
/** With BRAIN_PROFILE naming a folder that already holds a VS Code profile (a "user" folder beside "extensions"), it is used and kept: that shows what someone who has used Brain before will see. */
const PROFILE = process.env.BRAIN_PROFILE ? path.resolve(process.env.BRAIN_PROFILE) : undefined;
// VS Code's own state for a project that lives on sits in the temporary folder, under a fixed name, so that it is found again next time.
const scratch = PROFILE ?? (PROJECT_DIR ? path.join(os.tmpdir(), 'brain-project-vscode') : path.join(os.tmpdir(), `brain-smoke-${process.pid}`));
/** With BRAIN_HOLD_SECONDS set, the window stays open on a known picture for that long at the end. */
const HOLD_MS = Number(process.env.BRAIN_HOLD_SECONDS ?? 0) * 1000;
/** A lesson for a big project can run for hours, in stretches. The plain check builds and starts programs, so it has four minutes; a step typed like a person takes up to half an hour. */
const TIMEOUT_MS = DEMO ? 4 * 3_600_000 : REPLAY ? 1_800_000 : (LIVE ? 420_000 : 240_000) + HOLD_MS;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** What the run inside VS Code wrote, once it says that it has finished. */
function finishedReport(): string | undefined {
  const text = existsSync(resultFile) ? readFileSync(resultFile, 'utf8') : undefined;
  return text && /^(PASSED|FAILED|DONE)/m.test(text) ? text : undefined;
}

/** The `code` command that ships with VS Code. It is only on the PATH if it has been added there. */
function findVsCodeLauncher(): string | undefined {
  if (process.env.VSCODE_CLI) {
    return process.env.VSCODE_CLI;
  }
  const installs = [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft VS Code'),
  ].filter((folder): folder is string => Boolean(folder));
  const launcher = process.platform === 'win32' ? 'code.cmd' : 'code';
  return installs.map((install) => path.join(install, 'bin', launcher)).find((candidate) => existsSync(candidate));
}

async function main(): Promise<void> {
  const launcher = findVsCodeLauncher();
  if (!launcher) {
    console.error('Could not find VS Code. In VS Code, run "Shell Command: Install \'code\' command in PATH", then try again.');
    process.exit(1);
  }
  if ((LIVE || DEMO) && !(process.env.BRAIN_API_URL && process.env.BRAIN_MODEL)) {
    console.error('Set BRAIN_API_URL and BRAIN_MODEL in the environment, and BRAIN_API_KEY if the service asks for one.');
    process.exit(1);
  }
  rmSync(resultFile, { force: true });

  // A learner's project: the sample program on its own, so that what happens is about it and
  // nothing else. The scripted lesson starts from an empty folder, as a new project would,
  // or from the folder it lives in for good.
  const learner = PROJECT_DIR ?? path.join(scratch, DEMO ? 'snake-game' : REPLAY ? 'replay' : 'project');
  mkdirSync(path.join(learner, 'sample'), { recursive: true });
  if (!DEMO && !REPLAY) {
    copyFileSync(path.join(project, 'sample', 'todo.js'), path.join(learner, 'sample', 'todo.js'));
  }
  if (REPLAY) {
    // Pictures of an earlier replay are not pictures of this one.
    const earlier = path.join(project, 'build', 'demo');
    for (const name of existsSync(earlier) ? readdirSync(earlier).filter((name) => /^shot-\d+\.(png|done)$/.test(name)) : []) {
      rmSync(path.join(earlier, name), { force: true });
    }
  }

  // The extension reads the model's address from the environment first, and hands it down to VS Code.
  const mock = REPLAY
    ? await startMockModel(replayReply, { key: 'test-key', delay: (call) => (call === 0 ? 0 : 20_000) })
    : LIVE || INSTALLED || DEMO ? undefined : await startMockModel(mockReply, { key: 'test-key' });
  if (INSTALLED && !LIVE) {
    process.env.BRAIN_NO_LESSON = '1';
  }
  if (mock) {
    process.env.BRAIN_API_URL = mock.url;
    process.env.BRAIN_MODEL = MOCK_MODEL;
    process.env.BRAIN_API_KEY = 'test-key';
  }

  // VS Code only runs something against an extension it has been pointed at, so the installed
  // copy is pointed at by its folder. What runs is then exactly what was installed.
  const installed = path.join(os.homedir(), '.vscode', 'extensions', `woolc.brain-${version()}`);
  if (INSTALLED && !existsSync(path.join(installed, 'package.json'))) {
    console.error(`Brain is not installed in VS Code (nothing at ${installed}). Run "npm run deploy" first.`);
    process.exit(1);
  }
  const developmentPath = INSTALLED ? installed : project;

  // VS Code's own first-run pages are not what this is about: a fresh profile is told to skip them.
  // For pictures, everything is made bigger so that the words stay readable when shrunk.
  const profile = path.join(scratch, 'user');
  mkdirSync(path.join(profile, 'User'), { recursive: true });
  writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
    'workbench.startupEditor': 'none',
    'workbench.welcome.enabled': false,
    'workbench.welcomePage.walkthroughs.openOnInstall': false,
    'chat.welcomePage.signIn.enabled': false,
    'workbench.tips.enabled': false,
    // In the lesson for pictures, VS Code's own Comments panel is kept from opening under
    // every file that has a hint in it.
    ...(DEMO ? { 'window.zoomLevel': 1.5, 'comments.openView': 'never' } : {}),
  }, null, 2));

  const args = [
    '--new-window',
    '--maximize',
    '--disable-workspace-trust',
    // A separate profile keeps this away from real settings, and lets the window's exit end VS Code.
    `--user-data-dir=${path.join(scratch, 'user')}`,
    `--extensions-dir=${path.join(scratch, 'extensions')}`,
    // The project's working copy, or the copy that was installed in VS Code.
    `--extensionDevelopmentPath=${developmentPath}`,
    `--extensionTestsPath=${path.join(project, 'out', DEMO || REPLAY ? 'demo' : 'smoke', REPLAY ? 'replay.js' : 'run.js')}`,
    learner,
  ];
  const commandLine = `"${launcher}" ${args.join(' ')}`;
  const child = process.platform === 'win32'
    // The command line goes to Windows exactly as written. The outer pair of quotes is
    // cmd.exe's; the pair around the launcher keeps its folder's space in one piece.
    ? spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"${commandLine}"`], { windowsVerbatimArguments: true, stdio: ['ignore', 'pipe', 'pipe'] })
    : spawn(launcher, args, { stdio: ['ignore', 'pipe', 'pipe'] });

  let output = '';
  child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });

  let reported = false;
  const report = async (timedOut: boolean): Promise<void> => {
    if (reported) {
      return;
    }
    reported = true;
    clearInterval(poll);
    clearTimeout(deadline);
    const result = finishedReport();
    if (!result) {
      // Keep VS Code's logs from this run: they are the only way to see where a failure happened.
      const partial = existsSync(resultFile) ? readFileSync(resultFile, 'utf8') : undefined;
      console.error(partial
        ? 'The run inside VS Code stopped before it finished. This is how far it got:'
        : timedOut
          ? 'Gave up waiting: the run inside VS Code never reported back.'
          : 'VS Code closed before the run reported back.');
      if (output.trim()) {
        console.error(output.split('\n').slice(-25).join('\n'));
      }
      console.error(`VS Code's logs from this run are in ${scratch}`);
      if (partial) {
        console.error(partial);
      }
      await mock?.close();
      process.exit(1);
    }
    await mock?.close();
    console.log(result);
    if (DEMO && /^FAILED/m.test(result)) {
      // The lesson closes its own window even when it gives up, and that gentle close is what makes VS Code
      // save the lesson's state. Only a window still there half a minute later, because the lesson broke
      // before it could close it, is closed by force.
      await pause(30_000);
      closeWindow(child);
    }
    if (mock && !REPLAY) {
      console.log(standInSummary(mock));
    }
    // The window closes a moment after it writes its result; give VS Code time to let go of its files.
    // A project that lives in its own folder for good is left there, and so is a profile that was given.
    for (let attempt = 0; attempt < 20 && !PROJECT_DIR && !PROFILE; attempt++) {
      try {
        rmSync(scratch, { recursive: true, force: true });
        break;
      } catch {
        await pause(500);
      }
    }
    process.exit(/^FAIL/m.test(result) ? 1 : 0);
  };

  // The `code` command hands over to VS Code and exits at once, so the process ending means
  // nothing. The run inside VS Code signals by writing its file, and that is what is waited for.
  const poll = setInterval(() => {
    if (finishedReport()) {
      void report(false);
    }
  }, 500);
  const deadline = setTimeout(() => {
    closeWindow(child);
    void report(true);
  }, TIMEOUT_MS);

  child.on('error', (error) => {
    console.error(`Could not start VS Code: ${error.message}`);
    process.exit(1);
  });
}

/** Ends the VS Code window that was started. Killing the shell alone would leave it open. */
function closeWindow(child: ChildProcess): void {
  if (process.platform === 'win32' && child.pid !== undefined) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill();
  }
}

/** What the stand-in model was actually asked, which is the one thing it can tell about a real model. */
function standInSummary(mock: MockModel): string {
  const calls = mock.calls();
  const lines = [`The stand-in model was asked ${calls.length} time${calls.length === 1 ? '' : 's'}. The first request carried:`];
  for (const [what, yes] of Object.entries(firstRequestLooksRight(calls[0]))) {
    lines.push(`  ${yes ? 'yes' : 'NO '}  ${what}`);
  }
  return lines.join('\n');
}

/** The extension's version, which the folder it is installed in is named after. */
function version(): string {
  return (JSON.parse(readFileSync(path.join(project, 'package.json'), 'utf8')) as { version: string }).version;
}

void main();
