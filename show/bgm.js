// 배경 노래: 대기화면과 만찬에서만 나옴. 유튜브 링크(공식 재생기) 또는 mp3 파일 중 마지막에 고른 것을 씀.
// 유튜브 규칙상 재생기는 화면에 보여야 해서 왼쪽 아래에 작게 띄움. 파일은 이 노트북 브라우저(IndexedDB)에만 저장되고 인터넷에 올라가지 않음
const BGM = (() => {
  const DEFAULT_YT = "IguruwH9lsc"; // 아무것도 고르지 않았을 때 나오는 유튜브 영상
  const TARGET = -24; // 목표 크기(LUFS 근사). 공연 노래(-14)보다 10 작아서 대화하기 편한 정도
  const audio = new Audio(); audio.loop = true; audio.preload = "auto";
  let has = false, want = false, base = .3, level = +(localStorage.getItem("bgm-level") ?? 50), fade = 0, timer = 0, blocked = false, name = "", onchange = () => {};
  let mode = localStorage.getItem("bgm-mode") || "", yt = null, ytState = -1, ytReady = false, ytId = localStorage.getItem("bgm-yt") || DEFAULT_YT, ytErr = "", ytWait = 0;
  const isYT = () => mode === "yt";
  const box = () => document.getElementById("yt");
  const ready = () => (isYT() ? ytReady && !ytErr : has);
  const paused = () => (isYT() ? ytState !== 1 && ytState !== 3 : audio.paused);
  const setVol = (v) => { if (isYT()) { if (ytReady) yt.setVolume(Math.round(v * 100)); } else audio.volume = v; };
  const stop = () => { audio.pause(); if (ytReady) yt.pauseVideo(); };
  const showBox = () => box()?.classList.toggle("on", isYT() && want && !ytErr);

  // ---------- 유튜브 공식 재생기 ----------
  const parseId = (u) => (String(u).trim().match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/|^)([\w-]{11})(?![\w-])/) || [])[1];
  function loadYT() {
    if (yt || loadYT.on) return; loadYT.on = true; ytErr = "";
    const fail = () => { if (!ytReady) { ytErr = "유튜브에 연결하지 못했어요. 인터넷을 확인하고 새로고침해 주세요"; onchange(); showBox(); } };
    window.onYouTubeIframeAPIReady = () => {
      yt = new YT.Player("ytPlayer", { width: 356, height: 200, videoId: ytId, playerVars: { playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => { ytReady = true; ytErr = ""; name = yt.getVideoData?.().title || "유튜브"; sync(); },
          onStateChange: (e) => {
            ytState = e.data; name = yt.getVideoData?.().title || name;
            if (e.data === 0) { yt.seekTo(0); if (want) yt.playVideo(); }
            if (e.data === 1) { blocked = false; clearTimeout(ytWait); if (!want || !isYT()) yt.pauseVideo(); }
            onchange();
          },
          onError: (e) => { ytErr = [101, 150].includes(e.data) ? "이 영상은 다른 사이트에서 재생이 막혀 있어요. 다른 유튜브 링크를 넣어 주세요" : "이 유튜브 영상을 열 수 없어요. 링크를 확인해 주세요"; showBox(); onchange(); },
        } });
    };
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; s.onerror = fail; document.head.append(s); setTimeout(fail, 15000);
  }
  function setMode(m) { if (mode !== m) stop(); mode = m; fade = 0; blocked = false; if (isYT()) { base = Math.pow(10, (TARGET + 14) / 20); loadYT(); } showBox(); } // 유튜브 노래는 보통 -14 크기
  function link(url) {
    const id = parseId(url); if (!id) return "유튜브 링크가 아니에요. 주소를 다시 확인해 주세요";
    ytId = id; ytErr = ""; localStorage.setItem("bgm-yt", id); localStorage.setItem("bgm-mode", "yt"); setMode("yt");
    if (ytReady) { ytState = -1; want ? yt.loadVideoById(id) : yt.cueVideoById(id); } sync(); return "";
  }
  const top = () => Math.min(1, base * Math.pow(level / 50, 1.6)); // 50 = 목표 크기

  const db = () => new Promise((ok, no) => { const r = indexedDB.open("hra-show", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction("kv", mode), q = f(t.objectStore("kv")); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };

  // 파일 군데군데를 조금씩 들어 보고 원래 크기를 잼 (긴 파일도 금방 끝남)
  async function measure(file) {
    const ac = new OfflineAudioContext(2, 1, 44100), part = 500e3, got = [];
    for (let i = 0; i < 8; i++) {
      const at = Math.floor(file.size * (i + .5) / 8);
      try {
        const raw = await ac.decodeAudioData(await file.slice(file.size < part * 2 ? 0 : at, at + part).arrayBuffer());
        const oc = new OfflineAudioContext(raw.numberOfChannels, raw.length, raw.sampleRate), src = oc.createBufferSource(); // 귀에 들리는 크기에 가깝게: 저음은 덜고 고음은 조금 더함
        const shelf = new BiquadFilterNode(oc, { type: "highshelf", frequency: 1500, gain: 4 }), low = new BiquadFilterNode(oc, { type: "highpass", frequency: 38, Q: -6 });
        src.buffer = raw; src.connect(shelf).connect(low).connect(oc.destination); src.start();
        const b = await oc.startRendering();
        let p = 0; for (let c = 0; c < b.numberOfChannels; c++) { const x = b.getChannelData(c); let s = 0; for (let k = 0; k < x.length; k++) s += x[k] * x[k]; p += s / x.length; }
        if (b.numberOfChannels === 1) p *= 2;
        if (p > 1e-6) got.push(p);
      } catch (e) {}
      if (file.size < part * 2) break;
    }
    return got.length ? -.69 + 10 * Math.log10(got.reduce((a, b) => a + b) / got.length) : -14;
  }
  const canPlay = (url) => new Promise((ok) => { const a = new Audio(); a.onloadedmetadata = () => ok(a.duration > 1); a.onerror = () => ok(false); setTimeout(() => ok(false), 15000); a.src = url; });

  function use(rec) {
    setMode("file");
    audio.src = URL.createObjectURL(rec.file); has = true; name = rec.name;
    base = Math.min(1, Math.pow(10, (TARGET - rec.lufs) / 20)); sync();
  }
  async function pick(file) {
    if (file.size < 1000 || !(await canPlay(URL.createObjectURL(file)))) return "이 파일은 재생할 수 없어요. 깨지지 않았는지 확인해 주세요.";
    const rec = { file, name: file.name, lufs: await measure(file) };
    localStorage.setItem("bgm-mode", "file"); use(rec);
    try { await tx("readwrite", (s) => s.put(rec, "bgm")); navigator.storage?.persist?.(); return "저장했어요: " + file.name; }
    catch (e) { return "지금은 나오지만 저장하지 못했어요. 노트북 저장 공간을 확인해 주세요."; }
  }

  // 켤 때는 2초 동안 서서히, 끌 때는 0.6초 만에
  function run() {
    clearInterval(timer);
    timer = setInterval(() => {
      const up = want && ready(); fade = Math.max(0, Math.min(1, fade + (up ? .05 / 2 : -.05 / .6)));
      setVol(top() * fade);
      if (!up && fade === 0) { stop(); clearInterval(timer); } else if (up && fade === 1) clearInterval(timer);
    }, 50);
  }
  function sync() {
    showBox();
    if (isYT()) {
      if (want && ytReady && !ytErr && paused()) {
        setVol(top() * fade); yt.playVideo(); clearTimeout(ytWait);
        ytWait = setTimeout(() => { if (want && isYT() && paused()) { blocked = true; onchange(); } }, 2500);
      }
    } else if (want && has && audio.paused) {
      audio.volume = top() * fade;
      audio.play().then(() => { if (blocked) { blocked = false; onchange(); } if (!want) audio.pause(); }).catch((e) => { if (e.name === "NotAllowedError") { blocked = true; onchange(); } });
    }
    run(); onchange();
  }
  tx("readonly", (s) => s.get("bgm")).then((r) => { if (r && mode !== "yt") use(r); else { setMode("yt"); sync(); } }).catch(() => { setMode("yt"); sync(); }).finally(() => onchange());
  return {
    audio, pick, sync, link,
    set(on) { if (on !== want) { want = on; sync(); } },
    level(v) { if (v != null) { level = v; localStorage.setItem("bgm-level", v); setVol(top() * fade); } return level; },
    get state() { return { has: ready(), want, blocked, name, base, mode, err: isYT() ? ytErr : "", loading: isYT() && !ytReady && !ytErr, playing: !paused() }; },
    set onchange(f) { onchange = f; },
  };
})();
