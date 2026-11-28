/*
 * Poker Hand Keeper: the Solve screen (postflop GTO solver UI).
 * The solving engine (solver/engine.js) is a port of TexasSolver (AGPL-3.0); see LICENSE.
 * Copyright (C) 2026 Poker Hand Keeper contributors. Licensed under the GNU AGPL v3 or later.
 *
 * Uses the app's globals (DB, ui, view, render, header, A, sim, ...) from app.html.
 */
(function () {
'use strict';
const PS = window.PHKSolver;
if (!PS) return;
const U = 10; // solver units per big blind (bets are rounded to 0.1bb, like TexasSolver rounds to 1 chip)
const STREET = ['Preflop', 'Flop', 'Turn', 'River'];
const MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
const MEM_LIMIT = MOBILE ? 900 : 3000;

/* ---------------- range presets: rough live 100bb starting points ---------------- */
const P = {
  any: '22+,A2s+,K2s+,Q2s+,J2s+,T2s+,92s+,82s+,72s+,62s+,52s+,42s+,32s,A2o+,K2o+,Q2o+,J2o+,T2o+,92o+,82o+,72o+,62o+,52o+,42o+,32o',
  UTG: '77+,A9s+,KTs+,QTs+,JTs,T9s,98s,AJo+,KQo',
  MP: '55+,A5s+,K9s+,Q9s+,J9s+,T9s,98s,87s,76s,ATo+,KJo+,QJo',
  HJ: '44+,A2s+,K8s+,Q9s+,J9s+,T8s+,97s+,87s,76s,65s,A9o+,KTo+,QTo+,JTo',
  CO: '22+,A2s+,K5s+,Q8s+,J8s+,T8s+,97s+,86s+,75s+,65s,54s,A8o+,KTo+,QTo+,JTo',
  BTN: '22+,A2s+,K2s+,Q5s+,J7s+,T7s+,96s+,85s+,75s+,64s+,54s,A2o+,K8o+,Q9o+,J9o+,T8o+,98o',
  SB: '22+,A2s+,K4s+,Q7s+,J8s+,T8s+,97s+,86s+,75s+,65s,54s,A5o+,K9o+,Q9o+,J9o+,T9o',
  bbDef: '22-99,A2s-AJs,K2s-KJs,Q4s-QJs,J6s-JTs,T6s-T9s,96s+,85s+,74s+,64s+,53s+,43s,A2o-AJo,K8o-KJo,Q9o-QJo,J9o+,T8o+,98o,87o',
  flat: '22-TT,AJs-AQs,KTs+,QTs+,JTs,T9s,98s,87s,76s,AQo,KQo',
  threeBet: 'TT+,AQs+,AKo,A5s-A4s,KQs',
  call3: '22-JJ,AJs-AQs,KJs+,QJs,JTs,T9s,98s,87s,AQo,KQo',
  fourBet: 'QQ+,AKs,AKo,A5s',
  call4: 'TT-QQ,AQs+,AKo',
  limp: '22+,A2s+,K2s+,Q2s+,J5s+,T6s+,96s+,85s+,74s+,64s+,53s+,43s,A2o+,K5o+,Q8o+,J8o+,T8o+,98o'
};
const PRESETS = [['Open', null], ['BB defend', 'bbDef'], ['Flat call', 'flat'], ['3-bet', 'threeBet'], ['Call 3-bet', 'call3'], ['4-bet', 'fourBet'], ['Limp', 'limp'], ['Any two', 'any']];
function openFor(pos) { return P[{ UTG: 'UTG', 'UTG+1': 'UTG', 'UTG+2': 'MP', MP: 'MP', LJ: 'MP', HJ: 'HJ', CO: 'CO', BTN: 'BTN', SB: 'SB', BB: 'SB' }[pos] || 'CO']; }

/* ---------------- state ---------------- */
let SV = null;
/* tree presets: Large matches TexasSolver's sample settings; Small fits flop solves in phone memory */
const side = (bet, raise, donk) => ({ oop: { bet, raise, donk: donk || '' }, ip: { bet, raise } });
const TREES = {
  small: { name: 'Small', raiseLimit: 1, sizes: () => ({ flop: side('33', ''), turn: side('66', ''), river: side('75', '', '') }) },
  medium: { name: 'Medium', raiseLimit: 2, sizes: () => ({ flop: side('50', '60'), turn: side('50', '60'), river: side('50', '60', '50') }) },
  large: { name: 'Large', raiseLimit: 3, sizes: () => ({ flop: side('50', '60'), turn: side('50', '60'), river: side('50', '60 100', '50') }) }
};
const sizesDefault = () => TREES.medium.sizes();

function spotFromHand(h, street) {
  const S = sim(h), G = GAMES[h.game] || GAMES.NLHE;
  const reached = [1, 2, 3].filter(s => h.board.filter(Boolean).length >= [0, 3, 4, 5][s] && (S.potAt[s] != null || !h.actions.length));
  if (street == null) street = reached.length ? reached[0] : 1;
  // players still in at the start of this street
  const order = postOrder(h.n);
  let live = order.filter(p => !S.ev.some(e => e.p === p && e.t === 'f' && e.s < street) && (S.ev.some(e => e.p === p && e.s >= -1 && (e.add > 0 || e.s >= 0)) || p === h.heroPos));
  if (!h.actions.length) live = order.filter(p => p === h.heroPos || p === (Object.keys(h.shown || {})[0]));
  let pair = live.slice();
  if (pair.length > 2) {
    const v = pair.find(p => p !== h.heroPos && (h.shown || {})[p] && h.shown[p].length) || pair.find(p => p !== h.heroPos && S.ev.some(e => e.p === p && e.s === street && /[br]/.test(e.t))) || pair.find(p => p !== h.heroPos);
    pair = order.filter(p => p === h.heroPos || p === v);
  }
  if (pair.length < 2) { const v = order.find(p => p !== h.heroPos && p !== pair[0]) || 'BB'; pair = order.filter(p => pair.includes(p) || p === v); }
  const [oop, ip] = pair;
  const bb = h.bb || 1;
  const pot = S.potAt[street] != null ? S.potAt[street] / bb : 6.5;
  const eff = S.effAt[street] != null ? S.effAt[street] / bb : Math.max(1, Math.min(stackOf(h, oop), stackOf(h, ip)) / bb - pot / 2);
  // preflop line -> default ranges
  const pre = S.ev.filter(e => e.s === 0 && (e.t === 'r' || e.t === 'b'));
  const raises = pre.length, aggr = pre.length ? pre[pre.length - 1].p : null, opener = pre.length ? pre[0].p : null;
  const rangeFor = p => {
    if (!raises) return P.limp;
    if (raises === 1) return p === aggr ? openFor(p) : p === 'BB' ? P.bbDef : P.flat;
    if (raises === 2) return p === aggr ? P.threeBet : P.call3;
    return p === aggr ? P.fourBet : P.call4;
  };
  return {
    street, reached: reached.length ? reached : [1], oop, ip, multi: live.length > 2,
    board: h.board.filter(Boolean).slice(0, [0, 3, 4, 5][street]).map(cardTxt),
    pot: r1(pot), stack: r1(Math.max(0, eff)),
    oopRange: rangeFor(oop), ipRange: rangeFor(ip),
    allin: true, thr: 0.67, accuracy: 0.5, maxIter: 200, iso: true
  , ...treeCfg(street === 1 && MOBILE ? 'small' : 'medium') };
}
const r1 = x => Math.round(x * 10) / 10;
function treeCfg(k) { return { tree: k, sizes: TREES[k].sizes(), raiseLimit: TREES[k].raiseLimit }; }
const fmt = x => { const v = Math.round(x * 10) / 10; return (Math.abs(v) >= 100 ? Math.round(v) : v).toString(); };

function open(id) {
  const h = DB.hands.find(x => x.id == id); if (!h) return;
  const saved = h.solver && h.solver.v === 1 ? h.solver.cfg : null;
  const cfg = saved ? Object.assign(spotFromHand(h, saved.street), saved) : spotFromHand(h);
  SV = { hid: h.id, cfg, stage: 'setup', est: null, prog: null, path: [], node: null, sel: null, mode: 'strategy', brush: 1, editing: null };
  estimateSoon();
}
function persist() {
  const h = DB.hands.find(x => x.id == SV.hid); if (!h || h.sample) return;
  const c = SV.cfg;
  h.solver = { v: 1, cfg: { street: c.street, board: c.board, pot: c.pot, stack: c.stack, oopRange: c.oopRange, ipRange: c.ipRange, tree: c.tree, sizes: c.sizes, allin: c.allin, raiseLimit: c.raiseLimit, thr: c.thr, accuracy: c.accuracy, maxIter: c.maxIter, iso: c.iso } };
  save();
}

/* ---------------- worker ---------------- */
let W = null, wid = 0;
const waiters = {};
function worker() {
  if (W) return W;
  const onmsg = m => {
    if (m.id && waiters[m.id]) { const f = waiters[m.id]; delete waiters[m.id]; f(m); return; }
    onWorker(m);
  };
  try {
    const w = new Worker('solver/engine.js');
    w.onmessage = e => onmsg(e.data);
    w.onerror = e => { e.preventDefault && e.preventDefault(); W = local(onmsg); };
    W = { post: m => w.postMessage(m), kill: () => w.terminate() };
  } catch (e) { W = local(onmsg); }
  return W;
}
function local(onmsg) { // fallback: run on the page (preview sandboxes without workers)
  const h = PS.makeHandler(m => setTimeout(() => onmsg(m), 0));
  return { post: m => setTimeout(() => h(m), 0), kill: () => h({ cmd: 'stop' }) };
}
function call(m) { return new Promise(res => { const id = ++wid; waiters[id] = res; worker().post(Object.assign({ id }, m)); }); }
function resetWorker() { if (W) { W.kill(); W = null; } for (const k in waiters) delete waiters[k]; }

function parseSizes(s) { return String(s || '').split(/[\s,]+/).map(parseFloat).filter(x => isFinite(x) && x > 0).slice(0, 6); }
function buildSpot() {
  const c = SV.cfg, board = c.board.map(PS.cardInt);
  const errs = [];
  if (board.length !== [0, 3, 4, 5][c.street] || board.some(x => x < 0) || new Set(board).size !== board.length) errs.push(`Board needs ${[0, 3, 4, 5][c.street]} different cards for the ${STREET[c.street].toLowerCase()}`);
  if (!(c.pot > 0)) errs.push('Pot must be more than 0');
  if (!(c.stack > 0)) errs.push('Effective stack must be more than 0');
  const ro = PS.parseRange(c.oopRange), ri = PS.parseRange(c.ipRange);
  if (ro.errors.length) errs.push('OOP range: couldn’t read ' + ro.errors.slice(0, 3).join(', '));
  if (ri.errors.length) errs.push('IP range: couldn’t read ' + ri.errors.slice(0, 3).join(', '));
  const bm = PS.boardOf(board.filter(x => x >= 0));
  if (!PS.rangeCombos(ro.w, bm).n) errs.push('OOP range is empty on this board');
  if (!PS.rangeCombos(ri.w, bm).n) errs.push('IP range is empty on this board');
  const st = {};
  for (const k of ['flop', 'turn', 'river']) {
    const z = c.sizes[k];
    st[k] = {
      oop: { bet: parseSizes(z.oop.bet), raise: parseSizes(z.oop.raise), donk: parseSizes(z.oop.donk), allin: !!c.allin },
      ip: { bet: parseSizes(z.ip.bet), raise: parseSizes(z.ip.raise), donk: [], allin: !!c.allin }
    };
  }
  const pot = Math.round(c.pot * U), stack = Math.round(c.stack * U);
  return { errs, spot: { board, pot, stack, isomorphism: c.iso !== false, ranges: [Array.from(ri.w), Array.from(ro.w)], nodeLimit: 4e5, tree: { pot, stack, round: c.street, raiseLimit: +c.raiseLimit || 3, allinThreshold: +c.thr || 0.67, settings: st } } };
}
let estT = null;
function estimateSoon() {
  clearTimeout(estT);
  estT = setTimeout(async () => {
    if (!SV || SV.stage !== 'setup') return;
    const { errs, spot } = buildSpot();
    if (errs.length) { SV.est = { errs }; return paintEst(); }
    SV.est = { busy: true }; paintEst();
    const m = await call({ cmd: 'estimate', spot });
    if (!SV || SV.stage !== 'setup') return;
    SV.est = m.type === 'estimate' ? m.est : { errs: [m.msg === 'TREE_TOO_BIG' ? 'The game tree is too big. Use fewer bet sizes or a lower raise cap.' : 'Couldn’t build the tree: ' + m.msg] };
    paintEst();
  }, 250);
}
async function startSolve() {
  const { errs, spot } = buildSpot();
  if (errs.length || !SV.est || SV.est.errs || SV.est.mb > MEM_LIMIT) return;
  persist();
  resetWorker();
  SV.stage = 'solving'; SV.prog = { iter: 0, expl: null, ms: 0, mb: 0 }; SV.path = []; SV.node = null; SV.sel = null;
  rSolve();
  const b = await call({ cmd: 'build', spot });
  if (b.type === 'error') { SV.stage = 'setup'; toast('Solver error: ' + b.msg); return rSolve(); }
  SV.built = b;
  const every = SV.est.trainables > 20000 ? 20 : SV.est.trainables > 2000 ? 10 : 5;
  worker().post({ cmd: 'solve', maxIter: +SV.cfg.maxIter || 200, target: +SV.cfg.accuracy || 0.5, every });
}
function onWorker(m) {
  if (!SV) return;
  if (m.type === 'progress' || m.type === 'tick') { SV.prog = Object.assign(SV.prog || {}, m); paintProg(); }
  else if (m.type === 'done') { SV.prog = Object.assign(SV.prog || {}, m); SV.stage = 'result'; goPath([]); }
  else if (m.type === 'error') { SV.stage = 'setup'; toast('Solver error: ' + m.msg); if (view === 'solve') rSolve(); }
}
async function goPath(path) {
  SV.path = path; SV.sel = null;
  const m = await call({ cmd: 'query', path });
  if (m.type === 'error') { toast('Couldn’t open that node'); return; }
  SV.node = m.res;
  if (view === 'solve') { rSolve(); }
}

/* ---------------- labels & colours ---------------- */
function actLabel(a, node) {
  const half = node.pot / 2;
  if (a.t === 'CHECK') return 'Check';
  if (a.t === 'CALL') return 'Call';
  if (a.t === 'FOLD') return 'Fold';
  const add = a.t === 'BET' ? a.amt : a.add, me = node.commits[node.player] + add;
  const total = (SV.cfg.stack + SV.cfg.pot / 2) * U;
  const isAll = Math.abs(me - total) < 0.5;
  if (a.t === 'BET') return (isAll ? 'All-in ' : 'Bet ') + fmt(add / U) + `<small>${Math.round(add / node.pot * 100)}%</small>`;
  return (isAll ? 'All-in ' : 'Raise to ') + fmt(a.amt / U);
}
function actPlain(a, node) { return actLabel(a, node).replace(/<small>.*<\/small>/, '').trim(); }
function actColors(node) {
  const bets = node.actions.map((a, i) => [a, i]).filter(([a]) => a.t === 'BET' || a.t === 'RAISE');
  const ramp = ['#E7A33E', '#E0742F', '#D2432A', '#A8321F', '#7E2417', '#5E1A10'];
  return node.actions.map((a, i) => a.t === 'FOLD' ? '#5C7DA8' : a.t === 'CHECK' || a.t === 'CALL' ? '#3E9E68' : ramp[Math.min(ramp.length - 1, Math.round(bets.findIndex(x => x[1] === i) * (bets.length > 1 ? (ramp.length - 1) / (bets.length - 1) : 0)))] );
}
function who(p) { return p === 1 ? 'OOP' : 'IP'; }
function posOf(p) { return p === 1 ? SV.cfg.oop : SV.cfg.ip; }
function heroSide() { const h = DB.hands.find(x => x.id == SV.hid); return h && h.heroPos === SV.cfg.oop ? 1 : h && h.heroPos === SV.cfg.ip ? 0 : -1; }
function heroCombo() { const h = DB.hands.find(x => x.id == SV.hid); if (!h || h.hero.length !== 2 || !h.hero.every(c => c && c[0] !== 'x')) return null; const a = PS.cardInt(h.hero[0]), b = PS.cardInt(h.hero[1]); return a < b ? [a, b] : [b, a]; }
const cardHTML = s => card(s && s.length === 2 ? s[0] + s[1] : null);
function comboHTML(cs) { return `<span class="cards xs sv-cmb">${[cs.slice(0, 2), cs.slice(2, 4)].sort((x, y) => PS.cardInt(y) - PS.cardInt(x)).map(cardHTML).join('')}</span>`; }

/* ---------------- render ---------------- */
function rSolve() {
  if (!SV) { view = 'detail'; return render(); }
  const h = DB.hands.find(x => x.id == SV.hid); if (!h) { view = 'list'; return render(); }
  const c = SV.cfg;
  let html = header('Solver', `${c.oop} vs ${c.ip} · ${STREET[c.street]}`, `<button class="icon-btn" data-a="sv-back" aria-label="Back">${I.back}</button>`, SV.stage !== 'setup' ? `<button class="txt-btn" data-a="sv-setup">Settings</button>` : '');
  if (SV.stage === 'setup') html += setupHTML(h);
  else html += resultHTML(h);
  app.innerHTML = html;
  if (SV.stage === 'setup') {
    setDock(`<div class="sv-est" id="svEst"></div><button class="big primary" data-a="sv-solve" id="svGo">Solve</button>`);
    paintEst();
  } else if (SV.stage === 'solving') {
    setDock(`<div class="sv-prog" id="svProg"></div><div class="row"><button class="big ghost" data-a="sv-stop">Stop and show result</button></div>`);
    paintProg();
  } else setDock(`<div class="sv-prog" id="svProg"></div><div class="row"><button class="big ghost" data-a="sv-back">Back to hand</button><button class="big ghost" data-a="sv-setup">Change spot</button></div>`), paintProg();
}

function setupHTML(h) {
  const c = SV.cfg;
  let s = '';
  if (h.game !== 'NLHE') s += `<div class="banner sv-note"><div><b>Hold’em only for now</b>This solves the spot as No-Limit Hold’em with two-card ranges. Omaha isn’t supported.</div></div>`;
  if (c.multi) s += `<div class="banner sv-note"><div><b>Heads-up solve</b>More than two players saw this street. The solver plays it as ${c.oop} vs ${c.ip}.</div></div>`;
  s += `<div class="sec"><div class="lbl">Start on</div><div class="seg">${[1, 2, 3].map(st => `<button class="${c.street === st ? 'on' : ''}" data-a="sv-street" data-v="${st}">${STREET[st]}</button>`).join('')}</div></div>`;
  s += `<div class="sec"><div class="lbl">Board <span>type cards like Qs9h4c</span></div><div class="sv-board">${cards(c.board.length ? c.board : [null, null, null], 'sm')}<input data-sv="board" value="${esc(c.board.join(' '))}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Board cards"></div></div>`;
  s += `<div class="sec"><div class="lbl">Pot and stacks <span>in big blinds at the start of the ${STREET[c.street].toLowerCase()}</span></div><div class="fields">
    <label>Pot<input data-sv="pot" inputmode="decimal" value="${c.pot}"></label>
    <label>Effective stack<input data-sv="stack" inputmode="decimal" value="${c.stack}"></label></div>
    <div class="sv-hint">SPR ${c.pot > 0 ? (c.stack / c.pot).toFixed(1) : '–'} · ${esc(c.oop)} is out of position (OOP), ${esc(c.ip)} is in position (IP)</div></div>`;
  for (const side of ['oop', 'ip']) {
    const pos = side === 'oop' ? c.oop : c.ip, txt = side === 'oop' ? c.oopRange : c.ipRange, pr = PS.parseRange(txt);
    const bm = PS.boardOf(c.board.map(PS.cardInt).filter(x => x >= 0)), cnt = PS.rangeCombos(pr.w, bm), all = PS.rangeCombos(pr.w, 0);
    s += `<div class="sec"><div class="lbl">${side.toUpperCase()} range · ${esc(pos)} <span>${Math.round(all.t)} combos · ${(all.t / 13.26).toFixed(0)}% of hands</span></div>
      <button class="sv-mini" data-a="sv-range" data-v="${side}" aria-label="Edit ${side.toUpperCase()} range">${miniGrid(pr.w)}<span class="sv-mini-cta">Edit range</span></button>
      <div class="chips sv-presets">${PRESETS.map(([n, k]) => `<button class="chip" data-a="sv-preset" data-v="${side}:${k || 'open'}">${n}</button>`).join('')}</div>
      ${pr.errors.length ? `<div class="sv-err">Couldn’t read: ${esc(pr.errors.join(', '))}</div>` : ''}</div>`;
  }
  s += `<div class="sec"><div class="lbl">Game tree <span>${c.tree === 'custom' ? 'custom bet sizes' : c.tree === 'small' ? 'one bet size, no raises' : c.tree === 'medium' ? 'one size, one raise per street' : 'TexasSolver sample sizes'}</span></div><div class="seg">${Object.keys(TREES).map(k => `<button class="${c.tree === k ? 'on' : ''}" data-a="sv-tree" data-v="${k}">${TREES[k].name}</button>`).join('')}</div></div>`;
  s += `<div class="sec"><details ${SV.sizesOpen ? 'open' : ''} id="svSizes"><summary>Bet sizes <span class="sv-sum">% of pot, separate several with spaces</span></summary>${sizesHTML()}</details></div>`;
  s += `<div class="sec"><details ${SV.advOpen ? 'open' : ''} id="svAdv"><summary>Solver settings</summary><div class="fields" style="margin-top:4px">
    <label>Target accuracy (% of pot)<input data-sv="accuracy" inputmode="decimal" value="${c.accuracy}"></label>
    <label>Max iterations<input data-sv="maxIter" inputmode="numeric" value="${c.maxIter}"></label>
    <label>Bets and raises per street<input data-sv="raiseLimit" inputmode="numeric" value="${c.raiseLimit}"></label>
    <label>All-in threshold<input data-sv="thr" inputmode="decimal" value="${c.thr}"></label></div>
    <label class="sv-check"><input type="checkbox" data-sv="allin" ${c.allin ? 'checked' : ''}> Add an all-in option to every bet and raise</label>
    <label class="sv-check"><input type="checkbox" data-sv="iso" ${c.iso !== false ? 'checked' : ''}> Merge suit-identical runouts (faster, same result)</label>
    <p class="sv-hint">A bet that would commit more than the threshold share of the stack becomes an all-in. Accuracy is how far each player could exploit the other, as a share of the pot.</p></details></div>`;
  s += `<p class="sv-credit">Solver engine ported from <a href="https://github.com/bupticybee/TexasSolver" target="_blank" rel="noopener">TexasSolver</a> by Xuefeng Huang, AGPL-3.0. <a href="https://github.com/app-dev-ground/poker-hands" target="_blank" rel="noopener">Source code</a>.</p>`;
  return s;
}
function sizesHTML() {
  const c = SV.cfg; let s = '<div class="sv-sizes">';
  for (const k of ['flop', 'turn', 'river'].slice(c.street - 1)) {
    const z = c.sizes[k];
    s += `<div class="sv-street"><b>${k[0].toUpperCase() + k.slice(1)}</b><div class="sv-grid">
      <label>OOP bet<input data-sz="${k}.oop.bet" value="${esc(z.oop.bet)}"></label><label>OOP raise<input data-sz="${k}.oop.raise" value="${esc(z.oop.raise)}"></label>
      ${k !== 'flop' ? `<label>OOP donk<input data-sz="${k}.oop.donk" value="${esc(z.oop.donk || '')}" placeholder="none"></label>` : '<span></span>'}
      <label>IP bet<input data-sz="${k}.ip.bet" value="${esc(z.ip.bet)}"></label><label>IP raise<input data-sz="${k}.ip.raise" value="${esc(z.ip.raise)}"></label><span></span></div></div>`;
  }
  return s + `<p class="sv-hint">Donk is OOP leading out after calling on the street before. Leave it empty to make OOP check to the caller. Every extra size multiplies the tree, so keep flop solves to one or two sizes.</p></div>`;
}
function miniGrid(w) {
  let s = '<span class="sv-mg">';
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const cs = PS.cellCombos(i, j); let t = 0; for (const [x, y] of cs) t += w[x * 52 + y]; t /= cs.length;
    s += `<i style="opacity:${t ? 0.25 + 0.75 * t : 1};${t ? '' : 'background:var(--surface-2)'}"></i>`;
  }
  return s + '</span>';
}
function paintEst() {
  const el = document.getElementById('svEst'), go = document.getElementById('svGo'); if (!el) return;
  const e = SV.est;
  if (!e || e.busy) { el.innerHTML = '<span class="muted">Sizing the game tree…</span>'; if (go) go.disabled = true; return; }
  if (e.errs) { el.innerHTML = `<span class="sv-err">${esc(e.errs[0])}</span>`; if (go) go.disabled = true; return; }
  const big = e.mb > MEM_LIMIT, warn = e.mb > MEM_LIMIT * 0.45;
  el.innerHTML = `<span>${e.hands[1]} vs ${e.hands[0]} combos · ${e.actionNodes} decision points · about <b>${e.mb >= 1000 ? (e.mb / 1024).toFixed(1) + ' GB' : e.mb + ' MB'}</b></span>${big ? `<span class="sv-err">Too big for ${MOBILE ? 'a phone' : 'the browser'}. Use fewer bet sizes, a later street or narrower ranges.</span>` : warn ? `<span class="sv-warn">Large tree: this can take several minutes${MOBILE ? ' and may run out of memory on a phone' : ''}.</span>` : ''}`;
  if (go) go.disabled = big;
}
function paintProg() {
  const el = document.getElementById('svProg'); if (!el || !SV.prog) return;
  const p = SV.prog, max = +SV.cfg.maxIter || 200, tgt = +SV.cfg.accuracy || 0.5;
  const pct = SV.stage === 'solving' ? Math.min(100, p.iter / max * 100) : 100;
  const sec = Math.round((p.ms || 0) / 1000);
  el.innerHTML = `<div class="sv-bar"><i style="width:${pct}%"></i></div><div class="sv-pl"><span>${SV.stage === 'solving' ? (p.iter ? 'Iteration ' + p.iter : 'Building tree…') : 'Solved · ' + p.iter + ' iterations'}</span><span>${p.expl != null ? 'accuracy ' + p.expl.toFixed(2) + '% of pot' + (SV.stage !== 'solving' ? (p.expl <= tgt ? ' ✓' : '') : ' → ' + tgt + '%') : ''}</span><span>${sec >= 60 ? Math.floor(sec / 60) + 'm ' + (sec % 60) + 's' : sec + 's'}${p.threads > 1 ? ' · ' + p.threads + ' threads' : ''}${p.mb ? ' · ' + p.mb + ' MB' : ''}</span></div>`;
}

/* ---------------- result browser ---------------- */
function resultHTML(h) {
  if (SV.stage === 'solving' || !SV.node) return `<div class="sv-wait"><p><b>Solving…</b></p><p class="muted">Counterfactual regret minimisation runs in the background. The result appears here when it reaches the target accuracy or the iteration limit. Keep this screen open.</p></div>`;
  const n = SV.node, c = SV.cfg;
  let s = crumbs();
  if (n.kind === 'chance') {
    const used = new Set(n.board);
    const nextIdx = n.board.length, real = h.board.filter(Boolean).map(cardTxt)[nextIdx];
    s += `<div class="sec"><div class="lbl">Deal the ${n.board.length === 3 ? 'turn' : 'river'} <span>pot ${fmt(n.pot / U)}bb</span></div>`;
    if (real && !used.has(real)) s += `<button class="list-btn" data-a="sv-deal" data-v="${real}" style="margin-bottom:8px"><span>Use the real ${n.board.length === 3 ? 'turn' : 'river'}<small>From this hand</small></span>${cards([real], 'xs')}</button>`;
    s += `<div class="sv-deck">${'shdc'.split('').map(u => 'AKQJT98765432'.split('').map(r => { const cd = r + u; return `<button class="sv-dc" data-a="sv-deal" data-v="${cd}" ${used.has(cd) ? 'disabled' : ''} aria-label="${cd}">${card(cd)}</button>`; }).join('')).join('')}</div></div>`;
    return s;
  }
  if (n.kind === 'fold' || n.kind === 'showdown') {
    s += `<div class="sv-end"><b>${n.kind === 'fold' ? `${posOf(1 - n.winner)} folds. ${posOf(n.winner)} wins ${fmt(n.pot / U)}bb.` : `Showdown for ${fmt(n.pot / U)}bb.`}</b><button class="txt-btn" data-a="sv-up">Go back a step</button></div>`;
    return s;
  }
  const cols = actColors(n), hs = n.hands, tw = hs.reduce((t, x) => t + x.w, 0) || 1;
  const freq = n.actions.map((_, a) => hs.reduce((t, x) => t + x.w * x.strat[a], 0) / tw);
  const evAvg = hs.reduce((t, x) => t + (x.ev != null ? x.w * x.ev : 0), 0) / tw, eqAvg = hs.reduce((t, x) => t + (x.eq != null ? x.w * x.eq : 0), 0) / tw;
  s += `<div class="sv-node"><div class="sv-who"><b>${esc(posOf(n.player))}</b> <span>${who(n.player)} to act</span><span class="r">pot ${fmt(n.pot / U)}bb · ${Math.round(tw)} combos · EV ${fmt(evAvg / U)}bb · equity ${Math.round(eqAvg * 100)}%</span></div>
    <div class="sv-freq">${n.actions.map((a, i) => `<i style="width:${freq[i] * 100}%;background:${cols[i]}"></i>`).join('')}</div>
    <div class="sv-acts">${n.actions.map((a, i) => `<button class="sv-act" data-a="sv-go" data-v="${i}"><i style="background:${cols[i]}"></i><span>${actLabel(a, n)}</span><b>${Math.round(freq[i] * 100)}%</b></button>`).join('')}</div></div>`;
  // hero's hand
  const hc = heroCombo();
  if (hc && heroSide() === n.player) {
    const x = hs.find(z => z.c1 === hc[0] && z.c2 === hc[1]);
    s += x && x.w > 0.0005 ? `<div class="sec"><div class="lbl">Your hand</div>${comboRow(x, n, cols)}</div>` : `<div class="sv-hint" style="margin-top:12px">Your hand ${cards(h.hero, 'xs')} isn’t in this range at this point.</div>`;
  }
  s += `<div class="sec"><div class="lbl">${who(n.player)} range <span class="seg sv-mode">${['strategy', 'ev', 'equity'].map(m => `<button class="${SV.mode === m ? 'on' : ''}" data-a="sv-mode" data-v="${m}">${m === 'ev' ? 'EV' : m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</span></div>${gridHTML(n, cols)}</div>`;
  if (SV.sel) s += cellDetail(n, cols);
  return s;
}
function crumbs() {
  const c = SV.cfg; let out = [`<button class="sv-cr" data-a="sv-crumb" data-v="0">${STREET[c.street]} ${cards(c.board, 'xs')}</button>`];
  // replay the path to label each step
  const steps = SV.pathLabels || [];
  steps.forEach((lab, k) => out.push(`<button class="sv-cr" data-a="sv-crumb" data-v="${k + 1}">${lab}</button>`));
  return `<div class="sv-crumbs">${out.join('<span class="sv-sep">›</span>')}</div>`;
}
function cellStats(n, i, j) {
  const cs = new Set(PS.cellCombos(i, j).map(([x, y]) => x * 52 + y));
  const xs = n.hands.filter(x => cs.has(x.c1 * 52 + x.c2) && x.w > 0.0005);
  const tw = xs.reduce((t, x) => t + x.w, 0);
  if (!tw) return null;
  return { xs, tw, strat: n.actions.map((_, a) => xs.reduce((t, x) => t + x.w * x.strat[a], 0) / tw), ev: xs.reduce((t, x) => t + x.w * (x.ev || 0), 0) / tw, eq: xs.reduce((t, x) => t + x.w * (x.eq || 0), 0) / tw, frac: tw / PS.cellCombos(i, j).length };
}
function gridHTML(n, cols) {
  let s = '<div class="sv-grid13">';
  const stats = [], evs = [];
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) { const st = cellStats(n, i, j); stats.push(st); if (st) evs.push(st.ev); }
  const mx = Math.max(1, ...evs.map(Math.abs));
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const st = stats[i * 13 + j], name = PS.cellName(i, j), sel = SV.sel && SV.sel[0] === i && SV.sel[1] === j;
    let bg = '';
    if (st) {
      if (SV.mode === 'strategy') { let acc = 0; bg = 'linear-gradient(to right,' + st.strat.map((f, a) => { const a0 = acc; acc += f * 100; return `${cols[a]} ${a0}% ${acc}%`; }).join(',') + ')'; }
      else if (SV.mode === 'ev') { const t = Math.max(-1, Math.min(1, st.ev / mx)); bg = t >= 0 ? `color-mix(in srgb,#3E9E68 ${Math.round(20 + 80 * t)}%,var(--surface))` : `color-mix(in srgb,#D2432A ${Math.round(20 - 80 * t)}%,var(--surface))`; }
      else bg = `color-mix(in srgb,#3E9E68 ${Math.round(st.eq * 100)}%,#D2432A)`;
    }
    s += `<button class="sv-c ${st ? '' : 'nil'} ${sel ? 'sel' : ''}" data-a="sv-cell" data-v="${i},${j}" style="${st ? `background:${bg};--h:${Math.round(st.frac * 100)}%` : ''}" aria-label="${name}">${st && st.frac < 0.98 ? '<em></em>' : ''}<span>${name}</span></button>`;
  }
  return s + '</div><div class="sv-legend">' + (SV.mode === 'strategy' ? n.actions.map((a, i) => `<span><i style="background:${cols[i]}"></i>${actPlain(a, n)}</span>`).join('') : SV.mode === 'ev' ? '<span>Green: wins chips from here · red: loses</span>' : '<span>Equity against the other range at this point (green is higher)</span>') + '<span class="muted">Faded top: only part of the class is in range</span></div>';
}
function comboRow(x, n, cols) {
  return `<div class="sv-row">${comboHTML(x.h)}<span class="sv-rbar">${x.strat.map((f, a) => `<i style="width:${f * 100}%;background:${cols[a]}"></i>`).join('')}</span><span class="sv-rnum">${x.strat.map((f, a) => f >= 0.005 ? `<b style="color:${cols[a]}">${actPlain(n.actions[a], n).split(' ')[0]} ${Math.round(f * 100)}%</b>` : '').join(' ')}</span><span class="sv-rev">EV ${x.ev != null ? fmt(x.ev / U) : '–'} · Eq ${x.eq != null ? Math.round(x.eq * 100) + '%' : '–'}${x.w < 0.995 ? ` · ${Math.round(x.w * 100)}% in range` : ''}</span>
    <details class="sv-evs"><summary>EV of each action</summary>${n.actions.map((a, i) => `<span>${actPlain(a, n)}: <b>${x.evs[i] != null ? fmt(x.evs[i] / U) + 'bb' : '–'}</b></span>`).join('')}</details></div>`;
}
function cellDetail(n, cols) {
  const [i, j] = SV.sel, st = cellStats(n, i, j);
  if (!st) return `<div class="sec"><div class="lbl">${PS.cellName(i, j)}</div><p class="muted">Not in this range at this point.</p></div>`;
  return `<div class="sec" id="svCell"><div class="lbl">${PS.cellName(i, j)} <span>${st.tw.toFixed(1)} combos · EV ${fmt(st.ev / U)}bb · equity ${Math.round(st.eq * 100)}%</span></div><div class="sv-rows">${st.xs.sort((a, b) => (b.ev || 0) - (a.ev || 0)).map(x => comboRow(x, n, cols)).join('')}</div></div>`;
}

/* ---------------- range editor ---------------- */
function rangeModal(side) {
  SV.editing = side; renderRangeModal();
}
function renderRangeModal() {
  const side = SV.editing, c = SV.cfg, txt = side === 'oop' ? c.oopRange : c.ipRange, pr = PS.parseRange(txt);
  let g = '<div class="sv-grid13 sv-edit">';
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const cs = PS.cellCombos(i, j); let t = 0; for (const [x, y] of cs) t += pr.w[x * 52 + y]; t /= cs.length;
    g += `<button class="sv-c ${t ? 'in' : 'nil'}" data-a="sv-paint" data-v="${i},${j}" style="--w:${Math.round(t * 100)}%"><span>${PS.cellName(i, j)}</span>${t && t < 0.999 ? `<small>${Math.round(t * 100)}</small>` : ''}</button>`;
  }
  g += '</div>';
  const all = PS.rangeCombos(pr.w, 0);
  openModal(`<h3>${side.toUpperCase()} range · ${esc(side === 'oop' ? c.oop : c.ip)}</h3>
    <p class="muted" style="margin:0 0 8px">${Math.round(all.t)} combos (${(all.t / 13.26).toFixed(1)}%). Tap a hand to set it to the chosen weight.</p>
    <div class="seg" style="margin-bottom:8px">${[1, 0.75, 0.5, 0.25, 0].map(b => `<button class="${SV.brush === b ? 'on' : ''}" data-a="sv-brush" data-v="${b}">${b ? Math.round(b * 100) + '%' : 'Remove'}</button>`).join('')}</div>
    ${g}
    <label class="sv-tl">Range text <span>TexasSolver / PioSOLVER format, e.g. AA,KK:0.5,ATs+,KQo</span><textarea id="svRangeTxt" spellcheck="false" autocapitalize="off">${esc(txt)}</textarea></label>
    ${pr.errors.length ? `<div class="sv-err">Couldn’t read: ${esc(pr.errors.join(', '))}</div>` : ''}
    <div class="row" style="margin-top:10px"><button class="big ghost" data-a="sv-rclear">Clear</button><button class="big primary" data-a="sv-rdone">Done</button></div>`);
}
function markCustom() { if (SV.cfg.tree === 'custom') return; SV.cfg.tree = 'custom'; document.querySelectorAll('[data-a="sv-tree"]').forEach(b => b.classList.remove('on')); }
function setRange(side, txt) { if (side === 'oop') SV.cfg.oopRange = txt; else SV.cfg.ipRange = txt; }

/* ---------------- actions ---------------- */
async function labelPath(path) {
  const labels = []; let cur = [];
  for (const step of path) {
    const m = await call({ cmd: 'query', path: cur });
    const n = m.res;
    if (n.kind === 'action') labels.push(`${who(n.player)} ${actPlain(n.actions[+step], n).toLowerCase()}`);
    else labels.push(`${n.board.length === 3 ? 'Turn' : 'River'} ${card(step)}`);
    cur = cur.concat([step]);
  }
  return labels;
}
async function navigate(path) { SV.pathLabels = await labelPath(path); await goPath(path); window.scrollTo(0, 0); }
Object.assign(A, {
  'solve': v => { open(v || ui.openId); view = 'solve'; render(); window.scrollTo(0, 0); },
  'sv-back': () => { if (SV && SV.stage === 'solving') worker().post({ cmd: 'stop' }); view = 'detail'; render(); window.scrollTo(0, 0); },
  'sv-setup': () => { if (SV.stage === 'solving') worker().post({ cmd: 'stop' }); SV.stage = 'setup'; rSolve(); estimateSoon(); },
  'sv-street': v => { const h = DB.hands.find(x => x.id == SV.hid); const st = +v; const fresh = spotFromHand(h, st); Object.assign(SV.cfg, { street: st, board: fresh.board.length === [0, 3, 4, 5][st] ? fresh.board : SV.cfg.board.slice(0, [0, 3, 4, 5][st]), pot: fresh.pot, stack: fresh.stack }); rSolve(); estimateSoon(); },
  'sv-preset': v => { const [side, k] = v.split(':'); setRange(side, k === 'open' ? openFor(side === 'oop' ? SV.cfg.oop : SV.cfg.ip) : P[k]); rSolve(); estimateSoon(); },
  'sv-range': v => rangeModal(v),
  'sv-brush': v => { SV.brush = +v; renderRangeModal(); },
  'sv-paint': v => {
    const [i, j] = v.split(',').map(Number), side = SV.editing, txt = side === 'oop' ? SV.cfg.oopRange : SV.cfg.ipRange;
    const w = PS.parseRange(txt).w; for (const [x, y] of PS.cellCombos(i, j)) w[x * 52 + y] = SV.brush;
    setRange(side, PS.rangeToText(w)); const sc = document.getElementById('sheet').scrollTop; renderRangeModal(); document.getElementById('sheet').scrollTop = sc;
  },
  'sv-rclear': () => { setRange(SV.editing, ''); renderRangeModal(); },
  'sv-rdone': () => { document.getElementById('modal').hidden = true; SV.editing = null; rSolve(); estimateSoon(); },
  'sv-tree': v => { Object.assign(SV.cfg, treeCfg(v)); rSolve(); estimateSoon(); },
  'sv-solve': () => startSolve(),
  'sv-stop': () => worker().post({ cmd: 'stop' }),
  'sv-go': v => navigate(SV.path.concat([+v])),
  'sv-deal': v => navigate(SV.path.concat([v])),
  'sv-up': () => navigate(SV.path.slice(0, -1)),
  'sv-crumb': v => navigate(SV.path.slice(0, +v)),
  'sv-mode': v => { SV.mode = v; rSolve(); },
  'sv-cell': v => { const [i, j] = v.split(',').map(Number); SV.sel = SV.sel && SV.sel[0] === i && SV.sel[1] === j ? null : [i, j]; rSolve(); const el = document.getElementById('svCell'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
});
document.addEventListener('input', e => {
  if (view !== 'solve' || !SV) return;
  const t = e.target;
  if (t.id === 'svRangeTxt') { setRange(SV.editing, t.value); return; }
  if (t.dataset.sz) { const [k, p, f] = t.dataset.sz.split('.'); SV.cfg.sizes[k][p][f] = t.value; markCustom(); estimateSoon(); return; }
  const k = t.dataset.sv; if (!k) return;
  const c = SV.cfg;
  if (k === 'board') { c.board = (t.value.replace(/10/g, 'T').match(/[2-9tjqka][cdhs]/gi) || []).map(x => x[0].toUpperCase() + x[1].toLowerCase()).slice(0, 5); const b = t.parentElement.querySelector('.cards'); if (b) b.outerHTML = cards(c.board.length ? c.board : [null, null, null], 'sm'); }
  else if (k === 'allin' || k === 'iso') c[k] = t.checked;
  else c[k] = num(t.value);
  if (k === 'raiseLimit') markCustom();
  estimateSoon();
});
document.addEventListener('change', e => { if (view === 'solve' && SV && e.target.id === 'svRangeTxt') renderRangeModal(); });
document.addEventListener('toggle', e => { if (!SV) return; if (e.target.id === 'svSizes') SV.sizesOpen = e.target.open; if (e.target.id === 'svAdv') SV.advOpen = e.target.open; }, true);

/* ---------------- styles ---------------- */
const css = `
.sv-note{margin-top:8px}
.sv-board{display:flex;align-items:center;gap:10px;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:8px 10px}
.sv-board input{border:0;padding:6px 4px;font-family:var(--f-mono);font-size:15px;min-width:0;flex:1;background:transparent}
.sv-hint{font-size:13px;color:var(--muted);margin-top:6px}
.sv-err{color:var(--bad);font-size:13.5px;font-weight:600}
.sv-warn{color:var(--accent);font-size:13.5px;font-weight:600}
.sv-mini{display:flex;align-items:center;gap:12px;width:100%;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px;text-align:left}
.sv-mg{display:grid;grid-template-columns:repeat(13,1fr);gap:1px;width:118px;flex:none}
.sv-mg i{aspect-ratio:1;background:var(--felt);border-radius:1px}
.sv-mini-cta{font-weight:600;color:var(--ink)}
.sv-presets{margin:8px 0 0}
.sv-sum{font-size:12px;color:var(--muted);font-weight:500;margin-left:6px;flex:1}
.sv-sizes{display:flex;flex-direction:column;gap:12px;margin-top:4px}
.sv-street b{font-family:var(--f-display);font-size:15px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.sv-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:4px}
.sv-grid label,.sv-tl{font-size:12px;color:var(--muted);font-weight:600;display:flex;flex-direction:column;gap:3px}
.sv-grid input{padding:8px 10px;font-family:var(--f-mono);font-size:14px}
.sv-tl{margin-top:10px}.sv-tl span{font-weight:400}
.sv-tl textarea{font-family:var(--f-mono);font-size:12px;min-height:80px}
.sv-check{display:flex;align-items:center;gap:8px;font-size:14px;margin-top:10px}
.sv-check input{width:auto}
.sv-credit{font-size:12px;color:var(--faint);margin-top:22px}
.sv-credit a{color:inherit}
.sv-est{display:flex;flex-direction:column;gap:2px;font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums}
.sv-est b{color:var(--ink)}
.sv-prog{font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums}
.sv-bar{height:6px;border-radius:3px;background:var(--surface-2);overflow:hidden;margin-bottom:6px}
.sv-bar i{display:block;height:100%;background:var(--felt);transition:width .3s}
.sv-pl{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.sv-wait{text-align:center;padding:40px 12px}
.sv-crumbs{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:4px 0 10px}
.sv-cr{font-size:13px;padding:4px 8px;border-radius:8px;background:var(--surface);border:1px solid var(--line);display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.sv-cr .cd{font-size:10px}
.sv-sep{color:var(--faint)}
.sv-node{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px}
.sv-who{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;font-size:14px;color:var(--muted)}
.sv-who b{font-family:var(--f-display);font-size:22px;color:var(--ink)}
.sv-who .r{flex-basis:100%;font-size:12.5px;font-variant-numeric:tabular-nums}
.sv-freq{display:flex;height:10px;border-radius:5px;overflow:hidden;margin:10px 0}
.sv-acts{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:6px}
.sv-act{display:flex;align-items:center;gap:8px;min-height:46px;padding:6px 10px;border-radius:10px;background:var(--surface-2);border:1px solid var(--line);text-align:left;font-weight:600;font-size:14.5px}
.sv-act i{width:10px;height:10px;border-radius:3px;flex:none}
.sv-act span{flex:1;line-height:1.1}
.sv-act small{display:block;font-size:11.5px;font-weight:500;color:var(--muted)}
.sv-act b{font-variant-numeric:tabular-nums}
.sv-mode{display:inline-grid;padding:2px;border-radius:9px;text-transform:none;letter-spacing:0}
.sv-mode button{height:28px;font-size:12.5px;padding:0 8px}
.sv-grid13{display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:1.5px;user-select:none}
.sv-c{position:relative;aspect-ratio:1;border-radius:3px;font-size:clamp(7px,2.3vw,11.5px);font-weight:700;color:#fff;display:flex;align-items:center;justify-content:center;padding:0;overflow:hidden;text-shadow:0 1px 1px rgba(0,0,0,.45);letter-spacing:-.02em}
.sv-c span{position:relative}
.sv-c.nil{background:var(--surface-2);color:var(--faint);text-shadow:none;font-weight:500}
.sv-c em{position:absolute;left:0;right:0;top:0;height:calc(100% - var(--h));background:var(--bg);opacity:.55}
.sv-c.sel{outline:2px solid var(--ink);outline-offset:1px;z-index:1}
.sv-edit .sv-c.in{background:linear-gradient(to top,var(--felt) var(--w),color-mix(in srgb,var(--felt) 25%,var(--surface-2)) var(--w))}
.sv-edit .sv-c small{position:absolute;bottom:0;right:2px;font-size:7px;opacity:.9}
.sv-legend{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:8px;font-size:12px;color:var(--muted)}
.sv-legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;vertical-align:-1px}
.sv-rows{display:flex;flex-direction:column;gap:6px}
.sv-row{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 10px;align-items:center;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:8px 10px}
.sv-row .sv-cmb{grid-row:span 3;font-size:13px}
.sv-rbar{display:flex;height:8px;border-radius:4px;overflow:hidden;background:var(--surface-2)}
.sv-rnum{font-size:12.5px;display:flex;flex-wrap:wrap;gap:2px 8px}
.sv-rev{font-size:12.5px;color:var(--muted);font-variant-numeric:tabular-nums}
.sv-evs{grid-column:1/-1;border:0;padding:0;background:none}
.sv-evs summary{min-height:28px;font-size:12.5px;color:var(--muted);font-weight:500}
.sv-evs span{display:inline-block;margin-right:12px;font-size:12.5px}
.sv-deck{display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:3px}
.sv-dc{padding:0;display:flex;justify-content:center;min-height:40px;align-items:center}
.sv-dc .cd{font-size:clamp(11px,3.3vw,16px)}
.sv-dc:disabled{opacity:.15}
.sv-end{display:flex;flex-direction:column;gap:10px;align-items:flex-start;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px}
`;
const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
window.rSolve = rSolve;
})();
