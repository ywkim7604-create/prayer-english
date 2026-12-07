const CACHE = "prayer-app-202612071322";
const ASSETS = [
  "./", "index.html", "style.css", "app.js", "manifest.webmanifest",
  "icon-180.png", "icon-192.png", "icon-512.png",
  "enc/key.json",
  "enc/index.bin",
  "enc/p-538d7903100f74190c7f6403.bin",
  "enc/p-573f3521e978ed815c43e053.bin",
  "enc/p-d0dda21a250bdc8b9f2faded.bin",
  "enc/p-d2d5f857d87bb81a61640c2e.bin",
  "enc/p-effd9d4540b5e8272d7688b3.bin",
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
  // 본문 묶음: 이름이 내용으로 정해져 바뀌지 않으므로 캐시 우선 (없으면 받아서 저장)
  if (/\/enc\/p-[0-9a-f]+\.bin$/.test(url.pathname)) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit ||
      fetch(e.request).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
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
