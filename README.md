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
worked. You type every line yourself. Brain has no way to change a file.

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

The full transcript is in [docs/lesson-snake.md](docs/lesson-snake.md), and the game as the
learner left it is [docs/snake-game.html](docs/snake-game.html): download it and open it in
a browser to play.

## How it teaches

- **One step at a time.** Each step adds one new idea and a few lines. It says which file,
  and after which line.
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

## Install

### From a release

1. Download `brain-<version>.vsix` from the [Releases](https://github.com/woolcoxm/VisualCodeBrains/releases) page.
2. In VS Code, open the Extensions view, choose **Views and More Actions...** (**&middot;&middot;&middot;**),
   then **Install from VSIX...**, and pick the file. Or, from a terminal:
   ```
   code --install-extension brain-0.2.0.vsix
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
| `brain.thinking` | `true` | Let the model think in private before answering. Replies take longer but can be better. Switch it off for a model that thinks for a long time. |

## Your code and your key

The instructor can only teach from what it can see, so it is sent the text files of the
project, with line numbers, and what the terminal printed. It is never sent:

- files that often hold secrets: `.env`, keys, credentials, `.npmrc`, `.git-credentials`;
- installed packages (`node_modules`), lock files, minified files and source maps;
- anything that is not a text file, such as pictures.

Your key goes from VS Code's secret storage to the service you named, and nowhere else.
Brain does not work in a folder you have not trusted.

## Try it without a model

Run **Brain: Show the sample lesson (no model needed)** from the Command Palette. It pins
five hand-written hints on `sample/todo.js`, and is a quick way to see the pins and the
focus window.

## Development

```
src/contract/    The format hints are written in, and the matching that keeps a hint on its line.
src/instructor/  The instructor: its rules, how it reads your work, the turn loop, the model connection.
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
  and reports what worked. Takes about a minute; leave the window alone.
- `npm run try -- <address> <model> "<what you want to build>"`: asks a real model for a
  first step, and prints what came back.
- `npm run preview`: writes the focus window and the chat panel as plain pages to
  `build/preview/`.
- `BRAIN_API_KEY=<key> npm run demo -- <address> <model>`: runs a whole lesson against a real
  model with nobody at the keyboard, and pauses after each step. With
  `powershell -ExecutionPolicy Bypass -File demo/pictures.ps1` in a second terminal, a
  picture is taken at each pause, into `build/demo/`. Writing a file `build/demo/stop` ends
  the lesson. This is how the pictures above were made.

To work on the extension, run `npm install` once and press `F5`: a second VS Code window
opens with Brain in it.

A release is made by pushing a tag such as `v0.2.1`. The tests run, the package is built,
and a GitHub release is published with the `.vsix` attached. What changed goes in
[CHANGELOG.md](CHANGELOG.md) first.

## Status

This is an early version.

- It has been tried on Windows with VS Code 1.148, against Qwen served from a home server,
  and against the stand-in model. The other services speak the same format, but have not
  been tried.
- How well it teaches depends on the model. The rules ask for small, explained steps, but a
  model can be briefer than a beginner needs.
- The instructor sees the code, not the page. It can look straight at the cause of a bug and
  call it harmless, as it did once in the lesson above. What you tell it about what you see
  matters, which is also how a lesson with a person goes.
- It is not on the Marketplace yet. Install it from the release file.

Problems and ideas are welcome in [Issues](https://github.com/woolcoxm/VisualCodeBrains/issues).

## License

[MIT](LICENSE)
