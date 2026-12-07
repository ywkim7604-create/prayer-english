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
  const url = new URL(e.request.url);
  // 음성 파일: 캐시 우선 (바뀌지 않음, 오프라인용)
  if (url.pathname.endsWith(".m4a")) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
    return;
  }
  // 화면 파일(html/js/css 등): 인터넷 되면 항상 최신, 안 되면 저장본
  e.respondWith(
    fetch(e.request, { cache: "no-cache" })
      .then((res) => {
        if (res.ok && url.origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
EOF
} > sw.js
echo "sw.js: $(grep -c '\.m4a' sw.js)개 음성 파일 캐시"
