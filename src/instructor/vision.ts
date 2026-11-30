import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Picture } from './model';
import type { Snapshot } from './context';
import { screenPage, type Screen } from './screen';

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
/** How long the browser is given to open a page and take its picture of it. A browser starting cold on a slow or busy computer takes a while. */
const CAPTURE_TIMEOUT_MS = 40_000;
/** The first bytes of every PNG file. */
const PNG_SIGNATURE = '89504e470d0a1a0a';

/** A picture of the learner's page, or of their program running. */
export interface ShownPicture extends Picture {
  /** What it is a picture of: the page's path in the project, or its address. */
  name: string;
  /** Which kind of thing it shows, which decides what the instructor is told about it. */
  of?: 'page' | 'screen' | 'window';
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
 * touched nor read. With `page`, that page is written to a file first and opened from
 * there, since a page of any length does not fit on a command line.
 */
export async function capture(url: string, browser: string, signal: AbortSignal, page?: string): Promise<Picture> {
  const room = await mkdtemp(path.join(tmpdir(), 'brain-page-'));
  try {
    const file = path.join(room, 'page.png');
    const opened = page === undefined ? url : pathToFileURL(path.join(room, 'page.html')).href;
    if (page !== undefined) {
      await writeFile(path.join(room, 'page.html'), page, 'utf8');
    }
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
      opened,
    ], { stdio: 'ignore', windowsHide: true });
    await finished(child, signal, 'The browser took too long to take a picture.');
    return await pictureIn(file, 'The browser did not take a picture.');
  } finally {
    // The browser can take a moment to let go of its profile.
    await rm(room, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch(() => undefined);
  }
}

/** A screen a program drew in the terminal, as a picture for a model that sees. */
export async function captureScreen(screen: Screen, browser: string, signal: AbortSignal): Promise<Picture> {
  return capture('', browser, signal, screenPage(screen));
}

/** How long a program is given to open its window. A build squeezed into the same command as the start takes time too. */
const WINDOW_TIMEOUT_MS = 45_000;
/** The most pictures taken of one window, a moment apart, and how long apart they are. */
const MOST_PICTURES = 6;
const PICTURE_GAP_MS = 120;

/**
 * Which of several pictures of one window, taken a moment apart, shows the window as it
 * is. A program that redraws many times a second, as a game does, can be caught part-way
 * through a drawing: a wall not yet drawn, a line not yet there. Such a picture is
 * different each time, while the finished window comes out the same each time, so the
 * picture seen most often is the one the program keeps showing. When no two are alike the
 * program is moving, and the latest is as good as any.
 */
export function stableOf(hashes: readonly string[]): number {
  const times = new Map<string, number>();
  for (const hash of hashes) {
    times.set(hash, (times.get(hash) ?? 0) + 1);
  }
  let best = hashes.length - 1;
  for (let index = hashes.length - 1; index >= 0; index--) {
    if ((times.get(hashes[index] as string) ?? 0) > (times.get(hashes[best] as string) ?? 0)) {
      best = index;
    }
  }
  return best;
}

/**
 * A picture of the window that a program opened: the first window of any size that
 * belongs to the program, or to something the program started. The program is left
 * running, for the learner to close. Windows only, for now: it is done with the system's
 * own means, and nothing is installed. The window is photographed a few times, a moment
 * apart, and the picture the program keeps showing is the one given.
 */
export async function captureWindow(rootProcess: number, settleMs: number, signal: AbortSignal): Promise<Picture> {
  if (process.platform !== 'win32') {
    throw new Error('Brain can photograph the window of a program on Windows only, for now.');
  }
  const room = await mkdtemp(path.join(tmpdir(), 'brain-window-'));
  try {
    const file = path.join(room, 'window.png');
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(WINDOW_SCRIPT, 'utf16le').toString('base64')], {
      env: { ...process.env, BRAIN_WINDOW_ROOT: String(rootProcess), BRAIN_WINDOW_OUT: file, BRAIN_WINDOW_SETTLE: String(Math.round(settleMs)) },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let said = '';
    let faults = '';
    child.stdout.on('data', (chunk: Buffer) => { said += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { faults += chunk.toString(); });
    await finished(child, signal, 'Finding the window of the program took too long.', WINDOW_TIMEOUT_MS + 30_000);
    let answer = '{}';
    for (const line of said.split(/\r?\n/)) {
      if (line.trim().startsWith('{')) {
        answer = line.trim();
      }
    }
    const read = JSON.parse(answer) as { ok?: boolean; problem?: string; hashes?: unknown };
    if (!read.ok) {
      // What the script said when it said nothing else is passed on: it is the only account of what went wrong.
      const first = faults.trim().split(/\r?\n/)[0]?.trim().slice(0, 200);
      const why = read.problem ?? (first || undefined) ?? 'nothing was said';
      throw new Error(read.problem === 'no window'
        ? 'The program opened no window.'
        : `The window of the program could not be photographed. (${why})`);
    }
    const hashes = Array.isArray(read.hashes) ? read.hashes.filter((hash): hash is string => typeof hash === 'string') : [];
    if (hashes.length === 0) {
      throw new Error('The window of the program came out empty.');
    }
    return await pictureIn(path.join(room, `window-${stableOf(hashes) + 1}.png`), 'The window of the program came out empty.');
  } finally {
    await rm(room, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch(() => undefined);
  }
}

/** Reads a picture that was taken to a file, and makes sure there is one. */
async function pictureIn(file: string, missing: string): Promise<Picture> {
  const png = await readFile(file).catch(() => Buffer.alloc(0));
  if (png.subarray(0, 8).toString('hex') !== PNG_SIGNATURE) {
    throw new Error(missing);
  }
  return { mime: 'image/png', base64: png.toString('base64') };
}

/**
 * Asks Windows for the window of a program, by the number of the process that started it
 * and of everything that process started, and photographs it. It writes one line saying
 * how it went.
 */
const WINDOW_SCRIPT = [
  '$ErrorActionPreference = \'Stop\'',
  'Add-Type -AssemblyName System.Drawing',
  'Add-Type -ReferencedAssemblies System.Drawing @"',
  'using System;',
  'using System.Collections.Generic;',
  'using System.Drawing;',
  'using System.Drawing.Imaging;',
  'using System.Runtime.InteropServices;',
  'public class BrainWindow {',
  '  public delegate bool Visitor(IntPtr handle, IntPtr param);',
  '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }',
  '  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }',
  '  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();',
  '  [DllImport("user32.dll")] public static extern bool EnumWindows(Visitor visit, IntPtr param);',
  '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr handle);',
  '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr handle, out uint process);',
  '  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr handle, out RECT rect);',
  '  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr handle, out POINT point);',
  '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr handle);',
  '  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr handle, IntPtr target, uint flags);',
  '  public static int ClientTop(IntPtr handle) {',
  '    RECT window; GetWindowRect(handle, out window);',
  '    POINT corner; ClientToScreen(handle, out corner);',
  '    return corner.Y - window.Top;',
  '  }',
  '  public static string Hash(Bitmap picture, int fromRow) {',
  '    int top = Math.Max(0, Math.Min(fromRow, picture.Height - 1));',
  '    BitmapData data = picture.LockBits(new Rectangle(0, top, picture.Width, picture.Height - top), ImageLockMode.ReadOnly, picture.PixelFormat);',
  '    int size = data.Stride * (picture.Height - top);',
  '    byte[] bytes = new byte[size];',
  '    Marshal.Copy(data.Scan0, bytes, 0, size);',
  '    picture.UnlockBits(data);',
  '    using (System.Security.Cryptography.MD5 md5 = System.Security.Cryptography.MD5.Create()) { return BitConverter.ToString(md5.ComputeHash(bytes)); }',
  '  }',
  '  public static List<IntPtr> Of(HashSet<uint> processes) {',
  '    List<IntPtr> found = new List<IntPtr>();',
  '    EnumWindows(delegate(IntPtr handle, IntPtr param) {',
  '      uint process;',
  '      GetWindowThreadProcessId(handle, out process);',
  '      if (processes.Contains(process) && IsWindowVisible(handle)) { found.Add(handle); }',
  '      return true;',
  '    }, IntPtr.Zero);',
  '    return found;',
  '  }',
  '}',
  '"@',
  '[BrainWindow]::SetProcessDPIAware() | Out-Null',
  '$root = [uint32]$env:BRAIN_WINDOW_ROOT',
  '$out = $env:BRAIN_WINDOW_OUT',
  '$settle = [int]$env:BRAIN_WINDOW_SETTLE',
  '# Everything the program started, found afresh each time, since a window can come from a process that starts late.',
  'function Family([uint32]$root) {',
  '  $family = New-Object \'System.Collections.Generic.HashSet[uint32]\'',
  '  $queue = New-Object \'System.Collections.Generic.Queue[uint32]\'',
  '  $queue.Enqueue($root)',
  '  $byParent = @{}',
  '  foreach ($one in (Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId)) {',
  '    $key = [uint32]$one.ParentProcessId',
  '    if (-not $byParent.ContainsKey($key)) { $byParent[$key] = @() }',
  '    $byParent[$key] += [uint32]$one.ProcessId',
  '  }',
  '  while ($queue.Count -gt 0) {',
  '    $id = $queue.Dequeue()',
  '    if ($family.Add($id)) { foreach ($kid in $byParent[$id]) { $queue.Enqueue($kid) } }',
  '  }',
  '  return $family',
  '}',
  '$deadline = (Get-Date).AddMilliseconds(' + WINDOW_TIMEOUT_MS + ')',
  '$window = [IntPtr]::Zero',
  'while ($window -eq [IntPtr]::Zero -and (Get-Date) -lt $deadline) {',
  '  foreach ($handle in [BrainWindow]::Of((Family $root))) {',
  '    $rect = New-Object BrainWindow+RECT',
  '    [BrainWindow]::GetWindowRect($handle, [ref]$rect) | Out-Null',
  '    if (($rect.Right - $rect.Left) -ge 250 -and ($rect.Bottom - $rect.Top) -ge 150) { $window = $handle; break }',
  '  }',
  '  if ($window -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 400 }',
  '}',
  'if ($window -eq [IntPtr]::Zero) { Write-Output \'{"ok":false,"problem":"no window"}\'; exit 0 }',
  'Start-Sleep -Milliseconds $settle',
  '[BrainWindow]::SetForegroundWindow($window) | Out-Null',
  'Start-Sleep -Milliseconds 500',
  '$rect = New-Object BrainWindow+RECT',
  '[BrainWindow]::GetWindowRect($window, [ref]$rect) | Out-Null',
'$width = $rect.Right - $rect.Left',
'$height = $rect.Bottom - $rect.Top',
'# The window is asked to draw itself, which works even when it is behind another. If it cannot, its place on screen is copied.',
'# It is asked more than once, a moment apart: a program that redraws all the time can be caught part-way through a drawing, and the picture seen most often is the one it keeps showing. Only what the program itself drew is compared: the title bar changes for a moment after the window comes forward.',
'$fromRow = [BrainWindow]::ClientTop($window)',
'$hashes = @()',
'for ($i = 1; $i -le ' + MOST_PICTURES + '; $i++) {',
'  $bitmap = New-Object System.Drawing.Bitmap $width, $height',
'  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)',
'  $target = $graphics.GetHdc()',
'  $printed = [BrainWindow]::PrintWindow($window, $target, 2)',
'  $graphics.ReleaseHdc($target)',
'  if (-not $printed) { $graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size) }',
'  $bitmap.Save((Join-Path (Split-Path $out) ("window-{0}.png" -f $i)), [System.Drawing.Imaging.ImageFormat]::Png)',
'  $hashes += [BrainWindow]::Hash($bitmap, $fromRow)',
'  $graphics.Dispose()',
'  $bitmap.Dispose()',
'  if ($i -ge 3 -and $hashes[$i - 1] -eq $hashes[$i - 2] -and $hashes[$i - 2] -eq $hashes[$i - 3]) { break }',
'  Start-Sleep -Milliseconds ' + PICTURE_GAP_MS + '',
'}',
'Write-Output (\'{"ok":true,"hashes":["\' + ($hashes -join \'","\') + \'"]}\')',
].join('\n');
/** Waits for a process to finish, but not for ever, and not past the learner's patience. */
function finished(child: ChildProcess, signal: AbortSignal, tooLong: string, limitMs = CAPTURE_TIMEOUT_MS): Promise<void> {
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
      reject(new Error(tooLong));
    }, limitMs);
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
    return { ...picture, name, of: 'page' };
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
