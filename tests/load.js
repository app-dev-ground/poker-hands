// Loads the real <script> from app.html into a Node VM with a stub DOM, so tests exercise the shipped code.
const fs=require('fs'),path=require('path'),vm=require('vm');
module.exports=function load(){
  const html=fs.readFileSync(path.join(__dirname,'..','app.html'),'utf8');
  const s=html.lastIndexOf('<script>'),e=html.lastIndexOf('</script>');
  let src=html.slice(s+8,e);
  const el=()=>new Proxy(function(){},{get:(t,k)=>k==='hidden'?true:k==='value'?'':k==='dataset'||k==='style'||k==='classList'?el():k===Symbol.toPrimitive?()=>'':el(),set:()=>true,apply:()=>el()});
  const store={};
  const ctx={console,Math,Date,JSON,setTimeout:()=>0,clearTimeout:()=>0,setInterval:()=>0,clearInterval:()=>0,
    document:{getElementById:()=>el(),querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},createElement:()=>el(),body:el(),documentElement:el(),visibilityState:'visible'},
    localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=String(v),removeItem:k=>delete store[k]},
    sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},
    navigator:{onLine:false},location:{href:'http://x/',hash:'',protocol:'http:',search:'',origin:'http://x',pathname:'/'},history:{replaceState(){}},
    addEventListener(){},removeEventListener(){},matchMedia:()=>({matches:false,addEventListener(){}}),fetch:()=>new Promise(()=>{}),
    btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary'),escape,unescape,encodeURIComponent,decodeURIComponent,
    requestAnimationFrame:()=>0,URL,Blob:function(){},crypto:require('crypto').webcrypto,TextEncoder,TextDecoder,structuredClone};
  ctx.window=ctx;ctx.self=ctx;ctx.globalThis=ctx;
  // expose top-level const/let/function declarations
  src+='\n;globalThis.__x={'+[...new Set([...src.matchAll(/^(?:const|let|var|function|async function)\s+([A-Za-z_$][\w$]*)/gm)].map(m=>m[1]))].join(',')+'};';
  vm.createContext(ctx);vm.runInContext(src,ctx,{filename:'app.html'});
  return ctx.__x;
};
