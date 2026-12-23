"""Build the version played with Claude (a Claude artifact) from the same files.

    python3 tools/build_solo.py      ->  dist/solo/
"""
import pathlib, re, shutil
root = pathlib.Path(__file__).resolve().parent.parent
out = root / 'dist' / 'solo'
shutil.rmtree(out, ignore_errors=True)
(out / 'js').mkdir(parents=True)
page = (root / 'index.html').read_text()
page = re.sub(r'<!-- partner:.*?<!-- /partner -->', '<script src="js/partner-claude.js"></script>', page, flags=re.S)
page = re.sub(r'<meta name="description"[^>]*>', '<meta name="claude:search" content="Down to the Letter is a two-player cooperative word game, here played with Claude as your partner. You type clues on a worn typewriter whose letters run out, guess each other\'s secret nouns, and earn repairs. It looks like a green typewriter with a parchment sheet by a cottage window at dusk. In the spirit of Codenames Duet or Articulate, with rationed letters.">', page)
(out / 'index.html').write_text(page)
for f in ['style.css', 'dictionary.json', 'js/words.js', 'js/rules.js', 'js/partner-claude.js', 'js/game.js']:
    shutil.copy(root / f, out / f)
print('built', out)
