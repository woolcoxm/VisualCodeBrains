export type Lang = 'clike' | 'python' | 'html' | 'plain';

export interface Token {
  text: string;
  /**
   * One of `kw` (keyword), `str` (string), `num`, `cmt` (comment), `fn`, `type`, `prop`,
   * `var`, `tag` (an HTML tag name), `attr` (an HTML attribute), or null for whitespace
   * and punctuation.
   */
  cls: string | null;
}

/** What a single line cannot work out on its own, carried down from the line above. */
export interface HighlightState {
  blockComment: boolean;
  /** Inside a `<script>` or `<style>` element of an HTML file. */
  embedded: 'none' | 'script' | 'style';
  htmlComment: boolean;
}

export function freshState(): HighlightState {
  return { blockComment: false, embedded: 'none', htmlComment: false };
}

export function langFor(file: string): Lang {
  if (/\.(?:py|pyi)$/.test(file)) {
    return 'python';
  }
  if (/\.(?:html?|xhtml|vue|svelte)$/.test(file)) {
    return 'html';
  }
  if (/\.(?:[cm]?[jt]sx?|json|java|kt|kts|cs|c|cpp|h|hpp|go|rs|php|swift|scala|dart|css|scss|less)$/.test(file)) {
    return 'clike';
  }
  return 'plain';
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ENTITIES[ch]);
}

const CLIKE_KEYWORDS = new Set(('const let var function return if else for while do of in new class extends this true false null undefined ' +
  'typeof instanceof break continue switch case default try catch finally throw async await yield import export from as static void delete').split(' '));
const PYTHON_KEYWORDS = new Set(('def return if elif else for while in not and or is None True False import from as with class ' +
  'try except finally raise lambda pass break continue global nonlocal yield async await del assert').split(' '));

const IDENTIFIER = /[A-Za-z_$][\w$]*/y;
const NUMBER = /\d+(?:\.\d+)?/y;
const SPACE_OR_PUNCTUATION = /\s+|[^\sA-Za-z_$\d]+/y;
const TAG_NAME_CHARACTER = /[a-zA-Z0-9-]/;
const WORD = /[a-zA-Z0-9_:-]/;

/** Matches `pattern` (sticky) at exactly `start`. Returns an empty string when it does not match there. */
function runAt(text: string, start: number, pattern: RegExp): string {
  pattern.lastIndex = start;
  return pattern.exec(text)?.[0] ?? '';
}

/** Index just past the closing quote of the string that starts at `start`. An unterminated string ends with the text. */
function stringEnd(text: string, start: number): number {
  const quote = text[start];
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === '\\') {
      i++; // an escaped character can never close the string
    } else if (text[i] === quote) {
      return i + 1;
    }
  }
  return text.length;
}

function takeWord(text: string, start: number): [string, number] {
  let end = start;
  while (end < text.length && WORD.test(text[end])) {
    end += 1;
  }
  return [text.slice(start, end), end];
}

/**
 * Splits one line into colourable pieces. The pieces always join back up to exactly
 * the text they came from. This is a small guesser, not a parser: it is meant to make a
 * popup readable, and to be wrong in harmless ways.
 */
export function tokenize(line: string, lang: Lang, state: HighlightState): Token[] {
  const tokens: Token[] = [];
  if (lang === 'plain') {
    if (line) tokens.push({ text: line, cls: null });
    return tokens;
  }
  if (lang === 'html') {
    tokenizeHtml(line, state, tokens);
    return tokens;
  }
  tokenizeCode(line, lang === 'clike', state, tokens);
  return tokens;
}

/** Code with C-like or Python syntax. Only the block comment survives to the next line. */
function tokenizeCode(text: string, clike: boolean, state: HighlightState, tokens: Token[]): void {
  const keywords = clike ? CLIKE_KEYWORDS : PYTHON_KEYWORDS;
  const add = (piece: string, cls: string | null): void => {
    if (piece) tokens.push({ text: piece, cls });
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];

    if (clike && state.blockComment) {
      const end = text.indexOf('*/', i);
      if (end < 0) {
        add(text.slice(i), 'cmt');
        return;
      }
      add(text.slice(i, end + 2), 'cmt');
      state.blockComment = false;
      i = end + 2;
      continue;
    }
    const lineComment = clike ? ch === '/' && next === '/' : ch === '#';
    if (lineComment) {
      add(text.slice(i), 'cmt');
      return;
    }
    if (clike && ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) {
        add(text.slice(i), 'cmt');
        state.blockComment = true;
        return;
      }
      add(text.slice(i, end + 2), 'cmt');
      i = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'" || (clike && ch === '`')) {
      const end = stringEnd(text, i);
      add(text.slice(i, end), 'str');
      i = end;
      continue;
    }
    if (ch >= '0' && ch <= '9') {
      const number = runAt(text, i, NUMBER);
      add(number, 'num');
      i += number.length;
      continue;
    }
    const word = runAt(text, i, IDENTIFIER);
    if (word) {
      const cls = keywords.has(word) ? 'kw'
        : text[i + word.length] === '(' ? 'fn'
        : text.slice(0, i).trimEnd().endsWith('.') ? 'prop'
        : /^[A-Z]/.test(word) ? 'type'
        : 'var';
      add(word, cls);
      i += word.length;
      continue;
    }
    const other = runAt(text, i, SPACE_OR_PUNCTUATION);
    add(other, null);
    i += other.length;
  }
}

/**
 * HTML: tags, attributes and their values, comments, and whatever is inside `<script>`
 * as code. Text, and anything inside `<style>`, is left uncoloured.
 */
function tokenizeHtml(line: string, state: HighlightState, tokens: Token[]): void {
  const add = (piece: string, cls: string | null): void => {
    if (piece) tokens.push({ text: piece, cls });
  };

  let i = 0;
  while (i < line.length) {
    if (state.htmlComment) {
      const end = line.indexOf('-->', i);
      if (end < 0) {
        add(line.slice(i), 'cmt');
        return;
      }
      add(line.slice(i, end + 3), 'cmt');
      state.htmlComment = false;
      i = end + 3;
      continue;
    }
    if (state.embedded !== 'none') {
      const closing = state.embedded === 'script' ? '</script' : '</style';
      const close = line.toLowerCase().indexOf(closing, i);
      const end = close < 0 ? line.length : close;
      if (state.embedded === 'script') {
        tokenizeCode(line.slice(i, end), true, state, tokens);
      } else {
        add(line.slice(i, end), null);
      }
      if (close < 0) {
        return;
      }
      state.embedded = 'none';
      i = close;
      continue;
    }
    if (line.startsWith('<!--', i)) {
      const end = line.indexOf('-->', i + 4);
      if (end < 0) {
        add(line.slice(i), 'cmt');
        state.htmlComment = true;
        return;
      }
      add(line.slice(i, end + 3), 'cmt');
      i = end + 3;
      continue;
    }
    const after = line[i + 1];
    if (line[i] === '<' && after && /[a-zA-Z/!]/.test(after)) {
      // A tag: "<", an optional "/", its name, its attributes, and then ">" or "/>".
      let j = i + 1;
      add('<', null);
      const closing = line[j] === '/';
      if (closing) {
        add('/', null);
        j += 1;
      }
      if (line[j] === '!') {
        j += 1;
      }
      let name = '';
      while (j < line.length && TAG_NAME_CHARACTER.test(line[j])) {
        name += line[j];
        j += 1;
      }
      add(name, 'tag');
      while (j < line.length && line[j] !== '>') {
        const ch = line[j];
        if (ch === '"' || ch === "'") {
          const end = stringEnd(line, j);
          add(line.slice(j, end), 'str');
          j = end;
        } else if (WORD.test(ch)) {
          const [word, end] = takeWord(line, j);
          add(word, 'attr');
          j = end;
        } else {
          add(ch, null);
          j += 1;
        }
      }
      const closed = line[j] === '>';
      if (closed) {
        add('>', null);
        j += 1;
      }
      const startsElement = !closing && closed && line[j - 2] !== '/';
      if (startsElement && (name.toLowerCase() === 'script' || name.toLowerCase() === 'style')) {
        state.embedded = name.toLowerCase() === 'script' ? 'script' : 'style';
      }
      i = j;
      continue;
    }
    // Text, up to the next thing that looks like a tag.
    const next = line.indexOf('<', i + 1);
    const end = next < 0 ? line.length : next;
    add(line.slice(i, end), null);
    i = end;
  }
}
