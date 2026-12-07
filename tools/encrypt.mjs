// content/ 의 본문과 음성을 비밀번호로 잠가 enc/ 에 쓴다 (enc/ 만 공개 저장소에 올라감).
//   enc/key.json      공개: salt·반복 횟수 (비밀번호 없이는 쓸모 없음)
//   enc/index.bin     잠금: 본문 목록 (제목, 묶음 파일 이름)
//   enc/p-<해시>.bin  잠금: 본문 하나 = 글 + 구절 음성 + 단어 음성
// 같은 내용이면 같은 파일이 나오도록(쓸데없는 git 변경·캐시 갱신 방지) IV 와 파일 이름을
// 내용의 HMAC 으로 정한다.
// 사용법: node tools/encrypt.mjs   (비밀번호는 content/.password)
import { webcrypto } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, readdirSync, unlinkSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const subtle = webcrypto.subtle;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const C = (p) => join(root, "content", p);
const E = (p) => join(root, "enc", p);
mkdirSync(E(""), { recursive: true });

const password = readFileSync(C(".password"), "utf8").trim();
const ITER = 300000;
let keyInfo = existsSync(E("key.json")) ? JSON.parse(readFileSync(E("key.json"), "utf8")) : null;
if (!keyInfo || keyInfo.iter !== ITER) {
  keyInfo = { v: 1, iter: ITER, salt: Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString("base64") };
}

// 비밀번호 → 64바이트: 앞 32 = AES 키(앱도 같은 방식으로 만듦), 뒤 32 = HMAC 키(빌드에서만 씀)
const base = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const bits = new Uint8Array(await subtle.deriveBits(
  { name: "PBKDF2", hash: "SHA-256", salt: Buffer.from(keyInfo.salt, "base64"), iterations: ITER }, base, 512));
const aes = await subtle.importKey("raw", bits.slice(0, 32), "AES-GCM", false, ["encrypt"]);
const hmac = await subtle.importKey("raw", bits.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
// 앱은 PBKDF2 결과 앞 32바이트만 쓰므로 256비트만 뽑아도 같은 키가 된다 (PBKDF2 는 앞부분이 같음)

async function seal(plain) {
  const mac = new Uint8Array(await subtle.sign("HMAC", hmac, plain));
  const iv = mac.slice(0, 12);
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, aes, plain));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return { out, name: Buffer.from(mac.slice(12, 24)).toString("hex") };
}

// 묶음: [4바이트 헤더 길이][헤더 JSON][음성 바이트들...]
function pack(header, blobs) {
  let off = 0;
  const pos = blobs.map((b) => { const p = [off, b.length]; off += b.length; return p; });
  const h = new TextEncoder().encode(JSON.stringify(header(pos)));
  const out = new Uint8Array(4 + h.length + off);
  new DataView(out.buffer).setUint32(0, h.length);
  out.set(h, 4);
  let o = 4 + h.length;
  for (const b of blobs) { out.set(b, o); o += b.length; }
  return out;
}

const wordKey = (tok) => tok.replace(/[^A-Za-z]/g, "").toLowerCase();

globalThis.window = {};
createRequire(import.meta.url)(C("sections.js"));
const SECTIONS = globalThis.window.PRAYERS;

const index = { v: 1, sections: [] };
const keep = new Set(["key.json", "index.bin"]);
let total = 0;
for (const s of SECTIONS) {
  const blobs = [];
  const lineIdx = s.lines.map((_, i) => {
    blobs.push(readFileSync(C(`audio/${s.id}-${String(i + 1).padStart(2, "0")}.m4a`)));
    return blobs.length - 1;
  });
  const words = {};
  for (const l of s.lines) for (const tok of l.en.split(/\s+/)) {
    const k = wordKey(tok);
    if (!k || k in words) continue;
    const f = C(`audio/words/${k}.m4a`);
    if (existsSync(f)) { blobs.push(readFileSync(f)); words[k] = blobs.length - 1; }
  }
  const plain = pack((pos) => ({
    section: s,
    lines: lineIdx.map((b) => pos[b]),
    words: Object.fromEntries(Object.entries(words).map(([k, b]) => [k, pos[b]])),
  }), blobs);
  const { out, name } = await seal(plain);
  const file = `p-${name}.bin`;
  writeFileSync(E(file), out);
  keep.add(file);
  total += out.length;
  index.sections.push({ id: s.id, title: s.title, group: s.group || null, file });
}
const idx = await seal(new TextEncoder().encode(JSON.stringify(index)));
writeFileSync(E("index.bin"), idx.out);
writeFileSync(E("key.json"), JSON.stringify(keyInfo) + "\n");
for (const f of readdirSync(E(""))) if (!keep.has(f)) unlinkSync(E(f));
console.log(`잠금 완료: 본문 ${index.sections.length}개, ${(total / 1024 / 1024).toFixed(1)}MB`);
