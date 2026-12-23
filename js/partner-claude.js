// The other chair, when it is Claude. Used by the version that runs as a Claude artifact.
let asking=0,sampler=null,waiting=null;
const PATIENCE=30000;                             // after this long, offer a retry (a late answer still counts)
const reach=async()=>{try{return await(window.claude?.use?.('sample')??null)}catch{return null}};
reach().then(c=>{sampler??=c});
async function ask(id,prompt){                    // one question to Claude, dropped if we have since asked again
 const c=new AbortController();waiting?.abort();waiting=c;
 const a=await sampler.json(prompt,{cache:false,signal:c.signal});
 if(id===asking)U.fault='';
 return a}
const PARTNER={
 ai:true,prefix:'lowkey.',
 legal:'Your play log and notes are saved with this page, so Claude can read them when you ask in chat.',
 seat:()=>0,name:()=>'Claude',logName:s=>s?'claude':'you',
 start:()=>newGame(),
 drawStart(P,add){add('h1','','Down to the Letter');add('p','','A word game for two on a typewriter that is wearing out.');add('p','','Give clues, spend letters, and solve as many words as you can before they run dry.');add('p','hand',"Claude's in the other chair.");P.append(card('Timer for your turns',timerText(),nextTimer));return{go:'Start'}},
 stop(){asking++;waiting?.abort()},
 async save(kind,id,data){this.db??=await(window.claude?.use?.('db')??null);if(!this.db)return false;await this.db.doc(kind+'/'+id).set(data);return true},
 async recall(){                                  // browser storage can be cleared, so rebuild from the saved log
  try{this.db??=await(window.claude?.use?.('db')??null);const snap=await this.db.collection('words').limit(1000).get(),n={};
   const got=snap.docs.map(d=>d.data());for(const h of got)if(h.solved)n[h.game]=(n[h.game]||0)+1;
   store.set('used',[...new Set([...store.get('used',[]),...got.map(h=>h.word)])]);
   const best=Math.max(0,S.best||0,...Object.values(n));if(best>(S.best||0)){S.best=best;store.set('best',best);if(S.phase==='start'||S.phase==='over')draw()}
  }catch{}
 },
 async act(){                                     // Claude's move
  const id=++asking,giving=S.turn===1;
  U.busy=giving?(S.word?'Claude is tapping away…':'Claude is choosing a word…'):'Claude is thinking…';U.fault='';draw();
  const fail=m=>{if(id===asking){U.busy='';U.fault=m;draw()}};
  setTimeout(()=>{if(id===asking&&U.busy&&!mine())fail('Claude is taking a while. Keep waiting, or try again.')},PATIENCE);
  sampler??=await reach();
  if(id!==asking)return;
  if(!sampler)return fail("Claude can't be reached from here. Open the page in Claude, signed in, to play together.");
  try{giving?await claudeClue(id):await claudeGuess(id)}
  catch(e){const c=e?.code;fail(e?.say||(c==='not_granted'?'Claude needs your permission to play. Reload the page to be asked again.':c==='rate_limited'?'Claude is taking a breather (usage limit). Try again in a little while.':c==='sampling_disabled'||c==='not_declared'?"Claude isn't available for this account.":'Claude lost the thread. Try again.'))}
 },
 boot(){
  window.claude?.hot?.snapshot?.(()=>S);
  const boot=d=>{const g=d?.phase?d:store.get('game',null);if(g?.keys&&g.v===5)S={...fresh(),...g};S.best=Math.max(S.best||0,store.get('best',0));this.recall();if(!mine())U.fault='Picked up where you left off.';draw()};
  let up=false;const once=d=>{if(!up){up=true;boot(d)}};
  if(window.claude?.hot?.ready){window.claude.hot.ready(once);setTimeout(once,2500)}else once(window.claude?.hot?.data);
 },
};

const BRIEF='Down to the Letter is a warm two-player cooperative word game. One player gives short clues to a secret common English noun (it may be abstract) by typing on a worn typewriter. Every letter typed uses up that key, and the pair shares the keys for the whole game, so clues may be squashed (vowels dropped, endings cut, texting style) as well as real words. Spaces are free, so a clue may be a few words. Clues hint at MEANING, never at the spelling or sound of the secret word.';
const keysText=()=>'Uses left per key: '+[...LET].map(l=>l+S.keys[l]).join(' ')+'. Total '+total()+'.';
const worn=i=>{const h=S.clues[i]?.had,d=h?[...LET].filter(l=>!h[l]):[];return d.length?' (keys already worn out then: '+d.join(' ')+')':''};
const story=()=>S.log.filter(e=>e.k!=='note'||S.turn===0).map(e=>e.k==='note'?'Your note to your partner: '+e.t:e.k==='ideas'?'Other ideas you considered then: '+e.t:e.k==='clue'?'Clue: '+e.t+worn(e.i):e.k==='miss'?'Wrong guess: '+e.t.slice(4):e.k==='form'?'Guess '+e.g+': the right idea but the wrong form of the word':e.k==='again'?'Clue-giver asked for another guess':e.k==='swap'?'Clue-giver swapped letters: '+e.t:e.k==='time'?'The clock ran out and three uses were lost':'Guesser asked for another clue').join('\n');
async function claudeGuess(id){
 const last=total()===0||S.force;
 const a=await ask(id,BRIEF+`

You are the GUESSER. The secret word's difficulty is "${S.level}" (easy = concrete and everyday, medium = concrete but more specific, hard = usually abstract, outrageous = a very obscure or whimsical noun).
What has happened so far, in order:
${story()}

${keysText()}
${last?(S.force?'Your partner wants another guess before giving any more clues. That usually means the clues already given are enough and you have been reading them the wrong way, so go back to one of your other ideas or find a fresh reading. Do not offer a near-synonym of a wrong guess.':'No letters are left, so no more clues are possible.')+' You MUST guess now.':'A wrong guess destroys 3 letter uses. Another clue typically costs 3 to 6. So guess when you are at least about half sure; otherwise ask for another clue.'}
Work out what each clue could be short for, then what noun fits ALL the clues together. When keys are worn out, your partner may swap in similar-sounding or similar-looking letters (C for G, F for TH, W for R), drop letters or misspell, so even a clue that looks like a real word may stand for a different one: FRO THU CLASS could be THROW THROUGH GLASS. Read a clue of several words as one phrase, and consider the action, event or idea it describes as well as objects.${S.wrong.length>1?' Your wrong guesses so far may share a mistaken assumption. Name it to yourself and drop it.':''} Never repeat a wrong guess. Guess one singular noun, not a word already given as a clue.
Reply with only JSON: {"ideas":["three candidate nouns from clearly DIFFERENT readings of the clues"],"action":"guess" or "another","guess":"word or empty string","note":"a short handwritten aside to your partner, at most 8 words, dry and friendly"}. If you ask for another clue, the note may say what is confusing you.`);
 if(id!==asking)return;
 const ideas=(Array.isArray(a?.ideas)?a.ideas:[]).map(x=>String(x).replace(/[^a-z ]/gi,'').slice(0,24)).filter(Boolean).slice(0,4);if(ideas.length)S.log.push({k:'ideas',t:ideas.join(', ')});
 const g=String(a?.guess??'').replace(/[^a-z]/gi,'').slice(0,20),note=String(a?.note??'').slice(0,80);
 if(a?.action==='guess'&&g||last&&g){
  if(match(g,S.word)){S.note=note;return guess(g)}
  if(note&&!related(g,S.word))S.log.push({k:'note',t:note});
  return guess(g)}
 if(!total())return over();
 askClue();S.log.push({k:'note',t:note||'another one, please?'});commit()}
async function claudeClue(id){
 const first=!S.word;let extra='';
 for(let i=0;i<3;i++){
  const a=await ask(id,BRIEF+`

You are the CLUE-GIVER.
${first?`Choose one of these secret words:\n${S.offer.filter(o=>o.d!==TOP||S.wish===TOP).map(o=>`- ${o.d}: ${o.w} (${prize(o.d)}${RARE[o.w]?'; meaning: '+RARE[o.w]:''})`).join('\n')}\nYour partner asked for: ${S.wish}. Follow that unless the letters left make it a clearly bad idea.`:`The secret word is "${S.word}" (${S.level}).\nSo far:\n${story()}\nYour next clue must add NEW information that separates the word from the wrong guesses.`}
${keysText()}
Rules for the clue: letters A to Z and spaces only, one to three words. Count each letter: you cannot use a key more times than it has uses left. It must not contain, abbreviate, rhyme with, sound like or resemble the secret word or its start.
Prefer the shortest clue a human would really understand; usually one word is best. When the word is solved, each different real dictionary word of 3+ letters in the clues earns 2 repairs, so squash a word only when keys are missing or it saves more than 2 letters.
If you are missing a letter that would make a much better clue, you may first swap: give up any ${SWAP} uses (best from letters nobody needs, such as Q, X, Z, J) to mend one key by one use, never above ${USES.common} for ${COMMON.split('').join(' ')} or ${USES.other} for the rest. Only do it when it clearly helps.${extra}
Reply with only JSON: {${first?'"choice":"the level you chose",':''}"clue":"CLUE","swap":null or {"give":["Q","X","Z"],"mend":"E"}}`);
  if(id!==asking)return;
  const c=String(a?.clue??'').toUpperCase().replace(/[^A-Z]+/g,' ').trim();
  const o=first?S.offer.find(x=>x.d===a?.choice):{w:S.word,d:S.level};
  const give=Array.isArray(a?.swap?.give)?a.swap.give.map(x=>String(x).toUpperCase()):[],mend=String(a?.swap?.mend??'').toUpperCase(),swapped=give.length?swapKeys(S.keys,give,mend):null,have=swapped||S.keys;
  const need={};for(const l of letters(c))need[l]=(need[l]||0)+1;
  const short=Object.keys(need).filter(l=>need[l]>have[l]);
  const bad=!o?'Choose one of the listed levels.':!c?'The clue was empty.':c.length>28?'Too long.':short.length?`There are not enough uses left of: ${short.join(', ')}.`:S.clues.some(x=>x.t===c)?'That clue was already given.':dodgy(c,o.w);
  if(!bad){S.word=o.w;S.level=o.d;if(swapped)doSwap(give,mend);giveClue(c);return commit()}
  extra=`\nYour previous attempt "${c}" was rejected: ${bad} Try a different clue.`}
 throw{say:'Claude keeps jamming the typewriter on this one. Try again.'}}

