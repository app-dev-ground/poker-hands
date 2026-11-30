// Untrusted hands (share links, imported files, pasted backups, synced rows) must not carry HTML into the page.
const X=require('./load.js')();let pass=0,fail=0;
const ok=(name,c)=>{if(c)pass++;else{fail++;console.log('FAIL',name)}};
const P='<img src=x onerror=alert(1)>',bad=o=>{const walk=x=>typeof x=='string'?/[<>"]/.test(x):x&&typeof x=='object'?Object.keys(x).some(k=>/[<>"]/.test(k)||walk(x[k])):false;return walk(o)};
const base=()=>({id:'h1',ts:1700000000000,game:'NLHE',sb:1,bb:3,cur:'$',n:9,heroPos:'BTN',heroStack:300,stacks:{LJ:300},hero:['Kh','Qh'],
  actions:[{p:'LJ',t:'r',to:12},{p:'BTN',t:'c'}],board:['Qd','9h','4c'],shown:{LJ:['Ad','Qs']},winners:['LJ'],net:'',tags:[],notes:'',venue:''});
// Valid hands come out exactly as they went in.
for(const h of [...X.samples(),base()]){const a=JSON.stringify(h);ok('unchanged '+h.id,JSON.stringify(X.cleanHand(JSON.parse(a)))===a)}
// Each field that reached the page unescaped before the fix.
const cases={cur:h=>h.cur=P,heroPos:h=>h.heroPos=P,shownKey:h=>h.shown[P]=['Ac','Kc'],id:h=>h.id='"'+P,stackKey:h=>h.stacks[P]=1,
  card:h=>h.hero[1]=P,actionSeat:h=>h.actions.push({p:P,t:'f'}),actionType:h=>h.actions.push({p:'LJ',t:P}),amount:h=>h.actions[0].to=P,
  game:h=>h.game=P,winner:h=>h.winners.push(P),suit:h=>h.suit=P,shownSuit:h=>h.shownSuit={LJ:P},villainLink:h=>h.villains={LJ:P}};
for(const [k,f] of Object.entries(cases)){const h=base();f(h);const c=X.cleanHand(h);ok('hand.'+k,c&&!bad({...c,notes:'',venue:'',tags:[]}))}
ok('bad seat count rejected',X.cleanHand({...base(),n:P})===null);
const s=X.cleanSession({id:'"'+P,ts:1,game:P,sb:P,bb:2,buyin:P,cashout:1,hours:P,venue:'v',notes:'n'});ok('session',!bad({...s,venue:'',notes:''}));
const v=X.cleanVillain({id:'"'+P,name:'n',note:'x'});ok('player',!bad({...v,name:'',note:''}));
// Text fields stay as typed: they are escaped where shown.
ok('notes kept',X.cleanHand({...base(),notes:P}).notes===P);
console.log(`security: ${pass} passed, ${fail} failed`);if(fail)process.exitCode=1;
