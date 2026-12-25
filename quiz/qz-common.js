// HRA 송년회 마법 퀴즈 – 공통 코드 (진행 화면 · 참가자 · 문제 편집이 함께 씀)
//
// 실시간 연결: Supabase Realtime "broadcast" (DB 테이블 없이 메시지만 주고받음)
//  - 진행 화면(노트북)이 게임의 주인: 점수·순위를 모두 계산해서 2초마다 상태를 뿌림
//  - 참가자는 답만 보냄. 메시지가 하나 빠져도 다음 상태 방송에서 저절로 맞춰짐
//  - 주소 끝에 ?local 을 붙이면 인터넷 없이 같은 브라우저의 탭끼리만 연결 (연습용)
window.QZ = (() => {
  // ★ Supabase 프로젝트 주소와 공개 키를 붙여넣으세요 (README.md 참고).
  //   비어 있으면 "연습 모드": 같은 브라우저의 탭끼리만 연결돼요.
  const CFG = {
    supabaseUrl: "https://pinjcazwrjhqvwmqidgf.supabase.co",
    supabaseKey: "sb_publishable_4wqLUcsIK95bfxl0uNL6eA_GCRKfnBN", // 공개용 키 (secret 키는 절대 넣지 마세요)
  };
  const params = new URLSearchParams(location.search);
  const LOCAL = params.has("local") || !CFG.supabaseUrl || !CFG.supabaseKey || !window.supabase;

  // ---------- 보기 4색 ----------
  // 보기 순서: 빨강(번개) · 파랑(별) · 노랑(달) · 초록(마름모)
  const CHOICES = [
    { key: "g", label: "번개", svg: '<path d="M58 4 22 54h22l-8 42 40-56H52z"/>' },
    { key: "r", label: "별", svg: '<path d="m50 6 12.6 30.4 32.8 2.6-25 21.4 7.7 32L50 75.4 21.9 92.4l7.7-32-25-21.4 32.8-2.6z"/>' },
    { key: "h", label: "달", svg: '<path d="M62 6a44 44 0 1 0 32 70A36 36 0 0 1 62 6z"/>' },
    { key: "s", label: "마름모", svg: '<path d="M50 4 92 50 50 96 8 50z"/>' },
  ];
  const icon = (i) => `<svg class="cicon" viewBox="0 0 100 100" aria-hidden="true">${CHOICES[i].svg}</svg>`;

  // ---------- 마법 모자 (보내주신 그림 그대로: img/hat-*.png) ----------
  // mood: "" 기본 · "happy" 웃음+하트 · "think" 물음표 · "sleep" 쿨쿨
  const HAT_IMG = { "": "main", happy: "happy", think: "think", sleep: "sleep" };
  function hatSVG(mood = "") {
    return `<img class="hat" src="img/hat-${HAT_IMG[mood] || "main"}.png?v=1" alt="마법 모자" draggable="false">`;
  }

  // ---------- 메시지 주고받기 ----------
  // role "host": 위(up)로 오는 답을 듣고, 아래(down)로 상태를 뿌림
  // role "player": 아래(down)를 듣고, 위(up)로 답을 보냄 (구독 없이 보내서 다른 참가자에게는 안 감)
  function net(pin, role, onMsg, onStatus = () => {}) {
    const up = `qz-${pin}-up`, down = `qz-${pin}-down`;
    const listen = role === "host" ? up : down, talk = role === "host" ? down : up;
    if (LOCAL) {
      const rx = new BroadcastChannel(listen), tx = new BroadcastChannel(talk);
      rx.onmessage = (e) => onMsg(e.data);
      setTimeout(() => onStatus("ok"), 50);
      return { send: (m) => tx.postMessage(m), local: true };
    }
    const sb = supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
      realtime: { params: { eventsPerSecond: 30 } },
    });
    const rx = sb.channel(listen, { config: { broadcast: { self: false } } });
    rx.on("broadcast", { event: "m" }, ({ payload }) => onMsg(payload));
    rx.subscribe((st) => onStatus(st === "SUBSCRIBED" ? "ok" : st === "CLOSED" || st === "CHANNEL_ERROR" || st === "TIMED_OUT" ? "lost" : "wait"));
    let tx = rx;
    if (role === "host") { tx = sb.channel(talk); tx.subscribe(); }
    else tx = sb.channel(talk); // 구독하지 않은 채널 → 자동으로 HTTP 전송
    const send = (m) => tx.send({ type: "broadcast", event: "m", payload: m }).catch(() => {});
    return { send, local: false };
  }

  // ---------- 문제 저장 (이 브라우저의 IndexedDB: 사진이 많아도 넉넉함) ----------
  const DBN = "hra-magic-quiz";
  function idb() {
    return new Promise((ok, no) => {
      const r = indexedDB.open(DBN, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  }
  async function kvGet(k) {
    const db = await idb();
    return new Promise((ok) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); });
  }
  async function kvSet(k, v) {
    const db = await idb();
    return new Promise((ok, no) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); });
  }
  // 문제 묶음: 세트 0~5 (세트 0 + 교수님별 1~5). { v: 2, sets: [{ title, questions }, ...6개] }
  // 세트 번호 = 칸 순서(0부터). 문제 편집에서 세트 순서를 바꿀 수 있어요.
  const SETS = 7;
  const emptySet = (i) => ({ title: `세트 ${i}`, questions: [] });
  function toBook(d) {
    let sets;
    if (d && Array.isArray(d.sets)) {
      sets = d.sets.slice();
      if (d.v !== 2) sets.unshift(emptySet(0)); // 예전(세트 1~5) 저장본 → 맨 앞에 빈 세트 0 추가, 1~5 번호 그대로
    } else if (d && Array.isArray(d.questions)) sets = [emptySet(0), d]; // 아주 예전 저장본(세트 하나) → 세트 1
    else sets = [emptySet(0), { ...structuredClone(window.SAMPLE_QUIZ), title: "세트 1" }];
    sets = sets.slice(0, SETS).map((s, i) => ({ title: (s && s.title) || `세트 ${i}`, questions: (s && Array.isArray(s.questions)) ? s.questions : [] }));
    while (sets.length < SETS) sets.push(emptySet(sets.length));
    return { v: 2, sets };
  }
  // 세트 순서 바꾸기 (i ↔ j). 기본 이름("세트 3")이면 새 자리 번호로 고쳐 줌
  function swapSets(b, i, j) {
    [b.sets[i], b.sets[j]] = [b.sets[j], b.sets[i]];
    for (const k of [i, j]) if (/^세트 \d+$/.test(b.sets[k].title)) b.sets[k].title = `세트 ${k}`;
  }
  const loadBook = async () => toBook(await kvGet("quiz").catch(() => null));
  const hasBook = async () => !!(await kvGet("quiz").catch(() => null));
  const saveBook = (b) => kvSet("quiz", b);
  // 시간: 문제만 보여주기 10초 → 보기 고르기 15초 (모든 문제 같음)
  const READ_S = 10, ANS_S = 15;
  const qTime = () => ANS_S;

  // 사진 줄이기: 큰 화면용(1280px)과 참가자 전송용 작은 사진(480px)
  async function shrink(file, max, quality) {
    const url = typeof file === "string" ? file : URL.createObjectURL(file);
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    if (typeof file !== "string") URL.revokeObjectURL(url);
    return c.toDataURL("image/jpeg", quality);
  }
  const makeImages = async (file) => {
    const img = await shrink(file, 1280, 0.82);
    return { img, thumb: await shrink(img, 480, 0.62) };
  };

  // ---------- 운영단 잠금 (진행 화면 · 문제 편집) ----------
  // 비밀번호 원문 대신 SHA-256 값만 저장. 정적 사이트라 "가벼운 잠금"이에요 (참가자가 실수로 들어오는 것 방지용).
  const STAFF_HASH = "158a323a7ba44870f23d96f1516dd70aa48e9a72db4ebb026b0a89e212a208ab";
  // 발표 화면(show/)의 전용 링크도 이 기록을 남김. 이름을 바꾸면 show/index.html 의 staff() 도 함께 바꿀 것
  const STAFF_KEY = "qz-staff-ok2", STAFF_HOURS = 12; // 비밀번호를 바꾸면 이 이름도 바꿔서 예전 통과 기록을 무효로
  async function sha256(s) {
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
    return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
  }
  function gate() {
    try { if (Date.now() - (+localStorage.getItem(STAFF_KEY) || 0) < STAFF_HOURS * 3600e3) return Promise.resolve(); } catch (e) {}
    return new Promise((done) => {
      const box = document.createElement("div");
      box.className = "gate";
      box.innerHTML = `<form class="gate-card" autocomplete="off">
        <div class="gate-hat">${hatSVG()}</div>
        <h2 class="title-deco">운영단 전용</h2>
        <p>암호를 알려주세요~</p>
        <input type="password" placeholder="운영단 비밀번호" required autofocus>
        <p class="gate-err"></p>
        <button class="btn gold">들어가기</button>
        <a href="./" class="gate-back">← 처음 화면으로</a></form>`;
      document.body.appendChild(box);
      const f = box.querySelector("form"), inp = f.querySelector("input");
      setTimeout(() => inp.focus(), 50);
      f.onsubmit = async (e) => {
        e.preventDefault();
        if ((await sha256(inp.value.trim())) === STAFF_HASH) {
          try { localStorage.setItem(STAFF_KEY, Date.now()); } catch (er) {}
          box.remove(); done();
        } else {
          f.querySelector(".gate-err").textContent = "앗, 암호가 틀렸어요! 다시 알려주세요~";
          inp.value = ""; inp.focus();
          f.animate([{ transform: "translateX(-8px)" }, { transform: "translateX(8px)" }, { transform: "none" }], { duration: 250 });
        }
      };
    });
  }

  // ---------- 작은 도구들 ----------
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const rid = (n = 8) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // 효과음 (파일 없이 소리 합성)
  let ac;
  function beep(freq = 660, dur = 0.12, type = "sine", vol = 0.15) {
    if (window.qzQuiet) return; // 발표 화면에서 퀴즈가 뒤에 숨어 있을 때는 소리 없음
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = freq; g.gain.value = vol;
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
    } catch (e) {}
  }
  const chime = (ok = true) => (ok ? [523, 659, 784, 1047] : [392, 311, 233]).forEach((f, i) => setTimeout(() => beep(f, 0.25, "triangle", 0.12), i * 110));

  // "점수 2배" 크게 한 번 (문제 시작할 때)
  function x2Splash() {
    const d = document.createElement("div");
    d.className = "x2splash";
    d.innerHTML = "<b>점수 2배!</b>";
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 2300);
  }

  // 마법 모자 대사
  const LINES = {
    intro: ["음… 조금 어려운 문제예요!", "이건 알 것 같죠?", "자, 집중해 주세요!", "제가 고른 문제예요!", "흥미로운 문제를 가져왔어요~"],
    right: ["정답이에요! 대단해요!", "역시! 그럴 줄 알았어요~", "완벽해요! 짝짝짝!"],
    wrong: ["아쉬워요~ 다음엔 맞힐 수 있을 거예요!", "괜찮아요, 다음 문제가 있어요!", "앗, 아깝다! 힘내요~"],
    board: ["순위를 볼게요!", "누가 앞서 나가고 있을까요?", "아직 승부는 끝나지 않았어요!"],
  };

  return { gate, CFG, LOCAL, CHOICES, icon, hatSVG, net, SETS, toBook, swapSets, loadBook, hasBook, saveBook, READ_S, ANS_S, qTime, makeImages, kvGet, kvSet, $, esc, rid, pick, beep, chime, x2Splash, LINES, params };
})();
