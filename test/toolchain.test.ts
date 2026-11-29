import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeTools, terminalName } from '../src/instructor/toolchain';

const VS = 'C:\\Program Files (x86)\\Microsoft Visual Studio';
const BUILD_TOOLS = `${VS}\\2022\\BuildTools`;

test('the instructor is told what there is to build and run with, and how to reach the compiler that is not on the PATH', async () => {
  const asked: string[] = [];
  const answers: Record<string, string> = {
    'where g++': '',
    'where python': 'C:\\Python314\\python.exe',
    '"C:\\Python314\\python.exe" --version': 'Python 3.14.2\r\n',
    'where node': 'C:\\Program Files\\nodejs\\node.exe',
    '"C:\\Program Files\\nodejs\\node.exe" --version': 'v26.13.1',
    'where cargo': 'INFO: Could not find files for the given pattern(s).',
    [ `"${VS}\\Installer\\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath` ]: `${BUILD_TOOLS}\r\n`,
  };
  const lines = await describeTools('PowerShell', {
    platform: 'win32',
    env: { 'ProgramFiles(x86)': 'C:\\Program Files (x86)' },
    run: async (command: string) => {
      asked.push(command);
      return answers[command] ?? '';
    },
    exists: (file) => /vcvars64\.bat$|vswhere\.exe$/.test(file) || file.endsWith('14.44.35207\\bin\\Hostx64\\x64\\cl.exe'),
    list: (folder) => (folder.endsWith('\\VC\\Tools\\MSVC') ? ['14.44.35207', '14.29.30133'] : []),
  });
  const text = lines.join('\n');
  assert.equal(lines[0], '- Terminal: PowerShell. Brain runs commands in the same kind of terminal, so write commands for it.');
  assert.match(text, /version 19\.44, from BuildTools 2022/, 'the compiler is named by the version it calls itself');
  assert.match(text, /In PowerShell: cmd \/c 'call "C:\\Program Files \(x86\)\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Auxiliary\\Build\\vcvars64\.bat" >nul &&' <the cl command>/);
  assert.match(text, /In cmd: call "C:\\Program Files \(x86\)\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Auxiliary\\Build\\vcvars64\.bat" >nul && <the cl command>/);
  assert.match(text, /- Python \(Python 3\.14\.2\)\. Run with: python file\.py/);
  assert.match(text, /- Node\.js \(v26\.13\.1\)/);  assert.equal(lines.some((line) => /^- (Rust|Go|Java|\.NET)/.test(line) || /g\+\+ at/.test(line)), false, 'nothing is claimed that was not found');
  assert.match(text, /is run as \.\\name\.exe in PowerShell/);
});

test('with nothing installed, the instructor is told that the first step is installing, and not a command that would fail', async () => {
  const lines = await describeTools('cmd', { platform: 'win32', env: {}, run: async () => '', exists: () => false, list: () => [] });
  assert.equal(lines.some((line) => /no compiler was found/.test(line)), true);
  assert.equal(lines.some((line) => /cl |g\+\+/.test(line)), false);
});

test('on another system the compiler is looked for on the path, and nothing says otherwise', async () => {
  const lines = await describeTools('zsh', {
    platform: 'darwin',
    run: async (command) => (command === 'command -v g++' ? '/opt/homebrew/bin/g++' : command === '"/opt/homebrew/bin/g++" --version' ? 'Apple clang version 16' : ''),
    exists: () => false,
    list: () => [],
  });
  assert.equal(lines[0], '- Terminal: zsh. Brain runs commands in the same kind of terminal, so write commands for it.');
  assert.match(lines.join('\n'), /- C\+\+: g\+\+ at \/opt\/homebrew\/bin\/g\+\+ \(Apple clang version 16\)/);
  assert.equal(lines.some((line) => /Microsoft|name\.exe/.test(line)), false);
});

test('the terminal is the one the learner chose, and otherwise the one VS Code starts with', () => {
  assert.equal(terminalName(undefined, 'win32'), 'PowerShell');
  assert.equal(terminalName(undefined, 'darwin'), 'zsh');
  assert.equal(terminalName(undefined, 'linux'), 'bash');
  assert.equal(terminalName('Git Bash', 'win32'), 'Git Bash');
});
