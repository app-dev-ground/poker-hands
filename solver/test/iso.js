const E=require('../engine.js');
const st={bet:[50],raise:[60],donk:[],allin:true};
const S0={flop:{ip:st,oop:st},turn:{ip:st,oop:st},river:{ip:st,oop:st}};
const ip='AA,KK,QQ,JJ,TT,99,AK,AQ,AJs,ATs,A5s,KQ,KJs,QJs,JTs,T9s,98s,87s',oop='TT-22,AQ-A9,A8s-A2s,KQ-KT,QJ,JT,T9s,98s,87s,76s';
for(const iso of [true,false]){
 const sp={board:['Ks','9s','4s','2d'].map(E.cardInt),pot:40,stack:100,isomorphism:iso,ranges:[E.parseRange(ip).w,E.parseRange(oop).w],tree:{pot:40,stack:100,round:2,raiseLimit:3,allinThreshold:0.67,settings:S0}};
 const S=new E.Solver(sp);let t=Date.now();for(let i=0;i<150;i++)S.iterate();
 const q=S.query([]),q2=S.query([0,0,'Ah']),q3=S.query([0,0,'Ac']);
 const fr=q=>q.actions.map((_,a)=>(q.hands.reduce((s,h)=>s+h.w*h.strat[a],0)/q.hands.reduce((s,h)=>s+h.w,0)).toFixed(3)).join('/');
 console.log('iso',iso,S.iso,'ms',Date.now()-t,'MB',(S.trainableBytes/1048576).toFixed(1),'expl',S.exploitability().toFixed(3),'root',fr(q),'river Ah',fr(q2),'river Ac',fr(q3), 'AhAd ev', q2.hands.find(h=>h.h=='AdAh')?.ev?.toFixed(2), q3.hands.find(h=>h.h=='AdAh')?.ev?.toFixed(2));
}
