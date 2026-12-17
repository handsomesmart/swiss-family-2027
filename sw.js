// 自動產生（tools/pack-netlify.js），不用手改
const V = "swiss27-mxrgi52i";
const FILES = ["./","index.html","data.enc","nav.enc","style.css","app.js","voice-data.js","translate.js","food.js","game.js","extras.js","plan.js","fun.js","nav.js","photofix.js","ledger.js","gate.js","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png","say/001ea4f945.mp3","say/0a38a211bc.mp3","say/12ab21f136.mp3","say/182803cdf3.mp3","say/1cd32b6efd.mp3","say/22032c38d2.mp3","say/29a3ee68df.mp3","say/29e0276cfb.mp3","say/2a37b4897f.mp3","say/2bbf373402.mp3","say/3050ff3c65.mp3","say/3774577add.mp3","say/396bfa5448.mp3","say/3b0cf2288e.mp3","say/3d47d43840.mp3","say/442c166f86.mp3","say/4667b00c24.mp3","say/48d3a4a999.mp3","say/4ce3a9b3f2.mp3","say/579ad08f7e.mp3","say/5b6f97541e.mp3","say/5ffe2b6405.mp3","say/60aa932ebe.mp3","say/701c5e0f8e.mp3","say/7299ed7869.mp3","say/73ea632ce0.mp3","say/8c78bdc43f.mp3","say/8cced85b8b.mp3","say/8df405cd76.mp3","say/8fff537233.mp3","say/95859b725e.mp3","say/97ee89cf94.mp3","say/998bad8cb8.mp3","say/9a481cfd4c.mp3","say/a3711bd2dd.mp3","say/a685defb94.mp3","say/ad321a5cbb.mp3","say/af96413725.mp3","say/b3c7b4320e.mp3","say/b4536d145e.mp3","say/b86a06d479.mp3","say/b93c89d33d.mp3","say/be4a30dabe.mp3","say/bf36df7c39.mp3","say/bf76b839bd.mp3","say/c05a170d87.mp3","say/c92aa81df6.mp3","say/d19e89f8a4.mp3","say/d5db507239.mp3","say/df2401c489.mp3","say/e3131ee68c.mp3","say/e319d654d4.mp3","say/e4aeac7c86.mp3","say/e6293e905a.mp3","say/e6538cd3fe.mp3","say/e6b7d80921.mp3","say/ee8a4e8cc1.mp3","say/f25449ce49.mp3","say/f33ac49ed3.mp3","say/f623f89fab.mp3","say/fc015f83e9.mp3","say/fe343fa2a6.mp3","say/ff03391621.mp3"];
// cache: "reload"／"no-cache"：一定跟伺服器確認是最新的，不拿瀏覽器快取裡的舊檔
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const keep = (r, res) => { if (res.ok || res.type === "opaque") { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; };
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  // 自己網站的檔案：有網路就拿最新的，沒網路就用存起來的
  // 網站被暫停或伺服器出錯（回傳錯誤頁）時，也改用存起來的版本
  if (u.origin === location.origin) {
    const saved = () => caches.match(r, { ignoreSearch: true }).then(m => m || (r.mode === "navigate" ? caches.match("index.html") : undefined));
    e.respondWith(fetch(r.mode === "navigate" ? r.url : r, { cache: "no-cache" }).then(res => res.ok || res.type === "opaque" ? keep(r, res) : saved().then(m => m || res)).catch(() => saved().then(m => m || Response.error())));
  // 字型：存一次就一直用
  } else if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => keep(r, res))));
  }
});
