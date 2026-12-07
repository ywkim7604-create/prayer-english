// Headless Chrome 를 DevTools 프로토콜로 직접 움직여 앱을 점검한다 (추가 패키지 없음).
// 사용법: node tools/check.mjs http://127.0.0.1:8770/ out-dir
import { spawn } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url = process.argv[2] || "http://127.0.0.1:8770/";
const out = process.argv[3] || "/tmp";
const CH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9333;
const chrome = spawn(CH, [
  "--headless=new", `--remote-debugging-port=${port}`, "--no-first-run",
  "--autoplay-policy=no-user-gesture-required", "--mute-audio",
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "chk-"))}`, "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map(); const logs = [];
ws.addEventListener("message", (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method === "Runtime.exceptionThrown") logs.push("EXC " + JSON.stringify(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") logs.push("ERR " + d.params.args.map((a) => a.value).join(" "));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(out, name), Buffer.from(r.result.data, "base64"));
};

await send("Runtime.enable"); await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await send("Page.navigate", { url });
await sleep(1500);
await ev("localStorage.clear()"); await send("Page.reload"); await sleep(1500);

const results = {};
// 잠금 화면: 틀린 비밀번호 → 오류, 맞는 비밀번호 → 열림
const PW = process.env.PW || "";
results.lockShown = await ev("!document.querySelector('#lock').hidden");
await shot("0-lock.png");
const tryPw = async (pw) => {
  await ev(`document.querySelector('#pw').value = ${JSON.stringify(pw)}; document.querySelector('#lockForm').requestSubmit()`);
  for (let i = 0; i < 40; i++) { await sleep(250); if (await ev("document.querySelector('#lock').hidden || !document.querySelector('#lockMsg').textContent.includes('여는 중')")) break; }
};
await tryPw("0000");
results.wrongPw = await ev("document.querySelector('#lockMsg').textContent");
await tryPw(PW);
await sleep(800);
// hidden 속성만이 아니라 실제로 화면에서 사라졌는지 확인
results.unlocked = await ev("getComputedStyle(document.querySelector('#lock')).display === 'none'");
results.cards = await ev("document.querySelectorAll('.card').length");
results.title = await ev("document.title");
await shot("1-lords-prayer.png");

// 글자 크기: 두 번 키우고 → 한글 크기 확인, 저장 확인, 원래대로
const koSize = () => ev("getComputedStyle(document.querySelector('.card .ko')).fontSize");
results.koBase = await koSize();
await ev("document.querySelector('[data-size=\"1\"]').click()");
await ev("document.querySelector('[data-size=\"1\"]').click()");
await sleep(300);
results.koBigger = await koSize();
results.sizeSaved = await ev("JSON.parse(localStorage.getItem('prayer-app')).size");
await shot("1b-bigger-text.png");
await ev("document.querySelector('[data-size=\"-1\"]').click()");
await ev("document.querySelector('[data-size=\"-1\"]').click()");

// 구절 누르기 → 그 구절 재생
await ev("document.querySelector('.card[data-i=\"1\"]').click()");
await sleep(600);
results.tapActive = await ev("document.querySelector('.card.active')?.dataset.i");
results.audioSrc = await ev("[...document.querySelectorAll('audio')].length + ' ' + (window.__a = null)");

// 줄 끄기
await ev("document.querySelector('[data-show=\"pron\"]').click()");
results.pronHidden = await ev("getComputedStyle(document.querySelector('.card .pron')).display");

// 속도·반복
await ev("document.querySelector('#speed').click()");
results.speed = await ev("document.querySelector('#speed').textContent");
await ev("document.querySelector('#repeat').click()");
results.repeat = await ev("document.querySelector('#repeat').textContent");

// 탭 전환
await ev("document.querySelector('[data-prayer=\"ac\"]').click()");
await sleep(300);
results.creedCards = await ev("document.querySelectorAll('.card').length");
results.firstCreed = await ev("document.querySelector('.card .en').textContent");

// 성경 탭
for (const id of ["ps23", "th5", "ps1"]) {
  await ev(`document.querySelector('[data-prayer="${id}"]').click()`);
  await sleep(300);
  results[id] = await ev("document.querySelectorAll('.card').length + ' / ' + document.querySelector('.card .no').textContent + ' / ' + (document.querySelector('.source')?.textContent || '')");
  await shot(`3-${id}.png`);
}

// 에베소서: 책 줄 → 1장, 소제목, 절 번호, 구절 재생
await ev("document.querySelector('[data-group=\"eph\"]').click()");
await sleep(1500);
results.eph = await ev("[document.querySelectorAll('.card').length, document.querySelectorAll('.sec-head').length, document.querySelector('.tabs [aria-selected=\"true\"]')?.textContent, document.querySelector('.card[data-i=\"22\"] .no')?.textContent].join(' / ')");
await shot("4-eph1.png");
results.ephTabs = await ev("[...document.querySelectorAll('.tabs button')].map(b => b.textContent).join(',')");
await ev("document.querySelector('[data-prayer=\"eph-06\"]').click()");
await sleep(1500);
results.eph6 = await ev("document.querySelectorAll('.card').length + ' / ' + [...document.querySelectorAll('.sec-head')].map(h => h.textContent).join(' | ')");
await shot("5-eph6.png");
await ev("document.querySelector('[data-prayer=\"eph-01\"]').click()");
await sleep(1500);
await ev("document.querySelector('.card[data-i=\"2\"]').click()");
await sleep(1500);
results.ephPlays = await ev("window.__dbg.audio.currentTime > 0.3");
await ev("document.querySelector('[data-group=\"prayers\"]').click()");
await sleep(1000);
results.backToPrayers = await ev("document.querySelector('.tabs [aria-selected=\"true\"]')?.textContent");

// 전체 재생: 1.0배·1회로 맞추고 몇 구절 넘어가는지
await ev("localStorage.setItem('prayer-app', JSON.stringify({prayer:'lp',show:{ko:true,en:true,pron:true},speed:1,repeat:1}))");
await send("Page.reload"); await sleep(2500);
await ev("document.querySelector('#play').click()");
await sleep(12000);
results.afterPlayAllActive = await ev("document.querySelector('.card.active')?.dataset.i");
results.playOn = await ev("document.querySelector('#play').classList.contains('on')");
await shot("2-playing.png");

// 단어 뜻 사전 확인
results.toastProbe = await ev("(() => { const w = document.querySelector('.w[data-word=\"hallowed\"]'); return !!w; })()");

// 구절 음성이 실제로 재생되는지 (잠금 푼 음성)
results.audioPlays = await ev("new Promise(r => setTimeout(() => r(window.__dbg.audio.currentTime > 0.3 || window.__dbg.audio.ended), 300))");
// 단어 음성 묶음
results.wordUrls = await ev("Object.keys(window.__dbg.pack().wordUrls).length");
// 저장된 키로 다시 열기 (비밀번호 다시 안 물음)
await send("Page.reload"); await sleep(2500);
results.reopenNoLock = await ev("getComputedStyle(document.querySelector('#lock')).display === 'none' && document.querySelectorAll('.card').length");
results.sw = await ev("navigator.serviceWorker.getRegistration().then(r => !!r)");

console.log(JSON.stringify(results, null, 2));
console.log(logs.length ? logs.join("\n") : "no console errors");
ws.close(); chrome.kill();
process.exit(0);
