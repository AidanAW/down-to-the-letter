"""Build the version played with Claude (a Claude artifact) from the same files.

    python3 tools/build_solo.py          ->  dist/solo/
    python3 tools/build_solo.py --open   ->  dist/open/, with the scripts left separate for tests/solo.py

The real build joins the scripts and wraps them in a function: the page that hosts an artifact has
globals of its own (window.claude, for one), and a clash stops a whole script from running.
"""
import pathlib, re, shutil, sys
root = pathlib.Path(__file__).resolve().parent.parent
apart = '--open' in sys.argv
out = root / 'dist' / ('open' if apart else 'solo')
shutil.rmtree(out, ignore_errors=True)
(out / 'js').mkdir(parents=True)
page = (root / 'index.html').read_text()
page = re.sub(r'<!-- partner:.*?<!-- /partner -->', '<script src="js/partner-claude.js"></script>', page, flags=re.S)
page = re.sub(r'<meta name="description"[^>]*>', '<meta name="claude:search" content="Down to the Letter is a two-player cooperative word game, here played with Claude as your partner. You type clues on a worn typewriter whose letters run out, guess each other\'s secret nouns, and earn repairs. It looks like a green typewriter with a parchment sheet by a cottage window at dusk. In the spirit of Codenames Duet or Articulate, with rationed letters.">', page)
JS = ['js/words.js', 'js/rules.js', 'js/partner-claude.js', 'js/sound.js', 'js/game.js']
if not apart:
    page = re.sub(r'(<script src="js/[^"]*"></script>\s*)+', '<script src="js/all.js"></script>\n', page)
    assert page.count('<script') == 1
    (out / 'js' / 'all.js').write_text('(() => {\n' + '\n'.join((root / f).read_text() for f in JS) + '\n})();\n')
(out / 'index.html').write_text(page)
for f in ['style.css', 'dictionary.json'] + (JS if apart else []):
    shutil.copy(root / f, out / f)
print('built', out)
