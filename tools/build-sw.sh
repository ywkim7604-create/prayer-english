#!/bin/zsh
# sw.js 를 다시 만든다: 앱 파일과 잠근 본문 묶음(enc/)을 오프라인 캐시에 넣고,
# 캐시 이름에 날짜·시각을 붙여 폰이 새 버전을 받게 한다.
set -euo pipefail
cd "${0:A:h}/.."
VER=$(date +%Y%m%d%H%M)
# 잠금 화면에 버전 표시 (폰이 새 코드를 받았는지 확인용)
sed -i '' -E "s|<p class=\"lock-ver\">버전 [^<]*</p>|<p class=\"lock-ver\">버전 $VER</p>|" index.html
{
  printf 'const CACHE = "prayer-app-%s";\n' "$VER"
  printf 'const ASSETS = [\n  "./", "index.html", "style.css", "app.js", "manifest.webmanifest",\n  "icon-180.png", "icon-192.png", "icon-512.png",\n'
  printf '  "enc/key.json", "enc/index.bin",\n'
  # 본문 묶음(enc/p-*.bin)은 설치 때 받지 않고, 열 때·앱이 쉴 때 받아서 저장한다
  cat <<'EOF'
];
const PACKS = "prayer-packs"; // 본문 묶음: 이름이 내용 해시라 버전이 바뀌어도 그대로 둔다
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE && k !== PACKS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  // 본문 묶음: 이름이 내용으로 정해져 바뀌지 않으므로 캐시 우선 (없으면 받아서 저장)
  if (/\/enc\/p-[0-9a-f]+\.bin$/.test(url.pathname)) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit ||
      fetch(e.request).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(PACKS).then((c) => c.put(e.request, copy)); }
        return res;
      })));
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
echo "sw.js 갱신"
