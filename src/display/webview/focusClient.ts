/**
 * The popup's only script. The extension has already rendered everything; this draws the
 * arrows once the browser has laid the code out, and passes clicks back to the extension.
 *
 * It has to stay a plain script with no imports, because the compiled file is pasted
 * into the popup's HTML as it is. It runs inside its own scope so that it cannot clash
 * with another page's script.
 */
declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

(() => {
  interface Arrow {
    from: number;
    to: number;
    label?: string;
  }

  /** What the extension leaves in the page for this script. */
  interface PageData {
    arrows: Arrow[];
    /** Identifies this page, so that the extension can tell a late report from an older page. */
    renderId?: string;
  }

  interface Point {
    x: number;
    y: number;
  }

  const ARROW_COLORS = ['#4fa6ff', '#c586c0', '#e0a15a', '#89d185', '#dcdcaa', '#f14c4c'];
  const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

  // Undefined when the page is open in a plain browser for previewing.
  const host = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : undefined;
  const diagram = must(document.getElementById('diagram'));
  const svg = must(document.querySelector<SVGSVGElement>('#arrows'));
  const data = JSON.parse(must(document.getElementById('brain-data')).textContent ?? '{}') as PageData;
  const arrows = data.arrows ?? [];

  /** The page is rendered by the extension, so a missing element means its two halves have got out of step. */
  function must<T>(element: T | null): T {
    if (!element) {
      throw new Error('The popup is missing a piece that its script expects');
    }
    return element;
  }

  function post(message: unknown): void {
    if (host) {
      host.postMessage(message);
    }
  }

  function line(spot: number): HTMLElement | null {
    return diagram.querySelector(`.ln[data-spot="${spot}"]`);
  }

  /** Where an arrow attaches to a line: the first character of code, or the edge of the channel beside it. */
  function attach(spot: number, edge: 'start' | 'channel', frame: DOMRect): Point | undefined {
    const marker = line(spot)?.querySelector(edge === 'start' ? '.start' : '.chan');
    if (!marker) {
      return undefined;
    }
    const box = marker.getBoundingClientRect();
    return {
      x: box.left - frame.left + (edge === 'channel' ? box.width : 0),
      y: box.top - frame.top + box.height / 2,
    };
  }

  /** The middle of a line's row of code, measured from the row itself rather than from anything in it. */
  function rowMiddle(spot: number, frame: DOMRect): number | undefined {
    const row = line(spot)?.querySelector('.tx');
    if (!row) {
      return undefined;
    }
    const box = row.getBoundingClientRect();
    return box.top - frame.top + box.height / 2;
  }

  function addSvg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>): SVGElementTagNameMap[K] {
    const element = document.createElementNS(SVG_NAMESPACE, tag);
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, String(value));
    }
    svg.appendChild(element);
    return element;
  }

  /** Draws every arrow, and reports where things ended up so that anyone outside can check the picture. */
  function draw(animate: boolean): void {
    svg.replaceChildren();
    const frame = diagram.getBoundingClientRect();
    const placed: { from: Point; to: Point; fromRow: number | undefined; toRow: number | undefined }[] = [];
    arrows.forEach((arrow, index) => {
      const from = attach(arrow.from, 'start', frame);
      const to = attach(arrow.to, 'start', frame);
      const channelA = attach(arrow.from, 'channel', frame);
      const channelB = attach(arrow.to, 'channel', frame);
      if (!from || !to || !channelA || !channelB) {
        return;
      }
      const color = ARROW_COLORS[index % ARROW_COLORS.length];
      // Each arrow gets its own lane inside the channel, so that they do not sit on top of each other.
      const lane = Math.min(channelA.x, channelB.x) - 8 - (index % 4) * 7;
      const direction = to.y > from.y ? 1 : -1;
      // A long arrow wears its number on the line it starts from, so that the number can never
      // land on another arrow's tip. A short one has no room for that, so it starts with a
      // plain dot at the edge of the code instead.
      const numbered = Math.abs(to.y - from.y) > 34;
      const startX = numbered ? lane : from.x - 4;
      const startY = numbered ? from.y + direction * 7 : from.y;
      const lead = numbered ? 26 : 0;
      const path = addSvg('path', {
        d: `M ${startX} ${startY} C ${lane} ${startY + direction * lead}, ${lane} ${to.y - direction * lead}, ${to.x - 8} ${to.y}`,
        stroke: color,
        fill: 'none',
        'stroke-width': 1.6,
        'stroke-linecap': 'round',
      });
      addSvg('polygon', { points: `${to.x},${to.y} ${to.x - 9},${to.y - 4.5} ${to.x - 9},${to.y + 4.5}`, fill: color });
      if (numbered) {
        addSvg('circle', { cx: lane, cy: from.y, r: 7, fill: color });
        const number = addSvg('text', { x: lane, y: from.y + 3.5, class: 'arrow-number' });
        number.textContent = String(index + 1);
      } else {
        addSvg('circle', { cx: from.x - 4, cy: from.y, r: 2.5, fill: color });
      }
      if (animate) {
        const length = path.getTotalLength();
        path.style.strokeDasharray = String(length);
        path.style.strokeDashoffset = String(length);
        requestAnimationFrame(() => {
          path.style.transition = 'stroke-dashoffset 0.6s ease-out';
          path.style.strokeDashoffset = '0';
        });
      }
      placed.push({ from, to, fromRow: rowMiddle(arrow.from, frame), toRow: rowMiddle(arrow.to, frame) });
    });
    reportGeometry(placed);
  }

  /** Tells the extension where the arrows ended up and how the page was sized. Sent only when something moved. */
  function reportGeometry(placed: { from: Point; to: Point; fromRow: number | undefined; toRow: number | undefined }[]): void {
    const round = (value: number | undefined): number | undefined => (value === undefined ? undefined : Math.round(value * 10) / 10);
    const first = (selector: string): HTMLElement | null => diagram.querySelector(selector);
    const width = (element: HTMLElement | null): number | undefined => (element ? round(element.getBoundingClientRect().width) : undefined);
    const text = first('.ln .tx');
    const caption = first('.elided, .block-head');
    const report = {
      page: `${window.innerWidth}x${window.innerHeight} at ${window.devicePixelRatio}`,
      zoom: getComputedStyle(document.body).zoom || getComputedStyle(document.documentElement).zoom || '',
      gutter: width(first('.ln .no')),
      channel: width(first('.ln .chan')),
      row: text ? round(text.getBoundingClientRect().height) : undefined,
      captionIndent: caption ? getComputedStyle(caption).paddingLeft : undefined,
      font: text ? getComputedStyle(text).font : undefined,
      arrows: placed.map((arrow) => ({
        from: round(arrow.from.y), to: round(arrow.to.y), fromRow: round(arrow.fromRow), toRow: round(arrow.toRow),
      })),
    };
    const key = JSON.stringify(report);
    if (key !== lastReport) {
      lastReport = key;
      post({ type: 'geometry', report });
    }
  }

  function openInEditor(file: string | undefined, line: number | undefined, column?: number): void {
    if (file && line) {
      post({ type: 'open', file, line, column });
    }
  }

  let lastReport = '';

  document.querySelectorAll<HTMLElement>('.legend li').forEach((item, index) => {
    item.style.setProperty('--arrow', ARROW_COLORS[index % ARROW_COLORS.length]);
  });

  // A click on a line of code, or on a button that names one, puts the learner's editor at that line.
  document.querySelector('.focus')?.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const block = target?.closest<HTMLElement>('.block');
    const jump = target?.closest<HTMLElement>('.jump');
    if (jump) {
      const file = jump.dataset.file ?? block?.dataset.file;
      if (file) {
        openInEditor(file, Number(jump.dataset.line));
      }
      return;
    }
    if (!block) {
      return;
    }
    const row = target?.closest<HTMLElement>('.ln');
    if (row) {
      openInEditor(block.dataset.file, Number(row.dataset.ln), row.dataset.col ? Number(row.dataset.col) : undefined);
    }
  });

  document.querySelector('.popout')?.addEventListener('click', () => post({ type: 'popout' }));

  // The page can be sized and shown a moment after this script runs, so the arrows are measured
  // again whenever that may have happened: when the real font is in, whenever the page changes
  // size, and a few times after loading.
  draw(true);
  document.fonts.ready.then(() => draw(false));
  new ResizeObserver(() => draw(false)).observe(diagram);
  for (const delay of [120, 400, 1000]) {
    setTimeout(() => draw(false), delay);
  }

  post({ type: 'ready', render: data.renderId, arrows: arrows.length, blocks: document.querySelectorAll('.block').length });
})();
