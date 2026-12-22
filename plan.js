// ============================================================
//  行程助手
//   ・首頁：天氣變差提醒、早安／行程前 30 分鐘「照計畫走嗎？」、下一段交通（即時）、你在這裡（吃玩買）
//   ・有狀況要改行程：延後、跳過、天氣備案、不舒服回住宿、請 Claude 重排 → 重查交通
//   ・行事曆總覽＋加到手機行事曆（含提醒）
//   ・餐廳預約：推薦餐廳、訂位信（德／法／英）、電話念稿、我的訂位
//   ・吃喝玩買指南
// ============================================================
{
  const T = TRIP, S = window.SW || {};
  const $ = id => document.getElementById(id);
  const esc = S.esc || (s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const enc = encodeURIComponent;
  const IN_CLAUDE = !!window.claude?.use;
  const store = S.store || { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const WEEK = "日一二三四五六";
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const md = s => { const d = parse(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const wd = s => WEEK[parse(s).getDay()];
  const keyOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return keyOf(d); };
  // 今天、現在幾點：一律用瑞士時間（手機還停在台灣時間時，倒數和「下一班車」才不會差 7 小時）
  const tKey = () => S.swissNow ? S.swissNow().key : keyOf(new Date());
  const nowMin = () => { if (S.swissNow) return S.swissNow().min; const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  const hm = m => { m = Math.round(m); return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(((m % 60) + 60) % 60).padStart(2, "0")}`; };
  const toMin = t => { const x = /^(\d{1,2})[:：](\d{2})$/.exec(String(t ?? "").trim()); return x ? +x[1] * 60 + +x[2] : null; };
  const clean = s => String(s || "").replace(/（.*?）/g, "").trim();
  const mapQ = q => `https://www.google.com/maps/search/?api=1&query=${enc(q)}`;
  const dirTo = (q, mode = "transit", from) => `https://www.google.com/maps/dir/?api=1${from ? `&origin=${enc(from)}` : ""}&destination=${enc(q)}&travelmode=${mode}`;
  const TR = typeof TRANSIT !== "undefined" ? TRANSIT : {};
  const dayOf = d => T.days.find(x => x.date === d);
  const dayNo = d => T.days.findIndex(x => x.date === d) + 1;
  const stayOf = d => T.stays.find(s => d >= s.from && d < s.to) || T.stays[T.stays.length - 1];
  const SPOTS = T.spots || [], DINE = T.dine || [];
  const spotById = id => SPOTS.find(s => s.id === id);
  const spotOf = it => it && SPOTS.find(s => s.keys.some(k => `${it.what} ${it.map || ""}`.includes(k)));
  const EMO = { "2027-02-01": "✈️", "2027-02-02": "🌉", "2027-02-03": "🛷", "2027-02-04": "🎭", "2027-02-05": "🪂", "2027-02-06": "🚡", "2027-02-07": "💧", "2027-02-08": "❄️", "2027-02-09": "🗻", "2027-02-10": "🧊", "2027-02-11": "🐻", "2027-02-12": "🧀", "2027-02-13": "🏙️", "2027-02-14": "🌊", "2027-02-15": "🏠", "2027-02-16": "🏡" };
  window.DAYEMO = EMO;
  const passBadge = p => {
    if (!p || /來回票/.test(p)) return "";
    if (/開始用/.test(p)) return `<span class="pass ok">Pass 免費</span>`;
    const [c, t] = /半價/.test(p) ? ["half", "Pass 半價"] : /折扣/.test(p) ? ["half", "Pass 可能有折扣"] : /另外買票|另購|沒有折扣/.test(p) ? ["pay", "要另外買票"] : /訂位|訂座/.test(p) ? ["res", "Pass 可搭・要另付訂位費"] : /可搭|已包含|含/.test(p) ? ["ok", "Pass 免費"] : ["", ""];
    return t ? `<span class="pass ${c}">${t}</span>` : "";
  };

  // ---------- 小提示（act：{ t 按鈕文字, fn 按了做什麼 }，例如「復原」） ----------
  const toast = (msg, ms = 2800, act) => {
    let el = $("pltoast");
    if (!el) { el = document.createElement("div"); el.id = "pltoast"; el.className = "pltoast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.textContent = msg; el.classList.toggle("act", !!act); el.classList.add("on");
    if (act) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = act.t;
      b.addEventListener("click", () => { clearTimeout(el._t); el.classList.remove("on", "act"); act.fn(); });
      el.append(b);
    }
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("on", "act"), ms);
  };
  window.TOAST = toast;

  // ---------- 通知（網頁開著時；iPhone 要從桌面「瑞士」打開才能用） ----------
  const canNotify = () => !IN_CLAUDE && "Notification" in window;
  const notify = (title, body) => {
    if (!canNotify() || Notification.permission !== "granted") return;
    const opt = { body, icon: "icon-192.png", badge: "icon-192.png", tag: title };
    (navigator.serviceWorker?.getRegistration?.() || Promise.resolve(null))
      .then(r => r ? r.showNotification(title, opt) : new Notification(title, opt))
      .catch(() => { try { new Notification(title, opt); } catch {} });
  };

  // ---------- 共用的下方視窗 ----------
  const sheet = document.createElement("div");
  sheet.className = "sheet plsheet"; sheet.hidden = true;
  sheet.innerHTML = `<div class="sbox" role="dialog" aria-modal="true"><button type="button" class="x" aria-label="關閉">✕</button><div class="plsb"></div></div>`;
  document.body.appendChild(sheet);
  const sb = sheet.querySelector(".plsb");
  const openSheet = html => { sb.innerHTML = html; sheet.hidden = false; sheet.querySelector(".sbox").scrollTop = 0; };
  const closeSheet = () => { sheet.hidden = true; };
  sheet.querySelector(".x").addEventListener("click", closeSheet);
  sheet.addEventListener("click", e => { if (e.target === sheet) closeSheet(); });
  S.overlay?.add({ el: sheet, close: closeSheet });

  // ---------- 存在這支手機的資料 ----------
  const PKEY = "swiss27-plan", DKEY = "swiss27-dine";
  const P = Object.assign({ mods: {}, ans: {}, here: {}, geo: false }, store.get(PKEY, {}));
  const D = Object.assign({ res: [], me: { name: "", contact: "" } }, store.get(DKEY, {}));
  const save = () => store.set(PKEY, P);
  const saveD = () => store.set(DKEY, D);
  const changed = d => { const m = P.mods[d]; return !!m && !!(m.skip?.length || m.delay?.length || m.repl); }; // 這天真的改過行程（只有空的紀錄不算）
  const EMPTY = { skip: [], delay: [], log: [] };
  const modOf = d => P.mods[d] || EMPTY;
  const modW = d => (P.mods[d] ||= { skip: [], delay: [], log: [] });
  const log = (d, txt) => modW(d).log.push({ at: hm(nowMin()), txt });
  const STATUS = { want: "想訂", sent: "已寄信，等回覆", ok: "已訂好" };

  // ============================================================
  //  每個行程的時間：有寫時間的照時間，「上午、下午」用估計的
  // ============================================================
  const SLOT = { "清晨": 360, "早上": 480, "上午": 600, "中午": 720, "午後": 790, "下午": 870, "傍晚": 1020, "晚上": 1140 };
  const estCache = new Map();
  const estOf = day => {
    if (estCache.has(day)) return estCache.get(day);
    const raw = [];
    day.items.forEach((it, i) => { const v = toMin(it.t) ?? SLOT[it.t]; raw.push(v ?? (i ? raw[i - 1] + 30 : 540)); });
    const est = raw.slice();
    for (let i = 0; i < raw.length;) {
      let j = i;
      while (j + 1 < raw.length && raw[j + 1] === raw[i] && toMin(day.items[j + 1].t) == null) j++;
      if (j > i) {
        const nx = raw.slice(j + 1).find(v => v > raw[i]) ?? raw[i] + (j - i + 1) * 45;
        const step = Math.min(60, (nx - raw[i]) / (j - i + 1));
        for (let k = i; k <= j; k++) est[k] = Math.round(raw[i] + (k - i) * step);
      }
      i = j + 1;
    }
    for (let i = 1; i < est.length; i++) if (toMin(day.items[i].t) == null && est[i] < est[i - 1] + 10) est[i] = est[i - 1] + 15;
    estCache.set(day, est);
    return est;
  };
  const delayAt = (m, i) => m.delay.filter(x => x.from <= i).reduce((a, x) => a + x.min, 0);
  // 這一天實際的行程（含延後、跳過、換掉的）
  const planOf = date => {
    const day = dayOf(date); if (!day) return [];
    const m = modOf(date), est = estOf(day);
    let list = day.items.map((it, i) => { const dl = delayAt(m, i); return { k: "i" + i, i, it, exact: toMin(it.t) != null, dl, min: est[i] + dl, skip: m.skip.includes(i) }; });
    if (m.repl) {
      const f = m.repl.from, prev = list[f - 1]?.min ?? 540;
      list = list.slice(0, f).concat(m.repl.items.map((it, k) => { const v = toMin(it.t); return { k: "r" + k, r: k, it, exact: v != null, dl: 0, min: v ?? prev + 30 * (k + 1), skip: false, repl: true }; }));
    }
    return list;
  };
  const showT = x => x.exact ? hm(x.min) : (x.it.t || "");
  const timeHTML = x => x.exact ? `${hm(x.min)}${x.dl ? `<s>${esc(x.it.t)}</s>` : ""}` : `${esc(x.it.t || "")}${x.dl ? `<em class="lt">晚 ${x.dl} 分</em>` : ""}`;
  const remain = d => { const nm = d === tKey() ? nowMin() : 0; return planOf(d).filter(x => !x.skip && x.min >= nm - 10); };
  const curEntry = d => { const nm = nowMin(), list = planOf(d).filter(x => !x.skip); let c = null; for (const x of list) if (x.min <= nm + 5) c = x; return c || list[0]; };
  const rideFT = it => {
    const r = it.ride;
    // from／to 給人看的站名；qf／qt 查班次用（時刻表裡有的是車站代號）
    if (r) { const r0 = r.id && TR[r.id]?.routes?.[0]; return { from: clean(r.from), to: clean(r.to), qf: r0?.from || clean(r.from), qt: r0?.to || clean(r.to) }; }
    if (it.from && it.to) return { from: it.from, to: it.to, qf: it.from, qt: it.to };
    return null;
  };
  // 建議搭的班次（延後了就往後找）
  const planDep = x => {
    const tr = x.it.ride?.id && TR[x.it.ride.id], os = tr?.routes?.[0]?.opts || [];
    if (!os.length) return null;
    const b = window.SW?.bestOf ? SW.bestOf(tr, tr.routes[0]) : os[0]; // 帶著行李：不用轉車的那班
    if (!x.dl) return b;
    return os.find(o => toMin(o.dep) >= toMin(b.dep) + x.dl && (!tr.bags || !o.chg)) || os.find(o => toMin(o.dep) >= toMin(b.dep) + x.dl) || os[os.length - 1];
  };

  // ============================================================
  //  查班次（transport.opendata.ch）
  // ============================================================
  const fetchConns = async (from, to, date, time, limit = 4) => {
    const u = new URL("https://transport.opendata.ch/v1/connections");
    u.searchParams.set("from", from); u.searchParams.set("to", to);
    u.searchParams.set("date", date); u.searchParams.set("time", time); u.searchParams.set("limit", String(limit));
    const d = await (await fetch(u)).json();
    return d.connections || [];
  };
  const cDep = c => (c.from?.departure || "").slice(11, 16);
  const cArr = c => (c.to?.arrival || "").slice(11, 16);
  const cLegs = c => (c.sections || []).filter(s => s.journey).map(s => `${s.journey.category} ${s.journey.number}`).join(" → ");
  const connRows = cs => `<ul class="liverows">${cs.map(c => {
    const f = c.from, delay = f.delay || 0, pp = f.prognosis?.platform;
    return `<li><b>${esc(cDep(c))} → ${esc(cArr(c))}</b>${delay ? `<span class="late">誤點 ${esc(delay)} 分</span>` : ""}${pp && pp !== f.platform ? `<span class="late">改到 ${esc(pp)} 月台</span>` : f.platform ? `<span class="plx">第 ${esc(f.platform)} 月台</span>` : ""}<small>${esc(cLegs(c))}・${c.transfers ? `轉 ${esc(c.transfers)} 次` : "直達"}</small></li>`;
  }).join("")}</ul>`;
  const conn = async (ft, date, t0, box) => {
    if (!box) return;
    const gm = `<a class="btn ghost" href="${dirTo(ft.to + " Switzerland", "transit", ft.from + " Switzerland")}" data-nav="${esc(ft.to)}" data-nav-from="${esc(ft.from)}" data-nav-date="${esc(date)}" data-nav-time="${esc(t0)}" target="_blank" rel="noopener">Google 地圖路線 ↗</a>`;
    if (IN_CLAUDE || navigator.onLine === false) {
      box.innerHTML = `<p class="note">${IN_CLAUDE ? "Claude 裡的網頁不能查即時班次，請按下面的按鈕，或用家人版網址。" : "現在沒有網路，連上網路再查。"}</p><div class="glinks">${gm}</div>`;
      return;
    }
    box.innerHTML = `<p class="note">正在查 ${esc(ft.from)} → ${esc(ft.to)} ${esc(t0)} 之後的班次…</p>`;
    try {
      const cs = await fetchConns(ft.qf || ft.from, ft.qt || ft.to, date, t0);
      if (!cs.length) throw 0;
      box.innerHTML = `<div class="tph">${esc(ft.from)} → ${esc(ft.to)}・重新查到的班次</div>${connRows(cs)}<div class="glinks">${gm}</div>`;
    } catch { box.innerHTML = `<p class="err">查不到班次，請用 Google 地圖或 SBB App。</p><div class="glinks">${gm}</div>`; }
  };

  // ============================================================
  //  首頁的卡片
  // ============================================================
  const home = $("homebody");
  const mk = id => { const el = document.createElement("div"); el.id = id; return el; };
  const wxBox = mk("wxalert"), ckBox = mk("plancard"), nrBox = mk("nextride"), hereBox = mk("herecard");
  const todayBox = $("todaybox");
  if (todayBox) { todayBox.before(wxBox, ckBox); todayBox.after(nrBox, hereBox); }
  else home.prepend(wxBox, ckBox, nrBox, hereBox);

  // ---------- 早安／行程前 30 分鐘 ----------
  const pending = () => {
    const d = tKey(), day = dayOf(d); if (!day) return null;
    const nm = nowMin(), list = planOf(d).filter(x => !x.skip);
    if (!P.ans[d + ":m"] && nm >= 300 && nm < 660) return { kind: "m", d, day, first: list.find(x => x.min >= nm - 10) || list[0] };
    const x = list.find(e => e.min - nm <= 30 && e.min - nm >= -10 && !P.ans[d + ":" + e.k]);
    return x ? { kind: "i", d, day, x, left: Math.round(x.min - nm) } : null;
  };
  const drawCk = () => {
    const p = pending();
    if (!p) { ckBox.innerHTML = ""; return; }
    if (p.kind === "m") {
      ckBox.innerHTML = `<div class="box ck"><div class="ckh"><span class="ckemo">☀️</span><div><b>早安！今天是第 ${dayNo(p.d)} 天</b><small>${EMO[p.d] || ""} ${esc(p.day.title)}</small></div></div>
        <p>今天照計畫走嗎？${p.first ? `第一個行程是 <b>${esc(showT(p.first))} ${esc(p.first.it.what)}</b>` : ""}</p>
        ${p.day.wx?.tip ? `<p class="note">🧣 ${esc(p.day.wx.tip)}</p>` : ""}
        <div class="two"><button type="button" class="btn" data-ck="${p.d}:m">👍 照計畫出發</button><button type="button" class="btn ghost" data-chg="${p.d}">有狀況要改</button></div></div>`;
      return;
    }
    const x = p.x, ft = rideFT(x.it), o = planDep(x);
    ckBox.innerHTML = `<div class="box ck"><div class="ckh"><span class="ckemo">⏰</span><div><b>${p.left > 0 ? `再 ${p.left} 分鐘` : "現在開始"}：${esc(x.it.what)}</b><small>${esc(showT(x))}${x.exact ? "" : "（大約的時間）"}${ft ? `・${esc(ft.from)} → ${esc(ft.to)}` : ""}</small></div></div>
      ${o ? `<p>建議搭 <b>${esc(o.dep)}</b> 這班，${esc(o.arr)} 到。</p>` : ""}
      <p>一切順利嗎？</p>
      <div class="two"><button type="button" class="btn" data-ck="${p.d}:${x.k}">👍 順利，照計畫</button><button type="button" class="btn ghost" data-chg="${p.d}">有狀況要改</button></div></div>`;
  };

  // ---------- 下一段交通 ----------
  const rideEntries = d => planOf(d).filter(x => !x.skip && rideFT(x.it));
  const nextRide = () => {
    const tk = tKey(), nm = nowMin();
    for (const day of T.days) {
      if (day.date < tk) continue;
      for (const x of rideEntries(day.date)) {
        const o = planDep(x), dep = o ? toMin(o.dep) : x.min;
        if (day.date > tk || dep >= nm - 2) return { d: day.date, x, o };
      }
    }
    return null;
  };
  let nrLive = "", nrKey = "", nrAt = 0, nrPrev = "", nr10 = "";
  const drawNext = () => {
    const n = nextRide();
    if (!n) { nrBox.innerHTML = ""; return; }
    const { d, x, o } = n, ft = rideFT(x.it), tk = tKey();
    const key = `${d}:${x.k}:${o?.dep || ""}`;
    if (key !== nrKey) { nrKey = key; nrLive = ""; nrAt = 0; nrPrev = ""; }
    let when;
    if (d === tk) {
      const left = (o ? toMin(o.dep) : x.min) - nowMin();
      when = left > 60 ? `${Math.floor(left / 60)} 小時 ${left % 60} 分後出發` : left > 0 ? `再 ${left} 分鐘出發` : "就是現在";
    } else when = d === addDays(tk, 1) ? "明天" : `${md(d)}（${wd(d)}）`;
    const legs = o ? o.legs.filter(l => !l.walk) : [];
    nrBox.innerHTML = `<div class="box nextr">
      <div class="nrh"><span>🚆 下一段交通</span><em>${esc(when)}</em></div>
      <div class="nrt">${o ? `<b>${esc(o.dep)}</b><i>→</i><b>${esc(o.arr)}</b>` : `<b>${esc(showT(x))}</b>`}</div>
      <div class="nrs">${esc(ft.from)} → ${esc(ft.to)}</div>
      <div class="nrm">${o ? `${esc(legs.map(l => `${l.cat} ${l.num}`.trim()).join(" → "))}・${o.chg ? `轉 ${o.chg} 次` : "直達"}` : esc(x.it.ride?.line || x.it.how || "")}${legs[0]?.depPl ? `・<b>第 ${esc(legs[0].depPl)} 月台</b>` : ""} ${passBadge(x.it.ride?.pass)}</div>
      <div class="nrlive" aria-live="polite">${nrLive}</div>
      ${chkLine()}
      <div class="nrb"><a class="lnk" href="#days" data-jump="${d}">看完整交通 ›</a>${canNotify() && Notification.permission === "default" ? `<button type="button" class="lnk" data-notif>🔔 開啟手機通知</button>` : ""}</div>
    </div>`;
  };
  // 即時狀況：誤點、改月台、找不到這班
  const liveNext = async (force) => {
    const n = nextRide();
    if (!n || !n.o || IN_CLAUDE || navigator.onLine === false) return;
    const { d, x, o } = n, ft = rideFT(x.it), tk = tKey();
    const left = toMin(o.dep) - nowMin();
    const soon = d === tk && left <= 180;
    // 三小時內：每 5 分鐘更新；更早的：每天確認一次時刻表
    if (!soon) return;
    if (!force && Date.now() - nrAt < 4.5 * 60e3) return;
    nrAt = Date.now();
    try {
      const cs = await fetchConns(ft.qf, ft.qt, d, hm(toMin(o.dep) - 2), 4);
      const c = cs.find(c => cDep(c) === o.dep);
      const at = hm(nowMin());
      let st, bad = false;
      if (!c) {
        bad = true;
        st = `<span class="bad">❓ 查不到 ${esc(o.dep)} 這班，可能取消或改時間</span>${cs.length ? `<small>附近的班次：${cs.slice(0, 3).map(c => `${esc(cDep(c))}${c.from.platform ? `（第 ${esc(c.from.platform)} 月台）` : ""}`).join("、")}</small>` : ""}`;
      } else {
        const f = c.from, pp = f.prognosis?.platform, delay = f.delay || 0;
        const parts = [];
        if (delay) { parts.push(`<span class="bad">⚠️ 誤點 ${esc(delay)} 分</span>`); bad = true; }
        if (pp && pp !== f.platform) { parts.push(`<span class="bad">⚠️ 改到第 ${esc(pp)} 月台</span>`); bad = true; }
        if (!parts.length) parts.push(`<span class="ok">✅ 準時${f.platform ? `・第 ${esc(f.platform)} 月台` : ""}</span>`);
        st = parts.join("");
      }
      nrLive = `${st}<small>即時資料 ${at} 更新・每 5 分鐘自動更新</small>`;
      const sig = st.replace(/<[^>]+>/g, "");
      if (bad && sig !== nrPrev) notify(`🚆 ${o.dep} ${ft.from} → ${ft.to}`, sig);
      if (!bad && left <= 12 && left >= 5 && nr10 !== nrKey) { nr10 = nrKey; notify(`🚆 再 ${left} 分鐘：${o.dep} 往 ${ft.to}`, sig); }
      nrPrev = sig;
    } catch { nrLive = `<small>暫時查不到即時資料，請看車站看板或 SBB App。</small>`; }
    drawNext();
  };
  // 出發前一週、一天前：確認那天的班次還在
  const CHK = "swiss27-chk";
  const chkLine = () => {
    const c = store.get(CHK, {}), tk = tKey(), out = [];
    for (const [n, label] of [[1, "明天"], [7, "一週後"]]) {
      const d = addDays(tk, n), r = c[d];
      if (!r || r.on !== tk) continue;
      out.push(r.bad.length
        ? `<div class="nrchk bad">⚠️ ${label} ${md(d)}：${r.bad.map(b => `${esc(b.dep)} ${esc(b.what)}查不到原本這班${b.near ? `（附近：${esc(b.near)}）` : ""}`).join("；")}</div>`
        : `<div class="nrchk">📋 ${label} ${md(d)} 的 ${r.n} 段交通，時刻都沒變 ✅</div>`);
    }
    return out.join("");
  };
  const dayCheck = async () => {
    if (IN_CLAUDE || navigator.onLine === false) return;
    const c = store.get(CHK, {}), tk = tKey();
    for (const n of [1, 7]) {
      const d = addDays(tk, n);
      if (!dayOf(d) || c[d]?.on === tk) continue;
      const rows = rideEntries(d).map(x => ({ x, o: planDep(x), ft: rideFT(x.it) })).filter(r => r.o);
      const bad = [];
      let okN = 0;
      for (const r of rows) {
        try {
          const cs = await fetchConns(r.ft.qf, r.ft.qt, d, hm(toMin(r.o.dep) - 2), 3);
          if (cs.some(c => cDep(c) === r.o.dep)) okN++;
          else bad.push({ dep: r.o.dep, what: `${r.ft.from} → ${r.ft.to}`, near: cs.slice(0, 2).map(cDep).join("、") });
        } catch { return; }
      }
      c[d] = { on: tk, n: okN + bad.length, bad };
      store.set(CHK, c);
      if (bad.length) notify(`⚠️ ${md(d)} 的交通有變動`, bad.map(b => `${b.dep} ${b.what}`).join("\n"));
    }
    drawNext();
  };

  // ---------- 天氣變差提醒（一小時後） ----------
  const WMO = c => c === 0 ? "晴" : c === 1 ? "大致晴朗" : c === 2 ? "晴時多雲" : c === 3 ? "陰" : c <= 48 ? "起霧" : c <= 57 ? "毛毛雨" : c <= 67 ? "下雨" : c <= 77 ? "下雪" : c <= 82 ? "陣雨" : c <= 86 ? "陣雪" : "雷雨";
  const SEV = c => c >= 95 ? 5 : [65, 67, 75, 82, 86].includes(c) ? 4 : [63, 66, 73, 77, 81].includes(c) ? 3 : c >= 51 ? 2 : c >= 45 ? 1 : 0;
  const WXK = "swiss27-wxalert";
  let wxAt = 0;
  const wxCheck = async () => {
    const d = tKey(), day = dayOf(d);
    if (!day || IN_CLAUDE || navigator.onLine === false) { wxBox.innerHTML = ""; return; }
    if (Date.now() - wxAt < 50 * 60e3) return;
    wxAt = Date.now();
    const h = P.here[d] && spotById(P.here[d].id);
    const lat = h ? h.pts[0][0] : day.wx.lat, lon = h ? h.pts[0][1] : day.wx.lon, place = h ? h.n : clean(day.wx.place);
    try {
      const r = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=weather_code,precipitation_probability,wind_gusts_10m,temperature_2m&timezone=Europe%2FZurich&forecast_days=2`)).json();
      const H = r.hourly; if (!H) return;
      const hr = Math.floor(nowMin() / 60);
      const i = H.time.indexOf(`${d}T${String(hr).padStart(2, "0")}:00`);
      if (i < 0 || i + 1 >= H.time.length) return;
      const a = { c: H.weather_code[i], p: H.precipitation_probability?.[i] ?? 0, g: H.wind_gusts_10m?.[i] ?? 0 };
      const b = { c: H.weather_code[i + 1], p: H.precipitation_probability?.[i + 1] ?? 0, g: H.wind_gusts_10m?.[i + 1] ?? 0, t: H.temperature_2m?.[i + 1] };
      const why = [];
      if (SEV(b.c) >= 2 && SEV(b.c) > SEV(a.c)) why.push(`開始${WMO(b.c)}`);
      else if (b.p >= 70 && a.p < 50) why.push(`降雨／雪機率升到 ${b.p}%`);
      if (b.g >= 60 && a.g < 50) why.push(`陣風 ${Math.round(b.g)} km/h`);
      if (!why.length) { wxBox.innerHTML = ""; return; }
      const mtn = /山頂|\d,\d{3} m/.test(day.wx.place) || (h && ["rigi", "grindelwald", "zermatt", "bettmer", "saasfee", "wengen"].includes(h.id));
      const txt = `${place} 約 ${String((hr + 1) % 24).padStart(2, "0")}:00 起${why.join("、")}${b.t != null ? `，氣溫 ${Math.round(b.t)}°C` : ""}。`;
      const tip = mtn ? "山上的纜車和登山火車可能因強風停駛，早一點下山比較保險。" : "帶好雨具和防滑鞋，戶外行程可以改到室內。";
      wxBox.innerHTML = `<div class="box wxal"><div class="ckh"><span class="ckemo">${b.c >= 71 && b.c <= 86 && b.c !== 80 && b.c !== 81 && b.c !== 82 ? "🌨️" : b.g >= 60 ? "💨" : "🌧️"}</span><div><b>一小時後天氣會變差</b><small>${esc(txt)}</small></div></div><p>${esc(tip)}</p>
        <div class="two"><a class="btn ghost" href="#live">🏔️ 看山上即時</a><button type="button" class="btn ghost" data-chg="${d}">改行程</button></div></div>`;
      const last = store.get(WXK, 0);
      if (Date.now() - last > 3 * 3600e3) { store.set(WXK, Date.now()); notify("⚠️ 一小時後天氣會變差", txt + tip); }
    } catch {}
  };

  // ---------- 你在這裡：推薦做、吃、買 ----------
  const CAT = { do: ["🎯", "推薦做"], eat: ["🍴", "推薦吃"], buy: ["🎁", "伴手禮"] };
  let hereTab = "do";
  const spotCard = (sp, label, isHere) => {
    const tabs = Object.keys(CAT).filter(k => sp[k]?.length);
    const tab = tabs.includes(hereTab) ? hereTab : tabs[0];
    return `<div class="box here" data-sp="${sp.id}">
      <div class="hh"><span class="emo bob">${sp.emo}</span><div><small>${isHere ? `📍 你在這裡・${esc(label)}` : esc(label)}</small><b>${esc(sp.n)}</b></div>${isHere ? `<button type="button" class="lnk" data-pick>換地方</button>` : ""}</div>
      <div class="htabs" role="tablist">${tabs.map(k => `<button type="button" role="tab" aria-selected="${k === tab}" data-ht="${k}" class="${k === tab ? "on" : ""}">${CAT[k][0]} ${CAT[k][1]}<small>${sp[k].length}</small></button>`).join("")}</div>
      <div class="hlist">${(sp[tab] || []).map((e, i) => `<button type="button" class="hitem" data-hi="${sp.id}:${tab}:${i}"><span><b>${esc(e.t)}</b><small>${esc(e.d.length > 36 ? e.d.slice(0, 36) + "…" : e.d)}</small></span><i aria-hidden="true">›</i></button>`).join("")}</div>
      <p class="hhow">🚶 怎麼去：${esc(sp.how)}</p></div>`;
  };
  const drawHere = () => {
    const d = tKey();
    if (!dayOf(d)) { hereBox.innerHTML = ""; return; }
    const h = P.here[d], sp = h && spotById(h.id);
    if (sp) { hereBox.innerHTML = spotCard(sp, h.how === "gps" ? "定位確認" : "你選的", true); return; }
    const g = spotOf(curEntry(d)?.it);
    hereBox.innerHTML = `<div class="box here ask"><div class="hh"><span class="emo">${g ? g.emo : "📍"}</span><div><small>你現在在哪裡？</small><b>${g ? `應該在 ${esc(g.n)} 附近，對嗎？` : "到了景點，告訴我在哪，推薦你玩什麼、吃什麼"}</b></div></div>
      <div class="two">${g ? `<button type="button" class="btn" data-here="${g.id}">對，我在這</button>` : ""}<button type="button" class="btn ghost" data-geo>📡 用定位確認</button></div>
      <button type="button" class="lnk" data-pick>選別的地方 ›</button></div>`;
  };
  const dist = (a, b, c, d) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.sqrt(x * x + y * y) * 6371e3; };
  const geoCheck = quiet => new Promise(ok => {
    if (!navigator.geolocation) { if (!quiet) toast("這支手機不能定位"); return ok(); }
    navigator.geolocation.getCurrentPosition(p => {
      const c = p.coords; let best = null;
      for (const s of SPOTS) for (const [la, lo, r] of s.pts) { const m = dist(c.latitude, c.longitude, la, lo); if (m <= r && (!best || m < best.m)) best = { s, m }; }
      if (best) {
        P.here[tKey()] = { id: best.s.id, how: "gps", at: Date.now() }; P.geo = true; save(); drawHere();
        if (!quiet) toast(`${best.s.emo} 你在 ${best.s.n} 附近！`);
      } else if (!quiet) toast("附近沒有行程裡的景點，可以按「選別的地方」");
      ok();
    }, () => { if (!quiet) toast("拿不到位置：請允許網站使用定位"); ok(); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 120000 });
  });
  const openPick = () => openSheet(`<h3>你在哪裡？</h3><div class="picks">${SPOTS.map(s => `<button type="button" data-here="${s.id}"><span>${s.emo}</span>${esc(s.n)}</button>`).join("")}</div>`);
  const openItem = (sid, cat, i) => {
    const sp = spotById(sid), e = sp?.[cat]?.[+i]; if (!e) return;
    const q = e.where || sp.n;
    const dn = cat === "eat" && DINE.find(r => e.where && e.where.includes(r.n.split("（")[0]));
    openSheet(`<div class="hd"><span class="emo">${CAT[cat][0]}</span><div><small>${esc(sp.n)}・${CAT[cat][1]}</small><h3>${esc(e.t)}</h3></div></div>
      <p class="hdd">${esc(e.d)}</p>
      ${e.tip ? `<p class="htip">💡 ${esc(e.tip)}</p>` : ""}
      <h4>怎麼去</h4>
      <p>${e.where ? `按下面的按鈕，會從你現在的位置帶路到「${esc(e.where)}」（沒網路也能用）。` : esc(sp.how)}</p>
      ${e.where ? `<p class="note">${esc(sp.how)}</p>` : ""}
      <div class="two"><a class="btn" href="${dirTo(q, "walking")}" target="_blank" rel="noopener">🚶 走路導航</a><a class="btn ghost" href="${dirTo(q, "transit")}" target="_blank" rel="noopener">🚆 搭車導航</a></div>
      <div class="glinks"><a class="btn ghost" href="${mapQ(q)}" data-nav="${esc(q)}" target="_blank" rel="noopener">🗺️ 在地圖上看</a>${dn ? `<button type="button" class="btn ghost" data-book="${dn.id}">🍽️ 幫我訂位</button>` : ""}</div>`);
  };

  // ============================================================
  //  有狀況要改行程
  // ============================================================
  let chgDate = null;
  const sampleP = S.sampleP || (IN_CLAUDE ? window.claude.use("sample").catch(() => null) : Promise.resolve(null));
  let canAsk = false;
  sampleP.then(s => { canAsk = !!s; });
  const back = `<button type="button" class="lnk" data-chg-back>‹ 回上一步</button>`;
  const openChg = d => {
    chgDate = d; const day = dayOf(d); if (!day) return;
    const m = modOf(d), changed = m.skip.length || m.delay.length || m.repl;
    openSheet(`<div class="hd"><span class="emo">🧭</span><div><small>${md(d)}（${wd(d)}）${esc(day.title)}</small><h3>發生什麼事了？</h3></div></div>
      <div class="opts">
        <button type="button" class="opt" data-op="late"><i>⏱️</i><b>會晚一點</b><small>延後接下來的行程，重查班次</small></button>
        <button type="button" class="opt" data-op="skip"><i>⏭️</i><b>想跳過某個行程</b><small>跳過後告訴你下一站怎麼去</small></button>
        <button type="button" class="opt" data-op="wx"><i>🌧️</i><b>天氣不好</b><small>看備案和山上即時天氣</small></button>
        <button type="button" class="opt" data-op="tired"><i>🤒</i><b>有人不舒服、累了</b><small>提早回住宿、找藥局醫院</small></button>
        <button type="button" class="opt" data-op="lost"><i>🎒</i><b>東西掉了</b><small>證件、信用卡遺失怎麼辦</small></button>
        <button type="button" class="opt" data-op="other"><i>✏️</i><b>其他狀況</b><small>說說看，請 Claude 幫忙重排</small></button>
      </div>
      ${changed ? `<button type="button" class="lnk" data-reset="${d}">↩️ 恢復這天原本的行程</button>` : ""}`);
  };
  const agRow = x => `<li class="${x.skip ? "sk" : ""}"><span class="at">${timeHTML(x)}</span><span>${esc(x.it.what)}</span></li>`;
  const showTransit = (d, head) => {
    const rm = remain(d), nm = d === tKey() ? nowMin() : 0;
    const rideX = rm.find(x => rideFT(x.it));
    const nx = rm.find(x => x.it.map);
    openSheet(`<h3>${head}</h3>
      <div class="tph">接下來的安排</div>
      ${rm.length ? `<ul class="aglist">${rm.slice(0, 6).map(agRow).join("")}</ul>` : `<p class="note">今天沒有其他行程了，好好休息。</p>`}
      ${nx ? `<div class="glinks"><a class="btn ghost" href="${dirTo(nx.it.map, "transit")}" target="_blank" rel="noopener">📍 下一站「${esc(clean(nx.it.what).slice(0, 16))}」怎麼去 ↗</a></div>` : ""}
      ${rideX ? `<div class="tph" style="margin-top:14px">🚆 ${esc(rideX.it.what)}</div><div id="plconn"></div>` : ""}
      <button type="button" class="btn big" data-close>好，知道了</button>`);
    if (rideX) conn(rideFT(rideX.it), d, hm(Math.max(rideX.min, nm)), $("plconn"));
  };
  const afterChange = (d, msg) => {
    save(); decorate(); drawCk(); drawNext(); drawHere(); drawCal();
    if (msg) toast("✅ " + msg);
    liveNext(true);
  };
  const applyDelay = n => {
    const d = chgDate, rm = remain(d);
    if (!rm.length) { toast("今天的行程都結束了"); return; }
    const first = rm[0], m = modW(d);
    if (first.repl) m.repl.items.forEach((it, k) => { if (k >= first.r) { const v = toMin(it.t); if (v != null) it.t = hm(v + n); } });
    else m.delay.push({ from: first.i, min: n });
    log(d, `延後 ${n} 分鐘（從「${first.it.what}」開始）`);
    afterChange(d, `已延後 ${n} 分鐘`);
    showTransit(d, `⏱️ 接下來的行程延後 ${n} 分鐘`);
  };
  const skipKeys = (d, keys) => {
    const m = modW(d);
    const rs = keys.filter(k => k[0] === "r").map(k => +k.slice(1)).sort((a, b) => b - a);
    keys.filter(k => k[0] === "i").forEach(k => { const i = +k.slice(1); if (!m.skip.includes(i)) m.skip.push(i); });
    if (m.repl) rs.forEach(k => m.repl.items.splice(k, 1));
  };
  const replanPrompt = (d, why, paste) => {
    const st = stayOf(d), isToday = d === tKey(), rm = remain(d), cur = isToday ? curEntry(d) : null;
    return `我們一家 3 人在瑞士自助旅行，全程搭大眾運輸，有 Swiss Travel Pass。` +
      `今天是 ${d}（星期${wd(d)}）${isToday ? `，現在 ${hm(nowMin())}` : ""}。${cur ? `我們現在大概在「${cur.it.what}」附近。` : ""}今晚住 ${st.address}。\n` +
      `今天接下來原本的行程：\n${rm.map(x => `- ${showT(x)} ${x.it.what}${x.it.note ? `（${x.it.note}）` : ""}`).join("\n") || "（沒有了）"}\n` +
      `突發狀況：${why}\n` +
      `請幫我們重新安排今天接下來的行程：可以刪減、換順序或換成附近的備案（現在是 2 月冬天，注意天黑時間、纜車營運時間），每段交通寫出從哪一站搭到哪一站、大約幾點的車，最後要回到住宿。用繁體中文，長輩也看得懂。` +
      (paste ? `\n請每一段寫成一行，開頭是時間，格式「HH:MM 要做的事（交通方式、從哪一站到哪一站）」，最後一行用一句話總結怎麼改。` : "");
  };
  const modeOf = s => /火車|S-Bahn|IC |IR |列車/.test(s) ? "火車" : /巴士|公車|PostBus/.test(s) ? "巴士" : /纜車/.test(s) ? "纜車" : /船/.test(s) ? "船" : /走|步行/.test(s) ? "步行" : "";
  const parsePlan = txt => {
    const out = []; let summary = "";
    for (let line of txt.split(/\n+/)) {
      line = line.replace(/\*\*/g, "").replace(/^#+\s*/, "").trim().replace(/^[-*•]\s*/, "").replace(/^\d+[.、)]\s+/, "");
      if (!line) continue;
      const m = /^(\d{1,2})[:：](\d{2})(?:\s*[-–—~～至到]\s*\d{1,2}[:：]\d{2})?\s*[-–—、:：|]?\s*(.+)$/.exec(line);
      if (m) out.push({ t: `${m[1].padStart(2, "0")}:${m[2]}`, what: m[3].slice(0, 120), how: modeOf(m[3]), note: "" });
      else if (out.length) { if (/總結|summary|^改|^這樣/i.test(line)) summary = line; else out[out.length - 1].note = (out[out.length - 1].note + " " + line).trim().slice(0, 200); }
    }
    return { items: out.slice(0, 20), summary };
  };
  const applyRepl = (d, items, summary) => {
    const rm = remain(d), m = modW(d), first = rm[0];
    if (!first) { if (m.repl) m.repl.items.push(...items); else m.repl = { from: dayOf(d).items.length, items }; }
    else if (first.repl) m.repl.items = m.repl.items.slice(0, first.r).concat(items);
    else { m.repl = { from: first.i, items }; m.skip = m.skip.filter(i => i < first.i); m.delay = m.delay.filter(x => x.from < first.i); }
    m.repl.summary = summary || ""; m.repl.at = d === tKey() ? hm(nowMin()) : "";
    log(d, `重新安排：${summary || ""}`);
    afterChange(d, "已換成新的安排");
    showTransit(d, "✨ 新的安排");
  };
  const openOther = preset => openSheet(`<h3>✏️ 發生什麼事？</h3>
    <textarea id="plwhy" class="lgin ta" rows="3" placeholder="例如：纜車停駛了、媽媽想多逛一下、下大雪…">${esc(preset || "")}</textarea>
    ${canAsk ? `<button type="button" class="btn big" data-replan>✨ 請 Claude 幫我重排今天接下來的行程</button><div id="plrp"></div>`
      : `<button type="button" class="btn big" data-askc>✨ 請 Claude 幫我重排（會打開 Claude）</button>
        <p class="note">送出後，把 Claude 的回答整段複製，貼在下面，按「套用新的安排」。</p>
        <textarea id="plpaste" class="lgin ta" rows="5" placeholder="把 Claude 的回答貼在這裡"></textarea>
        <button type="button" class="btn" data-applypaste>套用新的安排</button>`}
    ${back}`);
  const replanNow = async () => {
    const why = $("plwhy")?.value.trim(); if (!why) { $("plwhy")?.focus(); return; }
    const s = await sampleP; if (!s) return;
    const box = $("plrp"), btn = sb.querySelector("[data-replan]");
    btn.disabled = true; box.innerHTML = `<p class="note">🐮 Claude 正在想怎麼排，大約 30 秒…</p>`;
    try {
      const r = await s.json(replanPrompt(chgDate, why, false) +
        `\n只回傳 JSON：{"summary":"一句話說明怎麼改","items":[{"t":"HH:MM","what":"要做的事","how":"火車|登山火車|巴士|纜車|船|步行","note":"補充","from":"搭車的出發站（沒搭車就空字串）","to":"到達站"}]}`, { webSearch: true });
      const items = (Array.isArray(r?.items) ? r.items : []).slice(0, 20).map(x => ({ t: String(x.t || ""), what: String(x.what || "").slice(0, 120), how: String(x.how || ""), note: String(x.note || "").slice(0, 200), from: String(x.from || ""), to: String(x.to || "") })).filter(x => x.what);
      if (!items.length) throw 0;
      applyRepl(chgDate, items, String(r?.summary || ""));
    } catch (e) {
      box.innerHTML = `<p class="err">${e?.code === "rate_limited" ? "Claude 現在太忙，過幾分鐘再試。" : "沒有排出來，請再試一次。"}</p>`;
      btn.disabled = false;
    }
  };

  // ============================================================
  //  行程頁：標出改過的地方、吃玩買按鈕、餐廳訂位
  // ============================================================
  const decorate = only => {
    const tk = tKey();
    for (const day of T.days) {
      if (only && day.date !== only) continue;
      const art = $("d-" + day.date); if (!art) continue;
      art.querySelectorAll(".pl-dec").forEach(e => e.remove());
      const h3 = art.querySelector(".dayhead h3");
      if (h3 && !h3.dataset.emo) { h3.dataset.emo = "1"; h3.insertAdjacentHTML("afterbegin", `<span class="demoji" aria-hidden="true">${EMO[day.date] || ""}</span>`); }
      const m = modOf(day.date), est = estOf(day), seen = new Set(), chg = !!(m.skip.length || m.delay.length || m.repl);
      if (chg) art.querySelector(".dayhead .n").insertAdjacentHTML("beforeend", `<span class="pl-dec chgtag">✏️ 改過</span>`);
      if (!art.dataset.built) continue; // 還沒展開的日子只要標題和「改過」
      art.querySelectorAll(":scope > ul.items > li").forEach((li, i) => {
        const it = day.items[i]; if (!it) return;
        const tEl = li.querySelector(":scope > .t");
        if (tEl.dataset.orig == null) tEl.dataset.orig = tEl.textContent;
        const rep = !!(m.repl && i >= m.repl.from), dl = rep ? 0 : delayAt(m, i), sk = !rep && m.skip.includes(i);
        li.classList.toggle("skipped", sk); li.classList.toggle("replaced", rep);
        tEl.innerHTML = dl ? (toMin(it.t) != null ? `${hm(est[i] + dl)}<s>${esc(it.t)}</s>` : `${esc(it.t)}<em class="lt">晚 ${dl} 分</em>`) : esc(tEl.dataset.orig);
        const body = li.children[1];
        if (sk) body.querySelector(".w")?.insertAdjacentHTML("beforeend", `<span class="pl-dec skb">已跳過</span>`);
        const sp = spotOf(it);
        if (sp && !seen.has(sp.id)) { seen.add(sp.id); (body.querySelector(".row") || body).insertAdjacentHTML("beforeend", `<button type="button" class="pl-dec spotbtn" data-spot="${sp.id}">${sp.emo} 吃・玩・買</button>`); }
      });
      const ul = art.querySelector(":scope > ul.items"), head = art.querySelector(".dayhead");
      if (m.repl && ul) ul.insertAdjacentHTML("beforebegin", `<div class="pl-dec replbox"><div class="rbh">✨ 改過的安排${m.repl.at ? `（${esc(m.repl.at)} 修改）` : ""}</div>${m.repl.summary ? `<p class="note">${esc(m.repl.summary)}</p>` : ""}
        <ul class="items">${m.repl.items.map((it, k) => `<li><div class="t">${esc(it.t || "")}</div><div><div class="w">${esc(it.what)}</div>${it.note ? `<div class="nt">${esc(it.note)}</div>` : ""}<div class="row">${it.how ? `<span class="mode">${esc(it.how)}</span>` : ""}${it.from && it.to ? `<button type="button" class="spotbtn" data-rconn="${day.date}:${k}">🚆 查班次</button>` : ""}</div><div id="rc-${day.date}-${k}"></div></div></li>`).join("")}</ul>
        <p class="note">下面淡掉的是原本的安排。</p></div>`);
      if (chg) head.insertAdjacentHTML("afterend", `<div class="pl-dec chgbar"><span>✏️ 這天的行程改過了（存在這支手機）</span><span><button type="button" class="lnk" data-share="${day.date}">傳給家人</button><button type="button" class="lnk" data-reset="${day.date}">恢復原本</button></span></div>`);
      head.insertAdjacentHTML("beforeend", `<button type="button" class="pl-dec chgbtn ${day.date === tk ? "hot" : ""}" data-chg="${day.date}">🧭 ${day.date === tk ? "有狀況要改行程" : "改這天行程"}</button>`);
      const rs = D.res.filter(r => r.date === day.date).sort((a, b) => a.time.localeCompare(b.time));
      if (rs.length && ul) ul.insertAdjacentHTML("afterend", `<div class="pl-dec dinebox"><b>🍽️ 餐廳訂位</b>${rs.map(r => `<div>${esc(r.time)} ${esc(r.n)}・${r.people} 位 <span class="rst ${r.status}">${STATUS[r.status]}</span></div>`).join("")}</div>`);
    }
  };

  // ============================================================
  //  行事曆總覽
  // ============================================================
  const cityIdx = new Map(T.stays.map((s, i) => [s.city, i]));
  let calSel = null;
  const drawCal = () => {
    if (!$("calgrid")) return;
    const tk = tKey();
    if (!calSel) calSel = dayOf(tk) ? tk : T.start;
    const lead = (new Date(2027, 1, 1).getDay() + 6) % 7;
    let cells = "";
    for (let i = 0; i < lead; i++) cells += `<span class="cd pad"></span>`;
    for (let n = 1; n <= 28; n++) {
      const d = `2027-02-${String(n).padStart(2, "0")}`, day = dayOf(d);
      const fly = d === T.depart || d === addDays(T.end, 1);
      if (!day && !fly) { cells += `<span class="cd">${n}</span>`; continue; }
      const st = day && d < T.end ? stayOf(d) : null, ci = st ? cityIdx.get(st.city) : "x";
      const mk = (D.res.some(r => r.date === d) ? "🍽️" : "") + (changed(d) ? "✏️" : "");
      const lab = st ? st.city : d === T.end ? "回家" : d === T.depart ? "出發" : "到家";
      cells += `<button type="button" class="cd trip c${ci} ${d === tk ? "now" : ""} ${d === calSel ? "sel" : ""}" data-cd="${d}" aria-label="${md(d)} ${esc(day?.title || lab)}"><span class="n">${n}</span><span class="e">${EMO[d] || ""}</span><small>${esc(lab)}</small>${mk ? `<i class="mk">${mk}</i>` : ""}</button>`;
    }
    $("calgrid").innerHTML = `${"一二三四五六日".split("").map(w => `<b class="wd">${w}</b>`).join("")}${cells}`;
    $("callegend").innerHTML = T.stays.map((s, i) => `<span><i class="c${i}"></i>${esc(s.city)}</span>`).join("") + `<span>🍽️ 有訂位</span><span>✏️ 改過行程</span>`;
    drawCalDay();
  };
  const drawCalDay = () => {
    const d = calSel, day = dayOf(d), box = $("calday"); if (!box) return;
    if (!day) {
      const f = d === T.depart ? T.flights[0] : T.flights[1];
      box.innerHTML = `<h3>${EMO[d] || "✈️"} ${md(d)}（${wd(d)}）${d === T.depart ? "出發囉" : "平安到家"}</h3><p class="flt">${esc(f.text)}</p>`;
      return;
    }
    const rows = planOf(d).map(x => ({ min: x.min, html: `<li class="${x.skip ? "sk" : ""}${x.repl ? " rp" : ""}"><span class="at">${timeHTML(x)}</span><span>${esc(x.it.what)}${x.skip ? `<em class="skb">已跳過</em>` : ""}</span></li>` }));
    D.res.filter(r => r.date === d).forEach(r => rows.push({ min: toMin(r.time) ?? 1140, html: `<li class="dn"><span class="at">${esc(r.time)}</span><span>🍽️ ${esc(r.n)}・${r.people} 位 <em class="rst ${r.status}">${STATUS[r.status]}</em></span></li>` }));
    rows.sort((a, b) => a.min - b.min);
    const st = stayOf(d);
    box.innerHTML = `<h3>${EMO[d] || ""} ${md(d)}（${wd(d)}）${esc(day.title)}</h3>
      <p class="note">🏠 今晚住：${esc(d < T.end ? st.city + (st.name ? "・" + st.name : "") : "飛機上")}・約 ${day.wx.low}～${day.wx.high}°C</p>
      <ul class="aglist">${rows.map(r => r.html).join("")}</ul>
      <p class="note">寫「上午、下午」的是大概的時段。</p>
      <div class="two"><a class="btn ghost" href="#days" data-jump="${d}">看完整行程</a><button type="button" class="btn ghost" data-chg="${d}">🧭 改這天行程</button></div>`;
  };

  // ---------- 加到手機行事曆（.ics） ----------
  const VTZ = ["BEGIN:VTIMEZONE", "TZID:Europe/Zurich", "BEGIN:STANDARD", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "END:STANDARD",
    "BEGIN:DAYLIGHT", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "END:DAYLIGHT", "END:VTIMEZONE"];
  const icsEsc = s => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const te = new TextEncoder();
  const fold = line => {
    if (te.encode(line).length <= 74) return line;
    const out = []; let cur = "", n = 0;
    for (const ch of line) { const b = te.encode(ch).length; if (n + b > 73) { out.push(cur); cur = " "; n = 1; } cur += ch; n += b; }
    out.push(cur); return out.join("\r\n");
  };
  // 過了午夜（m ≥ 1440）要算隔天，不然深夜的行程會變成「結束比開始早」，手機行事曆會不收
  const icsDT = (d, m) => `${addDays(d, Math.floor(m / 1440)).replace(/-/g, "")}T${hm(m).replace(":", "")}00`;
  const siteUrl = () => (IN_CLAUDE || !/^https:/.test(location.href) ? T.site : location.origin + location.pathname) + "#checkin";
  const buildICS = opt => {
    const url = siteUrl(), stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//swiss27//trip//ZH", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:瑞士旅行", "X-WR-TIMEZONE:Europe/Zurich", ...VTZ];
    let nE = 0, nA = 0;
    const ev = o => {
      nE++;
      L.push("BEGIN:VEVENT", `UID:${o.uid}@swiss27`, `DTSTAMP:${stamp}`,
        o.allday ? `DTSTART;VALUE=DATE:${o.d.replace(/-/g, "")}` : `DTSTART;TZID=Europe/Zurich:${icsDT(o.d, o.s)}`,
        o.allday ? `DTEND;VALUE=DATE:${addDays(o.d, 1).replace(/-/g, "")}` : `DTEND;TZID=Europe/Zurich:${icsDT(o.d, o.e)}`,
        `SUMMARY:${icsEsc(o.title)}`, `DESCRIPTION:${icsEsc(o.desc)}`, `URL:${url}`);
      if (o.loc) L.push(`LOCATION:${icsEsc(o.loc)}`);
      if (o.alarm != null) { nA++; L.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEsc(o.title)}`, `TRIGGER:${o.alarm ? `-PT${o.alarm}M` : "PT0S"}`, "END:VALARM"); }
      L.push("END:VEVENT");
    };
    ev({ uid: "dep", d: T.depart, allday: true, title: "✈️ 出發去瑞士！", desc: T.flights[0].text });
    for (const day of T.days) {
      const d = day.date, list = planOf(d).filter(x => !x.skip);
      ev({ uid: "day-" + d, d, allday: true, title: `${EMO[d] || ""} 第 ${dayNo(d)} 天：${day.title}`, desc: list.map(x => `${showT(x)} ${x.it.what}`).join("\n") + `\n\n打開網站：${url}` });
      if (opt.m) ev({ uid: "m-" + d, d, s: 450, e: 465, alarm: 0, title: "☀️ 早安！今天照計畫走嗎？", desc: `第 ${dayNo(d)} 天：${day.title}\n有突發狀況，打開網站按「有狀況要改」：${url}` });
      list.forEach((x, k) => {
        if (!x.exact && !opt.f) return;
        const nxt = list[k + 1]?.min, e = Math.min(x.min + 120, nxt && nxt > x.min ? nxt : x.min + 60);
        const ft = rideFT(x.it), o = planDep(x);
        ev({ uid: `${d}-${x.k}`, d, s: x.min, e, alarm: (x.exact ? opt.i : opt.f) ? 30 : null, loc: x.it.map || ft?.from || "",
          title: `${x.exact ? "" : "約 "}${x.it.what}`,
          desc: [x.it.note, ft ? `${ft.from} → ${ft.to}${o ? `（建議 ${o.dep} 出發）` : ""}` : "", `有狀況就打開網站改行程：${url}`].filter(Boolean).join("\n") });
      });
    }
    if (opt.d) D.res.forEach(r => {
      const s = toMin(r.time) ?? 1140, dn = DINE.find(x => x.id === r.rid);
      ev({ uid: "r-" + r.id, d: r.date, s, e: s + 90, alarm: 30, loc: dn?.addr || r.n, title: `🍽️ ${r.n}（${r.people} 位）`, desc: [STATUS[r.status], dn?.phone, r.note].filter(Boolean).join("\n") });
    });
    L.push("END:VCALENDAR");
    return { txt: L.map(fold).join("\r\n") + "\r\n", nE, nA };
  };

  // ============================================================
  //  餐廳預約
  // ============================================================
  const LN = { de: "德文", fr: "法文", en: "英文" };
  const W = { de: ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"], fr: ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"], en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] };
  const MO = { de: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"], fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"], en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] };
  const mail = (l, v) => {
    const dd = parse(v.d), n = dd.getDate(), w = dd.getDay(), mo = dd.getMonth(), y = dd.getFullYear();
    const nm = v.name || "…", ct = v.c || "…";
    if (l === "de") return { sub: `Tischreservierung: ${v.n} Personen, ${n}. ${MO.de[mo]} ${y}, ${v.t} Uhr`,
      body: `Guten Tag\n\nIch möchte gerne einen Tisch für ${v.n} Personen am ${W.de[w]}, ${n}. ${MO.de[mo]} ${y}, um ${v.t} Uhr reservieren.\n\nName: ${nm}\nKontakt: ${ct}${v.x ? `\nBemerkung: ${v.x}` : ""}\n\nKönnten Sie mir die Reservierung bitte bestätigen? Vielen Dank!\n\nFreundliche Grüsse\n${v.name}` };
    if (l === "fr") return { sub: `Réservation : ${v.n} personnes, ${n} ${MO.fr[mo]} ${y}, ${v.t.replace(":", "h")}`,
      body: `Bonjour,\n\nJe souhaiterais réserver une table pour ${v.n} personnes le ${W.fr[w]} ${n} ${MO.fr[mo]} ${y} à ${v.t.replace(":", "h")}.\n\nNom : ${nm}\nContact : ${ct}${v.x ? `\nRemarque : ${v.x}` : ""}\n\nPourriez-vous me confirmer la réservation ? Merci beaucoup !\n\nMeilleures salutations\n${v.name}` };
    return { sub: `Table reservation: ${v.n} people, ${n} ${MO.en[mo]} ${y}, ${v.t}`,
      body: `Hello,\n\nI would like to reserve a table for ${v.n} people on ${W.en[w]}, ${n} ${MO.en[mo]} ${y}, at ${v.t}.\n\nName: ${nm}\nContact: ${ct}${v.x ? `\nNote: ${v.x}` : ""}\n\nCould you please confirm the reservation? Thank you very much!\n\nKind regards\n${v.name}` };
  };
  const speech = (l, v) => {
    const dd = parse(v.d), n = dd.getDate(), w = dd.getDay(), mo = dd.getMonth();
    const [hh, mm] = v.t.split(":").map(Number);
    const zh = `你好！我想訂位：${v.n} 位，${md(v.d)}（星期${wd(v.d)}）${v.t}。我的名字是 ${v.name || "（名字）"}。謝謝！`;
    if (l === "de") return { zh, say: `Guten Tag! Ich möchte gerne einen Tisch reservieren, für ${v.n} Personen, am ${W.de[w]}, den ${n}. ${MO.de[mo]}, um ${hh} Uhr${mm ? " " + mm : ""}. Mein Name ist ${v.name || "…"}. Vielen Dank!`,
      more: [["Sprechen Sie Englisch?", "你會說英文嗎？"], ["Können Sie das bitte wiederholen?", "可以請你再說一次嗎？"], ["Können Sie mir das per E-Mail bestätigen?", "可以用 email 跟我確認嗎？"], ["Vielen Dank, auf Wiederhören!", "謝謝，再見！（電話用語）"]] };
    if (l === "fr") return { zh, say: `Bonjour ! Je voudrais réserver une table pour ${v.n} personnes, le ${W.fr[w]} ${n} ${MO.fr[mo]}, à ${hh} heures${mm ? " " + mm : ""}. Je m'appelle ${v.name || "…"}. Merci beaucoup !`,
      more: [["Parlez-vous anglais ?", "你會說英文嗎？"], ["Pouvez-vous répéter, s'il vous plaît ?", "可以請你再說一次嗎？"], ["Pouvez-vous me confirmer par e-mail ?", "可以用 email 跟我確認嗎？"], ["Merci, au revoir !", "謝謝，再見！"]] };
    return { zh, say: `Hello! I would like to book a table for ${v.n} people on ${W.en[w]}, ${MO.en[mo]} ${n}, at ${v.t}. My name is ${v.name || "…"}. Thank you!`,
      more: [["Could you repeat that, please?", "可以請你再說一次嗎？"], ["Could you confirm by email?", "可以用 email 跟我確認嗎？"], ["Thank you, goodbye!", "謝謝，再見！"]] };
  };
  let bk = null;
  const openBook = (rid, resId) => {
    const res = resId && D.res.find(r => r.id === resId);
    const r = DINE.find(x => x.id === (rid || res?.rid)) || { id: "", n: res?.n || "餐廳", city: "", lang: "de", days: [] };
    const def = res?.date || r.days?.find(d => d >= tKey()) || r.days?.[0] || T.start;
    const defT = res?.time || (/午餐/.test(r.meal || "") && !/晚餐/.test(r.meal || "") ? "12:00" : "19:00");
    bk = { r, resId, lang: r.lang || "de" };
    openSheet(`<div class="hd"><span class="emo">🍽️</span><div><small>${esc(r.city || "自己加的餐廳")}</small><h3>${esc(r.n)}</h3></div></div>
      <p class="note">訂位要用你本人的名字和聯絡方式，餐廳也會回覆給你，所以最後「送出」要你自己按。訊息、電話念稿都幫你準備好了：</p>
      <label class="lgl">日期 <select id="bkd" class="lgin">${T.days.map(d => `<option value="${d.date}" ${d.date === def ? "selected" : ""}>${md(d.date)}（${wd(d.date)}）${esc(d.title)}</option>`).join("")}</select></label>
      <div class="two"><label class="lgl">時間 <input id="bkt" class="lgin" type="time" value="${defT}"></label><label class="lgl">人數 <input id="bkp" class="lgin" type="number" min="1" max="12" value="${res?.people || 3}"></label></div>
      <input id="bkn" class="lgin" maxlength="60" placeholder="訂位名字（護照上的英文姓名）" value="${esc(D.me.name)}" aria-label="訂位名字">
      <input id="bkc" class="lgin" maxlength="80" placeholder="聯絡方式（手機 +886… 或 email）" value="${esc(D.me.contact)}" aria-label="聯絡方式">
      <input id="bkx" class="lgin" maxlength="100" placeholder="特別需求（可不填，請寫英文，例如 window seat）" aria-label="特別需求">
      <div class="seg three bkl" role="group" aria-label="語言">${["de", "fr", "en"].map(l => `<button type="button" data-bl="${l}" class="${l === bk.lang ? "on" : ""}">${LN[l]}</button>`).join("")}</div>
      <div id="bkout"></div>`);
    drawBook();
  };
  const bkVals = () => ({ d: $("bkd").value, t: $("bkt").value || "19:00", n: Math.max(1, +$("bkp").value || 3), name: $("bkn").value.trim(), c: $("bkc").value.trim(), x: $("bkx").value.trim() });
  const drawBook = () => {
    if (!bk || !$("bkout")) return;
    const r = bk.r, v = bkVals();
    D.me.name = v.name; D.me.contact = v.c; saveD();
    const msg = mail(bk.lang, v), en = mail("en", v);
    const body = bk.lang === "en" ? en.body : `${msg.body}\n\n— English —\n${en.body}`;
    const sp = speech(bk.lang, v);
    bk.copy = `${msg.sub}\n\n${body}`; bk.sp = sp;
    $("bkout").innerHTML = `
      <div class="tpl"><div class="tplh">訂位信（${LN[bk.lang]}${bk.lang !== "en" ? "＋英文" : ""}）</div><p class="mailsub"><b>${esc(msg.sub)}</b></p><p class="mailbody" lang="${bk.lang}">${esc(body)}</p></div>
      ${!v.name ? `<p class="err">先填上面的訂位名字，訊息才完整。</p>` : ""}
      <div class="bkbtns">
        ${r.email ? `<a class="btn" href="mailto:${esc(r.email)}?subject=${enc(msg.sub)}&body=${enc(body)}">✉️ 用 email 寄出</a>` : ""}
        ${r.web ? `<a class="btn ${r.email ? "ghost" : ""}" href="${esc(r.web)}" target="_blank" rel="noopener">🌐 官網線上訂位 ↗</a>` : ""}
        <button type="button" class="btn ghost" data-bkcopy>📋 複製訊息</button>
        ${r.phone ? `<a class="btn ghost" href="tel:${esc(r.phone.replace(/\s/g, ""))}">📞 打電話 ${esc(r.phone)}</a>` : `<a class="btn ghost" href="${mapQ(`${r.n.split("（")[0]} ${r.addr || r.city || ""}`)}" target="_blank" rel="noopener">📍 Google 地圖找電話 ↗</a>`}
      </div>
      ${r.email ? `<p class="note">email 是旅遊網站登記的，寄出前可以對一下官網。</p>` : ""}
      <details class="guide"><summary>📞 打電話不會講？念稿給你</summary>
        <p class="spk" lang="${bk.lang}">${esc(sp.say)}</p><p class="note">意思：${esc(sp.zh)}</p>
        <button type="button" class="btn" data-say>🔊 念出來（開擴音給對方聽）</button>
        <ul class="phr">${sp.more.map(([a, b], i) => `<li><span><b lang="${bk.lang}">${esc(a)}</b><small>${esc(b)}</small></span><button type="button" class="lnk" data-sayp="${i}" aria-label="念出來">🔊</button></li>`).join("")}</ul>
      </details>
      ${r.id ? (canAsk ? `<button type="button" class="btn ghost wide" data-bkai>🤖 請 Claude 查這家最新的訂位方式</button><div id="bkai"></div>`
        : `<button type="button" class="btn ghost wide" data-bkask>🤖 問 Claude 這家怎麼訂（會打開 Claude）</button>`) : ""}
      <button type="button" class="btn big" data-bkadd>✅ 我送出了，加到「我的訂位」</button>`;
  };
  const bkAskPrompt = () => { const r = bk.r, v = bkVals(); return `瑞士 ${r.city} 的餐廳「${r.n.split("（")[0]}」（${r.addr || ""}）要怎麼訂位？請查官網或可靠來源：有沒有線上訂位、電話、email，${v.d}（星期${wd(v.d)}）有沒有營業，需不需要提早訂。用繁體中文簡短回答。`; };
  const drawDine = () => {
    if (!$("dinemine")) return;
    const rs = D.res.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    $("dinemine").innerHTML = `<h3>我的訂位</h3>${rs.length ? rs.map(r => `<div class="rsv">
        <div class="rt"><b>${md(r.date)}（${wd(r.date)}）${esc(r.time)}</b><span class="rst ${r.status}">${STATUS[r.status]}</span></div>
        <div>${esc(r.n)}・${r.people} 位</div>
        <div class="ract"><select class="lgin" data-rstat="${esc(r.id)}" aria-label="狀態">${Object.entries(STATUS).map(([k, t]) => `<option value="${k}" ${k === r.status ? "selected" : ""}>${t}</option>`).join("")}</select>
          <button type="button" class="lnk" data-rbook="${esc(r.id)}">訂位信</button><button type="button" class="lnk" data-rdel="${esc(r.id)}">${rArmed === r.id ? "確定刪除？" : "刪除"}</button></div></div>`).join("")
      : `<p class="note">還沒有訂位。在下面挑一家，按「幫我訂位」。</p>`}
      <p class="note">訂好的會出現在每天的行程、行事曆，加到手機行事曆時也會提醒。只存在這支手機。</p>`;
    const cities = [...new Set(DINE.map(r => r.city))];
    $("dinerec").innerHTML = cities.map(c => `<h3 class="dcity">${esc(c)}</h3>${DINE.filter(r => r.city === c).map(r => {
      const sp = spotById(r.spot);
      return `<div class="box dcard"><div class="dh"><span class="emo">${sp?.emo || "🍽️"}</span><div><b>${esc(r.n)}</b><small>建議 ${r.days.map(d => `${md(d)}（${wd(d)}）`).join("、")}・${esc(r.meal || "")}</small></div></div>
        <p class="dish">🍴 ${esc(r.dish)}</p>
        <dl><dt>營業</dt><dd>${esc(r.hours)}</dd><dt>地址</dt><dd><a href="${mapQ(`${r.n.split("（")[0]} ${r.addr}`)}" target="_blank" rel="noopener">${esc(r.addr)}</a></dd>${r.phone ? `<dt>電話</dt><dd><a href="tel:${esc(r.phone.replace(/\s/g, ""))}">${esc(r.phone)}</a></dd>` : ""}</dl>
        <p class="note">${esc(r.how)}</p>${r.tip ? `<p class="htip">💡 ${esc(r.tip)}</p>` : ""}
        <div class="two"><button type="button" class="btn" data-book="${r.id}">🍽️ 幫我訂位</button><a class="btn ghost" href="${esc(r.web || mapQ(`${r.n.split("（")[0]} ${r.addr}`))}" target="_blank" rel="noopener">${r.web ? "官網" : "Google 地圖"} ↗</a></div></div>`;
    }).join("")}`).join("");
  };
  let rArmed = null;

  // ============================================================
  //  吃喝玩買指南
  // ============================================================
  let spSel = null;
  const spotDays = id => T.days.filter(d => d.items.some(it => spotOf(it)?.id === id)).map(d => `${md(d.date)}（${wd(d.date)}）`);
  const drawSpots = () => {
    if (!$("spchips")) return;
    if (!spSel) { const h = P.here[tKey()]; spSel = (h && spotById(h.id)) ? h.id : (spotOf(curEntry(tKey())?.it)?.id || SPOTS[0]?.id); }
    $("spchips").innerHTML = SPOTS.map(s => `<button type="button" data-spsel="${s.id}" class="${s.id === spSel ? "on" : ""}">${s.emo} ${esc(s.n)}</button>`).join("");
    const sp = spotById(spSel);
    $("spbody").innerHTML = sp ? spotCard(sp, `行程：${spotDays(sp.id).join("、") || "—"}`, false) : "";
  };

  // ============================================================
  //  點擊
  // ============================================================
  document.addEventListener("click", async e => {
    const b = e.target.closest("button, a"); if (!b) return;
    const ds = b.dataset;
    if (ds.close != null && b.closest(".plsheet")) { closeSheet(); return; }
    if (ds.ck) { P.ans[ds.ck] = 1; save(); drawCk(); toast(["好的！玩得開心 🐮", "出發吧！記得多拍照 📸", "讚！有狀況隨時按「有狀況要改」"][Math.floor(Math.random() * 3)]); return; }
    if (ds.chg) { openChg(ds.chg); return; }
    if (ds.chgBack != null) { openChg(chgDate); return; }
    if (ds.op) {
      const d = chgDate, day = dayOf(d);
      if (ds.op === "late") openSheet(`<h3>⏱️ 會晚多久？</h3><div class="seg four">${[15, 30, 60, 90].map(n => `<button type="button" data-dl="${n}">${n} 分</button>`).join("")}</div><p class="note">接下來的行程會往後移，要搭車的會幫你重查班次。</p>${back}`);
      if (ds.op === "skip") { const rm = remain(d); openSheet(`<h3>⏭️ 要跳過哪些？</h3>${rm.length ? `<div class="sklist">${rm.map(x => `<label class="chk"><input type="checkbox" value="${x.k}"><span>${esc(showT(x))} ${esc(x.it.what)}</span></label>`).join("")}</div><button type="button" class="btn big" data-skipgo>跳過勾選的</button>` : `<p class="note">今天沒有剩下的行程。</p>`}${back}`); }
      if (ds.op === "wx") openSheet(`<h3>🌧️ 天氣不好的備案</h3>
        ${day.choose ? `<div class="choose"><div class="h"><span>如果…</span><span>就…</span></div>${day.choose.map(c => `<div><span>${esc(c.if)}</span><b>${esc(c.go)}</b></div>`).join("")}</div>` : ""}
        ${day.tips?.length ? `<ul class="tips">${day.tips.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
        <div class="glinks"><a class="btn ghost" href="#live" data-close>🏔️ 看山上即時天氣和攝影機</a></div>
        <button type="button" class="btn big" data-op="other" data-preset="天氣不好（下雪或雲很厚），山上可能看不到風景，想換成室內或低海拔的備案">✨ 請 Claude 幫我換成備案</button>${back}`);
      if (ds.op === "tired") { const st = stayOf(d); openSheet(`<h3>🤒 先照顧身體</h3>
        <button type="button" class="btn big" data-gohome>今天剩下的都取消，回住宿休息</button>
        <div class="two"><a class="btn ghost" href="${dirTo(st.map || st.address)}" target="_blank" rel="noopener">🚆 回住宿的路線</a><a class="btn ghost" href="#sos" data-close>🆘 緊急求助</a></div>
        <div class="glinks"><a class="btn ghost" href="${mapQ("Apotheke")}" target="_blank" rel="noopener">💊 附近的藥局</a><a class="btn ghost" href="tel:144">🚑 救護車 144</a></div>
        <p class="note">藥局德文叫 Apotheke、法文 Pharmacie。不嚴重的話，可以先問藥局的藥師。</p>${back}`); }
      if (ds.op === "lost") { closeSheet(); location.hash = "#sos"; }
      if (ds.op === "other") openOther(ds.preset);
      return;
    }
    if (ds.dl) { applyDelay(+ds.dl); return; }
    if (ds.skipgo != null) {
      const keys = [...sb.querySelectorAll(".sklist input:checked")].map(i => i.value);
      if (!keys.length) { toast("先勾要跳過的行程"); return; }
      skipKeys(chgDate, keys); log(chgDate, `跳過 ${keys.length} 個行程`);
      afterChange(chgDate, `已跳過 ${keys.length} 個行程`);
      showTransit(chgDate, `⏭️ 已跳過 ${keys.length} 個行程`);
      return;
    }
    if (ds.gohome != null) {
      const d = chgDate; skipKeys(d, remain(d).map(x => x.k)); log(d, "提早回住宿休息");
      afterChange(d, "今天剩下的行程都取消了");
      const st = stayOf(d);
      openSheet(`<h3>🏠 回住宿休息</h3><p class="big1">${esc(st.address)}</p>
        <div class="two"><a class="btn" href="${dirTo(st.map || st.address)}" target="_blank" rel="noopener">🚆 帶我回住宿</a><a class="btn ghost" href="${dirTo(st.map || st.address, "walking")}" target="_blank" rel="noopener">🚶 走路</a></div>
        <p class="note">計程車的話，把這個地址給司機看。好好休息，明天再出發 🐮</p><button type="button" class="btn big" data-close>好</button>`);
      return;
    }
    if (ds.reset) { delete P.mods[ds.reset]; afterChange(ds.reset, "已恢復原本的行程"); closeSheet(); return; }
    if (ds.share) {
      const d = ds.share, txt = `【${md(d)}（${wd(d)}）行程改了】\n` + planOf(d).filter(x => !x.skip).map(x => `${showT(x)} ${x.it.what}`).join("\n");
      try { if (navigator.share) { await navigator.share({ text: txt }); return; } } catch { return; }
      navigator.clipboard?.writeText(txt).then(() => toast("已複製，貼到 LINE 給家人"), () => toast("請手動複製"));
      return;
    }
    if (ds.replan != null) { replanNow(); return; }
    if (ds.askc != null) {
      const why = $("plwhy")?.value.trim(); if (!why) { $("plwhy")?.focus(); return; }
      const p = replanPrompt(chgDate, why, true);
      navigator.clipboard?.writeText(p).catch(() => {});
      open(`https://claude.ai/new?q=${enc(p)}`, "_blank", "noopener");
      return;
    }
    if (ds.applypaste != null) {
      const r = parsePlan($("plpaste")?.value || "");
      if (!r.items.length) { toast("找不到時間：每一行開頭要是時間，例如 14:30"); return; }
      applyRepl(chgDate, r.items, r.summary || "照 Claude 的建議重新安排");
      return;
    }
    if (ds.rconn) {
      const [d, k] = ds.rconn.split(":"), it = modOf(d).repl?.items?.[+k]; if (!it) return;
      const x = planOf(d).find(e => e.repl && e.r === +k);
      conn({ from: it.from, to: it.to, qf: it.from, qt: it.to }, d, hm(Math.max(x?.min ?? 0, d === tKey() ? nowMin() : 0)), $(`rc-${d}-${k}`));
      return;
    }
    // 你在這裡
    if (ds.here) { P.here[tKey()] = { id: ds.here, how: "me", at: Date.now() }; save(); drawHere(); closeSheet(); toast(`${spotById(ds.here)?.emo || "📍"} 好的！推薦給你看看`); return; }
    if (ds.geo != null) { b.disabled = true; b.textContent = "定位中…"; await geoCheck(false); b.disabled = false; drawHere(); return; }
    if (ds.pick != null) { openPick(); return; }
    if (ds.ht) { hereTab = ds.ht; drawHere(); drawSpots(); return; }
    if (ds.hi) { const [s, c, i] = ds.hi.split(":"); openItem(s, c, i); return; }
    if (ds.spot) { spSel = ds.spot; location.hash = "#spots"; drawSpots(); return; }
    if (ds.spsel) { spSel = ds.spsel; drawSpots(); return; }
    // 行事曆
    if (ds.cd) { calSel = ds.cd; drawCal(); $("calday")?.scrollIntoView({ block: "nearest", behavior: "smooth" }); return; }
    // 餐廳
    if (ds.book) { openBook(ds.book); return; }
    if (ds.rbook) { openBook(null, ds.rbook); return; }
    if (ds.bl) { bk.lang = ds.bl; sb.querySelectorAll("[data-bl]").forEach(x => x.classList.toggle("on", x === b)); drawBook(); return; }
    if (ds.bkcopy != null) { navigator.clipboard?.writeText(bk.copy).then(() => toast("已複製訊息"), () => toast("請長按訊息複製")); return; }
    if (ds.say != null) { window.SAY?.(bk.sp.say, bk.lang, b); return; }
    if (ds.sayp != null) { window.SAY?.(bk.sp.more[+ds.sayp][0], bk.lang, b); return; }
    if (ds.bkask != null) { const p = bkAskPrompt(); navigator.clipboard?.writeText(p).catch(() => {}); open(`https://claude.ai/new?q=${enc(p)}`, "_blank", "noopener"); return; }
    if (ds.bkai != null) {
      const s = await sampleP; if (!s) return;
      const box = $("bkai"); b.disabled = true; box.innerHTML = `<p class="note">🐮 Claude 正在上網查…</p>`;
      try {
        const r = await s.json(bkAskPrompt() + `\n只回傳 JSON：{"how":"怎麼訂最快（2–4 句）","open":"那天有沒有營業","web":"官方訂位網址 https://，沒有就空字串","phone":"電話","email":"email"}`, { webSearch: true });
        box.innerHTML = `<div class="tpl"><p>${esc(r?.how || "")}</p>${r?.open ? `<p>📅 ${esc(r.open)}</p>` : ""}${/^https:\/\//.test(r?.web || "") ? `<a class="btn ghost" href="${esc(r.web)}" target="_blank" rel="noopener">訂位網頁 ↗</a>` : ""}${r?.phone ? `<p>📞 ${esc(r.phone)}</p>` : ""}${r?.email ? `<p>✉️ ${esc(r.email)}</p>` : ""}<p class="src">Claude 上網查的，以餐廳官網為準。</p></div>`;
      } catch { box.innerHTML = `<p class="err">查不到，請再試一次。</p>`; }
      b.disabled = false; return;
    }
    if (ds.bkadd != null) {
      const v = bkVals();
      const ex = bk.resId && D.res.find(r => r.id === bk.resId);
      if (ex) Object.assign(ex, { date: v.d, time: v.t, people: v.n, status: ex.status === "ok" ? "ok" : "sent" });
      else D.res.push({ id: "r" + Date.now().toString(36), rid: bk.r.id, n: bk.r.n.split("（")[0], date: v.d, time: v.t, people: v.n, status: "sent" });
      saveD(); drawDine(); decorate(); drawCal(); closeSheet();
      toast("🍽️ 加到我的訂位了！餐廳回覆後，改成「已訂好」");
      return;
    }
    if (ds.rdel) {
      const id = ds.rdel;
      if (rArmed !== id) { rArmed = id; drawDine(); setTimeout(() => { if (rArmed === id) { rArmed = null; drawDine(); } }, 4000); return; }
      rArmed = null; D.res = D.res.filter(r => r.id !== id); saveD(); drawDine(); decorate(); drawCal();
      return;
    }
    if (ds.notif != null) {
      try { const p = await Notification.requestPermission(); toast(p === "granted" ? "🔔 開啟了！車子有變動、天氣變差會通知你（網站開著時）" : "沒有開啟通知"); } catch {}
      drawNext(); return;
    }
  });
  document.addEventListener("input", e => { if (e.target.closest?.(".plsheet") && /^bk[dtpncx]$/.test(e.target.id)) drawBook(); });
  document.addEventListener("change", e => {
    const s = e.target.dataset?.rstat;
    if (s) { const r = D.res.find(x => x.id === s); if (r) { r.status = e.target.value; saveD(); drawDine(); decorate(); drawCal(); if (r.status === "ok") toast("🎉 訂好了！"); } }
  });

  // 自己加一家餐廳
  $("dineform")?.addEventListener("submit", e => {
    e.preventDefault();
    const n = $("dfn").value.trim(); if (!n) { $("dfn").focus(); return; }
    D.res.push({ id: "r" + Date.now().toString(36), rid: "", n, date: $("dfd").value, time: $("dft").value || "19:00", people: Math.max(1, +$("dfp").value || 3), status: $("dfs").value });
    saveD(); $("dfn").value = ""; drawDine(); decorate(); drawCal();
    toast("🍽️ 加好了");
  });
  if ($("dfd")) $("dfd").innerHTML = T.days.map(d => `<option value="${d.date}">${md(d.date)}（${wd(d.date)}）${esc(d.title)}</option>`).join("");

  $("icsbtn")?.addEventListener("click", () => {
    const { txt, nE, nA } = buildICS({ m: $("icsm").checked, i: $("icsi").checked, f: $("icsf").checked, d: $("icsd").checked });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/calendar;charset=utf-8" }));
    a.download = "瑞士旅行.ics";
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 8000);
    $("icsmsg").textContent = `做好了：${nE} 個行程、${nA} 個提醒。${IN_CLAUDE ? "如果沒有開始下載，請用家人版網址再按一次。" : ""}`;
  });

  // ============================================================
  //  開始
  // ============================================================
  const drawAll = () => { drawCk(); drawNext(); drawHere(); decorate(); drawCal(); drawDine(); drawSpots(); };
  drawAll();
  addEventListener("daybuilt", e => decorate(e.detail));
  const tickAll = () => { drawCk(); drawNext(); liveNext(); wxCheck(); if (!P.here[tKey()]) drawHere(); };
  setTimeout(() => { liveNext(true); wxCheck(); dayCheck(); if (P.geo && dayOf(tKey()) && !P.here[tKey()]) geoCheck(true); }, 800);
  setInterval(() => { if (document.visibilityState === "visible") tickAll(); }, 60e3);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { tickAll(); dayCheck(); } });
  addEventListener("pageopen", e => { if (e.detail === "cal") drawCal(); if (e.detail === "dine") drawDine(); if (e.detail === "spots") drawSpots(); if (e.detail === "home") { drawCk(); drawNext(); drawHere(); } });
  // 從手機行事曆的提醒點進來
  const checkin = () => {
    if (location.hash !== "#checkin") return;
    history.replaceState(null, "", "#home");
    const d = tKey();
    if (!dayOf(d)) return;
    const p = pending();
    if (p) { requestAnimationFrame(() => ckBox.scrollIntoView({ block: "center" })); return; }
    openSheet(`<div class="hd"><span class="emo">🐮</span><div><small>${md(d)}（${wd(d)}）${esc(dayOf(d).title)}</small><h3>行程照計畫走嗎？</h3></div></div>
      <div class="two"><button type="button" class="btn" data-close>👍 照計畫</button><button type="button" class="btn ghost" data-chg="${d}">有狀況要改</button></div>`);
  };
  checkin();
  addEventListener("hashchange", checkin);

  // 給 fun.js（教學）用
  window.PLAN = { openChg, openSheet, closeSheet, toast, drawAll };
}
