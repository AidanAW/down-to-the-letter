"""Plays the Claude version with scripted replies. Needs playwright. Run after tools/build_solo.py."""
import functools, http.server, pathlib, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
sv = http.server.ThreadingHTTPServer(('127.0.0.1', 8131), functools.partial(H, directory=str(root / 'dist' / 'solo')))
threading.Thread(target=sv.serve_forever, daemon=True).start()
STUB = '''window.Q=[];window.P=[];window.DB={};window.claude={use:async n=>{if(n==='db')return{doc:p=>({set:async d=>{DB[p]=d}})};const f=async()=>{};f.json=async p=>{P.push(p);await new Promise(r=>setTimeout(r,40));const a=Q.shift();if(!a)throw{code:'upstream_error'};return a};return f}};'''
with sync_playwright() as pw:
    p = pw.chromium.launch().new_page(viewport=dict(width=390, height=700), device_scale_factor=2)
    p.on('pageerror', lambda e: print('PAGEERR', e.stack[:400])); p.add_init_script(STUB)
    p.route('**/fonts.*/**', lambda r: r.abort())
    p.goto('http://127.0.0.1:8131/'); p.wait_for_timeout(500)
    q = lambda *a: p.evaluate('a=>Q.push(...a)', list(a)); W = lambda: p.wait_for_timeout(250)
    G = lambda: p.evaluate('S'); say = lambda: p.inner_text('#msg')
    def ok(name, cond): print('ok  ' if cond else 'FAIL', name)
    p.screenshot(path='/tmp/solo1.png')
    p.click('#go'); ok('player picks first', p.locator('.pick').count() == 3)
    p.evaluate("()=>{S.offer=[{w:'optimist',d:'hard'}];draw()}"); p.locator('.pick').first.click()
    p.keyboard.type('sunny man'); q(dict(ideas=['a', 'b'], action='another', guess='', note='sunny who?')); p.click('#go'); W()
    ok('Claude asks for another clue', G()['phase'] == 'clue' and G()['log'][-1]['t'] == 'sunny who?')
    q(dict(ideas=['x'], action='guess', guess='optimistic', note='n'), dict(ideas=['y'], action='guess', guess='pessimist', note='oh')); p.click('#alt'); W()
    ok('wrong form is free, then a miss', G()['forms'] == ['OPTIMISTIC'] and G()['wrong'] == ['PESSIMIST'] and G()['phase'] == 'wear')
    ok('Claude sees its own ideas', 'Other ideas you considered then: a, b' in p.evaluate('P.at(-1)'))
    for k in 'QZX': p.click(f'[data-k={k}]')
    p.click('#go'); p.keyboard.type('hope'); q(dict(ideas=[], action='guess', guess='optimist', note='ta-da')); p.click('#go'); W()
    ok('solved, repairs due', G()['phase'] == 'repair' and G()['earned'] == 9 + 6 and G()['note'] == 'ta-da')
    p.click('#alt'); W(); p.screenshot(path='/tmp/solo2.png'); p.click('#go')
    ok('asks what Claude should aim for', G()['phase'] == 'wish'); p.evaluate("()=>{S.offer=[{w:'debt',d:'hard'}]}")
    q(dict(choice='hard', clue='DEBTS'), dict(choice='hard', clue='OWE')); p.locator('.pick').nth(2).click(); W()
    ok('Claude retries a banned clue', G()['clues'][0]['t'] == 'OWE' and G()['phase'] == 'guess')
    p.keyboard.type('loan'); q(dict(clue='OWED')); p.click('#go'); W()
    ok('app wears keys for Claude', 'Worn' in G()['log'][-2]['t'] and len(G()['clues']) == 2)
    p.keyboard.type('debt'); p.click('#go'); ok('player solves and repairs', G()['phase'] == 'repair' and G()['n'] == 2 and 'to go' in say())
    p.click('#alt'); p.click('#go'); p.locator('.pick').first.click(); p.keyboard.type('i'); p.click('#go'); W()
    ok('failure offers a retry', p.inner_text('#go') == 'Try again'); p.reload(); W(); ok('resumes after reload', 'left off' in say())
    q(dict(ideas=[], action='another', note='?')); p.click('#go'); W(); ok('retry works', G()['phase'] == 'clue')
    p.click('#quitword'); p.click('#quitword'); ok('give up', G()['phase'] == 'wear' and G()['after'] == 'next')
    p.evaluate("()=>{for(const l in S.keys)S.keys[l]=0;S.keys.E=1;S.owed=1;S.stack=[];draw()}"); p.click('[data-k=E]'); p.click('#go')
    ok('out of letters ends the game', G()['phase'] == 'over'); ok('log saved', p.evaluate("JSON.parse(localStorage['lowkey.log']).every(x=>x.sent)"))
    ok('no sideways scroll', p.evaluate('document.documentElement.scrollWidth<=innerWidth'))
