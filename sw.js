const CACHE = "prayer-app-202612071050";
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
  "audio/words/again.m4a",
  "audio/words/against.m4a",
  "audio/words/almighty.m4a",
  "audio/words/amen.m4a",
  "audio/words/and.m4a",
  "audio/words/are.m4a",
  "audio/words/as.m4a",
  "audio/words/ascended.m4a",
  "audio/words/at.m4a",
  "audio/words/be.m4a",
  "audio/words/believe.m4a",
  "audio/words/body.m4a",
  "audio/words/born.m4a",
  "audio/words/bread.m4a",
  "audio/words/buried.m4a",
  "audio/words/by.m4a",
  "audio/words/catholic.m4a",
  "audio/words/christ.m4a",
  "audio/words/church.m4a",
  "audio/words/come.m4a",
  "audio/words/communion.m4a",
  "audio/words/conceived.m4a",
  "audio/words/creator.m4a",
  "audio/words/crucified.m4a",
  "audio/words/daily.m4a",
  "audio/words/day.m4a",
  "audio/words/dead.m4a",
  "audio/words/deliver.m4a",
  "audio/words/died.m4a",
  "audio/words/done.m4a",
  "audio/words/earth.m4a",
  "audio/words/ever.m4a",
  "audio/words/everlasting.m4a",
  "audio/words/evil.m4a",
  "audio/words/father.m4a",
  "audio/words/for.m4a",
  "audio/words/forgive.m4a",
  "audio/words/forgiveness.m4a",
  "audio/words/from.m4a",
  "audio/words/give.m4a",
  "audio/words/glory.m4a",
  "audio/words/god.m4a",
  "audio/words/hallowed.m4a",
  "audio/words/hand.m4a",
  "audio/words/he.m4a",
  "audio/words/heaven.m4a",
  "audio/words/his.m4a",
  "audio/words/holy.m4a",
  "audio/words/i.m4a",
  "audio/words/in.m4a",
  "audio/words/into.m4a",
  "audio/words/is.m4a",
  "audio/words/jesus.m4a",
  "audio/words/judge.m4a",
  "audio/words/kingdom.m4a",
  "audio/words/life.m4a",
  "audio/words/living.m4a",
  "audio/words/lord.m4a",
  "audio/words/mary.m4a",
  "audio/words/name.m4a",
  "audio/words/now.m4a",
  "audio/words/of.m4a",
  "audio/words/on.m4a",
  "audio/words/only.m4a",
  "audio/words/our.m4a",
  "audio/words/pilate.m4a",
  "audio/words/pontius.m4a",
  "audio/words/power.m4a",
  "audio/words/resurrection.m4a",
  "audio/words/right.m4a",
  "audio/words/rose.m4a",
  "audio/words/saints.m4a",
  "audio/words/save.m4a",
  "audio/words/seated.m4a",
  "audio/words/sin.m4a",
  "audio/words/sins.m4a",
  "audio/words/son.m4a",
  "audio/words/spirit.m4a",
  "audio/words/suffered.m4a",
  "audio/words/the.m4a",
  "audio/words/third.m4a",
  "audio/words/those.m4a",
  "audio/words/time.m4a",
  "audio/words/to.m4a",
  "audio/words/today.m4a",
  "audio/words/trial.m4a",
  "audio/words/under.m4a",
  "audio/words/us.m4a",
  "audio/words/virgin.m4a",
  "audio/words/was.m4a",
  "audio/words/we.m4a",
  "audio/words/who.m4a",
  "audio/words/will.m4a",
  "audio/words/your.m4a",
  "audio/words/yours.m4a",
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
