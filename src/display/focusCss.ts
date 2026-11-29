/**
 * Styles for the focus window. Colours come from VS Code's theme, and each one has a
 * fallback so that the same window can be previewed in a plain browser.
 */
export const FOCUS_CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; height: 100%; }
body {
  color: var(--vscode-foreground, #cccccc);
  background: var(--vscode-editor-background, #1e1e1e);
  font-family: var(--vscode-font-family, system-ui, sans-serif);
  font-size: calc(var(--vscode-font-size, 13px) * 1.1);
  --gutter: 56px;
  --channel: 36px;
  --line-height: 22px;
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
button:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); }
code {
  font-family: var(--vscode-editor-font-family, Consolas, monospace);
  font-size: 0.95em;
  background: var(--vscode-textCodeBlock-background, rgba(128, 128, 128, 0.2));
  padding: 1px 4px;
  border-radius: 3px;
}

.focus { display: flex; flex-direction: column; height: 100%; }
.focus-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
}
/* What kind of hint this is, said in plain words with its colour. */
.kind { display: inline-flex; align-items: center; gap: 7px; font-weight: 600; color: var(--kind); white-space: nowrap; }
.kind .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--kind); }
.focus-title {
  flex: 1;
  min-width: 0;
  font-size: 1.15em;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.btn {
  flex: none;
  font-size: 0.95em;
  padding: 4px 10px;
  white-space: nowrap;
  background: var(--vscode-button-secondaryBackground, #3a3d41);
  color: var(--vscode-button-secondaryForeground, #ffffff);
}
.btn:hover { background: var(--vscode-button-secondaryHoverBackground, #45494e); }
.btn:active { opacity: 0.8; }

/* Two columns: what the places are, in plain words, and what to do about them. */
.columns {
  flex: none;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  padding: 10px 16px 12px;
  line-height: 1.5;
  border-bottom: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
}
.column h3 { margin: 0 0 4px; font-size: 1em; font-weight: 700; }
.column p { margin: 0 0 6px; }
.column p:last-child { margin-bottom: 0; }
.column .go { margin-top: 6px; }
.jump { color: var(--vscode-textLink-foreground, #4fa6ff); padding: 0; font-size: inherit; }
.jump:hover { text-decoration: underline; }

.scroll { flex: 1; min-height: 0; overflow: auto; }
.diagram { position: relative; padding: 4px 16px 8px; }
svg.arrows {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: visible;
}
.arrow-number {
  fill: var(--vscode-editor-background, #1e1e1e);
  font-size: 10px;
  font-weight: 700;
  text-anchor: middle;
}
/* Captions start where the code does, so that the arrows' channel stays clear between blocks. */
.elided,
.block-head { padding-left: calc(var(--gutter) + var(--channel)); }
.elided {
  height: 20px;
  line-height: 20px;
  font-size: 0.92em;
  font-style: italic;
  color: var(--vscode-descriptionForeground, #9d9d9d);
}
.block-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  height: 26px;
  font-size: 0.92em;
  color: var(--vscode-descriptionForeground, #9d9d9d);
}
.block-head .file { font-weight: 600; color: var(--vscode-foreground, #cccccc); }
.block-head .jump { margin-left: auto; }
.code {
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
  border-radius: 4px;
  padding: 4px 0;
  margin-bottom: 8px;
}
.ln {
  display: flex;
  flex-wrap: wrap;
  min-height: var(--line-height);
  line-height: var(--line-height);
  white-space: pre;
  font-family: var(--vscode-editor-font-family, Consolas, monospace);
  font-size: var(--vscode-editor-font-size, 14px);
}
.ln:hover { box-shadow: inset 0 0 0 1px var(--vscode-focusBorder, #007fd4); cursor: pointer; }
.ln .no {
  flex: none;
  height: var(--line-height);
  width: var(--gutter);
  padding-right: 12px;
  text-align: right;
  color: var(--vscode-editorLineNumber-foreground, #858585);
  user-select: none;
}
.ln .chan { flex: none; height: var(--line-height); width: var(--channel); }
.ln .tx { flex: none; height: var(--line-height); }
.ln.spot { background: color-mix(in srgb, var(--kind) 13%, transparent); }
.ln.spot .no { color: var(--kind); font-weight: 700; }
/* The line the learner works on is the one marked in the editor, and says the same thing beside it. */
.ln.work { background: color-mix(in srgb, var(--kind) 20%, transparent); box-shadow: inset 3px 0 0 var(--kind); }
.ln.work .no { color: var(--kind); font-weight: 700; }
mark.tok {
  background: none;
  color: inherit;
  padding: 0 1px;
  border-bottom: 2px solid var(--kind);
  font-weight: 600;
}
/* A label sits after its line, the way it does in the editor, so that it clearly belongs to that line. */
.tag {
  margin-left: 1.5em;
  font-family: var(--vscode-font-family, system-ui, sans-serif);
  font-size: 0.92em;
  font-style: italic;
  color: var(--kind);
}
.legend { list-style: none; margin: 8px 0 0; padding: 0 4px 12px; font-size: 0.95em; }
.legend:empty { display: none; }
.legend li { display: flex; align-items: center; gap: 8px; padding: 3px 0; }
.legend .num {
  flex: none;
  width: 16px;
  height: 16px;
  border-radius: 8px;
  line-height: 16px;
  text-align: center;
  font-size: 10px;
  font-weight: 700;
  background: var(--arrow, #4fa6ff);
  color: var(--vscode-editor-background, #1e1e1e);
}

/* Syntax colours: VS Code's own theme when it provides them, sensible defaults when it does not. */
.t-kw { color: var(--vscode-tokenInfoKeyword-foreground, #c586c0); }
.t-str { color: var(--vscode-tokenInfoString-foreground, #ce9178); }
.t-num { color: var(--vscode-tokenInfoNumber-foreground, #b5cea8); }
.t-cmt { color: var(--vscode-tokenInfoComment-foreground, #6a9955); font-style: italic; }
.t-fn { color: var(--vscode-tokenInfoFunction-foreground, #dcdcaa); }
.t-type { color: var(--vscode-tokenInfoType-foreground, #4ec9b0); }
.t-prop { color: var(--vscode-tokenInfoProperty-foreground, #9cdcfe); }
.t-var { color: var(--vscode-tokenInfoVariable-foreground, #9cdcfe); }
.t-tag { color: var(--vscode-tokenInfoKeyword-foreground, #569cd6); }
.t-attr { color: var(--vscode-tokenInfoVariable-foreground, #9cdcfe); }
body.vscode-light .t-kw { --vscode-tokenInfoKeyword-foreground: #0000ff; }
body.vscode-light .t-str { --vscode-tokenInfoString-foreground: #a31515; }
body.vscode-light .t-num { --vscode-tokenInfoNumber-foreground: #098658; }
body.vscode-light .t-cmt { --vscode-tokenInfoComment-foreground: #008000; }
body.vscode-light .t-fn { --vscode-tokenInfoFunction-foreground: #795e26; }
body.vscode-light .t-type { --vscode-tokenInfoType-foreground: #267f99; }
body.vscode-light .t-prop { --vscode-tokenInfoProperty-foreground: #001080; }
body.vscode-light .t-var { --vscode-tokenInfoVariable-foreground: #001080; }
body.vscode-light .t-tag { --vscode-tokenInfoKeyword-foreground: #0000ff; }
body.vscode-light .t-attr { --vscode-tokenInfoVariable-foreground: #001080; }
`;
