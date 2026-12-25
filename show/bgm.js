// 배경 노래: 대기화면과 만찬에서만 나옴. 파일은 이 노트북 브라우저(IndexedDB)에 저장됨.
// bgm.bin 은 암호로 잠근 노래. 열쇠가 든 전용 링크(#k=...)로 열었을 때만 풀어서 저장함. 열쇠는 저장소에 적지 말 것
const BGM = (() => {
  const TARGET = -24; // 목표 크기(LUFS 근사). 공연 노래(-14)보다 10 작아서 대화하기 편한 정도
  const audio = new Audio(); audio.loop = true; audio.preload = "auto";
  let has = false, want = false, base = .3, level = +(localStorage.getItem("bgm-level") ?? 50), fade = 0, timer = 0, blocked = false, name = "", onchange = () => {};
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
    audio.src = URL.createObjectURL(rec.file); has = true; name = rec.name;
    base = Math.min(1, Math.pow(10, (TARGET - rec.lufs) / 20)); sync();
  }
  async function pick(file) {
    if (file.size < 1000 || !(await canPlay(URL.createObjectURL(file)))) return "이 파일은 재생할 수 없어요. 깨지지 않았는지 확인해 주세요.";
    const rec = { file, name: file.name, lufs: await measure(file) };
    use(rec);
    try { await tx("readwrite", (s) => s.put(rec, "bgm")); navigator.storage?.persist?.(); return "저장했어요: " + file.name; }
    catch (e) { return "지금은 나오지만 저장하지 못했어요. 노트북 저장 공간을 확인해 주세요."; }
  }

  const LOCKED = { url: "bgm.bin", name: "크리스마스 재즈", lufs: -14 };
  let opening = false;
  async function unlock(key, say = () => {}) {
    if (opening) return; opening = true;
    try {
      const k = await crypto.subtle.importKey("raw", Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), "AES-GCM", false, ["decrypt"]);
      const r = await fetch(LOCKED.url); if (!r.ok) throw Error("net");
      const all = +r.headers.get("content-length") || 0, parts = [], rd = r.body.getReader(); let got = 0, shown = -1;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length;
        const p = all ? Math.min(99, Math.floor(got / all * 100)) : 0; if (p !== shown) { shown = p; say(`노래를 받는 중… ${p}%`); } }
      const buf = await new Blob(parts).arrayBuffer();
      const rec = { file: new Blob([await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, k, buf.slice(12))], { type: "audio/mpeg" }), name: LOCKED.name, lufs: LOCKED.lufs };
      use(rec); await tx("readwrite", (s) => s.put(rec, "bgm")).catch(() => {}); navigator.storage?.persist?.(); say("노래 준비 완료");
    } catch (e) { say(e.name === "OperationError" || e.name === "DataError" || e.name === "InvalidCharacterError" ? "노래 링크가 맞지 않아요. 주소를 끝까지 복사했는지 확인해 주세요" : "노래를 받지 못했어요. 인터넷을 확인하고 링크를 다시 열어 주세요"); }
    opening = false;
  }
  const saved = tx("readonly", (s) => s.get("bgm")).catch(() => null);

  // 켤 때는 2초 동안 서서히, 끌 때는 0.6초 만에
  function run() {
    clearInterval(timer);
    timer = setInterval(() => {
      const up = want && has; fade = Math.max(0, Math.min(1, fade + (up ? .05 / 2 : -.05 / .6)));
      audio.volume = top() * fade;
      if (!up && fade === 0) { audio.pause(); clearInterval(timer); } else if (up && fade === 1) clearInterval(timer);
    }, 50);
  }
  function sync() {
    if (want && has && audio.paused) {
      audio.volume = top() * fade;
      audio.play().then(() => { if (blocked) { blocked = false; onchange(); } if (!want) audio.pause(); }).catch((e) => { if (e.name === "NotAllowedError") { blocked = true; onchange(); } });
    }
    run(); onchange();
  }
  saved.then((r) => r && use(r)).catch(() => {}).finally(() => onchange());
  return {
    audio, pick, sync, unlock: async (key, say) => { if (!(await saved) && !has) await unlock(key, say); }, // 이미 노래가 있으면 다시 받지 않음
    set(on) { if (on !== want) { want = on; sync(); } },
    level(v) { if (v != null) { level = v; localStorage.setItem("bgm-level", v); audio.volume = top() * fade; } return level; },
    get state() { return { has, want, blocked, name, base }; },
    set onchange(f) { onchange = f; },
  };
})();
