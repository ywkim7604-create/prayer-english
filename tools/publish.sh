#!/bin/zsh
# 매일 한 번 실행(launchd): 공개일이 된 장이 있으면 음성을 만들고 잠가서 GitHub 에 올린다.
# 공개 일정은 content/bible/schedule.json, 기록은 content/publish.log
set -uo pipefail
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
cd "${0:A:h}/.."
notify() { osascript -e "display notification \"$1\" with title \"기도문 영어\"" >/dev/null 2>&1 || true; }

{
  echo "== $(date '+%Y-%m-%d %H:%M')"
  if ! tools/make-audio.sh; then notify "자동 공개 실패: 음성 만들기 (content/publish.log 확인)"; exit 1; fi
  if [[ -n "$(git status --porcelain enc)" ]]; then
    git add enc sw.js index.html
    git -c user.name="ywkim7604-create" -c user.email="ywkim7604-create@users.noreply.github.com" \
      commit -q -m "새 장 공개 (자동, $(date +%Y-%m-%d))

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
    ok=0
    for i in 1 2 3 4; do git push -q origin main && { ok=1; break; }; sleep $((i * 30)); done
    if (( ok )); then echo "올림"; notify "새 장을 올렸어요"; else notify "자동 공개 실패: GitHub 올리기"; fi
  else
    git checkout -q -- sw.js index.html   # 새 장이 없으면 버전 표시만 바뀐 것이니 되돌림
    echo "새 장 없음"
  fi
  # 준비해 둔 장이 1개 이하면 알림 (Claude 에게 다음 장 준비를 부탁할 때)
  left=$(node -e 'console.log(require("./tools/sections.cjs")({report:true}).waiting.length)')
  echo "준비된 미공개 장: $left"
  (( left <= 1 )) && notify "준비해 둔 요한복음 장이 ${left}개 남았어요. Claude 에게 다음 장 준비를 부탁하세요."
} >> content/publish.log 2>&1
