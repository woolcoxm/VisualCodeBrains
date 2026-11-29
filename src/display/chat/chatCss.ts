import { KINDS } from '../../contract/kinds';

const kindColours = (Object.entries(KINDS) as [string, { color: string }][])
  .map(([kind, style]) => `.card[data-kind="${kind}"] { --kind: ${style.color}; }`)
  .join('\n');

/**
 * Styles for the chat panel. Colours come from VS Code's theme, and each one has a
 * fallback so that the same panel can be previewed in a plain browser.
 */
export const CHAT_CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; height: 100%; }
body {
  color: var(--vscode-foreground, #cccccc);
  background: var(--vscode-sideBar-background, var(--vscode-editor-background, #1e1e1e));
  font-family: var(--vscode-font-family, system-ui, sans-serif);
  font-size: var(--vscode-font-size, 13px);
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
button[hidden] { display: none; }
button:focus-visible, textarea:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: -1px; }
code {
  font-family: var(--vscode-editor-font-family, Consolas, monospace);
  font-size: 0.95em;
  background: var(--vscode-textCodeBlock-background, rgba(128, 128, 128, 0.2));
  padding: 1px 4px;
  border-radius: 3px;
}
.chat { display: flex; flex-direction: column; height: 100%; }

.chat-head {
  flex: none;
  padding: 8px 12px 6px;
  border-bottom: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
}
.goal {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.goal:empty { display: none; }
.status {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 16px;
  font-size: 11px;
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
.status .link { margin-left: auto; font-size: 11px; }
@keyframes pulse { 50% { opacity: 0.25; } }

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
.msg.note { align-items: center; }
.msg.note .bubble {
  padding: 6px 10px;
  background: none;
  color: var(--vscode-descriptionForeground, #9d9d9d);
  font-size: 12px;
  line-height: 1.5;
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
  font-size: 12px;
  background: var(--vscode-button-secondaryBackground, #3a3d41);
  color: var(--vscode-button-secondaryForeground, #ffffff);
}
.msg.teacher .bubble {
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
  background: var(--vscode-input-background, #3c3c3c);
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
.bubble ul, .bubble ol { margin: 4px 0 6px; padding-left: 20px; }
.bubble li { margin: 2px 0; }
.bubble h4 { margin: 12px 0 4px; font-size: 1.04em; font-weight: 700; line-height: 1.35; }
.bubble h4:first-child { margin-top: 0; }
.thinking { color: var(--vscode-descriptionForeground, #9d9d9d); font-style: italic; }

/* A run of the program Brain made to look at it. */
.msg.run {
  border-left: 3px solid var(--vscode-charts-blue, #4fa6ff);
  background: #252526;
  border-radius: 4px;
  padding: 6px 10px 7px;
}
.run-head { font-size: 11px; color: var(--vscode-descriptionForeground, #9d9d9d); display: flex; gap: 6px; }
.run-head b { color: var(--vscode-charts-blue, #6fb6ff); font-weight: 600; }
.run-step { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; margin-top: 4px; }
.run-step code { background: none; padding: 0; color: var(--vscode-charts-blue, #6fb6ff); }
.run-step .how { font-size: 11px; color: var(--vscode-descriptionForeground, #9d9d9d); }
.run-output {
  margin: 6px 0 0;
  padding: 5px 8px;
  background: #1e1e1e;
  border-radius: 3px;
  font: 12px/1.45 var(--vscode-editor-font-family, Consolas, monospace);
  color: var(--vscode-editor-foreground, #d4d4d4);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 180px;
  overflow: hidden;
}

/* The model's private thinking: live while it goes on, with only its latest lines in view; folded away afterwards. */
.thought { font-size: 11px; color: var(--vscode-descriptionForeground, #9d9d9d); }
.thought summary { cursor: pointer; font-style: italic; }
.thought summary:hover { color: var(--vscode-foreground, #cccccc); }
.thought .quiet { margin-left: 6px; }
.thought-head { font-style: italic; }
.thought-text {
  margin-top: 4px;
  padding: 5px 9px;
  border-left: 2px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
  font-size: 11px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 132px;
  overflow: hidden;
}
.thought.live .thought-text { display: flex; flex-direction: column-reverse; }
.thought[open] .thought-text { max-height: 360px; overflow-y: auto; }

${kindColours}
.card {
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
  border-left: 3px solid var(--kind, #4fa6ff);
  border-radius: 4px;
  padding: 6px 9px;
  background: color-mix(in srgb, var(--kind) 7%, transparent);
}
.card-head { display: flex; align-items: baseline; gap: 8px; }
.badge {
  flex: none;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--kind);
}
.card-title { font-weight: 600; }
.card-body { margin-top: 4px; font-size: 12px; line-height: 1.45; }
.card-body p { margin: 0 0 4px; }
.card-wait { margin-top: 4px; font-size: 11px; font-style: italic; color: var(--vscode-descriptionForeground, #9d9d9d); }
.card-actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 5px; font-size: 11px; }
.link { color: var(--vscode-textLink-foreground, #4fa6ff); font-size: inherit; }
.link:hover { text-decoration: underline; }
.problem {
  margin-top: 6px;
  padding: 6px 9px;
  border-radius: 4px;
  border: 1px solid var(--vscode-errorForeground, #f48771);
  color: var(--vscode-errorForeground, #f48771);
  font-size: 12px;
  line-height: 1.45;
}
.quiet { border-color: var(--vscode-panel-border, rgba(128, 128, 128, 0.35)); color: var(--vscode-descriptionForeground, #9d9d9d); }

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
  padding: 3px 9px;
  font-size: 12px;
  white-space: nowrap;
  background: var(--vscode-button-secondaryBackground, #3a3d41);
  color: var(--vscode-button-secondaryForeground, #ffffff);
}
.btn:hover:not(:disabled) { background: var(--vscode-button-secondaryHoverBackground, #45494e); }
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
`;
