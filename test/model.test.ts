import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startMockModel } from '../support/mockModel';
import { askModel, completionsUrl, listModels, ModelError } from '../src/instructor/model';

const settings = (url: string, apiKey = 'key') => ({ apiUrl: `${url}/`, model: 'mock', apiKey });
const signal = (): AbortSignal => new AbortController().signal;
const isAbort = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError';

test('the address is completed whichever way the service\'s address was written', () => {
  assert.equal(completionsUrl('https://api.deepseek.com/v1'), 'https://api.deepseek.com/v1/chat/completions');
  assert.equal(completionsUrl('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1/chat/completions');
  assert.equal(completionsUrl('https://api.deepseek.com/chat/completions'), 'https://api.deepseek.com/chat/completions');
  assert.equal(completionsUrl('  http://127.0.0.1:11434/v1  '), 'http://127.0.0.1:11434/v1/chat/completions');
});

test('a streamed reply arrives piece by piece, and whole', async () => {
  const mock = await startMockModel(() => 'First step: make a file. 🙂 Then run it.');
  try {
    const pieces: string[] = [];
    const whole = await askModel(settings(mock.url), [{ role: 'user', content: 'hello' }], (piece) => pieces.push(piece), signal());
    assert.equal(whole, 'First step: make a file. 🙂 Then run it.');
    assert.equal(pieces.join(''), whole);
    assert.ok(pieces.length > 3, 'the reply should have come in several pieces');
    const call = mock.calls()[0];
    assert.equal(call.model, 'mock');
    assert.equal(call.authorization, 'Bearer key');
    assert.equal(call.stream, true);
    assert.deepEqual(call.messages, [{ role: 'user', content: 'hello' }]);
  } finally {
    await mock.close();
  }
});

test('a reply that comes in one piece is shown as well', async () => {
  const mock = await startMockModel(() => 'All at once.', { unstreamed: true });
  try {
    const pieces: string[] = [];
    const whole = await askModel(settings(mock.url, ''), [{ role: 'user', content: 'hello' }], (piece) => pieces.push(piece), signal());
    assert.equal(whole, 'All at once.');
    assert.deepEqual(pieces, ['All at once.']);
    assert.equal(mock.calls()[0].authorization, undefined, 'no key was given, so none is sent');
  } finally {
    await mock.close();
  }
});

test('a refused request says what the service answered and what to do about it', async () => {
  const mock = await startMockModel(() => '', { key: 'right' });
  try {
    await assert.rejects(
      askModel(settings(mock.url, 'wrong'), [{ role: 'user', content: 'hello' }], () => {}, signal()),
      (error: unknown) => error instanceof ModelError && error.status === 401
        && /401/.test(error.message) && /right key/.test(error.advice ?? ''),
    );
    assert.equal(await askModel(settings(mock.url, 'right'), [{ role: 'user', content: 'hello' }], () => {}, signal()), '');
  } finally {
    await mock.close();
  }
});

test('a service that cannot be reached is reported in plain words', async () => {
  const mock = await startMockModel(() => '');
  const gone = mock.url;
  await mock.close();
  await assert.rejects(
    askModel(settings(gone), [{ role: 'user', content: 'hello' }], () => {}, signal()),
    (error: unknown) => error instanceof ModelError && /could not reach/.test(error.message) && /online/.test(error.advice ?? ''),
  );
});

test('the model is left to think unless it is asked not to, and then it is asked politely', async () => {
  const mock = await startMockModel(() => 'A reply.');
  try {
    await askModel(settings(mock.url), [{ role: 'user', content: 'hello' }], () => {}, signal());
    await askModel({ ...settings(mock.url), thinking: false }, [{ role: 'user', content: 'hello' }], () => {}, signal());
    assert.deepEqual(mock.calls().map((call) => call.noThinking), [false, true], 'only the second request asks for no thinking');
  } finally {
    await mock.close();
  }
});

test('stopping while a reply is arriving ends it', async () => {
  const mock = await startMockModel(() => 'x'.repeat(400), { pace: () => 5 });
  try {
    const controller = new AbortController();
    let seen = 0;
    await assert.rejects(
      askModel(settings(mock.url), [{ role: 'user', content: 'hello' }], () => {
        seen += 1;
        controller.abort();
      }, controller.signal),
      isAbort,
    );
    assert.equal(seen, 1);
  } finally {
    await mock.close();
  }
});

test('the models a service offers are fetched by name, and it is said why when they cannot be', async () => {
  const mock = await startMockModel(() => '', { key: 'right' });
  try {
    assert.deepEqual(await listModels(settings(mock.url, 'right'), signal()), { models: ['model-a', 'model-b'] });
    assert.deepEqual(await listModels({ apiUrl: `${mock.url}/chat/completions`, model: '', apiKey: 'right' }, signal()),
      { models: ['model-a', 'model-b'] }, 'an address that already names the chat endpoint works too');
    assert.deepEqual(await listModels(settings(mock.url, 'wrong'), signal()), { models: [], problem: 'the key was not accepted' });
  } finally {
    await mock.close();
  }
  const silent = await startMockModel(() => '', { noModels: true });
  try {
    assert.deepEqual(await listModels(settings(silent.url), signal()), { models: [], problem: 'it answered 404' });
  } finally {
    await silent.close();
  }
  const gone = await startMockModel(() => '');
  const address = gone.url;
  await gone.close();
  assert.deepEqual(await listModels(settings(address), signal()), { models: [], problem: 'it could not be reached' });
});
