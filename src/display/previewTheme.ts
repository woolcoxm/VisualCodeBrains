/**
 * VS Code's theme colours, approximated, so that the focus window and the chat panel can
 * be looked at in a plain browser. Inside VS Code the real ones are already there.
 */
export type PreviewTheme = 'dark' | 'light';

export const PREVIEW_THEME: Record<PreviewTheme, string> = {
  dark: `body.vscode-dark {
    --vscode-foreground: #cccccc;
    --vscode-editor-background: #1e1e1e;
    --vscode-sideBar-background: #252526;
    --vscode-descriptionForeground: #9d9d9d;
    --vscode-panel-border: rgba(128, 128, 128, 0.35);
    --vscode-editorLineNumber-foreground: #858585;
    --vscode-textCodeBlock-background: rgba(255, 255, 255, 0.1);
    --vscode-button-background: #0e639c;
    --vscode-button-foreground: #ffffff;
    --vscode-button-hoverBackground: #1177bb;
    --vscode-button-secondaryBackground: #3a3d41;
    --vscode-button-secondaryForeground: #ffffff;
    --vscode-button-secondaryHoverBackground: #45494e;
    --vscode-input-background: #3c3c3c;
    --vscode-input-foreground: #cccccc;
    --vscode-input-placeholderForeground: #989898;
    --vscode-textLink-foreground: #4fa6ff;
    --vscode-focusBorder: #007fd4;
    --vscode-errorForeground: #f48771;
    --vscode-errorBackground: #5a1d1d;
    --vscode-charts-blue: #4fa6ff;
    --vscode-charts-red: #f14c4c;
    --vscode-charts-orange: #e0a15a;
  }`,
  light: `body.vscode-light {
    --vscode-foreground: #333333;
    --vscode-editor-background: #ffffff;
    --vscode-sideBar-background: #f3f3f3;
    --vscode-descriptionForeground: #717171;
    --vscode-panel-border: rgba(0, 0, 0, 0.15);
    --vscode-editorLineNumber-foreground: #237893;
    --vscode-textCodeBlock-background: rgba(0, 0, 0, 0.08);
    --vscode-button-background: #0078d4;
    --vscode-button-foreground: #ffffff;
    --vscode-button-hoverBackground: #026ec1;
    --vscode-button-secondaryBackground: #dddddd;
    --vscode-button-secondaryForeground: #000000;
    --vscode-button-secondaryHoverBackground: #e4e4e4;
    --vscode-input-background: #ffffff;
    --vscode-input-foreground: #333333;
    --vscode-input-placeholderForeground: #767676;
    --vscode-textLink-foreground: #006ab1;
    --vscode-focusBorder: #0090f1;
    --vscode-errorForeground: #a1260d;
    --vscode-errorBackground: #ffebea;
    --vscode-charts-blue: #0078d4;
    --vscode-charts-red: #a1260d;
    --vscode-charts-orange: #8a5a00;
  }`,
};
