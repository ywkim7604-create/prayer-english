#!/bin/zsh
# sw.js 를 다시 만든다: 앱 파일과 음성 파일 전체를 오프라인 캐시에 넣고,
# 캐시 이름에 날짜·시각을 붙여 폰이 새 버전을 받게 한다.
set -euo pipefail
cd "${0:A:h}/.."
{
  printf 'const CACHE = "prayer-app-%s";\n' "$(date +%Y%m%d%H%M)"
  printf 'const ASSETS = [\n  "./", "index.html", "style.css", "app.js", "prayers.js", "manifest.webmanifest",\n  "icon-180.png", "icon-192.png", "icon-512.png",\n'
  for f in audio/*.m4a audio/words/*.m4a; do printf '  "%s",\n' "$f"; done
  cat <<'EOF'
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
EOF
} > sw.js
echo "sw.js: $(grep -c '\.m4a' sw.js)개 음성 파일 캐시"
