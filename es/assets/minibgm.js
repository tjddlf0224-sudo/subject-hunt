/* subject-hunt: 임베드용 최소 소리 모듈 — arcade.js 가 기대하는 window.BGM(tone·playOnce·preload·unlock…)만 제공한다.
   배경음악 없음. 합성음(tone)은 audio.js 와 같은 식, 효과음 mp3 는 WebAudio 로 풀어 쓴다. 아이폰은 첫 터치에서 잠금 해제. */
(function(){
  'use strict';
  let ctx = null, master = null, unlocked = false;
  const bufs = {}, solo = {}, groupAt = {};
  const CUT = { sfx_count: [0.3, 0.85], sfx_swish: [0.15, 0], sfx_tick: [0, 0.25] };
  const AC = window.AudioContext || window.webkitAudioContext;
  function ensure(){
    if (!AC) return false;
    if (!ctx){ try { ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination); } catch (e) { ctx = null; return false; } }
    return true;
  }
  function unlock(){
    if (!ensure()) return;
    try { if (ctx.state !== 'running') ctx.resume(); } catch (e) {}
    if (!unlocked){
      unlocked = true;
      try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) {}   // iOS 무음 한 번
      preload(['sfx_ok', 'sfx_wrong', 'sfx_fever', 'sfx_count', 'sfx_go', 'sfx_tick', 'sfx_swish', 'sfx_perfect']);
    }
  }
  ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'click', 'keydown'].forEach(ev => window.addEventListener(ev, unlock, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => { if (ctx && document.visibilityState === 'visible' && ctx.state !== 'running' && unlocked) try { ctx.resume(); } catch (e) {} });

  function getBuf(id){
    if (bufs[id]) return bufs[id];
    return bufs[id] = fetch('assets/audio/' + id + '.mp3').then(r => r.arrayBuffer()).then(ab => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej))).catch(e => { delete bufs[id]; throw e; });
  }
  function preload(ids){ if (!ensure()) return; (ids || []).forEach(id => getBuf(id).catch(() => {})); }
  function playOnce(id, opts){
    if (!unlocked || !ctx) return; opts = opts || {};
    if (opts.group){ if (Date.now() - (groupAt[opts.group] || 0) < 400) return; groupAt[opts.group] = Date.now(); }
    getBuf(id).then(buf => {
      const s = ctx.createBufferSource(); s.buffer = buf;
      const g = ctx.createGain(); s.connect(g); g.connect(master);
      if (opts.rate) s.playbackRate.value = opts.rate;
      if (opts.solo){
        const prev = solo[id];
        if (prev){ try { const t = ctx.currentTime; prev.g.gain.setValueAtTime(prev.g.gain.value, t); prev.g.gain.linearRampToValueAtTime(0, t + 0.05); prev.s.stop(t + 0.06); } catch (e) {} }
        solo[id] = { s, g };
      }
      s.onended = () => { try { s.disconnect(); g.disconnect(); } catch (e) {} if (solo[id] && solo[id].s === s) delete solo[id]; };
      const cut = CUT[id], at = cut ? cut[0] : 0, dur = cut ? cut[1] : 0;
      if (dur){ g.gain.setValueAtTime(1, ctx.currentTime + dur - 0.04); g.gain.linearRampToValueAtTime(0, ctx.currentTime + dur); s.start(0, at, dur); }
      else s.start(0, at);
    }).catch(() => {});
  }
  function tone(notes){
    if (!unlocked || !ctx || ctx.state !== 'running' || !Array.isArray(notes)) return;
    try {
      const t0 = ctx.currentTime + 0.005;
      for (const n of notes){
        const [type, f0, f1, at, dur, peak] = n;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t0 + at);
        if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + at + dur * 0.8);
        g.gain.setValueAtTime(0.0001, t0 + at);
        g.gain.exponentialRampToValueAtTime(Math.min(0.9, (peak || 0.2) * 1.6), t0 + at + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
        o.connect(g); g.connect(master); o.start(t0 + at); o.stop(t0 + at + dur + 0.02);
        o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (e) {} };
      }
    } catch (e) {}
  }
  window.BGM = { tone, playOnce, preload, unlock, play(){}, stop(){}, hush(){}, fadeSfx(){} };
})();
