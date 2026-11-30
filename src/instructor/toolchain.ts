import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';

/**
 * What there is on the learner's computer to build and run their work with. The instructor
 * writes the commands; it can only write ones that work if it knows which compiler is
 * there, and what the terminal is. Nothing is installed or changed here: it only looks.
 */

/** How the computer is asked about itself, so that a test can answer instead. */
export interface Machine {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  /** Runs one command and returns what it printed, or nothing when it could not. */
  run?: (command: string) => Promise<string>;
  exists?: (file: string) => boolean;
  /** What is in a folder, or nothing when there is no such folder. */
  list?: (folder: string) => string[];
}

/** How long a single question to the computer may take. */
const ASK_TIMEOUT_MS = 5000;

/**
 * Asks the computer something by running a command, and returns what it printed. On
 * Windows the command line goes to cmd exactly as written, since cmd reads quotes its
 * own way and a program's path often has a space in it.
 */
function askTheComputer(windows: boolean, env: NodeJS.ProcessEnv): (command: string) => Promise<string> {
  return (command: string) => new Promise<string>((resolve) => {
    // cmd takes off the first and last quote of what follows /c, so the whole command is wrapped in a pair.
    const child = windows
      ? spawn(env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"${command}"`], { windowsVerbatimArguments: true, windowsHide: true, env })
      : spawn('/bin/sh', ['-c', command], { env });
    const timer = setTimeout(() => child.kill(), ASK_TIMEOUT_MS);
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => { out += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { out += chunk.toString(); });
    child.once('error', () => { clearTimeout(timer); resolve(''); });
    child.once('exit', (code) => { clearTimeout(timer); resolve(code === 0 ? out : ''); });
  });
}

/**
 * The compilers and runtimes on the computer, as lines the instructor reads at every
 * turn. Each says what there is, and anything the instructor has to know to use it.
 */
export async function describeTools(shell: string, machine: Machine = {}): Promise<string[]> {
  const platform = machine.platform ?? process.platform;
  const env = machine.env ?? process.env;
  const windows = platform === 'win32';
  const ask = machine.run ?? askTheComputer(windows, env);
  const exists = machine.exists ?? ((file: string) => existsSync(file));
  const list = machine.list ?? safeReaddir;
  const found = async (name: string): Promise<string | undefined> => {
    const asked = (await ask(windows ? `where ${name}` : `command -v ${name}`)).split(/\r?\n/)[0]?.trim();
    return asked && !/could not find|not recognized|not found|no such|^info:/i.test(asked) ? asked : undefined;
  };
  const firstLine = async (command: string): Promise<string> => (await ask(command)).split(/\r?\n/).find((line) => line.trim())?.trim() ?? '';

  const lines: string[] = [];
  lines.push(`- Terminal: ${shell}. Brain runs commands in the same kind of terminal, so write commands for it.`);
  if (windows) {
    lines.push("- A program built into the current folder is run as .\\name.exe in PowerShell, as name.exe in cmd, and as ./name.exe in Git Bash.");
  }

  const msvc = windows ? await findMsvc(env, ask, exists, list) : undefined;
  const gpp = await found('g++');
  if (msvc) {
    lines.push(`- C++: Microsoft's compiler, cl, version ${msvc.version}, from ${msvc.edition}. It is not on the PATH, so a command that uses cl must first load its environment, all in one command.`);
    lines.push(`  In PowerShell: ${msvc.prefixPowerShell} <the cl command>`);
    lines.push(`  In cmd: ${msvc.prefixCmd} <the cl command>`);
    lines.push('  Build with: cl /EHsc /W3 /Fe:name.exe file.cpp   (it makes name.obj too; that is normal)');
  }
  if (gpp) {
    lines.push(`- C++: g++ at ${gpp} (${await firstLine(`"${gpp}" --version`)}). Build with: g++ -std=c++17 -o ${windows ? 'name.exe' : 'name'} file.cpp`);
  }
  if (!msvc && !gpp) {
    lines.push('- C++: no compiler was found. The first step has to be installing one, in the way a beginner can follow.');
  }
  if (windows) {
    lines.push('- Graphics, sound and keys: no library for them was found. A program can still open a window of its own with the functions Windows provides (windows.h) and draw on it pixel by pixel, read the keys and play sounds the same way. That needs nothing installed.');
  }

  const py = (await found('python')) ?? (windows ? await found('py') : undefined);
  if (py) {
    lines.push(`- Python (${await firstLine(`"${py}" --version`)}). Run with: python file.py`);
  }
  const node = await found('node');
  if (node) {
    lines.push(`- Node.js (${await firstLine(`"${node}" --version`)}), for JavaScript. Run with: node file.js`);
  }
  const cargo = await found('cargo');
  if (cargo) {
    lines.push(`- Rust (${await firstLine(`"${cargo}" --version`)}). Build and run with: cargo run`);
  }
  const go = await found('go');
  if (go) {
    lines.push(`- Go (${await firstLine(`"${go}" version`)}). Run with: go run file.go`);
  }
  const java = (await found('javac')) ?? (await found('java'));
  if (java) {
    lines.push(`- Java (${(await firstLine(`"${java}" -version`)).replace(/^javac? /, '')}). Build with: javac Main.java. Run with: java Main`);
  }
  const dotnet = await found('dotnet');
  if (dotnet) {
    lines.push(`- .NET (${await firstLine(`"${dotnet}" --version`)}), for C#. Create a project with: dotnet new console -o name. Run with: dotnet run`);
  }
  return lines;
}

/** Microsoft's compiler, and how to get at it from a terminal. */
interface Msvc {
  version: string;
  edition: string;
  prefixPowerShell: string;
  prefixCmd: string;
  /** The file that loads the compiler's environment, which a command has to run first. */
  vars: string;
}

/**
 * The file that loads the environment of Microsoft's compiler, when that compiler is on
 * this computer: what a command has to run first to be able to use `cl`.
 */
export async function msvcEnvironment(machine: Machine = {}): Promise<string | undefined> {
  const windows = (machine.platform ?? process.platform) === 'win32';
  const env = machine.env ?? process.env;
  const msvc = windows
    ? await findMsvc(env, machine.run ?? askTheComputer(windows, env), machine.exists ?? ((file: string) => existsSync(file)), machine.list ?? safeReaddir)
    : undefined;
  return msvc?.vars;
}

async function findMsvc(env: NodeJS.ProcessEnv, ask: (command: string) => Promise<string>, exists: (file: string) => boolean, list: (folder: string) => string[]): Promise<Msvc | undefined> {
  // The installer's own question book says where Visual Studio is, when it is there.
  const vswhere = env['ProgramFiles(x86)'] && windowsPath(env['ProgramFiles(x86)'], 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  let install = vswhere && exists(vswhere)
    ? (await ask(`"${vswhere}" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`)).split(/\r?\n/)[0]?.trim()
    : '';
  if (!install && env['ProgramFiles(x86)']) {
    // Without vswhere, look where it is always put.
    const root = windowsPath(env['ProgramFiles(x86)'], 'Microsoft Visual Studio');
    for (const year of list(root)) {
      for (const edition of list(windowsPath(root, year))) {
        if (exists(windowsPath(root, year, edition, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat'))) {
          install = windowsPath(root, year, edition);
        }
      }
    }
  }
  if (!install || !exists(windowsPath(install, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat'))) {
    return undefined;
  }
  const tools = windowsPath(install, 'VC', 'Tools', 'MSVC');
  const newest = list(tools).filter((name) => /^\d+\.\d+/.test(name)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
  if (!newest || !exists(windowsPath(tools, newest, 'bin', 'Hostx64', 'x64', 'cl.exe'))) {
    return undefined;
  }
  // The folder is numbered 14.xx for the toolset; the compiler calls itself 19.xx.
  const version = newest.replace(/^14\.(\d+).*/, '19.$1');
  // The last two folders of the installation say which edition it is: "2022", then "BuildTools" or "Community".
  const folders = install.split('\\');
  const edition = `${folders[folders.length - 1]} ${folders[folders.length - 2]}`;
  const vars = windowsPath(install, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat');
  return {
    version,
    edition,
    vars,
    prefixPowerShell: `cmd /c 'call "${vars}" >nul &&'`,
    prefixCmd: `call "${vars}" >nul &&`,
  };
}

/** A path on Windows, whichever system is asking about it: the usual way of joining would use this system's own separator. */
function windowsPath(...parts: string[]): string {
  return parts.join(String.fromCharCode(92));
}

function safeReaddir(folder: string): string[] {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
}

/**
 * The name of the terminal the learner types in, which is the one Brain runs commands
 * in. Taken from VS Code's setting for it, and otherwise the one VS Code starts with.
 */
export function terminalName(defaultProfile: string | undefined, platform: NodeJS.Platform = process.platform): string {
  if (defaultProfile) {
    return defaultProfile;
  }
  return platform === 'win32' ? 'PowerShell' : platform === 'darwin' ? 'zsh' : 'bash';
}
