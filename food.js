// ============================================================
//  附近美食：定位 → 選餐點類型 → 附近的店（OpenStreetMap）
//  → 每家可開 Google 地圖看評價 → 決定後顯示怎麼去（走路或搭車、月台）
//  在 Claude 裡（不能連外）改用 Claude 上網依評價推薦。
// ============================================================
{
  const T = TRIP, S = window.SW || {};
  const $ = id => document.getElementById(id);
  const esc = S.esc, enc = encodeURIComponent;
  const IN_CLAUDE = !!S.IN_CLAUDE;
  const SPOTS = T.foodSpots || [];

  // ---------- 餐點類型 ----------
  const has = (p, re) => p.cuisine.some(c => re.test(c));
  const EAT = new Set(["restaurant", "fast_food"]);
  const CUIS = [
    { k: "all", n: "全部餐廳", g: "restaurant", m: p => EAT.has(p.kind) },
    { k: "swiss", n: "瑞士菜・起司鍋", g: "swiss restaurant fondue",
      m: p => p.kind === "restaurant" && (has(p, /^(swiss|regional|fondue|raclette|alpine|cheese|r[oö]sti|local|traditional)$/) || /fondue|raclette|r[öo]sti|ch[äa]s|k[äa]se|st[üu]bli|beizli/i.test(p.name)) },
    { k: "ita", n: "義式・披薩", g: "pizza italian restaurant", m: p => EAT.has(p.kind) && has(p, /italian|pizza|pasta/) },
    { k: "asia", n: "中式・亞洲", g: "asian chinese restaurant",
      m: p => EAT.has(p.kind) && has(p, /chinese|asian|thai|japanese|sushi|vietnam|korean|indian|ramen|noodle|dumpling|wok|nepal|tibet|indonesia|malay|taiwan|cantonese|szechuan|sichuan|dim_sum|curry|pakistan|sri_lanka/) },
    { k: "fast", n: "漢堡・速食", g: "burger fast food", m: p => p.kind === "fast_food" || (EAT.has(p.kind) && has(p, /burger|kebab|sandwich|chicken|hot_dog|doner|fish_and_chips/)) },
    { k: "cafe", n: "咖啡・甜點", g: "cafe bakery", m: p => /^(cafe|bakery|pastry|confectionery)$/.test(p.kind) || has(p, /coffee|cake|dessert|ice_cream|crepe|waffle|chocolate|tea/) },
    { k: "veg", n: "素食", g: "vegetarian restaurant",
      m: p => (EAT.has(p.kind) || p.kind === "cafe") && (/^(yes|only)$/.test(p.tags["diet:vegetarian"] || "") || /^(yes|only)$/.test(p.tags["diet:vegan"] || "") || has(p, /vegetarian|vegan/)) },
    { k: "market", n: "超市・平價", g: "supermarket Coop Migros", m: p => p.kind === "supermarket" || (p.kind === "restaurant" && /^(migros|coop)\b/i.test(p.name)) }
  ];
  const CN = {
    swiss: "瑞士菜", regional: "在地菜", fondue: "起司鍋", raclette: "烤起司", italian: "義式", pizza: "披薩", italian_pizza: "披薩", pasta: "義大利麵",
    chinese: "中式", asian: "亞洲", thai: "泰式", japanese: "日式", sushi: "壽司", vietnamese: "越南", korean: "韓式", indian: "印度", ramen: "拉麵",
    noodle: "麵食", nepalese: "尼泊爾", tibetan: "西藏", burger: "漢堡", kebab: "土耳其烤肉", sandwich: "三明治", chicken: "雞肉", french: "法式",
    german: "德式", bavarian: "德式", austrian: "奧地利", mediterranean: "地中海", greek: "希臘", spanish: "西班牙", mexican: "墨西哥",
    lebanese: "黎巴嫩", turkish: "土耳其", seafood: "海鮮", fish: "魚料理", steak_house: "牛排", international: "各國料理", vegetarian: "素食",
    vegan: "純素", coffee_shop: "咖啡", cake: "蛋糕", ice_cream: "冰淇淋", breakfast: "早餐", crepe: "可麗餅", chocolate: "巧克力", tea: "茶",
    american: "美式", argentinian: "阿根廷", portuguese: "葡萄牙", fine_dining: "高級餐廳"
  };
  const KIND = { restaurant: "餐廳", fast_food: "速食", cafe: "咖啡館", supermarket: "超市", bakery: "麵包店", pastry: "甜點店", confectionery: "甜點店" };

  // ---------- 小工具 ----------
  const rad = d => d * Math.PI / 180;
  const dist = (a, b) => { const R = 6371e3, x = rad(b.lat - a.lat), y = rad(b.lon - a.lon); const h = Math.sin(x / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(y / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const walkMin = m => Math.max(1, Math.round(m * 1.3 / 75)); // 實際路線約直線 1.3 倍，每分鐘 75 公尺
  const mTxt = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
  const hm = v => `${String(Math.floor(v / 60) % 24).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const zNow = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).map(x => [x.type, x.value]));
    return { day: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].indexOf(p.weekday.slice(0, 2)), min: +p.hour * 60 + +p.minute, date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  };
  const timed = (url, opt = {}, ms = 10000) => {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
    return fetch(url, { ...opt, signal: ac.signal }).finally(() => clearTimeout(t));
  };

  // ---------- 營業時間（OpenStreetMap 格式，處理常見寫法） ----------
  const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
  const TIME = String.raw`\d{1,2}:\d{2}(?:\s*-\s*\d{1,2}:\d{2}\+?|\+)`;
  const RULE = new RegExp(String.raw`((?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su|PH))*)\s*(off|closed|${TIME}(?:\s*,\s*${TIME})*)`, "g");
  const parseOH = raw => {
    if (!raw) return null;
    let s = raw.trim();
    if (s === "24/7") return DAYS.map(() => [[0, 1440]]);
    if (/^\d/.test(s)) s = "Mo-Su " + s;
    const week = DAYS.map(() => null);
    let m, last = 0, any = false;
    RULE.lastIndex = 0;
    while ((m = RULE.exec(s))) {
      const sep = s.slice(last, m.index); last = RULE.lastIndex;
      const days = [];
      m[1].split(/\s*,\s*/).forEach(part => {
        const [a, b] = part.split(/\s*-\s*/);
        const i = DAYS.indexOf(a), j = b ? DAYS.indexOf(b) : i;
        if (i < 0 || j < 0) return;
        for (let k = i; ; k = (k + 1) % 7) { days.push(k); if (k === j) break; }
      });
      const spans = /off|closed/.test(m[2]) ? [] : m[2].split(/\s*,\s*/).map(t => {
        const x = t.match(/(\d{1,2}):(\d{2})(?:\s*-\s*(\d{1,2}):(\d{2}))?/);
        const a = +x[1] * 60 + +x[2];
        let b = x[3] != null ? +x[3] * 60 + +x[4] : 1440;
        if (b <= a) b += 1440; // 過午夜
        return [a, b];
      });
      const addOn = /,\s*$/.test(sep) && !/;/.test(sep);
      days.forEach(d => { week[d] = addOn && week[d] ? week[d].concat(spans) : spans.slice(); });
      any = true;
    }
    return any ? week.map(w => w || []) : null;
  };
  const status = raw => {
    const oh = parseOH(raw);
    if (!oh) return null;
    const { day, min } = zNow(), yd = (day + 6) % 7;
    const cur = oh[day].find(([a, b]) => min >= a && min < b);
    const late = oh[yd].find(([, b]) => b > 1440 && min + 1440 < b);
    if (cur && cur[0] === 0 && cur[1] >= 1440) return { open: 1, txt: "24 小時營業" };
    const end = cur ? cur[1] : late ? late[1] - 1440 : null;
    if (end != null) { const left = end - min; return { open: 1, soon: left <= 45, txt: left <= 45 ? `營業中・${hm(end)} 打烊` : `營業中・到 ${hm(end)}` }; }
    if (!oh[day].length) return { open: 0, txt: "今天公休" };
    const nx = oh[day].filter(([a]) => a > min).sort((x, y) => x[0] - y[0])[0];
    return { open: 0, txt: nx ? `休息中・${hm(nx[0])} 開` : "今天已打烊" };
  };

  // ---------- 抓資料：先試 Overpass，不通再用 Nominatim ----------
  const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
  const cache = new Map();
  const fromTags = (id, lat, lon, kind, t) => ({
    id, lat, lon, kind, tags: t, name: t.name || "",
    cuisine: String(t.cuisine || "").toLowerCase().split(/\s*;\s*/).filter(Boolean),
    addr: [[t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" "), t["addr:city"] || t["addr:place"]].filter(Boolean).join(", ")
  });
  const overpass = async (c, R) => {
    const q = `[out:json][timeout:15];(nwr["amenity"~"^(restaurant|fast_food|cafe)$"]["name"](around:${R},${c.lat},${c.lon});nwr["shop"~"^(supermarket|bakery|pastry|confectionery)$"]["name"](around:${R},${c.lat},${c.lon}););out center tags;`;
    const one = async u => {
      const r = await timed(u, { method: "POST", body: "data=" + enc(q), headers: { "Content-Type": "application/x-www-form-urlencoded" } }, 12000);
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      if (!Array.isArray(d.elements) || /error/i.test(d.remark || "")) throw new Error("bad");
      return d.elements;
    };
    const els = await Promise.any(OVERPASS.map(one));
    return els.map(e => fromTags(e.type + e.id, e.lat ?? e.center?.lat, e.lon ?? e.center?.lon, e.tags.amenity || e.tags.shop, e.tags)).filter(p => p.lat != null);
  };
  const NOMI = { all: ["restaurant", "fast food"], swiss: ["restaurant"], ita: ["restaurant", "fast food"], asia: ["restaurant", "fast food"], fast: ["fast food", "restaurant"], cafe: ["cafe", "bakery"], veg: ["restaurant", "cafe"], market: ["supermarket", "restaurant"] };
  const nominatim = async (c, R, k) => {
    const dy = R / 111320, dx = R / (111320 * Math.cos(rad(c.lat)));
    const box = [c.lon - dx, c.lat + dy, c.lon + dx, c.lat - dy].map(v => v.toFixed(5)).join(",");
    const out = new Map();
    for (const [i, q] of NOMI[k].entries()) {
      const key = `n:${box}:${q}`;
      let list = cache.get(key);
      if (!list) {
        if (i) await sleep(1100); // Nominatim 規定每秒最多一次
        const u = `https://nominatim.openstreetmap.org/search?q=${enc(q)}&format=jsonv2&extratags=1&addressdetails=1&limit=40&bounded=1&viewbox=${box}`;
        const r = await timed(u, {}, 12000);
        if (!r.ok) throw new Error(r.status);
        list = (await r.json()).map(x => {
          const a = x.address || {};
          const p = fromTags(x.osm_type + x.osm_id, +x.lat, +x.lon, x.type, { ...(x.extratags || {}), name: x.name });
          p.addr = [[a.road, a.house_number].filter(Boolean).join(" "), a.town || a.city || a.village].filter(Boolean).join(", ");
          return p;
        }).filter(p => p.name);
        cache.set(key, list);
      }
      list.forEach(p => out.set(p.id, p));
    }
    return [...out.values()];
  };
  const getPlaces = async (c, R, k) => {
    const key = `o:${c.lat.toFixed(4)},${c.lon.toFixed(4)}:${R}`;
    if (cache.has(key)) return { list: cache.get(key), src: "osm" };
    try { const list = await overpass(c, R); cache.set(key, list); return { list, src: "osm" }; }
    catch { return { list: await nominatim(c, R, k), src: "nomi" }; }
  };

  // ---------- 狀態 ----------
  const KEY = "swiss27-food";
  const saved = S.store ? S.store.get(KEY, {}) : {};
  const todayZ = zNow().date;
  const defSpot = Math.max(0, SPOTS.findIndex(s => s.days?.includes(todayZ)));
  let here = null;            // {lat, lon, label, gps}
  let cuis = CUIS.some(c => c.k === saved.k) ? saved.k : "all";
  let sortOpen = saved.open !== false;
  let R = 1000, places = [], shown = 20, srcUsed = "", busy = 0, loading = false; // loading：正在找，places 還是上一個地點的，不能拿來畫
  const save = () => S.store?.set(KEY, { k: cuis, open: sortOpen });

  // ---------- 畫面 ----------
  $("spotsel").innerHTML = SPOTS.map((s, i) => {
    const d = s.days?.[0] ? `${+s.days[0].slice(5, 7)}/${+s.days[0].slice(8)}${s.days.length > 1 ? `–${+s.days.at(-1).slice(8)}` : ""} ` : "";
    return `<option value="${i}" ${i === defSpot ? "selected" : ""}>${esc(d + s.n)}</option>`;
  }).join("");
  $("cuis").innerHTML = CUIS.map(c => `<button type="button" data-k="${c.k}" class="${c.k === cuis ? "on" : ""}">${esc(c.n)}</button>`).join("");
  const drawSort = () => { $("sortnear").classList.toggle("on", !sortOpen); $("sortopen").classList.toggle("on", sortOpen); };
  drawSort();

  const useSpot = () => { const s = SPOTS[+$("spotsel").value]; if (s) here = { lat: s.lat, lon: s.lon, label: s.n, q: s.q }; };
  const nearestQ = c => SPOTS.reduce((a, s) => (dist(c, s) < dist(c, a) ? s : a), SPOTS[0])?.q || "";

  const gRate = (c, k) => `https://www.google.com/maps/search/${enc(CUIS.find(x => x.k === k).g)}/@${c.lat},${c.lon},16z`;
  const gPlace = p => `https://www.google.com/maps/search/?api=1&query=${enc(`${p.name}, ${p.addr || nearestQ(p)}`)}`;
  const gDir = (a, b, mode) => `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lon}&destination=${b.lat != null ? `${b.lat},${b.lon}` : enc(b.q)}&travelmode=${mode}`;

  const labels = p => {
    const l = [...new Set(p.cuisine.map(c => CN[c]).filter(Boolean))].slice(0, 3);
    return (l.length ? l : [KIND[p.kind] || "餐廳"]).join("・");
  };

  const draw = () => {
    const out = $("foodout");
    if (!here) { out.innerHTML = ""; return; }
    const c = CUIS.find(x => x.k === cuis);
    let list = places.filter(c.m).map(p => ({ ...p, d: dist(here, p), st: status(p.tags.opening_hours) }));
    list.sort((a, b) => sortOpen ? ((b.st?.open ?? .5) - (a.st?.open ?? .5)) || a.d - b.d : a.d - b.d);
    const openN = list.filter(p => p.st?.open).length;
    out.innerHTML = `
      <div class="fsum"><b>${esc(here.label)}</b> 附近 ${mTxt(R)} 內有 <b>${list.length}</b> 家「${esc(c.n)}」${openN ? `，現在營業中 ${openN} 家` : ""}</div>
      <a class="btn ghost rate" href="${gRate(here, cuis)}" target="_blank" rel="noopener">★ 在 Google 地圖看附近的評分</a>
      <p class="note">清單來自 OpenStreetMap，依距離和營業狀態排列；每家的星等和評論，按「看評價」會開 Google 地圖。營業時間以店家公告為準。</p>
      ${list.length ? `<ul class="flist">${list.slice(0, shown).map((p, i) => `
        <li class="fd">
          <div class="fh"><b>${esc(p.name)}</b><span>${mTxt(p.d)}</span></div>
          <div class="ft">${esc(labels(p))}・走路約 ${walkMin(p.d)} 分</div>
          <div class="fs ${p.st ? (p.st.open ? (p.st.soon ? "soon" : "open") : "shut") : ""}">${p.st ? esc(p.st.txt) : "營業時間不明"}</div>
          ${p.addr ? `<div class="fa">${esc(p.addr)}</div>` : ""}
          <div class="fb"><a class="btn ghost" href="${gPlace(p)}" target="_blank" rel="noopener">看評價 ›</a><button type="button" class="btn" data-go="${i}">就去這家</button></div>
          <div class="fgo" id="fgo-${i}"></div>
        </li>`).join("")}</ul>` : `<p class="empty">這附近 ${mTxt(R)} 內沒找到「${esc(c.n)}」。</p>`}
      ${list.length > shown ? `<button type="button" class="btn ghost more2" id="fmore">再顯示 ${Math.min(20, list.length - shown)} 家</button>` : ""}
      ${R < 2500 ? `<button type="button" class="btn ghost more2" id="fwide">擴大到 2.5 km 找</button>` : ""}
      <p class="src">店家資料：© OpenStreetMap 貢獻者${srcUsed === "nomi" ? "（經 Nominatim）" : ""}</p>`;
    out._list = list;
  };

  const search = async () => {
    if (!here) return;
    const out = $("foodout"), my = ++busy, k = cuis;
    loading = true;
    out.innerHTML = `<p class="wait">正在找 ${esc(here.label)} 附近的店…</p>`;
    try {
      const r = await getPlaces(here, R, k);
      if (my !== busy) return;
      if (r.src === "nomi" && k !== cuis) return search(); // 備用的資料來源是照分類找的：等的時候換了分類，要重找
      loading = false;
      places = r.list; srcUsed = r.src; shown = 20;
      if (!places.filter(CUIS.find(x => x.k === cuis).m).length && R < 2500) { R = 2500; return search(); }
      draw();
    } catch {
      if (my !== busy) return;
      loading = false; places = [];
      out.innerHTML = `<p class="err">現在連不上店家資料，請稍後再試，或直接<a href="${gRate(here, cuis)}" target="_blank" rel="noopener">用 Google 地圖找</a>。</p>`;
    }
  };

  // ---------- 怎麼去 ----------
  // 時刻表服務偶爾會忙線，失敗就等一下再試一次
  const getJSON = async (u, test) => {
    for (let i = 0; i < 2; i++) {
      try { const r = await timed(u); if (r.ok) { const d = await r.json(); if (test(d)) return d; } } catch {}
      await sleep(1500);
    }
    throw new Error("busy");
  };
  const near = async c => {
    const d = await getJSON(`https://transport.opendata.ch/v1/locations?x=${c.lat}&y=${c.lon}&type=station`, d => Array.isArray(d.stations));
    return (d.stations || []).find(s => s.id && s.icon && s.icon !== "ship");
  };
  const t5 = s => (s || "").slice(11, 16);
  const toMin = d => { const m = /(\d+)d(\d+):(\d+)/.exec(d || ""); return m ? +m[1] * 1440 + +m[2] * 60 + +m[3] : null; };

  const goTo = async (p, box) => {
    const from = { ...here };
    const wm = walkMin(p.d);
    const tel = p.tags.phone || p.tags["contact:phone"], web = p.tags.website || p.tags["contact:website"];
    box.innerHTML = `<div class="tp">
      <div class="tph">怎麼去</div>
      <div class="best"><span>${mTxt(p.d)}</span><small>走路約 ${wm} 分鐘（用直線距離估算）</small></div>
      ${wm <= 15 ? `<p class="cont">很近，走路去就好。</p>` : `<div class="ftr"><p class="wait">查大眾運輸中…</p></div>`}
      <div class="acts">
        <a class="btn" href="${gDir(from, p, "walking")}" data-nav="${p.lat},${p.lon}" data-nav-name="${esc(p.name)}" target="_blank" rel="noopener">走路導航</a>
        <a class="btn ghost" href="${gDir(from, p, "transit")}" data-nav="${p.lat},${p.lon}" data-nav-name="${esc(p.name)}" target="_blank" rel="noopener">大眾運輸路線</a>
        ${tel ? `<a class="btn ghost" href="tel:${esc(tel.replace(/[^\d+]/g, ""))}">打電話</a>` : ""}
        ${web && /^https?:\/\//.test(web) ? `<a class="btn ghost" href="${esc(web)}" target="_blank" rel="noopener">店家網站</a>` : ""}
      </div>
      ${p.tags.opening_hours ? `<p class="src">營業時間（原文）：${esc(p.tags.opening_hours)}</p>` : ""}
    </div>`;
    box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (wm <= 15) return;
    const tr = box.querySelector(".ftr");
    try {
      const [a, b] = await Promise.all([near(from), near(p)]);
      if (!a || !b || a.id === b.id) { tr.innerHTML = `<p class="cont">附近沒有更方便的車，建議走路。</p>`; return; }
      const z = zNow();
      const u = `https://transport.opendata.ch/v1/connections?from=${enc(a.id)}&to=${enc(b.id)}&date=${z.date}&time=${z.time}&limit=3`;
      const cs = (await getJSON(u, d => Array.isArray(d.connections))).connections;
      if (!cs.length) { tr.innerHTML = `<p class="cont">現在查不到車班，建議走路或用上面的 Google 地圖。</p>`; return; }
      const w1 = walkMin(a.distance ?? dist(from, a.coordinate ? { lat: a.coordinate.x, lon: a.coordinate.y } : from));
      const w2 = walkMin(b.distance ?? 0);
      const legsOf = c => [
        { walk: true, min: w1, from: here.gps ? "你的位置" : here.label, to: a.name },
        ...c.sections.map(s => s.journey
          ? { cat: s.journey.category, num: s.journey.number, dir: s.journey.to, from: s.departure.station.name, dep: t5(s.departure.departure), depPl: s.departure.platform, to: s.arrival.station.name, arr: t5(s.arrival.arrival), arrPl: s.arrival.platform }
          : { walk: true, min: s.walk?.duration ? Math.round(s.walk.duration / 60) : null, from: s.departure.station.name, to: s.arrival.station.name }),
        { walk: true, min: w2, from: b.name, to: p.name }
      ];
      const best = cs[0], total = w1 + (toMin(best.duration) ?? 0) + w2;
      const ta = t5(best.to.arrival);
      const arrive = ta ? hm(+ta.slice(0, 2) * 60 + +ta.slice(3) + w2) : "";
      tr.innerHTML = `
        ${total >= wm ? `<p class="cont">搭車不會比較快（約 ${total} 分鐘），建議走路。真的走不動再搭：</p>` : `<p class="cont">搭車比較快，全程約 ${total} 分鐘：</p>`}
        <div class="best"><span>${esc(t5(best.from.departure))}</span><em>→</em><span>${esc(arrive)}</span><small>${esc(a.name)} 上車・${best.transfers ? `轉 ${best.transfers} 次` : "直達"}・到店約 ${esc(arrive)}</small></div>
        ${S.legList(legsOf(best))}
        ${cs.length > 1 ? `<details class="more"><summary>下一班</summary>${cs.slice(1).map(c => `<details class="opt"><summary><b>${esc(t5(c.from.departure))} → ${esc(t5(c.to.arrival))}</b><span>${c.transfers ? `轉 ${c.transfers} 次` : "直達"}</span></summary>${S.legList(legsOf(c))}</details>`).join("")}</details>` : ""}
        <p class="src">班次：SBB 即時時刻表。市區電車和公車大多包含在 Swiss Travel Pass 裡。</p>`;
    } catch {
      tr.innerHTML = `<p class="cont">查不到車班，請用上面的 Google 地圖按鈕。</p>`;
    }
  };

  // ---------- Claude 裡：請 Claude 依網路評價推薦 ----------
  const claudeSearch = async () => {
    const out = $("foodout");
    const s = await S.sampleP;
    const lim = s ? await s.limits?.().catch(() => null) : null;
    if (!lim?.webSearch) { out.innerHTML = `<p class="note">這裡沒辦法上網查店家。請改用家人版網址打開。</p>`; return; }
    const c = CUIS.find(x => x.k === cuis), my = ++busy;
    out.innerHTML = `<p class="wait">Claude 正在依網路評價找 ${esc(here.label)} 附近的「${esc(c.n)}」…</p>`;
    try {
      const r = await s.json(
        `使用者在瑞士 ${here.label}（${here.q}，座標 ${here.lat.toFixed(4)},${here.lon.toFixed(4)}）附近，想吃「${c.n}」。` +
        `上網查 Google 地圖、TripAdvisor 等網路評價，推薦 5 家走路或短程交通可到、評價好、冬天（2 月）有營業的店。` +
        `只回傳 JSON：{"list":[{"name":"店名","type":"繁體中文料理類型","rating":"例如 Google 4.6（1,200 則），查不到就空字串","price":"例如 每人 CHF 25–40，不確定就空字串","why":"一句繁體中文推薦理由","address":"街道 門牌, 郵遞區號 城市","src":"來源網址"}]}`,
        { webSearch: true });
      if (my !== busy) return;
      const list = (Array.isArray(r?.list) ? r.list : []).filter(x => x?.name).slice(0, 8);
      out.innerHTML = list.length ? `<ul class="flist">${list.map(x => `
        <li class="fd">
          <div class="fh"><b>${esc(x.name)}</b>${x.rating ? `<span>${esc(x.rating)}</span>` : ""}</div>
          <div class="ft">${esc(x.type || "")}${x.price ? `・${esc(x.price)}` : ""}</div>
          ${x.why ? `<div class="fa">${esc(x.why)}</div>` : ""}
          ${x.address ? `<div class="fa">${esc(x.address)}</div>` : ""}
          <div class="fb">
            <a class="btn ghost" href="https://www.google.com/maps/search/?api=1&query=${enc(x.name + ", " + (x.address || here.q))}" target="_blank" rel="noopener">看評價 ›</a>
            <a class="btn" href="${gDir(here, { q: x.name + ", " + (x.address || here.q) }, "walking")}" target="_blank" rel="noopener">就去這家</a>
          </div>
          ${/^https:\/\//.test(x.src || "") ? `<a class="fsrc" href="${esc(x.src)}" target="_blank" rel="noopener">評價來源 ›</a>` : ""}
        </li>`).join("")}</ul><p class="note">Claude 依網路評價整理，可能不是最新，出發前用 Google 地圖確認營業時間。</p>` : `<p class="note">沒找到，換個類型或地點再試。</p>`;
    } catch (err) {
      if (my !== busy) return;
      out.innerHTML = `<p class="err">${err?.code === "rate_limited" ? "查詢次數暫時用完，稍後再試" : "查不到，再試一次"}</p>`;
    }
  };
  const run = () => IN_CLAUDE ? claudeSearch() : search();

  // ---------- 事件 ----------
  $("locbtn").addEventListener("click", () => {
    const b = $("locbtn");
    if (!navigator.geolocation) { $("locmsg").textContent = "這支手機的瀏覽器不能定位，請用下面的地點選單。"; return; }
    b.disabled = true; b.textContent = "定位中…"; $("locmsg").textContent = "";
    navigator.geolocation.getCurrentPosition(pos => {
      const { latitude: lat, longitude: lon, accuracy } = pos.coords;
      here = { lat, lon, label: "你現在的位置", gps: true, q: "" };
      here.q = nearestQ(here);
      $("locmsg").textContent = `已定位（誤差約 ${Math.round(accuracy)} 公尺）`;
      b.disabled = false; b.textContent = "重新定位";
      R = 1000; run();
    }, err => {
      b.disabled = false; b.textContent = "用我現在的位置";
      $("locmsg").textContent = err.code === 1
        ? "定位被拒絕了。到手機的「設定 → 隱私 → 定位」允許瀏覽器使用位置，或先用下面的地點選單。"
        : "抓不到位置（室內或訊號差），請再試一次，或用下面的地點選單。";
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
  $("spotsel").addEventListener("change", () => { useSpot(); $("locmsg").textContent = ""; $("locbtn").textContent = "用我現在的位置"; R = 1000; run(); });
  $("cuis").addEventListener("click", e => {
    const b = e.target.closest("button[data-k]");
    if (!b) return;
    cuis = b.dataset.k; save();
    $("cuis").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
    if (!here) useSpot();
    if (IN_CLAUDE) return run();
    // 已經抓過這一區就直接篩選，不用重抓
    if (loading) return; // 正在找：找到後就會用新的分類畫
    if (srcUsed === "nomi") return search();
    places.length ? (places.some(CUIS.find(x => x.k === cuis).m) || R >= 2500 ? draw() : (R = 2500, search())) : search();
  });
  $("sortnear").addEventListener("click", () => { sortOpen = false; save(); drawSort(); if (!loading && places.length) draw(); });
  $("sortopen").addEventListener("click", () => { sortOpen = true; save(); drawSort(); if (!loading && places.length) draw(); });
  $("foodout").addEventListener("click", e => {
    if (e.target.id === "fmore") { shown += 20; draw(); return; }
    if (e.target.id === "fwide") { R = 2500; search(); return; }
    const g = e.target.closest("[data-go]");
    if (!g) return;
    const i = +g.dataset.go, p = $("foodout")._list?.[i], box = $("fgo-" + i);
    if (!p || !box) return;
    if (box.innerHTML) { box.innerHTML = ""; g.textContent = "就去這家"; return; }
    g.textContent = "收起路線";
    goTo(p, box);
  });
  if (IN_CLAUDE) $("sortrow").hidden = true;

  // 第一次打開美食頁：先用預設地點列出來
  let opened = false;
  const firstOpen = () => { if (opened) return; opened = true; useSpot(); run(); };
  window.addEventListener("foodopen", firstOpen);
  if (location.hash === "#food") firstOpen();
}
