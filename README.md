<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg?v=3">
  <img src="assets/logo.svg?v=3" width="160" alt="KikkōGo tortoise logo">
</picture></p>

<h1 align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/wordmark-dark.svg">
  <img src="assets/wordmark.svg" width="380" alt="KikkōGo">
</picture><br>亀甲碁</h1>
<p align="center"><b>Hive's rules, Go's stones.</b></p>

<p align="center"><a href="https://georgeyanceyjr-hash.github.io/KikkoGo/"><b>▶ Play in your browser</b></a></p>

KikkōGo is a two-player abstract strategy game on a hexagonal grid. Like Go, you win by surrounding. Unlike Go, nothing stays put: every piece can slide around the outside of the group, the way an ant moves in Hive. There's no board, only the pieces, and they must always stay in one connected group.

*Kikkō* (亀甲) is the Japanese name for the tortoise-shell hexagon pattern, and *go* (碁) is the stone game.

## Rules

**Components.** 28 identical hexagonal pieces, 14 White and 14 Black.

**Setup & placement.** White places one piece to start. Black places one piece next to it. After that, place a new piece touching only your own colour, or move one of your pieces on the board.

**Movement.** A piece slides any number of spaces around the outside of the group, as long as it can physically fit through each gap.

**One tortoise rule.** All pieces must stay in one connected group at all times, even mid-move. A piece whose removal would split the tortoise can't move.

**Passing.** With a legal placement or move, you cannot pass. With no legal placement or move, you pass.

**Winning & draws.** When a piece is surrounded on all six sides, by pieces of either colour, the player of that colour loses at once. If a piece of each colour is surrounded on the same move, it's a draw. The same position for the third time is a draw, and so is a player having to pass 20 turns in a row.

## Playing

Open [the game page](https://georgeyanceyjr-hash.github.io/KikkoGo/) (or `index.html` from this repo) in any modern browser. You can play the bot at four strengths or a friend on the same screen, with sound and dark mode. Nothing to install, and the bot runs entirely in your browser.

## The bot

The bot lives in [`engine.js`](engine.js), plain JavaScript with no dependencies. It runs in a Web Worker on the page and in Node.js for testing.

- Alpha-beta search with iterative deepening, a transposition table and killer moves
- An extra ply of search when one of your own pieces is about to be closed in
- Articulation points (Tarjan) to find which pieces can move without splitting the group
- A small neural network judges positions: each piece is described by its six neighbours, and the network was trained on ~100,000 positions scored by 1-second searches (it beat the earlier hand-tuned evaluation 190–86), then retrained on ~12,000 games it played against itself
- Search settings tuned by SPSA over thousands of self-play games

## Is it balanced?

KikkōGo is new, so nobody knows yet. In thousands of bot-vs-bot games, White (who moves first) wins about 65% of decisive games; with the current bot about 20% of games are drawn, almost all by a piece of each colour being surrounded on the same move. Human play may well differ. If you find a strong line for either side, please open an issue.

## Notation

Pieces are numbered in the order each player places them (W1–W14, B1–B14). Moves use Hive-style notation: `W3 B1-` places or moves W3 to the right of B1. The other directions are `/B1` `B1/` `-B1` `\B1` `B1\`.

## For developers

To use the bot in your own code (Node.js):

```js
const { Board, think } = require('./engine.js');
const b = new Board();
const { move } = think(b, { ms: 1000 });
b.make(move);
```

## License

MIT. The game rules, the code and the logo are free to use.
