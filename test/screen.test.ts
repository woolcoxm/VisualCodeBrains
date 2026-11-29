import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colorOf, Screen, screenPage, stripAnsi } from '../src/instructor/screen';

test('what a program prints line by line is the screen, line by line', () => {
  assert.equal(Screen.of('hello\r\nworld').text(), 'hello\nworld');
  // A carriage return without a new line goes back to the start of the row, as when a count is redrawn.
  assert.equal(Screen.of('count: 1\rcount: 2').text(), 'count: 2');
  assert.equal(Screen.of('abc\bX').text(), 'abX');
  assert.equal(Screen.of('a\tb').text(), 'a       b');
});

test('a game that moves the cursor about comes out as the screen it drew, with its colors kept for the picture', () => {
  const frame = [
    '\u001b[2J\u001b[?25l',
    '\u001b[1;1H+----+',
    '\u001b[2;1H|    |',
    '\u001b[3;1H|  \u001b[32m██\u001b[0m |',
    '\u001b[4;1H| \u001b[41m \u001b[0m   |',
    '\u001b[5;1H+----+',
  ].join('');
  const screen = Screen.of(frame, 20, 8);
  assert.equal(screen.text(), ['+----+', '|    |', '|  ██ |', '|     |', '+----+'].join('\n'));
  assert.equal(screen.cursorVisible, false, 'the program hid the cursor, and it is not part of the picture');
  const html = screen.html();
  assert.match(html, /color:#0dbc79">██<\/span>/, 'the snake is the terminal\'s green');
  assert.doesNotMatch(html, /\u001b/, 'no instruction to the terminal is left in the page');
});

test('a later frame overwrites the one before, wherever the cursor was put', () => {
  const screen = new Screen(10, 3);
  screen.write('\u001b[2;3Habcdef');
  screen.write('\u001b[2;4HXY');
  assert.equal(screen.text(), '\n  aXYdef', 'the two new characters replace the two they were put over');
  // Erasing the line from the cursor (here the "d"), and then the whole line.
  screen.write('\u001b[2;6H\u001b[K');
  assert.equal(screen.text(), '\n  aXY');
  screen.write('\u001b[2;1H\u001b[2K');
  assert.equal(screen.text(), '');
});

test('lines that go past the bottom of the screen push the first ones off it', () => {
  const printed = Array.from({ length: 30 }, (_, index) => `line ${index + 1}`).join('\r\n');
  const screen = Screen.of(printed, 20, 24);
  const lines = screen.text().split('\n');
  assert.equal(lines.length, 24);
  assert.equal(lines[0], 'line 7');
  assert.equal(lines[23], 'line 30');
  // A program that takes over the whole screen starts from clear.
  const taken = Screen.of(`${printed}\u001b[?1049h\u001b[Hfresh`, 20, 24);
  assert.equal(taken.text(), 'fresh');
});

test('the terminal colors have numbers a page can draw with, from the sixteen to the 256', () => {
  assert.equal(colorOf(0), '#000000');
  assert.equal(colorOf(10), '#23d18b');
  assert.equal(colorOf(196), '#ff0000');
  assert.equal(colorOf(255), '#eeeeee');
  const screen = Screen.of('\u001b[1;31;44mbold red on blue\u001b[0m plain \u001b[38;5;196mred\u001b[0m \u001b[38;2;250;20;20mtrue red');
  const html = screen.html();
  assert.match(html, /style="color:#cd3131;background:#2472c8;font-weight:700">bold red on blue</);
  assert.match(html, /style="color:#ff0000">red</);
  assert.match(html, /> plain </, 'the colors were put back for what came after');
  // Reversed colors swap ink and paper.
  assert.match(Screen.of('\u001b[7mx').html(), /style="color:#1e1e1e;background:#cccccc">x</);
});

test('the page for the photograph holds the screen and nothing else, in letters large enough to read', () => {
  // The letters are sized to what is on the screen, not to the screen's full width, and that is at most 30 pixels.
  const sparse = screenPage(Screen.of('\u001b[5;5H\u001b[32mO\u001b[0m', 200, 60));
  assert.match(sparse, /^<!DOCTYPE html>/);
  assert.match(sparse, /background:#1e1e1e;color:#cccccc;white-space:pre;font:30px\/39px Consolas/);
  assert.match(sparse, /<span style="color:#0dbc79">O<\/span>/);
  const full = screenPage(Screen.of(`\u001b[1;1H${'x'.repeat(80)}\n\u001b[2;1Hy`, 200, 60));
  assert.match(full, /font:21px\/27px Consolas/);
  // A screen wider than any picture can show in full gets letters that still fit it.
  const wide = new Screen(200, 60);
  wide.write('x'.repeat(180));
  assert.match(screenPage(wide), /font:9px\/12px/);
});

test('what a program printed can be read without the instructions to the terminal', () => {
  const printed = '\u001b[2Jmain.cpp(7): error C2065: "\u001b[31;1mx\u001b[0m": undeclared identifier\r\n\u001b]0;C:\\prog\u0007done\u001b[?25l\r\n';
  assert.equal(stripAnsi(printed), 'main.cpp(7): error C2065: "x": undeclared identifier\ndone\n');
  assert.equal(stripAnsi('plain'), 'plain');
});
