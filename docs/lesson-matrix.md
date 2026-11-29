# The lesson shown in the README, word for word

A real model gave this lesson to a learner that was played by a second model, told to do exactly what the instructor said and nothing more. Nobody sat at the keyboard. The goal was the falling green characters from the film The Matrix, in Python, in the terminal.

Nothing the learner wrote was decided in advance, and the instructor's words were not edited. Three things were decided beforehand, and are marked where they happen:

- After the first reply, and whenever a new file was made, the learner pressed **Check my work** instead of waiting for the instructor to look by itself.
- On step 3 the learner pressed the hint button three times before doing the step, to show what the button does.
- Being a model, the learner cannot see the screen. It was never asked what it saw in this lesson, so its one prepared line was not used.

Under each reply, "Marked in the code" says where each of its hints was placed in the learner's file.

---

**Brain:** You have no files yet. The first step is to create the Python file that will hold the program.

**What to do**
1. In the editor, open the **File** menu at the top.
2. Click **New File**.
3. Type the file name exactly: `matrix.py`
4. Press **Enter**.
5. Do not type anything inside the file yet.

**Why**
A Python program needs a file. The `.py` part tells the computer that this file is Python code.

**What each new thing means**
- `matrix.py`: the name of your program file.
- `.py`: the file extension that means “this is a Python file.”
- Terminal: the text window where programs run and print text.

**How to check it**
You should see `matrix.py` in the file list on the left. It should be empty.

Marked in the code:
    - **Do this**: Create matrix.py

**Learner:** Check my work

**Brain:** Good: `matrix.py` exists. It is empty, so there is no code to run yet.

**What to do**
1. Open `matrix.py` in the editor.
2. On line 1, type a print statement.
3. The shape is:
```python
print("...")
```
4. Replace `...` with some characters, such as letters or symbols.
5. Press Enter.

**Why**
`print` tells Python to show text in the terminal. This gives you one line of Matrix-style text.

**What each new thing means**
- `print`: a Python function that sends text to the terminal.
- `(` and `)`: parentheses that hold the text to print.
- `"..."`: a string, which is text inside quotes.
- Terminal: the window where the program runs and shows text.

**How to check it**
When you run the file, the terminal should show one line of text.

Marked in the code:
    - **Do this**: print("...") (matrix.py, line 1)

Brain ran `python matrix.py` (ended with code 0), to look at the program. Nothing was changed. The last of what it printed:

```
Hello
```

**Brain:** Right: `matrix.py` exists, and line 1 prints `Hello`. The terminal shows `Hello`, so the first step works. The empty line 2 is harmless.

**What to do**
1. In `matrix.py`, on line 1, replace the text inside the quotes.
2. Change `Hello` to Matrix-style characters, such as `01010101`.
3. Keep `print` and the parentheses exactly as they are.
4. Press Enter after the line.

**Why**
Matrix-style code is made of characters like `0`, `1`, letters, and symbols. This makes the printed line look like falling Matrix code.

**What each new thing means**
- Matrix-style characters: characters that look like computer code, such as `0`, `1`, `w`, `k`, `>`, and `<`.
- Quotes: the `"` marks around text tell Python that it is a string.

**How to check it**
Run the program again. The terminal should show a line of Matrix-like characters instead of `Hello`.

Marked in the code:
    - **Do this**: Matrix-style characters (matrix.py, line 1)

**Learner:** I need a hint

**Brain:** Look at line 1 in `matrix.py`. Focus on the word between the quotes. Ask yourself: what characters would look like Matrix code instead of a normal word?

Marked in the code:
    - **Do this**: Change the text inside the quotes (matrix.py, line 1)

**Learner:** A clearer hint

**Brain:** Line 1 still prints a normal word. The text inside the quotes should be Matrix-like characters, such as zeros, ones, letters, or symbols. Keep `print` and the parentheses, and change only the word between the quotes.

Marked in the code:
    - **Do this**: Matrix-like text (matrix.py, line 1)

**Learner:** Tell me exactly what to change

**Brain:** **What to do**
1. In `matrix.py`, on line 1, remove `Hello`.
2. Between the quotes, type `01010101`.
3. Line 1 should now read `print("01010101")`.

**Why**
This makes the printed text look like Matrix-style code instead of a normal word.

**What each new thing means**
- `print`: shows text in the terminal.
- `"01010101"`: the text Python will print.
- `01010101`: Matrix-like characters.

**How to check it**
Run the file. The terminal should show `01010101`.

Marked in the code:
    - **Do this**: print("01010101") (matrix.py, line 1)

Brain ran `python matrix.py` (ended with code 0), to look at the program. Nothing was changed. The last of what it printed:

```
01010101
```

**Brain:** Right: line 1 prints `01010101`, and the terminal shows it correctly. Line 2 is empty, which is harmless.

**What to do**
1. On line 1, replace the current `print` line with a loop line.
2. On the next line, put the `print` line inside the loop.
3. Indent the `print` line 4 spaces.

The new shape is:

```python
for _ in range(5):
    print("...")
```

**Why**
A loop repeats a line many times. This makes the Matrix-style line appear several times, which is the first part of the falling effect.

**What each new thing means**
- `for`: starts a loop.
- `_`: a throwaway variable; it means “repeat this,” but we do not use the value.
- `in`: connects the loop variable to the list of repeats.
- `range(5)`: makes Python repeat the loop 5 times.
- `:`: says the loop body starts on the next line.
- 4 spaces: indentation tells Python that the `print` line belongs inside the loop.

**How to check it**
Run the file. The terminal should show the Matrix-style line 5 times.

Marked in the code:
    - **Do this**: for _ in range(5): (matrix.py, line 1)
    - **Do this**: print("01010101") (matrix.py, line 2)

Brain ran `python matrix.py` (ended with code 0), to look at the program. Nothing was changed. The last of what it printed:

```
01010101
01010101
01010101
01010101
01010101
```

**Brain:** Right: the loop prints `01010101` five times, and the terminal shows it correctly. Line 3 is empty, which is harmless.

**What to do**
1. On a new line above line 1, type `import time`.
2. On a new line below line 2, inside the loop, type `    time.sleep(0.1)`.
3. The `time.sleep` line must be indented 4 spaces, just like the `print` line above it.

**Why**
Without a delay, the five lines appear instantly. A short pause between each line makes it look like the text is falling down the screen.

**What each new thing means**
- `import`: tells Python to load a library of extra functions.
- `time`: a library that lets the program wait.
- `time.sleep(0.1)`: pauses the program for 0.1 seconds.
- 4 spaces: indentation tells Python the pause belongs inside the loop.

**How to check it**
Run the file. The terminal should show the five lines one at a time, with a small pause between each.

Marked in the code:
    - **Do this**: time.sleep(0.1) (matrix.py, line 3)
    - **Do this**: import time — This is about a line that is not in matrix.py right now. It is marked on its line as soon as the line is there.

Brain ran `python matrix.py` (ended with code 0), to look at the program. Nothing was changed. The last of what it printed:

```
01010101
01010101
01010101
01010101
01010101
```

**Brain:** Right: `import time` is on line 1, and `time.sleep(0.1)` is inside the loop on line 4. The five lines now appear with a pause. That step works.

**What to do**
1. On a new line above line 1, type `import random`.
2. On line 3, replace `"01010101"` inside the `print` with `random.choice("01010101")`.
3. Keep the parentheses and the quotes around the characters.

The new shape of line 3 is:

```python
print(random.choice("01010101"))
```

**Why**
The fixed string always prints the same characters. `random.choice` picks one character from the string at random, so each line looks different, like the Matrix.

**What each new thing means**
- `import random`: loads the `random` library, which has functions for picking things at random.
- `random.choice(...)`: picks one item from the text you give it.
- `"01010101"`: the pool of characters `random.choice` picks from.

**How to check it**
Run the file. Each of the five lines should show a different single character from `0`, `1`, `0`, `1`, `0`, `1`, `0`, `1`.

Marked in the code:
    - **Do this**: import random (matrix.py, line 1)
    - **Do this**: print(random.choice("01010101")) (matrix.py, line 3)

Brain ran `python matrix.py` (ended with code 0), to look at the program. Nothing was changed. The last of what it printed:

```
01010101
01010101
01010101
01010101
01010101
```

**Brain:** Right: `import random` is now on line 1, and the loop still repeats with a pause. What is left is line 4: it still prints the fixed string `"01010101"`. Line 6 is empty, which is harmless.

**What to do**
1. In `matrix.py`, on line 4, change the part inside `print` so it uses `random.choice`.
2. Keep the 4 spaces at the start of the line.
3. The new shape is:

```python
print(random.choice("..."))
```

4. Replace `...` with `01010101`.

**Why**
`import random` lets the program use random choices, but line 4 still prints the same text every time. `random.choice` picks one character from the characters you give it.

**What each new thing means**
- `random.choice`: picks one item from the text you give it.
- `"01010101"`: the characters it can choose from.
- 4 spaces: indentation tells Python that the line is inside the loop.

**How to check it**
Run the file. Each of the five lines should show one random character from `0` or `1`.

Marked in the code:
    - **Do this**: print(random.choice("01010101")) (matrix.py, line 4)

Brain ran `python matrix.py` (ended with code 0), to look at the program. Nothing was changed. The last of what it printed:

```
1
0
1
0
0
```

**Brain:** Right: line 4 now uses `random.choice`, so each line shows a random character. The terminal shows five random characters with a pause. That step works.

**What to do**
1. In `matrix.py`, on line 4, change the `print` line to add green color codes.
2. Keep the 4 spaces at the start of the line.
3. The new shape is:

```python
print("\033[32m" + random.choice("01010101") + "\033[0m")
```

**Why**
The Matrix code is green. Special codes inside the string tell the terminal to change the color of the text that follows them.

**What each new thing means**
- `\033`: the escape character, which tells the terminal to change how text looks.
- `[32m`: after the escape character, this code means "make the text green."
- `[0m`: this code means "go back to normal color."
- `+`: joins text pieces together in Python.

**How to check it**
Run the file. The terminal should show the random characters in green instead of the default color.

Marked in the code:
    - **Do this**: print("\033[32m" + random.choice("01010101") + "\033[0m") (matrix.py, line 4)
    - **Do this**: \033[32m (matrix.py, line 4)
    - **Do this**: \033[0m (matrix.py, line 4)

Brain ran `python matrix.py` (ended with code 0), to look at the program. Nothing was changed. The last of what it printed:

```
1
1
1
1
0
```

**Brain:** Right: `matrix.py` runs and prints five random characters with a pause. The green color codes are on line 4. The empty line 6 is harmless.

**What to do**
1. In `matrix.py`, on line 4, make the printed line have more than one random character.
2. Add two more random-choice pieces before the reset color code.
3. Keep the 4 spaces at the start of the line.

The new shape is:

```python
print("\033[32m" + random.choice("...") + random.choice("...") + "\033[0m")
```

**Why**
One character per line is not very Matrix-like. More random characters in each line make a row of falling code.

**What each new thing means**
- `+`: joins pieces of text together.
- `random.choice("01010101")`: picks one character from the string.
- `\033[32m`: makes the following text green.
- `\033[0m`: returns the text to normal color.

**How to check it**
Run the file. The terminal should show five lines, each with three random characters in green.

Marked in the code:
    - **Do this**: Add two more random-choice pieces (matrix.py, line 4)

Brain ran `python matrix.py` (ended with code 0), to look at the program. Nothing was changed. The last of what it printed:

```
001
100
000
101
111
```

**Brain:** Right: line 4 now prints three random characters, and the terminal shows five lines of three green characters with a pause. That step works. Line 6 is empty, which is harmless.

**What to do**
1. In `matrix.py`, on a new line above line 3, type `chars = "01010101w<>k*+"`.
2. On line 4, replace each `"01010101"` with `chars`.
3. Keep the 4 spaces at the start of line 4.

**Why**
A variable stores the characters once, so you can reuse them and change the look in one place. A wider set of characters makes the rain look more like the Matrix.

**What each new thing means**
- `chars = ...`: creates a variable named `chars` that holds the text.
- `w<>k*+`: extra characters that look like Matrix code.
- `random.choice(chars)`: picks one character from the variable.

**How to check it**
Run the file. Each line should show random characters from the wider set, in green.

Marked in the code:
    - **Do this**: chars = "01010101w<>k*+" (matrix.py, line 3)
    - **Do this**: print("\033[32m" + random.choice(chars) + random.choice(chars) + random.choice(chars) + "\033[0m") (matrix.py, line 4)

Brain ran `python matrix.py` (ended with code 0), to look at the program. Nothing was changed. The last of what it printed:

```
010
111
001
111
100
```

**Brain:** Right: `chars` is now defined on line 2, and the program still runs with a pause. What is left is line 5: it still uses the fixed text `"01010101"` three times instead of the new variable.

**What to do**
1. In `matrix.py`, on line 5, change each `"01010101"` inside `random.choice` to `chars`.
2. There are three of them on that line. Replace all three.
3. Keep the 4 spaces at the start of the line.

**Why**
The variable `chars` holds the wider set of characters. Using it in `random.choice` lets each line pick from that set instead of only `0` and `1`.

**What each new thing means**
- `chars`: the variable you created on line 2.
- `random.choice(chars)`: picks one character from the variable.

**How to check it**
Run the file. Each line should now show random characters from the wider set, including letters and symbols like `w`, `<`, `>`, `k`, `*`, `+`.

Marked in the code:
    - **Do this**: chars (matrix.py, line 5)
    - **Do this**: chars (second) (matrix.py, line 5)
    - **Do this**: chars (third) (matrix.py, line 5)

**matrix.py, as the learner left it:**



```

import random
chars = "01010101w<>k*+"
import time
for _ in range(5):
    print("\033[32m" + random.choice("01010101") + random.choice("01010101") + random.choice("01010101") + "\033[0m")
    time.sleep(0.1)

```
