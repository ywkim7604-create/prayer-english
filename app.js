(() => {
  "use strict";

  const SPEEDS = [0.6, 0.8, 1.0];
  const REPEATS = [1, 3, 0]; // 0 = 무한
  const SIZES = [0.85, 1, 1.15, 1.3, 1.5, 1.75, 2];
  const LONG_PRESS_MS = 450;
  const NEXT_LINE_GAP_MS = 900;

  const $ = (s) => document.querySelector(s);
  const linesEl = $("#lines");
  const playBtn = $("#play");
  const speedBtn = $("#speed");
  const repeatBtn = $("#repeat");
  const toastEl = $("#toast");
  const tabsEl = $(".tabs");
  const groupsEl = $(".groups");

  // ---- 상태 ---------------------------------------------------------------
  const saved = JSON.parse(localStorage.getItem("prayer-app") || "{}");
  const state = {
    prayer: saved.prayer || "lp",
    show: Object.assign({ ko: true, en: true, pron: true }, saved.show),
    speed: SPEEDS.includes(saved.speed) ? saved.speed : 0.8,
    repeat: REPEATS.includes(saved.repeat) ? saved.repeat : 1,
    size: SIZES.includes(saved.size) ? saved.size : 1,
    lastIn: saved.lastIn || {}, // 책마다 마지막으로 본 장
  };
  const save = () => localStorage.setItem("prayer-app", JSON.stringify(state));

  // ---- 잠금 풀기: enc/ 의 파일은 비밀번호로 만든 키로만 열린다 -------------------
  const KEY_STORE = "prayer-key";
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const toB64 = (u) => btoa(String.fromCharCode(...u));
  let aesKey = null;
  let sections = [];   // [{ id, title, group, file }]
  let pack = null;     // 지금 보는 본문 { section, lineUrls, wordUrls, dict }

  // 단계마다 시간 제한: 멈춰 있지 않고 어느 단계에서 막혔는지 알려 준다
  const withTimeout = (promise, ms, step) => Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error(step), { name: "Timeout", step })), ms)),
  ]);

  // 잠금 화면에 지금 단계와 경과 시간을 보여 준다 (멈추면 어디서 멈췄는지 보이게)
  let stepName = "", stepT0 = 0, stepTimer = null;
  const setStep = (name) => {
    stepName = name; stepT0 = Date.now();
    const show = () => { lockMsg.textContent = `여는 중… ${stepName} (${Math.round((Date.now() - stepT0) / 1000)}초)`; };
    clearInterval(stepTimer); show(); stepTimer = setInterval(show, 1000);
  };
  const endStep = () => clearInterval(stepTimer);
  const step = (name, fn, ms) => { setStep(name); return withTimeout(fn(), ms, name); };

  async function fetchBytes(path) {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new TypeError(path + " " + res.status);
    return new Uint8Array(await res.arrayBuffer());
  }

  async function keyFromPassword(pw) {
    const info = await step("1/4 열쇠 정보 받기", async () =>
      JSON.parse(new TextDecoder().decode(await fetchBytes("enc/key.json"))), 15000);
    const base = await step("2/4 비밀번호 준비", () =>
      crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]), 10000);
    return new Uint8Array(await step("3/4 비밀번호 계산", () => crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: fromB64(info.salt), iterations: info.iter }, base, 256), 20000));
  }
  const useKey = async (raw) => { aesKey = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]); };

  async function openFile(file, ms = 30000) {
    const buf = await withTimeout(fetchBytes("enc/" + file), ms, "파일 받기");
    return new Uint8Array(await withTimeout(
      crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.subarray(0, 12) }, aesKey, buf.subarray(12)), 15000, "파일 풀기"));
  }

  async function loadIndex() {
    sections = JSON.parse(new TextDecoder().decode(await openFile("index.bin", 15000))).sections;
    endStep();
  }

  async function loadPack(entry) {
    const u = await openFile(entry.file);
    const hl = new DataView(u.buffer, u.byteOffset).getUint32(0);
    const h = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl)));
    const base = 4 + hl;
    const url = ([o, n]) => URL.createObjectURL(new Blob([u.subarray(base + o, base + o + n)], { type: "audio/mp4" }));
    const dict = {};
    for (const l of h.section.lines) Object.assign(dict, l.words);
    return {
      section: h.section,
      lineUrls: h.lines.map(url),
      wordUrls: Object.fromEntries(Object.entries(h.words).map(([k, p]) => [k, url(p)])),
      dict,
    };
  }

  const prayer = () => pack.section;

  // ---- 화면 그리기 --------------------------------------------------------
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function wrapWords(en) {
    return en.split(/(\s+|[—–])/).map((tok) => {
      const core = tok.replace(/[^A-Za-z']/g, "");
      return core ? `<span class="w" data-word="${esc(core)}">${esc(tok)}</span>` : esc(tok);
    }).join("");
  }

  function render() {
    const p = prayer();
    linesEl.innerHTML = p.lines.map((l, i) => `${l.head ? `
      <h3 class="sec-head">${l.head.ko ? `<span>${esc(l.head.ko)}</span>` : ""}${l.head.en ? `<span lang="en">${esc(l.head.en)}</span>` : ""}</h3>` : ""}
      <article class="card" data-i="${i}">
        <span class="no">${l.no ?? i + 1}</span>
        <div class="ko">${esc(l.ko)}</div>
        <div class="en" lang="en">${wrapWords(l.en)}</div>
        <div class="pron">${esc(l.pron)}</div>
      </article>`).join("") + (p.source ? `<p class="source">${esc(p.source)}</p>` : "");
    markTabs();
    document.title = `${p.title.ko} · 기도문 영어`;
  }

  function applyShow() {
    for (const k of ["ko", "en", "pron"]) {
      document.body.classList.toggle(`hide-${k}`, !state.show[k]);
      document.querySelector(`[data-show="${k}"]`).setAttribute("aria-pressed", String(state.show[k]));
    }
  }

  function applySize() {
    document.documentElement.style.setProperty("--fs", state.size);
    const i = SIZES.indexOf(state.size);
    document.querySelector('[data-size="-1"]').disabled = i === 0;
    document.querySelector('[data-size="1"]').disabled = i === SIZES.length - 1;
  }

  function applyControls() {
    speedBtn.textContent = `${state.speed.toFixed(1)}x`;
    repeatBtn.textContent = state.repeat === 0 ? "반복 계속" : `반복 ${state.repeat}회`;
  }

  // ---- 재생 ---------------------------------------------------------------
  const audio = new Audio();
  audio.preload = "auto";
  audio.preservesPitch = true;
  audio.webkitPreservesPitch = true;

  const play = { mode: null, idx: 0, left: 0, timer: null };

  const srcFor = (i) => pack.lineUrls[i];

  function highlight(i) {
    linesEl.querySelectorAll(".card.active").forEach((c) => c.classList.remove("active"));
    const card = linesEl.querySelector(`.card[data-i="${i}"]`);
    if (card) {
      card.classList.add("active");
      card.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function startCurrent() {
    audio.src = srcFor(play.idx);
    audio.defaultPlaybackRate = state.speed;
    audio.playbackRate = state.speed;
    highlight(play.idx);
    audio.play().catch(stop);
  }

  function playLine(i, mode) {
    clearTimeout(play.timer);
    window.speechSynthesis && speechSynthesis.cancel();
    play.mode = mode;
    play.idx = i;
    play.left = state.repeat === 0 ? Infinity : state.repeat;
    playBtn.classList.toggle("on", mode === "all");
    playBtn.setAttribute("aria-label", mode === "all" ? "멈춤" : "전체 재생");
    startCurrent();
  }

  function stop() {
    clearTimeout(play.timer);
    play.mode = null;
    audio.pause();
    playBtn.classList.remove("on");
    playBtn.setAttribute("aria-label", "전체 재생");
  }

  audio.addEventListener("loadedmetadata", () => { audio.playbackRate = state.speed; });
  audio.addEventListener("ended", () => {
    if (!play.mode) return;
    play.left -= 1;
    if (play.left > 0) {
      // 같은 구절을 반복할 때는 따라 말할 시간을 구절 길이만큼 준다
      const gap = Math.max(1200, (audio.duration / state.speed) * 1000);
      play.timer = setTimeout(startCurrent, gap);
    } else if (play.mode === "all" && play.idx < prayer().lines.length - 1) {
      play.idx += 1;
      play.left = state.repeat === 0 ? Infinity : state.repeat;
      play.timer = setTimeout(startCurrent, NEXT_LINE_GAP_MS);
    } else {
      stop();
    }
  });

  // ---- 단어 음성: 미리 만든 Ava 파일, 없으면 기기 내장 음성 ------------------
  const wordAudio = new Audio();
  wordAudio.preload = "auto";
  wordAudio.preservesPitch = true;
  wordAudio.webkitPreservesPitch = true;

  function playWord(word) {
    const key = word.replace(/[^A-Za-z]/g, "").toLowerCase();
    window.speechSynthesis && speechSynthesis.cancel();
    const src = pack.wordUrls[key];
    if (!src) { speakWord(word); return; }
    wordAudio.onerror = () => speakWord(word);
    wordAudio.src = src;
    wordAudio.playbackRate = state.speed;
    wordAudio.addEventListener("loadedmetadata", () => { wordAudio.playbackRate = state.speed; }, { once: true });
    wordAudio.play().catch(() => speakWord(word));
  }

  let enVoice = null;
  function pickVoice() {
    const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
    const us = vs.filter((v) => v.lang === "en-US" || v.lang === "en_US");
    enVoice = us.find((v) => /Ava/.test(v.name)) || us.find((v) => /Samantha/.test(v.name)) || us[0] || null;
  }
  if (window.speechSynthesis) {
    pickVoice();
    speechSynthesis.addEventListener?.("voiceschanged", pickVoice);
  }

  function speakWord(word) {
    if (!window.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = "en-US";
    if (enVoice) u.voice = enVoice;
    u.rate = Math.max(0.5, state.speed * 0.9);
    speechSynthesis.speak(u);
  }

  let toastTimer = null;
  function toast(text) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2500);
  }

  // ---- 입력 ---------------------------------------------------------------
  let press = null; // { timer, x, y, el, fired }

  linesEl.addEventListener("pointerdown", (e) => {
    const w = e.target.closest(".w");
    if (!w) return;
    press = { x: e.clientX, y: e.clientY, el: w, fired: false };
    press.timer = setTimeout(() => {
      press.fired = true;
      w.classList.add("pressed");
      stop();
      const word = w.dataset.word;
      playWord(word);
      const meaning = pack.dict[word.toLowerCase()];
      toast(meaning ? `${word} — ${meaning}` : word);
    }, LONG_PRESS_MS);
  });
  const endPress = () => {
    if (!press) return;
    clearTimeout(press.timer);
    press.el.classList.remove("pressed");
    if (!press.fired) press = null;
  };
  linesEl.addEventListener("pointerup", endPress);
  linesEl.addEventListener("pointercancel", () => { endPress(); press = null; });
  linesEl.addEventListener("pointermove", (e) => {
    if (press && !press.fired && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) {
      clearTimeout(press.timer);
      press = null;
    }
  });
  linesEl.addEventListener("contextmenu", (e) => e.preventDefault());

  linesEl.addEventListener("click", (e) => {
    if (press && press.fired) { press = null; return; } // 길게 누른 뒤의 클릭은 무시
    const card = e.target.closest(".card");
    if (!card) return;
    const i = Number(card.dataset.i);
    if (play.mode === "one" && play.idx === i && !audio.paused) { stop(); return; }
    playLine(i, "one");
  });

  playBtn.addEventListener("click", () => {
    if (play.mode === "all") { stop(); return; }
    const active = linesEl.querySelector(".card.active");
    playLine(active ? Number(active.dataset.i) : 0, "all");
  });

  speedBtn.addEventListener("click", () => {
    state.speed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length];
    audio.playbackRate = state.speed;
    applyControls(); save();
  });

  repeatBtn.addEventListener("click", () => {
    state.repeat = REPEATS[(REPEATS.indexOf(state.repeat) + 1) % REPEATS.length];
    if (play.mode) play.left = state.repeat === 0 ? Infinity : state.repeat;
    applyControls(); save();
  });

  tabsEl.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-prayer]");
    if (!b || b.dataset.prayer === state.prayer) return;
    selectSection(b.dataset.prayer);
  });

  let loadToken = 0;
  async function selectSection(id) {
    stop();
    const entry = sections.find((x) => x.id === id) || sections[0];
    state.prayer = entry.id;
    state.lastIn[entry.group.id] = entry.id;
    save();
    renderTabs();
    const token = ++loadToken;
    linesEl.innerHTML = '<p class="loading">불러오는 중…</p>';
    try {
      const next = await loadPack(entry);
      if (token !== loadToken) return;
      if (pack) [...pack.lineUrls, ...Object.values(pack.wordUrls)].forEach((u) => URL.revokeObjectURL(u));
      pack = next;
      render();
      window.scrollTo({ top: 0 });
      warmOthers();
    } catch (err) {
      if (token !== loadToken) return;
      linesEl.innerHTML = '<p class="loading">불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.</p>';
    }
  }

  // 미리 받아 두기 (오프라인용, 서비스워커가 저장): 기도문·암송 전체 + 지금 본 장의 다음 장.
  // 성경 전체를 한꺼번에 받지 않아 휴대폰 데이터를 아낀다. 한 번 연 장은 계속 저장돼 있다.
  const warmedFiles = new Set();
  async function warmOthers() {
    const cur = current();
    const group = sections.filter((x) => x.group.id === cur.group.id);
    const next = group[group.indexOf(cur) + 1];
    const list = sections.filter((x) => x.group.id === "prayers");
    if (next) list.push(next);
    for (const x of list) {
      if (warmedFiles.has(x.file)) continue;
      warmedFiles.add(x.file);
      try { await fetch("enc/" + x.file); } catch { warmedFiles.delete(x.file); }
    }
  }

  // 위 줄: 책(기도문·암송 / 에베소서 …), 아래 줄: 그 책의 장(또는 기도문)
  const current = () => sections.find((x) => x.id === state.prayer) || sections[0];
  function renderTabs() {
    const cur = current();
    const groups = [];
    for (const x of sections) if (!groups.some((g) => g.id === x.group.id)) groups.push(x.group);
    groupsEl.innerHTML = groups.map((g) =>
      `<button data-group="${esc(g.id)}" aria-pressed="${g.id === cur.group.id}">${esc(g.ko)}</button>`).join("");
    groupsEl.hidden = groups.length < 2;
    tabsEl.innerHTML = sections.filter((x) => x.group.id === cur.group.id).map((x) =>
      `<button role="tab" data-prayer="${esc(x.id)}" aria-selected="false">${esc(x.short || x.title.ko)}</button>`).join("");
    markTabs();
  }
  function markTabs() {
    tabsEl.querySelectorAll("button").forEach((b) => {
      const on = b.dataset.prayer === state.prayer;
      b.setAttribute("aria-selected", String(on));
      if (on) b.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  }
  groupsEl.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-group]");
    if (!b || b.dataset.group === current().group.id) return;
    const g = b.dataset.group;
    const last = state.lastIn[g];
    const first = sections.find((x) => x.group.id === g);
    selectSection(sections.some((x) => x.id === last && x.group.id === g) ? last : first.id);
  });

  document.querySelector(".toggles").addEventListener("click", (e) => {
    const sz = e.target.closest("button[data-size]");
    if (sz) {
      const i = SIZES.indexOf(state.size) + Number(sz.dataset.size);
      if (i < 0 || i >= SIZES.length) return;
      state.size = SIZES[i];
      applySize(); save();
      toast(`글자 크기 ${Math.round(state.size * 100)}%`);
      return;
    }
    const b = e.target.closest("button[data-show]");
    if (!b) return;
    const k = b.dataset.show;
    const onCount = Object.values(state.show).filter(Boolean).length;
    if (state.show[k] && onCount === 1) { toast("한 줄은 켜 두어야 해요"); return; }
    state.show[k] = !state.show[k];
    applyShow(); save();
  });

  // ---- 시작 ---------------------------------------------------------------
  const lockEl = $("#lock");
  const pwEl = $("#pw");
  const lockMsg = $("#lockMsg");

  async function enter() {
    lockEl.hidden = true;
    document.body.classList.remove("locked");
    await selectSection(current().id);
  }

  function lockError(err) {
    if (err && err.name === "OperationError") return "비밀번호가 달라요";
    if (err && err.name === "Timeout") return `시간이 너무 걸려요 (${err.step}). 다시 눌러 주세요`;
    if (!window.crypto || !crypto.subtle) return "이 브라우저에서는 열 수 없어요. Safari 로 열어 주세요";
    return `인터넷 연결을 확인해 주세요 (${(err && (err.name + " " + err.message)) || "?"})`.slice(0, 120);
  }

  // 초기화: 저장된 예전 화면·키·캐시를 모두 지우고 새로 받는다
  $("#reset").addEventListener("click", async () => {
    lockMsg.textContent = "초기화 중…";
    try {
      localStorage.removeItem(KEY_STORE);
      if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
      if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
    } catch { /* 계속 */ }
    location.replace(location.pathname + "?v=" + Date.now());
  });

  function showLock(msg = "") {
    lockEl.hidden = false;
    document.body.classList.add("locked");
    lockMsg.textContent = msg;
    pwEl.value = "";
    setTimeout(() => pwEl.focus(), 50);
  }

  $("#lockForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pw = pwEl.value.trim();
    if (!pw) return;
    let raw;
    try {
      raw = await keyFromPassword(pw);
      await useKey(raw);
      setStep("4/4 목록 열기");
      await loadIndex();
    } catch (err) {
      endStep();
      showLock(lockError(err));
      pwEl.value = pw;
      return;
    }
    localStorage.setItem(KEY_STORE, toB64(raw)); // 이 기기는 다음부터 묻지 않음
    await enter();
  });

  (async () => {
    const savedKey = localStorage.getItem(KEY_STORE);
    if (!savedKey) { showLock(); return; }
    try {
      await useKey(fromB64(savedKey));
      await loadIndex();
    } catch (err) {
      if (err && err.name === "OperationError") { localStorage.removeItem(KEY_STORE); showLock("비밀번호를 다시 입력해 주세요"); }
      else showLock(lockError(err));
      return;
    }
    await enter();
  })();

  window.__dbg = { pack: () => pack, audio, wordAudio }; // 점검 스크립트용

  applyShow();
  applySize();
  applyControls();

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    // 화면 파일은 서비스워커가 네트워크 우선으로 주므로 따로 새로고침하지 않는다
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
  }
})();
