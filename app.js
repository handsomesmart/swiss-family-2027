{
  const T = TRIP;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const enc = encodeURIComponent;
  const WEEK = "日一二三四五六";
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const md = s => { const d = parse(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const wd = s => WEEK[parse(s).getDay()];

  const mapQ = q => `https://www.google.com/maps/search/?api=1&query=${enc(q)}`;
  const dirQ = (a, b) => `https://www.google.com/maps/dir/?api=1&origin=${enc(a)}&destination=${enc(b)}&travelmode=transit`;
  const wxQ = q => `https://www.google.com/search?q=${enc(q + " 天氣")}`;
  const modeCls = h => ({ "火車": "train", "登山火車": "train", "船": "boat", "巴士": "bus", "纜車": "cable", "飛機": "plane", "飛行傘": "fly", "雪橇": "sled" }[h] || "");
  const clean = s => s.replace(/（.*?）/g, "").trim();
  // 存在這支手機的設定（localStorage，key 都用 swiss27- 開頭）
  const store = {
    get(k, def) { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };
  // 瑞士時間（Europe/Zurich）：只用在「人在瑞士」或「瑞士的地點」，例如旅行中的首頁提醒、瑞士班次
  const ZF = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" });
  const swissNow = (d = new Date()) => {
    const o = {}; for (const p of ZF.formatToParts(d)) o[p.type] = p.value;
    return { key: `${o.year}-${o.month}-${o.day}`, min: +o.hour * 60 + +o.minute, dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday) };
  };
  const addDay = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  // 金額：「1,200」是一千二（逗號後面剛好 3 位數＝千分位），「12,50」是 12.5（歐洲寫法的小數點）
  const parseAmt = v => {
    const s = String(v ?? "").replace(/[\s'’]/g, "");
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return parseFloat(s.replace(/,/g, ""));
    return parseFloat(s.replace(",", "."));
  };

  // ---------- 溫度刻度 ----------
  const LO = -16, HI = 8;
  const pct = v => ((v - LO) / (HI - LO)) * 100;

  // ---------- 首頁 ----------
  $("title").textContent = T.title;
  $("meta").textContent = `${T.dates}・家族冬季旅行`;

  // 有 cover.jpg 就換成照片
  const cover = new Image();
  cover.alt = "";
  cover.onload = () => $("hero").querySelector("svg").after(cover); // 放在插畫上面、文字下面
  // Netlify 版的照片在加密資料裡（COVER），其他情況讀 cover.jpg
  cover.src = typeof COVER !== "undefined" ? COVER : "cover.jpg";

  const coldest = T.days.reduce((a, b) => (b.wx.low < a.wx.low ? b : a));

  $("homebody").innerHTML = `
    <div id="alerts"></div>
    <div id="todaybox"></div>
    <button type="button" class="box a2card" id="a2btn">
      <img src="icon-180.png" alt="" width="56" height="56">
      <span><b>加到手機桌面</b><small>以後點桌面上的「瑞士」就能打開，不用找網址</small></span>
    </button>
    <div class="box bigbox">
      <span class="bigtxt"><b>🔠 字體放大</b><small>打開後全部的字放大一點，只存在這支手機</small></span>
      <button type="button" class="swt" id="bigsw" role="switch" aria-checked="false" aria-label="字體放大"><i></i></button>
    </div>
    <div class="box conv">
      <h3>💱 快速換算台幣</h3>
      <div class="convrow">
        <input id="convamt" class="lgin" type="text" inputmode="decimal" autocomplete="off" placeholder="輸入金額" aria-label="要換算的金額">
        <div class="seg" id="convcur" role="group" aria-label="幣別"><button type="button" data-cc="CHF">CHF</button><button type="button" data-cc="EUR">歐元</button></div>
      </div>
      <div class="convout" id="convout" aria-live="polite"></div>
      <p class="note" id="convrate"></p>
    </div>
    <div class="box">
      <h3>路線</h3>
      <div class="route">${T.route.map((r, i) => `${i ? '<span class="arr">→</span>' : ""}<div class="stop"><b>${esc(r.city)}</b><small>${r.nights} 晚</small></div>`).join("")}</div>
      <p class="note">${esc(T.people)}</p>
    </div>
    <div class="box">
      <h3>航班</h3>
      <div class="flights">${T.flights.map(f => `<div><b>${esc(f.label)}</b><span>${esc(f.text)}</span></div>`).join("")}</div>
      ${T.transfer ? `<details class="guide"><summary>香港轉機怎麼走</summary><ol class="steps">${T.transfer.map(s => `<li>${esc(s)}</li>`).join("")}</ol></details>` : ""}
      ${T.airline ? `<div class="glinks"><a class="btn ghost" href="${esc(T.airline.href)}" target="_blank" rel="noopener">${esc(T.airline.n)}・線上報到、查航班 ↗</a></div>` : ""}
    </div>
    <div class="box">
      <h3 id="wxh">天氣一覽（二月平均氣溫）</h3>
      <div id="wxnow"></div>
      <div class="wxall">${T.days.map(d => `
        <a class="wxrow" href="#days" data-jump="${d.date}">
          <span class="d">${md(d.date)}</span>
          <span class="p">${esc(clean(d.wx.place))}</span>
          <span class="r"><i style="left:${pct(d.wx.low)}%;width:${pct(d.wx.high) - pct(d.wx.low)}%"></i></span>
          <span class="v">${d.wx.low}～${d.wx.high}°</span>
        </a>`).join("")}
      </div>
      <p class="note" id="wxsrc" hidden></p>
      <p class="note">最冷的是 ${md(coldest.date)} ${esc(clean(coldest.wx.place))}，約 ${coldest.wx.low}°C。溫度是當地二月的約略平均值，實際天氣請出發前看預報。</p>
      <p class="note">${esc(T.daylight)}</p>
    </div>
    <a class="box gamecard" href="#game">
      <svg viewBox="0 0 64 48" aria-hidden="true"><path d="M8 20 Q32 2 56 20 Q32 14 8 20Z" fill="#d23a2c"/><rect x="30" y="8" width="4" height="9" fill="#fff"/><rect x="27.5" y="10.5" width="9" height="4" fill="#fff"/><path d="M10 20 L30 38 M54 20 L34 38" stroke="#5d6b78" stroke-width="1.2"/><rect x="28" y="36" width="8" height="9" rx="2" fill="#17324d"/></svg>
      <div><b>等車無聊？玩飛行傘大冒險</b><small>不用網路也能玩</small></div>
    </a>`;

  // ---------- 加到手機桌面 ----------
  // iPhone 不允許網頁自己裝到桌面，只能顯示步驟；Android 的 Chrome 可以直接跳出安裝視窗
  {
    const ua = navigator.userAgent;
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const inApp = /Line\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(ua);
    const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    const btn = $("a2btn");
    let bip = window.__bip || null;
    addEventListener("beforeinstallprompt", e => { e.preventDefault(); bip = e; });
    addEventListener("appinstalled", () => { btn.hidden = true; });
    if (window.claude?.use || standalone) btn.hidden = true;
    const SHARE = `<svg class="ico" viewBox="0 0 24 24" aria-label="分享圖示"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>`;
    btn.addEventListener("click", async () => {
      if (bip) {
        // 一個安裝視窗只能跳一次；跳不出來就改顯示步驟
        const ev = bip; bip = null;
        try {
          await ev.prompt();
          const r = await ev.userChoice;
          if (r?.outcome === "accepted") btn.hidden = true;
          return;
        } catch (e) {}
      }
      const steps = isIOS ? [
        inApp ? "現在是在 LINE 這類 App 裡開的網頁，先點右上角或右下角的選單，選「用 Safari 開啟」。" : "確認是用 Safari 打開這個網頁。",
        `點「分享」按鈕 ${SHARE}，在畫面最下方。新版 iPhone 要先點右下角的「⋯」，再點「分享」。`,
        "往下滑，點「加入主畫面」。",
        "名稱已經是「瑞士」，按右上角的「新增」就完成了。"
      ] : [
        inApp ? "現在是在 LINE 這類 App 裡開的網頁，先點右上角的選單，選「用瀏覽器開啟」。" : "用 Chrome 打開這個網頁。",
        "點右上角的「⋮」選單。",
        "點「加到主畫面」或「安裝應用程式」。",
        "名稱是「瑞士」，按「新增」或「安裝」就完成了。"
      ];
      $("a2steps").innerHTML = steps.map(s => `<li>${s}</li>`).join("");
      $("a2note").textContent = isIOS
        ? "從桌面的「瑞士」第一次打開時，要再輸入一次密碼，因為 iPhone 會把桌面上的網站和 Safari 分開記住。"
        : "裝好後從桌面的「瑞士」打開，會像 App 一樣全螢幕。";
      $("a2hs").hidden = false;
    });
    const close = () => { $("a2hs").hidden = true; };
    $("a2x").addEventListener("click", close);
    $("a2ok").addEventListener("click", close);
    $("a2hs").addEventListener("click", e => { if (e.target.id === "a2hs") close(); });
  }

  // ---------- 交通面板（班次、月台、比較） ----------
  const TR = typeof TRANSIT !== "undefined" ? TRANSIT : {};
  const TR_DATE = typeof TRANSIT_UPDATED !== "undefined" ? TRANSIT_UPDATED : "";
  const CAT = { IC: "城際列車", ICE: "高速列車", EC: "國際列車", IR: "快車", RE: "區域快車", R: "區間車", S: "S-Bahn", PE: "景觀列車", EXT: "加班車", BAT: "船", B: "巴士", BUS: "巴士", T: "電車", PB: "空中纜車", GB: "纜車", CC: "登山火車", FUN: "纜索鐵道" };
  const plTxt = (cat, p) => !p ? "" : cat === "BAT" ? `碼頭 ${p}` : (cat === "B" || cat === "BUS") ? `站位 ${p}` : `第 ${p} 月台`;
  const dur = m => m == null ? "" : m < 60 ? `${m} 分` : `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ""}`;
  const rides = o => o.legs.filter(l => !l.walk);
  const chgTxt = o => o.chg ? `轉 ${o.chg} 次` : "直達";
  const lineTxt = o => rides(o).map(l => `${l.cat} ${l.num}`.trim()).join(" → ");
  const firstCat = o => rides(o)[0]?.cat || "";
  // 費用標籤：交通卡和地圖的比較卡片共用
  const COST = { pass: ["ok", "Pass 免費"], usual: ["ok", "Pass 通常免費"], half: ["half", "Pass 半價"], res: ["res", "Pass 可搭・要另付訂位費"], pay: ["pay", "要另外買票"], check: ["chk", "價格請看 SBB App"] };
  const costCls = c => (COST[c?.kind] || COST.check)[0];
  const costTag = c => c && c.kind !== "incl" ? `<span class="cost ${costCls(c)}">${(COST[c.kind] || COST.check)[1]}</span>` : "";
  // 纜車這類隨到隨搭：只有纜車（沒有火車、巴士），而且班次間隔都在 3 分鐘內
  //  （不然像蘇黎世到 Opfikon，好幾種走法剛好都差 1–2 分鐘出發，會被誤當成纜車）
  const LIFT = new Set(["", "PB", "GB"]);
  const continuous = os => os.length > 2 && os.every(o => rides(o).every(l => LIFT.has(l.cat || ""))) && os.every((o, i) => !i || (toMin(o.dep) - toMin(os[i - 1].dep)) <= 3);
  const toMin = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  // 帶著行李的那幾段（行程寫「帶著行李」）：建議搭的班次改選不用轉車的那班
  //  （最早一班直達車比最早那班晚 30 分鐘以內才換；每班都要轉車就照最早那班）。地圖和行程助手也看這個標記
  for (const d of TRIP.days || []) for (const it of d.items || []) if (it.ride?.id && TR[it.ride.id] && /帶著行李/.test(it.what || "")) TR[it.ride.id].bags = true;
  const bestOf = (tr, r) => {
    const os = r?.opts || []; if (!tr?.bags || !os.length) return os[0];
    const t0 = toMin(os[0].dep); return os.find(o => !o.chg && toMin(o.dep) - t0 <= 30) || os[0];
  };

  const legList = o => `<ol class="legs">${o.legs.map(l => l.walk
    ? `<li class="walk">走路${l.min ? `約 ${l.min} 分鐘` : ""}：${esc(l.from)} → ${esc(l.to)}</li>`
    : `<li><div class="lt"><b>${esc(l.cat)} ${esc(l.num)}</b><span>${[CAT[l.cat] || (l.cat ? "" : "纜車"), l.dir ? `往 ${esc(l.dir)}` : ""].filter(Boolean).join("・")}</span></div>
        <div class="lr"><span class="tm">${esc(l.dep)}</span><span class="sn">${esc(l.from)}</span>${l.depPl ? `<i class="pl">${esc(plTxt(l.cat, l.depPl))}</i>` : ""}</div>
        <div class="lr"><span class="tm">${esc(l.arr)}</span><span class="sn">${esc(l.to)}</span>${l.arrPl ? `<i class="pl">${esc(plTxt(l.cat, l.arrPl))}</i>` : ""}</div></li>`).join("")}</ol>`;

  const cmpHtml = routes => {
    const maxMin = Math.max(...routes.map(r => r.opts[0].min || 0));
    return `<div class="cmp">${routes.map(r => { const o = r.opts[0]; return `
          <div class="crow">
            <div class="cn">${esc(r.name)} ${costTag(r.cost)}</div>
            <div class="cbar"><i style="width:${maxMin ? Math.max(8, (o.min / maxMin) * 100) : 0}%"></i><span>${dur(o.min)}</span></div>
            <div class="cm">最早 ${esc(o.dep)} 出發・${chgTxt(o)}・${esc(lineTxt(o))}</div>
          </div>`; }).join("")}</div>`;
  };
  const optsHtml = r => r.opts.map(o => `<details class="opt"><summary><b>${esc(o.dep)} → ${esc(o.arr)}</b><span>${dur(o.min)}・${chgTxt(o)}・${esc(plTxt(firstCat(o), o.depPl)) || esc(lineTxt(o))}</span></summary>${legList(o)}</details>`).join("");
  // <details data-lz="班次 id|cmp 或第幾種走法">：第一次點開才把內容放進去
  const fillLazy = el => {
    if (!el?.dataset?.lz) return;
    const [id, k] = el.dataset.lz.split("|"), routes = TR[id]?.routes.filter(r => r.opts.length);
    delete el.dataset.lz;
    if (routes) el.insertAdjacentHTML("beforeend", k === "cmp" ? cmpHtml(routes) : optsHtml(routes[+k]));
  };
  const panel = (tr, id) => {
    const routes = tr.routes.filter(r => r.opts.length);
    if (!routes.length) return "";
    const main = routes[0], best = bestOf(tr, main);
    const cont = continuous(main.opts);
    return `<div class="tp">
      <div class="tph">建議搭這班 ${costTag(main.cost)}</div>
      ${routes.length > 1 ? `<div class="rname">${esc(main.name)}</div>` : ""}
      <div class="best"><span>${esc(best.dep)}</span><em>→</em><span>${esc(best.arr)}</span><small>${dur(best.min)}・${chgTxt(best)}</small></div>
      ${cont ? `<p class="cont">隨到隨搭的纜車，約每 1–2 分鐘一班。</p>` : ""}
      ${legList(best)}
      ${main.cost ? `<p class="ctext">${esc(main.cost.text)}</p>` : ""}
      ${routes.length > 1 ? `
        <details class="more cmpd" data-lz="${esc(id)}|cmp"><summary>比較交通方式（${routes.length} 種）</summary></details>` : ""}
      ${cont ? "" : routes.map((r, k) => r.opts.length > 1 || routes.length > 1 ? `
        <details class="more" data-lz="${esc(id)}|${k}"><summary>${routes.length > 1 ? esc(r.name) + "：" : ""}全部 ${r.opts.length} 個班次</summary></details>` : "").join("")}
      ${window.claude?.use ? "" : `<button type="button" class="livebtn" data-live="${esc(id)}">查即時班次與誤點</button><div class="live" id="live-${esc(id)}"></div>`}
      <p class="src">班次與月台：SBB 官方時刻表（${esc(TR_DATE)} 查詢）。月台可能臨時更改，以車站看板和 SBB App 為準。</p>
    </div>`;
  };

  // 即時班次（只在一般瀏覽器可用；Claude 裡的網頁不能連外）
  const liveRun = async (id, btn) => {
    const tr = TR[id], r0 = tr?.routes?.[0], box = $("live-" + id);
    if (!r0 || !box) return;
    const z = swissNow(), isToday = z.key === tr.date;
    const nowHM = `${String(Math.floor(z.min / 60)).padStart(2, "0")}:${String(z.min % 60).padStart(2, "0")}`;
    const first = r0.opts[0]?.dep || "08:00";
    const fm = Math.max(0, toMin(first) - 10);
    const t0 = isToday ? nowHM : `${String(Math.floor(fm / 60)).padStart(2, "0")}:${String(fm % 60).padStart(2, "0")}`;
    btn.disabled = true; btn.textContent = "查詢中…";
    try {
      const u = new URL("https://transport.opendata.ch/v1/connections");
      u.searchParams.set("from", r0.from); u.searchParams.set("to", r0.to);
      u.searchParams.set("date", tr.date); u.searchParams.set("time", t0); u.searchParams.set("limit", "5");
      if (r0.via) u.searchParams.append("via[]", r0.via);
      for (const md of r0.modes || []) u.searchParams.append("transportations[]", md);
      const d = await (await fetch(u)).json();
      const cs = d.connections || [];
      if (!cs.length) { box.innerHTML = `<p class="err">查不到班次，可能停駛或取消，請看 SBB App 或車站看板。</p>`; }
      else box.innerHTML = `${isToday ? "" : `<p class="src">誤點和改月台只有當天查得到，現在顯示的是最新時刻表。</p>`}
        <ul class="liverows">${cs.map(c => {
          const f = c.from, delay = f.delay || 0, pp = f.prognosis?.platform;
          const legs = c.sections.filter(s => s.journey).map(s => `${s.journey.category} ${s.journey.number}`).join(" → ");
          return `<li><b>${esc((f.departure || "").slice(11, 16))} → ${esc((c.to.arrival || "").slice(11, 16))}</b>
            ${delay ? `<span class="late">誤點 ${esc(delay)} 分</span>` : ""}
            ${pp && pp !== f.platform ? `<span class="late">改到 ${esc(pp)} 月台</span>` : f.platform ? `<span class="plx">第 ${esc(f.platform)} 月台</span>` : ""}
            <small>${esc(legs)}・${c.transfers ? `轉 ${esc(c.transfers)} 次` : "直達"}</small></li>`;
        }).join("")}</ul>`;
      btn.textContent = "重新查詢";
    } catch {
      box.innerHTML = `<p class="err">連不上時刻表，請檢查網路或改用 SBB App。</p>`;
      btn.textContent = "再試一次";
    }
    btn.disabled = false;
  };

  // ---------- 每日行程 ----------
  // Swiss Travel Pass 標示：從「車票」說明判斷
  const passBadge = p => {
    if (!p || /來回票/.test(p)) return "";
    if (/開始用/.test(p)) return `<span class="pass ok">Pass 免費</span>`;
    const [cls, txt] = /半價/.test(p) ? ["half", "Pass 半價"] : /折扣/.test(p) ? ["half", "Pass 可能有折扣"]
      : /另外買票|另購|沒有折扣/.test(p) ? ["pay", "要另外買票"] : /訂位|訂座/.test(p) ? ["res", "Pass 可搭・要另付訂位費"] : /可搭|已包含|含/.test(p) ? ["ok", "Pass 免費"] : ["", ""];
    return txt ? `<span class="pass ${cls}">${txt}</span>` : "";
  };
  // 從行程點進地圖：帶上「從哪一站出發、哪一天、幾點的車」，地圖才會找那天的那班車，
  //  不會用「現在的時間、現在的位置」去找（出發前在台灣看，或看別天的行程時會找不到）
  const navAttrs = (d, it) => {
    const r = it?.ride; if (!d) return "";
    if (!r) return ` data-nav-date="${esc(d.date)}"`; // 一般地點：地圖的地點清單先列這一天的
    const tr = r.id && TR[r.id];
    const dep = bestOf(tr, tr?.routes?.[0])?.dep || (/^\d{1,2}:\d\d/.exec(it.t || "") || [])[0] || "";
    return ` data-nav-from="${esc(clean(r.from))}" data-nav-date="${esc(d.date)}"${dep ? ` data-nav-time="${esc(dep)}"` : ""}${tr ? ` data-nav-ride="${esc(r.id)}"` : ""}`;
  };
  const ticket = (r, d, it) => {
    const tr = r.id && TR[r.id];
    const os = tr ? tr.routes[0].opts : [];
    const realDur = os.length ? (() => { const ms = os.map(o => o.min); const a = Math.min(...ms), b = Math.max(...ms); return a === b ? dur(a) : `${dur(a)}～${dur(b)}`; })() : "";
    return `
    <div class="ticket">
      <div class="top">
        <div class="st"><small>出發</small><b>${esc(r.from)}</b></div>
        <div class="arrow">➜</div>
        <div class="st to"><small>到達</small><b>${esc(r.to)}</b></div>
      </div>
      ${passBadge(r.pass)}
      <dl>
        ${r.line ? `<dt>車種</dt><dd>${esc(r.line)}</dd>` : ""}
        ${realDur || r.dur ? `<dt>車程</dt><dd class="dur">${esc(realDur || r.dur)}</dd>` : ""}
        ${r.change ? `<dt>轉車</dt><dd>${esc(r.change)}</dd>` : ""}
        ${r.pass ? `<dt>車票</dt><dd>${esc(r.pass)}</dd>` : ""}
      </dl>
      ${r.alt ? `<p class="alt">備案：${esc(r.alt)}</p>` : ""}
      ${tr ? panel(tr, r.id) : ""}
      <div class="go"><a href="${dirQ(clean(r.from), clean(r.to))}" data-nav="${esc(clean(r.to))}"${navAttrs(d, it)} target="_blank" rel="noopener">路線導航</a></div>
    </div>`;
  };

  // 景點介紹：每天每個景點只出現一次，優先放在景點本身（不是「A → B」的交通那一項）
  const aboutMap = new Map();
  for (const d of T.days) {
    for (const a of T.about || []) {
      const hits = d.items.filter(it => it.what.includes(a.key));
      if (!hits.length) continue;
      const best = hits.find(it => !/→|^前往|^返回/.test(it.what)) || hits[0];
      if (!aboutMap.has(best)) aboutMap.set(best, a);
    }
  }
  const aboutAt = (d, it) => aboutMap.get(it);

  $("datebar").innerHTML = T.days.map(d =>
    `<button type="button" data-jump="${d.date}">${md(d.date)}<small>${wd(d.date)}</small></button>`).join("");

  // 每天先只有標題、天氣和重點；點了才產生內容（14 天全部展開有 6,000 多個元素，舊手機要 2 秒多）
  const dayHead = (d, i) => {
    const w = d.wx, rides = d.items.filter(it => it.ride).length;
    return `
    <article class="day shut" id="d-${d.date}">
      <div class="dayhead" data-day="${d.date}">
        <div class="n">第 ${i + 1} 天・${md(d.date)}（${wd(d.date)}）
          <span class="tag today" data-today hidden>今天</span>
          ${d.tag ? `<span class="tag">${esc(d.tag)}</span>` : ""}</div>
        <h3>${esc(d.title)}</h3>
        <div class="dsum">
          <div class="dwx"><b id="sw-${d.date}">${w.low}～${w.high}°C</b><span>${esc(w.place)}</span></div>
          ${d.items.filter(it => it.star).map(it => `<div class="dst"><i>★</i>${esc(it.what)}</div>`).join("")}
          <div class="dchips">${rides ? `<span>🚆 ${rides} 段車</span>` : ""}${d.extra?.length ? `<span class="pay">要另外付費</span>` : rides ? `<span>交通都含在 Pass</span>` : `<span>全程走路</span>`}</div>
        </div>
        <button type="button" class="daytog" aria-expanded="false" aria-label="展開第 ${i + 1} 天的行程"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
      </div>
    </article>`;
  };
  const dayBody = d => {
    const w = d.wx;
    return `
      <div class="wx">
        <div class="deg">${w.low}～${w.high}°C<small>${esc(w.place)}</small></div>
        <div class="scale"><i style="left:${pct(w.low)}%;width:${pct(w.high) - pct(w.low)}%"></i><em style="left:${pct(0)}%">0°</em></div>
        ${w.fc ? `<div class="fc">預報：${esc(w.fc)}</div>` : ""}
        <p>${esc(w.tip)}</p>
        <div class="wxres" id="wx-${d.date}">${wxHtml[d.date] || ""}</div>
        <button type="button" class="wxbtn" data-wx="${d.date}"${wxAsk ? "" : " hidden"}>用 Claude 查最新預報</button>
        <a href="${wxQ(w.q)}" target="_blank" rel="noopener">看 ${esc(w.q)} 即時天氣預報 ›</a>
      </div>
      ${d.extra?.length || d.items.some(it => it.ride) ? `<div class="extra ${d.extra?.length ? "" : "free"}"><b>${d.extra?.length ? "今天要另外付費" : "今天的交通都含在 Swiss Travel Pass"}</b>${d.extra?.length ? `<ul>${d.extra.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div>` : ""}
      ${d.choose ? `<div class="choose"><div class="h"><span>如果…</span><span>就…</span></div>${d.choose.map(c => `<div><span>${esc(c.if)}</span><b>${esc(c.go)}</b></div>`).join("")}</div>` : ""}
      <ul class="items">${d.items.map(it => `
        <li>
          <div class="t">${esc(it.t)}</div>
          <div>
            <div class="w">${esc(it.what)}${it.star ? '<span class="star">★</span>' : ""}</div>
            ${it.note ? `<div class="nt">${esc(it.note)}</div>` : ""}
            <div class="row">
              ${it.how ? `<span class="mode ${modeCls(it.how)}">${esc(it.how)}</span>` : ""}
              ${it.map ? `<a class="maplink" href="${mapQ(it.map)}" data-nav="${esc(it.map)}"${navAttrs(d, it)} target="_blank" rel="noopener">地圖 ›</a>` : ""}
            </div>
            ${(() => { const a = aboutAt(d, it); return a ? `<details class="guide about"><summary>認識這裡</summary><p>${esc(a.t)}</p></details>` : ""; })()}
          </div>
          ${it.ride ? ticket(it.ride, d, it) : ""}
          ${it.info ? `<details class="info"><summary>${esc(it.info.name)}・費用和訂位</summary>
            <dl>${it.info.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
            <div class="go">${it.info.links.map(l => `<a href="${esc(l.href)}"${/^https/.test(l.href) ? ' target="_blank" rel="noopener"' : ""}>${esc(l.t)}</a>`).join("")}</div>
          </details>` : ""}
        </li>`).join("")}
      </ul>
      ${d.tips?.length ? `<ul class="tips">${d.tips.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}`;
  };
  const wxHtml = {}; // 每天查到的天氣（那一天還沒展開時先記著）
  let wxAsk = false;
  const setWx = (date, html) => { wxHtml[date] = html; const b = $("wx-" + date); if (b) b.innerHTML = html; };
  $("daylist").innerHTML = T.days.map(dayHead).join("");

  const isOpen = date => !!$("d-" + date) && !$("d-" + date).classList.contains("shut");
  const setDay = (date, on) => {
    const art = $("d-" + date), d = T.days.find(x => x.date === date); if (!art || !d) return;
    if (on && !art.dataset.built) {
      art.dataset.built = "1"; art.insertAdjacentHTML("beforeend", dayBody(d));
      window.dispatchEvent(new CustomEvent("daybuilt", { detail: date })); // plan.js 補上改過的行程、吃玩買、訂位
    }
    art.classList.toggle("shut", !on);
    const b = art.querySelector(".daytog"); b.setAttribute("aria-expanded", String(on)); b.setAttribute("aria-label", `${on ? "收起" : "展開"}第 ${T.days.indexOf(d) + 1} 天的行程`);
  };
  // 今天＝瑞士時間；旅行前展開第一天，旅行後全部收起
  const autoDay = () => { const k = swissNow().key; return k < T.start ? T.start : k <= T.end ? k : null; };
  let markKey = "", autoOpen = null;
  const markToday = () => {
    const k = swissNow().key; if (k === markKey) return; markKey = k;
    document.querySelectorAll("#daylist .day").forEach(a => { const t = a.id === "d-" + k; a.classList.toggle("now", t); a.querySelector("[data-today]").hidden = !t; });
    $("datebar").querySelectorAll("button").forEach(b => b.classList.toggle("now", b.dataset.jump === k));
  };
  const openAuto = () => {
    markToday();
    const a = autoDay(); if (a === autoOpen) return;
    if (autoOpen) setDay(autoOpen, false); // 過了午夜：昨天收起來，換成今天
    autoOpen = a; if (a) setDay(a, true);
  };
  markToday();
  setInterval(() => { if (document.visibilityState === "visible") markToday(); }, 30e3);
  $("daylist").addEventListener("click", e => {
    const s = e.target.closest("summary"); if (s) fillLazy(s.parentElement);
    const h = e.target.closest(".dayhead"); if (!h || e.target.closest("a,button:not(.daytog)")) return;
    if (getSelection()?.toString()) return; // 正在選字
    const on = !isOpen(h.dataset.day); setDay(h.dataset.day, on);
    if (!on && h.getBoundingClientRect().top < 0) h.parentElement.scrollIntoView({ block: "start" });
  });
  $("daylist").addEventListener("toggle", e => { if (e.target.open) fillLazy(e.target); }, true); // 鍵盤、網頁搜尋打開的也算
  window.DAYS = { open: d => setDay(d, true), shut: d => setDay(d, false), isOpen };

  // ---------- 住宿 ----------
  const todo = '<span class="todo">待補</span>';
  $("staylist").innerHTML = T.stays.map(s => {
    const nights = Math.round((parse(s.to) - parse(s.from)) / 864e5);
    return `
    <div class="stay" data-from="${s.from}" data-to="${s.to}">
      <div class="sh"><b>${esc(s.city)}</b><span>${md(s.from)}（${wd(s.from)}）– ${md(s.to)}（${wd(s.to)}）・${nights} 晚</span></div>
      <dl>
        <dt>名稱</dt><dd>${s.name ? esc(s.name) : todo}</dd>
        <dt>地址</dt><dd>${s.address ? `<a href="${mapQ(s.map || s.address)}" data-nav="${esc(s.map || s.address)}" target="_blank" rel="noopener">${esc(s.address)}</a>` : todo}</dd>
        <dt>入住</dt><dd>${md(s.from)}（${wd(s.from)}）・${s.checkin ? esc(s.checkin) : `時間${todo}`}</dd>
        <dt>退房</dt><dd>${md(s.to)}（${wd(s.to)}）</dd>
        ${s.phone ? `<dt>電話</dt><dd><a href="tel:${esc(s.phone.replace(/\s/g, ""))}">${esc(s.phone)}</a></dd>` : ""}
        ${s.note ? `<dt>備註</dt><dd>${esc(s.note)}</dd>` : ""}
        ${s.link ? `<dt>網頁</dt><dd><a href="${esc(s.link.href)}" target="_blank" rel="noopener">${esc(s.link.t)} ↗</a></dd>` : ""}
      </dl>
      ${s.found ? `<p class="found">${esc(s.found)}</p>` : ""}
    </div>`;
  }).join("");

  // ---------- 跟著日期變的部分：倒數、首頁的「今天」、現在住哪裡 ----------
  // 網頁常常一開就放好幾天，所以每半分鐘、每次切回來都重算。
  // 出發前的倒數用手機的日期（人在台灣）；旅行中一律用瑞士日期，和「行程」頁一樣。
  const drawDate = () => {
    const n = new Date(), z = swissNow().key;
    const left = Math.round((parse(T.depart || T.start) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
    const during = z >= T.start && z <= T.end;
    const cnt = left > 0 ? `還有 ${left} 天出發` : left === 0 ? "今天出發，一路平安！" : during ? `旅行第 ${(T.days.findIndex(x => x.date === z) + 1) || Math.round((parse(z) - parse(T.start)) / 864e5) + 1} 天` : ""; // 和「行程」頁的第幾天同一種算法
    if ($("count").textContent !== cnt) $("count").innerHTML = cnt ? `<span class="count">${cnt}</span>` : "";
    const box = $("todaybox"), d = T.days.find(x => x.date === z), k = d ? d.date : "";
    if (box && box.dataset.d !== k) {
      box.dataset.d = k;
      box.innerHTML = d ? `<div class="box today"><div class="k">今天 ${md(d.date)}（${wd(d.date)}）</div>
        <h3 style="font-size:24px;margin:4px 0 12px">${esc(d.title)}</h3>
        <a class="btn" href="#days" data-jump="${d.date}">看今天的行程</a></div>` : "";
    }
    document.querySelectorAll("#staylist .stay").forEach(e => e.classList.toggle("now", z >= e.dataset.from && z < e.dataset.to));
  };
  drawDate();
  setInterval(drawDate, 30e3);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") drawDate(); });

  // ---------- 行李 ----------
  let checked = new Set(store.get("swiss27-pack", []));
  let custom = store.get("swiss27-custom", []);

  const packGroups = () => custom.length ? [...T.packing, { group: "自己加的", items: custom, mine: true }] : T.packing;
  // 打勾時只更新數字和進度條，清單不重畫（焦點、捲動位置才不會跑掉）
  const packCount = () => {
    let all = 0, done = 0;
    const heads = $("packlist").querySelectorAll(".grp h3 small");
    packGroups().forEach((g, i) => {
      const n = g.items.filter(x => checked.has(g.group + ":" + x)).length;
      all += g.items.length; done += n;
      if (heads[i]) heads[i].textContent = `${n} / ${g.items.length}`;
    });
    $("bar").style.width = all ? (done / all) * 100 + "%" : "0";
    $("progtxt").textContent = done === all && all ? `全部準備好了！${done} / ${all}` : `已準備 ${done} / ${all}`;
  };
  const drawPack = () => {
    $("packlist").innerHTML = packGroups().map(g => {
      return `<div class="grp"><h3>${esc(g.group)}<small></small></h3>
        ${g.items.map(x => {
          const id = g.group + ":" + x;
          return `<label class="chk"><input type="checkbox" data-id="${esc(id)}" ${checked.has(id) ? "checked" : ""}><span>${esc(x)}</span>${g.mine ? `<button class="del" type="button" data-del="${esc(x)}">刪除</button>` : ""}</label>`;
        }).join("")}</div>`;
    }).join("");
    packCount();
  };

  $("packlist").addEventListener("change", e => {
    const id = e.target.dataset.id;
    if (!id) return;
    e.target.checked ? checked.add(id) : checked.delete(id);
    store.set("swiss27-pack", [...checked]);
    packCount();
  });
  $("packlist").addEventListener("click", e => {
    const x = e.target.dataset.del;
    if (x == null) return;
    e.preventDefault();
    const at = custom.indexOf(x), id = "自己加的:" + x, was = checked.has(id);
    if (at < 0) return;
    const keep = () => { store.set("swiss27-custom", custom); store.set("swiss27-pack", [...checked]); drawPack(); };
    custom = custom.filter(c => c !== x); checked.delete(id); keep();
    window.TOAST?.(`已刪除「${x}」`, 5000, { t: "復原", fn: () => { if (custom.includes(x)) return; custom.splice(Math.min(at, custom.length), 0, x); if (was) checked.add(id); keep(); } });
  });
  $("addform").addEventListener("submit", e => {
    e.preventDefault();
    const v = $("addinput").value.trim();
    if (v && !custom.includes(v)) { custom.push(v); store.set("swiss27-custom", custom); drawPack(); }
    $("addinput").value = "";
  });
  let resetArmed = null;
  $("reset").addEventListener("click", () => {
    if (!resetArmed) {
      $("reset").textContent = "確定全部取消？再按一次";
      resetArmed = setTimeout(() => { resetArmed = null; $("reset").textContent = "全部取消打勾"; }, 4000);
      return;
    }
    clearTimeout(resetArmed); resetArmed = null;
    const old = checked;
    checked = new Set(); store.set("swiss27-pack", []);
    $("reset").textContent = "全部取消打勾";
    drawPack();
    window.TOAST?.("已全部取消打勾", 5000, { t: "復原", fn: () => { checked = old; store.set("swiss27-pack", [...checked]); drawPack(); } });
  });
  drawPack();

  // ---------- 天氣預報（Claude 上網查，結果存在這支手機） ----------
  const WXKEY = "swiss27-wx";
  const wxSaved = (() => { try { return JSON.parse(localStorage.getItem(WXKEY)) || {}; } catch { return {}; } })();
  const drawWx = date => {
    const r = wxSaved[date]; if (!r) return;
    const links = (Array.isArray(r.src) ? r.src : []).filter(s => /^https:\/\//.test(s?.url || "")).slice(0, 3);
    setWx(date, `<div class="fc">預報：${esc(r.fc)}</div>
      ${r.note ? `<div class="wxnote">${esc(r.note)}</div>` : ""}
      <div class="wxmeta">Claude 查詢於 ${esc(r.at)}${links.length ? "・來源：" + links.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || "網頁")}</a>`).join("、") : ""}</div>`);
  };
  T.days.forEach(d => drawWx(d.date));

  // 在一般瀏覽器（例如 Netlify 上）：直接用 Open-Meteo 抓即時預報
  const IN_CLAUDE = !!window.claude?.use;
  const WMO = c => c === 0 ? "晴" : c === 1 ? "大致晴朗" : c === 2 ? "晴時多雲" : c === 3 ? "陰" : c <= 48 ? "有霧" : c <= 57 ? "毛毛雨" : c <= 67 ? "下雨" : c <= 77 ? "下雪" : c <= 82 ? "陣雨" : c <= 86 ? "陣雪" : "雷雨";
  // 每小時更新一次：首頁的天氣一覽換成預報，今天顯示現在氣溫
  const WICON = c => c <= 1 ? "☀️" : c === 2 ? "⛅" : c === 3 ? "☁️" : c <= 48 ? "🌫️" : c <= 67 || (c >= 80 && c <= 82) ? "🌧️" : c <= 86 ? "🌨️" : "⛈️";
  if (!IN_CLAUDE) {
    const ds = T.days.filter(d => d.wx.lat);
    let wxAt = 0;
    const loadWx = () => {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${ds.map(d => d.wx.lat).join(",")}&longitude=${ds.map(d => d.wx.lon).join(",")}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=Europe%2FZurich&forecast_days=16`;
      fetch(url).then(r => r.json()).then(res => {
        const list = Array.isArray(res) ? res : [res];
        if (!list[0]?.daily) return;
        wxAt = Date.now();
        const n = new Date();
        const at = `${n.getMonth() + 1}/${n.getDate()} ${String(n.getHours()).padStart(2, "0")}:${String(n.getMinutes()).padStart(2, "0")}`;
        let nFc = 0;
        ds.forEach((d, i) => {
          const r = list[i], dl = r?.daily;
          if (!dl) return;
          const k = dl.time.indexOf(d.date);
          const isToday = d.date === swissNow().key && r.current;
          {
            if (k < 0) setWx(d.date, `<div class="wxmeta">出發前 16 天內，這裡會自動顯示當天的天氣預報。</div>`);
            else {
              const rain = dl.precipitation_probability_max?.[k];
              if ($("sw-" + d.date)) $("sw-" + d.date).textContent = `${WICON(dl.weather_code[k])} ${Math.round(dl.temperature_2m_min[k])}～${Math.round(dl.temperature_2m_max[k])}°C`;
              setWx(d.date, `${isToday ? `<div class="fc now">現在 ${WICON(r.current.weather_code)} ${Math.round(r.current.temperature_2m)}°C・${WMO(r.current.weather_code)}（體感 ${Math.round(r.current.apparent_temperature)}°C）</div>` : ""}
                <div class="fc">預報：${WMO(dl.weather_code[k])} ${Math.round(dl.temperature_2m_min[k])}～${Math.round(dl.temperature_2m_max[k])}°C${rain != null ? `・降雨／雪機率 ${rain}%` : ""}</div>
                <div class="wxmeta">Open-Meteo 即時預報・每小時更新・${at}</div>`);
            }
          }
          // 首頁那一列
          const row = document.querySelector(`#homebody .wxrow[data-jump="${d.date}"]`);
          if (row && k >= 0) {
            nFc++;
            const lo = Math.round(dl.temperature_2m_min[k]), hi = Math.round(dl.temperature_2m_max[k]);
            const bar = row.querySelector(".r i");
            bar.style.left = `${Math.max(0, pct(lo))}%`; bar.style.width = `${Math.max(2, Math.min(100, pct(hi)) - Math.max(0, pct(lo)))}%`;
            row.querySelector(".v").textContent = `${lo}～${hi}°`;
            row.querySelector(".p").textContent = `${WICON(dl.weather_code[k])} ${clean(d.wx.place)}`;
            row.classList.add("fc");
          }
          if (isToday && $("wxnow")) {
            const rain = k >= 0 ? dl.precipitation_probability_max?.[k] : null;
            $("wxnow").innerHTML = `<div class="wxnowbox"><div class="big">${WICON(r.current.weather_code)} ${Math.round(r.current.temperature_2m)}°C</div>
              <div><b>現在 ${esc(clean(d.wx.place))}</b><small>${WMO(r.current.weather_code)}・體感 ${Math.round(r.current.apparent_temperature)}°C・風 ${Math.round(r.current.wind_speed_10m)} km/h</small>
              ${k >= 0 ? `<small>今天 ${Math.round(dl.temperature_2m_min[k])}～${Math.round(dl.temperature_2m_max[k])}°C${rain != null ? `・降雨／雪機率 ${rain}%` : ""}</small>` : ""}</div></div>`;
          }
        });
        if (nFc) {
          $("wxh").textContent = "天氣一覽";
          $("wxsrc").hidden = false;
          $("wxsrc").textContent = `有圖示的日子是 Open-Meteo 即時預報（每小時自動更新，${at}），其他日子還是二月平均氣溫。`;
        }
      }).catch(() => {});
    };
    loadWx();
    setInterval(() => { if (document.visibilityState === "visible") loadWx(); }, 3600e3);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - wxAt > 3600e3) loadWx(); });
    addEventListener("online", () => { if (Date.now() - wxAt > 600e3) loadWx(); });
  }

  const sampleP = IN_CLAUDE ? window.claude.use("sample").catch(() => null) : Promise.resolve(null);
  sampleP.then(async s => {
    const lim = s ? await s.limits?.().catch(() => null) : null;
    if (!lim?.webSearch) return;
    wxAsk = true; document.querySelectorAll(".wxbtn").forEach(b => { b.hidden = false; });
  });
  $("daylist").addEventListener("click", e => {
    const lb = e.target.closest(".livebtn");
    if (lb && !lb.disabled) liveRun(lb.dataset.live, lb);
  });
  $("daylist").addEventListener("click", async e => {
    const b = e.target.closest(".wxbtn");
    if (!b || b.disabled) return;
    const day = T.days.find(d => d.date === b.dataset.wx);
    const s = await sampleP;
    if (!s || !day) return;
    b.disabled = true;
    b.textContent = "查詢中…";
    try {
      const r = await s.json(
        `查詢瑞士 ${day.wx.q} 在 ${day.date} 的天氣預報。` +
        `如果這天還超出預報範圍，就說明還太早，並改給目前最新的天氣預報（註明是哪一天）。\n` +
        `只回傳 JSON：{"fc":"一句繁體中文：日期、天氣、最低～最高溫，例如：2/9 晴時多雲 -12～-5°C","note":"給旅客的一句繁體中文提醒（下雪、強風、纜車可能停駛等），沒有就空字串","src":[{"title":"來源網站名稱","url":"https://..."}]}`,
        { webSearch: true });
      const n = new Date();
      wxSaved[day.date] = { fc: String(r?.fc ?? ""), note: String(r?.note ?? ""), src: r?.src, at: `${n.getMonth() + 1}/${n.getDate()} ${String(n.getHours()).padStart(2, "0")}:${String(n.getMinutes()).padStart(2, "0")}` };
      try { localStorage.setItem(WXKEY, JSON.stringify(wxSaved)); } catch {}
      drawWx(day.date);
      b.textContent = "再查一次";
    } catch (err) {
      b.textContent = err?.code === "rate_limited" ? "查詢次數暫時用完，稍後再試" : "查不到，再試一次";
    }
    b.disabled = false;
  });

  // ---------- 相簿 ----------
  $("albumbtn").href = T.album;

  // ---------- 字體放大（存在這支手機） ----------
  const setBig = on => {
    document.documentElement.classList.toggle("big", on);
    $("bigsw")?.setAttribute("aria-checked", String(on));
    window.dispatchEvent(new Event("resize")); // 地圖等用 canvas 的畫面重算大小
  };
  setBig(!!store.get("swiss27-big", false));
  $("bigsw")?.addEventListener("click", () => { const on = !store.get("swiss27-big", false); store.set("swiss27-big", on); setBig(on); });

  // ---------- 首頁最上面的提示（用瑞士時間判斷）：退房日、週日前一天傍晚 ----------
  const OUT = [["charger", "充電器和轉接頭"], ["fridge", "冰箱裡的食物"], ["bath", "浴室用品"], ["closet", "衣櫃和抽屜"], ["docs", "護照和票券"], ["key", "鑰匙怎麼還"]];
  // 查證過、週日也開的超市（日期＝週六，提醒隔天週日）
  const SUNDAY_SHOP = { "2027-02-13": "蘇黎世機場 Airport Shopping 的 Migros 和 Coop 週日也開，每天 6:15–23:00" };
  const stayName = s => s.name ? esc(s.name) : `${esc(s.city)}住宿（名稱${todo}）`;
  const drawAlerts = () => {
    const box = $("alerts"); if (!box) return;
    const z = swissNow(), out = [];
    const st = T.stays.find(s => s.to === z.key);
    if (st) {
      const nx = T.stays.find(s => s.from === z.key), done = new Set(store.get("swiss27-out-" + z.key, []));
      const back = T.flights?.find(f => /回程/.test(f.label));
      out.push(`<div class="box outcard" data-outday="${z.key}">
        <div class="k">🧳 今天要退房</div>
        <h3>${esc(st.city)}・${stayName(st)}</h3>
        <p class="outprog">${done.size >= OUT.length ? "都檢查好了 ✓" : `退房前檢查：已完成 ${done.size}/${OUT.length}`}</p>
        <div class="outlist">${OUT.map(([id, t]) => `<label class="outit"><input type="checkbox" data-out="${id}"${done.has(id) ? " checked" : ""}><span>${esc(t)}</span></label>`).join("")}</div>
        ${nx ? `<dl class="outnext">
          <dt>下一間</dt><dd>${esc(nx.city)}・${nx.name ? esc(nx.name) : todo}</dd>
          <dt>地址</dt><dd>${nx.address ? `<a href="${mapQ(nx.map || nx.address)}" data-nav="${esc(nx.map || nx.address)}" target="_blank" rel="noopener">${esc(nx.address)}</a>` : todo}</dd>
          <dt>入住</dt><dd>${md(nx.from)}（${wd(nx.from)}）・${nx.checkin ? esc(nx.checkin) : `時間${todo}`}</dd>
        </dl>` : `<p class="outhome">✈️ 今天搭飛機回台灣${back ? `<small>${esc(back.text.split("\n")[0])}</small>` : ""}</p>`}
      </div>`);
    }
    const tm = addDay(z.key, 1);
    if (z.dow === 6 && z.min >= 17 * 60 && tm >= T.start && tm <= T.end) {
      out.push(`<div class="box suncard"><div class="k">🛒 明天是週日</div>
        <p>明天是週日，瑞士大部分超市和商店不開，今天先買好明天的早餐和零食</p>
        ${SUNDAY_SHOP[z.key] ? `<p class="sunshop">${esc(SUNDAY_SHOP[z.key])}</p>` : ""}</div>`);
    }
    const html = out.join("");
    if (box.dataset.h !== html) { box.innerHTML = html; box.dataset.h = html; }
  };
  $("alerts")?.addEventListener("change", e => {
    const c = e.target.closest("[data-out]"), card = e.target.closest("[data-outday]"); if (!c || !card) return;
    const k = "swiss27-out-" + card.dataset.outday, done = new Set(store.get(k, []));
    c.checked ? done.add(c.dataset.out) : done.delete(c.dataset.out);
    store.set(k, [...done]); drawAlerts();
  });
  drawAlerts();
  setInterval(drawAlerts, 60000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") drawAlerts(); });

  // ---------- 快速換算台幣（匯率和記帳頁同一份） ----------
  let convCur = store.get("swiss27-conv", "CHF") === "EUR" ? "EUR" : "CHF";
  const drawConv = () => {
    if (!$("convout")) return;
    const r = store.get("swiss27-rate", { TWD: 38, EUR: 1.07, at: "" });
    const per = convCur === "EUR" ? r.TWD / r.EUR : r.TWD;
    const v = parseAmt($("convamt").value);
    $("convcur").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.cc === convCur));
    $("convout").innerHTML = v > 0 ? `${esc(convCur === "EUR" ? "€" : "CHF ")}${esc(v.toLocaleString("en-US", { maximumFractionDigits: 2 }))} <em>≈</em> <b>NT$ ${Math.round(v * per).toLocaleString("en-US")}</b>` : `<span class="convph">輸入金額，馬上換成台幣</span>`;
    $("convrate").textContent = `1 ${convCur === "EUR" ? "歐元" : "CHF"} ≈ ${per.toFixed(2)} 台幣・${r.at ? `匯率日期 ${r.at}` : "約略值，有網路時會自動更新"}`;
  };
  $("convamt")?.addEventListener("input", drawConv);
  $("convcur")?.addEventListener("click", e => { const b = e.target.closest("[data-cc]"); if (!b) return; convCur = b.dataset.cc; store.set("swiss27-conv", convCur); drawConv(); });
  window.addEventListener("swiss27-rate", drawConv);
  drawConv();

  // ---------- 彈出來的視窗：和手機 App 一樣，返回鍵、Esc 是關掉視窗，不是離開這一頁 ----------
  //  每個視窗登記一次：on() 回答現在有沒有開著、close() 怎麼關。元素用 hidden 屬性開關的，開關時會自動發現；
  //  不是用 hidden 開關的（例如地圖全螢幕），開關之後自己呼叫 SW.overlay.sync()。sticky：換頁也不關（使用教學）。
  //  有視窗開著時，瀏覽紀錄多放一格 { ov: 1 }：按返回只會退掉這一格。
  const overlay = (() => {
    const all = [], open = []; // open：現在開著的，最後打開的在最後面
    let backing = false, bt = 0, moving = false;
    const extra = () => !!history.state?.ov;
    const push = () => { try { history.pushState({ ...(history.state || {}), ov: 1 }, ""); } catch {} };
    const pop = () => {
      backing = true; clearTimeout(bt);
      bt = setTimeout(() => { if (backing) { backing = false; sync(); } }, 800); // 沒等到退回（例如同時換頁了）
      history.back();
    };
    const scan = () => {
      for (const o of all) {
        let on = false; try { on = !!o.on(); } catch {}
        const i = open.indexOf(o);
        if (on && i < 0) {
          o.hash = location.hash; o.last = document.activeElement; open.push(o);
          if (o.el && !o.el.contains(o.last)) o.el.querySelector(".x, [data-npback]")?.focus({ preventScroll: true });
        } else if (!on && i >= 0) {
          open.splice(i, 1);
          const f = document.activeElement;
          if (o.el && (!f || f === document.body || o.el.contains(f)) && o.last?.isConnected) o.last.focus({ preventScroll: true });
        }
      }
      document.documentElement.classList.toggle("ovon", open.some(o => o.el));
    };
    const sync = () => {
      scan();
      if (backing || moving) return;
      if (open.length && !extra()) push();
      else if (!open.length && extra()) pop();
    };
    const top = () => { scan(); return open[open.length - 1]; };
    addEventListener("popstate", () => {
      if (history.state?.k == null) return; // 換到新的一頁，不是按返回：交給下面的 hashchange
      const mine = backing; backing = false; clearTimeout(bt);
      if (!mine && !extra()) { const o = top(); if (o && (o.sticky || o.hash === location.hash)) o.close(); }
      sync();
    });
    addEventListener("keydown", e => { if (e.key === "Escape") { const o = top(); if (o) { e.preventDefault(); o.close(); sync(); } } });
    // 視窗裡面的換頁連結：用新的那一頁取代多放的那一格，按返回才會直接回到原本的頁面
    addEventListener("click", e => {
      const a = e.target.closest?.('a[href^="#"]');
      if (!a || moving || !extra() || !open.some(o => o.el?.contains(a))) return;
      e.preventDefault(); moving = true;
      setTimeout(() => { // 等其他的按鈕處理完（例如記住要跳到哪一天）
        moving = false;
        if (a.hash !== location.hash) location.replace(a.hash); // 接著 hashchange 會關掉視窗
        else { for (const o of open.slice()) if (o.el) o.close(); sync(); }
      });
    }, true);
    return {
      add(o) {
        all.push(o);
        if (o.el) { o.on ||= () => o.el.isConnected && !o.el.hidden; new MutationObserver(sync).observe(o.el, { attributes: true, attributeFilter: ["hidden"] }); }
      },
      sync,
      // 換頁了：關掉在上一頁打開的視窗（這一頁剛打開的留著）
      left() { scan(); for (const o of open.slice()) if (!o.sticky && o.hash !== location.hash) o.close(); sync(); }
    };
  })();
  for (const id of ["show", "tview", "a2hs"]) overlay.add({ el: $(id), close: () => { $(id).hidden = true; } });

  // 給其他檔案共用
  window.SW = { esc, legList, dur, IN_CLAUDE, sampleP, store, parseAmt, costTag, costCls, swissNow, bestOf, overlay };

  // ---------- 分頁切換 ----------
  const PAGES = ["home", "days", "food", "money", "game", "stay", "pack", "photos", "translate", "todo", "tickets", "sos", "live", "recap", "cal", "dine", "spots", "nav"];
  // 「更多」裡的頁面：在這幾頁時，底部的「更多」亮起來
  const MORE = ["food", "stay", "pack", "photos", "translate", "sos", "tickets"];
  // 從首頁「旅行工具」點進去的頁面：底部的「首頁」亮起來，才知道自己在哪裡
  const FROM_HOME = ["game", "todo", "live", "recap", "cal", "dine", "spots"];
  let jumpTo = null, curPage = null, curK = null, seq = Date.now();
  const pageY = {}; // 每一頁離開時捲到哪裡：從地圖回到行程時捲回原本那天
  const keyY = new Map(); // 瀏覽紀錄的每一格捲到哪裡：按返回時回到原本的位置
  try { history.scrollRestoration = "manual"; } catch {}
  //  （換頁的瞬間瀏覽器可能先自己跳到頁首：網址已經換了就不要記，不然會把上一頁的位置蓋掉）
  addEventListener("scroll", () => { if (curPage && (location.hash.slice(1) || "home") === curPage) { pageY[curPage] = window.scrollY; keyY.set(curK, window.scrollY); } }, { passive: true });
  const goDay = (date, smooth) => {
    setDay(date, true);
    const bar = $("datebar"), b = bar.querySelector(`[data-jump="${date}"]`); // 上方的日期按鈕也捲到看得見
    if (b) bar.scrollTo({ left: b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2, behavior: smooth ? "smooth" : "auto" });
    $("d-" + date)?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
  };
  const show = () => {
    const p = PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "home";
    const prev = curPage; curPage = p;
    // 這一格有編號：是按返回（或前進）回來的；沒有：新打開的，編一個號，順便記住從哪一頁來
    let backY = null;
    if (history.state?.k != null) { curK = history.state.k; backY = keyY.get(curK) ?? null; }
    else { curK = ++seq; try { history.replaceState({ ...(history.state || {}), k: curK, from: prev }, ""); } catch {} }
    document.querySelectorAll("section.page").forEach(s => s.classList.toggle("on", s.id === p));
    document.querySelectorAll("nav.tabs [data-p], #more [data-p]").forEach(a => {
      const same = a.dataset.p === p, on = same || (a.dataset.p === "more" && MORE.includes(p)) || (a.dataset.p === "home" && FROM_HOME.includes(p));
      a.classList.toggle("on", on); same ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
    });
    const zk = swissNow().key;
    if (p === "days") openAuto();
    const jumped = !!jumpTo, target = p === "days" ? (jumpTo || (zk >= T.start && zk <= T.end ? zk : null)) : null;
    jumpTo = null;
    if (p === "food") window.dispatchEvent(new Event("foodopen"));
    window.dispatchEvent(new CustomEvent("pageopen", { detail: p }));
    const back = jumped ? null : backY ?? (p === "days" && prev === "nav" && pageY.days != null ? pageY.days : null);
    if (back != null) requestAnimationFrame(() => window.scrollTo(0, back));
    else if (target && $("d-" + target)) requestAnimationFrame(() => goDay(target));
    else window.scrollTo(0, 0);
  };
  document.addEventListener("click", e => {
    const j = e.target.closest("[data-jump]");
    if (!j) return;
    if (location.hash === "#days") { e.preventDefault(); goDay(j.dataset.jump, true); }
    else jumpTo = j.dataset.jump;
  });
  window.addEventListener("hashchange", () => { show(); overlay.left(); });
  document.addEventListener("click", e => {
    // 「‹ 回首頁」：本來就是從首頁點進來的，就退回去（回到首頁原本捲到的地方），不要再多開一頁首頁
    const b = e.target.closest("a.back");
    if (b && b.hash === "#" + (history.state?.from || "")) { e.preventDefault(); history.back(); return; }
    // 再點一次正在看的那一頁：捲回最上面；「行程」捲到今天
    const t = e.target.closest("nav.tabs a[data-p]");
    if (t && t.dataset.p === curPage) {
      e.preventDefault(); if (curPage === "nav") return;
      const z = swissNow().key;
      if (curPage === "days" && z >= T.start && z <= T.end) goDay(z, true); else window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  // ---------- 底部的「更多」 ----------
  {
    const box = $("more"), btn = $("morebtn");
    const hide = () => { box.hidden = true; };
    new MutationObserver(() => btn.setAttribute("aria-expanded", String(!box.hidden))).observe(box, { attributes: true, attributeFilter: ["hidden"] });
    overlay.add({ el: box, close: hide });
    btn.addEventListener("click", () => { box.hidden = !box.hidden; if (!box.hidden) box.querySelector(".sbox").scrollTop = 0; });
    $("morex").addEventListener("click", hide);
    box.addEventListener("click", e => {
      if (e.target === box) return hide();
      if (e.target.closest("a")?.target === "_blank") hide(); // 換頁的連結由 overlay 處理
    });
  }
  show();
}
