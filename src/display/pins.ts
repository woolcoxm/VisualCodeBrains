import * as vscode from 'vscode';
import { KINDS } from '../contract/kinds';
import type { HintKind, ResolvedHint, Spot } from '../contract/types';
import { NOTE_CONTEXT_PREFIX } from './noteContext';

/** The longest label shown after a line, so that it does not push the editor sideways. */
const MAX_INLINE_LABEL = 80;

/**
 * How hints look in the editor: a tinted line with a short label after it, a note pinned
 * to the line, and the full text on hover. This only draws; it never edits.
 */
export class HintPins implements vscode.Disposable {
  private readonly controller = vscode.comments.createCommentController('brain.hints', 'Brain');
  private readonly decorationTypes: Record<HintKind, vscode.TextEditorDecorationType>;
  private readonly threads = new Map<string, vscode.CommentThread>();
  private readonly disposables: vscode.Disposable[] = [];
  private byDocument = new Map<string, ResolvedHint[]>();

  constructor() {
    const types = {} as Record<HintKind, vscode.TextEditorDecorationType>;
    for (const kind of Object.keys(KINDS) as HintKind[]) {
      const style = KINDS[kind];
      types[kind] = vscode.window.createTextEditorDecorationType({
        isWholeLine: true,
        overviewRulerLane: vscode.OverviewRulerLane.Right,
        overviewRulerColor: style.color,
        dark: { backgroundColor: style.dark.background, after: { color: style.dark.foreground } },
        light: { backgroundColor: style.light.background, after: { color: style.light.foreground } },
      });
    }
    this.decorationTypes = types;
    this.disposables.push(
      this.controller,
      // Decorations belong to an editor, so one that appears later has to be given its hints.
      vscode.window.onDidChangeVisibleTextEditors(() => this.decorate()),
    );
  }

  /** Puts hints on screen, replacing whatever was there. Hints keep their notes when only their lines move. */
  set(hints: ResolvedHint[], uriFor: (file: string) => vscode.Uri | undefined): void {
    this.byDocument = new Map();
    const placed: { hint: ResolvedHint; uri: vscode.Uri }[] = [];
    for (const hint of hints) {
      const uri = uriFor(hint.pin.file);
      if (!uri) {
        continue;
      }
      const key = uri.toString();
      this.byDocument.set(key, [...(this.byDocument.get(key) ?? []), hint]);
      placed.push({ hint, uri });
    }

    const wanted = new Set<string>();
    for (const { hint, uri } of placed) {
      const threadKey = `${uri.toString()}#${hint.id}`;
      wanted.add(threadKey);
      const range = this.rangeFor(hint.pin, uri);
      const existing = this.threads.get(threadKey);
      if (existing) {
        if (range) {
          existing.range = range;
        }
        continue;
      }
      const thread = this.controller.createCommentThread(
        uri,
        range ?? new vscode.Range(hint.pin.line - 1, 0, hint.pin.line - 1, 0),
        [this.noteFor(hint)],
      );
      thread.canReply = false;
      thread.collapsibleState = vscode.CommentThreadCollapsibleState.Collapsed;
      thread.label = 'Brain';
      thread.contextValue = `${NOTE_CONTEXT_PREFIX}${hint.id}`;
      this.threads.set(threadKey, thread);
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
    const hints = (this.byDocument.get(document.uri.toString()) ?? []).filter((hint) =>
      position.line >= hint.pin.line - 1 && position.line <= hint.pin.endLine - 1);
    if (hints.length === 0) {
      return undefined;
    }
    const markdown = new vscode.MarkdownString();
    markdown.isTrusted = { enabledCommands: ['brain.focusHint'] };
    hints.forEach((hint, index) => {
      const kind = KINDS[hint.kind];
      if (index > 0) {
        markdown.appendMarkdown('\n\n---\n\n');
      }
      markdown.appendMarkdown(`**${kind.icon} ${kind.label}: ${hint.title}**\n\n${hint.body}\n\n`);
      markdown.appendMarkdown(`[Show me](command:brain.focusHint?"${hint.id}")`);
    });
    const line = hints[0].pin.line - 1;
    return new vscode.Hover(markdown, new vscode.Range(line, Number.MAX_SAFE_INTEGER, line, Number.MAX_SAFE_INTEGER));
  }

  dispose(): void {
    this.disposables.forEach((disposable) => disposable.dispose());
  }

  /** The part of the line the pin covers: just the token when the hint names one, the whole lines otherwise. */
  private rangeFor(spot: Spot, uri: vscode.Uri): vscode.Range | undefined {
    const document = vscode.workspace.textDocuments.find((doc) => doc.uri.toString() === uri.toString());
    if (!document || spot.line > document.lineCount) {
      return undefined;
    }
    const last = document.lineAt(Math.min(spot.endLine, document.lineCount) - 1);
    if (spot.column !== undefined && spot.endColumn !== undefined) {
      const end = Math.min(spot.endColumn - 1, last.text.length);
      return new vscode.Range(spot.line - 1, Math.min(spot.column - 1, end), spot.line - 1, end);
    }
    return new vscode.Range(spot.line - 1, 0, last.lineNumber, last.text.length);
  }

  private noteFor(hint: ResolvedHint): vscode.Comment {
    const kind = KINDS[hint.kind];
    return {
      body: new vscode.MarkdownString(`**${kind.label}: ${hint.title}**\n\n${hint.body}`),
      mode: vscode.CommentMode.Preview,
      author: { name: 'Brain' },
      label: `${kind.icon} ${kind.label}`,
      contextValue: `${NOTE_CONTEXT_PREFIX}${hint.id}`,
    };
  }

  private decorate(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      const hints = this.byDocument.get(editor.document.uri.toString()) ?? [];
      for (const kind of Object.keys(KINDS) as HintKind[]) {
        const style = KINDS[kind];
        const decorations = hints.filter((hint) => hint.kind === kind).map((hint) => ({
          range: this.rangeFor(hint.pin, editor.document.uri) ?? new vscode.Range(hint.pin.line - 1, 0, hint.pin.line - 1, 0),
          renderOptions: {
            after: {
              contentText: `   \u2190 ${style.icon} ${style.label}: ${inlineLabel(hint.title)}`,
              margin: '0 0 0 1.5em',
              fontStyle: 'italic',
            },
          },
        }));
        editor.setDecorations(this.decorationTypes[kind], decorations);
      }
    }
  }
}

function inlineLabel(title: string): string {
  return title.length > MAX_INLINE_LABEL ? `${title.slice(0, MAX_INLINE_LABEL - 1)}\u2026` : title;
}
