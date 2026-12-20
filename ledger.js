// ============================================================
//  共用記帳：資料存在 Google 試算表（透過 Apps Script 網址）。
//  不分誰付的，直接記。沒網路時先存在手機，有網路再自動上傳。
// ============================================================
{
  const T = TRIP, S = window.SW || {};
  const $ = id => document.getElementById(id);
  const esc = S.esc, store = S.store;
  const LG = T.ledger || {};
  const API = !S.IN_CLAUDE && /^https:\/\/script\.google\.com\//.test(LG.url || "") ? LG.url : "";
  const K = { list: "swiss27-ledger", q: "swiss27-ledger-q", rate: "swiss27-rate", at: "swiss27-ledger-at" };

  const CATS = ["餐飲", "交通", "門票活動", "住宿", "購物", "超市", "其他"];
  const CURS = ["CHF", "EUR", "TWD"];
  const SIGN = { CHF: "CHF ", EUR: "€", TWD: "NT$" };

  let list = store.get(K.list, []);          // 從試算表拿到的
  let queue = store.get(K.q, []);            // 還沒上傳的：{op:"add", item} / {op:"del", id}
  let rate = store.get(K.rate, { TWD: 38, EUR: 1.07, at: "" }); // 1 CHF = ? 台幣 / 歐元
  let syncAt = store.get(K.at, "");
  let cur = "CHF", cat = "餐飲", busy = false, armed = null;

  // ---------- 匯率 ----------
  const loadRate = async () => {
    const today = new Date().toISOString().slice(0, 10);
    if (rate.at === today) return;
    try {
      const d = await (await fetch("https://open.er-api.com/v6/latest/CHF")).json();
      if (d.result === "success" && d.rates?.TWD) { rate = { TWD: d.rates.TWD, EUR: d.rates.EUR, at: today }; store.set(K.rate, rate); draw(); window.dispatchEvent(new Event("swiss27-rate")); }
    } catch {}
  };
  const toCHF = x => x.cur === "TWD" ? x.amount / rate.TWD : x.cur === "EUR" ? x.amount / rate.EUR : x.amount;
  const f2 = v => (Math.round(v * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const chf = v => `CHF ${f2(v)}`;
  const twd = v => `NT$ ${Math.round(v * rate.TWD).toLocaleString("en-US")}`;

  // ---------- 資料 ----------
  const view = () => {
    const dels = new Set(queue.filter(q => q.op === "del").map(q => q.id));
    const ids = new Set(list.map(x => x.id));
    const adds = queue.filter(q => q.op === "add" && !ids.has(q.item.id)).map(q => ({ ...q.item, pending: true }));
    return [...list, ...adds].filter(x => !dels.has(x.id))
      .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.time || b.id || "").localeCompare(a.time || a.id || ""));
  };

  // ---------- 同步 ----------
  const call = async body => {
    const r = body
      ? await fetch(API, { method: "POST", body: JSON.stringify({ ...body, t: LG.token }) }) // text/plain，不會觸發跨網域預檢
      : await fetch(`${API}?t=${encodeURIComponent(LG.token || "")}`);
    const d = await r.json();
    if (!d.ok || !Array.isArray(d.list)) throw new Error(d.error || "bad");
    return d.list;
  };
  // 新增和刪除分開送：每一步成功就馬上把那幾筆從 queue 拿掉，下一步失敗時才不會重送造成重複
  let failed = false;
  const inflight = new Set(); // 正在上傳的新增（這時按刪除，要排一筆刪除，不能直接拿掉）
  const drop = ops => { queue = queue.filter(q => !ops.includes(q)); store.set(K.q, queue); };
  const sync = async () => {
    if (!API || busy) return;
    busy = true; status("同步中…");
    try {
      const addOps = queue.filter(q => q.op === "add"), delOps = queue.filter(q => q.op === "del");
      if (addOps.length) {
        addOps.forEach(q => inflight.add(q));
        try { list = await call({ op: "add", items: addOps.map(q => q.item) }); } finally { addOps.forEach(q => inflight.delete(q)); }
        store.set(K.list, list); drop(addOps);
      }
      if (delOps.length) { list = await call({ op: "del", ids: delOps.map(q => q.id) }); store.set(K.list, list); drop(delOps); }
      if (!addOps.length && !delOps.length) { list = await call(); store.set(K.list, list); }
      const n = new Date();
      syncAt = `${n.getMonth() + 1}/${n.getDate()} ${String(n.getHours()).padStart(2, "0")}:${String(n.getMinutes()).padStart(2, "0")}`;
      store.set(K.at, syncAt);
      failed = false;
    } catch { failed = true; }
    busy = false;
    draw();
    if (!failed && queue.length) setTimeout(sync, 500); // 同步期間又記了或刪了，接著傳
  };

  // ---------- 畫面 ----------
  const status = txt => {
    const off = syncAt ? `上次同步 ${esc(syncAt)}，現在連不上` : "還沒同步過，現在連不上";
    $("lgstat").innerHTML = txt || (!API
      ? `<b class="warn">共用帳本還沒連上</b>，現在記的只存在這支手機。${S.IN_CLAUDE ? "要一起記帳，請用家人版網址打開。" : ""}`
      : queue.length ? `<b class="warn">有 ${queue.length} 筆還沒上傳</b>${failed ? `・${off}` : ""}（沒網路時先存在手機，有網路會自動補傳）`
      : failed ? `<b class="warn">${off}</b>`
      : `已和大家同步${syncAt ? `・${esc(syncAt)}` : ""}`);
  };

  const draw = () => {
    const all = view();
    const tot = all.reduce((s, x) => s + toCHF(x), 0);
    const byCat = CATS.map(c => [c, all.filter(x => x.cat === c).reduce((s, x) => s + toCHF(x), 0)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const max = byCat[0]?.[1] || 1;
    const ppl = parseInt(T.people, 10) || 0;
    $("lgsum").innerHTML = all.length ? `
      <div class="lgtot"><span>${chf(tot)}</span><small>約 ${twd(tot)}・共 ${all.length} 筆${ppl > 1 ? `・平均每人約 ${twd(tot / ppl)}` : ""}</small></div>
      <div class="cmp">${byCat.map(([c, v]) => `<div class="crow"><div class="cn">${esc(c)}</div><div class="cbar"><i style="width:${Math.max(6, v / max * 100)}%"></i><span>${chf(v)}・${Math.round(v / tot * 100)}%</span></div></div>`).join("")}</div>
      ${(() => {
        const ds = [...new Set(all.map(x => x.date))].sort();
        if (ds.length < 2) return "";
        const per = ds.map(d => [d, all.filter(x => x.date === d).reduce((s, x) => s + toCHF(x), 0)]);
        const mx = Math.max(...per.map(p => p[1])) || 1;
        return `<h4 class="lgh">每天花多少</h4><div class="cmp daybars">${per.map(([d, v]) => `<div class="crow"><div class="cn">${esc(+d.slice(5, 7) + "/" + +d.slice(8))}<small>${twd(v)}</small></div><div class="cbar"><i style="width:${Math.max(4, v / mx * 100)}%"></i><span>${chf(v)}</span></div></div>`).join("")}</div>
          <p class="note">平均每天 ${chf(tot / ds.length)}（約 ${twd(tot / ds.length)}）。</p>`;
      })()}
      ${(() => {
        const big = all.filter(x => x.cat === "購物" && toCHF(x) >= 300);
        return big.length ? `<div class="vat"><b>有 ${big.length} 筆購物超過 CHF 300，可以辦退稅！</b>${big.map(x => `<small>${esc(+x.date.slice(5, 7) + "/" + +x.date.slice(8))} ${esc(x.item || "購物")} ${chf(toCHF(x))}</small>`).join("")}<small>請確認店家有給退稅單（Tax Free Form），2/15 在機場辦。</small></div>` : "";
      })()}
      <p class="src">歐元和台幣都換成 CHF 加總。匯率：1 CHF ≈ ${f2(rate.TWD)} 台幣、${f2(rate.EUR)} 歐元${rate.at ? `（${esc(rate.at)}）` : "（約略值）"}。</p>` : `<p class="note">還沒有記帳。</p>`;

    const days = [...new Set(all.map(x => x.date))];
    $("lglist").innerHTML = days.map(d => {
      const xs = all.filter(x => x.date === d);
      const sub = xs.reduce((s, x) => s + toCHF(x), 0);
      return `<div class="lgday"><h4>${esc(+d.slice(5, 7) + "/" + +d.slice(8))}<small>${chf(sub)}</small></h4>
        ${xs.map(x => `<div class="lgrow ${x.pending ? "pend" : ""}">
          <div class="lgi"><b>${esc(x.item || x.cat)}</b><small>${esc(x.cat)}${x.pending ? "・未上傳" : ""}</small></div>
          <div class="lga">${esc(SIGN[x.cur] || "")}${f2(x.amount)}${x.cur !== "CHF" ? `<small>${chf(toCHF(x))}</small>` : ""}</div>
          <button type="button" class="lgdel ${armed === x.id ? "on" : ""}" data-del="${esc(x.id)}" aria-label="刪除">${armed === x.id ? "確定刪除" : "✕"}</button>
        </div>`).join("")}</div>`;
    }).join("");
    status();
  };

  // ---------- 表單 ----------
  // 今天的日期：App 開著過夜（或從背景叫回來）時要換成新的一天，不然會記到昨天
  const today = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
  let iso = today();
  $("lgdate").value = iso;
  const fresh = () => { const t = today(); if (t === iso) return; if (!$("lgdate").value || $("lgdate").value === iso) $("lgdate").value = t; iso = t; };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) fresh(); });
  window.addEventListener("hashchange", fresh);
  $("lgcur").innerHTML = CURS.map(c => `<button type="button" data-c="${c}" class="${c === cur ? "on" : ""}">${c === "TWD" ? "台幣" : c === "EUR" ? "歐元" : c}</button>`).join("");
  $("lgcats").innerHTML = CATS.map(c => `<button type="button" data-k="${c}" class="${c === cat ? "on" : ""}">${c}</button>`).join("");
  $("lgcur").addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (!b) return; cur = b.dataset.c; $("lgcur").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); });
  $("lgcats").addEventListener("click", e => { const b = e.target.closest("[data-k]"); if (!b) return; cat = b.dataset.k; $("lgcats").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); });

  $("lgform").addEventListener("submit", e => {
    e.preventDefault();
    const amount = S.parseAmt($("lgamt").value);
    if (!(amount > 0)) { $("lgamt").focus(); $("lgmsg").textContent = "請輸入金額。"; return; }
    const item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), date: (fresh(), $("lgdate").value || iso), item: $("lgitem").value.trim(), amount, cur, cat };
    queue.push({ op: "add", item }); store.set(K.q, queue);
    $("lgamt").value = ""; $("lgitem").value = "";
    $("lgmsg").textContent = `已記下：${item.item || cat} ${SIGN[cur]}${f2(amount)}`;
    draw(); sync();
  });

  $("lglist").addEventListener("click", e => {
    const b = e.target.closest("[data-del]");
    if (!b) return;
    const id = b.dataset.del;
    if (armed !== id) { armed = id; draw(); setTimeout(() => { if (armed === id) { armed = null; draw(); } }, 4000); return; }
    armed = null;
    const qi = queue.findIndex(q => q.op === "add" && q.item.id === id);
    if (qi >= 0 && !inflight.has(queue[qi])) queue.splice(qi, 1); else queue.push({ op: "del", id });
    store.set(K.q, queue); draw(); sync();
  });
  $("lgsync").addEventListener("click", sync);
  $("lgsheet").hidden = !LG.sheet;
  if (LG.sheet) $("lgsheet").href = LG.sheet;

  // 打開記帳頁時同步，停在這頁時每分鐘再同步一次
  let timer = null;
  const onPage = () => {
    clearInterval(timer);
    if (location.hash !== "#money") return;
    sync(); loadRate();
    timer = setInterval(() => document.visibilityState === "visible" && sync(), 60000);
  };
  window.addEventListener("online", sync);
  window.addEventListener("hashchange", onPage);
  draw();
  onPage();
  if (!S.IN_CLAUDE) loadRate(); // 首頁的台幣換算也用這份匯率（一天最多連網一次）
}
