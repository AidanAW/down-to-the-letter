// The game: state, moves and screens. Shared by both versions.
// PARTNER (from partner-phone.js or partner-claude.js) says who sits in the other chair.
//
// S is the shared game. Seats are 0 and 1; S.turn is the seat giving clues.
// U is this screen's own state (what I'm typing, messages) and is never shared.
const $ = i => document.getElementById(i);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(PARTNER.prefix + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(PARTNER.prefix + k, JSON.stringify(v)); } catch {} },
};

// ---------- state ----------
const freshU = () => ({ draft: '', err: '', peek: null, busy: '', fault: '' });
const fresh = () => ({ rev: 0, v: 5, phase: 'start', n: 0, turn: 0, keys: Object.fromEntries([...LET].map(l => [l, max(l)])), looked: false, offer: [], word: '', level: '', wish: '', clues: [], log: [], wrong: [], forms: [], stack: [], owed: 0, earned: 0, bonus: 0, spent: 0, had0: 61, force: false, after: '', tell: '', note: '', hist: [], best: 0, gid: '', won: false, used: [] });
let S = fresh(), U = freshU();

const me = () => PARTNER.seat();
const total = () => Object.values(S.keys).reduce((a, b) => a + b, 0);
const iGive = () => S.turn === me();
const guesser = () => 1 - S.turn;
function actor() {                                // which seat moves next; -1 means either
  if (S.phase === 'start' || S.phase === 'over') return -1;
  if (S.phase === 'guess') return guesser();
  if (S.phase === 'wish') return me();
  if (PARTNER.ai && (S.phase === 'wear' || S.phase === 'repair')) return me();
  return S.turn;
}
const mine = () => actor() === -1 || actor() === me();
const nameOf = seat => seat === me() ? 'You' : PARTNER.name();
const earn = d => S.had0 < LEGS ? EARN[d] * 2 : EARN[d];
const prize = d => d === TOP ? 'wins the game' : 'earns ' + N(earn(d), 'repair');
const paid = () => [...new Set(S.clues.flatMap(c => words(c.t)))].filter(pays);

function commit() {                               // call after every change to S
  S.rev++;
  store.set('game', S);
  PARTNER.push?.();
  draw();
  if (!mine()) PARTNER.act?.();
}

// ---------- the course of a game ----------
function newGame() {
  const best = Math.max(S.best || 0, PARTNER.ai ? store.get('best', 0) : 0), rev = S.rev, used = S.used || [];
  S = fresh(); S.rev = rev; S.used = used; S.best = best; S.gid = Date.now().toString(36);
  newWord();
}
function makeOffer() {
  // Words this pair has been offered travel with the game, and each phone also remembers its own.
  const used = [...new Set([...(S.used || []), ...store.get('used', [])])];
  const offer = (S.n >= GATE ? [...LEVELS, TOP] : LEVELS).map(d => {
    let pool = LIB[d].filter(w => !used.includes(w));
    if (!pool.length) { pool = LIB[d]; for (const w of pool) { const i = used.indexOf(w); if (i >= 0) used.splice(i, 1); } }
    return { w: pool[Math.random() * pool.length | 0], d };
  });
  used.push(...offer.map(x => x.w)); store.set('used', used); S.used = used;
  return offer;
}
function newWord() {
  U = freshU();
  Object.assign(S, { offer: makeOffer(), looked: PARTNER.ai, word: '', level: '', wish: '', clues: [], log: [], wrong: [], forms: [], stack: [], owed: 0, spent: 0, had0: total(), force: false, after: '', tell: '', note: '' });
  S.phase = PARTNER.ai && !iGive() ? 'wish' : 'pick';
  commit();
}
const swapSeats = () => { S.turn = 1 - S.turn; newWord(); };
function giveClue(c) {
  S.clues.push({ t: c, had: { ...S.keys } });
  S.log.push({ k: 'clue', t: c, i: S.clues.length - 1 });
  for (const l of letters(c)) { S.keys[l]--; S.spent++; }
  S.phase = 'guess'; S.force = false; U = freshU();
}
function guess(g) {                               // the guesser's guess, whoever they are
  g = g.toUpperCase();
  U = freshU();
  if (match(g, S.word)) return solved();
  if (related(g, S.word) && S.forms.length < 3) { S.forms.push(g); S.log.push({ k: 'form', t: g + ': right idea, wrong form', g }); return commit(); }
  S.force = false;
  S.wrong.push(g); S.log.push({ k: 'miss', t: 'Not ' + g });
  if (!total()) return over();
  S.owed = Math.min(MISS, total()); S.stack = [];
  if (PARTNER.ai && !iGive()) {                   // Claude is clue-giver, so the app picks for it
    const out = [];
    while (S.owed) { const l = leastUseful(S.keys); S.keys[l]--; S.owed--; out.push(l); }
    S.log.at(-1).t += '. Worn: ' + out.join(', ');
    return afterWear();
  }
  S.phase = 'wear'; commit();
}
function afterWear() {
  S.stack = [];
  if (!total()) return over();
  if (S.after === 'next') return swapSeats();
  S.phase = 'clue'; commit();
}
function askClue() { S.log.push({ k: 'ask', t: '' }); S.phase = 'clue'; U = freshU(); }
function askGuess() { S.force = true; S.log.push({ k: 'again', t: 'Have another guess?' }); S.phase = 'guess'; U = freshU(); }
function solved() {
  S.n++; S.best = Math.max(S.best, S.n); if (PARTNER.ai) store.set('best', S.best);
  S.tell = guesser();
  record(true);
  if (S.level === TOP) { S.won = true; S.phase = 'over'; return commit(); }
  S.bonus = WORD_BONUS * paid().length;
  S.earned = earn(S.level) + S.bonus;
  S.owed = Math.min(S.earned, [...LET].reduce((a, l) => a + max(l) - S.keys[l], 0));
  S.stack = []; S.phase = 'repair'; commit();
}
function giveUp() {
  PARTNER.stop?.(); U = freshU();
  if (total() < MISS) return over();
  S.after = 'next'; record(false);
  S.owed = MISS; S.stack = []; S.phase = 'wear'; commit();
}
function over() {
  PARTNER.stop?.(); U = freshU();
  if (S.word && S.after !== 'next' && !S.won && S.phase !== 'repair') record(false);
  S.phase = 'over'; commit();
}

// ---------- play log and notes ----------
function record(ok) {
  const h = { id: S.gid + '-' + S.hist.length + Math.random().toString(36).slice(2, 5), at: new Date().toLocaleString(), game: S.gid, round: S.hist.length + 1, usesAtStart: S.had0, word: S.word, level: S.level, by: PARTNER.logName(S.turn), clues: S.clues.map(c => c.t), wrong: S.wrong, letters: S.spent, solved: ok, gaveUp: S.after === 'next', forms: S.forms, rules: RULES_VERSION, lastLegs: S.had0 < LEGS };
  S.hist.push({ ...h, seat: S.turn });
  store.set('log', [...store.get('log', []), h].slice(-400));
  sync();
}
async function sync() {                           // send anything not yet saved
  try {
    for (const kind of ['log', 'notes']) for (const x of store.get(kind, [])) {
      if (x.sent || !x.id) continue;
      const { sent, ...data } = x;
      if (!await PARTNER.save(kind === 'log' ? 'words' : 'notes', x.id, data)) return;
      const now = store.get(kind, []), y = now.find(y => y.id === x.id);
      if (y) { y.sent = true; store.set(kind, now); }
    }
  } catch {}
}
async function copyLog(b) {
  const rows = PARTNER.ai ? store.get('log', []) : S.hist, notes = store.get('notes', []);
  const t = 'Down to the Letter play log\n' + rows.map(h => [h.at, h.level, h.word, h.by + ' clued', h.clues.join(' / '), h.wrong.length ? 'wrong: ' + h.wrong.join(' / ') : 'no wrong guesses', h.letters + ' letters', h.solved ? 'solved' : h.gaveUp ? 'gave up' : 'failed'].join(' | ')).join('\n')
    + (notes.length ? '\n\nNotes\n' + notes.map(n => n.at + ' | ' + n.where + ' | ' + n.text).join('\n') : '');
  try { await navigator.clipboard.writeText(t); b.textContent = 'Copied'; } catch { b.textContent = "Couldn't copy"; }
  setTimeout(() => { if (b.id === 'copy') b.textContent = 'Copy play log'; else draw(); }, 1500);
}

// ---------- what the keys and buttons do ----------
const count = l => [...U.draft].filter(x => x === l).length;
function tapKey(l) {
  if (!mine()) return;
  const p = S.phase;
  if (p === 'clue') {
    if (l === ' ') { if (U.draft && !U.draft.endsWith(' ') && U.draft.length < 27) U.draft += l; }
    else if (S.keys[l] > count(l) && U.draft.length < 28) U.draft += l;
    U.err = ''; return draw();
  }
  if (p === 'guess') { if (l !== ' ' && U.draft.length < 22) U.draft += l; U.err = ''; return draw(); }
  if (p !== 'wear' && p !== 'repair') return;
  const d = p === 'wear' ? -1 : 1, room = d < 0 ? S.keys[l] > 0 : S.keys[l] < max(l);
  if (S.owed && room) { S.keys[l] += d; S.owed--; S.stack.push(l); }
  else if (S.stack.includes(l)) { S.keys[l] -= d; S.owed++; S.stack.splice(S.stack.lastIndexOf(l), 1); }
  else return;
  commit();
}
function back() {
  if (!mine()) return;
  if (S.phase === 'clue' || S.phase === 'guess') { U.draft = U.draft.slice(0, -1); U.err = ''; return draw(); }
  if (S.stack.length) { S.keys[S.stack.pop()] -= S.phase === 'wear' ? -1 : 1; S.owed++; commit(); }
}
const complain = m => { U.err = m; draw(); };
function go() {
  if (U.fault) { U.fault = ''; return PARTNER.act(); }
  if (S.phase === 'start') return PARTNER.start();
  if (S.phase === 'over') return newGame();
  if (!mine()) return;
  if (S.phase === 'pick' && !S.looked) { S.looked = true; return commit(); }
  if (S.phase === 'clue') {
    const c = tidy(U.draft); if (!c) return;
    const b = S.clues.some(x => x.t === c) ? 'You already gave that clue.' : dodgy(c, S.word);
    if (b) return complain(b);
    giveClue(c); return commit();
  }
  if (S.phase === 'guess') {
    if (!U.draft) return;
    if (S.wrong.includes(U.draft) || S.forms.includes(U.draft)) return complain('That one has been tried.');
    return guess(U.draft);
  }
  if (S.owed) return;
  if (S.phase === 'wear') return afterWear();
  if (S.phase === 'repair') return swapSeats();
}
function alt() {
  if (S.phase === 'start') return openRules();
  if (S.phase === 'over') return copyLog($('alt'));
  if (!mine()) return;
  if (S.phase === 'clue') { if (S.clues.length && !U.draft) { askGuess(); commit(); } return; }
  if (S.phase === 'guess') { if (total() && !S.force) { askClue(); if (PARTNER.ai) S.log.push({ k: 'note', t: 'another one, please?' }); commit(); } return; }
  if (S.phase === 'repair' && S.owed) {
    while (S.owed) { const l = mostNeeded(S.keys); S.keys[l]++; S.owed--; S.stack.push(l); }
    return commit();
  }
  back();
}

// ---------- screens ----------
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const card = (a, b, f) => { const e = el('button', 'pick', a); e.type = 'button'; e.append(el('span', '', b)); e.onclick = f; return e; };
const change = to => { const d = to - S.had0; return 'Keys: ' + S.had0 + ' → ' + to + ' (' + (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d) + ')'; };
const choose = o => { S.word = o.w; S.level = o.d; S.phase = 'clue'; U = freshU(); commit(); };

function draw() {
  const P = $('paper'), p = S.phase, my = mine(), who = PARTNER.name(), away = PARTNER.away?.();
  const focus = document.activeElement?.dataset?.k;
  const add = (t, c, x) => { const e = el(t, c, x); P.append(e); return e; };
  const tally = N(total(), 'use') + ' left on the keys';
  const legs = S.had0 < LEGS ? '. Last legs: double rewards!' : '';
  const playing = ['clue', 'guess', 'wear'].includes(p);
  let say = tally, goT = '', altT = '', goOn = true, altOn = true, idle = !my;

  if (p === 'start' && P.dataset.start && PARTNER.keepStart?.()) return drawKeys(p, my);
  P.textContent = ''; delete P.dataset.start;
  $('word').textContent = p === 'start' ? '' : p === 'over' ? 'Game over' : 'Word ' + (S.n + (p === 'repair' ? 0 : 1));
  $('best').textContent = PARTNER.status?.() || (S.best && !playing ? 'Best ' + S.best : '');

  if (p === 'start') {
    P.dataset.start = 1;
    const r = PARTNER.drawStart(P, add);
    say = r.say || ''; goT = r.go || ''; altT = 'How to play'; goOn = r.on !== false; idle = false;
  }
  if (p === 'wish') {
    add('small', '', who + "'s clues. Aim for what?");
    const want = d => () => { S.wish = d; S.phase = 'pick'; commit(); };
    for (const d of LEVELS) P.append(card(cap(d), '+' + N(earn(d), 'repair'), want(d)));
    if (S.n >= GATE) { const b = card('Outrageous', 'Wins the game', want(TOP)); b.classList.add('gold'); P.append(b); }
    P.append(card(who + "'s choice", '', want('whatever you judge best for the pair')));
    say = tally + legs; idle = true;
  }
  if (p === 'pick' && my) {
    if (!S.looked) {
      add('h1', '', 'Your turn to clue');
      add('p', '', 'Talk to ' + who + ' about how hard a word you want: easy, medium or hard' + (S.n >= GATE ? ', or an outrageous one for the win' : '') + '.');
      add('p', '', 'Once you look at the words, no more talking until the word is over.');
      goT = 'Show me the words'; altOn = false; say = tally + legs;
    } else {
      add('small', '', 'Your clues. Pick a secret word:');
      for (const o of S.offer) {
        const b = card(cap(o.w), o.d === TOP ? 'Wins the game' : cap(o.d) + ', +' + earn(o.d), () => choose(o));
        P.append(b);
        if (o.d === TOP) { b.classList.add('gold'); add('small', '', cap(RARE[o.w]) + '.'); }
      }
      say = tally + legs; idle = true;
    }
  }
  if (p === 'pick' && !my) {
    add('h1', '', S.looked ? who + ' is choosing' : who + "'s turn to clue");
    if (!PARTNER.ai) add('p', '', S.looked ? 'No talking now. Get ready to guess.' : 'Talk about how hard a word you want, before ' + who + ' looks.');
    say = tally + legs;
  }
  if (playing) {
    if (iGive()) {
      add('small', '', 'Your secret word'); add('h1', '', cap(S.word)); add('span', 'sub', cap(S.level) + ', ' + prize(S.level));
      if (RARE[S.word]) add('small', '', cap(RARE[S.word]) + '.');
    } else { add('small', '', who + "'s secret word"); add('span', 'sub', cap(S.level) + ', ' + prize(S.level)); }
    add('hr');
    for (const e of S.log) {
      if (e.k === 'clue') {
        if (p === 'guess' && my) {
          const c = add('button', 'clue type' + (U.peek === e.i ? ' seen' : ''), e.t); c.type = 'button';
          c.setAttribute('aria-label', e.t + ', show the keys ' + who + ' had');
          c.onclick = () => { U.peek = U.peek === e.i ? null : e.i; draw(); };
        } else add('div', 'clue type', e.t);
      }
      if (e.k === 'note') add('div', 'hand', e.t);
      if (e.k === 'miss' || e.k === 'form' || e.k === 'again') add('div', 'miss', e.t);
      if (e.k === 'ask' && !PARTNER.ai) add('div', 'hand', 'another clue, please');
    }
    if (my && (p === 'clue' || p === 'guess')) { const d = add('div', 'type', U.draft); d.id = 'draft'; d.append(el('i')); }
    if (S.after === 'next') { add('div', 'hand', 'It was ' + S.word + '.'); add('p', 'net', change(total() - S.owed)); }
    if (!my) add('div', 'hand', U.busy || who + (p === 'clue' ? ' is typing a clue…' : p === 'guess' ? ' is guessing…' : ' is choosing which keys wear out…'));
  }
  if (p === 'clue' && my) {
    const w = tidy(U.draft), pay = WORD_BONUS * [...new Set(words(w))].filter(x => pays(x) && !paid().includes(x)).length;
    say = U.err || (w ? 'Uses ' + letters(w).length + (S.level === TOP ? '.' : pay ? ', earns ' + pay + ' back if solved.' : '. No bonus for this one.') : S.clues.length ? 'Type another clue, or ask for a guess.' : 'Type a clue. Real words earn 2 back.');
    altT = 'Guess again'; altOn = S.clues.length > 0 && !w; goT = 'Send clue'; goOn = !!w;
  }
  if (p === 'guess' && my) {
    say = U.err || (U.peek != null ? 'Keys ' + who + ' had for ' + S.clues[U.peek].t + '.' : S.log.at(-1)?.k === 'form' ? 'Right idea, wrong form. No charge.' : !total() ? 'No letters left. This is your last guess.' : S.force ? who + ' wants another guess first.' : 'Type any letters. A miss wears out 3.');
    goT = 'Guess'; goOn = !!U.draft; altT = 'Another clue'; altOn = total() > 0 && !S.force;
  }
  if (p === 'wear' && my) {
    say = S.owed ? (S.after === 'next' ? 'Given up. ' : 'Wrong guess. ') + 'Choose ' + N(S.owed, 'use') + ' to wear out.' : 'Worn out: ' + S.stack.join(', ') + '. Tap one to change it.';
    goT = 'Carry on'; goOn = !S.owed; altT = 'Undo'; altOn = S.stack.length > 0;
  }
  if (p === 'repair') {
    add('small', '', nameOf(S.tell) + (S.tell === me() ? ' got it' : ' guessed it')); add('h1', '', cap(S.word));
    if (S.note) add('div', 'hand', S.note);
    add('hr');
    add('span', 'sub', cap(S.level) + ': ' + N(earn(S.level), 'repair') + (S.bonus ? ', plus ' + S.bonus + ' for ' + N(S.bonus / WORD_BONUS, 'real word') : ''));
    add('p', 'net', change(total() + S.owed));
    add('p', '', N(S.clues.length, 'clue') + ', ' + N(S.spent, 'letter') + ': ' + S.clues.map(c => c.t).join(', '));
    if (!S.owed && !S.stack.length) add('p', '', 'Every key is already good as new.');
    if (my) {
      say = S.owed ? 'Tap keys to mend. ' + N(S.owed, 'repair') + ' to go.' : S.stack.length ? 'All mended. Tap a green key to change it.' : 'Nothing to mend.';
      goT = 'Next word'; goOn = !S.owed; altT = S.owed ? 'Suggest' : 'Undo'; altOn = S.owed > 0 || S.stack.length > 0;
    } else say = who + ' is choosing repairs. ' + (S.owed ? N(S.owed, 'repair') + ' to go. Say what you need!' : 'All done.');
  }
  if (p === 'over') {
    add('small', '', S.won ? 'You solved ' + S.word.toUpperCase() + ', which is outrageous' : S.n && S.n === S.best ? 'That matches or beats your best' : S.word ? 'The last word was ' + S.word.toUpperCase() : 'The game was ended early');
    add('h1', '', S.won ? 'You win!' : 'You solved ' + N(S.n, 'word'));
    if (S.won) add('p', '', N(S.n, 'word') + ' solved, with ' + N(total(), 'use') + ' to spare.');
    if (S.hist.length) {
      add('hr'); const g = add('div', 'recap');
      for (const h of S.hist) {
        g.append(el('b', '', h.word), el('span', '', N(h.letters, 'letter')));
        const c = el('span', '', nameOf(h.seat) + ': ' + (h.clues.join(', ') || 'no clue') + (h.gaveUp ? ' (gave up)' : '') + (h.wrong.length ? ' (guessed ' + h.wrong.map(x => x.toLowerCase()).join(', ') + ')' : ''));
        c.style.gridColumn = '1/-1'; g.append(c);
      }
    }
    say = S.won ? 'Take a bow, both of you.' : S.word && total() < MISS ? 'Out of letters on ' + S.word.toUpperCase() + '.' : 'Well played.';
    goT = 'Play again'; altT = 'Copy log';
  }
  if (!my && p !== 'repair' && p !== 'pick') say = tally;
  if (away && !my) say = who + ' is offline. The game will wait.';
  if (U.fault) { say = U.fault; goT = 'Try again'; goOn = true; altT = ''; idle = false; }

  $('msg').textContent = say;
  $('go').textContent = goT; $('go').disabled = !goOn;
  $('alt').textContent = altT; $('alt').disabled = !altOn; $('alt').hidden = !altT;
  $('game').classList.toggle('typing', p === 'clue' && my);
  $('game').classList.toggle('idle', idle);
  const canQuit = S.word && !S.after && (p === 'clue' || p === 'guess') && (my || !!U.fault);
  $('quitword').hidden = !canQuit; $('quitword').textContent = 'Give up';
  $('peek').hidden = !(p === 'guess' && my && S.clues.length);
  $('peek').textContent = U.peek != null ? 'Hide' : who + "'s keys"; $('peek').setAttribute('aria-pressed', U.peek != null);
  $('note').textContent = 'Note'; $('quit').hidden = p === 'start' || p === 'over';
  drawKeys(p, my);
  if (focus) $('keys').querySelector(`[data-k="${focus}"]`)?.focus({ preventScroll: true });
  P.scrollTop = playing ? P.scrollHeight : 0;
}

function drawKeys(p, my) {
  const K = $('keys'), guessing = p === 'guess' && my, then = guessing && U.peek != null ? S.clues[U.peek].had : null;
  K.textContent = ''; K.classList.toggle('quiet', guessing && !then);
  for (const r of ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']) {
    const R = el('div', 'row');
    for (const l of r) {
      const plain = guessing && !then, n = (then || S.keys)[l] - (p === 'clue' && my ? count(l) : 0);
      const b = el('button', 'k'); b.type = 'button'; b.dataset.k = l;
      b.setAttribute('aria-label', plain ? l : l + ', ' + N(n, 'use') + ' left');
      const fixed = (p === 'wear' || p === 'repair') && S.stack.includes(l);
      const can = my && S.owed > 0 && (p === 'wear' ? n > 0 : p === 'repair' && n < max(l));
      if (fixed) b.classList.add('fixed'); else if (can) b.classList.add('can');
      if ((p === 'clue' || p === 'guess') && my && U.draft.includes(l)) b.classList.add('on');
      else if (!plain) { if (!n) b.classList.add('dead'); else if (n === 1) b.classList.add('low'); }
      b.disabled = !(guessing || can || (my && fixed) || (p === 'clue' && my && n > 0));
      const dots = el('i'); for (let i = 0; i < max(l); i++) dots.append(el('u', i < n ? 'f' : ''));
      b.append(el('b', '', l), dots); b.onclick = () => tapKey(l); R.append(b);
    }
    if (r[0] === 'Z' && my && (p === 'guess' || p === 'clue')) {
      const b = el('button', 'k del'); b.type = 'button'; b.dataset.k = 'del'; b.setAttribute('aria-label', 'Delete letter');
      b.append(el('b', '', '⌫')); b.disabled = !U.draft; b.onclick = back; R.append(b);
    }
    K.append(R);
  }
  if (p === 'clue' && my) {
    const R = el('div', 'row'), b = el('button', '', 'space'); b.id = 'space'; b.type = 'button';
    b.disabled = !U.draft || U.draft.endsWith(' '); b.onclick = () => tapKey(' '); R.append(b); K.append(R);
  }
}

// ---------- dialogs and keyboard ----------
function openRules() { $('quit').textContent = 'End this game'; $('rules').showModal(); $('rules').scrollTop = 0; }
const where = () => S.phase === 'start' ? 'Before a game' : (S.phase === 'over' ? 'Game over' : 'Word ' + (S.n + (S.phase === 'repair' ? 0 : 1))) + (S.word ? ', ' + (iGive() || S.phase === 'repair' || S.phase === 'over' ? S.word + ' (' + S.level + ')' : S.level + ' word from ' + (PARTNER.ai ? 'Claude' : 'partner')) : '');
$('go').onclick = go; $('alt').onclick = alt; $('help').onclick = openRules; $('shut').onclick = () => $('rules').close();
$('copy').onclick = e => copyLog(e.currentTarget); $('legal').textContent = PARTNER.legal;
$('quit').onclick = e => { if (e.currentTarget.textContent === 'Really end it?') { $('rules').close(); over(); } else e.currentTarget.textContent = 'Really end it?'; };
$('quitword').onclick = e => { const b = e.currentTarget; if (b.textContent === 'Give up') b.textContent = total() < MISS ? 'End game?' : 'Lose 3?'; else giveUp(); };
$('peek').onclick = () => { U.peek = U.peek != null ? null : S.clues.length - 1; draw(); };
$('note').onclick = () => { $('nctx').textContent = 'About: ' + where() + '.'; $('ntext').value = store.get('draft', ''); $('notes').showModal(); };
$('ntext').oninput = e => store.set('draft', e.target.value); $('ncancel').onclick = () => $('notes').close();
$('nsave').onclick = () => {
  const t = $('ntext').value.trim(); if (!t) return $('ntext').focus();
  store.set('notes', [...store.get('notes', []), { id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: new Date().toLocaleString(), game: S.gid, where: where(), word: S.word || '', level: S.level || '', text: t.slice(0, 4000) }]);
  store.set('draft', ''); $('notes').close(); $('note').textContent = 'Saved'; sync();
};
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toUpperCase();
  if (e.key === ' ' && S.phase === 'clue') { e.preventDefault(); tapKey(' '); }
  else if (/^[A-Z]$/.test(k)) tapKey(k);
  else if (e.key === 'Backspace') { e.preventDefault(); back(); }
  else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && !$('go').disabled && $('go').offsetParent) go();
});

dictReady.then(() => { if (S.phase === 'clue') draw(); });
PARTNER.boot();
sync();
