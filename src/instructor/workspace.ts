import * as vscode from 'vscode';
import { chooseFiles, diffLines, isShareable, MAX_TERMINAL_RUNS, toLines } from './context';
import type { CandidateFile, Choice, FileChange, Snapshot, TerminalRun } from './context';

/** The most a file may weigh before it is left out. */
const MAX_FILE_BYTES = 100_000;
/** Folders that hold installed packages, saved state or built output rather than the learner's work. */
const EXCLUDE = '{**/node_modules/**,**/.git/**,**/.venv/**,**/venv/**,**/__pycache__/**,**/.vscode-test/**}';

/**
 * Where the learner's work is, and what has happened in it since the instructor last
 * looked. It only ever reads.
 */
export class WorkspaceReader {
  private readonly changed = new Set<string>();
  private readonly runs: TerminalRun[] = [];
  /** Each file as it was at the last look, so that the next one can say what changed. */
  private readonly lastSeen = new Map<string, string>();

  /** Told of every change to a file, so that the next look can say what is new. */
  noteChanged(document: vscode.TextDocument): void {
    this.changed.add(document.uri.toString());
  }

  /** Told of a command the learner ran, so that the instructor can start from its output. */
  noteTerminal(run: TerminalRun): void {
    this.runs.push(run);
    if (this.runs.length > 10) {
      this.runs.shift();
    }
  }

  /**
   * What there is to see of the work. `choice` says how much of the files to show and
   * which to show whole; the lines put in since the last look are shown around.
   */
  async snapshot(choice: Choice = {}): Promise<Snapshot> {
    const folders = vscode.workspace.workspaceFolders ?? [];
    const found = folders.length > 0
      ? await vscode.workspace.findFiles('**/*', EXCLUDE, 2000)
      : vscode.workspace.textDocuments.map((document) => document.uri).filter((uri) => uri.scheme === 'file');
    const open = new Set(vscode.window.visibleTextEditors.map((editor) => editor.document.uri.toString()));

    const candidates: CandidateFile[] = [];
    const seen = new Set<string>();
    for (const uri of found) {
      const key = uri.toString();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const path = vscode.workspace.asRelativePath(uri, folders.length > 1).replace(/\\/g, '/');
      if (!isShareable(path)) {
        continue;
      }
      const text = await this.textOf(uri);
      if (text === undefined) {
        continue;
      }
      candidates.push({ path, text, open: open.has(key), changed: this.changed.has(key) });
    }
    this.changed.clear();

    // What changed is worked out before the new versions replace the old ones.
    const changes: FileChange[] = [];
    const changedLines = new Map<string, number[]>();
    for (const candidate of candidates) {
      const after = toLines(candidate.text);
      const change = candidate.changed ? diffLines(candidate.path, this.lastSeen.has(candidate.path) ? toLines(this.lastSeen.get(candidate.path) as string) : undefined, after) : undefined;
      if (change) {
        changes.push(change);
        // Where, in the file as it is now, the new lines are: each change from where it starts to as far as it goes.
        changedLines.set(candidate.path, change.hunks.flatMap((hunk) =>
          Array.from({ length: Math.max(1, hunk.added.length) }, (_, offset) => hunk.at + offset)));
      }
      this.lastSeen.set(candidate.path, candidate.text);
    }
    return { ...chooseFiles(candidates, { ...choice, changedLines }), terminal: this.runs.slice(-MAX_TERMINAL_RUNS), changes };
  }

  /** A file as the learner sees it: with their unsaved changes when it is open. */
  private async textOf(uri: vscode.Uri): Promise<string | undefined> {
    const open = vscode.workspace.textDocuments.find((document) => document.uri.toString() === uri.toString());
    if (open) {
      return readable(open.getText());
    }
    try {
      const bytes = await vscode.workspace.fs.readFile(uri);
      return bytes.byteLength > MAX_FILE_BYTES ? undefined : readable(Buffer.from(bytes).toString('utf8'));
    } catch {
      return undefined; // it went away, or is not a file
    }
  }
}

/** Nothing a model can read comes out of a binary file. */
function readable(text: string): string | undefined {
  return text.slice(0, 8000).includes('\0') ? undefined : text;
}
