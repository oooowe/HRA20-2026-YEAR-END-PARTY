// 녹화: ?record=1 일 때만 로드. canvas + MR 오디오를 MediaRecorder로 녹화해 <곡id>.mp4 또는 .webm 으로 저장한다.
// 옵션: &until=<초> 이면 영상 시각이 그 값에 닿을 때 중단(검증용). 생략하면 영상 끝(+0.5초)까지.
// 테스트 훅: 녹화가 끝나면 window.__lastRecording = { blob, mimeType, filename } 에 결과를 남긴다.
//           &nodownload=1 이면 파일 저장은 건너뛴다(검증용).
(function () {
  const params = new URLSearchParams(location.search);
  const songId = params.get('song');
  const until = params.get('until') != null ? parseFloat(params.get('until')) : null;
  const noDownload = params.get('nodownload') === '1';
  const K = window.karaoke;
  const hint = document.getElementById('hint');
  if (hint) hint.hidden = true;
  if (!K) return; // 곡 로딩 실패(player.js가 오류를 표시함)

  const TAIL = 0.5;
  const FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

  // 상태창/버튼 (HTML 오버레이, canvas에는 그리지 않음 — 녹화 화면에 안 찍힘)
  const box = document.createElement('div');
  box.style.cssText = `position:fixed;left:50%;bottom:3vh;transform:translateX(-50%);z-index:10;color:#fff;background:rgba(0,0,0,.7);padding:10px 22px;border-radius:8px;font:18px ${FONT};display:flex;gap:14px;align-items:center`;
  const status = document.createElement('span');
  status.textContent = '녹화 준비됨';
  const btn = document.createElement('button');
  btn.textContent = '● 녹화 시작';
  btn.style.cssText = `font:bold 18px ${FONT};padding:8px 18px;border:0;border-radius:6px;background:#d33;color:#fff;cursor:pointer`;
  box.append(status, btn);
  document.body.appendChild(box);

  // 녹화 버튼 외의 클릭/스페이스로는 재생이 시작되지 않게 막는다 (player.js보다 먼저, capture 단계)
  window.addEventListener('keydown', (e) => { if (e.code === 'Space') { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  window.addEventListener('click', (e) => { if (e.target !== btn) e.stopImmediatePropagation(); }, true);

  function pickMime() {
    const list = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];
    return list.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  }
  const extFor = (m) => (/mp4/.test(m || '') ? 'mp4' : 'webm');
  const mmss = (s) => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

  let recording = false, spoiled = false;
  document.addEventListener('visibilitychange', () => { if (document.hidden && recording) spoiled = true; });
  let ac = null, src = null, dest = null; // 재시도해도 createMediaElementSource가 두 번 호출되지 않게 캐시

  btn.disabled = true;
  status.textContent = '불러오는 중…';
  const wait = setInterval(() => {
    if (K.getTotal() != null) { clearInterval(wait); btn.disabled = false; status.textContent = '녹화 준비됨'; }
  }, 100);

  async function begin(e) {
    if (e) e.stopPropagation(); // body의 클릭 핸들러가 먼저 start()하지 못하게
    if (recording || K.getTotal() == null) return;
    recording = true;
    btn.disabled = true;
    try {
      if (!ac) {
        ac = new AudioContext();
        src = ac.createMediaElementSource(K.audio);
        dest = ac.createMediaStreamDestination();
        src.connect(ac.destination);
        src.connect(dest);
      }
      await ac.resume(); // 사용자 클릭 안에서 호출됨

      const stream = new MediaStream([
        ...K.canvas.captureStream(30).getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);
      const mimeType = pickMime();
      const rec = new MediaRecorder(stream, Object.assign({ videoBitsPerSecond: 8000000 }, mimeType ? { mimeType } : {}));
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      let poll = null, errored = false, playerStarted = false;
      rec.onerror = (ev) => {
        errored = true;
        clearInterval(poll);
        status.textContent = '녹화 오류: ' + ((ev.error && ev.error.message) || '알 수 없음') + (playerStarted ? ' — 새로고침 후 다시 시도해 주세요' : '');
        if (!playerStarted) { recording = false; btn.disabled = false; }
      };
      window.__rec = rec; // 테스트 훅(오류 시뮬레이션용)

      const filename = `${songId}.${extFor(rec.mimeType || mimeType)}`;
      rec.onstop = () => {
        if (errored) return;
        const blob = new Blob(chunks, { type: rec.mimeType || mimeType || 'video/webm' });
        window.__lastRecording = { blob, mimeType: rec.mimeType || mimeType, filename };
        if (!noDownload) {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        status.textContent = spoiled
          ? '탭이 가려져 영상이 망가졌을 수 있어요 — 다시 녹화해 주세요'
          : `완료 — ${filename} 저장됨`;
      };

      spoiled = document.hidden;
      rec.start(1000); // 플레이어 시작보다 먼저 녹화를 시작해 첫 프레임을 놓치지 않는다
      K.start();
      playerStarted = true;

      const total = K.getTotal();
      const target = until != null ? until : total;
      let stopAt = null;
      poll = setInterval(() => {
        if (rec.state === 'inactive') { clearInterval(poll); return; }
        const t = K.getTime();
        status.textContent = `녹화 중… ${mmss(t)} / ${mmss(target)} — 이 탭을 닫거나 다른 창으로 바꾸지 마세요`;
        if (stopAt == null && t >= target) stopAt = performance.now() + TAIL * 1000;
        if (stopAt != null && performance.now() >= stopAt) {
          clearInterval(poll);
          if (rec.state !== 'inactive') rec.stop();
        }
      }, 200);
    } catch (err) {
      status.textContent = '녹화 실패: ' + err.message;
      recording = false;
      btn.disabled = false;
      throw err;
    }
  }

  btn.addEventListener('click', begin);
})();
