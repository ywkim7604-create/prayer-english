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

  // ---- 상태 ---------------------------------------------------------------
  const saved = JSON.parse(localStorage.getItem("prayer-app") || "{}");
  const state = {
    prayer: window.PRAYERS.some((p) => p.id === saved.prayer) ? saved.prayer : "lp",
    show: Object.assign({ ko: true, en: true, pron: true }, saved.show),
    speed: SPEEDS.includes(saved.speed) ? saved.speed : 0.8,
    repeat: REPEATS.includes(saved.repeat) ? saved.repeat : 1,
    size: SIZES.includes(saved.size) ? saved.size : 1,
  };
  const save = () => localStorage.setItem("prayer-app", JSON.stringify(state));
  const prayer = () => window.PRAYERS.find((p) => p.id === state.prayer);

  // 모든 기도문의 단어 뜻을 한 사전으로 모은다 (같은 단어는 어느 구절에서 눌러도 뜻이 나오게)
  const dict = {};
  for (const p of window.PRAYERS) for (const l of p.lines) Object.assign(dict, l.words);

  // ---- 화면 그리기 --------------------------------------------------------
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function wrapWords(en) {
    return en.split(/(\s+)/).map((tok) => {
      const core = tok.replace(/[^A-Za-z']/g, "");
      return core ? `<span class="w" data-word="${esc(core)}">${esc(tok)}</span>` : esc(tok);
    }).join("");
  }

  function render() {
    const p = prayer();
    linesEl.innerHTML = p.lines.map((l, i) => `
      <article class="card" data-i="${i}">
        <span class="no">${l.no ?? i + 1}</span>
        <div class="ko">${esc(l.ko)}</div>
        <div class="en" lang="en">${wrapWords(l.en)}</div>
        <div class="pron">${esc(l.pron)}</div>
      </article>`).join("") + (p.source ? `<p class="source">${esc(p.source)}</p>` : "");
    document.querySelectorAll(".tabs button").forEach((b) => {
      const on = b.dataset.prayer === state.prayer;
      b.setAttribute("aria-selected", String(on));
      if (on) b.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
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

  const srcFor = (i) => `audio/${state.prayer}-${String(i + 1).padStart(2, "0")}.m4a`;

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
    wordAudio.onerror = () => speakWord(word);
    wordAudio.src = `audio/words/${key}.m4a`;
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
      const meaning = dict[word.toLowerCase()];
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

  document.querySelector(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-prayer]");
    if (!b || b.dataset.prayer === state.prayer) return;
    stop();
    state.prayer = b.dataset.prayer;
    render(); save();
    window.scrollTo({ top: 0 });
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
  render();
  applyShow();
  applySize();
  applyControls();

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    // 새 버전이 설치되면 한 번 자동 새로고침
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
  }
})();
