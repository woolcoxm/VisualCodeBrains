import * as vscode from 'vscode';
import { KINDS } from './contract/kinds';
import { resolveLesson } from './contract/resolve';
import type { ResolvedLesson } from './contract/resolve';
import type { Lesson, ResolvedHint } from './contract/types';
import { FocusPanel } from './display/focusPanel';
import type { PanelGeometry } from './display/focusPanel';
import { HintPins } from './display/pins';
import { toLines } from './instructor/context';
import type { PinSummary } from './instructor/prompt';

export { hintIdFrom } from './display/noteContext';

/** How long to wait after the learner stops typing before matching the hints again. */
const REMATCH_DELAY_MS = 300;
const NO_LESSON: Lesson = { title: 'Brain', hints: [] };

/** What the focus window is showing, for anything watching from outside. */
interface FocusState {
  hintId: string | undefined;
  report: { arrows: number; blocks: number } | undefined;
  geometry: PanelGeometry | undefined;
}

/**
 * What the learner sees of a lesson: hints pinned to lines, the focus window, and the
 * matching that keeps a hint on its line while the learner edits. It only draws; it never
 * edits, and nothing in this file can write a file.
 */
export class Brain implements vscode.Disposable {
  private readonly pins = new HintPins(() => this.learnerColumn);
  private readonly disposables: vscode.Disposable[] = [];
  private readonly home: vscode.Uri;
  private readonly lines = new Map<string, string[]>();
  private readonly uris = new Map<string, vscode.Uri>();
  /** What the line of each hint's change held when the hint first arrived, so that a line written on since is known for one. */
  private readonly arrived = new Map<string, string>();
  private lesson: Lesson = NO_LESSON;
  private resolved: ResolvedHint[] = [];
  private lost: ResolvedLesson['lost'] = [];
  private refreshTimer: NodeJS.Timeout | undefined;
  private showing = false;
  /** Where the learner's editor was when the focus window opened, so that jumps land back in it. */
  private learnerColumn: vscode.ViewColumn | undefined;

  constructor(context: vscode.ExtensionContext) {
    this.home = context.extensionUri;
    this.disposables.push(
      this.pins,
      vscode.languages.registerHoverProvider({ scheme: 'file', pattern: '**' }, {
        provideHover: (document, position) => this.pins.hover(document, position),
      }),
    );
  }

  /** Puts a lesson's hints on screen in place of whatever was there, and says where each ended up. */
  async pin(lesson: Lesson): Promise<ResolvedLesson> {
    this.lesson = lesson;
    await this.refresh();
    this.showing = true;
    return { hints: this.resolved, lost: this.lost };
  }

  /** Pins a lesson and opens the first file it is about. */
  async openLesson(lesson: Lesson): Promise<void> {
    await this.pin(lesson);
    const file = lesson.hints[0]?.spots[0]?.file;
    const uri = file ? this.uris.get(file) : undefined;
    if (uri && vscode.window.activeTextEditor?.document.uri.toString() !== uri.toString()) {
      await vscode.window.showTextDocument(uri, { viewColumn: this.learnerColumn ?? vscode.ViewColumn.One, preview: false });
    }
    vscode.window.setStatusBarMessage(this.summary(), 10000);
  }

  clear(): void {
    this.lesson = NO_LESSON;
    this.showing = false;
    this.resolved = [];
    this.lost = [];
    this.arrived.clear();
    this.pins.clear();
    vscode.window.setStatusBarMessage('Brain: hints cleared.', 4000);
  }

  /** Opens a hint in the focus window; with no id, asks which one. */
  async focus(hintId: string | undefined): Promise<void> {
    const hint = hintId ? this.resolved.find((candidate) => candidate.id === hintId) : undefined;
    if (hint) {
      this.openFocus(hint);
    } else {
      await this.pickHint();
    }
  }

  /** Asks which hint to open in the focus window. */
  async pickHint(): Promise<void> {
    if (this.resolved.length === 0) {
      return;
    }
    const pick = await vscode.window.showQuickPick(
      this.resolved.map((hint) => ({
        label: hint.title,
        description: KINDS[hint.kind].label,
        hint,
      })),
      { title: 'Brain: which hint?', placeHolder: 'Choose a hint to see the places it connects' },
    );
    if (pick) {
      this.openFocus(pick.hint);
    }
  }

  /** Puts the learner's editor at a place in the code. */
  async jumpTo(file: string, line?: number, column?: number): Promise<void> {
    const uri = this.uris.get(file);
    if (!uri) {
      return;
    }
    const position = new vscode.Position(Math.max(0, (line ?? 1) - 1), Math.max(0, (column ?? 1) - 1));
    const editor = await vscode.window.showTextDocument(uri, {
      viewColumn: this.learnerColumn ?? vscode.ViewColumn.One,
      selection: new vscode.Range(position, position),
      preview: false,
    });
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }

  /** The hints currently on screen, matched against the code. */
  get pinned(): readonly ResolvedHint[] {
    return this.resolved;
  }

  /** Hints that do not fit the code, and so are not on screen. */
  get misplaced(): ResolvedLesson['lost'] {
    return this.lost;
  }

  /** Where the hints on screen are now, for the instructor. */
  onScreen(): PinSummary[] {
    return this.resolved.map((hint) => ({ id: hint.id, title: hint.title, file: hint.pin.file, line: hint.pin.line }));
  }

  /** What the focus window is showing right now, when it is open. */
  get focusWindow(): FocusState | undefined {
    const panel = FocusPanel.open;
    return panel ? { hintId: panel.hintId, report: panel.lastReport, geometry: panel.lastGeometry } : undefined;
  }

  /** Called on every edit to any file. Re-matches the hints once the learner stops typing. */
  edited(): void {
    if (!this.showing) {
      return;
    }
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      void this.refresh();
    }, REMATCH_DELAY_MS);
  }

  dispose(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.disposables.forEach((disposable) => disposable.dispose());
  }

  private openFocus(hint: ResolvedHint): void {
    this.learnerColumn = vscode.window.activeTextEditor?.viewColumn;
    FocusPanel.show(hint, (file) => this.lines.get(file), {
      open: (file, line, column) => void this.jumpTo(file, line, column),
    });
  }

  /** Reads the lesson's files again, re-matches every hint, and moves what is on screen to match. */
  private async refresh(): Promise<void> {
    const files = new Set<string>();
    for (const spec of this.lesson.hints) {
      for (const spot of spec.spots) {
        files.add(spot.file);
      }
    }
    this.lines.clear();
    for (const file of files) {
      const uri = await this.findUri(file);
      if (!uri) {
        continue;
      }
      this.uris.set(file, uri);
      this.lines.set(file, toLines((await vscode.workspace.openTextDocument(uri)).getText()));
    }
    const result = resolveLesson(this.lesson, (file) => this.lines.get(file), (id) => this.arrived.get(id));
    this.resolved = result.hints;
    this.lost = result.lost;
    for (const hint of this.resolved) {
      // Only the first look at a hint is remembered: every later one is compared with it.
      if (!this.arrived.has(hint.id)) {
        this.arrived.set(hint.id, hint.held);
      }
    }
    const inLesson = new Set(this.lesson.hints.map((spec) => spec.id));
    for (const id of this.arrived.keys()) {
      if (!inLesson.has(id)) {
        this.arrived.delete(id);
      }
    }
    for (const { id, reason } of this.lost) {
      console.warn(`Brain: hint "${id}" is off the screen: ${reason}`);
    }
    this.pins.set(this.resolved, (file) => this.uris.get(file), (file) => this.lines.get(file), (id) => this.arrived.get(id));
    FocusPanel.refresh(this.resolved, (file) => this.lines.get(file));
  }

  private summary(): string {
    const pinned = this.resolved.length;
    const lost = this.lost.length;
    const parts = [`Brain: ${pinned} hint${pinned === 1 ? '' : 's'} on screen`];
    if (lost > 0) {
      parts.push(`${lost} waiting for ${lost === 1 ? 'its file or line' : 'their files or lines'}`);
    }
    return `${parts.join(', ')}. Hover a marked line and choose "Show me".`;
  }

  /** A lesson file, looked for in the workspace first and then next to the extension (where the sample lives). */
  private async findUri(file: string): Promise<vscode.Uri | undefined> {
    for (const root of this.roots()) {
      const uri = vscode.Uri.joinPath(root, ...file.split('/'));
      try {
        await vscode.workspace.fs.stat(uri);
        return uri;
      } catch {
        // Not in this root; try the next one.
      }
    }
    return undefined;
  }

  private roots(): vscode.Uri[] {
    const roots = vscode.workspace.workspaceFolders?.map((folder) => folder.uri.toString()) ?? [];
    return [...new Set([...roots, this.home.toString()])].map((key) => vscode.Uri.parse(key));
  }
}
