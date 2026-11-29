/**
 * What a program drew on the terminal. A program that makes a screen, such as a game, does
 * not print lines one after another: it moves the cursor about and writes over what was
 * there. So what it prints is a stream of instructions to the terminal, and the screen has
 * to be rebuilt from them the way a terminal would, to be seen as the learner sees it.
 *
 * This is a small terminal: the common instructions, the sixteen colors and their bright
 * versions, the 256 colors, and nothing for mice or keyboards.
 */

/** The sixteen colors a terminal starts with: eight, then the same eight brighter. */
const BASIC = ['#000000', '#cd3131', '#0dbc79', '#e5e510', '#2472c8', '#bc3fbc', '#11a8cd', '#e5e5e5',
  '#666666', '#f14c4c', '#23d18b', '#f5f543', '#3b8eea', '#d670d6', '#29b8db', '#ffffff'];
/** The twenty-four shades of gray that end the 256 colors. */
const GRAYS = Array.from({ length: 24 }, (_, index) => 8 + index * 10);
/** The levels of red, of green and of blue in the cube of colors between them. */
const CUBE = [0, 95, 135, 175, 215, 255];

const hex = (value: number): string => value.toString(16).padStart(2, '0');

/** The color of one of a terminal's 256 colors, as a page can write it. */
export function colorOf(index: number): string {
  if (index < 16) {
    return BASIC[index];
  }
  if (index < 232) {
    const at = index - 16;
    return `#${hex(CUBE[Math.floor(at / 36)])}${hex(CUBE[Math.floor(at / 6) % 6])}${hex(CUBE[at % 6])}`;
  }
  const gray = hex(GRAYS[Math.min(index - 232, GRAYS.length - 1)]);
  return `#${gray}${gray}${gray}`;
}

/** The colors of an empty screen, as VS Code's own terminal has them. */
export const FOREGROUND = '#cccccc';
export const BACKGROUND = '#1e1e1e';

/** How one character is drawn: its colors by the terminal's numbering, or -1 for the screen's own. */
interface Style {
  fg: number;
  bg: number;
  bold: boolean;
  underline: boolean;
  reverse: boolean;
}

interface Cell {
  ch: string;
  style: Style;
}

const ESC = '\u001b';
const START: Style = { fg: -1, bg: -1, bold: false, underline: false, reverse: false };

/** A terminal screen, rebuilt from what was printed to it. */
export class Screen {
  private cells: Cell[];
  private style: Style = { ...START };
  private x = 0;
  private y = 0;
  private saved = { x: 0, y: 0, style: { ...START } };
  /** The rows that scroll when the cursor reaches their end. Everything, until a program says otherwise. */
  private top = 0;
  private bottom: number;
  /** A program that draws a screen hides the cursor. A visible one is drawn as a block where it is. */
  cursorVisible = true;

  constructor(readonly cols: number, readonly rows: number) {
    this.bottom = rows - 1;
    this.cells = this.blank(rows * this.cols);
  }

  /** A screen of the usual size, or another, with what was printed already on it. */
  static of(printed: string, cols = 80, rows = 24): Screen {
    const screen = new Screen(cols, rows);
    screen.write(printed);
    return screen;
  }

  /** Feeds what the program printed, in the order it printed it. */
  write(printed: string): void {
    const points = Array.from(printed);
    for (let at = 0; at < points.length; at++) {
      const point = points[at];
      if (point === ESC) {
        at = this.escape(points, at + 1);
      } else if (point === '\r') {
        this.x = 0;
      } else if (point === '\n' || point === '\u000b' || point === '\u000c') {
        this.lineFeed();
      } else if (point === '\b') {
        this.x = Math.max(0, this.x - 1);
      } else if (point === '\t') {
        this.x = Math.min(this.cols - 1, (Math.floor(this.x / 8) + 1) * 8);
      } else if (point >= ' ' && point !== '\u007f') {
        this.put(point);
      }
      // Anything else is a control the screen does not show: a bell, or the like.
    }
  }

  /** The screen as text, one line per row, with the blank edges and the blank rows at the end taken off. */
  text(): string {
    const lines: string[] = [];
    for (let row = 0; row < this.usedRows(); row++) {
      lines.push(this.row(row).map((cell) => cell.ch).join('').trimEnd());
    }
    while (lines.length > 0 && lines[lines.length - 1] === '') {
      lines.pop();
    }
    return lines.join('\n');
  }

  /** How many rows hold anything, from the top of the screen. */
  usedRows(): number {
    for (let row = this.rows - 1; row >= 0; row--) {
      if (this.row(row).some((cell) => cell.ch !== ' ')) {
        return row + 1;
      }
    }
    return 0;
  }

  /** How many columns hold anything, from the left of the screen. */
  usedColumns(): number {
    for (let column = this.cols - 1; column >= 0; column--) {
      for (let row = 0; row < this.rows; row++) {
        if (this.cells[row * this.cols + column].ch !== ' ') {
          return column + 1;
        }
      }
    }
    return 0;
  }

  /** The screen as a page, colors and all, so that it can be photographed for a model that sees. Only what is on it. */
  html(): string {
    const out: string[] = [];
    for (let row = 0; row < this.usedRows(); row++) {
      const cells = this.row(row).slice(0, this.usedColumns());
      let run = '';
      let style: Style | undefined;
      for (const cell of cells) {
        if (style && !sameStyle(style, cell.style)) {
          out.push(span(run, style));
          run = '';
        }
        style = cell.style;
        run += cell.ch;
      }
      out.push(span(run, style ?? START), '\n');
    }
    return `<div class="screen">${out.join('')}</div>`;
  }

  private row(row: number): Cell[] {
    return this.cells.slice(row * this.cols, (row + 1) * this.cols);
  }

  private put(point: string): void {
    if (this.x >= this.cols) {
      // The end of a row: a terminal goes on at the start of the next one.
      this.x = 0;
      this.lineFeed();
    }
    this.cells[this.y * this.cols + this.x] = { ch: point, style: { ...this.style } };
    this.x += 1;
  }

  private lineFeed(): void {
    if (this.y === this.bottom) {
      this.scrollUp();
    } else if (this.y < this.rows - 1) {
      this.y += 1;
    }
  }

  private scrollUp(by = 1): void {
    for (let times = 0; times < by; times++) {
      this.cells.splice(this.top * this.cols, this.cols);
      this.cells.splice(this.bottom * this.cols, 0, ...this.blank(this.cols));
    }
  }

  private scrollDown(by = 1): void {
    for (let times = 0; times < by; times++) {
      this.cells.splice(this.bottom * this.cols, this.cols);
      this.cells.splice(this.top * this.cols, 0, ...this.blank(this.cols));
    }
  }

  /** Empty cells, which take the background color that is current, as on a real terminal. */
  private blank(count: number): Cell[] {
    return Array.from({ length: count }, () => ({ ch: ' ', style: { ...START, bg: this.style.bg } }));
  }

  private erase(from: number, count: number): void {
    const cells = this.blank(count);
    for (let at = 0; at < count && from + at < this.cells.length; at++) {
      this.cells[from + at] = cells[at];
    }
  }

  private setRow(row: number, cells: Cell[]): void {
    this.cells.splice(row * this.cols, this.cols, ...cells.slice(0, this.cols));
  }

  /** Reads one instruction to the terminal, which starts at `at`, just after the escape character. Returns where the instruction ended. */
  private escape(points: string[], at: number): number {
    const kind = points[at];
    if (kind === '[') {
      let end = at + 1;
      while (end < points.length && points[end] >= '\u0030' && points[end] <= '\u003f') {
        end++;
      }
      const parameters = points.slice(at + 1, end).join('');
      while (end < points.length && points[end] >= '\u0020' && points[end] <= '\u002f') {
        end++;
      }
      this.instruction(parameters, points[end] ?? '');
      return end;
    }
    if (kind === ']' || kind === 'P' || kind === 'X' || kind === '^' || kind === '_') {
      // A message to the terminal itself: the title of its window, mostly. It ends with a bell or a string end.
      let end = at + 1;
      while (end < points.length && points[end] !== '\u0007' && !(points[end] === ESC && points[end + 1] === '\\')) {
        end++;
      }
      return Math.min(end + (points[end] === ESC ? 1 : 0), points.length - 1);
    }
    if (kind === '(' || kind === ')' || kind === '*' || kind === '+' || kind === '#' || kind === '%') {
      return at + 1; // a character set for what is printed next: two characters, nothing to do
    }
    switch (kind) {
      case '7':
        this.saved = { x: this.x, y: this.y, style: { ...this.style } };
        break;
      case '8':
        this.x = this.saved.x;
        this.y = this.saved.y;
        this.style = { ...this.saved.style };
        break;
      case 'D':
        this.lineFeed();
        break;
      case 'E':
        this.x = 0;
        this.lineFeed();
        break;
      case 'M':
        if (this.y === this.top) {
          this.scrollDown();
        } else if (this.y > 0) {
          this.y -= 1;
        }
        break;
      case 'c':
        this.cells = this.blank(this.rows * this.cols);
        this.style = { ...START };
        this.x = 0;
        this.y = 0;
        this.top = 0;
        this.bottom = this.rows - 1;
        break;
      default:
        break; // a tab stop, a keypad mode: nothing here depends on it
    }
    return at;
  }

  /** One instruction from the program: its characters of parameter, and the character that says what to do. */
  private instruction(parameterText: string, what: string): void {
    const privateMode = parameterText.startsWith('?');
    const numbers = (privateMode ? parameterText.slice(1) : parameterText)
      .split(';')
      .map((value) => (/^\d+$/.test(value) ? Number(value) : undefined));
    const times = (index: number): number => Math.min(1000, Math.max(1, numbers[index] ?? 1));
    const place = (index: number): number => Math.min(10_000, Math.max(1, numbers[index] ?? 1)) - 1;
    switch (what) {
      case 'A': this.y = Math.max(this.top, this.y - times(0)); break;
      case 'B': this.y = Math.min(this.bottom, this.y + times(0)); break;
      case 'C': this.x = Math.min(this.cols - 1, this.x + times(0)); break;
      case 'D': this.x = Math.max(0, this.x - times(0)); break;
      case 'E': this.y = Math.min(this.bottom, this.y + times(0)); this.x = 0; break;
      case 'F': this.y = Math.max(this.top, this.y - times(0)); this.x = 0; break;
      case 'G': case '`': this.x = Math.min(this.cols - 1, place(0)); break;
      case 'd': this.y = Math.min(this.rows - 1, place(0)); break;
      case 'H': case 'f':
        this.y = Math.min(this.rows - 1, place(0));
        this.x = Math.min(this.cols - 1, place(1));
        break;
      case 'J':
        if (numbers[0] === 2 || numbers[0] === 3) {
          this.erase(0, this.cells.length);
        } else if (numbers[0] === 1) {
          this.erase(0, this.y * this.cols + this.x + 1);
        } else {
          this.erase(this.y * this.cols + this.x, this.cells.length);
        }
        break;
      case 'K':
        if (numbers[0] === 2) {
          this.erase(this.y * this.cols, this.cols);
        } else if (numbers[0] === 1) {
          this.erase(this.y * this.cols, this.x + 1);
        } else {
          this.erase(this.y * this.cols + this.x, this.cols - this.x);
        }
        break;
      case 'X': this.erase(this.y * this.cols + this.x, times(0)); break;
      case '@': {
        // Blanks put in at the cursor, pushing the rest of the row to the right and off it.
        const row = this.row(this.y);
        row.splice(this.x, 0, ...this.blank(times(0)));
        this.setRow(this.y, row);
        break;
      }
      case 'P': {
        // Characters taken out at the cursor, the rest of the row closing in behind them.
        const row = this.row(this.y);
        row.splice(this.x, times(0));
        this.setRow(this.y, [...row, ...this.blank(this.cols)]);
        break;
      }
      case 'L': this.insertLines(times(0)); break;
      case 'M': this.deleteLines(times(0)); break;
      case 'S': this.scrollUp(times(0)); break;
      case 'T': this.scrollDown(times(0)); break;
      case 'm': this.colours(numbers); break;
      case 's': this.saved = { x: this.x, y: this.y, style: { ...this.style } }; break;
      case 'u': this.x = this.saved.x; this.y = this.saved.y; this.style = { ...this.saved.style }; break;
      case 'r':
        this.top = Math.max(0, place(0));
        this.bottom = Math.min(this.rows - 1, Math.max(1, numbers[1] ?? this.rows) - 1);
        if (this.top >= this.bottom) {
          this.top = 0;
          this.bottom = this.rows - 1;
        }
        this.x = 0;
        this.y = 0;
        break;
      case 'h': case 'l':
        if (privateMode) {
          const on = what === 'h';
          if (numbers[0] === 25) {
            this.cursorVisible = on;
          }
          if (on && [47, 1047, 1049].includes(numbers[0] ?? 0)) {
            // A program taking over the whole screen begins with it cleared.
            this.erase(0, this.cells.length);
            this.x = 0;
            this.y = 0;
          }
        }
        break;
      default:
        break; // a question put to the terminal, a mode for a mouse: nothing here depends on it
    }
  }

  private insertLines(by: number): void {
    for (let times = 0; times < by; times++) {
      this.cells.splice(this.bottom * this.cols, this.cols);
      this.cells.splice(this.y * this.cols, 0, ...this.blank(this.cols));
    }
  }

  private deleteLines(by: number): void {
    for (let times = 0; times < by; times++) {
      this.cells.splice(this.y * this.cols, this.cols);
      this.cells.splice(this.bottom * this.cols, 0, ...this.blank(this.cols));
    }
  }

  /** Sets how later characters are drawn, from the numbers of one instruction. */
  private colours(numbers: (number | undefined)[]): void {
    for (let at = 0; at < numbers.length; at++) {
      const code = numbers[at] ?? 0;
      const set = (value: number | undefined, foreground: boolean): void => {
        if (value !== undefined) {
          if (foreground) {
            this.style.fg = value;
          } else {
            this.style.bg = value;
          }
        }
      };
      if (code === 0) {
        this.style = { ...START };
      } else if (code === 1) {
        this.style.bold = true;
      } else if (code === 2 || code === 21 || code === 22) {
        this.style.bold = false;
      } else if (code === 4) {
        this.style.underline = true;
      } else if (code === 24) {
        this.style.underline = false;
      } else if (code === 7) {
        this.style.reverse = true;
      } else if (code === 27) {
        this.style.reverse = false;
      } else if (code === 39) {
        this.style.fg = -1;
      } else if (code === 49) {
        this.style.bg = -1;
      } else if (code >= 30 && code <= 37) {
        set(code - 30, true);
      } else if (code >= 40 && code <= 47) {
        set(code - 40, false);
      } else if (code >= 90 && code <= 97) {
        set(code - 90 + 8, true);
      } else if (code >= 100 && code <= 107) {
        set(code - 100 + 8, false);
      } else if (code === 38 || code === 48) {
        // The longer form of a color: so many of the 256, or so much red, green and blue.
        const foreground = code === 38;
        const form = numbers[at + 1];
        if (form === 5) {
          set(numbers[at + 2], foreground);
          at += 2;
        } else if (form === 2) {
          set(nearest(numbers[at + 2] ?? 0, numbers[at + 3] ?? 0, numbers[at + 4] ?? 0), foreground);
          at += 4;
        } else {
          at += 1;
        }
      }
      // Faint, italic, blinking and the rest change nothing on this screen.
    }
  }
}

/** The nearest of the 256 colors to so much red, green and blue. */
function nearest(red: number, green: number, blue: number): number {
  const level = (value: number): number => CUBE.reduce((best, candidate, index) =>
    Math.abs(CUBE[best] - value) <= Math.abs(candidate - value) ? best : index, 0);
  return 16 + level(red) * 36 + level(green) * 6 + level(blue);
}

function sameStyle(a: Style, b: Style): boolean {
  return a.fg === b.fg && a.bg === b.bg && a.bold === b.bold && a.underline === b.underline && a.reverse === b.reverse;
}

function span(text: string, style: Style): string {
  const ink = style.fg < 0 ? FOREGROUND : colorOf(style.fg);
  const paper = style.bg < 0 ? BACKGROUND : colorOf(style.bg);
  const looks: string[] = [];
  if (style.reverse) {
    looks.push(`color:${style.bg < 0 ? BACKGROUND : paper}`, `background:${style.fg < 0 ? FOREGROUND : ink}`);
  } else {
    if (style.fg >= 0) {
      looks.push(`color:${ink}`);
    }
    if (style.bg >= 0) {
      looks.push(`background:${paper}`);
    }
  }
  if (style.bold) {
    looks.push('font-weight:700');
  }
  if (style.underline) {
    looks.push('text-decoration:underline');
  }
  return looks.length ? `<span style="${looks.join(';')}">${escape(text)}</span>` : escape(text);
}

function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The control sequences taken out of what a program printed, leaving only the characters it wrote. */
export function stripAnsi(printed: string): string {
  return printed
    // An instruction to the terminal: escape, its parameters, and the character that says what to do.
    .replace(/\u001b\[[\u0030-\u003f]*[\u0020-\u002f]*[\u0040-\u007e]/g, '')
    // A message to the terminal itself, ending with a bell or with a string end.
    .replace(/\u001b[\]PX^_][\s\S]*?(?:\u0007|\u001b\\|$)/g, '')
    // Any other two- or three-character sequence that starts with an escape.
    .replace(/\u001b[\u0020-\u002f]*[\u0030-\u007e]/g, '')
    .replace(/\u001b/g, '')
    // A carriage return before a new line is only the Windows way of ending a line.
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
}

/**
 * A whole page holding one screen, to be photographed: the terminal's own colors, a
 * monospace font large enough to read, and nothing else on it.
 */
export function screenPage(screen: Screen): string {
  const size = Math.max(8, Math.min(30, Math.floor(930 / Math.max(20, screen.usedColumns()) / 0.55)));
  return [
    '<!DOCTYPE html><html><head><meta charset="utf-8"><style>',
    `html,body{margin:0;background:${BACKGROUND};}`,
    '.screen{box-sizing:border-box;padding:16px 20px;',
    `background:${BACKGROUND};color:${FOREGROUND};white-space:pre;`,
    `font:${size}px/${Math.round(size * 1.3)}px Consolas,"Courier New",monospace;}`,
    '</style></head><body>',
    screen.html(),
    '</body></html>',
  ].join('');
}
