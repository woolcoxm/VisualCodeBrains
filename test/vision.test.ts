import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { capture, choosePage, findBrowser, PAGE_HEIGHT, PAGE_WIDTH, PageLook, serve, stableOf, stampOf } from '../src/instructor/vision';

test('of several pictures of one window taken a moment apart, the one the program keeps showing is chosen', () => {
  assert.equal(stableOf(['a', 'a', 'a']), 2, 'a still window: the last of three alike');
  assert.equal(stableOf(['half', 'a', 'a', 'a', 'half', 'a']), 5, 'caught part-way through a drawing twice: a whole frame, the latest of them');
  assert.equal(stableOf(['a', 'b', 'c', 'd', 'e', 'f']), 5, 'a window that never stops changing: the latest');
  assert.equal(stableOf(['a', 'b', 'a', 'b', 'a', 'b']), 5, 'two states, as often as each other: the latest');
  assert.equal(stableOf(['a']), 0);
});

const browser = findBrowser(undefined);
/** A page that is nothing but a red screen, with a green square in its top left corner. */
const RED_PAGE = 'data:text/html,<body style="margin:0;background:rgb(200,30,30)"><div style="position:absolute;left:40px;top:40px;width:50px;height:50px;background:rgb(0,200,0)"></div></body>';

function room(): string {
  return mkdtempSync(path.join(tmpdir(), 'brain-vision-test-'));
}

test('the browser is found where the usual ones are put, or named in the settings', () => {
  const folder = room();
  try {
    const edge = path.join(folder, 'Microsoft', 'Edge', 'Application', 'msedge.exe');
    mkdirSync(path.dirname(edge), { recursive: true });
    writeFileSync(edge, '');
    const chrome = path.join(folder, 'Google', 'Chrome', 'Application', 'chrome.exe');
    mkdirSync(path.dirname(chrome), { recursive: true });
    writeFileSync(chrome, '');
    const env = { ProgramFiles: folder, LOCALAPPDATA: folder };
    // Edge first, since it is the one every Windows computer has.
    assert.equal(findBrowser('', 'win32', env), edge);
    assert.equal(findBrowser('  C:/elsewhere/browser.exe  ', 'win32', {}), 'C:/elsewhere/browser.exe');
    // On other systems, the ones on the path.
    mkdirSync(path.join(folder, 'bin'));
    writeFileSync(path.join(folder, 'bin', 'chromium'), '');
    assert.equal(findBrowser(undefined, 'linux', { PATH: `${path.delimiter}${path.join(folder, 'bin')}${path.delimiter}${path.join(folder, 'nowhere')}` }),
      path.join(folder, 'bin', 'chromium'));
    // Nothing installed means nothing found, and nothing made up.
    const empty = room();
    try {
      assert.equal(findBrowser(undefined, 'win32', { ProgramFiles: empty, LOCALAPPDATA: empty }), undefined);
      assert.equal(findBrowser(undefined, 'darwin', {}), undefined);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the page shown is the one the learner has open, then index.html, then the one nearest the top', () => {
  const files = ['site/about.html', 'src/index.html', 'game.html', 'notes.txt', 'site/index.htm', 'app.js'];
  assert.equal(choosePage(files, 'game.html'), 'game.html');
  // An open file that is not a page does not count.
  assert.equal(choosePage(files, 'app.js'), 'src/index.html');
  assert.equal(choosePage(['src/index.html', 'game.html']), 'src/index.html', 'index.html wins wherever it is');
  assert.equal(choosePage(['site/index.htm', 'src/index.html']), 'src/index.html', 'and index.html before index.htm');
  assert.equal(choosePage(['site/about.html', 'site/index.htm']), 'site/index.htm');
  assert.equal(choosePage(['z/index.html', 'a/deep/page.html', 'b/page.html']), 'z/index.html', 'index.html before any other page');
  assert.equal(choosePage(['z/deep/page.html', 'a/page.html', 'b/page.html']), 'a/page.html', 'with no index, the shallowest, then by name');
  assert.equal(choosePage(['notes.txt']), undefined, 'nothing a browser could show');
});

test('the stamp changes with the work, and only with the work', () => {
  const files = (css: string) => [{ path: 'style.css', lines: ['body {', css, '}'], open: false, changed: false, truncated: false }];
  assert.equal(stampOf({ files: files('red') }), stampOf({ files: files('red') }));
  assert.notEqual(stampOf({ files: files('red') }), stampOf({ files: files('blue') }));
  assert.notEqual(stampOf({ files: files('red') }), stampOf({ files: [{ ...files('red')[0], path: 'other.css' }] }));
});

test('a folder is served to this computer only, and nothing outside it', async () => {
  const folder = room();
  mkdirSync(path.join(folder, 'site'));
  const served = await serve(path.join(folder, 'site'));
  try {
    mkdirSync(path.join(folder, 'site', 'img'));
    writeFileSync(path.join(folder, 'site', 'index.html'), '<p>hello</p>');
    writeFileSync(path.join(folder, 'site', 'img', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(path.join(folder, 'secret.txt'), 'a password');
    const get = async (asked: string, method = 'GET'): Promise<Response> =>
      fetch(`${served.url}${asked}`, { method });
    const home = await get('/');
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(await home.text(), '<p>hello</p>');
    assert.match((await get('/img/logo.svg')).headers.get('content-type') ?? '', /image\/svg\+xml/);
    assert.equal((await get('/missing.html')).status, 404);
    assert.equal((await get('/img')).status, 404, 'a folder is not a page');
    assert.equal((await get('/..%2Fsecret.txt')).status, 404, 'nothing above the folder');
    assert.equal((await get('/%2e%2e%2fsecret.txt')).status, 404);
    assert.equal((await get('/%zz')).status, 404, 'an address that is not written properly');
    assert.equal((await get('/', 'POST')).status, 405);
    assert.equal(served.url.startsWith('http://127.0.0.1:'), true);
  } finally {
    await served.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a page is opened and photographed, as it looks when it opens', { skip: browser ? false : 'no browser on this computer' }, async () => {
  const picture = await capture(RED_PAGE, browser as string, new AbortController().signal);
  assert.equal(picture.mime, 'image/png');
  const png = Buffer.from(picture.base64, 'base64');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'a PNG file');
  const image = decode(png);
  assert.deepEqual([image.width, image.height], [PAGE_WIDTH, PAGE_HEIGHT]);
  near(pixel(image, 500, 500), [200, 30, 30], 'the red background of the page');
  near(pixel(image, 60, 60), [0, 200, 0], 'the green square on it');
});

test('the page is photographed when it has changed since the last picture, and not otherwise', { skip: browser ? false : 'no browser on this computer' }, async () => {
  const folder = room();
  const look = new PageLook();
  const signal = (): AbortSignal => new AbortController().signal;
  try {
    mkdirSync(path.join(folder, 'site'));
    writeFileSync(path.join(folder, 'site', 'index.html'), '<body style="margin:0;background:black"></body>');
    const request = (stamp: string) => ({ folder: path.join(folder, 'site'), page: 'index.html', browser: browser as string, stamp });
    // Nothing to open means nothing to take.
    assert.equal(await look.take({ ...request('a'), page: undefined }, signal()), undefined);

    const first = await look.take(request('a'), signal());
    assert.equal(first?.mime, 'image/png');
    assert.equal(first?.name, 'index.html');
    near(pixel(decode(Buffer.from(first?.base64 ?? '', 'base64')), 500, 500), [0, 0, 0], 'the black page');

    // The same work gives the same picture, so none is taken.
    assert.equal(await look.take(request('a'), signal()), undefined);
    const after = await look.take(request('b'), signal());
    assert.ok(after, 'changed work is looked at again');
    assert.equal(await look.take(request('b'), signal()), undefined, 'and then not again until it changes');
    look.reset();
    assert.ok(await look.take(request('b'), signal()), 'after a reset the page is looked at again, whatever changed');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a page that is being served elsewhere is photographed at its address', { skip: browser ? false : 'no browser on this computer' }, async () => {
  const folder = room();
  const served = await serve(folder);
  try {
    writeFileSync(path.join(folder, 'index.html'), '<body style="margin:0;background:rgb(0,0,255)"></body>');
    const look = new PageLook();
    const picture = await look.take(
      { folder, address: `${served.url}/index.html`, browser: browser as string, stamp: 'one' },
      new AbortController().signal,
    );
    assert.equal(picture?.name, `${served.url}/index.html`);
    near(pixel(decode(Buffer.from(picture?.base64 ?? '', 'base64')), 500, 500), [0, 0, 255], 'the blue page at its address');
  } finally {
    await served.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a browser that is not there says so, and one that is stopped is stopped', async () => {
  await assert.rejects(
    capture(RED_PAGE, path.join(tmpdir(), 'brain-no-such-browser', 'browser.exe'), new AbortController().signal),
    (error: unknown) => error instanceof Error && /ENOENT/.test(error.message),
  );
  const controller = new AbortController();
  const waiting = browser ? capture(RED_PAGE, browser, controller.signal) : undefined;
  controller.abort();
  await assert.rejects(waiting ?? Promise.reject(new Error('Stopped.')));
});

/** Colors as they came out are allowed to be a step off: a browser may round them its own way. */
function near(actual: number[], expected: number[], what: string): void {
  assert.equal(actual.length, expected.length, what);
  actual.forEach((value, index) => assert.ok(Math.abs(value - (expected[index] ?? 0)) <= 3, `${what}: got ${actual.join(',')}, wanted ${expected.join(',')}`));
}

/** The pixels of a PNG as a browser writes it: 8 bits per sample, with or without alpha, one filter at a time. */
function decode(png: Buffer): { width: number; height: number; data: Buffer } {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert.equal(png[24], 8, '8 bits per sample');
  assert.ok(png[25] === 2 || png[25] === 6, 'red, green and blue, with or without alpha');
  const channels = png[25] === 6 ? 4 : 3;
  const idat: Buffer[] = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.subarray(at + 4, at + 8).toString('latin1');
    if (type === 'IDAT') {
      idat.push(png.subarray(at + 8, at + 8 + length));
    }
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const data = Buffer.alloc(height * stride);
  for (let row = 0; row < height; row++) {
    const filter = raw[row * (stride + 1)];
    for (let index = 0; index < stride; index++) {
      const at = row * (stride + 1) + 1 + index;
      const left = index >= channels ? data[row * stride + index - channels] : 0;
      const up = row > 0 ? data[(row - 1) * stride + index] : 0;
      const corner = row > 0 && index >= channels ? data[(row - 1) * stride + index - channels] : 0;
      const value = raw[at];
      data[row * stride + index] = filter === 0 ? value
        : filter === 1 ? value + left
          : filter === 2 ? value + up
            : filter === 3 ? value + ((left + up) >> 1)
              : value + paeth(left, up, corner);
    }
  }
  return { width, height, data };
}

function paeth(left: number, up: number, corner: number): number {
  const estimate = left + up - corner;
  const distances = [Math.abs(estimate - left), Math.abs(estimate - up), Math.abs(estimate - corner)];
  return distances[0] <= distances[1] && distances[0] <= distances[2] ? left : distances[1] <= distances[2] ? up : corner;
}

/** The color of one pixel: red, green and blue. */
function pixel(image: { width: number; height: number; data: Buffer }, x: number, y: number): number[] {
  const channels = image.data.length / (image.width * image.height);
  return [...image.data.subarray((y * image.width + x) * channels, (y * image.width + x) * channels + 3)];
}
