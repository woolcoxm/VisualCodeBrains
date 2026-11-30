import * as vscode from 'vscode';
import type { LineChange } from './learner';

/**
 * Typing the way a person does it, for the lesson's stand-in learner (BRAIN_TYPE=1 in
 * demo/run.ts) and for the replay of a real step (demo/replay.ts): each character is a
 * change of its own, a new line is opened with one press before the first line and after
 * every line but the last, and before every line there is a pause, as there is for someone
 * reading the step while they type. A file written in one go shows nothing of what Brain
 * does while a step is being typed.
 */

export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** How long the learner looks at the step before typing a line, and between two characters. */
export interface Pace {
  line: number;
  key: number;
}

/**
 * Types the runs of lines into the open file, from the bottom up so that the lines above
 * keep their places. `beforeLine` is called before the pause that comes before each line,
 * with the line's number (from 0).
 */
export async function typeLines(
  editor: vscode.TextEditor,
  changes: LineChange[],
  beforeLine: (line: number) => Promise<void>,
  pace: Pace = { line: 12_000, key: 90 },
): Promise<void> {
  for (const change of [...changes].reverse()) {
    const document = editor.document;
    const last = document.lineCount - 1;
    // Lines at the very end of the file leave one empty line behind them when they go; the rest go with their line breaks.
    const atEnd = change.remove > 0 && change.at + change.remove >= document.lineCount;
    if (change.remove > 0) {
      await editor.edit((builder) => builder.delete(new vscode.Range(change.at, 0, atEnd ? last : change.at + change.remove, atEnd ? document.lineAt(last).text.length : 0)));
    }
    if (atEnd) {
      // What is left of the old lines is one empty line: the rest are opened here, each on a line of its own.
      if (change.insert.length > 1) {
        await editor.edit((builder) => builder.insert(new vscode.Position(change.at, 0), '\n'.repeat(change.insert.length - 1)));
      }
      for (const [index, text] of change.insert.entries()) {
        await typeLine(editor, change.at + index, text, beforeLine, pace, false);
      }
      continue;
    }
    // New lines in front of the line that follows: Enter at its very start opens the first of them.
    if (change.remove === 0) {
      if (change.at < document.lineCount) {
        await editor.edit((builder) => builder.insert(new vscode.Position(change.at, 0), '\n'));
      } else {
        await editor.edit((builder) => builder.insert(new vscode.Position(last, document.lineAt(last).text.length), '\n'));
      }
    }
    // Lines typed over old ones go in front of the line that followed them, and that line is pushed under them by the last Enter.
    const over = change.remove > 0;
    for (const [index, text] of change.insert.entries()) {
      const more = index < change.insert.length - 1;
      await typeLine(editor, change.at + index, text, beforeLine, pace, more || over);
    }
  }
}

async function typeLine(editor: vscode.TextEditor, line: number, text: string, beforeLine: (line: number) => Promise<void>, pace: Pace, enterAfter: boolean): Promise<void> {
  await beforeLine(line);
  await pause(pace.line);
  for (const [column, letter] of [...text].entries()) {
    await editor.edit((builder) => builder.insert(new vscode.Position(line, column), letter));
    await pause(pace.key);
  }
  if (enterAfter) {
    await editor.edit((builder) => builder.insert(new vscode.Position(line, text.length), '\n'));
  }
}
