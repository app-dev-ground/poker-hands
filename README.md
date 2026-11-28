# Poker Hand Keeper

A phone-first web app for logging live poker hands at the table, so you can review the hard, close or solver-worthy spots later.

**Use it:** https://app-dev-ground.github.io/poker-hands/ (then Share → Add to Home Screen on iPhone, or ⋮ → Install app in Chrome).

## Features
- Fast hand entry: table size, position, cards, street-by-street action with pot-aware bet sizing, board cards
- Quick capture: jot a hand down in seconds and add the action later
- NLHE, PLO, PLO5 and Double Board PLO
- Tags, notes, filters, session grouping, step-through replay
- Export: PokerStars-format hand history (GTO Wizard, trackers) and a solver-spot summary (PioSOLVER, GTO+)
- Built-in postflop solver: set ranges and bet sizes for a logged spot, solve it on the device and browse strategies, EV and equity for every hand class (No-Limit Hold'em, heads-up)
- Works offline; hands are stored only on your device (use Settings → Copy backup)

## Development
`app.html` is the whole app (HTML, CSS and JS in one file). Run `python3 build.py` to regenerate `index.html`, which adds the page head, manifest and offline service worker for GitHub Pages.

### Solver
`solver/engine.js` is a JavaScript port of the solving core of [TexasSolver](https://github.com/bupticybee/TexasSolver) by Xuefeng Huang: the game-tree builder, discounted CFR, best response (exploitability) and suit isomorphism. It runs in a Web Worker and spreads turn and river cards over one helper worker per CPU core. River nodes are stored in 16 bits (like TexasSolver's half-float option) to halve memory. `solver/test/bench.html` times a flop solve in the browser. `solver/ui.js` is the Solve screen. Tests: `node solver/test/toy.js` (a toy river game with a known answer), `node solver/test/iso.js` (isomorphism on and off agree), `node solver/test/compress.js` (16-bit river storage matches full precision) and `node solver/test/smoke.js`.

## License
GNU Affero General Public License v3.0 (see `LICENSE`), because the solver is derived from TexasSolver, which is AGPL-3.0. If you run a modified version of this app for other people, you must offer them its source code. The app's own source is at https://github.com/app-dev-ground/poker-hands.
