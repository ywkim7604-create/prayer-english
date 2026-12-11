// 모든 본문을 한 목록으로 모은다 (make-audio.sh 와 encrypt.mjs 가 함께 씀).
//   기도문·암송: content/sections.js (window.PRAYERS)
//   성경 장:     content/bible/<책>-<장>.src.json (원문: 절·한글·영어·소제목)
//              + content/bible/<책>-<장>.json   (발음·단어 뜻)
const fs = require("fs");
const path = require("path");
const C = path.join(__dirname, "..", "content");

const BOOKS = { eph: { ko: "에베소서", en: "Ephesians" }, jhn: { ko: "요한복음", en: "John" } };
const BOOK_ORDER = ["eph", "jhn"];

// 공개 일정: content/bible/schedule.json  { "jhn": { "start": "2026-12-11", "everyDays": 7 } }
//   → N장은 start + (N-1)×everyDays 일에 공개. 일정이 없는 책은 준비되면 바로 공개.
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function releaseDate(book, ch) {
  const f = path.join(C, "bible", "schedule.json");
  const sch = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8"))[book] : null;
  if (!sch) return null;
  const [y, m, d] = sch.start.split("-").map(Number);
  return ymd(new Date(y, m - 1, d + (ch - 1) * sch.everyDays));
}

// opts.report: 공개 안 된(준비만 된) 장 목록을 함께 돌려준다
module.exports = function loadSections(opts = {}) {
  const today = ymd(new Date());
  const waiting = [];
  global.window = global.window || {};
  delete require.cache[require.resolve(path.join(C, "sections.js"))];
  require(path.join(C, "sections.js"));
  const out = window.PRAYERS.map((p) => ({ ...p, group: { id: "prayers", ko: "기도문·암송" }, short: p.title.ko }));

  const dir = path.join(C, "bible");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".src.json")) : [];
  files.sort((a, b) => {
    const [ba, ca] = a.split(/[-.]/), [bb, cb] = b.split(/[-.]/);
    return BOOK_ORDER.indexOf(ba) - BOOK_ORDER.indexOf(bb) || Number(ca) - Number(cb);
  });
  for (const f of files) {
    const [book, chs] = f.split(/[-.]/);
    const ch = Number(chs);
    const src = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    const notesFile = path.join(dir, f.replace(".src.json", ".json"));
    if (!fs.existsSync(notesFile)) { console.error(`(건너뜀) ${f}: 발음·단어 파일 없음`); continue; }
    const rel = releaseDate(book, ch);
    if (rel && rel > today) { waiting.push({ id: `${book}-${chs}`, date: rel }); continue; }
    const notes = JSON.parse(fs.readFileSync(notesFile, "utf8"));
    const b = BOOKS[book];
    out.push({
      id: `${book}-${chs}`,
      title: { ko: `${b.ko} ${ch}장`, en: `${b.en} ${ch}` },
      group: { id: book, ko: b.ko },
      short: `${ch}장`,
      source: "한글: 개역개정 · English: ESV®",
      lines: src.map((v) => {
        const n = notes[v.no];
        if (!n) throw new Error(`${f} ${v.no}절: 발음·단어 없음`);
        return { no: v.no, ko: v.ko, en: v.en, pron: n.pron, words: n.words || {}, ...(v.head ? { head: v.head } : {}) };
      }),
    });
  }
  return opts.report ? { sections: out, waiting } : out;
};
