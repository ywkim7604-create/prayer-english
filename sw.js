const CACHE = "prayer-app-v1";
const ASSETS = [
  "./", "index.html", "style.css", "app.js", "prayers.js", "manifest.webmanifest",
  "icon-180.png", "icon-192.png", "icon-512.png",
  "audio/ac-01.m4a",
  "audio/ac-02.m4a",
  "audio/ac-03.m4a",
  "audio/ac-04.m4a",
  "audio/ac-05.m4a",
  "audio/ac-06.m4a",
  "audio/ac-07.m4a",
  "audio/ac-08.m4a",
  "audio/ac-09.m4a",
  "audio/ac-10.m4a",
  "audio/ac-11.m4a",
  "audio/ac-12.m4a",
  "audio/ac-13.m4a",
  "audio/lp-01.m4a",
  "audio/lp-02.m4a",
  "audio/lp-03.m4a",
  "audio/lp-04.m4a",
  "audio/lp-05.m4a",
  "audio/lp-06.m4a",
  "audio/lp-07.m4a",
  "audio/lp-08.m4a",
  "audio/lp-09.m4a",
  "audio/lp-10.m4a",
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
