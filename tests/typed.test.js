// Typed-hand corpus, run against the parser inside app.html (not a copy).
const X=require('./load.js')(),C=require('./corpus.js');
const cs=a=>(a||[]).join(' ');let fail=0;
C.forEach((c,i)=>{const r=X.parseHandText(c.t);const errs=[];
 const chk=(k,got,exp)=>{if(exp!==undefined&&got!==exp)errs.push(`${k}: got "${got}" want "${exp}"`)};
 chk('hero',cs(r.hero),c.hero);
 if(c.board!==undefined){const b=cs(r.boardCards);if(!b.startsWith(c.board))errs.push(`board: got "${b}" want "${c.board}"`)}
 chk('vill',r.vill?cs(r.vill.cards):'',c.vill);chk('pos',r.pos,c.pos);chk('net',r.net,c.net);chk('said',r.said,c.said);chk('game',r.game,c.game);chk('n',r.n,c.n);chk('sb',r.sb,c.sb);chk('bb',r.bb,c.bb);chk('heroStack',r.heroStack,c.heroStack);chk('chop',!!r.chop,c.chop);
 if(c.acts!==undefined){const a=r.acts.map(a=>[a.street,a.who,a.act,a.amt].filter(x=>x!=null).join(':')).join(', ');if(a!==c.acts)errs.push(`acts:\n     got  ${a}\n     want ${c.acts}`)}
 if(errs.length){fail++;console.log(`#${i} ${c.t.replace(/\n/g,' / ').slice(0,90)}\n   `+errs.join('\n   '))}});
console.log(`typed hands: ${C.length-fail}/${C.length} pass`);
if(fail)process.exitCode=1;
