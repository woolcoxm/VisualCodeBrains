# Changelog

Changes are noted here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and version numbers follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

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
