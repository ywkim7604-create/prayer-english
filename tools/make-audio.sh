#!/bin/zsh
# prayers.js 의 영어 구절을 맥 음성으로 읽어 audio/<id>-<NN>.m4a 로 만든다.
# 사용법: tools/make-audio.sh ["Ava (Premium)"]
set -euo pipefail
cd "${0:A:h}/.."
VOICE="${1:-Ava (Premium)}"
mkdir -p audio
tmp=$(mktemp -d)
node -e '
  global.window = {};
  require("./prayers.js");
  for (const p of window.PRAYERS)
    p.lines.forEach((l, i) => console.log(`${p.id}-${String(i + 1).padStart(2, "0")}\t${l.en}`));
' | while IFS=$'\t' read -r name text; do
  say -v "$VOICE" -o "$tmp/$name.aiff" "$text"
  afconvert -f m4af -d aac "$tmp/$name.aiff" "audio/$name.m4a"
  echo "made audio/$name.m4a"
done
rm -rf "$tmp"
