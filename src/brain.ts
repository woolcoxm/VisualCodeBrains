import * as vscode from 'vscode';
import { KINDS } from './contract/kinds';
import { carried, agreeing } from './contract/place';
import { resolveLesson } from './contract/resolve';
import type { ResolvedLesson } from './contract/resolve';
import type { Lesson, PinRole, ResolvedHint } from './contract/types';
import { FocusPanel } from './display/focusPanel';
import type { PanelGeometry } from './display/focusPanel';
import { HintPins } from './display/pins';
import { toLines } from './instructor/context';
import type { PinSummary } from './instructor/prompt';

export { hintIdFrom } from './display/noteContext';

/** How long to wait after the learner stops typing before the markers are moved. */
const REMATCH_DELAY_MS = 300;
const NO_LESSON: Lesson = { title: 'Brain', hints: [] };

/** What the focus window is showing, for anything watching from outside. */
interface FocusState {
  hintId: string | undefined;
  report: { arrows: number; blocks: number } | undefined;
  geometry: PanelGeometry | undefined;
}

export type { PinRole };

/**
 * What the learner sees of a lesson: hints pinned to lines, the focus window, and the
 * keeping of each hint on its line while the learner edits. It only draws; it never
 * edits, and nothing in this file can write a file.
 *
 * The step in hand stays on screen until the learner asks for the next look. Hints are
 * matched against the files once, when they arrive; after that they are carried with
 * their lines as the learner types, the way a breakpoint is, and never looked for again by
 * their text: the text of the line a step is about is the very thing the learner changes.
 */
export class Brain implements vscode.Disposable {
  private readonly pins: HintPins;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly home: vscode.Uri;
  private readonly lines = new Map<string, string[]>();
  private readonly uris = new Map<string, vscode.Uri>();
  private step: Lesson = NO_LESSON;
  private resolved: ResolvedHint[] = [];
  private lost: ResolvedLesson['lost'] = [];
  private refreshTimer: NodeJS.Timeout | undefined;
  /** The edits made since the markers last moved, in order. */
  private pending: { file: string; changes: readonly vscode.TextDocumentContentChangeEvent[]; lines: string[] }[] = [];
  private showing = false;
  /** Where the learner's editor was when the focus window opened, so that jumps land back in it. */
  private learnerColumn: vscode.ViewColumn | undefined;
  /** Told when a hint has moved to another line, so that whatever names the line can say the new number. */
  onMoved: ((hints: readonly ResolvedHint[]) => void) | undefined;

  constructor(context: vscode.ExtensionContext) {
    this.home = context.extensionUri;
    this.pins = new HintPins(() => this.learnerColumn, () => this.home);
    this.disposables.push(
      this.pins,
      vscode.languages.registerHoverProvider({ scheme: 'file', pattern: '**' }, {
        provideHover: (document, position) => this.pins.hover(document, position),
      }),
    );
  }

  /**
   * Puts a reply's hints on screen. A step replaces whatever was there; something said
   * beside the step is added to it, and the step's own markers stay where they were.
   */
  async pin(lesson: Lesson, role: PinRole = 'step'): Promise<ResolvedLesson> {
    if (role === 'step') {
      this.step = lesson;
      this.resolved = [];
      this.lost = [];
    } else {
      const step = new Set(this.step.hints.map((spec) => spec.id));
      this.resolved = this.resolved.filter((hint) => step.has(hint.id));
      this.lost = this.lost.filter((lost) => step.has(lost.id));
    }
    const result = await this.match(lesson);
    this.resolved.push(...result.hints);
    this.lost.push(...result.lost);
    for (const { id, reason } of result.lost) {
      console.warn(`Brain: hint "${id}" is off the screen: ${reason}`);
    }
    this.showing = true;
    this.draw();
    // When a step arrives, the line to work on is brought into view, so that it never has to be looked for.
    const first = result.hints.find((hint) => role === 'step' || hint.kind !== 'explain');
    if (first) {
      const uri = this.uris.get(first.pin.file);
      if (uri) {
        await this.pins.reveal(uri, first.markerLine);
      }
    }
    this.onMoved?.(this.resolved);
    // What is handed back is this reply's own hints: those of the step in hand are still on screen as well.
    return result;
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
    this.step = NO_LESSON;
    this.showing = false;
    this.resolved = [];
    this.lost = [];
    this.pins.clear();
    vscode.window.setStatusBarMessage('Brain: hints cleared.', 4000);
    this.onMoved?.(this.resolved);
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

  /**
   * Puts the cursor where a hint's change starts, so that the learner has only to type
   * (and press Enter first, for a new line): at the very start of the line when new lines
   * go above it, at its end when they go under it, and at the word named when the line
   * itself is to be changed. Nothing is typed and nothing is changed.
   */
  async goTo(hintId: string | undefined): Promise<void> {
    const hint = hintId ? this.resolved.find((candidate) => candidate.id === hintId) : undefined;
    const uri = hint ? this.uris.get(hint.pin.file) : undefined;
    if (!hint || !uri) {
      return;
    }
    const document = await vscode.workspace.openTextDocument(uri);
    const line = Math.min(Math.max(hint.pin.line, 1), document.lineCount) - 1;
    const text = document.lineAt(line).text;
    const column = hint.where === 'below' ? text.length : hint.where === 'on' ? Math.max(0, (hint.pin.column ?? 1) - 1) : 0;
    const position = new vscode.Position(line, Math.min(column, text.length));
    const editor = await vscode.window.showTextDocument(document, {
      viewColumn: this.learnerColumn ?? vscode.ViewColumn.One,
      selection: new vscode.Range(position, position),
      preview: false,
    });
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }

  /** The hints currently on screen. */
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

  /**
   * Called on every edit. Once the learner stops typing, the hints in the files that were
   * edited are moved as the edits moved their lines, and the screen is drawn again. Every
   * edit is counted, in its order: a quick typist presses Enter and goes on typing before
   * the markers have moved. Nothing is lost for having been typed on, and nothing is said
   * to the instructor.
   */
  edited(event?: vscode.TextDocumentChangeEvent): void {
    if (event) {
      this.pending.push({ file: this.nameOf(event.document.uri), changes: event.contentChanges, lines: toLines(event.document.getText()) });
    }
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      const edits = this.pending;
      this.pending = [];
      for (const edit of edits) {
        this.carry(edit.file, edit.changes, edit.lines);
      }
      if (edits.length > 0 || !this.showing) {
        this.draw();
      }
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

  /** Matches a lesson's hints against the files as they are, and reads those files. */
  private async match(lesson: Lesson): Promise<ResolvedLesson> {
    const files = new Set<string>();
    for (const spec of lesson.hints) {
      for (const spot of spec.spots) {
        files.add(spot.file);
      }
    }
    for (const file of files) {
      const uri = await this.findUri(file);
      if (!uri) {
        continue;
      }
      this.uris.set(file, uri);
      this.lines.set(file, toLines((await vscode.workspace.openTextDocument(uri)).getText()));
    }
    return resolveLesson(lesson, (file) => this.lines.get(file));
  }

  /**
   * Carries the hints in a file through an edit, the way the lines of the file were
   * carried: a hint's line moves when lines are put in or taken out above it, and when
   * Enter is pressed at its very start. Its words are given the new number of its line.
   */
  private carry(file: string, changes: readonly vscode.TextDocumentContentChangeEvent[], lines: string[]): void {
    let moved = false;
    for (const hint of this.resolved) {
      if (hint.pin.file !== file) {
        continue;
      }
      const was = hint.pin.line;
      const line = carried(was, changes);
      hint.pin.endLine = carried(hint.pin.endLine, changes);
      for (const spot of hint.spots) {
        spot.line = carried(spot.line, changes);
      }
      hint.pin.line = line;
      hint.markerLine = line;
      if (line !== was) {
        moved = true;
        hint.title = agreeing(hint.title, line);
        hint.body = agreeing(hint.body, line);
        if (hint.pin.say) {
          hint.pin.say = agreeing(hint.pin.say, line);
        }
      }
    }
    this.lines.set(file, lines);
    if (moved) {
      this.onMoved?.(this.resolved);
    }
  }

  /** Puts the hints on screen as they stand, and the focus window too when it is open. */
  private draw(): void {
    this.pins.set(this.resolved, (file) => this.uris.get(file), (file) => this.lines.get(file));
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

  /** A file's name as a hint names it: relative to the workspace, with forward slashes. */
  private nameOf(uri: vscode.Uri): string {
    return vscode.workspace.asRelativePath(uri, false).replace(/\\/g, '/');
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

