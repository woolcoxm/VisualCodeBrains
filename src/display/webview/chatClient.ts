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
    | { type: 'item'; html: string; before?: string }
    | { type: 'clear' }
    | { type: 'status'; state: string; text: string }
    /** Says what is being built, and whether a lesson is under way: until it is, there is no step to go on from or to be stuck on. */
    | { type: 'setup'; goal: string; started?: boolean }
    /** The steps of the project, as drawn by the extension. */
    | { type: 'plan'; html: string }
    /** Names the button that asks for a hint, by how many hints the learner has had on this step. */
    | { type: 'hint'; label: string; level: number }
    /** What the learner is to do now, at the top of the panel until the next step. Nothing, when the step is cleared. */
    | { type: 'step'; html: string }
    /** Where the places of the step are now, as the learner's edits move their lines. */
    | { type: 'places'; places: { id: string; line?: number }[] }
    /** Draws the learner's eye to Check my work, or stops doing so. */
    | { type: 'nudge'; on: boolean };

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
  const attachment = must(document.getElementById('attachment'));
  const attachmentPicture = must(document.getElementById('attachment-picture')) as HTMLImageElement;
  const pictureFile = must(document.getElementById('picture-file')) as HTMLInputElement;
  const project = must(document.getElementById('project'));
  const step = must(document.getElementById('step'));
  const hintButton = must(document.querySelector<HTMLButtonElement>('[data-action="hint"]'));
  const nextButton = must(document.querySelector<HTMLButtonElement>('[data-action="next"]'));

  /** Whether a lesson is under way. Until it is, the buttons that depend on a step cannot do anything. */
  let started = false;

  /** Whether the learner has opened the list of the project's steps themselves: then it is not folded away under a new step. */
  let stepsOpened = false;

  /** A picture waiting to be sent with the next words, as its own address. */
  let pendingPicture: string | undefined;

  /** The longest side a sent picture is left with: enough to be read, small enough to send quickly. */
  const PICTURE_SIDE = 1280;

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

  /** Whether the learner is at the end of the conversation, where the newest words are. */
  function atEndOfThread(): boolean {
    return thread.scrollHeight - thread.scrollTop - thread.clientHeight < 60;
  }

  /**
   * Puts a message on screen. A message that is already on screen (a reply while it is
   * still arriving) is changed where it stands. Swapping in a new element each time made
   * it play its fade-in over and over, which looked like blinking. A new message goes above
   * the one it is named to come before, when that one is on screen: the program is run
   * before the instructor's words about it, and its account is shown in that order.
   */
  function show(html: string, before?: string): void {
    const template = document.createElement('template');
    template.innerHTML = html.trim();
    const next = template.content.firstElementChild;
    if (!(next instanceof HTMLElement)) {
      return;
    }
    // Only follow the conversation down when the learner is already at its end.
    const atEnd = atEndOfThread();
    const id = next.dataset.id;
    const current = id ? thread.querySelector<HTMLElement>(`[data-id="${id}"]`) : null;
    if (current) {
      current.className = next.className;
      for (const [name, value] of Object.entries(next.dataset)) {
        current.dataset[name] = value;
      }
      current.replaceChildren(...next.childNodes);
    } else {
      thread.insertBefore(next, before ? thread.querySelector(`[data-id="${before}"]`) : null);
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
    const thinking = state === 'thinking';
    hintButton.disabled = thinking || !started;
    nextButton.disabled = thinking || !started;
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action="check"], [data-action="send"]')) {
      button.disabled = thinking;
    }
  }

  function setHint(label: string, level: number): void {
    hintButton.textContent = label;
    hintButton.dataset.level = String(level);
  }

  /**
   * Keeps a picture to be sent with the next words. It is made smaller and turned into a
   * JPEG here, in the page, so that only what will be sent ever leaves it.
   */
  function attach(file: File | null | undefined): void {
    if (!file || !file.type.startsWith('image/')) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, PICTURE_SIDE / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) {
          return;
        }
        // White shows through where a transparent picture is made into a JPEG.
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        pendingPicture = canvas.toDataURL('image/jpeg', 0.9);
        attachmentPicture.src = pendingPicture;
        attachment.hidden = false;
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function detach(): void {
    pendingPicture = undefined;
    attachmentPicture.removeAttribute('src');
    attachment.hidden = true;
    pictureFile.value = '';
  }

  function send(): void {
    const text = input.value.trim();
    const picture = pendingPicture;
    if (!text && !picture) {
      return;
    }
    post({ type: 'send', text: text || 'Look at this picture.', picture });
    input.value = '';
    input.style.height = '';
    detach();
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
    } else if (action === 'toggle-plan') {
      // The steps of the project fold away under their heading; only the step in hand has to stay in sight.
      project.classList.toggle('open');
      stepsOpened = project.classList.contains('open');
    } else if (action === 'pick') {
      pictureFile.click();
    } else if (action === 'detach') {
      detach();
    } else if (action === 'open') {
      post({ type: 'open', file: button.dataset.file, line: button.dataset.line ? Number(button.dataset.line) : undefined });
    } else if (action === 'focus') {
      post({ type: 'focus', hint: button.dataset.hint });
    } else if (action === 'goto') {
      post({ type: 'goto', hint: button.dataset.hint });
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
  // A picture pasted or dropped onto the box is kept to be sent; anything else is typed as usual.
  input.addEventListener('paste', (event) => {
    const picture = Array.from(event.clipboardData?.items ?? []).find((item) => item.type.startsWith('image/'));
    if (picture) {
      event.preventDefault();
      attach(picture.getAsFile());
    }
  });
  input.addEventListener('dragover', (event) => event.preventDefault());
  input.addEventListener('drop', (event) => {
    event.preventDefault();
    attach(event.dataTransfer?.files?.[0]);
  });
  pictureFile.addEventListener('change', () => attach(pictureFile.files?.[0]));

  window.addEventListener('message', (event) => {
    const message = event.data as Incoming;
    if (message.type === 'item') {
      show(message.html, message.before);
    } else if (message.type === 'clear') {
      thread.replaceChildren();
    } else if (message.type === 'status') {
      setStatus(message.state, message.text);
    } else if (message.type === 'setup') {
      goal.textContent = message.goal;
      goal.title = message.goal;
      started = message.started === true;
      setStatus(statusLine.dataset.state ?? 'idle', statusText.textContent ?? '');
    } else if (message.type === 'plan') {
      // The steps sit above the conversation, so when they change, its end moves. The
      // learner who was reading the end stays at the end.
      const atEnd = atEndOfThread();
      project.innerHTML = message.html;
      project.hidden = message.html === '';
      if (atEnd) {
        thread.scrollTop = thread.scrollHeight;
      }
    } else if (message.type === 'hint') {
      setHint(message.label, message.level);
    } else if (message.type === 'step') {
      // A step stays at the top until the next one: it is what the learner follows while they type, and it must not scroll away.
      step.innerHTML = message.html;
      step.hidden = message.html === '';
      if (message.html && !stepsOpened) {
        project.classList.remove('open');
      }
      thread.scrollTop = thread.scrollHeight;
    } else if (message.type === 'places') {
      // The learner's edits move the lines; each place then names the line it is on now.
      for (const place of message.places) {
        const button = step.querySelector<HTMLButtonElement>(`[data-place="${place.id}"]`);
        if (!button) {
          continue;
        }
        const where = button.querySelector<HTMLElement>('.where');
        const how = button.querySelector<HTMLElement>('.how');
        const file = button.dataset.file ?? '';
        const waiting = place.line === undefined;
        button.disabled = waiting;
        if (where) {
          where.textContent = waiting ? `the file ${file} is not there yet` : `${file} · line ${place.line}`;
        }
        if (how) {
          how.textContent = waiting
            ? 'To make it: at the top of the bar on the left, click the Explorer icon (two sheets of paper), then choose New File..., type the name and press Enter.'
            : button.dataset.how ?? '';
        }
      }
    } else if (message.type === 'nudge') {
      // Nothing happens by itself when the learner stops typing: only Check my work asks for a look, so it is pointed out.
      document.body.classList.toggle('nudge', message.on);
    }
  });

  post({ type: 'ready' });
})();
