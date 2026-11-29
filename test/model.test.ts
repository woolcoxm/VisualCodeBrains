import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { startMockModel } from '../support/mockModel';
import { askModel, completionsUrl, listModels, ModelError, picturePart, refusesPictures, textOf } from '../src/instructor/model';
import type { ChatMessage } from '../src/instructor/model';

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

test('a request too long for the model is said to be that, in so many words, with what to do about it', async () => {
  const said: string[] = [
    'This model\'s maximum context length is 131072 tokens. However, you requested 140000 tokens.',
    'Input length exceeds context window',
    'prompt is too long: 25000 tokens > 20000 maximum',
  ];
  const server = createServer((_request, response) => {
    response.writeHead(400, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: { message: said[asked] } }));
  });
  let asked = 0;
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address() as AddressInfo;
    for (const message of said) {
      await assert.rejects(
        askModel(settings(`http://127.0.0.1:${port}/v1`), [{ role: 'user', content: 'hello' }], () => {}, signal()),
        (error: unknown) => error instanceof ModelError && error.status === 400 && /too long for this model to take in at once/.test(error.advice ?? '')
          && !/model name may be wrong/.test(error.advice ?? ''),
        message,
      );
      asked += 1;
    }
  } finally {
    server.close();
  }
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

test('a picture goes inside the message, the way services that can see take them', async () => {
  const mock = await startMockModel(() => 'A red page with a green square.');
  try {
    const content: ChatMessage['content'] = [
      { type: 'text', text: 'What is on this page?' },
      picturePart({ mime: 'image/png', base64: 'cGFnZQ==' }),
    ];
    assert.equal(await askModel(settings(mock.url), [{ role: 'user', content }], () => {}, signal()), 'A red page with a green square.');
    assert.equal(mock.calls()[0].pictures, 1);
    assert.deepEqual(mock.calls()[0].messages, [{ role: 'user', content }]);
    await askModel(settings(mock.url), [{ role: 'user', content: 'words only' }], () => {}, signal());
    assert.equal(mock.calls()[1].pictures, 0);
    assert.equal(textOf(content), 'What is on this page?');
    assert.equal(textOf('words only'), 'words only');
  } finally {
    await mock.close();
  }
});

test('a model\'s private thinking is handed over as it comes, apart from the answer', async () => {
  const thought = 'Let me look at this page carefully.';
  for (const how of [{ thinking: thought }, { thinking: thought, thinkingInline: true }]) {
    const mock = await startMockModel(() => 'The answer.', how);
    try {
      const thoughts: string[] = [];
      const pieces: string[] = [];
      const answer = await askModel(settings(mock.url), [{ role: 'user', content: 'hello' }], (piece) => pieces.push(piece), signal(), (text) => thoughts.push(text));
      assert.equal(answer, 'The answer.');
      assert.equal(pieces.join(''), 'The answer.', 'none of the thinking is mixed into the answer');
      // Each time the whole of the thinking so far; the last is all of it. With the thinking
      // inside the text, the tag at the start takes room in the first piece.
      const lengths = thoughts.map((text) => text.length);
      assert.ok(lengths.every((length, index) => index === 0 || length > lengths[index - 1]), `not growing: ${lengths}`);
      assert.equal(thoughts.at(-1), thought, how.thinkingInline ? 'the thinking, though its tags were cut in two by the pieces' : 'the thinking');
    } finally {
      await mock.close();
    }
  }
  const whole = await startMockModel(() => 'The answer.', { unstreamed: true, thinking: 'hmm' });
  try {
    const thoughts: string[] = [];
    await askModel(settings(whole.url), [{ role: 'user', content: 'hello' }], () => {}, signal(), (text) => thoughts.push(text));
    assert.deepEqual(thoughts, ['hmm'], 'a reply in one piece carries its thinking too');
  } finally {
    await whole.close();
  }
});

test('a model that cannot see is known by its refusal, and by nothing else', async () => {
  const mock = await startMockModel(() => '', { refusePictures: true });
  try {
    await assert.rejects(
      askModel(settings(mock.url), [{ role: 'user', content: [picturePart({ mime: 'image/jpeg', base64: 'cw==' })] }], () => {}, signal()),
      (error: unknown) => error instanceof ModelError && refusesPictures(error) && /image input/.test(error.message),
    );
  } finally {
    await mock.close();
  }
  const refusal = (status: number | undefined, message: string): boolean =>
    refusesPictures(new ModelError(`The model service refused the request (${status}). {"error":{"message":"${message}"}}`, status));
  assert.equal(refusal(400, 'this model does not support image input'), true);
  assert.equal(refusal(422, '"image_url" content part type is not allowed'), true);
  assert.equal(refusal(400, 'no image token capacity'), true);
  assert.equal(refusal(500, 'image input'), false, 'trouble on the service\'s own side is not about the picture');
  assert.equal(refusal(429, 'too many requests'), false);
  assert.equal(refusal(400, 'The model name may be wrong'), false, 'a refusal that does not mention pictures');
  assert.equal(refusal(undefined, 'image input'), false, 'not a refusal at all');
  assert.equal(refusesPictures(new Error('image input')), false);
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
