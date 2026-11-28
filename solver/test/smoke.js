const E=require('../engine.js');
function spot(board,pot,stack,oop,ip,round,sizes){
  const st={bet:sizes||[50],raise:[60],donk:[],allin:true};
  const S={flop:{ip:st,oop:st},turn:{ip:st,oop:st},river:{ip:{...st,donk:[]},oop:{...st,donk:[50]}}};
  return {board:board.map(E.cardInt),pot,stack,ranges:[E.parseRange(ip).w,E.parseRange(oop).w],tree:{pot,stack,round,raiseLimit:3,allinThreshold:0.67,settings:S}};
}
// evaluator sanity
const ev=s=>E.evaluate(s.split(' ').map(E.cardInt),7);
console.log('cats',[ 'As Ks Qs Js Ts 2c 3d','2c 2d 2h 2s 3c 4d 5h','Ac Ad Kc Kd Ks 2h 3h','As 2s 3s 4s 9s Kd Kh','Ac 2d 3h 4s 5c Kd Qh','Ac Ad 2c 2d 3c 3d 9h','Kh Qd 9c 7s 5d 3h 2c'].map(s=>E.category(ev(s))).join(' | '));
console.log('wheel<six',ev('Ac 2d 3h 4s 5c Kd Qh')<ev('2c 3d 4h 5s 6c Kd Qh'), 'trips kicker', ev('9c 9d 9h Ac 2d 4h 6s')>ev('9c 9d 9h Kc 2d 4h 6s'));
const R=E.parseRange('AA,KK:0.5,ATs+,22+,KQo-KTo,AhKh:0.25');console.log('range',E.rangeToText(R.w),R.errors);
for (const [name,sp,iters] of [
 ['river',spot(['Qs','Jh','2h','8d','3c'],50,200,'QQ:0.5,JJ:0.75,TT,99,88,77,66,AQs,AQo:0.75,AJs,ATs,A5s,A4s,KQ,KJ,QJ,QTs,JTs,T9s,98s,87s,76s,65s','AA,KK,QQ,JJ,TT,99:0.75,AK,AQs,AQo:0.75,AJs,ATs:0.75,A5s:0.75,KQs,KQo:0.5,KJs,KTs:0.75,QJs:0.75,QTs:0.75,JTs:0.75,T9s:0.75,98s:0.75,87s:0.75',3),300],
 ['turn',spot(['Qs','Jh','2h','8d'],50,200,'QQ:0.5,JJ:0.75,TT,99,88,77,66,AQs,AQo:0.75,AJs,ATs,A5s,A4s,KQ,KJ,QJ,QTs,JTs,T9s,98s,87s,76s,65s','AA,KK,QQ,JJ,TT,99:0.75,AK,AQs,AQo:0.75,AJs,ATs:0.75,A5s:0.75,KQs,KQo:0.5,KJs,KTs:0.75,QJs:0.75,QTs:0.75,JTs:0.75,T9s:0.75,98s:0.75,87s:0.75',2),100],
]){
  console.log(name,'estimate',JSON.stringify(E.estimate(sp)));
  let t=Date.now();const S=new E.Solver(sp);console.log(' built',S.cnt.action,'iso',S.iso,Date.now()-t,'ms');
  t=Date.now();
  for(let i=1;i<=iters;i++){S.iterate();if(i%25==0||i==1)console.log('  it',i,'expl %',S.exploitability().toFixed(3),Date.now()-t,'ms',(S.trainableBytes/1048576).toFixed(1),'MB')}
  const q=S.query([]);console.log(' root',q.actions.map(a=>a.t+(a.amt>0?a.amt:'')).join(','),'hands',q.hands.length);
  const agg=q.actions.map((_,a)=>q.hands.reduce((s,h)=>s+h.w*h.strat[a],0)/q.hands.reduce((s,h)=>s+h.w,0));console.log(' freqs',agg.map(x=>x.toFixed(3)).join(' '));
  const sample=q.hands.filter(h=>/^(Qd|Ac|9c|5c)/.test(h.h)).slice(0,5);console.log(sample.map(h=>h.h+' ev '+(h.ev||0).toFixed(1)+' eq '+(h.eq||0).toFixed(2)+' '+h.strat.map(x=>x.toFixed(2)).join('/')).join('\n'));
}
