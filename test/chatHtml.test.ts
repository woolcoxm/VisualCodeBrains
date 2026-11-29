import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HintCard } from '../src/contract/chat';
import { renderChatItem, renderChatMarkdown, renderChatPage } from '../src/display/chat/chatHtml';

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

test('a pinned hint is a card with a way to jump to it and to see it', () => {
  const html = renderChatItem(reply('m1', 'Look here.', 'done', [{
    id: 'hint-1', kind: 'bug', title: 'The loop stops early', body: 'Count the lines.', file: 'sample/todo.js', line: 38,
  }]));
  assert.match(html, /data-id="m1" data-state="done"/);
  assert.match(html, /<div class="card" data-kind="bug">/);
  assert.match(html, /🐞 Bug<\/span><span class="card-title">The loop stops early<\/span>/);
  assert.match(html, /data-action="open" data-file="sample\/todo.js" data-line="38">sample\/todo.js:38<\/button>/);
  assert.match(html, /data-action="focus" data-hint="hint-1">Show me<\/button>/);
});

test('a hint waiting for its file says so, and offers nothing to click', () => {
  const html = renderChatItem(reply('m1', 'Make a new file.', 'done', [{
    id: 'hint-2', kind: 'task', title: 'New file', body: '', file: 'storage.js', reason: 'Waiting for "storage.js" to exist.',
  }]));
  assert.match(html, /Waiting for &quot;storage\.js&quot; to exist\./);
  assert.doesNotMatch(html, /data-action="(open|focus)"/);
});

test('a reply that is still arriving, was stopped, or failed says which', () => {
  assert.match(renderChatItem(reply('m1', '', 'streaming')), /Thinking/);
  assert.match(renderChatItem(reply('m1', 'Half a rep', 'stopped')), /Stopped\./);
  assert.match(renderChatItem(reply('m1', '', 'failed', [], 'No model.')), /class="problem">No model\.</);
  assert.match(renderChatItem({ id: 'm0', kind: 'learner', text: 'Check my work', action: true }), /class="msg learner action"/);
});

test('the page is self-contained and locked down', () => {
  const html = renderChatPage({ css: 'body{}', client: 'post({})', nonce: 'abc' });
  assert.match(html, /Content-Security-Policy" content="[^"]*'nonce-abc'/);
  assert.match(html, /<script nonce="abc">post\(\{\}\)<\/script>/);
  for (const action of ['send', 'check', 'next', 'hint', 'stop', 'configure']) {
    assert.match(html, new RegExp(`data-action="${action}"`), action);
  }
  assert.equal(renderChatPage({ css: '', client: '', previewTheme: 'light' }).includes('Content-Security-Policy'), false);
});
