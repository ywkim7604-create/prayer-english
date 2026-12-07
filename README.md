# 기도문 영어

사도신경·주기도문을 한글 · 영어(현대본) · 한글 발음 표기로 보며, 누르면 영어로 읽어 주는 개인 학습용 웹앱.

- 본문: `prayers.js`
- 음성 다시 만들기: `tools/make-audio.sh "Ava (Premium)"` (macOS) → 이후 `sw.js`의 `CACHE` 버전 올리기
- 점검: `python3 -m http.server 8770 --bind 127.0.0.1` 후 `node tools/check.mjs`
