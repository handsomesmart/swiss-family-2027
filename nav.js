// ============================================================
//  離線導航：沒有網路也能看街道地圖、找走路路線、查事先存好的班次
//   ・資料：nav.enc（打包時加密，和行程資料同一組密碼）；本機測試版讀 nav-data.bin
//   ・產生資料：node tools/build-offline-nav.js
//   ・沒網路時，網站裡的 Google 地圖導航按鈕會自動改開這裡
// ============================================================
(() => {
  const T = TRIP, S = window.SW || {};
  const $ = id => document.getElementById(id);
  const esc = S.esc || (s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const toast = m => (window.TOAST ? window.TOAST(m) : console.log(m));
  const RAD = Math.PI / 180;
  const dist = (a, b, c, d) => { const x = (d - b) * RAD * Math.cos((a + c) / 2 * RAD), y = (c - a) * RAD; return Math.sqrt(x * x + y * y) * 6371e3; };
  const llD = (p, q) => dist(p.lat, p.lon, q.lat, q.lon);
  const KX = 111320 * Math.cos(46.8 * RAD), KY = 110574;
  // 經度 60 度以東（台灣，試用示範時）用台灣的緯度換算，地圖才不會變形
  const KXE = 111320 * Math.cos(25 * RAD);
  const gx = lon => lon * (lon > 60 ? KXE : KX), gy = lat => lat * KY;
  // 出發前在台灣練習用的示範目的地（都是公開地點），清單會照離你多遠排
  const DEMOS = [
    { n: "台大正門（示範）", lat: 25.01693, lon: 121.53384, k: "pin", e: "🎓" },
    { n: "大華國小（示範）", lat: 22.65443, lon: 120.34083, k: "pin", e: "🏫" },
    { n: "鳥松濕地公園（示範）", lat: 22.65219, lon: 120.35078, k: "pin", e: "🌳" },
    { n: "高雄長庚醫院（示範）", lat: 22.64886, lon: 120.35490, k: "pin", e: "🏥" }
  ];
  const inSwiss = p => p.lat > 45.5 && p.lat < 48 && p.lon > 5.8 && p.lon < 10.6;
  const WALK = 75; // 公尺／分鐘（約 4.5 km/h，帶著長輩小孩慢慢走）
  const WEEK = "日一二三四五六";
  const keyOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const md = s => { const d = parse(s); return `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`; };
  const tKey = () => keyOf(new Date());
  const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  const toMin = t => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
  const hm = m => { m = Math.round(m); return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(((m % 60) + 60) % 60).padStart(2, "0")}`; };
  const norm = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const fmtD = m => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} 公尺` : `${(m / 1000).toFixed(1)} 公里`;
  const fmtM = m => m < 1.5 ? "1 分鐘內" : `${Math.round(m)} 分鐘`;
  const ICON = { stay: "🏠", station: "🚉", item: "📍", town: "🏘️", do: "🎯", eat: "🍴", buy: "🎁", dine: "🍽️", pin: "📍" };
  const KIND = { stay: "住宿", station: "車站", item: "行程", town: "城鎮", do: "推薦做", eat: "推薦吃", buy: "伴手禮", dine: "餐廳" };

  // ============================================================
  //  讀資料
  // ============================================================
  let D = null, loading = null;
  const bufOf = async f => {
    let r = null;
    try { r = await caches.match(f); } catch {}
    if (!r) r = await fetch(f);
    if (!r.ok) throw new Error(f + " " + r.status);
    return new Uint8Array(await r.arrayBuffer());
  };
  const load = () => loading ||= (async () => {
    if (typeof DecompressionStream === "undefined") throw new Error("old");
    let key = null, raw = null;
    try { key = localStorage.getItem("swiss27-key"); } catch {}
    if (key) {
      try {
        const d = await bufOf("nav.enc");
        const k = await crypto.subtle.importKey("raw", Uint8Array.from(atob(key), c => c.charCodeAt(0)), "AES-GCM", false, ["decrypt"]);
        raw = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: d.slice(16, 28) }, k, d.slice(28)));
      } catch { raw = null; }
    }
    if (!raw) raw = await bufOf("nav-data.bin");
    const txt = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    return (D = prep(JSON.parse(txt)));
  })().catch(e => { loading = null; throw e; });

  const decode = arr => { const o = new Float64Array(arr.length); let a = 0, b = 0; for (let i = 0; i < arr.length; i += 2) { a += arr[i]; b += arr[i + 1]; o[i] = a / 1e5; o[i + 1] = b / 1e5; } return o; };
  const prep = d => {
    d.areas.forEach(prepArea);
    for (const p of d.places) { p.x = gx(p.lon); p.y = gy(p.lat); }
    for (const [id, s] of Object.entries(d.stops)) { s.id = id; s.x = gx(s.lon); s.y = gy(s.lat); }
    d.qmap = new Map();
    for (const p of d.places) for (const q of p.q) { const k = norm(q); if (k && !d.qmap.has(k)) d.qmap.set(k, p); }
    d.tk = Object.entries(d.transit).map(([k, list]) => { const [date, A, B] = k.split("|"); return { date, A, B, list }; });
    return d;
  };
  const prepArea = a => {
    {
      const [s, w, n, e] = a.box;
      a.ox = gx((w + e) / 2); a.oy = gy((s + n) / 2);
      a.gb = [gx(w), gy(s), gx(e), gy(n)];
      const ll = decode(a.nodes), N = ll.length / 2;
      a.x = new Float64Array(N); a.y = new Float64Array(N);
      for (let i = 0; i < N; i++) { a.x[i] = gx(ll[2 * i + 1]) - a.ox; a.y[i] = gy(ll[2 * i]) - a.oy; }
      a.W = a.ways.map(w => { const ix = new Int32Array(w.length - 2); let p = 0; for (let i = 2; i < w.length; i++) { p += w[i]; ix[i - 2] = p; } return { c: w[0], nm: w[1], ix }; });
      const lines = list => list.map(arr => { const q = decode(arr), o = new Float64Array(q.length); for (let i = 0; i < q.length; i += 2) { o[i] = gx(q[i + 1]) - a.ox; o[i + 1] = gy(q[i]) - a.oy; } return o; });
      a.L = { rail: lines(a.rail), air: lines(a.air), river: lines(a.river), water: lines(a.water) };
      // 街名標籤：每條有名字的路取最長的一段
      a.labels = [];
      for (const w of a.W) {
        if (!w.nm || w.c > 3) continue;
        let best = 0, bi = -1;
        for (let i = 1; i < w.ix.length; i++) { const u = w.ix[i - 1], v = w.ix[i], L = Math.hypot(a.x[u] - a.x[v], a.y[u] - a.y[v]); if (L > best) { best = L; bi = i; } }
        if (best > 30) { const u = w.ix[bi - 1], v = w.ix[bi]; a.labels.push({ x1: a.x[u] + a.ox, y1: a.y[u] + a.oy, x2: a.x[v] + a.ox, y2: a.y[v] + a.oy, t: a.names[w.nm], L: best }); }
      }
      a.labels.sort((p, q) => q.L - p.L);
      delete a.nodes; delete a.ways; delete a.rail; delete a.air; delete a.river; delete a.water;
    }
    return a;
  };

  // ---------- 有網路、但不在存好的地圖範圍：當場下載附近的街道 ----------
  //  來源：OpenFreeMap 的向量圖磚（OpenStreetMap 資料，CDN，不用金鑰）。
  //  圖磚裡的道路是簡化過的，路口不一定有共同的點，所以自己補：
  //  同一層的道路交叉就加路口；路的端點離別條路 2 公尺內就接上（也接起被圖磚邊界切開的路）。
  const live = { busy: null, fail: 0, n: 0, tpl: null };
  const inA = (a, p) => p.lat >= a.box[0] && p.lat <= a.box[2] && p.lon >= a.box[1] && p.lon <= a.box[3];
  const TZ = 14, TE = 4096, TN = TE * 2 ** TZ;
  const txOf = lon => (lon + 180) / 360 * 2 ** TZ;
  const tyOf = lat => { const r = lat * RAD; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** TZ; };
  const lonOf = X => X / TN * 360 - 180;
  const latOf = Y => Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / TN))) / RAD;
  // 要抓哪些圖磚：兩點都包進去（相距 4 公里內、最多 6 張）；不然只抓自己附近
  const liveTiles = (o, d) => {
    const kx = 111320 * Math.cos(o.lat * RAD);
    const rng = (s, w, n, e) => { const r = { x0: Math.floor(txOf(w)), x1: Math.floor(txOf(e)), y0: Math.floor(tyOf(n)), y1: Math.floor(tyOf(s)) }; r.n = (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1); return r; };
    // 四周多抓一點，地圖邊緣才不會空白；圖磚太多就少抓一點
    if (d && llD(o, d) <= 4000) for (const pad of [800, 200]) {
      const r = rng(Math.min(o.lat, d.lat) - pad / KY, Math.min(o.lon, d.lon) - pad / kx, Math.max(o.lat, d.lat) + pad / KY, Math.max(o.lon, d.lon) + pad / kx);
      if (r.n <= 6) return r;
    }
    return rng(o.lat - 500 / KY, o.lon - 500 / kx, o.lat + 500 / KY, o.lon + 500 / kx);
  };
  // 最小的向量圖磚（Mapbox Vector Tile）解析：只取需要的圖層
  const td = new TextDecoder();
  const mvt = (b, want) => {
    let p = 0;
    const vi = () => { let v = 0, s = 0, c; do { c = b[p++]; v += (c & 127) * 2 ** s; s += 7; } while (c & 128); return v; };
    const each = (start, end, cb) => { p = start; while (p < end) { const k = vi(), f = k >> 3, t = k & 7; if (t === 0) cb(f, vi()); else if (t === 2) { const l = vi(), s = p; cb(f, s, s + l); p = s + l; } else if (t === 5) p += 4; else if (t === 1) p += 8; else throw new Error("pbf"); } };
    const str = (s, e) => td.decode(b.subarray(s, e));
    const zz = n => (n >>> 1) ^ -(n & 1);
    const out = {};
    each(0, b.length, (f, s, e) => {
      if (f !== 3) return;
      let name = "", feats = [];
      const keys = [], vals = [];
      each(s, e, (f2, s2, e2) => {
        if (f2 === 1) name = str(s2, e2);
        else if (f2 === 3) keys.push(str(s2, e2));
        else if (f2 === 4) { let v = null; each(s2, e2, (f3, s3, e3) => { v = e3 === undefined ? s3 : f3 === 1 ? str(s3, e3) : null; }); vals.push(v); }
        else if (f2 === 2) feats.push([s2, e2]);
      });
      if (!want.includes(name)) return;
      const list = out[name] = [];
      for (const [s2, e2] of feats) {
        let tags = [], geom = [], type = 0;
        each(s2, e2, (f3, s3, e3) => {
          if (f3 === 3) type = s3;
          else if (f3 === 2 || f3 === 4) { const a = []; p = s3; while (p < e3) a.push(vi()); if (f3 === 2) tags = a; else geom = a; }
        });
        const o = {}; for (let i = 0; i < tags.length; i += 2) o[keys[tags[i]]] = vals[tags[i + 1]];
        const g = []; let x = 0, y = 0, cur = null;
        for (let i = 0; i < geom.length;) {
          const c = geom[i++], id = c & 7, n = c >> 3;
          if (id === 7) continue;
          for (let k = 0; k < n; k++) { x += zz(geom[i++]); y += zz(geom[i++]); if (id === 1) { cur = [x, y]; g.push(cur); } else cur.push(x, y); }
        }
        list.push({ o, type, g });
      }
    });
    return out;
  };
  const LIVE_C = { trunk: 0, primary: 0, secondary: 0, tertiary: 1, minor: 2, service: 2, track: 4 };
  const liveClass = o => {
    if (o.access === "no" || o.access === "private" || o.foot === "no" || o.foot === "private") return null;
    if (o.class === "path") return o.subclass === "steps" ? 5 : o.subclass === "pedestrian" ? 3 : 4;
    return LIVE_C[o.class] ?? null;
  };
  const E5 = v => Math.round(v * 1e5);
  const encLL = pts => { const o = []; let a = 0, b = 0; for (let i = 0; i < pts.length; i += 2) { const A = E5(latOf(pts[i + 1])), B = E5(lonOf(pts[i])); o.push(A - a, B - b); a = A; b = B; } return o; };
  // 圖磚 → 和離線地圖一樣格式的區域（座標用 z14 全球像素，單位約 0.4–0.6 公尺）
  const buildLive = (tiles, r) => {
    const lines = [], rail = [], river = [], water = [], nameAt = new Map();
    for (const { tx, ty, L } of tiles) {
      const G = (part, fn) => { const q = new Array(part.length); for (let i = 0; i < part.length; i += 2) { q[i] = tx * TE + part[i]; q[i + 1] = ty * TE + part[i + 1]; } fn(q); };
      for (const f of L.transportation || []) {
        const o = f.o, c = liveClass(o);
        if (c != null) { for (const part of f.g) if (part.length >= 4) G(part, q => lines.push({ c, br: o.brunnel === "bridge" || o.brunnel === "tunnel", lay: o.layer || 0, q })); }
        else if ((o.class === "rail" || o.class === "transit") && o.brunnel !== "tunnel") for (const part of f.g) G(part, q => rail.push(q));
      }
      for (const f of L.transportation_name || []) if (f.o.name) for (const part of f.g) G(part, q => { for (let i = 0; i < q.length; i += 2) nameAt.set(q[i] + "," + q[i + 1], f.o.name); });
      for (const f of L.waterway || []) if (f.o.brunnel !== "tunnel") for (const part of f.g) G(part, q => river.push(q));
      for (const f of L.water || []) if (f.type === 3) for (const part of f.g) G(part, q => water.push(q.concat(q[0], q[1])));
    }
    // 線段放進格子，找交叉和靠近的端點
    const CELL = 64, grid = new Map(), segs = [];
    const ck = (cx, cy) => cx * 1e6 + cy;
    lines.forEach((l, li) => {
      l.s0 = segs.length; // 這條線第 i 個座標開始的線段 = segs 的第 l.s0 + i 格
      for (let i = 0; i + 3 < l.q.length; i += 2) {
        const si = segs.length; segs.push(li, i);
        const ax = l.q[i], ay = l.q[i + 1], bx = l.q[i + 2], by = l.q[i + 3];
        for (let cx = Math.floor(Math.min(ax, bx) / CELL); cx <= Math.floor(Math.max(ax, bx) / CELL); cx++)
          for (let cy = Math.floor(Math.min(ay, by) / CELL); cy <= Math.floor(Math.max(ay, by) / CELL); cy++) { const k = ck(cx, cy); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(si); }
      }
    });
    const ins = new Map(); // 線段 → 要插入的點 [t, x, y]
    const addIns = (si, t, x, y) => { let a = ins.get(si); if (!a) ins.set(si, a = []); a.push([t, x, y]); };
    const segAt = si => { const l = lines[segs[si]], i = segs[si + 1]; return [l, l.q[i], l.q[i + 1], l.q[i + 2], l.q[i + 3]]; };
    for (const [k, a] of grid) {
      for (let m = 0; m < a.length; m++) for (let n = m + 1; n < a.length; n++) {
        const s1 = a[m], s2 = a[n];
        if (segs[s1] === segs[s2]) continue;
        const [l1, ax, ay, bx, by] = segAt(s1), [l2, cx, cy, dx, dy] = segAt(s2);
        if (l1.br || l2.br || l1.lay !== l2.lay) continue;
        const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
        if (!den) continue;
        const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
        if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue;
        const X = ax + t * rx, Y = ay + t * ry;
        if (ck(Math.floor(X / CELL), Math.floor(Y / CELL)) !== k) continue; // 每個交叉只算一次
        addIns(s1, t, X, Y); addIns(s2, u, X, Y);
      }
    }
    const key = (x, y) => Math.round(x) + "," + Math.round(y);
    const cnt = new Map();
    for (const l of lines) for (let i = 0; i < l.q.length; i += 2) { const k = key(l.q[i], l.q[i + 1]); cnt.set(k, (cnt.get(k) || 0) + 1); }
    const TOL = 4;
    lines.forEach((l, li) => {
      if (l.br) return;
      for (const i of [0, l.q.length - 2]) {
        const ex = l.q[i], ey = l.q[i + 1];
        if (cnt.get(key(ex, ey)) > 1) continue;
        let best = null, bd = TOL * TOL;
        for (let cx = Math.floor((ex - TOL) / CELL); cx <= Math.floor((ex + TOL) / CELL); cx++)
          for (let cy = Math.floor((ey - TOL) / CELL); cy <= Math.floor((ey + TOL) / CELL); cy++)
            for (const s of grid.get(ck(cx, cy)) || []) {
              const si = s; if (segs[si] === li) continue;
              const [l2, ax, ay, bx, by] = segAt(si); if (l2.br || l2.lay !== l.lay) continue;
              const rx = bx - ax, ry = by - ay, L = rx * rx + ry * ry;
              let t = L ? ((ex - ax) * rx + (ey - ay) * ry) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
              const d = (ax + t * rx - ex) ** 2 + (ay + t * ry - ey) ** 2;
              if (d < bd) { bd = d; best = [si, t]; }
            }
        if (best) addIns(best[0], best[1], ex, ey);
      }
    });
    // 重新組成道路：插入路口，共用的點變成同一個節點
    const idx = new Map(), P = [], names = [""], nIdx = new Map([["", 0]]), ways = [];
    const ni = (x, y) => { const k = key(x, y); let v = idx.get(k); if (v == null) { v = P.length / 2; idx.set(k, v); P.push(Math.round(x), Math.round(y)); } return v; };
    for (const l of lines) {
      const ix = [];
      const push = (x, y) => { const v = ni(x, y); if (ix[ix.length - 1] !== v) ix.push(v); };
      for (let i = 0; i + 3 < l.q.length; i += 2) {
        push(l.q[i], l.q[i + 1]);
        const a = ins.get(l.s0 + i);
        if (a) { a.sort((p, q) => p[0] - q[0]); for (const [, x, y] of a) push(x, y); }
      }
      push(l.q[l.q.length - 2], l.q[l.q.length - 1]);
      if (ix.length < 2) continue;
      // 街名：transportation_name 圖層和道路共用的點，取最多的名字
      let nm = "";
      if (l.c <= 3) {
        const tally = new Map(); let bc = 0;
        for (let i = 0; i < l.q.length; i += 2) { const n = nameAt.get(l.q[i] + "," + l.q[i + 1]); if (n) tally.set(n, (tally.get(n) || 0) + 1); }
        for (const [n, c] of tally) if (c > bc) { bc = c; nm = n; }
      }
      if (!nIdx.has(nm)) { nIdx.set(nm, names.length); names.push(nm); }
      const w = [l.c, nIdx.get(nm)]; let prev = 0; for (const v of ix) { w.push(v - prev); prev = v; }
      ways.push(w);
    }
    if (!ways.length) throw new Error("empty");
    const box = [latOf((r.y1 + 1) * TE), lonOf(r.x0 * TE), latOf(r.y0 * TE), lonOf((r.x1 + 1) * TE)];
    return prepArea({ box, nodes: encLL(P), names, ways, rail: rail.map(encLL), air: [], river: river.map(encLL), water: water.map(encLL), live: true });
  };
  const fetchLive = async r => {
    if (!live.tpl) live.tpl = (await (await fetch("https://tiles.openfreemap.org/planet")).json()).tiles[0];
    const jobs = [];
    for (let tx = r.x0; tx <= r.x1; tx++) for (let ty = r.y0; ty <= r.y1; ty++) {
      const u = live.tpl.replace("{z}", TZ).replace("{x}", tx).replace("{y}", ty);
      jobs.push(fetch(u).then(res => { if (!res.ok) throw new Error("tile " + res.status); return res.arrayBuffer(); })
        .then(buf => ({ tx, ty, L: mvt(new Uint8Array(buf), ["transportation", "transportation_name", "water", "waterway"]) })));
    }
    return buildLive(await Promise.all(jobs), r);
  };
  // 回傳 true = 正在下載
  const ensureLive = (o, d) => {
    if (live.busy) return true;
    if (navigator.onLine === false || Date.now() - live.fail < 60000 || live.n >= 12) return false;
    live.n++;
    live.busy = fetchLive(liveTiles(o, d))
      .then(a => {
        const old = D.areas.filter(x => x.live);
        if (old.length >= 4) D.areas.splice(D.areas.indexOf(old[0]), 1);
        D.areas.push(a); wcache.clear();
      })
      .catch(e => { live.fail = Date.now(); live.err = String(e?.message || e); toast("下載附近的街道失敗，等一下會再試"); })
      .finally(() => { live.busy = null; replan(); });
    return true;
  };

  // ============================================================
  //  找路
  // ============================================================
  const areaAt = (lat, lon) => D.areas.find(a => lat >= a.box[0] && lat <= a.box[2] && lon >= a.box[1] && lon <= a.box[3]);
  const graph = a => {
    if (a.G) return a.G;
    const N = a.x.length, deg = new Int32Array(N);
    for (const w of a.W) for (let i = 1; i < w.ix.length; i++) { deg[w.ix[i - 1]]++; deg[w.ix[i]]++; }
    const off = new Int32Array(N + 1); for (let i = 0; i < N; i++) off[i + 1] = off[i] + deg[i];
    const M = off[N], to = new Int32Array(M), wt = new Float32Array(M), wy = new Int32Array(M), fill = off.slice(0, N);
    a.W.forEach((w, wi) => {
      const f = w.c === 5 ? 1.3 : 1; // 樓梯走比較慢
      for (let i = 1; i < w.ix.length; i++) {
        const u = w.ix[i - 1], v = w.ix[i], L = Math.hypot(a.x[u] - a.x[v], a.y[u] - a.y[v]) * f;
        to[fill[u]] = v; wt[fill[u]] = L; wy[fill[u]++] = wi;
        to[fill[v]] = u; wt[fill[v]] = L; wy[fill[v]++] = wi;
      }
    });
    return (a.G = { off, to, wt, wy });
  };
  // 吸附到最近的路段
  const snap = (a, x, y) => {
    let best = null, bd = Infinity;
    for (let wi = 0; wi < a.W.length; wi++) {
      const ix = a.W[wi].ix;
      for (let i = 1; i < ix.length; i++) {
        const u = ix[i - 1], v = ix[i], x1 = a.x[u], y1 = a.y[u], dx = a.x[v] - x1, dy = a.y[v] - y1, L = dx * dx + dy * dy;
        let t = L ? ((x - x1) * dx + (y - y1) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = x1 + t * dx, py = y1 + t * dy, d = (px - x) ** 2 + (py - y) ** 2;
        if (d < bd) { bd = d; best = { u, v, t, px, py, wi, L: Math.sqrt(L) }; }
      }
    }
    if (best) best.d = Math.sqrt(bd);
    return best;
  };
  class Heap {
    constructor() { this.f = []; this.n = []; }
    get size() { return this.f.length; }
    push(f, n) {
      const F = this.f, Nn = this.n; let i = F.length; F.push(f); Nn.push(n);
      while (i > 0) { const p = (i - 1) >> 1; if (F[p] <= f) break; F[i] = F[p]; Nn[i] = Nn[p]; i = p; }
      F[i] = f; Nn[i] = n;
    }
    pop() {
      const F = this.f, Nn = this.n, top = [F[0], Nn[0]], lf = F.pop(), ln = Nn.pop();
      if (F.length) {
        let i = 0; const L = F.length;
        for (;;) { let c = 2 * i + 1; if (c >= L) break; if (c + 1 < L && F[c + 1] < F[c]) c++; if (F[c] >= lf) break; F[i] = F[c]; Nn[i] = Nn[c]; i = c; }
        F[i] = lf; Nn[i] = ln;
      }
      return top;
    }
  }
  const astar = (a, s, e) => {
    if ((s.u === e.u && s.v === e.v) || (s.u === e.v && s.v === e.u)) return { pts: [[s.px, s.py], [e.px, e.py]], wys: [s.wi], len: Math.hypot(s.px - e.px, s.py - e.py) };
    const G = graph(a), N = a.x.length;
    const g = new Float64Array(N).fill(Infinity), pv = new Int32Array(N).fill(-1), pw = new Int32Array(N).fill(-1);
    const H = new Heap(), h = i => Math.hypot(a.x[i] - e.px, a.y[i] - e.py);
    const seed = (i, d) => { if (d < g[i]) { g[i] = d; pw[i] = s.wi; H.push(d + h(i), i); } };
    seed(s.u, s.t * s.L); seed(s.v, (1 - s.t) * s.L);
    const eu = e.t * e.L, ev = (1 - e.t) * e.L;
    let best = Infinity, bn = -1;
    while (H.size) {
      const [f, u] = H.pop();
      if (f >= best) break;
      if (f > g[u] + h(u) + 1e-6) continue;
      if (u === e.u && g[u] + eu < best) { best = g[u] + eu; bn = u; }
      if (u === e.v && g[u] + ev < best) { best = g[u] + ev; bn = u; }
      for (let k = G.off[u]; k < G.off[u + 1]; k++) {
        const v = G.to[k], nd = g[u] + G.wt[k];
        if (nd < g[v]) { g[v] = nd; pv[v] = u; pw[v] = G.wy[k]; H.push(nd + h(v), v); }
      }
    }
    if (bn < 0) return null;
    const nodes = []; for (let i = bn; i >= 0; i = pv[i]) nodes.push(i);
    nodes.reverse();
    return { pts: [[s.px, s.py], ...nodes.map(i => [a.x[i], a.y[i]]), [e.px, e.py]], wys: [s.wi, ...nodes.slice(1).map(i => pw[i]), e.wi], len: best };
  };
  const wcache = new Map();
  // 走路路線（兩點要在同一區的離線地圖裡）
  const walkRoute = (o, d) => {
    const ck = `${o.lat.toFixed(5)},${o.lon.toFixed(5)}|${d.lat.toFixed(5)},${d.lon.toFixed(5)}`;
    if (wcache.has(ck)) return wcache.get(ck);
    let res = null;
    const a = D.areas.find(x => inA(x, o) && inA(x, d));
    if (a) {
      const s = snap(a, gx(o.lon) - a.ox, gy(o.lat) - a.oy), e = snap(a, gx(d.lon) - a.ox, gy(d.lat) - a.oy);
      if (s && e && s.d < 400 && e.d < 400) {
        const r = astar(a, s, e);
        if (r) {
          const pts = [[gx(o.lon), gy(o.lat)], ...r.pts.map(([x, y]) => [x + a.ox, y + a.oy]), [gx(d.lon), gy(d.lat)]];
          const names = ["", ...r.wys.map(wi => a.names[a.W[wi].nm] || ""), ""];
          res = { pts, names, len: r.len + s.d + e.d };
        }
      }
    }
    if (wcache.size > 200) wcache.clear();
    wcache.set(ck, res);
    return res;
  };
  // 我在路線上的哪裡：剩下多遠、下一個轉彎
  const progress = (r, p) => {
    const x = gx(p.lon), y = gy(p.lat), P = r.pts;
    let bi = 0, bt = 0, bd = Infinity;
    for (let i = 1; i < P.length; i++) {
      const [x1, y1] = P[i - 1], dx = P[i][0] - x1, dy = P[i][1] - y1, L = dx * dx + dy * dy;
      let t = L ? ((x - x1) * dx + (y - y1) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = (x1 + t * dx - x) ** 2 + (y1 + t * dy - y) ** 2;
      if (d < bd) { bd = d; bi = i; bt = t; }
    }
    const seg = i => Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    let rem = seg(bi) * (1 - bt); for (let i = bi + 1; i < P.length; i++) rem += seg(i);
    // 下一個轉彎（角度超過 35°）
    let ahead = seg(bi) * (1 - bt), turn = null;
    const far = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]);
    for (let j = bi; j < P.length - 1 && ahead < 600; j++) {
      // 進來和出去的方向都往前後找至少 6 公尺，避免小彎曲一直提示
      let i0 = j - 1; while (i0 > 0 && far(i0, j) < 6) i0--;
      let k = j + 1; while (k < P.length - 1 && far(k, j) < 6) k++;
      const A = Math.atan2(P[j][1] - P[i0][1], P[j][0] - P[i0][0]), B = Math.atan2(P[k][1] - P[j][1], P[k][0] - P[j][0]);
      let dA = (B - A) / RAD; while (dA > 180) dA -= 360; while (dA < -180) dA += 360;
      if (j >= 2 && far(i0, j) > 3 && far(k, j) > 3 && Math.abs(dA) > 35) {
        const nm = r.names[j] || "";
        turn = { d: ahead, dir: Math.abs(dA) > 150 ? "迴轉" : dA > 0 ? (Math.abs(dA) > 60 ? "左轉" : "靠左走") : (Math.abs(dA) > 60 ? "右轉" : "靠右走"), nm };
        break;
      }
      ahead += seg(j + 1);
    }
    return { rem, off: Math.sqrt(bd), turn };
  };

  // ---------- 班次 ----------
  const tripDay = () => {
    const t = tKey();
    if (t >= T.start && t <= T.end) return t;
    return t < T.start ? T.start : T.end;
  };
  const transitOpts = (o, d, at) => {
    const today = tKey(), nm = at ?? nowMin();
    const near = D.tk.filter(k => { const a = D.stops[k.A], b = D.stops[k.B]; return a && b && llD(o, a) <= 1500 && llD(b, d) <= 1500; });
    if (!near.length) return { opts: [], none: true };
    const ds = [...new Set(near.map(k => k.date))];
    let date = today, est = false;
    if (!ds.includes(today)) { const wd = new Date().getDay(); date = ds.find(x => parse(x).getDay() === wd) || ds[0]; est = true; }
    const wA = new Map(), wB = new Map();
    const wk = (m, id, p, q) => { if (!m.has(id)) { const r = walkRoute(p, q); m.set(id, r ? r.len / WALK : llD(p, q) * 1.3 / WALK); } return m.get(id); };
    const all = [];
    for (const k of near) {
      if (k.date !== date) continue;
      const a = D.stops[k.A], b = D.stops[k.B], wa = wk(wA, k.A, o, a), wb = wk(wB, k.B, b, d);
      for (const c of k.list) {
        const dep = toMin(c.d); let arr = toMin(c.a); if (arr < dep) arr += 1440;
        const slack = dep - (nm + wa);
        if (slack < -1) continue;
        all.push({ id: `${k.A}|${k.B}|${c.d}|${c.a}`, k, c, a, b, wa, wb, dep, arr, eta: arr + wb, slack });
      }
    }
    // 同一個時間到的走法只留最輕鬆的：最晚出門（少等車）、轉車少
    all.sort((x, y) => Math.round(x.eta) - Math.round(y.eta) || (y.dep - y.wa) - (x.dep - x.wa) || x.c.c - y.c.c);
    // 比較晚到的班次，一定要能比較晚出門才有意義
    const opts = []; let latest = -Infinity;
    for (const x of all) { const leave = x.dep - x.wa; if (leave <= latest + 2) continue; latest = leave; opts.push(x); if (opts.length >= 4) break; }
    opts.sort((x, y) => x.dep - y.dep);
    return { opts, date, est, late: !opts.length };
  };

  // ============================================================
  //  畫面
  // ============================================================
  const page = $("nav"); if (!page) return;
  const body = $("navbody");
  body.innerHTML = `
    <p class="navst" id="navst">讀取離線地圖中…</p>
    <div id="navpick"></div>
    <!-- 導航中：全螢幕地圖、上方轉彎提示、下方可以拉開的資訊卡 -->
    <div id="navgo" class="navfull" hidden>
      <div class="navmap" id="navmap">
        <canvas id="navcv" aria-label="導航地圖"></canvas>
        <div class="navctl">
          <button type="button" data-nme aria-label="回到我的位置" title="回到我的位置">📍</button>
          <button type="button" data-ncomp aria-label="指南針：地圖跟著我轉" title="指南針">🧭</button>
          <button type="button" data-nzoom="1" aria-label="放大">＋</button>
          <button type="button" data-nzoom="-1" aria-label="縮小">－</button>
        </div>
      </div>
      <div class="navban" id="navban" role="status" aria-live="polite"></div>
      <div class="navsheet" id="navsheet">
        <button type="button" class="navgrab" data-nsheet aria-label="展開或收起詳細資訊"><i></i></button>
        <div id="navsum"></div>
        <div class="navmore" id="navinfo"></div>
      </div>
    </div>
    <p class="note" id="navfoot">地圖資料 © OpenStreetMap 貢獻者・班次來自 SBB 時刻表。班次是事先存好的，誤點或改月台要有網路時用 SBB App 確認。</p>`;
  const cv = $("navcv"), map = $("navmap");

  // ---------- 狀態 ----------
  let dest = null, plan = null, riding = null, manual = null, me = null, heading = null, pickId = null, lastPlan = 0;
  const view = { x: gx(8.3), y: gy(47.05), s: 1.2, rot: 0, follow: true, headUp: false };
  const here = () => (me && me.acc < 2000 ? me : manual);

  // ---------- 選目的地 ----------
  const todayPlaces = date => {
    const day = T.days.find(d => d.date === date), out = [];
    for (const it of day?.items || []) { if (!it.map) continue; const p = resolve(it.map)?.place; if (p && !out.includes(p)) out.push(p); }
    return out;
  };
  const stayOf = date => D.places.find(p => p.k === "stay" && date >= p.from && date < p.to) || D.places.filter(p => p.k === "stay").pop();
  const item = p => {
    const o = here();
    const sub = [KIND[p.k] || "", o ? `離你 ${fmtD(llD(o, p))}` : "", p.ap ? "位置是大概的" : ""].filter(Boolean).join("・");
    return `<button type="button" class="navit" data-np="${p.id}"><i>${ICON[p.k] || "📍"}</i><span><b>${esc(p.n)}</b><small>${esc(sub)}</small></span></button>`;
  };
  const drawPick = (q = "") => {
    $("navgo").hidden = true; $("navpick").hidden = false;
    const date = tripDay(), notYet = tKey() < T.start;
    const stay = stayOf(date);
    const seq = todayPlaces(date).filter(p => p !== stay);
    const sts = D.places.filter(p => p.k === "station" && p.days.includes(date));
    const recs = D.places.filter(p => ["do", "eat", "buy", "dine"].includes(p.k) && p.days.includes(date) && !seq.includes(p));
    // 人不在瑞士（例如出發前在台灣）：給一個示範目的地，可以先練習怎麼用
    const o = here(), demo = o && !inSwiss(o) ? `<div class="navgrp"><h4>🧪 先試試看（要有網路）</h4><div class="navlist">
      ${DEMOS.map((p, i) => [p, i, llD(o, p)]).sort((a, b) => a[2] - b[2]).map(([p, i, d]) => `<button type="button" class="navit" data-ndemo="${i}"><i>${p.e}</i><span><b>${esc(p.n)}</b><small>從你現在的位置過去・離你 ${fmtD(d)}${d > 4000 ? "・太遠只能看方向" : ""}</small></span></button>`).join("")}</div>
      <p class="note">你現在不在瑞士。按上面的地點，會用網路下載附近的街道，示範導航怎麼用。選離你 4 公里內的，才會畫出走路路線。</p></div>` : "";
    const grp = (h, list) => list.length ? `<div class="navgrp"><h4>${h}</h4><div class="navlist">${list.map(item).join("")}</div></div>` : "";
    $("navpick").innerHTML = `
      <div class="navsearch"><input type="search" id="navq" placeholder="搜尋地點，例如 Zermatt、車站、餐廳名字" value="${esc(q)}" aria-label="搜尋地點"></div>
      <div id="navres"></div>
      <div id="navgrps">
        ${demo}
        ${notYet ? `<p class="note">旅行還沒開始，先顯示 ${md(date)} 的地點。旅行時會自動顯示當天的。</p>` : ""}
        ${stay ? grp("🏠 回住宿", [stay]) : ""}
        ${grp(`📅 ${md(date)} 的行程`, seq)}
        ${grp("🚉 今天會用到的車站", sts)}
        ${grp("🎯 附近推薦（做、吃、買、餐廳）", recs)}
      </div>`;
    if (q) search(q);
  };
  const search = q => {
    const k = norm(q), res = $("navres"), grps = $("navgrps");
    if (!k) { res.innerHTML = ""; grps.hidden = false; return; }
    grps.hidden = true;
    const hit = D.places.filter(p => norm(p.n + " " + p.q.join(" ")).includes(k)).slice(0, 40);
    res.innerHTML = hit.length ? `<div class="navlist">${hit.map(item).join("")}</div>` : `<p class="note">離線地圖裡沒有「${esc(q)}」。可以換個字搜尋，或選上面的地點。</p>`;
  };
  // 地名／座標 → 地點
  const resolve = (q, name) => {
    const s = String(q || "").trim(), k = norm(s);
    const m = /^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/.exec(s);
    let p = D.qmap.get(k);
    if (!p && m) {
      const lat = +m[1], lon = +m[2];
      const close = D.places.filter(x => dist(lat, lon, x.lat, x.lon) < 25)[0];
      return close && !name ? { place: close } : { n: name || "選的地點", lat, lon, k: "pin" };
    }
    if (!p && k.length >= 4) p = D.places.find(x => x.q.some(y => { const n2 = norm(y); return n2.length >= 4 && (n2.includes(k) || k.includes(n2)); }));
    return p ? { place: p } : null;
  };

  const setDest = r => {
    const p = r.place;
    dest = p ? { n: p.n, lat: p.lat, lon: p.lon, k: p.k, ap: p.ap, x: p.x, y: p.y } : { n: r.n, lat: r.lat, lon: r.lon, k: r.k || "pin", x: gx(r.lon), y: gy(r.lat) };
    riding = null; pickId = null; lastMode = ""; wcache.clear();
    $("navpick").hidden = true; $("navgo").hidden = false;
    document.body.classList.add("navon");
    view.follow = true;
    resize();
    replan();
    fitStart();
  };
  const fitStart = () => {
    const o = here();
    if (o && llD(o, dest) < 6000) {
      const W = map.clientWidth || 320, H = map.clientHeight || 400;
      view.x = (gx(o.lon) + dest.x) / 2; view.y = (gy(o.lat) + dest.y) / 2;
      view.s = Math.max(0.05, Math.min(2.5, Math.min(W, H) * 0.7 / Math.max(80, Math.hypot(gx(o.lon) - dest.x, gy(o.lat) - dest.y))));
      view.follow = false;
    } else if (!o) { view.x = dest.x; view.y = dest.y; view.s = 1.2; view.follow = false; }
    else { view.follow = true; view.s = Math.max(view.s, 0.8); if (!me) { view.x = gx(o.lon); view.y = gy(o.lat); } }
    draw();
  };

  // ---------- 計畫：走路、搭車、還是只能看方向 ----------
  const replan = () => {
    lastPlan = Date.now();
    if (!dest || !D) return;
    const o = here();
    if (!o) plan = { mode: "wait" };
    else {
      const sd = llD(o, dest);
      if (riding && (llD(o, riding.b) < 400 || nowMin() > riding.arr + 20)) riding = null;
      if (sd < 25) plan = { mode: "done" };
      else if (riding) plan = { mode: "ride", x: riding };
      else {
        const w = walkRoute(o, dest), wmin = w ? w.len / WALK : sd * 1.3 / WALK;
        // 存好的地圖沒有這一帶：有網路就當場下載附近的街道
        const both = D.areas.some(a => inA(a, o) && inA(a, dest));
        if (!w && ((!both && sd <= 4000) || !areaAt(o.lat, o.lon)) && ensureLive(o, dest)) plan = { mode: "fetch", sd };
        else if (w && wmin <= 25) plan = { mode: "walk", w, wmin };
        else {
          const t = transitOpts(o, dest);
          if (t.opts.length) {
            const pick = t.opts.find(x => x.id === pickId) || t.opts.find(x => x.slack >= 2) || t.opts[0];
            pickId = pick.id;
            plan = { mode: "transit", t, pick, wa: walkRoute(o, pick.a), wb: walkRoute(pick.b, dest), w, wmin };
          } else if (w) plan = { mode: "walk", w, wmin, far: true, t };
          else plan = { mode: "arrow", t, sd };
        }
      }
    }
    drawInfo(); draw();
  };

  const legsHTML = (c, a, b, wa, wb) => {
    const li = [];
    li.push(`<li><i>🚶</i><span>走到 <b>${esc(a.n)}</b>（約 ${fmtM(wa)}）</span></li>`);
    for (const l of c.l) {
      if (l.w != null) { li.push(`<li><i>🚶</i><span>在站內／附近走到 ${esc(l.t)}${l.w ? `（約 ${l.w} 分鐘）` : ""}</span></li>`); continue; }
      li.push(`<li><i>🚆</i><span><b>${esc(l.fd)}</b> 從 ${esc(l.f)}${l.fp ? ` <i class="pl">月台 ${esc(l.fp)}</i>` : ""} 搭 <b>${esc(l.k)}</b>${l.to ? `（往 ${esc(l.to)}）` : ""}<br><b>${esc(l.ta)}</b> 在 ${esc(l.t)} 下車${l.tp ? ` <i class="pl">月台 ${esc(l.tp)}</i>` : ""}</span></li>`);
    }
    li.push(`<li><i>🏁</i><span>下車後走到 <b>${esc(dest.n)}</b>（約 ${fmtM(wb)}）</span></li>`);
    return `<ol class="navsteps">${li.join("")}</ol>`;
  };
  const ridesTxt = c => c.l.filter(l => l.w == null).map(l => l.k).join(" → ");
  // ---------- 導航畫面：上方提示、下方摘要、拉開看詳細 ----------
  let sheetOpen = false, lastMode = "", gpsErr = "";
  const SVG = p => `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="${p}"/></svg>`;
  const TURN = {
    "直走": SVG("M24 42V8M12 20 24 8l12 12"),
    "左轉": SVG("M32 42V26q0-8-8-8H10M18 10l-8 8 8 8"),
    "右轉": SVG("M16 42V26q0-8 8-8h14M30 10l8 8-8 8"),
    "靠左走": SVG("M30 42V28L14 12M14 26V12h14"),
    "靠右走": SVG("M18 42V28l16-16M34 26V12H20"),
    "迴轉": SVG("M16 42V18a8 8 0 0 1 16 0v16M24 28l8 8 8-8"),
    "到達": SVG("M14 42V8M14 8h20l-5 7 5 7H14")
  };
  const banner = (icon, big, sub) => `<div class="nbi">${icon}</div><div class="nbt"><b>${big}</b>${sub ? `<span>${sub}</span>` : ""}</div>`;
  const emo = e => `<span class="nbe">${e}</span>`;
  const stat = (v, u) => `<div class="nst"><b>${esc(v)}</b><small>${esc(u)}</small></div>`;
  const dParts = m => m < 1000 ? [String(Math.max(10, Math.round(m / 10) * 10)), "公尺"] : [(m / 1000).toFixed(1), "公里"];
  const drawInfo = () => {
    if (!dest) return;
    const o = here(), mode = plan?.mode || "wait", now = nowMin();
    if (mode !== lastMode) { sheetOpen = ["transit", "wait", "arrow"].includes(mode); lastMode = mode; }
    const gps = me ? `GPS ±${Math.round(me.acc)} 公尺` : manual ? `用你選的位置：${esc(manual.n)}` : gpsErr || "📡 定位中…";
    let ban = "", sum = "", more = "";
    if (mode === "wait") {
      const date = tripDay(), list = [stayOf(date), ...todayPlaces(date)].filter((p, i, a) => p && a.indexOf(p) === i).slice(0, 8);
      ban = banner(emo("📡"), "正在找你的位置", "到戶外比較快，GPS 不用網路");
      sum = `<div class="nst wide"><b>等待定位</b><small>或在下面選你現在在哪</small></div>`;
      more = `<p class="note">要允許網站使用定位。在室內或車站裡可能要等一下。</p>
        <h4>選你現在在哪：</h4><div class="navlist">${list.map(p => `<button type="button" class="navit" data-nfrom="${p.id}"><i>${ICON[p.k] || "📍"}</i><span><b>${esc(p.n)}</b></span></button>`).join("")}</div>`;
    } else if (mode === "fetch") {
      ban = banner(emo("⬇️"), "下載附近的街道中…", "這裡不在存好的離線地圖裡，用網路抓一下");
      sum = stat(...dParts(plan.sd)) + `<div class="nst wide"><b>請稍等</b><small>大約幾秒鐘</small></div>`;
      more = `<p class="note">存好的離線地圖只有瑞士行程會去的地方。其他地方有網路時，會當場下載附近的街道來帶路。</p>`;
    } else if (mode === "done") {
      ban = banner(TURN["到達"], "已到達", esc(dest.n));
      sum = stat(hm(now), "抵達") + stat("🎉", "玩得開心");
      more = `<p>${esc(dest.n)} 就在附近，看一下四周的招牌。</p>`;
    } else if (mode === "walk") {
      const pr = progress(plan.w, o), min = pr.rem / WALK, t = pr.turn;
      ban = pr.rem < 40 ? banner(TURN["到達"], "快到了", esc(dest.n))
        : t ? banner(TURN[t.dir] || TURN["直走"], fmtD(t.d), `${t.dir}${t.nm ? `，進入 ${esc(t.nm)}` : ""}`)
        : banner(TURN["直走"], fmtD(pr.rem), `沿著藍線走到 ${esc(dest.n)}`);
      sum = stat(hm(now + min), "抵達") + stat(String(Math.max(1, Math.round(min))), "分鐘") + stat(...dParts(pr.rem));
      more = `${plan.far ? `<p class="note">走路比較遠，而且沒有存到這段的班次。${inSwiss(o) ? "有網路時可以用 SBB App 查公車。" : "可以考慮搭公車或計程車。"}</p>` : ""}
        ${areaAt(o.lat, o.lon)?.live ? `<p class="note">這一帶的街道是剛剛用網路下載的，沒有存在手機裡。</p>` : ""}
        ${dest.ap ? `<p class="note">⚠️ 這個地點的位置是大概的（城鎮中心），快到時看一下路標。</p>` : ""}
        <p class="note">🚶 走路速度用每分鐘約 75 公尺估算，帶著長輩小孩慢慢走也來得及。</p>`;
    } else if (mode === "transit") {
      const { t, pick } = plan, l0 = pick.c.l.find(l => l.w == null) || {};
      ban = banner(emo("🚆"), `${esc(pick.c.d)} 搭 ${esc(l0.k || "")}`, `${esc(pick.a.n)}${l0.fp ? `・月台 ${esc(l0.fp)}` : ""}・${pick.slack < 2 ? "要快一點！" : `還有 ${Math.round(pick.slack)} 分鐘`}`);
      sum = stat(hm(pick.eta), "抵達") + stat(String(Math.max(1, Math.round(pick.eta - now))), "分鐘") + (pick.c.c ? stat(String(pick.c.c), "次轉車") : stat("直達", "不用轉車"));
      more = `<p class="note">${t.est ? `今天沒有存到這段班次，用 ${md(t.date)} 的時刻表估計，可能不同` : `${md(t.date)} 的班次`}${plan.w ? `・全程走路要 ${fmtM(plan.wmin)}` : ""}</p>
        <div class="navopts">${t.opts.map(x => `<button type="button" class="navopt ${x.id === pick.id ? "on" : ""}" data-nopt="${esc(x.id)}">
          <b>${x.c.d} → ${hm(x.eta)} 到</b>
          <small>${esc(ridesTxt(x.c))}${x.c.c ? `・轉 ${x.c.c} 次` : "・直達"}</small>
          <em class="${x.slack < 2 ? "hurry" : ""}">${x.slack < 2 ? "要快一點" : `走到車站約 ${fmtM(x.wa)}，還有 ${Math.round(x.slack)} 分鐘`}</em>
        </button>`).join("")}</div>
        ${legsHTML(pick.c, pick.a, pick.b, pick.wa, pick.wb)}
        <button type="button" class="btn big" data-nride>🚆 我上車了</button>
        <p class="note">地圖上的藍線是走到 ${esc(pick.a.n)} 的路，紫色虛線是搭車。</p>`;
    } else if (mode === "ride") {
      const x = plan.x, legs = x.c.l.filter(l => l.w == null);
      const i = Math.max(0, legs.findIndex(l => toMin(l.ta) >= now)), nx = legs[i] || legs[legs.length - 1], nn = legs[i + 1];
      ban = banner(emo("🚆"), `${esc(nx.ta)} ${esc(nx.t)} 下車`, nn ? `轉 ${esc(nn.k)}${nn.fp ? `・月台 ${esc(nn.fp)}` : ""}・${esc(nn.fd)} 開` : `下車後走約 ${fmtM(x.wb)} 到目的地`);
      sum = stat(hm(x.eta), "抵達") + stat(String(Math.max(0, Math.round(x.eta - now))), "分鐘") + stat(...dParts(o ? llD(o, dest) : 0));
      more = `${legsHTML(x.c, x.a, x.b, x.wa, x.wb)}
        <button type="button" class="btn big" data-nleave>我下車了</button>
        <p class="note">靠近 ${esc(x.b.n)} 時會自動換成走路路線。</p>`;
    } else if (mode === "arrow") {
      ban = banner(`<svg class="nbarrow" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 40 42 24 33 8 42Z"/></svg>`, `直線 ${fmtD(plan.sd)}`, heading != null ? "手機朝前，跟著箭頭走" : "北方朝上・按 🧭 打開指南針");
      sum = stat(...dParts(plan.sd)) + `<div class="nst wide"><b>看方向走</b><small>這裡沒有路線</small></div>`;
      more = `<p class="note">${plan.t?.late ? "今天存好的班次都已經開走了。" : "沒有存到從這附近到目的地的班次。"}
        ${inSwiss(o) ? `${areaAt(o.lat, o.lon) ? "" : "你現在的位置也沒有存街道地圖（例如在火車上）。"}有網路時可以用 SBB App 查，或叫計程車。` : "目的地離你太遠，走路不適合，箭頭指的是直線方向。"}</p>
        <a class="btn ghost" href="#days">看今天的行程和車票卡</a>`;
    }
    $("navban").innerHTML = ban;
    $("navsum").innerHTML = `<div class="nsrow" data-nsheet>${sum}<button type="button" class="nend" data-nend>結束</button></div><p class="nto">前往 <b>${esc(dest.n)}</b>・${gps}</p>`;
    $("navinfo").innerHTML = `<div class="navcard">${more}</div>
      ${navigator.onLine !== false ? `<p class="navg"><a href="https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lon}" target="_blank" rel="noopener">有網路時也可以改用 Google 地圖 ↗</a></p>` : ""}
      <p class="note">地圖資料 © OpenStreetMap 貢獻者・班次來自 SBB 時刻表，是事先存好的；誤點或改月台要有網路時用 SBB App 確認。</p>`;
    $("navsheet").classList.toggle("open", sheetOpen);
    updArrow();
  };
  const bearing = (o, d) => Math.atan2(gx(d.lon) - gx(o.lon), gy(d.lat) - gy(o.lat)) / RAD;
  const updArrow = () => {
    const el = document.querySelector("#navban .nbarrow"), o = here();
    if (!el || !o || !dest) return;
    const b = bearing(o, dest), rel = heading != null ? b - heading : b;
    el.style.transform = `rotate(${rel}deg)`;
  };
  const endNav = () => {
    dest = null; plan = null; riding = null; lastMode = "";
    document.body.classList.remove("navon");
    drawPick();
    scrollTo(0, 0);
  };

  // ---------- 地圖 ----------
  let raf = 0;
  const draw = () => { if (!raf) raf = requestAnimationFrame(render); };
  const PAL = {
    light: { bg: "#efe9df", water: "#a9cfe0", cas: "#cbbfae", major: "#f6d08d", minor: "#ffffff", ped: "#f1e6f3", foot: "#b0806b", rail: "#777", air: "#555", text: "#2f3a44", halo: "rgba(255,255,255,.92)", route: "#1f6fe0", stop: "#17324d", dest: "#d23a2c" },
    dark: { bg: "#18222d", water: "#1f4057", cas: "#0d141b", major: "#7a6236", minor: "#3c4a59", ped: "#4a3d55", foot: "#9a7a68", rail: "#8a8f96", air: "#a0a0a0", text: "#e3e9ee", halo: "rgba(10,16,22,.9)", route: "#5aa2ff", stop: "#9cc3ea", dest: "#ff7a68" }
  };
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; };
  const RW = [9, 7, 5.5, 5, 1.6, 1.6]; // 各類道路寬度（公尺）
  const paths = a => {
    if (a.P) return a.P;
    const roads = Array.from({ length: 6 }, () => new Path2D());
    for (const w of a.W) { const p = roads[w.c], ix = w.ix; p.moveTo(a.x[ix[0]], a.y[ix[0]]); for (let i = 1; i < ix.length; i++) p.lineTo(a.x[ix[i]], a.y[ix[i]]); }
    const pl = (list, close) => { const p = new Path2D(); for (const o of list) { p.moveTo(o[0], o[1]); for (let i = 2; i < o.length; i += 2) p.lineTo(o[i], o[i + 1]); if (close) p.closePath(); } return p; };
    return (a.P = { roads, rail: pl(a.L.rail), air: pl(a.L.air), river: pl(a.L.river), water: pl(a.L.water, true) });
  };
  const toS = (x, y, W, H) => { const c = Math.cos(view.rot), s = Math.sin(view.rot), dx = x - view.x, dy = y - view.y; return [W / 2 + view.s * (dx * c - dy * s), H / 2 - view.s * (dx * s + dy * c)]; };
  const toW = (sx, sy) => { const W = map.clientWidth, H = map.clientHeight, c = Math.cos(view.rot), s = Math.sin(view.rot), rx = (sx - W / 2) / view.s, ry = -(sy - H / 2) / view.s; return [view.x + rx * c + ry * s, view.y - rx * s + ry * c]; };
  const render = () => {
    raf = 0;
    if (!D || $("navgo").hidden) return;
    const ctx = cv.getContext("2d"), dpr = devicePixelRatio || 1, W = cv.width / dpr, H = cv.height / dpr;
    if (!W || !H) return;
    const P = isDark() ? PAL.dark : PAL.light, s = view.s;
    if (view.follow && me) { view.x = gx(me.lon); view.y = gy(me.lat); }
    view.rot = view.headUp && heading != null ? heading * RAD : 0;
    const c = Math.cos(view.rot), sn = Math.sin(view.rot);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H);
    const rv = Math.hypot(W, H) / 2 / s;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const a of D.areas) {
      if (a.gb[2] < view.x - rv || a.gb[0] > view.x + rv || a.gb[3] < view.y - rv || a.gb[1] > view.y + rv) continue;
      const p = paths(a), lx = view.x - a.ox, ly = view.y - a.oy;
      const A = s * c, B = -s * sn, C = -s * sn, Dd = -s * c;
      ctx.setTransform(dpr * A, dpr * B, dpr * C, dpr * Dd, dpr * (W / 2 - (A * lx + C * ly)), dpr * (H / 2 - (B * lx + Dd * ly)));
      const st = (path, color, px, dash) => { ctx.strokeStyle = color; ctx.lineWidth = px / s; ctx.setLineDash(dash ? dash.map(v => v / s) : []); ctx.stroke(path); };
      ctx.fillStyle = P.water; ctx.fill(p.water);
      st(p.river, P.water, Math.max(3, 12 * s));
      if (s > 0.25) { st(p.roads[4], P.foot, Math.max(1.2, RW[4] * s), [3, 3]); st(p.roads[5], P.foot, Math.max(1.6, RW[5] * s), [1.5, 2]); }
      for (let k = 3; k >= 0; k--) if (k < 2 || s > 0.18) st(p.roads[k], P.cas, Math.max(k < 2 ? 2.2 : 1.6, RW[k] * s) + 1.6);
      for (let k = 3; k >= 0; k--) if (k < 2 || s > 0.18) st(p.roads[k], k === 0 ? P.major : k === 3 ? P.ped : P.minor, Math.max(k < 2 ? 1.6 : 1, RW[k] * s));
      st(p.rail, P.rail, 2.2, [7, 4]);
      st(p.air, P.air, 1.5, [2, 3]);
    }
    ctx.setLineDash([]);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const S2 = (x, y) => toS(x, y, W, H);
    const text = (t, x, y, size, color, bold) => { ctx.font = `${bold ? 700 : 500} ${size}px "Noto Sans TC",system-ui,sans-serif`; ctx.lineWidth = 3.5; ctx.strokeStyle = P.halo; ctx.strokeText(t, x, y); ctx.fillStyle = color; ctx.fillText(t, x, y); };
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // 街名
    const taken = [];
    const free = (x, y, w, h) => { for (const r of taken) if (Math.abs(r[0] - x) < (r[2] + w) / 2 && Math.abs(r[1] - y) < (r[3] + h) / 2) return false; taken.push([x, y, w, h]); return true; };
    if (s >= 1.1) {
      let n = 0;
      ctx.font = `500 12px "Noto Sans TC",system-ui,sans-serif`;
      for (const a of D.areas) {
        if (a.gb[2] < view.x - rv || a.gb[0] > view.x + rv || a.gb[3] < view.y - rv || a.gb[1] > view.y + rv) continue;
        for (const L of a.labels) {
          if (n > 50) break;
          const [x1, y1] = S2(L.x1, L.y1), [x2, y2] = S2(L.x2, L.y2), mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          if (mx < 0 || my < 0 || mx > W || my > H) continue;
          const len = Math.hypot(x2 - x1, y2 - y1), tw = ctx.measureText(L.t).width;
          if (len < tw + 16 || !free(mx, my, Math.max(tw, 30), Math.max(tw, 30) * 0.5)) continue;
          let ang = Math.atan2(y2 - y1, x2 - x1); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
          ctx.save(); ctx.translate(mx, my); ctx.rotate(ang); text(L.t, 0, 0, 12, P.text); ctx.restore(); n++;
        }
      }
    }
    // 路線
    const line = (pts, color, w, dash) => { if (!pts || pts.length < 2) return; ctx.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = S2(x, y); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.setLineDash(dash || []); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(); ctx.setLineDash([]); };
    const route = pts => { line(pts, P.halo, 9); line(pts, P.route, 5.5); };
    const o = here();
    if (plan?.mode === "walk") route(plan.w.pts);
    if (plan?.mode === "transit") {
      const { pick, wa, wb } = plan;
      if (wa) route(wa.pts); else if (o) line([[gx(o.lon), gy(o.lat)], [pick.a.x, pick.a.y]], P.route, 3, [6, 6]);
      line([[pick.a.x, pick.a.y], [pick.b.x, pick.b.y]], "#8b5cf6", 4, [10, 8]);
      if (wb) { line(wb.pts, P.halo, 7); line(wb.pts, P.route, 3.5, [2, 6]); }
    }
    if (plan?.mode === "ride" || plan?.mode === "arrow") { if (o) line([[gx(o.lon), gy(o.lat)], [dest.x, dest.y]], P.route, 3, [6, 8]); }
    // 車站
    if (s >= 0.08) {
      for (const st of Object.values(D.stops)) {
        const [x, y] = S2(st.x, st.y); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
        ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fillStyle = P.stop; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = P.halo; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fillStyle = "#fff"; ctx.fill();
        if (s >= 0.35 && free(x, y - 15, ctx.measureText(st.n).width + 8, 16)) text(st.n, x, y - 15, 12, P.stop, true);
      }
    }
    // 目的地
    if (dest) {
      const [x, y] = S2(dest.x, dest.y);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - 14, y - 18, x - 11, y - 34, x, y - 34); ctx.bezierCurveTo(x + 11, y - 34, x + 14, y - 18, x, y); ctx.fillStyle = P.dest; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y - 23, 4.5, 0, 7); ctx.fillStyle = "#fff"; ctx.fill();
      text(dest.n, x, y - 46, 14, P.dest, true);
    }
    // 我
    if (o) {
      const [x, y] = S2(gx(o.lon), gy(o.lat));
      if (me && o === me) { ctx.beginPath(); ctx.arc(x, y, Math.max(10, me.acc * s), 0, 7); ctx.fillStyle = "rgba(31,111,224,.13)"; ctx.fill(); }
      if (heading != null && o === me) {
        const a = heading * RAD - view.rot - Math.PI / 2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 34, a - 0.45, a + 0.45); ctx.closePath();
        const g = ctx.createRadialGradient(x, y, 4, x, y, 34); g.addColorStop(0, "rgba(31,111,224,.55)"); g.addColorStop(1, "rgba(31,111,224,0)"); ctx.fillStyle = g; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fillStyle = "#fff"; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, 6.5, 0, 7); ctx.fillStyle = o === me ? "#1f6fe0" : "#888"; ctx.fill();
    }
    // 北方
    if (view.rot) { ctx.save(); ctx.translate(28, 28); ctx.rotate(-view.rot); ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(7, 8); ctx.lineTo(0, 3); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fillStyle = "#d23a2c"; ctx.fill(); ctx.restore(); text("北", 28, 50, 12, P.text, true); }
  };
  const resize = () => {
    const dpr = devicePixelRatio || 1, w = map.clientWidth, h = map.clientHeight;
    if (!w || !h) return;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); draw();
  };
  if (window.ResizeObserver) new ResizeObserver(resize).observe(map); else addEventListener("resize", resize);

  // ---------- 手勢：拖曳、雙指縮放、滾輪 ----------
  const ptr = new Map(); let pinch = null;
  const zoomAt = (f, sx, sy) => {
    const before = toW(sx, sy);
    view.s = Math.max(0.02, Math.min(8, view.s * f));
    const after = toW(sx, sy);
    view.x += before[0] - after[0]; view.y += before[1] - after[1];
    draw();
  };
  const panBy = (dx, dy) => { const c = Math.cos(view.rot), s = Math.sin(view.rot), rx = dx / view.s, ry = -dy / view.s; view.x -= rx * c + ry * s; view.y -= -rx * s + ry * c; view.follow = false; draw(); };
  cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.offsetX, e.offsetY]); if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: view.s }; } });
  cv.addEventListener("pointermove", e => {
    const old = ptr.get(e.pointerId); if (!old) return;
    const now = [e.offsetX, e.offsetY]; ptr.set(e.pointerId, now);
    if (ptr.size === 1) panBy(now[0] - old[0], now[1] - old[1]);
    else if (ptr.size === 2 && pinch) {
      const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      panBy((now[0] - old[0]) / 2, (now[1] - old[1]) / 2);
      zoomAt((pinch.s * d / pinch.d) / view.s, mx, my);
    }
  });
  const up = e => { ptr.delete(e.pointerId); if (ptr.size < 2) pinch = null; };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); }, { passive: false });
  cv.addEventListener("dblclick", e => zoomAt(2, e.offsetX, e.offsetY));

  // ---------- GPS 和指南針 ----------
  let watch = null, timer = null;
  const onPos = p => {
    const first = !me;
    me = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy || 50 };
    if (!dest) { if (first && D && !$("navpick").hidden) drawPick($("navq")?.value || ""); return; }
    if (first) { replan(); fitStart(); return; }
    const r = plan?.mode === "walk" ? plan.w : plan?.mode === "transit" ? plan.wa : null;
    const off = r ? progress(r, me).off : 0;
    if ((r && off > Math.max(40, me.acc) && Date.now() - lastPlan > 4000) || Date.now() - lastPlan > 20000 || plan?.mode === "wait" || plan?.mode === "ride") replan();
    else { drawInfo(); draw(); }
  };
  const startGPS = () => {
    if (watch != null || !navigator.geolocation) return;
    watch = navigator.geolocation.watchPosition(onPos, err => { if (err.code === 1) { gpsErr = "沒有定位權限：請在手機設定允許網站使用位置"; drawInfo(); } }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  };
  const stopGPS = () => { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; };
  let compOn = false, gotHead = false;
  const onOri = e => {
    let h = e.webkitCompassHeading;
    if (h == null && e.absolute && e.alpha != null) h = 360 - e.alpha;
    if (h == null || isNaN(h)) return;
    h = (h + (screen.orientation?.angle || 0) + 360) % 360;
    gotHead = true;
    if (heading == null) heading = h; else { let d = h - heading; if (d > 180) d -= 360; if (d < -180) d += 360; heading = (heading + d * 0.3 + 360) % 360; }
    updArrow(); draw();
  };
  const startCompass = async ask => {
    if (compOn) return true;
    try {
      if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
        if (!ask) return false;
        if (await DeviceOrientationEvent.requestPermission() !== "granted") { toast("沒有開啟指南針權限"); return false; }
      }
    } catch { return false; }
    addEventListener("deviceorientationabsolute", onOri); addEventListener("deviceorientation", onOri);
    compOn = true; return true;
  };
  const stopCompass = () => { removeEventListener("deviceorientationabsolute", onOri); removeEventListener("deviceorientation", onOri); compOn = false; };

  // ---------- 按鈕 ----------
  body.addEventListener("input", e => { if (e.target.id === "navq") search(e.target.value); });
  body.addEventListener("click", async e => {
    const t = e.target.closest("button, [data-nsheet]"); if (!t) return;
    const ds = t.dataset;
    if (ds.np) { const p = D.places.find(x => x.id === ds.np); if (p) setDest({ place: p }); }
    else if (ds.ndemo != null) setDest(DEMOS[+ds.ndemo] || DEMOS[0]);
    else if (ds.nend != null) endNav();
    else if (ds.nsheet != null) { sheetOpen = !sheetOpen; $("navsheet").classList.toggle("open", sheetOpen); }
    else if (ds.nfrom) { const p = D.places.find(x => x.id === ds.nfrom); manual = p ? { lat: p.lat, lon: p.lon, n: p.n } : null; replan(); fitStart(); }
    else if (ds.nopt) { pickId = ds.nopt; replan(); }
    else if (ds.nride != null && plan?.mode === "transit") { riding = plan.pick; replan(); toast("祝一路順風！快到站時記得準備下車"); }
    else if (ds.nleave != null) { riding = null; replan(); }
    else if (ds.nme != null) { if (!here()) { toast("還沒拿到你的位置"); return; } view.follow = true; if (view.s < 0.6) view.s = 1.4; if (!me && manual) { view.x = gx(manual.lon); view.y = gy(manual.lat); } draw(); }
    else if (ds.ncomp != null) {
      if (!(await startCompass(true))) return;
      view.headUp = !view.headUp; t.classList.toggle("on", view.headUp);
      if (view.headUp) { view.follow = true; setTimeout(() => { if (!gotHead) toast("這支手機讀不到指南針，地圖維持北方朝上"); }, 3000); }
      draw();
    }
    else if (ds.nzoom) zoomAt(ds.nzoom === "1" ? 1.6 : 1 / 1.6, map.clientWidth / 2, map.clientHeight / 2);
  });

  // ---------- 給其他頁面用：NAV.go("地名或 緯度,經度") ----------
  // gurl：導航資料還沒讀好時被接手的 Google 地圖連結；收錄不到時給一個按鈕改開 Google
  const gBtn = (q, gurl) => gurl && navigator.onLine !== false
    ? `<p class="note">離線地圖裡沒有「${esc(name4(q))}」。</p><a class="btn" href="${esc(gurl)}" target="_blank" rel="noopener">改用 Google 地圖開</a>` : "";
  const name4 = q => /^-?\d{1,2}\.\d+\s*,/.test(q) ? "這個地點" : q;
  const go = async (q, name, gurl) => {
    document.querySelectorAll(".sheet").forEach(s => { s.hidden = true; });
    if (location.hash !== "#nav") location.hash = "#nav";
    try { await load(); } catch { $("navpick").hidden = false; $("navgo").hidden = true; $("navpick").innerHTML = gBtn(name || q, gurl); return; }
    const r = q ? resolve(q, name) : null;
    if (r && (!gurl || r.place || areaAt(r.lat, r.lon))) setDest(r);
    else {
      dest = null; drawPick(gurl ? "" : q || "");
      if (gurl) $("navpick").insertAdjacentHTML("afterbegin", `<div class="navgrp">${gBtn(name || q, gurl)}</div>`);
      else if (q) toast("離線地圖裡沒有這個地點，可以從清單選");
    }
  };
  // _t：給自動測試用（模擬定位、檢查路線）
  window.NAV = { go, _t: { load, resolve, walkRoute, transitOpts, progress, live, get plan() { return plan; }, setMe: (lat, lon, acc = 10) => onPos({ coords: { latitude: lat, longitude: lon, accuracy: acc } }) } };
  // 這個地點有沒有收在導航資料裡（有名字對得上的地點，或座標落在有街道地圖的區域）
  const covered = (q, name) => { if (!D || !q) return false; const r = resolve(q, name); return !!r && (!!r.place || !!areaAt(r.lat, r.lon)); };
  const gmapDir = q => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
  // 導航一律先用網站內建的導航，收錄不到的地方才開 Google 地圖：
  //  ・[data-nav] 按鈕、Google 地圖的「路線」連結（/maps/dir）：有收錄就用內建導航
  //  ・Google 地圖的「搜尋／看評價」連結（/maps/search）：有網路時照常開 Google，沒網路才改用內建導航
  //  ・沒網路時，收錄不到也開內建導航的清單（Google 地圖反正打不開）
  document.addEventListener("click", e => {
    const offline = navigator.onLine === false;
    const b = e.target.closest?.("[data-nav]");
    if (b && !page.contains(b)) {
      const q = b.dataset.nav, name = b.dataset.navName, isA = b.tagName === "A";
      e.preventDefault(); e.stopPropagation();
      if (D && !offline && !covered(q, name)) { open(isA ? b.href : gmapDir(q), "_blank", "noopener"); return; }
      // 導航資料還沒讀好：先開導航頁等資料，收錄不到再給「改用 Google 地圖」按鈕
      go(q, name, !D && !offline ? (isA ? b.href : gmapDir(q)) : undefined); return;
    }
    const a = e.target.closest?.('a[href*="google.com/maps"]');
    if (!a || page.contains(a)) return;
    let q = null, isDir = false;
    try {
      const u = new URL(a.href);
      isDir = u.pathname.startsWith("/maps/dir");
      q = u.searchParams.get("destination") || u.searchParams.get("query");
      if (!q) { const m = /\/maps\/search\/([^/@]+)/.exec(u.pathname); if (m) q = decodeURIComponent(m[1].replace(/\+/g, " ")); }
    } catch {}
    if (!q) return;
    if (!offline) {
      // 有網路：只接手「路線」連結，而且要收錄得到（資料還沒讀好就先接手，收錄不到再給 Google 按鈕）
      if (!isDir || (D && !covered(q))) return;
    }
    e.preventDefault(); e.stopPropagation();
    if (offline) toast("沒有網路，改用離線導航");
    go(q, null, !D && !offline ? a.href : undefined);
  }, true);
  // 網站打開後馬上在背景把導航資料讀好，按導航按鈕時才能直接判斷有沒有收錄
  setTimeout(() => load().catch(() => {}), 500);

  // ---------- 進出這一頁 ----------
  const status = async () => {
    let txt = "";
    try {
      const m = await caches.match("nav.enc");
      if (m) { const n = +m.headers.get("content-length") || (await m.blob()).size; txt = `✓ 離線地圖已存在這支手機（${(n / 1048576).toFixed(1)} MB），沒有網路也能用`; }
    } catch {}
    if (!txt) txt = location.protocol === "https:" ? "離線地圖下載中：請在有網路時打開網站一次，等這行變成 ✓" : "離線地圖（本機測試版）";
    $("navst").textContent = txt + (D?.updated ? `・班次 ${D.updated} 查詢` : "");
  };
  const onShow = () => {
    if (location.hash === "#nav") {
      load().then(() => {
        status();
        if (dest) { $("navgo").hidden = false; document.body.classList.add("navon"); resize(); replan(); }
        else if ($("navpick").innerHTML === "") drawPick();
      }).catch(err => {
        $("navst").textContent = err?.message === "old"
          ? "這支手機的瀏覽器太舊，打不開離線地圖（iPhone 要 iOS 16.4 以上）。"
          : "離線地圖還沒下載好：請在有網路時再打開這一頁一次。";
      });
      startGPS(); startCompass(false);
      clearInterval(timer); timer = setInterval(() => { if (dest) replan(); }, 30000);
    } else { stopGPS(); stopCompass(); clearInterval(timer); document.body.classList.remove("navon"); }
  };
  addEventListener("hashchange", onShow);
  onShow();
})();
