// A tiny to-do list that runs in the terminal. Try:
//   node sample/todo.js add "buy milk"
//   node sample/todo.js add "walk the dog"
//   node sample/todo.js

const fs = require("fs");

const FILE = "todos.json";

function loadTodos() {
  if (!fs.existsSync(FILE)) {
    return [];
  }
  const raw = fs.readFileSync(FILE, "utf8");
  return JSON.parse(raw);
}

function saveTodos(todos) {
  const text = JSON.stringify(todos, null, 2);
  fs.writeFileSync(FILE, text);
}

function addTodo(todos, title) {
  title = title.trim();
  if (title.length === 0) {
    return todos;
  }
  todos.push({ title: title, done: false });
  return todos;
}

function exportHtml(todos) {
  const rows = todos.map((todo) => "<li>" + todo.title + "</li>");
  fs.writeFileSync("todos.html", "<ul>" + rows.join("") + "</ul>");
}

function printTodos(todos) {
  for (let i = 0; i < todos.length - 1; i++) {
    const todo = todos[i];
    const mark = todo.done === false ? " " : "x";
    console.log("[" + mark + "] " + todo.title);
  }
}

const args = process.argv.slice(2);
let todos = loadTodos();

if (args[0] === "add") {
  todos = addTodo(todos, args.slice(1).join(" "));
  saveTodos(todos);
} else if (args[0] === "export") {
  exportHtml(todos);
}

printTodos(todos);
