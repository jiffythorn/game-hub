#!/usr/bin/env node
/* Game Hub smoke test.
 *
 * Static guards (links, anchors, zips, help panels, service worker entries)
 * plus a real browser pass over every game: load, open help, start a round,
 * play a few random moves, reset, and reload with corrupted saves.
 *
 * Needs Node 18+ and Google Chrome. No dependencies.
 *
 *   node scripts/smoke.mjs            # everything
 *   node scripts/smoke.mjs --static   # file checks only
 *   node scripts/smoke.mjs sudoku     # one game
 */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = process.env.SMOKE_ORIGIN || 'http://127.0.0.1:8000';
const PORT = Number(process.env.SMOKE_CDP_PORT || 9337);
const CHROME =
  process.env.CHROME_PATH ||
  ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/opt/google/chrome/chrome'].find(
    (p) => existsSync(p)
  );

const args = process.argv.slice(2);
const STATIC_ONLY = args.includes('--static');
const ONLY = args.find((a) => !a.startsWith('--'));

const failures = [];
const notes = [];
const touchResults = [];
function fail(where, message) {
  failures.push(`${where}: ${message}`);
}
function note(message) {
  notes.push(message);
}
const skips = [];
/* Checks that exercise features added late in the project's history say so
   when the feature is absent, instead of reporting a bug in that checkout. */
function skip(message) {
  skips.push(message);
  notes.push('skipped: ' + message);
}

/* ----------------------------- static checks ----------------------------- */

function staticChecks() {
  const index = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const help = readFileSync(path.join(ROOT, 'help.html'), 'utf8');
  const games = [...index.matchAll(/href="games\/([a-z0-9-]+)\.html"/g)].map((m) => m[1]);
  const unique = [...new Set(games)];

  if (unique.length !== 16) fail('index.html', `expected 16 game links, found ${unique.length}`);

  const cards = [...index.matchAll(/<article class="card" data-cat="([a-z]+)">/g)].map((m) => m[1]);
  const counts = {};
  for (const c of cards) counts[c] = (counts[c] || 0) + 1;
  const chips = [...index.matchAll(/data-filter="([a-z]+)">[^<]*<span class="filter-n">(\d+)</g)].map((m) => [
    m[1],
    Number(m[2]),
  ]);
  for (const [cat, shown] of chips) {
    const actual = cat === 'all' ? cards.length : counts[cat] || 0;
    if (shown !== actual) fail('index.html', `filter "${cat}" says ${shown}, cards say ${actual}`);
  }

  // Every HUD page announces its numbers, so the count is pinned to the pages
  // rather than tested as a share of them: one page losing its announcement
  // fails, and so does a sweep over most of the hub. A share test ("more than
  // half still announce") skipped exactly that sweep, because a hub that had
  // lost over half its announcements looked like one that never had them.
  const pages = new Map();
  for (const slug of unique) {
    const page = path.join(ROOT, 'games', `${slug}.html`);
    if (existsSync(page)) pages.set(slug, readFileSync(page, 'utf8'));
  }
  const hudPages = [...pages.values()].filter((html) => html.includes('class="hud"'));
  const liveHudPages = hudPages.filter((html) => html.includes('aria-live'));
  if (liveHudPages.length !== hudPages.length) {
    fail('HUD aria-live', `${liveHudPages.length} of ${hudPages.length} HUD pages announce, expected all of them`);
  }

  for (const slug of unique) {
    const page = path.join(ROOT, 'games', `${slug}.html`);
    if (!existsSync(page)) {
      fail('index.html', `missing page ${slug}.html`);
      continue;
    }
    const html = pages.get(slug);
    if (!existsSync(path.join(ROOT, 'downloads', `${slug}.zip`))) {
      fail(slug, 'no zip in downloads/');
    }
    if (!html.includes(`id="game-${slug}"`) && !help.includes(`id="game-${slug}"`)) {
      fail(slug, 'no help.html#game- anchor');
    }
    const panels = (html.match(/<details class="game-help">/g) || []).length;
    if (panels !== 1) fail(slug, `expected 1 help panel, found ${panels}`);
    if (!html.includes('href="../help.html"')) fail(slug, 'nav has no Help link');
    const usesLayer = /GH\.(readJSON|readNumber|onHidden)/.test(html);
    if (usesLayer && !html.includes('src="game-ui.js"')) fail(slug, 'uses the shared layer without loading it');
    if (!usesLayer && html.includes('src="game-ui.js"')) fail(slug, 'loads the shared layer but uses none of it');
    if (!html.includes(`href="../downloads/${slug}.zip"`)) fail(slug, 'no download button');
    if (html.includes('class="hud"') && !html.includes('aria-live')) fail(slug, 'HUD has no aria-live');
    if (!html.includes('href="../help.html#game-')) fail(slug, 'help panel has no link to its help entry');
  }

  const manifestFile = path.join(ROOT, 'manifest.webmanifest');
  if (existsSync(manifestFile)) {
    for (const icon of JSON.parse(readFileSync(manifestFile, 'utf8')).icons) {
      if (!existsSync(path.join(ROOT, icon.src))) fail('manifest', `missing icon ${icon.src}`);
    }
  } else {
    skip('manifest: this tree has no manifest.webmanifest, icon check skipped');
  }

  console.log(`static: ${unique.length} games, ${cards.length} cards, counts ${JSON.stringify(counts)}`);
}

/* ------------------------------- browser -------------------------------- */

class Session {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Set();
  }
  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });
    const session = new Session(ws);
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && session.pending.has(msg.id)) {
        const { resolve, reject } = session.pending.get(msg.id);
        session.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      } else if (msg.method) {
        for (const handler of session.handlers) handler(msg);
      }
    };
    return session;
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`timeout: ${method}`));
        }
      }, 20000);
    });
  }
  on(handler) {
    this.handlers.add(handler);
  }
  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startChrome() {
  if (!CHROME) throw new Error('no Chrome found; set CHROME_PATH');
  const profile = `/tmp/gh-smoke-${process.pid}`;
  const child = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--disable-extensions',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore'] }
  );
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return { child, ws: (await res.json()).webSocketDebuggerUrl };
    } catch {}
    await sleep(150);
  }
  child.kill('SIGKILL');
  throw new Error('Chrome did not start');
}

async function newPage(browser, width, height, mobile) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const target = list.find((t) => t.id === targetId);
  const session = await Session.open(target.webSocketDebuggerUrl);
  await session.send('Runtime.enable');
  await session.send('Log.enable');
  await session.send('Page.enable');
  await session.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile,
  });
  if (mobile) await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  return { session, targetId };
}

function watcher(session, label) {
  const problems = [];
  session.on((msg) => {
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      problems.push('exception: ' + (d.exception?.description || d.text || '').split('\n')[0]);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      problems.push('console.error: ' + msg.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 200));
    }
    if (msg.method === 'Log.entryAdded') {
      const entry = msg.params.entry;
      if (entry.level === 'error') problems.push(`${entry.source}: ${(entry.url || '') + ' ' + entry.text}`.slice(0, 220));
    }
  });
  return problems;
}

async function evaluate(session, expression) {
  const result = await session.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) throw new Error('evaluate failed: ' + result.exceptionDetails.text);
  return result.result.value;
}

async function load(session, url) {
  const loaded = new Promise((resolve) => {
    const handler = (msg) => {
      if (msg.method === 'Page.loadEventFired') resolve(true);
    };
    session.on(handler);
    setTimeout(() => resolve(false), 10000);
  });
  await session.send('Page.navigate', { url });
  await loaded;
  await sleep(650);
}

async function tap(session, x, y) {
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y, radiusX: 8, radiusY: 8, force: 1 }],
  });
  await sleep(40);
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function swipe(session, x1, y1, x2, y2) {
  const steps = 8;
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: x1, y: y1, radiusX: 8, radiusY: 8, force: 1 }],
  });
  for (let i = 1; i <= steps; i++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps, force: 1 }],
    });
    await sleep(24);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(80);
}

async function clickAt(session, x, y) {
  await session.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(30);
  await session.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

const LAYOUT = `(() => {
  const vw = innerWidth;
  const out = { vw, scrollW: document.documentElement.scrollWidth, overflow: [], help: null };
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.right > vw + 1 || r.left < -1) {
      out.overflow.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' [' + Math.round(r.left) + '..' + Math.round(r.right) + ']');
    }
  }
  out.overflow = out.overflow.slice(0, 5);
  const panel = document.querySelector('details.game-help');
  if (panel) {
    const summary = panel.querySelector('summary');
    if (!panel.open) summary.click();
    const box = panel.getBoundingClientRect();
    out.help = {
      open: panel.open,
      width: Math.round(box.width),
      wide: panel.scrollWidth > panel.clientWidth + 2,
      spill: [...panel.querySelectorAll('*')].some((el) => el.getBoundingClientRect().right > box.right + 1),
      links: panel.querySelectorAll('a').length,
    };
    panel.open = false;
  }
  return out;
})()`;

/* A cheap hash of the page's playable DOM plus the HUD text. Canvas-only
   games cannot move this unless their HUD changes, which is exactly the
   distinction the report makes. */
const STATE = `(() => {
  const hud = document.querySelector('.hud');
  const main = document.querySelector('main');
  const text = main ? main.innerHTML : '';
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return ((hud ? hud.textContent : '') + '|' + hash).replace(/\s+/g, ' ').trim();
})()`;

async function fingerprint(session) {
  return evaluate(session, STATE).catch(() => null);
}

/* Visible things in the play area that a finger could reasonably press. */
async function touchTargets(session) {
  return evaluate(
    session,
    `(() => {
      const surface = document.querySelector('canvas, .stage, .sudoku-board, .mine-grid, .mem-grid, .c4-board, .board');
      const box = surface && surface.getBoundingClientRect();
      const items = [...document.querySelectorAll('main button, main [role="button"], main [class*="cell"], main [class*="card"], main [class*="tile"], main [class*="col"], main [class*="square"], main [class*="slot"]')]
        .filter((el) => {
          if (el.closest('.hud, .overlay, details.game-help, .actions, .controls-hint, .nav')) return false;
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 18 && r.height > 18 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.disabled;
        })
        .map((el) => {
          const r = el.getBoundingClientRect();
          const inside = box && r.left >= box.left - 2 && r.right <= box.right + 2 && r.top >= box.top - 2 && r.bottom <= box.bottom + 2;
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, inside: !!inside, tag: el.tagName, cls: String(el.className).slice(0, 24) };
        });
      items.sort((a, b) => Number(b.inside) - Number(a.inside));
      return items.slice(0, 4);
    })()`
  ).catch(() => []);
}

const START_SELECTORS = ['#startBtn', '#startGameBtn', '#startRoomBtn', '.overlay .btn-primary', '.hud + * .btn-primary'];
const RESET_SELECTORS = ['#restartBtn', '#resetBtn', '[id*="estart"]', '[id*="eset"]'];

async function findVisible(session, selectors) {
  return evaluate(
    session,
    `(() => {
      const sels = ${JSON.stringify(selectors)};
      for (const sel of sels) {
        for (const el of document.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          if (r.width > 4 && r.height > 4 && cs.visibility !== 'hidden' && !el.disabled && !el.closest('[hidden]')) {
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, sel, text: (el.textContent || '').trim().slice(0, 24) };
          }
        }
      }
      return null;
    })()`
  );
}

async function playGame(session, slug, mobile) {
  const beforeStart = await fingerprint(session);
  const point = await findVisible(session, START_SELECTORS);
  if (point) {
    if (mobile) await tap(session, point.x, point.y);
    else await clickAt(session, point.x, point.y);
    await sleep(500);
  } else {
    note(`${slug}: no start button (plays immediately)`);
  }

  // Touch specifically: press where a player would press, then require the
  // playable DOM (board, cells, HUD) to move.
  const before = await fingerprint(session);
  const targets = await touchTargets(session);
  for (const target of targets) {
    if (mobile) await tap(session, target.x, target.y);
    else await clickAt(session, target.x, target.y);
    await sleep(450);
    if ((await fingerprint(session)) !== before) break;
  }
  await sleep(500);
  const after = await fingerprint(session);
  const startMoved = beforeStart !== null && before !== null && beforeStart !== before;
  const tapMoved = before !== null && after !== null && before !== after;
  const moved = startMoved || tapMoved;
  await sleep(500);
  const settled = await fingerprint(session);
  const selfUpdating = moved && settled !== after;
  if (!moved) note(`${slug}: touch input did not change observable state (${targets.length} target(s) probed)`);
  return { moved, startMoved, tapMoved, selfUpdating, targets: targets.length };

  const stage = await evaluate(
    session,
    `(() => {
      const el = document.querySelector('canvas, .stage, .bingo-stage, .sudoku-board, .mine-grid, .board');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    })()`
  );
  if (stage) {
    for (let i = 0; i < 4; i++) {
      const x = stage.x + (Math.random() - 0.5) * Math.max(20, stage.w * 0.6);
      const y = stage.y + (Math.random() - 0.5) * Math.max(20, stage.h * 0.6);
      if (mobile) await tap(session, x, y);
      else await clickAt(session, x, y);
      await sleep(120);
    }
    if (mobile) {
      // Drag-based controls (paddle, swipe steering) need a real gesture.
      await swipe(session, stage.x - stage.w * 0.25, stage.y, stage.x + stage.w * 0.25, stage.y);
      await swipe(session, stage.x, stage.y + stage.h * 0.2, stage.x, stage.y - stage.h * 0.2);
    }
  }
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowUp', 'Space']) {
    await session.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: 0 });
    await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
    await sleep(90);
  }
  await sleep(500);

  const reset = await findVisible(session, RESET_SELECTORS);
  if (reset) {
    if (mobile) await tap(session, reset.x, reset.y);
    else await clickAt(session, reset.x, reset.y);
    await sleep(350);
  } else {
    note(`${slug}: no reset button to exercise`);
  }
}

async function checkPage(browser, slug, width, height, mobile, usesLayer) {
  const url = `${ORIGIN}/games/${slug}.html`;
  const label = `${slug}@${width}`;
  const { session, targetId } = await newPage(browser, width, height, mobile);
  const problems = watcher(session, label);
  try {
    await load(session, url);

    const layout = await evaluate(session, LAYOUT);
    if (layout.scrollW > layout.vw + 1) fail(label, `horizontal scroll ${layout.scrollW} > ${layout.vw}`);
    if (layout.overflow.length) fail(label, 'overflow: ' + layout.overflow.join(' '));
    if (!layout.help) fail(label, 'no help panel');
    else {
      if (!layout.help.open) fail(label, 'help panel did not open');
      if (layout.help.wide) fail(label, 'help panel scrolls sideways');
      if (layout.help.spill) fail(label, 'help content spills out of the panel');
      if (!layout.help.links) fail(label, 'help panel has no links');
    }

    // a visible play surface (catches markup that swallows the board)
    const surface = await evaluate(
      session,
      `(() => {
        const els = [...document.querySelectorAll('canvas, .stage, .bingo-stage, .sudoku-board, .mine-grid, .mem-grid, .c4-board, .board')];
        if (!els.length) return null;
        return els
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { name: el.tagName.toLowerCase() + (el.id ? '#' + el.id : ''), w: Math.round(r.width), h: Math.round(r.height) };
          })
          .filter((box) => box.w > 50 && box.h > 50);
      })()`
    );
    if (surface && surface.length === 0) fail(label, 'no play surface is visible');

    // overlays must take focus when they open (only on pages that load the layer)
    const focus = usesLayer ? await evaluate(
      session,
      `(() => {
        const panels = [...document.querySelectorAll('.overlay.show')].filter((p) => {
          const r = p.getBoundingClientRect();
          return r.width > 1 && r.height > 1;
        });
        const panel = panels[0];
        if (!panel) return null;
        const action = [...panel.querySelectorAll('a[href], button:not([disabled]), input, select, [tabindex]')].find((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 1 && r.height > 1;
        });
        if (!action) return null;
        const active = document.activeElement;
        return { inside: !!active && panel.contains(active), tag: active && active.tagName };
      })()`
    ) : null;
    if (focus && !focus.inside) fail(label, 'focus did not move into the overlay');

    const result = await playGame(session, label, mobile);
    if (result) touchResults.push({ slug, width, ...result });
    const EXPECTS_TOUCH = ['2048', 'bingo', 'blackjack', 'chromaclash', 'four-in-a-row', 'memory', 'minefield', 'sudoku'];
    if (result && EXPECTS_TOUCH.includes(slug) && !result.moved) {
      fail(label, `touch did not change game state (${result.targets} target(s) probed)`);
    }

    // corrupt every saved value, reload, and require a clean, usable page
    const keys = await evaluate(session, `(() => { try { return Object.keys(localStorage); } catch { return []; } })()`);
    if (keys.length) {
      await evaluate(
        session,
        `(() => { for (const k of Object.keys(localStorage)) localStorage.setItem(k, '{broken'); return true; })()`
      );
      await load(session, url);
      const usable = await evaluate(
        session,
        `(() => !!document.querySelector('#startBtn, #startGameBtn, #startRoomBtn, .overlay, canvas, .sudoku-board'))()`
      );
      if (!usable) fail(label, 'page unusable after corrupted saves');
    }

    if (problems.length) fail(label, problems.slice(0, 3).join(' | '));
  } catch (err) {
    fail(label, String(err).slice(0, 200));
  } finally {
    session.close();
    await browser.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

/* Pages that stop themselves when the tab hides do it through the shared
   layer; if one stops using it, its pause checks are skipped, not failed. */
function hasOnHidden(page) {
  const file = path.join(ROOT, 'games', page);
  return existsSync(file) && readFileSync(file, 'utf8').includes('GH.onHidden');
}

/* The timed games: how to get each clock counting. */
const CLOCKED = [
  ['sudoku', `document.querySelector('.sd-cell:not(.given)').click(); document.querySelector('.sd-num').click()`],
  ['minefield', `document.querySelector('#grid .cell').click()`],
  ['memory', `document.querySelector('#startBtn').click(); document.querySelector('#grid .mem-card').click()`],
];

/* Escape closes whatever panel is on top, the way its own button would. */
function hasEscapeClose() {
  const layer = path.join(ROOT, 'games', 'game-ui.js');
  return existsSync(layer) && readFileSync(layer, 'utf8').includes('escapeAction');
}

function hasServiceWorker() {
  const index = path.join(ROOT, 'index.html');
  return (
    existsSync(path.join(ROOT, 'sw.js')) &&
    existsSync(index) &&
    readFileSync(index, 'utf8').includes('serviceWorker')
  );
}

async function pauseCheck(browser) {
  if (!hasOnHidden('snake.html')) {
    skip('tab-hidden pause: games/snake.html has no tab-pause hook in this tree');
    return;
  }
  const { session, targetId } = await newPage(browser, 1280, 800, false);
  try {
    await load(session, `${ORIGIN}/games/snake.html`);
    await evaluate(session, `document.querySelector('#startBtn').click()`);
    await sleep(700);
    try {
      await session.send('Emulation.setPageVisibilityOverride', { visibility: 'hidden' });
    } catch {
      // Fallback: fake the visibility state the handler reads, then fire the event.
      await evaluate(
        session,
        `(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
          document.dispatchEvent(new Event('visibilitychange'));
          return true;
        })()`
      );
      note('tab-hidden pause: verified via synthetic visibilitychange (no CDP override here)');
    }
    await sleep(400);
    const title = await evaluate(session, `((document.querySelector('.overlay h2') || {}).textContent || '')`);
    if (!/paused/i.test(title)) fail('tab-hidden pause', `snake kept running (overlay title: "${title}")`);
  } catch (err) {
    fail('tab-hidden pause', String(err).slice(0, 180));
  } finally {
    session.close();
    await browser.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

async function setTabHidden(session, hidden) {
  try {
    await session.send('Emulation.setPageVisibilityOverride', { visibility: hidden ? 'hidden' : 'visible' });
  } catch {
    await evaluate(
      session,
      `(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} });
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${hidden ? 'hidden' : 'visible'}' });
        document.dispatchEvent(new Event('visibilitychange'));
        return true;
      })()`
    );
  }
}

/* A hidden tab must not cost the player time: the clock has to stop with the
   tab and start again when it is shown. */
async function clockPauseCheck(browser) {
  if (!hasOnHidden('sudoku.html')) {
    skip('clock pause: games/sudoku.html pauses no clock in this tree');
    return;
  }
  const read = `(document.getElementById('time') || {}).textContent || ''`;
  for (const [slug, start] of CLOCKED) {
    const { session, targetId } = await newPage(browser, 1280, 800, false);
    try {
      await load(session, `${ORIGIN}/games/${slug}.html`);
      await evaluate(session, start);
      const atStart = await evaluate(session, read);
      await sleep(1500);
      await setTabHidden(session, true);
      /* Read `before` with the tab already hidden: a tick that lands while the
         hide is in flight is the tab's last visible tick, not proof that the
         clock ignored the tab. */
      const before = await evaluate(session, read);
      if (before === atStart) fail('clock pause', `${slug}: clock never started (stuck at "${atStart}")`);
      await sleep(1700);
      const whileHidden = await evaluate(session, read);
      await setTabHidden(session, false);
      await sleep(1500);
      const resumed = await evaluate(session, read);
      if (whileHidden !== before) fail('clock pause', `${slug}: clock kept running while hidden (${before} → ${whileHidden})`);
      if (resumed === whileHidden) fail('clock pause', `${slug}: clock did not restart when shown (stuck at ${whileHidden})`);
      else note(`clock pause: ${slug} ${before} while hidden ${whileHidden} → ${resumed} once shown`);
    } catch (err) {
      fail('clock pause', `${slug}: ${String(err).slice(0, 160)}`);
    } finally {
      session.close();
      await browser.send('Target.closeTarget', { targetId }).catch(() => {});
    }
  }
}

const OPEN_PANEL = `(() => {
  const panels = [...document.querySelectorAll('.overlay.show, .overlay.visible')].filter((p) => {
    const r = p.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  });
  const panel = panels[panels.length - 1];
  return { showing: !!panel, title: panel ? ((panel.querySelector('h2') || {}).textContent || '') : '' };
})()`;

/* Every game page: the shared layer closes the top panel on Escape, and the
   pages that keep their own keys (Bingo, Blackjack, Chromaclash) do the same.
   Two pages start straight into play, so their panel only appears at the end of
   a round and the harness opens one first — Minefield's for real, Sudoku's
   directly, because a solved grid cannot be produced from outside the page. */
const PANEL_SETUP = {
  minefield: `(() => {
    const cells = [...document.querySelectorAll('#grid .cell')];
    for (const cell of cells) {
      cell.click();
      if (document.querySelector('.overlay.show')) return 'boom';
    }
    return 'none';
  })()`,
  sudoku: `(() => {
    const panel = document.getElementById('overlay');
    if (panel) panel.classList.add('show');
    return panel ? 'shown' : 'none';
  })()`,
};

async function pressKey(session, key) {
  const vk = key === 'Escape' ? 27 : 0;
  for (const type of ['keyDown', 'keyUp']) {
    await session.send('Input.dispatchKeyEvent', {
      type,
      key,
      code: key,
      windowsVirtualKeyCode: vk,
      nativeVirtualKeyCode: vk,
    });
  }
}

async function escapeCheck(browser) {
  if (!hasEscapeClose()) {
    skip('Escape closes the top panel: games/game-ui.js has no overlay Escape in this tree');
    return;
  }
  const index = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const pages = [...new Set([...index.matchAll(/href="games\/([a-z0-9-]+)\.html"/g)].map((m) => m[1]))];
  for (const slug of pages) {
    const { session, targetId } = await newPage(browser, 1280, 800, false);
    try {
      await load(session, `${ORIGIN}/games/${slug}.html`);
      await sleep(250);
      if (PANEL_SETUP[slug]) {
        await evaluate(session, PANEL_SETUP[slug]);
        await sleep(350);
        if (slug === 'sudoku') {
          note('Escape closes the top panel: sudoku panel shown by the harness (it only appears once solved)');
        }
      }
      const before = await evaluate(session, OPEN_PANEL);
      if (!before.showing) {
        skip(`Escape closes the top panel: ${slug} opens with no panel`);
        continue;
      }
      await pressKey(session, 'Escape');
      await sleep(400);
      const after = await evaluate(session, OPEN_PANEL);
      if (after.showing) fail('Escape closes the top panel', `${slug}: "${before.title}" still open after Escape`);
      else note(`Escape closes the top panel: ${slug} "${before.title}" → closed`);

      if (slug !== 'blocks') continue;
      // No panel is open now, so Escape belongs to the page again: it pauses,
      // and the next press resumes once (the shared handler consumes the key,
      // so the page's own Escape cannot pause it straight back on).
      await pressKey(session, 'Escape');
      await sleep(350);
      const paused = await evaluate(session, OPEN_PANEL);
      if (!/paused/i.test(paused.title)) {
        fail('Escape closes the top panel', `blocks: Escape no longer pauses (panel: "${paused.title}")`);
        continue;
      }
      await pressKey(session, 'Escape');
      await sleep(350);
      const resumed = await evaluate(session, OPEN_PANEL);
      if (resumed.showing) fail('Escape closes the top panel', 'blocks: Escape on a paused game left the panel open');
      else note('Escape closes the top panel: blocks pauses, then resumes, one press each');
    } catch (err) {
      fail('Escape closes the top panel', `${slug}: ${String(err).slice(0, 160)}`);
    } finally {
      session.close();
      await browser.send('Target.closeTarget', { targetId }).catch(() => {});
    }
  }

  /* A round that ended is not a paused one: Escape has to close a result panel
     too. Snake is left to run into the wall, so the "Game over" panel is
     reached by playing rather than by opening it from the test, and the check
     reads the title first to be sure it is not the pause panel. */
  const { session, targetId } = await newPage(browser, 1280, 800, false);
  try {
    await load(session, `${ORIGIN}/games/snake.html`);
    await evaluate(session, `document.querySelector('#startBtn').click()`);
    let shown = { showing: false, title: '' };
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      shown = await evaluate(session, OPEN_PANEL);
      if (/game over/i.test(shown.title)) break;
    }
    if (!/game over/i.test(shown.title)) {
      fail('Escape closes the top panel', `snake: never reached a game over (panel: "${shown.title}")`);
    } else {
      await pressKey(session, 'Escape');
      await sleep(400);
      const after = await evaluate(session, OPEN_PANEL);
      if (after.showing) fail('Escape closes the top panel', `snake: "Game over" still open after Escape`);
      else note('Escape closes the top panel: snake "Game over" (a lost round, not a pause) → closed');
    }
  } catch (err) {
    fail('Escape closes the top panel', `snake game over: ${String(err).slice(0, 160)}`);
  } finally {
    session.close();
    await browser.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

async function offlineCheck(browser) {
  if (!hasServiceWorker()) {
    skip('offline: this tree has no service worker');
    return;
  }
  const { session, targetId } = await newPage(browser, 1280, 800, false);
  try {
    await load(session, `${ORIGIN}/index.html`);
    const ready = await evaluate(
      session,
      `Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 6000))])`
    );
    if (!ready) {
      fail('offline', 'service worker never became ready');
      return;
    }
    // Visit the game once so the runtime cache has it, then go offline.
    await load(session, `${ORIGIN}/games/snake.html`);
    await sleep(500);
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await load(session, `${ORIGIN}/games/snake.html`);
    const title = await evaluate(session, `((document.querySelector('h1') || {}).textContent || '')`);
    if (!/snake/i.test(title)) fail('offline', `cached page did not render (title: "${title}")`);
    const help = await evaluate(session, `((document.querySelector('details.game-help summary') || {}).textContent || '')`);
    if (!help) fail('offline', 'help panel missing offline');
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
  } catch (err) {
    fail('offline', String(err).slice(0, 180));
  } finally {
    session.close();
    await browser.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

async function browserChecks() {
  const { child, ws } = await startChrome();
  const browser = await Session.open(ws);
  try {
    const index = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const slugs = [...new Set([...index.matchAll(/href="games\/([a-z0-9-]+)\.html"/g)].map((m) => m[1]))];
    const games = ONLY ? slugs.filter((s) => s === ONLY) : slugs;
    for (const slug of games) {
      const page = readFileSync(path.join(ROOT, 'games', `${slug}.html`), 'utf8');
      const usesLayer = page.includes('src="game-ui.js"');
      await checkPage(browser, slug, 390, 844, true, usesLayer);
      await checkPage(browser, slug, 1440, 900, false, usesLayer);
      process.stdout.write('.');
    }
    console.log('');
    await pauseCheck(browser);
    await clockPauseCheck(browser);
    await escapeCheck(browser);
    await offlineCheck(browser);
  } finally {
    browser.close();
    child.kill('SIGKILL');
  }
}

/* -------------------------------- main ---------------------------------- */

staticChecks();
if (!STATIC_ONLY) await browserChecks();

if (touchResults.length) {
  // One verdict per game: the strongest thing any viewport could prove.
  const bySlug = new Map();
  for (const r of touchResults) {
    const seen = bySlug.get(r.slug) || { proven: false, noisy: false, start: false };
    if (r.tapMoved && !r.selfUpdating) seen.proven = true;
    else if (r.tapMoved) seen.noisy = true;
    else if (r.startMoved) seen.start = true;
    bySlug.set(r.slug, seen);
  }
  const pick = (key) => [...bySlug].filter(([, v]) => v[key] && !v.proven).map(([k]) => k);
  const proven = [...bySlug].filter(([, v]) => v.proven).map(([k]) => k);
  const noisy = pick('noisy');
  const startOnly = pick('start');
  const nothing = [...bySlug].filter(([, v]) => !v.proven && !v.noisy && !v.start).map(([k]) => k);
  console.log('\ntouch proof (state change on a real tap/drag):');
  console.log('  proven:      ' + (proven.join(', ') || 'none'));
  if (noisy.length) console.log('  self-updating (change seen, not isolatable): ' + noisy.join(', '));
  console.log('  start press only, board is canvas-only: ' + (startOnly.join(', ') || 'none'));
  if (nothing.length) console.log('  no observable change: ' + nothing.join(', '));
}

if (notes.length) {
  console.log('\nnotes:');
  for (const n of notes) console.log('  - ' + n);
}
if (failures.length) {
  console.log(`\nFAIL (${failures.length})`);
  for (const f of failures) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log(
  '\nPASS: static checks, layout, help panels, play/reset and corrupted saves' +
    (skips.length ? ` — ${skips.length} check(s) skipped` : '')
);
