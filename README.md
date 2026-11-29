<p align="center">
  <img src="docs/banner.png" alt="Brain: a coding instructor for VS Code. It tells you the next step, explains why, and pins hints to your code. It never writes the code for you.">
</p>

<h1 align="center">Brain</h1>

<p align="center">
  A coding instructor for VS Code. It guides you one small step at a time, explains as it
  goes, and never writes the code for you.
</p>

<p align="center">
  <a href="https://github.com/woolcoxm/VisualCodeBrains/actions/workflows/ci.yml"><img src="https://github.com/woolcoxm/VisualCodeBrains/actions/workflows/ci.yml/badge.svg" alt="Build and test"></a>
  <a href="https://github.com/woolcoxm/VisualCodeBrains/releases"><img src="https://img.shields.io/github/v/release/woolcoxm/VisualCodeBrains?color=4fa6ff" alt="Release"></a>
  <img src="https://img.shields.io/badge/license-MIT-9fdcab" alt="License: MIT">
  <img src="https://img.shields.io/badge/VS%20Code-1.146%2B-c586c0" alt="VS Code 1.146 or newer">
</p>

You tell Brain what you want to build. From then on it teaches: one small step, the reason
for it, what everything new is called and what it does, and a check that tells you the step
worked. It reads your code, and it looks at your page. You type every line yourself. Brain
has no way to change a file.

It is written for someone new to programming, and it works with any model service that
speaks the OpenAI request format, including one on your own network.

<p align="center">
  <img src="docs/05-game-running.png" alt="VS Code with the Brain panel on the left, the code of a snake game in the middle with a hint pinned to a line, and the game being played in the built-in browser on the right">
</p>

## A lesson, start to finish

The pictures below are from one real lesson, given by a real model to someone who had never
written code. The words are exactly what the instructor wrote. Click a picture to see it full size.

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/01-first-step.png" alt="The Brain panel with the learner's goal and the instructor's first step: a file to create, the shape of the code, and what each part means" width="100%"></td>
    <td width="50%" valign="top"><img src="docs/02-next-step.png" alt="The learner's code with the instructor's next step in the Brain panel" width="100%"></td>
  </tr>
  <tr>
    <td valign="top"><b>The first step.</b> You say what you want to build. The instructor names the file to create, shows the shape of the code, explains what each part means, and says what you should see when it is right.</td>
    <td valign="top"><b>One step at a time.</b> After each change, the instructor goes through what your new lines do, points out what could be better, and gives the next step: where it goes and what it looks like.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/03-bug-report.png" alt="The learner's report of a red background, the instructor's questions, and a hint pinned beside the line to change" width="100%"></td>
    <td valign="top"><img src="docs/04-focus-window.png" alt="The focus window showing the two lines a hint is about, with the game running beside it" width="100%"></td>
  </tr>
  <tr>
    <td valign="top"><b>A bug you report.</b> The game's background had turned red. The instructor asks what color was last set before the canvas is painted, then pins the line to add beside the line it goes above.</td>
    <td valign="top"><b>The focus window.</b> Choose <b>Show me</b> on a hint to see only the places it connects, side by side. Here, the line that sets the color and the line that fills the canvas.</td>
  </tr>
</table>

Nobody sat at the keyboard for these pictures. The learner was played by a model that was
told to do exactly what the instructor said and nothing more, so that a whole lesson could
run unattended and be photographed. Nothing about what the learner wrote was decided in
advance, and the instructor's words were not edited. Two things are worth knowing:

- A model playing the learner cannot see the page, so the report of the red background was
  written by a person, in the words a learner would use. Everything the instructor said
  about it is the model's own.
- The instructor did not find that bug by itself, though it had looked at the line that
  caused it. It found it once the learner said what the page looked like.

**It can see now.** Since the version after that lesson, Brain takes a picture of the page
and shows it to the instructor with each look. Given the same finished game, with no help
at all, this is what it says:

> What stands out is the picture: the canvas appears solid red with only a small green
> rectangle, but the visible code does not set a red background. Line 11 fills the canvas
> once without setting a fill color, and line 43 redraws the background before drawing the
> snake. Ask yourself: what color is line 11 actually filling, and where is the red in the
> picture coming from?

The full transcript is in [docs/lesson-snake.md](docs/lesson-snake.md), and the game as the
learner left it is [docs/snake-game.html](docs/snake-game.html): download it and open it in
a browser to play.

## How it teaches

- **One step at a time.** Each step adds one new idea and a few lines. It says which file,
  and after which line.
- **It can see your page.** With each look at your work, the instructor is shown a picture
  of your page as a browser shows it. So it notices what the code does not say: a color,
  where something sits, whether something shows at all.
- **Nothing is left unexplained.** The instructor assumes it is talking to someone new. It
  explains every term the first time it comes up, says what a thing is for before you use
  it, and goes through each line you added before moving on.
- **Layout is taught, not assumed.** The first time something goes on its own line, or
  inside something else, the step says so.
- **Every step ends with a check.** What you should see when the step is right.
- **It does not give answers away.** When your code has a bug, it points at the line and
  asks a question that leads there. The mistake is named only after you have had a try.
- **It asks before it suggests.** If your way works but a better one exists, it says so
  first and then asks whether you want to hear it. For a security problem, it says what an
  attacker could do and asks how to stop them.
- **It will not write the program.** Not in your files, and not in the chat, however nicely
  you ask. It names things, such as files, functions and commands, and shows the shape of
  syntax that is new. The work is yours.

## Hints stay on their lines

A hint is pinned by the text of its line, not by its number, so it stays with its line when
you add or remove lines above it. The line is tinted, a short label sits beside it, and the
note is on the line itself.

Hints come in six kinds, each with its own color: something to do, an explanation, a bug, a
better way, a security problem, and a design question. A hint about a file that does not
exist yet waits in the panel as a to-do until you create the file.

## It looks by itself

After you stop typing, or when a command finishes in the terminal, the instructor looks at
your work and answers. It is shown exactly which lines you changed since its last look, so
it talks about what you really did. The pause button at the top of the panel switches this
off.

## It runs your program

Code says what a program should do. Only running it says whether it does. When the
instructor has said how to build and run your work, **Check my work** does that first, in a
terminal called **Brain: run** that you can watch:

- **A program that prints or draws in the terminal** is run there. Brain reads everything
  from the first character, rebuilds the screen as the program left it (a game that moves
  the cursor comes out as the board you see, colors included), and stops the program after
  a few seconds.
- **A program that opens a window** is started, its window is photographed a few seconds
  later, and it is closed again. Only that window is photographed.
- The instructor is shown what was printed, how each command ended, and the screen or the
  window. If something failed, it starts from the first error.

Nothing of yours is changed. Every command comes from the instructor, is shown in the
conversation, and is refused if it looks as if it could delete files or change how the
computer works. To switch running off, set `brain.runOnCheck` to `false`.

Every language works the same way, because the commands are the instructor's. It knows what
is on your computer: Brain finds the compilers and runtimes that are installed (Microsoft's
compiler, g++, Python, Node, Cargo, Go, Java, .NET) and the terminal you use, and tells the
instructor, so that its commands work on your machine.

Photographing a window works on Windows only, for now. On macOS and Linux the output is
read, but the window is not photographed.

## It sees what you see

Code says what a program should do. Only the running program says whether it worked: a
background that came out red, a button off the edge, a picture that never loaded, a board
drawn wrong. So the instructor is shown the page, or the program.

- **Your page, photographed by Brain.** When your project has a web page, Brain opens it in
  a browser on your computer each time it looks at your work and the page has changed, and
  takes a picture. The browser runs with no window, in a profile of its own that is thrown
  away, so nothing is disturbed and nothing of your own browser is read. The picture is of
  the page as it looks the moment it opens.
- **Your program, when Brain runs it.** Its screen, or its window, as described above.
- **Anything else, shown by you.** Paste a screenshot into the chat, drop an image on it, or
  choose the paperclip. It goes to the instructor with your words: an error dialog, a
  window Brain cannot open, or something you want yours to look like.

Nothing else on your screen is ever captured: not the window of any other program, and not
the rest of your own browser.

- **If your page runs on a server**, as most frameworks make it do, tell Brain the address in
  the setting `brain.pageAddress` and it photographs that instead.
- **The model has to take pictures.** Most newer ones do. If yours cannot, Brain says so
  once and goes by the code and the output alone; describe what you see instead.

Pages need a browser on the computer: Edge, which comes with Windows, or Chrome. Brain finds
one by itself. To point it at another, set `brain.browserPath`.

## You can watch it think

A model that thinks before it answers gives better answers, and can take half a minute
doing it. Brain shows that thinking live in the panel as it happens, and folds it into one
line, saying how long it took, when the answer begins. If you would rather have a quick
answer, switch `brain.thinking` off: on one home server a reply then took about 10 seconds
instead of 40, but the instructor, shown a page with a red background, blamed a bug that
did not exist instead of finding the real one.

## Install

### From a release

1. Download `brain-<version>.vsix` from the [Releases](https://github.com/woolcoxm/VisualCodeBrains/releases) page.
2. In VS Code, open the Extensions view, choose **Views and More Actions...** (**&middot;&middot;&middot;**),
   then **Install from VSIX...**, and pick the file. Or, from a terminal:
   ```
   code --install-extension brain-0.4.0.vsix
   ```
3. Reload the window when asked.

### From the source

Needs [Node.js](https://nodejs.org) 22 or newer.

```
git clone https://github.com/woolcoxm/VisualCodeBrains.git
cd VisualCodeBrains
npm install
npm run deploy
```

`npm run deploy` packages the extension and installs the package, replacing any earlier
copy. Restart VS Code afterwards.

## Set up the model

Brain brings no model of its own. Point it at a service you have a key for, or at one that
runs on your own computer or network.

1. Click **Brain** in the activity bar on the left. If VS Code asks whether you trust the
   folder, say that you do; otherwise it keeps Brain switched off.
2. Choose **Choose the model** (the gear at the top of the panel).
3. Pick the service. The menu knows the addresses of Z.ai, DeepSeek, OpenAI, OpenRouter and
   Ollama; for anything else, choose **Another service that speaks the same format** and
   give its address.
4. Enter the service's key, if it asks for one. The key is kept in VS Code's secret storage,
   never in a file.
5. Pick the model from the list, which is fetched from the service.

The address and the model end up in the settings `brain.apiUrl` and `brain.model`.

## Use it

- Type what you want to build and press **Enter**.
- If you already have code, you can instead choose **Check my work** right away: the
  instructor looks at it, says what it notices, and asks what you are building.
- Work through the steps. **Check my work** asks for a look, **Next step** moves on,
  **Bigger hint** asks for more, and **Stop** drops a reply that is taking too long.
- Hover a marked line and choose **Show me** to see the places a hint connects, with arrows
  between them. **Show me** on a hint's card does the same.
- Paste a screenshot into the chat, drop an image on it, or choose the paperclip, to show
  the instructor anything Brain cannot open by itself.
- The conversation is kept with the project folder and comes back when you reopen it.
  **End the lesson**, one of the buttons at the top of the panel, clears it and the hints.

One tip. Brain's hints are comments to VS Code, so VS Code opens its own Comments panel
whenever a file with hints is opened. If that gets in the way, set `comments.openView` to
`never`.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `brain.apiUrl` | | The address of the model service, including its version path. Set it with **Choose the model**. |
| `brain.model` | | The name of the model to ask, as the service writes it. |
| `brain.autoReview` | `true` | Have the instructor look at your work by itself after you stop typing, or run a command. |
| `brain.thinking` | `true` | Let the model think before answering. Replies take longer but can be much better: without it, one model blamed a bug that did not exist. The thinking is shown live while it goes on. Switch it off for a quicker, shallower reply. |
| `brain.vision` | `true` | Show the instructor a picture of your page with each look at your work, so that it can see what you see. A picture you paste in is sent whatever this is set to. |
| `brain.pageAddress` | | Where your page is shown when it runs on a server of its own, such as `http://localhost:3000`. Leave it empty for Brain to open the HTML file in your project itself. |
| `brain.browserPath` | | The program that opens your page for its picture. Leave it empty for Brain to find Edge or Chrome by itself. |
| `brain.runOnCheck` | `true` | When you choose **Check my work** and the instructor has said how to build and run your program, have Brain build and run it first, and show the instructor what it printed and drew. It changes nothing of yours. |

## Your code, your pictures and your key

The instructor can only teach from what it can see, so it is sent the text files of the
project, with line numbers, what the terminal printed, what your program printed and drew
when Brain ran it, a picture of your page when there is one, a picture of your program's
window when it opens one, and any picture you send. It is also told which compilers and
runtimes are installed on your computer, and which terminal you use. It is never sent:

- files that often hold secrets: `.env`, keys, credentials, `.npmrc`, `.git-credentials`;
- installed packages (`node_modules`), lock files, minified files and source maps;
- anything that is not a text file, such as pictures, programs and libraries as built, and
  whatever a build leaves in `build`, `dist`, `target`, `obj` and the like.

Your key goes from VS Code's secret storage to the service you named, and nowhere else.
Brain does not work in a folder you have not trusted, and nothing outside your project's
own page, and your own program's window, is ever captured.

## Try it without a model

Run **Brain: Show the sample lesson (no model needed)** from the Command Palette. It pins
five hand-written hints on `sample/todo.js`, and is a quick way to see the pins and the
focus window.

## Development

```
src/contract/    The format hints are written in, and the matching that keeps a hint on its line.
src/instructor/  The instructor: its rules, how it reads your work, how it photographs the page and runs your program, what it is told about your computer, the turn loop, the model connection.
src/display/     Everything that draws: the chat panel, the pins in the editor, the focus window.
sample/          The small program the sample lesson teaches on.
demo/            A whole lesson with nobody at the keyboard, for taking pictures.
smoke/           A check of the extension inside a real VS Code window.
support/         A stand-in model service, so that everything around the model can be tested without a key.
tools/           Commands behind the npm scripts.
docs/            Pictures and the transcript of the lesson shown above.
```

Checks:

- `npm test`: the unit tests.
- `npm run smoke`: runs the extension in a real VS Code window against the stand-in model,
  and reports what worked. It builds a C++ program with Microsoft's compiler when there is
  one, runs a Python program that draws on the terminal, and photographs a test window.
  Takes a few minutes; leave the window alone.
- `npm run try -- <address> <model> "<what you want to build>" [folder]`: asks a real model
  for a first step, and prints what came back. With `BRAIN_TRY_CHECK=1` it asks for a check
  of the folder's work instead. When the folder has a web page, a picture of it goes too,
  and the instructor is always told what is installed on the computer.
- `npm run preview`: writes the focus window and the chat panel as plain pages to
  `build/preview/`.
- `BRAIN_API_KEY=<key> npm run demo -- <address> <model>`: runs a whole lesson against a real
  model with nobody at the keyboard, and pauses after each step. With
  `powershell -ExecutionPolicy Bypass -File demo/pictures.ps1` in a second terminal, a
  picture is taken at each pause, into `build/demo/`. Writing a file `build/demo/stop` ends
  the lesson. This is how the pictures above were made.

To work on the extension, run `npm install` once and press `F5`: a second VS Code window
opens with Brain in it.

A release is made by pushing a tag such as `v0.4.1`. The tests run, the package is built,
and a GitHub release is published with the `.vsix` attached. What changed goes in
[CHANGELOG.md](CHANGELOG.md) first.

## Status

This is an early version.

- It has been tried on Windows with VS Code 1.148, against Qwen served from a home server,
  and against the stand-in model. The other services speak the same format, but have not
  been tried.
- How well it teaches depends on the model. The rules ask for small, explained steps, but a
  model can be briefer than a beginner needs.
- A good reply takes time. A model that thinks first, which is what gives the careful
  answers, can take 40 seconds a reply on a home server, and more on a big project. The
  thinking is shown live, so the wait is not a silent one.
- Taking pictures has been tried with Edge on Windows and one model that can see. Chrome,
  macOS and Linux should work the same way, since the same browser switches are used
  everywhere, but they have not been tried.
- Running programs has been tried with Microsoft's compiler and Python on Windows. Other
  languages work the same way, since the commands are the instructor's, but each has to be
  tried to be sure. A window is photographed on Windows only.
- The instructor is told which compilers are on the computer by looking in the usual places
  and on the PATH. One installed somewhere unusual has to be pointed out in the lesson.
- It is not on the Marketplace yet. Install it from the release file.

Problems and ideas are welcome in [Issues](https://github.com/woolcoxm/VisualCodeBrains/issues).

## License

[MIT](LICENSE)
