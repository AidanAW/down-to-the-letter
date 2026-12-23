// The other chair, when it is a person on another phone. Firebase Realtime Database.
//
// letter/rooms/CODE/players/0 and /1   { uid, name, online }
// letter/rooms/CODE/game               { rev, json }   the shared state S, as one string
// letter/words, letter/notes           play log and playtest notes (no names)
firebase.initializeApp(window.FIREBASE_CONFIG);
const db = firebase.database();
const ROOT = 'letter/';
let uid = null, room = '', players = {}, online = true, joining = false, notice = '', listeners = [], offered = null;

const mySeat = () => players[1]?.uid === uid ? 1 : 0;
const seated = () => !!uid && (players[0]?.uid === uid || players[1]?.uid === uid);
const other = () => players[1 - mySeat()];
const link = () => location.origin + location.pathname + '#' + room;
const cleanName = v => v.trim().slice(0, 14);
const newCode = () => Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[Math.random() * 20 | 0]).join('');
const typedName = () => cleanName($('nm')?.value ?? store.get('name', ''));

function on(path, fn) {
  const ref = db.ref(path), cb = s => fn(s.val());
  ref.on('value', cb, e => { notice = 'Lost touch with the room: ' + e.message; draw(); });
  listeners.push(() => ref.off('value', cb));
}
function leave() {
  if (room && seated()) db.ref(ROOT + 'rooms/' + room + '/players/' + mySeat() + '/online').set(false);
  listeners.forEach(f => f()); listeners = [];
  room = ''; players = {}; offered = null; S = fresh(); U = freshU();
  store.set('room', ''); history.replaceState(null, '', location.pathname); draw();
}
function watch(code) {
  listeners.forEach(f => f()); listeners = [];
  room = code; store.set('room', code); history.replaceState(null, '', '#' + code);
  on(ROOT + 'rooms/' + code + '/players', v => {
    players = v || {};
    if (!v || !seated()) { notice = v ? 'Someone else has taken your seat.' : 'That room has closed.'; return leave(); }
    if (S.phase === 'start') delete $('paper').dataset.start;
    draw();
  });
  on(ROOT + 'rooms/' + code + '/game', v => { if (v) take(v); });
  on('.info/connected', v => {
    online = !!v;
    if (v && seated()) {
      const me = db.ref(ROOT + 'rooms/' + code + '/players/' + mySeat() + '/online');
      me.onDisconnect().set(false); me.set(true);
    }
    draw();
  });
}
function take(v, force) {                         // the other phone moved
  if (!force && v.rev <= S.rev) return;
  const was = S.phase + S.turn + S.gid + S.n;
  S = { ...fresh(), ...JSON.parse(v.json) };
  if (was !== S.phase + S.turn + S.gid + S.n) U = freshU();
  draw();
}

// ---------- getting into a room ----------
async function busyWith(job) {
  if (joining) return; joining = true; notice = ''; offered = null; store.set('name', typedName());
  try { await job(); } catch (e) { notice = 'That didn\'t work: ' + (e?.message || e); }
  joining = false; if (S.phase === 'start') delete $('paper').dataset.start; draw();
}
const host = () => busyWith(async () => {
  const name = typedName(); if (!name) { notice = 'Add your name first.'; return; }
  let code; do code = newCode(); while ((await db.ref(ROOT + 'rooms/' + code + '/players').get()).exists());
  await db.ref(ROOT + 'rooms/' + code).set({ made: Date.now(), players: { 0: { uid, name, online: true } } });
  players = { 0: { uid, name, online: true } }; watch(code);
});
const join = (code, seat) => busyWith(async () => {
  const name = typedName(); code = code.toUpperCase().replace(/[^A-Z]/g, '');
  if (!name) { notice = 'Add your name first.'; return; }
  if (code.length !== 4) { notice = 'Room codes have 4 letters.'; return; }
  const ref = db.ref(ROOT + 'rooms/' + code + '/players'), now = (await ref.get()).val();
  if (!now) { notice = 'No room called ' + code + '.'; return; }
  const mine = [0, 1].find(i => now[i]?.uid === uid);
  if (mine == null && seat == null && now[1]) {    // full, but someone may be coming back on a new phone
    offered = { code, seats: [0, 1].filter(i => now[i] && !now[i].online).map(i => ({ i, name: now[i].name })) };
    notice = offered.seats.length ? 'That room has two players. Are you one of them?' : 'That room already has two players.';
    return;
  }
  const at = mine ?? seat ?? 1;
  const done = await ref.child(at).transaction(cur => cur && cur.uid !== uid && (seat == null || cur.online) ? undefined : { uid, name, online: true });
  if (!done.committed) { notice = 'Someone just took that seat.'; return; }
  players = (await ref.get()).val(); watch(code);
});

const PARTNER = {
  ai: false, prefix: 'dttl.',
  legal: 'Words, clues and notes are saved without names to help improve the game. They are not private, so leave personal details out.',
  seat: mySeat, name: () => other()?.name || 'Your partner', logName: s => s ? 'player 2' : 'player 1',
  inRoom: () => !!room, leave,
  away: () => !!room && !!other() && !other().online,
  status: () => room && !online ? 'Reconnecting…' : '',
  start() { if (!room) return host(); if (other()) newGame(); },
  keepStart: () => !room && !!$('nm') && document.activeElement?.tagName === 'INPUT',
  drawStart(P, add) {
    if (!uid) { add('h1', '', 'Down to the Letter'); add('p', '', notice || 'Warming up the typewriter…'); return { go: 'Start', on: false }; }
    if (room) {
      add('small', '', 'Your room'); add('div', 'code', room);
      if (other()) add('p', '', other().name + (other().online ? ' is here.' : ' has joined, but is offline.'));
      else {
        add('p', '', 'Send your partner the link, or tell them the code.');
        const b = add('button', 'big', 'Share the link'); b.type = 'button';
        b.onclick = async () => {
          try { if (navigator.share) await navigator.share({ title: 'Down to the Letter', text: 'Play Down to the Letter with me. Room ' + room, url: link() }); else { await navigator.clipboard.writeText(link()); b.textContent = 'Link copied'; } }
          catch (e) { if (e.name !== 'AbortError') b.textContent = link(); }
        };
      }
      P.append(card('Timer', timerText(), nextTimer));
      const l = add('button', 'pick', 'Leave this room'); l.type = 'button'; l.onclick = leave;
      return { go: other() ? 'Start the game' : 'Waiting for a partner', on: !!other(), say: other() ? 'Either of you can start.' : '' };
    }
    const invited = (location.hash.slice(1).match(/^[A-Za-z]{4}$/) || [''])[0].toUpperCase();
    add('h1', '', 'Down to the Letter');
    add('p', '', invited ? 'You\'re invited to room ' + invited + '.' : 'A word game for two phones and one typewriter that is wearing out.');
    const field = (label, id, value) => { const f = add('label', 'field', label), i = el('input'); i.id = id; i.value = value; i.autocomplete = 'off'; f.append(i); return i; };
    const nm = field('Your name', 'nm', store.get('name', '')); nm.maxLength = 14;
    if (notice) add('p', 'miss', notice).setAttribute('role', 'alert');
    for (const s of offered?.seats || []) P.append(card('I\'m ' + s.name, 'Rejoin', () => join(offered.code, s.i)));
    const row = add('div', 'duo'), f = el('label', 'field', 'Room code'), c = el('input');
    c.id = 'cd'; c.maxLength = 4; c.value = offered?.code || invited; c.autocomplete = 'off'; c.autocapitalize = 'characters'; c.style.textTransform = 'uppercase'; f.append(c);
    const j = el('button', 'big', 'Join'); j.type = 'button'; j.onclick = () => join(c.value); row.append(f, j);
    c.onkeydown = e => { if (e.key === 'Enter') join(c.value); };
    return { go: 'New room', on: !joining, say: joining ? 'One moment…' : invited ? '' : 'Join a room, or start a new one.' };
  },
  push() {
    if (!room) return;
    const mineNow = { rev: S.rev, json: JSON.stringify(S) };
    db.ref(ROOT + 'rooms/' + room + '/game').transaction(cur => cur && cur.rev >= mineNow.rev ? undefined : mineNow,
      (e, committed, snap) => { if (e) { U.err = 'Not saved: ' + e.message; draw(); } else if (!committed && snap?.val()) take(snap.val(), true); }, false);
  },
  async save(kind, id, data) { if (!uid) return false; await db.ref(ROOT + kind + '/' + id).set(data); return true; },
  boot() {
    draw();
    firebase.auth().onAuthStateChanged(async u => {
      if (!u) return firebase.auth().signInAnonymously().catch(e => { notice = 'Could not sign in: ' + e.message; draw(); });
      uid = u.uid;
      const invited = (location.hash.slice(1).match(/^[A-Za-z]{4}$/) || [''])[0].toUpperCase(), last = store.get('room', '');
      const back = invited || last;
      if (back) try {                             // come straight back after a reload or a locked phone
        const v = (await db.ref(ROOT + 'rooms/' + back + '/players').get()).val();
        if (v && [0, 1].some(i => v[i]?.uid === uid)) { players = v; watch(back); sync(); return; }
      } catch {}
      if (!invited) store.set('room', '');
      draw(); sync();
    });
  },
};
