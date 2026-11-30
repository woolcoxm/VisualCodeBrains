import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HintCard, StepCard } from '../src/contract/chat';
import { hintButton, renderChatItem, renderChatMarkdown, renderChatPage, renderPlan, renderStep } from '../src/display/chat/chatHtml';
import { CHAT_CSS } from '../src/display/chat/chatCss';

const reply = (id: string, text: string, state: 'done' | 'streaming' | 'stopped' | 'failed' = 'done', hints: HintCard[] = [], error?: string) =>
  ({ id, kind: 'teacher' as const, text, hints, state, error });

test('whatever the model writes is shown as text, never as part of the page', () => {
  const html = renderChatItem(reply('m1', 'Hi <script>alert(1)</script> **bold** `code` <img src=x onerror=alert(2)>'));
  assert.doesNotMatch(html, /<script>|<img/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<code>code<\/code>/);
  const learner = renderChatItem({ id: 'm2', kind: 'learner', text: 'a < b\nclick & run', action: false });
  assert.match(learner, /a &lt; b\nclick &amp; run/);
});

test('a command in a code block comes out as a block, and lists as lists', () => {
  assert.equal(
    renderChatMarkdown('Run this:\n```sh\nnode app.js\n```\nthen tell me.'),
    '<p>Run this:</p><pre class="code-block"><code>node app.js</code></pre><p>then tell me.</p>',
  );
  assert.equal(renderChatMarkdown('- one\n- two **or** three'), '<ul><li>one</li><li>two <strong>or</strong> three</li></ul>');
  assert.equal(renderChatMarkdown('1. first\n2) second'), '<ol><li>first</li><li>second</li></ol>');
  assert.equal(renderChatMarkdown('first\nsecond'), '<p>first<br>second</p>');
  // A heading is a title, not a line that starts with hashes; hashes with no title are plain text.
  assert.equal(renderChatMarkdown('### Step 1: the page\n\nCreate it.'), '<h4>Step 1: the page</h4><p>Create it.</p>');
  assert.equal(renderChatMarkdown('## **Check**\n#### Again'), '<h4><strong>Check</strong></h4><h4>Again</h4>');
  assert.equal(renderChatMarkdown('#\n- plain, since neither whole block is one thing'), '<p>#<br>- plain, since neither whole block is one thing</p>');
});

test('a placed hint is a card that names the change, says where it goes, and offers a way to the line and to see it', () => {
  const html = renderChatItem(reply('m1', 'Look here.', 'done', [{
    id: 'hint-1', kind: 'bug', title: 'Delete the - 1', body: 'The loop stops one item early.', file: 'sample/todo.js', line: 38, where: 'on',
  }]));
  assert.match(html, /data-id="m1" data-state="done"/);
  assert.match(html, /<div class="card" data-kind="bug">/);
  assert.match(html, /<span class="card-kind">Fix this<\/span><span class="card-place" title="sample\/todo.js">todo\.js<\/span>/);
  assert.match(html, /<div class="card-title">Delete the - 1<\/div>/);
  assert.match(html, /<div class="card-body"><p>The loop stops one item early\.<\/p><\/div>/);
  assert.match(html, /data-action="open" data-file="sample\/todo.js" data-line="38">Go to line 38<\/button>/);
  assert.match(html, /data-action="focus" data-hint="hint-1">Show me<\/button>/);
  assert.doesNotMatch(html, /text-transform|[\u{1F300}-\u{1FAFF}]/u, 'no capitals, no little pictures: plain words name the kind');
});

test('under every reply that asks for something to be done, Brain itself says what to press next', () => {
  const toDo = [{ id: 'hint-1', kind: 'task' as const, title: 'x', body: '', file: 'a.js', line: 3, where: 'on' as const }];
  assert.match(renderChatItem(reply('m1', 'Step 2.', 'done', toDo)),
    /When you have done this, press <b>Check my work<\/b>\. Stuck\? Press <b>I need a hint<\/b>\./);
  // An instructor that has just said so itself is not repeated: only the way out when stuck is added.
  assert.match(renderChatItem(reply('m1', 'Type it. When you have done this, press Check my work.', 'done', toDo)),
    /<div class="what-next">Stuck\? Press <b>I need a hint<\/b>\.<\/div>/);
  assert.doesNotMatch(renderChatItem(reply('m1', 'Type it. When you have done this, press Check my work.', 'done', toDo)), /what-next">When you have done this/);
  // Not under a reply that only explains, that is still arriving, or that has nothing to point at.
  assert.doesNotMatch(renderChatItem(reply('m1', 'A thought.', 'done', [{ ...toDo[0], kind: 'explain' }])), /Check my work/);
  assert.doesNotMatch(renderChatItem(reply('m1', 'On its way', 'streaming', toDo)), /When you have done this/);
});

test('a run of the program is told in plain words, including that the open files were saved', () => {
  const html = renderChatItem({ id: 'm3', kind: 'run', saved: true, steps: [{ command: 'python matrix.py', exitCode: 0 }, { command: 'python game.py', stopped: true }, { command: 'cl /EHsc x.cpp', exitCode: 2 }], output: 'hello' });
  assert.match(html, /Ran your program to look at it<\/b><span class="quiet">your open files were saved first; nothing else was changed<\/span>/);
  assert.match(html, /<code>python matrix\.py<\/code><span class="how">ran without an error<\/span>/);
  assert.match(html, /<code>python game\.py<\/code><span class="how">stopped after a few seconds, as planned<\/span>/);
  assert.match(html, /<code>cl \/EHsc x\.cpp<\/code><span class="how">stopped with an error \(code 2\)<\/span>/);
  assert.match(html, /<pre class="run-output">hello<\/pre>/);
});

test('the steps of the project are a list with the step in hand marked, and the rest counted', () => {
  const html = renderPlan({ steps: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], done: 4 });
  assert.match(html, /<b>Your project<\/b><span class="quiet">Step 5 of 10<\/span>/);
  assert.match(html, /<li class="done"><span class="mark">&\#10003;<\/span>three<\/li>/);
  assert.match(html, /<li class="now"><span class="mark">&\#9679;<\/span>five<\/li>/);
  assert.match(html, /<li class="more">2 steps done before these<\/li>/);
  assert.match(html, /<li class="more">1 more step after this<\/li>/);
  assert.doesNotMatch(html, /one<\/li>|ten<\/li>/, 'far-off steps are counted, not listed');
  assert.match(renderPlan({ steps: ['one', 'two'], done: 2 }), /<b>Your project<\/b><span class="quiet">Finished<\/span>/);
  assert.equal(renderPlan(undefined), '');
});

test('the button that asks for a hint is named by how much of one has been given, and buttons that need a step start switched off', () => {
  assert.deepEqual([0, 1, 2, 3].map(hintButton), ['I need a hint', 'A clearer hint', 'Tell me exactly what to change', 'Tell me exactly what to change']);
  const html = renderChatPage({ css: CHAT_CSS, client: '' });
  assert.match(html, /<button class="btn" data-action="next" disabled>Next step<\/button>/);
  assert.match(html, /<button class="btn hint" data-action="hint" disabled>I need a hint<\/button>/);
  assert.match(html, /<section class="project open" id="project" hidden><\/section>/);
  // What the learner is to do now sits above the conversation, and starts empty.
  assert.match(html, /<section class="step" id="step" hidden><\/section>/);
  assert.match(html, /placeholder="Type what you want to build, then press Enter"/);
});

test('the step in hand is shown whole at the top of the panel, with the instruction as written and a way to each place', () => {
  const card: StepCard = {
    title: 'Step 4 of 25: the function left',
    body: '1. main.cpp: click just in front of the word `int` on the WinMain line (line 2) and press **Enter** once.\n2. Type these lines there:\n\n```cpp\nLRESULT CALLBACK WindowProc()\n{\n}\n```',
    places: [{ id: 'hint-4', kind: 'task', file: 'main.cpp', title: 'WindowProc', where: 'above', line: 2 }],
  };
  const html = renderStep(card);
  assert.match(html, /<span class="kicker">Now do this<\/span><h3>Step 4 of 25: the function left<\/h3>/);
  assert.match(html, /<ol><li>main\.cpp: click just in front of the word <code>int<\/code>[^<]*<strong>Enter<\/strong> once\.<\/li>/);
  // The lines to type, each on a numbered row of its own, so that one which wraps is not taken for two.
  assert.match(html, /<div class="code-rows"><div class="cl"><span class="no">1<\/span><span class="tx">LRESULT CALLBACK WindowProc\(\)<\/span><\/div><div class="cl"><span class="no">2<\/span><span class="tx">{<\/span><\/div><div class="cl"><span class="no">3<\/span><span class="tx">}<\/span><\/div><\/div>/);
  assert.match(html, /<button class="place" data-action="goto" data-hint="hint-4"[^>]*><span class="number"><\/span><span class="sign" data-kind="task">▲<\/span><span class="where">main\.cpp · line 2<\/span><span class="how">new lines go above it<\/span><\/button>/);
  assert.match(html, /When you have done this, press <b>Check my work<\/b>\./);
  // A place whose file is not there yet cannot be gone to, says so, and says how to make the file.
  const waiting = renderStep({ ...card, places: [{ id: 'w', kind: 'task', file: 'src/new.js', title: 'new.js', newFile: true }] });
  assert.match(waiting, /<button class="place"[^>]* disabled><span class="number"><\/span><span class="sign" data-kind="task">◦<\/span><span class="where">the file new\.js is not there yet<\/span><span class="how">To make it: [^<]*Explorer icon/);
  // With several places, each is numbered.
  const two = renderStep({ ...card, places: [card.places[0] as StepCard['places'][number], { id: 'hint-5', kind: 'bug', file: 'main.cpp', title: 'The brace', where: 'on', line: 13 }] });
  assert.match(two, /<span class="number">2<\/span><span class="sign" data-kind="bug">●<\/span><span class="where">main\.cpp · line 13<\/span><span class="how">change this line<\/span>/);
  // The plan folds under its heading.
  assert.match(renderPlan({ steps: ['one', 'two'], done: 1 }), /<button class="link plan-toggle" data-action="toggle-plan"/);
});

test('a hint waiting for its file or line says so in plain words, keeps its instruction, and offers nothing to click', () => {
  const html = renderChatItem(reply('m1', 'Make a new file.', 'done', [
    { id: 'hint-2', kind: 'task', title: 'storage.js', body: 'In the file list on the left, choose New File.', file: 'storage.js', newFile: true },
    { id: 'hint-3', kind: 'task', title: 'render()', body: 'Under the loop.', file: 'a.js', reason: 'This is about a line that is not in a.js right now.' },
  ]));
  // The instructor has said how to make the file here, so Brain does not say it again.
  assert.match(html, /The hint appears inside the file once it is there\./);
  assert.doesNotMatch(html, /Explorer icon/);
  assert.match(html, /In the file list on the left, choose New File\./);
  assert.match(html, /This is about a line that is not in a\.js right now\./);
  assert.doesNotMatch(html, /data-action="(open|focus)"/);
  // When the instructor has not said how, Brain does.
  const silent = renderChatItem(reply('m1', 'Make a new file.', 'done', [{ id: 'hint-2', kind: 'task', title: 'storage.js', body: 'Make it.', file: 'storage.js', newFile: true }]));
  assert.match(silent, /click the Explorer icon \(two sheets of paper\), then choose <b>New File\.\.\.<\/b>/);
});

test('a reply that is still arriving, was stopped, or failed says which', () => {
  assert.match(renderChatItem(reply('m1', '', 'streaming')), /Thinking/);
  assert.match(renderChatItem(reply('m1', 'Half a rep', 'stopped')), /Stopped\./);
  assert.match(renderChatItem(reply('m1', '', 'failed', [], 'No model.')), /class="problem">No model\.</);
  assert.match(renderChatItem({ id: 'm0', kind: 'learner', text: 'Check my work', action: true }), /class="msg learner action"/);
});

test('the model\'s thinking is shown live while it goes on, and folded into a line once the answer begins', () => {
  const thinking = { text: 'Line 48 <sets> the color.\nSo the fill is red.', ms: 36_000 };
  const live = renderChatItem({ ...reply('m1', '', 'streaming'), thought: thinking });
  assert.match(live, /class="thought live"/);
  assert.match(live, /Thinking <span class="quiet">36 seconds so far<\/span>/);
  assert.match(live, /Line 48 &lt;sets&gt; the color\./, 'shown as text, never as part of the page');
  assert.doesNotMatch(live, /Thinking&hellip;/, 'the waiting sign gives way to the real thing');

  const begun = renderChatItem({ ...reply('m1', 'Look near the end.', 'streaming'), thought: thinking });
  assert.match(begun, /<details class="thought"><summary>Thought for 36 seconds before answering<\/summary>/);
  assert.match(begun, /So the fill is red\./, 'all of it is there to be opened');
  assert.equal((begun.match(/<details[^>]*open/) ?? []).length, 0, 'folded, not open, so that it does not push the answer down');

  const done = renderChatItem({ ...reply('m1', 'Look near the end.', 'done'), thought: { text: 'Brief.', ms: 400 } });
  assert.match(done, /Thought for under a second before answering/);
  // With no answer, the failure says enough; with no thinking, nothing is said about it.
  assert.doesNotMatch(renderChatItem({ ...reply('m1', '', 'failed', [], 'No model.'), thought: thinking }), /thought/);
  assert.doesNotMatch(renderChatItem(reply('m1', '', 'streaming')), /thought/i);
});

test('a picture the learner sent is shown from inside the panel, and nothing from anywhere else is shown as one', () => {
  const html = renderChatItem({ id: 'm1', kind: 'learner', text: 'Why is it red?', action: false, picture: 'data:image/jpeg;base64,c2VudA==' });
  assert.match(html, /<img class="picture" src="data:image\/jpeg;base64,c2VudA==" alt="The picture you sent">/);
  assert.match(html, /Why is it red\?/);
  // Only a picture held in the panel itself is a picture. An address elsewhere is not put on the page.
  const elsewhere = renderChatItem({ id: 'm1', kind: 'learner', text: 'x', action: false, picture: 'https://elsewhere.example/p.png' });
  assert.doesNotMatch(elsewhere, /<img|elsewhere\.example/);
  const broken = renderChatItem({ id: 'm1', kind: 'learner', text: 'x', action: false, picture: 'data:image/png;base64,x" onerror="alert(1)' });
  assert.doesNotMatch(broken, /onerror="alert/, 'quotes in an address cannot end the attribute');
});

test('the page is self-contained and locked down, and lets a picture be pasted or chosen', () => {
  const html = renderChatPage({ css: 'body{}', client: 'post({})', nonce: 'abc' });
  assert.match(html, /Content-Security-Policy" content="[^"]*'nonce-abc'[^"]*img-src data:;/, 'pictures come from inside the page, and from nowhere else');
  assert.match(html, /<script nonce="abc">post\(\{\}\)<\/script>/);
  for (const action of ['send', 'check', 'next', 'hint', 'stop', 'configure', 'pick', 'detach']) {
    assert.match(html, new RegExp(`data-action="${action}"`), action);
  }
  assert.match(html, /type="file" accept="image\/\*"/);
  assert.equal(renderChatPage({ css: '', client: '', previewTheme: 'light' }).includes('Content-Security-Policy'), false);
});

test('the box for a picture waiting to be sent stays hidden until there is one, whatever its own layout says', () => {
  assert.match(renderChatPage({ css: CHAT_CSS, client: '' }), /<div class="attachment" id="attachment" hidden>/);
  // The box is laid out as a row, which would beat the browser's own way of hiding anything, so hiding has to be the strongest rule.
  assert.match(CHAT_CSS, /\[hidden\]\s*\{\s*display:\s*none\s*!important;/);
});
