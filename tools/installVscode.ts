import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import * as path from 'node:path';

/**
 * Packages the extension and installs that package into VS Code, replacing the copy that
 * is already there. Run with `npm run deploy`. VS Code has to be restarted afterwards to
 * use the new copy.
 */

const project = path.join(__dirname, '..', '..');

function run(command: string, args: string[]): void {
  console.log(`> ${command} ${args.join(' ')}`);
  // On Windows the packaging tool and the VS Code launcher are batch files, which need a
  // shell; and a launcher whose folder has a space in its name needs its own quotes there.
  const shell = process.platform === 'win32';
  const program = shell && command.includes(' ') ? `"${command}"` : command;
  const result = spawnSync(program, args, { cwd: project, stdio: 'inherit', shell });
  if (result.status !== 0) {
    console.error(`That did not work (exit ${result.status}).`);
    process.exit(result.status ?? 1);
  }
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

const launcher = findVsCodeLauncher();
if (!launcher) {
  console.error('Could not find VS Code. In VS Code, run "Shell Command: Install \'code\' command in PATH", then try again.');
  process.exit(1);
}

run(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', '@vscode/vsce', 'package', '--allow-missing-repository']);

const packages = readdirSync(project).filter((name) => /^brain-\d+\.\d+\.\d+\.vsix$/.test(name)).sort();
const newest = packages[packages.length - 1];
if (!newest) {
  console.error('No brain-x.y.z.vsix was found after packaging.');
  process.exit(1);
}
run(launcher, ['--install-extension', path.join(project, newest)]);
run(launcher, ['--list-extensions', '--show-versions']);
