# Poker Hand Keeper

A phone-first web app for logging live poker hands at the table, so you can review the hard, close or solver-worthy spots later.

**Use it:** https://app-dev-ground.github.io/poker-hands/ (then Share → Add to Home Screen on iPhone, or ⋮ → Install app in Chrome).

## Features
- Fast hand entry: table size, position, cards, street-by-street action with pot-aware bet sizing, board cards
- Quick capture: jot a hand down in seconds and add the action later
- NLHE, PLO, PLO5 and Double Board PLO
- Tags, notes, filters, session grouping, step-through replay
- Export: PokerStars-format hand history (GTO Wizard, trackers) and a solver-spot summary (PioSOLVER, GTO+)
- Works offline; hands are stored on your device (use Settings → Copy backup)
- Optional account: sign up in Settings to save hands to the cloud and see them on every device you sign in on

## Development
`app.html` is the whole app (HTML, CSS and JS in one file). Run `python3 build.py` to regenerate `index.html`, which adds the page head, manifest and offline service worker for GitHub Pages.

### Tests
`node tests/run.js` runs the poker-logic tests against the real code in `app.html` (no copies): hand ranking and names (kickers, wheels, Omaha two-card rule, board plays), side pots, split pots, uncalled bets, rake, antes, double board, seat order, VPIP/PFR/3-bet, all-in equity and EV, the hand-history export, and the typed-hand corpus. A GitHub Action runs them on every push and pull request. Run them before every change to the engine.

## Accounts and cloud saving (Supabase)
Accounts are optional and off until the app is pointed at a Supabase project. Without one, everything stays on the device as before.

1. Create a free project at https://supabase.com (any region near you).
2. SQL Editor → New query → paste `supabase/schema.sql` → Run.
3. Authentication → URL Configuration: set **Site URL** to `https://app-dev-ground.github.io/poker-hands/` and add the same URL under **Redirect URLs** (used by the confirm-email and reset-password links).
4. Project Settings → API: copy the **Project URL** and the **anon / publishable key** into `CLOUD_CFG` near the end of `app.html`, then run `python3 build.py`. Both values are public by design; row-level security keeps each account's data private. Never put the `service_role` / secret key in the app.

How it syncs: each hand, session, player note and the settings are one row in `records`. The device keeps working offline and queues changes; when online it uploads them, then downloads anything newer from your other devices. If two devices edit the same hand, the most recent edit wins. Hands logged before signing up or signing in move into the account automatically. Signing out removes the account's hands from that device (they stay in the account).

## Privacy and compliance notes
Not legal advice. Fonts are self-hosted in `fonts/` (no requests to Google). There is no analytics or session replay, no marketing email (Supabase only sends sign-in and password-reset emails), no payments, and no public user uploads (imports and synced hands are private to the account). Creating an account requires confirming the person is 18 or older; the time of that confirmation is saved in the account's user metadata.
