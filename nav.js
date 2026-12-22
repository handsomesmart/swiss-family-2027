// ============================================================
//  離線導航：沒有網路也能看街道地圖、找走路路線、查事先存好的班次
//   ・資料：nav/<雜湊>.enc（打包時分區加密，和行程資料同一組密碼）；本機測試版讀 nav-data.bin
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
  // 時間：瑞士的地點用瑞士時間；在台灣示範時用手機本地時間（不然會差 7 小時）
  const localNow = () => { const n = new Date(); return { key: keyOf(n), min: n.getHours() * 60 + n.getMinutes(), dow: n.getDay() }; };
  const swissNow = () => (S.swissNow ? S.swissNow() : localNow());
  const clockFor = (o, d) => ((o && inSwiss(o)) || (d && inSwiss(d)) ? swissNow() : localNow());
  const toMin = t => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
  const hm = m => { m = Math.round(m); return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(((m % 60) + 60) % 60).padStart(2, "0")}`; };
  const norm = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const fmtD = m => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} 公尺` : `${(m / 1000).toFixed(1)} 公里`;
  const fmtM = m => `${Math.max(1, Math.round(m))} 分鐘`; // 四捨五入，至少 1 分鐘
  // 手機的時區和瑞士不一樣嗎（同一個時間點比較，不會剛好跨分鐘）
  let tzC = null;
  const tzDiff = () => {
    if (tzC && Date.now() - tzC.at < 60000) return tzC.v;
    let v = false;
    try {
      const d = new Date(), f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
      const g = t => +f.find(p => p.type === t).value;
      v = g("day") !== d.getDate() || g("hour") !== d.getHours() || g("minute") !== d.getMinutes();
    } catch {}
    tzC = { at: Date.now(), v }; return v;
  };
  // Swiss Travel Pass 的效期：trip-data.js 待辦「買 Swiss Travel Pass（15 天）」寫連續 15 天、2/2 用到 2/16
  const PASS_DAYS = ["2027-02-02", "2027-02-16"];
  // Pass 通常免費的車種：一般火車、市區電車、公車、湖船（登山鐵路、纜車、景觀列車常常只有折扣或要訂位）
  const FREE_CAT = new Set(["IC", "IR", "RE", "R", "S", "EC", "ICE", "T", "B", "BAT"]);
  const catOf = l => String(l.k || l.cat || "").trim().split(/\s+/)[0].toUpperCase();
  const ICON = { stay: "🏠", station: "🚉", item: "📍", town: "🏘️", do: "🎯", eat: "🍴", buy: "🎁", dine: "🍽️", pin: "📍", wc: "🚻" };
  const KIND = { stay: "住宿", station: "車站", item: "行程", town: "城鎮", do: "推薦做", eat: "推薦吃", buy: "伴手禮", dine: "餐廳", wc: "廁所" };

  // ---------- 開放時間（OpenStreetMap 的 opening_hours）：true 開著、false 關著、null 不確定 ----------
  //  看得懂：24/7、星期（Mo-Fr、Sa,Su）、月份（Nov-Mar）、時段（含跨午夜 17:30-00:30）、off/closed。
  //  PH（國定假日）：旅行期間（2 月）瑞士沒有全國性的國定假日，只有 PH 的規則略過。
  //  sunrise、週數、「+」等其他寫法一律回答「不確定」，不亂猜。
  const DW = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const rangeList = (s, names) => {
    const out = new Set();
    for (const part of s.split(",")) {
      const [a, b] = part.split("-"), i = names.indexOf(a), j = b == null ? i : names.indexOf(b);
      if (i < 0 || j < 0) return null;
      for (let k = i; ; k = (k + 1) % names.length) { out.add(k); if (k === j) break; }
    }
    return out;
  };
  const openNow = (str, z = swissNow()) => {
    const s = String(str || "").trim();
    if (!s) return null;
    if (s === "24/7") return true;
    const sched = Array(7).fill(null), month = +z.key.slice(5, 7) - 1;
    let lastDays = null;
    for (const rule of s.split(/\s*;\s*/).filter(Boolean)) {
      let toks = rule.replace(/:\s/, " ").trim().split(/\s+/), months = null, days = null, onlyPH = false;
      if (/^[A-Z][a-z]{2}(-[A-Z][a-z]{2})?(,[A-Z][a-z]{2}(-[A-Z][a-z]{2})?)*:?$/.test(toks[0]) && MON.includes(toks[0].slice(0, 3))) { months = rangeList(toks.shift().replace(/:$/, ""), MON); if (!months) return null; }
      if (toks[0] && /^(Mo|Tu|We|Th|Fr|Sa|Su|PH)/.test(toks[0])) {
        const t = toks.shift().replace(/:$/, "").split(",").filter(x => x !== "PH").join(",");
        if (!t) onlyPH = true; else { days = rangeList(t, DW); if (!days) return null; }
      }
      const rest = toks.join(" ").replace(/\s*,\s*/g, ",");
      let ranges;
      if (/^(off|closed)$/.test(rest)) ranges = [];
      else if (rest === "24/7" || rest === "00:00-24:00") ranges = [[0, 1440]];
      else if (/^\d\d?:\d\d-\d\d?:\d\d(,\d\d?:\d\d-\d\d?:\d\d)*$/.test(rest)) ranges = rest.split(",").map(r => { const [a, b] = r.split("-").map(toMin); return [a, b <= a ? b + 1440 : b]; });
      else return null;
      if (onlyPH || (months && !months.has(month))) continue;
      // 常見的寫法錯誤：「Mo-Fr 11:30-14:00; 17:30-00:30」第二段沒寫星期，其實是同一天的第二個時段
      if (!days && !months && lastDays && ranges.length) { for (const d of lastDays) sched[d] = [...(sched[d] || []), ...ranges]; continue; }
      const ds = days || new Set([0, 1, 2, 3, 4, 5, 6]);
      for (const d of ds) sched[d] = ranges;
      lastDays = days;
    }
    const today = sched[z.dow] || [], yest = sched[(z.dow + 6) % 7] || [];
    return today.some(([a, b]) => z.min >= a && z.min < b) || yest.some(([a, b]) => b > 1440 && z.min < b - 1440);
  };

  // ============================================================
  //  讀資料
  // ============================================================
  //  打包版拆成很多檔（見 tools/pack-netlify.js）：先讀基本資料（地點、車站、廁所、全瑞士總覽），
  //  街道等看到或導航到那一區才展開，班次等要查時才讀；沒用到的區太多時收起來，舊手機的記憶體才夠。
  //  檔案本身會在背景全部下載好存在手機裡，沒網路也能用。
  let D = null, loading = null, ckey = null;
  const FS = window.NAVFILES || null, BIGC = "swiss27-files";
  const dl = { total: FS?.t || 0, done: new Map(), run: new Map(), first: false, err: 0 }; // 下載進度：檔名 → 位元組
  const tm = {}; // 各步驟花的時間（測試用）
  const tick = () => new Promise(r => setTimeout(r));
  // 拿一個檔：手機裡有就直接用，沒有才下載（邊下載邊更新進度），再存進手機
  const grab = f => dl.run.get(f) || dl.run.set(f, (async () => {
    let r = null;
    try { r = await caches.match(f); } catch {}
    if (r) { const b = new Uint8Array(await r.arrayBuffer()); dl.done.set(f, b.length); return b; }
    // 30 秒都沒有新的資料就放棄，等一下再試
    const ac = new AbortController(); let to = 0; const alive = () => { clearTimeout(to); to = setTimeout(() => ac.abort(), 30000); };
    try {
      alive(); r = await fetch(f, { signal: ac.signal }); if (!r.ok) throw new Error(f + " " + r.status);
      let b;
      if (r.body?.getReader) {
        const rd = r.body.getReader(), cs = []; let n = 0;
        for (;;) { const { done, value } = await rd.read(); if (done) break; alive(); cs.push(value); n += value.length; dl.done.set(f, n); drawLoad(); }
        b = new Uint8Array(n); let o = 0; for (const c of cs) { b.set(c, o); o += c.length; }
      } else b = new Uint8Array(await r.arrayBuffer());
      dl.done.set(f, b.length);
      if (FS) try { await (await caches.open(BIGC)).put(f, new Response(b, { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(b.length) } })); } catch {}
      return b;
    } catch (e) { dl.done.delete(f); throw e; } finally { clearTimeout(to); }
  })().finally(() => { dl.run.delete(f); drawLoad(); })).get(f);
  // 解密 → 解壓縮 → 還原成資料
  const unpack = async (b, enc) => {
    if (enc) {
      if (!ckey) ckey = await crypto.subtle.importKey("raw", Uint8Array.from(atob(localStorage.getItem("swiss27-key")), c => c.charCodeAt(0)), "AES-GCM", false, ["decrypt"]);
      b = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(16, 28) }, ckey, b.slice(28)));
    }
    const txt = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    await tick(); // 讓畫面先動一下
    return JSON.parse(txt);
  };
  const load = () => loading ||= (async () => {
    if (typeof DecompressionStream === "undefined") throw new Error("old");
    const t0 = performance.now();
    let d;
    if (FS) {
      // 手機裡有沒有以前存好的離線地圖（沒有才提醒第一次要下載多少）
      let had = S.store?.get("swiss27-navok", false);
      try { had ||= !!(await caches.match(FS.f)) || !!(await caches.match("nav.enc")); } catch {}
      dl.first = !had; drawLoad();
      d = await unpack(await grab(FS.f), true);
    } else { // 本機測試版：整包讀進來，一樣分區展開
      d = await unpack(await grab("nav-data.bin"), false);
      d.areas = d.areas.map(({ box, ride, ...a }) => ({ box, ride, raw: a }));
      d.tkraw = d.transit; delete d.transit;
    }
    D = prep(d); tm.base = performance.now() - t0;
    if (FS) { // 已經存在手機裡的也算進進度
      try { const ks = new Set((await (await caches.open(BIGC)).keys()).map(r => new URL(r.url).pathname)); for (const p of parts()) if (ks.has(new URL(p.f, document.baseURI).pathname)) dl.done.set(p.f, p.n); } catch {}
    }
    drawLoad();
    return D;
  })().catch(e => { loading = null; throw e; });
  const parts = () => !FS || !D ? [] : [{ f: FS.f, n: FS.n }, D.tkf, ...D.areas.filter(a => a.f)];

  // ---------- 街道：用到才展開 ----------
  const NODES = 700000; // 同時展開的街道最多這麼多個點（蘇黎世一帶最大，約 42 萬）
  const META = new Set(["box", "ride", "f", "n", "raw", "ox", "oy", "gb", "use", "want", "fail", "live"]);
  let opening = null;
  // 要用這一區：已經展開就回傳 true；還沒就排進去讀（一次讀一區，最近要的先讀）
  const need = a => {
    if (!a) return false;
    a.use = Date.now();
    if (a.W) return true;
    if (a.fail && Date.now() - a.fail < 15000) return false;
    a.want = Date.now(); openNext(); return false;
  };
  // 正在讀（或等著讀）這一區
  const waiting = a => !!(a && !a.W && !(a.fail && Date.now() - a.fail < 15000));
  const openNext = () => opening ||= (async () => {
    await tick(); // 同一次重畫要的區先收齊
    for (;;) {
      const a = D.areas.filter(x => x.want && !x.W).sort((p, q) => q.want - p.want)[0];
      if (!a) break;
      drawLoad();
      try {
        const t0 = performance.now(), raw = a.raw || await unpack(await grab(a.f), true);
        // 太久以前要的（畫面早就移走了）就先不展開
        if (Date.now() - a.want > 20000 && D.areas.some(x => x.want > a.want && !x.W)) { a.want = 0; continue; }
        await tick(); Object.assign(a, raw); prepArea(a); a.want = 0; a.fail = 0; a.use = Date.now();
        tm.area = performance.now() - t0;
        // 太多了就收起最久沒用的
        const on = D.areas.filter(x => x.W && !x.live).sort((p, q) => p.use - q.use);
        let n = on.reduce((t, x) => t + x.x.length, 0);
        for (const x of on) { if (n <= NODES || x === a) break; if (Date.now() - x.use < 3000) continue; n -= x.x.length; for (const k of Object.keys(x)) if (!META.has(k)) delete x[k]; }
      } catch (e) { a.want = 0; a.fail = Date.now(); dl.err = a.fail; setTimeout(draw, 15500); }
      if (location.hash === "#nav") replan();
    }
  })().finally(() => { opening = null; drawLoad(); });
  // ---------- 班次：要查時才讀 ----------
  let tkJob = null, tkFail = 0;
  const needTk = () => {
    if (D.tk) return true;
    if (!tkJob && Date.now() - tkFail > 15000) tkJob = (async () => {
      const t0 = performance.now();
      const t = D.tkraw || await unpack(await grab(D.tkf.f), true);
      D.tk = Object.entries(t).map(([k, list]) => { const [date, A, B] = k.split("|"); return { date, A, B, list }; }); D.tkraw = null;
      tm.tk = performance.now() - t0;
      if (location.hash === "#nav") replan();
    })().catch(() => { tkFail = Date.now(); if (location.hash === "#nav") setTimeout(replan); }).finally(() => { tkJob = null; });
    return false;
  };
  // ---------- 其他的在背景下載好（只存在手機裡，不展開） ----------
  let filling = null;
  const fillAll = () => filling ||= (async () => {
    for (const p of parts()) if (dl.done.get(p.f) !== p.n) await grab(p.f);
    S.store?.set("swiss27-navok", true); dl.first = false;
  })().catch(() => { dl.err = Date.now(); }).finally(() => { filling = null; status(); drawLoad(); });

  const shortName = p => {
    const n = String(p.n || "");
    if ([...n].length < 18) return n;
    for (const q of [...(p.q || [])].sort((a, b) => a.length - b.length)) {
      const w = String(q).split(/[\s,]+/).filter(Boolean);
      for (let k = w.length; k > 0; k--) { const c = w.slice(0, k).join(" "); if (c.length >= 4 && c !== n && n.includes(c)) return c; }
    }
    return n;
  };
  const decode = arr => { const o = new Float64Array(arr.length); let a = 0, b = 0; for (let i = 0; i < arr.length; i += 2) { a += arr[i]; b += arr[i + 1]; o[i] = a / 1e5; o[i + 1] = b / 1e5; } return o; };
  const prep = d => {
    for (const a of d.areas) { const [s, w, n, e] = a.box; a.ox = gx((w + e) / 2); a.oy = gy((s + n) / 2); a.gb = [gx(w), gy(s), gx(e), gy(n)]; } // 街道用到才展開
    d.byName = new Map();
    for (const p of d.places) { p.x = gx(p.lon); p.y = gy(p.lat); }
    for (const [id, s] of Object.entries(d.stops)) { s.id = id; s.x = gx(s.lon); s.y = gy(s.lat); d.byName.set(s.n, s); }
    // 班次第一段車出發、最後一段車到達的站（不在上面的清單裡的）
    for (const [n, [lat, lon, id]] of Object.entries(d.pos || {})) if (!d.byName.has(n)) d.byName.set(n, { id, n, lat, lon, x: gx(lon), y: gy(lat) });
    // 行程地點的名字是行程那一行的文字（例如「在 Rigi Kaltbad 還雪橇、領回押金」）：太長時改用裡面的地名，原本的字留著給搜尋用
    for (const p of d.places) if (p.k === "item") { const s = shortName(p); if (s !== p.n) { p.q.push(p.n); p.n = s; } }
    d.qmap = new Map();
    for (const p of d.places) for (const q of p.q) { const k = norm(q); if (k && !d.qmap.has(k)) d.qmap.set(k, p); }
    // 廁所：[Δ緯度E5, Δ經度E5, 旗標, 開放時間索引, 名稱索引]（見 tools/build-offline-nav.js）
    d.wc = [];
    if (d.toilets) {
      const { pts, hrs, names } = d.toilets; let la = 0, lo = 0;
      for (let i = 0; i < pts.length; i += 5) {
        la += pts[i]; lo += pts[i + 1]; const f = pts[i + 2], lat = la / 1e5, lon = lo / 1e5;
        d.wc.push({ lat, lon, x: gx(lon), y: gy(lat), k: "wc", fee: f & 3, whl: f >> 2 & 3, chg: f >> 4 & 3, stn: f >> 6 & 1, cus: f >> 7 & 1, hrs: pts[i + 3] >= 0 ? hrs[pts[i + 3]] : "", name: pts[i + 4] >= 0 ? names[pts[i + 4]] : "" });
      }
      d.wc.forEach((w, i) => { w.id = "wc" + i; w.n = w.name || "公共廁所"; });
    }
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
  // 吸附到最近的路段（400 公尺內）：先把路段放進 250 公尺的格子，只找附近幾格（區域很大也很快）
  const SG = 250;
  const snapGrid = a => {
    if (a.SG) return a.SG;
    const g = new Map(), put = (k, wi, i) => { let l = g.get(k); if (!l) g.set(k, l = []); l.push(wi, i); };
    for (let wi = 0; wi < a.W.length; wi++) {
      const ix = a.W[wi].ix;
      for (let i = 1; i < ix.length; i++) {
        const u = ix[i - 1], v = ix[i], n = Math.max(1, Math.ceil(Math.hypot(a.x[v] - a.x[u], a.y[v] - a.y[u]) / (SG / 2)));
        let pk = null;
        for (let j = 0; j <= n; j++) { const k = Math.floor((a.x[u] + (a.x[v] - a.x[u]) * j / n) / SG) * 100003 + Math.floor((a.y[u] + (a.y[v] - a.y[u]) * j / n) / SG); if (k !== pk) { put(k, wi, i); pk = k; } }
      }
    }
    return (a.SG = g);
  };
  const snap = (a, x, y) => {
    let best = null, bd = Infinity;
    const g = snapGrid(a), cx = Math.floor(x / SG), cy = Math.floor(y / SG), r = Math.ceil(400 / SG) + 1; // 多看一圈：線段每 125 公尺取一點，最近的點可能落在隔壁格
    for (let gx_ = cx - r; gx_ <= cx + r; gx_++) for (let gy_ = cy - r; gy_ <= cy + r; gy_++) {
      const l = g.get(gx_ * 100003 + gy_); if (!l) continue;
      for (let q = 0; q < l.length; q += 2) {
        const wi = l[q], i = l[q + 1], ix = a.W[wi].ix;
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
    const a = llD(o, d) <= 8000 ? D.areas.find(x => inA(x, o) && inA(x, d)) : null;
    if (a && !need(a)) return null; // 這一區還在讀：好了會重算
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
    // 換算成路線的長度（r.len），在起點時剩下的距離就和比較卡片寫的一樣
    if (r.plen == null) { r.plen = 0; for (let i = 1; i < P.length; i++) r.plen += seg(i); }
    if (r.plen > 0) rem *= r.len / r.plen;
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
  // 旅行的第幾天（行程都在瑞士，用瑞士日期）；還沒出發就用第一天
  const tripDay = () => {
    const t = swissNow().key;
    if (t >= T.start && t <= T.end) return t;
    return t < T.start ? T.start : T.end;
  };
  // clk：{ key 日期, min 幾點（分鐘）, dow 星期 }，可以是現在，也可以是自己選的出發時間
  const transitOpts = (o, d, clk = clockFor(o, d)) => {
    const today = clk.key;
    if (!needTk()) return { opts: [], none: true, busy: !!tkJob };
    const near = D.tk.filter(k => { const a = D.stops[k.A], b = D.stops[k.B]; return a && b && llD(o, a) <= 1500 && llD(b, d) <= 1500; });
    if (!near.length) return { opts: [], none: true };
    const ds = [...new Set(near.map(k => k.date))];
    let date = today, est = false;
    if (!ds.includes(today)) { date = ds.find(x => parse(x).getDay() === clk.dow) || ds[0]; est = true; }
    const r = optsFrom(near.filter(k => k.date === date).map(k => ({ A: k.A, B: k.B, a: D.stops[k.A], b: D.stops[k.B], list: k.list })), o, d, clk.min);
    return { ...r, date, est };
  };
  // 查班次時用的站只是離起點最近的站，第一段常常是「先走到火車站」：
  //  改成從真正上車的站算起、到真正下車的站為止，前後的走路直接從起點／到目的地算
  const stopOf = (n, p) => p ? { id: p[2], n, lat: p[0], lon: p[1], x: gx(p[1]), y: gy(p[0]) } : D.byName.get(n) || null;
  const rideOnly = (c, a, b) => {
    let i = c.l.findIndex(l => l.w == null), j = c.l.length; if (i < 0) return null; // 全程走路的不算搭車
    while (c.l[j - 1].w != null) j--;
    const A = i > 0 ? stopOf(c.l[i].f, c.l[i].fc) : a, B = j < c.l.length ? stopOf(c.l[j - 1].t, c.l[j - 1].tc) : b;
    if (!A) i = 0; if (!B) j = c.l.length; // 查不到那一站在哪裡：照原本的寫
    if (i === 0 && j === c.l.length) return { c, a, b };
    const l = c.l.slice(i, j);
    return { c: { ...c, l, d: i > 0 ? l[0].fd : c.d, a: j < c.l.length ? l[l.length - 1].ta : c.a }, a: A || a, b: B || b };
  };
  const RAILC = /^(ICE?|ICN|IRE?|EC|REX?|R|S|SN|PE|RB|TER|TGV|RJX?|NJ|EXT)\d*$/;
  // 一組組「上車站→下車站＋班次」→ 接下來幾班（含走到車站、下車後走路）
  const optsFrom = (groups, o, d, nm) => {
    const wA = new Map(), wB = new Map();
    const wk = (m, id, p, q) => { if (!m.has(id)) { const r = walkRoute(p, q); m.set(id, r ? r.len / WALK : llD(p, q) * 1.3 / WALK); } return m.get(id); };
    const all = [];
    for (const g of groups) for (const c0 of g.list) {
      const r = rideOnly(c0, g.a, g.b); if (!r) continue;
      const { c, a, b } = r, wa = wk(wA, a.id, o, a), wb = wk(wB, b.id, b, d);
      const dep = toMin(c.d); let arr = toMin(c.a); if (arr < dep) arr += 1440;
      const slack = dep - (nm + wa);
      if (slack < -1) continue;
      all.push({ id: `${a.id}|${b.id}|${c.d}|${c.a}`, c, a, b, wa, wb, dep, arr, eta: arr + wb, slack });
    }
    // 同一個時間到的走法只留最輕鬆的：最晚出門（少等車）、轉車少
    all.sort((x, y) => Math.round(x.eta) - Math.round(y.eta) || (y.dep - y.wa) - (x.dep - x.wa) || x.c.c - y.c.c);
    // 比較晚到的班次，一定要能比較晚出門才有意義
    const opts = []; let latest = -Infinity;
    for (const x of all) { const leave = x.dep - x.wa; if (leave <= latest + 2) continue; latest = leave; opts.push(x); if (opts.length >= 4) break; }
    opts.sort((x, y) => x.dep - y.dep);
    return { opts, late: !opts.length };
  };

  // ============================================================
  //  即時班次（有網路時）：transport.opendata.ch，失敗就用事先存好的
  // ============================================================
  const LIVE = new Map();
  const nearStop = p => { let best = null, bd = 1500; for (const s of Object.values(D.stops)) { const d = llD(p, s); if (d < bd) { bd = d; best = s; } } return best; };
  const stays = () => D.places.filter(p => p.k === "stay");
  const nearStay = p => stays().some(s => llD(s, p) < 300);
  const getJSON = async (u, test) => {
    for (let i = 0; i < 2; i++) {
      try {
        const ac = new AbortController(), to = setTimeout(() => ac.abort(), 12000);
        const r = await fetch(u, { signal: ac.signal }); clearTimeout(to);
        if (r.ok) { const d = await r.json(); if (test(d)) return d; }
      } catch {}
      await new Promise(r => setTimeout(r, 1200));
    }
    throw new Error("busy");
  };
  // 上下車站：先用存好的站（不用把座標送出去）；住宿附近一律只用存好的站
  const stopFor = async p => {
    const s = nearStop(p); if (s) return s;
    if (nearStay(p)) return null;
    const d = await getJSON(`https://transport.opendata.ch/v1/locations?x=${p.lat.toFixed(5)}&y=${p.lon.toFixed(5)}&type=station`, d => Array.isArray(d.stations));
    const st = (d.stations || []).find(x => x.id && x.coordinate?.x && llD(p, { lat: x.coordinate.x, lon: x.coordinate.y }) < 1500);
    return st ? { id: st.id, n: st.name, lat: st.coordinate.x, lon: st.coordinate.y, x: gx(st.coordinate.y), y: gy(st.coordinate.x) } : null;
  };
  const t5 = s => (s || "").slice(11, 16);
  // 經過的站：[緯度, 經度, 站名, 時間]，用來畫出火車真正走的路線、算還有幾站
  const passOf = list => (list || []).map(p => p.station?.coordinate?.x ? [p.station.coordinate.x, p.station.coordinate.y, p.station.name || "", t5(p.arrival || p.departure)] : null).filter(Boolean);
  // 存好的班次沒有經過的站：有網路時另外查一次那一段（同一段只查一次）
  const PSC = new Map();
  const psKey = (date, l) => `${date}|${l.f}|${l.fd}|${l.t}|${l.ta}`;
  const psOf = (l, date) => (l.ps?.length >= 2 ? l.ps : PSC.get(psKey(date, l)) || null);
  const fillPs = (x, date) => {
    if (!x || !date || navigator.onLine === false || S.IN_CLAUDE) return;
    for (const l of x.c.l) {
      if (l.w != null || psOf(l, date) || !l.fd || !l.ta) continue;
      const k = psKey(date, l); if (PSC.has(k)) continue;
      PSC.set(k, null);
      (async () => {
        const a = l.fc?.[2] || l.f, b = l.tc?.[2] || l.t;
        const d = await getJSON(`https://transport.opendata.ch/v1/connections?from=${encodeURIComponent(a)}&to=${encodeURIComponent(b)}&date=${date}&time=${l.fd}&limit=3`, x => Array.isArray(x.connections));
        for (const c of d.connections) for (const sc of c.sections || []) {
          if (!sc.journey || t5(sc.departure?.departure) !== l.fd || t5(sc.arrival?.arrival) !== l.ta) continue;
          const ps = passOf(sc.journey.passList);
          if (ps.length >= 2) { PSC.set(k, ps); draw(); if (stage === "go") drawInfo(); }
          return;
        }
      })().catch(() => {});
    }
  };
  // 搭車的路線（每一段一條線）：有經過的站就照站連起來，沒有就直接連上下車站
  const llXY = (lat, lon) => [gx(lon), gy(lat)];
  const endOf = (c, n) => c ? llXY(c[0], c[1]) : (D.byName.get(n) ? llXY(D.byName.get(n).lat, D.byName.get(n).lon) : null);
  const ridePath = (x, date) => {
    const out = [];
    for (const l of x.c.l) {
      if (l.w != null) continue;
      const ps = psOf(l, date);
      if (ps) { out.push(ps.map(p => llXY(p[0], p[1]))); continue; }
      const a = endOf(l.fc, l.f), b = endOf(l.tc, l.t);
      if (a && b) out.push([a, b]);
    }
    return out.length ? out : [[[x.a.x, x.a.y], [x.b.x, x.b.y]]];
  };
  // 現在搭的是哪一段（還沒到下車時間的第一段）
  const legNow = (x, min) => { const ls = x.c.l.filter(l => l.w == null); let i = ls.findIndex(l => toMin(l.ta) >= min); if (i < 0) i = ls.length - 1; return { ls, i, l: ls[i] }; };
  // 照時刻表估計火車現在的位置（經過的站有時間就照站內插，沒有就照上下車站）
  const trainAt = (x, c) => {
    const { l } = legNow(x, c.min); if (!l) return null;
    const ps = psOf(l, c.key), a = endOf(l.fc, l.f), b = endOf(l.tc, l.t);
    const pts = ps ? ps.map(p => [llXY(p[0], p[1]), p[3] ? toMin(p[3]) : null]) : a && b ? [[a, toMin(l.fd)], [b, toMin(l.ta)]] : null;
    if (!pts) return null;
    if (pts[0][1] == null) pts[0][1] = toMin(l.fd);
    if (pts[pts.length - 1][1] == null) pts[pts.length - 1][1] = toMin(l.ta);
    const m = c.min; if (m <= pts[0][1]) return pts[0][0];
    for (let k = 1; k < pts.length; k++) {
      if (pts[k][1] == null) continue;
      let j = k - 1; while (pts[j][1] == null) j--;
      if (m <= pts[k][1]) { const f = pts[k][1] > pts[j][1] ? (m - pts[j][1]) / (pts[k][1] - pts[j][1]) : 1; return [pts[j][0][0] + (pts[k][0][0] - pts[j][0][0]) * f, pts[j][0][1] + (pts[k][0][1] - pts[j][0][1]) * f]; }
    }
    return pts[pts.length - 1][0];
  };
  // 還有幾站：有 GPS 就看離哪一站最近，沒有就照時刻表
  const stopsLeft = (l, date, g, min) => {
    const ps = psOf(l, date); if (!ps) return null;
    const n = ps.length;
    let next;
    if (g) {
      let j = 0, bd = Infinity; ps.forEach((p, k) => { const d = dist(g.lat, g.lon, p[0], p[1]); if (d < bd) { bd = d; j = k; } });
      if (bd < 300) next = j + 1; // 停在這一站（最後一站就是到了）
      else if (j === n - 1) next = n - 1;
      else { const pj = ps[j], pk = ps[j + 1]; next = dist(g.lat, g.lon, pk[0], pk[1]) < dist(pj[0], pj[1], pk[0], pk[1]) ? j + 1 : j; }
    } else { next = ps.findIndex((p, k) => k > 0 && p[3] && toMin(p[3]) > min); if (next < 0) next = n - 1; }
    return { left: n - next, next: ps[next] };
  };
  const wllA = xy => { const p = wll(xy[0], xy[1]); return [p.lat, p.lon]; };
  // 下車提醒：每一段只跳一次畫面提示（iPhone 不支援震動，所以不震動）
  const alerted = new Set();
  const alertOff = (x, l) => {
    const k = `${x.id}|${l.t}|${l.ta}`; if (alerted.has(k)) return; alerted.add(k);
    toast(`🔔 下一站下車：${l.t}`);
  };
  const liveFor = (o, d, clk) => {
    if (navigator.onLine === false || S.IN_CLAUDE || !inSwiss(o) || !inSwiss(d)) return { state: "none" };
    const k = `${o.lat.toFixed(4)},${o.lon.toFixed(4)}|${d.lat.toFixed(4)},${d.lon.toFixed(4)}|${clk.key}|${Math.round(clk.min / 5)}`;
    const c = LIVE.get(k);
    if (c && Date.now() - c.at < 120000) return c;
    if (c?.state === "busy") return c;
    const job = { state: "busy", at: Date.now() };
    LIVE.set(k, job);
    (async () => {
      const [a, b] = await Promise.all([stopFor(o), stopFor(d)]);
      if (!a || !b || a.id === b.id) { job.state = "none"; return; }
      const wa = walkRoute(o, a), wm = wa ? wa.len / WALK : llD(o, a) * 1.3 / WALK;
      const t0 = Math.max(0, Math.round(clk.min + wm));
      const u = `https://transport.opendata.ch/v1/connections?from=${encodeURIComponent(a.id)}&to=${encodeURIComponent(b.id)}&date=${clk.key}&time=${hm(t0)}&limit=4`;
      const ask = async u => (await getJSON(u, x => Array.isArray(x.connections))).connections.filter(c => (c.from.departure || "").startsWith(clk.key));
      const co = s => s.coordinate?.x ? [s.coordinate.x, s.coordinate.y, s.id] : null;
      const cs = await ask(u);
      const toList = cs => cs.map(c => ({
        d: t5(c.from.departure), a: t5(c.to.arrival), dp: c.from.platform || "", ap: c.to.platform || "", c: c.transfers,
        l: c.sections.map(s => s.journey ? {
          k: `${s.journey.category || ""} ${String(s.journey.number ?? "").replace(/^0+(?=\d)/, "")}`.trim(), to: s.journey.to || "",
          f: s.departure.station.name, fc: co(s.departure.station), tc: co(s.arrival.station), fd: t5(s.departure.departure), fp: s.departure.prognosis?.platform || s.departure.platform || "",
          t: s.arrival.station.name, ta: t5(s.arrival.arrival), tp: s.arrival.platform || "", ps: passOf(s.journey.passList)
        } : { w: s.walk?.duration ? Math.round(s.walk.duration / 60) : 0, f: s.departure.station.name, t: s.arrival.station.name })
      }));
      const groups = [{ a, b, list: toList(cs) }];
      // 最近的站是公車站，但班次是先走到火車站再搭火車：從那個火車站再查一次（只送出車站編號，不送起點的位置）
      const c1 = cs.find(c => !c.sections[0]?.journey), s1 = c1?.sections.find(s => s.journey);
      if (s1 && RAILC.test(s1.journey.category || "") && co(s1.departure.station) && s1.departure.station.id !== a.id) {
        const a2 = stopOf(s1.departure.station.name, co(s1.departure.station));
        if (llD(o, a2) <= 2500 && a2.id !== b.id) try {
          const w2 = walkRoute(o, a2), t2 = Math.max(0, Math.round(clk.min + (w2 ? w2.len / WALK : llD(o, a2) * 1.3 / WALK)));
          groups.push({ a: a2, b, list: toList(await ask(`https://transport.opendata.ch/v1/connections?from=${encodeURIComponent(a2.id)}&to=${encodeURIComponent(b.id)}&date=${clk.key}&time=${hm(t2)}&limit=4`)) });
        } catch {}
      }
      const r = optsFrom(groups, o, d, clk.min);
      job.t = { ...r, date: clk.key, est: false, live: true }; job.state = "ok";
    })().catch(() => { job.state = "fail"; }).finally(() => { job.at = Date.now(); if (stage === "compare") replan(); });
    return job;
  };

  // ---------- 費用：搭車路段的起訖站對得上行程裡的交通卡，就用那張卡的標示 ----------
  let COSTIX = null;
  const costIx = () => {
    if (COSTIX) return COSTIX;
    COSTIX = [];
    const TRX = typeof TRANSIT !== "undefined" ? TRANSIT : {};
    for (const seg of Object.values(TRX)) for (const r of seg.routes || []) {
      if (!r.cost) continue;
      // 這條路線用到的車種（例如 2/5 是 PE、Gornergrat 是 CC）
      const cats = new Set();
      for (const o of r.opts || []) for (const l of o.legs || []) if (!l.walk) cats.add(catOf(l));
      COSTIX.push({ a: norm(r.from), b: norm(r.to), cost: r.cost, cats });
      for (const o of r.opts || []) { const ls = (o.legs || []).filter(l => !l.walk && l.from && l.to); if (ls.length) COSTIX.push({ a: norm(ls[0].from), b: norm(ls[ls.length - 1].to), cost: r.cost, cats }); }
    }
    return COSTIX;
  };
  // date：搭車的日期；Pass 沒有效的日期一律請看 SBB App
  const costOf = (conn, date) => {
    const rs = conn.l.filter(l => l.w == null); if (!rs.length) return null;
    const CHECK = { kind: "check", text: "" };
    if (date && (date < PASS_DAYS[0] || date > PASS_DAYS[1])) return CHECK;
    const a = norm(rs[0].f), b = norm(rs[rs.length - 1].t), cats = rs.map(catOf);
    const town = n => n.split(" ")[0];
    // 1. 起訖站名完全一樣；2. 用城鎮比對（例如 Luzern Bahnhofquai），而且車種也要一樣，才不會把訂位費套到別的班次
    const m = costIx().find(x => x.a === a && x.b === b) || costIx().find(x => x.a === b && x.b === a)
      || costIx().find(x => town(x.a) === town(a) && town(x.b) === town(b) && town(a) !== town(b) && cats.every(c => x.cats.has(c)));
    if (m) return m.cost;
    // 3. 都比對不到：一般火車、公車、湖船 Pass 通常免費；其他（登山鐵路、纜車、景觀列車、看不懂的）請看 SBB App
    return cats.every(c => FREE_CAT.has(c)) ? { kind: "usual", text: "" } : CHECK;
  };
  const costHTML = c => !c ? "" : `${S.costTag ? S.costTag(c) : ""}${/CHF\s?\d/.test(c.text || "") ? `<small class="nvprice">${esc(c.text)}</small>` : ""}`;

  // ============================================================
  //  畫面：平常就能瀏覽的地圖、「從／到」、先比較交通方式，再開始導航
  // ============================================================
  const page = $("nav"); if (!page) return;
  const body = $("navbody");
  body.innerHTML = `
    <div class="nvwrap bro noerr" id="nvwrap">
      <div class="nvtop" id="nvtop"></div>
      <div class="navban" id="navban" role="status" aria-live="polite"></div>
      <div class="navmap" id="navmap">
        <canvas id="navcv" aria-label="地圖：可以拖曳、縮放；點圖示看介紹，長按地圖可以選位置"></canvas>
        <div class="navpop" id="navpop" hidden></div>
      <div class="navctl" id="navctl">
        <button type="button" data-nme aria-label="回到我的位置" title="回到我的位置">📍</button>
        <button type="button" data-ncomp aria-label="指南針：地圖跟著我轉" title="指南針" hidden>🧭</button>
        <button type="button" data-nfull aria-label="全螢幕看地圖" title="全螢幕" aria-pressed="false"></button>
        <div class="nvzoom"><button type="button" data-nzoom="1" aria-label="放大">＋</button><button type="button" data-nzoom="-1" aria-label="縮小">－</button></div>
      </div>
      <div class="nvhint" id="nvhint" role="status" hidden></div>
      <div class="nvload" id="nvload" role="status" hidden></div>
      <div class="nvattr" aria-hidden="true">© OpenStreetMap</div>
      </div>
      <div class="navsheet" id="navsheet">
        <button type="button" class="navgrab" data-nsheet aria-label="展開或收起詳細資訊"><i></i></button>
        <div id="navsum"></div>
        <div id="navwhen" hidden></div>
        <div class="navmore" id="navinfo"></div>
      </div>
    </div>
    <div class="nvpick" id="nvpick" hidden></div>`;
  const cv = $("navcv"), map = $("navmap");

  // ---------- 狀態 ----------
  //  stage：browse（看地圖）→ compare（選好從／到，比較交通方式）→ go（導航中；起點不是我的位置時先是預覽）
  const ME = { me: true };
  let from = ME, dest = null, when = null, stage = "browse", started = false, chosen = null, sel = null, cards = null;
  let plan = null, riding = null, me = null, heading = null, lastPlan = 0, pop = null, pickField = null, mapPick = null;
  let gpsErr = "", sheetOpen = false, sheetFull = false, sheetPeek = false, lastMode = "", atStart = false;
  // sheetTouched：這一趟比較交通方式，使用者有沒有自己拉過／點過資訊卡（沒有的話一律先打開到一半，像 Apple 地圖）
  let sheetTouched = false;
  // topOpen：起訖都選好後上方收成一行，點了才展開；autoFit：使用者還沒自己拖曳／縮放時，自動把路線放進畫面
  let topOpen = false, autoFit = true;
  // 地圖上的分類篩選（一次一個，存在這支手機）：today 今天的行程、eat 吃、buy 買、wc 廁所；null 是沒選
  const FILTS = ["today", "eat", "buy", "wc"];
  let filt = S.store ? S.store.get("swiss27-navf", null) : null;
  if (!FILTS.includes(filt)) filt = S.store?.get("swiss27-wc", false) ? "wc" : null; // 舊版的 🚻 開關
  const wcOn = () => filt === "wc";
  // 進入比較前的地圖畫面：按 ✕／結束時回到這裡
  let browseView = null;
  const view = { x: gx(8.3), y: gy(47.05), s: 0.35, rot: 0, follow: false, headUp: false };
  const here = () => (me && me.acc < 2000 ? me : null);           // 真正的 GPS 位置
  const origin = () => (from === ME ? here() : from);              // 路線的起點
  // 從行程的某一天點進來：「從哪裡出發」「要去哪裡」的清單先列那一天的地點（沒有就用今天／旅行第一天）
  // autoWhen：時間是點行程帶進來的；planned：行程上那班車 { date, min }
  let focusDay = null, autoWhen = false, planned = null;
  const listDay = () => (focusDay && T.days.some(d => d.date === focusDay) ? focusDay : tripDay());
  const clk = () => when ? { key: when.date, min: when.min, dow: parse(when.date).getDay(), set: true } : clockFor(origin() || here(), dest);
  const same = (p, q) => !!(p && q && !q.me && !p.me && llD(p, q) < 25);
  const wll = (x, y) => { const lat = y / KY; let lon = x / KX; if (lon > 60) lon = x / KXE; return { lat, lon }; };

  // ---------- 地點 ----------
  const todayPlaces = date => {
    const day = T.days.find(d => d.date === date), out = [];
    for (const it of day?.items || []) { if (!it.map) continue; const p = resolve(it.map)?.place; if (p && !out.includes(p)) out.push(p); }
    return out;
  };
  const stayOf = date => D.places.find(p => p.k === "stay" && date >= p.from && date < p.to) || D.places.filter(p => p.k === "stay").pop();
  // 小卡片的簡介：從行程資料拿
  const blurb = p => {
    if (!p?.q) return "";
    if (p.k === "stay") return T.stays.find(s => s.from === p.from)?.note || "";
    if (p.k === "dine") { const r = (T.dine || []).find(r => p.q.includes(r.addr) || p.q.includes(r.n)); if (r) return [r.meal, r.dish].filter(Boolean).join("：") || r.hours || ""; }
    for (const sp of T.spots || []) for (const c of ["do", "eat", "buy"]) for (const e of sp[c] || []) if (e.where && p.q.includes(e.where)) return e.d || "";
    for (const d of T.days) for (const it of d.items || []) if (it.map && p.q.includes(it.map) && it.note) return it.note;
    if (p.k === "town") return (T.spots || []).find(s => s.id === p.sp)?.how || "";
    return "";
  };
  const pt = r => { const p = r.place || r; return { id: p.id, n: p.n, lat: p.lat, lon: p.lon, k: p.k || "pin", ap: p.ap, x: gx(p.lon), y: gy(p.lat) }; };
  // 最近去過（搜尋選過）的地點、收藏的地點：存在這支手機
  const SAVE = { rec: "swiss27-navrecent", fav: "swiss27-navfav" };
  const getL = k => { const v = S.store ? S.store.get(SAVE[k], []) : []; return Array.isArray(v) ? v.filter(p => p && isFinite(p.lat) && isFinite(p.lon) && p.n) : []; };
  const setL = (k, v) => { if (S.store) S.store.set(SAVE[k], v); };
  const slim = p => ({ id: p.id || null, n: p.n, lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6), k: p.k || "pin", ap: p.ap || undefined });
  const sameP = (a, b) => (a.id && b.id ? a.id === b.id : dist(a.lat, a.lon, b.lat, b.lon) < 25);
  const isFav = p => !!p && getL("fav").some(q => sameP(q, p));
  const addRecent = p => { if (!p || p.me) return; setL("rec", [slim(p), ...getL("rec").filter(q => !sameP(q, p))].slice(0, 8)); };
  const toggleFav = p => {
    if (!p) return false;
    const L = getL("fav"), on = L.some(q => sameP(q, p));
    setL("fav", on ? L.filter(q => !sameP(q, p)) : [slim(p), ...L].slice(0, 30));
    toast(on ? "已取消收藏" : "已收藏，下次在「要去哪裡？」最上面就找得到");
    return !on;
  };
  // 存下來的地點換成地圖資料裡的同一個地點（名字、圖示才會是最新的）
  const liveP = q => (q.id && D.places.find(x => x.id === q.id)) || q;
  const subOf = p => { const g = here(); return [KIND[p.k] || "", g ? `離你 ${fmtD(llD(g, p))}` : "", p.ap ? "位置是大概的" : ""].filter(Boolean).join("・"); };
  const item = (p, attr) => `<button type="button" class="navit" ${attr}="${esc(p.id)}"><i>${ICON[p.k] || "📍"}</i><span><b>${esc(p.n)}</b><small>${esc(subOf(p))}</small></span></button>`;
  // 搜尋：名稱完全符合 → 別名完全符合 → 名稱開頭符合 → 其他
  const rank = (p, k) => { const n = norm(p.n); return n === k ? 0 : p.q.some(q => norm(q) === k) ? 1 : n.startsWith(k) ? 2 : 3; };
  const searchPlaces = (q, other) => {
    const k = norm(q); if (!k) return [];
    return D.places.map((p, i) => [p, i]).filter(([p]) => norm(p.n + " " + p.q.join(" ")).includes(k) && !same(p, other))
      .sort((a, b) => rank(a[0], k) - rank(b[0], k) || a[1] - b[1]).slice(0, 40).map(x => x[0]);
  };

  // ---------- 選地點（「從」「到」共用同一個畫面） ----------
  const otherEnd = () => (pickField === "from" ? dest : from === ME ? null : from);
  const openPick = field => {
    pickField = field; closePop();
    $("nvpick").hidden = false; document.body.classList.add("nvpicking");
    drawPickList("");
  };
  const closePick = () => { $("nvpick").hidden = true; document.body.classList.remove("nvpicking"); pickField = null; };
  const savedGrp = (k, h, keep) => {
    const L = getL(k).map((q, i) => [liveP(q), i]).filter(([p]) => keep(p)).slice(0, k === "rec" ? 5 : 30);
    return L.length ? `<div class="navgrp"><h4>${h}</h4><div class="navlist">${L.map(([p, i]) => `<button type="button" class="navit" data-nsaved="${k}:${i}"><i>${k === "fav" ? "⭐" : ICON[p.k] || "📍"}</i><span><b>${esc(p.n)}</b><small>${esc(subOf(p))}</small></span></button>`).join("")}</div></div>` : "";
  };
  const drawPickList = (q = "") => {
    const other = otherEnd(), keep = p => p && !same(p, other);
    const date = listDay(), notYet = swissNow().key < T.start && date === tripDay();
    const stay = stayOf(date);
    const seq = todayPlaces(date).filter(p => p !== stay);
    const sts = D.places.filter(p => p.k === "station" && p.days.includes(date));
    const recs = D.places.filter(p => ["do", "eat", "buy", "dine"].includes(p.k) && p.days.includes(date) && !seq.includes(p));
    const grp = (h, list) => { list = list.filter(keep); return list.length ? `<div class="navgrp"><h4>${h}</h4><div class="navlist">${list.map(p => item(p, "data-npick")).join("")}</div></div>` : ""; };
    const g = here();
    const demo = pickField === "to" && g && !inSwiss(g) ? `<div class="navgrp"><h4>🧪 先試試看（要有網路）</h4><div class="navlist">
      ${DEMOS.map((p, i) => [p, i, llD(g, p)]).sort((a, b) => a[2] - b[2]).map(([p, i, d]) => `<button type="button" class="navit" data-ndemo="${i}"><i>${p.e}</i><span><b>${esc(p.n)}</b><small>從你現在的位置過去・離你 ${fmtD(d)}${d > 4000 ? "・太遠只能看方向" : ""}</small></span></button>`).join("")}</div>
      <p class="note">你現在不在瑞士。按上面的地點，會用網路下載附近的街道，示範導航怎麼用。選離你 4 公里內的，才會畫出走路路線。</p></div>` : "";
    $("nvpick").innerHTML = `
      <div class="nvph"><button type="button" class="nvback" data-npback>‹ 返回</button><b>${pickField === "from" ? "從哪裡出發？" : "要去哪裡？"}</b></div>
      <div class="navsearch"><input type="search" id="nvq" placeholder="搜尋地點，例如 Zermatt、車站、餐廳名字" value="${esc(q)}" aria-label="搜尋地點" enterkeyhint="search"></div>
      <div id="navres"></div>
      <div id="navgrps">
        <div class="navlist">
          ${pickField === "from" ? `<button type="button" class="navit" data-npme><i>📍</i><span><b>我的位置</b><small>${g ? `GPS ±${Math.round(g.acc)} 公尺` : gpsErr || "定位中…"}</small></span></button>` : ""}
          <button type="button" class="navit" data-npmap><i>🗺️</i><span><b>在地圖上點一個位置</b><small>回到地圖，點一下要${pickField === "from" ? "出發" : "去"}的地方</small></span></button>
        </div>
        ${demo}
        ${savedGrp("fav", "⭐ 收藏", keep)}
        ${savedGrp("rec", "🕘 最近", keep)}
        ${notYet ? `<p class="note">旅行還沒開始，先顯示 ${md(date)} 的地點。旅行時會自動顯示當天的。</p>` : ""}
        ${grp("🏠 住宿", stay ? [stay] : [])}
        ${grp(`📅 ${md(date)} 的行程`, seq)}
        ${grp("🚉 今天會用到的車站", sts)}
        ${grp("🎯 附近推薦（做、吃、買、餐廳）", recs)}
      </div>
      <p class="navst">${esc(navStat || "讀取離線地圖中…")}</p>
      <p class="note">選好目的地，會先比較走路和搭車要多久、多少錢，選好再開始導航。沒有網路也能用：街道地圖、走路路線和事先存好的班次都在手機裡。</p>`;
    if (q) search(q);
  };
  const search = q => {
    const res = $("navres"), grps = $("navgrps"); if (!res) return;
    if (!norm(q)) { res.innerHTML = ""; grps.hidden = false; return; }
    grps.hidden = true;
    const hit = searchPlaces(q, otherEnd());
    res.innerHTML = hit.length ? `<div class="navlist">${hit.map(p => item(p, "data-npick")).join("")}</div>` : `<p class="note">離線地圖裡沒有「${esc(q)}」。可以換個字搜尋，或選下面的地點。</p>`;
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

  // ---------- 設定「從」「到」 ----------
  const resetTrip = () => { atStart = false; riding = null; chosen = null; sel = null; started = false; plan = null; cards = null; lastMode = ""; wcache.clear(); };
  const setField = (field, r) => {
    planned = null;
    if (field === "from") from = r === ME ? ME : pt(r); else { dest = pt(r); addRecent(dest); }
    if (from !== ME && dest && same(from, dest)) { if (field === "from") dest = null; else from = ME; toast("出發地和目的地是同一個地方"); }
    closePick(); closePop(); mapPick = null; hint(null);
    resetTrip();
    if (stage === "browse" && dest) saveBrowse();
    stage = dest ? "compare" : "browse";
    sheetOpen = !!dest; sheetFull = false; sheetTouched = false; topOpen = false; autoFit = true;
    drawTop(); replan(); fitRoute(true);
  };
  const swap = () => {
    if (!dest) { openPick("to"); return; }
    let nf;
    if (from === ME) { const g = here(); if (!g) { toast("還沒拿到你的位置，沒辦法交換"); return; } nf = { n: "我剛剛的位置", lat: g.lat, lon: g.lon, k: "pin", x: gx(g.lon), y: gy(g.lat) }; }
    else nf = from;
    from = dest; dest = nf;
    resetTrip(); stage = "compare"; sheetOpen = true; sheetTouched = false; topOpen = false; autoFit = true; drawTop(); replan(); fitRoute(true);
  };
  // 卡片打開時（比較交通方式、路線預覽）：右邊只留 ＋／－，地圖自動縮放
  const cardMode = () => stage === "compare" || (stage === "go" && from !== ME && !started);
  // 全螢幕看地圖：藏起搜尋列、資訊卡、底部選單（導航時上面的指示列留著）；換步驟或離開地圖頁就恢復
  const FULL_ICON = { on: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>', off: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>' };
  let full = false, fullStage = null;
  const setFull = on => {
    full = !!on; fullStage = full ? stage : null;
    $("nvwrap").classList.toggle("full", full);
    document.body.classList.toggle("navfull", full && location.hash === "#nav");
    const b = $("navctl").querySelector("[data-nfull]");
    b.innerHTML = full ? FULL_ICON.on : FULL_ICON.off; b.setAttribute("aria-pressed", full); b.setAttribute("aria-label", full ? "離開全螢幕" : "全螢幕看地圖"); b.title = full ? "離開全螢幕" : "全螢幕";
    resize(); draw(); S.overlay?.sync();
  };
  const syncCls = () => {
    if (full && stage !== fullStage) setFull(false);
    document.body.classList.toggle("navon", stage !== "browse" && location.hash === "#nav");
    drawWhen();
    $("nvwrap").classList.toggle("cardon", cardMode());
    $("nvwrap").classList.toggle("bro", stage === "browse");
    // 🧭 只有真正開始導航時才有；結束導航就關掉「地圖跟著我轉」
    const comp = stage === "go" && started, cb = $("navctl").querySelector("[data-ncomp]");
    cb.hidden = !comp;
    if (!comp && view.headUp) { view.headUp = false; view.rot = 0; cb.classList.remove("on"); draw(); }
    S.overlay?.sync();
  };
  // 要放進畫面的點：起點、終點、路線、上下車站
  const fitPts = () => {
    const P = [], o = origin() || here();
    if (o) P.push([gx(o.lon), gy(o.lat)]);
    if (dest) P.push([dest.x, dest.y]);
    if (stage === "compare" && cards) {
      if (cards.walk) P.push(...cards.walk.w.pts);
      for (const x of cards.opts || []) P.push([x.a.x, x.a.y], [x.b.x, x.b.y]);
      const r0 = cards.opts?.find(x => x.id === cards.rec); if (r0) for (const seg of ridePath(r0, clk().key)) P.push(...seg);
    } else if (stage === "go" && plan) {
      if (plan.src) P.push([gx(plan.src.lon), gy(plan.src.lat)]);
      if (plan.mode === "walk") P.push(...plan.w.pts);
      if (plan.mode === "transit") { const { pick, wa, wb } = plan; if (wa) P.push(...wa.pts); P.push([pick.a.x, pick.a.y], [pick.b.x, pick.b.y]); for (const seg of ridePath(pick, clk().key)) P.push(...seg); if (wb) P.push(...wb.pts); }
      if (plan.mode === "ride") for (const seg of ridePath(plan.x, clk().key)) P.push(...seg);
    }
    return P;
  };
  // 地圖上沒被擋住的那一塊（從畫面上實際量，字體放大也算得對）：扣掉右邊的按鈕、上面的提示、下面資訊卡蓋到的部分
  const freeRect = () => {
    const m = map.getBoundingClientRect(), W = map.clientWidth, H = map.clientHeight;
    let l = 0, t = 0, r = W, b = H;
    const ctl = $("navctl").getBoundingClientRect(); if (ctl.width) r = Math.min(r, ctl.left - m.left - 4);
    const h = $("nvhint"); if (!h.hidden) t = Math.max(t, h.getBoundingClientRect().bottom - m.top);
    const sh = $("navsheet").getBoundingClientRect(); if (sh.height) b = Math.min(b, sh.top - m.top);
    return { l, t, r, b, W, H };
  };
  const fitRoute = force => {
    if (!D || !dest || (!force && !autoFit)) return;
    fitBox(fitPts(), 2.5, 24, 60, 24); // 上面多留一點：目的地的圖釘和名字往上畫
  };
  // 縮放到剛好看到這些點；max 最多放大到多少；上、下各留多少（圖示和名字）
  const fitBox = (P, max, side, top, bot) => {
    if (!P.length) return;
    const R = freeRect(); if (!R.W || !R.H) return;
    stopFling();
    const L = R.l + side + 12, Rr = R.r - side, Tp = R.t + top, B = R.b - bot;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of P) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const fw = Math.max(40, Rr - L), fh = Math.max(40, B - Tp);
    let s = Math.min(fw / Math.max(80, x1 - x0), fh / Math.max(80, y1 - y0));
    s = Math.max(0.001, Math.min(max, s));
    view.headUp = false; view.rot = 0; view.follow = false; $("navctl").querySelector("[data-ncomp]")?.classList.remove("on");
    view.s = s;
    view.x = (x0 + x1) / 2 - ((L + Rr) / 2 - R.W / 2) / s;
    view.y = (y0 + y1) / 2 + ((Tp + B) / 2 - R.H / 2) / s;
    draw();
  };
  // 「今天的行程」：縮放到剛好看到今天所有的地點和車站
  const fitToday = () => {
    const date = tripDay(), P = [...todayPlaces(date), ...[...todayStops(date)].map(id => D.stops[id])].map(p => [p.x, p.y]);
    autoFit = false;
    if (P.length) fitBox(P, 1.2, 26, 34, 48);
    else { homeView(); toast("今天的行程沒有地圖上的地點，先看住宿"); }
    draw(); laterArea();
  };
  // 瀏覽時的預設畫面：今天住的城市（還沒出發就是第一天）
  const homeView = () => { const s = stayOf(tripDay()); if (s) { view.x = s.x; view.y = s.y; view.s = 0.35; view.follow = false; } };
  // 從看地圖進入比較交通方式前，記住原本的畫面；按 ✕／結束時回到這裡
  const saveBrowse = () => { browseView = { x: view.x, y: view.y, s: view.s }; };

  // ---------- 上方：「從／到」面板（導航中收成一行） ----------
  const fromName = () => (from === ME ? "📍 我的位置" : from.n);
  // 起訖都選好後（比較交通方式、預覽、導航中）收成一行，點了才展開修改
  let chipOn = null;
  // 把標籤列捲到正在使用的標籤（廁所連「最近的」一起露出來）
  const chipView = () => {
    const c = $("nvtop").querySelector(".nvchips"); if (!c?.clientWidth) return;
    chipOn = filt;
    const on = c.querySelector("[aria-pressed=true]"); if (!on) return;
    const last = c.querySelector(".near") || on, x0 = on.offsetLeft - c.offsetLeft - 40, x1 = last.offsetLeft - c.offsetLeft + last.offsetWidth + 12;
    if (x1 > c.scrollLeft + c.clientWidth) c.scrollLeft = x1 - c.clientWidth;
    if (x0 < c.scrollLeft) c.scrollLeft = Math.max(0, x0);
  };
  const drawTop = () => {
    const el = $("nvtop"), one = !!dest && stage !== "browse" && !topOpen;
    syncCls();
    el.classList.toggle("one", one);
    el.classList.toggle("bro", stage === "browse");
    if (stage === "browse") {
      const sl = el.querySelector(".nvchips")?.scrollLeft || 0; // 重畫後留在原本捲到的地方
      const chip = (f, t) => `<button type="button" class="nvchip" data-nchip="${f}" aria-pressed="${filt === f}">${t}</button>`;
      el.innerHTML = `<div class="nvsearch"><button type="button" class="nvq" data-nfield="to"><span>🔍 要去哪裡？</span>${from !== ME ? `<small>從 ${esc(from.n)} 出發</small>` : ""}</button>${from !== ME ? `<button type="button" class="nvqx" data-nfromclr aria-label="改回從我的位置出發">✕</button>` : ""}</div>
        <div class="nvchips" role="toolbar" aria-label="地圖上要顯示的地點">
          <button type="button" class="nvchip go" data-nhome>🏠 回住宿</button>${chip("today", "📅 今天的行程")}${chip("eat", "🍴 吃")}${chip("buy", "🎁 買")}${chip("wc", "🚻 廁所")}${wcOn() ? `<button type="button" class="nvchip near" data-nwcgo>最近的</button>` : ""}
        </div>`;
      el.querySelector(".nvchips").scrollLeft = sl;
      if (chipOn !== filt) chipView();
      return;
    }
    if (one) {
      el.innerHTML = `<button type="button" class="nvone" data-nedit aria-label="修改出發地或目的地"><span>${ICON[dest.k] || "📍"} <b>${esc(dest.n)}</b><small>・從${esc(from === ME ? "我的位置" : from.n)}</small></span><i aria-hidden="true">✎</i></button>`;
      return;
    }
    el.innerHTML = `<div class="nvft">
        <div class="nvrows">
          <button type="button" class="nvf" data-nfield="from"><small>從</small><b>${esc(fromName())}</b></button>
          <button type="button" class="nvf${dest ? "" : " empty"}" data-nfield="to"><small>到</small><b>${dest ? esc(dest.n) : "要去哪裡？"}</b></button>
        </div>
        <div class="nvside">
          <button type="button" class="nvswap" data-nswap aria-label="交換出發地和目的地">⇅</button>
          ${dest && stage !== "browse" ? `<button type="button" class="nvswap nvfold" data-nfold aria-label="收起">︿</button>` : ""}
        </div>
      </div>`;
  };
  // 出發時間：放在比較交通方式的資訊卡最上面（收起時也看得到）
  // 固定區塊 #navwhen：每 30 秒重畫、即時班次查到時都不重建（輸入框才不會失去焦點、選到一半的日期才不會不見）
  //  只有切換「現在出發／選時間」、或程式自己改出發時間（force）時才重畫
  let whenSig = "";
  const drawWhen = force => {
    const el = $("navwhen"), sig = when ? "pick" : "now";
    el.hidden = stage !== "compare";
    if (el.hidden || (!force && sig === whenSig && el.firstChild)) return;
    whenSig = sig; el.innerHTML = whenHTML();
  };
  const whenHTML = () => `<div class="nvwhen">
      <div class="seg"><button type="button" data-nwhen="now" class="${when ? "" : "on"}">現在</button><button type="button" data-nwhen="pick" class="${when ? "on" : ""}">選時間</button></div>
      ${when ? `<div class="nvdt"><input type="date" id="nvdate" value="${when.date}" aria-label="出發日期"><input type="time" id="nvtime" value="${hm(when.min)}" aria-label="出發時間"></div>` : ""}
    </div>`;
  // 抵達時間後面的「（瑞士時間）」：用的是瑞士時間，而且手機不在瑞士時區時才加
  const tzTxt = () => { const o = origin() || here(); return ((o && inSwiss(o)) || (dest && inSwiss(dest))) && tzDiff() ? "（瑞士時間）" : ""; };
  const tzH = () => { const t = tzTxt(); return t ? `<small class="nvtz">${t}</small>` : ""; };
  // 「改用 Google 地圖」：起點不是我的位置時帶 origin；交通方式照選的（還沒選就照推薦的）
  const gmapsLink = () => {
    let u = `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lon}`;
    if (from !== ME) u += `&origin=${from.lat},${from.lon}`;
    const k = stage === "go" ? chosen?.kind : cards ? (cards.rec === "walk" ? "walk" : cards.rec ? "transit" : cards.far ? "far" : null) : null;
    const m = k === "walk" ? "walking" : k === "transit" || k === "far" ? "transit" : "";
    return m ? `${u}&travelmode=${m}` : u;
  };
  const gmapsP = () => navigator.onLine !== false ? `<p class="navg"><a href="${esc(gmapsLink())}" target="_blank" rel="noopener">有網路時也可以改用 Google 地圖 ↗</a></p>` : "";

  // ---------- 計畫 ----------
  // 走路導航時螢幕不要自動變暗、鎖起來（Screen Wake Lock；不支援的手機就照原本）
  //  坐在車上（坐車模式）不需要一直看，照手機平常的設定變暗；下車換回走路就再亮著
  let wl = null, wlBusy = false;
  const syncWake = async () => {
    const want = location.hash === "#nav" && !document.hidden && stage === "go" && started && !riding;
    if (wlBusy) return; wlBusy = true;
    try {
      if (want && !wl && navigator.wakeLock) { wl = await navigator.wakeLock.request("screen"); wl.addEventListener("release", () => { wl = null; }); }
      else if (!want && wl) { const w = wl; wl = null; await w.release(); }
    } catch { wl = null; }
    wlBusy = false;
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncWake(); });
  const replan = () => {
    lastPlan = Date.now();
    syncWake();
    if (!D) return;
    syncCls();
    if (stage === "browse") { drawBrowse(); checkArea(); draw(); return; }
    if (!dest) { stage = "browse"; drawTop(); drawBrowse(); draw(); return; }
    if (stage === "compare") { cards = computeCards(); drawCards(); if (autoFit) fitRoute(); draw(); return; }
    const rd = !!riding; plan = computePlan(); if (rd !== !!riding) syncWake(); // 到站自動換回走路：螢幕再亮著
    drawInfo(); if (autoFit && cardMode()) fitRoute(); draw();
  };
  // 存好的時刻表和即時查詢都沒有行程上那班車（例如 Rigi 搭船經 Vitznau，查詢只會給比較快的火車）：
  //  直接用行程交通卡上寫的那班車（站名、時間、月台都一樣）
  const fromRide = (rid, pl, o, d) => {
    const TRX = typeof TRANSIT !== "undefined" ? TRANSIT : {};
    const r0 = rid && TRX[rid]?.routes?.[0]; if (!r0) return null;
    const op = (r0.opts || []).filter(x => x.dep && x.arr && x.legs?.length)
      .map(x => ({ x, m: toMin(x.dep) })).filter(z => z.m >= pl - 1 && z.m <= pl + 8)
      .sort((p, q) => Math.abs(p.m - pl) - Math.abs(q.m - pl))[0]?.x;
    if (!op) return null;
    const rs = op.legs.filter(l => !l.walk); if (!rs.length) return null;
    const a = D.byName.get(rs[0].from) || nearStop(o), b = D.byName.get(rs[rs.length - 1].to) || nearStop(d);
    if (!a || !b) return null;
    const conn = { d: op.dep, a: op.arr, c: op.chg || 0, l: op.legs.map(l => l.walk
      ? { w: l.min || 0, f: l.from || "", t: l.to || "" }
      : { k: `${l.cat || ""} ${l.num || ""}`.trim(), to: l.dir || "", f: l.from || "", fc: null, tc: null, fd: l.dep || "", fp: l.depPl || "", t: l.to || "", ta: l.arr || "", tp: l.arrPl || "" }) };
    try { return optsFrom([{ a, b, list: [conn] }], o, d, pl - 120).opts[0] || null; } catch { return null; }
  };
  // 比較卡片：走路、大眾運輸（2～3 個班次）
  const computeCards = () => {
    const o = origin();
    if (!o) return { wait: true };
    const c = clk(), sd = llD(o, dest);
    if (sd < 25) return { here: true, sd };
    const w = walkRoute(o, dest);
    const both = D.areas.some(a => inA(a, o) && inA(a, dest));
    const opens = !w && sd <= 8000 && waiting(D.areas.find(a => inA(a, o) && inA(a, dest))); // 存好的街道還在讀
    const fetching = opens || (!w && ((!both && sd <= 4000) || !areaAt(o.lat, o.lon)) && ensureLive(o, dest));
    // 走路超過 1 小時（例如從 Zermatt 走上 Gornergrat）不列出來：冬天山路太危險，也沒有人會這樣走
    const walk = w && w.len / WALK <= 60 ? { min: w.len / WALK, len: w.len, w } : null;
    const saved = transitOpts(o, dest, c), lv = liveFor(o, dest, c);
    const t = lv.state === "ok" && lv.t.opts.length ? lv.t : saved;
    // 從行程點進來：行程上那班車一定要列出來，而且當成推薦（即時查詢不一定會給同一條路線，例如 Rigi 的船）
    const pl = planned && planned.date === c.key ? planned.min : null;
    let list = t.opts.slice(), pm = null;
    // 帶著行李的那幾段（app.js 依行程的「帶著行李」標記）：時間差不多的班次裡，先挑不用轉車的
    const bags = pl != null && !!(typeof TRANSIT !== "undefined" && TRANSIT[planned.ride]?.bags);
    if (pl != null) {
      const near = xs => xs.filter(x => x.dep >= pl - 1 && x.dep <= pl + 8).sort((a, b) => (bags ? (a.c.c ? 1 : 0) - (b.c.c ? 1 : 0) : 0) || Math.abs(a.dep - pl) - Math.abs(b.dep - pl))[0];
      const sameRide = (x, y) => x.c.d === y.c.d && x.c.a === y.c.a;
      pm = near(saved.opts || []) || near(list) || fromRide(planned.ride, pl, o, dest) || null;
      if (pm) { const dup = list.find(x => sameRide(x, pm)); if (dup) pm = dup; else list = [...list, pm].sort((a, b) => a.dep - b.dep); }
    }
    const i0 = pm ? Math.max(0, list.indexOf(pm) - 1) : 0;
    let shown = list.slice(i0, i0 + 3);
    if (bags && pm) shown = [pm, ...shown.filter(x => x !== pm)]; // 帶著行李：推薦的直達車放第一張，其他（例如最快但要轉車的）照時間排在後面
    const opts = shown.map(x => ({ ...x, start: x.dep - x.wa, total: x.eta - (x.dep - x.wa), cost: costOf(x.c, c.key), plan: x === pm }));
    let rec = null;
    const po = opts.find(x => x.plan);
    if (po) rec = po.id;
    else if (walk && walk.min <= 10) rec = "walk";
    else if (opts.length) rec = opts.reduce((a, b) => (b.eta < a.eta ? b : a)).id;
    else if (walk) rec = "walk";
    // 還在下載街道或查即時班次：先不要說「太遠了」
    const lvBusy = lv.state === "busy" || (!!saved.busy && !opts.length), none = !walk && !opts.length && !fetching && !lvBusy;
    fillPs(opts.find(x => x.id === rec), c.key); // 推薦的那班：查經過的站，地圖才畫得出火車真正的路線
    return { o, sd, c, walk, opts, t, live: t === lv.t, lvBusy, fetching, opens, rec, far: none && inSwiss(o) && sd > 5000, arrow: none && !(inSwiss(o) && sd > 5000) };
  };
  const pickCard = id => {
    if (!cards) return;
    if (id === "walk") chosen = { kind: "walk" };
    else if (id === "far" || id === "arrow") chosen = { kind: id };
    else { sel = cards.opts.find(x => x.id === id); if (!sel) return; chosen = { kind: "transit" }; }
    stage = "go"; started = from === ME; lastMode = ""; riding = null; topOpen = false; autoFit = true;
    drawTop(); replan(); fitRoute(true);
  };
  // 導航中／預覽：照選好的方式算路線
  const computePlan = () => {
    const fixed = from !== ME, g = here();
    if (!fixed && !g) return { mode: "wait" };
    if (fixed && started && g && llD(g, from) <= 300) atStart = true; // 走到起點之後就一直跟著 GPS
    const away = fixed && started && !atStart && g ? llD(g, from) : 0;
    // 起點：預覽或還沒走到起點時用選的起點；開始導航後到了起點附近，就跟著 GPS
    const src = fixed && (!started || !g || away) ? from : g;
    const pos = started && g ? g : src;
    const sd = llD(pos, dest), c = clk();
    if (started && !away && sd < 25) return { mode: "done" };
    if (riding && (llD(pos, riding.b) < 400 || c.min > riding.arr + 20)) riding = null;
    if (riding) { fillPs(riding, c.key); return { mode: "ride", x: riding }; }
    const k = chosen?.kind;
    if (k === "far") return { mode: "far", sd, src };
    if (k === "transit" && sel) {
      // 走錯或太慢、趕不上選的那班：自動改成下一班（只在真的開始導航以後）
      if (started && !away && g) {
        const w0 = walkRoute(src, sel.a), m0 = w0 ? w0.len / WALK : llD(src, sel.a) * 1.3 / WALK;
        if (sel.dep - (c.min + m0) < -2) {
          const lv = liveFor(src, dest, c), t = lv.state === "ok" && lv.t.opts.length ? lv.t : transitOpts(src, dest, c);
          const nx = (t.opts || []).filter(y => y.slack >= 0 && y.dep > sel.dep).sort((p, q) => p.eta - q.eta)[0];
          if (nx) { const old = sel.c.d; sel = { ...nx, start: nx.dep - nx.wa, total: nx.eta - (nx.dep - nx.wa), cost: costOf(nx.c, c.key) }; toast(`趕不上 ${old} 那班了，改搭 ${sel.c.d} 的車`); }
        }
      }
      fillPs(sel, c.key);
      const wa = walkRoute(src, sel.a), wam = wa ? wa.len / WALK : llD(src, sel.a) * 1.3 / WALK;
      const pick = { ...sel, wa: wam, slack: sel.dep - (c.min + wam) };
      return { mode: "transit", pick, wa, wb: walkRoute(sel.b, dest), away, src, t: cards?.t || {} };
    }
    if (k === "walk") {
      const w = walkRoute(src, dest);
      if (w) return { mode: "walk", w, wmin: w.len / WALK, away, src };
      if ((sd <= 8000 && waiting(D.areas.find(a => inA(a, src) && inA(a, dest)))) || ensureLive(src, dest)) return { mode: "fetch", sd };
    }
    return { mode: "arrow", sd, src };
  };

  // ---------- 下方資訊卡 ----------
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
  const stat = (v, u, u2) => `<div class="nst"><b>${esc(v)}</b><small>${esc(u)}${u2 ? `<i class="nst2">${esc(u2)}</i>` : ""}</small></div>`; // u2：第二行小字（例如（瑞士時間））
  const dParts = m => m < 1000 ? [String(Math.max(10, Math.round(m / 10) * 10)), "公尺"] : [(m / 1000).toFixed(1), "公里"];
  const ridesTxt = c => c.l.filter(l => l.w == null).map(l => l.k).join(" → ");
  const FOOT = `<p class="note">地圖資料 © OpenStreetMap 貢獻者・班次來自 SBB 時刻表。事先存好的班次不知道誤點或改月台，有網路時用 SBB App 確認。</p>`;
  const sbbBtns = (o, d) => {
    if (navigator.onLine === false) return `<p class="nvwarn">現在沒有網路：到有網路的地方用 SBB App 查，或請車站櫃台的人幫忙。</p>`;
    const a = o && nearStop(o), b = d && nearStop(d);
    const st = s => ({ value: s.id, type: "ID", label: s.n });
    const web = a && b && a.id !== b.id ? `https://www.sbb.ch/en?stops=${encodeURIComponent(JSON.stringify([st(a), st(b)]))}` : "https://www.sbb.ch/en";
    const app = /android/i.test(navigator.userAgent) ? "https://play.google.com/store/apps/details?id=ch.sbb.mobile.android.b2c" : "https://apps.apple.com/app/id294855237";
    return `<div class="nvsbb"><a class="btn big" href="${app}" target="_blank" rel="noopener">📱 用 SBB App 查</a><a class="btn big ghost" href="${esc(web)}" target="_blank" rel="noopener">🌐 SBB 網站查班次${a && b && a.id !== b.id ? `<small>${esc(a.n)} → ${esc(b.n)}</small>` : ""}</a></div>`;
  };
  // 一鍵改用 Apple 地圖（Android 用 Google 地圖）或 SBB 網站／App 看即時誤點
  const sbbWeb = (o, d) => {
    const a = o && nearStop(o), b = d && nearStop(d), st = s => ({ value: s.id, type: "ID", label: s.n });
    return a && b && a.id !== b.id ? `https://www.sbb.ch/en?stops=${encodeURIComponent(JSON.stringify([st(a), st(b)]))}` : "https://www.sbb.ch/en";
  };
  const extBtns = (o, d, mode) => {
    if (navigator.onLine === false || !d || S.IN_CLAUDE || mode === "walk" || !inSwiss(d) || (o && !inSwiss(o))) return "";
    return `<div class="nvext one"><a class="btn ghost" href="${esc(sbbWeb(o, d))}" target="_blank" rel="noopener">🚆 用 SBB 看即時誤點、改月台</a></div>`;
  };
  const sheet = (sum, more, open) => {
    $("navsum").innerHTML = sum;
    $("navinfo").innerHTML = more;
    if (open != null) sheetOpen = open;
    $("navsheet").classList.toggle("open", sheetOpen);
    sizeSheet();
  };
  const setSheet = (open, fullH = false) => { sheetOpen = open; sheetFull = open && fullH; sheetPeek = false; $("navsheet").classList.toggle("open", open); sizeSheet(); };
  // 高度分四段：0 收起、1 只露出第一張卡片（只有比較交通方式時）、2 一半、3 幾乎全螢幕
  const lvl = () => !sheetOpen ? 0 : sheetFull ? 3 : sheetPeek && stage === "compare" ? 1 : 2;
  const setLvl = n => {
    n = Math.max(0, Math.min(3, n));
    sheetOpen = n > 0; sheetFull = n === 3; sheetPeek = n === 1;
    $("navsheet").classList.toggle("open", sheetOpen); sizeSheet();
  };
  const stepLvl = dir => { let n = lvl() + dir; if (n === 1 && stage !== "compare") n += dir; setLvl(n); };
  // 資訊卡像 Apple 地圖一樣有幾種高度：收起（只看摘要）、只露出第一張卡片、一半、幾乎全螢幕（上面留一點地圖）
  //  打開時高度固定，下面的班次清單才有地方捲動（字體放大時 zoom 會把 px 乘上 1.15，所以先除掉）
  const sizeSheet = () => {
    const el = $("navsheet"), w = $("nvwrap"); if (!el || !w) return;
    const z = document.documentElement.classList.contains("big") ? 1.15 : 1;
    const full = sheetOpen && sheetFull;
    if (!sheetOpen) sheetFull = false;
    w.classList.toggle("sheetfull", full); el.classList.toggle("full", full);
    el.style.maxHeight = "";
    if (!sheetOpen) { el.style.height = ""; return; }
    const H = w.clientHeight || innerHeight, top = $("nvtop")?.offsetHeight || 0, ban = $("navban")?.offsetHeight || 0;
    let h = full ? H - top - ban - 56 : Math.max(260, Math.min(H * 0.58, H - top - ban - 190)); // 地圖至少留 200px
    w.classList.toggle("sheetpeek", lvl() === 1);
    if (lvl() === 1) {
      // 只露出第一張卡片：量第一張卡片的底到資訊卡頂端（畫面上的 px，字體放大時已經乘過 1.15）
      const m = $("navinfo"), c1 = m?.querySelector(".nvcards > .nvcard, .nvcards > .nvwait, .nvcards > .nvfar"), st = el.getBoundingClientRect().top;
      if (c1) { const cb = c1.getBoundingClientRect().bottom; if (cb > st) h = cb - st + m.scrollTop + 14 * z; }
      // 地圖沒被擋住的部分至少佔畫面 40%（卡片太高就停在這裡，卡片裡面可以捲）
      const mp = map.getBoundingClientRect(), hn = $("nvhint"), t0 = hn && !hn.hidden ? Math.max(mp.top, hn.getBoundingClientRect().bottom) : mp.top;
      const cap = w.getBoundingClientRect().bottom - t0 - innerHeight * 0.4 - 4;
      h = Math.max(120 * z, Math.min(h, cap));
    }
    el.style.height = `${Math.round(h / z)}px`;
  };
  sizeSheet(); addEventListener("resize", sizeSheet);
  // 上面的「從／到」展開或收起時，資訊卡高度跟著重算
  //  （等下一格再算：在 ResizeObserver 裡直接改高度，地圖跟著變大小，瀏覽器會報「ResizeObserver loop」）
  let szRaf = 0;
  try { new ResizeObserver(() => { cancelAnimationFrame(szRaf); szRaf = requestAnimationFrame(sizeSheet); }).observe($("nvtop")); } catch {}
  // 往下拉收起、往上拉展開（拉手、摘要列）；移動很少就當成點一下
  let drag = null, dragEnd = 0;
  {
    const el = $("navsheet");
    el.addEventListener("pointerdown", e => {
      if (!e.target.closest(".navgrab, [data-nsheet]") || e.target.closest("button:not(.navgrab), input, a, select")) return;
      drag = { y: e.clientY, id: e.pointerId, dy: 0, on: false };
    });
    addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.dy = e.clientY - drag.y;
      if (!drag.on && Math.abs(drag.dy) > 8) { drag.on = true; try { el.setPointerCapture(e.pointerId); } catch {} }
      if (drag.on) el.style.transform = `translateY(${drag.dy > 0 ? (sheetOpen ? drag.dy : 0) : Math.max(-24, drag.dy / 3)}px)`;
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null; el.style.transform = "";
      if (!d.on) return;
      dragEnd = Date.now(); sheetTouched = true;
      // 往下拉：全螢幕 → 一半 → 第一張卡片 → 收起（拉很多就直接收起）；往上拉反過來
      if (d.dy > 30 && sheetOpen) { if (d.dy >= 220) setLvl(0); else stepLvl(-1); }
      else if (d.dy < -30) stepLvl(1);
    };
    addEventListener("pointerup", end); addEventListener("pointercancel", end); // 聽整個視窗：用滑鼠拖出資訊卡外也收得到
  }
  // 像 Apple 地圖：在清單上滑也能拉資訊卡（一半時往上滑 → 幾乎全螢幕；清單捲到最上面再往下滑 → 變小）
  {
    const m = $("navinfo"), el = $("navsheet");
    let t = null;
    m.addEventListener("touchstart", e => {
      t = sheetOpen && e.touches.length === 1 ? { y: e.touches[0].clientY, down: m.scrollTop <= 0, up: !sheetFull, on: "", dy: 0 } : null;
    }, { passive: true });
    m.addEventListener("touchmove", e => {
      if (!t) return;
      const dy = t.dy = e.touches[0].clientY - t.y;
      if (!t.on) {
        if (dy > 8 && t.down) t.on = "down";
        else if (dy < -8 && t.up) t.on = "up";
        else if (Math.abs(dy) > 8) { t = null; return; } // 交給清單自己捲
        else return;
      }
      e.preventDefault();
      el.style.transform = `translateY(${t.on === "down" ? Math.max(0, dy) : Math.max(-24, dy / 3)}px)`;
    }, { passive: false });
    const fin = () => {
      if (!t) return;
      const d = t; t = null; el.style.transform = "";
      if (!d.on) return;
      dragEnd = Date.now(); sheetTouched = true;
      if (d.on === "down" && d.dy > 60) { if (d.dy >= 220) setLvl(0); else stepLvl(-1); }
      else if (d.on === "up" && d.dy < -40) { stepLvl(1); m.scrollTop = 0; }
    };
    m.addEventListener("touchend", fin); m.addEventListener("touchcancel", fin);
  }
  // 瀏覽地圖時
  let navStat = "";
  let navErr = "";
  const drawBrowse = () => {
    $("navban").innerHTML = "";
    $("nvwrap").classList.toggle("noerr", !navErr);
    if (navErr) sheet(`<div class="nsrow"><div class="nst wide"><b>🗺️ 地圖</b><small>${esc(navErr)}</small></div></div>`, "", false);
  };
  // 比較交通方式
  const drawCards = () => {
    $("navban").innerHTML = "";
    const k = cards, c = clk(), tz = tzH();
    const n = (k.walk ? 1 : 0) + (k.opts?.length || 0);
    const head = `<div class="nsrow nvch0" data-nsheet><div class="nst wide"><b>怎麼去 ${esc(dest.n)}</b><small class="nvpull">${n ? `往上拉看 ${n} 種走法` : "往上拉看詳細"}</small></div><button type="button" class="nend nx sm nvfav${isFav(dest) ? " on" : ""}" data-nfav aria-label="${isFav(dest) ? "取消收藏" : "收藏這個地點"}" aria-pressed="${isFav(dest)}">${isFav(dest) ? "★" : "☆"}</button><button type="button" class="nend nx sm" data-nclear aria-label="取消">✕</button></div>`
      ;
    let more = "";
    if (k.wait) {
      const date = listDay(), list = [stayOf(date), ...todayPlaces(date)].filter((p, i, a) => p && a.indexOf(p) === i && !same(p, dest)).slice(0, 8);
      more = `<div class="nvwait"><b>📡 正在找你的位置…</b><small>${esc(gpsErr || "到戶外比較快，GPS 不用網路")}</small></div>
        <h4>或選你現在在哪：</h4><div class="navlist">${list.map(p => `<button type="button" class="navit" data-nfrom="${p.id}"><i>${ICON[p.k] || "📍"}</i><span><b>${esc(p.n)}</b></span></button>`).join("")}</div>`;
    } else if (k.here) more = `<div class="nvwait"><b>🎉 你已經在 ${esc(dest.n)} 附近了</b><small>看一下四周的招牌。</small></div>`;
    else if (!k.walk && !k.fetching && !k.opts.length && k.lvBusy) more = `<div class="nvwait"><b>🔍 正在查班次…</b><small>大約幾秒鐘</small></div>`;
    else if (k.far) more = `<div class="nvfar"><b>🚆 太遠了，請搭車</b><small>直線 ${fmtD(k.sd)}，走路不適合，而且手機裡沒有存這段的班次。</small></div>${sbbBtns(k.o, dest)}`;
    else {
      const walkCard = k.walk ? `<button type="button" class="nvcard${k.rec === "walk" ? " rec" : ""}" data-ncard="walk">
          <div class="nvct"><i>🚶</i><b>走路 ${fmtM(k.walk.min)}</b>${k.rec === "walk" ? `<em class="nvrec">推薦</em>` : ""}</div>
          <div class="nvcd">${fmtD(k.walk.len)}・<span class="cost ok">免費</span>・約 ${hm(c.min + k.walk.min)} 到${tz}</div>
          ${k.walk.min > 40 ? `<p class="nvwarn">走路很遠，建議搭車</p>` : ""}</button>`
        : k.fetching ? `<div class="nvcard dim"><div class="nvct"><i>🚶</i><b>${k.opens ? "讀取" : "下載"}附近的街道中…</b></div><div class="nvcd">大約幾秒鐘，好了就會算出走路路線</div></div>` : "";
      const tCards = k.opts.map(x => `<button type="button" class="nvcard${k.rec === x.id ? " rec" : ""}" data-ncard="${esc(x.id)}">
          <div class="nvct"><i>🚆</i><b>${esc(x.c.d)} → ${hm(x.eta)}${tz}</b>${x.plan ? `<em class="nvrec">行程上這班</em>` : k.rec === x.id ? `<em class="nvrec">推薦</em>` : ""}</div>
          <div class="nvcd">全程約 ${fmtM(x.total)}（含走路）・${x.c.c ? `轉 ${x.c.c} 次` : "直達"}</div>
          <div class="nvcl">${esc(ridesTxt(x.c))}</div>
          <div class="nvcc">${costHTML(x.cost) || `<span class="cost chk">價格請看 SBB App</span>`}</div>
          <em class="nvslack${x.slack < 2 && !c.set ? " hurry" : ""}">走到 ${esc(x.a.n)} 約 ${fmtM(x.wa)}，${x.slack < 2 && !c.set ? "要快一點" : `${hm(Math.floor(x.start))}${tz} 前出門就來得及${c.set ? "" : `（還有 ${Math.round(x.slack)} 分鐘）`}`}</em>
        </button>`).join("");
      const sbbL = navigator.onLine !== false && !S.IN_CLAUDE && inSwiss(dest) ? `・<a href="${esc(sbbWeb(k.o, dest))}" target="_blank" rel="noopener">SBB 看誤點 ↗</a>` : "";
      const src = k.opts.length ? `<p class="note">${k.live ? "🟢 即時時刻表（SBB）" : `📦 事先存好的班次（${k.t.est ? `沒有存 ${md(c.key)} 的，用 ${md(k.t.date || c.key)} 的時刻表估計` : md(k.t.date || c.key)}）`}${k.lvBusy ? "・正在查即時班次…" : ""}${sbbL}</p>` : k.lvBusy ? `<p class="note">正在查即時班次…</p>` : "";
      const arrow = k.arrow ? `<div class="nvfar"><b>🧭 這裡沒有路線</b><small>${inSwiss(k.o) ? "附近沒有存街道地圖，也沒有存到班次。" : "目的地離你太遠，走路不適合。"}可以看直線方向走：</small></div><button type="button" class="btn big ghost" data-ncard="arrow">🧭 看方向（直線 ${fmtD(k.sd)}）</button>${inSwiss(k.o) ? sbbBtns(k.o, dest) : ""}` : "";
      more = `${walkCard}${tCards}${src}${arrow}${!k.walk && !k.fetching && k.opts.length ? `<p class="note">走路沒有路線（太遠或沒有存街道地圖）。</p>` : ""}`;
    }
    if (!sheetTouched) { sheetOpen = true; sheetFull = false; sheetPeek = true; } // 還沒動過：一律打開到只露出第一張卡片（第一次從行程點進來時，資訊卡有時會是收起的）
    sheet(head, `<div class="nvcards">${more}</div>${gmapsP()}${FOOT}`);
  };
  const legsHTML = (c, a, wa, wb) => {
    const li = [];
    li.push(`<li><i>🚶</i><span>走到 <b>${esc(a.n)}</b>（約 ${fmtM(wa)}）</span></li>`);
    for (const l of c.l) {
      if (l.w != null) { li.push(`<li><i>🚶</i><span>在站內／附近走到 ${esc(l.t)}${l.w ? `（約 ${l.w} 分鐘）` : ""}</span></li>`); continue; }
      li.push(`<li><i>🚆</i><span><b>${esc(l.fd)}</b> 從 ${esc(l.f)}${l.fp ? ` <i class="pl">月台 ${esc(l.fp)}</i>` : ""} 搭 <b>${esc(l.k)}</b>${l.to ? `（往 ${esc(l.to)}）` : ""}<br><b>${esc(l.ta)}</b> 在 ${esc(l.t)} 下車${l.tp ? ` <i class="pl">月台 ${esc(l.tp)}</i>` : ""}</span></li>`);
    }
    li.push(`<li><i>🏁</i><span>下車後走到 <b>${esc(dest.n)}</b>（約 ${fmtM(wb)}）</span></li>`);
    return `<ol class="navsteps">${li.join("")}</ol>`;
  };
  const drawInfo = () => {
    if (!dest) return;
    const o = here(), mode = plan?.mode || "wait", c = clk(), now = c.min, pv = from !== ME && !started, tz = tzTxt();
    // 資訊卡預設收起（地圖才夠大）；「開始導航」「改從我的位置出發」放在收起時也看得到的地方
    if (mode + pv !== lastMode) { sheetOpen = ["wait", "arrow", "far"].includes(mode); sheetFull = false; lastMode = mode + pv; }
    const gps = o ? `GPS ±${Math.round(o.acc)} 公尺` : gpsErr || "📡 定位中…";
    let ban = "", sum = "", more = "";
    const startBtn = pv ? `<p class="note">現在是路線預覽（從 ${esc(from.n)} 出發）。按「開始導航」之後會跟著你的 GPS 走。</p>` : "";
    const awayBox = plan?.away ? `<div class="nvfar"><b>你現在不在起點附近</b><small>離 ${esc(from.n)} 還有 ${fmtD(plan.away)}。先走到起點，或直接從現在的位置出發。</small></div>` : "";
    const extra = pv && ["walk", "transit", "arrow", "far"].includes(mode) ? `<div class="nsx"><button type="button" class="btn big" data-nstart>▶ 開始導航</button></div>`
      : plan?.away ? `<div class="nsx"><button type="button" class="btn big ghost" data-nfromme>📍 改從我的位置出發</button></div>` : "";
    if (mode === "wait") {
      ban = banner(emo("📡"), "正在找你的位置", "到戶外比較快，GPS 不用網路");
      sum = `<div class="nst wide"><b>等待定位</b><small>要允許網站使用定位</small></div>`;
      more = `<p class="note">在室內或車站裡可能要等一下。也可以按上面的「✎」改出發地。</p>`;
    } else if (mode === "fetch") {
      ban = banner(emo("⬇️"), "下載附近的街道中…", "這裡不在存好的離線地圖裡，用網路抓一下");
      sum = stat(...dParts(plan.sd)) + `<div class="nst wide"><b>請稍等</b><small>大約幾秒鐘</small></div>`;
      more = `<p class="note">存好的離線地圖只有瑞士行程會去的地方。其他地方有網路時，會當場下載附近的街道來帶路。</p>`;
    } else if (mode === "done") {
      ban = banner(TURN["到達"], "已到達", esc(dest.n));
      sum = stat(hm(now), "抵達", tz) + stat("🎉", "玩得開心");
      more = `<p>${esc(dest.n)} 就在附近，看一下四周的招牌。</p>`;
    } else if (mode === "walk") {
      const pos = started && o && !plan.away ? o : plan.src;
      // 預覽、還沒走到起點：用整條路線的長度（和比較卡片同一個值）
      const pr = progress(plan.w, pos), rem = pv || plan.away ? plan.w.len : pr.rem, min = rem / WALK, t = pr.turn;
      ban = pv ? banner(emo("👀"), "路線預覽", `🚶 走路 ${fmtM(plan.wmin)}・${fmtD(plan.w.len)}`)
        : plan.away ? banner(emo("🚶"), `先到起點`, `${esc(from.n)}・離你 ${fmtD(plan.away)}`)
        : pr.rem < 40 ? banner(TURN["到達"], "快到了", esc(dest.n))
        : t ? banner(TURN[t.dir] || TURN["直走"], fmtD(t.d), `${t.dir}${t.nm ? `，進入 ${esc(t.nm)}` : ""}`)
        : banner(TURN["直走"], fmtD(pr.rem), `沿著藍線走到 ${esc(dest.n)}`);
      sum = stat(hm(now + min), "抵達", tz) + stat(String(Math.max(1, Math.round(min))), "分鐘") + stat(...dParts(rem));
      more = `${startBtn}${awayBox}
        ${plan.wmin > 40 ? `<p class="nvwarn">走路很遠，建議搭車。</p>` : ""}
        ${areaAt(plan.src.lat, plan.src.lon)?.live ? `<p class="note">這一帶的街道是剛剛用網路下載的，沒有存在手機裡。</p>` : ""}
        ${dest.ap ? `<p class="note">⚠️ 這個地點的位置是大概的（城鎮中心），快到時看一下路標。</p>` : ""}
        <p class="note">🚶 走路速度用每分鐘約 75 公尺估算，帶著長輩小孩慢慢走也來得及。</p>`;
    } else if (mode === "transit") {
      const { pick } = plan, l0 = pick.c.l.find(l => l.w == null) || {};
      // （瑞士時間）放在「路線預覽」旁邊：放在下一行的時間後面，字太多會折成兩行、地圖變小
      ban = pv ? banner(emo("👀"), `路線預覽${tz ? `<small class="nbtz">${tz}</small>` : ""}`, `${esc(pick.c.d)} 搭 ${esc(l0.k || "")}・${hm(pick.eta)} 到`)
        : plan.away ? banner(emo("🚶"), `先到起點`, `${esc(from.n)}・離你 ${fmtD(plan.away)}`)
        : banner(emo("🚆"), `${esc(pick.c.d)} 搭 ${esc(l0.k || "")}`, `${esc(pick.a.n)}${l0.fp ? `・月台 ${esc(l0.fp)}` : ""}・${pick.slack < 2 ? "要快一點！" : `還有 ${Math.round(pick.slack)} 分鐘`}`);
      // 預覽：分鐘數和比較卡片一樣是「全程」（抵達減掉出門時間）
      sum = stat(hm(pick.eta), "抵達", tz) + stat(String(Math.max(1, Math.round(pv ? pick.total : pick.eta - now))), "分鐘", pv ? "（全程）" : "") + (pick.c.c ? stat(String(pick.c.c), "次轉車") : stat("直達", "不用轉車"));
      more = `${startBtn}${awayBox}
        <div class="nvcc">${costHTML(pick.cost) || ""}</div>
        <p class="note">${plan.t.live ? "🟢 即時時刻表（SBB）" : plan.t.est ? `沒有存 ${md(c.key)} 的班次，用 ${md(plan.t.date)} 的時刻表估計，可能不同` : `${md(plan.t.date || c.key)} 的班次（事先存好的）`}</p>
        ${legsHTML(pick.c, pick.a, pick.wa, pick.wb)}
        ${pv ? "" : `<button type="button" class="btn big" data-nride>🚆 我上車了</button>`}
        <p class="note">地圖上的藍線是走到 ${esc(pick.a.n)} 的路，紫色線是搭車。</p>`;
    } else if (mode === "ride") {
      const x = plan.x, { ls, i, l: nx } = legNow(x, now), nn = ls[i + 1];
      const sl = stopsLeft(nx, c.key, o, now), al = endOf(nx.tc, nx.t), dA = o && al ? dist(o.lat, o.lon, ...wllA(al)) : null;
      // 快到了：下一站就要下車，而且離下車站 2 公里內（沒有 GPS 就看時間：到站前 3 分鐘）
      //  只看「下一站」不夠：中間不停的快車一上車就是「下一站」
      const soon = (!sl || sl.left <= 1) && (dA != null ? dA < 2000 : toMin(nx.ta) - now <= 3);
      if (soon) alertOff(x, nx);
      const tot = Math.max(1, toMin(nx.ta) - toMin(nx.fd)), pct = Math.min(100, Math.max(0, (now - toMin(nx.fd)) / tot * 100));
      const after = nn ? `轉 ${esc(nn.k)}${nn.fp ? `・月台 ${esc(nn.fp)}` : ""}・${esc(nn.fd)} 開` : `下車後走約 ${fmtM(x.wb)} 到目的地`;
      ban = soon ? banner(emo("🔔"), sl?.left === 0 ? `到了，在 ${esc(nx.t)} 下車` : `下一站下車：${esc(nx.t)}`, `${esc(nx.ta)} 到・${after}`)
        : banner(emo("🚆"), `${esc(nx.ta)} ${esc(nx.t)} 下車`, `${sl ? `還有 ${sl.left} 站・` : ""}${after}`);
      sum = stat(hm(x.eta), "抵達", tz) + stat(String(Math.max(0, Math.round(toMin(nx.ta) - now))), ls.length > 1 ? "分鐘下車" : "分鐘") + (sl ? stat(String(sl.left), "站") : stat(...dParts(o ? llD(o, dest) : 0)));
      more = `<div class="nvprog" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><div class="nvprt"><b>${esc(nx.f)}</b><b>${esc(nx.t)}</b></div><div class="nvbar"><i style="width:${pct.toFixed(1)}%"></i></div><div class="nvprt"><small>${esc(nx.fd)}</small><small>${sl?.next && sl.left > 1 ? `下一站 ${esc(sl.next[2])}` : ""}</small><small>${esc(nx.ta)}</small></div></div>
        ${legsHTML(x.c, x.a, x.wa, x.wb)}
        <button type="button" class="btn big" data-nleave>我下車了</button>
        <p class="note">${o ? "" : "車廂裡收不到 GPS 時，地圖上的 🚆 是照時刻表估計的位置。"}靠近 ${esc(x.b.n)} 時會自動換成走路路線。</p>`;
    } else if (mode === "far") {
      ban = banner(emo("🚆"), "太遠了，請搭車", `直線 ${fmtD(plan.sd)}`);
      sum = stat(...dParts(plan.sd)) + `<div class="nst wide"><b>請搭車</b><small>手機裡沒有存這段班次</small></div>`;
      more = `<p class="note">走路不適合，手機裡也沒有存從這附近到目的地的班次。</p>${sbbBtns(plan.src, dest)}<a class="btn ghost" href="#days">看今天的行程和車票卡</a>`;
    } else if (mode === "arrow") {
      ban = banner(`<svg class="nbarrow" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 40 42 24 33 8 42Z"/></svg>`, `直線 ${fmtD(plan.sd)}`, heading != null ? "手機朝前，跟著箭頭走" : "北方朝上・按 🧭 打開指南針");
      sum = stat(...dParts(plan.sd)) + `<div class="nst wide"><b>看方向走</b><small>這裡沒有路線</small></div>`;
      more = `<p class="note">${inSwiss(plan.src) ? "附近沒有存街道地圖，也沒有存到班次。有網路時可以用 SBB App 查，或叫計程車。" : "目的地離你太遠，走路不適合，箭頭指的是直線方向。"}</p>`;
    }
    $("navban").innerHTML = ban;
    // 預覽：小字寫出發時間，點了回到比較交通方式修改
    const nto = pv ? `<button type="button" class="nto nvback2" data-ncmp>${when ? `${md(when.date)} ${hm(when.min)} 出發` : "現在出發"}・<u>改時間或交通方式</u></button>` : `<p class="nto">前往 <b>${esc(dest.n)}</b>・${gps}</p>`;
    const ext = ["transit", "ride"].includes(mode) ? extBtns(started && o ? o : plan.src || (mode === "ride" ? plan.x.a : o), dest, "transit") : "";
    sheet(`<div class="nsrow" data-nsheet>${sum}<button type="button" class="nend" data-nend>結束</button></div>${extra}${nto}`,
      `<div class="navcard">${more}</div>${ext}${gmapsP()}${FOOT}`);
    updArrow();
  };
  const bearing = (o, d) => Math.atan2(gx(d.lon) - gx(o.lon), gy(d.lat) - gy(o.lat)) / RAD;
  const updArrow = () => {
    const el = document.querySelector("#navban .nbarrow"), o = here() || origin();
    if (!el || !o || !dest) return;
    const b = bearing(o, dest), rel = heading != null ? b - heading : b;
    el.style.transform = `rotate(${rel}deg)`;
  };
  // 回到比較交通方式
  const toCompare = () => { stage = "compare"; resetTrip(); sheetOpen = true; sheetTouched = false; topOpen = false; autoFit = true; drawTop(); replan(); };
  // 結束：回到看地圖，「從」回到我的位置
  //  畫面：真正導航過 → 以我的位置為中心（城市大小）；從看地圖進來 → 回到原本的畫面；從別頁的導航按鈕進來 → 今天住的城市
  const endNav = () => {
    const wasGo = started && stage === "go", g = here();
    from = ME; dest = null; stage = "browse"; resetTrip(); topOpen = false;
    sheetOpen = false; closePop(); stopFling();
    view.follow = false; view.rot = 0;
    if (wasGo && g) { view.x = gx(g.lon); view.y = gy(g.lat); view.s = 0.35; }
    else if (browseView) Object.assign(view, browseView);
    else homeView();
    browseView = null;
    drawTop(); replan();
  };

  // ---------- 手機的返回鍵：一步一步退（選地點 → 地圖；導航 → 比較交通方式 → 看地圖），不是直接離開這一頁 ----------
  //  從行程點進來的（browseView 是空的）不攔：按返回就回到行程
  const onNav = () => location.hash === "#nav";
  S.overlay?.add({ on: () => onNav() && stage !== "browse" && !!browseView, close: () => { if (stage === "go" && dest?.k !== "wc") toCompare(); else endNav(); } });
  S.overlay?.add({ on: () => onNav() && !!mapPick, close: () => { mapPick = null; hint(null); } });
  S.overlay?.add({ on: () => onNav() && full, close: () => setFull(false) });
  S.overlay?.add({ el: $("nvpick"), close: closePick });

  // ---------- 小提示（地圖上方一行） ----------
  const hint = (txt, btn) => {
    const el = $("nvhint");
    if (!txt) { el.hidden = true; el.innerHTML = ""; return; }
    el.hidden = false; el.innerHTML = `<span>${esc(txt)}</span>${btn || ""}`;
  };
  // 地圖載入中：還沒有東西可以看時放在中間；之後只在左下角放一小條
  let loadSig = "";
  const drawLoad = () => {
    const el = $("nvload"); if (!el) return;
    const mb = n => (n / 1048576).toFixed(1), got = Math.min(dl.total, [...dl.done.values()].reduce((a, b) => a + b, 0));
    const street = !!D && D.areas.some(a => a.W), mid = !navErr && (!D || (!!opening && !street));
    const down = dl.run.size > 0 && dl.total > got; // 真的在下載（不是從手機裡讀）
    const pill = !mid && ((opening && view.s >= 0.06) || down);
    el.hidden = !mid && !pill; el.classList.toggle("mid", mid);
    const pc = dl.total ? Math.round(got / dl.total * 100) : 0;
    const bar = down ? `<i class="nvbar"><u style="width:${pc}%"></u></i>` : "";
    const html = mid ? `<b>🗺️ 地圖載入中…</b>${down ? `<span>${mb(got)}／${mb(dl.total)} MB</span>` : ""}${bar}${dl.first ? `<small>第一次要下載約 ${Math.max(1, Math.round(dl.total / 1048576))} MB，建議連 Wi-Fi</small>` : ""}`
      : pill ? (down ? `<span>🗺️ 離線地圖下載中 ${mb(got)}／${mb(dl.total)} MB</span>${bar}${dl.first ? "<small>第一次下載，建議連 Wi-Fi</small>" : ""}` : "<span>🗺️ 街道載入中…</span>") : "";
    if (html !== loadSig) { loadSig = html; el.innerHTML = html; }
  };
  // 拖到沒有存離線地圖的地方：有網路就下載附近街道，沒網路就提示
  let areaT = 0;
  const checkArea = () => {
    if (!D || stage !== "browse" || mapPick) return;
    const W = map.clientWidth, H = map.clientHeight; if (!W) return;
    const [x, y] = toW(W / 2, H / 2), c = wll(x, y);
    if (live.busy) { hint("下載這附近的街道中…"); return; }
    const sa = areaAt(c.lat, c.lon);
    if (view.s >= 0.2 && sa && !sa.W && sa.fail) { hint("這裡的街道還沒下載到手機，有網路時會自動下載"); setTimeout(laterArea, 15000); return; }
    if (view.s < 0.2 || sa) { hint(null); return; }
    if (navigator.onLine === false) { hint("這裡沒有存離線地圖，有網路時會自動下載"); return; }
    hint(ensureLive(c) ? "下載這附近的街道中…" : null);
  };
  const laterArea = () => { clearTimeout(areaT); areaT = setTimeout(checkArea, 800); };

  // ---------- 廁所 ----------
  const ymd = s => { const [y, m, d] = String(s || "").split("-").map(Number); return y ? `${y}年${m}月${d}日` : "○年○月○日"; };
  const WCNOTE = () => `廁所資料來自 OpenStreetMap（${ymd(D?.toiletsAt)}下載），可能不完整。瑞士車站的廁所大多要付費（約 CHF 1–1.50），很多可以刷卡或用手機付款`;
  // 這一帶有沒有存廁所資料（只有事先存好的瑞士地圖區域有；台灣示範、即時下載的地方沒有）
  const hasWC = p => !!(D?.wc?.length && p && D.areas.some(a => !a.live && !a.ride && inA(a, p)));
  const viewCenter = () => { const [x, y] = toW(map.clientWidth / 2, map.clientHeight / 2); return wll(x, y); };
  const wcState = w => { const o = openNow(w.hrs); return o === true ? "現在開著" : o === false ? "現在關著" : "不確定有沒有開"; };
  // 最近的廁所：2 公里內，跳過確定關著的；確定開著的優先，除非不確定的那間近 150 公尺以上
  const nearestWC = o => {
    if (!D?.wc?.length || !o) return null;
    const z = swissNow();
    let c = D.wc.map(w => ({ w, d: llD(o, w), open: openNow(w.hrs, z) })).filter(x => x.d <= 2000 && x.open !== false).sort((a, b) => a.d - b.d).slice(0, 10);
    if (!c.length) return null;
    // 有街道地圖就用走路距離比
    for (const x of c) { const r = walkRoute(o, x.w); if (r) x.d = r.len; }
    c.sort((a, b) => a.d - b.d);
    const op = c.find(x => x.open === true), un = c.find(x => x.open == null);
    const best = op && (!un || un.d >= op.d - 150) ? op : un || op;
    return { ...best, anyHours: c.some(x => x.open != null) };
  };
  const wcGo = (w, src) => {
    closePop(); hint(null);
    if (src) { from = { n: src.n, lat: src.lat, lon: src.lon, k: "pin", x: gx(src.lon), y: gy(src.lat) }; }
    else from = ME;
    if (stage === "browse") saveBrowse();
    dest = pt(w); resetTrip();
    chosen = { kind: "walk" }; stage = "go"; started = from === ME; lastMode = ""; topOpen = false; autoFit = true;
    drawTop(); replan(); fitRoute(true);
  };
  const goNearestWC = () => {
    const g = here(), o = g || viewCenter();
    if (!hasWC(o)) { hint("這裡沒有存廁所資料"); setTimeout(() => { if (/廁所資料/.test($("nvhint").textContent)) hint(null); }, 4000); return null; }
    const r = nearestWC(o);
    if (!r) { toast("附近沒有找到廁所資料"); return null; }
    if (!r.anyHours) toast("附近的廁所都沒寫開放時間，先帶你去最近的");
    wcGo(r.w, g ? null : { n: "地圖中心", lat: o.lat, lon: o.lon });
    return r;
  };
  // 分類標籤：一次只選一個，再點一次取消
  const setFilt = f => {
    filt = FILTS.includes(f) ? f : null; S.store?.set("swiss27-navf", filt); S.store?.set("swiss27-wc", filt === "wc");
    if (pop && pop.p.k === "wc" && filt !== "wc") closePop();
    const h = $("nvhint").textContent;
    if (filt === "wc" && !hasWC(here() || viewCenter())) hint("這裡沒有存廁所資料");
    else if (filt === "wc" && !S.store?.get("swiss27-wcnote", false)) { S.store?.set("swiss27-wcnote", true); hint(WCNOTE(), `<button type="button" class="nvhx" data-nhintx>知道了</button>`); } // 第一次打開廁所：說明跳一次
    else if (/廁所/.test(h)) hint(null);
    if (stage === "browse") drawTop();
    draw();
  };
  const setWC = on => setFilt(on ? "wc" : null);
  const wcPopHTML = w => {
    const g = here(), r = g ? walkRoute(g, w) : null, d = g ? (r ? r.len : llD(g, w)) : null;
    const fee = ["不確定要不要付費", "免費", "要付費"][w.fee];
    const rows = [
      `<li>${w.fee === 1 ? "✅" : w.fee === 2 ? "🪙" : "❔"} ${fee}</li>`,
      `<li>🕒 ${w.hrs ? `${esc(w.hrs)}・<b>${wcState(w)}</b>` : "開放時間不確定"}</li>`,
      w.whl ? `<li>♿ ${["", "無障礙可以用", "無障礙：部分可以", "沒有無障礙設施"][w.whl]}</li>` : "",
      w.chg ? `<li>🚼 ${w.chg === 1 ? "有尿布台" : "沒有尿布台"}</li>` : "",
      w.stn ? `<li>🚉 在車站裡或車站旁邊</li>` : "",
      w.cus ? `<li>🍽️ 餐廳或店家的顧客用</li>` : "",
      d != null ? `<li>📏 離你 ${fmtD(d)}${r ? "（走路）" : "（直線）"}</li>` : ""
    ].join("");
    return `<div class="npcard npwc" role="dialog" aria-label="${esc(w.n)}">
      <button type="button" class="npx" data-npclose aria-label="關閉">✕</button>
      <b class="npt">🚻 ${esc(w.n)}</b>
      <ul class="npwcl">${rows}</ul>
      <div class="npbtns one"><button type="button" class="btn" data-npwc>🚶 帶我去</button></div>
      <small class="npsrc">${esc(WCNOTE())}</small>
    </div>`;
  };

  // ---------- 地圖上的小卡片（點圖示、長按） ----------
  const POPK = { stay: "住宿", station: "車站", item: "今天的行程", town: "城鎮", do: "推薦做", eat: "推薦吃", buy: "伴手禮", dine: "餐廳", pin: "地圖上選的位置" };
  const popHTML = p => {
    if (p.k === "wc") return wcPopHTML(p);
    const b = blurb(p), g = here();
    return `<div class="npcard" role="dialog" aria-label="${esc(p.n)}">
      <button type="button" class="npx" data-npclose aria-label="關閉">✕</button>
      <b class="npt">${ICON[p.k] || "📍"} ${esc(p.n)}</b>
      <small class="npk">${esc(POPK[p.k] || KIND[p.k] || "")}${g ? `・離你 ${fmtD(llD(g, p))}` : ""}</small>
      ${b ? `<p class="npb">${esc(b.length > 90 ? b.slice(0, 88) + "…" : b)}</p>` : ""}
      <div class="npbtns"><button type="button" class="btn ghost" data-npfrom>從這裡出發</button><button type="button" class="btn" data-npto>到這裡去</button></div>
      <button type="button" class="npfav${isFav(p) ? " on" : ""}" data-npfav aria-pressed="${isFav(p)}">${isFav(p) ? "★ 已收藏" : "☆ 收藏"}</button>
    </div>`;
  };
  const openPop = (p, more) => { pop = { p, more: more || [], key: `${p.id || ""}|${p.lat}|${p.lon}|${more?.length || 0}` }; $("navpop").dataset.k = ""; drawPop(); };
  const closePop = () => { pop = null; map?.classList.remove("popon"); $("nvwrap")?.classList.remove("popon"); const el = $("navpop"); if (el) { el.hidden = true; el.innerHTML = ""; el.dataset.k = ""; } };
  const drawPop = () => {
    const el = $("navpop"); if (!el) return;
    map.classList.toggle("popon", !!pop); $("nvwrap").classList.toggle("popon", !!pop);
    if (!pop) { el.hidden = true; return; }
    const W = map.clientWidth, H = map.clientHeight, [x, y] = toS(gx(pop.p.lon), gy(pop.p.lat), W, H);
    if (x < -10 || y < -10 || x > W + 10 || y > H + 10) { el.hidden = true; return; }
    el.hidden = false;
    if (el.dataset.k !== pop.key) { el.innerHTML = popHTML(pop.p); el.dataset.k = pop.key;
      if (pop.more.length) el.querySelector(".npcard").insertAdjacentHTML("beforeend", `<div class="npmore"><small>同一個地方還有：</small>${pop.more.slice(0, 12).map((p, i) => `<button type="button" data-npm="${i}">${ICON[p.k] || "📍"} ${esc(p.n)}</button>`).join("")}</div>`);
    }
    // 卡片不要超出畫面左右（字體放大時卡片比較寬）
    const half = (el.firstElementChild?.getBoundingClientRect().width || 300) / 2 + 6;
    el.style.left = Math.min(Math.max(x, half), W - half) + "px"; el.style.top = y + "px";
    // 卡片放在圖示上面；上面放不下就放下面；兩邊都放不下就把地圖往下移一點
    const ch = el.firstElementChild?.getBoundingClientRect().height || 220;
    if (!pop.fit) { pop.fit = true; if (y - ch - 24 < 0 && y + ch + 24 > H && H > ch + 60) { panBy(0, ch + 30 - y); return; } }
    const below = y - ch - 24 < 0 && y + ch + 24 <= H;
    el.classList.toggle("below", below);
    // 地圖太矮、上下都放不下：卡片至少整張留在地圖裡
    if (!below && y - ch - 24 < 0) el.style.top = Math.min(H, ch + 20) + "px";
  };

  // ---------- 地圖 ----------
  let raf = 0, hits = [];
  const draw = () => { if (!raf) raf = requestAnimationFrame(render); };
  const PAL = {
    light: { bg: "#efe9df", water: "#a9cfe0", cas: "#cbbfae", major: "#f6d08d", minor: "#ffffff", ped: "#f1e6f3", foot: "#b0806b", rail: "#777", air: "#555", text: "#2f3a44", halo: "rgba(255,255,255,.92)", route: "#1f6fe0", stop: "#17324d", dest: "#d23a2c", mk: "#ffffff", ovm: "#e8a24a", ovr: "#f2cf8a" },
    dark: { bg: "#18222d", water: "#1f4057", cas: "#0d141b", major: "#7a6236", minor: "#3c4a59", ped: "#4a3d55", foot: "#9a7a68", rail: "#8a8f96", air: "#a0a0a0", text: "#e3e9ee", halo: "rgba(10,16,22,.9)", route: "#5aa2ff", stop: "#9cc3ea", dest: "#ff7a68", mk: "#22303e", ovm: "#9a6a2a", ovr: "#6b5a3a" }
  };
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; };
  const RW = [9, 7, 5.5, 5, 1.6, 1.6]; // 各類道路寬度（公尺）
  // 地圖切成小格（區域很大時只畫看得到的格子，拖曳才順）：每格每一種線一個 Path2D
  //  很長的線段先切成不超過一格長的小段，每一小段放進它中點所在的格子
  const tiler = cs => {
    const cells = new Map();
    const get = (cx, cy) => { const k = (cx + 5000) * 10000 + cy + 5000; let c = cells.get(k); if (!c) { c = { cx, cy, p: {} }; cells.set(k, c); } return c; };
    // 加一條線：pts 是 [x0,y0,x1,y1,…]（或用 ix 取 X、Y 的索引）
    const add = (layer, n, px, py) => {
      let path = null, pk = NaN;
      for (let i = 1; i < n; i++) {
        const x0 = px(i - 1), y0 = py(i - 1), x1 = px(i), y1 = py(i);
        const m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / cs));
        for (let j = 0; j < m; j++) {
          const ax = x0 + (x1 - x0) * j / m, ay = y0 + (y1 - y0) * j / m, bx = x0 + (x1 - x0) * (j + 1) / m, by = y0 + (y1 - y0) * (j + 1) / m;
          const cx = Math.floor((ax + bx) / 2 / cs), cy = Math.floor((ay + by) / 2 / cs), k = cx * 100003 + cy;
          if (k !== pk) { const c = get(cx, cy); path = c.p[layer] || (c.p[layer] = new Path2D()); path.moveTo(ax, ay); pk = k; }
          path.lineTo(bx, by);
        }
      }
    };
    // 看得到的格子（cx, cy 是這組格子自己的座標）
    const vis = (lx, ly, r) => { const out = [], x0 = Math.floor((lx - r) / cs), x1 = Math.floor((lx + r) / cs), y0 = Math.floor((ly - r) / cs), y1 = Math.floor((ly + r) / cs); for (const c of cells.values()) if (c.cx >= x0 && c.cx <= x1 && c.cy >= y0 && c.cy <= y1) out.push(c); return out; };
    return { add, vis, cells };
  };
  const strokeCells = (cells, layer) => { for (const c of cells) { const p = c.p[layer]; if (p) ctx2.stroke(p); } };
  let ctx2 = null;
  const paths = a => {
    if (a.P) return a.P;
    const T = tiler(1000);
    for (const w of a.W) { const ix = w.ix; T.add("r" + w.c, ix.length, i => a.x[ix[i]], i => a.y[ix[i]]); }
    for (const k of ["rail", "air", "river"]) for (const o of a.L[k]) T.add(k, o.length / 2, i => o[2 * i], i => o[2 * i + 1]);
    const water = new Path2D(); for (const o of a.L.water) { water.moveTo(o[0], o[1]); for (let i = 2; i < o.length; i += 2) water.lineTo(o[i], o[i + 1]); water.closePath(); }
    return (a.P = { T, water });
  };
  // 全瑞士總覽：主要道路、鐵路、河（切成 20 公里的格子）、湖、城鎮名稱
  const ovPaths = () => {
    if (!D?.ov) return null;
    if (D.ovP) return D.ovP;
    const ox = gx(8.2), oy = gy(46.8);
    const L = arr => { const q = decode(arr), o = new Float64Array(q.length); for (let i = 0; i < q.length; i += 2) { o[i] = gx(q[i + 1]) - ox; o[i + 1] = gy(q[i]) - oy; } return o; };
    // 一份完整的、一份縮很小時用的簡化版（ov.c）
    const build = (ov, cs) => {
      const T = tiler(cs);
      for (const [c, arr] of ov.roads) { const o = L(arr); T.add("r" + c, o.length / 2, i => o[2 * i], i => o[2 * i + 1]); }
      for (const arr of ov.rail) { const o = L(arr); T.add("rail", o.length / 2, i => o[2 * i], i => o[2 * i + 1]); }
      for (const arr of ov.river) { const o = L(arr); T.add("river", o.length / 2, i => o[2 * i], i => o[2 * i + 1]); }
      const water = new Path2D(); for (const arr of ov.water) { const o = L(arr); water.moveTo(o[0], o[1]); for (let i = 2; i < o.length; i += 2) water.lineTo(o[i], o[i + 1]); water.closePath(); }
      return { T, water };
    };
    const full = build(D.ov, 20000), lite = D.ov.c ? build(D.ov.c, 100000) : full;
    const towns = D.ov.towns.map(([n, la, lo, c]) => ({ n, x: gx(lo / 1e5), y: gy(la / 1e5), c }));
    return (D.ovP = { ox, oy, full, lite, towns });
  };
  // 總覽的底圖
  let ovC = null, ovS = 0, ovSAt = 0, ovT = 0;
  const ovStroke = (c, OV, OL, P, s, rv, setT) => {
    const [lx, ly] = setT(OV.ox, OV.oy), cells = OL.T.vis(lx, ly, rv);
    const st = (color, px) => { c.strokeStyle = color; c.lineWidth = px / s; c.setLineDash([]); };
    c.lineCap = "round"; c.lineJoin = "round"; ctx2 = c;
    st(P.water, 1.4); strokeCells(cells, "river");
    st(P.ovr, 1.3); strokeCells(cells, "r1");
    st(P.ovm, 2.2); strokeCells(cells, "r0");
    st(P.rail, 1.3); strokeCells(cells, "rail");
  };
  const ovRender = (OV, OL, P, W, H, dpr, s, dk) => {
    const pr = Math.min(dpr, 2), px = Math.round(W * 0.3), py = Math.round(H * 0.3), CW = W + 2 * px, CH = H + 2 * py;
    const cv2 = ovC?.cv || document.createElement("canvas");
    if (cv2.width !== Math.round(CW * pr) || cv2.height !== Math.round(CH * pr)) { cv2.width = Math.round(CW * pr); cv2.height = Math.round(CH * pr); }
    const c = cv2.getContext("2d"); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv2.width, cv2.height);
    const setT = (ox, oy) => { const lx = view.x - ox, ly = view.y - oy; c.setTransform(pr * s, 0, 0, -pr * s, pr * (CW / 2 - s * lx), pr * (CH / 2 + s * ly)); return [lx, ly]; };
    ovStroke(c, OV, OL, P, s, Math.hypot(CW, CH) / 2 / s, setT);
    setT(OV.ox, OV.oy); c.fillStyle = P.water; c.fill(OL.water);
    return { cv: cv2, s, x: view.x, y: view.y, px, py, CW, CH, W, H, dk, OL };
  };
  // 放大縮小後的底圖還蓋得住整個畫面
  const ovCovers = (C, W, H) => { const k = view.s / C.s, sx = W / 2 + view.s * (C.x - view.x), sy = H / 2 - view.s * (C.y - view.y); return sx - k * C.CW / 2 <= 0 && sx + k * C.CW / 2 >= W && sy - k * C.CH / 2 <= 0 && sy + k * C.CH / 2 >= H; };
  const ovBlit = (ctx, C, W, H, dpr) => {
    const k = view.s / C.s, sx = W / 2 + view.s * (C.x - view.x), sy = H / 2 - view.s * (C.y - view.y);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.drawImage(C.cv, sx - k * C.CW / 2, sy - k * C.CH / 2, k * C.CW, k * C.CH);
  };
  const toS = (x, y, W, H) => { const c = Math.cos(view.rot), s = Math.sin(view.rot), dx = x - view.x, dy = y - view.y; return [W / 2 + view.s * (dx * c - dy * s), H / 2 - view.s * (dx * s + dy * c)]; };
  const toW = (sx, sy) => { const W = map.clientWidth, H = map.clientHeight, c = Math.cos(view.rot), s = Math.sin(view.rot), rx = (sx - W / 2) / view.s, ry = -(sy - H / 2) / view.s; return [view.x + rx * c + ry * s, view.y - rx * s + ry * c]; };
  // 文字寬度（量過的記起來，拖曳時才不用一直量）
  const twC = new Map();
  // 今天會用到的車站（行程資料裡的車站，對到時刻表的站點）
  let tsC = { date: "", ids: new Set() };
  const todayStops = date => {
    if (tsC.date === date) return tsC.ids;
    const ids = new Set(), st = Object.values(D.stops);
    for (const p of D.places) if (p.k === "station" && p.days.includes(date)) for (const x of st) if (llD(p, x) < 40) ids.add(x.id);
    return (tsC = { date, ids }).ids;
  };
  // 要顯示哪些圖示，太近的合併：住宿 > 今天的行程 > 車站 > 其他，留最重要的，其他的記在 more
  //  開篩選時選中的那一類最優先；住宿和今天的行程照樣顯示，畫淡一點（dim）
  //  和畫面的位置、方向無關，只看縮放倍數，拖曳時不會一下合併一下分開
  let clC = { sig: "", out: [] };
  const CATS = { eat: ["eat", "dine"], buy: ["buy"] };
  const clusters = s => {
    const date = tripDay(), z = swissNow(), sig = [s, filt, date, filt === "wc" ? Math.floor(z.min / 10) : ""].join("|");
    if (clC.sig === sig && clC.D === D) return clC.out;
    const f = filt, cat = f === "eat" || f === "buy" || f === "wc", today = new Set(todayPlaces(date)), tSt = todayStops(date), L = [];
    const add = (p, kind, rank, pri, r, dim) => L.push({ p, kind, rank, pri, r, dim: !!dim, x: p.x, y: p.y, more: [] });
    for (const p of D.places) {
      if (p.k === "station") continue; // 車站畫成站點（下面）
      if (CATS[f]?.includes(p.k)) add(p, "place", 0, 4, 12);
      else if (p.k === "stay") add(p, "place", 1, cat ? 4.5 : 1, 13, cat);
      else if (today.has(p)) add(p, "place", 2, cat ? 4.5 : 2, 13, cat);
      else if (!f && s >= 1.1) add(p, "place", 5, 4, 10); // 放大到街道等級才顯示其他推薦
    }
    for (const x of Object.values(D.stops)) {
      if (tSt.has(x.id)) add(x, "stop", 3, cat ? 4.5 : 3, 7, cat); // 今天的車站
      else if (!f && s >= 0.6) add(x, "stop", 6, 5, 5.5);
    }
    if (f === "wc" && s >= 0.12) for (const w of D.wc) { const o = openNow(w.hrs, z); add(w, "wc", o === true ? 0 : o === false ? .2 : .1, 4, s < 0.45 ? 5.5 : 12); }
    L.sort((a, b) => a.rank - b.rank);
    const C = 30 / s, G = new Map(), out = [];
    for (const m of L) {
      if (m.dim && m.p.k === "stay") { out.push(m); continue; } // 開篩選時住宿一定要看得到：不合併，畫在最下面
      const cx = Math.floor(m.x / C), cy = Math.floor(m.y / C); let hit = null, bd = Infinity;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of G.get((cx + i) * 1e6 + cy + j) || []) {
        const d = Math.hypot(k.x - m.x, k.y - m.y) * s; if (d < (k.r + m.r) * 1.1 && d < bd) { bd = d; hit = k; }
      }
      if (hit) { hit.more.push(m.p); continue; }
      out.push(m); const k = cx * 1e6 + cy; let l = G.get(k); if (!l) G.set(k, l = []); l.push(m);
    }
    return (clC = { sig, D, out }).out;
  };
  // 點到合併的圖示：放大到分得開；已經放得很大（或根本在同一個地方）就在小卡片裡列出來
  const asP = p => p.k ? p : { id: "s" + p.id, n: p.n, lat: p.lat, lon: p.lon, k: "station" };
  const openMore = h => {
    const P = [h.p, ...h.more].map(p => [gx(p.lon), gy(p.lat)]), s0 = view.s, v0 = { x: view.x, y: view.y };
    autoFit = false; fitBox(P, 4, 40, 60, 60);
    if (view.s > s0 * 1.3) { closePop(); laterArea(); return; }
    Object.assign(view, v0, { s: s0 }); openPop(h.p, h.more.map(asP));
  };
  // 地圖上蓋著的東西（右邊的按鈕、提示、小卡片、© OpenStreetMap、資訊卡）：字要避開
  let placed = [], lastBlk = [];
  const blockRects = (W, H) => {
    const m = map.getBoundingClientRect(), out = [];
    const add = el => { if (!el) return; const r = el.getBoundingClientRect(); if (r.width && r.height) out.push([r.left - m.left - 2, r.top - m.top - 2, r.right - m.left + 2, r.bottom - m.top + 2]); };
    for (const el of $("navctl").children) add(el);
    if (!$("nvhint").hidden) add($("nvhint"));
    if (pop && !$("navpop").hidden) add($("navpop").firstElementChild);
    add(map.querySelector(".nvattr"));
    const sh = $("navsheet").getBoundingClientRect(); if (sh.height && sh.top < m.bottom) out.push([0, sh.top - m.top, W, H]);
    return out;
  };
  const render = () => {
    raf = 0;
    if (!D || location.hash !== "#nav") return;
    const ctx = cv.getContext("2d"), dpr = devicePixelRatio || 1, W = cv.width / dpr, H = cv.height / dpr;
    if (!W || !H) return;
    const P = isDark() ? PAL.dark : PAL.light, s = view.s;
    const g = here();
    if (view.follow && g) { view.x = gx(g.lon); view.y = gy(g.lat); }
    // 地圖跟著我轉：手指在地圖上、或放開後 3 秒內先不轉，拖曳縮放才不會亂跑
    if (!view.headUp) view.rot = 0;
    else if (heading != null && gmode === "idle" && !fling && Date.now() >= rotHold) view.rot = heading * RAD;
    const c = Math.cos(view.rot), sn = Math.sin(view.rot);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H);
    const rv = Math.hypot(W, H) / 2 / s;
    // 縮得很小時（例如琉森 → Zermatt）不畫街道、鐵路、湖泊，只畫路線、站點和圖示：拖曳、縮放才順
    //  （湖泊只有存起來的城市範圍才有，縮小後會被切成直線或只剩小點，所以也不畫）
    const lowZ = s < (window.__lowZ ?? 0.06); // __lowZ：只給效能測試用（設 0 模擬改之前照樣畫街道）
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx2 = ctx;
    // 換到某個原點的座標（區域、總覽各有自己的原點，數字小才精準）
    const setT = (ox, oy) => { const lx = view.x - ox, ly = view.y - oy, A = s * c, B = -s * sn, C = -s * sn, Dd = -s * c; ctx.setTransform(dpr * A, dpr * B, dpr * C, dpr * Dd, dpr * (W / 2 - (A * lx + C * ly)), dpr * (H / 2 - (B * lx + Dd * ly))); return [lx, ly]; };
    const st = (color, px, dash) => { ctx.strokeStyle = color; ctx.lineWidth = px / s; ctx.setLineDash(dash ? dash.map(v => v / s) : []); };
    const OV = ovPaths(), visA = lowZ ? [] : D.areas.filter(a => !(a.gb[2] < view.x - rv || a.gb[0] > view.x + rv || a.gb[3] < view.y - rv || a.gb[1] > view.y + rv)).filter(need); // 還沒展開的先排進去讀，這一格先畫總覽
    // 總覽：主要道路、鐵路、河（存好街道的區域等一下會蓋掉，換成詳細的）
    // 一點超過約 80 公尺時用簡化版
    const OL = OV && (s < 0.012 ? OV.lite : OV.full);
    if (OV) {
      // 總覽先畫在一張比畫面大一點的底圖上：拖曳時只要移動底圖；縮放中先放大縮小底圖，停下來才重畫
      if (s !== ovS) { ovS = s; ovSAt = performance.now(); }
      const dk = isDark(), C = ovC, same = C && C.dk === dk && C.W === W && C.H === H && C.OL === OL;
      if (view.rot === 0 && same && C.s === s && Math.abs(view.x - C.x) * s < C.px && Math.abs(view.y - C.y) * s < C.py) ovBlit(ctx, C, W, H, dpr);
      else if (view.rot === 0 && same && performance.now() - ovSAt < 200 && s / C.s < 2.5 && ovCovers(C, W, H)) { ovBlit(ctx, C, W, H, dpr); clearTimeout(ovT); ovT = setTimeout(draw, 220); }
      else if (view.rot === 0) { ovC = ovRender(OV, OL, P, W, H, dpr, s, dk); ovBlit(ctx, ovC, W, H, dpr); }
      else ovStroke(ctx, OV, OL, P, s, rv, setT);
      ctx2 = ctx;
      for (const a of visA) { setT(a.ox, a.oy); ctx.fillStyle = P.bg; ctx.fillRect(a.gb[0] - a.ox, a.gb[1] - a.oy, a.gb[2] - a.gb[0], a.gb[3] - a.gb[1]); }
      // 湖再畫一次蓋在區域底色上（完整的形狀，存好的區域邊緣才不會被切成直線）；底圖已經有湖了
      if (visA.length || view.rot !== 0) { setT(OV.ox, OV.oy); ctx.fillStyle = P.water; ctx.fill(OL.water); }
    }
    for (const a of visA) {
      const [lx, ly] = setT(a.ox, a.oy);
      const p = paths(a), cells = p.T.vis(lx, ly, rv);
      ctx.fillStyle = P.water; ctx.fill(p.water);
      st(P.water, Math.max(3, 12 * s)); strokeCells(cells, "river");
      if (s > 0.25) { st(P.foot, Math.max(1.2, RW[4] * s), [3, 3]); strokeCells(cells, "r4"); st(P.foot, Math.max(1.6, RW[5] * s), [1.5, 2]); strokeCells(cells, "r5"); }
      for (let k = 3; k >= 0; k--) if (k < 2 || s > 0.18) { st(P.cas, Math.max(k < 2 ? 2.2 : 1.6, RW[k] * s) + 1.6); strokeCells(cells, "r" + k); }
      for (let k = 3; k >= 0; k--) if (k < 2 || s > 0.18) { st(k === 0 ? P.major : k === 3 ? P.ped : P.minor, Math.max(k < 2 ? 1.6 : 1, RW[k] * s)); strokeCells(cells, "r" + k); }
      st(P.rail, 2.2, [7, 4]); strokeCells(cells, "rail");
      st(P.air, 1.5, [2, 3]); strokeCells(cells, "air");
    }
    ctx.setLineDash([]);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const font = (size, bold) => `${bold ? 700 : 500} ${size}px "Noto Sans TC",system-ui,sans-serif`;
    const tw = (t, size, bold) => { const k = size + (bold ? "b" : "") + t; let w = twC.get(k); if (w == null) { ctx.font = font(size, bold); w = ctx.measureText(t).width; if (twC.size > 3000) twC.clear(); twC.set(k, w); } return w; };
    // 比較時也畫推薦（或第一個）班次的搭車段，只能搭車的路線才看得到
    const cOpt = stage === "compare" && cards?.opts?.length ? cards.opts.find(x => x.id === cards.rec) || cards.opts[0] : null;
    // 路線
    const drawRoutes = S2 => {
      const line = (pts, color, w, dash) => { if (!pts || pts.length < 2) return; ctx.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = S2(x, y); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.setLineDash(dash || []); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(); ctx.setLineDash([]); };
      const route = pts => { line(pts, P.halo, 9); line(pts, P.route, 5.5); };
      if (stage === "compare" && cards?.walk) { line(cards.walk.w.pts, P.halo, 7); line(cards.walk.w.pts, P.route, 3.5, [8, 6]); }
      // 搭車段：照火車真正經過的站畫（有網路時才查得到；查不到就是上下車站之間的虛線）
      const ride = (x, dim) => {
        const date = clk().key;
        for (const [i, l] of x.c.l.filter(l => l.w == null).entries()) {
          const seg = ridePath({ ...x, c: { ...x.c, l: [l] } }, date)[0], real = !!psOf(l, date);
          line(seg, P.halo, real ? 9 : 7); line(seg, dim ? "#b9a3f5" : "#8b5cf6", real ? 5.5 : 4, real ? null : [10, 8]);
          // 中間停的站：小白點
          if (real && !dim) for (const q of psOf(l, date).slice(1, -1)) { const [a, b] = S2(...llXY(q[0], q[1])); ctx.beginPath(); ctx.arc(a, b, 3.2, 0, 7); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#8b5cf6"; ctx.stroke(); }
          void i;
        }
      };
      // 比較時：其他班次走的路線淡淡畫（例如搭船和坐火車走不同路），推薦的畫在最上面
      if (cOpt) { const rk = x => x.c.l.filter(l => l.w == null).map(l => `${l.f}>${l.t}`).join("|"), seen = new Set([rk(cOpt)]); for (const x of cards.opts) { const k = rk(x); if (x === cOpt || seen.has(k)) continue; seen.add(k); ride(x, true); } ride(cOpt); }
      if (stage === "go") {
        if (plan?.mode === "walk") route(plan.w.pts);
        if (plan?.mode === "transit") {
          const { pick, wa, wb } = plan, sp = plan.src;
          if (wa) route(wa.pts); else if (sp) line([[gx(sp.lon), gy(sp.lat)], [pick.a.x, pick.a.y]], P.route, 3, [6, 6]);
          ride(pick);
          if (wb) { line(wb.pts, P.halo, 7); line(wb.pts, P.route, 3.5, [2, 6]); }
        }
        const o = here() || plan?.src;
        if (plan?.mode === "ride") {
          ride(plan.x);
          line([[plan.x.b.x, plan.x.b.y], [dest.x, dest.y]], P.route, 3, [2, 6]);
          // 沒有 GPS（車廂裡常收不到）：照時刻表估計火車現在在哪
          const tp = !here() && trainAt(plan.x, clk());
          if (tp) { const [a, b] = S2(...tp); ctx.beginPath(); ctx.arc(a, b, 13, 0, 7); ctx.fillStyle = "#8b5cf6"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.stroke(); ctx.font = "15px system-ui"; ctx.fillText("🚆", a, b + 1); }
        }
        if (["arrow", "far"].includes(plan?.mode) && o) line([[gx(o.lon), gy(o.lat)], [dest.x, dest.y]], P.route, 3, [6, 8]);
        if (plan?.away && g) line([[gx(g.lon), gy(g.lat)], [from.x, from.y]], "#888", 3, [4, 6]);
      }
    };
    const S2 = (x, y) => toS(x, y, W, H);
    const inV = (x, y, m = 20) => x > -m && y > -m && x < W + m && y < H + m;
    const text = (t, x, y, size, color, bold) => { ctx.font = font(size, bold); ctx.lineWidth = 3.5; ctx.strokeStyle = P.halo; ctx.strokeText(t, x, y); ctx.fillStyle = color; ctx.fillText(t, x, y); };
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // 先收集「要畫的圖示」和「想寫的字」，字照優先順序放：起訖 > 住宿 > 今天的行程 > 今天的車站／路線的站 > 推薦 > 其他站 > 街名
    //  字不能疊到已經放好的字或圖示、右邊的按鈕、提示、小卡片，也不能超出地圖；放不下就不寫
    const cand = [], mks = [];
    const lab = (pri, t, size, color, bold, pos, ang, al) => cand.push({ pri, t, size, color, bold, pos, ang: ang || 0, al: al || 1 });
    const box = (pri, x0, y0, x1, y1) => cand.push({ pri, box: [x0, y0, x1, y1] });
    const short = t => (t.length > 16 ? t.slice(0, 15) + "…" : t);
    hits = [];
    // 街名（放大到街道等級才有）
    if (s >= 1.1) {
      let n = 0;
      for (const a of visA) {
        if (a.gb[2] < view.x - rv || a.gb[0] > view.x + rv || a.gb[3] < view.y - rv || a.gb[1] > view.y + rv) continue;
        for (const L of a.labels) {
          if (n >= 80) break;
          const [x1, y1] = S2(L.x1, L.y1), [x2, y2] = S2(L.x2, L.y2), mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          if (!inV(mx, my, 0) || Math.hypot(x2 - x1, y2 - y1) < tw(L.t, 12) + 16) continue;
          let ang = Math.atan2(y2 - y1, x2 - x1); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
          lab(6, L.t, 12, P.text, false, [[mx, my]], ang); n++;
        }
      }
    }
    // 地點、車站、廁所：太近的合併成一個（見 clusters），只畫最重要的，旁邊寫還有幾個
    const rr = (x, y, h, rad) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - h, y - h, h * 2, h * 2, rad); else ctx.rect(x - h, y - h, h * 2, h * 2); };
    // 起點、目的地已經有自己的圖示和名字：同一個地方的圖示和名字不要再寫一次
    const atEnd = p => (dest && llD(p, dest) < (p.k === "station" || p.k2 === "st" ? 60 : 25)) || (from !== ME && llD(p, from) < (p.k === "station" || p.k2 === "st" ? 60 : 25));
    // 路線用到的上下車站：一定畫、寫站名（就在目的地旁邊的不重複寫）
    const rst = [];
    if (cOpt) rst.push(cOpt.a, cOpt.b);
    if (stage === "go" && plan?.mode === "transit") rst.push(plan.pick.a, plan.pick.b);
    if (stage === "go" && plan?.mode === "ride") rst.push(plan.x.a, plan.x.b);
    const rid = new Set(rst.map(x => x.id));
    const dot = (x, y, r, big, al) => () => {
      ctx.globalAlpha = al; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = big ? "#8b5cf6" : P.stop; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = P.halo; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, big ? 2.6 : 2.2, 0, 7); ctx.fillStyle = "#fff"; ctx.fill(); ctx.globalAlpha = 1;
    };
    const stP = x => ({ id: "s" + x.id, n: x.n, lat: x.lat, lon: x.lon, k: "station" });
    {
      const seen = new Set();
      for (const x of rst) {
        if (!x || seen.has(x.id)) continue; seen.add(x.id);
        const [a, b] = S2(x.x, x.y); if (!inV(a, b)) continue;
        mks.push({ z: 3.5, f: dot(a, b, 8, true, 1) }); box(3, a - 8, b - 8, a + 8, b + 8); hits.push({ x: a, y: b, r: 16, p: stP(x) });
        if (!atEnd({ ...x, k2: "st" })) lab(3, short(x.n), 12, "#6d3fd6", true, [[a, b - 17], [a, b + 17]]);
      }
    }
    // 縮小後還剩幾個藏在下面：右上角寫 +N（廁所的小方塊直接寫總數）
    const badge = (x, y, n, al) => { const t = "+" + n, w = tw(t, 11, true) + 8; ctx.globalAlpha = al; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - w / 2, y - 8, w, 16, 8); else ctx.rect(x - w / 2, y - 8, w, 16); ctx.fillStyle = "#17324d"; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#fff"; ctx.stroke(); ctx.font = font(11, true); ctx.fillStyle = "#fff"; ctx.fillText(t, x, y + .5); ctx.globalAlpha = 1; };
    const z = swissNow();
    for (const c of clusters(s)) {
      const { p, kind, pri, r, dim } = c, [x, y] = S2(c.x, c.y); if (!inV(x, y)) continue;
      const n = c.more.length, al = dim ? 0.45 : 1, end = atEnd(kind === "stop" ? { ...p, k2: "st" } : p);
      if (kind === "stop" && rid.has(p.id)) continue;
      hits.push({ x, y, r: kind === "place" ? r + 10 : kind === "wc" ? (r < 8 ? 12 : 18) : 16, p: kind === "stop" ? stP(p) : p, more: c.more });
      if (end) continue; // 點下去還是會放大看旁邊的
      box(pri, x - r, y - r, x + r, y + r);
      if (kind === "place") {
        if (!end) mks.push({ z: dim ? 1.5 : 3, f: () => {
          ctx.globalAlpha = al; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = P.mk; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = p.k === "stay" ? P.dest : P.stop; ctx.stroke();
          ctx.font = `${Math.round(r * 1.15)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.fillStyle = P.text; ctx.fillText(ICON[p.k] || "📍", x, y + 1); ctx.globalAlpha = 1;
        } });
        if (!end && s >= (p.k === "stay" ? 0 : pri === 2 ? 0.15 : 0.3)) lab(pri, short(p.n), 12, P.text, true, [[x, y + r + 10], [x, y - r - 10]], 0, dim ? 0.6 : 1);
      } else if (kind === "stop") {
        if (!end) mks.push({ z: 1, f: dot(x, y, r, false, al) });
        if (!end && !dim && (pri === 3 || s >= 2.5)) lab(pri, short(p.n), 12, P.stop, true, [[x, y - r - 9], [x, y + r + 9]]);
      } else {
        // 廁所：圓角方塊（和圓形的站點分得出來）；要付費的加「¢」，確定關著的畫淡一點；縮太小只畫小方塊，有好幾間就寫幾間
        const shut = openNow(p.hrs, z) === false, small = s < 0.45, h = small ? (n ? 9 : 5.5) : 12;
        mks.push({ z: 2, f: () => {
          ctx.globalAlpha = shut ? 0.4 : 1;
          rr(x, y, h, small ? 3 : 5); ctx.fillStyle = "#2b6cb0"; ctx.fill(); ctx.lineWidth = small ? 1.5 : 2; ctx.strokeStyle = "#fff"; ctx.stroke();
          if (small && n) { ctx.fillStyle = "#fff"; ctx.font = font(n > 8 ? 10 : 12, true); ctx.fillText(String(n + 1), x, y + .5); }
          if (!small) {
            ctx.font = '14px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; ctx.fillStyle = "#fff"; ctx.fillText("🚻", x, y + 1);
            if (p.fee === 2) { ctx.beginPath(); ctx.arc(x + 11, y + 11, 7, 0, 7); ctx.fillStyle = "#c2600c"; ctx.fill(); ctx.fillStyle = "#fff"; ctx.font = '700 11px system-ui,sans-serif'; ctx.fillText("¢", x + 11, y + 12); }
          }
          ctx.globalAlpha = 1;
        } });
      }
      if (n && !(kind === "wc" && s < 0.45)) { const bx = x + r * .8 + 4, by = y - r * .8 - 2; mks.push({ z: 3.8, f: () => badge(bx, by, n, dim ? 0.7 : 1) }); box(pri, bx - 10, by - 8, bx + 12, by + 8); }
    }
    // 城鎮名稱（總覽）：縮小時才寫；縮很小只寫城市
    if (OV && s < 0.3) for (const t of OV.towns) { if (!t.c && s < 0.008) continue; const [x, y] = S2(t.x, t.y); if (!inV(x, y, 0)) continue; lab(5, t.n, t.c ? 13 : 12, P.text, !!t.c, [[x, y]]); }
    // 起點（不是我的位置時）
    if (from !== ME) {
      const [x, y] = S2(from.x, from.y);
      mks.push({ z: 4, f: () => { ctx.beginPath(); ctx.arc(x, y, 10, 0, 7); ctx.fillStyle = "#fff"; ctx.fill(); ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fillStyle = "#2e8b57"; ctx.fill(); } });
      box(0, x - 10, y - 10, x + 10, y + 10); lab(0, "起點", 13, "#2e8b57", true, [[x, y - 20], [x, y + 20]]);
    }
    // 目的地
    if (dest) {
      const [x, y] = S2(dest.x, dest.y);
      mks.push({ z: 4, f: () => {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - 14, y - 18, x - 11, y - 34, x, y - 34); ctx.bezierCurveTo(x + 11, y - 34, x + 14, y - 18, x, y); ctx.fillStyle = P.dest; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y - 23, 4.5, 0, 7); ctx.fillStyle = "#fff"; ctx.fill();
      } });
      box(0, x - 14, y - 36, x + 14, y + 2); lab(0, short(dest.n), 14, P.dest, true, [[x, y - 46], [x, y + 14]]);
    }
    // 長按選的點
    if (pop && pop.p.k === "pin") { const [x, y] = S2(gx(pop.p.lon), gy(pop.p.lat)); mks.push({ z: 4, f: () => { ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fillStyle = P.dest; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke(); } }); }
    // 我
    if (g) {
      const [x, y] = S2(gx(g.lon), gy(g.lat));
      mks.push({ z: 5, f: () => {
        ctx.beginPath(); ctx.arc(x, y, Math.max(10, g.acc * s), 0, 7); ctx.fillStyle = "rgba(31,111,224,.13)"; ctx.fill();
        if (heading != null) {
          const a = heading * RAD - view.rot - Math.PI / 2;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 34, a - 0.45, a + 0.45); ctx.closePath();
          const gr = ctx.createRadialGradient(x, y, 4, x, y, 34); gr.addColorStop(0, "rgba(31,111,224,.55)"); gr.addColorStop(1, "rgba(31,111,224,0)"); ctx.fillStyle = gr; ctx.fill();
        }
        ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fillStyle = "#fff"; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, 6.5, 0, 7); ctx.fillStyle = "#1f6fe0"; ctx.fill();
      } });
      box(0, x - 9, y - 9, x + 9, y + 9);
    }
    // 小卡片先放好位置，字才知道要避開哪裡
    drawPop();
    const blk = blockRects(W, H), hit2 = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const occ = [], out = [];
    const order = cand.map((c, i) => [c, i, c.pri * 2 + (c.box ? 0 : 1)]).sort((a, b) => a[2] - b[2] || a[1] - b[1]);
    for (const [c] of order) {
      if (c.box) { occ.push(c.box); continue; }
      const w = tw(c.t, c.size, c.bold) + 6, h = c.size + 4, ca = Math.abs(Math.cos(c.ang)), sa = Math.abs(Math.sin(c.ang));
      const bw = w * ca + h * sa, bh = w * sa + h * ca;
      for (const [x, y] of c.pos) {
        const r = [x - bw / 2, y - bh / 2, x + bw / 2, y + bh / 2];
        if (r[0] < 2 || r[1] < 2 || r[2] > W - 2 || r[3] > H - 2) continue;
        if (blk.some(b => hit2(r, b)) || occ.some(b => hit2(r, b))) continue;
        occ.push(r); out.push({ t: c.t, pri: c.pri, x, y, size: c.size, color: c.color, bold: c.bold, ang: c.ang, al: c.al, r }); break;
      }
    }
    placed = out; lastBlk = blk;
    // 畫：街名 → 路線 → 圖示 → 其他的字（字在最上面才看得清楚）
    for (const L of out) if (L.pri === 6) { ctx.save(); ctx.translate(L.x, L.y); ctx.rotate(L.ang); text(L.t, 0, 0, L.size, L.color, L.bold); ctx.restore(); }
    drawRoutes(S2);
    mks.sort((a, b) => a.z - b.z); for (const m of mks) m.f();
    for (const L of out) if (L.pri !== 6) { ctx.globalAlpha = L.al; text(L.t, L.x, L.y, L.size, L.color, L.bold); } ctx.globalAlpha = 1;
    // 北方
    if (view.rot) { ctx.save(); ctx.translate(28, H - 120); ctx.rotate(-view.rot); ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(7, 8); ctx.lineTo(0, 3); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fillStyle = "#d23a2c"; ctx.fill(); ctx.restore(); text("北", 28, H - 98, 12, P.text, true); }
  };
  const resize = () => {
    const dpr = devicePixelRatio || 1, w = map.clientWidth, h = map.clientHeight;
    if (!w || !h) return;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); draw();
    // 資訊卡展開／收起、上方面板改變時，地圖大小跟著變：重新把路線放進畫面
    if (autoFit && cardMode()) fitRoute();
  };
  if (window.ResizeObserver) new ResizeObserver(resize).observe(map); else addEventListener("resize", resize);

  // ---------- 手勢：單指拖曳、雙指縮放（以兩指中點為中心）、滾輪、點一下、長按 ----------
  //  聽整個 .navmap：手指放在小卡片、提示、文字上也能拖曳縮放；第一根手指放在按鈕上就是按鈕，
  //  但第二根手指放下來時兩根都變成縮放，那個按鈕不會被按到。點一下、長按只算從地圖本身開始的手指。
  const ptr = new Map();
  let lastFling = null, gmode = "idle", press = null, pan = null, pinch = null, multi = false, eatUntil = 0, fling = 0, rotHold = 0;
  const loc = e => { const r = map.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  // 讓世界座標 w 剛好在畫面上的 (sx, sy)：手指按住的地方一直跟著手指（地圖轉了也對）
  const pinTo = (w, sx, sy) => { const c = toW(sx, sy); view.x += w[0] - c[0]; view.y += w[1] - c[1]; };
  const stopFling = () => { if (fling) cancelAnimationFrame(fling); fling = 0; };
  const zoomAt = (f, sx, sy) => {
    autoFit = false; stopFling(); // 使用者自己縮放後，就不再自動縮放
    const before = toW(sx, sy);
    view.s = Math.max(0.001, Math.min(8, view.s * f));
    const after = toW(sx, sy);
    view.x += before[0] - after[0]; view.y += before[1] - after[1];
    draw(); laterArea();
  };
  const panBy = (dx, dy) => { autoFit = false; const c = Math.cos(view.rot), s = Math.sin(view.rot), rx = dx / view.s, ry = -dy / view.s; view.x -= rx * c + ry * s; view.y -= -rx * s + ry * c; view.follow = false; draw(); };
  const tapAt = (sx, sy) => {
    if (mapPick) { const [x, y] = toW(sx, sy), c = wll(x, y); const f = mapPick; mapPick = null; hint(null); setField(f, { n: "地圖上選的位置", lat: c.lat, lon: c.lon, k: "pin" }); return; }
    let best = null, bd = Infinity;
    for (const h of hits) { const d = Math.hypot(h.x - sx, h.y - sy); if (d < Math.max(24, h.r) && d < bd) { bd = d; best = h; } }
    if (best?.more?.length) openMore(best); else if (best) openPop(best.p); else if (pop) closePop();
  };
  const longAt = (sx, sy) => {
    const [x, y] = toW(sx, sy), c = wll(x, y);
    openPop({ id: "", n: "地圖上選的位置", lat: +c.lat.toFixed(6), lon: +c.lon.toFixed(6), k: "pin" }); draw();
  };
  const startPan = (w, x, y) => { gmode = "pan"; pinch = null; view.follow = false; autoFit = false; pan = { w, v: [{ t: performance.now(), x, y }] }; };
  const startPinch = () => {
    const [a, b] = [...ptr.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    gmode = "pinch"; pan = null; view.follow = false; autoFit = false;
    pinch = { d0: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)), s0: view.s, w: toW(mx, my) };
  };
  // 很快地滑一下放開：地圖繼續滑一小段再慢慢停下（下一次碰到就停）
  const startFling = (vx, vy) => {
    let t0 = performance.now();
    const step = t => {
      const dt = Math.min(40, Math.max(0, t - t0)); t0 = t;
      panBy(vx * dt, vy * dt);
      const k = Math.exp(-dt / 325); vx *= k; vy *= k;
      if (Math.hypot(vx, vy) < 0.02) { fling = 0; laterArea(); draw(); return; }
      fling = requestAnimationFrame(step);
    };
    fling = requestAnimationFrame(step);
  };
  map.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (ptr.size >= 2) return; // 第三根手指不理
    stopFling();
    const [x, y] = loc(e), btn = !!e.target.closest("button, a, input, select, textarea");
    ptr.set(e.pointerId, { x, y, btn });
    if (ptr.size === 1) {
      multi = false;
      if (btn) { gmode = "btn"; return; } // 按鈕：照一般按鈕處理
      try { map.setPointerCapture(e.pointerId); } catch {}
      gmode = "press";
      press = { x, y, t: Date.now(), w: toW(x, y), cv: e.target === cv, long: false };
      if (press.cv) press.timer = setTimeout(() => { if (press && gmode === "press" && ptr.size === 1) { press.long = true; longAt(press.x, press.y); } }, 500);
      return;
    }
    // 第二根手指：兩指縮放（不管第一根在按鈕、小卡片還是地圖上）
    multi = true;
    if (press) { clearTimeout(press.timer); press = null; }
    for (const id of ptr.keys()) try { map.setPointerCapture(id); } catch {}
    startPinch(); draw();
  });
  map.addEventListener("pointermove", e => {
    const p = ptr.get(e.pointerId); if (!p) return;
    [p.x, p.y] = loc(e);
    if (gmode === "press" && press) {
      // 超過 8px 才算拖曳；一開始拖就照「從按下去的地方算起」移動，前 8px 不會不見
      if (Math.hypot(p.x - press.x, p.y - press.y) <= 8) return;
      clearTimeout(press.timer); const w = press.w; press = null; startPan(w, p.x, p.y);
    }
    if (gmode === "pan" && pan) {
      pinTo(pan.w, p.x, p.y);
      const t = performance.now(); pan.v.push({ t, x: p.x, y: p.y }); while (pan.v.length > 2 && t - pan.v[0].t > 100) pan.v.shift();
      draw();
    } else if (gmode === "pinch" && pinch && ptr.size === 2) {
      const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      view.s = Math.max(0.001, Math.min(8, pinch.s0 * d / pinch.d0));
      pinTo(pinch.w, (a.x + b.x) / 2, (a.y + b.y) / 2);
      draw();
    }
  });
  const up = e => {
    const p = ptr.get(e.pointerId); if (!p) return;
    ptr.delete(e.pointerId);
    if (multi) eatUntil = Date.now() + 300; // 雙指之後跟著來的 click（例如第一根手指放在 ＋ 上）不算
    try { if (map.hasPointerCapture(e.pointerId)) map.releasePointerCapture(e.pointerId); } catch {}
    const was = gmode;
    if (was === "pinch" && ptr.size === 1) {
      // 放開一根手指：剩下那根從它現在的位置接著拖，地圖不會跳
      const q = [...ptr.values()][0]; startPan(toW(q.x, q.y), q.x, q.y); pan.v = [];
      return;
    }
    if (was === "press" && press) {
      clearTimeout(press.timer);
      if (e.type === "pointerup" && press.cv && !press.long && !multi && Date.now() - press.t < 400) tapAt(press.x, press.y);
      press = null;
    }
    if (ptr.size) return;
    gmode = "idle"; pinch = null;
    if (was === "pan" && pan && !multi) {
      const v = pan.v, t = performance.now(), L = v[v.length - 1], F = v[0];
      lastFling = { n: v.length, gap: Math.round(t - L.t), span: Math.round(L.t - F.t) };
      if (v.length > 1 && t - L.t < 100 && L.t - F.t > 10) {
        const vx = (L.x - F.x) / (L.t - F.t), vy = (L.y - F.y) / (L.t - F.t);
        lastFling.v = +Math.hypot(vx, vy).toFixed(2); lastFling.dx = Math.round(L.x - F.x);
        if (Math.hypot(vx, vy) > 0.35) startFling(vx, vy);
      }
    }
    pan = null;
    if ((was === "pan" || was === "pinch") && !fling) laterArea();
    if (view.headUp && was !== "btn") { rotHold = Date.now() + 3000; setTimeout(draw, 3050); }
    draw();
  };
  map.addEventListener("pointerup", up); map.addEventListener("pointercancel", up);
  map.addEventListener("click", e => { if (Date.now() < eatUntil) { e.stopPropagation(); e.preventDefault(); } }, true);
  map.addEventListener("contextmenu", e => e.preventDefault()); // 長按不要跳出選單
  // iPhone Safari：雙指在地圖上時不要整頁放大
  for (const t of ["gesturestart", "gesturechange", "gestureend"]) map.addEventListener(t, e => e.preventDefault(), { passive: false });
  map.addEventListener("wheel", e => { e.preventDefault(); const [x, y] = loc(e); zoomAt(Math.exp(-e.deltaY * 0.0015), x, y); }, { passive: false });
  cv.addEventListener("dblclick", e => { if (Date.now() < eatUntil) return; const [x, y] = loc(e); zoomAt(2, x, y); });

  // ---------- GPS 和指南針 ----------
  let watch = null, timer = null, fast = 0, rerouteAt = 0;
  const onPos = p => {
    const first = !me;
    const prev = me, at = Date.now();
    me = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy || 50, at };
    // 速度：手機有給就用，沒有就用前後兩次的位置算（公尺／秒）
    const sp = p.coords.speed != null && p.coords.speed >= 0 ? p.coords.speed : prev?.at && at - prev.at > 2000 ? llD(prev, me) / ((at - prev.at) / 1000) : null;
    fast = sp != null && me.acc < 100 && sp > 7 ? fast + 1 : 0; // 時速 25 公里以上
    // 導航去搭車、開車時間到了、連續兩次都在快速移動：一定是上車了，自動換成坐車模式
    if (fast >= 2 && stage === "go" && started && !riding && plan?.mode === "transit" && clk().min >= plan.pick.dep - 2) {
      riding = plan.pick; fast = 0; toast("看起來你已經上車了，換成坐車模式"); replan(); return;
    }
    if (pickField && first) drawPickList($("nvq")?.value || "");
    if (stage === "browse") { draw(); return; }
    if (stage === "compare") { if (from === ME && (first || !cards || cards.wait)) { replan(); if (first) fitRoute(); } else draw(); return; }
    if (first) { replan(); fitRoute(true); return; }
    const r = plan?.mode === "walk" ? plan.w : plan?.mode === "transit" ? plan.wa : null;
    const off = r && started ? progress(r, me).off : 0;
    const offRoute = r && off > Math.max(40, me.acc) && Date.now() - lastPlan > 4000;
    // 走錯路：重新規劃，並告訴他一聲（20 秒內只說一次）
    if (offRoute && Date.now() - rerouteAt > 20000) { rerouteAt = Date.now(); toast("走錯了，已重新規劃路線"); }
    if (offRoute || Date.now() - lastPlan > 20000 || plan?.mode === "wait" || plan?.mode === "ride" || plan?.away) replan();
    else { drawInfo(); draw(); }
  };
  const startGPS = () => {
    if (watch != null || !navigator.geolocation) return;
    watch = navigator.geolocation.watchPosition(onPos, err => { if (err.code === 1) { gpsErr = "沒有定位權限：請在手機設定允許網站使用位置"; if (stage !== "browse") replan(); } }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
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
  body.addEventListener("input", e => { if (e.target.id === "nvq") search(e.target.value); });
  body.addEventListener("change", e => {
    if (e.target.id === "nvdate" || e.target.id === "nvtime") {
      const d = $("nvdate")?.value, t = $("nvtime")?.value;
      // 輸入框不重建：焦點和選好的值都留著，只重算卡片
      if (d && /^\d\d:\d\d$/.test(t || "")) { when = { date: d, min: toMin(t) }; autoWhen = false; resetTrip(); stage = "compare"; replan(); }
    }
  });
  body.addEventListener("click", async e => {
    const t = e.target.closest("button, [data-nsheet]"); if (!t) return;
    const ds = t.dataset;
    if (!D && ds.nfull == null && ds.nzoom == null && ds.npback == null && ds.nsheet == null) { toast(navErr || "地圖載入中，等一下再按"); return; }
    if (ds.nfield) openPick(ds.nfield);
    else if (ds.npback != null) closePick();
    else if (ds.npme != null) setField("from", ME);
    else if (ds.npmap != null) { const f = pickField; closePick(); mapPick = f; closePop(); hint(`在地圖上點一下要${f === "from" ? "出發" : "去"}的地方`, `<button type="button" class="nvhx" data-npmapx>取消</button>`); }
    else if (ds.npmapx != null) { mapPick = null; hint(null); S.overlay?.sync(); }
    else if (ds.nsaved) { const [k, i] = ds.nsaved.split(":"), q = getL(k)[+i]; if (q) setField(pickField || "to", liveP(q)); }
    else if (ds.nfav != null && dest) { toggleFav(dest); drawCards(); }
    else if (ds.npfav != null && pop) { toggleFav(pop.p); $("navpop").dataset.k = ""; drawPop(); }
    else if (ds.npick) { const p = D.places.find(x => x.id === ds.npick); if (p) setField(pickField || "to", { place: p }); }
    else if (ds.ndemo != null) setField("to", DEMOS[+ds.ndemo] || DEMOS[0]);
    else if (ds.nswap != null) swap();
    else if (ds.nwhen) {
      autoWhen = false;
      if (ds.nwhen === "now") { when = null; planned = null; }
      else if (!when) { const c = clockFor(origin() || here(), dest); const d0 = c.key >= T.start && c.key <= T.end ? c.key : tripDay(); when = { date: d0, min: Math.ceil(c.min / 5) * 5 % 1440 }; }
      resetTrip(); stage = "compare"; drawTop(); drawWhen(true); replan();
    }
    else if (ds.ncard) pickCard(ds.ncard);
    else if (ds.nclear != null) endNav();
    else if (ds.nedit != null) { if (stage === "go") { stage = "compare"; resetTrip(); sheetOpen = true; sheetFull = false; sheetPeek = true; autoFit = true; } topOpen = true; drawTop(); replan(); }
    else if (ds.nfold != null) { topOpen = false; drawTop(); }
    else if (ds.ncmp != null) toCompare();
    else if (ds.nstart != null) { started = true; lastMode = ""; replan(); if (here()) { view.follow = true; view.s = Math.max(view.s, 1.2); draw(); } }
    else if (ds.nfromme != null) { from = ME; started = true; lastMode = ""; drawTop(); replan(); }
    else if (ds.nend != null) endNav();
    else if (ds.nsheet != null) { if (Date.now() - dragEnd < 400) return; sheetTouched = true; if (!sheetOpen) setLvl(stage === "compare" ? 1 : 2); else if (sheetFull) setLvl(2); else setLvl(0); }
    else if (ds.nfrom) { const p = D.places.find(x => x.id === ds.nfrom); if (p) setField("from", { place: p }); }
    else if (ds.nride != null && plan?.mode === "transit") { riding = plan.pick; replan(); toast("祝一路順風！快到站時記得準備下車"); }
    else if (ds.nleave != null) { riding = null; replan(); }
    else if (ds.npclose != null) closePop();
    else if (ds.npm && pop) { openPop(pop.more[+ds.npm]); draw(); }
    else if (ds.npfrom != null && pop) setField("from", pop.p);
    else if (ds.npto != null && pop) setField("to", pop.p);
    else if (ds.npwc != null && pop) wcGo(pop.p, null);
    else if (ds.nchip) { setFilt(filt === ds.nchip ? null : ds.nchip); if (filt === "today") fitToday(); }
    else if (ds.nhome != null) { const st = stayOf(tripDay()); if (st) setField("to", { place: st }); }
    else if (ds.nfromclr != null) { from = ME; drawTop(); draw(); }
    else if (ds.nhintx != null) hint(null);
    else if (ds.nwcgo != null) goNearestWC();
    else if (ds.nme != null) { autoFit = false; stopFling(); const g = here(); if (!g) { toast(gpsErr || "還沒拿到你的位置"); return; } view.follow = true; if (view.s < 0.6) view.s = 1.4; view.x = gx(g.lon); view.y = gy(g.lat); draw(); }
    else if (ds.ncomp != null) {
      if (!(await startCompass(true))) return;
      view.headUp = !view.headUp; t.classList.toggle("on", view.headUp);
      if (view.headUp) { view.follow = true; setTimeout(() => { if (!gotHead) toast("這支手機讀不到指南針，地圖維持北方朝上"); }, 3000); }
      draw();
    }
    else if (ds.nfull != null) setFull(!full);
    else if (ds.nzoom) zoomAt(ds.nzoom === "1" ? 1.6 : 1 / 1.6, map.clientWidth / 2, map.clientHeight / 2);
  });

  // ---------- 給其他頁面用：NAV.go("地名或 緯度,經度") ----------
  // gurl：導航資料還沒讀好時被接手的 Google 地圖連結；收錄不到時給一個按鈕改開 Google
  const name4 = q => /^-?\d{1,2}\.\d+\s*,/.test(q) ? "這個地點" : q;
  const gBtn = (q, gurl) => gurl && navigator.onLine !== false
    ? `<p class="note">離線地圖裡沒有「${esc(name4(q))}」。</p><a class="btn" href="${esc(gurl)}" target="_blank" rel="noopener">改用 Google 地圖開</a>` : "";
  // opt：從行程的交通點進來時帶的 { from 出發站, date 哪一天, time 幾點的車 }
  //  ・不是今天的車：從那一站、用那天那個時間找班次（不然出發前在台灣看、或看別天的行程，會用「現在」去找，找不到那班車）
  //  ・今天的車：照常從我的位置、現在出發
  const go = async (q, name, gurl, opt = {}) => {
    document.querySelectorAll(".sheet").forEach(s => { s.hidden = true; });
    if (location.hash !== "#nav") location.hash = "#nav";
    try { await load(); } catch { $("nvpick").hidden = false; $("nvpick").innerHTML = `<div class="nvph"><button type="button" class="nvback" data-npback>‹ 返回</button><b>地圖</b></div>${gBtn(name || q, gurl)}`; return; }
    const r = q ? resolve(q, name) : null;
    // 從別頁的導航按鈕進來：結束時回到今天住的城市，不是上次看的地方
    if (r && (!gurl || r.place || areaAt(r.lat, r.lon))) {
      if (autoWhen) { when = null; autoWhen = false; } // 上一次點行程帶進來的時間不要留著
      const date = /^\d{4}-\d\d-\d\d$/.test(opt.date || "") ? opt.date : null, today = date && date === swissNow().key;
      focusDay = date;
      const rf = opt.from && !today ? resolve(String(opt.from).replace(/\s*,?\s*Switzerland$/i, "")) : null;
      from = rf ? pt(rf) : ME;
      const t = /^\d{1,2}:\d\d$/.test(opt.time || "") ? toMin(opt.time) : null;
      if (date && !today && opt.from) {
        // 提早 15 分鐘開始找：走到車站的時間也算進去，行程上那班車才不會被當成「來不及」
        when = { date, min: t == null ? 6 * 60 : Math.max(0, t - 15) }; autoWhen = true;
      }
      setField("to", r); browseView = null;
      planned = opt.from && date && t != null ? { date, min: t, ride: opt.ride || null } : null;
      if (planned) replan();
      drawWhen(true); // 日期時間欄一定要換成這次的（不然會停在上一次點的那天）
      setTimeout(() => { if (stage === "compare" && !sheetTouched && !sheetOpen) setLvl(1); }, 800);
    }
    else {
      openPick("to");
      if (q && !gurl) { $("nvq").value = q; search(q); toast("離線地圖裡沒有這個地點，可以從清單選"); }
      if (gurl) $("navgrps").insertAdjacentHTML("afterbegin", `<div class="navgrp">${gBtn(name || q, gurl)}</div>`);
    }
  };
  const N_open = async a => { if (a) { a.fail = 0; for (let k = 0; k < 900 && !need(a); k++) await new Promise(r => setTimeout(r, 50)); } return a; };
  // _t：給自動測試用（模擬定位、操作從／到、選交通方式）
  window.NAV = {
    go, _t: {
      // load：基本資料＋班次＋今天（或指定地點）的街道；base：只有基本資料
      load: async (...ps) => { await load(); needTk(); await tkJob; const c = wll(view.x, view.y); for (const p of [c, ...ps]) await N_open(areaAt(p.lat, p.lon)); return D; },
      base: load, open: async (lat, lon) => N_open(areaAt(lat, lon)), openArea: a => N_open(a), fillAll, parts, dl, tm, need, get opening() { return !!opening; },
      resolve, walkRoute, transitOpts, progress, live, costOf, clockFor, searchPlaces,
      get plan() { return plan; }, get cards() { return cards; }, get stage() { return stage; }, get from() { return from; }, get dest() { return dest; }, get view() { return view; }, get hits() { return hits; },
      setMe: (lat, lon, acc = 10) => onPos({ coords: { latitude: lat, longitude: lon, accuracy: acc } }),
      setFrom: q => setField("from", q === "me" ? ME : (typeof q === "string" ? resolve(q) : q)),
      setTo: q => setField("to", typeof q === "string" ? resolve(q) : q),
      setWhen: (date, t) => { when = date ? { date, min: toMin(t) } : null; resetTrip(); stage = dest ? "compare" : "browse"; drawTop(); drawWhen(true); replan(); },
      pickCard, tap: tapAt, longPress: longAt, data: () => D, get toilets() { return D?.wc || []; }, nearestWC: (lat, lon) => nearestWC({ lat, lon }), openNow, setWC, setFilt, get filt() { return filt; }, goNearestWC, hasWC, get pop() { return pop; }, toS: (lat, lon) => toS(gx(lon), gy(lat), map.clientWidth, map.clientHeight), center: (lat, lon, s) => { view.x = gx(lon); view.y = gy(lat); if (s) view.s = s; view.follow = false; draw(); laterArea(); }, checkArea, replan,
      fitPts, freeRect, fitRoute, gmapsLink, fmtM, tzTxt, setSheet, get autoFit() { return autoFit; }, get sheetOpen() { return sheetOpen; }, get topOpen() { return topOpen; },
      get labels() { return placed.map(L => ({ t: L.t, pri: L.pri, r: L.r.map(v => Math.round(v)) })); }, get blocked() { return lastBlk.map(r => r.map(v => Math.round(v))); }, get gmode() { return gmode; }, get lastFling() { return lastFling; }, get browseView() { return browseView; }, endNav, draw: () => render(), todayPlaces, todayStops, snap, areaAt, toW: (sx, sy) => toW(sx, sy), w2s: (x, y) => toS(x, y, map.clientWidth, map.clientHeight),
      setFull, get full() { return full; },
      clusters, fitToday, chipView, rideOnly, get cl() { return clC.out; },
      perf: () => { const t0 = performance.now(); render(); return performance.now() - t0; }
    }
  };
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
      const opt = { from: b.dataset.navFrom, date: b.dataset.navDate, time: b.dataset.navTime, ride: b.dataset.navRide };
      e.preventDefault(); e.stopPropagation();
      if (D && !offline && !covered(q, name)) { open(isA ? b.href : gmapDir(q), "_blank", "noopener"); return; }
      // 導航資料還沒讀好：先開導航頁等資料，收錄不到再給「改用 Google 地圖」按鈕
      go(q, name, !D && !offline ? (isA ? b.href : gmapDir(q)) : undefined, opt); return;
    }
    const a = e.target.closest?.('a[href*="google.com/maps"]');
    if (!a || page.contains(a)) return;
    let q = null, isDir = false, org = null;
    try {
      const u = new URL(a.href);
      isDir = u.pathname.startsWith("/maps/dir");
      org = isDir ? u.searchParams.get("origin") : null; // 路線連結有寫出發地，就從那裡出發，不是從我的位置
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
    go(q, null, !D && !offline ? a.href : undefined, { from: org });
  }, true);
  // 網站打開後馬上在背景把導航資料讀好，按導航按鈕時才能直接判斷有沒有收錄
  //  （只讀基本資料；街道和班次等進地圖頁、用到時才讀）
  setTimeout(() => load().catch(() => {}), 500);

  // ---------- 進出這一頁 ----------
  const status = async () => {
    let txt = "";
    try {
      const p = parts(), have = p.filter(x => dl.done.get(x.f) === x.n).length;
      if (p.length && have === p.length) txt = `✓ 離線地圖已存在這支手機（${(dl.total / 1048576).toFixed(1)} MB），沒有網路也能用`;
    } catch {}
    if (!txt) txt = location.protocol === "https:" ? "離線地圖下載中：請在有網路時打開網站一次，等這行變成 ✓" : "離線地圖（本機測試版）";
    navStat = txt + (D?.updated ? `・班次 ${D.updated} 查詢` : "");
    if (stage === "browse") drawBrowse();
  };
  let inited = false;
  const onShow = () => {
    if (location.hash === "#nav") {
      document.body.classList.add("navpage");
      syncCls(); sizeSheet();
      if (!D) { drawTop(); setFull(false); } // 地圖還在載入時，搜尋列和按鈕先畫好
      load().then(() => {
        if (!inited) { inited = true; homeView(); drawTop(); setFilt(filt); setFull(false); }
        navErr = ""; $("nvwrap").classList.add("noerr");
        need(areaAt(wll(view.x, view.y).lat, wll(view.x, view.y).lon));
        status(); resize(); replan(); chipView();
        // 順序：今天所在的城市 → 班次 → 其他區（只下載存好，不展開）
        (async () => {
          for (let k = 0; k < 200 && (opening || dl.run.size); k++) await new Promise(r => setTimeout(r, 100));
          needTk(); await tkJob; fillAll();
        })();
      }).catch(err => {
        navErr = navStat = err?.message === "old"
          ? "這支手機的瀏覽器太舊，打不開離線地圖（iPhone 要 iOS 16.4 以上）。"
          : "離線地圖還沒下載好：請在有網路時再打開這一頁一次。";
        drawTop(); drawBrowse(); drawLoad();
      });
      drawLoad(); startGPS(); startCompass(false);
      clearInterval(timer); timer = setInterval(() => { if (stage !== "browse") replan(); }, 30000);
    } else { stopGPS(); stopCompass(); clearInterval(timer); syncWake(); document.body.classList.remove("navon", "navpage", "nvpicking"); if (full) setFull(false); }
  };
  addEventListener("hashchange", onShow);
  // 網路回來了：還沒下載完的接著下載
  addEventListener("online", () => { if (location.hash !== "#nav") return; if (!D) onShow(); else { for (const a of D.areas) a.fail = 0; fillAll(); draw(); } });
  onShow();
})();
