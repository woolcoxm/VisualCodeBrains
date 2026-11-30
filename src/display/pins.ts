import * as vscode from 'vscode';
import { KINDS } from '../contract/kinds';
import { isToDo, placeMarker, short } from '../contract/place';
import type { LineReader } from '../contract/resolve';
import type { HintKind, ResolvedHint } from '../contract/types';
import { toLines } from '../instructor/context';
import { NOTE_CONTEXT_PREFIX } from './noteContext';

/** The commands a note under a line can run: the only ones its links are trusted with. */
const NOTE_COMMANDS = ['brain.focusHint', 'brain.checkWork'];

/**
 * How hints look in the editor. A hint hangs on a line, and the line to work on is
 * tinted: the line itself when it is to be changed, or the empty line above or under it
 * when a new line is to go there. A short label beside it says in plain words what to do
 * on that line, and a note under the line holds the whole instruction. This only draws;
 * it never edits.
 */
export class HintPins implements vscode.Disposable {
  private readonly controller = vscode.comments.createCommentController('brain.hints', 'Brain');
  private readonly decorationTypes: Record<HintKind, vscode.TextEditorDecorationType>;
  private readonly threads = new Map<string, vscode.CommentThread>();
  private readonly disposables: vscode.Disposable[] = [];
  private byDocument = new Map<string, ResolvedHint[]>();
  private lines: LineReader = () => undefined;
  /** What the line of each hint's change held when the hint first arrived, as Brain remembers it. */
  private arrived: (id: string) => string | undefined = () => undefined;

  constructor(private readonly column: () => vscode.ViewColumn | undefined = () => undefined) {
    const types = {} as Record<HintKind, vscode.TextEditorDecorationType>;
    for (const kind of Object.keys(KINDS) as HintKind[]) {
      const style = KINDS[kind];
      types[kind] = vscode.window.createTextEditorDecorationType({
        isWholeLine: true,
        overviewRulerLane: vscode.OverviewRulerLane.Right,
        overviewRulerColor: style.color,
        dark: { backgroundColor: style.dark.background, before: { color: style.dark.foreground }, after: { color: style.dark.foreground } },
        light: { backgroundColor: style.light.background, before: { color: style.light.foreground }, after: { color: style.light.foreground } },
      });
    }
    this.decorationTypes = types;
    this.disposables.push(
      this.controller,
      // Decorations belong to an editor, so one that appears later has to be given its hints.
      vscode.window.onDidChangeVisibleTextEditors(() => this.decorate()),
    );
  }

  /**
   * Puts hints on screen, replacing whatever was there. Hints keep their notes when only
   * their lines move. `lines` hands over a file as it is now, and `arrived` what the line
   * of a hint's change held when the hint first came, so that each hint's line can be
   * found again after the learner has typed, and a line written on be known for one.
   */
  set(hints: ResolvedHint[], uriFor: (file: string) => vscode.Uri | undefined, lines: LineReader, arrived: (id: string) => string | undefined): void {
    this.lines = lines;
    this.arrived = arrived;
    this.byDocument = new Map();
    const placed: { hint: ResolvedHint; uri: vscode.Uri; line: number }[] = [];
    // Only the first thing to be done has its note open under its line. The others are folded, with their labels to show they are there.
    const opened = hints.find(isToDo)?.id;
    // One line carries one marker and one note. When an instructor sends several hints for the same line, the
    // first is marked and the others stay in the panel, where their words are whole.
    const marked = new Set<string>();
    for (const hint of hints) {
      const uri = uriFor(hint.pin.file);
      const file = lines(hint.pin.file);
      if (!uri || !file) {
        continue;
      }
      const line = placeMarker(hint, file, arrived(hint.id)).line;
      const place = `${uri.toString()}#${line}`;
      if (marked.has(place)) {
        continue;
      }
      marked.add(place);
      const key = uri.toString();
      this.byDocument.set(key, [...(this.byDocument.get(key) ?? []), hint]);
      placed.push({ hint, uri, line });
    }

    const wanted = new Set<string>();
    for (const { hint, uri, line } of placed) {
      const threadKey = `${uri.toString()}#${hint.id}`;
      wanted.add(threadKey);
      const existing = this.threads.get(threadKey);
      if (existing) {
        existing.range = this.rangeOf(line, uri);
        continue;
      }
      const thread = this.controller.createCommentThread(uri, this.rangeOf(line, uri), [this.noteFor(hint)]);
      thread.canReply = false;
      thread.collapsibleState = hint.id === opened
        ? vscode.CommentThreadCollapsibleState.Expanded
        : vscode.CommentThreadCollapsibleState.Collapsed;
      thread.label = 'Brain';
      thread.contextValue = `${NOTE_CONTEXT_PREFIX}${hint.id}`;
      this.threads.set(threadKey, thread);
      if (hint.id === opened) {
        // When a new step arrives, the line to work on is brought into view, so that it never has to be looked for.
        this.reveal(uri, line);
      }
    }
    for (const [threadKey, thread] of this.threads) {
      if (!wanted.has(threadKey)) {
        thread.dispose();
        this.threads.delete(threadKey);
      }
    }
    this.decorate();
  }

  clear(): void {
    this.byDocument = new Map();
    for (const thread of this.threads.values()) {
      thread.dispose();
    }
    this.threads.clear();
    this.decorate();
  }

  hover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | undefined {
    // The file as the learner sees it, with what they have typed and not saved.
    const own = toLines(document.getText());
    const lines = (file: string): string[] | undefined => (sameFile(document, file) ? own : this.lines(file));
    const hints = (this.byDocument.get(document.uri.toString()) ?? [])
      .filter((hint) => placeMarker(hint, lines(hint.pin.file) ?? [], this.arrived(hint.id)).line === position.line + 1);
    if (hints.length === 0) {
      return undefined;
    }
    const markdown = new vscode.MarkdownString();
    markdown.isTrusted = { enabledCommands: NOTE_COMMANDS };
    hints.forEach((hint, index) => {
      if (index > 0) {
        markdown.appendMarkdown('\n\n---\n\n');
      }
      markdown.appendMarkdown(`**${KINDS[hint.kind].label}: ${short(hint.title)}**\n\n${hint.body}\n\n${linksFor(hint)}`);
    });
    return new vscode.Hover(markdown, new vscode.Range(position.line, Number.MAX_SAFE_INTEGER, position.line, Number.MAX_SAFE_INTEGER));
  }

  dispose(): void {
    this.disposables.forEach((disposable) => disposable.dispose());
  }

  /**
   * Brings a line into view, without moving the cursor, when it is not on screen: in
   * every editor showing its file, and, when none does, the file is opened where the
   * learner's files are shown first. A step about a file that is closed, or a lesson
   * picked up again after a restart, would otherwise have no marker anywhere.
   */
  private reveal(uri: vscode.Uri, line: number): void {
    const at = Math.max(0, line - 1);
    const range = new vscode.Range(at, 0, at, 0);
    const showing = vscode.window.visibleTextEditors.filter((editor) => editor.document.uri.toString() === uri.toString());
    if (showing.length === 0) {
      void vscode.window.showTextDocument(uri, { viewColumn: this.column() ?? vscode.ViewColumn.Active, preview: false, preserveFocus: true })
        .then((editor) => editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport));
      return;
    }
    for (const editor of showing) {
      if (!editor.visibleRanges.some((visible) => at >= visible.start.line && at <= visible.end.line)) {
        editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      }
    }
  }

  /** The marker line as a range the note can hang on. */
  private rangeOf(line: number, uri: vscode.Uri): vscode.Range {
    const document = vscode.workspace.textDocuments.find((doc) => doc.uri.toString() === uri.toString());
    const at = Math.min(Math.max(line, 1), document?.lineCount ?? line) - 1;
    return new vscode.Range(at, 0, at, document ? document.lineAt(at).text.length : 0);
  }

  private noteFor(hint: ResolvedHint): vscode.Comment {
    const body = new vscode.MarkdownString(hint.body);
    body.isTrusted = { enabledCommands: NOTE_COMMANDS };
    body.appendMarkdown(`\n\n${linksFor(hint)}`);
    return {
      body,
      mode: vscode.CommentMode.Preview,
      author: { name: 'Brain' },
      label: KINDS[hint.kind].label,
      contextValue: `${NOTE_CONTEXT_PREFIX}${hint.id}`,
    };
  }

  private decorate(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      const hints = this.byDocument.get(editor.document.uri.toString()) ?? [];
      // The file as the learner sees it, with what they have typed and not saved.
      const own = toLines(editor.document.getText());
      const lines = (file: string): string[] | undefined => (sameFile(editor.document, file) ? own : this.lines(file));
      for (const kind of Object.keys(KINDS) as HintKind[]) {
        const decorations = hints.filter((hint) => hint.kind === kind).map((hint) => {
          const marker = placeMarker(hint, lines(hint.pin.file) ?? own, this.arrived(hint.id));
          // On a line whose label would run off the edge, the label is left out: the note under the line says it all.
          const label = marker.tooLong ? '' : marker.label;
          return {
            range: this.rangeOf(marker.line, editor.document.uri),
            renderOptions: {
              after: marker.side === 'end' && label ? { contentText: `   ${label}`, margin: '0 0 0 1.5em' } : undefined,
              before: marker.side === 'start' && label ? { contentText: `${label}   `, margin: '0 0.75em 0 0' } : undefined,
            },
          };
        });
        editor.setDecorations(this.decorationTypes[kind], decorations);
      }
    }
  }
}

function sameFile(document: vscode.TextDocument, file: string): boolean {
  return vscode.workspace.asRelativePath(document.uri, false).replace(/\\/g, '/') === file;
}

/** What a note offers: to see the places a hint connects, and to say the step is done. */
function linksFor(hint: ResolvedHint): string {
  const show = `[Show me](command:brain.focusHint?"${hint.id}")`;
  return isToDo(hint) ? `${show} · [Done: check my work](command:brain.checkWork)` : show;
}
