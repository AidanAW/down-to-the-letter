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
const freshU = () => ({ draft: '', err: '', peek: null, busy: '', fault: '', swap: null, due: 0, mark: '' });
const fresh = () => ({ rev: 0, v: 5, phase: 'start', n: 0, turn: 0, keys: Object.fromEntries([...LET].map(l => [l, max(l)])), offer: [], word: '', level: '', wish: '', clues: [], log: [], wrong: [], forms: [], stack: [], owed: 0, earned: 0, bonus: 0, spent: 0, had0: 61, force: false, after: '', tell: '', note: '', hist: [], best: 0, gid: '', won: false, used: [], timer: 0, bestLeft: 0, swaps: 0, late: 0, t0: 0 });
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
const typingNow = () => S.phase === 'clue' || S.phase === 'guess';

// ---------- the course of a game ----------
function newGame() {
  const best = Math.max(S.best || 0, PARTNER.ai ? store.get('best', 0) : 0), rev = S.rev, { used = [], timer = 0, bestLeft = 0 } = S;
  S = fresh(); S.rev = rev; S.used = used; S.timer = timer; S.bestLeft = Math.max(bestLeft, store.get('bestLeft', 0)); S.best = best; S.gid = Date.now().toString(36);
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
  Object.assign(S, { offer: makeOffer(), word: '', swaps: 0, late: 0, t0: Date.now(), level: '', wish: '', clues: [], log: [], wrong: [], forms: [], stack: [], owed: 0, spent: 0, had0: total(), force: false, after: '', tell: '', note: '' });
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
function doSwap(out, into) {
  const k = swapKeys(S.keys, out, into); if (!k) return false;
  S.keys = k; S.swaps++; S.log.push({ k: 'swap', t: 'Swapped ' + out.join(', ') + ' for ' + into });
  return true;
}
function timeUp() {                               // the clock ran out on my clue or guess
  const out = [];
  for (let i = 0; i < MISS && total(); i++) { const l = leastUseful(S.keys); S.keys[l]--; out.push(l); }
  S.late++; S.log.push({ k: 'time', t: "Time's up. Worn: " + out.join(', ') });
  if (!total()) return over();
  let d = ''; for (const l of U.draft) if (l === ' ' || S.phase === 'guess' || [...d].filter(x => x === l).length < S.keys[l]) d += l;
  U.draft = d; U.swap = null; sfx('miss'); commit();
}
function askClue() { S.log.push({ k: 'ask', t: '' }); S.phase = 'clue'; U = freshU(); }
function askGuess() { S.force = true; S.log.push({ k: 'again', t: 'Have another guess?' }); S.phase = 'guess'; U = freshU(); }
function solved() {
  S.n++; S.best = Math.max(S.best, S.n); if (PARTNER.ai) store.set('best', S.best);
  S.tell = guesser();
  record(true);
  if (S.level === TOP) {
    S.won = true; S.bestLeft = Math.max(S.bestLeft, total()); store.set('bestLeft', S.bestLeft); S.phase = 'over'; return commit(); }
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
  const h = { id: S.gid + '-' + S.hist.length + Math.random().toString(36).slice(2, 5), at: new Date().toLocaleString(), game: S.gid, round: S.hist.length + 1, usesAtStart: S.had0, word: S.word, level: S.level, by: PARTNER.logName(S.turn), clues: S.clues.map(c => c.t), wrong: S.wrong, letters: S.spent, solved: ok, gaveUp: S.after === 'next', forms: S.forms, rules: RULES_VERSION, swaps: S.swaps, late: S.late, timer: S.timer, seconds: Math.round((Date.now() - S.t0) / 1000), lastLegs: S.had0 < LEGS };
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
  sfx('key');
  if (U.swap) {
    const w = U.swap;
    if (l === ' ') return;
    if (w.length < SWAP) { if (S.keys[l] - count(l) - w.filter(x => x === l).length > 0) w.push(l); return draw(); }
    if (!swapKeys(S.keys, w, l)) return;
    doSwap(w, l); U.swap = null; sfx('mend'); return commit();
  }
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
  if (U.swap) { U.swap.pop(); return draw(); }
  if (S.phase === 'clue' || S.phase === 'guess') { U.draft = U.draft.slice(0, -1); U.err = ''; return draw(); }
  if (S.stack.length) { S.keys[S.stack.pop()] -= S.phase === 'wear' ? -1 : 1; S.owed++; commit(); }
}
const complain = m => { U.err = m; draw(); };
function go() {
  if (U.fault) { U.fault = ''; return PARTNER.act(); }
  if (S.phase === 'start') return PARTNER.start();
  if (S.phase === 'over') return newGame();
  if (!mine() || U.swap) return;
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
  if (U.swap) { U.swap = null; return draw(); }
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
  $('word').textContent = p === 'start' ? '' : p === 'over' ? 'Game over' : S.n + ' solved';
  $('best').textContent = PARTNER.status?.() || clock() || (S.best && !playing ? 'Best ' + S.best : '');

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
    add('small', '', 'Your clues. Pick a secret word:');
    for (const o of S.offer) {
      const b = card(cap(o.w), o.d === TOP ? 'Wins the game' : cap(o.d) + ', +' + earn(o.d), () => choose(o));
      P.append(b);
      if (o.d === TOP) { b.classList.add('gold'); add('small', '', cap(RARE[o.w]) + '.'); }
    }
    say = tally + legs; idle = true;
  }
  if (p === 'pick' && !my) {
    add('h1', '', who + ' is choosing');
    if (!PARTNER.ai) add('p', '', 'Chat about how hard a word you fancy. Just no hints about the words themselves.');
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
      if (['miss', 'form', 'again', 'swap', 'time'].includes(e.k)) add('div', 'miss', e.t);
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
    if (U.swap) {
      const left = SWAP - U.swap.length;
      say = left ? 'Swapping: tap ' + N(left, 'more use').replace('more use', left < SWAP ? 'more use' : 'use') + ' to give up.' + (U.swap.length ? ' So far: ' + U.swap.join(', ') + '.' : '') : 'Giving up ' + U.swap.join(', ') + '. Now tap the key to mend.';
      altT = 'Cancel swap'; altOn = true; goT = 'Send clue'; goOn = false;
    }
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
    if (S.won) add('p', 'net', 'Score: ' + N(total(), 'use') + ' to spare'); if (S.won) add('p', '', total() >= S.bestLeft ? 'Your best win yet.' : 'Your best win had ' + S.bestLeft + '.');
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
  if (p === 'over' && PARTNER.inRoom?.()) P.append(card('Leave this room', 'New lobby', PARTNER.leave));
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
  $('swap').hidden = !(p === 'clue' && my && !U.swap && total() - letters(U.draft).length > SWAP);
  $('timer').textContent = 'Timer: ' + timerText(); $('sound').textContent = 'Sound: ' + (store.get('sound', false) ? 'on' : 'off');
  effects();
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
      const plain = guessing && !then, giving = U.swap && my ? U.swap.filter(x => x === l).length : 0;
      const n = (then || S.keys)[l] - (p === 'clue' && my ? count(l) : 0) - giving;
      const b = el('button', 'k'); b.type = 'button'; b.dataset.k = l;
      b.setAttribute('aria-label', plain ? l : l + ', ' + N(n, 'use') + ' left');
      const fixed = (p === 'wear' || p === 'repair') && S.stack.includes(l);
      const can = my && S.owed > 0 && (p === 'wear' ? n > 0 : p === 'repair' && n < max(l));
      const swapping = !!U.swap && my, swapOk = swapping && (U.swap.length < SWAP ? n > 0 : !!swapKeys(S.keys, U.swap, l));
      if (giving) b.classList.add('given');
      if (fixed) b.classList.add('fixed'); else if (can || swapOk) b.classList.add('can');
      if ((p === 'clue' || p === 'guess') && my && U.draft.includes(l)) b.classList.add('on');
      else if (!plain) { if (!n) b.classList.add('dead'); else if (n === 1) b.classList.add('low'); }
      b.disabled = swapping ? !swapOk : !(guessing || can || (my && fixed) || (p === 'clue' && my && n > 0));
      const dots = el('i'); for (let i = 0; i < max(l); i++) dots.append(el('u', i < n ? 'f' : ''));
      b.append(el('b', '', l), dots); b.onclick = () => tapKey(l); R.append(b);
    }
    if (r[0] === 'Z' && my && (p === 'guess' || p === 'clue')) {
      const b = el('button', 'k del'); b.type = 'button'; b.dataset.k = 'del'; b.setAttribute('aria-label', 'Delete letter');
      b.append(el('b', '', '⌫')); b.disabled = U.swap ? !U.swap.length : !U.draft; b.onclick = back; R.append(b);
    }
    K.append(R);
  }
  if (p === 'clue' && my) {
    const R = el('div', 'row'), b = el('button', '', 'space'); b.id = 'space'; b.type = 'button';
    b.disabled = !!U.swap || !U.draft || U.draft.endsWith(' '); b.onclick = () => tapKey(' '); R.append(b); K.append(R);
  }
}

// ---------- timer ----------
const timerText = () => !S.timer ? 'off' : S.timer % 60 ? S.timer + ' seconds' : N(S.timer / 60, 'minute');
function nextTimer() { S.timer = TIMERS[(TIMERS.indexOf(S.timer) + 1) % TIMERS.length]; U.due = 0; U.mark = '';
  S.rev++; store.set('game', S); PARTNER.push?.(); draw();      // not commit(): that would restart Claude's move
}
function clock() {                                // time left on this clue or guess, as text
  if (!S.timer || !typingNow() || (PARTNER.ai && !mine())) { U.due = 0; U.mark = ''; return ''; }
  const mark = S.gid + S.phase + S.turn + S.timer + S.log.filter(e => e.k !== 'swap').length;
  if (U.mark !== mark) { U.mark = mark; U.due = Date.now() + S.timer * 1000; }
  const s = Math.max(0, Math.ceil((U.due - Date.now()) / 1000));
  $('best').classList.toggle('hurry', s <= 15);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
let ticked = Date.now();
setInterval(() => {
  const now = Date.now(), gap = now - ticked; ticked = now;
  if (!S.timer || !typingNow()) return;
  if (document.querySelector('dialog[open]') && mine() && U.due) U.due = Math.min(U.due + gap, now + S.timer * 1000);   // reading the rules stops my clock
  const t = clock(); if (!t || PARTNER.status?.()) return;
  $('best').textContent = t;
  if (t === '0:00' && mine() && !U.fault) timeUp();
}, 500);

// ---------- sound and movement ----------
let audio = null, shown = { log: 0, phase: '', gid: '' };
function sfx(kind) {                              // small made-up sounds, no files needed
  if (!store.get('sound', false)) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume();
    const t = audio.currentTime, note = (f, at, len, vol, type = 'sine') => {
      const o = audio.createOscillator(), g = audio.createGain(); o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(.0001, t + at + len);
      o.connect(g).connect(audio.destination); o.start(t + at); o.stop(t + at + len);
    };
    if (kind === 'key') { note(1500 + Math.random() * 300, 0, .025, .05, 'square'); note(180, .005, .05, .12, 'triangle'); }
    if (kind === 'bell') { note(2093, 0, .9, .12); note(4186, 0, .5, .04); }
    if (kind === 'miss') { note(150, 0, .22, .2, 'triangle'); note(110, .1, .3, .2, 'triangle'); }
    if (kind === 'mend') { note(660, 0, .12, .09); note(990, .08, .2, .09); }
    if (kind === 'solved') [523, 659, 784].forEach((f, i) => note(f, i * .1, .35, .1));
    if (kind === 'won') [523, 659, 784, 1047, 1319].forEach((f, i) => note(f, i * .12, .6, .1));
  } catch {}
}
function effects() {                              // react once to whatever is new since the last drawing
  const typed = typingNow() && mine() ? U.draft.length : 0;
  $('sheet').style.transform = typed ? 'translateX(' + -Math.min(typed, 16) + 'px)' : '';
  $('roller').style.translate = typed ? -Math.min(typed, 16) + 'px 0' : '';
  const same = shown.gid === S.gid, last = S.log.at(-1), grew = same && S.log.length > shown.log && playingPhase();
  if (grew) {
    const all = $('paper').querySelectorAll('.clue,.miss,.hand'); all[all.length - 1]?.classList.add('stamp');
    if (last.k === 'clue') { [...$('paper').querySelectorAll('.clue')].at(-1)?.classList.add('stamp'); sfx('bell'); }
    if (last.k === 'miss') sfx('miss');
  }
  if (shown.phase !== S.phase && shown.phase) {
    if (S.phase === 'repair') sfx('solved');
    if (S.phase === 'over' && S.won) { sfx('won'); confetti(); }
  }
  shown = { log: S.log.length, phase: S.phase, gid: S.gid };
}
const playingPhase = () => ['clue', 'guess', 'wear'].includes(S.phase);
function confetti() {                             // letters fall when you win
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = el('div'); box.id = 'confetti'; box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 34; i++) {
    const b = el('b', '', LET[Math.random() * 26 | 0]);
    b.style.cssText = `left:${Math.random() * 100}%;animation-delay:${Math.random() * 1.6}s;animation-duration:${2.4 + Math.random() * 2}s;--spin:${Math.random() * 720 - 360}deg`;
    box.append(b);
  }
  document.body.append(box); setTimeout(() => box.remove(), 6500);
}

// ---------- dialogs and keyboard ----------
function openRules() {
  $('quit').textContent = 'End this game'; $('leave').textContent = 'Leave this room'; $('leave').hidden = !PARTNER.inRoom?.();
  $('rules').showModal(); $('rules').scrollTop = 0;
}
const where = () => S.phase === 'start' ? 'Before a game' : (S.phase === 'over' ? 'Game over' : S.n + ' solved') + (S.word ? ', ' + (iGive() || S.phase === 'repair' || S.phase === 'over' ? S.word + ' (' + S.level + ')' : S.level + ' word from ' + (PARTNER.ai ? 'Claude' : 'partner')) : '');
$('go').onclick = go; $('alt').onclick = alt; $('help').onclick = openRules; $('shut2').onclick = $('shut').onclick = () => $('rules').close();
$('swap').onclick = () => { U.swap = []; U.err = ''; draw(); };
$('timer').onclick = nextTimer;
$('sound').onclick = () => { store.set('sound', !store.get('sound', false)); sfx('bell'); draw(); };
$('copy').onclick = e => copyLog(e.currentTarget); $('legal').textContent = PARTNER.legal;
$('quit').onclick = e => { if (e.currentTarget.textContent === 'Really end it?') { $('rules').close(); over(); } else e.currentTarget.textContent = 'Really end it?'; };
$('leave').onclick = e => { if (e.currentTarget.textContent === 'Really leave?') { $('rules').close(); PARTNER.leave(); } else e.currentTarget.textContent = 'Really leave?'; };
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
