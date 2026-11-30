// Poker logic tests, run against the real code inside app.html.  node tests/engine.test.js
const X=require('./load.js')();
let pass=0,fail=0;
const eq=(name,got,want)=>{const g=JSON.stringify(got),w=JSON.stringify(want);if(g===w)pass++;else{fail++;console.log(`FAIL ${name}\n   got  ${g}\n   want ${w}`)}};
const near=(name,got,want,tol)=>{if(Math.abs(got-want)<=tol)pass++;else{fail++;console.log(`FAIL ${name}: got ${got}, want ${want} ±${tol}`)}};
const A=(...l)=>l.map(([p,t,to])=>({p,t,to}));
const H=o=>Object.assign({rake:{pct:0,cap:0,nfnd:true},id:'t',ts:0,game:'NLHE',sb:1,bb:2,straddle:0,ante:0,cur:'$',n:6,heroPos:'BTN',heroStack:200,stacks:{},hero:[],actions:[],board:[],board2:[],shown:{},winners:[],winners2:[],net:'',tags:[],notes:'',ended:null},o);
const run=h=>{const S=X.sim(h);return {S,st:X.settle(h,S)}};
const names=(holes,board,om=false)=>X.namesFor(holes,board,om).map(n=>n&&n.name);

/* ---------- 1. the reported hand: KQ vs AQ on Q-9-4-7-2 ---------- */
{
  const sample=X.samples().find(h=>h.id=='ex1');
  eq('reported hand names',names([sample.hero,sample.shown.LJ],sample.board),['Pair of Queens, King kicker','Pair of Queens, Ace kicker']);
  const {S,st}=run(sample);
  eq('reported hand winner',st.W,['LJ']);
  eq('reported hand hero net = -(12+20+48+150)',st.net,-230);
  eq('reported hand pot',st.total,1+12+12+12+40+96+300);
  const html=X.sdSummary(sample,S,st);
  eq('summary says LJ wins on kicker',/LJ wins with pair of Queens, Ace kicker \(kicker decides\)/.test(html),true);
}

/* ---------- 2. hand names ---------- */
const B=s=>s.split(' ');
eq('two kickers needed',names([B('Ah Jh'),B('Ad Ts')],B('Ac Kh 4c 7s 2h')),['Pair of Aces, K-J kickers','Pair of Aces, K-10 kickers']);
eq('same hand, same name',names([B('Kh Qh'),B('Kd Qs')],B('Qd 9h 4c 7s 2h')),['Pair of Queens, King kicker','Pair of Queens, King kicker']);
eq('wheel',names([B('5h 4d')],B('Ac 2h 3c Kd Jd')),['Straight, 5 high (wheel)']);
eq('broadway',names([B('Ah Kd')],B('Qc Jh Tc 2d 3s')),['Straight, Ace high']);
eq('steel wheel',names([B('5h 4h')],B('Ah 2h 3h Kd Jd')),['Straight flush, 5 high']);
eq('royal',names([B('Ah Kh')],B('Qh Jh Th 2d 3s')),['Royal flush']);
eq('flush vs flush, second card decides',names([B('Ah 3h'),B('Kh 2h')],B('Qh 9h 4h 7s 2c')),['Flush, Ace high','Flush, King high']);
eq('board flush, kicker in hand',names([B('9h 2c'),B('8h 3c')],B('Ah Kh Qh 4h 2h')),['Flush, A-K-Q-9 high','Flush, A-K-Q-8 high']);
eq('full house order',names([B('9c 9d'),B('4s Kd')],B('9h 4c 4h Ks 2c')),['9s full of 4s','4s full of Kings']);
eq('two pair kicker',names([B('Ah 3c'),B('Kh 3d')],B('Qd Qs 8c 8h 2c')),['Two pair, Queens and 8s, Ace kicker','Two pair, Queens and 8s, King kicker']);
eq('three pair on 7 cards picks top two',names([B('Ah Ac')],B('Kd Ks 8c 8h 2c')),['Two pair, Aces and Kings, 8 kicker']);
eq('trips vs set naming',names([B('Ah 7s'),B('Qc 7d')],B('7h 7c 2c 9s 3d')),['Trips, 7s, Ace kicker','Trips, 7s, Queen kicker']);
eq('quads on board, kicker',names([B('Ah 2d'),B('Kh Qd')],B('8c 8h 8s 8d 3h')),['Quads, 8s, Ace kicker','Quads, 8s, King kicker']);
eq('quads on board, board kicker plays (split)',names([B('2c 3c'),B('4c 5c')],B('8c 8h 8s 8d Ah')),['Quads, 8s, Ace kicker','Quads, 8s, Ace kicker']);
eq('high card',names([B('Ah Kd'),B('Ad Qs')],B('Jc 9h 6s 4d 2h')),['A-K high','A-Q high']);
eq('Omaha uses exactly two hole cards (no flush with one heart)',names([B('Ah Kc Qd Js')],B('2h 5h 8h 9h Td'),true),['Straight, Queen high']);
eq('Omaha board quads cannot play',names([B('Ah Kc Qd Js')],B('8c 8h 8s 8d Th'),true),['8s full of 8s'.replace('8s full of 8s','Trips, 8s, Ace kicker')]);
eq('Omaha two pair from 2+3',names([B('Ah Ac Kd Ks')],B('2c 2d 7h 8s 9c'),true),['Two pair, Aces and 2s, 9 kicker']);

/* random check: 30k deals vs an independent evaluator */
{
  const R='23456789TJQKA',deck=[];for(const r of R)for(const s of 'shdc')deck.push(r+s);
  const ref5=cs=>{const r=cs.map(c=>R.indexOf(c[0])+2).sort((a,b)=>b-a),fl=cs.every(c=>c[1]==cs[0][1]),u=[...new Set(r)];let st=0;
    if(u.length==5){if(r[0]-r[4]==4)st=r[0];if(r.join()=='14,5,4,3,2')st=5}
    const c={};r.forEach(x=>c[x]=(c[x]||0)+1);const g=Object.entries(c).map(([k,v])=>[v,+k]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]),sh=g.map(x=>x[0]).join('');
    const cat=st&&fl?8:sh=='41'?7:sh=='32'?6:fl?5:st?4:sh=='311'?3:sh=='221'?2:sh=='2111'?1:0;return [cat,...(cat==8||cat==4?[st]:cat==5||cat==0?r:g.map(x=>x[1]))]};
  const cmp=(a,b)=>{for(let i=0;i<6;i++){const d=(a[i]||0)-(b[i]||0);if(d)return d}return 0};
  const C=(a,k)=>{const o=[];const f=(i,c)=>{if(c.length==k){o.push(c.slice());return}for(let j=i;j<a.length;j++){c.push(a[j]);f(j+1,c);c.pop()}};f(0,[]);return o};
  const ref=(h,b,om)=>(om?C(h,2).flatMap(x=>C(b,3).map(y=>x.concat(y))):C(h.concat(b),5)).map(ref5).reduce((a,v)=>!a||cmp(v,a)>0?v:a,null);
  let seed=42;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;let bad=0,badName=0;
  for(let t=0;t<30000;t++){const om=t%3==0,nh=om?4:2,d=deck.slice();for(let i=d.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[d[i],d[j]]=[d[j],d[i]]}
    const a=d.slice(0,nh),b=d.slice(nh,2*nh),bd=d.slice(2*nh,2*nh+5),ra=ref(a,bd,om),rb=ref(b,bd,om),ea=X.bestHand(a,bd,om),eb=X.bestHand(b,bd,om);
    if(Math.sign(ea.v-eb.v)!==Math.sign(cmp(ra,rb))||ea.e[0]!==ra[0])bad++;
    const n=X.namesFor([a,b],bd,om);if(ea.v!==eb.v&&n[0].name===n[1].name)badName++;if(ea.v===eb.v&&n[0].name!==n[1].name)badName++}
  eq('30k random deals rank like the reference',bad,0);
  eq('different hands never share a name, equal hands always do',badName,0);
}

/* ---------- 3. seat order ---------- */
eq('HU preflop: button (SB) acts first',X.preOrder(2),['BTN','BB']);
eq('HU postflop: BB acts first',X.postOrder(2),['BB','BTN']);
eq('3-handed postflop',X.postOrder(3),['SB','BB','BTN']);
eq('9-handed preflop',X.preOrder(9),['UTG','UTG+1','UTG+2','LJ','HJ','CO','BTN','SB','BB']);
eq('9-handed postflop',X.postOrder(9),['SB','BB','UTG','UTG+1','UTG+2','LJ','HJ','CO','BTN']);
{ const h=H({n:2,heroPos:'BTN'});const {S}=run(h);eq('HU: button posts SB, acts first',[S.ev[0].p,S.ev[0].t,S.actor],['BTN','sb','BTN']); }
{ const h=H({n:6,straddle:4});const {S}=run(h);eq('straddle: UTG-seat (LJ at 6-max) straddles, next seat acts first',[S.ev[2].p,S.actor],['LJ','HJ']);
  h.actions=A(['HJ','c'],['CO','f'],['BTN','f'],['SB','f'],['BB','f']);eq('straddle gets last action preflop',X.sim(h).actor,'LJ'); }
{ const h=H({actions:A(['LJ','f'],['HJ','f'],['CO','f'],['BTN','f'],['SB','c'])});eq('BB gets the option after a limp',X.sim(h).actor,'BB'); }
{ const h=H({actions:A(['LJ','f'],['HJ','f'],['CO','f'],['BTN','f'],['SB','c'],['BB','x'])});const S=X.sim(h);eq('then the flop starts with SB',[S.street,S.actor],[1,'SB']); }
eq('next hand: button moves one seat clockwise',[X.shiftPos(6,'BTN'),X.shiftPos(6,'SB'),X.shiftPos(6,'BB'),X.shiftPos(6,'LJ')],['CO','BTN','SB','BB']);

/* ---------- 4. pots, uncalled bets, side pots, rake ---------- */
{ // everyone folds to a raise: uncalled bet back, blinds won
  const h=H({heroPos:'CO',actions:A(['LJ','f'],['HJ','f'],['CO','r',6],['BTN','f'],['SB','f'],['BB','f'])});const {st}=run(h);
  eq('steal: uncalled 4 back',st.u,{p:'CO',amt:4});eq('steal: hero +3',st.net,3);eq('steal: pot',st.total,5);
}
{ // hero folds, no winner picked: result is still known
  const h=H({heroPos:'BTN',stacks:{SB:200,BB:200},actions:A(['LJ','f'],['HJ','f'],['CO','f'],['BTN','r',6],['SB','f'],['BB','r',20],['BTN','f'])});
  eq('hero folds to 3-bet: -6',run(h).st.net,-6);
  const h2=H({heroPos:'SB',actions:A(['LJ','r',6],['HJ','c'],['CO','f'],['BTN','f'],['SB','f'],['BB','c'],['BB','x'],['LJ','x'],['HJ','x'],['BB','x'],['LJ','x'],['HJ','x'],['BB','x'],['LJ','x'],['HJ','x']),board:B('2c 3d 4h 5s 9c')});
  const r=run(h2);eq('hero folded, others go to showdown with no winner picked: -1',[r.S.done,r.st.net],['showdown',-1]);
}
{ // BB ante paid by hero counts in the result
  const h=H({heroPos:'BB',ante:2,actions:A(['LJ','r',6],['HJ','f'],['CO','f'],['BTN','f'],['SB','f'],['BB','f'])});
  eq('BB ante: hero BB folds, loses blind + ante',run(h).st.net,-4);
}
{ // 3-way all-in, hero covers. Short stack best, hero second, middle worst: hero wins the side pot
  const h=H({n:3,heroPos:'BTN',heroStack:300,stacks:{SB:50,BB:100},hero:B('Kh Kd'),shown:{SB:B('Ah Ad'),BB:B('Qh Qd')},board:B('2c 7d 9s Jc 3h'),
    actions:A(['BTN','r',300],['SB','c'],['BB','c'])});
  const {S,st}=run(h);
  eq('side pots built',st.pots.map(p=>[p.amt,p.el.slice().sort()]),[[150,['BB','BTN','SB']],[100,['BB','BTN']]]);
  eq('uncalled 200 back to hero',st.u,{p:'BTN',amt:200});
  eq('main pot to SB, side pot to hero',st.potW,[[['SB']],[['BTN']]]);
  eq('hero net = 100 side pot - 100 in = 0',st.net,0);
  eq('chips won per player',st.won,{SB:150,BTN:100});
  const hh=X.toHH(h);eq('hand history shows main + side pot',[/Main pot \$150\. Side pot \$100\./.test(hh),/SB collected \$150 from main pot/.test(hh),/Hero collected \$100 from side pot/.test(hh)],[true,true,true]);
  const es=X.endStacks(h);eq('next-hand stacks after side pots',[es.SB,es.BB,es.BTN],[150,0,300]);
}
{ // same, hero worst: loses only what was matched
  const h=H({n:3,heroPos:'BTN',heroStack:300,stacks:{SB:50,BB:100},hero:B('2h 2d'),shown:{SB:B('Ah Ad'),BB:B('Qh Qd')},board:B('Kc 7d 9s Jc 3h'),actions:A(['BTN','r',300],['SB','c'],['BB','c'])});
  eq('hero worst of 3: -100',run(h).st.net,-100);
}
{ // split pot with odd-size stacks: tie between short stack and hero
  const h=H({n:3,heroPos:'BTN',heroStack:300,stacks:{SB:50,BB:100},hero:B('Ah Kd'),shown:{SB:B('As Kc'),BB:B('Qh Qd')},board:B('Kh 7d 9s 2c 3h'),actions:A(['BTN','r',300],['SB','c'],['BB','c'])});
  const {st}=run(h);eq('tie on main pot, hero wins side pot alone',st.potW,[[['BTN','SB']],[['BTN']]]);eq('hero net = 75 + 100 - 100',st.net,75);
}
{ // manually picked winner (cards unknown): heads-up
  const h=H({n:2,heroPos:'BTN',heroStack:100,stacks:{BB:300},hero:B('Ah Kd'),board:B('2c 7d 9s Jc 3h'),actions:A(['BTN','r',100],['BB','c']),winners:['BTN'],wManual:true});
  eq('HU all-in, hero short, wins: +100',run(h).st.net,100);
  h.winners=['BB'];eq('HU all-in, hero short, loses: -100',run(h).st.net,-100);
  h.winners=['BB','BTN'];eq('HU split: 0',run(h).st.net,0);
}
{ // rake: 10% cap 6, taken once
  const h=H({heroPos:'BTN',rake:{pct:10,cap:6,nfnd:true},hero:B('Ah Ad'),shown:{BB:B('Kh Kd')},board:B('2c 7d 9s Jc 3h'),
    actions:A(['LJ','f'],['HJ','f'],['CO','f'],['BTN','r',100],['SB','f'],['BB','c'],['BB','x'],['BTN','x'],['BB','x'],['BTN','x'],['BB','x'],['BTN','x'])});
  const {st}=run(h);eq('rake capped at 6',st.rake,6);eq('hero nets pot - own - rake',st.net,201-100-6);
  const hh=X.toHH(h);eq('HH collected = pot - rake',/Hero collected \$195 from pot/.test(hh),true);
  const h2=H({heroPos:'CO',rake:{pct:10,cap:6,nfnd:true},actions:A(['LJ','f'],['HJ','f'],['CO','r',6],['BTN','f'],['SB','f'],['BB','f'])});
  eq('no flop no drop',run(h2).st.rake,0);
}
{ // double board: half the pot per board
  const h=H({game:'DBPLO',n:2,heroPos:'BTN',heroStack:100,stacks:{BB:100},hero:B('Ah Ad Kc Qs'),shown:{BB:B('7h 8h 9c Tc')},board:B('Ac 2d 3s 4c 9d'),board2:B('Js Th 8c 2s 3d'),
    actions:A(['BTN','r',100],['BB','c'])});
  const {st}=run(h);eq('DB: hero wins board 1 (trip Aces), BB board 2 (straight)',st.Ws,[['BTN'],['BB']]);
  eq('DB: one board each = 0 net',st.net,0);
  h.board2=B('Js 6h 6c 2s Qd');eq('DB: scoop = +100',run(h).st.net,100);
}
{ // a call with nothing to call is a check
  const h=H({actions:A(['LJ','f'],['HJ','f'],['CO','f'],['BTN','f'],['SB','c'],['BB','c'])});const S=X.sim(h);
  eq('BB "call" with nothing to call is logged as a check',S.ev.filter(e=>e.p=='BB'&&e.s==0).map(e=>e.t),['x']);
}
{ // money never created or destroyed: sum of results = -rake (random hands)
  let bad=0;const deck=[];for(const r of 'AKQJT98765432')for(const s of 'shdc')deck.push(r+s);let seed=9;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  for(let t=0;t<400;t++){const n=2+Math.floor(rnd()*5),P=X.POS[n],stacks={};P.forEach(p=>stacks[p]=String(20+Math.floor(rnd()*300)));
    const d=deck.slice().sort(()=>rnd()-.5),shown={};P.forEach((p,i)=>shown[p]=d.slice(i*2,i*2+2));const board=d.slice(20,25);
    const h=H({n,heroPos:P[0],heroStack:+stacks[P[0]],stacks,hero:shown[P[0]],shown,board,ante:t%3?0:2,rake:{pct:t%2?5:0,cap:t%4?3:0,nfnd:true}});
    for(let g=0;g<40;g++){const S=X.sim(h);if(!S.actor)break;const r=rnd();h.actions.push({p:S.actor,t:r<.15?'f':r<.55?'c':r<.75?'x':'r',to:r<.75?undefined:Math.round(S.curBet*2+5)});}
    const S=X.sim(h);if(S.done!=='showdown')continue;
    const st=X.settle(h,S);let sum=0;for(const p of P){const x=S.P[p];sum+=(st.won[p]||0)-(x.inv+x.ante-(st.u&&st.u.p==p?st.u.amt:0))}
    if(Math.abs(sum+st.rake)>0.05){bad++;if(bad<3)console.log('   leak',JSON.stringify({sum,rake:st.rake,pots:st.pots,won:st.won}))}}
  eq('chips are conserved in random multiway showdowns',bad,0);
}

/* ---------- 5. stats ---------- */
{
  const walk=H({heroPos:'BB',actions:A(['LJ','f'],['HJ','f'],['CO','f'],['BTN','f'],['SB','f'])});
  eq('a walk does not count toward VPIP',X.handFacts(walk).acted,false);
  eq('a walk is +1 (SB)',X.handFacts(walk).net,1);
  const lim=H({heroPos:'SB',actions:A(['LJ','f'],['HJ','f'],['CO','f'],['BTN','f'],['SB','c'],['BB','x'])});
  eq('SB complete = VPIP, not PFR',[X.handFacts(lim).vpip,X.handFacts(lim).pfr],[true,false]);
  const bbx=H({heroPos:'BB',actions:A(['LJ','c'],['HJ','f'],['CO','f'],['BTN','f'],['SB','f'],['BB','x'])});
  eq('BB check in a limped pot is not VPIP',X.handFacts(bbx).vpip,false);
  const tb=H({heroPos:'BTN',actions:A(['LJ','r',6],['HJ','f'],['CO','f'],['BTN','r',18])});
  eq('3-bet counted with opportunity',[X.handFacts(tb).tb,X.handFacts(tb).tbOpp,X.handFacts(tb).pfr],[true,true,true]);
  const fl=H({heroPos:'BTN',actions:A(['LJ','r',6],['HJ','f'],['CO','f'],['BTN','c'],['SB','f'],['BB','f'])});
  eq('flat a raise: VPIP, no 3-bet, had 3-bet chance',[X.handFacts(fl).vpip,X.handFacts(fl).tb,X.handFacts(fl).tbOpp],[true,false,true]);
}

/* ---------- 6. equity ---------- */
{
  const h=H({n:2,heroPos:'BTN',heroStack:100,stacks:{BB:100},hero:B('Ah As'),shown:{BB:B('Kh Ks')},board:B('2c 7d 9s Jc 3h'),actions:A(['BTN','r',100],['BB','c'])});
  const q=X.equity(h);near('AA vs KK preflop ≈ 82%',q.eq.BTN,0.82,0.03);near('EV = 82% of 200 - 100',q.ev,64,6);
  const h2=H({n:2,heroPos:'BTN',heroStack:100,stacks:{BB:100},hero:B('Ah Kh'),shown:{BB:B('Qs Qd')},board:B('Qh 7h 2c 5s 3d'),
    actions:A(['BTN','r',6],['BB','c'],['BB','x'],['BTN','b',10],['BB','r',94],['BTN','c'])});
  const q2=X.equity(h2);eq('flop all-in is exact (enumerated)',q2.exact,true);
  // nut flush draw + 2 overs vs set on flop: AK needs a heart (9 outs minus Qh? no) — just sanity check range
  near('AKhh vs set on Qh7h2c ≈ 30%',q2.eq.BTN,0.30,0.06);
  // side-pot EV: hero covers, short stack all-in, middle all-in
  const h3=H({n:3,heroPos:'BTN',heroStack:300,stacks:{SB:50,BB:100},hero:B('Kh Kd'),shown:{SB:B('Ah Ad'),BB:B('2s 2c')},board:B('9c 7d 3s Jc 4h'),actions:A(['BTN','r',300],['SB','c'],['BB','c'])});
  const q3=X.equity(h3);const st3=X.settle(h3,X.sim(h3));
  if(q3.ev>st3.won.BTN+50)console.log('   ',q3,st3.won);
  eq('side-pot EV never exceeds what hero can win',q3.ev<=250-100,true);
}

/* ---------- 7. typed-hand showdown text ---------- */
{
  const r={hero:['kh','qh'],vill:{who:'Villain',cards:['ad','qs']},boardCards:['qd','9h','4c','7s','2h']};
  const sd=X.typedShowdown(r,'NLHE');eq('typed showdown: kicker decides',[sd.you,sd.them,sd.res,sd.kick],['Pair of Queens, King kicker','Pair of Queens, Ace kicker','Villain wins',true]);
  const r2={hero:['ah','ah'.replace('ah','kh')],vill:{who:'Villain',cards:['7d','7s']},boardCards:['7h','9h','4c','2s','2h']};
  eq('typed showdown: full house beats flush',X.typedShowdown(r2,'NLHE').res,'Villain wins');
}

{ // summary wording for full houses keeps rank names capitalised
  const h=H({n:2,heroPos:'BTN',heroStack:100,stacks:{BB:100},hero:B('Qh Qd'),shown:{BB:B('9h 9d')},board:B('Qs 9s 2c 2d 3h'),actions:A(['BTN','r',100],['BB','c'])});
  const {S,st}=run(h);eq('summary: full house',/You win with Queens full of 2s\./.test(X.sdSummary(h,S,st)),true);
  h.winners=['BB'];h.wManual=true;const r=run(h);eq('picked winner that contradicts the cards is flagged',/doesn't match the cards/.test(X.sdSummary(h,r.S,r.st)),true);
}

console.log(`\nengine: ${pass} passed, ${fail} failed`);
if(fail)process.exitCode=1;
