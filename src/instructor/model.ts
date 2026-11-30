/**
 * One part of what is said to the model: words, or a picture. A picture goes inside the
 * message, as a data address, which is the form every service that takes pictures accepts.
 */
export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  /** Words alone, or words with pictures among them. */
  content: string | ContentPart[];
}

/** A picture as it is shown to the model: the bytes of a PNG or a JPEG, written as base64. */
export interface Picture {
  mime: 'image/png' | 'image/jpeg';
  base64: string;
}

/** The part of a message that carries a picture. */
export function picturePart(picture: Picture): ContentPart {
  return { type: 'image_url', image_url: { url: `data:${picture.mime};base64,${picture.base64}` } };
}

/** The words of a message, whatever else it carries. */
export function textOf(content: string | ContentPart[]): string {
  return typeof content === 'string'
    ? content
    : content.filter((part) => part.type === 'text').map((part) => (part as { text: string }).text).join('\n');
}

/**
 * Whether a model refused a request because of its pictures. Services that cannot see say
 * so in their refusal, each in its own words, and always with a word about images.
 */
export function refusesPictures(error: unknown): boolean {
  return error instanceof ModelError && error.status !== undefined && error.status < 500 &&
    /image|vision|multimodal|mmproj|picture|media/i.test(error.message);
}

export interface ModelSettings {
  /** The service's address including its version path, such as `https://api.deepseek.com/v1`. */
  apiUrl: string;
  model: string;
  /** Empty for a service on this computer that does not ask for one. */
  apiKey: string;
  /**
   * Let the model think in private before answering. It makes answers slower and can make
   * them better. Asking for it not to is sent only when it is switched off, because not
   * every service understands that request.
   */
  thinking?: boolean;
}

/** A reply that did not arrive, with what to do about it when that is known. */
export class ModelError extends Error {
  constructor(message: string, readonly status: number | undefined, readonly advice?: string) {
    super(message);
    this.name = 'ModelError';
  }
}

/** What a service offers, as it says itself. */
export interface ModelList {
  /** Model names, written the way the service writes them. Empty when it could not be asked. */
  models: string[];
  /** Why it could not be asked, in a few words. */
  problem?: string;
}

/** The service's address without the name of any particular endpoint, and without trailing slashes. */
function serviceRoot(apiUrl: string): string {
  return apiUrl.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
}

/** The address requests go to, whichever of the usual ways the service's address was written. */
export function completionsUrl(apiUrl: string): string {
  return `${serviceRoot(apiUrl)}/chat/completions`;
}

function authHeaders(apiKey: string): Record<string, string> {
  return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
}

/**
 * Asks the service which models it offers, so that nobody has to know their names. The
 * names change whenever a service adds a model, so they are asked for fresh every time.
 */
export async function listModels(settings: ModelSettings, signal: AbortSignal): Promise<ModelList> {
  let response: Response;
  try {
    response = await fetch(`${serviceRoot(settings.apiUrl)}/models`, {
      headers: authHeaders(settings.apiKey),
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    });
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    return { models: [], problem: error instanceof Error && error.name === 'TimeoutError' ? 'it did not answer in time' : 'it could not be reached' };
  }
  if (!response.ok) {
    return { models: [], problem: response.status === 401 || response.status === 403 ? 'the key was not accepted' : `it answered ${response.status}` };
  }
  const body = await response.json().catch(() => undefined) as { data?: unknown; models?: unknown } | undefined;
  const entries = Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : [];
  const names = entries.map((entry) => {
    const record = entry as { id?: unknown; name?: unknown } | null;
    return typeof record?.id === 'string' ? record.id : record?.name;
  });
  return { models: [...new Set(names.filter((name): name is string => typeof name === 'string'))].sort((a, b) => a.localeCompare(b)) };
}

/** Told the model's private thinking so far, whenever more of it arrives. */
export type OnThinking = (text: string) => void;

/**
 * Asks the model and hands its reply back a piece at a time as it arrives. Returns the
 * whole reply. This speaks the request format that OpenAI, DeepSeek, Z.ai, OpenRouter and
 * Ollama all accept, so the same code serves each of them.
 *
 * A model that thinks before it answers can take half a minute doing so. `onThinking` is
 * told that thinking as it comes, so that the wait can be shown for what it is: the model
 * working, not the connection hanging.
 */
export async function askModel(
  settings: ModelSettings,
  messages: ChatMessage[],
  onText: (piece: string) => void,
  signal: AbortSignal,
  onThinking?: OnThinking,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(completionsUrl(settings.apiUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(settings.apiKey) },
      body: JSON.stringify({
        model: settings.model,
        messages,
        stream: true,
        temperature: 0.4,
        ...(settings.thinking === false ? { chat_template_kwargs: { enable_thinking: false } } : {}),
      }),
      signal,
    });
  } catch (error) {
    if (isAbort(error)) {
      throw error;
    }
    throw new ModelError(
      `Brain could not reach the model service at ${settings.apiUrl}.`,
      undefined,
      'Check the address, and that this computer is online.',
    );
  }

  if (!response.ok) {
    const detail = (await response.text()).replace(/\s+/g, ' ').slice(0, 300);
    throw new ModelError(`The model service refused the request (${response.status}). ${detail}`, response.status, adviceFor(response.status, detail));
  }
  const type = response.headers.get('content-type') ?? '';
  if (type.includes('text/event-stream') && response.body) {
    return streamReply(response, onText, signal, onThinking);
  }
  // A service that answered in one piece.
  const whole = await response.json().catch(() => undefined) as {
    choices?: { message?: { content?: unknown; reasoning_content?: unknown; reasoning?: unknown; thinking?: unknown } }[];
  } | undefined;
  const message = whole?.choices?.[0]?.message;
  const thought = thinkingOf(message);
  if (thought) {
    onThinking?.(thought);
  }
  const text = message?.content;
  const reply = typeof text === 'string' ? text : '';
  if (reply) {
    onText(reply);
  }
  return reply;
}

/** The thinking a service sends beside its answer, under whichever of the usual names it uses. */
function thinkingOf(piece: unknown): string {
  if (!piece || typeof piece !== 'object') {
    return '';
  }
  const fields = piece as Record<string, unknown>;
  for (const name of ['reasoning_content', 'reasoning', 'thinking']) {
    if (typeof fields[name] === 'string') {
      return fields[name] as string;
    }
  }
  return '';
}

/**
 * Takes a piece of the reply apart when a service puts the thinking inside the text
 * itself, between `<think>` and `</think>`. `inside` remembers, from one piece to the
 * next, whether the text is within the thinking, and the end of a piece that might be the
 * start of a tag: a tag can be cut in two by the piece boundary.
 */
function separate(piece: string, inside: { thinking: boolean; held: string }): { thinking: string; content: string } {
  let thinking = '';
  let content = '';
  let rest = inside.held + piece;
  inside.held = '';
  const add = (text: string): void => {
    if (inside.thinking) {
      thinking += text;
    } else {
      content += text;
    }
  };
  for (;;) {
    const tag = inside.thinking ? '</think>' : '<think>';
    const at = rest.indexOf(tag);
    if (at >= 0) {
      add(rest.slice(0, at));
      rest = rest.slice(at + tag.length);
      inside.thinking = !inside.thinking;
      continue;
    }
    // No whole tag is left: the end of the piece is held back if it could be the start of one.
    let keep = 0;
    for (let length = Math.min(tag.length - 1, rest.length); length > 0; length--) {
      if (rest.endsWith(tag.slice(0, length))) {
        keep = length;
        break;
      }
    }
    add(rest.slice(0, rest.length - keep));
    inside.held = rest.slice(rest.length - keep);
    return { thinking, content };
  }
}

async function streamReply(response: Response, onText: (piece: string) => void, signal: AbortSignal, onThinking?: OnThinking): Promise<string> {
  const body = response.body;
  if (!body) {
    return '';
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let whole = '';
  let thought = '';
  let pending = '';
  const inside = { thinking: false, held: '' };
  // Returns false once the service has said it is finished.
  const handle = (data: string): boolean => {
    if (data.trim() === '[DONE]') {
      return false;
    }
    let delta: unknown;
    try {
      delta = (JSON.parse(data) as { choices?: { delta?: unknown }[] }).choices?.[0]?.delta;
    } catch {
      return true; // a line that is not JSON carries nothing to show
    }
    const text = (delta as { content?: unknown } | undefined)?.content;
    const parts = separate(typeof text === 'string' ? text : '', inside);
    const thinking = thinkingOf(delta) || parts.thinking;
    if (thinking) {
      thought += thinking;
      onThinking?.(thought);
    }
    if (parts.content) {
      whole += parts.content;
      onText(parts.content);
    }
    return true;
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      pending += decoder.decode(value, { stream: true });
      // Pieces of the reply come as events separated by a blank line.
      for (let boundary = /\r?\n\r?\n/.exec(pending); boundary; boundary = /\r?\n\r?\n/.exec(pending)) {
        const event = pending.slice(0, boundary.index);
        pending = pending.slice(boundary.index + boundary[0].length);
        const data = dataLines(event);
        if (data && !handle(data)) {
          await reader.cancel();
          return whole;
        }
      }
    }
    // The last event can arrive without a blank line after it.
    const last = dataLines(pending);
    if (last) {
      handle(last);
    }
    // What was held back at the very end was no tag, since nothing came after it.
    if (inside.held) {
      const kept = separate('', inside);
      if (kept.content) {
        whole += kept.content;
        onText(kept.content);
      }
      if (kept.thinking) {
        thought += kept.thinking;
        onThinking?.(thought);
      }
    }
  } catch (error) {
    if (signal.aborted || isAbort(error)) {
      throw error;
    }
    throw new ModelError('The connection to the model service dropped in the middle of its reply.', undefined, 'Ask again.');
  } finally {
    reader.releaseLock();
  }
  return whole;
}

function dataLines(event: string): string {
  return event
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');
}

/** What services say, each in its own words, when what was sent is more than the model can take in at once. */
const TOO_LONG = /context.?length|context.?window|too (long|large)|exceeds? the (maximum )?(context|token|input)|maximum context|reduce the length|input is too long|prompt is too long/i;

/**
 * Whether a request failed because more was sent than the model can take in at once.
 * When so, the same question can be asked again with less shown of the files.
 */
export function isTooLong(error: unknown): boolean {
  return error instanceof ModelError && TOO_LONG.test(error.message);
}

/** What to do about a refusal, when that is known from its status and what the service said. */
function adviceFor(status: number, detail = ''): string | undefined {
  if (status === 401 || status === 403) {
    return 'The key was not accepted. Choose the model service again to enter the right key.';
  }
  if (status === 404) {
    return 'There is no chat service at that address, or it does not know that model. Choose the model service again to check both.';
  }
  if (status === 429) {
    return 'The service says there were too many requests, or that the plan has run out. Wait a moment, or check the plan.';
  }
  if (status >= 500) {
    return 'The service is having trouble of its own. Try again in a minute.';
  }
  if (TOO_LONG.test(detail)) {
    return 'What was sent was too long for this model to take in at once: the conversation and your files have grown past its limit. Choose a model with a longer limit, or end this lesson and start a new one about one smaller part of the project.';
  }
  return 'The service did not like the request. The model name may be wrong for this key.';
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}
