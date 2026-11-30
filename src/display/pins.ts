import * as vscode from 'vscode';
import { KINDS } from '../contract/kinds';
import { isToDo, placeMarker, short } from '../contract/place';
import type { LineReader } from '../contract/resolve';
import type { HintKind, ResolvedHint } from '../contract/types';
import { toLines } from '../instructor/context';

/** The commands the links in a hover can run: the only ones they are trusted with. */
const HOVER_COMMANDS = ['brain.focusHint', 'brain.goToHint', 'brain.checkWork'];

/** The signs the margin shows beside a hint's line, each a picture beside the extension: an arrow for a new line above or under, and a sign for the kind otherwise. */
const MARGIN = {
  above: 'above.svg',
  below: 'below.svg',
  task: 'task.svg',
  explain: 'explain.svg',
  bug: 'bug.svg',
  'better-way': 'better-way.svg',
  security: 'security.svg',
  design: 'design.svg',
} as const;

/**
 * How hints look in the editor. A hint hangs on a line of the learner's code: the line is
 * tinted, a small sign in the margin beside its number says which way the change goes, and
 * a short label at the end of the line says what happens there. It never puts anything in
 * front of the code, and never a box between the lines: both read as if they were part of
 * the file. The whole instruction is in the panel, in the card for the step, and in the
 * hover. This only draws; it never edits.
 */
export class HintPins implements vscode.Disposable {
  private readonly lineTypes: Record<HintKind, vscode.TextEditorDecorationType>;
  private readonly marginTypes: Record<string, vscode.TextEditorDecorationType>;
  private readonly disposables: vscode.Disposable[] = [];
  private byDocument = new Map<string, ResolvedHint[]>();
  private lines: LineReader = () => undefined;

  constructor(
    private readonly column: () => vscode.ViewColumn | undefined = () => undefined,
    private readonly home: () => vscode.Uri = () => vscode.Uri.file(''),
  ) {
    const lineTypes = {} as Record<HintKind, vscode.TextEditorDecorationType>;
    for (const kind of Object.keys(KINDS) as HintKind[]) {
      const style = KINDS[kind];
      lineTypes[kind] = vscode.window.createTextEditorDecorationType({
        isWholeLine: true,
        overviewRulerLane: vscode.OverviewRulerLane.Right,
        overviewRulerColor: style.color,
        dark: { backgroundColor: style.dark.background, after: { color: style.dark.foreground } },
        light: { backgroundColor: style.light.background, after: { color: style.light.foreground } },
      });
    }
    this.lineTypes = lineTypes;
    const marginTypes: Record<string, vscode.TextEditorDecorationType> = {};
    for (const [name, picture] of Object.entries(MARGIN)) {
      marginTypes[name] = vscode.window.createTextEditorDecorationType({ gutterIconPath: vscode.Uri.joinPath(this.home(), 'media', picture) });
    }
    this.marginTypes = marginTypes;
    this.disposables.push(
      // Decorations belong to an editor, so one that appears later has to be given its hints.
      vscode.window.onDidChangeVisibleTextEditors(() => this.decorate()),
    );
  }

  /**
   * Puts hints on screen, replacing whatever was there. `lines` hands over a file as it
   * is now; each hint's line has already been worked out, and is only read here.
   */
  set(hints: ResolvedHint[], uriFor: (file: string) => vscode.Uri | undefined, lines: LineReader): void {
    this.lines = lines;
    this.byDocument = new Map();
    for (const hint of hints) {
      const uri = uriFor(hint.pin.file);
      if (!uri || !lines(hint.pin.file)) {
        continue;
      }
      const key = uri.toString();
      this.byDocument.set(key, [...(this.byDocument.get(key) ?? []), hint]);
    }
    this.decorate();
  }

  clear(): void {
    this.byDocument = new Map();
    this.decorate();
  }

  /**
   * Brings a line into view, without moving the cursor, when it is not on screen: in
   * every editor showing its file and, when none does, the file is opened where the
   * learner's files are shown first. A step about a file that is closed, or a lesson
   * picked up again after a restart, would otherwise have no marker anywhere.
   */
  async reveal(uri: vscode.Uri, line: number): Promise<void> {
    const at = Math.max(0, line - 1);
    const range = new vscode.Range(at, 0, at, 0);
    const showing = vscode.window.visibleTextEditors.filter((editor) => editor.document.uri.toString() === uri.toString());
    if (showing.length === 0) {
      const editor = await vscode.window.showTextDocument(uri, { viewColumn: this.column() ?? vscode.ViewColumn.Active, preview: false, preserveFocus: true });
      editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      return;
    }
    for (const editor of showing) {
      if (!editor.visibleRanges.some((visible) => at >= visible.start.line && at <= visible.end.line)) {
        editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      }
    }
  }

  hover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | undefined {
    // The file as the learner sees it, with what they have typed and not saved.
    const own = toLines(document.getText());
    const lines = (file: string): string[] | undefined => (sameFile(document, file) ? own : this.lines(file));
    const hints = (this.byDocument.get(document.uri.toString()) ?? [])
      .filter((hint) => placeMarker(hint, lines(hint.pin.file) ?? []).line === position.line + 1);
    if (hints.length === 0) {
      return undefined;
    }
    const markdown = new vscode.MarkdownString();
    markdown.isTrusted = { enabledCommands: HOVER_COMMANDS };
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

  /** The lines of each kind, and the margin signs, on every editor that shows a file with hints. */
  private decorate(): void {
    const drawn = new Set<vscode.TextEditorDecorationType>();
    for (const editor of vscode.window.visibleTextEditors) {
      const hints = this.byDocument.get(editor.document.uri.toString()) ?? [];
      // The file as the learner sees it, with what they have typed and not saved.
      const own = toLines(editor.document.getText());
      const lines = (file: string): string[] | undefined => (sameFile(editor.document, file) ? own : this.lines(file));
      const byLine = new Map<string, ResolvedHint[]>();
      for (const hint of hints) {
        const marker = placeMarker(hint, lines(hint.pin.file) ?? own);
        // One line carries one marker and one label. When several hints hang on the same line, the first is marked and the others are in the panel, where their words are whole.
        const key = `${hint.pin.file}#${marker.line}`;
        if (marker.line >= 1 && marker.line <= editor.document.lineCount && !byLine.has(key)) {
          byLine.set(key, [hint]);
        }
      }
      const marked = [...byLine.values()].map(([hint]) => hint as ResolvedHint);
      for (const kind of Object.keys(KINDS) as HintKind[]) {
        const decorations = marked.filter((hint) => hint.kind === kind).map((hint) => {
          const marker = placeMarker(hint, lines(hint.pin.file) ?? own);
          // On a line so long that the label would run off the edge, the label is left out: the line is still tinted and signed in the margin.
          const label = marker.tooLong ? '' : marker.label;
          return {
            range: this.rangeOf(marker.line, editor.document),
            renderOptions: { after: label ? { contentText: `    ${label}`, margin: '0 0 0 1em' } : undefined },
          };
        });
        editor.setDecorations(this.lineTypes[kind], decorations);
        drawn.add(this.lineTypes[kind]);
      }
      for (const [name, type] of Object.entries(this.marginTypes)) {
        editor.setDecorations(type, marked.filter((hint) => marginOf(hint) === name)
          .map((hint) => ({ range: this.rangeOf(placeMarker(hint, lines(hint.pin.file) ?? own).line, editor.document) })));
        drawn.add(type);
      }
    }
    // An editor that closed with the last of a kind's hints keeps its decorations otherwise.
    for (const type of [...Object.values(this.lineTypes), ...Object.values(this.marginTypes)]) {
      if (!drawn.has(type)) {
        for (const editor of vscode.window.visibleTextEditors) {
          editor.setDecorations(type, []);
        }
      }
    }
  }

  /** A line as a range a decoration can be given. */
  private rangeOf(line: number, document: vscode.TextDocument): vscode.Range {
    const at = Math.min(Math.max(line, 1), document.lineCount) - 1;
    return new vscode.Range(at, 0, at, document.lineAt(at).text.length);
  }
}

function sameFile(document: vscode.TextDocument, file: string): boolean {
  return vscode.workspace.asRelativePath(document.uri, false).replace(/\\/g, '/') === file;
}

/** What a hover offers: to be taken to the line, to see the places a hint connects, and to say the step is done. */
function linksFor(hint: ResolvedHint): string {
  const links = [`[Go to the line](command:brain.goToHint?"${hint.id}")`, `[Show me](command:brain.focusHint?"${hint.id}")`];
  if (isToDo(hint)) {
    links.push('[Done: check my work](command:brain.checkWork)');
  }
  return links.join(' · ');
}

/** Which sign the margin shows for a hint: an arrow for a new line above or under, and the kind's sign otherwise. */
function marginOf(hint: ResolvedHint): string {
  return hint.where === 'above' || hint.where === 'below' ? hint.where : hint.kind;
}
