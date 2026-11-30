// each case: t = text; expectations checked loosely against parseHandText output
// hero/board/vill as compact strings ('Ks Js', '?s', etc. lowercase engine form), acts as "Street:Who:act:amt" joined by ', '
module.exports=[
// --- earlier real examples from the user
{t:`I had k9spades, flop QJ2, J2 are spades, river 6, 3 players I fold when someone bets 90`,hero:'ks 9s',board:'qx js 2s xx 6x',acts:'River:Villain:bet:90, River:You:fold'},
{t:`I had ace 3, person was hella short stack. flop was ace and 2 9s`,hero:'ax 3x',board:'ax 9x 9x'},
{t:`I lost aqs vs k3o
I think flop was king ? 10, one of rn was my suit but I don't remember maybe ? was 3, but I went all in post flop after they raise 45 (only 65 tho). prob not good reraise to all in. turn was a and last hand was either 3 or insignificant idrm`,hero:'ax qx',vill:'kx 3x',board:'kx xx tx ax xx',said:'You lost'},
{t:`aces UTG
raise 8
UTG+1 3bets 20
hj calls
button calls
small calls
i 4bet 100 and it folded around`,hero:'ax ax',pos:'UTG',acts:'Preflop:You:raise:8, Preflop:UTG+1:raise:20, Preflop:HJ:call, Preflop:BTN:call, Preflop:SB:call, Preflop:You:raise:100, Preflop:Rest:fold',said:'You won'},
{t:`preflop I had JJ guy raised 15 I reraised to 30, he went all in. I only had 50 behind so I called. he won with qq`,hero:'jx jx',vill:'qx qx',heroStack:80,said:'You lost',acts:'Preflop:Villain:raise:15, Preflop:You:raise:30, Preflop:Villain:all-in, Preflop:You:call'},
{t:`I had KJ spades suited and flop was 2 spades and a J. Both push. He had Ace and something else of spades and he hit the ace.`,hero:'ks js',board:'xs xs jx ax',vill:'as xs',said:'You lost'},
// --- typos
{t:`had pocket kigns on the buton. flopp came K 7 2 rainbow, i bet 20 he calld. turm 4, rivver 9, won 160`,hero:'kx kx',pos:'BTN',board:'kx 7x 2x 4x 9x',net:160},
{t:`AK of spaeds in the cuttoff, raised to 12, bb called. flop Qs Js 3h, i cbet 15 he folded`,hero:'as ks',pos:'CO',board:'qs js 3h',acts:'Preflop:You:raise:12, Preflop:BB:call, Flop:You:bet:15, Flop:Villain:fold'},
{t:`hijak open 10 i 3bet 35 with QQ he 4bet jammed 300 i calld. he had AK, board 9 8 4 2 J, i won`,hero:'qx qx',vill:'ax kx',board:'9x 8x 4x 2x jx',said:'You won'},
{t:`I had 7 8 of hearst, flop 6 9 K two hearts. turn 10 river 2. checked down lost`,hero:'7h 8h',board:'6x 9x kx tx 2x',said:'You lost'},
{t:`pocket 10s utg, raise to 15 everyone fold`,hero:'tx tx',pos:'UTG',said:'You won'},
// --- slang hands
{t:`picked up pocket rockets in the sb. 3bet to 40, utg called. flop 7 7 2, i shipped it and he folded. +55`,hero:'ax ax',pos:'SB',net:55},
{t:`cowboys on the button vs ladies, all in preflop, he binked a queen on the river. down 300`,hero:'kx kx',vill:'qx qx',pos:'BTN',net:-300},
{t:`big slick suited in mp, raised 15, co 3b to 45, i jammed, he snap called with hooks. board 2 5 7 9 K, won 600`,hero:'ax kx',vill:'jx jx',net:600},
{t:`I had snowmen, limped, flop 8 A 4, i flopped a set, checked, he bet 25 i x/r to 75 he called. turn 3 i shoved he folded. +110`,hero:'8x 8x',board:'8x ax 4x 3x',net:110},
// --- shorthand / notation
{t:`2/5 9 handed. Hero BTN with AhQh. CO opens 15, hero 3b 50, CO calls. Flop Qd 7h 2h. CO x, hero b 40, CO c. Turn 3s, x x. River Kh, CO b 100, hero c. CO shows QJ. Won 330`,hero:'ah qh',pos:'BTN',board:'qd 7h 2h 3s kh',n:9,sb:2,bb:5,net:330,vill:'qx jx'},
{t:`1-3 nl. utg+1 limps, i iso to 15 w/ KJo on the btn, he calls. flop J 5 2, he donks 10, i raise 35, he folds`,hero:'kx jx',pos:'BTN',sb:1,bb:3,board:'jx 5x 2x'},
{t:`$1/$2. I'm in the bb with 9To. sb completes, I check. flop T 9 3. sb leads $5, I raise to $20, sb shoves $180, I call. he has 33. turn 2, river A. lost $200`,hero:'9x tx',pos:'BB',sb:1,bb:2,board:'tx 9x 3x 2x ax',vill:'3x 3x',net:-200},
{t:`A5s utg, min raise to 6, everyone folds to bb who 3 bets to 25, i fold`,hero:'ax 5x',pos:'UTG'},
{t:`KQ in the hj, open 12, button flats. flop K 8 4 two diamonds. cbet 15 he raises 50 i fold`,hero:'kx qx',pos:'HJ',board:'kx 8x 4x'},
// --- amounts
{t:`QQ on the button, made it 25, sb ships 400. i call. he has AK. flop A 2 3. lost 400 bucks`,hero:'qx qx',vill:'ax kx',net:-400},
{t:`had 66, called a 1.5k shove in the bb at 25/50. he had AJ, i held. won 3k`,hero:'6x 6x',net:3000,vill:'ax jx'},
{t:`JTs on the button, 300 effective, raised 10 bb called, flop 9 8 2, he checks I bet 12 he check raises to 40, I jam 290 he calls with 99 I lose`,hero:'jx tx',heroStack:300,said:'You lost'},
// --- unknown / partial
{t:`i had ace something, flop was ace ? ?, turn blank, river i dont remember. won 80`,hero:'ax xx',board:'ax xx xx xx',net:80},
{t:`had a pair of 9s. flop: 9c 7d 2c. turn Qc. river 5h. opponent had two clubs. he made a flush. lost 220`,hero:'9x 9x',board:'9c 7d 2c qc 5h',net:-220},
{t:`I think i had KQ or KJ, flop came K high, won a small pot`,hero:'kx qx'},
// --- line-by-line / run-on
{t:`AA
UTG
raise 10
everyone folds to the BB
BB calls
flop 3 7 9
BB checks
bet 15
BB folds`,hero:'ax ax',pos:'UTG',board:'3x 7x 9x'},
{t:`sb with 77 folded to me i raise 10 bb calls flop A K 2 he checks i check turn 7 he checks i bet 20 he calls river 3 he checks i bet 40 he calls i win with a set`,hero:'7x 7x',pos:'SB',board:'ax kx 2x 7x 3x',said:'You won'},
// --- chop / result phrasing
{t:`bb with 72o, folds to sb, we chop`,hero:'7x 2x',pos:'BB',chop:true},
{t:`AQ vs AK, flipped, ran out A 9 4 4 2, he won`,hero:'ax qx',vill:'ax kx',board:'ax 9x 4x 4x 2x',said:'You lost'},
{t:`split pot with AK vs AK on a board of 2 3 4 5 9`,hero:'ax kx',board:'2x 3x 4x 5x 9x'},
// --- PLO
{t:`PLO 1/2, i had AAKK double suited on the button, flop A 7 2, i bet pot 20 he calls, won 90`,game:'PLO',hero:'ax ax kx kx',board:'ax 7x 2x',net:90},
// --- batch 2: more styles
{t:`UTG opens 15, I 3-bet 50 w/ AQo, he jams 300. Fold?`,hero:'ax qx',acts:'Preflop:UTG:open:15, Preflop:You:raise:50, Preflop:Villain:all-in:300'},
{t:`I had K9 of spades on the button, flop QJ2, J2 are spades, river 6, 3 players, I fold when someone bets 90`,hero:'ks 9s',pos:'BTN',board:'qx js 2s xx 6x'},
{t:`had A-K on the cutoff, raisd to 10, btn 3bet 30, i calld. flop A 7 7, chekced to him he bet 20 i call. rivr 2. he showed 77. lost 150`,hero:'ax kx',pos:'CO',vill:'7x 7x',net:-150},
{t:`AcKd utg+2, open 12, bb calls, flop Kh 8s 3d, bb checks, i bet 15, bb raises 45 i call, turn 2c bb shoves 200 i fodled`,hero:'ac kd',pos:'UTG+2',board:'kh 8s 3d 2c'},
{t:`ace king offsuit in the big blind vs a utg open to 15, i 3bet 55 he folds`,hero:'ax kx',pos:'BB'},
{t:`I'm on the button with 55. Middle position opened to 12, I called. Flop 5 J Q, he bet 15 I raised 45 he called. Turn 2 he checked I bet 80 he folded. won 190`,hero:'5x 5x',pos:'BTN',net:190},
{t:`J♠10♠ in the hj. flop 9♠ 8♠ 2♥ i flopped a monster. board ran 9 8 2 Q 4. won 400`,hero:'js ts',pos:'HJ',net:400},
{t:`Board: 7c 8c 9d Tc 2s. I had Ac 3c and won 250`,hero:'ac 3c',board:'7c 8c 9d tc 2s',net:250},
{t:`flopped top pair with AJ on J 8 3, turn 5 river Q, villain bet 100 on the river and I called, he showed KQ, lost 175`,hero:'ax jx',board:'jx 8x 3x 5x qx',vill:'kx qx',net:-175},
{t:`nl 2/5, 6 max. QJs lj, raise 15, btn 3b 45, i call. flop T 9 2 two hearts, i check he bets 40 i jam 400 he calls with AA. turn K. won 900`,hero:'qx jx',pos:'LJ',n:6,sb:2,bb:5,vill:'ax ax',net:900},
{t:`hand where i had 99 utg and it went limp limp limp, flop came 9 high, i turned quads lol, won 120`,hero:'9x 9x',pos:'UTG',net:120},
{t:`i had KK, he had AA, all in preflop, i lost 300`,hero:'kx kx',vill:'ax ax',net:-300},
{t:`3 handed, i was dealt pocket queens in the sb`,hero:'qx qx',pos:'SB',n:3},
{t:`hero in bb w/ T8s. btn open 7, hero call. flop 9 7 2. hero check, btn bet 5, hero raise 18, btn call. turn J. hero bet 30 btn fold`,hero:'tx 8x',pos:'BB',acts:'Preflop:BTN:open:7, Preflop:You:call, Flop:You:check, Flop:BTN:bet:5, Flop:You:raise:18, Flop:BTN:call, Turn:You:bet:30, Turn:BTN:fold'},
];
