import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import type { Picture } from './model';
import type { Snapshot } from './context';

/**
 * The instructor's eyes. A page shows things its code does not say: colors, where things
 * sit, whether something shows at all. So the page is opened in a browser on this computer,
 * with nothing else on screen and nothing of the learner's own browser, and a picture of it
 * is taken for the model.
 *
 * Nothing here knows about VS Code: the editor says which page and which folder, and this
 * opens it. It needs no package, only a browser that is already on the computer. Edge comes
 * with Windows, Chrome with most everything else.
 */

/** The window the page is opened in: the size of a small laptop's screen, so a page is laid out as the learner usually sees it. */
export const PAGE_WIDTH = 1024;
export const PAGE_HEIGHT = 700;
/** How long the page is given before its picture is taken, in the page's own time. A game moves this far, and no further. */
export const SETTLE_MS = 1500;
/** The browser is given this long to open the page and take the picture. */
const CAPTURE_TIMEOUT_MS = 20_000;
/** The first bytes of every PNG file. */
const PNG_SIGNATURE = '89504e470d0a1a0a';

/** A picture of the learner's page. */
export interface ShownPicture extends Picture {
  /** What it is a picture of: the page's path in the project, or its address. */
  name: string;
}

/**
 * The browser that opens the page: the one named in the settings, or the first of the
 * usual ones that is on this computer.
 */
export function findBrowser(
  setting: string | undefined,
  platform: string = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  exists: (file: string) => boolean = (file) => existsSync(file),
): string | undefined {
  if (setting?.trim()) {
    return setting.trim();
  }
  const windows = [env['ProgramFiles(x86)'], env.ProgramFiles].filter((root): root is string => Boolean(root));
  const candidates: (string | undefined)[] =
    platform === 'win32'
      ? [
        ...windows.map((root) => path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe')),
        ...windows.map((root) => path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe')),
        env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ]
      : platform === 'darwin'
        ? [
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
        ]
        : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'brave-browser', 'microsoft-edge', 'microsoft-edge-stable']
          .map((name) => onPath(name, env.PATH));
  return candidates.find((candidate): candidate is string => Boolean(candidate) && exists(candidate as string));
}

/** Where a program is, if it is in one of the folders on the path. */
function onPath(name: string, search: string | undefined): string | undefined {
  for (const folder of (search ?? '').split(path.delimiter)) {
    if (folder && existsSync(path.join(folder, name))) {
      return path.join(folder, name);
    }
  }
  return undefined;
}

/**
 * The page to show: the HTML file the learner has open, then `index.html`, then the HTML
 * file nearest the top of the project.
 */
export function choosePage(files: readonly string[], open?: string): string | undefined {
  const pages = files.filter((file) => /\.html?$/i.test(file));
  if (open && pages.includes(open)) {
    return open;
  }
  const depth = (file: string): number => file.split('/').length;
  const name = (file: string): string => file.slice(file.lastIndexOf('/') + 1);
  const byNearness = [...pages].sort((a, b) => depth(a) - depth(b) || a.localeCompare(b));
  const frontDoors = byNearness.filter((file) => /^index\.html?$/i.test(name(file)));
  return frontDoors.find((file) => /^index\.html$/i.test(name(file))) ?? frontDoors[0] ?? byNearness[0];
}

/**
 * A stamp for the work as text. The same stamp another time means that nothing the page is
 * made of has changed, so its picture would be the same.
 */
export function stampOf(snapshot: Pick<Snapshot, 'files'>): string {
  return createHash('sha256').update(snapshot.files.map((file) => `${file.path}\n${file.lines.join('\n')}`).join('\0')).digest('hex');
}

const TYPES = new Map<string, string>([
  ['.html', 'text/html; charset=utf-8'], ['.htm', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'], ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'], ['.map', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.gif', 'image/gif'],
  ['.webp', 'image/webp'], ['.ico', 'image/x-icon'], ['.avif', 'image/avif'],
  ['.woff', 'font/woff'], ['.woff2', 'font/woff2'], ['.ttf', 'font/ttf'], ['.otf', 'font/otf'],
  ['.txt', 'text/plain; charset=utf-8'], ['.md', 'text/plain; charset=utf-8'], ['.xml', 'application/xml'], ['.wasm', 'application/wasm'],
]);

export interface Served {
  /** The folder's address, such as `http://127.0.0.1:54321`. */
  url: string;
  close: () => Promise<void>;
}

/**
 * Serves a folder to the browser on this computer, and to nothing else, so that a page
 * opens the way it would on a website: its own files beside it, and scripts that fetch
 * allowed to. Only files inside the folder can be reached.
 */
export async function serve(folder: string): Promise<Served> {
  const root = path.resolve(folder);
  const server: Server = createServer((request, response) => {
    void handle(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };

  async function handle(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse): Promise<void> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405).end();
      return;
    }
    let file: string | undefined;
    try {
      const asked = decodeURIComponent((request.url ?? '/').split(/[?#]/)[0]);
      file = path.resolve(root, asked.replace(/^[/\\]+/, ''));
      if (asked.endsWith('/')) {
        file = path.join(file, 'index.html');
      }
    } catch {
      file = undefined; // an address that is not written properly asks for nothing
    }
    const inside = file !== undefined && path.resolve(file).startsWith(root + path.sep);
    const info = file && inside ? await stat(file).catch(() => undefined) : undefined;
    if (!file || !info?.isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'content-type': TYPES.get(path.extname(file).toLowerCase()) ?? 'application/octet-stream',
      'content-length': info.size,
      'cache-control': 'no-store',
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    createReadStream(file).on('error', () => response.destroy()).pipe(response);
  }

  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}

/**
 * Opens a page and takes a picture of it. The browser runs without a window, in a profile
 * of its own that is thrown away afterwards, so the learner's own browser is neither
 * touched nor read.
 */
export async function capture(url: string, browser: string, signal: AbortSignal): Promise<Picture> {
  const room = await mkdtemp(path.join(tmpdir(), 'brain-page-'));
  try {
    const file = path.join(room, 'page.png');
    const child = spawn(browser, [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${PAGE_WIDTH},${PAGE_HEIGHT}`,
      `--virtual-time-budget=${SETTLE_MS}`,
      `--user-data-dir=${path.join(room, 'profile')}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-sync',
      '--disable-background-networking',
      '--disable-component-update',
      `--screenshot=${file}`,
      url,
    ], { stdio: 'ignore', windowsHide: true });
    await finished(child, signal);
    const png = await readFile(file);
    if (png.subarray(0, 8).toString('hex') !== PNG_SIGNATURE) {
      throw new Error('The browser did not take a picture.');
    }
    return { mime: 'image/png', base64: png.toString('base64') };
  } finally {
    // The browser can take a moment to let go of its profile.
    await rm(room, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch(() => undefined);
  }
}

/** Waits for the browser to finish, but not for ever, and not past the learner's patience. */
function finished(child: ChildProcess, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = (): void => {
      child.kill();
    };
    const stopped = (): Error => (signal.reason instanceof Error ? signal.reason : new Error('Stopped.'));
    if (signal.aborted) {
      stop();
      reject(stopped());
      return;
    }
    const timer = setTimeout(() => {
      stop();
      reject(new Error('The browser took too long to take a picture.'));
    }, CAPTURE_TIMEOUT_MS);
    signal.addEventListener('abort', stop, { once: true });
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      if (signal.aborted) {
        reject(stopped());
      } else {
        resolve();
      }
    });
  });
}

export interface LookRequest {
  /** The learner's project, served to the browser. */
  folder: string;
  /** The page to open, by its path from the folder. Left out when `address` is given. */
  page?: string;
  /** Where the page lives when it runs on a server of its own. */
  address?: string;
  /** The program that opens it. */
  browser: string;
  /** What the work looks like as text, from `stampOf`. */
  stamp: string;
}

/** Takes a picture of the learner's page, and only when the page has changed since the last one. */
export class PageLook {
  private last: { stamp: string; name: string } | undefined;

  /** The picture, or nothing when there is no page to open, or when it has not changed since the last picture. */
  async take(request: LookRequest, signal: AbortSignal): Promise<ShownPicture | undefined> {
    const name = request.address || request.page;
    if (!name) {
      return undefined;
    }
    if (this.last?.stamp === request.stamp && this.last.name === name) {
      return undefined;
    }
    const picture = request.address
      ? await capture(request.address, request.browser, signal)
      : await this.ofFile(request as LookRequest & { page: string }, signal);
    this.last = { stamp: request.stamp, name };
    return { ...picture, name };
  }

  /** Forgets the last picture, so that the next look takes one whether or not the page changed. */
  reset(): void {
    this.last = undefined;
  }

  private async ofFile(request: LookRequest & { page: string }, signal: AbortSignal): Promise<Picture> {
    const served = await serve(request.folder);
    try {
      const page = request.page.split(/[\\/]/).filter(Boolean).map(encodeURIComponent).join('/');
      return await capture(`${served.url}/${page}`, request.browser, signal);
    } finally {
      await served.close();
    }
  }
}
