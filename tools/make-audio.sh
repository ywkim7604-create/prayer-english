#!/bin/zsh
# content/sections.js 의 영어 구절과 단어를 맥 음성으로 읽어 음성 파일을 만든다.
#   구절: content/audio/<id>-<NN>.m4a      단어: content/audio/words/<word>.m4a
# 이미 있는 파일은 건너뛴다(문장을 고쳤으면 그 파일을 지우고 다시 실행).
# 끝나면 비밀번호로 잠가 enc/ 를 만들고(tools/encrypt.mjs) sw.js 를 다시 만든다.
# 사용법: tools/make-audio.sh ["Ava (Premium)"]
set -euo pipefail
cd "${0:A:h}/../content"
VOICE="${1:-Ava (Premium)}"
mkdir -p audio/words
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

speak() { # speak <text> <out.m4a>
  say -v "$VOICE" -o "$tmp/x.aiff" "$1"
  afconvert -f m4af -d aac "$tmp/x.aiff" "$2"
}

# 구절
node -e '
  const sections = require("../tools/sections.cjs")();
  for (const p of sections)
    p.lines.forEach((l, i) => console.log(`${p.id}-${String(i + 1).padStart(2, "0")}\t${l.en.replace(/\bLORD\b/g, "Lord")}`));
' | while IFS=$'\t' read -r name text; do
  [[ -f "audio/$name.m4a" ]] || speak "$text" "audio/$name.m4a"
done
echo "구절 음성: $(ls audio/*.m4a | wc -l | tr -d ' ')개"

# 단어 (app.js 의 wordKey 와 같은 규칙: 영문자만 남기고 소문자)
node -e '
  const sections = require("../tools/sections.cjs")();
  const set = new Set();
  for (const p of sections) for (const l of p.lines)
    for (const tok of l.en.split(/[\s—–]+/)) {
      const k = tok.replace(/[^A-Za-z]/g, "").toLowerCase();
      if (k) set.add(k);
    }
  console.log([...set].sort().join("\n"));
' | while read -r w; do
  [[ -f "audio/words/$w.m4a" ]] || speak "$w" "audio/words/$w.m4a"
done
echo "단어 음성: $(ls audio/words/*.m4a | wc -l | tr -d ' ')개"

cd ..
node tools/encrypt.mjs
tools/build-sw.sh
