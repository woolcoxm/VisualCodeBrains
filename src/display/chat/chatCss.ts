import { KINDS } from '../../contract/kinds';

const kindColours = (Object.entries(KINDS) as [string, { color: string }][])
  .map(([kind, style]) => `.card[data-kind="${kind}"] { --kind: ${style.color}; }`)
  .join('\n');

/**
 * Styles for the chat panel. Colours come from VS Code's theme, and each one has a
 * fallback so that the same panel can be previewed in a plain browser. The words are a
 * little larger than VS Code's own: they are meant to be read by someone who is also
 * reading code for the first time.
 */
export const CHAT_CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; height: 100%; }
body {
  color: var(--vscode-foreground, #cccccc);
  background: var(--vscode-sideBar-background, var(--vscode-editor-background, #1e1e1e));
  font-family: var(--vscode-font-family, system-ui, sans-serif);
  font-size: calc(var(--vscode-font-size, 13px) * 1.12);
  line-height: 1.5;
}
button {
  font: inherit;
  color: inherit;
  background: none;
  border: none;
  border-radius: 3px;
  padding: 0;
  cursor: pointer;
}
button:disabled { opacity: 0.45; cursor: default; }
/* Anything hidden stays hidden, whatever layout its own rule gives it: the box for a picture waiting to be sent is laid out as a row, and would show otherwise. */
[hidden] { display: none !important; }
button:focus-visible, textarea:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: -1px; }
code {
  font-family: var(--vscode-editor-font-family, Consolas, monospace);
  font-size: 0.95em;
  background: var(--vscode-textCodeBlock-background, rgba(128, 128, 128, 0.2));
  padding: 1px 4px;
  border-radius: 3px;
}
.quiet { color: var(--vscode-descriptionForeground, #9d9d9d); font-weight: normal; }
.chat { display: flex; flex-direction: column; height: 100%; }

.chat-head {
  flex: none;
  padding: 8px 12px 8px;
  border-bottom: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
}
.goal {
  font-weight: 600;
  line-height: 1.35;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
}
.goal:empty { display: none; }
.status {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 18px;
  margin-top: 2px;
  font-size: 0.92em;
  color: var(--vscode-descriptionForeground, #9d9d9d);
}
.status::before {
  content: "";
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--vscode-descriptionForeground, #9d9d9d);
}
.status[data-state="thinking"]::before { background: var(--vscode-charts-blue, #4fa6ff); animation: pulse 1s ease-in-out infinite; }
.status[data-state="error"]::before { background: var(--vscode-charts-red, #f14c4c); }
.status[data-state="unconfigured"]::before { background: var(--vscode-charts-orange, #e0a15a); }
.status .link { margin-left: auto; font-size: inherit; }
@keyframes pulse { 50% { opacity: 0.25; } }

/* The steps of the project, and how far the learner has got: always at the top, so the way ahead is never out of sight. */
.project {
  margin-top: 8px;
  padding: 7px 10px 8px;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
  border-radius: 6px;
  background: var(--vscode-editor-background, #1e1e1e);
}
.project-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 0.95em; }
.project-head .quiet { font-size: 0.95em; }
.steps { list-style: none; margin: 4px 0 0; padding: 0; font-size: 0.95em; }
.steps li { display: flex; align-items: flex-start; gap: 7px; padding: 2px 6px; border-radius: 4px; margin: 0 -6px; }
.steps .mark { flex: none; width: 1em; text-align: center; }
.steps .done { color: var(--vscode-descriptionForeground, #9d9d9d); }
.steps .done .mark { color: var(--vscode-testing-iconPassed, #89d185); }
.steps .now { font-weight: 600; background: var(--vscode-list-activeSelectionBackground, #04395e); }
.steps .now .mark { color: var(--vscode-charts-blue, #4fa6ff); }
.steps .later .mark { color: var(--vscode-descriptionForeground, #9d9d9d); }
.steps .more { color: var(--vscode-descriptionForeground, #9d9d9d); padding-left: 1.9em; font-size: 0.95em; }

.thread {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
/* A message fades in once, when it arrives. One that is being updated in place does not fade again. */
.msg { display: flex; flex-direction: column; gap: 6px; animation: appear 0.18s ease-out; }
@keyframes appear { from { opacity: 0; transform: translateY(3px); } }
.bubble {
  padding: 7px 10px;
  border-radius: 6px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.bubble p { margin: 0 0 6px; }
.bubble p:last-child { margin-bottom: 0; }
.msg.note .bubble {
  padding: 4px 0;
  background: none;
  color: var(--vscode-descriptionForeground, #c8c8c8);
}
.msg.learner { align-items: flex-end; }
.msg.learner .bubble {
  max-width: 92%;
  white-space: pre-wrap;
  background: var(--vscode-button-background, #0e639c);
  color: var(--vscode-button-foreground, #ffffff);
}
.msg.learner.action .bubble {
  white-space: normal;
  font-size: 0.95em;
  padding: 3px 10px;
  border-radius: 10px;
  background: var(--vscode-button-secondaryBackground, #3a3d41);
  color: var(--vscode-button-secondaryForeground, #ffffff);
}
/* What the instructor says stands out with a bar of its own, as a lesson does from the learner's words. */
.msg.teacher .bubble {
  border-left: 3px solid var(--vscode-charts-blue, #4fa6ff);
  background: var(--vscode-editor-background, #1e1e1e);
  border-radius: 0 6px 6px 0;
}
pre.code-block {
  margin: 6px 0;
  padding: 6px 8px;
  border-radius: 4px;
  background: var(--vscode-textCodeBlock-background, rgba(128, 128, 128, 0.2));
  font-family: var(--vscode-editor-font-family, Consolas, monospace);
  font-size: 0.92em;
  white-space: pre;
  overflow-x: auto;
}
pre.code-block code { background: none; padding: 0; font-size: inherit; }
.bubble ul, .bubble ol { margin: 4px 0 6px; padding-left: 22px; }
.bubble li { margin: 3px 0; }
.bubble h4 { margin: 12px 0 4px; font-size: 1.02em; font-weight: 700; line-height: 1.35; }
.bubble h4:first-child { margin-top: 0; }
.thinking { color: var(--vscode-descriptionForeground, #9d9d9d); font-style: italic; }
/* Brain's own last word on a reply: what to press next. */
.what-next {
  padding: 5px 10px;
  font-size: 0.95em;
  color: var(--vscode-descriptionForeground, #bbbbbb);
}

/* A run of the program Brain made to look at it. */
.msg.run {
  border-left: 3px solid var(--vscode-charts-blue, #4fa6ff);
  background: var(--vscode-editor-background, #1e1e1e);
  border-radius: 0 6px 6px 0;
  padding: 6px 10px 7px;
}
.run-head { font-size: 0.92em; color: var(--vscode-descriptionForeground, #9d9d9d); display: flex; flex-wrap: wrap; gap: 6px 10px; }
.run-head b { color: var(--vscode-charts-blue, #6fb6ff); font-weight: 600; }
.run-step { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin-top: 4px; }
.run-step code { background: none; padding: 0; color: var(--vscode-charts-blue, #6fb6ff); }
.run-step .how { font-size: 0.92em; color: var(--vscode-descriptionForeground, #9d9d9d); }
.run-output {
  margin: 6px 0 0;
  padding: 5px 8px;
  background: #1e1e1e;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.25));
  border-radius: 3px;
  font: 0.95em/1.45 var(--vscode-editor-font-family, Consolas, monospace);
  color: var(--vscode-editor-foreground, #d4d4d4);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 200px;
  overflow: hidden;
}

/* The model's private thinking: live while it goes on, with only its latest lines in view; folded away afterwards. */
.thought { font-size: 0.9em; color: var(--vscode-descriptionForeground, #9d9d9d); }
.thought summary { cursor: pointer; font-style: italic; }
.thought summary:hover { color: var(--vscode-foreground, #cccccc); }
.thought .quiet { margin-left: 6px; }
.thought-head { font-style: italic; }
.thought-text {
  margin-top: 4px;
  padding: 5px 9px;
  border-left: 2px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
  font-size: 0.95em;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 132px;
  overflow: hidden;
}
.thought.live .thought-text { display: flex; flex-direction: column-reverse; }
.thought[open] .thought-text { max-height: 360px; overflow-y: auto; }

${kindColours}
/* A hint: what kind it is, the change itself, then the whole instruction for that place. */
.card {
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
  border-left: 3px solid var(--kind, #4fa6ff);
  border-radius: 0 6px 6px 0;
  padding: 7px 10px 8px;
  background: color-mix(in srgb, var(--kind) 8%, var(--vscode-editor-background, #1e1e1e));
}
.card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.card-kind { font-weight: 600; color: var(--kind); white-space: nowrap; }
.card-place { font-size: 0.9em; color: var(--vscode-descriptionForeground, #9d9d9d); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.card-title { margin-top: 2px; font-weight: 600; overflow-wrap: anywhere; }
.card-body { margin-top: 3px; font-size: 0.98em; line-height: 1.5; }
.card-body p { margin: 0 0 5px; }
.card-body p:last-child { margin-bottom: 0; }
.card-wait { margin-top: 4px; font-size: 0.92em; color: var(--vscode-descriptionForeground, #aaaaaa); }
.card-actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 6px; font-size: 0.95em; }
.link { color: var(--vscode-textLink-foreground, #4fa6ff); font-size: inherit; }
.link:hover { text-decoration: underline; }
.problem {
  margin-top: 6px;
  padding: 6px 9px;
  border-radius: 4px;
  border: 1px solid var(--vscode-errorForeground, #f48771);
  color: var(--vscode-errorForeground, #f48771);
  font-size: 0.95em;
  line-height: 1.45;
}
.problem.quiet { border-color: var(--vscode-panel-border, rgba(128, 128, 128, 0.35)); color: var(--vscode-descriptionForeground, #9d9d9d); }

.composer {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 12px 10px;
  border-top: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
}
.actions { display: flex; flex-wrap: wrap; gap: 6px; }
.btn {
  padding: 4px 10px;
  border-radius: 4px;
  white-space: nowrap;
  background: var(--vscode-button-secondaryBackground, #3a3d41);
  color: var(--vscode-button-secondaryForeground, #ffffff);
}
.btn:hover:not(:disabled) { background: var(--vscode-button-secondaryHoverBackground, #45494e); }
/* The button that asks for a hint is the way out when stuck, so it is coloured, and warmer as the hints grow. */
.btn.hint { background: var(--vscode-button-background, #0e639c); color: var(--vscode-button-foreground, #ffffff); }
.btn.hint:hover:not(:disabled) { background: var(--vscode-button-hoverBackground, #1177bb); }
.btn.hint[data-level="2"] { background: var(--vscode-charts-orange, #e0a15a); color: #1e1e1e; }
.btn.stop {
  background: var(--vscode-errorBackground, #5a1d1d);
  color: var(--vscode-errorForeground, #f48771);
}
.box { display: flex; align-items: flex-end; gap: 6px; }
textarea {
  flex: 1;
  min-height: 32px;
  max-height: 150px;
  resize: none;
  padding: 7px 8px;
  border-radius: 3px;
  border: 1px solid var(--vscode-input-border, transparent);
  background: var(--vscode-input-background, #3c3c3c);
  color: var(--vscode-input-foreground, #cccccc);
  font: inherit;
  line-height: 1.4;
}
textarea::placeholder { color: var(--vscode-input-placeholderForeground, #989898); }
.send {
  padding: 6px 10px;
  background: var(--vscode-button-background, #0e639c);
  color: var(--vscode-button-foreground, #ffffff);
}
.send:hover:not(:disabled) { background: var(--vscode-button-hoverBackground, #1177bb); }

/* A picture the learner is about to send, and the way to choose one. */
.clip {
  flex: none;
  align-self: flex-end;
  width: 30px;
  height: 32px;
  display: grid;
  place-items: center;
  color: var(--vscode-input-foreground, #cccccc);
  opacity: 0.8;
}
.clip:hover { opacity: 1; background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.25)); }
.attachment { display: flex; align-items: center; gap: 10px; }
.attachment img {
  max-height: 110px;
  max-width: 65%;
  border-radius: 4px;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
}
.msg.learner .picture {
  display: block;
  max-width: 100%;
  max-height: 260px;
  margin-top: 6px;
  border-radius: 4px;
}
.msg.learner.action .picture { margin-top: 0; }

/* The steps of the project fold away under their heading: the step in hand is what has to stay in sight. */
.project-head .plan-toggle { margin-left: auto; font-size: 0.95em; }
.plan-toggle::before { content: '▾ '; }
.project:not(.open) .steps { display: none; }
.project:not(.open) .plan-toggle::before { content: '▸ '; }

/* What to do now. It stays above the conversation until the next step, so that it is always in sight while typing. */
.step {
  margin-top: 8px;
  padding: 8px 10px 9px;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
  border-left: 3px solid var(--vscode-textLink-foreground, #4fa6ff);
  border-radius: 6px;
  background: var(--vscode-editor-background, #1e1e1e);
  max-height: 58vh;
  overflow-y: auto;
}
.step-head .kicker {
  font-size: 0.82em;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--vscode-textLink-foreground, #4fa6ff);
}
.step-head h3 { margin: 2px 0 0; font-size: 1.08em; line-height: 1.3; font-weight: 700; }
.step-body { margin-top: 6px; line-height: 1.5; }
.step-body p { margin: 0 0 6px; }
.step-body ol, .step-body ul { margin: 4px 0 6px; padding-left: 22px; }
.step-body li { margin: 4px 0; }
.step-places { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
/* One place the step changes: a button that puts the cursor there. The file and line on one line, and which way the change goes under it. */
.place {
  display: grid;
  grid-template-columns: 1.3em max-content 1fr;
  grid-auto-rows: auto;
  align-items: baseline;
  column-gap: 7px;
  row-gap: 1px;
  width: 100%;
  padding: 5px 8px;
  text-align: left;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.96em;
  cursor: pointer;
}
.place:hover:not(:disabled) { background: var(--vscode-list-hoverBackground, rgba(128, 128, 128, 0.15)); }
.place:disabled { cursor: default; }
.place .number {
  grid-column: 1;
  align-self: center;
  width: 1.3em;
  height: 1.3em;
  border-radius: 50%;
  background: var(--vscode-badge-background, #616161);
  color: var(--vscode-badge-foreground, #ffffff);
  font-size: 0.8em;
  line-height: 1.3em;
  text-align: center;
}
.place .number:empty { background: none; }
.place .sign { grid-column: 2; align-self: center; color: var(--kind, var(--vscode-textLink-foreground, #4fa6ff)); font-weight: 700; }
.place .sign[data-kind="task"] { --kind: #4ec9b0; }
.place .sign[data-kind="explain"] { --kind: #4fa6ff; }
.place .sign[data-kind="bug"] { --kind: #f14c4c; }
.place .sign[data-kind="better-way"] { --kind: #89d185; }
.place .sign[data-kind="security"] { --kind: #e0a15a; }
.place .sign[data-kind="design"] { --kind: #c586c0; }
.place .where { grid-column: 3; font-weight: 600; }
.place .how { grid-column: 3; font-size: 0.92em; color: var(--vscode-descriptionForeground, #9d9d9d); }
.step-done { margin-top: 8px; font-size: 0.95em; color: var(--vscode-descriptionForeground, #9d9d9d); }
/* The lines to type: one row each, with its number in front, so that a long line which wraps is not taken for two lines. */
.code-rows {
  margin: 6px 0;
  padding: 4px 0;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
  border-radius: 4px;
  background: var(--vscode-textCodeBlock-background, rgba(128, 128, 128, 0.12));
  font-family: var(--vscode-editor-font-family, Consolas, 'Courier New', monospace);
  font-size: 0.92em;
  line-height: 1.5;
}
.code-rows .cl { display: flex; align-items: flex-start; padding: 0 6px; }
.code-rows .no { flex: none; width: 2em; margin-right: 8px; text-align: right; color: var(--vscode-descriptionForeground, #9d9d9d); user-select: none; }
.code-rows .tx { flex: 1; min-width: 0; white-space: pre-wrap; word-break: break-all; }

/* After a pause in typing, Check my work is pointed out: it is the only way a look is asked for, and nothing happens until it is pressed. */
body.nudge .btn[data-action="check"] {
  background: var(--vscode-button-background, #0e639c);
  color: var(--vscode-button-foreground, #ffffff);
  animation: call 1.4s ease-in-out 3;
}
body.nudge .btn[data-action="check"]:hover:not(:disabled) { background: var(--vscode-button-hoverBackground, #1177bb); }
@keyframes call { 50% { box-shadow: 0 0 0 5px rgba(79, 166, 255, 0.35); } }
`;
