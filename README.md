# Poker Hand Keeper

A phone-first web app for logging live poker hands at the table, so you can review the hard, close or solver-worthy spots later.

**Use it:** https://app-dev-ground.github.io/poker-hands/ (then Share → Add to Home Screen on iPhone, or ⋮ → Install app in Chrome).

## Features
- Fast hand entry: table size, position, cards, street-by-street action with pot-aware bet sizing, board cards
- Quick capture: jot a hand down in seconds and add the action later
- NLHE, PLO, PLO5 and Double Board PLO
- Tags, notes, filters, session grouping, step-through replay
- Export: PokerStars-format hand history (GTO Wizard, trackers) and a solver-spot summary (PioSOLVER, GTO+)
- Works offline; hands are stored only on your device (use Settings → Copy backup)

## Development
`app.html` is the whole app (HTML, CSS and JS in one file). Run `python3 build.py` to regenerate `index.html`, which adds the page head, manifest and offline service worker for GitHub Pages.
