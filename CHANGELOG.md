# Changelog

Changes are noted here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and version numbers follow [Semantic Versioning](https://semver.org/).

## [0.7.0] - 2026-11-30

The step stays on screen until you say you are done, and Brain never interrupts you while
you type.

### What was wrong

A learner typing a ten-line step paused to read the instruction. Eight seconds of silence
was enough for Brain to decide they had finished: it compiled the half-typed line, wrote a
new reply about the error, and moved every marker. In a replay of that step, typed a
character at a time with a pause before every line, Brain did this **ten times for ten
lines**, and ended with the marker on a finished line, saying "the rest of the first line,
then the nine lines of the body". The instruction itself was never on screen: the panel
showed the end of the reply, and the editor had a short label in front of the code and a
box under the line. The stand-in learner used until then wrote each change to the file in
one go, so none of this could be seen.

### Changed

- **It never interrupts you.** Nothing happens while you type: no run, no reply, no marker
  moved. After you have made a start on the step and then stop for fifteen seconds,
  **Check my work** is pointed out, and that is all. When you press it, the program is run
  and the instructor looks and answers once.
- **Now do this.** The step's instruction, exactly as the instructor wrote it, sits at the
  top of the panel and stays there until the next step: the lines to type each on a
  numbered row of its own, so that a long line which wraps is not taken for two lines.
- **Go to the line.** Under the title of the step is a button for each place the step
  changes, such as "▲ main.cpp · line 2 · new lines go above it". It puts the cursor where
  the change starts: at the very start of the line when new lines go above it, at its end
  when they go under it. Nothing is typed and nothing is changed. The number follows the
  line as you add lines above it.
- **Markers follow their line through your typing**, the way a breakpoint does, instead of
  being looked for again by the text of the line: a hint about a line that is to be changed
  could not be found again once you had started on it. The marker does not change while you
  type, and no longer switches to "Added" on your first keystroke: it is the instruction,
  and you still need it halfway through a step.
- **Nothing is put in front of your code or between the lines.** The marker sits at the
  end of its line and says which way the change goes ("New lines go above this one: …",
  "New lines go under this one: …", "Do this: …", "Fix this: …"), with a small arrow or
  sign beside the line number. Hover over a marked line for the instruction for that
  place, with **Go to the line**, **Show me** and **Done: check my work**.
- **A question or a hint never replaces the step.** An answer to a question, or a hint,
  is shown beside the step, and the step's own markers stay where they were.
- **The list of the project's steps folds to one line** ("Your project · Step 4 of 25"),
  since the step in hand is what has to stay in sight.
- The setting `brain.autoReview` now governs only the look after a command you run in the
  terminal yourself; its button at the top of the panel is named for that.
- The instructor is told that its **What to do** part is kept apart and must stand on its
  own, and that each hint's words must stand on their own, with the lines to type in them.

### Removed

- The note under the line, the tip about VS Code's Comments panel, and the command **Brain:
  Keep the Comments panel closed**. With no notes, VS Code no longer opens its Comments
  panel at the bottom of the window.

### Added

- A replay of one step of a real lesson, typed the way a person types it, with the
  instructor's words from a stand-in (`BRAIN_REPLAY=1 node out/tools/smoke.js`), and a
  stand-in learner that types like a person for whole lessons (`BRAIN_TYPE=1`).

## [0.6.1] - 2026-11-30

The panel no longer goes blank when you come back to it, and it opens beside your code.

### Fixed

- **The conversation is there whenever you come back to the panel.** The first step of many
  projects asks you to open the Explorer to make a file. Doing that hid Brain, and coming
  back showed an empty panel: VS Code loads a fresh page each time a view is shown again
  without telling the extension, and Brain was only sending the conversation when VS Code
  asked for the page. The conversation was never lost, only not drawn. Now the page says
  when it is ready, and is told everything again: the goal, every message, the steps of the
  project, and the buttons as they were.
- The check in real VS Code now does what a learner does on that step (open the Explorer,
  come back), and was run against the old code to see it fail first.

### Changed

- **Brain opens in the Secondary Side Bar, on the right of the window**, beside your code:
  the Explorer on the left, your file in the middle, the instructor on the right, all
  visible at once. Before, it was one of the Activity Bar's views on the left, and only one
  of those can be shown at a time. It can still be dragged or moved wherever you like
  (right-click its tab, then **Move To**), and it comes back whole from anywhere.
- A photograph that the check could not take is said at the time, with the reason.
- The browser is given forty seconds to photograph a page, instead of twenty: on a slow or
  busy computer the first one took longer than that, and the instructor went without it.

## [0.6.0] - 2026-11-29

A long project in any language: the instructor keeps the goal and what you asked for from
the first step to the last, can find its way around a project that has grown large, and
sees your program as it really is. It was run through a whole project, a Doom clone in C++
with 154 replies, and everything that went wrong in it was fixed; see
[docs/doom-lesson.md](docs/doom-lesson.md).

### Added

- **The goal is never lost.** With every reply, the instructor is told what you are
  building, the steps it laid out, and what you asked for along the way. A plan may now
  have up to 80 steps. Each thing you asked for (a colour, a name, a size, a feature) is
  written down the moment you ask, and stays for the whole project, even when it cannot
  be done until later.
- **A project of any size.** A new setting, `brain.contextSize`, says how much your model
  can read at once (128,000 tokens by default). Brain keeps what it shows the instructor
  well within that: a small file is shown whole, a big one as an outline (the lines that
  declare things, with their numbers) plus the lines around your latest change. The
  instructor can ask to see a file whole before it answers, and gets it. Earlier turns
  are kept by size, never losing the last four messages. If a request is still too long
  for the model, Brain shows it less and asks again at once.
- A reply that came without the block that carries the hints is asked for again, with
  only the block.
- **A part that is missing is asked for.** When a step comes with nothing under "What each
  new thing means", Brain asks the instructor for that part before showing you the step,
  and puts it where it belongs.
- A lesson can be run and photographed in sittings, with the conversation, the plan and
  the decisions brought back each time (`tools/collectLesson.ts` joins the notes of every
  sitting into one transcript).

### Changed

- **Questions and changes at any step.** You can ask a question, ask for a change, or
  wander off at any point: the instructor answers in plain words, makes the change its
  next step, and carries on toward the goal. If a request would take the project away
  from what you asked for, it says so and asks.
- **What was asked for is built.** The instructor does not quietly turn a graphical game
  into text, a real thing into a mock-up, or a big thing into a toy. When something
  cannot be done with what is on the computer, it says so and asks how to go on.
- **The list of what you asked for stays short.** A later decision that restates an
  earlier one, or gives a newer value (the window is 800 by 600, not 640 by 480), takes
  its place instead of standing beside it.
- **A hint's words agree with its pin.** A hint about one line carries the number of the
  line its pin hangs on, and follows that line as you add lines above it: the instructor
  can no longer say "above line 59" while the pin sits on line 73.
- **The editor comes to a step in a file that is closed.** A step about a file that is not
  open opens it and brings its line into view, as after a restart.
- **A program's window is photographed as it is.** A program that redraws many times a
  second, as a game does, could be caught part-way through a drawing, and the instructor
  would then teach a fix for something that was not wrong. Brain now takes a few
  pictures a moment apart and shows the instructor the one the program keeps showing.
- **A program built in your project starts by its name.** The instructor may write
  `doom.exe`; Brain starts it the way your terminal needs (`.\doom.exe` in PowerShell),
  on the first run of a window as well as later ones.
- **A window is waited for long enough** for a build that was written into the same
  command as the start, and the instructor is told to write the two as two commands.
- **The instructor teaches more carefully.** It marks a step done only when it has seen
  it work. It tells you when a line you typed differs from what it asked for, even by one
  word. When the line it names is in the file more than once, it says which one it means;
  and when a step deletes lines, it names the later lines by what is on them, since the
  numbers have moved. It explains every line of a long step, and never tells you about
  commands, terminals or PowerShell, which are between it and Brain. When the program
  could not be started for a reason outside your code, it says so in one line and asks
  you to check again, rather than making a step of it.
- **Commands that install software are refused**, as well as those that delete or change
  things: nothing is ever installed on your computer by Brain.
- A project that will grow large is kept in several small files, one for each part.
- The plain end-to-end check has four minutes, builds a window program and starts it by
  its name, and waits for what an edit leads to instead of a fixed pause.

### Fixed

- A conversation brought back after a restart shows your presses of the buttons as
  presses, and your edits as edits, not as notes from Brain.
- A picture that could not be taken says what went wrong.

## [0.5.0] - 2026-11-29

A hint now points at the place of the change, the instructor says what to do in words a
beginner can follow, and there is a real way out when you are stuck.

### Changed

- **A hint says where the change goes.** The instructor marks the line the change hangs
  on and says whether that line itself is to be changed, or a new line goes above it or
  under it. The marker then sits on the very line you will type on: for "a new line under
  this one", on the empty line under it, with the words "Add a new line here: …". Once
  you have typed on that line, it says "Added. Press Check my work."
- **A note under the line** holds the whole instruction, and offers **Show me** and
  **Done: check my work**. The first thing to be done has its note open; the others are
  folded.
- **The editor comes to the step.** When a new step arrives, its line is brought into
  view.
- **Every step has four parts**, each under its own heading: **What to do** (a numbered
  list, saying exactly where the change goes), **Why**, **What each new thing means**,
  and **How to check it**. The first time a step needs something done in the editor
  itself (creating a file, opening the terminal), the instructor says how, click by
  click.
- **Every reply that asks for something to be done** ends with Brain's own line: "When
  you have done this, press **Check my work**. Stuck? Press **I need a hint**."
- **One reply for each change.** After you stop typing, the instructor runs the program
  before it looks, so its reply is about what the program really did. Before the run,
  your open files are saved, so the program that runs is the one on your screen.
- **When something is wrong**, the instructor says so in its first line, says where, and
  says how to fix it. It no longer answers a bug with a question and nothing else.
- **Your project** at the top of the panel lists the steps the instructor has laid out,
  with the step in hand marked, so the goal is never out of sight.
- The panel's words are larger, kinds of hint are named in plain words (**Do this**,
  **Fix this**, **A better way**, **Not safe**, **Think about**), and the run card says
  "ran without an error" instead of "ended with code 0".
- The pause before the instructor looks after an edit is 8 seconds instead of 4, so that
  a pause to read the instruction is not taken for having finished.
- The sample lesson is written to the same standard.

### Added

- **Hints in three presses.** The button is **I need a hint** (points at the place and
  says what to look for), then **A clearer hint** (says what is wrong or missing, and what
  should happen instead), then **Tell me exactly what to change** (numbered steps: file,
  line, what to remove, what to type; you type it). The count starts again with each new
  step.
- The **Show me** window has two columns, "In plain words" and "What to do", with a way
  to the line, and marks the same line as the editor.
- The command **Brain: Keep the Comments panel closed**, and a tip the first time a hint
  is pinned, since VS Code opens its own Comments panel when it sees one.
- A reply that did not arrive because the request was too long for the model says so, and
  what to do about it.
- A release is described by its own section of this file.

### Fixed

- A command that installs software (`pip install`, `npm install`, `cargo add`, `winget
  install` and the like) is refused like one that deletes files. The instructor was
  already told never to write one, but nothing stopped it.
- The panel always showed "The picture that will be sent" with a broken picture above the
  box, whether or not a picture was attached.
- When the instructor quoted a line containing three backticks (a Markdown file), the
  hints that came with the reply were cut in half and their raw text was shown.
- The account of a run was shown under the instructor's reply; it is now above it, where
  it happened.
- One place of a hint that could not be found no longer took the whole hint with it.
- Arrows in the Show me window are drawn only between places that are far apart; an arrow
  between neighbouring lines only crossed the code.
- "Next step" and the hint button were clickable before any lesson, and could do nothing.
- After an edit, the status line said "Watching for your edits" even when that was
  switched off.
- The panel did not stay at the end of the conversation when the steps of the project
  changed, so the end of a reply could sit below the fold.
- A numbered list that a blank line broke in two started again at 1.
- When the instructor quoted the same instruction to press Check my work that Brain
  writes under every step, it was shown twice.

### Added, for when the model does less than it is asked

- When a reply comes without the block that marks the places of its changes, Brain asks
  the model for that block alone, and the reply is shown with its marks.
- When a model names the new line instead of the line it hangs on, the line number it
  gives is used.
- Several hints for the same line are marked once, and the others stay in the panel.

## [0.4.0] - 2026-11-29

The instructor can run the program.

### Added

- **Check my work** builds and runs the program first, when the instructor has said how, in
  a terminal of Brain's own that the learner can watch. Nothing of the learner's is changed.
- A program that prints or draws in the terminal is read from its first character, and the
  screen is rebuilt as the program left it: a game that moves the cursor comes out as the
  board the learner sees, colors included. It is given to the instructor as text, and as a
  picture. A program that keeps running is stopped after a few seconds, and what it printed
  while being stopped is kept off the screen.
- A program that opens a window is started, its window is photographed, and it is closed.
  Only that window is photographed. Windows only, for now.
- The instructor says how to build and run the work in the block that carries the hints.
  Every command is checked before it runs, and one that looks as if it could delete files
  or change how the computer works is refused, and said.
- The instructor is told what is on the computer: which compilers and runtimes are
  installed (Microsoft's compiler, g++, Python, Node, Cargo, Go, Java, .NET), where to find
  the one that is not on the PATH and how to write a command for it, and which terminal the
  learner uses. So its commands work on that machine.
- The setting `brain.runOnCheck`, to switch running off.
- Every language is treated the same. Any file that is text is shown to the instructor,
  whatever its ending; only programs, libraries, pictures and the like are left out. What a
  build leaves behind (`CMakeFiles`, `target`, `obj`, caches) is skipped wherever the build
  was put. The rules no longer assume a web page, and more languages are colored in the
  Show me window: Rust, C++, Go, Zig, Swift, Kotlin and others.
- The check inside a real VS Code window builds a C++ program with Microsoft's compiler,
  runs a Python program that draws on the terminal, and photographs and closes a window.

### Fixed

- When the instructor said which line a hint is about, the line was thrown away, and the
  hint was lost with "Brain could not find the line this is about".
- What the learner ran in their own terminal was read only after the command ended, so the
  output of a long-running program never arrived. It is now read from the first character.
- Commands Brain runs itself no longer set off a second look at the work.

## [0.3.0] - 2026-11-29

The instructor can see.

### Added

- A picture of the learner's page goes to the instructor with each look at the work, when
  the project has a web page and the page has changed since the last picture. Brain opens
  the page in a browser on the computer, with no window and in a profile of its own that is
  thrown away, and takes the picture itself: no package is installed, only Edge or Chrome
  is needed. Nothing outside the project's own page is ever captured. Shown the finished
  game of the 0.2.0 lesson, which has a red background that the instructor had called
  harmless, it now says so at once and asks the question that leads to the cause.
- A picture can be pasted into the chat, dropped on it, or chosen with the paperclip, and
  goes to the instructor with the learner's words. It is made smaller and turned into a
  JPEG inside the panel, so that only what will be sent ever leaves it.
- The model's private thinking is shown live in the panel while it goes on, and folded into
  a line saying how long it took once the answer begins. A model that thinks first can take
  half a minute, and that was a silent wait.
- The instructor is told to look at a picture before answering, to trust what it sees over
  its reading of the code, and never to call a visible fault harmless.
- Settings: `brain.vision` to switch the page pictures off, `brain.pageAddress` for a page
  that runs on its own server, and `brain.browserPath` for a browser Brain does not find.
- `BRAIN_TRY_CHECK=1` with `npm run try` asks a real model to check a folder's work, with a
  picture of its page, from the terminal.
- The check inside a real VS Code window has a step that photographs a page and confirms
  the picture reached the model.

### Changed

- A hint that points at the same words twice, when those words are on exactly two lines, is
  pinned to both lines in order. Before, it waited for a line number, which a model rarely
  gives when it compares two lines that look alike.
- A model that cannot take pictures is known by its refusal: the same question is asked
  again at once without the picture, the learner is told once, and no more pictures are sent
  for the rest of the lesson.

### Fixed

- Pressing Stop while the page is being photographed now ends the turn cleanly. Before, the
  reply could be left waiting for a picture that no longer mattered.

## [0.2.0] - 2026-11-29

The first public version. Before it there were a few private builds made the day before,
numbered 0.1.x, which started as a skeleton that showed five hand-written hints.

### Added

- A Brain panel where the learner says what they want to build and talks to the instructor.
- A model connection that speaks the OpenAI request format, with a setup menu that knows
  the addresses of Z.ai, DeepSeek, OpenAI, OpenRouter and Ollama, and fetches the list of
  models from whichever service is chosen, so that model names never have to be typed.
- The instructor's rules. It assumes the learner is new to programming: it explains every
  term the first time it comes up, says what each of the learner's new lines does, and
  teaches how code is laid out (what goes on its own line, how far to indent) the first
  time it comes up. It gives one small step at a time, says why, ends with a check, never
  writes code for the learner, and names a mistake only after the learner has had a try.
- Hints from the instructor are pinned to lines of the learner's code: a tinted line with
  a short label after it, and a note on the line. Hovering a marked line offers **Show
  me**, which opens the focus window: only the places a hint connects, with arrows between them.
- After the learner stops typing, or runs a command in the terminal, the instructor looks
  at the work by itself. It is shown exactly which lines were put in or taken out since
  its last look, so that it talks about the real change. This can be switched off.
- **Check my work**, **Next step** and **Bigger hint** buttons, and **Stop** for a reply
  that is taking too long. Every button answers every press: with no goal yet, **Check my
  work** begins the lesson with a look at the open code.
- A conversation is kept with its project folder and comes back when the folder is reopened.
- A setting to let the model think in private before answering, which can be switched off
  for a model that thinks for a long time.
- The API key is kept in VS Code's secret storage, never in a settings file.
- Files that often hold secrets (`.env`, keys, credentials) are never sent to the model.
- A sample lesson with hand-written hints that needs no model, for trying the display.
- Checks: unit tests, a stand-in model service, and a run of the whole thing inside a real
  VS Code window.
- A way to run a whole lesson with nobody at the keyboard, for pictures: the instructor is
  a real model and the learner is the same model told to do only what the instructor says.
- A build that runs on every push, and a GitHub release with the installable package in it
  whenever a version is tagged.

[Unreleased]: https://github.com/woolcoxm/VisualCodeBrains/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/woolcoxm/VisualCodeBrains/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/woolcoxm/VisualCodeBrains/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/woolcoxm/VisualCodeBrains/releases/tag/v0.2.0
