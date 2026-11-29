import type { Lesson } from '../contract/types';

/**
 * The first lesson, written by hand. It exists so the display can be built and felt
 * before any model is connected. It uses the same format a model will produce later.
 */

/** The file the lesson teaches on, relative to the workspace. */
export const SAMPLE_FILE = 'sample/todo.js';

export const sampleLesson: Lesson = {
  title: 'To-do list: read it, break it, secure it',
  hints: [
    {
      id: 'where-todos-come-from',
      kind: 'explain',
      title: 'Where do your to-dos come from?',
      body:
        '`loadTodos()` and `saveTodos(todos)` are **calls**. Each one jumps to a `function` with the same name somewhere else in the file, and comes back once that function is done.\n\n' +
        'Follow the arrows. `loadTodos` hands back an empty list when `todos.json` does not exist yet. Why is an empty list a safer thing to return here than nothing at all?',
      spots: [
        { file: SAMPLE_FILE, text: 'let todos = loadTodos();', token: 'loadTodos', tag: 'the call' },
        { file: SAMPLE_FILE, text: 'function loadTodos() {', token: 'loadTodos', tag: 'the function it jumps to' },
        { file: SAMPLE_FILE, text: 'saveTodos(todos);', token: 'saveTodos', tag: 'another call' },
        { file: SAMPLE_FILE, text: 'function saveTodos(todos) {', token: 'saveTodos', tag: 'its function' },
      ],
      arrows: [
        { from: 0, to: 1, label: 'this call jumps to this function' },
        { from: 2, to: 3, label: 'same idea, one function further down' },
      ],
    },
    {
      id: 'loop-stops-early',
      kind: 'bug',
      title: 'The loop stops one item early',
      body:
        'Run `node sample/todo.js add "one"` twice, then `node sample/todo.js`. Count the lines it prints, then open `todos.json` and count the to-dos.\n\n' +
        'A list of 3 items has indexes 0, 1 and 2. Where does `todos.length - 1` make this loop stop, and which item does it never look at?',
      spots: [
        { file: SAMPLE_FILE, text: 'for (let i = 0; i < todos.length - 1; i++) {', token: 'todos.length - 1', tag: 'where the loop stops' },
        { file: SAMPLE_FILE, text: 'todos.push({ title: title, done: false });', token: 'push', tag: 'where the list grows' },
      ],
      arrows: [
        { from: 0, to: 1, label: 'the list grows here, but the loop never looks at its last item' },
      ],
    },
    {
      id: 'shorter-not-done',
      kind: 'better-way',
      title: 'Correct, but there is a shorter way',
      body:
        'This works. You are comparing to `false` to ask "is this to-do not done yet?".\n\n' +
        'Is there an operator that means "not"? Try it, and check the output is the same.',
      spots: [
        { file: SAMPLE_FILE, text: 'const mark = todo.done === false ? " " : "x";', token: 'todo.done === false' },
      ],
    },
    {
      id: 'unescaped-html',
      kind: 'security',
      title: 'User input goes into HTML unescaped',
      body:
        'Whatever someone types after `add` is stored exactly as typed. Later, `export` writes it into `todos.html` between `<li>` tags, as if it were markup.\n\n' +
        'What happens if a title contains `<script>alert(1)</script>` and that file is opened in a browser? Which characters would you replace before putting text inside HTML?',
      spots: [
        { file: SAMPLE_FILE, text: 'const rows = todos.map((todo) => "<li>" + todo.title + "</li>");', token: 'todo.title', tag: 'typed by the user, written as markup' },
        { file: SAMPLE_FILE, text: 'todos = addTodo(todos, args.slice(1).join(" "));', token: 'args.slice(1).join(" ")', tag: 'where the user types' },
      ],
      arrows: [
        { from: 1, to: 0, label: 'what the user typed ends up here, unescaped' },
      ],
    },
    {
      id: 'clean-seam',
      kind: 'design',
      title: 'Two functions exist only to serve the save file',
      body:
        '`loadTodos` and `saveTodos` are the only places that know about `todos.json`. That is a clean seam: nothing else would need to change if they moved.\n\n' +
        'You do not need a new file yet. When a second screen also needs saving, move these two into `storage.js` and import it. For now: which other functions would stay behind in this file?',
      spots: [
        { file: SAMPLE_FILE, text: 'const text = JSON.stringify(todos, null, 2);' },
      ],
    },
  ],
};
