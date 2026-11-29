/**
 * The chat panel's only script. The extension renders every message; this puts them on
 * screen, keeps the newest in view, and passes on what the learner clicks or types.
 *
 * It has to stay a plain script with no imports, because the compiled file is pasted
 * into the panel's HTML as it is. It runs inside its own scope so that it cannot clash
 * with another page's script.
 */
declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

(() => {
  type Incoming =
    | { type: 'item'; html: string }
    | { type: 'clear' }
    | { type: 'status'; state: string; text: string }
    | { type: 'setup'; goal: string };

  interface Outgoing {
    type: string;
    [name: string]: unknown;
  }

  // Undefined when the page is open in a plain browser for previewing.
  const host = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : undefined;
  const thread = must(document.getElementById('thread'));
  const goal = must(document.getElementById('goal'));
  const statusLine = must(document.getElementById('status'));
  const statusText = must(document.getElementById('status-text'));
  const input = must(document.getElementById('input')) as HTMLTextAreaElement;

  /** The page is rendered by the extension, so a missing element means its two halves have got out of step. */
  function must<T>(element: T | null): T {
    if (!element) {
      throw new Error('The chat panel is missing a piece that its script expects');
    }
    return element;
  }

  function post(message: Outgoing): void {
    if (host) {
      host.postMessage(message);
    }
  }

  /**
   * Puts a message on screen. A message that is already on screen (a reply while it is
   * still arriving) is changed where it stands. Swapping in a new element each time made
   * it play its fade-in over and over, which looked like blinking.
   */
  function show(html: string): void {
    const template = document.createElement('template');
    template.innerHTML = html.trim();
    const next = template.content.firstElementChild;
    if (!(next instanceof HTMLElement)) {
      return;
    }
    // Only follow the conversation down when the learner is already at its end.
    const atEnd = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 60;
    const id = next.dataset.id;
    const current = id ? thread.querySelector<HTMLElement>(`[data-id="${id}"]`) : null;
    if (current) {
      current.className = next.className;
      for (const [name, value] of Object.entries(next.dataset)) {
        current.dataset[name] = value;
      }
      current.replaceChildren(...next.childNodes);
    } else {
      thread.appendChild(next);
    }
    if (atEnd) {
      thread.scrollTop = thread.scrollHeight;
    }
    if (id) {
      post({ type: 'drawn', id });
    }
  }

  function setStatus(state: string, text: string): void {
    statusLine.dataset.state = state;
    statusText.textContent = text;
    must(document.querySelector<HTMLElement>('[data-action="configure"]')).hidden = state !== 'unconfigured';
    must(document.querySelector<HTMLElement>('[data-action="stop"]')).hidden = state !== 'thinking';
    for (const button of document.querySelectorAll<HTMLButtonElement>(
      '[data-action="check"], [data-action="next"], [data-action="hint"], [data-action="send"]',
    )) {
      button.disabled = state === 'thinking';
    }
  }

  function send(): void {
    const text = input.value.trim();
    if (!text) {
      return;
    }
    post({ type: 'send', text });
    input.value = '';
    input.style.height = '';
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const button = target?.closest<HTMLElement>('[data-action]');
    if (!button || button.hasAttribute('disabled')) {
      return;
    }
    const action = button.dataset.action;
    if (action === 'send') {
      send();
    } else if (action === 'open') {
      post({ type: 'open', file: button.dataset.file, line: button.dataset.line ? Number(button.dataset.line) : undefined });
    } else if (action === 'focus') {
      post({ type: 'focus', hint: button.dataset.hint });
    } else if (action) {
      post({ type: action });
    }
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  });
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 150)}px`;
  });

  window.addEventListener('message', (event) => {
    const message = event.data as Incoming;
    if (message.type === 'item') {
      show(message.html);
    } else if (message.type === 'clear') {
      thread.replaceChildren();
    } else if (message.type === 'status') {
      setStatus(message.state, message.text);
    } else if (message.type === 'setup') {
      goal.textContent = message.goal;
      goal.title = message.goal;
    }
  });

  post({ type: 'ready' });
})();
