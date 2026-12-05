/* ============ 오락실 — 미니게임 공통 틀 (2026-10-14) ============
   성일님 "미니게임 모두 완성하면 내보낼거야" — 3종(연표 줄 세우기·시대 가르기·타임 플라이트 — 사료 판독은 기출 풀이와 같아 10/15 뺌)이
   이 틀 하나를 같이 쓴다. 게임 파일은 판(카드·누르기)만 만들고, 나머지는 여기서:
     시간 막대(=체력)·콤보·8콤보 피버·점수·합성음·파티클·폭발 글자·주인공 반응·시작 화면·3·2·1·결과(등급·상자·보상)·
     주간 리그(로그인 없이 상위 %, 로그인하면 순위표)·막지 않는 광고(+30초·몇 판마다 전면)·목록 화면 '오락실' 띠와 게임 고르기.
   화면은 제미나이 시안 그림 부품(assets/ui/tr_*·lg_*·md_*)을 그대로 쓴다(성일님 "뼈대 그림은 그대로 거의 써주고 안에 이미지만 바꾸는 식으로").

   서버(게임마다 따로, 주는 한국시간 월요일):
     khg_mgw/<게임>_<주>/s/<uid> {name, score, combo, at} — 로그인한 사람의 이번 주 최고점(순위표)
     khg_mgh/<게임>_<주>          {n, b0~b39}              — 점수 분포(합계만, 기기·계정 없음 → '상위 n%')
   시험·점검 빌드는 서버에 안 쓴다(Telemetry.canSend).

   게임 등록: Arcade.register({ id, name, sub, icon, key, ad, leagues, grades, css, intro, start, begin, relayout, stats, badges, wrongHTML })
   게임이 쓰는 손(A): A.ok(엘리먼트|{x,y}) · A.bad(엘리먼트|{x,y}, 틀린것, 깎을초) · A.round(완벽?, 장수) · A.burst/fly/sparks/snd/buzz/hero/hint …
   점검용: Arcade.open('tl'|'es'|'tf') · Arcade._state() */
window.Arcade = (function(){
  'use strict';
  const UI = 'assets/ui/';
  const DUR = () => (G && G.dur) || 60, MAXT = () => (G && G.maxT) || DUR() + 20;   // 게임마다 시간(def.dur·maxT, 없으면 60초)
  const GAMES = {}, ORDER = [];
  let G = null;   // 지금 게임
  const SH = true;   /* subject-hunt: 임베드판 — 결과는 shFinish */

  /* ---------------- 저장(게임마다 localStorage 한 칸) ---------------- */
  const BLANK = () => ({ best: 0, plays: 0, wk: '', wkBest: 0, day: '', dayPlays: 0, prevRank: {}, tut: 0 });
  function load(g){ g = g || G; try { return Object.assign(BLANK(), JSON.parse(localStorage.getItem(g.key) || '{}') || {}); } catch (e) { return BLANK(); } }
  function save(s, g){ g = g || G; try { localStorage.setItem(g.key, JSON.stringify(s)); } catch (e) {} }
  const kstNow = () => new Date(Date.now() + 9 * 3600 * 1000);
  function today(){ return kstNow().toISOString().slice(0, 10); }
  function weekId(){   // 한국시간 월요일 날짜
    const d = kstNow(); const dow = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - dow); return d.toISOString().slice(0, 10);
  }
  function weekBest(s){ return s.wk === weekId() ? s.wkBest : 0; }
  function leagueOf(score, g){ const LS = (g || G).leagues; let L = LS[0]; for (const l of LS) if (score >= l.min) L = l; return L; }
  function nextLeague(score){ return G.leagues.find(l => l.min > score) || null; }
  function gradeOf(score){ for (const [g, m] of G.grades) if (score >= m) return g; return 'C'; }
  const fmt = n => Math.round(n).toLocaleString('ko-KR');
  const yearTxt = y => y < 0 ? '기원전 ' + (-y) : String(y);

  /* ---------------- 서버(주간) ---------------- */
  function canSend(){ return false; /* subject-hunt: 서버·텔레메트리 전송 전면 차단 */ }
  function db(){ return null; /* subject-hunt: firebase 없음 */ }
  function me(){ return null; /* subject-hunt: 로그인 없음 */ }
  const gk = () => G.id + '_' + weekId();
  const NB = 40, BW = () => (G && G.hb) || 500;   // 점수 분포 칸: 게임마다 def.hb 점마다(없으면 500), 40칸(마지막 칸은 그 위 전부)
  async function sendHist(score){
    const D = db(); if (!D || !canSend()) return;
    try {
      const INC = firebase.firestore.FieldValue.increment, inc = { n: INC(1) };
      inc['b' + Math.min(NB - 1, Math.floor(score / BW()))] = INC(1);
      await D.collection('khg_mgh').doc(gk()).set(inc, { merge: true });
    } catch (e) {}
  }
  async function readHist(){
    const D = db(); if (!D) return null;
    try { const s = await D.collection('khg_mgh').doc(gk()).get(); return s.exists ? s.data() : null; } catch (e) { return null; }
  }
  function pctOf(h, score){   // 나보다 높은 사람 비율(상위 %)
    if (!h || !(h.n > 0)) return null;
    const mine = Math.min(NB - 1, Math.floor(score / BW())); let above = 0;
    for (let i = mine + 1; i < NB; i++) above += (+h['b' + i] || 0);
    above += (+h['b' + mine] || 0) / 2;
    return Math.max(1, Math.min(100, Math.round(above / h.n * 100)));
  }
  async function pushWeek(score, combo){
    const D = db(), u = me(); if (!D || !u || !canSend()) return false;
    try {
      const ref = D.collection('khg_mgw').doc(gk()).collection('s').doc(u.uid);
      let prev = 0; try { const o = await ref.get(); if (o.exists) prev = +o.data().score || 0; } catch (e) {}
      if (score <= prev) return true;
      const name = (window.KhgNick ? KhgNick.show : String)(((Auth.nameOf ? Auth.nameOf(u) : u.displayName) || '나그네').slice(0, 20));
      await ref.set({ name, score: Math.round(score), combo: Math.round(combo), at: Date.now() });
      return true;
    } catch (e) { return false; }
  }
  /* 명예의 전당 — 게임마다 역대 최고점(khg_mga/<게임>/s/<uid>, 2026-10-18 성일님 "누적 랭킹 명예의 전당도"). 서버에 있는 것보다 높을 때만 올린다.
     휴대폰에 남은 옛 최고 기록은 올리지 않는다(지운 시험 기록이 되살아남) — 이 판부터 쌓인다. */
  async function pushAll(gid, score, combo){
    const D = db(), u = me(); if (!D || !u || !canSend() || !gid) return false;
    try {
      const ref = D.collection('khg_mga').doc(gid).collection('s').doc(u.uid);
      let prev = -1; try { const o = await ref.get(); if (o.exists) prev = +o.data().score || 0; } catch (e) {}
      if (score <= prev) return true;
      const name = (window.KhgNick ? KhgNick.show : String)(((Auth.nameOf ? Auth.nameOf(u) : u.displayName) || '나그네').slice(0, 20));
      await ref.set({ name, score: Math.round(score), combo: Math.round(combo), at: Date.now() });
      return true;
    } catch (e) { return false; }
  }
  async function readAll(gid, n){
    const D = db(); if (!D) return [];
    try {
      const q = await D.collection('khg_mga').doc(gid).collection('s').orderBy('score', 'desc').limit(n || 30).get();
      const out = []; q.forEach(d => out.push(Object.assign({ uid: d.id }, d.data()))); return out;
    } catch (e) { return []; }
  }
  async function readTop(){
    const D = db(); if (!D) return [];
    try {
      const q = await D.collection('khg_mgw').doc(gk()).collection('s').orderBy('score', 'desc').limit(30).get();
      const out = []; q.forEach(d => out.push(Object.assign({ uid: d.id }, d.data()))); return out;
    } catch (e) { return []; }
  }

  /* ---------------- 화면 ---------------- */
  let injected = false;
  function css(){
    if (!injected){
      injected = true;
      const s = document.createElement('style'); s.id = 'arc-style';
      s.textContent = `
#tr-ov{position:absolute;inset:0;z-index:92;display:none;overflow:hidden;font-family:"Gowun Batang",serif;color:#3b2a17;
  background:#20160c url(${UI}hanji.webp) center/cover;--u:1px;-webkit-user-select:none;user-select:none;touch-action:manipulation}
#tr-ov.show{display:block}
#tr-ov:before{content:'';position:absolute;inset:0;background:radial-gradient(120% 90% at 50% 40%,rgba(255,240,205,.0),rgba(60,35,12,.42));pointer-events:none}
#tr-ov .tr-frame{position:absolute;inset:calc(var(--u)*6);border:calc(var(--u)*3) solid #6b4a22;border-radius:calc(var(--u)*14);box-shadow:inset 0 0 0 calc(var(--u)*2) #c9a24a;pointer-events:none}
#tr-ov .tr-hd{position:absolute;left:calc(var(--u)*22);right:calc(var(--u)*62);top:calc(var(--u)*16);height:calc(var(--u)*40);display:flex;align-items:center;gap:calc(var(--u)*14)}
#tr-ov .tr-fever{width:calc(var(--u)*150);display:flex;align-items:center;gap:calc(var(--u)*6)}
#tr-ov .tr-fever img{height:calc(var(--u)*30)}
#tr-ov .tr-fbar{flex:1;height:calc(var(--u)*12);border-radius:99px;background:#3a2a16;border:calc(var(--u)*2) solid #6b4a22;overflow:hidden}
#tr-ov .tr-fbar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#ff7b1a,#ffd23f);transition:width .2s}
#tr-ov .tr-time{flex:1;position:relative;height:calc(var(--u)*24);border-radius:99px;background:#3a2a16;border:calc(var(--u)*2.5) solid #b8862f;overflow:hidden;box-shadow:0 0 calc(var(--u)*10) rgba(240,201,107,.35)}
#tr-ov .tr-time i{position:absolute;left:0;top:0;bottom:0;width:100%;background:linear-gradient(90deg,#f0b43c,#ffe39a);transform-origin:left;}
#tr-ov .tr-time b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:800 calc(var(--u)*15) Hahmlet,serif;color:#3b2a17;text-shadow:0 1px 0 #fff6d8}
#tr-ov .tr-time img{position:absolute;left:calc(var(--u)*4);top:50%;height:calc(var(--u)*30);transform:translateY(-50%)}
#tr-ov.danger .tr-time i{background:linear-gradient(90deg,#d8382a,#ff8a5c)}
#tr-ov.danger .tr-time{animation:tr-pulse .6s infinite alternate}
@keyframes tr-pulse{to{box-shadow:0 0 calc(var(--u)*18) rgba(255,60,40,.85)}}
#tr-ov .tr-score{min-width:calc(var(--u)*150);padding:calc(var(--u)*4) calc(var(--u)*14);border-radius:calc(var(--u)*10);background:#2a1d10;border:calc(var(--u)*2) solid #b8862f;
  color:#ffe6a6;font:800 calc(var(--u)*24) Hahmlet,serif;text-align:right;font-variant-numeric:tabular-nums}
#tr-ov .tr-combo{position:absolute;left:calc(var(--u)*24);top:calc(var(--u)*54);z-index:3;display:flex;align-items:center;gap:calc(var(--u)*4);opacity:0;transform:scale(.6);transition:opacity .15s,transform .15s}
#tr-ov .tr-combo.on{opacity:1;transform:scale(1)}
#tr-ov .tr-combo img{height:calc(var(--u)*30)}
#tr-ov .tr-combo b{font:800 calc(var(--u)*21) Hahmlet,serif;color:#ffb21a;-webkit-text-stroke:calc(var(--u)*1.2) #6b2a0a;text-shadow:0 calc(var(--u)*2) 0 #6b2a0a}
#tr-ov .tr-combo.pop{animation:tr-pop .3s}
@keyframes tr-pop{40%{transform:scale(1.35)}100%{transform:scale(1)}}
#tr-ov.fever:after{content:'';position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 calc(var(--u)*60) rgba(255,140,30,.75);animation:tr-fv .5s infinite alternate}
@keyframes tr-fv{to{box-shadow:inset 0 0 calc(var(--u)*90) rgba(255,200,60,.9)}}
#tr-ov .tr-hint{position:absolute;left:0;right:0;top:calc(var(--u)*60);text-align:center;font-size:calc(var(--u)*14);color:#6b4a22;pointer-events:none}
#tr-ov .tr-board{position:absolute;left:calc(var(--u)*20);right:calc(var(--u)*20);top:var(--bt,calc(var(--u)*86));height:calc(var(--u)*340)}
@keyframes tr-shake{20%,60%{transform:translateX(calc(var(--u)*-8))}40%,80%{transform:translateX(calc(var(--u)*8))}}
@keyframes tr-guide{50%{opacity:.2;transform:scale(1.04)}}
#tr-ov .tr-fly{position:absolute;pointer-events:none;font:800 calc(var(--u)*22) Hahmlet,serif;color:#ffd23f;-webkit-text-stroke:calc(var(--u)*1) #5b3a10;
  text-shadow:0 calc(var(--u)*2) 0 #5b3a10;animation:tr-up .8s ease-out forwards;white-space:nowrap;z-index:5}
#tr-ov .tr-fly.neg{color:#ff6b5c;-webkit-text-stroke-color:#5b100a}
@keyframes tr-up{from{transform:translate(-50%,0) scale(.6);opacity:0}20%{transform:translate(-50%,calc(var(--u)*-10)) scale(1.15);opacity:1}to{transform:translate(-50%,calc(var(--u)*-70)) scale(1);opacity:0}}
#tr-ov .tr-burst{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);font:800 calc(var(--u)*76) Hahmlet,serif;color:#ff4b2b;pointer-events:none;z-index:6;
  -webkit-text-stroke:calc(var(--u)*3) #fff3c4;text-shadow:0 calc(var(--u)*5) 0 #7a1f0a,0 0 calc(var(--u)*30) rgba(255,210,63,.9);animation:tr-burst .9s cubic-bezier(.2,1.5,.4,1) forwards;white-space:nowrap}
#tr-ov .tr-burst.good{color:#ffb21a;font-size:calc(var(--u)*60)}
@keyframes tr-burst{0%{transform:translate(-50%,-50%) scale(.2) rotate(-10deg);opacity:0}25%{transform:translate(-50%,-50%) scale(1.15) rotate(3deg);opacity:1}70%{transform:translate(-50%,-50%) scale(1) rotate(0);opacity:1}100%{transform:translate(-50%,-60%) scale(1.05);opacity:0}}
#tr-ov .tr-rays{position:absolute;left:50%;top:44%;width:calc(var(--u)*520);height:calc(var(--u)*520);margin:calc(var(--u)*-260) 0 0 calc(var(--u)*-260);pointer-events:none;z-index:4;
  background:repeating-conic-gradient(rgba(255,226,140,.55) 0 8deg,rgba(255,226,140,0) 8deg 22deg);border-radius:50%;
  -webkit-mask:radial-gradient(circle,#000 20%,transparent 68%);mask:radial-gradient(circle,#000 20%,transparent 68%);animation:tr-rays .9s ease-out forwards}
@keyframes tr-rays{from{transform:scale(.3) rotate(0);opacity:0}30%{opacity:1}to{transform:scale(1.2) rotate(40deg);opacity:0}}
#tr-ov canvas.tr-fx{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:7}
#tr-ov .tr-plus{position:absolute;right:calc(var(--u)*28);bottom:calc(var(--u)*22);z-index:8;display:none;align-items:center;gap:calc(var(--u)*6);
  padding:calc(var(--u)*8) calc(var(--u)*16);border-radius:99px;border:calc(var(--u)*2) solid #6b4a22;background:linear-gradient(#ffe48a,#f0b43c);
  font:800 calc(var(--u)*16) Hahmlet,serif;color:#3b2a17;animation:tr-guide .7s infinite}
#tr-ov .tr-plus.on{display:flex}
#tr-ov .tr-plus img{height:calc(var(--u)*24)}
#tr-ov .tr-x{position:absolute;right:calc(var(--u)*14);top:calc(var(--u)*12);width:calc(var(--u)*34);height:calc(var(--u)*34);z-index:9;border:0;background:url(${UI}xbtn.webp) center/contain no-repeat;cursor:pointer}
#tr-ov .tr-scr{position:absolute;inset:0;display:none;align-items:center;justify-content:center;z-index:8}
#tr-ov .tr-scr.on{display:flex}
#tr-ov[data-mode=intro] .tr-hd,#tr-ov[data-mode=intro] .tr-board,#tr-ov[data-mode=intro] .tr-combo,#tr-ov[data-mode=res] .tr-hd,#tr-ov[data-mode=res] .tr-board,#tr-ov[data-mode=res] .tr-combo,#tr-ov[data-mode=res] .tr-hint,#tr-ov[data-mode=res] .tr-x,#tr-ov[data-mode=cnt] .tr-x{display:none}
#tr-ov .tr-intro{flex-direction:column;gap:calc(var(--u)*10);text-align:center}
#tr-ov .tr-intro .logo{height:calc(var(--u)*90)}
#tr-ov .tr-intro h2{margin:0;font:800 calc(var(--u)*40) Hahmlet,serif;color:#3b2a17;letter-spacing:.02em}
#tr-ov .tr-intro p{margin:0;font-size:calc(var(--u)*15);color:#5b4325;line-height:1.5}
#tr-ov .tr-intro .meta{display:flex;gap:calc(var(--u)*16);align-items:center;justify-content:center;font-size:calc(var(--u)*14);color:#5b4325}
#tr-ov .tr-intro .meta img{height:calc(var(--u)*34);vertical-align:middle}
#tr-ov .tr-btn{border:0;cursor:pointer;font:800 calc(var(--u)*22) Hahmlet,serif;color:#3b2a17;background:url(${UI}btn_gold.webp) center/100% 100% no-repeat;
  padding:calc(var(--u)*12) calc(var(--u)*44);filter:drop-shadow(0 calc(var(--u)*4) calc(var(--u)*6) rgba(0,0,0,.3))}
#tr-ov .tr-btn.big{font-size:calc(var(--u)*28);padding:calc(var(--u)*14) calc(var(--u)*64);animation:tr-breath 1.4s infinite}
#tr-ov .tr-btn.sub{background-image:url(${UI}btn_cream.webp);font-size:calc(var(--u)*18);padding:calc(var(--u)*10) calc(var(--u)*28)}
@keyframes tr-breath{50%{transform:scale(1.05)}}
#tr-ov .tr-count{font:800 calc(var(--u)*150) Hahmlet,serif;color:#b0352a;-webkit-text-stroke:calc(var(--u)*4) #fff3c4;text-shadow:0 calc(var(--u)*8) 0 #5b1a0a;animation:tr-cnt .8s ease-out}
@keyframes tr-cnt{from{transform:scale(2.2);opacity:0}30%{opacity:1}to{transform:scale(1);opacity:.9}}
#tr-ov .tr-res{gap:calc(var(--u)*14);padding:calc(var(--u)*20) calc(var(--u)*26);align-items:stretch}
#tr-ov .tr-col{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*8);min-width:0}
#tr-ov .tr-col.l{width:30%}
#tr-ov .tr-col.m{flex:1}
#tr-ov .tr-col.r{width:31%;justify-content:flex-start}
#tr-ov .tr-best{position:relative;padding:calc(var(--u)*6) calc(var(--u)*26);color:#fff;font:800 calc(var(--u)*17) Hahmlet,serif;background:url(${UI}rib_red.webp) center/100% 100% no-repeat;animation:tr-pop .5s}
#tr-ov .tr-big{font:800 calc(var(--u)*58) Hahmlet,serif;color:#5a3a12;line-height:1;text-shadow:0 calc(var(--u)*3) 0 #f3d58a;font-variant-numeric:tabular-nums}
#tr-ov .tr-grade{width:calc(var(--u)*86);height:calc(var(--u)*86);border-radius:50%;display:flex;align-items:center;justify-content:center;
  font:800 calc(var(--u)*50) Hahmlet,serif;color:#5a3a12;background:radial-gradient(circle at 35% 30%,#fff1b0,#e0a52a 60%,#a36d14);
  border:calc(var(--u)*4) solid #7a4f12;box-shadow:0 0 calc(var(--u)*22) rgba(255,210,63,.8);animation:tr-seal .6s cubic-bezier(.2,1.6,.4,1) backwards .5s}
#tr-ov .tr-grade.C,#tr-ov .tr-grade.B{background:radial-gradient(circle at 35% 30%,#fff,#c9c3b5 60%,#8d8676);box-shadow:none}
@keyframes tr-seal{from{transform:scale(2.4) rotate(-30deg);opacity:0}}
#tr-ov .tr-stats{width:100%;display:flex;flex-direction:column;gap:calc(var(--u)*4)}
#tr-ov .tr-stats div{display:flex;justify-content:space-between;padding:calc(var(--u)*4) calc(var(--u)*12);border-radius:calc(var(--u)*8);background:#3b2a17;color:#f3dfb2;font-size:calc(var(--u)*14)}
#tr-ov .tr-stats b{font-family:Hahmlet,serif;color:#ffe39a}
#tr-ov .tr-chest{position:relative;height:calc(var(--u)*140)}
#tr-ov .tr-chest img{height:100%;filter:drop-shadow(0 0 calc(var(--u)*18) rgba(255,210,63,.7))}
#tr-ov .tr-chest.shut{animation:tr-wobble .5s infinite;cursor:pointer}
@keyframes tr-wobble{25%{transform:rotate(-5deg)}75%{transform:rotate(5deg)}}
#tr-ov .tr-loot{display:flex;gap:calc(var(--u)*14);justify-content:center;flex-wrap:wrap}
#tr-ov .tr-loot div{display:flex;flex-direction:column;align-items:center;font:800 calc(var(--u)*22) Hahmlet,serif;color:#b0352a;animation:tr-pop .4s backwards}
#tr-ov .tr-loot img{height:calc(var(--u)*40)}
#tr-ov .tr-loot small{font:700 calc(var(--u)*12) "Gowun Batang",serif;color:#5b4325}
#tr-ov .tr-x2{font:700 calc(var(--u)*12) "Gowun Batang",serif;color:#fff;background:#b0352a;border-radius:99px;padding:calc(var(--u)*2) calc(var(--u)*10)}
#tr-ov .tr-lg{width:100%;background:#2a1d10;border:calc(var(--u)*3) solid #6b4a22;border-radius:calc(var(--u)*12);padding:calc(var(--u)*10);color:#f3dfb2;box-shadow:inset 0 0 0 calc(var(--u)*2) #b8862f}
#tr-ov .tr-lg h4{margin:0 0 calc(var(--u)*6);text-align:center;font:800 calc(var(--u)*16) Hahmlet,serif;color:#ffe39a}
#tr-ov .tr-lg .crest{display:flex;align-items:center;gap:calc(var(--u)*8);justify-content:center;font:800 calc(var(--u)*16) Hahmlet,serif}
#tr-ov .tr-lg .crest img{height:calc(var(--u)*44)}
#tr-ov .tr-lg .nx{margin:calc(var(--u)*6) 0;font-size:calc(var(--u)*12);text-align:center;color:#d8c28e}
#tr-ov .tr-lg .nx i{display:block;height:calc(var(--u)*7);border-radius:99px;background:#4a3820;margin-top:calc(var(--u)*3);overflow:hidden}
#tr-ov .tr-lg .nx i b{display:block;height:100%;background:linear-gradient(90deg,#f0b43c,#ffe39a)}
#tr-ov .tr-lg ol{list-style:none;margin:0;padding:0;font-size:calc(var(--u)*13);max-height:calc(var(--u)*130);overflow-y:auto}
#tr-ov .tr-lg li{display:flex;gap:calc(var(--u)*6);padding:calc(var(--u)*3) calc(var(--u)*6);border-radius:calc(var(--u)*6)}
#tr-ov .tr-lg li span:nth-child(2){flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#tr-ov .tr-lg li.me{background:linear-gradient(90deg,#b8862f,#7a5a1e);color:#fff;font-weight:700}
#tr-ov .tr-lg .pct{text-align:center;font:800 calc(var(--u)*18) Hahmlet,serif;color:#ffe39a;margin:calc(var(--u)*4) 0}
#tr-ov .tr-lg .up{color:#7dff8a;font-weight:700}
#tr-ov .tr-lg .login{display:block;margin:calc(var(--u)*6) auto 0;border:calc(var(--u)*1.5) solid #b8862f;background:#3b2a17;color:#ffe39a;border-radius:99px;
  padding:calc(var(--u)*5) calc(var(--u)*14);font:700 calc(var(--u)*12) "Gowun Batang",serif;cursor:pointer}
#tr-ov .tr-wrong{font-size:calc(var(--u)*12);color:#5b4325;background:rgba(255,248,230,.85);border:calc(var(--u)*1.5) solid #b8862f;border-radius:calc(var(--u)*8);padding:calc(var(--u)*6) calc(var(--u)*10);max-width:100%}
#tr-ov .tr-wrong a{color:#b0352a;font-weight:700;cursor:pointer;text-decoration:underline}
#tr-ov .tr-acts{display:flex;gap:calc(var(--u)*12);align-items:center;justify-content:center;flex-wrap:wrap}
#tr-entry{display:flex;align-items:center;gap:10px;margin:2px 0 8px 22px;padding:6px 12px 6px 8px;border-radius:12px;cursor:pointer;
  background:linear-gradient(90deg,#3b2a17,#24180c);border:1px solid #b8862f;color:#f7ead0;font-family:"Gowun Batang",serif;box-shadow:0 2px 8px rgba(0,0,0,.25)}
#tr-entry img{height:40px}
#tr-entry .t{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.25}
#tr-entry .t b{font-family:Hahmlet,"Gowun Batang",serif;font-weight:800;color:#ffd77a;font-size:15px}
#tr-entry .t small{font-size:12px;color:#d8c28e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#tr-entry .go{font-family:Hahmlet,serif;font-weight:800;font-size:14px;color:#3b2a17;background:linear-gradient(#ffe48a,#f0b43c);border-radius:99px;padding:5px 14px;animation:tr-breath 1.6s infinite}
/* ===== 시안 그림 부품(2026-10-14 2차, 성일님 "뼈대 그림은 그대로 쓰고 안에 이미지만 바꾸는 식으로") — 제미나이 tr_*·ic_*·md_* ===== */
#tr-ov{background:#2a1d10 url(${UI}tr_bg.webp) center/100% 100% no-repeat}
#tr-ov:before,#tr-ov .tr-frame{display:none}
#tr-ov .tr-hd{top:calc(var(--u)*18)}
#tr-ov .tr-fever{width:calc(var(--u)*170);position:relative}
#tr-ov .tr-fever img{height:calc(var(--u)*46);position:relative;z-index:2;filter:drop-shadow(0 calc(var(--u)*2) calc(var(--u)*3) rgba(0,0,0,.35))}
#tr-ov .tr-fbar{margin-left:calc(var(--u)*-14);height:calc(var(--u)*16);background:#2a1b0d;border:calc(var(--u)*3) solid #5b3d1c;box-shadow:0 0 0 calc(var(--u)*1.5) #c9a24a}
#tr-ov .tr-fbar i{background:linear-gradient(90deg,#ff5a1a,#ffb02e,#ffe27a)}
#tr-ov .tr-fever:after{text-shadow:0 0 calc(var(--u)*3) #f6e3b8,0 0 calc(var(--u)*3) #f6e3b8;content:'FEVER';position:absolute;left:calc(var(--u)*2);bottom:calc(var(--u)*-13);width:calc(var(--u)*46);text-align:center;font:800 calc(var(--u)*9) Hahmlet,serif;color:#3b2a17;letter-spacing:.05em}
#tr-ov .tr-time{height:calc(var(--u)*28);background:#2a1b0d;border:calc(var(--u)*3) solid #5b3d1c;box-shadow:0 0 0 calc(var(--u)*2) #c9a24a,0 0 calc(var(--u)*14) rgba(255,210,90,.5)}
#tr-ov .tr-time i{background:linear-gradient(180deg,#ffe9a0,#f6b73c 55%,#e08d18)}
#tr-ov .tr-time b{color:#3b2a17;text-shadow:0 1px 0 #fff3c8}
#tr-ov .tr-score{background:linear-gradient(#3d2814,#22160a);border:calc(var(--u)*3) solid #5b3d1c;box-shadow:0 0 0 calc(var(--u)*1.5) #c9a24a,inset 0 calc(var(--u)*2) 0 rgba(255,255,255,.08);border-radius:calc(var(--u)*12);color:#fff1c8;min-width:calc(var(--u)*190)}
#tr-ov .tr-combo{left:calc(var(--u)*80);top:calc(var(--u)*58)}
#tr-ov .tr-combo b{background:linear-gradient(180deg,#fff6b0,#ffb52a 45%,#e2450f);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-stroke:calc(var(--u)*1.4) #5b1a06;text-shadow:none;font-size:calc(var(--u)*24)}
#tr-ov .tr-combo img{height:calc(var(--u)*36)}
#tr-ov .tr-mascot{position:absolute;left:calc(var(--u)*18);bottom:calc(var(--u)*10);height:calc(var(--u)*112);z-index:3;pointer-events:none;filter:drop-shadow(0 calc(var(--u)*4) calc(var(--u)*4) rgba(0,0,0,.3));transform-origin:bottom center}
#tr-ov .tr-mascot.cheer{animation:tr-cheer .45s}
#tr-ov .tr-mascot.oops{animation:tr-shake .35s}
@keyframes tr-cheer{30%{transform:translateY(calc(var(--u)*-22)) rotate(-6deg)}60%{transform:translateY(0) rotate(4deg)}}
#tr-ov .tr-wk{position:absolute;right:calc(var(--u)*18);bottom:calc(var(--u)*14);z-index:3;display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*2);
  padding:calc(var(--u)*6) calc(var(--u)*10);border-radius:calc(var(--u)*10);background:rgba(34,22,10,.88);border:calc(var(--u)*2) solid #8a6a2e;color:#f6e3b8;font:700 calc(var(--u)*12) "Gowun Batang",serif;text-align:center}
#tr-ov .tr-wk img{height:calc(var(--u)*40)}
#tr-ov .tr-wk .up{color:#7dff8a}
#tr-ov[data-mode=intro] .tr-wk,#tr-ov[data-mode=res] .tr-wk,#tr-ov[data-mode=intro] .tr-mascot{display:none}
#tr-ov .tr-res .tr-col.l{width:29%;margin-left:calc(var(--u)*70)}
#tr-ov .tr-panel{position:relative;width:100%;display:flex;flex-direction:column;align-items:center;padding:calc(var(--u)*26) calc(var(--u)*10) calc(var(--u)*10);
  background:#f4e4c1;border:calc(var(--u)*4) solid #6b4a22;border-radius:calc(var(--u)*10);box-shadow:inset 0 0 0 calc(var(--u)*2) #c9a24a,0 calc(var(--u)*6) calc(var(--u)*12) rgba(0,0,0,.3)}
#tr-ov .tr-panel:before{content:'';position:absolute;left:50%;top:calc(var(--u)*-60);width:calc(var(--u)*300);height:calc(var(--u)*300);margin-left:calc(var(--u)*-150);z-index:-1;pointer-events:none;
  background:repeating-conic-gradient(rgba(255,214,90,.55) 0 7deg,rgba(255,214,90,0) 7deg 20deg);border-radius:50%;-webkit-mask:radial-gradient(circle,#000 25%,transparent 70%);mask:radial-gradient(circle,#000 25%,transparent 70%);animation:tr-spin 12s linear infinite}
@keyframes tr-spin{to{transform:rotate(360deg)}}
#tr-ov .tr-best{position:absolute;top:calc(var(--u)*-22);left:50%;transform:translateX(-50%);white-space:nowrap;padding:calc(var(--u)*8) calc(var(--u)*34);
  background:linear-gradient(90deg,#d6334d,#f08a24,#f4d03f,#3fb37f,#3b7fd4,#8e44ad);border:calc(var(--u)*2) solid #5b2a10;border-radius:calc(var(--u)*6);
  clip-path:polygon(0 0,100% 0,96% 50%,100% 100%,0 100%,4% 50%);text-shadow:0 calc(var(--u)*2) 0 #5b2a10;font-size:calc(var(--u)*17)}
#tr-ov .tr-grade{width:calc(var(--u)*104);height:calc(var(--u)*116);border:0;border-radius:0;box-shadow:none;background:url(${UI}tr_seal.webp) center/contain no-repeat;
  font-size:calc(var(--u)*42);color:#6b3f0a;padding-bottom:calc(var(--u)*22);text-shadow:0 calc(var(--u)*1.5) 0 #fff3c4}
#tr-ov .tr-grade.C,#tr-ov .tr-grade.B{background:url(${UI}tr_seal.webp) center/contain no-repeat;filter:saturate(.25) brightness(1.05)}
#tr-ov .tr-stats{margin-top:calc(var(--u)*6)}
#tr-ov .tr-stats div{background:linear-gradient(#4a3219,#2e1e0e);border:calc(var(--u)*1.5) solid #8a6a2e;border-radius:99px}
#tr-ov .tr-chest{height:calc(var(--u)*150)}
#tr-ov .tr-chest:before{content:'';position:absolute;left:50%;top:50%;width:calc(var(--u)*320);height:calc(var(--u)*320);margin:calc(var(--u)*-160) 0 0 calc(var(--u)*-160);z-index:-1;
  background:repeating-conic-gradient(rgba(255,226,140,.7) 0 6deg,rgba(255,226,140,0) 6deg 16deg);border-radius:50%;-webkit-mask:radial-gradient(circle,#000 18%,transparent 66%);mask:radial-gradient(circle,#000 18%,transparent 66%);animation:tr-spin 9s linear infinite;opacity:0;transition:opacity .4s}
#tr-ov .tr-chest.open:before{opacity:1}
#tr-ov .tr-loot div{color:#c0392b;text-shadow:0 calc(var(--u)*2) 0 #fff3c4}
#tr-ov .tr-lg{background:url(${UI}tr_scorebox.webp) center/100% 100% no-repeat;border:0;box-shadow:none;padding:calc(var(--u)*30) calc(var(--u)*40) calc(var(--u)*28);box-sizing:border-box;min-height:calc(var(--u)*300)}
#tr-ov .tr-lg h4{position:relative;margin:calc(var(--u)*-6) auto calc(var(--u)*8);width:max-content;padding:calc(var(--u)*4) calc(var(--u)*18);background:#3a2614;border:calc(var(--u)*2) solid #c9a24a;border-radius:calc(var(--u)*8)}
#tr-ov .tr-lg li{align-items:center;background:rgba(0,0,0,.25);margin-bottom:calc(var(--u)*3)}
#tr-ov .tr-lg li img{height:calc(var(--u)*22)}
#tr-ov .tr-lg li.me{background:linear-gradient(90deg,#c9a24a,#8a6a2e);box-shadow:0 0 calc(var(--u)*8) rgba(255,210,63,.7)}
#tr-ov .tr-res .tr-mascot{display:block}
#tr-ov .tr-wrong{background:#f4e4c1;border:calc(var(--u)*2) solid #8a6a2e;display:flex;align-items:center;gap:calc(var(--u)*6)}
#tr-ov .tr-wrong img{height:calc(var(--u)*26)}
#tr-ov .tr-btn.sub{color:#3b2a17}
@media (prefers-reduced-motion: reduce){#tr-ov *,#tr-entry .go{animation:none!important;transition:none!important}}
/* ===== 오락실 고르기 화면(hub)·목록 띠 ===== */
#tr-ov[data-mode=hub] .tr-hd,#tr-ov[data-mode=hub] .tr-board,#tr-ov[data-mode=hub] .tr-combo,#tr-ov[data-mode=hub] .tr-wk,#tr-ov[data-mode=hub] .tr-hint{display:none}
#tr-ov[data-mode=grow] .tr-hd,#tr-ov[data-mode=grow] .tr-board,#tr-ov[data-mode=grow] .tr-combo,#tr-ov[data-mode=grow] .tr-wk,#tr-ov[data-mode=grow] .tr-hint,#tr-ov[data-mode=grow] .tr-mascot{display:none}
#tr-ov .tr-grow .tr-back{position:absolute;left:calc(var(--u)*20);top:calc(var(--u)*16);border:calc(var(--u)*1.5) solid #8a6a2e;background:#f4e4c1;color:#3b2a17;border-radius:99px;padding:calc(var(--u)*6) calc(var(--u)*16);font:700 calc(var(--u)*14) "Gowun Batang",serif;cursor:pointer;z-index:2}
#tr-ov .tr-hub .hubrow{display:flex;gap:calc(var(--u)*14)}
#tr-ov .tr-growp .gtop{text-align:center;font-size:calc(var(--u)*14);color:#f3dfb2}
#tr-ov .tr-growp .gtop b{color:#ffe39a}
#tr-ov .tr-growp b.up,#tr-ov .tr-growp .up b,#tr-ov .tr-stats .gup{color:#7dff8a}
#tr-ov .tr-growp .dn b,#tr-ov .tr-stats .gdn{color:#ff8a7a}
#tr-ov .tr-growp .gbody{flex:1;min-height:0;display:flex;flex-direction:column;gap:calc(var(--u)*6)}
#tr-ov .tr-growp .gchips{display:flex;flex-wrap:wrap;gap:calc(var(--u)*6);justify-content:center}
#tr-ov .tr-growp .gchips span{background:rgba(0,0,0,.3);border:calc(var(--u)*1) solid #6b4a22;border-radius:99px;padding:calc(var(--u)*3) calc(var(--u)*10);font-size:calc(var(--u)*13)}
#tr-ov .tr-growp .gchips b{font-family:Hahmlet,serif;color:#ffe39a;font-variant-numeric:tabular-nums}
#tr-ov .tr-growp .gchips .bst{border-color:#c9a24a}
#tr-ov .tr-growp .gchart{width:100%;flex:1;min-height:0;background:rgba(0,0,0,.22);border-radius:calc(var(--u)*8)}
#tr-ov .tr-growp .glegend{display:flex;gap:calc(var(--u)*14);align-items:center;font-size:calc(var(--u)*12);color:#d8c28e}
#tr-ov .tr-growp .glegend span:before{content:'';display:inline-block;width:calc(var(--u)*18);height:calc(var(--u)*3);margin-right:calc(var(--u)*5);vertical-align:middle;background:#ffd23f;border-radius:2px}
#tr-ov .tr-growp .glegend .la:before{background:repeating-linear-gradient(90deg,#7fb4ff 0 calc(var(--u)*5),transparent calc(var(--u)*5) calc(var(--u)*9))}
#tr-ov .tr-growp .glegend em{margin-left:auto;font-style:normal}
#tr-ov .tr-growp .gwn{text-align:center;font-size:calc(var(--u)*13);color:#d8c28e;border-top:calc(var(--u)*1) solid #4a3820;padding-top:calc(var(--u)*6)}
#tr-ov .tr-growp .gwn b{color:#ffe39a}
#tr-ov .tr-growp .gempty{margin:auto;text-align:center;color:#d8c28e;font-size:calc(var(--u)*14)}
#tr-ov[data-mode=hof] .tr-hd,#tr-ov[data-mode=hof] .tr-board,#tr-ov[data-mode=hof] .tr-combo,#tr-ov[data-mode=hof] .tr-wk,#tr-ov[data-mode=hof] .tr-hint,#tr-ov[data-mode=hof] .tr-mascot{display:none}
#tr-ov .tr-hub{flex-direction:column;gap:calc(var(--u)*14);padding:calc(var(--u)*24) calc(var(--u)*40)}
#tr-ov .tr-hub h2{margin:0;font:800 calc(var(--u)*34) Hahmlet,serif;color:#3b2a17;text-shadow:0 calc(var(--u)*2) 0 #f3d58a}
#tr-ov .tr-hub .games{display:flex;gap:calc(var(--u)*22);justify-content:center;flex-wrap:wrap}
#tr-ov .tr-hub .g{width:calc(var(--u)*190);height:calc(var(--u)*244);cursor:pointer;border:0;background:url(${UI}tr_card.webp) center/100% 100% no-repeat;
  display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:calc(var(--u)*4);padding:calc(var(--u)*58) calc(var(--u)*22) calc(var(--u)*18);
  font-family:"Gowun Batang",serif;color:#3b2a17;filter:drop-shadow(0 calc(var(--u)*6) calc(var(--u)*6) rgba(40,20,5,.35));transition:transform .15s}
#tr-ov .tr-hub .g:active{transform:scale(.96)}
#tr-ov .tr-hub .g > img{height:calc(var(--u)*64);max-width:90%;object-fit:contain}
#tr-ov .tr-hub .g b{font:800 calc(var(--u)*20) Hahmlet,serif}
#tr-ov .tr-hub .g small{font-size:calc(var(--u)*11.5);color:#5b4325;line-height:1.3;text-align:center;word-break:keep-all}
#tr-ov .tr-hub .g .lgn{display:flex;align-items:center;gap:calc(var(--u)*4);font:700 calc(var(--u)*12) "Gowun Batang",serif;color:#6b4a22;margin-top:auto;margin-bottom:calc(var(--u)*14)}
#tr-ov .tr-hub .g .lgn img{height:calc(var(--u)*24)}
#tr-ov .tr-hub .g .lgn .lt{display:flex;flex-direction:column;align-items:flex-start;line-height:1.25;white-space:nowrap}
#tr-ov .tr-hub .g .lgn .lt b{font:800 calc(var(--u)*13) "Gowun Batang",serif;color:#4a3216}
#tr-ov .tr-hub .g .new{position:absolute;top:calc(var(--u)*22);right:calc(var(--u)*16);background:#b0352a;color:#fff;font:800 calc(var(--u)*10) Hahmlet,serif;padding:calc(var(--u)*2) calc(var(--u)*6);border-radius:99px}
#tr-ov .tr-intro .tr-back{position:absolute;left:calc(var(--u)*20);top:calc(var(--u)*16);border:calc(var(--u)*1.5) solid #8a6a2e;background:#f4e4c1;color:#3b2a17;border-radius:99px;
  padding:calc(var(--u)*5) calc(var(--u)*14);font:700 calc(var(--u)*13) "Gowun Batang",serif;cursor:pointer}
#tr-ov .tr-ipanel{position:relative;display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*9);padding:calc(var(--u)*18) calc(var(--u)*46) calc(var(--u)*20);
  background:#f4e4c1;border:calc(var(--u)*4) solid #6b4a22;border-radius:calc(var(--u)*12);box-shadow:inset 0 0 0 calc(var(--u)*2) #c9a24a,0 calc(var(--u)*8) calc(var(--u)*18) rgba(0,0,0,.35);max-width:calc(var(--u)*640)}
#tr-ov .tr-ipanel .logo{margin-top:calc(var(--u)*-56);height:calc(var(--u)*86)}
#tr-ov .tr-hub h2{background:#f4e4c1;border:calc(var(--u)*3) solid #6b4a22;border-radius:calc(var(--u)*10);padding:calc(var(--u)*2) calc(var(--u)*30);box-shadow:inset 0 0 0 calc(var(--u)*1.5) #c9a24a}
#tr-ov .tr-res .tr-col.r{justify-content:center;gap:calc(var(--u)*6)}
#tr-ov .tr-res .tr-col.r .tr-lg{min-height:calc(var(--u)*270)}
#tr-ov .tr-gorow{display:flex;align-items:center;gap:calc(var(--u)*12);flex-wrap:wrap;justify-content:center}
#tr-ov .tr-gorow .rv b{color:#b0352a}
#tr-ov .tr-hub .g .wn{position:absolute;top:calc(var(--u)*22);left:calc(var(--u)*16);background:#3b2a17;color:#ffe39a;font:800 calc(var(--u)*10) Hahmlet,serif;padding:calc(var(--u)*2) calc(var(--u)*7);border-radius:99px;border:calc(var(--u)*1) solid #c9a24a}
#tr-ov.rv .tr-score,#tr-ov.rv .tr-fever,#tr-ov.rv .tr-wk,#tr-ov.rv .tr-plus{visibility:hidden}
#tr-ov .tr-rvres{align-self:center;display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*8);background:#f4e4c1;border:calc(var(--u)*3) solid #6b4a22;border-radius:calc(var(--u)*14);box-shadow:inset 0 0 0 calc(var(--u)*2) #c9a24a;padding:calc(var(--u)*18) calc(var(--u)*44) calc(var(--u)*22);min-width:calc(var(--u)*380)}
#tr-ov .tr-rvres h3{margin:0;font:800 calc(var(--u)*24) Hahmlet,serif;color:#3b2a17}
#tr-ov .tr-rvres .tr-big small{font-size:.45em;color:#6b5530}
#tr-ov .tr-rvres p{margin:0;font-size:calc(var(--u)*15);color:#5b4325}
#tr-ov .tr-rvres p.left b{color:#b0352a;font-size:1.15em}
#tr-ov .tr-rvres .tr-acts{display:flex;gap:calc(var(--u)*12);align-items:center;margin-top:calc(var(--u)*6)}
#tr-ov .tr-lg .lgtabs{display:flex;justify-content:center;gap:calc(var(--u)*4);margin:calc(var(--u)*-6) auto calc(var(--u)*8)}
#tr-ov .tr-lg .lgtabs button{border:calc(var(--u)*2) solid #6b4a22;background:#2a1d10;color:#c9b07a;border-radius:calc(var(--u)*8);padding:calc(var(--u)*4) calc(var(--u)*10);font:800 calc(var(--u)*13) Hahmlet,serif;cursor:pointer;white-space:nowrap}
#tr-ov .tr-lg .lgtabs button.on{background:#3a2614;border-color:#c9a24a;color:#ffe39a}
#tr-ov .tr-lg.all .crest,#tr-ov .tr-lg.all .lgbody{display:none}
#tr-ov .tr-lg:not(.all) .lgall{display:none}
#tr-ov .tr-lg .lgall ol{max-height:calc(var(--u)*190)}
#tr-ov .tr-hub .hofbtn{display:flex;align-items:center;gap:calc(var(--u)*8);border:calc(var(--u)*2.5) solid #6b4a22;background:#3a2614;color:#ffe39a;border-radius:99px;padding:calc(var(--u)*6) calc(var(--u)*22) calc(var(--u)*6) calc(var(--u)*10);font:800 calc(var(--u)*17) Hahmlet,serif;cursor:pointer;box-shadow:inset 0 0 0 calc(var(--u)*1.5) #c9a24a,0 calc(var(--u)*3) 0 #2a1d10}
#tr-ov .tr-hub .hofbtn img{height:calc(var(--u)*34)}
#tr-ov .tr-hub .hofbtn:active{transform:translateY(calc(var(--u)*2))}
#tr-ov .tr-hof .tr-back{position:absolute;left:calc(var(--u)*20);top:calc(var(--u)*16);border:calc(var(--u)*1.5) solid #8a6a2e;background:#f4e4c1;color:#3b2a17;border-radius:99px;padding:calc(var(--u)*6) calc(var(--u)*16);font:700 calc(var(--u)*14) "Gowun Batang",serif;cursor:pointer;z-index:2}
#tr-ov .tr-hofp{width:calc(var(--u)*600);max-width:92%;height:calc(var(--u)*380);box-sizing:border-box;background:#2a1d10;border:calc(var(--u)*3) solid #6b4a22;border-radius:calc(var(--u)*14);box-shadow:inset 0 0 0 calc(var(--u)*2) #b8862f;padding:calc(var(--u)*12) calc(var(--u)*16);color:#f3dfb2;display:flex;flex-direction:column;gap:calc(var(--u)*8)}
#tr-ov .tr-hofp h4{margin:0;display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*8);font:800 calc(var(--u)*22) Hahmlet,serif;color:#ffe39a}
#tr-ov .tr-hofp h4 img{height:calc(var(--u)*38)}
#tr-ov .tr-hofp h4 small{font:400 calc(var(--u)*12) "Gowun Batang",serif;color:#d8c28e;margin-left:calc(var(--u)*4)}
#tr-ov .tr-hofp .hoftabs{display:flex;gap:calc(var(--u)*6);justify-content:center}
#tr-ov .tr-hofp .hoftabs button{flex:1;display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*6);border:calc(var(--u)*2) solid #6b4a22;background:#3b2a17;color:#c9b07a;border-radius:calc(var(--u)*9);padding:calc(var(--u)*5) calc(var(--u)*6);font:800 calc(var(--u)*14) Hahmlet,serif;cursor:pointer;white-space:nowrap}
#tr-ov .tr-hofp .hoftabs button img{height:calc(var(--u)*24)}
#tr-ov .tr-hofp .hoftabs button.on{border-color:#c9a24a;background:#5a3e1c;color:#ffe39a}
#tr-ov .tr-hofp .hofbody{flex:1;min-height:0;overflow-y:auto}
#tr-ov .tr-hofp ol{list-style:none;margin:0;padding:0;font-size:calc(var(--u)*15);columns:2;column-gap:calc(var(--u)*12)}
#tr-ov .tr-hofp li{display:flex;gap:calc(var(--u)*8);align-items:center;padding:calc(var(--u)*4) calc(var(--u)*8);border-radius:calc(var(--u)*6);background:rgba(0,0,0,.25);margin-bottom:calc(var(--u)*4);break-inside:avoid}
#tr-ov .tr-hofp li span:first-child{width:calc(var(--u)*26);text-align:center;font-variant-numeric:tabular-nums}
#tr-ov .tr-hofp li span:nth-child(2){flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#tr-ov .tr-hofp li span:last-child{font-variant-numeric:tabular-nums}
#tr-ov .tr-hofp li span:nth-child(3){font-variant-numeric:tabular-nums}
#tr-ov li .khg-rep{flex:none;align-self:center;margin:0;padding:calc(var(--u)*1) calc(var(--u)*7);border-radius:calc(var(--u)*9);border:1px solid rgba(255,255,255,.28);background:none;color:inherit;opacity:.7;font:inherit;font-size:calc(var(--u)*11);font-weight:400;line-height:1.4}
#tr-ov .tr-hofp li img{height:calc(var(--u)*22)}
#tr-ov .tr-hofp li.me{background:linear-gradient(90deg,#c9a24a,#8a6a2e);color:#fff;font-weight:700}
#tr-ov .tr-hofp .nx,#tr-ov .tr-hofp .pct{text-align:center;color:#d8c28e;margin-top:calc(var(--u)*30)}
#tr-ov .tr-hofp .login{display:block;margin:calc(var(--u)*10) auto 0;border:calc(var(--u)*1.5) solid #b8862f;background:#3b2a17;color:#ffe39a;border-radius:99px;padding:calc(var(--u)*6) calc(var(--u)*16);font:700 calc(var(--u)*13) "Gowun Batang",serif;cursor:pointer}
#tr-ov .tr-res .tr-wrong{font-size:calc(var(--u)*11.5);line-height:1.35;padding:calc(var(--u)*5) calc(var(--u)*8)}
#tr-ov .tr-wrong > span{display:flex;flex-direction:column;gap:calc(var(--u)*3);min-width:0;flex:1}
#tr-ov .tr-wrong em{font-style:normal;font-weight:700;color:#6b4a22}
#tr-ov .tr-wrong .yr{font-style:normal;white-space:nowrap}
#tr-ov .tr-wrong .wi{display:flex;align-items:baseline;justify-content:space-between;gap:calc(var(--u)*8)}
#tr-ov .tr-wrong .wi > span{min-width:0;word-break:keep-all}
#tr-ov .tr-wrong .wi a{white-space:nowrap;flex:none}
#tr-ov .tr-col.m.many{gap:calc(var(--u)*4)}
#tr-ov .tr-col.m.many .tr-chest{height:calc(var(--u)*96)}
#tr-ov .tr-col.m.many .tr-loot{flex-wrap:nowrap;gap:calc(var(--u)*8)}
#tr-ov .tr-col.m.many .tr-loot div{font-size:calc(var(--u)*17)}
#tr-ov .tr-col.m.many .tr-loot img{height:calc(var(--u)*30)}
#tr-ov .tr-col.m.many .tr-loot small{font-size:calc(var(--u)*10);max-width:calc(var(--u)*70);text-align:center;line-height:1.15}
#tr-entry .icons{display:flex}
#tr-entry .icons img{height:36px;margin-left:-8px}
#tr-entry .icons img:first-child{margin-left:0}
`;
      document.head.appendChild(s);
    }
    // 게임마다 판 CSS 를 한 번씩
    ORDER.forEach(id => {
      const g = GAMES[id]; if (g._css || !g.css) return; g._css = true;
      const s = document.createElement('style'); s.id = 'arc-style-' + id; s.textContent = g.css; document.head.appendChild(s);
    });
  }
  function host(){ return document.getElementById('wrap') || document.body; }
  /* 주인공 그림 — 지금 신분(노비·양인·중인·양반·재상·왕)의 전투 그림. 새로 그리지 않는다(확정 캐릭터). boss.js battleImg 와 같은 규칙 */
  function heroImg(){
    let id = null; try { id = window.Rank && Rank.get && Rank.get().tier && Rank.get().tier.id; } catch (e) {}
    return ['nobi', 'yangin', 'jungin', 'yangban', 'jaesang', 'wang'].indexOf(id) >= 0 ? 'assets/player/' + id + '/battle.png' : 'assets/player/battle.png';
  }
  function hero(kind){ const m = ov && ov.querySelector('.tr-mascot'); if (!m) return; m.classList.remove('cheer', 'oops'); void m.offsetWidth; m.classList.add(kind); }
  let ov = null;
  function el(tag, cls, html){ const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function build(){
    css();
    if (ov && ov.parentNode === host()) return ov;
    ov = document.getElementById('tr-ov') || el('div');
    ov.id = 'tr-ov';
    ov.innerHTML =
      '<div class="tr-hd"><div class="tr-fever"><img src="' + UI + 'tr_fever.webp" alt=""><div class="tr-fbar"><i></i></div></div>' +
      '<div class="tr-time"><i></i><img src="' + UI + 'tl_hourglass.webp" alt=""><b>60초</b></div><div class="tr-score">0</div></div>' +
      '<div class="tr-combo"><img src="' + UI + 'tl_flame.webp" alt=""><b>COMBO x0</b></div>' +
      '<div class="tr-hint"></div>' +
      '<div class="tr-board"></div>' +
      '<img class="tr-mascot" alt="" src="' + heroImg() + '"><div class="tr-wk"></div>' +
      '<canvas class="tr-fx"></canvas>' +
      '<button class="tr-plus tr-noblip" type="button"><img src="' + UI + 'tl_hourglass.webp" alt="">광고 보고 +30초</button>' +
      '<button class="tr-x tr-noblip" type="button" aria-label="닫기"></button>' +
      '<div class="tr-scr tr-hub"></div><div class="tr-scr tr-hof"></div><div class="tr-scr tr-grow"></div><div class="tr-scr tr-intro"></div><div class="tr-scr tr-cnt"></div><div class="tr-scr tr-res"></div>';
    host().appendChild(ov);
    /* subject-hunt: 나가기(X)·광고·주간 배지 요소는 아예 없앤다 */ ['.tr-x', '.tr-plus', '.tr-wk'].forEach(q => { const n = ov.querySelector(q); if (n) n.remove(); });
    fit(); window.addEventListener('resize', fit);
    document.addEventListener('keydown', ev => { if (st && G && G.key_ && ov.classList.contains('show')) G.key_(A, st, ev); });
    return ov;
  }
  function fit(){
    if (!ov) return;
    const w = ov.clientWidth || 956, h = ov.clientHeight || 440;
    const u = Math.min(w / 956, h / 440);
    ov.style.setProperty('--u', u + 'px');
    ov.style.setProperty('--bt', Math.max(98 * u, (h - 340 * u) / 2 + 36 * u) + 'px');   // 세로가 긴 화면(아이패드)은 판을 가운데로
    const c = ov.querySelector('canvas.tr-fx'); if (c){ c.width = w; c.height = h; }
    if (st && G && G.relayout) G.relayout(A, st);
  }
  const $ = s => ov.querySelector(s);
  function scr(name){ ov.dataset.mode = name === 'none' ? 'play' : name; ov.querySelectorAll('.tr-scr').forEach(e => e.classList.toggle('on', e.classList.contains('tr-' + name))); }

  /* ---------------- 소리·손맛 ---------------- */
  // Suno 효과음 파일(2026-10-15, 원본 그대로 — 성일님 "다듬지마"). 없는 자리('set'·'coin')는 아래 합성음
  const SFX = { ok: 'sfx_ok', bad: 'sfx_wrong', fever: 'sfx_fever', chest: 'sfx_chest', cnt: 'sfx_count', go: 'sfx_go',
                tick: 'sfx_tick', swish: 'sfx_swish', gate: 'sfx_gate', record: 'sfx_record', perfect: 'sfx_perfect' };
  function snd(kind, combo){
    if (!window.BGM || !BGM.tone) return;
    const c = Math.min(combo || 0, 24);
    if (SFX[kind] && BGM.playOnce){ BGM.playOnce(SFX[kind], kind === 'ok' ? { rate: 1 + c * 0.015, solo: true } : (kind === 'perfect' || kind === 'fever') ? { group: 'big' } : null); return; }   // 정답은 콤보만큼 음이 오르고 앞 소리를 끊는다, 완벽!·피버는 하나만
    if (kind === 'ok'){ const f = 600 + c * 40; BGM.tone([[fever ? 'square' : 'triangle', f, f * 1.5, 0, 0.12, 0.16], ['sine', f * 2, 0, 0.03, 0.08, 0.06]]); }
    else if (kind === 'bad'){ if (BGM.playOnce) BGM.playOnce('sfx_wrong'); else BGM.tone([['sawtooth', 220, 80, 0, 0.28, 0.14]]); }
    else if (kind === 'set') BGM.tone([['triangle', 784, 0, 0, 0.12, 0.18], ['triangle', 988, 0, 0.08, 0.12, 0.18], ['triangle', 1319, 0, 0.16, 0.22, 0.2]]);
    else if (kind === 'perfect') BGM.tone([['square', 523, 0, 0, 0.1, 0.12], ['square', 659, 0, 0.07, 0.1, 0.12], ['square', 784, 0, 0.14, 0.1, 0.12], ['square', 1047, 0, 0.21, 0.3, 0.16]]);
    else if (kind === 'tick') BGM.tone([['sine', 1200, 0, 0, 0.05, 0.08]]);
    else if (kind === 'go') BGM.tone([['triangle', 440, 880, 0, 0.35, 0.2]]);
    else if (kind === 'cnt') BGM.tone([['sine', 660, 0, 0, 0.12, 0.16]]);
    else if (kind === 'coin') BGM.tone([['square', 1319, 0, 0, 0.06, 0.08], ['square', 1760, 0, 0.06, 0.12, 0.08]]);
    else if (kind === 'chest'){ if (BGM.playOnce) BGM.playOnce('sfx_chest'); }
    else if (kind === 'fever'){ if (BGM.playOnce) BGM.playOnce('sfx_fever'); else BGM.tone([['sawtooth', 300, 900, 0, 0.4, 0.12], ['triangle', 600, 1800, 0.05, 0.35, 0.1]]); }
    else if (kind === 'swish') BGM.tone([['sine', 900, 300, 0, 0.14, 0.08]]);
  }
  function buzz(p){ try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }

  /* 파티클 — 정답·세트·피버·결과에 꽃가루/불티 */
  let parts = [], fxRaf = 0;
  function sparks(x, y, n, colors, spread){
    for (let i = 0; i < n; i++){
      const a = Math.random() * Math.PI * 2, v = (spread || 6) * (0.4 + Math.random());
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, g: 0.18, life: 40 + Math.random() * 30, t: 0,
        s: 3 + Math.random() * 4, c: colors[i % colors.length], r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, sq: Math.random() < 0.5 });
    }
    if (!fxRaf) fxRaf = requestAnimationFrame(fxLoop);
  }
  function fxLoop(){
    const c = ov && ov.querySelector('canvas.tr-fx'); if (!c){ fxRaf = 0; return; }
    const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
    parts = parts.filter(p => (p.t++ < p.life));
    for (const p of parts){
      p.vy += p.g; p.x += p.vx; p.y += p.vy; p.vx *= 0.985; p.r += p.vr;
      g.globalAlpha = Math.max(0, 1 - p.t / p.life); g.fillStyle = p.c;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r);
      if (p.sq) g.fillRect(-p.s, -p.s / 2, p.s * 2, p.s); else { g.beginPath(); g.arc(0, 0, p.s * 0.7, 0, 7); g.fill(); }
      g.restore();
    }
    g.globalAlpha = 1;
    fxRaf = parts.length ? requestAnimationFrame(fxLoop) : 0;
  }
  function centerOf(e){ if (!e.getBoundingClientRect) return e; const r = e.getBoundingClientRect(), o = ov.getBoundingClientRect(); const k = ov.clientWidth / o.width || 1; return { x: (r.left - o.left + r.width / 2) * k, y: (r.top - o.top + r.height / 2) * k }; }
  function fly(x, y, text, neg){ const f = el('div', 'tr-fly' + (neg ? ' neg' : ''), text); f.style.left = x + 'px'; f.style.top = y + 'px'; ov.appendChild(f); setTimeout(() => f.remove(), 820); }
  function burst(text, good){
    const r = el('div', 'tr-rays'); ov.appendChild(r); setTimeout(() => r.remove(), 920);
    const b = el('div', 'tr-burst' + (good ? ' good' : ''), text); ov.appendChild(b); setTimeout(() => b.remove(), 920);
  }
  const GOLDS = ['#ffd23f', '#ffb21a', '#fff1b0', '#ff7b1a', '#e0a52a'];
  const CONF = ['#ffd23f', '#ff5b3a', '#4fb3ff', '#7dd87d', '#ff8ad0', '#fff1b0'];
  function hint(text){ const h = ov && ov.querySelector('.tr-hint'); if (h) h.innerHTML = text || ''; }

  /* ---------------- 오답 노트(2026-10-18 성일님 "게임별로 오답노트, 틀린 문제만 모아서 풀어볼 수 있게") ----------------
     khg_wn_<게임> = [{k, d, at}] — 판에서 틀린 문제를 게임이 bad(…, {k, d}) 로 넘기면 모은다(같은 문제는 하나만, 최근 200개).
     시작 화면 '오답 다시 풀기' → 같은 게임 화면에서 그 문제만(시간 제한 없음·점수/순위/보상 없음), 한 번 맞히면 뺀다.
     khg_ 로 시작해 클라우드 저장에 저절로 실린다(save.js). */
  const WN = {
    key: gid => 'khg_wn_' + gid,
    list(gid){ try { const a = JSON.parse(localStorage.getItem(WN.key(gid)) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } },
    put(gid, a){ try { localStorage.setItem(WN.key(gid), JSON.stringify(a.slice(-200))); } catch (e) {} },
    add(gid, k, d){ if (!gid || !k) return; const a = WN.list(gid).filter(x => x.k !== k); a.push({ k, d, at: Date.now() }); WN.put(gid, a); },
    drop(gid, k){ WN.put(gid, WN.list(gid).filter(x => x.k !== k)); },
  };

  /* ---------------- 내 성장(2026-10-18 성일님 "전산회계 오락실처럼 성장이 드러나게") ----------------
     khg_gr_<게임> = [{s 점수, a 정확도%, t 시각}] 최근 80판 · khg_wnsolved = {게임: 오답 노트에서 맞혀 뺀 수}. khg_ 라 클라우드 저장에 실린다. */
  const GR = {
    key: gid => 'khg_gr_' + gid,
    list(gid){ try { const a = JSON.parse(localStorage.getItem(GR.key(gid)) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } },
    add(gid, s, a){ const l = GR.list(gid); l.push({ s: Math.round(s), a: Math.round(a), t: Date.now() }); try { localStorage.setItem(GR.key(gid), JSON.stringify(l.slice(-80))); } catch (e) {} },
    solved(gid){ try { return (JSON.parse(localStorage.getItem('khg_wnsolved') || '{}')[gid]) || 0; } catch (e) { return 0; } },
    solve(gid){ try { const o = JSON.parse(localStorage.getItem('khg_wnsolved') || '{}'); o[gid] = (o[gid] || 0) + 1; localStorage.setItem('khg_wnsolved', JSON.stringify(o)); } catch (e) {} },
  };

  /* ---------------- 한 판(공통 점수 규칙) ---------------- */
  let st = null, fever = false, raf = 0, lastT = 0, paused = false, plusUsed = false, tickSec = -1, adHold = false;
  function newGame(){
    st = { score: 0, combo: 0, maxCombo: 0, sets: 0, perfects: 0, taps: 0, oks: 0, t: DUR(), wrong: [], busy: false };
    fever = false; plusUsed = false; adHold = false; tickSec = -1; shown = 0; ov.classList.remove('fever', 'danger');
    $('.tr-score').textContent = '0'; $('.tr-fbar i').style.width = '0';
    $('.tr-time b').textContent = DUR() + '초'; $('.tr-time i').style.transform = 'scaleX(1)';
    $('.tr-combo').classList.remove('on'); /* subject-hunt: .tr-plus 없음 */
    $('.tr-board').innerHTML = ''; hint('');
  }
  // 정답: 콤보 가속 점수(20+콤보×4, 콤보 40에서 멈춤) · 피버 ×2 · extra 는 게임이 얹는 덤(빠른 답 등)
  function ok(at, extra){
    if (!st) return;
    const p = centerOf(at);
    st.taps++; st.oks++; st.combo++; st.maxCombo = Math.max(st.maxCombo, st.combo);
    let gain = 20 + Math.min(st.combo, 40) * 4 + (extra || 0); if (fever) gain *= 2;
    st.score += gain;
    if (!st.rv) fly(p.x, p.y - 30, '+' + gain);
    sparks(p.x, p.y, 10 + Math.min(14, st.combo), fever ? CONF : GOLDS, 5);
    snd('ok', st.combo); buzz(12); hero('cheer');
    if (st.combo >= 8 && !fever){ fever = true; ov.classList.add('fever'); burst('피버!', true); snd('fever'); buzz([20, 30, 20]); }
    combo(); hud();
    return gain;
  }
  // 오답: 콤보·피버 끊김, 시간 깎임(=체력), 틀린 것은 결과에서 다시 보여 준다
  function bad(at, item, sec, wn){
    if (!st) return;
    /* subject-hunt: 오답 노트 저장 안 함 */ // if (wn && G) WN.add(G.id, wn.k, wn.d);
    const p = centerOf(at); sec = sec == null ? 4 : sec;
    st.taps++; st.combo = 0;
    if (fever){ fever = false; ov.classList.remove('fever'); }
    if (!st.rv) st.t = Math.max(0, st.t - sec);   // 오답 다시 풀기는 시간이 없다
    if (item && st.wrong.indexOf(item) < 0) st.wrong.push(item);
    if (!st.rv) fly(p.x, p.y - 30, '-' + sec + '초', true); snd('bad'); buzz([30, 40, 30]); hero('oops');
    try { window.Fx && Fx.shake && Fx.shake(6, 260); } catch (er) {}
    combo(); hud();
  }
  // 한 묶음(세트·판) 끝: 완벽 80·아니면 40 × 장수(피버 ×2), 시간 +4초/+2초
  /* 판 도중 X — 전산회계 오락실 '전표의 눈·신고의 문'처럼 묻고, 그만두면 지금까지 점수로 결과(기록·순위 반영).
     예전엔 그냥 닫혀 점수가 사라졌다(성일님 2026-10-16 "중간에 x 누르면 그냥 기록 안되고 꺼지네"). 판이 아닐 땐(고르기·시작·결과) 바로 닫는다. */
  async function quit(){
    if (!st || ov.dataset.mode !== 'play'){ close(); return; }
    paused = true;
    let yes = true;
    try { if (window.Ask && Ask.confirm) yes = await Ask.confirm('그만하고 지금까지 점수로 결과를 볼까요?<br>점수는 기록과 이번 주 순위에 그대로 올라가요.', { img:'assets/ui/m_mini.webp', ok: '결과 보기', cancel: '계속하기' }); } catch (e) {}
    if (!st) return;
    paused = false; lastT = performance.now();
    if (yes){ st.t = 0; }   // 다음 틀에서 finish() — 기록·순위·보상 그대로
  }
  function round(perfect, n){
    if (!st) return;   // 판이 끝난 뒤 늦게 도착한 호출(카드 날아가는 타이머 등)은 무시
    st.sets++;
    const bonus = (perfect ? 80 : 40) * n * (fever ? 2 : 1);
    st.score += bonus;
    const tb = perfect ? 4 : 2; if (!st.rv) st.t = Math.min(MAXT(), st.t + tb);   // 판 보너스 시간은 늘 같게(줄여 가던 것은 성일님 "점점 줄어들게 하지마"로 되돌림, 2026-10-16)
    if (perfect) st.perfects++;
    const W = ov.clientWidth, H = ov.clientHeight;
    burst(perfect ? '완벽!' : '좋아요!', !perfect);
    sparks(W / 2, H * 0.44, perfect ? 70 : 36, CONF, perfect ? 11 : 7);
    if (!st.rv) fly(W / 2, H * 0.62, '+' + bonus + '  +' + tb + '초');
    snd(perfect ? 'perfect' : 'set'); buzz(perfect ? [25, 30, 40] : 20);
    hud();
    return bonus;
  }
  // 덤 점수(엽전 줍기 등) — 콤보는 그대로, 피버면 ×2
  function add(pts, at){
    if (!st) return;
    if (!st) return 0; if (fever) pts *= 2; st.score += pts;
    if (at){ const p = centerOf(at); fly(p.x, p.y - 20, '+' + pts); sparks(p.x, p.y, 6, GOLDS, 3); }
    snd('coin'); hud(); return pts;
  }
  // 시간 더하기(정답 보너스 등) — 보여 주는 글자는 게임이 정한다
  function time(sec, at){ if (!st || st.rv) return; st.t = Math.max(0, Math.min(MAXT(), st.t + sec)); if (at){ const p = centerOf(at); fly(p.x, p.y + 10, (sec > 0 ? '+' : '') + sec + '초', sec < 0); } }
  function combo(){
    const c = $('.tr-combo'); c.querySelector('b').textContent = 'COMBO x' + st.combo;
    c.classList.toggle('on', st.combo >= 2);
    if (st.combo >= 2){ c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
    $('.tr-fbar i').style.width = Math.min(100, st.combo / 8 * 100) + '%';
  }
  let shown = 0;
  function hud(){
    const sc = $('.tr-score');
    const to = st.score, from = shown;
    if (to !== from){ const t0 = performance.now(); const step = now => { const k = Math.min(1, (now - t0) / 260); shown = Math.round(from + (to - from) * k); sc.textContent = fmt(shown); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  }
  function loop(now){
    if (!st) return;
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    if (st.rv){
      const r = st.rv;
      $('.tr-time i').style.transform = 'scaleX(' + Math.max(0, 1 - r.done / Math.max(1, r.total)) + ')';
      $('.tr-time b').textContent = '오답 ' + Math.min(r.total, r.done + 1) + ' / ' + r.total;
      if (G.tick) G.tick(A, st, dt);
      if (st.t <= 0){ finish(); return; }
      raf = requestAnimationFrame(loop); return;
    }
    if (!paused && !st.busy) st.t = Math.max(0, st.t - dt);
    const t = st.t;
    if (now - shLive > 1000){ shLive = now; shPost({ es: 'live', score: Math.round(st.score) }); }   /* subject-hunt: 1초마다 점수 */
    $('.tr-time i').style.transform = 'scaleX(' + Math.min(1, t / DUR()) + ')';
    $('.tr-time b').textContent = Math.ceil(t) + '초';
    const danger = t <= 10 && t > 0; ov.classList.toggle('danger', danger);
    if (danger && Math.ceil(t) !== tickSec){ tickSec = Math.ceil(t); snd('tick'); }
    /* subject-hunt: 광고 버튼 없음 */
    if (G.tick) G.tick(A, st, dt);
    if (t <= 0){ finish(); return; }
    raf = requestAnimationFrame(loop);
  }
  function canAd(){ return false; /* subject-hunt: 광고(+30초) 절대 안 뜸 */ }
  async function plusTime(){
    if (plusUsed || !st || st.t <= 0) return;
    plusUsed = true; paused = true; adHold = true; $('.tr-plus').classList.remove('on');
    let okk = false; try { okk = await Ads.rewarded(G.ad); } catch (e) {}
    adHold = false; paused = false; lastT = performance.now();
    // 2026-10-23 성일님 "10초 아래에서 꼴랑 5초 늘어나 — 더 늘어나야지" → +30초(아래 adHold 로 광고 중 시계가 흐르던 것도 막음)
    if (okk && st){ st.t = Math.min(MAXT(), st.t + 30); const W = ov.clientWidth; fly(W / 2, ov.clientHeight * 0.3, '+30초'); snd('set'); }
  }

  /* 게임에 건네는 손 */
  const A = {
    ok, bad, round, add, time, burst, fly, sparks, snd, buzz, hero, hint, el, centerOf, fmt, yearTxt, GOLDS, CONF, UI,
    $: s => $(s), board: () => $('.tr-board'), ov: () => ov,
    playing: () => !!(st && st.t > 0 && !paused && ov && ov.dataset.mode === 'play'),
    fever: () => fever, heroImg,
    // 오답 다시 풀기: st.rv = { q:[남은 {k,d}], total, done, right } — 게임이 q 에서 꺼내 내고, 풀 때마다 rvDone, 다 풀면 rvEnd
    rvDone(k, right){ if (!st || !st.rv) return; st.rv.done++; if (right){ st.rv.right++; WN.drop(G.id, k); GR.solve(G.id); } },
    rvEnd(){ if (st) st.t = 0; },
  };

  /* ---------------- 고르기·시작·끝 ---------------- */
  function clean(){ if (ov) ov.querySelectorAll('.arc-extra').forEach(e => e.remove()); }   // 게임이 판 밖에 붙인 것(타임 플라이트 하늘 등)
  function hub(){
    G = null; clean(); delete ov.dataset.game;
    const box = $('.tr-hub');
    box.innerHTML = '<h2>오락실</h2><div class="games">' + ORDER.map(id => {
      const g = GAMES[id], s = load(g), wb = weekBest(s), L = leagueOf(wb, g);
      const wn = WN.list(id).length;
      return '<button class="g tr-noblip" type="button" data-g="' + id + '">' + (s.plays ? '' : '<span class="new">NEW</span>') + (wn ? '<span class="wn">오답 ' + wn + '</span>' : '') +
        '<img src="' + g.icon + '" alt=""><b>' + g.name + '</b><small>' + g.sub + '</small>' +
        '<span class="lgn"><img src="' + UI + L.img + '.webp" alt="">' + (s.plays ? '<span class="lt">이번 주 ' + L.n + '패<b>' + fmt(wb) + '점</b></span>' : '처음 도전!') + '</span></button>';
    }).join('') + '</div>' +
      '<div class="hubrow"><button class="hofbtn tr-noblip" type="button"><img src="' + UI + 'lg_5.webp" alt="">명예의 전당</button>' +
      '<button class="hofbtn growbtn tr-noblip" type="button"><img src="' + UI + 'm_rank.webp" alt="">내 성장</button></div>';
    box.querySelectorAll('.g').forEach(b => b.onclick = () => intro(b.dataset.g));
    box.querySelector('.hofbtn:not(.growbtn)').onclick = () => hof();
    box.querySelector('.growbtn').onclick = () => grow();
    scr('hub');
  }
  function intro(id){
    G = GAMES[id]; ov.dataset.game = id; clean();
    const s = load(), wb = weekBest(s), L = leagueOf(wb);
    const box = $('.tr-intro');
    box.innerHTML =
      (ORDER.length > 1 ? '<button class="tr-back tr-noblip" type="button">‹ 오락실</button>' : '') +
      '<div class="tr-ipanel"><img class="logo" src="' + G.icon + '" alt="">' +
      '<h2>' + G.name + '</h2>' +
      '<p>' + G.intro + '</p>' +
      '<div class="meta"><span><img src="' + UI + L.img + '.webp" alt=""> 이번 주 ' + L.n + '패 · ' + fmt(wb) + '점</span><span>최고 기록 ' + fmt(s.best) + '점</span></div>' +
      (s.day !== today() || !s.dayPlays ? '<div class="tr-x2">오늘 첫 판은 보상 두 배</div>' : '') +
      '<div class="tr-gorow"><button class="tr-btn big tr-noblip go" type="button">시작!</button>' +
      (WN.list(G.id).length ? '<button class="tr-btn sub tr-noblip rv" type="button">오답 다시 풀기 <b>' + WN.list(G.id).length + '</b></button>' : '') + '</div></div>';
    box.querySelector('.go').onclick = () => countdown();
    const rvb = box.querySelector('.rv'); if (rvb) rvb.onclick = () => countdown(true);
    const bk = box.querySelector('.tr-back'); if (bk) bk.onclick = hub;
    scr('intro');
  }
  function wkBadge(){
    const b = ov && ov.querySelector('.tr-wk'); if (!b) return;
    const wb = weekBest(load()), L = leagueOf(wb);
    b.innerHTML = '<img src="' + UI + L.img + '.webp" alt=""><span>' + L.n + '패</span>';
    if (!wb) return;
    readHist().then(h => { const p = pctOf(h, wb); if (p && b.isConnected) b.innerHTML = '<img src="' + UI + L.img + '.webp" alt=""><span>' + L.n + '패</span><span class="up">상위 ' + p + '% ▲</span>'; }).catch(() => {});
  }
  function countdown(review){
    // 판 시작 때도 — 광고 차례 전 판(2판째)이 시작되면 끝날 때까지 넉넉히 불러 둔다
    if ((againN + 1) % 3 === 0 && window.Ads && Ads.preloadInterstitial && canAd()){ try { Ads.preloadInterstitial(); } catch (e) {} }
    try { window.BGM && BGM.unlock && BGM.unlock(); } catch (e) {}
    newGame(); wkBadge();
    const s = load(); st.tutorial = !s.tut;
    if (review){
      const q = WN.list(G.id).slice().reverse().slice(0, 30);   // 최근에 틀린 것부터, 한 번에 30문제까지
      st.rv = { q: q.slice(), total: q.length, done: 0, right: 0 }; st.tutorial = false; st.t = 1e9;
      $('.tr-time b').textContent = '오답 1 / ' + q.length; ov.classList.add('rv');
    } else ov.classList.remove('rv');
    const box = $('.tr-cnt'); scr('cnt');   // 판이 보이는 상태에서 자리를 잰다(숨긴 채 재면 폭이 0이라 카드가 왼쪽 밖으로 갔다)
    G.start(A, st);
    let n = 3;
    const show = () => {
      if (!ov.classList.contains('show') || !st) return;
      if (n === 0){ box.innerHTML = '<div class="tr-count" style="font-size:calc(var(--u)*110)">시작!</div>'; snd('go'); buzz(20);
        setTimeout(() => { if (!st) return; scr('none'); G.begin(A, st); lastT = performance.now(); raf = requestAnimationFrame(loop); }, 450);
        return; }
      box.innerHTML = '<div class="tr-count">' + n + '</div>'; snd('cnt'); n--; setTimeout(show, 650);
    };
    try { window.BGM && BGM.play && BGM.play(G.bgm || 'bgm_boss_quiz'); } catch (e) {}
    show();
  }
  async function finish(){
    if (!st) return;   /* subject-hunt: 두 번 불려도 한 번만 */
    cancelAnimationFrame(raf); raf = 0;
    if (SH){ shFinish(); return; }   /* subject-hunt: 상자·보상·리그 없이 간단 결과 + 부모에 done */
    // 다음 '다시'가 광고 차례(3판마다)면 결과 화면을 보는 동안 전면을 미리 불러 둔다 — 없으면 광고 없이 바로 다음 판(2026-10-30)
    if ((againN + 1) % 3 === 0 && window.Ads && Ads.preloadInterstitial && canAd()){ try { Ads.preloadInterstitial(); } catch (e) {} }
    const g = st; st = null; ov.classList.remove('fever', 'danger');
    if (G.end) G.end(A, g);
    clean();
    if (g.rv){ rvResult(g.rv); return; }
    const score = Math.round(g.score);
    const s = load(), wk = weekId(), td = today();
    if (s.wk !== wk){ s.wk = wk; s.wkBest = 0; }
    if (s.day !== td){ s.day = td; s.dayPlays = 0; }
    const firstToday = s.dayPlays === 0;
    const newBest = score > s.best, newWeek = score > s.wkBest;
    const past = GR.list(G.id).slice(-5), avg5 = past.length ? past.reduce((a, x) => a + x.s, 0) / past.length : null;
    GR.add(G.id, score, g.taps ? g.oks / g.taps * 100 : 0);
    const prevLeague = leagueOf(s.wkBest);
    s.plays++; s.dayPlays++; s.tut = 1;
    if (newBest) s.best = score; if (newWeek) s.wkBest = score;
    const L = leagueOf(s.wkBest), up = L.min > prevLeague.min;
    save(s);
    try { window.BGM && BGM.hush && BGM.hush(['sfx_coin', 'sfx_badge'], 3000); } catch (e) {}   // 결과 화면 — 엽전·배지는 상자 보상 그림이 대신(소리가 몰렸다)
    const mult = firstToday ? 2 : 1;
    const AR = (window.ECON && ECON.earn && ECON.earn.arcade) || { min: 10, max: 60, per: 250 };   // econ.js(2026-11-03, 예전 10~300)
    const gold = Math.max(AR.min, Math.min(AR.max, Math.round(score / AR.per))) * mult;
    const xp = Math.max(5, Math.min(150, Math.round(score / 100))) * mult;
    const grade = gradeOf(score);
    // 배지 — 받은 것만 결과에 보여 준다
    const got = [];
    const earn = id => { try { if (window.Badges && Badges.earn(id)) got.push(id); } catch (e) {} };
    (G.badges({ st: g, grade, L, score }) || []).forEach(earn);
    try { window.Gold && Gold.earn && Gold.earn(gold, G.name); } catch (e) {}
    try { window.Rank && Rank.addXp && Rank.addXp(xp, G.name); } catch (e) {}
    try { window.Streak && Streak.checkIn && Streak.checkIn(); } catch (e) {}
    try { window.BGM && BGM.play && BGM.play('arcade_result', { fadeMs: 400 }); } catch (e) {}
    result({ score, grade, newBest, newWeek, up, L, gold, xp, mult, got, g, avg5, npast: past.length });
    sendHist(score);
    lastAll = pushAll(G.id, score, g.maxCombo);
    if (newWeek) pushWeek(s.wkBest, g.maxCombo).then(() => league(s.wkBest, score));
    else league(s.wkBest, score);
  }
  function result(r){
    const box = $('.tr-res');
    const acc = r.g.taps ? Math.round(r.g.oks / r.g.taps * 100) : 0;
    const rows = G.stats(r.g).concat([['정확도', acc + '%']]);
    if (r.avg5 != null){ const d = Math.round(r.score - r.avg5); rows.push(['지난 ' + r.npast + '판 평균보다', '<span class="' + (d >= 0 ? 'gup' : 'gdn') + '">' + (d >= 0 ? '+' : '−') + fmt(Math.abs(d)) + '</span>']); }
    const wrong = G.wrongHTML ? G.wrongHTML(r.g.wrong.slice(0, 2)) : '';
    box.innerHTML =
      '<div class="tr-col l"><div class="tr-panel">' + (r.newBest ? '<div class="tr-best">새 최고 기록!</div>' : (r.newWeek ? '<div class="tr-best">이번 주 최고!</div>' : '')) +
        '<div class="tr-big">0</div><div class="tr-grade ' + r.grade + '">' + r.grade + '</div></div>' +
        '<div class="tr-stats">' + rows.map(([k, v]) => '<div>' + k + ' <b>' + v + '</b></div>').join('') + '</div></div>' +
      '<div class="tr-col m"><div class="tr-chest shut"><img src="' + UI + 'chest_closed.webp" alt="상자"></div>' +
        '<div class="tr-loot" style="visibility:hidden"><div><img src="' + UI + 'coin.webp" alt="">+' + fmt(r.gold) + '<small>금</small></div>' +
        '<div><img src="' + UI + 'm_rank.webp" alt="">+' + r.xp + '<small>경험치</small></div>' +
        (r.got.length > 1   // 배지가 여럿이면 하나로 묶는다(한 줄을 넘쳐 왼쪽 판을 덮었다)
          ? '<div><img src="assets/icons/badge_mapae.png" alt="">배지 ×' + r.got.length + '<small>배지함에서 확인</small></div>'
          : r.got.map(id => '<div><img src="assets/icons/badge_mapae.png" alt="">배지<small>' + ((window.Badges && Badges.label(id)) || '') + '</small></div>').join('')) + '</div>' +
        (r.mult > 1 ? '<div class="tr-x2">오늘 첫 판 · 보상 두 배</div>' : '') +
        '<div class="tr-acts"><button class="tr-btn big tr-noblip again" type="button">한 판 더</button><button class="tr-btn sub tr-noblip back" type="button">' + (ORDER.length > 1 ? '오락실로' : '이야기로 가기') + '</button></div>' +
      '</div>' +
      '<div class="tr-col r"><div class="tr-lg"><div class="lgtabs"><button class="on tr-noblip" type="button" data-t="wk">이번 주 순위</button><button class="tr-noblip" type="button" data-t="all">명예의 전당</button></div><div class="crest"><img src="' + UI + r.L.img + '.webp" alt="">' + r.L.n + '패' + (r.up ? ' <span class="up">획득!</span>' : '') + '</div>' +
        '<div class="lgbody"><div class="pct">순위 불러오는 중…</div></div></div>' +
        (wrong ? '<div class="tr-wrong"><img src="' + UI + 'ic_law.webp" alt=""><span>' + wrong + '</span></div>' : '') + '</div>';
    scr('res');
    // 점수 카운트업
    const big = box.querySelector('.tr-big'), t0 = performance.now();
    const step = now => { const k = Math.min(1, (now - t0) / 1100), v = Math.round(r.score * (1 - Math.pow(1 - k, 3))); big.textContent = fmt(v); if (k < 1) requestAnimationFrame(step); else { snd('coin'); if (r.newBest) { const p = centerOf(big); sparks(p.x, p.y, 60, CONF, 9); snd('record'); } } };
    requestAnimationFrame(step);
    // 상자 — 눌러서(또는 1.6초 뒤 저절로) 열린다
    const chest = box.querySelector('.tr-chest');
    let opened = false;
    const open = () => {
      if (opened) return; opened = true;
      chest.classList.remove('shut'); chest.querySelector('img').src = UI + 'chest_open.webp';
      const p = centerOf(chest); sparks(p.x, p.y, 50, GOLDS, 9); snd('chest'); buzz([15, 20, 15]);
      const loot = box.querySelector('.tr-loot'); loot.style.visibility = '';
      loot.querySelectorAll('div').forEach((d, i) => d.style.animationDelay = (i * 120) + 'ms');
    };
    chest.onclick = open; setTimeout(open, 1600);
    box.querySelector('.again').onclick = again;
    box.querySelector('.back').onclick = () => ORDER.length > 1 ? toHub() : close();
    box.querySelectorAll('.tr-wrong a[data-c]').forEach(a => a.onclick = () => story(a.dataset.c));
    const lg = box.querySelector('.tr-lg');
    lg.querySelectorAll('.lgtabs button').forEach(b => b.onclick = () => {
      lg.querySelectorAll('.lgtabs button').forEach(x => x.classList.toggle('on', x === b));
      lg.classList.toggle('all', b.dataset.t === 'all');
      if (b.dataset.t === 'all') hofInto(lg.querySelector('.lgall') || lg.appendChild(el('div', 'lgall')), G.id, 8, r.score);
    });
  }
  /* 명예의 전당 목록 — 결과 화면 탭(위 8명+나)·오락실 첫 화면(30명) 같이 씀 */
  function hofRows(top, n, gid){
    const u = me(), myIdx = u ? top.findIndex(r => r.uid === u.uid) : -1;
    const rows = top.slice(0, n).filter(r => !(u && r.uid === u.uid) && window.KhgNick && KhgNick.hidden && KhgNick.hidden(r.uid) ? false : true); if (myIdx >= n) rows.push(top[myIdx]);
    return '<ol>' + rows.map(r => { const i = top.indexOf(r) + 1; const mine = u && r.uid === u.uid;
      return '<li class="' + (mine ? 'me' : '') + '"><span>' + (i <= 3 ? '<img src="' + UI + 'md_' + i + '.webp" alt="' + i + '위">' : i) + '</span><span>' + String((window.KhgNick ? KhgNick.show : String)(r.name || '나그네')).replace(/[<>&]/g, '') + '</span><span>' + fmt(r.score) + '</span>' + (window.KhgNick && KhgNick.repBtn ? (mine ? KhgNick.repGap() : KhgNick.repBtn('khg_mga', gid, r.uid)) : '') + '</li>'; }).join('') + '</ol>';
  }
  async function hofInto(box, gid, n, justScored){
    box.innerHTML = '<div class="pct">불러오는 중…</div>';
    if (justScored != null) { try { await lastAll; } catch (e) {} }
    const top = await readAll(gid, 30), u = me();
    let html = top.length ? hofRows(top, n, gid) : '<div class="nx">아직 이름을 올린 사람이 없어요. 첫 주인공이 되어 보세요!</div>';
    if (!u) html += '<button class="login tr-noblip" type="button">로그인하면 명예의 전당에 이름이 올라요</button>';
    box.innerHTML = html;
    const lb = box.querySelector('.login'); if (lb) lb.onclick = () => { try { Auth.open && Auth.open(); } catch (e) {} };
  }
  let lastAll = null;
  /* 내 성장 — 요약(총 판·가장 많이 성장한 게임) + 게임 탭: 판 수·최고·최근·처음 대비, 점수·정확도 꺾은선, 오답 노트 해결 수 */
  function growChart(l){
    const W = 520, H = 150, pl = 8, pr = 8, pt = 16, pb = 10, n = l.length;
    const maxS = Math.max(1, ...l.map(x => x.s)) * 1.12;
    const X = i => n < 2 ? W / 2 : pl + (W - pl - pr) * i / (n - 1), Ys = v => pt + (H - pt - pb) * (1 - v / maxS), Ya = v => pt + (H - pt - pb) * (1 - v / 100);
    const pS = l.map((x, i) => X(i).toFixed(1) + ',' + Ys(x.s).toFixed(1)).join(' '), pA = l.map((x, i) => X(i).toFixed(1) + ',' + Ya(x.a).toFixed(1)).join(' ');
    const bi = l.reduce((b, x, i) => x.s > l[b].s ? i : b, 0);
    let g = '';
    for (let k = 1; k <= 3; k++){ const y = pt + (H - pt - pb) * k / 4; g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y + '" y2="' + y + '" stroke="#4a3820" stroke-width="1"/>'; }
    const area = n > 1 ? '<polygon fill="rgba(255,210,63,.16)" points="' + X(0) + ',' + (H - pb) + ' ' + pS + ' ' + X(n - 1) + ',' + (H - pb) + '"/>' : '';
    const bx = Math.min(W - 40, Math.max(40, X(bi)));
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="gchart">' + g + area +
      (n > 1 ? '<polyline fill="none" stroke="#7fb4ff" stroke-width="2" stroke-dasharray="5 4" points="' + pA + '"/><polyline fill="none" stroke="#ffd23f" stroke-width="3" stroke-linejoin="round" points="' + pS + '"/>' : '') +
      '<circle cx="' + X(n - 1) + '" cy="' + Ys(l[n - 1].s) + '" r="5" fill="#ffd23f" stroke="#2a1d10" stroke-width="2"/>' +
      '<text x="' + bx + '" y="' + Math.max(12, Ys(l[bi].s) - 6) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#ffe39a">최고 ' + fmt(l[bi].s) + '</text></svg>';
  }
  function grow(gid){
    G = null; clean();
    const all = ORDER.map(id => ({ id, l: GR.list(id) }));
    gid = gid || (all.find(x => x.l.length) || all[0]).id;
    const tot = all.reduce((a, x) => a + x.l.length, 0);
    let best = null; all.forEach(x => { if (x.l.length >= 2){ const f = x.l[0].s, m = Math.max(...x.l.map(p => p.s)); if (m - f > 0 && (!best || m - f > best.d)) best = { id: x.id, f, m, d: m - f }; } });
    const l = GR.list(gid), n = l.length, box = $('.tr-grow');
    let body;
    if (!n) body = '<div class="gempty">아직 기록이 없어요. ' + GAMES[gid].name + '을(를) 한 판 하면 여기에 성장 곡선이 그려져요.</div>';
    else {
      const first = l[0].s, last = l[n - 1].s, mx = Math.max(...l.map(x => x.s)), d = last - first;
      const a5 = Math.round(l.slice(-5).reduce((a, x) => a + x.a, 0) / Math.min(5, n)), a0 = Math.round(l.slice(0, 5).reduce((a, x) => a + x.a, 0) / Math.min(5, n));
      body = '<div class="gchips"><span>플레이 <b>' + n + '판</b></span><span class="bst">최고 <b>' + fmt(mx) + '</b></span><span>최근 <b>' + fmt(last) + '</b></span>' +
        (n >= 2 ? '<span class="' + (d >= 0 ? 'up' : 'dn') + '">처음 대비 <b>' + (d >= 0 ? '▲ ' : '▼ ') + fmt(Math.abs(d)) + '</b></span>' : '') +
        '<span>정확도 <b>' + (n >= 6 ? a0 + '% → ' + a5 + '%' : a5 + '%') + '</b></span></div>' +
        growChart(l) +
        '<div class="glegend"><span class="ls">점수</span><span class="la">정확도</span>' + (n >= 2 ? '<em>' + new Date(l[0].t).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }) + ' ~ ' + new Date(l[n - 1].t).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }) + '</em>' : '<em>한 판 더 하면 곡선이 이어져요</em>') + '</div>';
    }
    const sv = GR.solved(gid), left = WN.list(gid).length;
    box.innerHTML = '<button class="tr-back tr-noblip" type="button">‹ 오락실</button>' +
      '<div class="tr-hofp tr-growp"><h4><img src="' + UI + 'm_rank.webp" alt="">내 성장<small>' + (tot ? '모두 ' + tot + '판' : '') + '</small></h4>' +
      '<div class="gtop">' + (best ? '가장 많이 성장한 게임은 <b>' + GAMES[best.id].name + '</b> — 처음 ' + fmt(best.f) + '점 → 최고 ' + fmt(best.m) + '점 (<b class="up">+' + fmt(best.d) + '</b>)' : '한 게임을 두 판 넘게 하면 성장폭이 여기 나와요') + '</div>' +
      '<div class="hoftabs">' + ORDER.map(id => '<button class="tr-noblip' + (id === gid ? ' on' : '') + '" type="button" data-g="' + id + '"><img src="' + GAMES[id].icon + '" alt="">' + GAMES[id].name + '</button>').join('') + '</div>' +
      '<div class="gbody">' + body + '</div>' +
      '<div class="gwn">오답 노트에서 해결한 문제 <b>' + sv + '</b>개' + (left ? ' · 남은 오답 <b>' + left + '</b>개' : '') + '</div></div>';
    box.querySelector('.tr-back').onclick = hub;
    box.onclick = e => { if (e.target === box && (!window.ovDownOn || ovDownOn(e))) hub(); };   // 패널 바깥(어두운 바탕)을 눌러도 오락실로
    box.querySelectorAll('.hoftabs button').forEach(b => b.onclick = () => grow(b.dataset.g));
    scr('grow');
  }
  function hof(gid){
    G = null; clean();
    gid = gid || ORDER[0];
    const box = $('.tr-hof');
    box.innerHTML = '<button class="tr-back tr-noblip" type="button">‹ 오락실</button>' +
      '<div class="tr-hofp"><h4><img src="' + UI + 'lg_5.webp" alt="">명예의 전당<small>게임마다 역대 최고 기록</small></h4>' +
      '<div class="hoftabs">' + ORDER.map(id => '<button class="tr-noblip' + (id === gid ? ' on' : '') + '" type="button" data-g="' + id + '"><img src="' + GAMES[id].icon + '" alt="">' + GAMES[id].name + '</button>').join('') + '</div>' +
      '<div class="hofbody"></div></div>';
    box.querySelector('.tr-back').onclick = hub;
    box.onclick = e => { if (e.target === box && (!window.ovDownOn || ovDownOn(e))) hub(); };   // 패널 바깥(어두운 바탕)을 눌러도 오락실로
    box.querySelectorAll('.hoftabs button').forEach(b => b.onclick = () => hof(b.dataset.g));
    hofInto(box.querySelector('.hofbody'), gid, 30);
    scr('hof');
  }
  function rvResult(r){
    ov.classList.remove('rv');
    try { window.BGM && BGM.play && BGM.play('arcade_result', { fadeMs: 400 }); } catch (e) {}
    const left = WN.list(G.id).length, box = $('.tr-res');
    box.innerHTML = '<div class="tr-rvres"><h3>오답 다시 풀기</h3>' +
      '<div class="tr-big">' + r.right + ' <small>/ ' + r.done + '</small></div><p>' + (r.done ? r.done + '문제 중 ' + r.right + '문제 맞혔어요' : '풀 문제가 없었어요') + '</p>' +
      '<p class="left">' + (left ? '남은 오답 <b>' + left + '</b>문제' : '오답을 모두 풀었어요!') + '</p>' +
      '<div class="tr-acts">' + (left ? '<button class="tr-btn big tr-noblip again" type="button">남은 오답 풀기</button>' : '') +
      '<button class="tr-btn sub tr-noblip back" type="button">시작 화면</button></div></div>';
    scr('res');
    if (r.right && r.right === r.done){ const W = ov.clientWidth; sparks(W / 2, ov.clientHeight * 0.35, 60, CONF, 9); snd('record'); }
    const ag = box.querySelector('.again'); if (ag) ag.onclick = () => countdown(true);
    box.querySelector('.back').onclick = () => intro(G.id);
  }
  function toHub(){ try { window.BGM && BGM.play && BGM.play('arcade_hub'); } catch (e) {} hub(); }
  async function league(wb, score){
    const box = ov && ov.querySelector('.tr-res .lgbody'); if (!box) return;
    const nx = nextLeague(wb), L = leagueOf(wb);
    const prog = nx ? Math.round((wb - L.min) / (nx.min - L.min) * 100) : 100;
    let html = nx ? '<div class="nx">' + nx.n + '패까지 ' + fmt(nx.min - wb) + '점<i><b style="width:' + prog + '%"></b></i></div>' : '<div class="nx">최고 등급 ' + L.n + '패!</div>';
    const [h, top] = await Promise.all([readHist(), readTop()]);
    const pct = pctOf(h, wb);
    html += pct ? '<div class="pct">이번 주 상위 ' + pct + '%</div>' : '<div class="pct">이번 주 ' + fmt(wb) + '점</div>';
    const u = me();
    if (top.length){
      const s = load(), wk = weekId();
      const myIdx = u ? top.findIndex(r => r.uid === u.uid) : -1;
      const prev = s.prevRank && s.prevRank[wk];
      let delta = '';
      if (myIdx >= 0){ if (prev && prev > myIdx + 1) delta = ' <span class="up">▲' + (prev - (myIdx + 1)) + '</span>'; s.prevRank = {}; s.prevRank[wk] = myIdx + 1; save(s); }
      const rows = top.slice(0, 8).filter(r => !(!(u && r.uid === u.uid) && window.KhgNick && KhgNick.hidden && KhgNick.hidden(r.uid)));   // 11/17 신고한 사람 숨김
      if (myIdx >= 8) rows.push(top[myIdx]);
      html += '<ol>' + rows.map(r => { const i = top.indexOf(r) + 1; const mine = u && r.uid === u.uid;
        return '<li class="' + (mine ? 'me' : '') + '"><span>' + (i <= 3 ? '<img src="' + UI + 'md_' + i + '.webp" alt="' + i + '위">' : i) + '</span><span>' + String((window.KhgNick ? KhgNick.show : String)(r.name || '나그네')).replace(/[<>&]/g, '') + (mine ? delta : '') + '</span><span>' + fmt(r.score) + '</span>' + (window.KhgNick && KhgNick.repBtn ? (mine ? KhgNick.repGap() : KhgNick.repBtn('khg_mgw', gk(), r.uid)) : '') + '</li>'; }).join('') + '</ol>';
    }
    if (!u) html += '<button class="login tr-noblip" type="button">로그인하면 순위표에 이름이 올라요</button>';
    box.innerHTML = html;
    const lb = box.querySelector('.login'); if (lb) lb.onclick = () => { try { Auth.open && Auth.open(); } catch (e) {} };
  }
  let againN = 0;
  async function again(){
    againN++;
    if (againN % 3 === 0 && window.Ads && Ads.interstitial && canAd()){ try { await Ads.interstitial(); } catch (e) {} }
    countdown();
  }
  function story(href){
    close();
    setTimeout(() => {
      const a = document.querySelector('a.chapter-card[href="' + href + '"]');
      if (a){ a.scrollIntoView && a.scrollIntoView({ block: 'center' }); a.click(); }
    }, 200);
  }

  /* ---------------- 열기·닫기 ---------------- */
  /* 광고를 보는 동안(adHold)은 '다시 보임' 신호가 와도 멈춤을 풀지 않는다 — 아이폰에서 광고가 뜨고 닫히는 사이 이 신호가 먼저 와
     광고 밑에서 시계가 흘렀다(10/23 성일님 체감 +15초 → 5초). 재개는 광고가 끝난 plusTime 이 한다. */
  function onHide(){
    /* subject-hunt: 함께 하는 시간제라 멈추지 않는다 — 숨겨 있던 만큼은 남은 시간에서 뺀다 */
    if (document.visibilityState === 'hidden'){ if (st) shHiddenAt = Date.now(); }
    else if (st && shHiddenAt){ if (ov && ov.dataset.mode === 'play') st.t = Math.max(0, st.t - (Date.now() - shHiddenAt) / 1000); shHiddenAt = 0; lastT = performance.now(); }
  }
  document.addEventListener('visibilitychange', onHide);
  function open(id){
    // id 없이 열면(목록 띠·메뉴 '미니게임' → 고르기 화면) 'arcade_undefined' 로 찍히던 것(11/12 분석팀 34건) → 'arcade_hub'
    try { if (window.Track) Track.screen('arcade_' + (id || 'hub')); } catch (e) {}   // 행동 기록(track.js)
    build(); fit();
    ov.classList.add('show'); fit();
    st = null;
    try { window.BGM && BGM.play && BGM.play('arcade_hub'); } catch (e) {}   // 오락실 안(고르기·시작 화면)은 오락실 곡
    try { if (window.BGM && BGM.preload) BGM.preload(Object.values(SFX)); } catch (e) {}   // 효과음 미리 풀기(첫 소리가 늦지 않게)
    if (id && GAMES[id]) intro(id); else if (ORDER.length === 1) intro(ORDER[0]); else hub();
  }
  function close(){
    if (raf) cancelAnimationFrame(raf); raf = 0;
    st = null; paused = false;   // 중간에 닫으면 기록하지 않는다
    clean();
    if (ov){ ov.classList.remove('show', 'fever', 'danger'); }
    try { window.BGM && BGM.play && BGM.play('title_theme'); } catch (e) {}
    entry();
  }

  /* ---------------- 목록 화면 띠 ---------------- */
  function entry(){
    const list = document.getElementById('era-list'); if (!list || !ORDER.length) return;
    css();
    let e = document.getElementById('tr-entry');
    if (!e){ e = el('div'); e.id = 'tr-entry'; e.setAttribute('role', 'button'); e.onclick = () => open(); list.parentNode.insertBefore(e, list); }
    const played = ORDER.filter(id => load(GAMES[id]).plays);
    const best = ORDER.map(id => { const g = GAMES[id], s = load(g); return { g, wb: weekBest(s) }; }).sort((a, b) => leagueOf(b.wb, b.g).min - leagueOf(a.wb, a.g).min)[0];
    e.innerHTML = '<span class="icons">' + ORDER.map(id => '<img src="' + GAMES[id].icon + '" alt="">').join('') + '</span>' +
      '<div class="t"><b>오락실 · 미니게임 ' + ORDER.length + '종</b><small>' +
      (played.length ? '이번 주 ' + best.g.name + ' ' + leagueOf(best.wb, best.g).n + '패 · ' + fmt(best.wb) + '점' : ORDER.map(id => GAMES[id].name).join(' · ') + ' — 한능검 단골 유형') +
      '</small></div><span class="go">도전</span>';
  }
  function register(def){
    if (GAMES[def.id]) return;
    def.key_ = def.onKey || null;
    GAMES[def.id] = def; ORDER.push(def.id);
    if (injected) css();
    schedule();
  }
  let sch = 0;
  function schedule(){ clearTimeout(sch); sch = setTimeout(entry, 250); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule);
  window.addEventListener('pageshow', schedule);


  /* ================= subject-hunt: 임베드용 추가 (2026-12) =================
     부모 창(전광판 게임)이 postMessage 로 조종하는 한 판짜리 시대 가르기.
     Arcade.prep() 준비 화면 · Arcade.syncStart('es', startAtMs) 모두 같이 시작 · Arcade.stop() 강제 종료 · 끝나면 parent 에 {es:'done'} */
  let shLive = 0, shHiddenAt = 0, shT = [], shState = 'idle';
  function shPost(o){
    try { if (window.__esMsgs) window.__esMsgs.push(o); } catch (e) {}   // 시험 모드에서만 배열이 있다
    try { if (window.parent && window.parent !== window) window.parent.postMessage(o, '*'); } catch (e) {}
  }
  function shClear(){ shT.forEach(clearTimeout); shT = []; }
  function shOpen(){
    G = GAMES.es; build(); fit(); ov.classList.add('show'); fit(); ov.dataset.game = G.id; clean();
  }
  function shPanel(html, extra){
    shOpen(); const box = $('.tr-intro');
    box.innerHTML = '<div class="tr-ipanel sh-panel"><img class="logo" src="' + G.icon + '" alt=""><h2>' + G.name + '</h2>' + html + '</div>';
    scr('intro');
  }
  function prep(){
    if (shState === 'wait' || shState === 'run') return;
    shClear(); shState = 'prep';
    shPanel('<p>가운데 카드가 <b>어느 편</b>인지<br>왼쪽·오른쪽 깃발로 가르세요.</p>' +
      '<p class="sm">카드를 끌어 밀거나, 화살표·깃발을 누르거나, 키보드 ← → 로 보내요.<br>60초 · 맞히면 콤보가 쌓이고, 8콤보부터 피버!</p>' +
      '<div class="sh-pill">강사님이 시작하면 모두 함께 시작해요</div>');
  }
  function syncStart(id, startAtMs){
    if (shState === 'wait' || shState === 'run' || shState === 'done') return;
    shClear(); shState = 'wait';
    const NUM = 650, T0 = startAtMs - NUM * 3;   // 3·2·1 은 650ms 간격 → "시작!" 은 T0+1950 = startAtMs
    const run = () => {
      shState = 'run'; shOpen(); newGame(); st.tutorial = false; ov.classList.remove('rv');
      const box = $('.tr-cnt'); scr('cnt');
      G.start(A, st);
      [3, 2, 1].forEach(n => {
        const d = startAtMs - NUM * n - Date.now();
        if (d < -120) return;   // 늦게 들어왔으면 지난 숫자는 건너뛴다
        shT.push(setTimeout(() => { if (!st) return; box.innerHTML = '<div class="tr-count">' + n + '</div>'; snd('cnt'); }, Math.max(0, d)));
      });
      const begin = () => { if (!st) return; scr('none'); G.begin(A, st); lastT = performance.now(); shLive = 0; raf = requestAnimationFrame(loop); };
      const d = startAtMs - Date.now();
      if (d <= 0) { begin(); return; }   // 늦으면 바로
      shT.push(setTimeout(() => { if (!st) return; box.innerHTML = '<div class="tr-count" style="font-size:calc(var(--u)*110)">시작!</div>'; snd('go'); buzz(20); shT.push(setTimeout(begin, 450)); }, d));
    };
    try { window.BGM && BGM.unlock && BGM.unlock(); } catch (e) {}
    const wait = T0 - Date.now();
    if (wait > 80){
      shPanel('<p>곧 시작해요!</p><p class="sm">준비하고 기다려 주세요</p><div class="sh-pill">잠시 후 3·2·1</div>');
      shT.push(setTimeout(run, wait));
    } else run();
  }
  function stop(){
    if (shState !== 'wait' && shState !== 'run') return;
    shClear();
    if (!st){ shOpen(); newGame(); }
    finish();
  }
  function shFinish(){
    shClear();
    const g = st; st = null; ov.classList.remove('fever', 'danger');
    if (G.end) try { G.end(A, g); } catch (e) {}
    clean(); shState = 'done';
    const score = Math.round(g.score), grade = gradeOf(score);
    const acc = g.taps ? Math.round(g.oks / g.taps * 100) : 0;
    const rows = G.stats(g).concat([['정확도', acc + '%']]);
    const box = $('.tr-res');
    box.innerHTML =
      '<div class="sh-l"><div class="tr-panel"><div class="tr-big">0</div><div class="tr-grade ' + grade + '">' + grade + '</div></div></div>' +
      '<div class="sh-r"><div class="tr-stats">' + rows.map(([k, v]) => '<div>' + k + ' <b>' + v + '</b></div>').join('') + '</div>' +
      '<div class="sh-note">강사 화면을 봐 주세요!</div></div>';
    scr('res');
    const big = box.querySelector('.tr-big'), t0 = performance.now();
    const step = now => { const k = Math.min(1, (now - t0) / 1100), v = Math.round(score * (1 - Math.pow(1 - k, 3))); big.textContent = fmt(v); if (k < 1) requestAnimationFrame(step); else big.textContent = fmt(score); };
    requestAnimationFrame(step); snd('coin');
    shPost({ es: 'done', score, maxCombo: g.maxCombo, oks: g.oks, taps: g.taps });
  }

  return { register, open, close, weekId, prep, syncStart, stop, _state: () => st, _games: GAMES, _wn: WN, _gr: GR };   // _로 시작하는 것은 점검용
})();
