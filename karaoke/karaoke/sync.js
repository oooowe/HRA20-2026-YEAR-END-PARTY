(function () {
  const $ = (id) => document.getElementById(id);
  const id = new URLSearchParams(location.search).get('song');
  const song = SONGS[id];
  if (!song) {
    $('err').hidden = false;
    $('err').textContent = '곡을 찾을 수 없어요. 처음 화면(sing.html)에서 노래를 골라 주세요.';
    $('controls').hidden = true;
    $('stage').hidden = true;
    $('showBtn').hidden = true;
    $('resetBtn').hidden = true;
    return;
  }
  $('title').textContent = song.title;
  $('sub').textContent = song.performers;
  document.title = '가사 타이밍 — ' + song.title;
  $('howto').open = window.innerWidth >= 600;

  const audio = new Audio(song.audio);
  audio.preload = 'auto';
  let core = SyncCore.create(song.lines.length);
  const total = song.lines.length;
  let started = false;
  let finished = false;
  let intentionalPause = false;

  function fitPadding() {
    document.documentElement.style.setProperty('--ctl-h', $('controls').offsetHeight + 'px');
  }
  window.addEventListener('resize', fitPadding);

  function render() {
    const n = core.count();
    $('progress').textContent = n + ' / ' + total;
    $('primary').textContent = !started ? '▶ 시작' : '👆 이 줄 시작';
    $('controls').classList.toggle('done', finished);
    if (!started) {
      $('label').textContent = '지금 찍을 줄';
      $('cur').textContent = '▶ 시작을 누르면 노래가 재생돼요';
      $('next').textContent = '';
    } else if (finished || core.isComplete()) {
      $('label').textContent = '모든 줄을 찍었어요';
      $('cur').textContent = '✔ 끝';
      $('next').textContent = '';
    } else {
      $('label').textContent = '지금 찍을 줄 (' + (n + 1) + '번째)';
      $('cur').textContent = song.lines[n];
      $('next').textContent = n + 1 < total ? '다음: ' + song.lines[n + 1] : '(마지막 줄)';
    }
    fitPadding();
  }

  function json() { return JSON.stringify(core.toJSON(audio.duration || 0), null, 2); }
  function shareText() {
    const prefix = core.isComplete() ? '' : '[미완성 ' + core.count() + '/' + total + '] ';
    return prefix + '[' + song.title + ' · ' + song.id + '.json]\n' + $('json').value;
  }
  function showResult() {
    $('json').value = json();
    $('result').hidden = false;
    const w = $('warn');
    if (core.isComplete()) w.hidden = true;
    else {
      w.hidden = false;
      w.textContent = core.count() + ' / ' + total + '줄만 찍혔어요 — 완성본이 아니에요. 처음부터 다시 찍어 주세요.';
    }
    $('msg').textContent = '';
    fitPadding();
    $('result').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function finish() {
    if (finished) return;
    finished = true;
    render();
    showResult();
  }

  function start() {
    if (started) return;
    started = true;
    $('stopped').hidden = true;
    audio.play().catch((e) => { $('err').hidden = false; $('err').textContent = '재생 실패: ' + e.message; });
    render();
  }

  // 사용자가 직접 누르지 않았는데 음악이 멈춘 경우(전화 등)
  audio.addEventListener('pause', () => {
    if (intentionalPause || !started || finished || audio.ended) return;
    $('stopped').hidden = false;
  });
  audio.addEventListener('ended', finish);
  setInterval(() => {
    if (started) $('time').textContent = audio.currentTime.toFixed(1) + '초 / ' + (audio.duration ? audio.duration.toFixed(1) : '?') + '초';
  }, 100);

  // ---- 동작 ----
  function doPrimary() {
    if (!started) { start(); return; }
    if (finished) return;
    core.recordStart(audio.currentTime);
    render();
    if (core.isComplete()) setTimeout(finish, 0);
  }
  function doEnd() {
    if (!started || finished) return;
    core.recordEnd(audio.currentTime);
  }
  function doUndo() {
    if (!started) return;
    core.undo();
    if (finished) { finished = false; $('result').hidden = true; }
    render();
  }
  function doReset() {
    if (!confirm('처음부터 다시 찍을까요? 지금까지 찍은 건 사라져요.')) return;
    intentionalPause = true;
    audio.pause();
    try { audio.currentTime = 0; } catch (_) {}
    core = SyncCore.create(total);
    started = false;
    finished = false;
    $('result').hidden = true;
    $('stopped').hidden = true;
    $('time').textContent = '';
    render();
    setTimeout(() => { intentionalPause = false; }, 100);
    window.scrollTo({ top: 0 });
  }

  // 터치 버튼: pointerdown 으로 누르는 순간의 시각을 사용, 150ms 안의 두 번째 터치는 무시
  const lastDown = {};
  function bindTouch(btn, fn) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const now = performance.now();
      if (lastDown[btn.id] && now - lastDown[btn.id] < 150) return;
      lastDown[btn.id] = now;
      fn();
      btn.classList.add('flash');
      setTimeout(() => btn.classList.remove('flash'), 120);
      if (navigator.vibrate) navigator.vibrate(20);
    });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('click', (e) => e.preventDefault());
  }
  bindTouch($('primary'), doPrimary);
  bindTouch($('endBtn'), doEnd);
  bindTouch($('undoBtn'), doUndo);

  $('showBtn').addEventListener('click', () => showResult());
  $('resetBtn').addEventListener('click', doReset);

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (_) {
      const t = $('json');
      const old = t.value;
      t.value = text; t.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_) {}
      t.value = old;
      return ok;
    }
  }
  $('sendBtn').addEventListener('click', async () => {
    const text = shareText();
    if (navigator.share) {
      try { await navigator.share({ title: '가사 타이밍 — ' + song.title, text }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const ok = await copyText(text);
    $('msg').textContent = ok ? '복사됐어요. 카톡에 붙여넣어 보내 주세요.' : '복사에 실패했어요. 아래 칸을 길게 눌러 직접 복사해 주세요.';
  });
  $('copyBtn').addEventListener('click', async () => {
    const ok = await copyText($('json').value);
    $('msg').textContent = ok ? '복사했어요!' : '복사에 실패했어요. 아래 칸을 길게 눌러 직접 복사해 주세요.';
  });
  $('saveBtn').addEventListener('click', () => {
    const blob = new Blob([$('json').value], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = song.id + (core.isComplete() ? '' : '-partial') + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // PC 키보드
  document.addEventListener('keyup', (e) => { if (e.code === 'Space') e.preventDefault(); });
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat) return;
      doPrimary();
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      if (e.repeat) return;
      doEnd();
    } else if (e.code === 'Backspace') {
      e.preventDefault();
      if (e.repeat) return;
      doUndo();
    }
  });

  render();
})();
