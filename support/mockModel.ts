import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ContentPart } from '../src/instructor/model';

export interface MockCall {
  model: string | undefined;
  stream: boolean;
  authorization: string | undefined;
  /** What was sent: words, or words with pictures among them. */
  messages: { role: string; content: string | ContentPart[] }[];
  /** How many pictures came with the messages. */
  pictures: number;
  /** Whether the request asked for the model not to think first, the way some services allow. */
  noThinking: boolean;
}

export interface MockModel {
  /** The address to give Brain, in place of a real service's. */
  url: string;
  calls: () => readonly MockCall[];
  close: () => Promise<void>;
}

export interface MockOptions {
  /** When set, only this bearer key is accepted. */
  key?: string;
  /** Answer every request with this failure instead of a reply. */
  status?: number;
  /** Milliseconds between pieces of a streamed reply, by call number. */
  pace?: (call: number) => number;
  /** Answer in one piece even when asked to stream, the way some services do. */
  unstreamed?: boolean;
  /** Say nothing when asked which models there are. */
  noModels?: boolean;
  /** Refuse any request that carries a picture, the way a model that cannot see does. */
  refusePictures?: boolean;
  /** Private thinking to send before each reply, the way a model that thinks first does. */
  thinking?: string;
  /** Send that thinking inside the text itself, between think tags, as some services do. */
  thinkingInline?: boolean;
  /** Milliseconds to wait before answering each request, by call number: a real model thinks for a while first. */
  delay?: (call: number) => number;
}

/**
 * A stand-in for a model service, running on this computer. It answers the same request
 * format as the real ones with whatever `reply` says, streamed in pieces the way they do.
 * Tests use it to run the whole loop without a key or a network.
 */
export async function startMockModel(reply: (call: MockCall, index: number) => string, options: MockOptions = {}): Promise<MockModel> {
  const calls: MockCall[] = [];
  const server: Server = createServer((request, response) => {
    void handle(request as IncomingMessage, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    if (request.method === 'GET') {
      // Being asked which models there are, the way a real service is.
      const allowed = options.key === undefined || request.headers.authorization === `Bearer ${options.key}`;
      const status = !allowed ? 401 : options.noModels ? 404 : 200;
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(status === 200 ? { data: [{ id: 'model-b' }, { id: 'model-a' }] } : { error: { message: 'No.' } }));
      return;
    }
    const body = await readAll(request);
    const parsed = JSON.parse(body || '{}') as {
      model?: string;
      stream?: boolean;
      messages?: MockCall['messages'];
      chat_template_kwargs?: { enable_thinking?: boolean };
    };
    const messages = parsed.messages ?? [];
    const pictures = messages.reduce((count, message) =>
      count + (Array.isArray(message.content) ? message.content.filter((part) => part.type === 'image_url').length : 0), 0);
    const call: MockCall = {
      model: parsed.model,
      stream: parsed.stream === true,
      authorization: request.headers.authorization,
      messages,
      pictures,
      noThinking: parsed.chat_template_kwargs?.enable_thinking === false,
    };
    calls.push(call);
    if (pictures > 0 && options.refusePictures) {
      response.writeHead(400, { 'Content-Type': 'application/json' });
      response.end('{"error":{"message":"this model does not support image input"}}');
      return;
    }
    if (options.status !== undefined && options.status >= 400) {
      response.writeHead(options.status, { 'Content-Type': 'application/json' });
      response.end('{"error":{"message":"The service is not happy."}}');
      return;
    }
    if (options.key !== undefined && call.authorization !== `Bearer ${options.key}`) {
      response.writeHead(401, { 'Content-Type': 'application/json' });
      response.end('{"error":{"message":"That key is not accepted."}}');
      return;
    }
    const content = reply(call, calls.length - 1);
    const thinking = options.delay?.(calls.length - 1) ?? 0;
    if (thinking > 0) {
      await new Promise((resolve) => setTimeout(resolve, thinking));
    }
    if (!call.stream || options.unstreamed) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({
        choices: [{
          message: {
            role: 'assistant',
            content: options.thinkingInline ? `<think>${options.thinking ?? ''}</think>${content}` : content,
            ...(options.thinking && !options.thinkingInline ? { reasoning_content: options.thinking } : {}),
          },
        }],
      }));
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write(': connected\n\n'); // a comment line, which real services send and a reader must ignore
    const wait = options.pace?.(calls.length - 1) ?? 1;
    if (options.thinking && !options.thinkingInline) {
      for (const piece of pieces(options.thinking)) {
        response.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: piece } }] })}\n\n`);
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
    for (const piece of pieces(options.thinkingInline ? `<think>${options.thinking ?? ''}</think>${content}` : content)) {
      response.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    response.write('data: [DONE]\n\n');
    response.end();
  };

  return {
    url: `http://127.0.0.1:${port}/v1`,
    calls: () => calls,
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}

/** Pieces of a few characters each, never splitting a character in two. */
function pieces(text: string): string[] {
  const characters = Array.from(text);
  const out: string[] = [];
  for (let i = 0; i < characters.length; i += 9) {
    out.push(characters.slice(i, i + 9).join(''));
  }
  return out;
}

function readAll(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  return new Promise((resolve) => request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8'))));
}
