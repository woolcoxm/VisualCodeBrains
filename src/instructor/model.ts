export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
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

/**
 * Asks the model and hands its reply back a piece at a time as it arrives. Returns the
 * whole reply. This speaks the request format that OpenAI, DeepSeek, Z.ai, OpenRouter and
 * Ollama all accept, so the same code serves each of them.
 */
export async function askModel(
  settings: ModelSettings,
  messages: ChatMessage[],
  onText: (piece: string) => void,
  signal: AbortSignal,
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
    throw new ModelError(`The model service refused the request (${response.status}). ${detail}`, response.status, adviceFor(response.status));
  }
  const type = response.headers.get('content-type') ?? '';
  if (type.includes('text/event-stream') && response.body) {
    return streamReply(response, onText, signal);
  }
  // A service that answered in one piece.
  const whole = await response.json().catch(() => undefined) as { choices?: { message?: { content?: unknown } }[] } | undefined;
  const text = whole?.choices?.[0]?.message?.content;
  const reply = typeof text === 'string' ? text : '';
  if (reply) {
    onText(reply);
  }
  return reply;
}

async function streamReply(response: Response, onText: (piece: string) => void, signal: AbortSignal): Promise<string> {
  const body = response.body;
  if (!body) {
    return '';
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let whole = '';
  let pending = '';
  // Returns false once the service has said it is finished.
  const handle = (data: string): boolean => {
    if (data.trim() === '[DONE]') {
      return false;
    }
    let delta: unknown;
    try {
      delta = (JSON.parse(data) as { choices?: { delta?: { content?: unknown } }[] }).choices?.[0]?.delta?.content;
    } catch {
      return true; // a line that is not JSON carries nothing to show
    }
    if (typeof delta === 'string' && delta) {
      whole += delta;
      onText(delta);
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

function adviceFor(status: number): string | undefined {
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
  return 'The service did not like the request. The model name may be wrong for this key.';
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}
