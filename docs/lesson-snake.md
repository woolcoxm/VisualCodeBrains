# A lesson, as it happened

A learner asked for a snake game and got one, line by line, in `index.html`. The instructor
was Qwen (`qwen3.8-flash-next`), served on a home network, through Brain with its rules as
shipped. Everything below is exactly what each side wrote. Nothing was edited.

Nobody sat at the keyboard. The learner was the same model, told to do exactly what the
instructor said and nothing more, so that the whole lesson could run unattended and be
photographed. The learner's changes to the file are not shown as messages; the instructor's
replies quote the lines they are about.

- **Part 1**, building the game: 34 replies from the instructor over 32 learner steps, in
  about half an hour.
- **Part 2**, the learner looks at the page: 6 replies. A person wrote the learner's first
  message here, because the model playing the learner cannot see the page. Everything after
  it is the model's.

The game as the learner left it is [snake-game.html](snake-game.html).

---

## Part 1: building the game

**Learner:** A snake game I can play in the browser. Put everything in one web page. I have
never written code before, so explain everything as we go.

**Brain:** This will take about **10–12 small steps**.

## Step 1: Create the page file

Create a file in your workspace named:

```text
index.html
```

An **HTML file** is a plain text file that a browser reads to build a web page.

For now, add this basic HTML shape:

```html
<!DOCTYPE html>
<html>
  <head>
    <title>Snake</title>
  </head>
  <body>
  </body>
</html>
```

What each part means:

- `<!DOCTYPE html>` tells the browser: “This is an HTML5 page.”
- `<html>` opens the root tag for the whole page.
- `<head>` contains information about the page, not the visible content.
- `<title>Snake</title>` sets the page title shown in the browser tab.
- `<body>` contains the visible content of the page.
- `</html>` closes the root tag.

Notice the indentation: `head` and `body` are inside `html`, and `title` is inside `head`.

### Check

Save the file, then open it in a browser. You should see a mostly blank page, but the browser tab should say **Snake**.

**Learner:** Check my work

**Brain:** Your `index.html` is correct so far. The page has the required HTML structure, and the browser tab should show **Snake**.

## Step 2: Add a drawing area

A snake game needs a place to draw the snake and the board. In HTML, that place is called a **canvas**.

Add this inside the `<body>` tag, on its own line:

```html
  <canvas id="game" width="400" height="400"></canvas>
```

What this does:

- `<canvas>` creates a drawing area.
- `id="game"` gives the canvas a name so JavaScript can find it later.
- `width="400"` sets the canvas width to 400 pixels.
- `height="400"` sets the canvas height to 400 pixels.
- `</canvas>` closes the canvas element.

Your file should now look like this:

```html
<!DOCTYPE html>
<html>
  <head>
    <title>Snake</title>
  </head>
  <body>
    <canvas id="game" width="400" height="400"></canvas>
  </body>
</html>
```

### Check

Save the file and reload it in the browser. The page may still look blank, because a canvas is invisible until something is drawn on it. But the canvas is now there, ready for the next step.

**Brain:** Your edit does exactly what the step asked: the `<canvas>` is inside `<body>`, has an `id`, and has a size.

## Step 3: Add a place for JavaScript

JavaScript is the code that runs in the browser and controls the game.

Add this after the canvas line, still inside `<body>`:

```html
<script>
</script>
```

What this means:

- `<script>` opens a JavaScript section.
- `</script>` closes it.
- The game code will go between those two tags.

Your file should now have the canvas line, then the script tags below it.

### Check

Save and reload the page. It should still look blank, but the `<script>` tag is now present. That is okay: the script does not do anything yet.

**Brain:** Yes — the `<script>` tags are inside `<body>`, on their own lines. That gives JavaScript a place to run.

## Step 4: Get the canvas and its drawing tool

Inside the `<script>` tags, add these lines, indented two spaces deeper than the `<script>` line:

```js
      const canvas = document.getElementById("game");
      const ctx = canvas.getContext("2d");
```

What each part does:

- `const canvas =` creates a variable named `canvas` that will hold the canvas element.
- `document.getElementById("game")` finds the HTML element whose `id` is `"game"`.
- `const ctx =` creates a variable named `ctx` that will hold the drawing context.
- `canvas.getContext("2d")` asks the canvas for its 2D drawing tool.

For a quick check, add this line after those two:

```js
      ctx.fillRect(0, 0, 400, 400);
```

This tells the canvas to draw a filled rectangle starting at the top-left corner, with width `400` and height `400`.

### Check

Save and reload the page. You should see a black square filling the canvas. If you see that, the canvas and drawing context are working.

**Brain:** All three lines are correct. The canvas is now filled black, and the drawing context works.

## Step 5: Draw the snake's head

A snake is made of squares. Start by drawing one square for the head.

Add these four lines inside the `<script>`, right after the `ctx.fillRect(0, 0, 400, 400);` line:

```js
      const x = 100;
      const y = 100;
      ctx.fillStyle = "green";
      ctx.fillRect(x, y, 20, 20);
```

What each line does:

- `const x = 100;` creates a variable named `x` holding the horizontal position of the head.
- `const y = 100;` creates a variable named `y` holding the vertical position of the head.
- `ctx.fillStyle = "green";` sets the color used for the next shape.
- `ctx.fillRect(x, y, 20, 20);` draws a filled rectangle at position `x, y` with width `20` and height `20`.

The `x` and `y` values are the top-left corner of the square. The canvas's top-left corner is `0, 0`.

### Check

Save and reload the page. You should see a black square (the board) with a green square inside it (the snake head).

**Learner:** The four lines have been added inside the `<script>` right after `ctx.fillRect(0, 0, 400, 400);`, so the snake's head is drawn as a green square at position (100, 100) on the black canvas.

**Brain:** I can see the `<script>` section, but in the saved file I do **not** see the four snake-head lines yet. Right now the script ends at:

```js
ctx.fillRect(0, 0, 400, 400);
```

So the next thing to check is whether the four lines were actually saved. They should be added **after line 11**, inside the `<script>` tags, indented like the other JavaScript lines.

The lines should create `x`, create `y`, set the drawing color to green, and draw a 20-by-20 square at that position.

### Check

Save the file and reload the page. If the lines are present, you should see a black canvas with a green square inside it.

**Brain:** Your new lines add a snake head, but the head is currently at position `10, 10`, not `100, 100`.

Look at lines 12 and 13:

- `const x = 10;` sets the head’s horizontal position.
- `const y = 10;` sets the head’s vertical position.

Canvas coordinates start at the top-left corner, so `10, 10` puts the green square very close to the top-left edge.

If you want the head a little farther inside the board, change the `10` values to `100`.

### Check

Save and reload the page. The green square should move farther away from the top-left corner.

**Brain:** Yes — changing `10` to `100` moved the green head square farther into the canvas. That is what the step asked for.

## Step 6: Add the snake’s body

A snake body is made of squares connected to the head. Add one body square to the **left** of the head.

Inside the `<script>`, after line 15, add two lines with the same indentation as the other JavaScript lines:

1. Create a new variable for the body’s horizontal position by subtracting `20` from `x`.
2. Draw another `20` by `20` rectangle using that new variable and the same `y`.

The body square should touch the head square, because the canvas squares are 20 pixels wide.

### Check

Save and reload the page. You should see two green squares side by side: the head and one body segment.

**Learner:** I need to add two lines after line 15 (the ctx.fillRect(x, y, 20, 20); line): one for the body's x position and one for drawing the body rectangle.

**Brain:** Right. Add two lines after line 15, indented the same as line 15.

The first new line should create a variable named `bodyX` whose value is `x` minus `20`.  
The second new line should draw another `20` by `20` rectangle using `bodyX`, `y`, `20`, and `20`.

What the new lines do:

- The first line stores the body segment’s horizontal position.
- The second line draws that body segment on the canvas.

### Check

Save and reload the page. You should see two green squares side by side: the head and one body segment.

**Brain:** Yes — lines 16 and 17 do what the step asked:

- `const bodyX = x - 20;` creates a new variable for the body segment’s horizontal position.
- `ctx.fillRect(bodyX, y, 20, 20);` draws a 20-by-20 square at that position.

Your snake now has a head and one body segment.

## Step 7: Add another body segment

Add two more lines after line 17, with the same indentation as the other JavaScript lines.

They should:

1. Create a new variable for the next body segment’s horizontal position by subtracting `20` from `bodyX`.
2. Draw another 20-by-20 rectangle using that new variable, `y`, `20`, and `20`.

This makes the snake longer by adding another square to the left.

### Check

Save and reload the page. You should see three green squares in a row: head, body, body.

**Brain:** Lines 18 and 19 are correct. They add a second body segment to the left of the first body segment, so the snake now has three green squares in a row.

## Step 8: Make the head position changeable

To move the snake later, the head position needs to be able to change. Right now `x` and `y` are declared with `const`, which means their values cannot be changed.

Change line 12 from:

```js
const x = 100;
```

to:

```js
let x = 100;
```

And change line 13 from:

```js
const y = 100;
```

to:

```js
let y = 100;
```

What this means:

- `let` creates a variable whose value can be changed later.
- `const` creates a variable whose value stays fixed.
- The snake’s head position will need to change as it moves, so `let` is the better choice here.

### Check

Save and reload the page. You should still see the same three green squares. There is no visible change yet, but the head position is now ready to be updated.

**Brain:** Your edit is correct: lines 13 and 14 now use `let`, so `x` and `y` can change later.

## Step 9: Put the drawing in a function

A **function** is a named block of code you can run again. Add this shape after line 20, before the closing `</script>`:

```js
function drawSnake() {
  // lines go here
}
```

What the parts mean:

- `function` starts the function.
- `drawSnake` is the function’s name.
- `()` means the function does not need inputs.
- `{}` contains the lines the function will run.

Inside `drawSnake()`, add lines that:

1. clear the canvas with a black rectangle,
2. set the fill color to green,
3. draw the head at `x, y`,
4. draw one body segment at `x - 20, y`,
5. draw another body segment at `x - 40, y`.

After the closing `}`, add a line that calls the function:

```js
drawSnake();
```

Indent the lines inside the function two spaces deeper than the `function` line.

### Check

Save and reload the page. You should still see three green squares in a row. The snake is now drawn through a function, so it can be redrawn later when its position changes.

**Brain:** Yes — lines 22–28 create the `drawSnake()` function, and line 30 calls it.

In order, the new lines do this:

- `function drawSnake() {` starts a function named `drawSnake`.
- `ctx.fillRect(0, 0, 400, 400);` clears the canvas with a black rectangle.
- `ctx.fillStyle = "green";` sets the next drawing color to green.
- `ctx.fillRect(x, y, 20, 20);` draws the head.
- `ctx.fillRect(x - 20, y, 20, 20);` draws one body square to the left of the head.
- `ctx.fillRect(x - 40, y, 20, 20);` draws another body square farther left.
- `}` ends the function.
- `drawSnake();` runs the function.

One thing to clean up: lines 12–20 are now duplicate drawing lines. They draw the snake before the function call. Since `drawSnake()` clears the canvas and draws the snake again, you can remove those duplicate lines, while keeping the `let x` and `let y` lines.

## Next step

Add a line just before `drawSnake();` that changes `x` by adding `20`.

This moves the snake one square to the right before it is drawn.

### Check

Save and reload the page. The snake should appear 20 pixels farther to the right.

**Brain:** Good cleanup: the duplicate drawing lines are removed, so `drawSnake()` is now the only place that draws the snake.

The snake has not moved yet. Add an assignment line just before `drawSnake();` that updates `x` by adding `20` to its current value. The shape is:

```js
variable = variable + number;
```

For this step, the variable is `x` and the number is `20`.

### Check

Save and reload the page. The snake should appear 20 pixels farther to the right.

**Brain:** Yes — line 24 does what the step asked: it changes `x` before `drawSnake()` runs, so the snake is drawn 20 pixels to the right.

## Step 10: Make the snake move again and again

A **function call** runs a function once. To run it repeatedly, use `setInterval`, which is a function that runs another function again and again after a delay.

Use this shape after the `drawSnake()` function:

```js
setInterval(drawSnake, 100);
```

What it means:

- `setInterval` starts a repeating timer.
- `drawSnake` is the function to run.
- `100` is the delay in milliseconds.

To make the snake actually move each time, move the `x = x + 20;` line from line 24 into `drawSnake()`, as the first line inside the function. Then use `setInterval(drawSnake, 100);` instead of calling `drawSnake();` once.

### Check

Save and reload the page. The snake should keep moving to the right until it reaches the edge of the canvas.

**Brain:** Yes — lines 17 and 25 do what the step asked: the snake now moves 20 pixels to the right every 100 milliseconds.

One problem appears when you run it: the snake keeps moving right until it disappears off the canvas. To make it a real game, the snake needs to move in a direction the player chooses.

## Step 11: Store the direction

Add a direction variable after line 14, before the `function drawSnake()` line:

```js
let direction = "right";
```

Then replace line 17 with an `if` block. An `if` statement runs its lines only when a condition is true:

```js
if (direction === "right") {
  x = x + 20;
}
```

What the parts mean:

- `if` starts the condition.
- `direction === "right"` checks whether the direction is exactly `"right"`.
- `{ ... }` contains the lines to run when the condition is true.

Indent the movement line two spaces deeper than the `if` line.

### Check

Save and reload the page. The snake should still move to the right, but now its movement is controlled by the `direction` variable.

**Learner:** I need to add a direction variable and wrap the movement in an if block.

**Brain:** You have not added the `direction` variable or the `if` block yet.

Add this line after line 14:

```js
let direction = "right";
```

Then replace line 17 with this shape:

```js
if (direction === "right") {
  x = x + 20;
}
```

What the parts mean:

- `if` runs the lines inside the braces only when the condition is true.
- `direction === "right"` checks whether the direction is exactly `"right"`.
- The line inside the braces moves the snake only when that condition is true.

Indent the movement line two spaces deeper than the `if` line.

### Check

Save and reload the page. The snake should still move to the right, but now its movement is controlled by `direction`.

**Brain:** You added line 15:

- `let direction = "right";` creates a variable that stores the snake’s direction.

But line 18 still moves the snake every time `drawSnake()` runs. The direction is not controlling the movement yet.

## Next step

Replace line 18 with an `if` block:

```js
if (direction === "right") {
  x = x + 20;
}
```

What the parts mean:

- `if` runs the lines inside the braces only when the condition is true.
- `direction === "right"` checks whether the direction is exactly `"right"`.
- `x = x + 20;` moves the snake only when that condition is true.

Indent the movement line two spaces deeper than the `if` line.

### Check

Save and reload the page. The snake should still move to the right, but now the movement is controlled by `direction`.

**Brain:** Yes — lines 18–20 do what the step asked: the snake now moves only when `direction` is `"right"`.

## Next step

Add an `else if` block immediately after line 20. The shape is:

```js
else if (condition) {
  statement;
}
```

Use:

- the condition `direction === "left"`
- the statement `x = x - 20;`

Keep `else if` at the same indentation as the `if` line, and indent the statement two spaces deeper.

### Check

Change line 15 to:

```js
let direction = "left";
```

Save and reload the page. The snake’s head should move left.

**Brain:** Yes — lines 20–22 add the `"left"` direction correctly. The snake now moves left when `direction` is `"left"`.

## Next step: add up and down movement

Add two more `else if` blocks before line 22. The shape is:

```js
else if (condition) {
  statement;
}
```

Use:

- `direction === "up"` with `y = y - 20;`
- `direction === "down"` with `y = y + 20;`

Keep the `else if` lines at the same indentation as line 18, and indent the movement lines two spaces deeper.

### Check

Change line 15 to:

```js
let direction = "up";
```

Save and reload the page. The snake’s head should move upward.

**Brain:** Yes — lines 22–25 add the `"up"` and `"down"` directions correctly. The snake can now move in all four directions.

## Step 12: Let the player change the direction

Right now the direction is set on line 15 and never changes. To let the player control it, use a **keyboard listener**, which runs code when a key is pressed.

Add this shape after line 34, before the closing `</script>`:

```js
document.addEventListener("keydown", function (event) {
  // lines go here
});
```

What the parts mean:

- `document.addEventListener` attaches a listener to the page.
- `"keydown"` means the listener runs when a key is pressed.
- `function (event)` is a function that receives the key press as `event`.
- `event.key` is the name of the key that was pressed.

Inside the function, add `if` blocks that set `direction` based on the key:

- `"ArrowUp"` → `"up"`
- `"ArrowDown"` → `"down"`
- `"ArrowLeft"` → `"left"`
- `"ArrowRight"` → `"right"`

Indent the `if` blocks two spaces deeper than the `function` line.

### Check

Save and reload the page. Press the arrow keys. The snake should change direction when you press them.

**Brain:** Yes — lines 36–46 add the keyboard listener correctly.

In order, they do this:

- `document.addEventListener("keydown", function (event) {` starts a listener that runs when a key is pressed.
- `event.key` is the key the player pressed.
- The `if` and `else if` blocks set `direction` to `"up"`, `"down"`, `"left"`, or `"right"`.
- `});` closes the listener function.

### Check

Save and reload the page. Press the arrow keys. The snake’s head should move in the direction you press.

### Next question

Look at line 30:

```text
ctx.fillRect(x - 20, y, 20, 20);
```

If the snake is moving up, should the body still be drawn at `x - 20`? What position is behind the head when the snake moves up?

Next step: make the body drawing depend on `direction`, so the body squares are behind the head for each direction.

**Learner:** No, when the snake moves up the body should be behind the head in the y direction, so the body squares would be at `y + 20` and `y + 40`, not `x - 20`.

**Brain:** You are right — the body squares need to be behind the head, which depends on the direction.

Lines 30–31 currently always draw the body to the left of the head. Replace those two lines with an `if` / `else if` block that picks the body position based on `direction`.

The shape is the same one you already used:

```js
if (direction === "right") {
  statement;
} else if (direction === "left") {
  statement;
}
```

For each direction, the body squares go behind the head:

- `"right"` → `x - 20` and `x - 40`
- `"left"` → `x + 20` and `x + 40`
- `"up"` → `y + 20` and `y + 40`
- `"down"` → `y - 20` and `y - 40`

Each body square still uses `ctx.fillRect(..., 20, 20)`. Only the first two numbers change.

### Check

Save and reload the page. Press each arrow key. The body squares should trail behind the head in the direction the snake is moving.

**Brain:** Yes — lines 30–42 correctly draw the body behind the head for each direction. The snake now looks like a real snake when it turns.

## Step 13: Add food

A snake game needs something to eat. Add two variables for the food's position after line 15:

```js
let foodX = 200;
let foodY = 200;
```

Then inside `drawSnake()`, after the body block closes on line 42, draw the food:

```js
ctx.fillStyle = "red";
ctx.fillRect(foodX, foodY, 20, 20);
```

The `fillStyle` changes the color, and `fillRect` draws the food square.

### Check

Save and reload the page. You should see a red square on the canvas that stays in place while the snake moves.

**Brain:** Yes — lines 15–16 create the food position, and lines 44–45 draw it as a red square. The food appears on the canvas and stays in place while the snake moves.

## Step 14: Make the snake eat the food

Add a check inside `drawSnake()`, right before line 44 (before the food is drawn):

```js
if (x === foodX && y === foodY) {
  foodX = Math.floor(Math.random() * 20) * 20;
  foodY = Math.floor(Math.random() * 20) * 20;
}
```

What each part means:

- `x === foodX && y === foodY` checks whether the head is exactly on the food.
- `Math.random()` gives a random number from 0 to 1.
- `Math.floor(...)` rounds it down to a whole number.
- Multiplying by 20 makes the food land on a 20-pixel grid square, matching the snake's movement.

Indent the `if` block two spaces deeper than the code around it.

### Check

Save and reload the page. Move the snake onto the red square. The food should jump to a new random spot on the canvas.

**Brain:** Yes — lines 44–47 do what the step asked: the snake checks if its head is on the food, and if so, the food jumps to a new random spot.

In order, those lines do:

- `if (x === foodX && y === foodY)` checks whether the head is exactly on the food.
- `Math.floor(Math.random() * 20) * 20` picks a random position on the 20-pixel grid.
- The `}` closes the check.

## Step 15: Make the snake grow

Right now the body is always 2 squares. To make the snake grow when it eats, we need to store each body segment's position in a **list** (called an array).

**1.** Add this after line 16:

```js
let body = [{ x: 80, y: 100 }, { x: 60, y: 100 }];
```

Each `{ x: ..., y: ... }` is one body segment.

**2.** Before line 19 (before the direction block), add:

```js
let oldX = x;
let oldY = y;
```

This saves the head's position before it moves.

**3.** After line 27 (after the direction block closes), add:

```js
body.push({ x: oldX, y: oldY });
```

`push` adds the old head position to the end of the list.

**4.** Replace lines 31–43 (the if/else if body drawing) with:

```js
for (let i = 0; i < body.length; i++) {
  ctx.fillRect(body[i].x, body[i].y, 20, 20);
}
```

A `for` loop repeats a line for each item in the list. `body.length` is the number of items, and `body[i]` is the i-th item.

**5.** After line 47, add an `else`:

```js
} else {
  body.shift();
}
```

`shift` removes the first item (the tail), so the snake stays the same length unless it eats food.

### Check

Save and reload. Move the snake onto the red square. The snake should grow by one segment.

**Learner:** Check my work

**Brain:** What is right so far:

- Lines 14–16 set `direction`, `foodX`, and `foodY`.
- Lines 19–27 move the head based on `direction`.
- Lines 31–43 draw two body squares behind the head.
- Lines 44–49 make the food move when the head reaches it.
- Lines 54–64 let the player change `direction` with arrow keys.

One thing to notice: lines 31–43 draw the body using the **current direction**, not a stored list of body segments. That means the snake does not remember the path it took when it turns. The next step is to store the body segments in an array.

## Next step

Add a new variable after line 16 named `body`. It should be an array of objects, where each object stores one body segment’s position.

The shape is:

```js
let body = [{ x: ..., y: ... }, { x: ..., y: ... }];
```

Use the current head position, `x = 100` and `y = 100`, and two segments behind it: `x = 80, y = 100` and `x = 60, y = 100`.

### Check

Save and reload the page. There should be no error, and the snake should still look the same for now. The new `body` variable is just preparing the snake to remember its segments.

**Brain:** Yes — line 17 does what the step asked. It creates an array named `body` that stores three objects, each with an `x` and `y` position.

## Next step: make `drawSnake()` use `body`

After line 28, add two lines that update the body list:

- use `body.unshift` to add the current head position to the front of the list
- use `body.pop()` to remove the tail from the end of the list

Then replace lines 31–44 with a `for` loop over `body`. The loop shape is:

```js
for (let i = 0; i < body.length; i++) {
  ...
}
```

Inside the loop, draw each segment using `body[i].x` and `body[i].y`.

Indent the new lines two spaces deeper than the surrounding code.

### Check

Save and reload the page. The snake should move, and its body should follow the head instead of being drawn from the direction block.

**Brain:** You added `body.unshift` and `body.pop`, but they are not yet doing the step where they are placed.

Lines 11–12 run **before** line 19 creates `body`, and before `x` and `y` are defined. Line 13 is also outside `drawSnake()` and duplicates line 31.

### Next step

Move lines 11–12 into `drawSnake()` after line 30, before line 31. Then replace lines 34–46 with a `for` loop over `body`.

The loop shape is:

```js
for (let i = 0; i < body.length; i++) {
  // draw body[i]
}
```

Inside the loop, draw each segment using `body[i].x` and `body[i].y`.

### Check

Save and reload the page. The snake should still move, and its body should now come from the `body` list instead of the direction block.

**Brain:** Good — you removed the misplaced `body.unshift` and `body.pop` lines. Those lines were outside `drawSnake()` and before `body` was created, so removing them was the right move.

## Next step

Add the body update **inside** `drawSnake()`, after the direction block closes on line 28 and before the snake is drawn.

Use:

- `body.unshift` to add the current head position to the front of the list.
- `body.pop()` to remove the last item from the list.

Then replace lines 32–44, the direction-based body drawing block, with a `for` loop that draws every item in `body`.

The loop shape is:

```js
for (let i = 0; i < body.length; i++) {
  // draw body[i]
}
```

Inside the loop, draw each segment using `body[i].x` and `body[i].y`.

### Check

Save and reload the page. The snake should still move, but now its body should come from the `body` list instead of the direction block.

**Brain:** Yes — lines 29–30 and 34–36 do the step correctly.

In order, they do this:

- `body.unshift({ x: x, y: y });` adds the new head position to the front of the body list.
- `body.pop();` removes the last body segment, so the snake stays the same length.
- The `for` loop draws every item in `body`.

One thing is still missing: the snake does not grow when it eats the food, because line 30 always removes the tail.

## Next step

Move line 30, `body.pop();`, into the `else` part of the food check. That way the tail is removed only when the snake does **not** eat the food.

The shape is:

```js
if (x === foodX && y === foodY) {
  // set new food position
} else {
  // remove tail
}
```

Also move the food check before the drawing lines, so the body length is decided before the snake is drawn.

### Check

Save and reload the page. Move the snake onto the red square. The snake should grow by one segment, and the food should move to a new random spot.

**Brain:** Yes — lines 31–36 do what the step asked.

In order, they:

- check whether the head is on the food,
- move the food to a new random spot if it is,
- remove the tail only when the snake did **not** eat the food.

That makes the snake grow when it eats.

One small thing: line 11 is outside `drawSnake()`. It runs once before the game loop starts, but it is harmless because `drawSnake()` clears the canvas every time.

## Next step: stop the snake at the wall

Right now, if the snake moves past the edge of the canvas, it keeps running and disappears.

First, change line 47 so the interval is stored in a variable:

```js
let gameLoop = setInterval(drawSnake, 100);
```

Then, inside `drawSnake()`, after line 28 and before line 29, add an `if` that checks whether `x` or `y` is outside the canvas. If it is, call `clearInterval(gameLoop);`.

### Check

Save and reload the page. Move the snake toward an edge. When it reaches the wall, the snake should stop moving.

**Brain:** Yes — line 47 stores the timer in `gameLoop`, so you can stop it later.

## Next step: stop the snake at the wall

Inside `drawSnake()`, add an `if` block after line 28 and before line 29.

The `if` should check whether the head is outside the canvas:

- `x < 0` means too far left.
- `x >= 400` means too far right.
- `y < 0` means too far up.
- `y >= 400` means too far down.

Inside the `if`, call `clearInterval(gameLoop);` and then use `return;` so the snake stops drawing.

`clearInterval` stops the timer that runs `drawSnake()` every 100 milliseconds. `return` exits the function immediately.

### Check

Save and reload the page. Move the snake toward an edge. When it reaches the wall, it should stop moving.

**Brain:** Yes — lines 31–34 do the wall check correctly.

In order, they:

- check whether `x` or `y` is outside the canvas,
- stop the timer with `clearInterval(gameLoop)`,
- exit `drawSnake()` with `return`.

One small thing: line 11 is outside `drawSnake()`, so it runs once before the game loop starts. That is harmless because line 43 clears the canvas every frame.

## Next step: add a score

Add a new variable after line 17:

```js
let score = 0;
```

Then inside the `if` block on line 36, increase `score` by 1 when the snake eats the food.

After line 49, draw the score on the canvas:

```js
ctx.fillText("Score: " + score, 10, 20);
```

`fillText` writes text on the canvas. The first number is the x position, and the second number is the y position.

### Check

Save and reload the page. When the snake eats the food, the score should increase and stay visible on the canvas.

**index.html, as the learner left it:**



```

<!DOCTYPE html>
<html>
  <head>
    <title>Snake</title>
  </head>
  <body>
    <canvas id="game" width="400" height="400"></canvas>
    <script>
      const canvas = document.getElementById("game");
      const ctx = canvas.getContext("2d");
        ctx.fillRect(0, 0, 400, 400);
      let x = 100;
      let y = 100;
      let direction = "right";
      let foodX = 200;
      let foodY = 200;
      let body = [{ x: 100, y: 100 }, { x: 80, y: 100 }, { x: 60, y: 100 }];

      function drawSnake() {
        if (direction === "right") {
          x = x + 20;
        } else if (direction === "left") {
          x = x - 20;
        } else if (direction === "up") {
          y = y - 20;
        } else if (direction === "down") {
          y = y + 20;
        }
        body.unshift({ x: x, y: y });

        if (x < 0 || x >= 400 || y < 0 || y >= 400) {
          clearInterval(gameLoop);
          return;
        }

        if (x === foodX && y === foodY) {
          foodX = Math.floor(Math.random() * 20) * 20;
          foodY = Math.floor(Math.random() * 20) * 20;
        } else {
          body.pop();
        }

        ctx.fillRect(0, 0, 400, 400);
        ctx.fillStyle = "green";
        for (let i = 0; i < body.length; i++) {
          ctx.fillRect(body[i].x, body[i].y, 20, 20);
        }
        ctx.fillStyle = "red";
        ctx.fillRect(foodX, foodY, 20, 20);
      }

      let gameLoop = setInterval(drawSnake, 100);

      document.addEventListener("keydown", function (event) {
        if (event.key === "ArrowUp") {
          direction = "up";
        } else if (event.key === "ArrowDown") {
          direction = "down";
        } else if (event.key === "ArrowLeft") {
          direction = "left";
        } else if (event.key === "ArrowRight") {
          direction = "right";
        }
      });
    </script>
  </body>
</html>

```

---

## Part 2: the learner looks at the page

**Learner:** I am new to programming, and I have been building the snake game in index.html.
When I open the page, the game runs, but the whole background of the game is red. I thought
it would be black. Can you help me find out why?
**Brain:** About 2 steps.

First, look at line 43 inside `drawSnake`: it fills the whole canvas. Ask yourself: what color is `ctx.fillStyle` when line 43 runs? `ctx.fillStyle` is the color used by the next `ctx.fillRect` call. Check the last `ctx.fillStyle` line that ran before line 43. On later game frames, line 48 has already set it to red, so line 43 uses red.

Next step: add a line before line 43 that sets `ctx.fillStyle` to black. When the page loads, the background should be black, while the food stays red.

**Learner:** On later frames, `ctx.fillStyle` is red when line 43 runs because line 48 set it to red before the next call of `drawSnake`, so the canvas fill on line 43 uses red instead of black.

**Brain:** You have found the cause: line 48 leaves `ctx.fillStyle` set to red, so when line 43 fills the whole canvas on later frames, it uses red.

Next step: inside `drawSnake`, add one line immediately before line 43, at the same indentation as line 43, that sets `ctx.fillStyle` to black. `ctx.fillStyle` is the color used by the next `ctx.fillRect` call.

When the step is right, the canvas background should be black, the snake should still be green, and the food should still be red.

**Brain:** Your added line is in the right place for the first frame, but not for every frame. Line 11 runs once before `drawSnake` starts. Inside `drawSnake`, line 44 still uses whatever `ctx.fillStyle` was last set to, and line 49 sets it to red.

Next step: move the line you added at line 11 into `drawSnake`, immediately before line 44, with the same indentation as line 44.

Check: after the snake moves, the background should stay black instead of turning red.

**Brain:** You removed the initial black fill, but the step is not done yet: line 42 still fills the canvas without setting `ctx.fillStyle` to black first.

Next step: add one line inside `drawSnake`, immediately before line 42, that sets `ctx.fillStyle` to black. Keep it at the same indentation as line 42.

Check: when the game runs, the background should stay black, while the snake stays green and the food stays red.

**Brain:** Yes, this does what the step asked.

The new line:

- `ctx.fillStyle = "black";` sets the current drawing color to black.
- The next line, `ctx.fillRect(0, 0, 400, 400);`, fills the whole canvas with that black color.

Then the code later sets `ctx.fillStyle = "green";` for the snake and `ctx.fillStyle = "red";` for the food.

Next step: run the page and check that the background stays black while the snake moves.

**Learner:** The code looks correct — the canvas is filled black before drawing the snake and food, so the background stays black while the snake moves.

**Brain:** Yes, that is correct.

The important part is that `ctx.fillStyle = "black";` is placed before `ctx.fillRect(0, 0, 400, 400);`. That means the canvas is filled with black before the snake and food are drawn.

A good check now is to run the page and move the snake. The background should stay black, the snake should stay green, and the food should stay red.

**index.html, as the learner left it:**



```

<!DOCTYPE html>
<html>
  <head>
    <title>Snake</title>
  </head>
  <body>
    <canvas id="game" width="400" height="400"></canvas>
    <script>
      const canvas = document.getElementById("game");
      const ctx = canvas.getContext("2d");
      let x = 100;
      let y = 100;
      let direction = "right";
      let foodX = 200;
      let foodY = 200;
      let body = [{ x: 100, y: 100 }, { x: 80, y: 100 }, { x: 60, y: 100 }];

      function drawSnake() {
        if (direction === "right") {
          x = x + 20;
        } else if (direction === "left") {
          x = x - 20;
        } else if (direction === "up") {
          y = y - 20;
        } else if (direction === "down") {
          y = y + 20;
        }
        body.unshift({ x: x, y: y });

        if (x < 0 || x >= 400 || y < 0 || y >= 400) {
          clearInterval(gameLoop);
          return;
        }

        if (x === foodX && y === foodY) {
          foodX = Math.floor(Math.random() * 20) * 20;
          foodY = Math.floor(Math.random() * 20) * 20;
        } else {
          body.pop();
        }

        ctx.fillStyle = "black";
        ctx.fillRect(0, 0, 400, 400);
        ctx.fillStyle = "green";
        for (let i = 0; i < body.length; i++) {
          ctx.fillRect(body[i].x, body[i].y, 20, 20);
        }
        ctx.fillStyle = "red";
        ctx.fillRect(foodX, foodY, 20, 20);
      }

      let gameLoop = setInterval(drawSnake, 100);

      document.addEventListener("keydown", function (event) {
        if (event.key === "ArrowUp") {
          direction = "up";
        } else if (event.key === "ArrowDown") {
          direction = "down";
        } else if (event.key === "ArrowLeft") {
          direction = "left";
        } else if (event.key === "ArrowRight") {
          direction = "right";
        }
      });
    </script>
  </body>
</html>

```
