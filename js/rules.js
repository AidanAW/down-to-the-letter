// Rules and spelling checks. Shared by both versions of the game.
const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const COMMON = 'EAOITNSRL';                       // letters that start with more uses
const USES = { common: 3, other: 2 };             // 61 uses in total
const LEVELS = ['easy', 'medium', 'hard'], TOP = 'outrageous';
const EARN = { easy: 1, medium: 4, hard: 9 };     // repairs for solving a word
const WORD_BONUS = 2;                             // extra repairs per real word in the clues
const MISS = 3;                                   // uses worn out by a wrong guess, or by giving up
const GATE = 10;                                  // words solved before outrageous words appear
const LEGS = 20;                                  // below this many uses, solving earns double
const SWAP = 3;                                   // uses given up to mend one key of your choice, while cluing
const TIMERS = [0, 60, 90, 120, 180];             // seconds allowed per clue or guess; 0 is off
const RULES_VERSION = 5;                          // recorded in the play log; raise it when rules change

const FREQ = { E: 12.7, T: 9.1, A: 8.2, O: 7.5, I: 7, N: 6.7, S: 6.3, H: 6.1, R: 6, D: 4.3, L: 4, C: 2.8, U: 2.8, M: 2.4, W: 2.4, F: 2.2, G: 2, Y: 2, P: 1.9, B: 1.5, V: 1, K: .8, J: .15, X: .15, Q: .1, Z: .07 };
const max = l => COMMON.includes(l) ? USES.common : USES.other;
const cap = s => s[0].toUpperCase() + s.slice(1);
const N = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const words = c => c.split(' ').filter(Boolean);
const tidy = c => words(c).join(' ');
const letters = c => c.replace(/ /g, '');

// ---------- dictionary ----------
let dict = null;
const dictReady = fetch('dictionary.json').then(r => r.json()).then(t => { dict = new Set(t.split(' ')); }).catch(() => {});
const real = w => w.length > 1 && !!dict && dict.has(w.toLowerCase());
const pays = w => w.length > 2 && real(w);        // words that earn the bonus

// ---------- spelling tricks ----------
const SOUNDS = [['ght', 't'], ['ph', 'f'], ['ck', 'k'], ['wh', 'w'], ['kn', 'n'], ['wr', 'r'], ['sch', 'sk'], ['ce', 'se'], ['ci', 'si'], ['cy', 'sy'], ['c', 'k'], ['q', 'k'], ['x', 'ks'], ['z', 's'], ['v', 'f'], ['j', 'g'], ['y', 'i']];
function sound(w, vowels) {
  for (const [a, b] of SOUNDS) w = w.split(a).join(b);
  w = w.replace(/(.)\1+/g, '$1');
  return vowels ? w : w.slice(0, 1) + w.slice(1).replace(/[aeiouhw]/g, '');
}
function dist(a, b) {                             // edit distance
  let p = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const q = [i];
    for (let j = 1; j <= b.length; j++) q.push(Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])));
    p = q;
  }
  return p[b.length];
}
const within = (a, b) => { let i = 0; for (const c of b) if (c === a[i]) i++; return i === a.length; };
const sorted = w => [...w].sort().join('');

function sneaky(c, s) {                           // why one word of a clue is not allowed, or ''
  c = c.toLowerCase(); s = s.toLowerCase();
  const r = real(c);
  if (c.includes(s) || (r ? c.length > 2 && s.includes(c) : within(c, s))) return 'That spells out part of the secret word.';
  if (sorted(c) === sorted(s)) return "That's the secret word scrambled.";
  if (r) return sound(c, 1) === sound(s, 1) ? 'That sounds just like the secret word.' : '';
  if (s.length > 3 && dist(c, s) <= Math.max(1, s.length >> 2)) return "That's too close to the secret word's spelling.";
  return sound(s).length > 1 && sound(c) === sound(s) ? 'That sounds just like the secret word.' : '';
}
function dodgy(clue, s) {                         // the same for a whole clue
  const ws = words(clue);
  for (const w of ws) { if (w === 'A' || w === 'I') continue; const b = sneaky(w, s); if (b) return b; }
  return ws.length > 1 ? sneaky(letters(clue), s) : '';
}

// ---------- guesses ----------
const plural = (a, b) => a === b + 's' || a === b + 'es' || (b.endsWith('y') && a === b.slice(0, -1) + 'ies');
const SAME = { pajamas: 'pyjamas', yogurt: 'yoghurt', eggplant: 'aubergine', lasagna: 'lasagne', licorice: 'liquorice', chili: 'chilli', mustache: 'moustache', armor: 'armour', theater: 'theatre', donut: 'doughnut', harbor: 'harbour', judgment: 'judgement', skepticism: 'scepticism', whiskey: 'whisky', neighbor: 'neighbour', beet: 'beetroot', favor: 'favour', humor: 'humour', honor: 'honour', rumor: 'rumour', omelet: 'omelette', flavor: 'flavour', maths: 'mathematics' };
const match = (g, s) => { g = g.toLowerCase(); g = SAME[g] || g; return g === s || plural(g, s) || plural(s, g) || (s.length > 4 && !real(g) && dist(g, s) <= (s in RARE && s.length > 7 ? 2 : 1)); };
const related = (g, s) => (FAMILY[s] || '').split(' ').includes(g.toLowerCase());

// ---------- swapping letters ----------
function swapKeys(keys, out, into) {              // the keys after a swap, or null if it isn't allowed
  if (out.length !== SWAP || !LET.includes(into) || !into) return null;
  const k = { ...keys };
  for (const l of out) { if (!(k[l] > 0)) return null; k[l]--; }
  if (out.includes(into) || k[into] >= max(into)) return null;
  k[into]++; return k;
}

// ---------- which letters matter ----------
const leastUseful = keys => [...LET].filter(l => keys[l]).sort((a, b) => keys[b] / FREQ[b] - keys[a] / FREQ[a])[0];
const mostNeeded = keys => [...LET].filter(l => keys[l] < max(l)).sort((a, b) => FREQ[b] / (keys[b] + .4) - FREQ[a] / (keys[a] + .4))[0];
