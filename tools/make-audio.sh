#!/bin/zsh
# prayers.js 의 영어 구절과 단어를 맥 음성으로 읽어 음성 파일을 만든다.
#   구절: audio/<id>-<NN>.m4a      단어: audio/words/<word>.m4a
# 끝나면 sw.js(오프라인 캐시 목록과 버전)를 다시 만든다.
# 사용법: tools/make-audio.sh ["Ava (Premium)"]
set -euo pipefail
cd "${0:A:h}/.."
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
  global.window = {};
  require("./prayers.js");
  for (const p of window.PRAYERS)
    p.lines.forEach((l, i) => console.log(`${p.id}-${String(i + 1).padStart(2, "0")}\t${l.en.replace(/\bLORD\b/g, "Lord")}`));
' | while IFS=$'\t' read -r name text; do
  speak "$text" "audio/$name.m4a"
done
echo "구절 음성: $(ls audio/*.m4a | wc -l | tr -d ' ')개"

# 단어 (app.js 의 wordKey 와 같은 규칙: 영문자만 남기고 소문자)
rm -f audio/words/*.m4a(N)
node -e '
  global.window = {};
  require("./prayers.js");
  const set = new Set();
  for (const p of window.PRAYERS) for (const l of p.lines)
    for (const tok of l.en.split(/\s+/)) {
      const k = tok.replace(/[^A-Za-z]/g, "").toLowerCase();
      if (k) set.add(k);
    }
  console.log([...set].sort().join("\n"));
' | while read -r w; do
  speak "$w" "audio/words/$w.m4a"
done
echo "단어 음성: $(ls audio/words/*.m4a | wc -l | tr -d ' ')개"

tools/build-sw.sh
