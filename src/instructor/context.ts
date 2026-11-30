/**
 * What the instructor is shown about the learner's work. Everything here is text for a
 * model to read. Gathering the files is done elsewhere; this file decides what is worth
 * showing and how to lay it out.
 */

/** The most lines a file may have to be shown whole. */
export const MAX_FILE_LINES = 500;
/**
 * How much of the files is shown, in characters: about twelve thousand tokens. Enough
 * for the file in hand and a map of everything else; small enough that a reply still
 * comes quickly on a project of any size.
 */
export const MAX_TOTAL_CHARS = 48_000;
/** The most recent commands that are shown. */
export const MAX_TERMINAL_RUNS = 4;
export const MAX_TERMINAL_CHARS = 1_500;
/** The most lines shown of what was put in or taken out. */
export const MAX_CHANGE_LINES = 40;
/** How many characters the outline of a file may take. */
const OUTLINE_CHARS = 3_000;
/** Lines on each side of a line that was put in since the last reply. */
const AROUND_CHANGE = 6;
/** The most places in one file that are shown around. */
const MAX_WINDOWS = 8;

export interface FileView {
  path: string;
  /** The lines shown. */
  lines: string[];
  /**
   * The number in the file of each line shown, when they are chosen lines rather than
   * the first ones: `lines[i]` is line `at[i]`. Left out when the file is shown whole or
   * from its first line.
   */
  at?: number[];
  /** How many lines the file has. */
  of?: number;
  /** The learner has it open in an editor. */
  open: boolean;
  /** It changed since the instructor's last reply. */
  changed: boolean;
  /** Not all of its lines are shown. */
  truncated: boolean;
  /** The instructor asked for this file, so it is shown whole. */
  asked?: boolean;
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

/** What matters besides the budget when choosing what to show. */
export interface Choice {
  /** How many characters of files to show at most. */
  budget?: number;
  /** For each file, the lines in it now that were put in since the last reply. They are shown, with lines around them. */
  changedLines?: ReadonlyMap<string, readonly number[]>;
  /** Files the instructor asked to see whole, whatever their size. */
  whole?: readonly string[];
}

/** Roughly how much of the budget a view of a file takes. */
function costOf(view: FileView): number {
  return 40 + view.lines.reduce((sum, line) => sum + line.length + 6, 0);
}

/**
 * Chooses which files to show and in what order: the file that is open or has changed
 * comes first, then the rest, smallest path first, until the budget runs out.
 *
 * A small file is shown whole. A big one that is in hand is shown as an outline (the
 * lines that declare things) together with the lines around each change, so that the
 * next step can be given without reading all of it; a big one that is not in hand is
 * shown as an outline only. The first file is always shown, budget or no.
 */
export function chooseFiles(candidates: CandidateFile[], choice: number | Choice = {}): Pick<Snapshot, 'files' | 'omitted'> {
  const { budget = MAX_TOTAL_CHARS, changedLines = new Map<string, readonly number[]>(), whole = [] } =
    typeof choice === 'number' ? { budget: choice } : choice;
  const rank = (file: CandidateFile): number => (file.open || whole.includes(file.path) ? 0 : file.changed ? 1 : 2);
  const ordered = [...candidates].sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path));
  const files: FileView[] = [];
  const omitted: string[] = [];
  let left = budget;
  for (const [index, candidate] of ordered.entries()) {
    const all = toLines(candidate.text);
    const inHand = candidate.open || candidate.changed || whole.includes(candidate.path);
    const base = { path: candidate.path, open: candidate.open, changed: candidate.changed, of: all.length };
    const from = (indexes: number[]): FileView => ({ ...base, lines: indexes.map((at) => all[at] ?? ''), at: indexes.map((at) => at + 1), truncated: true });
    const changed = changedLines.get(candidate.path) ?? [];
    // The ways to show the file, best first.
    const views: FileView[] = [
      { ...base, lines: all, truncated: false, ...(whole.includes(candidate.path) ? { asked: true } : {}) },
      ...(all.length > 0 ? [from(focusOf(candidate.path, all, changed, inHand ? 16_000 : OUTLINE_CHARS))] : []),
    ];
    // A file that is always shown: one asked for, whole whatever its size; or the only one there is, as much of it as fits.
    const view = whole.includes(candidate.path) ? views[0] : views.find((option) => costOf(option) <= left) ?? (index === 0 ? views.at(-1) : undefined);
    if (!view) {
      omitted.push(candidate.path);
      continue;
    }
    files.push(view);
    left -= costOf(view);
  }
  return { files, omitted };
}

/** The first lines of a file are always worth seeing. */
const HEAD_LINES = 12;

/**
 * The lines of a big file that matter for the next step: those that declare what it is
 * made of, the first lines, and, for a file in hand, some lines around each change.
 */
export function focusOf(path: string, lines: string[], changed: readonly number[] = [], chars = OUTLINE_CHARS): number[] {
  const wanted = new Set<number>();
  outlineOf(path, lines).forEach((at) => wanted.add(at));
  lines.slice(0, HEAD_LINES).forEach((_, at) => wanted.add(at));
  if (chars > OUTLINE_CHARS) {
    [...changed].sort((a, b) => a - b).slice(-MAX_WINDOWS).forEach((line) => {
      for (let at = Math.max(0, line - 1 - AROUND_CHANGE); at <= Math.min(lines.length - 1, line - 1 + AROUND_CHANGE); at++) {
        wanted.add(at);
      }
    });
  }
  const picked: number[] = [];
  let used = 0;
  for (const at of [...wanted].sort((a, b) => a - b)) {
    used += (lines[at]?.length ?? 0) + 6;
    if (picked.length > 0 && used > chars) {
      break;
    }
    picked.push(at);
  }
  // A file with nothing that looks like a declaration, such as a data file, is shown from its first line instead.
  return picked.length >= 3 || lines.length <= HEAD_LINES
    ? picked
    : Array.from({ length: Math.min(MAX_FILE_LINES, lines.length) }, (_, at) => at);
}

/**
 * The lines that say what a file is made of, whatever the language: the functions,
 * classes, includes and constants it declares, and not what is inside them. Found by the
 * shape of a line, since nothing here parses every language there is.
 */
export function outlineOf(path: string, lines: string[]): number[] {
  const python = /\.(py|rb)$/i.test(path);
  const indent = (line: string): number => line.length - line.trimStart().length;
  return lines.flatMap((line, at) => {
    const text = line.trim();
    if (text === '' || text.startsWith('//') || text.startsWith('*') || text.startsWith('/*') || (text.startsWith('# ') && !python)) {
      return [];
    }
    if (python) {
      return /^(def |class )/.test(text) && indent(line) <= 4
        || (indent(line) === 0 && /^(import |from |[A-Z_][A-Z0-9_]* *=)/.test(text)) ? [at] : [];
    }
    if (/^#\s*(include|define|pragma|import|using)\b/.test(text) || /^#!/.test(text)) {
      return [at];
    }
    if (indent(line) <= 2 && /^(class|struct|enum|union|namespace|interface|impl|trait|mod|function|fn|func|def|sub|export)\b/.test(text)) {
      return [at];
    }
    // A function's first line: little indentation, a type and a name (or a name and what it belongs to) followed by
    // brackets, and an opening brace or a semicolon after. A call on its own has one word before the brackets, and is left out.
    const signature = indent(line) <= 4
      && /^[A-Za-z_][\w:<>,\s\*&]*\s\**\w+\s*\([^;]*\)\s*(const)?\s*(\{|;|->|$)/.test(text)
      && !/^(if|for|while|switch|return|else|catch)\b/.test(text);
    // Something declared at the top level of the file, which in most languages is where only declarations may stand.
    const global = indent(line) === 0 && !/^[})\];]/.test(text) && !/^(if|for|while|switch|return|else|try|catch)\b/.test(text) && /[;{]$/.test(text);
    return signature || global ? [at] : [];
  });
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
      file.asked && 'shown whole, as you asked',
      file.at && (file.changed ? 'an outline, with the lines around the change' : 'an outline'),
      !file.at && file.truncated && `only the first ${file.lines.length} of its lines shown`,
    ].filter(Boolean);
    out.push(`--- ${file.path} (${file.of ?? file.lines.length} lines${notes.length ? `; ${notes.join(', ')}` : ''}) ---`);
    let previous = 0;
    file.lines.forEach((line, index) => {
      const number = file.at?.[index] ?? index + 1;
      if (number > previous + 1) {
        out.push(`      (... ${number - previous - 1} lines not shown)`);
      }
      out.push(`${String(number).padStart(4)}|${line}`);
      previous = number;
    });
  }
  if (snapshot.omitted.length > 0) {
    const shown = snapshot.omitted.slice(0, 30).join(', ');
    const rest = snapshot.omitted.length - 30;
    out.push(`(Left out to stay within budget: ${shown}${rest > 0 ? `, and ${rest} more` : ''}. To see one of them, end your reply with a \`brain\` block that asks for it: {"show": ["${snapshot.omitted[0]}"]})`);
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
