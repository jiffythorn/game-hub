# Working notes

Durable plan/progress log so a future session (or a fresh agent with no chat
history) can see what is finished, what is verified, and what is still open.

**Last updated:** 2026-11-07 (Bingo 2 points, leaderboard record, restore code v2)

## Current task: Bingo game (multiplayer + bots)

Requested: a Bingo game for Game Hub with smart bots, multiplayer, rooms, a host
who can invite people to the game, and in-room chat.

**Status: implemented and pushed to `main` on 2026-10-26. Only the real-browser
WebRTC room test is still outstanding.**

### Files touched

| Path | What changed |
|------|--------------|
| `games/bingo.html` | New game. Live 75-ball caller, 5x5 card, dabs, smart bots, room lobby, PeerJS netcode. |
| `style.css` | New `/* ---------- bingo ---------- */` section (card, ball, roster, lobby, mobile rules) plus `.t12` card gradient. |
| `index.html` | 12th game card, game count 12, meta description. |
| `README.md` | Bingo row in the games table, "Bingo rooms" section, structure entry, offline caveat. |
| `downloads/*.zip` | Regenerated via `scripts/build_downloads.py` (all zips inline `style.css`, so they all grow together). |

### How it works (decisions already made)

- **No server, still GitHub Pages.** Multiplayer uses
  [PeerJS 1.5.5](https://peerjs.com) from a CDN, loaded lazily only when a room
  is created or joined. The free public broker (`0.peerjs.com`) does signalling;
  gameplay data flows peer-to-peer.
- **Host is authoritative.** The host draws numbers, simulates bots, validates
  every claim against the numbers actually called *and* the dab indices the
  claimer sent, then broadcasts the result. Guests never trust their own claim.
- **Room codes = peer IDs.** Host registers as `gh-bingo-<CODE>` (4 chars from
  `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), retries on `unavailable-id`. Invite link
  is `games/bingo.html?room=CODE`, which pre-fills the code on load.
- **Bots** are sim-only, three tiers (`easy`/`normal`/`hard` = Casual/Sharp/
  Ruthless) differing in dab reaction time and claim delay. Works offline.
- **Claim rule:** a line counts only if its cells are dabbed *and* those numbers
  were called. Free centre (index 12) always counts.
- **Offline:** solo vs bots works with no network. `bingo.zip` is built by the
  existing script (single self-contained `index.html`), so game CSS must stay in
  `style.css`, not in a `<style>` block in the page.

### Verified so far

- `node --check` on the extracted page script.
- Pure rules via extracted `// --- pure-logic-start/end ---` block: 3,000 cards
  (column ranges, uniqueness), all 12 lines, claim validation edge cases.
- jsdom click-through: menu, solo start, card/HUD/roster, rejected claims,
  uncalled-number rejection, return to menu, invite-link prefill.
- Round engine with a faked `Date.now`: pause blocks calls, manual call, bot
  wins, winner tag, next round resets.
- Two jsdom page instances with an in-process PeerJS stub: host code + invite
  link, guest joins, host controls hidden for guests, start reaches both,
  claims/calls broadcast, result reaches both, host leaving notifies guest.
- `downloads/bingo.zip` rebuilt, inlines the stylesheet, standalone copy boots.
- Served on `0.0.0.0:3000`: `/`, `/games/bingo.html`, `/style.css`, both zips
  return 200 with correct content types.

**Test harnesses were ad hoc (jsdom installed in `/tmp`), so they are gone.**
Recreate if needed: `npm i jsdom` in a temp dir, load the HTML with
`runScripts: 'dangerously'`, stub `window.Peer` with a Map-registry fake that
mirrors the used API (`on/once/connect/send/close/destroy`, `connection`,
`open`, `data`, `close` events).

### Open items / next steps

1. **Real-browser room test** — the only untested part is actual WebRTC:
   two browsers, one hosts, one opens the invite link, play a round. Watch for
   NAT/TURN failures (no TURN is configured; strict NATs may not connect) and
   for the signalling broker being down.
2. **Visual check on a phone** — the mobile/contrast pass below was verified by
   measurement only. Needs a real screen: Four in a Row board edge, empty
   sockets, discs, and the Bingo start menu on a short phone.
3. Not built: spectator mode, full-house mode, per-room win history.

### In-room chat (2026-10-26)

- Panel appears below the board whenever you are in a room (lobby and play).
- Guests only connect to the host, so **the host relays**: a guest's message is
  shown locally for the sender, appended on the host, then forwarded to the
  other guests (never echoed back to the sender).
- 140 chars, control characters stripped, rendered with `textContent`, 500ms
  per-player rate limit, last 80 messages kept in memory only.
- Join/leave produce system lines (`"Nova joined the room"`) broadcast by host.

## Bingo 2 economy research (2026-11-07)

Requested: deep research into how credit-based online games work (buying
credits, pot-funded wins, retention) and what could be built into Bingo 2.

**Status: research + design proposal only. Nothing implemented, no code
changed.** The full write-up — market findings with sources, the legal line on
purchasable/redeemable credits, the proposed credit/pot economy with numbers,
and a phased build plan — is in [`BINGO-ECONOMY.md`](BINGO-ECONOMY.md).

Headline conclusions, for a session that cannot open the doc:

- Social bingo apps (Blitz, Bash, Aloha) do **not** run player-funded pots;
  prizes are algorithmic per player. Real pots exist in regulated bingo
  (stakes − participation fee), pari-mutuel apps (Bingo Tour) and pool/poker
  (8 Ball Pool).
- Retention is driven by **competition events** (+212% YoY at Blitz) and
  drip rewards more than by features; a weak collection is revenue-negative.
- A pure bot/player pot with no sink inflates and dies; needs a rake, a stake
  ladder and top-3 payouts.
- Selling credits or letting them be redeemed = gambling (UK licence; NY/TN/WA
  enforcement). Stay single-currency, non-redeemable, free entry. The doc's §5
  now models the four switches (purchase / value out / transfer / rake) and the
  three separate robot issues (gambling test, disclosure, overlay vs
  house-banked).
- Cross-device saves are specified in the doc's §6: a self-contained restore
  code (no backend, no PII, ships with the wallet) and an optional anonymous
  sync key backed by a tiny Worker. No accounts.
- Operator grants are §7: ECDSA-signed gift tokens verified against embedded
  public keys (role caps enforced client-side), `?gift=` links, a redeem field,
  an in-room host tip, and a local-only `tools/mint.html`. Single use and
  revocation need the Worker.
- Best structural change for Bingo 2: replace "first bingo ends the round"
  with a **call budget + multiple bingos paid by rank** (55/25/12), which is
  what makes buying extra cards meaningful.

### Implemented: points, tables, pot and jackpot (2026-11-07)

Phases 1 and 2 of [`BINGO-ECONOMY.md`](BINGO-ECONOMY.md) are built.

**Files:** `games/bingo-2.html`, `bingo-2.css`, `downloads/*.zip` (regenerated).

**What shipped**

- **Points**: 1,000 to start, persisted in `gh.bingo2.wallet`. The HUD carries
  `Points` and `Pot` chips. Points are score tokens: not buyable, not
  transferable in the UI, never redeemable for anything of value.
- **Tables**: Practice (0) / Bronze 10 / Silver 50 / Gold 250 / Champion
  1,000 per card, chosen in the create form and the lobby. `Cards each` 1–3
  applies to every seat; ante = stake × cards.
- **Pot**: entries = seats × ante; 6% rake (half to the jackpot, half deleted);
  jackpot also takes 5% of entries. `Pot` and `🎰` show in the room bar.
- **Round shape**: the round no longer ends at the first bingo. It runs to a call
  budget (line 32, corners 45, blackout 75) and pays every bingo by rank —
  55 / 25 / 12, remainder rolls into the jackpot. Nobody bingos → whole pot rolls.
- **Jackpot**: seeded at 10 × stake, pays a bingo inside 12 (line) / 20 (corners)
  / 52 (blackout) calls, then resets to seed.
- **Bots** ante from their own balance but their winnings are **discarded** (the
  sink) and their balance refills to 3,000; labelled 🤖 as before.
- **Multi-card**: card tabs above the board; daub messages carry a card index
  (`{t:'daub', c, n, round}`); guests apply daubs per card.
- **Patterns**: the host picks Any line, Four corners, X, T, H, **Climb the
  ladder** (a staircase of squares), **Bullseye** (the 3×3 target around the
  centre; the centre is a live number, not a free space) or Blackout. Each
  pattern is a plain set of card indices checked by `findWin`, with its own call
  budget and jackpot window. `makeCard(freeCenter)` deals a live centre for
  Bullseye; a `0` at index 12 in the start payload still means a free centre, so
  the guest side needs no extra protocol.
  Solo play uses the same pattern list: a picker in the page head (saved in
  `gh.bingo2.soloPattern`) deals a matching card, including a live centre for
  Bullseye, and best scores are kept per pattern (`gh.bingo2.best.<pattern>`;
  an older single best migrates to any-line).
  A pattern of the day rotates through the table one step per local calendar
  day (`dailyPatternKey()`, day number from local Y/M/D in UTC), shown as a
  header chip that plays it, and offered as a `daily` shortcut in the room
  form that resolves to the concrete pattern on create.
  A streak counter (`gh.bingo2.daily`: `last`, `streak`, `best`) counts
  consecutive local days with a completed round on that day's pattern — solo
  wins and no-bingos, plus seated room rounds whose pattern matches — and shows
  as a `🔥 Streak` HUD chip in solo. It is calendar-day based, so it lapses
  silently if a day is missed and resets to 1 on the next daily play.
  The wallet record also tracks `staked` (points spent on cards in seated
  rounds) so the panel can show **Return on cards** = earned ÷ staked. That
  makes a 10-point heads-up win and a 1,000-point full-table win comparable
  instead of ranking by pot size. Restore codes are now v3 (22 bytes, 9
  four-character groups) carrying points, earned and staked plus games/wins;
  v2 and v1 codes still decode, with staked defaulting to zero.
  The record is split into `solo` and `room` standings: solo carries games,
  wins and win rate (no points move in solo), rooms carry games, wins, gross
  points won, **net** (gross − card costs) and return. Restore codes are v4
  (25 bytes, 10 four-character groups) carrying both standings; v3/v2 map their
  old flat counters onto the room side, v1 still carries points only.
  Codes are v5 (26-byte payload, 12 four-character groups) and also carry the
  daily streak: `last` as a 16-bit calendar day, streak and best as bytes. A
  restore keeps whichever streak reached the later day (longer one on a tie)
  and the highest best, so moving browsers doesn't reset the run.
  A carried streak that ended more than a day before today is called out in
  the preview and again after the restore: the best is kept, but it is not
  presented as a live run.
  A single streak freeze (`gh.bingo2.daily.freezes`, capped at 1) is earned
  by finishing a blackout in solo or winning a blackout room, and is spent
  automatically when exactly one day was missed. It rides in the code's
  formerly-reserved byte, so the v5 length is unchanged.
  The daily record also keeps `days` (last 7, `{d, t}` with t 0 played / 1
  frozen), rendered as a strip under the HUD: weekday + day number, amber for
  played, snowflake for a frozen day, dim for missed. History is local-only;
  codes carry the streak and freeze, not the strip.
  While a freeze is banked and today's pattern is still unplayed, a small
  reminder sits under the strip with a "Play today" button; it hides once the
  daily is played, the freeze is spent, or a room is entered.
  "Not today" stores `gh.bingo2.daily.snoozed = today`, so the reminder stays
  hidden for the rest of that day and returns on the next one; snoozing never
  touches the streak or the freeze itself.
  The reminder names today's pattern and its button doubles as a state cue:
  "Play today" switches to it, and once it is the selected solo pattern the
  button reads "✓ Today selected" and is disabled.
- **Guests** send their balance on join (honour system, per the doc §6.5), receive
  `start`/`lobby`/`end` payloads with credits, pot, payouts and jackpot, and see
  the settlement lines in the end overlay.

- **Explainer**: a collapsible "How credits work" panel sits in the room dialog
  (visible while creating, joining and waiting in the lobby) and states that
  credits have **no cash value** and that bots ante but **never collect**.
- **Terms**: new `terms.html` with a plain-language terms page and a prominent
  play-money notice (no cash value, nothing buyable, bots never collect, host
  is the bank, chat is unmoderated). Linked from the index and guestbook
  footers and from the room-dialog explainer; `build_downloads.py` rewrites the
  link to the published URL in standalone game copies.

**Verified:** `node --check` on the extracted script; a jsdom harness (fake clock,
controllable timers, stubbed `Peer` broker shared by two windows) covering solo
start, room creation, a guest joining and daubing, a full 32-ball round with pot
57, jackpot growth, settlement back to both clients, and a second round charging
the ante again — all checks passed. `python3 scripts/build_downloads.py` rebuilt.

- **Wallet**: credits persist to `gh.bingo2.wallet` in localStorage on every
  change (`setMyCredits`), and the room dialog carries a wallet panel: current
  balance, a copyable `GH2-XXXX-…` restore code (base32 over a CRC32-checked payload
  XORed with a fixed pad, points clamped to 0–10,000,000; v2 also carries
  games, wins and points earned, v1 codes still decode) and a two-step restore (parse → "replace my balance" confirm).
  Restoring is disabled inside a room, because the host's ledger is
  authoritative and would otherwise overwrite the restored wallet.

- **Mint tool**: `tools/mint.html` is a self-contained local page that signs
  `GH2G.1.<role>.<payload>.<sig>` grants with an ECDSA P-256 / SHA-256 key held
  in that browser (create, import, export, delete, SHA-256 fingerprint, JWK for
  the future verifier). Role caps promo 1,000 / op 10,000 / prize 25,000,
  expiry 1h–90d, batches of 25, gift links from a configurable game URL, CSV
  export and a verify panel. `tools/` is excluded from every ZIP.

- **Gifts / redeem**: `games/bingo-2.html` holds `GRANT_KEY` (null by default)
  and verifies `GH2G` grants with Web Crypto: signature, role cap, expiry, then
  a nonce claim ledger (`gh.bingo2.claims`, last 200) so a code works once per
  browser. `?gift=` opens a redeem overlay; the wallet panel also has a redeem
  field. Minting/redeeming is blocked inside a room, where the host ledger
  would overwrite the result. Pair a copy by pasting the snippet the mint page
  now offers (it replaces `const GRANT_KEY = null;`).

- **Points follow the player, standing stays on the board** (2026-11-07): the
  wallet keeps a record — games played, games won, points earned — next to the
  balance. `recordRound()` runs once per seated round on the host (before the
  payout is ranked) and once on each guest (from the `end` payload, which now
  carries `cardsCount` and `seatIds`). The record is rendered in the wallet
  panel and the settlement overlay, and restore code v2 carries it, so moving
  to another browser brings the points **and** the record with them. Importing
  a code merges stats upward (`Math.max` on each counter, points replaced), so a
  restore can never lower leaderboard standing. Nothing is purchasable,
  cashable or transferable; the leaderboard standing is the whole prize.

**Known gaps:** the wallet is per browser — no server sync, and a restore code
is a snapshot rather than a live link; gift codes are verified client-side (a
claim ledger, not a server), so a determined player can still edit storage; the
pot is only play money and nothing is purchasable (see doc §5).

## Mobile / visibility pass (2026-10-26)

Follow-up on the report that Four in a Row was blending into the background and
that mobile sizing was unfinished. (The earlier commit `188a790` had already
capped canvases/boards to the phone viewport for other games; Four in a Row was left
untouched then.)

### Four in a Row (`style.css`, `.c4-*`)

- Board frame lightened from `#1b2440 → #0d1322` to `#3a4877 → #1a2135`, with a
  purple border (`rgba(167,139,250,.5)`), a 26px purple halo and an inset top
  highlight. It now reads as a raised tray instead of dissolving into the
  `#05070c` stage.
- Empty sockets darkened to a radial near-black with an inset ring, so holes
  look punched out of the frame rather than being the same void as the stage.
- Discs get a top highlight and drop shadow for depth on dim screens.
- Hover/column highlight now also draws a purple ring (was a barely-visible
  `#101827` fill).
- Phone sizing: board width is capped by leftover viewport height
  (`min(100%, max(260px, calc((100dvh - 264px) * 1.166)))`) and padding/gap
  shrink, so a full board fits without scrolling on portrait phones.

Measured contrast against the stage (1.0 = identical): board top 1.32 → 2.28,
board bottom 1.09 → 1.26 (plus the purple edge), hole vs frame 1.09 → 1.27.

### Minefield (`style.css`, `.mine-grid` / `.cell`)

- The grid had **no frame at all**: tiles floated on the near-black `.stage`
  and opened cells were `#0b0f18` — a 1.05 ratio against the background, so
  cleared squares vanished as you played.
- Added a tray (`#2c3854 → #141b2a`) drawn with `box-shadow` instead of a
  border, deliberately: the page's `sizeCells()` measures padding only, so a
  real border would have broken its fit maths.
- Closed tiles are raised now: `#3b4767 → #242d45`, purple-tinted border, top
  highlight (1.87 against the tray, 2.03 against opened cells). Opened cells are
  flat, near-black and inset-shadowed so they read as recessed holes rather than
  background. Hover brightens; the red boom state keeps its glow.

Pattern worth keeping for the rest of the site: `.stage` is `#05070c`, so any
board built from dark tiles needs its own lighter frame or the playfield
visually disappears.

### Bingo (`style.css`, `.bingo-*`)

- The mobile block had set `min-height: 0` on the stage, which let the start
  menu's form overflow a short stage. Now `min-height: min(480px, 74dvh)`, and
  the stage overlay scrolls (with `safe center`) on very short screens.

### Blocker to remember

There is **no browser in this VM**: no chromium installed, no sudo, and the apt
mirror is stale, so Playwright's browser cannot launch (`libnss3` etc. missing).
Visual verification must be done in Freebuff's Browser panel on the preview
(`0.0.0.0:3000`), or by the user on a phone.

## Project conventions to keep

- Vanilla HTML/CSS/JS, no build step, no frameworks for the site itself.
- Game-specific CSS belongs in `style.css` (the download script inlines it).
- After any game edit: `python3 scripts/build_downloads.py` and commit the zips.
- Game pages mirror the existing shell: `.game-page`, `.game-head`, `.hud`,
  `.overlay`, `.controls-hint`; download button markup must match
  `<a class="btn btn-green btn-sm" href="../downloads/<name>.zip" download>⬇ Download</a>`
  so the offline builder can strip it.


## Fresh-eyes pass: help, Sudoku, bug fixes (2026-11-30)

Requested: review the whole hub as a new player, fix and simplify the games,
add a help area (rules, tricks, tips), add a new game picked from what is
popular online, and improve graphics and menus — all original, no
copyrighted or trademarked material.

### New game: Sudoku (`games/sudoku.html`)

Chosen from browser-game popularity research (daily puzzle games are the most
played category; Sudoku is a generic, public-domain grid puzzle with no
branding to borrow). Every puzzle is generated in the browser: a randomised
backtracking solution, then clue removal with a unique-solution check. Three
levels (46 / 36 / 30 starting clues), pencil notes with bitmasks, peer-note
clearing, three hints, undo, mistake counter, timer, per-level best times,
autosave/resume and keyboard + touch input. All artwork is CSS.

### Help area

- `scripts/build_help.py` is the single source: a `HELP` table with goal,
  rules, tips and controls for all 17 games.
- It injects a collapsible `details.game-help` panel before `</main>` in every
  game (idempotent, `game-help:start/end` markers) and generates `help.html`,
  a hub with jump links and the same content.
- It also inserts the missing `📖 Help` nav link in each game.
- CSS for both lives in `style.css` so the offline single-file zips keep it.

### Menu / index improvements

- Category filter chips (Arcade / Puzzle / Board / Cards), a live search box,
  a visible result count and an empty-state note.
- 17-game count, new nav link, NEW badge on Sudoku.

### Bugs fixed

- **Minefield**: a win required all 81 squares to be open, so any flagged mine
  made winning impossible — now counts non-mine squares only. Long-press on
  touch flagged a tile and then the trailing click detonated it; the click is
  now suppressed. Flagging before the first reveal is ignored (no mines exist
  yet). Touch state is per-gesture instead of a global guard.
- **Snake**: turns are queued (two buffered) so a fast double-turn cannot fold
  the snake into itself; food is chosen from a list of free tiles instead of a
  retry loop that could spin on a nearly full board; draw/place guards against
  a full board; the Pause label resets on restart.
- **Brick Breaker**: the ball kept flying behind the between-levels overlay and
  could cost a life while the card was up; stepping now stops between levels.
  Pause label resets on restart.
- **Paddle Duel**: key state could stick after alt-tab (paddle kept sliding);
  keys clear on blur and when the tab is hidden. Pause label resets.
- **Block Drop**: Pause label resets on restart/reset; touching a control while
  paused now resumes instead of silently doing nothing.
- **Four in a Row**: a stale AI timeout could drop a disc into a freshly reset
  board after a mode/round change — guarded with a game generation counter.
  Number keys 1–7 now drop discs.

### Verified

- `node --check` on every extracted game script.
- `python3 scripts/build_help.py`, `python3 scripts/build_downloads.py`.
- Served locally; index filters, help hub and Sudoku loaded in the browser
  preview (see the site's own `help.html` for the rules).

### Conventions added

- Help text lives only in `scripts/build_help.py`; never hand-edit a panel.
- New cards need `data-cat` so the index filter keeps working.
- Standalone zips rewrite `../help.html` to the published URL.

## 30 November 2026 — follow-up queue pass

Worked through `QUEUE.md` end to end.

### Shared game layer (`games/game-ui.js`)

14 game pages load one small script (3.9 KB, inlined into the standalone ZIPs by
`scripts/build_downloads.py`); bingo-2, blackjack and chromaclash use none of it
and do not load it:

- `GH.readJSON` / `GH.readNumber` — guarded storage access, so a corrupted or
  older value falls back instead of throwing on load.
- `GH.onHidden(pause, resume?)` — auto-pause when the tab loses focus, and
  with the optional `resume` start again when it comes back. Wired to Snake,
  Paddle Duel, Brick Breaker, Flappy, Block Drop, Swarm, Thornlight and Bingo
  (the caller stops; the player resumes manually); Sudoku, Minefield and
  Memory pass a resume so their clock counts again without a second listener.
- Overlay focus — when an `.overlay` opens, focus moves to its first action and
  returns to the previous element when it closes; Escape resumes a paused game.
  HUD values carry `aria-live="polite"` on every page.

### Queue items

1. **Smoke harness** — `scripts/smoke.mjs`: static guards (cards → pages → zips,
   help anchors, service-worker entries, manifest icons) plus a real Chrome pass
   over every game at 390×844 (touch taps and swipes) and 1440×900: no console
   errors, no overflow, help panels open without clipping, overlay focus, the
   start/reset path, a HUD-change note, a reload with every save corrupted, an
   offline load through the cache, and tab-hidden pause. First run caught
   `GH.sfx.mount is not a function`.
2. **Saved-data hardening** — done above; blackjack already validated its
   numbers and was left alone.
3. **Mobile playability** — the harness taps and swipes every game at phone
   width and asserts that the playable DOM moves. It proves a state change for
   11 games; for memory, minefield, chromaclash and thornlight the page updates
   itself so the tap's own effect cannot be isolated, and for crate-pusher and
   blackjack only the start press changes observable state. Canvas games show
   that touch drives the game, not that a specific paddle/player position
   changed. All of this is listed as partial in `QUEUE.md`.
4. **Bingo 2 drift** — `bingo-2/` is canonical (tests, CI). `games/bingo-2.html`
   and the root `bingo-2.css` are now generated by `scripts/build_bingo2.py`,
   which brought the site copy up to date (per-bot skill pickers etc.).
5. **Tab pause + reduced motion** — see above; the reduce-motion block also
   drops transforms and smooth scrolling.
6. **Accessibility** — HUD `aria-live`, overlay focus, Escape-to-resume.
7. **Discoverability** — index filter counts are computed from the cards,
   Bingo/Bingo 2 moved to Board (Arcade 7 · Puzzle 5 · Board 3 · Cards 2), each
   help panel links to its `help.html#game-*` entry and three neighbour games.
8. **Offline install** — `manifest.webmanifest`, `icon.svg`,
   `icon-maskable.svg` and a runtime-cache `sw.js`: pages are cached as they are
   visited, with no precache list and no build-time stamping.
9. **Sound** — added, then removed in the simplification pass below: the cues
   keyed off overlay titles and fired on the wrong events.

### 30 November 2026 — simplification pass

Cut what the checks did not use, after the queue pass had added it:

- **Sound removed.** The win/lose cue matched `/level/` on overlay titles (a
  level-up played the victory chime) and the score watcher fired on resets. The
  engine was 129 of the layer's 330 lines.
- **Service worker reduced to a runtime cache.** The precache listed 25 files
  (689 KiB fetched on a first visit) and its cache name came from a hash that
  `build_downloads.py` wrote back into `sw.js`; editing CSS without a rebuild
  would have served stale styles forever. Now it caches what is visited.
- **Layer cut from 330 to 119 lines** (10.5 KB to 3.9 KB): saves, tab pause and
  overlay focus only. `readText`, `writeJSON`, `registerWorker` and the sound
  API had no callers and are gone.
- **Three pages dropped the layer**: bingo-2, blackjack and chromaclash used
  nothing from it. The smoke test now fails both directions: a page that uses
  `GH.*` without loading the file, and a page that loads it and uses nothing.
- **Bingo 2 generator**: no longer injects the layer into the generated page.

Rebuilt zips (snake 18.3 KB → 16.4 KB) and the offline bundle; `node
scripts/smoke.mjs` passes, including the offline reload through the new worker.

### 30 November 2026 — commit-by-commit smoke check

Each of this pass's three commits was checked out into its own detached
worktree and smoke-tested on its own, to confirm none depends on a later one:
`b6f3375` (help + Sudoku), `7c6ccda` (bug fixes + filtering), `4ee58c5`
(layer + offline). All 34 page checks pass at every commit, and `7c6ccda` and
`4ee58c5` pass outright. The only failures were later-commit features:
`HUD has no aria-live` on `b6f3375` (added in `7c6ccda`), and tab-hidden pause
plus the offline reload on both earlier commits (both arrive with `4ee58c5`).
No reordering was needed.

The harness now guards its `manifest.webmanifest` read and skips the HUD
`aria-live`, pause and offline checks with a note when the tree lacks that
feature, so `node scripts/smoke.mjs` is green at every one of these commits
instead of throwing ENOENT or failing on work that had not landed yet
(`b6f3375` skips four checks, `7c6ccda` three, `4ee58c5` none). The HUD gate
counts the pages that announce rather than trusting one of them, so `b6f3375`'s
7 of 17 HUD pages is a skip, while stripping `aria-live` from one page of a
compliant tree still fails.

**1 December 2026:** that count is pinned to the HUD pages instead of tested as
a share of them. Every HUD page announces, so a tree that loses one page fails
and so does one that loses most of them — the old "more than half announce"
threshold skipped precisely the mass regression, because a hub that had lost
over half its announcements looked like one that never had them. The "tree
predates the pass" skip is gone for the same reason: a count cannot tell a hub
that lost its announcements from one that never had them, and any allowance for
a tree "like the old one" is the hole at a different threshold. A pre-pass
checkout such as `b6f3375` (7 of 17 HUD pages) is now red, which costs nothing
it did not already cost: that tree fails the 16-game pin that arrived with the
bingo merge anyway.

### 30 November 2026 — the timed games stop with the tab

Sudoku, Minefield and Memory counted wall-clock time, so backgrounding the tab
quietly wrecked a best time. All three now stop their interval on
`visibilitychange` and start it again when the page is shown, through the same
`GH.onHidden` hook the action games use; Sudoku still saves on hide. Minefield's
"New game" was clearing its interval and keeping the id, so its clock never
ticked again after a mid-game reset — that now goes through one `stopClock()`.

`scripts/smoke.mjs` gained a clock check: each of the three is started, its
`#time` must advance, hold still while the tab is hidden, and advance again once
shown. Stubbing Sudoku's hook makes it fail (`0:01 → 0:03` while hidden), so the
check is not vacuous. The visibility change is synthetic in this Chrome, as for
the tab-pause check, so this is still not a real device test.

### 1 December 2026 — Escape closes the panel on top

Escape only resumed a paused game: the shared layer looked for `/pause/i` in
the panel title and did nothing otherwise, so an intro, a win or a lost round
stayed up until its own button was clicked. The layer now takes the topmost open
`.overlay` and presses its primary button (start, resume, play again), falling
back to its first live button; a panel whose primary is disabled is left alone.
It consumes the key, so a page's own Escape shortcut cannot toggle the pause
straight back on.

Bingo 2, Blackjack and Chromaclash do not load the shared layer, so each got the
same behaviour beside the keys it already handles. Bingo 2's edit went into
`bingo-2/index.html` and was regenerated with `scripts/build_bingo2.py`, then
`scripts/build_help.py` put the help panel back.

The harness gained an Escape check over six pages: the panel each page opens
with must close on a real Escape press, and Block Drop must still pause on the
next press and resume once on the press after — the case that would break if
the layer clicked the button without consuming the key. Stubbing out the
layer's click and reverting the three pages makes all seven assertions fail, so
the check is not vacuous.

**Later the same day**, the check walks every game in the index rather than
six: each page's top panel must close on a real Escape press. Sudoku and
Minefield start straight into play, so the harness opens a panel first —
Minefield's by clicking until a mine ends the round, Sudoku's by showing its
own overlay, because a solved grid cannot be produced from outside the page.
That is the only panel the harness shows for a game rather than reaching it
through play. Stubbing the layer's Escape makes ten assertions fail
(`"Ready?" still open after Escape`), so the wider check is not vacuous either.

**And the panel after a round**, not just the one before it: Snake is played with
no input until it runs into the wall, and Escape must close the resulting
`"Game over"` panel. The check reads the panel title first, so a page that
quietly turned its end panel into a pause would fail rather than pass, and the
same run covers Minefield's `"Boom!"` — a lost round on a page that starts
straight into play. Those two are the end panels reached by playing; the rest
open with one.

### 1 December 2026 — one Bingo, not two

The hub carried two bingo tables playing the same core game. The richer one —
patterns, stake and card count, a shared pot, a room jackpot, a pattern of the
day and streak, solo levels, per-bot skill, restore codes, lobby and chat (3.9k
lines against the classic page's 1.5k) — now ships as `games/bingo.html`.
`scripts/build_bingo2.py` writes that page and `bingo.css` from `bingo-2/`,
renaming the table to plain "Bingo" on the way out. `games/bingo-2.html`,
`downloads/bingo-2.zip`, `bingo-2.css` and the second help entry are gone, and
the classic page's caller and lobby code went with the file it lived in.

The hub counts 16 games and Board 2; the help entry keeps the surviving table's
rules and tips and now sorts under Board, where the hub card already put it.
Saved data is untouched — the page keeps its `gh.bingo2.*` keys, so a player's
points, streak and best carry straight over. Harness expectations moved from 17
to 16 games, and the Escape check now closes the surviving page's panel.

Checks: `node scripts/smoke.mjs` — PASS, 16 games at two viewports, no skips.

### Not verified

- Tab-hidden pause is exercised by faking `visibilitychange` (this Chrome has no
  CDP visibility override); real background-tab behaviour was not observed.
- IOS/Safari and real phones were not tested; only emulated viewports.
- Touch proof is limited by what the DOM exposes; the harness prints which
  games are proven, self-updating, or start-press-only rather than pretending
  they are equivalent.
