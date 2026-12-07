# 기도문 영어

기도문과 성경 구절을 한글 · 영어 · 한글 발음 표기로 보며, 누르면 영어로 읽어 주는 개인 학습용 웹앱.
본문과 음성은 비밀번호로 잠가서(AES-GCM, 키는 PBKDF2) `enc/` 에만 올라간다.

- 원본(공개 안 함, git 제외): `content/sections.js`, `content/audio/`, `content/.password`
  → 이 Mac 에만 있으니 따로 백업해 둘 것
- 본문을 고치거나 추가한 뒤: `tools/make-audio.sh` 한 번
  (새 음성만 만들고 → `tools/encrypt.mjs` 로 잠그고 → `sw.js` 다시 만듦)
  문장을 고친 구절은 해당 `content/audio/<id>-NN.m4a` 를 지우고 실행
- 점검: `python3 -m http.server 8770 --bind 127.0.0.1` 후
  `PW=$(cat content/.password) node tools/check.mjs http://127.0.0.1:8770/ /tmp/out`
