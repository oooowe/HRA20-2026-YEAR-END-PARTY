// 노래방 가사 영상 재생기: 1920x1080 canvas에 KaraokeEngine 상태를 그린다.
// 빔프로젝터·대형 TV 전체화면 기준: 큰 글씨, 얇은 테두리 + 부드러운 그림자, 테마별 강조색.
(function () {
  const W = 1920, H = 1080;
  const FONT = '"Black Han Sans", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  const MAX_W = W * 0.88;

  function setFont(ctx, size) {
    ctx.font = `400 ${size}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = Math.round(size * 0.035) + 'px'; // 획이 뭉치지 않게 살짝 벌림
  }
  function fitSize(ctx, text, size) {
    setFont(ctx, size);
    const w = ctx.measureText(text).width;
    if (w > MAX_W) { size = Math.floor(size * MAX_W / w); setFont(ctx, size); }
    return size;
  }

  // 그림자 있는 가운데 정렬 글씨 (제목 카드·카운트다운 등)
  function line(ctx, text, y, size, color) {
    if (text == null) return;
    ctx.save();
    fitSize(ctx, text, size);
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = color;
    ctx.fillText(text, W / 2, y);
    ctx.restore();
  }

  // 오로라: 아주 느리게 움직이는 큰 빛 번짐 (주기 수십 초)
  function drawBackground(ctx, song, time) {
    const th = song.theme;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, th.bg[0]);
    g.addColorStop(0.5, th.bg[1]);
    g.addColorStop(1, th.bg[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    (th.aurora || []).forEach((c, i) => {
      const ph = time / (34 + i * 9) * Math.PI * 2 + i * 2.1;
      const x = W * (0.5 + 0.38 * Math.sin(ph)), y = H * (0.42 + 0.22 * Math.cos(ph * 0.8 + i));
      const r = ctx.createRadialGradient(x, y, 0, x, y, 820);
      r.addColorStop(0, c);
      r.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = r;
      ctx.fillRect(0, 0, W, H);
    });
    ctx.globalCompositeOperation = 'source-over';
    if (th.stars) { // 희미하게 깜빡이는 별 (고정 배치)
      for (let i = 0; i < 46; i++) {
        const x = (i * 947 + 131) % W, y = (i * 389 + 57) % (H * 0.5), s = 1 + (i % 3);
        ctx.fillStyle = `rgba(255,236,190,${0.18 + 0.2 * (0.5 + 0.5 * Math.sin(time * 0.7 + i))})`;
        ctx.fillRect(x, y, s, s);
      }
    }
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.5, W / 2, H / 2, H * 1.1); // 비네트
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.4)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawLogo(ctx, logo, cx, cy, h, alpha) {
    if (!logo || !logo.complete || !logo.naturalWidth) return;
    const w = h * logo.naturalWidth / logo.naturalHeight;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 12;
    ctx.drawImage(logo, cx == null ? W / 2 - w / 2 : cx, cy - h / 2, w, h);
    ctx.restore();
    return w;
  }

  // 가사 한 줄: 기본색 + 얇은 테두리 + 부드러운 그림자, fill 글자만큼 왼쪽부터 강조색
  const CUR_Y = H * 0.68, NEXT_Y = H * 0.85;
  const CUR_SIZE = 104, NEXT_SIZE = 74;
  function lyricLine(ctx, text, y, baseSize, th, fill, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const size = fitSize(ctx, text, baseSize);
    const w = ctx.measureText(text).width;
    const x = (W - w) / 2;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, Math.round(size * 0.115));
    ctx.strokeStyle = 'rgba(10,8,16,0.9)';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 6;
    ctx.strokeText(text, x, y);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = th.base;
    ctx.fillText(text, x, y);
    if (fill > 0) {
      const n = Math.floor(fill), at = (k) => ctx.measureText(text.slice(0, k)).width;
      const fw = at(n) + (at(Math.min(n + 1, text.length)) - at(n)) * (fill - n);
      ctx.beginPath();
      ctx.rect(x - 10, y - size, 10 + fw, size * 2);
      ctx.clip();
      ctx.fillStyle = th.wipe;
      ctx.fillText(text, x, y);
    }
    ctx.restore();
    return { x, size };
  }

  function dots(ctx, n, x, y, th) {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    setFont(ctx, 48);
    const d = Array(n).fill('●').join(' ');
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(10,8,16,0.9)';
    ctx.strokeText(d, x, y);
    ctx.fillStyle = th.wipe;
    ctx.fillText(d, x, y);
    ctx.restore();
  }

  // 시작 전 카운트다운: 줄어드는 원형 링 + 숫자 (매 초 살짝 튀어나옴)
  function countdownCard(ctx, song, th, n, remain) {
    const cx = W / 2, cy = H / 2 + 10, R = 200;
    const frac = remain == null ? 1 : remain - Math.floor(remain - 1e-6); // 이번 초의 남은 비율 1→0
    line(ctx, '곧 무대가 시작됩니다', cy - R - 90, 46, th.base);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 16;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = th.wipe;
    ctx.shadowColor = th.wipe;
    ctx.shadowBlur = 24;
    ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
    ctx.restore();
    const pop = 1 + 0.18 * Math.max(0, frac - 0.8) / 0.2; // 숫자가 바뀌는 순간 살짝 크게
    ctx.save();
    ctx.translate(cx, cy + 8);
    ctx.scale(pop, pop);
    setFont(ctx, 230);
    ctx.shadowColor = th.wipe;
    ctx.shadowBlur = 40;
    ctx.fillStyle = th.accent;
    ctx.fillText(String(n), 0, 0);
    ctx.restore();
    line(ctx, song.title, cy + R + 95, 56, th.accent);
    line(ctx, song.performers, cy + R + 160, 36, th.dim);
  }

  function titleCard(ctx, song, th, logo) {
    drawLogo(ctx, logo, null, H / 2 - 230, 160, 0.95);
    line(ctx, song.title, H / 2 + 20, 124, th.accent);
    line(ctx, song.performers, H / 2 + 150, 58, th.base);
  }

  // 가사 위 빈 공간의 큰 로고: 테마 색을 입히고 아주 천천히 숨쉬듯 밝기 변화
  const tinted = {};
  function tintedLogo(logo, color) {
    if (!logo || !logo.complete || !logo.naturalWidth || typeof document === 'undefined') return null;
    if (!tinted[color]) {
      const c = document.createElement('canvas');
      c.width = logo.naturalWidth; c.height = logo.naturalHeight;
      const x = c.getContext('2d');
      x.drawImage(logo, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = color;
      x.fillRect(0, 0, c.width, c.height);
      tinted[color] = c;
    }
    return tinted[color];
  }
  function drawWatermark(ctx, logo, th, time, opacity) {
    const img = tintedLogo(logo, th.mark || th.accent);
    if (!img) return;
    const w = W * 0.4, h = w * img.height / img.width;
    ctx.save();
    ctx.globalAlpha = opacity * (0.8 + 0.2 * Math.sin(time * Math.PI * 2 / 9));
    ctx.drawImage(img, W / 2 - w / 2, H * 0.34 - h / 2, w, h);
    ctx.restore();
  }

  // 왼쪽 위 곡 제목·가수 (곡 시작 직후 몇 초)
  const LOGO_X = 80, LOGO_Y = 92, LOGO_H = 84;
  function drawCorner(ctx, song, th, logo, infoAlpha) {
    const lw = -34;
    if (infoAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = infoAlpha;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 14;
      const x = LOGO_X + lw + 34;
      setFont(ctx, 46);
      ctx.fillStyle = th.accent;
      ctx.fillText(song.title, x, LOGO_Y - 16);
      setFont(ctx, 30);
      ctx.fillStyle = th.base;
      ctx.fillText(song.performers, x, LOGO_Y + 26);
      ctx.restore();
    }
  }

  // state.time: 영상 시각(초), state.view: KaraokeEngine.pairAt 결과, state.info: 곡 정보 오버레이 투명도
  function drawFrame(ctx, song, state, lastLyrics, logo) {
    const th = song.theme;
    ctx.save();
    ctx.globalAlpha = 1;
    drawBackground(ctx, song, state.time || 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const v = state.view;
    let corner = true;

    switch (state.phase) {
      case 'intro':
        titleCard(ctx, song, th, logo);
        corner = false;
        break;
      case 'countdown':
        countdownCard(ctx, song, th, state.countdown, state.cdRemain);
        break;
      case 'interlude':
      case 'lyrics':
        if (!v) break;
        if (v.beforeFirst) { titleCard(ctx, song, th, logo); corner = false; break; }
        drawWatermark(ctx, logo, th, state.time || 0, state.markOpacity == null ? 0.5 : state.markOpacity);
        if (v.current) {
          lyricLine(ctx, v.current.text, CUR_Y, CUR_SIZE, th, v.current.fill, 1);
        }
        if (v.next) lyricLine(ctx, v.next.text, NEXT_Y, NEXT_SIZE, th, 0, 0.5);
        break;
      default:
        break;
    }
    if (corner && state.info) drawCorner(ctx, song, th, logo, state.info);
    if (state.phase === 'outro' || state.phase === 'end') { // fade: 1 → 0 (검정 오버레이)
      ctx.globalAlpha = 1 - state.fade;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  if (typeof window === 'undefined') { module.exports = { drawFrame }; return; }

  const params = new URLSearchParams(location.search);
  const id = params.get('song');
  const logo = new Image();
  logo.src = '../assets/hra-logo-white.png';
  const canvas = document.getElementById('stage');
  const hint = document.getElementById('hint');
  const err = document.getElementById('err');

  function fail(msg) {
    canvas.hidden = true;
    hint.hidden = true;
    err.hidden = false;
    err.textContent = msg;
  }

  const ids = Object.keys(SONGS);
  const song = SONGS[id];
  if (!song) {
    fail(`곡을 찾을 수 없습니다 (song=${id || '없음'}). 사용 가능한 곡: ${ids.join(', ')}  예) ?song=${ids[0]}`);
    return;
  }

  const ctx = canvas.getContext('2d');
  const back = document.getElementById('back');
  const recordMode = params.get('record') === '1';
  const markOpacity = params.has('mark') ? Number(params.get('mark')) : 0.5; // 큰 로고 진하기 (테스트용 ?mark=0.1)
  let backTimer = null;
  function hideBack() { if (back) back.classList.add('off'); }
  function peekBack() {
    if (!back || recordMode) return;
    back.classList.remove('off');
    clearTimeout(backTimer);
    if (started && !finished) backTimer = setTimeout(hideBack, 3000);
  }
  if (recordMode) hideBack();
  ['mousemove', 'touchstart'].forEach((ev) => document.addEventListener(ev, peekBack, { passive: true }));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !recordMode) { const home = back ? back.href : '../'; if (window.leaveTo) window.leaveTo(home); else location.href = home; } });
  if (document.fonts && document.fonts.load) document.fonts.load('400 92px "Black Han Sans"');
  const audio = new Audio(song.audio);
  audio.preload = 'auto';
  audio.addEventListener('error', () => fail('음원 파일(' + song.audio + ')을 불러오지 못했습니다.'));
  const playFail = (e) => { if (e && e.name === 'AbortError') return; fail('음원을 재생하지 못했습니다: ' + ((e && e.message) || e)); };
  let timeline = null;
  let started = false, running = false;
  let lastNow = 0, t = -1, lastLyrics = null, finished = false; // 영상 시각(초)

  function getTime() { return Math.max(0, t); }

  function start() {
    if (!timeline || started) return;
    started = true; running = true;
    hint.hidden = true;
    hideBack();
    lastNow = performance.now();
    t = 0;
  }

  function toggle() {
    if (!started) return start();
    running = !running;
    if (running) {
      lastNow = performance.now();
      if (t >= timeline.audioStart && !audio.ended && !finished) audio.play().catch(playFail);
    } else {
      audio.pause();
    }
  }

  function tick(now) {
    if (timeline) {
      if (started && running) {
        const dt = (now - lastNow) / 1000;
        lastNow = now;
        if (t < timeline.audioStart) {
          t += dt;
          if (t >= timeline.audioStart) { audio.currentTime = 0; audio.play().catch(playFail); t = timeline.audioStart; }
        } else if (audio.ended || audio.paused && audio.currentTime === 0) {
          t += dt; // 음원이 끝난 뒤(또는 재생 실패)에는 시계로 진행
        } else {
          t = Math.max(t, audio.currentTime + timeline.audioStart);
        }
      }
      const s = started ? KaraokeEngine.stateAt(timeline, t) : KaraokeEngine.stateAt(timeline, 0);
      s.time = performance.now() / 1000;
      s.markOpacity = markOpacity;
      s.cdRemain = started && t < timeline.audioStart ? timeline.audioStart - t : null;
      s.view = started ? KaraokeEngine.pairAt(timeline, t) : null;
      if (s.view && !s.view.beforeFirst && started) { // 제목 카드가 끝난 뒤 4초 표시 + 1초 페이드
        const since = t - timeline.audioStart - s.view.firstShow;
        s.info = since < 0 ? 0 : since < 4 ? 1 : Math.max(0, 5 - since);
      }
      if (s.phase === 'lyrics' && s.current != null) lastLyrics = s;
      if (s.phase === 'end' && !finished) { finished = true; audio.pause(); peekBack(); }
      drawFrame(ctx, song, s, lastLyrics, logo);
    }
    requestAnimationFrame(tick);
  }

  document.addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); if (e.repeat) return; toggle(); } });
  canvas.addEventListener('click', toggle);
  document.body.addEventListener('click', () => { if (!started) start(); });

  window.karaoke = { canvas, audio, start, getTime, getTotal: () => (timeline ? timeline.total : null) };

  fetch(song.timing + '?v=31')
    .catch((e) => { e.fetchFailure = true; throw e; })
    .then((r) => { if (!r.ok) { const er = new Error('HTTP ' + r.status); er.fetchFailure = true; throw er; } return r.json(); })
    .then((timing) => { timeline = KaraokeEngine.buildTimeline(song, timing); })
    .catch((e) => {
      if (e.fetchFailure) fail(`타이밍 파일(${song.timing})을 불러오지 못했습니다. http 서버로 열어야 합니다 (node karaoke/serve.js).`);
      else fail(`타이밍 파일(${song.timing}) 오류: ${e.message}`);
    });
  requestAnimationFrame(tick);
})();
