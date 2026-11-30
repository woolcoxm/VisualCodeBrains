import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { ChatItem, ChatPort, ChatStatus, RunCard, StepCard, Thinking, TurnResult } from '../../contract/chat';
import type { Plan } from '../../contract/plan';
import { CHAT_CSS } from './chatCss';
import { hintButton, renderChatItem, renderChatPage, renderPlan, renderStep } from './chatHtml';

/** What the learner did in the panel. `picture` is a picture they sent with their words, as its own data address. */
export type ChatAction =
  | { type: 'send'; text: string; picture?: string }
  | { type: 'check' | 'next' | 'hint' | 'stop' | 'configure' }
  | { type: 'open'; file: string; line: number | undefined }
  | { type: 'focus'; hint: string }
  | { type: 'goto'; hint: string };

type TeacherItem = Extract<ChatItem, { kind: 'teacher' }>;

/** How often the text of an arriving reply is redrawn. */
const REDRAW_EVERY_MS = 80;
const STATUS_TEXT: Record<ChatStatus, string> = {
  idle: 'Ready. Type what you want to build',
  thinking: 'Thinking',
  error: 'Something went wrong',
  unconfigured: 'No model chosen yet',
};
/** What the status line says while nothing is happening in a lesson. Typing never brings a look; the learner asks for one. */
const IN_LESSON = 'Press Check my work when you have done the step';
const WELCOME = [
  '**Brain guides you through building a project, one small step at a time, and never writes the code for you.**',
  'Type what you want to build in the box below and press Enter.',
  'Or choose **Check my work** to start with the code you have open.',
  'Brain can look at pictures. To show it something on your screen, paste a picture here or choose the paperclip.',
].join('\n\n');

/**
 * The panel the learner talks to the instructor in. It keeps the conversation itself, so
 * that the page can be rebuilt whenever the panel is shown again.
 */
export class ChatView implements vscode.WebviewViewProvider, ChatPort, vscode.Disposable {
  static readonly VIEW_ID = 'brain.chat';

  /** Told what the learner did in the panel. */
  onAction: ((action: ChatAction) => void) | undefined;
  /** How many messages the panel's page has put on screen, as the page itself reports. */
  lastReport: { items: number } | undefined;
  /** What the status line says while nothing is happening in a lesson. It says whether the instructor is watching for changes. */
  idleInLesson = IN_LESSON;
  /** How many times VS Code has asked for the panel's page. */
  resolutions = 0;

  private view: vscode.WebviewView | undefined;
  private items: ChatItem[] = [];
  private goal = '';
  private state: ChatStatus = 'idle';
  private nextId = 1;
  private planShown: Plan | undefined;
  private stepShown: string | undefined;
  private stepKept: StepCard | undefined;
  private hintLevel = 0;
  private readonly drawn = new Set<string>();
  private readonly toRedraw = new Set<string>();
  private redrawTimer: NodeJS.Timeout | undefined;
  private readonly client: string;
  private readonly disposables: vscode.Disposable[] = [];

  constructor() {
    this.client = readFileSync(path.join(__dirname, '..', 'webview', 'chatClient.js'), 'utf8')
      .replace(/^\/\/# sourceMappingURL=.*$/m, '');
  }

  /** What is on screen, for anything watching from outside. */
  get conversation(): readonly ChatItem[] {
    return this.items;
  }

  /** The step shown at the top of the panel, when there is one. */
  get stepCard(): StepCard | undefined {
    return this.stepKept;
  }

  get currentStatus(): ChatStatus {
    return this.state;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    this.resolutions += 1;
    view.webview.options = { enableScripts: true };
    view.webview.html = renderChatPage({ css: CHAT_CSS, client: this.client, nonce: randomBytes(16).toString('hex') });
    view.webview.onDidReceiveMessage((message: unknown) => this.receive(message), undefined, this.disposables);
    view.onDidDispose(() => {
      if (this.view === view) {
        this.view = undefined;
      }
    }, undefined, this.disposables);
    this.paint();
  }

  /** Brings the panel to the front. */
  async reveal(): Promise<void> {
    await vscode.commands.executeCommand(`${ChatView.VIEW_ID}.focus`);
  }

  reset(goal: string): void {
    this.goal = goal;
    this.items = [];
    this.drawn.clear();
    this.toRedraw.clear();
    this.stepShown = undefined;
    this.stepKept = undefined;
    this.send({ type: 'clear' });
    this.send({ type: 'step', html: '' });
    this.send({ type: 'nudge', on: false });
    this.send({ type: 'setup', goal, started: goal !== '' });
    if (!goal) {
      this.welcome();
    }
  }

  setGoal(goal: string): void {
    this.goal = goal;
    this.send({ type: 'setup', goal, started: goal !== '' });
  }

  show(goal: string, history: readonly { role: string; content: string }[]): void {
    this.reset(goal);
    for (const message of history) {
      // What the learner did by a button, or by an edit, is shown the way it was when it happened: as a press, not as words.
      const action = /^(Check my work|Next step|I need a hint|A clearer hint|Tell me exactly what to change|\(edited )/.test(message.content);
      this.push(message.role === 'assistant'
        ? { id: this.id(), kind: 'teacher', text: message.content, hints: [], state: 'done' }
        : { id: this.id(), kind: 'learner', text: message.content, action });
    }
  }

  note(text: string): void {
    this.push({ id: this.id(), kind: 'note', text });
  }

  learner(text: string, action = false, picture?: string): void {
    this.push({ id: this.id(), kind: 'learner', text, action, ...(picture ? { picture } : {}) });
  }

  ran(run: RunCard): void {
    const item: ChatItem = { id: this.id(), kind: 'run', ...run };
    // The program is run before the instructor says anything about it, so the account of
    // the run goes above the reply that is still to come.
    const last = this.items[this.items.length - 1];
    const waiting = last?.kind === 'teacher' && last.state === 'streaming' && !last.text ? last : undefined;
    if (waiting) {
      this.items.splice(this.items.length - 1, 0, item);
    } else {
      this.items.push(item);
    }
    this.draw(item, waiting?.id);
  }

  begin(): string {
    const id = this.id();
    this.push({ id, kind: 'teacher', text: '', hints: [], state: 'streaming' });
    return id;
  }

  think(id: string, thought: Thinking): void {
    const reply = this.reply(id);
    if (!reply) {
      return;
    }
    reply.thought = thought;
    this.toRedraw.add(id);
    this.redrawTimer ??= setTimeout(() => this.redraw(), REDRAW_EVERY_MS);
  }

  stream(id: string, markdown: string): void {
    const reply = this.reply(id);
    if (!reply) {
      return;
    }
    reply.text = markdown;
    this.toRedraw.add(id);
    this.redrawTimer ??= setTimeout(() => this.redraw(), REDRAW_EVERY_MS);
  }

  end(id: string, result: TurnResult): void {
    const reply = this.reply(id);
    if (!reply) {
      return;
    }
    reply.text = result.text;
    reply.hints = result.hints;
    reply.state = result.state;
    reply.error = result.error;
    reply.thought = result.thought;
    this.toRedraw.delete(id);
    this.draw(reply);
  }

  status(state: ChatStatus, text?: string): void {
    this.state = state;
    this.send({ type: 'status', state, text: text ?? this.textFor(state) });
  }

  plan(plan: Plan | undefined): void {
    this.planShown = plan;
    this.send({ type: 'plan', html: renderPlan(plan) });
  }

  hint(level: number): void {
    this.hintLevel = Math.min(Math.max(level, 0), 2);
    this.send({ type: 'hint', label: hintButton(this.hintLevel), level: this.hintLevel });
  }

  /** What the learner is to do now, at the top of the panel until the next step; nothing clears the last step but this. */
  step(card: StepCard | undefined): void {
    this.stepKept = card;
    this.stepShown = card ? renderStep(card) : undefined;
    this.send({ type: 'step', html: this.stepShown ?? '' });
  }

  places(places: { id: string; line?: number }[]): void {
    this.send({ type: 'places', places });
  }

  nudge(on: boolean): void {
    this.send({ type: 'nudge', on });
  }

  dispose(): void {
    if (this.redrawTimer) {
      clearTimeout(this.redrawTimer);
    }
    this.disposables.forEach((disposable) => disposable.dispose());
  }

  /** What the status line says for a state when nothing more particular is said. */
  private textFor(state: ChatStatus): string {
    return state === 'idle' && this.goal ? this.idleInLesson : STATUS_TEXT[state];
  }

  private reply(id: string): TeacherItem | undefined {
    return this.items.find((item): item is TeacherItem => item.id === id && item.kind === 'teacher');
  }

  private receive(message: unknown): void {
    if (typeof message !== 'object' || message === null) {
      return;
    }
    const { type, text, file, line, hint, id, picture } = message as Record<string, unknown>;
    if (type === 'ready') {
      // A page that has just loaded has nothing on it, whoever loaded it. VS Code loads a fresh one whenever the
      // learner comes back to the panel from another, such as the Explorer, without saying so; so the page says so
      // itself, and is told everything again. What it already has is replaced by its own copy.
      this.drawn.clear();
      this.paint();
      return;
    }
    // The page reports each message it has put on screen, which is how anyone outside knows it really draws.
    if (type === 'drawn' && typeof id === 'string') {
      this.drawn.add(id);
      this.lastReport = { items: this.drawn.size };
      return;
    }
    const act = this.onAction;
    if (!act) {
      return;
    }
    if (type === 'send' && typeof text === 'string') {
      // A picture comes as its own address, made by the page from what was pasted or chosen. Nothing else is taken for one.
      act({ type: 'send', text, ...(typeof picture === 'string' && picture.startsWith('data:image/') ? { picture } : {}) });
    } else if (type === 'check' || type === 'next' || type === 'hint' || type === 'stop' || type === 'configure') {
      act({ type });
    } else if (type === 'open' && typeof file === 'string') {
      act({ type: 'open', file, line: typeof line === 'number' ? line : undefined });
    } else if (type === 'focus' && typeof hint === 'string') {
      act({ type: 'focus', hint });
    } else if (type === 'goto' && typeof hint === 'string') {
      act({ type: 'goto', hint });
    }
  }

  private send(message: object): void {
    void this.view?.webview.postMessage(message);
  }

  /** Tells the page everything: what is being built, every message, the step in hand, the steps of the project, the hint button and the status. */
  private paint(): void {
    if (this.items.length === 0 && !this.goal) {
      this.welcome();
    }
    this.send({ type: 'setup', goal: this.goal, started: this.goal !== '' });
    for (const item of this.items) {
      this.draw(item);
    }
    this.send({ type: 'step', html: this.stepShown ?? '' });
    this.send({ type: 'nudge', on: false });
    this.send({ type: 'plan', html: renderPlan(this.planShown) });
    this.send({ type: 'hint', label: hintButton(this.hintLevel), level: this.hintLevel });
    this.send({ type: 'status', state: this.state, text: this.textFor(this.state) });
  }

  private push(item: ChatItem): void {
    this.items.push(item);
    this.draw(item);
  }

  /** Puts a message on screen: above the message named in `before`, when it is new and that one is there. */
  private draw(item: ChatItem, before?: string): void {
    this.send({ type: 'item', html: renderChatItem(item), before });
  }

  /** Puts the latest text of replies that are still arriving on screen. */
  private redraw(): void {
    this.redrawTimer = undefined;
    for (const id of this.toRedraw) {
      const item = this.items.find((candidate) => candidate.id === id);
      if (item) {
        this.draw(item);
      }
    }
    this.toRedraw.clear();
  }

  /** What the panel says when there is nothing else in it. */
  private welcome(): void {
    this.push({ id: this.id(), kind: 'note', text: WELCOME });
  }

  private id(): string {
    return `m${this.nextId++}`;
  }
}
