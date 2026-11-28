const E=require('../engine.js');
const none={bet:[],raise:[],donk:[],allin:false}, ipS={bet:[100],raise:[],donk:[],allin:false};
const sp={board:['2c','3d','7h','8s','Kc'].map(E.cardInt),pot:100,stack:100,ranges:[E.parseRange('KK,QJo').w,E.parseRange('AK').w],tree:{pot:100,stack:100,round:3,raiseLimit:3,allinThreshold:2,settings:{river:{ip:ipS,oop:none}}}};
const S=new E.Solver(sp);
for(let i=0;i<1000;i++)S.iterate();
console.log('expl',S.exploitability());
const q=S.query([0]);// OOP check -> IP
const f=(a,pred)=>{const hs=q.hands.filter(pred);return hs.reduce((s,h)=>s+h.w*h.strat[a],0)/hs.reduce((s,h)=>s+h.w,0)};
console.log('IP acts',q.actions.map(a=>a.t+a.amt),'KK bet',f(1,h=>h.h[0]=='K').toFixed(3),'QJ bet',f(1,h=>h.h[0]=='Q'||h.h[0]=='J').toFixed(3));
const nKK=q.hands.filter(h=>h.h[0]=='K').reduce((s,h)=>s+h.w,0), nQJ=q.hands.filter(h=>h.h[0]!='K').reduce((s,h)=>s+h.w,0);
console.log('combos KK',nKK,'QJo',nQJ,'expected QJ bet freq',(nKK/2/nQJ).toFixed(3));
const q2=S.query([0,1]);console.log('OOP vs bet',q2.actions.map(a=>a.t),'call freq',(q2.hands.reduce((s,h)=>s+h.w*h.strat[1],0)/q2.hands.reduce((s,h)=>s+h.w,0)).toFixed(3),'expected 0.5');
console.log('AK ev at root',S.query([]).hands[0].ev.toFixed(2));
