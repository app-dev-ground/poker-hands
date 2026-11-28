/*
 * Poker Hand Keeper: postflop solver engine.
 *
 * A JavaScript port of the solving core of TexasSolver by Xuefeng Huang (bupticybee),
 * https://github.com/bupticybee/TexasSolver, licensed under the GNU AGPL v3.
 * Ported parts: game tree building (GameTree, Rule, get_possible_bets), the discounted CFR
 * trainable (DiscountedCfrTrainable), the CFR solver (PCfrSolver: chance / action / showdown /
 * terminal utilities, suit isomorphism, exchange_color), best response / exploitability
 * (BestResponse) and the river range manager. The 7-card hand evaluator is new code.
 *
 * Copyright (C) 2020-2024 Xuefeng Huang and TexasSolver contributors (original C++ code)
 * Copyright (C) 2026 Poker Hand Keeper contributors (JavaScript port and changes)
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the
 * GNU Affero General Public License as published by the Free Software Foundation, either version 3
 * of the License, or (at your option) any later version. This program is distributed WITHOUT ANY
 * WARRANTY; see the LICENSE file in this repository for details.
 *
 * Changes from the original: single-threaded and runs in a Web Worker; cards are dealt as
 * numbers instead of 64-bit masks; the suit-isomorphism offset picks the first matching suit
 * (the original picks the last one, which drops runouts on monotone boards); isomorphism is
 * switched off when a range is not suit-symmetric; EVs are computed on demand from the average
 * strategy instead of being stored for every node.
 *
 * Player numbering follows TexasSolver: player 0 is IP, player 1 is OOP.
 * Cards are 0..51, card = (rank - 2) * 4 + suit, ranks 2..A, suits c d h s.
 */
(function (root) {
'use strict';

/* ------------------------------------------------------------------ cards */
const RANKS = '23456789TJQKA', SUITS = 'cdhs';
function cardInt(s) {
  if (!s || s.length < 2) return -1;
  const r = RANKS.indexOf(s[0].toUpperCase()), u = SUITS.indexOf(s[1].toLowerCase());
  return r < 0 || u < 0 ? -1 : r * 4 + u;
}
function cardStr(c) { return RANKS[c >> 2] + SUITS[c & 3]; }
const POW2 = []; for (let i = 0; i < 53; i++) POW2.push(Math.pow(2, i));
const hasCard = (board, c) => Math.floor(board / POW2[c]) % 2 === 1;
const addCard = (board, c) => hasCard(board, c) ? board : board + POW2[c];
function boardCount(board) { let n = 0; for (let c = 0; c < 52; c++) if (hasCard(board, c)) n++; return n; }
function boardCards(board) { const a = []; for (let c = 0; c < 52; c++) if (hasCard(board, c)) a.push(c); return a; }
function boardOf(cards) { let b = 0; for (const c of cards) b = addCard(b, c); return b; }

/* ------------------------------------------------- 7-card evaluator (new) */
const POP = new Uint8Array(8192); for (let i = 1; i < 8192; i++) POP[i] = POP[i >> 1] + (i & 1);
function straightHi(m) {
  const x = (m << 1) | ((m >> 12) & 1);
  for (let i = 13; i >= 4; i--) if (((x >> (i - 4)) & 31) === 31) return i - 1;
  return -1;
}
function kick(m, k) { let v = 0, n = 0; for (let r = 12; r >= 0 && n < k; r--) if ((m >> r) & 1) { v = (v << 4) | r; n++; } return v; }
const _cnt = new Int32Array(13);
/* returns a strength; higher is better */
function evaluate(cs, n) {
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, rm = 0;
  _cnt.fill(0);
  for (let k = 0; k < n; k++) {
    const c = cs[k], r = c >> 2, s = c & 3, b = 1 << r;
    _cnt[r]++; rm |= b;
    if (s === 0) s0 |= b; else if (s === 1) s1 |= b; else if (s === 2) s2 |= b; else s3 |= b;
  }
  const fm = POP[s0] >= 5 ? s0 : POP[s1] >= 5 ? s1 : POP[s2] >= 5 ? s2 : POP[s3] >= 5 ? s3 : -1;
  if (fm >= 0) { const sf = straightHi(fm); if (sf >= 0) return (8 << 20) | sf; }
  let quad = -1, t1 = -1, t2 = -1, p1 = -1, p2 = -1;
  for (let r = 12; r >= 0; r--) {
    const c = _cnt[r];
    if (c === 4) quad = r;
    else if (c === 3) { if (t1 < 0) t1 = r; else if (t2 < 0) t2 = r; }
    else if (c === 2) { if (p1 < 0) p1 = r; else if (p2 < 0) p2 = r; }
  }
  if (quad >= 0) return (7 << 20) | (quad << 4) | kick(rm & ~(1 << quad), 1);
  if (t1 >= 0 && (t2 >= 0 || p1 >= 0)) return (6 << 20) | (t1 << 4) | Math.max(t2, p1);
  if (fm >= 0) return (5 << 20) | kick(fm, 5);
  const st = straightHi(rm); if (st >= 0) return (4 << 20) | st;
  if (t1 >= 0) return (3 << 20) | (t1 << 8) | kick(rm & ~(1 << t1), 2);
  if (p1 >= 0 && p2 >= 0) return (2 << 20) | (p1 << 8) | (p2 << 4) | kick(rm & ~(1 << p1) & ~(1 << p2), 1);
  if (p1 >= 0) return (1 << 20) | (p1 << 12) | kick(rm & ~(1 << p1), 3);
  return kick(rm, 5);
}
const CATS = ['High card', 'Pair', 'Two pair', 'Trips', 'Straight', 'Flush', 'Full house', 'Quads', 'Straight flush'];
function category(v) { return CATS[v >> 20]; }

/* ------------------------------------------------------------------ ranges */
/* weights: Float32Array(52*52) indexed c1*52+c2 with c1<c2 */
const GRID = 'AKQJT98765432';
function rIdx(ch) { return RANKS.indexOf(ch.toUpperCase()); }
function classCombos(a, b, kind) { // a,b rank indexes 0..12; kind 'p' | 's' | 'o' | ''
  const out = [];
  for (let s1 = 0; s1 < 4; s1++) for (let s2 = 0; s2 < 4; s2++) {
    const c1 = a * 4 + s1, c2 = b * 4 + s2;
    if (a === b) { if (s2 <= s1) continue; }
    else if (kind === 's' && s1 !== s2) continue;
    else if (kind === 'o' && s1 === s2) continue;
    out.push(c1 < c2 ? [c1, c2] : [c2, c1]);
  }
  return out;
}
function parseRange(text) {
  const w = new Float32Array(2704), errors = [];
  const set = (a, b, k, v) => { for (const [x, y] of classCombos(a, b, k)) w[x * 52 + y] = v; };
  for (let tok of String(text || '').split(/[\s,;]+/)) {
    tok = tok.trim(); if (!tok) continue;
    let v = 1; const ci = tok.indexOf(':');
    if (ci >= 0) { v = parseFloat(tok.slice(ci + 1)); tok = tok.slice(0, ci); if (!isFinite(v)) { errors.push(tok); continue; } if (v > 1) v = v / 100; v = Math.max(0, Math.min(1, v)); }
    let m;
    if ((m = /^([2-9TJQKA][cdhs])([2-9TJQKA][cdhs])$/i.exec(tok))) {
      const x = cardInt(m[1]), y = cardInt(m[2]); if (x === y) { errors.push(tok); continue; }
      w[Math.min(x, y) * 52 + Math.max(x, y)] = v; continue;
    }
    if ((m = /^([2-9TJQKA])([2-9TJQKA])([so]?)\+$/i.exec(tok))) {
      const a = rIdx(m[1]), b = rIdx(m[2]), k = m[3].toLowerCase();
      if (a === b) { for (let r = a; r <= 12; r++) set(r, r, 'p', v); continue; }
      const hi = Math.max(a, b), lo = Math.min(a, b);
      for (let r = lo; r < hi; r++) set(hi, r, k, v); continue;
    }
    if ((m = /^([2-9TJQKA])([2-9TJQKA])([so]?)-([2-9TJQKA])([2-9TJQKA])([so]?)$/i.exec(tok))) {
      const a1 = rIdx(m[1]), b1 = rIdx(m[2]), a2 = rIdx(m[4]), b2 = rIdx(m[5]), k = m[3].toLowerCase();
      if (a1 === b1 && a2 === b2) { for (let r = Math.min(a1, a2); r <= Math.max(a1, a2); r++) set(r, r, 'p', v); continue; }
      if (a1 === a2) { for (let r = Math.min(b1, b2); r <= Math.max(b1, b2); r++) if (r !== a1) set(a1, r, k, v); continue; }
      errors.push(tok); continue;
    }
    if ((m = /^([2-9TJQKA])([2-9TJQKA])([so]?)$/i.exec(tok))) {
      const a = rIdx(m[1]), b = rIdx(m[2]), k = m[3].toLowerCase();
      if (a === b && k) { errors.push(tok); continue; }
      set(Math.max(a, b), Math.min(a, b), a === b ? 'p' : k, v); continue;
    }
    errors.push(tok);
  }
  return { w, errors };
}
/* 13x13 grid cell (i,j) on GRID order: i<j suited, i>j offsuit, i==j pair */
function cellCombos(i, j) {
  const a = 12 - i, b = 12 - j;
  if (i === j) return classCombos(a, a, 'p');
  return i < j ? classCombos(a, b, 's') : classCombos(b, a, 'o');
}
function cellName(i, j) { return i === j ? GRID[i] + GRID[i] : i < j ? GRID[i] + GRID[j] + 's' : GRID[j] + GRID[i] + 'o'; }
function comboCell(c1, c2) { // -> [i,j]
  const a = c1 >> 2, b = c2 >> 2, hi = Math.max(a, b), lo = Math.min(a, b), i = 12 - hi, j = 12 - lo;
  if (a === b) return [i, i];
  return (c1 & 3) === (c2 & 3) ? [i, j] : [j, i];
}
function fmtW(v) { return Math.abs(v - 1) < 1e-4 ? '' : ':' + (Math.round(v * 1000) / 1000); }
function rangeToText(w) {
  const out = [];
  const cellW = (i, j) => { const cs = cellCombos(i, j); const v = w[cs[0][0] * 52 + cs[0][1]]; for (const [x, y] of cs) if (Math.abs(w[x * 52 + y] - v) > 1e-4) return null; return v; };
  const runs = (cells, name) => {
    let k = 0;
    while (k < cells.length) {
      const v = cells[k].v;
      if (v === null) { for (const [x, y] of cellCombos(cells[k].i, cells[k].j)) if (w[x * 52 + y] > 0) out.push(cardStr(x) + cardStr(y) + fmtW(w[x * 52 + y])); k++; continue; }
      if (v <= 0) { k++; continue; }
      let e = k; while (e + 1 < cells.length && cells[e + 1].v !== null && Math.abs(cells[e + 1].v - v) < 1e-4) e++;
      out.push(name(k, e) + fmtW(v)); k = e + 1;
    }
  };
  const pairs = []; for (let i = 0; i < 13; i++) pairs.push({ i, j: i, v: cellW(i, i) });
  runs(pairs, (k, e) => k === e ? cellName(k, k) : k === 0 ? cellName(e, e) + '+' : cellName(e, e) + '-' + cellName(k, k));
  for (const kind of ['s', 'o']) for (let i = 0; i < 12; i++) {
    const cs = []; for (let j = i + 1; j < 13; j++) cs.push(kind === 's' ? { i, j, v: cellW(i, j) } : { i: j, j: i, v: cellW(j, i) });
    const nm = x => cellName(cs[x].i, cs[x].j);
    runs(cs, (k, e) => k === e ? nm(k) : k === 0 ? nm(e) + '+' : nm(k) + '-' + nm(e));
  }
  return out.join(',');
}
function rangeCombos(w, board) { let n = 0, t = 0; for (let x = 0; x < 52; x++) for (let y = x + 1; y < 52; y++) { const v = w[x * 52 + y]; if (v > 0 && !hasCard(board || 0, x) && !hasCard(board || 0, y)) { n++; t += v; } } return { n, t }; }

/* --------------------------------------------- game tree (port of GameTree) */
const ACTION = 0, CHANCE = 1, SHOWDOWN = 2, TERMINAL = 3;
function roundNearest(x, r) { return Math.round(x / r) * r; }
function getSettings(round, player, s) { // round 1 flop 2 turn 3 river; player 0 ip / 1 oop
  const st = ['', 'flop', 'turn', 'river'][round], who = player === 0 ? 'ip' : 'oop';
  return (s[st] && s[st][who]) || { bet: [], raise: [], donk: [], allin: false };
}
function getPossibleBets(node, player, nextPlayer, rule, betType) {
  const ss = getSettings(node.round, player, rule.settings);
  const from = betType === 'bet' ? ss.bet : betType === 'donk' ? (ss.donk || []) : ss.raise;
  const commit = p => p === 0 ? rule.ip : rule.oop;
  const pot = Math.max(rule.ip, rule.oop) * 2;
  let amounts = [];
  for (const b of from) {
    let amount = roundNearest(b / 100 * pot, rule.bb);
    if (betType === 'raise') amount += commit(nextPlayer) - commit(player);
    if (amount + commit(player) > rule.initialStack * rule.allinThreshold) amount = rule.stack - commit(player);
    const left = rule.stack - commit(player);
    if (amount < left && amount > 0) amounts.push(amount);
    else if (amount === left) amounts.push(amount);
    else if (amount > left) amounts.push(left);
  }
  if (ss.allin) amounts.push(rule.stack - commit(player));
  amounts = amounts.filter(v => v > 0).map(v => Math.trunc(v));
  const gap = commit(nextPlayer) - commit(player);
  amounts = amounts.filter(v => v >= gap * 2);
  const out = [];
  for (const v of amounts) if (v > gap && v <= rule.stack - commit(player) && out.indexOf(v) < 0) out.push(v);
  return out;
}
function mkAction(player, round, pot, parent) { return { type: ACTION, player, round, pot, parent, actions: [], children: [], tr: null }; }
function mkShowdown(rule, round, parent) {
  const p1 = rule.ip, p2 = rule.oop;
  return { type: SHOWDOWN, round, pot: p1 + p2, parent, pay: [[p2, -p2], [-p1, p1]] };
}
function buildChance(node, rule, cnt) {
  const next = Object.assign({}, rule);
  let child;
  if (rule.oop === rule.ip && rule.oop === rule.stack) {
    if (rule.round >= 3) child = mkShowdown(rule, rule.round, node);
    else { next.round += 1; child = { type: CHANCE, round: rule.round + 1, pot: rule.ip + rule.oop, parent: node, child: null, donk: false }; }
  } else child = mkAction(1, rule.round, rule.ip + rule.oop, node);
  build(child, next, 'begin', 0, 0, cnt);
  node.child = child;
}
function build(node, rule, last, checks, raises, cnt) {
  if (node.type === CHANCE) { cnt.chance++; return buildChance(node, rule, cnt); }
  if (node.type !== ACTION) { cnt.terminal++; return; }
  cnt.action++;
  if (cnt.action > cnt.limit) throw new Error('TREE_TOO_BIG');
  const player = node.player, nextPlayer = 1 - player;
  const poss = { roundbegin: ['check', 'bet'], begin: ['check', 'bet'], bet: ['call', 'raise', 'fold'], raise: ['call', 'raise', 'fold'], check: ['check', 'raise', 'bet'], fold: [], call: ['check', 'raise'] }[last];
  for (const a of poss) {
    if (a === 'check') {
      const nr = Object.assign({}, rule); let nn;
      if ((last === 'call' && node.parent && !node.parent.parent) || checks >= 1) {
        if (rule.round === 3) nn = mkShowdown(rule, rule.round, node);
        else { nr.round += 1; nn = { type: CHANCE, round: rule.round + 1, pot: rule.ip + rule.oop, parent: node, child: null, donk: false }; }
      } else nn = mkAction(nextPlayer, rule.round, rule.ip + rule.oop, node);
      build(nn, nr, 'check', checks + 1, 0, cnt);
      node.actions.push({ t: 'CHECK', amt: -1 }); node.children.push(nn);
    } else if (a === 'bet') {
      let bt = 'bet';
      if (node.player === 1 && node.parent && node.parent.type === CHANCE && node.parent.donk) bt = 'donk';
      for (const size of getPossibleBets(node, player, nextPlayer, rule, bt)) {
        const nr = Object.assign({}, rule);
        if (player === 0) nr.ip += size; else nr.oop += size;
        const nn = mkAction(nextPlayer, rule.round, rule.ip + rule.oop, node);
        build(nn, nr, 'bet', 0, 1, cnt);
        node.actions.push({ t: 'BET', amt: size }); node.children.push(nn);
      }
    } else if (a === 'call') {
      const nr = Object.assign({}, rule);
      if (player === 0) nr.ip += rule.oop - rule.ip; else nr.oop += rule.ip - rule.oop;
      let nn;
      if (!node.parent) nn = mkAction(nextPlayer, rule.round, nr.ip + nr.oop, node);
      else if (rule.round === 3) nn = mkShowdown(nr, rule.round, node);
      else { nr.round += 1; nn = { type: CHANCE, round: rule.round + 1, pot: nr.ip + nr.oop, parent: node, child: null, donk: player === 1 }; }
      build(nn, nr, 'call', 0, 0, cnt);
      node.actions.push({ t: 'CALL', amt: -1 }); node.children.push(nn);
    } else if (a === 'raise') {
      if (last === 'call') { if (!(node.parent && !node.parent.parent)) continue; }
      else if (last === 'check') { if (!(node.parent && !node.parent.parent && rule.round === 0)) continue; }
      if (raises >= rule.raiseLimit) continue;
      for (const size of getPossibleBets(node, player, nextPlayer, rule, 'raise')) {
        const nr = Object.assign({}, rule);
        if (player === 0) nr.ip += size; else nr.oop += size;
        const nn = mkAction(nextPlayer, rule.round, rule.ip + rule.oop, node);
        let rr = nn; while (rr.parent && rr.type !== CHANCE) rr = rr.parent;
        const commit = player === 0 ? nr.ip : nr.oop;
        const raiseTo = rr ? commit - rr.pot / 2 : size;
        build(nn, nr, 'raise', 0, raises + 1, cnt);
        node.actions.push({ t: 'RAISE', amt: raiseTo, add: size }); node.children.push(nn);
      }
    } else if (a === 'fold') {
      const payoffs = player === 0 ? [-rule.ip, rule.ip] : [rule.oop, -rule.oop];
      const nn = { type: TERMINAL, round: rule.round, pot: rule.ip + rule.oop, parent: node, payoffs, winner: nextPlayer };
      cnt.terminal++;
      node.actions.push({ t: 'FOLD', amt: -1 }); node.children.push(nn);
    }
  }
  if (!node.actions.length) throw new Error('action size is 0');
  const br = cnt.byRound[node.round] || (cnt.byRound[node.round] = { nodes: [0, 0], acts: [0, 0] });
  br.nodes[player]++; br.acts[player] += node.actions.length;
}
/* cfg: {pot, stack (effective, behind), round 1|2|3, raiseLimit, allinThreshold, settings} */
function buildTree(cfg, limit) {
  const half = cfg.pot / 2;
  const rule = { oop: half, ip: half, round: cfg.round, raiseLimit: cfg.raiseLimit, sb: 0.5, bb: 1, stack: cfg.stack + half, initialStack: cfg.stack + half, allinThreshold: cfg.allinThreshold, settings: cfg.settings };
  const root = mkAction(1, cfg.round, rule.ip + rule.oop, null);
  const cnt = { action: 0, chance: 0, terminal: 0, byRound: {}, limit: limit || 5e5 };
  build(root, rule, 'roundbegin', 0, 0, cnt);
  return { root, cnt };
}

/* ------------------------------- DiscountedCfrTrainable (port, Float32) */
const ALPHA = 1.5, BETA = 0.5, GAMMA = 2, THETA = 0.9;
class Trainable {
  constructor(nA, n) {
    this.nA = nA; this.n = n;
    this.r = new Float32Array(nA * n);    // r_plus
    this.rs = new Float32Array(n);        // r_plus_sum
    this.cum = new Float32Array(nA * n);  // cum_r_plus
    this.fresh = true;
  }
  current(out) {
    const { nA, n, r, rs } = this; const s = out || new Float32Array(nA * n);
    if (this.fresh) { s.fill(1 / nA); return s; }
    for (let a = 0; a < nA; a++) for (let i = 0; i < n; i++) { const k = a * n + i; s[k] = rs[i] !== 0 ? Math.max(0, r[k]) / rs[i] : 1 / nA; }
    return s;
  }
  average() {
    const { nA, n, cum } = this, s = new Float32Array(nA * n);
    for (let i = 0; i < n; i++) {
      let t = 0; for (let a = 0; a < nA; a++) t += cum[a * n + i];
      for (let a = 0; a < nA; a++) s[a * n + i] = t ? cum[a * n + i] / t : 1 / nA;
    }
    return s;
  }
  update(regrets, it, scratch) {
    const { nA, n, r, rs, cum } = this;
    let ac = Math.pow(it, ALPHA); ac = ac / (1 + ac);
    rs.fill(0);
    for (let a = 0; a < nA; a++) for (let i = 0; i < n; i++) {
      const k = a * n + i; let v = regrets[k] + r[k];
      v *= v > 0 ? ac : BETA; r[k] = v; if (v > 0) rs[i] += v;
    }
    this.fresh = false;
    const cur = this.current(scratch), sc = Math.pow(it / (it + 1), GAMMA);
    for (let k = 0; k < nA * n; k++) cum[k] = cum[k] * THETA + cur[k] * sc;
  }
  bytes() { return (this.r.length * 2 + this.rs.length) * 4; }
}

/* 16-bit variant for river nodes, like TexasSolver's half-float option (use_halffloats):
   regrets and strategy sums are stored as integers with one scale per node, halving memory. */
class TrainableQ {
  constructor(nA, n) {
    this.nA = nA; this.n = n;
    this.r = new Int16Array(nA * n); this.rScale = 0;
    this.cum = new Uint16Array(nA * n); this.cScale = 0;
    this.fresh = true;
  }
  current(out) {
    const { nA, n, r } = this, s = out || new Float32Array(nA * n);
    if (this.fresh) { s.fill(1 / nA); return s; }
    for (let i = 0; i < n; i++) {
      let t = 0; for (let a = 0; a < nA; a++) { const v = r[a * n + i]; if (v > 0) t += v; }
      for (let a = 0; a < nA; a++) { const k = a * n + i, v = r[k]; s[k] = t > 0 ? (v > 0 ? v / t : 0) : 1 / nA; }
    }
    return s;
  }
  average() {
    const { nA, n, cum } = this, s = new Float32Array(nA * n);
    for (let i = 0; i < n; i++) {
      let t = 0; for (let a = 0; a < nA; a++) t += cum[a * n + i];
      for (let a = 0; a < nA; a++) s[a * n + i] = t ? cum[a * n + i] / t : 1 / nA;
    }
    return s;
  }
  update(regrets, it, scratch) {
    const { nA, n, r, cum } = this, len = nA * n;
    let ac = Math.pow(it, ALPHA); ac = ac / (1 + ac);
    const tmp = TMPQ.length >= len ? TMPQ : (TMPQ = new Float32Array(len * 2));
    let mx = 0;
    for (let k = 0; k < len; k++) { let v = regrets[k] + r[k] * this.rScale; v *= v > 0 ? ac : BETA; tmp[k] = v; const a = v < 0 ? -v : v; if (a > mx) mx = a; }
    this.rScale = mx / 32767;
    const inv = mx > 0 ? 32767 / mx : 0;
    for (let k = 0; k < len; k++) r[k] = Math.round(tmp[k] * inv);
    this.fresh = false;
    const cur = this.current(scratch), sc = Math.pow(it / (it + 1), GAMMA);
    let cm = 0;
    for (let k = 0; k < len; k++) { const v = cum[k] * this.cScale * THETA + cur[k] * sc; tmp[k] = v; if (v > cm) cm = v; }
    this.cScale = cm / 65535;
    const ci = cm > 0 ? 65535 / cm : 0;
    for (let k = 0; k < len; k++) cum[k] = Math.round(tmp[k] * ci);
  }
  bytes() { return this.r.length * 4 + 64; }
}
let TMPQ = new Float32Array(4096);

/* ------------------------------------------------- the solver (PCfrSolver) */
class Solver {
  /* spot: {board:[cards], pot, stack, ranges:[ipWeights, oopWeights] (Float32Array 2704), tree cfg} */
  constructor(spot) {
    this.board = boardOf(spot.board);
    this.boardN = spot.board.length;
    this.pot = spot.pot;
    this.ranges = [0, 1].map(p => {
      const w = spot.ranges[p], hs = [];
      for (let x = 0; x < 52; x++) for (let y = x + 1; y < 52; y++) { const v = w[x * 52 + y]; if (v > 0 && !hasCard(this.board, x) && !hasCard(this.board, y)) hs.push({ c1: x, c2: y, w: v }); }
      return hs;
    });
    if (!this.ranges[0].length || !this.ranges[1].length) throw new Error('EMPTY_RANGE');
    this.n = this.ranges.map(r => r.length);
    this.c1 = this.ranges.map(r => Uint8Array.from(r, h => h.c1));
    this.c2 = this.ranges.map(r => Uint8Array.from(r, h => h.c2));
    this.idx = this.ranges.map(r => { const m = new Int32Array(2704).fill(-1); r.forEach((h, i) => { m[h.c1 * 52 + h.c2] = i; }); return m; });
    this.other = [0, 1].map(p => Int32Array.from(this.ranges[p], h => this.idx[1 - p][h.c1 * 52 + h.c2]));
    this.withCard = [0, 1].map(p => { const L = Array.from({ length: 52 }, () => []); this.ranges[p].forEach((h, i) => { L[h.c1].push(i); L[h.c2].push(i); }); return L.map(a => Int32Array.from(a)); });
    this.river = [new Map(), new Map()];
    const { root, cnt } = buildTree(spot.tree, spot.nodeLimit);
    this.root = root; this.cnt = cnt;
    this.iter = 0;
    this.iso = spot.isomorphism !== false && this.symmetric();
    this.isoOffset = this.findIsomorphisms();
    this.trainableBytes = 0;
    this.pool = new Map();
    this.helpers = null;
    this.compress = spot.compress !== false && spot.tree.round < 3;
    this.indexNodes();
  }
  /* number every node the same way in every worker; the first chance nodes below the root
     street are where work is split between helper workers (like TexasSolver's split_round) */
  indexNodes() {
    this.nodes = []; this.splits = [];
    const walk = (n, under) => {
      n.id = this.nodes.length; this.nodes.push(n);
      if (n.type === CHANCE) { if (!under) { n.split = true; this.splits.push(n); } walk(n.child, true); }
      else if (n.type === ACTION) for (const c of n.children) walk(c, under);
    };
    walk(this.root, false);
  }
  /* is each range unchanged by swapping any two suits that are isomorphic on the board? */
  symmetric() {
    for (let p = 0; p < 2; p++) for (let s1 = 0; s1 < 4; s1++) for (let s2 = s1 + 1; s2 < 4; s2++) {
      for (const h of this.ranges[p]) {
        const a = swapSuit(h.c1, s1, s2), b = swapSuit(h.c2, s1, s2);
        const j = this.idx[p][Math.min(a, b) * 52 + Math.max(a, b)];
        if (hasCard(this.board, a) || hasCard(this.board, b)) continue;
        if (j < 0 || Math.abs(this.ranges[p][j].w - h.w) > 1e-6) { this._asym = this._asym || {}; this._asym[s1 + '' + s2] = true; break; }
      }
    }
    return true; // per-pair asymmetry is handled in offsets()
  }
  offsets(board) {
    const hash = [0, 0, 0, 0];
    for (const c of boardCards(board)) hash[c & 3] |= 1 << (c >> 2);
    const off = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) {
      if (hash[i] === hash[j] && !(this._asym && this._asym[j + '' + i])) { off[i] = j - i; break; }
    }
    return off;
  }
  findIsomorphisms() {
    const t = [];
    t[0] = this.iso ? this.offsets(this.board) : [0, 0, 0, 0];
    for (let c = 0; c < 52; c++) t[c + 1] = this.iso && !hasCard(this.board, c) ? this.offsets(addCard(this.board, c)) : [0, 0, 0, 0];
    return t;
  }
  isoOff(deal, suit) { const r = this.isoOffset[deal]; return r ? r[suit] : 0; }
  swapMap(p, s1, s2) {
    this._sw = this._sw || {}; const key = p + ':' + s1 + s2;
    if (this._sw[key]) return this._sw[key];
    const m = new Int32Array(this.n[p]);
    this.ranges[p].forEach((h, i) => { const a = swapSuit(h.c1, s1, s2), b = swapSuit(h.c2, s1, s2); const j = this.idx[p][Math.min(a, b) * 52 + Math.max(a, b)]; m[i] = j < 0 ? i : j; });
    return (this._sw[key] = m);
  }
  get(len) { const st = this.pool.get(len); return st && st.length ? st.pop() : new Float32Array(len); }
  put(a) { if (!a) return; let st = this.pool.get(a.length); if (!st) this.pool.set(a.length, st = []); if (st.length < 4096) st.push(a); }
  exchange(v, p, s1, s2) { const m = this.swapMap(p, s1, s2), o = this.get(v.length); for (let i = 0; i < v.length; i++) o[i] = v[m[i]]; return o; }
  trainable(node, deal) {
    if (!node.tr) node.tr = new Map();
    let t = node.tr.get(deal);
    if (!t) { t = this.compress && node.round === 3 ? new TrainableQ(node.actions.length, this.n[node.player]) : new Trainable(node.actions.length, this.n[node.player]); node.tr.set(deal, t); this.trainableBytes += t.bytes(); }
    return t;
  }
  riverCombos(p, board) {
    const cache = this.river[p]; let rc = cache.get(board);
    if (rc) return rc;
    const bc = boardCards(board), cs = new Int32Array(7); for (let k = 0; k < 5; k++) cs[k] = bc[k];
    const list = [];
    for (let i = 0; i < this.n[p]; i++) {
      const a = this.c1[p][i], b = this.c2[p][i];
      if (hasCard(board, a) || hasCard(board, b)) continue;
      cs[5] = a; cs[6] = b; list.push({ i, rank: -evaluate(cs, 7) });
    }
    list.sort((x, y) => y.rank - x.rank);
    rc = { idx: Int32Array.from(list, x => x.i), rank: Int32Array.from(list, x => x.rank) };
    cache.set(board, rc); return rc;
  }
  static nextDeal(deal, card) { return deal === 0 ? card + 1 : 52 * (deal - 1) + card + 53; }

  /* ---- utilities ---- */
  cfr(p, node, reach, it, board, deal) {
    switch (node.type) {
      case ACTION: return this.actionUtility(p, node, reach, it, board, deal);
      case SHOWDOWN: return this.showdownUtility(p, node, reach, board);
      case TERMINAL: return this.terminalUtility(p, node, reach, board);
      default: return this.chanceUtility(p, node, reach, it, board, deal, (q, n, r, b, d) => this.cfr(q, n, r, it, b, d));
    }
  }
  chanceUtility(p, node, reach, it, board, deal, rec, both, subset) {
    const oppo = 1 - p, possible = 52 - boardCount(board) - 4;
    const out = this.get(this.n[p]), results = new Array(52); out.fill(0);
    for (let c = 0; c < 52; c++) {
      if (hasCard(board, c)) continue;
      if (this.isoOff(deal, c & 3) < 0) continue;
      if (subset && !subset[c]) continue;
      let nr;
      if (both) {
        nr = [0, 1].map(q => { const r = reach[q], o = this.get(r.length); for (let i = 0; i < r.length; i++) o[i] = r[i] / possible; for (const i of this.withCard[q][c]) o[i] = 0; return o; });
      } else {
        nr = this.get(this.n[oppo]); for (let i = 0; i < nr.length; i++) nr[i] = reach[i] / possible; for (const i of this.withCard[oppo][c]) nr[i] = 0;
      }
      results[c] = rec(p, node.child, nr, addCard(board, c), Solver.nextDeal(deal, c));
      if (both) { this.put(nr[0]); this.put(nr[1]); } else this.put(nr);
    }
    for (let c = 0; c < 52; c++) {
      if (hasCard(board, c)) continue;
      const off = this.isoOff(deal, c & 3); let u;
      if (off < 0) { const src = results[c + off]; if (!src) continue; u = this.exchange(src, p, c & 3, (c & 3) + off); }
      else u = results[c];
      if (!u) continue;
      for (const i of this.withCard[p][c]) u[i] = 0;
      for (let i = 0; i < out.length; i++) out[i] += u[i];
      if (off < 0) this.put(u);
    }
    for (let c = 0; c < 52; c++) if (results[c]) this.put(results[c]);
    return out;
  }
  actionUtility(p, node, reach, it, board, deal) {
    const np = node.player, nA = node.actions.length, nn = this.n[np], tr = this.trainable(node, deal);
    const cur = tr.current(this.get(nA * nn)), payoffs = this.get(this.n[p]), all = new Array(nA); payoffs.fill(0);
    for (let a = 0; a < nA; a++) {
      if (np !== p) {
        const r2 = this.get(reach.length), off = a * nn;
        for (let i = 0; i < r2.length; i++) r2[i] = reach[i] * cur[off + i];
        all[a] = this.cfr(p, node.children[a], r2, it, board, deal);
        this.put(r2);
      } else all[a] = this.cfr(p, node.children[a], reach, it, board, deal);
    }
    for (let a = 0; a < nA; a++) {
      const u = all[a];
      if (np === p) { const off = a * nn; for (let i = 0; i < u.length; i++) payoffs[i] += cur[off + i] * u[i]; }
      else for (let i = 0; i < u.length; i++) payoffs[i] += u[i];
    }
    if (np === p) {
      const reg = this.get(nA * nn);
      for (let a = 0; a < nA; a++) { const u = all[a], off = a * nn; for (let i = 0; i < nn; i++) reg[off + i] = u[i] - payoffs[i]; }
      tr.update(reg, it + 1, cur);
      this.put(reg);
    }
    this.put(cur); for (let a = 0; a < nA; a++) this.put(all[a]);
    return payoffs;
  }
  showdownUtility(p, node, reach, board) {
    const oppo = 1 - p, win = node.pay[p][p], lose = node.pay[oppo][p];
    const P = this.riverCombos(p, board), O = this.riverCombos(oppo, board);
    const pc1 = this.c1[p], pc2 = this.c2[p], oc1 = this.c1[oppo], oc2 = this.c2[oppo];
    const out = this.get(this.n[p]), cs = SCR52; cs.fill(0); out.fill(0);
    const Pi = P.idx, Pr = P.rank, Oi = O.idx, Or = O.rank, nP = Pi.length, nO = Oi.length;
    let sum = 0, j = 0;
    for (let k = 0; k < nP; k++) {
      const pr = Pr[k];
      while (j < nO && pr < Or[j]) { const oi = Oi[j], v = reach[oi]; sum += v; cs[oc1[oi]] += v; cs[oc2[oi]] += v; j++; }
      const i = Pi[k]; out[i] = (sum - cs[pc1[i]] - cs[pc2[i]]) * win;
    }
    sum = 0; cs.fill(0); j = nO - 1;
    for (let k = nP - 1; k >= 0; k--) {
      const pr = Pr[k];
      while (j >= 0 && pr > Or[j]) { const oi = Oi[j], v = reach[oi]; sum += v; cs[oc1[oi]] += v; cs[oc2[oi]] += v; j--; }
      const i = Pi[k]; out[i] += (sum - cs[pc1[i]] - cs[pc2[i]]) * lose;
    }
    return out;
  }
  /* hands that clash with the board get garbage here; chance nodes zero them on the way up */
  terminalUtility(p, node, reach, board) {
    const oppo = 1 - p, pay = node.payoffs[p], oc1 = this.c1[oppo], oc2 = this.c2[oppo];
    const cs = SCR52; cs.fill(0); let sum = 0;
    for (let i = 0; i < reach.length; i++) { const v = reach[i]; sum += v; cs[oc1[i]] += v; cs[oc2[i]] += v; }
    const n = this.n[p], out = this.get(n), pc1 = this.c1[p], pc2 = this.c2[p], ot = this.other[p];
    for (let i = 0; i < n; i++) { const o = ot[i]; out[i] = pay * (sum - cs[pc1[i]] - cs[pc2[i]] + (o >= 0 ? reach[o] : 0)); }
    return out;
  }
  initialReach(p) { return Float32Array.from(this.ranges[p], h => h.w); }
  iterate() {
    const it = this.iter;
    for (let p = 0; p < 2; p++) this.cfr(p, this.root, this.initialReach(1 - p), it, this.board, 0);
    this.iter++;
  }

  /* ---- best response / evaluation (port of BestResponse) ---- */
  br(node, p, reach, board, deal, mode) { // mode 'br' = best response, 'ev' = play the average strategy
    switch (node.type) {
      case ACTION: {
        if (node.player === p && mode === 'br') {
          let best = null;
          for (const ch of node.children) { const v = this.br(ch, p, reach, board, deal, mode); if (!best) best = v; else { for (let i = 0; i < v.length; i++) if (v[i] > best[i]) best[i] = v[i]; this.put(v); } }
          return best;
        }
        const np = node.player, nn = this.n[np], st = this.trainable(node, deal).average(), out = this.get(this.n[p]); out.fill(0);
        for (let a = 0; a < node.children.length; a++) {
          const nr = [reach[0], reach[1]], r = this.get(nn), off = a * nn;
          for (let i = 0; i < nn; i++) r[i] = reach[np][i] * st[off + i];
          nr[np] = r;
          const v = this.br(node.children[a], p, nr, board, deal, mode);
          if (np === p) for (let i = 0; i < v.length; i++) out[i] += v[i] * st[off + i]; // ev mode: own strategy mix
          else for (let i = 0; i < v.length; i++) out[i] += v[i];
          this.put(v); this.put(r);
        }
        return out;
      }
      case SHOWDOWN: return this.showdownUtility(p, node, reach[1 - p], board);
      case TERMINAL: return this.terminalUtility(p, node, reach[1 - p], board);
      default: return this.chanceUtility(p, node, reach, 0, board, deal, (q, n, r, b, d) => this.br(n, q, r, b, d, mode), true);
    }
  }
  /* note: in 'ev' mode the player's own reach is not multiplied in, so values stay per-hand */
  relProbs(p) {
    const o = 1 - p, out = new Float64Array(this.n[p]), osum = new Float64Array(this.n[p]); let tot = 0;
    for (let i = 0; i < this.n[p]; i++) {
      const a = this.c1[p][i], b = this.c2[p][i]; let s = 0;
      for (let j = 0; j < this.n[o]; j++) { const x = this.c1[o][j], y = this.c2[o][j]; if (x === a || x === b || y === a || y === b) continue; s += this.ranges[o][j].w; }
      osum[i] = s; out[i] = s * this.ranges[p][i].w; tot += out[i];
    }
    for (let i = 0; i < out.length; i++) out[i] /= tot || 1;
    return { rel: out, osum };
  }
  exploitability() {
    const reach = [this.initialReach(0), this.initialReach(1)];
    let total = 0;
    this._rel = this._rel || [this.relProbs(0), this.relProbs(1)];
    for (let p = 0; p < 2; p++) {
      const v = this.br(this.root, p, reach, this.board, 0, 'br'), { rel, osum } = this._rel[p];
      let ev = 0; for (let i = 0; i < v.length; i++) if (osum[i] > 0) ev += v[i] * rel[i] / osum[i];
      total += ev;
    }
    return total / 2 / this.pot * 100;
  }

  /* ---- browsing results ---- */
  rootState() {
    return { node: this.root, board: this.board, deal: 0, perm: [0, 1, 2, 3], reach: [this.initialReach(0), this.initialReach(1)], commits: [this.pot / 2, this.pot / 2], realBoard: boardCards(this.board) };
  }
  /* the card used inside the tree for a dealt real card, plus the suit swap that maps to it */
  canonDeal(st, real) {
    let c = (real & ~3) | st.perm[real & 3], perm = st.perm;
    const off = this.isoOff(st.deal, c & 3);
    if (off < 0) { const s1 = c & 3, s2 = s1 + off; perm = perm.map(s => s === s1 ? s2 : s === s2 ? s1 : s); c = c + off; }
    return { c, perm };
  }
  canonCards(board, deal) { const a = []; for (let c = 0; c < 52; c++) if (!hasCard(board, c) && this.isoOff(deal, c & 3) >= 0) a.push(c); return a; }
  /* path: action indexes (numbers) and dealt cards ('Kd') from the root; stops early at a split
     chance node when helper workers hold the subtree below it */
  locate(path, st) {
    st = st || this.rootState();
    for (let k = 0; k < path.length; k++) {
      const step = path[k], node = st.node;
      if (node.type === ACTION) {
        const a = +step, np = node.player, nn = this.n[np], avg = this.trainable(node, st.deal).average();
        if (!(a >= 0 && a < node.children.length)) throw new Error('bad path');
        const r = st.reach[np]; for (let i = 0; i < nn; i++) r[i] *= avg[a * nn + i];
        const act = node.actions[a];
        if (act.t === 'BET' || act.t === 'RAISE') st.commits[np] += act.t === 'BET' ? act.amt : act.add;
        if (act.t === 'CALL') st.commits[np] = st.commits[1 - np];
        st.node = node.children[a];
      } else if (node.type === CHANCE) {
        const real = cardInt(step); if (real < 0 || st.realBoard.indexOf(real) >= 0) throw new Error('bad card');
        const { c, perm } = this.canonDeal(st, real);
        if (node.split && this.helpers) { st.fwd = { k: this.canonCards(st.board, st.deal).indexOf(c) % this.helpers.length, rest: path.slice(k) }; return st; }
        st.realBoard.push(real); st.perm = perm;
        const possible = 52 - boardCount(st.board) - 4;
        for (let q = 0; q < 2; q++) { const r = st.reach[q]; for (let i = 0; i < r.length; i++) r[i] /= possible; for (const i of this.withCard[q][c]) r[i] = 0; }
        st.board = addCard(st.board, c); st.deal = Solver.nextDeal(st.deal, c); st.node = node.child;
      } else throw new Error('bad path');
    }
    return st;
  }
  serial(st) { return { node: st.node.id, board: st.board, deal: st.deal, perm: st.perm, reach: st.reach, commits: st.commits, realBoard: st.realBoard }; }
  unserial(o) { return Object.assign({}, o, { node: this.nodes[o.node], reach: o.reach.map(r => Float32Array.from(r)) }); }
  /* map a real (displayed) hand index to the canonical-space index used inside the tree */
  canon(p, i, perm) {
    const h = this.ranges[p][i], a = (h.c1 & ~3) | perm[h.c1 & 3], b = (h.c2 & ~3) | perm[h.c2 & 3];
    return this.idx[p][Math.min(a, b) * 52 + Math.max(a, b)];
  }
  query(path) { const L = this.locate(path); return this.describe(L, L.node.type === ACTION ? L.node.children.map(ch => this.br(ch, L.node.player, L.reach, L.board, L.deal, 'ev')) : null); }
  queryFrom(state, rest) { const L = this.locate(rest, this.unserial(state)); return this.describe(L, L.node.type === ACTION ? L.node.children.map(ch => this.br(ch, L.node.player, L.reach, L.board, L.deal, 'ev')) : null); }
  async queryA(path) {
    const L = this.locate(path);
    if (L.fwd) return (await this.helpers[L.fwd.k]({ cmd: 'queryFrom', state: this.serial(L), rest: L.fwd.rest })).res;
    let evA = null;
    if (L.node.type === ACTION) { evA = []; for (const ch of L.node.children) evA.push(await this.brA(ch, L.node.player, L.reach, L.board, L.deal, 'ev')); }
    return this.describe(L, evA);
  }
  describe(L, evA) {
    const { node, board, reach, perm, commits } = L;
    const res = { kind: ['action', 'chance', 'showdown', 'fold'][node.type], pot: commits[0] + commits[1], commits: commits.slice(), board: L.realBoard.map(cardStr), round: node.round };
    if (node.type === CHANCE) return res;
    if (node.type === TERMINAL) { res.winner = node.winner; return res; }
    if (node.type !== ACTION) return res;
    const p = node.player, o = 1 - p, nn = this.n[p], nA = node.actions.length;
    const st = this.trainable(node, L.deal).average();
    res.player = p;
    res.actions = node.actions.map(a => ({ t: a.t, amt: a.amt, add: a.add }));
    const ro = reach[o], compat = compatSums(this, p, ro);
    const base = commits[p], eqv = this.equity(p, ro, board);
    const hands = [];
    for (let i = 0; i < nn; i++) {
      const h = this.ranges[p][i];
      if (L.realBoard.indexOf(h.c1) >= 0 || L.realBoard.indexOf(h.c2) >= 0) continue;
      const k = this.canon(p, i, perm); if (k < 0) continue;
      const w = reach[p][k], cp = compat[k];
      const strat = [], evs = []; let ev = 0;
      for (let a = 0; a < nA; a++) { const s = st[a * nn + k], e = cp > 0 ? evA[a][k] / cp + base : null; strat.push(s); evs.push(e); if (e != null) ev += s * e; }
      const hi = (h.c1 >> 2) >= (h.c2 >> 2);
      hands.push({ h: hi ? cardStr(h.c1) + cardStr(h.c2) : cardStr(h.c2) + cardStr(h.c1), c1: h.c1, c2: h.c2, w, strat, evs, ev: cp > 0 ? ev : null, eq: cp > 0 ? (cp + eqv[k]) / (2 * cp) : null });
    }
    res.hands = hands;
    return res;
  }

  /* ---- the same traversals, spread over helper workers below the split chance nodes ---- */
  async chanceDist(kind, p, node, reach, it, board, deal, mode) {
    const cc = this.canonCards(board, deal), K = this.helpers.length, jobs = [];
    for (let k = 0; k < K; k++) {
      const cards = cc.filter((_, i) => i % K === k); if (!cards.length) continue;
      jobs.push(this.helpers[k]({ cmd: 'sub', kind, mode, node: node.id, p, reach, it, board, deal, cards }).then(r => { this.helperBytes[k] = r.bytes; return r.out; }));
    }
    const res = await Promise.all(jobs), out = new Float32Array(this.n[p]);
    for (const u of res) for (let i = 0; i < out.length; i++) out[i] += u[i];
    return out;
  }
  async cfrA(p, node, reach, it, board, deal) {
    if (node.type === CHANCE) return this.helpers ? this.chanceDist('cfr', p, node, reach, it, board, deal) : this.cfr(p, node, reach, it, board, deal);
    if (node.type !== ACTION) return this.cfr(p, node, reach, it, board, deal);
    const np = node.player, nA = node.actions.length, nn = this.n[np], tr = this.trainable(node, deal);
    const cur = tr.current(), payoffs = new Float32Array(this.n[p]), all = [];
    for (let a = 0; a < nA; a++) {
      let r = reach;
      if (np !== p) { r = new Float32Array(reach.length); for (let i = 0; i < r.length; i++) r[i] = reach[i] * cur[a * nn + i]; }
      all.push(await this.cfrA(p, node.children[a], r, it, board, deal));
    }
    for (let a = 0; a < nA; a++) { const u = all[a]; for (let i = 0; i < u.length; i++) payoffs[i] += np === p ? cur[a * nn + i] * u[i] : u[i]; }
    if (np === p) {
      const reg = new Float32Array(nA * nn);
      for (let a = 0; a < nA; a++) for (let i = 0; i < nn; i++) reg[a * nn + i] = all[a][i] - payoffs[i];
      tr.update(reg, it + 1);
    }
    return payoffs;
  }
  async brA(node, p, reach, board, deal, mode) {
    if (node.type === CHANCE) return this.helpers ? this.chanceDist('br', p, node, reach, 0, board, deal, mode) : this.br(node, p, reach, board, deal, mode);
    if (node.type !== ACTION) return this.br(node, p, reach, board, deal, mode);
    if (node.player === p && mode === 'br') {
      let best = null;
      for (const ch of node.children) { const v = await this.brA(ch, p, reach, board, deal, mode); if (!best) best = Float32Array.from(v); else for (let i = 0; i < v.length; i++) if (v[i] > best[i]) best[i] = v[i]; }
      return best;
    }
    const np = node.player, nn = this.n[np], st = this.trainable(node, deal).average(), out = new Float32Array(this.n[p]);
    for (let a = 0; a < node.children.length; a++) {
      const nr = [reach[0], reach[1]], r = new Float32Array(nn), off = a * nn;
      for (let i = 0; i < nn; i++) r[i] = reach[np][i] * st[off + i];
      nr[np] = r;
      const v = await this.brA(node.children[a], p, nr, board, deal, mode);
      for (let i = 0; i < v.length; i++) out[i] += np === p ? v[i] * st[off + i] : v[i];
    }
    return out;
  }
  async iterateA() {
    const it = this.iter;
    for (let p = 0; p < 2; p++) await this.cfrA(p, this.root, this.initialReach(1 - p), it, this.board, 0);
    this.iter++;
  }
  async exploitabilityA() {
    const reach = [this.initialReach(0), this.initialReach(1)];
    this._rel = this._rel || [this.relProbs(0), this.relProbs(1)];
    let total = 0;
    for (let p = 0; p < 2; p++) {
      const v = await this.brA(this.root, p, reach, this.board, 0, 'br'), { rel, osum } = this._rel[p];
      let ev = 0; for (let i = 0; i < v.length; i++) if (osum[i] > 0) ev += v[i] * rel[i] / osum[i];
      total += ev;
    }
    return total / 2 / this.pot * 100;
  }
  memoryBytes() { return this.trainableBytes + (this.helperBytes ? this.helperBytes.reduce((a, b) => a + b, 0) : 0); }
  equity(p, reachO, board) {
    const n = boardCount(board);
    if (n === 5) return this.showdownUtility(p, { pay: [[1, -1], [-1, 1]] }, reachO, board);
    const out = new Float32Array(this.n[p]), possible = 52 - n - 4, o = 1 - p;
    for (let c = 0; c < 52; c++) {
      if (hasCard(board, c)) continue;
      const r = new Float32Array(reachO.length); for (let i = 0; i < r.length; i++) r[i] = reachO[i] / possible; for (const i of this.withCard[o][c]) r[i] = 0;
      const u = this.equity(p, r, addCard(board, c)); for (const i of this.withCard[p][c]) u[i] = 0;
      for (let i = 0; i < out.length; i++) out[i] += u[i];
    }
    return out;
  }
}
function compatSums(S, p, ro) {
  const o = 1 - p, cs = new Float64Array(52); let sum = 0;
  for (let j = 0; j < ro.length; j++) { sum += ro[j]; cs[S.c1[o][j]] += ro[j]; cs[S.c2[o][j]] += ro[j]; }
  const out = new Float64Array(S.n[p]);
  for (let i = 0; i < out.length; i++) out[i] = sum - cs[S.c1[p][i]] - cs[S.c2[p][i]] + (S.other[p][i] >= 0 ? ro[S.other[p][i]] : 0);
  return out;
}
const SCR52 = new Float64Array(52);
function swapSuit(c, s1, s2) { const s = c & 3; return s === s1 ? (c & ~3) | s2 : s === s2 ? (c & ~3) | s1 : c; }

/* ----------------------------------------------- memory / size estimate */
/* Each action node keeps one trainable per dealt card (per turn card, per turn+river pair),
   holding 2 floats per action per hand plus 1 per hand. Suit isomorphism skips some deals. */
function estimate(spot) {
  const board = boardOf(spot.board);
  const n = [0, 1].map(p => rangeCombos(spot.ranges[p], board).n);
  const { cnt } = buildTree(spot.tree, spot.nodeLimit || 5e5);
  const left = 52 - spot.board.length, iso = spot.isomorphism === false ? 1 : isoFactor(spot.board);
  let bytes = 0, trainables = 0;
  for (const r in cnt.byRound) {
    const k = +r - spot.tree.round, f = k === 0 ? 1 : k === 1 ? left / iso : left * (left - 1) / iso;
    const x = cnt.byRound[r];
    const q = +r === 3 && spot.compress !== false && spot.tree.round < 3;
    for (let p = 0; p < 2; p++) { bytes += f * (q ? x.acts[p] * n[p] * 4 : (x.acts[p] * n[p] * 2 + x.nodes[p] * n[p]) * 4) + f * x.nodes[p] * 120; trainables += f * x.nodes[p]; }
  }
  return { actionNodes: cnt.action, chanceNodes: cnt.chance, terminals: cnt.terminal, hands: n, trainables: Math.round(trainables), mb: Math.round(bytes / 1048576 + 10) };
}
function isoFactor(board) { // share of runouts that suit isomorphism lets the solver skip (approximate)
  const hash = [0, 0, 0, 0]; for (const c of board) hash[c & 3] |= 1 << (c >> 2);
  return 4 / new Set(hash).size;
}

/* --------------------------------------------------- worker protocol */
/* The page talks to one solver worker. On a multi-core device that worker starts helper
   workers (the same script) and hands each of them a share of the turn (or river) cards. */
function spawnHelpers(spot, want) {
  if (typeof Worker === 'undefined' || typeof self === 'undefined' || !self.location) return Promise.resolve(null);
  const list = [];
  try { for (let k = 0; k < want; k++) list.push(new Worker(self.location.href)); } catch (e) { list.forEach(w => w.terminate()); return Promise.resolve(null); }
  const calls = list.map(w => {
    let id = 0; const wait = {};
    w.onmessage = e => { const m = e.data, f = wait[m.id]; if (f) { delete wait[m.id]; m.type === 'error' ? f.rej(new Error(m.msg)) : f.res(m); } };
    w.onerror = e => { for (const k in wait) { wait[k].rej(new Error('helper failed')); delete wait[k]; } };
    const callf = m => new Promise((res, rej) => { const i = ++id; wait[i] = { res, rej }; w.postMessage(Object.assign({ id: i }, m)); });
    callf.kill = () => w.terminate();
    return callf;
  });
  return Promise.all(calls.map(f => f({ cmd: 'build', spot, helper: true }))).then(() => calls, () => { list.forEach(w => w.terminate()); return null; });
}
function makeHandler(post) {
  let S = null, running = false, stopFlag = false;
  const t0 = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  function decodeSpot(m) { const sp = Object.assign({}, m.spot); sp.ranges = sp.ranges.map(r => r instanceof Float32Array ? r : Float32Array.from(r)); return sp; }
  return async function (m) {
    try {
      if (m.cmd === 'estimate') { post({ type: 'estimate', id: m.id, est: estimate(decodeSpot(m)) }); return; }
      if (m.cmd === 'build') {
        if (S && S.helpers) S.helpers.forEach(h => h.kill());
        S = new Solver(decodeSpot(m));
        if (!m.helper && S.splits.length) {
          const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 1;
          const want = Math.min(m.threads || cores, 8);
          if (want >= 2) { S.helpers = await spawnHelpers(m.spot, want); if (S.helpers) S.helperBytes = S.helpers.map(() => 0); }
        }
        post({ type: 'built', id: m.id, cnt: S.cnt, hands: S.n, iso: S.iso, threads: S.helpers ? S.helpers.length : 1 });
        return;
      }
      if (m.cmd === 'sub') { // helper: one share of a chance node's cards
        const subset = new Uint8Array(52); for (const c of m.cards) subset[c] = 1;
        const node = S.nodes[m.node];
        const out = m.kind === 'cfr'
          ? S.chanceUtility(m.p, node, m.reach, m.it, m.board, m.deal, (q, n, r, b, d) => S.cfr(q, n, r, m.it, b, d), false, subset)
          : S.chanceUtility(m.p, node, m.reach, 0, m.board, m.deal, (q, n, r, b, d) => S.br(n, q, r, b, d, m.mode), true, subset);
        post({ type: 'sub', id: m.id, out: Float32Array.from(out), bytes: S.trainableBytes });
        return;
      }
      if (m.cmd === 'queryFrom') { post({ type: 'node', id: m.id, res: S.queryFrom(m.state, m.rest) }); return; }
      if (m.cmd === 'stop') { stopFlag = true; return; }
      if (m.cmd === 'query') { if (!S) throw new Error('NO_SOLVE'); post({ type: 'node', id: m.id, path: m.path, res: await S.queryA(m.path) }); return; }
      if (m.cmd === 'solve') {
        if (!S) throw new Error('NO_SOLVE'); if (running) return;
        running = true; stopFlag = false;
        const start = t0(), maxIter = m.maxIter || 200, target = m.target || 0.5, every = m.every || 10;
        const mb = () => Math.round(S.memoryBytes() / 1048576);
        let expl = null, lastTick = 0;
        post({ type: 'progress', iter: S.iter, expl: null, ms: 0, mb: 0, threads: S.helpers ? S.helpers.length : 1 });
        while (S.iter < maxIter && !stopFlag) {
          if (S.helpers) await S.iterateA(); else S.iterate();
          if (S.iter % every === 0 || S.iter === maxIter) {
            expl = S.helpers ? await S.exploitabilityA() : S.exploitability();
            post({ type: 'progress', iter: S.iter, expl, ms: t0() - start, mb: mb() });
            if (expl <= target) break;
          } else if (t0() - lastTick > 250) { lastTick = t0(); post({ type: 'tick', iter: S.iter, ms: t0() - start, mb: mb() }); }
          await new Promise(r => setTimeout(r, 0)); // let 'stop' messages in
        }
        if (expl == null || S.iter % every) expl = S.helpers ? await S.exploitabilityA() : S.exploitability();
        running = false;
        post({ type: 'done', iter: S.iter, expl, ms: t0() - start, mb: mb(), stopped: stopFlag && expl > target });
      }
    } catch (e) {
      running = false;
      post({ type: 'error', id: m.id, msg: String(e && e.message || e) });
    }
  };
}

const API = { cardInt, cardStr, evaluate, category, parseRange, rangeToText, rangeCombos, cellCombos, cellName, comboCell, GRID, buildTree, estimate, Solver, makeHandler, boardOf };
root.PHKSolver = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;
if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
  const h = makeHandler(m => root.postMessage(m));
  root.onmessage = e => h(e.data);
}
})(typeof self !== 'undefined' ? self : this);
