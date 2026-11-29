/**
 * What the instructor is shown about the learner's work. Everything here is text for a
 * model to read. Gathering the files is done elsewhere; this file decides what is worth
 * showing and how to lay it out.
 */

/** The most lines any one file contributes. */
export const MAX_FILE_LINES = 300;
/** Roughly six thousand tokens: enough for a small project, small enough to stay quick and cheap. */
export const MAX_TOTAL_CHARS = 24_000;
/** The most recent commands that are shown. */
export const MAX_TERMINAL_RUNS = 4;
export const MAX_TERMINAL_CHARS = 1_500;
/** The most lines shown of what was put in or taken out. */
export const MAX_CHANGE_LINES = 40;

export interface FileView {
  path: string;
  lines: string[];
  /** The learner has it open in an editor. */
  open: boolean;
  /** It changed since the instructor's last reply. */
  changed: boolean;
  /** Only its first lines are shown. */
  truncated: boolean;
}

/** Something the learner ran in the terminal. */
export interface TerminalRun {
  command: string;
  output: string;
  exitCode: number | undefined;
}

/** One place in a file where lines were put in or taken out. */
export interface ChangeHunk {
  /** The line, in the file as it is now, where the change starts. */
  at: number;
  /** Lines taken out, as they were. */
  removed: string[];
  /** Lines put in, as they are now. */
  added: string[];
}

/** How a file changed between two looks: every place that differs, in order. */
export interface FileChange {
  path: string;
  hunks: ChangeHunk[];
  /** The file did not exist at the last look. */
  created: boolean;
  /** There was more to the change than is shown. */
  truncated: boolean;
}

export interface Snapshot {
  files: FileView[];
  /** Files that exist but were left out to stay within budget. */
  omitted: string[];
  terminal: TerminalRun[];
  /** What is different in the files since the look before. Nothing on a first look. */
  changes: FileChange[];
}

export interface CandidateFile {
  /** Path from the workspace root, with forward slashes. */
  path: string;
  text: string;
  open: boolean;
  changed: boolean;
}

/**
 * What a file is never when it holds something a person wrote, whatever the language:
 * programs and libraries as built, the pieces a compiler leaves, pictures, sound, films,
 * archives, fonts, databases, and files that only a tool reads.
 */
const NOT_TEXT = new Set([
  'exe', 'dll', 'so', 'dylib', 'a', 'lib', 'o', 'obj', 'class', 'jar', 'war', 'pyc', 'pyo', 'pyd', 'node', 'wasm', 'pdb', 'ilk',
  'png', 'jpg', 'jpeg', 'gif', 'bmp', 'ico', 'webp', 'avif', 'tiff', 'psd', 'pdf',
  'zip', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'tar', 'iso', 'dmg',
  'mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'mp4', 'mkv', 'avi', 'mov', 'webm',
  'woff', 'woff2', 'ttf', 'otf', 'eot', 'db', 'sqlite', 'sqlite3', 'dat', 'bin', 'cache', 'map', 'lock',
]);
/** Folders that hold what tools make of the work, or their own state, rather than the work itself. */
const SKIP_FOLDERS = new Set([
  'node_modules', '.git', '.venv', 'venv', '__pycache__', '__pypackages__', 'out', 'build', 'dist', 'target', 'obj',
  'cmakefiles', '.cache', '.idea', '.vs', '.zig-cache', 'zig-out', '.dart_tool', '.gradle', '.mypy_cache', '.pytest_cache', '.ruff_cache',
  '.vscode-test', 'coverage',
]);

/**
 * Whether a file is worth showing to the model: anything that is text, in any language.
 * False for what it does not need (installed packages, built output, pictures and the
 * like) and for files that often hold secrets, which never leave this computer. Whether
 * a file really is text is checked when it is read.
 */
export function isShareable(path: string): boolean {
  const parts = path.replace(/\\/g, '/').split('/');
  const name = (parts[parts.length - 1] ?? '').toLowerCase();
  if (parts.slice(0, -1).some((part) => SKIP_FOLDERS.has(part.toLowerCase()) || /\.dir$/i.test(part))) {
    return false;
  }
  if (/lock\.(json|ya?ml)$/.test(name) || name.endsWith('.lock') || name.endsWith('.min.js')) {
    return false;
  }
  // An example environment file is documentation. Any other .env file may hold real secrets.
  if (/^\.env\.(example|sample|template)$/.test(name)) {
    return true;
  }
  if (/^\.env(\.|$)/.test(name)) {
    return false;
  }
  if (/^(credentials|secrets?|id_rsa|id_dsa|id_ecdsa|id_ed25519|\.netrc|\.npmrc|\.git-credentials)(\.|$)/.test(name)) {
    return false;
  }
  if (/\.(pem|key|p12|pfx|jks|keystore)$/.test(name)) {
    return false;
  }
  // The last part of the name, or the whole of a name that starts with a dot: ".gitignore" is not a "gitignore" file.
  const stem = name.startsWith('.') && !name.slice(1).includes('.') ? '' : name;
  const extension = stem.includes('.') ? stem.slice(stem.lastIndexOf('.') + 1) : '';
  return !NOT_TEXT.has(extension);
}

/**
 * Chooses which files to show and in what order: what is open, then what changed, then the
 * rest, smallest path first, until the budget runs out. The first file is always shown.
 */
export function chooseFiles(candidates: CandidateFile[], budget: number = MAX_TOTAL_CHARS): Pick<Snapshot, 'files' | 'omitted'> {
  const rank = (file: CandidateFile): number => (file.open ? 0 : file.changed ? 1 : 2);
  const ordered = [...candidates].sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path));
  const files: FileView[] = [];
  const omitted: string[] = [];
  let left = budget;
  for (const candidate of ordered) {
    if (files.length > 0 && candidate.text.length > left) {
      omitted.push(candidate.path);
      continue;
    }
    const all = toLines(candidate.text);
    const lines = all.slice(0, MAX_FILE_LINES);
    files.push({
      path: candidate.path,
      lines,
      open: candidate.open,
      changed: candidate.changed,
      truncated: lines.length < all.length,
    });
    left -= candidate.text.length;
  }
  return { files, omitted };
}

/** The files with line numbers, the way the instructor is told to copy text from. */
export function renderSnapshot(snapshot: Snapshot): string {
  const out: string[] = [];
  if (snapshot.files.length === 0) {
    out.push('(There are no files to show yet.)');
  }
  for (const file of snapshot.files) {
    const notes = [
      file.open && 'open in the editor',
      file.changed && 'changed since the last reply',
      file.truncated && `only the first ${file.lines.length} of its lines shown`,
    ].filter(Boolean);
    out.push(`--- ${file.path} (${file.lines.length} lines${notes.length ? `; ${notes.join(', ')}` : ''}) ---`);
    file.lines.forEach((line, index) => out.push(`${String(index + 1).padStart(4)}|${line}`));
  }
  if (snapshot.omitted.length > 0) {
    const shown = snapshot.omitted.slice(0, 30).join(', ');
    const rest = snapshot.omitted.length - 30;
    out.push(`(Left out to stay within budget: ${shown}${rest > 0 ? `, and ${rest} more` : ''}.)`);
  }
  return out.join('\n');
}

export function renderTerminal(runs: TerminalRun[]): string {
  return runs
    .map((run) => [
      `$ ${run.command}`,
      trimMiddle(run.output.trim(), MAX_TERMINAL_CHARS) || '(it printed nothing)',
      run.exitCode === undefined ? '' : `(exit code ${run.exitCode})`,
    ].filter(Boolean).join('\n'))
    .join('\n\n');
}

/**
 * A file's text as lines, whichever way its lines end, counted the way the editor counts
 * them: a file that ends with a line break has an empty line after it, which the cursor
 * can sit on and a new line can be typed on.
 */
export function toLines(text: string): string[] {
  return text.split(/\r\n|\r|\n/);
}

/** Above this many line pairs, comparing every line with every other line is skipped. */
const FULL_DIFF_LIMIT = 1_000_000;

/**
 * What is different between two versions of a file: every place that differs, with the
 * lines that were taken out and the lines that were put in there. Nothing changed gives
 * nothing. A file there was no earlier version of counts as new.
 */
export function diffLines(path: string, before: string[] | undefined, after: string[], cap = MAX_CHANGE_LINES): FileChange | undefined {
  if (before === undefined) {
    return after.length === 0
      ? undefined
      : { path, created: true, hunks: [{ at: 1, removed: [], added: after.slice(0, cap) }], truncated: after.length > cap };
  }
  const hunks = changedHunks(before, after);
  if (hunks.length === 0) {
    return undefined;
  }
  let shown = 0;
  let truncated = false;
  const kept: ChangeHunk[] = [];
  for (const hunk of hunks) {
    const removed = hunk.removed.slice(0, Math.max(0, cap - shown));
    shown += removed.length;
    const added = hunk.added.slice(0, Math.max(0, cap - shown));
    shown += added.length;
    if (removed.length < hunk.removed.length || added.length < hunk.added.length) {
      truncated = true;
    }
    if (removed.length > 0 || added.length > 0) {
      kept.push({ at: hunk.at, removed, added });
    }
  }
  return { path, created: false, hunks: kept, truncated };
}

/**
 * Finds where two versions of a file differ, by keeping the longest run of lines they
 * have in common and repeating on what is left on either side of it.
 */
function changedHunks(before: string[], after: string[]): ChangeHunk[] {
  const n = before.length;
  const m = after.length;
  if (n * m > FULL_DIFF_LIMIT) {
    return oneStretch(before, after);
  }
  // table[i][j] is how many lines the two versions share from before[i] and after[j] onwards.
  const width = m + 1;
  const table = new Int32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] = before[i] === after[j]
        ? table[(i + 1) * width + j + 1] + 1
        : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }

  const hunks: ChangeHunk[] = [];
  let open: ChangeHunk | undefined;
  const close = (): void => {
    if (open && (open.removed.length > 0 || open.added.length > 0)) {
      hunks.push(open);
    }
    open = undefined;
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      close();
      i += 1;
      j += 1;
    } else {
      if (!open) {
        open = { at: j + 1, removed: [], added: [] };
      }
      // Take out a line when what is left without it is worth at least as much as what is left by putting one in.
      if (j >= m || (i < n && table[(i + 1) * width + j] >= table[i * width + j + 1])) {
        open.removed.push(before[i]);
        i += 1;
      } else {
        open.added.push(after[j]);
        j += 1;
      }
    }
  }
  close();
  return hunks;
}

/** For files too long to compare line by line: one stretch from the first to the last line that differs. */
function oneStretch(before: string[], after: string[]): ChangeHunk[] {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) {
    start += 1;
  }
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  const removed = before.slice(start, endBefore);
  const added = after.slice(start, endAfter);
  return removed.length === 0 && added.length === 0 ? [] : [{ at: start + 1, removed, added }];
}

/** The changes as the instructor is shown them: lines taken out with a minus, lines put in with a plus. */
export function renderChanges(changes: FileChange[]): string {
  const count = (lines: string[]): string => `${lines.length} line${lines.length === 1 ? '' : 's'}`;
  const hunk = (change: FileChange, part: ChangeHunk): string => {
    const what = [
      part.added.length > 0 ? `${count(part.added)} put in` : '',
      part.removed.length > 0 ? `${count(part.removed)} taken out` : '',
    ].filter(Boolean).join(', ');
    return [
      `${change.path}, from line ${part.at}: ${what}`,
      ...part.removed.map((line) => `-${line}`),
      ...part.added.map((line) => `+${line}`),
    ].join('\n');
  };
  return changes
    .map((change) => {
      if (!change.created) {
        return change.hunks.map((part) => hunk(change, part)).join('\n\n');
      }
      const added = change.hunks[0]?.added ?? [];
      return [
        `${change.path}: a new file${change.truncated ? `, its first ${added.length} lines` : `, ${count(added)}`}`,
        ...added.map((line) => `+${line}`),
      ].join('\n');
    })
    .join('\n\n');
}

/** Keeps the start and the end of something long: an error is usually at the end. */
function trimMiddle(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  const head = text.slice(0, Math.floor(max * 0.4));
  const tail = text.slice(-Math.floor(max * 0.6));
  return `${head}\n(${text.length - head.length - tail.length} characters left out)\n${tail}`;
}
