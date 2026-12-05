/* ============ 시대 가르기 — 오락실 미니게임 (2026-10-14) ============
   성일님 "시대 가르기 진행해". 한능검 비교·구분 문항(고려냐 조선이냐, 남인이냐 서인이냐)을 60초 타임어택으로.
   전산회계 오락실 '차변대변'(가운데 한 장을 왼쪽·오른쪽으로 가르기)의 손맛을 그대로 가져왔다.
   시간·콤보·피버·결과·보상·주간 리그는 assets/arcade.js(오락실 공통 틀)가 맡고, 여기는 판만 만든다.

   - 화면: 제미나이 시안 scripts/gem/out/es_play_v1.png 의 그림 부품 — 깃발 es_ban_red/blue(글자 없이 뽑아 이름은 코드로 얹음),
     화살표 es_arrow, 두루마리 카드 tr_card, 사건 그림 ic_*(인물 ic_person·토기 ic_pottery·석기 ic_stone 추가).
   - 카드: assets/data/es_sets.js(scripts/era_sort/sets.json → build.py) — 대결 20쌍·505장, 카드마다 어느 편인지와 틀렸을 때 한 줄 설명.
   - 진행: 한 판(대결) 6장 → 8장, 판이 지날수록 어려운 대결·어려운 카드. 판이 끝나면 다음 대결로 깃발이 바뀐다.
   - 점수: 정답 20+콤보×4(+빨리 가르면 10, 피버 ×2) · 판 완성 80/40×장수 · 오답 -3초(설명이 뜨고 카드는 맞는 쪽으로 간다).
   - 조작: 카드를 끌어 밀기 · 화살표나 깃발 누르기 · 키보드 ←/→.

   쓰는 법: Arcade.open('es') */
(function(){
  'use strict';
  if (!window.Arcade) return;
  const UI = 'assets/ui/';
  const cardImg = c => c.k ? 'assets/cards/' + c.k + '.webp' : UI + 'ic_' + (c.i || 'book') + '.webp';   // 카드마다 제 그림(없으면 공용 아이콘)
  const FAST = 1.4;   // 이 초 안에 가르면 덤 10점

  /* ---------------- 대결·카드 고르기 ---------------- */
  function sets(){ return window.ES_SETS || []; }
  let recent = [], used = {};
  function pickPair(r){
    const cap = r < 2 ? 1 : r < 5 ? 2 : 3;
    const S = sets().filter(s => s.lv <= cap && recent.indexOf(s.id) < 0);
    const top = S.filter(s => s.lv === cap);
    const from = (top.length && Math.random() < 0.6) ? top : (S.length ? S : sets());
    const s = from[Math.floor(Math.random() * from.length)];
    recent.push(s.id); if (recent.length > 4) recent.shift();
    return s;
  }
  function pickCards(s, r){
    const n = r < 2 ? 6 : 8, lv = r < 2 ? 1 : r < 5 ? 2 : 3;
    const fresh = c => !used[s.id + '|' + c.t];
    const take = (side) => {
      let P = s.cards.filter(c => c.side === side && c.lv <= lv && fresh(c));
      if (P.length < n / 2) P = s.cards.filter(c => c.side === side && fresh(c));
      if (P.length < n / 2) P = s.cards.filter(c => c.side === side);
      return P.sort(() => Math.random() - 0.5);
    };
    const nl = Math.max(2, Math.min(n - 2, Math.round(n / 2 + (Math.random() - 0.5) * 2)));
    const out = take('L').slice(0, nl).concat(take('R').slice(0, n - nl)).sort(() => Math.random() - 0.5);
    out.forEach(c => used[s.id + '|' + c.t] = 1);
    return out;
  }

  const CSS = `
#tr-ov .es-ban{position:absolute;top:calc(var(--u)*-14);width:calc(var(--u)*116);height:calc(var(--u)*306);margin-left:calc(var(--u)*-58);cursor:pointer;
  background:center/100% 100% no-repeat;transform-origin:50% 4%;filter:drop-shadow(0 calc(var(--u)*6) calc(var(--u)*6) rgba(0,0,0,.3));transition:transform .5s cubic-bezier(.2,1.4,.4,1),opacity .3s}
#tr-ov .es-ban.L{left:calc(var(--u)*150);background-image:url(${UI}es_ban_red.webp)}
#tr-ov .es-ban.R{left:calc(100% - var(--u)*150);background-image:url(${UI}es_ban_blue.webp)}
#tr-ov .es-ban b{position:absolute;left:14%;right:14%;top:17%;height:42%;display:flex;align-items:center;justify-content:center;writing-mode:vertical-rl;text-orientation:upright;
  font:800 calc(var(--u)*var(--fs,44)) Hahmlet,serif;letter-spacing:-.04em;color:#ffe9a8;-webkit-text-stroke:calc(var(--u)*1.2) #5b3a0c;text-shadow:0 calc(var(--u)*3) 0 rgba(60,20,0,.55);white-space:nowrap}
#tr-ov .es-ban small{position:absolute;left:50%;top:67%;transform:translateX(-50%);width:max-content;max-width:calc(var(--u)*130);text-align:center;font:700 calc(var(--u)*11) "Gowun Batang",serif;color:#fff3d6;line-height:1.25;word-break:keep-all;
  background:rgba(40,22,8,.86);border:calc(var(--u)*1.5) solid #c9a24a;border-radius:calc(var(--u)*7);padding:calc(var(--u)*2) calc(var(--u)*7)}
#tr-ov .es-ban small:empty{display:none}
#tr-ov .es-ban.wave{animation:es-wave .55s}
@keyframes es-wave{30%{transform:rotate(-5deg) scale(1.05)}65%{transform:rotate(3deg)}}
#tr-ov .es-ban.no{animation:tr-shake .35s}
#tr-ov .es-ban.down{transform:translateY(calc(var(--u)*-360));opacity:0;transition:transform .32s ease-in,opacity .3s}
#tr-ov .es-ban.hot{filter:drop-shadow(0 0 calc(var(--u)*14) #ffe27a)}
#tr-ov .es-pile{position:absolute;top:calc(var(--u)*248);width:0;height:0;pointer-events:none}
#tr-ov .es-pile.L{left:calc(var(--u)*150)}
#tr-ov .es-pile.R{left:calc(100% - var(--u)*150)}
#tr-ov .es-pile i{position:absolute;left:calc(var(--u)*-30);top:0;width:calc(var(--u)*60);height:calc(var(--u)*72);background:url(${UI}tr_card.webp) center/100% 100% no-repeat;
  filter:drop-shadow(0 calc(var(--u)*2) calc(var(--u)*2) rgba(0,0,0,.35));animation:es-land .3s cubic-bezier(.2,1.6,.4,1)}
@keyframes es-land{from{transform:translateY(calc(var(--u)*-30)) scale(1.4);opacity:0}}
#tr-ov .es-stack{position:absolute;left:50%;top:calc(var(--u)*8);width:0;height:0}
#tr-ov .es-back{position:absolute;width:calc(var(--u)*170);height:calc(var(--u)*214);margin-left:calc(var(--u)*-85);background:url(${UI}tr_card.webp) center/100% 100% no-repeat;filter:brightness(.88) drop-shadow(0 calc(var(--u)*4) calc(var(--u)*4) rgba(0,0,0,.25))}
#tr-ov .es-back.a{transform:translate(calc(var(--u)*-26),calc(var(--u)*8)) rotate(-7deg)}
#tr-ov .es-back.b{transform:translate(calc(var(--u)*24),calc(var(--u)*6)) rotate(6deg)}
#tr-ov .es-card{position:absolute;left:50%;top:calc(var(--u)*8);width:calc(var(--u)*170);height:calc(var(--u)*214);margin-left:calc(var(--u)*-85);z-index:2;cursor:grab;touch-action:none;
  background:url(${UI}tr_card.webp) center/100% 100% no-repeat;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:calc(var(--u)*6);
  padding:calc(var(--u)*62) calc(var(--u)*22) calc(var(--u)*20);text-align:center;filter:drop-shadow(0 calc(var(--u)*8) calc(var(--u)*8) rgba(40,20,5,.38))}
#tr-ov .es-card .rib{position:absolute;top:calc(var(--u)*30);left:50%;transform:translateX(-50%);padding:calc(var(--u)*4) calc(var(--u)*11) calc(var(--u)*9);background:#6b4a22;color:#fff3d6;
  font:800 calc(var(--u)*11.5) Hahmlet,serif;clip-path:polygon(0 0,100% 0,100% 100%,50% 78%,0 100%);white-space:nowrap}
#tr-ov .es-card img{height:calc(var(--u)*58);max-width:80%;object-fit:contain;pointer-events:none}
#tr-ov .es-card .lb{font:800 calc(var(--u)*19) Hahmlet,serif;line-height:1.22;color:#2a1c10;word-break:keep-all}
#tr-ov .es-card.in{animation:es-in .22s cubic-bezier(.2,1.4,.4,1)}
@keyframes es-in{from{transform:translate(calc(var(--u)*12),calc(var(--u)*10)) rotate(5deg) scale(.92);opacity:.4}}
#tr-ov .es-card.go{transition:transform .26s cubic-bezier(.5,0,.9,.6),opacity .26s;opacity:0}
#tr-ov .es-card.back{transition:transform .2s cubic-bezier(.2,1.4,.4,1)}
#tr-ov .es-card.bad{filter:drop-shadow(0 0 calc(var(--u)*14) #e03a2a)}
#tr-ov .es-card.bad .lb{color:#b0352a}
#tr-ov .es-card.guide{animation:es-nudge 1.2s infinite}
@keyframes es-nudge{20%{transform:translateX(calc(var(--u)*-16)) rotate(-3deg)}40%{transform:none}60%{transform:translateX(calc(var(--u)*16)) rotate(3deg)}80%{transform:none}}
#tr-ov .es-arw{position:absolute;top:calc(var(--u)*86);width:calc(var(--u)*56);height:calc(var(--u)*84);margin-left:calc(var(--u)*-28);cursor:pointer;border:0;padding:0;
  background:url(${UI}es_arrow.webp) center/contain no-repeat;animation:es-arw 1s infinite}
#tr-ov .es-arw.L{left:calc(50% - var(--u)*150)}
#tr-ov .es-arw.R{left:calc(50% + var(--u)*150);transform:scaleX(-1);animation-name:es-arwr}
@keyframes es-arw{50%{transform:translateX(calc(var(--u)*-8))}}
@keyframes es-arwr{0%,100%{transform:scaleX(-1)}50%{transform:scaleX(-1) translateX(calc(var(--u)*-8))}}
#tr-ov .tr-board.sw .es-arw,#tr-ov .tr-board.sw .es-stack{opacity:0;pointer-events:none}
#tr-ov .es-arw,#tr-ov .es-stack{transition:opacity .2s}
#tr-ov .es-arw.hot{filter:drop-shadow(0 0 calc(var(--u)*12) #fff1a0) brightness(1.2)}
#tr-ov .es-why{position:absolute;left:50%;top:calc(var(--u)*238);transform:translateX(-50%);max-width:calc(var(--u)*380);z-index:3;pointer-events:none;
  padding:calc(var(--u)*7) calc(var(--u)*14);background:#f4e4c1;border:calc(var(--u)*2.5) solid #b0352a;border-radius:calc(var(--u)*10);box-shadow:0 calc(var(--u)*4) calc(var(--u)*10) rgba(0,0,0,.3);
  font:700 calc(var(--u)*13.5) "Gowun Batang",serif;color:#3b2a17;line-height:1.4;text-align:center;word-break:keep-all;opacity:0;transition:opacity .15s}
#tr-ov .es-why.on{opacity:1;animation:tr-pop .3s}
#tr-ov .es-why b{color:#b0352a}
#tr-ov .es-vs{position:absolute;left:50%;top:calc(var(--bt) + var(--u)*95);transform:translate(-50%,-50%);z-index:6;pointer-events:none;white-space:nowrap;display:flex;align-items:center;gap:calc(var(--u)*18);
  font:800 calc(var(--u)*44) Hahmlet,serif;-webkit-text-stroke:calc(var(--u)*2) #fff3c4;text-shadow:0 calc(var(--u)*4) 0 #3b1a06;animation:es-vs 1.05s cubic-bezier(.2,1.4,.4,1) forwards}
#tr-ov .es-vs .l{color:#c0392b}
#tr-ov .es-vs .r{color:#2f5fae}
#tr-ov .es-vs i{font-style:normal;font-size:calc(var(--u)*30);color:#5b3a10;-webkit-text-stroke:0;text-shadow:none;background:#f4e4c1;border:calc(var(--u)*3) solid #6b4a22;border-radius:50%;
  width:calc(var(--u)*54);height:calc(var(--u)*54);display:flex;align-items:center;justify-content:center}
#tr-ov .es-vs small{position:absolute;left:50%;top:-70%;transform:translateX(-50%);font:800 calc(var(--u)*16) Hahmlet,serif;color:#3b2a17;-webkit-text-stroke:0;text-shadow:0 1px 0 #fff3c4}
@keyframes es-vs{0%{transform:translate(-50%,-50%) scale(.3);opacity:0}25%{transform:translate(-50%,-50%) scale(1.1);opacity:1}80%{transform:translate(-50%,-50%) scale(1);opacity:1}100%{transform:translate(-50%,-70%) scale(1);opacity:0}}
`;

  /* ---------------- 판 ---------------- */
  let A = null, lock = false, drag = null, shownAt = 0, whyT = 0;
  const U = () => parseFloat(getComputedStyle(A.ov()).getPropertyValue('--u')) || 1;
  function build(st){
    const b = A.board(); b.classList.remove('sw'); b.innerHTML =
      '<div class="es-ban L" data-s="L"><b></b><small></small></div><div class="es-ban R" data-s="R"><b></b><small></small></div>' +
      '<div class="es-pile L"></div><div class="es-pile R"></div>' +
      '<div class="es-stack"><div class="es-back a"></div><div class="es-back b"></div></div>' +
      '<button class="es-arw L tr-noblip" type="button" aria-label="왼쪽으로" data-s="L"></button><button class="es-arw R tr-noblip" type="button" aria-label="오른쪽으로" data-s="R"></button>' +
      '<div class="es-why"></div>';
    b.querySelectorAll('.es-ban,.es-arw').forEach(x => x.addEventListener('pointerdown', ev => { ev.preventDefault(); decide(st, x.dataset.s); }));
  }
  function setBanners(s){
    ['L', 'R'].forEach(k => {
      const ban = A.board().querySelector('.es-ban.' + k), nm = s[k].s;
      ban.querySelector('b').textContent = nm;
      ban.style.setProperty('--fs', nm.length <= 2 ? 48 : nm.length === 3 ? 38 : nm.length === 4 ? 30 : 24);   // 깃발 천(그림 높이 17~59%)에 들어가게
      ban.querySelector('small').textContent = s[k].n !== s[k].s ? s[k].n : '';
      ban.setAttribute('aria-label', s[k].n + ' 쪽으로');
    });
  }
  /* 오답 다시 풀기 — 남은 오답의 첫 대결을 고르고, 그 대결의 오답 카드만(최대 8장) */
  function rvRound(st){
    const q = st.rv.q;
    while (q.length){
      const p = q[0].d && q[0].d.p, s = sets().find(x => x.id === p);
      if (!s){ q.shift(); st.rv.total--; continue; }
      const cards = [];
      for (let i = 0; i < q.length && cards.length < 8; ){
        const c = q[i].d && q[i].d.p === p ? s.cards.find(x => x.t === q[i].d.t) : null;
        if (q[i].d && q[i].d.p === p){ q.splice(i, 1); if (c) cards.push(c); else st.rv.total--; } else i++;
      }
      if (cards.length) return { pair: s, cards: cards.sort(() => Math.random() - 0.5) };
    }
    return null;
  }
  function newRound(st, first){
    const r = st.sets;
    if (st.rv){ const R = rvRound(st); if (!R){ A.rvEnd(); return; } st.pair = R.pair; st.cards = R.cards; }
    else { st.pair = pickPair(r); st.cards = pickCards(st.pair, r); }
    st.k = 0; st.roundBad = false;
    A.board().querySelectorAll('.es-pile').forEach(p => p.innerHTML = '');
    if (first){ setBanners(st.pair); return; }
    // 깃발이 올라갔다 새 이름으로 내려온다 + 'ㅇㅇ 대 ㅇㅇ'
    st.busy = true; A.board().classList.add('sw');
    const bans = A.board().querySelectorAll('.es-ban'); bans.forEach(x => x.classList.add('down'));
    setTimeout(() => { setBanners(st.pair); bans.forEach(x => x.classList.remove('down')); vs(st); }, 340);
    setTimeout(() => { st.busy = false; if (Arcade._state() === st) showCard(st); }, 1150);
  }
  function vs(st){
    const v = A.el('div', 'es-vs', '<small>다음 대결</small><span class="l">' + st.pair.L.s + '</span><i>대</i><span class="r">' + st.pair.R.s + '</span>');
    A.ov().appendChild(v); setTimeout(() => v.remove(), 1100); A.snd('go');
  }
  function showCard(st){
    const b = A.board(); const old = b.querySelector('.es-card'); if (old) old.remove();
    const c = st.cards && st.cards[st.k]; if (!c) return;
    const e = A.el('div', 'es-card in');
    e.innerHTML = '<span class="rib">' + (st.k + 1) + ' / ' + st.cards.length + '</span><img alt="" src="' + cardImg(c) + '"><span class="lb">' + c.t + '</span>';
    if (st.tutorial && st.sets === 0 && st.k < 2) e.classList.add('guide');
    e.addEventListener('pointerdown', ev => startDrag(st, e, ev));
    b.querySelector('.es-stack').after(e);
    b.querySelector('.es-stack').style.visibility = st.k < st.cards.length - 1 ? '' : 'hidden';
    shownAt = performance.now(); lock = false; b.classList.remove('sw');
    if (st.tutorial && st.sets === 0) A.hint(st.k === 0 ? '카드를 <b>알맞은 깃발 쪽</b>으로 밀어 주세요 (◀ ▶ 눌러도 돼요)' : '');
  }
  /* 끌기 — 손가락을 따라 기울고, 충분히 밀면 그쪽으로 */
  function startDrag(st, e, ev){
    if (lock || !A.playing() || st.busy) return;
    ev.preventDefault(); e.classList.remove('guide', 'in', 'back');
    try { e.setPointerCapture(ev.pointerId); } catch (er) {}
    drag = { e, x0: ev.clientX, dx: 0, t0: performance.now() };
    const k = A.ov().clientWidth / A.ov().getBoundingClientRect().width || 1;
    const move = m => { if (!drag) return; drag.dx = (m.clientX - drag.x0) * k; e.style.transform = 'translateX(' + drag.dx + 'px) rotate(' + (drag.dx / 14) + 'deg)'; hot(drag.dx > 24 * U() ? 'R' : drag.dx < -24 * U() ? 'L' : ''); };
    const up = () => {
      e.removeEventListener('pointermove', move); e.removeEventListener('pointerup', up); e.removeEventListener('pointercancel', up);
      if (!drag) return; const d = drag; drag = null; hot('');
      const fast = Math.abs(d.dx) / Math.max(1, performance.now() - d.t0);   // 휙 밀기(빠르면 짧아도)
      if (Math.abs(d.dx) > 70 * U() || (Math.abs(d.dx) > 26 * U() && fast > 0.6)) decide(st, d.dx > 0 ? 'R' : 'L');
      else { e.classList.add('back'); e.style.transform = ''; }
    };
    e.addEventListener('pointermove', move); e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up);
  }
  function hot(side){ A.board().querySelectorAll('.es-ban,.es-arw').forEach(x => x.classList.toggle('hot', !!side && x.dataset.s === side)); }
  function decide(st, side){
    if (lock || !A.playing() || st.busy) return;
    const c = st.cards[st.k], e = A.board().querySelector('.es-card'); if (!c || !e) return;
    lock = true; drag = null; hot('');
    const right = c.side === side;
    if (st.rv) A.rvDone('es:' + st.pair.id + '|' + c.t, right);
    if (right){
      const quick = (performance.now() - shownAt) / 1000 < FAST;
      A.ok(e, quick ? 10 : 0); A.time(1, e);   // 맞힐 때마다 +1초(전산회계 산성비와 같음) — 전산회계 오락실처럼 계속 맞히면 끝없이(성일님 10/16)
      toPile(st, e, side, 0);
    } else {
      st.roundBad = true;
      A.bad(e, { t: c.t, to: st.pair[c.side].n, why: c.why, c: c.ch }, 3, { k: 'es:' + st.pair.id + '|' + c.t, d: { p: st.pair.id, t: c.t } });
      e.classList.add('bad'); e.style.transform = '';
      const ban = A.board().querySelector('.es-ban.' + side); ban.classList.remove('no'); void ban.offsetWidth; ban.classList.add('no');
      why(c);
      toPile(st, e, c.side, 520);
    }
  }
  function toPile(st, e, side, delay){
    setTimeout(() => {
      const W = A.board().clientWidth, dx = (side === 'L' ? 150 * U() : W - 150 * U()) - W / 2;
      e.classList.remove('back'); e.classList.add('go');
      e.style.transform = 'translate(' + dx + 'px,' + (200 * U()) + 'px) rotate(' + (side === 'L' ? -25 : 25) + 'deg) scale(.32)';
      A.snd('swish');
      setTimeout(() => {
        const pile = A.board().querySelector('.es-pile.' + side), n = pile.children.length;
        if (n < 6){ const i = document.createElement('i'); i.style.transform = 'translate(' + ((n % 3 - 1) * 6) + 'px,' + (-n * 5) + 'px) rotate(' + ((n * 37 % 21) - 10) + 'deg)'; pile.appendChild(i); }
        const ban = A.board().querySelector('.es-ban.' + side); ban.classList.remove('wave'); void ban.offsetWidth; ban.classList.add('wave');
        st.k++;
        if (st.k >= st.cards.length){ e.remove(); A.round(!st.roundBad, st.cards.length); newRound(st, false); }
        else showCard(st);
      }, 240);
    }, delay);
  }
  function why(c){
    const w = A.board().querySelector('.es-why'); clearTimeout(whyT);
    w.innerHTML = '<b>' + c.t + '</b> — ' + c.why; w.classList.remove('on'); void w.offsetWidth; w.classList.add('on');
    whyT = setTimeout(() => w.classList.remove('on'), 2200);
  }

  Arcade.register({
    id: 'es', name: '시대 가르기', sub: '카드를 알맞은 깃발로 밀기', icon: UI + 'es_entry.webp', key: 'khg_es', ad: 'erasort', bgm: 'arcade_erasort',
    // 10/16 맞힐 때마다 +1초로 바뀌어 판이 길어짐 — 기준은 아래 grades 옆 주석(자동 조종 실측).
    leagues: [
      { n: '동', min: 0,     img: 'lg_1' },
      { n: '은', min: 6000,  img: 'lg_2' },
      { n: '금', min: 15000, img: 'lg_3' },
      { n: '옥', min: 30000, img: 'lg_4' },
      { n: '용', min: 60000, img: 'lg_5' },
    ],
    grades: [['S', 40000], ['A', 15000], ['B', 6000], ['C', 0]], hb: 2500,   // 맞힐 때마다 +1초로 다시 맞춤(10/16: 정확도 80% 약 4천·90% 1만~1.6만·95% 약 3.9만)
    css: CSS,
    intro: '가운데 카드가 <b>어느 편</b>인지 왼쪽·오른쪽 깃발로 밀어 가르세요.<br>고려냐 조선이냐, 남인이냐 서인이냐',
    start(a, st){ A = a; lock = true; drag = null; used = {}; build(st); newRound(st, true); },
    begin(a, st){ showCard(st); },
    relayout(){},
    onKey(a, st, ev){ if (ev.key === 'ArrowLeft'){ ev.preventDefault(); decide(st, 'L'); } else if (ev.key === 'ArrowRight'){ ev.preventDefault(); decide(st, 'R'); } },
    stats: g => [['가른 카드', g.oks], ['최대 콤보', g.maxCombo]],
    badges: ({ st, grade, L }) => ['es_first'].concat(grade === 'S' ? ['es_s'] : [], st.maxCombo >= 20 ? ['es_combo20'] : [], L.min >= 15000 ? ['es_gold'] : [], L.min >= 60000 ? ['es_dragon'] : []),
    wrongHTML: w => w.length ? '<em>틀린 카드</em>' + w.map(x => '<div class="wi"><span><b>' + x.t + '</b> → ' + x.to + '</span>' + (x.c ? '<a data-c="' + x.c + '">다시 보기</a>' : '') + '</div>').join('') : '',
  });
})();
