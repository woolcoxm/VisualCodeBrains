import type { Lesson } from '../contract/types';

/**
 * The lesson that needs no model, written by hand. It exists so that the pins and the
 * Show me window can be seen at once. It is written to the same standard as a model's
 * replies are asked to be: each hint names the change, then says in plain words what is
 * the matter and what to do.
 */

/** The file the lesson teaches on, relative to the workspace. */
export const SAMPLE_FILE = 'sample/todo.js';

export const sampleLesson: Lesson = {
  title: 'To-do list: read it, break it, secure it',
  hints: [
    {
      id: 'where-todos-come-from',
      kind: 'explain',
      title: 'Where your to-dos come from',
      body:
        '`loadTodos()` and `saveTodos(todos)` are **calls**. Each one jumps to a `function` of the same name further down the file, runs what is inside it, and comes back.\n\n' +
        'There is nothing to change here. Choose **Show me** to see each call beside the function it reaches.',
      spots: [
        { file: SAMPLE_FILE, text: 'let todos = loadTodos();', token: 'loadTodos', tag: 'the call', say: 'the program starts with whatever this call hands back' },
        { file: SAMPLE_FILE, text: 'function loadTodos() {', token: 'loadTodos', tag: 'the function it jumps to', say: 'reads the save file, and hands back an empty list when there is none yet' },
        { file: SAMPLE_FILE, text: 'saveTodos(todos);', token: 'saveTodos', tag: 'another call', say: 'saves the list as it stands when the program ends' },
        { file: SAMPLE_FILE, text: 'function saveTodos(todos) {', token: 'saveTodos', tag: 'its function', say: 'turns the list into text and writes it to the file' },
      ],
      arrows: [
        { from: 0, to: 1, label: 'this call runs this function' },
        { from: 2, to: 3, label: 'the same idea, one function further down' },
      ],
    },
    {
      id: 'loop-stops-early',
      kind: 'bug',
      title: 'Delete the - 1',
      body:
        'Only 2 of your 3 to-dos print: this loop stops one to-do too early.\n\n' +
        'On this line, delete ` - 1`, so that it reads `for (let i = 0; i < todos.length; i++) {`. A list of 3 items has the indexes 0, 1 and 2, so `i` has to get as far as 2.\n\n' +
        'Then run `node sample/todo.js` again. All 3 to-dos should print.',
      spots: [
        { file: SAMPLE_FILE, text: 'for (let i = 0; i < todos.length - 1; i++) {', token: 'todos.length - 1' },
        { file: SAMPLE_FILE, text: 'todos.push({ title: title, done: false });', token: 'push', tag: 'where the list grows', say: 'each new to-do is added at the end here, so the length is always one more than the last index' },
      ],
      arrows: [
        { from: 0, to: 1, label: 'the list grows here, but the loop never looks at its last item' },
      ],
    },
    {
      id: 'shorter-not-done',
      kind: 'better-way',
      title: 'Drop === false',
      body:
        'This works: you compare with `false` to ask "is this to-do not done yet?".\n\n' +
        'The `!` in front of a condition means "not", so `!todo.done` says the same thing in fewer words. Change `todo.done === false` to `!todo.done`, then run the program again and check that the marks come out the same.',
      spots: [
        { file: SAMPLE_FILE, text: 'const mark = todo.done === false ? " " : "x";', token: 'todo.done === false' },
      ],
    },
    {
      id: 'unescaped-html',
      kind: 'security',
      title: 'Escape < and > before they go into the page',
      body:
        'Whatever someone types after `add` is written into `todos.html` between `<li>` tags, as if it were markup. A title such as `<script>alert(1)</script>` would run when that file is opened in a browser.\n\n' +
        'Before a title goes into the page, replace each `<` in it with `&lt;` and each `>` with `&gt;`. Make a small function `escapeHtml(text)` that does that, and use it here, where the rows are built.',
      spots: [
        { file: SAMPLE_FILE, text: 'const rows = todos.map((todo) => "<li>" + todo.title + "</li>");', token: 'todo.title', tag: 'typed by the user, written as markup' },
        { file: SAMPLE_FILE, text: 'todos = addTodo(todos, args.slice(1).join(" "));', token: 'args.slice(1).join(" ")', tag: 'where the user types', say: 'whatever was typed after add is stored exactly as typed' },
      ],
      arrows: [
        { from: 1, to: 0, label: 'what the user typed ends up here, unescaped' },
      ],
    },
    {
      id: 'clean-seam',
      kind: 'design',
      title: 'Two functions exist only for the save file',
      body:
        '`loadTodos` and `saveTodos` are the only places that know about `todos.json`. That is a clean seam: nothing else would need to change if they moved.\n\n' +
        'You do not need a new file yet. When a second screen also needs saving, move these two into `storage.js` and import it from here. For now there is nothing to change.',
      spots: [
        { file: SAMPLE_FILE, text: 'const text = JSON.stringify(todos, null, 2);' },
      ],
    },
  ],
};
