import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { KINDS } from '../contract/kinds';
import type { LineReader } from '../contract/resolve';
import type { ResolvedHint } from '../contract/types';
import { FOCUS_CSS } from './focusCss';
import { buildFocusModel, renderFocusHtml } from './focusView';

const VIEW_TYPE = 'brain.focus';

/** What the popup asks the rest of the extension to do. */
export interface FocusHandlers {
  /** Put the learner's editor at a place in the code that was clicked in the popup. */
  open(file: string, line: number, column?: number): void;
}

/** Where the popup's script put an arrow, and where the line it belongs on is. */
export interface ArrowGeometry {
  /** Height of the arrow's start and of its tip, and of the middle of each one's row of code. */
  from: number;
  to: number;
  fromRow?: number;
  toRow?: number;
}

/** How the popup laid itself out, as the page itself measured it. */
export interface PanelGeometry {
  page: string;
  zoom: string;
  gutter?: number;
  channel?: number;
  row?: number;
  captionIndent?: string;
  font?: string;
  arrows: ArrowGeometry[];
}

/**
 * The focus window: a tab of its own that shows only the places a hint connects, with
 * arrows between them. There is one per window, reused for every hint.
 */
export class FocusPanel implements vscode.Disposable {
  private static current: FocusPanel | undefined;

  /** The last report from the popup's script, set once it has drawn its arrows. */
  lastReport: { arrows: number; blocks: number } | undefined;
  /** How the popup last measured its own layout. */
  lastGeometry: PanelGeometry | undefined;

  private hint: ResolvedHint | undefined;
  /** What is on screen, as one string, so that it is only redrawn when something in it changes. */
  private shown = '';
  /** Identifies the page on screen, so that a late report from the page before it is ignored. */
  private rendered = '';
  private readonly client: string;
  private readonly disposables: vscode.Disposable[] = [];

  private constructor(private readonly panel: vscode.WebviewPanel, private handlers: FocusHandlers) {
    this.client = readFileSync(path.join(__dirname, 'webview', 'focusClient.js'), 'utf8')
      .replace(/^\/\/# sourceMappingURL=.*$/m, '');
    panel.webview.onDidReceiveMessage((message: unknown) => this.handle(message), undefined, this.disposables);
    panel.onDidDispose(() => {
      FocusPanel.current = undefined;
      this.disposables.forEach((disposable) => disposable.dispose());
    }, undefined, this.disposables);
  }

  /** Shows a hint in the focus window, next to whatever editor the learner is in. */
  static show(hint: ResolvedHint, readLines: LineReader, handlers: FocusHandlers): FocusPanel {
    if (FocusPanel.current) {
      FocusPanel.current.handlers = handlers;
      FocusPanel.current.reveal(hint, readLines);
      return FocusPanel.current;
    }
    const beside = vscode.window.activeTextEditor ? vscode.ViewColumn.Beside : vscode.ViewColumn.One;
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, 'Brain', { viewColumn: beside }, { enableScripts: true });
    FocusPanel.current = new FocusPanel(panel, handlers);
    FocusPanel.current.reveal(hint, readLines);
    return FocusPanel.current;
  }

  /** The open window, when there is one. */
  static get open(): FocusPanel | undefined {
    return FocusPanel.current;
  }

  /** Id of the hint on screen, when the window is open. */
  static get showing(): string | undefined {
    return FocusPanel.current?.hint?.id;
  }

  /** Brings the hint on screen up to date after the learner edits. Does nothing if that hint is not showing. */
  static refresh(hints: ResolvedHint[], readLines: LineReader): void {
    const panel = FocusPanel.current;
    if (!panel?.hint) {
      return;
    }
    const hint = hints.find((candidate) => candidate.id === panel.hint?.id);
    if (hint) {
      panel.reveal(hint, readLines);
    }
  }

  /** Id of the hint on screen in this window. */
  get hintId(): string | undefined {
    return this.hint?.id;
  }

  private reveal(hint: ResolvedHint, readLines: LineReader): void {
    const model = buildFocusModel(hint, readLines);
    const onScreen = JSON.stringify(model.blocks);
    if (onScreen !== this.shown) {
      this.lastReport = undefined;
      this.lastGeometry = undefined;
      this.rendered = randomBytes(8).toString('hex');
      this.panel.webview.html = renderFocusHtml(model, {
        css: FOCUS_CSS,
        client: this.client,
        nonce: randomBytes(16).toString('hex'),
        renderId: this.rendered,
      });
      this.panel.title = `${KINDS[hint.kind].label}: ${hint.title}`;
      this.shown = onScreen;
    }
    this.hint = hint;
    this.panel.reveal();
  }

  private handle(message: unknown): void {
    if (typeof message !== 'object' || message === null) {
      return;
    }
    const { type, file, line, column, arrows, blocks, render, report } = message as Record<string, unknown>;
    if (type === 'ready') {
      if (render === this.rendered) {
        this.lastReport = { arrows: Number(arrows), blocks: Number(blocks) };
      }
    } else if (type === 'geometry') {
      this.lastGeometry = report as PanelGeometry;
    } else if (type === 'open' && typeof file === 'string' && typeof line === 'number') {
      this.handlers.open(file, line, typeof column === 'number' ? column : undefined);
    } else if (type === 'popout') {
      void vscode.commands.executeCommand('workbench.action.moveEditorToNewWindow');
    }
  }

  dispose(): void {
    this.panel.dispose();
  }
}
