const E=require('../engine.js');
const st={bet:[50],raise:[60],donk:[],allin:true};
const S0={flop:{ip:st,oop:st},turn:{ip:st,oop:st},river:{ip:st,oop:st}};
const ip='AA,KK,QQ,JJ,TT,99,AK,AQ,AJs,ATs,A5s,KQ,KJs,QJs,JTs,T9s,98s,87s',oop='TT-22,AQ-A9,A8s-A2s,KQ-KT,QJ,JT,T9s,98s,87s,76s';
for(const compress of [false,true]){
 const sp={board:['Qs','9h','4d','2c'].map(E.cardInt),pot:40,stack:100,compress,ranges:[E.parseRange(ip).w,E.parseRange(oop).w],tree:{pot:40,stack:100,round:2,raiseLimit:3,allinThreshold:0.67,settings:S0}};
 const S=new E.Solver(sp);let t=Date.now();for(let i=0;i<200;i++)S.iterate();
 const q=S.query([]);const fr=q=>q.actions.map((_,a)=>(q.hands.reduce((s,h)=>s+h.w*h.strat[a],0)/q.hands.reduce((s,h)=>s+h.w,0)).toFixed(3)).join('/');
 const q2=S.query([0,1]);
 console.log('compress',compress,'est',E.estimate(sp).mb,'MB real',(S.trainableBytes/1048576).toFixed(1),'ms',Date.now()-t,'expl',S.exploitability().toFixed(3),'root',fr(q),'vs bet',fr(q2));
}
