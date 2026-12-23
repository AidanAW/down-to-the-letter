# Down to the Letter

A cooperative word game for two phones. You share an old typewriter that is wearing out: every letter you type in a clue uses up that key. Solve as many secret words as you can before the letters run dry. After 10, go for an outrageous word to win.

## Two versions, one game

| Version | Partner | Where |
|---|---|---|
| Two phones | Another person | GitHub Pages, with Firebase Realtime Database |
| Solo | Claude | A Claude artifact, for testing and practice |

Both use the same rules, words and screens. Only the partner file differs. **This repo is the master copy.** Change the game here, then rebuild the solo version:

    python3 tools/build_solo.py      # writes dist/solo/, which is published as the artifact
    python3 tools/build_solo.py --open && python3 tests/solo.py            # plays it with scripted replies (needs playwright)

## Files

| File | What it is |
|---|---|
| `js/rules.js` | Numbers to tune (uses, repairs, swap, timer) and the spelling checks |
| `js/sound.js` | Typewriter sounds, synthesised in the browser |
| `js/words.js` | About 1,800 words by difficulty, outrageous words, and close relatives of each word |
| `js/game.js` | State, moves and screens |
| `js/partner-phone.js` | The other player on another phone: rooms, syncing, reconnecting |
| `js/partner-claude.js` | Claude as the other player |
| `js/config.js` | Firebase web config, shared with Sketchy (not secret; access is controlled by the rules) |
| `style.css`, `index.html` | Look and layout |
| `dictionary.json` | Real words, for the clue bonus |
| `firebase-rules.txt` | Security rules for this game's data |

## Firebase

The game shares a Firebase project with Sketchy and keeps its data under `letter/`. To set it up, open Realtime Database > Rules, paste the contents of `firebase-rules.txt` straight after `"rules": {`, and publish.

- `letter/rooms/CODE`: the two players and the current game. Anyone signed in who knows the code can read it, secret word included, so the game trusts players not to dig.
- `letter/words` and `letter/notes`: play log and playtest notes, without names. Publicly readable, and can't be edited.
