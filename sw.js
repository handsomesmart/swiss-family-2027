// 自動產生（tools/pack-netlify.js 用 tools/sw-template.js 填好），不用手改
const VER = "mxxy5xl2", V = "swiss27-" + VER, BIG = "swiss27-files";
const SMALL = ["./","index.html","style.css","app.js","voice-data.js","translate.js","food.js","game.js","extras.js","plan.js","fun.js","nav.js","photofix.js","ledger.js","gate.js","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png"]; // 程式、圖示：每一版整套一起換
const KEEP = ["data-47558d40ab3761b1.enc","say/001ea4f945.mp3","say/0a38a211bc.mp3","say/12ab21f136.mp3","say/182803cdf3.mp3","say/1cd32b6efd.mp3","say/22032c38d2.mp3","say/29a3ee68df.mp3","say/29e0276cfb.mp3","say/2a37b4897f.mp3","say/2bbf373402.mp3","say/3050ff3c65.mp3","say/3774577add.mp3","say/396bfa5448.mp3","say/3b0cf2288e.mp3","say/3d47d43840.mp3","say/442c166f86.mp3","say/4667b00c24.mp3","say/48d3a4a999.mp3","say/4ce3a9b3f2.mp3","say/579ad08f7e.mp3","say/5b6f97541e.mp3","say/5ffe2b6405.mp3","say/60aa932ebe.mp3","say/701c5e0f8e.mp3","say/7299ed7869.mp3","say/73ea632ce0.mp3","say/8c78bdc43f.mp3","say/8cced85b8b.mp3","say/8df405cd76.mp3","say/8fff537233.mp3","say/95859b725e.mp3","say/97ee89cf94.mp3","say/998bad8cb8.mp3","say/9a481cfd4c.mp3","say/a3711bd2dd.mp3","say/a685defb94.mp3","say/ad321a5cbb.mp3","say/af96413725.mp3","say/b3c7b4320e.mp3","say/b4536d145e.mp3","say/b86a06d479.mp3","say/b93c89d33d.mp3","say/be4a30dabe.mp3","say/bf36df7c39.mp3","say/bf76b839bd.mp3","say/c05a170d87.mp3","say/c92aa81df6.mp3","say/d19e89f8a4.mp3","say/d5db507239.mp3","say/df2401c489.mp3","say/e3131ee68c.mp3","say/e319d654d4.mp3","say/e4aeac7c86.mp3","say/e6293e905a.mp3","say/e6538cd3fe.mp3","say/e6b7d80921.mp3","say/ee8a4e8cc1.mp3","say/f25449ce49.mp3","say/f33ac49ed3.mp3","say/f623f89fab.mp3","say/fc015f83e9.mp3","say/fe343fa2a6.mp3","say/ff03391621.mp3","nav/d9723b12b6de7a07.enc","nav/f7302b4de4f5bef1.enc","nav/324b022d544e1fe0.enc","nav/79eacc273e65ca10.enc","nav/5ad5feb45336b7a0.enc","nav/a7f942a854e857aa.enc","nav/e909e5f357c991d6.enc","nav/7f22680735f6615d.enc","nav/b18ce577127e352b.enc","nav/71b748284903616e.enc","nav/8b9aa6c6c6b69f43.enc","nav/da1f745716dc5a14.enc","nav/0cf98f26d8d98069.enc","nav/1f6153f3c7a8bcb1.enc","nav/57f08db4cc19a997.enc","nav/3ee787a34b530246.enc","nav/48fe52c26d179ffb.enc","nav/26b6bd5b54cf7fc0.enc","nav/3c93917a64362fa9.enc","nav/21c3a98d6265f279.enc","nav/6c798343face3281.enc","nav/86996021ee6395a6.enc","nav/298e34fd122877d8.enc","nav/6a1f0706c47f3e11.enc","nav/22326727611b2835.enc","nav/c54be9fe390b4c71.enc","nav/39d2cfbcd44eadc1.enc","nav/c44ac4979150cdce.enc","nav/d87d025fe6f8d948.enc","nav/c9b2f86b05bd8a90.enc"];    // 加密資料、離線地圖、語音：檔名不變就是內容不變，手機裡有了就不再下載
const WAIT = 3000;         // 網路最多等 3 秒，沒回應就先用手機裡存好的
const url = f => new URL(f, self.registration.scope).href;
const isBig = p => /\/(data-[0-9a-f]+\.enc|nav\/[0-9a-f]+\.enc|say\/[^/]+\.mp3)$/.test(p);

// 安裝新版本：小檔案全部重新抓；大檔案只抓手機裡沒有的。
// 全部存好才換成新版本；中間斷線的話，已經抓好的大檔案會留著，下次接著抓。
self.addEventListener("install", e => e.waitUntil((async () => {
  const c = await caches.open(V), b = await caches.open(BIG);
  // 用帶版本號的網址抓：GitHub Pages 的 CDN 會把「app.js」這種固定網址暫存 10 分鐘，
  //  剛更新完的那幾分鐘可能拿到新的 index.html 配舊的 app.js（新舊混在一起，按鈕會沒反應）
  await Promise.all(SMALL.map(async f => {
    const r = await fetch(new Request(f + (f.includes("?") ? "&" : "?") + "v=" + VER, { cache: "reload" }));
    if (!r.ok) throw new Error(f + " " + r.status);
    await c.put(f, r);
  }));
  const html = await (await c.match("index.html")).text();
  if (!html.includes("v=" + VER)) throw new Error("網站還沒更新完，下次再試"); // 不要混到別的版本
  await c.put("__keep", new Response(JSON.stringify(KEEP)));
  const todo = KEEP.slice();
  const job = async () => {
    for (let f; (f = todo.shift());) {
      if (await b.match(f)) continue;
      let r = await caches.match(f); // 舊版的快取裡有（例如語音）就直接搬過來
      if (!r) { r = await fetch(f); if (!r.ok) throw new Error(f + " " + r.status); }
      await b.put(f, r);
    }
  };
  await Promise.all([job(), job()]);
  await self.skipWaiting();
})()));

// 換成新版本：清掉舊的小檔案，和用不到的大檔案（上一版的先留著，還開著舊網頁的人才不會缺檔案）
self.addEventListener("activate", e => e.waitUntil((async () => {
  const use = new Set(KEEP.map(url));
  for (const k of await caches.keys()) {
    if (!k.startsWith("swiss27-") || k === V || k === BIG) continue;
    try { const m = await (await caches.open(k)).match("__keep"); if (m) for (const f of await m.json()) use.add(url(f)); } catch {}
    await caches.delete(k);
  }
  const b = await caches.open(BIG);
  for (const r of await b.keys()) if (r.url.startsWith(location.origin) && !use.has(r.url)) await b.delete(r); // 字型留著
  await self.clients.claim();
})()));

// 大檔案：手機裡有就直接用；沒有才下載，順便存起來
const big = async (e, u) => {
  const key = u.origin + u.pathname;
  let m = await caches.match(key);
  if (!m) {
    m = await fetch(key); if (!m.ok) return m;
    const cp = m.clone(); e.waitUntil(caches.open(BIG).then(c => c.put(key, cp)).catch(() => {}));
  }
  // iPhone 播語音會一次要一小段（Range）：從存好的檔案切給它
  const rg = /^bytes=(\d*)-(\d*)$/.exec(e.request.headers.get("range") || "");
  if (!rg || (!rg[1] && !rg[2])) return m;
  const b = await m.blob(), n = b.size;
  const from = rg[1] ? +rg[1] : Math.max(0, n - +rg[2]), to = rg[1] && rg[2] ? Math.min(n - 1, +rg[2]) : n - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${n}` } });
  return new Response(b.slice(from, to + 1), { status: 206, headers: { "Content-Type": m.headers.get("content-type") || "audio/mpeg", "Content-Range": `bytes ${from}-${to}/${n}`, "Content-Length": String(to - from + 1), "Accept-Ranges": "bytes" } });
};
// 先試網路，最多等 3 秒；沒回應、沒網路、伺服器出錯就用存好的
const race = (e, r) => {
  const nav = r.mode === "navigate";
  const saved = () => caches.match(r, { ignoreSearch: true }).then(m => m || (nav ? caches.match("index.html") : undefined));
  const net = fetch(nav ? r.url : r, { cache: "no-cache" });
  const quick = net.then(async res => res.ok || res.type === "opaque" ? res : (await saved()) || res, async () => (await saved()) || Response.error());
  let late = false;
  const slow = new Promise(ok => setTimeout(ok, WAIT)).then(saved).then(m => { if (!m) return quick; late = true; return m; });
  // 用了存好的版本：等網路回來，在背景檢查有沒有新版本，整套下載好，下次打開就是新的
  e.waitUntil(net.then(() => { if (late && nav) return self.registration.update(); }).catch(() => {}));
  return Promise.race([quick, slow]);
};

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin === location.origin) {
    if (isBig(u.pathname)) return e.respondWith(big(e, u));
    const v = u.searchParams.get("v");
    // 這一版的程式：手機裡就有，不用等網路
    if (v === VER) return e.respondWith(caches.open(V).then(c => c.match(r, { ignoreSearch: true })).then(m => m || fetch(r)));
    // 別的版本的程式（剛更新、新版還沒存好）：一定要拿網路上那一版，真的拿不到才用存好的
    if (v) return e.respondWith(fetch(r, { cache: "no-cache" }).then(async res => res.ok ? res : (await caches.match(r, { ignoreSearch: true })) || res, async () => (await caches.match(r, { ignoreSearch: true })) || Response.error()));
    e.respondWith(race(e, r));
  // 字型：存一次就一直用
  } else if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { if (res.ok || res.type === "opaque") { const cp = res.clone(); e.waitUntil(caches.open(BIG).then(c => c.put(r, cp)).catch(() => {})); } return res; })));
  }
});
