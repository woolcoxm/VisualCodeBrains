<p align="center">
  <img src="docs/banner.png" alt="Brain: a coding instructor for VS Code. It tells you the next step, explains why, and marks the place of each change in your code. It never writes the code for you.">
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

You tell Brain what you want to build. From then on it teaches: the steps of the project
stay at the top of the panel, and it gives them one small step at a time, with the reason
for it, what everything new is called and what it does, and a check that tells you the step
worked. It reads your code, runs your program and looks at what happened. It marks the
place of each change in your code. You type every line yourself: Brain has no way to
change a file.

It is written for someone new to programming, and it works with any model service that
speaks the OpenAI request format, including one on your own network.

<p align="center">
  <img src="docs/03-check-runs-the-program.png" alt="VS Code with the Brain panel on the left, showing the steps of the project with the step in hand marked, the end of the instructor's reply and the cards for its two changes; the learner's Python file in the middle with the next change marked on its line; and the program's output, green characters, in the Brain: run terminal at the bottom">
</p>

<p align="center">
  <img src="docs/09-panel-on-the-right.png" alt="VS Code with the Explorer open on the left, the learner's file in the middle with line 2 tinted and marked at its end 'New lines go above this one: WindowProc', and the Brain panel on the right with the step's card: Now do this, Step 4 of 25: the function left, a place button reading 'main.cpp, line 2, new lines go above it', and the lines to type on numbered rows" width="92%">
</p>

**Where the panel is.** Brain opens in the **Secondary Side Bar**, on the right of the
window: the Explorer on the left, your file in the middle, the instructor on the right, all
visible at once. So when a step says "click the Explorer button to make a new file", the
instructions stay in sight. (In the pictures of the two lessons below the panel is on the
left, where it opened in earlier versions, and the markers are as they were then.) It can
be dragged or moved wherever you like, and whenever you come back to it, it is whole.

## A lesson, step by step

The pictures below are from one real lesson, given by a real model to someone who had never
written code. The goal was the falling green characters from the film The Matrix, in
Python, in the terminal. It took the learner ten steps and the instructor fourteen replies,
in about twenty minutes. The words are exactly what the instructor wrote. Click a picture
to see it full size.

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/01-first-step.png" alt="The Brain panel with the learner's goal, the steps of the project with the first one marked, and the end of the instructor's first step: what each new thing means, how to check it, and the card for creating the file" width="100%"></td>
    <td width="50%" valign="top"><img src="docs/02-the-place-in-the-code.png" alt="The learner's file with line 1 marked 'Do this: for _ in range(5):' and its note open under it, and the empty line 2 under it marked 'Add a new line here: print(\"01010101\")'" width="100%"></td>
  </tr>
  <tr>
    <td valign="top"><b>The first step.</b> You say what you want to build. The instructor lays the project out in steps, which stay at the top of the panel with the step in hand marked, and gives the first one. Every step has the same four parts: <b>What to do</b> (a numbered list that says exactly where the change goes), <b>Why</b>, <b>What each new thing means</b>, and <b>How to check it</b>. The first time something has to be done in VS Code itself, such as creating a file, the step says how, click by click.</td>
    <td valign="top"><b>The place in your code.</b> The step was: on line 1, replace the print line with <code>for _ in range(5):</code>, and on a new line directly under it, type <code>print("01010101")</code>, indented four spaces. Line 1, the line to change, is marked "Do this: for _ in range(5):". The new line goes under it, so its marker is on the line under line 1, and it says "Add a new line here". <i>(This picture is from 0.5.0, with a note open under the line. The marker still sits where the change goes, but since 0.7.0 it is at the end of the line it hangs on, there is no note under the line, and the whole step is in the card at the top of the panel.)</i></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/04-stuck-first-hint.png" alt="The Brain panel with the learner's press of 'I need a hint' and the instructor's reply: look at line 1, focus on the word between the quotes" width="100%"></td>
    <td valign="top"><img src="docs/06-stuck-exact-change.png" alt="The Brain panel with the learner's press of 'Tell me exactly what to change', the instructor's numbered steps, and the line to change marked in the file" width="100%"></td>
  </tr>
  <tr>
    <td valign="top"><b>Stuck? Press the hint button.</b> On the step "replace <code>Hello</code> with Matrix-style characters", the first press, <b>I need a hint</b>, answered: "Look at line 1 in <code>matrix.py</code>. Focus on the word between the quotes. Ask yourself: what characters would look like Matrix code instead of a normal word?"</td>
    <td valign="top"><b>Still stuck?</b> The second press, <b>A clearer hint</b>, said what was the matter: "Line 1 still prints a normal word. The text inside the quotes should be Matrix-like characters… change only the word between the quotes." The third, <b>Tell me exactly what to change</b>, gave the change as numbered steps: on line 1, remove <code>Hello</code>; between the quotes, type <code>01010101</code>; the line should now read <code>print("01010101")</code>. You type it yourself. The count starts again with each new step.</td>
  </tr>
</table>

**Every check runs the program.** Press **Check my work** and Brain runs it in a terminal
you can watch, then shows the instructor what happened. The reply starts with what is right.
After one step that was only half done, that was: "Right: `chars` is now defined on line 2,
and the program still runs with a pause. What is left is line 5: it still uses the fixed
text `"01010101"` three times instead of the new variable."

**And it does not interrupt you.** Nothing happens while you type: the step stays at the
top of the panel until you press **Check my work**. When a new step arrives, its line is
brought into view, and every step ends with Brain's own line: "When you have done this,
press **Check my work**. Stuck? Press **I need a hint**."

Nobody sat at the keyboard for these pictures. The learner was played by a model that was
told to do exactly what the instructor said and nothing more, so that a whole lesson could
run unattended and be photographed. Nothing about what the learner wrote was decided in
advance, and the instructor's words were not edited. On step 3 the learner was made to press
the hint button three times before doing the step, to show what the button does. Being a
model, that learner cannot see the screen; it was never asked what it saw.

The full transcript is in [docs/lesson-matrix.md](docs/lesson-matrix.md), and the program as
the learner left it after the step that made it print green characters is
[docs/matrix.py](docs/matrix.py).

## A long project: a Doom clone in C++

The same lesson was then run as a whole project, with the goal **"I want to create a doom 1
clone in c++"**. Nothing for graphics was installed on the computer, so the instructor used
what Windows itself provides and said why. It took the instructor 154 replies across 12
steps of its own plan, each ticked only after it had seen the step work in the running
program: a window, a room in perspective, movement, a map with walls the player cannot walk
through, the map's walls drawn one screen column at a time by casting a ray for each, an
enemy, shooting, a crosshair and a health display. The learner, who knew no programming
words at all, asked questions, asked for changes and wandered off along the way, and the
goal was still in sight after every one of them.

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/07-doom-the-last-step.png" alt="VS Code with the Brain panel on the left showing 'Your project, Step 12 of 12: Add a second enemy' and two cards for the last changes; the learner's C++ file in the middle with line 57 marked 'Fix this: Delete the enemy2 block inside the loop' and its note open under it, and line 68 marked 'Add a new line above this one: enemy2 block after the loop'" width="100%"></td>
    <td width="50%" valign="top"><img src="docs/08-doom-the-game.png" alt="The game's own window, titled DOOM Clone: a black ceiling, a gray floor, the horizon line with a gray wall band, a wall block on the left, the enemy as a white square with two black eyes under the red crosshair, and the health display in the bottom-left corner" width="100%"></td>
  </tr>
  <tr>
    <td valign="top"><b>The last step.</b> The learner had just said "i think the game is good enough now. can you wrap it up and tell me how to play it?" The instructor closed the project, fixed one thing it had noticed (the second enemy was drawn inside the wall loop), wrote out how to play, and said what was not in yet. Every step of the plan is ticked at the top of the panel.</td>
    <td valign="top"><b>The game, as the learner left it.</b> 161 lines of C++ in one file, built with the compiler on the computer. It was photographed at each check; one reply began: "The horizon line is now drawn across the whole view, as the picture shows… The arrow-key checks are in the wrong place: lines 66–69 sit <b>before</b> the <code>while (true)</code> loop on line 71, so they run once at startup, before any key can be pressed."</td>
  </tr>
</table>

**Questions, in a beginner's words, at any step.** "what does #include do again?", "how do i
save the file", "sorry what is a header file? you keep saying that": each was answered in
plain words and the step went on. Asked "actually can we do a website instead", the
instructor said what that would mean ("a different project… every line you have written
would have to be rewritten"), and asked: "Do you want to change the goal to a browser
version, or do you want to keep going with the C++ game? Tell me which, and I will set the
next step to match."

**Changes that stuck.** "make the window bigger please", "i dont like grey ceilings. can the
ceiling be black?", "can there be a crosshair in the middle of the screen": each became the
next step and stayed true for the rest of the project, and the instructor wrote each one
down the moment it was asked.

The whole transcript, with an account of everything that went wrong and what was done about
it, is in [docs/doom-lesson.md](docs/doom-lesson.md); the program is
[docs/doom-main.cpp](docs/doom-main.cpp).

## How it teaches

- **One step at a time.** Each step adds one new idea and at most a few lines. The steps of
  the whole project are listed at the top of the panel, with the one in hand marked.
- **Every step has four parts**: **What to do** (a numbered list that says which file, where
  the change goes, what to type and how far to indent), **Why**, **What each new thing
  means**, and **How to check it**.
- **Nothing is assumed about the editor.** The first time a step needs something done in
  VS Code itself, such as creating a file or opening the terminal, the step says how,
  click by click.
- **Every step ends the same way**: "When you have done this, press Check my work."
- **When something is wrong**, the instructor says so first, says where (the file and the
  line), and says how to fix it. If you are only half way through a step, it says what is
  done and what is left, without calling the unfinished part a mistake.
- **It asks before it suggests.** If your way works but a better one exists, it says so
  first and asks whether you want to hear it. For a security problem, it says what an
  attacker could do, and what stops them.
- **It will not write the program.** Not in your files, and not in the chat, however nicely
  you ask. It names things, such as files, functions and commands, and shows the shape of
  syntax that is new. The one exception is the last hint, which you ask for yourself.
- **The goal is never lost.** With every reply, the instructor is told what you are
  building, the steps it laid out, and what you asked for along the way. Each thing you ask
  for (a colour, a name, a size, a feature) is written down the moment you ask, and holds
  for the rest of the project, even when it cannot be done until later. A plan may have up
  to 80 steps.
- **You can ask, change your mind, or wander at any step.** The instructor answers a
  question in plain words and carries on; makes a change its next step; and if a request
  would take the project away from what you asked for, says so and asks.
- **A step about a file that is closed opens it**, and brings its line into view.
- **A part that is missing is asked for.** When a step comes with nothing under "What each
  new thing means", Brain asks the instructor for that part before showing you the step.
- **A project of any size.** A small file is shown whole; a big one as an outline plus the
  lines around your latest change; earlier turns are kept by size. The instructor can ask
  to see a file whole before it answers.

## The step stays in sight, and the editor shows where

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/10-typing-before.png" alt="Before: nine seconds after one keypress, a run terminal has opened at the bottom with compiler errors, the panel shows a card saying the program stopped with an error and is Thinking, the buttons are greyed out and a red Stop button shows" width="100%"></td>
    <td width="50%" valign="top"><img src="docs/11-typing-after.png" alt="After: sixteen seconds after the same keypress, the empty line has opened above the marked line, the marker has followed the line, the card with the whole step is still at the top of the panel, no terminal, and every button works" width="100%"></td>
  </tr>
  <tr>
    <td valign="top"><b>Before (0.6.1): one keypress, nine seconds of silence.</b> Brain compiled the half-typed line, printed four errors, put a card about them in the panel, disabled <b>Check my work</b> and <b>I need a hint</b>, and turned on a red <b>Stop</b> button. It did this ten times while ten lines were typed.</td>
    <td valign="top"><b>Now: the same keypress, sixteen seconds of silence.</b> Nothing has happened. The step is still at the top of the panel, the marker has followed its line down, and every button works. The same replay now ends with zero replies while typing.</td>
  </tr>
</table>

The replay is of one step of a real lesson, typed a character at a time with a pause before every line, the way a learner who reads the instruction types. It is kept because nothing else showed this: the stand-in learner used for whole lessons wrote each change to the file in one go, and so never paused inside a step.

**Now do this** sits at the top of the Brain panel and stays there until the next step: the
step's instructions exactly as the instructor wrote them, with the lines to type each on a
numbered row of its own, and under them a button for each place the step changes, such as
"▲ main.cpp · line 2 · new lines go above it". Press it and your cursor is where the change
starts: at the very start of the line when new lines go above it, at its end when they go
under it. Nothing is typed for you. As you add lines, the number on the button follows the
line.

In the editor, that line is tinted, a small arrow or sign sits beside its line number, and
a short label at the end of the line says which way the change goes: "New lines go above
this one: …", "New lines go under this one: …", "Do this: …", "Fix this: …". Nothing is ever
put in front of your code or between the lines, since both read as if they were part of the
file. Hover over a marked line for the instruction for that place, with **Go to the line**,
**Show me** and **Done: check my work**.

The marker follows its line while you type, and nothing about it changes: the label is the
instruction, and you still need it halfway through a step. The whole of the instructor's
reply stays in the conversation below, to read once.

Hints come in six kinds, each with its own colour: **Do this**, **Fix this**, **A better
way**, **Not safe**, **Think about**, and **What this does**. A hint for a file that does not
exist yet is on the step's card, with how to make the file, until you have made it.

## When you are stuck

One button, up to three presses:

1. **I need a hint** points at the place and says what to look for.
2. **A clearer hint** says in plain words what is wrong or missing, and what should happen
   instead.
3. **Tell me exactly what to change** gives the change as numbered steps: which file, which
   line, what to remove and what to type. You type it yourself, and it says what each new
   line does.

The count starts again with each new step.

<p align="center">
  <img src="docs/05-stuck-clearer-hint.png" alt="The Brain panel with the learner's press of 'A clearer hint' and the instructor's reply, which says that line 1 still prints a normal word and what should be there instead" width="46%">
</p>

## It never interrupts you

While you type, nothing happens: no run, no reply, no marker moved. A beginner pauses
between every line of a step to read the instruction, and an instructor that looked after
eight seconds of silence told one learner her half-typed line was wrong, ten times over for
ten lines. After you have made a start on the step and then stop for fifteen seconds,
**Check my work** is pointed out, and that is all. When you press it, Brain saves your open
files, runs the program, and the instructor looks and answers once. It is shown exactly
which lines you changed since its last look, so it talks about what you really did.

The pause button at the top of the panel turns on or off only the look after a command you
run in the terminal yourself.

## It runs your program

Code says what a program should do. Only running it says whether it does. Before the
instructor looks at your work, **Brain builds and runs the program** in a terminal called
**Brain: run** that you can watch:

- **A program that prints or draws in the terminal** is run there. Brain reads everything
  from the first character, rebuilds the screen as the program left it (a game that moves
  the cursor comes out as the board you see, colors included), and stops the program after
  a few seconds.
- **A program that opens a window** is started, its window is photographed a few seconds
  later, and it is closed again. Only that window is photographed. A program that redraws
  all the time, as a game does, is photographed a few times a moment apart, and the
  instructor is shown the picture the program keeps showing: one taken part-way through a
  drawing would show a wall that is not missing.
- A program built in your project is started by its name, the way the instructor writes it;
  Brain names it the way your terminal needs.
- The instructor is shown what was printed, how each command ended, and the screen or the
  window. If something failed, it starts from the first error.

Your open files are saved first, so that the program that runs is the one on your screen.
Nothing else of yours is changed. Every command comes from the instructor, is shown in the
conversation, and is refused if it looks as if it could delete files, install software, or
change how the computer works. To switch running off, set `brain.runOnCheck` to `false`.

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
   code --install-extension brain-0.5.0.vsix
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

1. Open **Brain**. It sits in the **Secondary Side Bar**, on the right of the window beside
   your code, so that opening the Explorer for a new file does not hide it. If you do not
   see it, choose **View → Appearance → Secondary Side Bar**, or the tab named **Brain**
   at the top of that bar. It can be dragged anywhere else you like, and it comes back
   whole whenever you return to it. If VS Code asks whether you trust the folder, say that
   you do; otherwise it keeps Brain switched off.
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
  instructor runs it, looks at it, says what it notices, and asks what you are building.
- Do what the step at the top of the panel says. Press the place button under it to put
  your cursor where the change starts. Nothing happens while you type.
- When the step is done, press **Check my work**: the program is run, and the instructor
  looks and answers once. **Next step** moves on without asking for a look at the work.
- **I need a hint** asks for a hint: three presses, each saying more, as described above.
  The step stays where it is while the hint is answered.
- **Stop** drops a reply that is taking too long.
- Hover a marked line for its instruction and **Show me**, which opens the places a hint
  connects in a window of their own.
- Paste a screenshot into the chat, drop an image on it, or choose the paperclip, to show
  the instructor anything Brain cannot open by itself.
- The conversation is kept with the project folder and comes back when you reopen it.
  **End the lesson**, one of the buttons at the top of the panel, clears it and the markers.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `brain.apiUrl` | | The address of the model service, including its version path. Set it with **Choose the model**. |
| `brain.model` | | The name of the model to ask, as the service writes it. |
| `brain.autoReview` | `true` | When you run a command in the terminal yourself, have the instructor look at what it printed. Typing never brings a look: the step stays on screen until you press **Check my work**. |
| `brain.thinking` | `true` | Let the model think before answering. Replies take longer but can be much better: without it, one model blamed a bug that did not exist. The thinking is shown live while it goes on. Switch it off for a quicker, shallower reply. |
| `brain.vision` | `true` | Show the instructor a picture of your page with each look at your work, so that it can see what you see. A picture you paste in is sent whatever this is set to. |
| `brain.pageAddress` | | Where your page is shown when it runs on a server of its own, such as `http://localhost:3000`. Leave it empty for Brain to open the HTML file in your project itself. |
| `brain.browserPath` | | The program that opens your page for its picture. Leave it empty for Brain to find Edge or Chrome by itself. |
| `brain.runOnCheck` | `true` | Before the instructor looks at your work, have Brain save your open files, then build and run your program, and show the instructor what it printed and drew. It changes nothing else of yours. |
| `brain.contextSize` | `128000` | How much your model can read at once, in tokens, as its maker says. Brain keeps what it shows the instructor well within this, so that a long project never grows past what the model can read. |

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

Run **Brain: Show the sample lesson (no model needed)** from the Command Palette. It marks
five places in `sample/todo.js`, each with a note that says what is the matter and what to
do, and is a quick way to see the marks, the notes and the Show me window.

## Development

```
src/contract/     The format hints are written in, where a hint's marker goes, the matching that keeps a hint on its line, and the steps of a project.
src/instructor/   The instructor: its rules, how it reads your work, how it photographs the page and runs your program, what it is told about your computer, the turn loop, the model connection.
src/display/      Everything that draws: the chat panel, the marks and notes in the editor, the Show me window.
sample/           The small program the sample lesson teaches on.
demo/             A whole lesson with nobody at the keyboard, for taking pictures.
smoke/            A check of the extension inside a real VS Code window.
support/          A stand-in model service, so that everything around the model can be tested without a key.
tools/            Commands behind the npm scripts.
docs/             Pictures and the transcript of the lesson shown above.
```

Checks:

- `npm test`: the unit tests.
- `npm run smoke`: runs the extension in a real VS Code window against the stand-in model,
  and reports what worked. It checks that a hint marks the line the change goes on, builds
  a C++ program with Microsoft's compiler when there is one, runs a Python program that
  draws on the terminal, and photographs a test window. Takes a few minutes; leave the
  window alone. With `BRAIN_PICTURES=1` it also takes pictures of the window into
  `build/smoke-*.png`.
- `npm run try -- <address> <model> "<what you want to build>" [folder]`: asks a real model
  for a first step, and prints what came back. With `BRAIN_TRY_CHECK=1` it asks for a check
  of the folder's work instead. When the folder has a web page, a picture of it goes too,
  and the instructor is always told what is installed on the computer.
- `npm run preview`: writes the panel and the Show me window as plain pages to
  `build/preview/`.
- `BRAIN_API_KEY=<key> npm run demo -- <address> <model>`: runs a whole lesson against a real
  model with nobody at the keyboard, and pauses after each step. With
  `powershell -ExecutionPolicy Bypass -File demo/pictures.ps1` in a second terminal, a
  picture is taken at each pause, into `build/demo/`. `BRAIN_GOAL="..."` says what is built;
  `BRAIN_STUCK_AT=3` has the learner press the hint button three times before step 3.
  Writing a file `build/demo/stop` ends the lesson. This is how the pictures above were
  made.

To work on the extension, run `npm install` once and press `F5`: a second VS Code window
opens with Brain in it.

A release is made by pushing a tag such as `v0.5.1`. The tests run, the package is built,
and a GitHub release is published with the `.vsix` attached, described by that version's
section of [CHANGELOG.md](CHANGELOG.md). What changed goes there first.

## Status

This is an early version.

- It has been tried on Windows with VS Code 1.148, against Qwen served from a home server,
  and against the stand-in model. The other services speak the same format, but have not
  been tried.
- How well it teaches depends on the model. The rules ask for small, explained steps with
  four parts each, and for each change to be marked where it goes, but a model can do less.
  When a reply comes without the block that marks the places, Brain asks the model for it.
  In the lesson above, the instructor replaced its list of steps several times as it went,
  with five steps at one point and seven at another (the panel shows the latest); and it
  once marked three hints on one line. Brain shows one marker per line.
- A good reply takes time. A model that thinks first, which is what gives the careful
  answers, can take 40 seconds a reply on a home server, and more on a big project. The
  thinking is shown live, so the wait is not a silent one.
- Taking pictures has been tried with Edge on Windows and one model that can see. Chrome,
  macOS and Linux should work the same way, since the same browser switches are used
  everywhere, but they have not been tried.
- Running programs has been tried with Microsoft's compiler and Python on Windows, including
  a whole window game in C++ compiled and photographed at every one of its 154 checks. Other
  languages work the same way, since the commands are the instructor's, but each has to be
  tried to be sure. A window is photographed on Windows only.
- The instructor is told which compilers are on the computer by looking in the usual places
  and on the PATH. One installed somewhere unusual has to be pointed out in the lesson.
- What the instructor is shown about the project is kept within what your model can read,
  however large the project grows (`brain.contextSize`); but a project with many large
  files has not been run as a whole lesson yet, only as a test.
- The final game of the lesson above is a first Doom clone, not the game: one room of a map,
  one enemy that can be shot, one that cannot, no doors, no weapons to pick up, and no end
  when your own health reaches 0. The instructor said so itself when it closed the lesson.
- **What happens while a learner types** was badly wrong until 0.7.0, and was found only
  when a learner used Brain on their own: the stand-in learner used for the lessons above
  wrote each change in one go and never paused inside a step. It is verified now by a replay
  of one real step, typed the way a person types it, against a stand-in instructor with that
  lesson's words (`BRAIN_REPLAY=1`). A whole lesson with a real model, typed that way, has
  not been run yet.
- The instructor's words name lines by number ("on line 13"), and those numbers are right
  only when the reply arrives. The place buttons on the step's card come from the markers,
  and follow the lines: trust them for where, and the words for what.
- The panel opens at the width VS Code gives the Secondary Side Bar, which is narrow. Drag
  its edge to make it wider. A long step scrolls inside its card, so that it never takes the
  whole panel.
- It is not on the Marketplace yet. Install it from the release file.

Problems and ideas are welcome in [Issues](https://github.com/woolcoxm/VisualCodeBrains/issues).

## License

[MIT](LICENSE)
