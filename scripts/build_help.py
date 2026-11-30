#!/usr/bin/env python3
"""Build the in-game help panels and the help hub page.

Each game page gets a collapsible "How to play" panel with its goal, rules and
tips. The same data builds help.html, so the two never drift apart.

Run:  python3 scripts/build_help.py
"""

from __future__ import annotations

import html
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAMES = ROOT / "games"
START = "<!-- game-help:start -->"
END = "<!-- game-help:end -->"

HELP: dict[str, dict] = {
    "snake": {
        "name": "Snake",
        "emoji": "🐍",
        "cat": "Arcade",
        "goal": "Eat every apple that appears and grow as long as you can without hitting a wall or your own tail.",
        "rules": [
            "Each apple is worth <b>10 points</b> and adds one segment to your tail.",
            "The board speeds up one step every <b>five apples</b> (each 50 points), up to level 9.",
            "Running into a wall or any part of your own body ends the run.",
            "Your best score is saved in this browser, and the run starts again from three segments.",
        ],
        "tips": [
            "Pick a route that keeps the tail away from the middle — loops around the edge are safer.",
            "Turn early, not at the last moment: the snake keeps moving while you decide.",
            "Two quick turns are buffered, so an L-shaped dodge will not fold you back into yourself.",
            "When the board gets fast, slow your inputs down rather than tapping more.",
        ],
        "controls": "Arrows or WASD to steer · Space to pause · swipe on touch screens",
    },
    "brick-breaker": {
        "name": "Brick Breaker",
        "emoji": "🧱",
        "cat": "Arcade",
        "goal": "Clear every brick on the board with the ball before you run out of lives.",
        "rules": [
            "You start with <b>three lives</b>; letting the ball fall past the paddle costs one.",
            "Every brick is worth points, and each cleared level adds rows and speed.",
            "The paddle gets narrower as the levels climb, and some top-row bricks take two hits.",
            "Score is kept locally and your best run is shown in the HUD.",
        ],
        "tips": [
            "Hit the ball with the edge of the paddle to send it out at a steep angle.",
            "Aim for the gaps at the side of the wall to get the ball above the bricks.",
            "Bounce the ball off the top wall to reach the last bricks in a row.",
            "Keep the paddle moving before the ball arrives — do not wait under it.",
        ],
        "controls": "Mouse or finger to move · arrow keys · Space to launch and pause",
    },
    "paddle": {
        "name": "Paddle Duel",
        "emoji": "🏓",
        "cat": "Arcade",
        "goal": "Win a first-to-seven rally against the computer on a neon table.",
        "rules": [
            "The first player to <b>7 points</b> takes the match.",
            "The ball speeds up with every paddle hit and resets between points.",
            "The AI tracks the ball more accurately as the score climbs.",
            "Consecutive match wins build a streak, and the best streak is saved.",
        ],
        "tips": [
            "Aim with the paddle's edge: the further from centre you hit, the sharper the angle.",
            "Serve returns down the middle are easy to read — vary your placement.",
            "Watch the ball, not the AI paddle; the ball's angle tells you where to be.",
            "At match point, play safe: a slow straight return beats a risky corner.",
        ],
        "controls": "W/S or ↑↓ · mouse or touch · Space to pause",
    },
    "flappy": {
        "name": "Flappy",
        "emoji": "🐤",
        "cat": "Arcade",
        "goal": "Fly through as many pipe gaps as you can with a single button.",
        "rules": [
            "Every tap gives one upward flap; gravity does the rest.",
            "Touching a pipe, the ground or the ceiling ends the run.",
            "Each pipe passed is one point, and the game speeds up as you score.",
            "Your best flight is saved in this browser.",
        ],
        "tips": [
            "Tap in short, even bursts — spamming flaps makes the bird climb too steeply.",
            "Line up with the middle of the gap early and only correct once.",
            "Look at the next pipe, not the one you are passing.",
            "When the pipes speed up, aim slightly higher than the gap centre.",
        ],
        "controls": "Space, ↑, click or tap to flap · P to pause",
    },
    "memory": {
        "name": "Memory Match",
        "emoji": "🃏",
        "cat": "Puzzle",
        "goal": "Flip cards two at a time and find every matching pair in as few moves and as little time as possible.",
        "rules": [
            "Two matching cards stay face-up; a missed pair flips back after a moment.",
            "The board comes in <b>4×4</b>, <b>6×6</b> and <b>8×8</b> sizes.",
            "The clock starts on your first flip and stops when the board is clear.",
            "Best time and move count are saved separately for each board size.",
        ],
        "tips": [
            "Work in a fixed pattern — left to right, row by row — so you never lose your place.",
            "Say the position of a card out loud (or tap it twice) to help it stick.",
            "On big boards, clear one corner completely before moving on.",
            "A wrong pair is information: remember both cards for later.",
        ],
        "controls": "Click or tap a card · N for a new board",
    },
    "minefield": {
        "name": "Minefield",
        "emoji": "💣",
        "cat": "Puzzle",
        "goal": "Open every safe square without detonating a mine.",
        "rules": [
            "A number tells you how many mines touch that square, including diagonals.",
            "Your first reveal is always safe: mines are placed after it and never next to it.",
            "Flag suspected mines so you do not click them by accident.",
            "The field is won when every non-mine square is open; flags are optional.",
            "Three levels: 9×9 with 10 mines, 16×16 with 40, and 24×16 with 99.",
        ],
        "tips": [
            "Start in a corner or edge — fewer neighbours means easier counting.",
            "If a number already has that many flags around it, every other neighbour is safe.",
            "If a number has exactly as many hidden neighbours left as its value, they are all mines.",
            "On touch screens, press and hold a square to flag it (or turn on Flag mode).",
        ],
        "controls": "Click to open · right-click or long-press to flag · F toggles flag mode",
    },
    "2048": {
        "name": "2048 Merge",
        "emoji": "🔢",
        "cat": "Puzzle",
        "goal": "Slide the grid, merge equal tiles and build the 2048 tile.",
        "rules": [
            "All tiles slide as far as they can in the chosen direction.",
            "Two equal tiles that collide merge into one tile worth double.",
            "Every move that changes the board spawns a new 2 or 4.",
            "Each tile can only merge once per move.",
            "You win at 2048 and can keep going for 4096 and beyond.",
        ],
        "tips": [
            "Pick one corner and keep your biggest tile there for the whole game.",
            "Only use two directions most of the time — usually down and left.",
            "Build a tidy row along the bottom and never break it up.",
            "Merge small tiles early; a board full of 2s has nowhere to move.",
        ],
        "controls": "Arrows or WASD · swipe on mobile · Z undo · N new game",
    },
    "blocks": {
        "name": "Block Drop",
        "emoji": "🟪",
        "cat": "Arcade",
        "goal": "Stack falling pieces and clear full rows before the stack reaches the top.",
        "rules": [
            "Seven piece shapes arrive in a shuffled bag, so you never wait too long for one.",
            "A row clears when every column in it is filled.",
            "Clearing 1, 2, 3 or 4 rows at once scores 100 / 300 / 500 / 800 times the level.",
            "Every ten rows raises the level and speeds up gravity.",
            "A ghost outline shows where the current piece will land.",
        ],
        "tips": [
            "Keep the stack flat — flat tops leave room for every shape.",
            "Save a long 4-wide gap on one side for the straight piece.",
            "Hard drop with Space when the piece is already placed; it scores extra.",
            "Look at the Next preview before choosing where the current piece goes.",
        ],
        "controls": "←→ move · ↑/W rotate · ↓ soft drop · Space hard drop · P pause · R restart",
    },
    "swarm": {
        "name": "Star Swarm",
        "emoji": "👾",
        "cat": "Arcade",
        "goal": "Hold the line against wave after wave of marching aliens.",
        "rules": [
            "You have three lives and a row of destructible bunkers for cover.",
            "Aliens march sideways and step down each time they hit an edge.",
            "The swarm speeds up as its numbers thin out.",
            "Clearing every alien starts the next, faster wave.",
            "Your best score is saved in this browser.",
        ],
        "tips": [
            "Clear the lowest aliens first — they are closest to your line.",
            "Shoot through gaps in the bunkers rather than destroying them yourself.",
            "Keep moving: a still ship is an easy target for the swarm's return fire.",
            "At the end of a wave, the last alien moves fastest — lead your shots.",
        ],
        "controls": "←→ or A/D to move · Space to fire · P to pause",
    },
    "four-in-a-row": {
        "name": "Four in a Row",
        "emoji": "🔴",
        "cat": "Board",
        "goal": "Drop discs into the columns and line up four of your colour before your opponent does.",
        "rules": [
            "Discs fall to the lowest free square in the chosen column.",
            "Four in a row wins — horizontally, vertically or diagonally.",
            "A full board with no line is a draw.",
            "Play against the computer at Easy, Normal or Hard, or pass the keyboard for two players.",
            "Wins and draws are counted while the page stays open.",
        ],
        "tips": [
            "The centre column is the strongest opening: it sits in the most lines.",
            "Always check your opponent's threats before building your own.",
            "Look for double threats — two winning squares at once cannot both be blocked.",
            "On Hard the AI searches several moves ahead, so avoid leaving open three-in-a-rows.",
        ],
        "controls": "Click a column · number keys 1–7 · N for a new round",
    },
    "crate-pusher": {
        "name": "Crate Pusher",
        "emoji": "📦",
        "cat": "Puzzle",
        "goal": "Push every crate onto a marked target without getting stuck.",
        "rules": [
            "You can walk in four directions and push one crate at a time.",
            "You cannot pull crates, so a crate against a wall or in a corner is often stuck.",
            "Crates can only be pushed into empty floor squares.",
            "Every level is solved when all crates sit on targets.",
            "Eight original levels, with undo and a hint when you need one.",
        ],
        "tips": [
            "Plan the order of the crates: the last one is usually the hardest to place.",
            "Never push a crate into a corner unless that corner is its target.",
            "Use undo instead of restarting — one bad push can be undone in a tap.",
            "Walk around a crate to push it from the other side; the hint shows the next step.",
        ],
        "controls": "Arrows, WASD or swipe · Z undo · H hint · R restart level",
    },
    "blackjack": {
        "name": "Blackjack",
        "emoji": "♠️",
        "cat": "Cards",
        "goal": "Get a hand closer to 21 than the dealer's without going over.",
        "rules": [
            "Number cards count at face value, face cards count 10, and an ace counts 11 or 1.",
            "A two-card 21 is a natural blackjack and pays <b>3:2</b>.",
            "Hit takes another card; stand passes to the dealer.",
            "Double doubles your bet, deals one more card, then stands.",
            "The dealer draws to 17 and stands on all 17s. Ties push and return your bet.",
            "The shoe is six decks and is reshuffled when it runs low.",
        ],
        "tips": [
            "Stand on hard 17 or more; hit on anything 11 or less.",
            "Double on 10 or 11 when the dealer shows a weak card (2–6).",
            "Assume the dealer's hidden card is a 10 — that is the most common card.",
            "The bankroll is only points. Nothing is bought or cashed out.",
        ],
        "controls": "H hit · S stand · D double · N new hand · or tap the buttons",
    },
    "bingo": {
        "name": "Bingo",
        "emoji": "🎟️",
        "cat": "Cards",
        "goal": "Dab the numbers as they are called and be the first to complete a line.",
        "rules": [
            "A 75-ball caller draws numbers from B, I, N, G and O; each letter owns 15 numbers.",
            "Your card is 5×5 with a free centre square.",
            "Dab a square when its number is called.",
            "A line is any full row, column or diagonal; the free centre counts automatically.",
            "Claim bingo when you have a line — the host checks that every number was really called.",
            "Play solo against up to five bots, or host a room and invite friends by link.",
        ],
        "tips": [
            "Keep your card in view and dab as the number is called; late dabs are easy to forget.",
            "Track two lines that share the centre — one dab can complete either.",
            "On a new card, scan for the rows with the most numbers already called.",
            "Room codes are 4 characters and can be shared as an invite link.",
        ],
        "controls": "Click or tap to dab · B to claim bingo · rooms need internet for multiplayer",
    },
    "bingo-2": {
        "name": "Bingo 2",
        "emoji": "🎱",
        "cat": "Cards",
        "goal": "Complete the round's pattern before the other seats and take a share of the pot.",
        "rules": [
            "Choose a table stake and up to three cards; the ante is stake × cards for every seat.",
            "Patterns include any line, four corners, X, T, H, climbing ladder, bullseye and blackout.",
            "The round runs to a call budget, then pays every bingo by rank (55 / 25 / 12).",
            "A jackpot pays an early bingo inside its call window, then resets to its seed.",
            "Bots ante but never collect; their winnings are discarded.",
            "Points are score tokens with no cash value — nothing is sold or redeemable.",
            "A pattern of the day rotates daily, and a streak tracks consecutive days played.",
        ],
        "tips": [
            "Pick cards whose numbers cluster near the pattern you are chasing.",
            "On blackout, budget your calls: the last squares are the expensive ones.",
            "Play the daily pattern to build a streak; a blackout earns a streak freeze.",
            "Restore codes move your points and record to another browser. Treat them like a password.",
        ],
        "controls": "Click or tap to dab · card tabs for extra cards · 5-character room codes for friends",
    },
    "chromaclash": {
        "name": "Chromaclash",
        "emoji": "🎴",
        "cat": "Cards",
        "goal": "Empty your hand first by matching the colour or shape on the discard pile.",
        "rules": [
            "Play a card that matches the current colour or the current shape.",
            "If you cannot play, draw from the well.",
            "Jam skips the next player, Loop reverses direction, and Toll makes the next player draw.",
            "Swap exchanges hands, Prism changes the colour, and Prism Toll does both.",
            "When you play your last card, shout SOLO; the other players get a short window to catch you.",
            "Play with 1–3 smart bots or host a private room with a 5-character code.",
        ],
        "tips": [
            "Hold a Prism until you are stuck — it is your reset button.",
            "Watch the hand sizes: a Loop with one card left hands the turn straight back.",
            "Save a Toll for the player closest to going out.",
            "Do not call SOLO too early; a wrong call is caught and penalised.",
        ],
        "controls": "Click a card to play · click the well to draw · rooms need internet for friends",
    },
    "thornlight": {
        "name": "Thornlight",
        "emoji": "🪲",
        "cat": "Arcade",
        "goal": "Hold the lantern line against waves of thornworms and the shards they shed.",
        "rules": [
            "Your lantern beetle moves along the bottom and fires automatically.",
            "Shooting a thornworm splits it into two faster, smaller segments.",
            "Destroyed worms release bouncing thorn shards.",
            "Bloom pods break when shot and can be used as cover or cleared for space.",
            "Three lanterns: each hit costs one, and clearing a wave restores the pressure.",
        ],
        "tips": [
            "Keep moving sideways; standing still lines you up with every shard.",
            "Clear the smallest worms first — they move fastest and are hardest to dodge.",
            "Do not break bloom pods you are using as a shield.",
            "Leave a gap in the middle of your lane for shards to bounce through.",
        ],
        "controls": "Arrows or A/D to move · drag on touch · auto-fire is always on",
    },
    "sudoku": {
        "name": "Sudoku",
        "emoji": "🔳",
        "cat": "Puzzle",
        "goal": "Fill the 9×9 grid so every row, column and 3×3 box contains the digits 1–9 exactly once.",
        "rules": [
            "Every puzzle is generated fresh with exactly one solution.",
            "The bold numbers are clues and cannot be changed.",
            "Enter a digit in an empty square; duplicates are flagged immediately.",
            "Notes mode lets you pencil in candidates without committing.",
            "You have three hints, and every wrong digit counts as a mistake.",
            "Easy, Medium and Hard differ in how many starting clues are left.",
        ],
        "tips": [
            "Start with the digit that appears most often — its missing squares are easiest to place.",
            "Use notes to track candidates, then look for a square with only one left.",
            "Scan each 3×3 box before each row; the box usually gives the answer.",
            "If a digit must go in one of two squares in a row, mark it — that blocks the rest of the box.",
            "Take a hint when you are truly stuck; it costs nothing but your best time.",
        ],
        "controls": "Click a square then a digit · arrow keys move · 1–9 place · 0/⌫ erase · N notes · H hint · U undo",
    },
}

CATEGORIES = ["Arcade", "Puzzle", "Board", "Cards"]


def panel(slug: str) -> str:
    d = HELP[slug]
    rules = "\n".join(f"          <li>{r}</li>" for r in d["rules"])
    tips = "\n".join(f"          <li>{t}</li>" for t in d["tips"])
    order = list(HELP)
    start = order.index(slug)
    neighbours = [order[(start + n) % len(order)] for n in (1, 2, 3)]
    more = "\n".join(
        f'          <li><a href="{other}.html">{HELP[other]["emoji"]} {html.escape(HELP[other]["name"])}</a></li>'
        for other in neighbours
    )
    lines = [
        START,
        '  <details class="game-help">',
        f'    <summary>📖 How to play {html.escape(d["name"])} — rules, tips &amp; tricks</summary>',
        '    <div class="game-help-grid">',
        "      <section>",
        "        <h3>Goal</h3>",
        f'        <p>{d["goal"]}</p>',
        "      </section>",
        "      <section>",
        "        <h3>Rules</h3>",
        "        <ul>",
        rules,
        "        </ul>",
        "      </section>",
        "      <section>",
        "        <h3>Tips &amp; tricks</h3>",
        "        <ul>",
        tips,
        "        </ul>",
        "      </section>",
        "      <section>",
        "        <h3>Controls</h3>",
        f'        <p>{d["controls"]}</p>',
        f'        <p><a href="../help.html#game-{slug}">Full rules &amp; tricks →</a></p>',
        "      </section>",
        "      <section>",
        "        <h3>More games</h3>",
        "        <ul>",
        more,
        "        </ul>",
        "      </section>",
        "    </div>",
        "  </details>",
        f"  {END}",
    ]
    return "\n".join(lines)


def inject_panels() -> None:
    for path in sorted(GAMES.glob("*.html")):
        slug = path.stem
        if slug not in HELP:
            print(f"  ! no help entry for {slug}")
            continue
        text = path.read_text(encoding="utf-8")
        block = panel(slug)
        if START in text and END in text:
            text = re.sub(
                re.escape(START) + r".*?" + re.escape(END),
                block,
                text,
                flags=re.S,
            )
        else:
            text = text.replace("</main>", block + "\n</main>", 1)
        if '<a class="link hide-sm" href="../help.html">' not in text:
            text = text.replace(
                '<a class="link hide-sm" href="../chat.html">💬 Guestbook</a>',
                '<a class="link hide-sm" href="../help.html">📖 Help</a>\n'
                '  <a class="link hide-sm" href="../chat.html">💬 Guestbook</a>',
                1,
            )
        path.write_text(text, encoding="utf-8")
        print(f"  help panel → {path.relative_to(ROOT)}")


def build_hub() -> None:
    jump = "\n".join(
        f'      <a href="#game-{slug}">{d["emoji"]} {html.escape(d["name"])}</a>'
        for slug, d in HELP.items()
    )
    cards = []
    for slug, d in HELP.items():
        rules = "\n".join(f"            <li>{r}</li>" for r in d["rules"])
        tips = "\n".join(f"            <li>{t}</li>" for t in d["tips"])
        cards.append(
            f'''    <article class="help-card" id="game-{slug}">
      <div class="help-card-head">
        <span class="ico">{d["emoji"]}</span>
        <h2>{html.escape(d["name"])}</h2>
        <span class="tag">{d["cat"]}</span>
        <a class="btn btn-primary btn-sm help-go" href="games/{slug}.html">▶ Play</a>
      </div>
      <div class="help-cols">
        <section>
          <h3>Goal</h3>
          <p>{d["goal"]}</p>
        </section>
        <section>
          <h3>Rules</h3>
          <ul>
{rules}
          </ul>
        </section>
        <section>
          <h3>Tips &amp; tricks</h3>
          <ul>
{tips}
          </ul>
        </section>
        <section>
          <h3>Controls</h3>
          <p>{d["controls"]}</p>
        </section>
      </div>
    </article>'''
        )

    page = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>How to Play — Rules, Tips &amp; Tricks for Every Game | Game Hub</title>
<meta name="description" content="Rules, controls, tips and tricks for all 17 Game Hub games: Snake, Brick Breaker, Paddle Duel, Flappy, Memory, Minefield, 2048, Block Drop, Star Swarm, Four in a Row, Crate Pusher, Blackjack, Bingo, Bingo 2, Chromaclash, Thornlight and Sudoku.">
<meta name="theme-color" content="#0a0d14">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📖</text></svg>">
<link rel="stylesheet" href="style.css">
</head>
<body>

<header class="nav">
  <a class="brand" href="index.html"><span class="logo">🎮</span> Game Hub</a>
  <div class="spacer"></div>
  <a class="link hide-sm" href="index.html#games">Games</a>
  <a class="link hide-sm" href="help.html">📖 Help</a>
  <a class="link hide-sm" href="chat.html">💬 Guestbook</a>
  <a class="link hide-sm" href="https://github.com/jiffythorn/game-hub" target="_blank" rel="noopener">GitHub</a>
  <a class="btn btn-primary btn-sm" href="index.html#games">Play now</a>
</header>

<main class="help-page">
  <div class="section-head">
    <h1 style="margin:0;font-size:clamp(26px,4vw,36px);letter-spacing:-.7px">How to play</h1>
    <a class="btn btn-ghost btn-sm" href="index.html#games">← All games</a>
  </div>
  <p style="color:var(--muted);font-size:15px;line-height:1.65;margin:0 0 22px;max-width:680px">
    Every game on Game Hub, with its goal, rules, controls and the tips that actually
    help. Each game page also carries its own copy of this panel, so you can read it
    without leaving the board.
  </p>

  <nav class="help-jump" aria-label="Jump to a game">
{jump}
  </nav>

{chr(10).join(cards)}

  <p class="hint-note" style="margin-top:26px">
    Stuck on a rule, found a bug, or want a new game? <a href="chat.html">Leave a note in the guestbook</a>.
  </p>
</main>

<footer>
  Built with HTML, CSS and vanilla JavaScript · <a href="https://github.com/jiffythorn/game-hub" target="_blank" rel="noopener">Source on GitHub</a> · <a href="terms.html">Terms &amp; points notice</a> · MIT License
</footer>

</body>
</html>
'''
    (ROOT / "help.html").write_text(page, encoding="utf-8")
    print(f"  help hub     → help.html ({len(HELP)} games)")


def main() -> None:
    print("Building help…")
    inject_panels()
    build_hub()
    print("Done.")


if __name__ == "__main__":
    main()
