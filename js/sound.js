// Typewriter sounds, made on the spot from noise and tones, so there are no audio files.
// playSound(context, output, kind, when, extra) also works with an OfflineAudioContext, for listening tests.
let hiss = null;
function playSound(ac, out, kind, t, extra) {
  if (!hiss || hiss.sampleRate !== ac.sampleRate) {
    hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const vary = (x, by = .1) => x * (1 + (Math.random() * 2 - 1) * by);
  const env = (at, vol, len, rise = .0008) => {
    const g = ac.createGain(); g.gain.setValueAtTime(.0001, at); g.gain.linearRampToValueAtTime(vol, at + rise);
    g.gain.exponentialRampToValueAtTime(.0001, at + rise + len); g.connect(out); return g;
  };
  const noise = (at, type, freq, q, vol, len) => {  // a scrape or click
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = hiss; f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(env(at, vol, len)); s.start(at, Math.random() * .7, len + .05);
  };
  const tone = (at, freq, vol, len, drop = 1) => {  // a ring or thud
    const o = ac.createOscillator(); o.frequency.setValueAtTime(freq, at); if (drop !== 1) o.frequency.exponentialRampToValueAtTime(freq * drop, at + len);
    o.connect(env(at, vol, len)); o.start(at); o.stop(at + len + .02);
  };
  const clack = (at, v = 1) => {                    // key goes down, typebar hits the paper, typebar falls back
    const v1 = v * vary(1, .18), hit = at + vary(.014, .3);
    noise(at, 'bandpass', vary(1500), 1.2, .22 * v1, .008);
    noise(hit, 'bandpass', vary(2900, .12), .8, 1.1 * v1, .022);
    noise(hit, 'highpass', 5200, .7, .3 * v1, .008);
    tone(hit, vary(215, .08), .5 * v1, .05, .55);
    tone(hit, vary(1240, .06), .07 * v1, .035);
    noise(hit + vary(.055, .2), 'bandpass', vary(1150), 1.6, .14 * v1, .016);
  };
  const thunk = (at, v = 1) => { tone(at, 125, .75 * v, .13, .5); noise(at, 'lowpass', 900, .7, .8 * v, .05); noise(at, 'bandpass', 2300, 1, .35 * v, .018); };
  const tooth = (at, v) => noise(at, 'bandpass', vary(2500, .15), 2.2, v, .009);
  const bell = (at, v = 1) => {                     // the little margin bell
    noise(at, 'highpass', 4000, .7, .12 * v, .006);
    for (const [r, a, l] of [[1, .3, 1.5], [1.004, .16, 1.3], [2.71, .1, .6], [5.15, .045, .22]]) tone(at, 2140 * r, a * v * .8, l);
  };
  const carriage = at => {                          // ratchet whirrs past, carriage hits the stop
    let p = at; for (let i = 0; i < 26; i++) { tooth(p, .2 + .18 * Math.sin(i / 25 * Math.PI)); p += .021 - .009 * Math.sin(i / 25 * Math.PI); }
    noise(at, 'bandpass', 1300, .6, .1, .4); thunk(p + .012); noise(p + .075, 'bandpass', 1500, 1.4, .16, .02);
  };
  const feed = at => { for (let i = 0; i < 3; i++) { noise(at + i * .055, 'bandpass', vary(1700), 1.5, .5, .014); tone(at + i * .055, 330, .12, .02, .6); } };  // paper rolls up a line

  if (kind === 'key') clack(t);
  if (kind === 'space') { tone(t, vary(135), .4, .06, .6); noise(t, 'lowpass', 1100, .7, .5, .025); noise(t + .05, 'bandpass', 1300, 1.5, .12, .012); }
  if (kind === 'send') feed(t);
  if (kind === 'typed') { let p = t; for (let i = 0; i < Math.min(extra || 4, 12); i++) { clack(p, .7); p += vary(.105, .3); } feed(p + .06); }
  if (kind === 'miss') { clack(t); clack(t + .035); clack(t + .06, .8); thunk(t + .1, .8); }        // typebars jam
  if (kind === 'mend') { noise(t, 'bandpass', 2000, 2, .5, .012); tone(t + .045, 1650, .1, .12); }
  if (kind === 'giveup') carriage(t);
  if (kind === 'solved') { bell(t); carriage(t + .3); }
  if (kind === 'won') { bell(t); bell(t + .2); bell(t + .4); carriage(t + .75); bell(t + 1.35); }
  if (kind === 'sample') { [0, .13, .24, .39].forEach(d => clack(t + d)); bell(t + .55); }
}
