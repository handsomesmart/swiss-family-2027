// ============================================================
//  旅行工具：待辦與預訂、票券夾、緊急求助、山上即時、回顧影片、離線提示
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
  // 今天：網頁常常開著好幾天，每次要用時才算。旅行的東西用瑞士日期，待辦期限用手機的日期
  const zKey = () => S.swissNow ? S.swissNow().key : keyOf(new Date());
  const daysFrom = (k, s) => Math.round((parse(s) - parse(k)) / 864e5);
  const mapQ = q => `https://www.google.com/maps/search/?api=1&query=${enc(q)}`;
  const safeUrl = u => /^https:\/\//.test(u || "") ? u : "";
  const linkA = l => l.href.startsWith("#")
    ? `<a class="btn ghost" href="${esc(l.href)}">${esc(l.t)}</a>`
    : safeUrl(l.href) || /^(tel:|mailto:)/.test(l.href) ? `<a class="btn ghost" href="${esc(l.href)}"${/^https/.test(l.href) ? ' target="_blank" rel="noopener"' : ""}>${esc(l.t)} ↗</a>` : "";
  const copy = (txt, btn) => {
    const done = ok => { if (btn) { const o = btn.textContent; btn.textContent = ok ? "已複製" : "請長按文字複製"; setTimeout(() => { btn.textContent = o; }, 2500); } };
    navigator.clipboard?.writeText(txt).then(() => done(true), () => done(false)) ?? done(false);
  };
  const showBig = (big, sub) => {
    $("showtxt").textContent = big; $("showsub").textContent = sub || "";
    $("showsay").hidden = true; $("show").hidden = false;
  };

  // ============================================================
  //  首頁：旅行工具
  // ============================================================
  const TODO_KEY = "swiss27-todo";
  let todoState = store.get(TODO_KEY, { done: [], custom: [] });
  const allTodo = () => [...T.todo.map(x => ({ ...x, preset: true })), ...todoState.custom];
  const todoLeft = () => allTodo().filter(x => !todoState.done.includes(x.id)).length;
  const daysTo = s => daysFrom(keyOf(new Date()), s);

  const tools = document.createElement("div");
  tools.className = "box tools";
  const drawTools = () => {
    const left = todoLeft();
    const ended = zKey() >= T.days[T.days.length - 2].date;
    tools.innerHTML = `<h3>旅行工具</h3>
      <div class="tgrid">
        <a href="#sos" class="tl sos"><i>🆘</i><b>緊急求助</b><small>報警、救護、代表處</small></a>
        <a href="#todo" class="tl"><i>✅</i><b>待辦與預訂</b><small>${left ? `還有 ${left} 件沒做` : "全部完成了"}</small></a>
        <a href="#tickets" class="tl"><i>🎫</i><b>票券夾</b><small>沒網路也能驗票</small></a>
        <a href="#live" class="tl"><i>🏔️</i><b>山上即時</b><small>山頂天氣和攝影機</small></a>
        <a href="#cal" class="tl"><i>📅</i><b>行事曆總覽</b><small>14 天一眼看完、加到手機</small></a>
        <a href="#dine" class="tl"><i>🍽️</i><b>餐廳預約</b><small>訂位信和電話念稿</small></a>
        <a href="#spots" class="tl"><i>🧭</i><b>吃喝玩買</b><small>每個景點的推薦</small></a>
        <a href="#nav" class="tl"><i>🗺️</i><b>地圖導航</b><small>沒訊號也能找路、查班次</small></a>
        <a href="#recap" class="tl ${ended ? "hot" : ""}"><i>🎬</i><b>回顧影片</b><small>${ended ? "旅行結束，來做影片吧" : "旅行結束時做一段影片"}</small></a>
        <button type="button" class="tl wide" data-tour><i>📖</i><span><b>使用教學</b><small>小牛帶你一步一步看怎麼用</small></span></button>
      </div>`;
  };
  drawTools();
  // 放在「字體放大」下面（加到手機桌面 → 字體放大 → 旅行工具）
  const anchor = document.querySelector("#homebody .bigbox") || $("a2btn");
  if (anchor) anchor.after(tools); else $("homebody").prepend(tools);

  // ============================================================
  //  沒有網路的提示
  // ============================================================
  const off = document.createElement("div");
  off.className = "offbar";
  off.setAttribute("role", "status");
  off.textContent = "目前沒有網路：顯示的是手機裡存的資料。班次、天氣、記帳要等有網路才會更新。";
  document.body.appendChild(off);
  const net = () => { off.hidden = navigator.onLine !== false; };
  addEventListener("online", net); addEventListener("offline", net); net();

  // ============================================================
  //  有新版本：從桌面打開的網站沒有「重新整理」可以按，App 又常常好幾天沒關，所以主動檢查、給一個按鈕
  // ============================================================
  const SWK = navigator.serviceWorker, MYV = (/[?&]v=(\w+)/.exec(document.querySelector('script[src*="gate.js"]')?.src || "") || [])[1];
  if (SWK && MYV) {
    let at = Date.now();
    const bar = document.createElement("div");
    bar.className = "newver"; bar.hidden = true; bar.setAttribute("role", "status");
    bar.innerHTML = `<span>網站有新版本</span><button type="button" data-nv="go">更新</button><button type="button" data-nv="x" aria-label="晚一點再更新">✕</button>`;
    document.body.appendChild(bar);
    bar.addEventListener("click", e => { const k = e.target.dataset.nv; if (k === "go") location.reload(); if (k === "x") bar.hidden = true; });
    // 新版已經整套存進手機時 sw.js 會清掉舊版的快取：這一頁的版本被清掉了，才是「這一頁是舊的」
    //  （收到通知時可能還沒清完，所以隔一下再看，看兩次）
    const old = async () => { try { if (!(await caches.has("swiss27-" + MYV))) bar.hidden = false; } catch {} };
    SWK.addEventListener("controllerchange", () => { setTimeout(old, 1200); setTimeout(old, 5000); });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || navigator.onLine === false || Date.now() - at < 30 * 60e3) return;
      at = Date.now(); SWK.getRegistration().then(r => r?.update()).catch(() => {});
    });
  }

  // ============================================================
  //  待辦與預訂
  // ============================================================
  const saveTodo = () => store.set(TODO_KEY, todoState);
  const dueChip = s => {
    if (!s) return "";
    const n = daysTo(s);
    const cls = n < 0 ? "late" : n <= 7 ? "soon" : "";
    return `<span class="due ${cls}">${md(s)}（${wd(s)}）前・${n < 0 ? `過期 ${-n} 天` : n === 0 ? "就是今天" : `還有 ${n} 天`}</span>`;
  };
  const guide = x => {
    const how = Array.isArray(x.how) ? x.how : [];
    const links = (x.links || []).map(linkA).join("");
    if (!how.length && !x.tpl && !links) return "";
    return `<details class="guide" ${x.open ? "open" : ""}><summary>${x.preset ? "怎麼訂・一步一步教你" : "訂票教學"}</summary>
      ${how.length ? `<ol class="steps">${how.map(h => `<li>${esc(h)}</li>`).join("")}</ol>` : ""}
      ${x.tpl ? `<div class="tpl"><div class="tplh">可以直接複製的英文訊息</div><p lang="en">${esc(x.tpl)}</p>
        <div class="two"><button type="button" class="btn" data-copy="${esc(x.id)}">複製</button><button type="button" class="btn ghost" data-big="${esc(x.id)}">放大給對方看</button></div></div>` : ""}
      ${x.gsrc ? `<p class="src">${esc(x.gsrc)}</p>` : ""}
      ${links ? `<div class="glinks">${links}</div>` : ""}
    </details>`;
  };
  const drawTodo = () => {
    const list = allTodo().sort((a, b) => {
      const da = todoState.done.includes(a.id), db = todoState.done.includes(b.id);
      return da - db || (a.due || "9").localeCompare(b.due || "9");
    });
    const left = todoLeft();
    $("todostat").textContent = left ? `還有 ${left} 件沒做，共 ${list.length} 件。` : `全部 ${list.length} 件都完成了！`;
    // 重畫前先記住：哪些教學打開著、貼到一半的文字、游標在哪裡，畫完放回去
    const box = $("todolist"), was = new Map(), act = document.activeElement?.closest?.("#todolist [data-todo], #todolist textarea");
    const actSel = act ? (act.dataset.todo ? `[data-todo="${CSS.escape(act.dataset.todo)}"]` : "#" + CSS.escape(act.id)) : "";
    box.querySelectorAll(".todo1").forEach(e => { const g = e.querySelector("details.guide"); was.set(e.dataset.id, { had: !!g, open: !!g?.open, txt: e.querySelector("textarea")?.value || "" }); });
    box.innerHTML = list.map(x => {
      const done = todoState.done.includes(x.id);
      return `<div class="todo1 ${done ? "done" : ""}" data-id="${esc(x.id)}">
        <label class="chk"><input type="checkbox" data-todo="${esc(x.id)}" ${done ? "checked" : ""}><span>${esc(x.t)}</span></label>
        <div class="tbody">
          ${dueChip(x.due)}
          ${x.why ? `<p class="why">${esc(x.why)}</p>` : ""}
          ${guide(x)}
          ${x.preset ? "" : `<div class="tact" id="gen-${esc(x.id)}">${genBox(x)}</div>
            <button type="button" class="tdel" data-tdel="${esc(x.id)}">${tArmed === x.id ? "確定刪除？再按一次" : "刪除這一項"}</button>`}
        </div></div>`;
    }).join("");
    box.querySelectorAll(".todo1").forEach(e => {
      const k = was.get(e.dataset.id), g = e.querySelector("details.guide"), ta = e.querySelector("textarea");
      if (k?.had && g) g.open = k.open;
      if (k?.txt && ta) ta.value = k.txt;
    });
    if (actSel) box.querySelector(actSel)?.focus({ preventScroll: true });
    drawTools();
  };

  // ---------- 新增的項目：用 Claude 產生訂票教學 ----------
  const sampleP = S.sampleP || (IN_CLAUDE ? window.claude.use("sample").catch(() => null) : Promise.resolve(null));
  let canAsk = false;
  sampleP.then(s => { canAsk = !!s; if (canAsk) drawTodo(); });
  const genPrompt = x => `我們一家 3 人要去瑞士自助旅行（${T.dates}，全程大眾運輸，有 Swiss Travel Pass）。` +
    `我想要「${x.t}」${x.due ? `，預計 ${x.due}` : ""}${x.href ? `，相關網址：${x.href}` : ""}。` +
    `請用繁體中文寫一份給長輩也看得懂的訂票（或預約、購買）教學：要不要先訂、在哪裡訂、網站或 App 每一步要點哪裡（英文或德文按鈕名稱也寫出來）、費用、Swiss Travel Pass 有沒有折扣、要注意什麼。` +
    `如果國外網站不好用，附一段可以直接寄給店家或給櫃台看的英文訊息。`;
  const genBox = x => {
    if (x.busy) return `<p class="note">Claude 正在上網查怎麼訂，大約要 30 秒…</p>`;
    if (canAsk) return `<button type="button" class="btn ghost" data-gen="${esc(x.id)}">${x.how?.length ? "請 Claude 重新產生教學" : "請 Claude 產生訂票教學"}</button>${x.err ? `<p class="err">${esc(x.err)}</p>` : ""}`;
    return `<div class="genout">
      <button type="button" class="btn ghost" data-ask="${esc(x.id)}">${x.how?.length ? "請 Claude 重新寫教學" : "請 Claude 寫訂票教學"}</button>
      <p class="note">會打開 Claude 並幫你把問題寫好，送出後把 Claude 的回答整段複製，貼在下面。</p>
      <textarea id="paste-${esc(x.id)}" rows="3" placeholder="把 Claude 的回答貼在這裡"></textarea>
      <button type="button" class="btn" data-paste="${esc(x.id)}">存成這一項的教學</button></div>`;
  };
  const genNow = async x => {
    const s = await sampleP;
    if (!s) return;
    x.busy = true; x.err = ""; drawTodo();
    try {
      const r = await s.json(genPrompt(x) +
        `\n只回傳 JSON：{"how":["步驟 1","步驟 2",...最多 10 步],"tpl":"英文訊息，不需要就空字串","links":[{"t":"網站名稱","href":"https://官方網址"}],"src":"一句話說明資料來源和查詢日期"}`,
        { webSearch: true });
      x.how = (Array.isArray(r?.how) ? r.how : []).map(String).filter(Boolean).slice(0, 12);
      x.tpl = String(r?.tpl || "");
      const ls = (Array.isArray(r?.links) ? r.links : []).filter(l => safeUrl(l?.href)).slice(0, 4).map(l => ({ t: String(l.t || "網站"), href: l.href }));
      x.links = [...(x.href ? [{ t: "我填的網址", href: x.href }] : []), ...ls];
      x.gsrc = r?.src ? `Claude 產生・${String(r.src)}` : "Claude 產生，訂之前請再看一次官網。";
      x.open = true;
      if (!x.how.length) x.err = "Claude 沒有查到，請再試一次。";
    } catch (e) {
      x.err = e?.code === "rate_limited" ? "Claude 現在太忙，過幾分鐘再試。" : e?.code === "not_granted" ? "需要允許使用 Claude 才能產生教學。" : "產生失敗，請再試一次。";
    }
    x.busy = false; saveTodo(); drawTodo();
  };

  $("todoform").addEventListener("submit", e => {
    e.preventDefault();
    const t = $("todot").value.trim();
    if (!t) { $("todot").focus(); return; }
    let href = $("todourl").value.trim();
    if (href && !/^https?:\/\//.test(href)) href = "https://" + href;
    href = href.replace(/^http:\/\//, "https://");
    const x = { id: "c" + Date.now().toString(36), t, due: $("tododue").value || "", href: safeUrl(href) ? href : "", how: [], links: safeUrl(href) ? [{ t: "我填的網址", href }] : [] };
    todoState.custom.push(x); saveTodo();
    $("todot").value = ""; $("todourl").value = ""; $("tododue").value = "";
    drawTodo();
    if (canAsk) genNow(x);
    else document.getElementById("gen-" + x.id)?.scrollIntoView({ block: "center" });
  });

  let tArmed = null;
  $("todolist").addEventListener("change", e => {
    const id = e.target.dataset.todo; if (!id) return;
    todoState.done = todoState.done.filter(d => d !== id);
    if (e.target.checked) todoState.done.push(id);
    saveTodo(); drawTodo();
  });
  $("todolist").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const find = id => allTodo().find(x => x.id === id);
    const custom = id => todoState.custom.find(x => x.id === id);
    if (b.dataset.copy) copy(find(b.dataset.copy)?.tpl || "", b);
    if (b.dataset.big) { const x = find(b.dataset.big); showBig(x.tpl, x.t); }
    if (b.dataset.gen) { const x = custom(b.dataset.gen); if (x && !x.busy) genNow(x); }
    if (b.dataset.ask) {
      const x = custom(b.dataset.ask); if (!x) return;
      const p = genPrompt(x);
      copy(p);
      open(`https://claude.ai/new?q=${enc(p)}`, "_blank", "noopener");
    }
    if (b.dataset.paste) {
      const x = custom(b.dataset.paste), ta = $("paste-" + b.dataset.paste);
      const txt = ta?.value.trim(); if (!x || !txt) return;
      x.how = txt.split(/\n+/).map(l => l.replace(/^\s*(\d+[.、)]|[-*•])\s*/, "").replace(/\*\*/g, "").trim()).filter(Boolean).slice(0, 30);
      x.gsrc = "Claude 寫的教學，訂之前請再看一次官網。"; x.open = true; ta.value = "";
      saveTodo(); drawTodo();
    }
    if (b.dataset.tdel) {
      const id = b.dataset.tdel;
      if (tArmed !== id) { tArmed = id; drawTodo(); setTimeout(() => { if (tArmed === id) { tArmed = null; drawTodo(); } }, 4000); return; }
      tArmed = null;
      const old = custom(id), wasDone = todoState.done.includes(id);
      if (old) window.TOAST?.(`已刪除「${old.t}」`, 5000, { t: "復原", fn: () => { if (custom(id)) return; todoState.custom.push(old); if (wasDone) todoState.done.push(id); saveTodo(); drawTodo(); } });
      todoState.custom = todoState.custom.filter(x => x.id !== id);
      todoState.done = todoState.done.filter(d => d !== id);
      saveTodo(); drawTodo();
    }
  });
  drawTodo();

  // ============================================================
  //  票券夾（照片存在這支手機的 IndexedDB，不會上傳）
  // ============================================================
  const db = (() => {
    let p = null;
    const open = () => p || (p = new Promise((ok, no) => {
      const r = indexedDB.open("swiss27", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("tickets", { keyPath: "id" });
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    }));
    const tx = async (mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction("tickets", mode); const r = fn(t.objectStore("tickets")); t.oncomplete = () => ok(r?.result); t.onerror = () => no(t.error); }); };
    return { all: () => tx("readonly", s => s.getAll()), put: v => tx("readwrite", s => s.put(v)), del: id => tx("readwrite", s => s.delete(id)) };
  })();
  let tix = [], tixOK = true, urls = new Map(), xArmed = null;
  $("tixday").innerHTML = `<option value="">每天都會用（例如 Swiss Travel Pass）</option>` +
    T.days.map(d => `<option value="${d.date}">${md(d.date)}（${wd(d.date)}）${esc(d.title)}</option>`).join("");
  const urlOf = x => { if (!urls.has(x.id)) urls.set(x.id, URL.createObjectURL(new Blob([x.buf], { type: x.type }))); return urls.get(x.id); };
  const drawTix = () => {
    if (!tixOK) { $("tixlist").innerHTML = `<p class="err">這個瀏覽器不能存票券。請用家人版網址，並用 Safari 或 Chrome 打開。</p>`; return; }
    if (!tix.length) { $("tixlist").innerHTML = `<p class="note">還沒有票券。把 email 裡的 QR code 截圖，再按上面的按鈕加進來。</p>`; return; }
    const tk = zKey();
    const groups = [["", "每天都會用"], ...T.days.map(d => [d.date, `${md(d.date)}（${wd(d.date)}）${d.title}`])]
      .map(([k, n]) => [k, n, tix.filter(x => (x.day || "") === k)]).filter(g => g[2].length)
      .sort((a, b) => (b[0] === tk) - (a[0] === tk));
    $("tixlist").innerHTML = groups.map(([k, n, xs]) => `<div class="tixg"><h4>${k === tk ? '<span class="tag today">今天</span>' : ""}${esc(n)}</h4>
      <div class="tixgrid">${xs.map(x => `<div class="tix">
        <button type="button" class="tixopen" data-tx="${esc(x.id)}">${x.type === "application/pdf" ? `<span class="pdf">PDF</span>` : `<img src="${urlOf(x)}" alt="">`}<b>${esc(x.name)}</b></button>
        <button type="button" class="tdel" data-txdel="${esc(x.id)}">${xArmed === x.id ? "確定刪除？" : "刪除"}</button></div>`).join("")}</div></div>`).join("");
  };
  const loadTix = async () => {
    try { tix = (await db.all()).sort((a, b) => a.at - b.at); } catch { tixOK = false; }
    drawTix();
  };
  $("tixfile").addEventListener("change", async e => {
    const files = [...(e.target.files || [])]; e.target.value = "";
    if (!files.length) return;
    const name = $("tixname").value.trim(), day = $("tixday").value;
    $("tixmsg").textContent = "儲存中…";
    let n = 0;
    try {
      for (const [i, f] of files.entries()) {
        const x = { id: Date.now().toString(36) + i, name: name ? (files.length > 1 ? `${name} ${i + 1}` : name) : f.name.replace(/\.[^.]+$/, ""), day, type: f.type || "image/jpeg", buf: await f.arrayBuffer(), at: Date.now() + i };
        await db.put(x); n++;
      }
      navigator.storage?.persist?.().catch(() => {});
      $("tixname").value = "";
      $("tixmsg").textContent = `已存好 ${files.length} 張，沒網路也看得到。`;
    } catch { $("tixmsg").textContent = `${n ? `存好 ${n} 張，另外 ${files.length - n} 張` : "這次"}沒有存成功。手機空間可能不夠，刪掉一些照片或影片再試一次。原本存好的票券都還在。`; }
    loadTix();
  });
  // 手機不讓網頁開新分頁時：改用手機的分享選單打開（可以預覽、存到檔案）
  const sharePdf = async x => {
    try { await navigator.share({ files: [new File([x.buf], `${(x.name || "票券").replace(/[\\/:*?"<>|]/g, " ")}.pdf`, { type: "application/pdf" })] }); }
    catch (e) { if (e?.name !== "AbortError") window.TOAST?.("這支手機打不開 PDF，可以把票券截圖後用圖片存進來", 6000); }
  };
  $("tixlist").addEventListener("click", async e => {
    const o = e.target.closest("[data-tx]"), d = e.target.closest("[data-txdel]");
    if (o) {
      const x = tix.find(t => t.id === o.dataset.tx); if (!x) return;
      if (x.type === "application/pdf") { if (!open(urlOf(x), "_blank")) sharePdf(x); return; }
      $("tvimg").src = urlOf(x); $("tvname").textContent = x.name; $("tview").hidden = false;
    }
    if (d) {
      const id = d.dataset.txdel;
      if (xArmed !== id) { xArmed = id; drawTix(); setTimeout(() => { if (xArmed === id) { xArmed = null; drawTix(); } }, 4000); return; }
      xArmed = null;
      try { await db.del(id); } catch {}
      if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
      loadTix();
    }
  });
  $("tvx").addEventListener("click", () => { $("tview").hidden = true; });
  if (window.indexedDB) loadTix(); else { tixOK = false; drawTix(); }

  // ============================================================
  //  緊急求助
  // ============================================================
  const SOS_KEY = "swiss27-sos";
  const sosMine = store.get(SOS_KEY, {});
  // 用瑞士時間判斷今天晚上住哪裡（住宿、負責的辦事處、附近的醫院都看這個）
  let sosDay = "", stayNow = null;
  const tel = n => `tel:${n.replace(/[^\d+]/g, "")}`;
  const F = [["ins", "保險公司"], ["pol", "保單號碼"], ["insTel", "保險公司海外急難電話", "tel"], ["who", "台灣的緊急聯絡人"], ["whoTel", "緊急聯絡人電話", "tel"], ["med", "血型、過敏、長期用藥"]];
  const drawSos = () => {
    const sos = T.sos, zk = sosDay = zKey(), trip = zk >= T.start && zk <= T.end;
    stayNow = T.stays.find(s => zk >= s.from && zk < s.to) || (zk < T.start ? T.stays[0] : T.stays[T.stays.length - 1]);
    const mine = stayNow.office || "bern", offs = [...sos.offices].sort((a, b) => (b.id === mine) - (a.id === mine));
    $("sosbody").innerHTML = `
      <div class="box sosbox">
        <h3>瑞士緊急電話（免費，沒有 SIM 卡也能撥 112）</h3>
        <div class="calls">${sos.calls.map(c => `<a class="call ${c.big ? "big" : ""}" href="tel:${esc(c.n)}"><b>${esc(c.n)}</b><span>${esc(c.t)}</span></a>`).join("")}</div>
        <p class="note">打通後先說英文：「Hello, I need help. I am a tourist from Taiwan.」再說地點和發生什麼事。</p>
      </div>
      ${stayNow ? `<div class="box">
        <h3>我們住在哪裡（${esc(stayNow.city)}）</h3>
        <p class="addr">${esc(stayNow.address)}</p>
        <div class="two"><button type="button" class="btn" id="sosaddr">放大給司機或救護人員看</button><a class="btn ghost" href="${mapQ(stayNow.map || stayNow.address)}" target="_blank" rel="noopener">地圖</a></div>
      </div>` : ""}
      <div class="box">
        <h3>台灣政府的急難協助</h3>
        <p class="twhow">急難時先打負責這一區的辦事處；打不通再打另一個，或全球免付費專線</p>
        ${offs.map((o, i) => `<div class="twoff${i ? "" : " here"}" data-off="${o.id}">
          <div class="twh"><b>${esc(o.t)}</b>${i ? "" : `<span class="tag today">${trip ? "你們現在在這一區" : "第一站在這一區"}</span>`}</div>
          <small>負責：${esc(o.area)}</small>
          <a class="twsos" href="${tel(o.sos)}"><span>🆘 急難電話</span><b>${esc(o.sos)}</b><small>${esc(o.sosNote)}</small></a>
          <a class="twtel" href="${tel(o.n)}"><span>上班時間</span><b>${esc(o.n)}</b></a>
          <a class="twadr" href="${mapQ(o.addr)}" target="_blank" rel="noopener">📍 ${esc(o.addr)}&nbsp;↗</a>
        </div>`).join("")}
        <a class="tw" href="${tel(sos.world.tel)}"><b>${esc(sos.world.t)}</b><span class="num">${esc(sos.world.n)}</span><small>${esc(sos.world.note)}</small></a>
        <p class="src">資料來源：外交部領事事務局（2026/12 查詢）。</p>
      </div>
      <div class="box">
        <h3>看醫生、買藥</h3>
        <div class="two"><a class="btn ghost" href="https://www.google.com/maps/search/Apotheke" target="_blank" rel="noopener">附近的藥局 ↗</a><a class="btn ghost" href="https://www.google.com/maps/search/Notfall+Spital" target="_blank" rel="noopener">附近的急診 ↗</a></div>
        <ul class="hosp">${sos.hospitals.map(h => { const here = zk >= h.days[0] && zk <= h.days[1]; return `<li class="${here ? "here" : ""}"><span>${esc(h.city)}${here ? '<span class="tag today">現在在這</span>' : ""}</span><a href="${mapQ(h.n)}" target="_blank" rel="noopener">${esc(h.n)} ↗</a></li>`; }).join("")}</ul>
        <p class="note">不嚴重的話先到藥局（Apotheke／Pharmacie），藥師可以給建議。急診和看醫生先付錢，收據和診斷書留好，回台灣申請保險。</p>
      </div>
      <div class="box">
        <h3>我的保險和聯絡人</h3>
        <p class="note" style="margin:0 0 10px">只存在這支手機，不會上傳。出發前填好，出事時一按就能打。</p>
        <div class="mine">${F.map(([k, n, t]) => sosMine[k] ? `<div><small>${esc(n)}</small>${t === "tel" ? `<a href="${tel(sosMine[k])}">${esc(sosMine[k])}</a>` : `<b>${esc(sosMine[k])}</b>`}</div>` : "").join("") || `<p class="note">還沒填。</p>`}</div>
        <details class="guide"><summary>填寫或修改</summary>
          <form id="sosform" class="sosform">${F.map(([k, n, t]) => `<label>${esc(n)}<input name="${k}" ${t === "tel" ? 'type="tel" inputmode="tel"' : 'type="text"'} value="${esc(sosMine[k] || "")}" autocomplete="off"></label>`).join("")}
          <button class="btn" type="submit">儲存</button></form>
        </details>
      </div>
      <div class="box">
        <h3>東西不見了</h3>
        <details class="guide"><summary>護照遺失或被偷</summary><ol class="steps">
          <li>到最近的警察局報案（說「I lost my passport」或「My passport was stolen」），拿報案證明（Police report）。</li>
          <li>先打給負責這一區的辦事處（現在是<b>${esc(offs[0].short)}</b>，電話在上面），說明狀況和接下來的行程，問清楚要到哪裡辦。</li>
          <li>帶報案證明、證件照 2 張、身分證或護照影本，到辦事處說的地點辦「入國證明書」或補發護照。</li>
          <li>出發前先把護照拍照存在票券夾，補辦會快很多。</li></ol></details>
        <details class="guide"><summary>信用卡遺失或被盜刷</summary><ol class="steps">
          <li>馬上打發卡銀行的海外掛失電話（卡片背面、銀行 App 裡都有）。</li>
          <li>用銀行 App 先「暫停卡片」。</li>
          <li>被偷的話一樣去警察局報案，拿報案證明。</li></ol></details>
        <details class="guide"><summary>東西忘在火車上</summary><ol class="steps">
          <li>記下車次、車廂和時間，到任何一個 SBB 車站的服務台說「I lost something on the train」。</li>
          <li>也可以在 SBB 網站的「Lost property」填單協尋。</li></ol></details>
      </div>`;
  };
  drawSos();
  // 頁面一直開著，過了瑞士的午夜自動換；正在填資料就先不動，填完再換
  const sosTick = () => { if (zKey() !== sosDay && !$("sosform")?.contains(document.activeElement)) drawSos(); };
  setInterval(sosTick, 30e3);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sosTick(); });
  addEventListener("pageopen", e => { if (e.detail === "sos") sosTick(); });
  $("sosbody").addEventListener("click", e => {
    if (e.target.id === "sosaddr" && stayNow) showBig(stayNow.address.replace(", Switzerland", ""), "Please take us to this address. 請帶我們到這個地址。");
  });
  $("sosbody").addEventListener("submit", e => {
    if (e.target.id !== "sosform") return;
    e.preventDefault();
    const fd = new FormData(e.target);
    F.forEach(([k]) => { const v = String(fd.get(k) || "").trim(); if (v) sosMine[k] = v; else delete sosMine[k]; });
    store.set(SOS_KEY, sosMine);
    drawSos();
  });

  // ============================================================
  //  山上即時：山頂 vs 山下天氣（Open-Meteo）＋官方攝影機、纜車狀態
  // ============================================================
  const MT = T.mountains || [];
  const WMO = c => c === 0 ? "晴" : c === 1 ? "大致晴朗" : c === 2 ? "晴時多雲" : c === 3 ? "陰" : c <= 48 ? "有霧" : c <= 57 ? "毛毛雨" : c <= 67 ? "下雨" : c <= 77 ? "下雪" : c <= 82 ? "陣雨" : c <= 86 ? "陣雪" : "雷雨";
  const ICON = c => c <= 1 ? "☀️" : c === 2 ? "⛅" : c === 3 ? "☁️" : c <= 48 ? "🌫️" : c <= 67 || (c >= 80 && c <= 82) ? "🌧️" : c <= 86 ? "🌨️" : "⛈️";
  let mtSel = (MT.find(m => m.date >= zKey()) || MT[0])?.date;
  const mtCache = {};
  const drawMtTabs = () => {
    $("mttabs").innerHTML = MT.map(m => `<button type="button" data-mt="${m.date}" class="${m.date === mtSel ? "on" : ""}">${md(m.date)} ${esc(m.n)}</button>`).join("");
  };
  let mtJob = 0; // 切換很快時，只有最後點的那座山可以改畫面
  const mtBody = async () => {
    const m = MT.find(x => x.date === mtSel); if (!m) return;
    const job = ++mtJob;
    const box = $("mtbody");
    const links = `<div class="glinks">${m.links.map(linkA).join("")}</div>`;
    if (IN_CLAUDE) {
      box.innerHTML = `<div class="box"><h3>${esc(m.n)}（${m.top.el.toLocaleString()} m）</h3><p class="note">Claude 裡的版本不能連到天氣網站。山頂即時天氣請用家人版網址看，攝影機和纜車狀態按下面的按鈕。</p>${links}</div>`;
      return;
    }
    const n = daysFrom(zKey(), m.date), inRange = n >= 0 && n <= 15;
    box.innerHTML = `<div class="box"><h3>${esc(m.n)}（${m.top.el.toLocaleString()} m）</h3><p class="note">讀取中…</p>${links}</div>`;
    const key = m.date + (inRange ? "f" : "c");
    try {
      if (!mtCache[key] || Date.now() - mtCache[key].at > 30 * 60e3) {
        const u = new URL("https://api.open-meteo.com/v1/forecast");
        u.searchParams.set("latitude", `${m.top.lat},${m.low.lat}`);
        u.searchParams.set("longitude", `${m.top.lon},${m.low.lon}`);
        u.searchParams.set("elevation", `${m.top.el},${m.low.el}`);
        u.searchParams.set("current", "temperature_2m,weather_code,wind_speed_10m");
        u.searchParams.set("timezone", "Europe/Zurich");
        if (inRange) {
          u.searchParams.set("daily", "weather_code,temperature_2m_max,temperature_2m_min,sunshine_duration,wind_gusts_10m_max,snowfall_sum");
          u.searchParams.set("start_date", m.date); u.searchParams.set("end_date", m.date);
        }
        const d = await (await fetch(u)).json();
        if (!Array.isArray(d)) throw new Error("bad");
        mtCache[key] = { d, at: Date.now() };
      }
      if (job !== mtJob) return;
      const [top, low] = mtCache[key].d;
      const col = (r, name, el) => {
        const c = r.current, dl = r.daily;
        return `<div class="mtcol"><div class="mth">${esc(name)}<small>${el.toLocaleString()} m</small></div>
          <div class="mtnow">${ICON(c.weather_code)} <b>${Math.round(c.temperature_2m)}°C</b><small>現在・${WMO(c.weather_code)}・風 ${Math.round(c.wind_speed_10m)} km/h</small></div>
          ${dl ? `<div class="mtday"><b>${md(m.date)} 預報</b>${ICON(dl.weather_code[0])} ${WMO(dl.weather_code[0])}<br>${Math.round(dl.temperature_2m_min[0])}～${Math.round(dl.temperature_2m_max[0])}°C<br>日照 ${(dl.sunshine_duration[0] / 3600).toFixed(1)} 小時<br>陣風 ${Math.round(dl.wind_gusts_10m_max[0])} km/h${dl.snowfall_sum[0] > 0 ? `<br>降雪 ${dl.snowfall_sum[0].toFixed(1)} cm` : ""}</div>` : ""}
        </div>`;
      };
      let say = "";
      if (inRange) {
        const st = top.daily.sunshine_duration[0] / 3600, sl = low.daily.sunshine_duration[0] / 3600, g = top.daily.wind_gusts_10m_max[0];
        const tips = [];
        if (st >= sl + 2) tips.push(`山上日照比山下多 ${(st - sl).toFixed(0)} 小時：山下可能陰陰的，山上卻在雲海上面，值得上去。`);
        else if (st < 2) tips.push("山上日照很少，可能整天在雲裡看不到風景，考慮改天或改市區行程。");
        else tips.push("山上和山下天氣差不多。");
        if (g >= 70) tips.push(`山頂陣風可能到 ${Math.round(g)} km/h，纜車有可能暫停，出發前看纜車狀態。`);
        say = `<div class="mtsay">${tips.map(t => `<p>${esc(t)}</p>`).join("")}</div>`;
      }
      box.innerHTML = `<div class="box"><h3>${esc(m.n)}・${md(m.date)}（${wd(m.date)}）</h3>
        ${say}
        <div class="mtcols">${col(top, "山頂", m.top.el)}${col(low, m.low.n, m.low.el)}</div>
        ${inRange ? "" : `<p class="note">${n < 0 ? "這天已經過了，" : "出發前 16 天內會出現這天的預報；"}現在先顯示此刻的天氣。</p>`}
        <p class="src">天氣：Open-Meteo（依山頂海拔計算）。攝影機和纜車狀態看官方網站：</p>
        ${links}</div>`;
    } catch {
      if (job !== mtJob) return;
      box.innerHTML = `<div class="box"><h3>${esc(m.n)}</h3><p class="err">連不上天氣資料，請檢查網路。攝影機和纜車狀態可以直接開官方網站：</p>${links}</div>`;
    }
  };
  $("mttabs").addEventListener("click", e => { const b = e.target.closest("[data-mt]"); if (!b) return; mtSel = b.dataset.mt; drawMtTabs(); mtBody(); });
  drawMtTabs();

  // ============================================================
  //  回顧影片：選照片 → 依拍攝日期排好 → 錄成直式影片（含背景音樂）
  // ============================================================
  const RC = { files: [], secs: 3, music: true, busy: false, url: "", blob: null, ext: "mp4" };
  const exifDate = async file => {
    try {
      const v = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
      if (v.getUint16(0) !== 0xFFD8) return null;
      let o = 2;
      while (o < v.byteLength - 10) {
        const mk = v.getUint16(o), len = v.getUint16(o + 2);
        if (mk === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
          const t = o + 10, le = v.getUint16(t) === 0x4949;
          const g16 = p => v.getUint16(t + p, le), g32 = p => v.getUint32(t + p, le);
          const str = e => { const cnt = g32(e + 4), off = cnt > 4 ? g32(e + 8) : e + 8; let s = ""; for (let i = 0; i < cnt - 1 && t + off + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(t + off + i)); return s; };
          const ifd = (p, want) => { const n = g16(p); for (let i = 0; i < n; i++) { const e = p + 2 + i * 12; const f = want[g16(e)]; if (f) f(e); } };
          let ptr = 0, dt = "", dto = "";
          ifd(g32(4), { 0x8769: e => { ptr = g32(e + 8); }, 0x0132: e => { dt = str(e); } });
          if (ptr) ifd(ptr, { 0x9003: e => { dto = str(e); } });
          const mm = (dto || dt).match(/(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
          return mm ? `${mm[1]}-${mm[2]}-${mm[3]}T${mm[4]}:${mm[5]}:${mm[6]}` : null;
        }
        if ((mk & 0xFF00) !== 0xFF00) break;
        o += 2 + len;
      }
    } catch {}
    return null;
  };
  const dayInfo = iso => { const k = iso?.slice(0, 10); const i = T.days.findIndex(d => d.date === k); return i < 0 ? null : { i, d: T.days[i] }; };
  const drawRc = () => {
    const f = RC.files;
    const byDay = T.days.map(d => [d, f.filter(x => x.when?.startsWith(d.date)).length]).filter(([, n]) => n);
    const other = f.length - byDay.reduce((s, [, n]) => s + n, 0);
    const total = Math.round(4 + f.length * RC.secs + 4);
    $("rcinfo").innerHTML = f.length ? `<p><b>已選 ${f.length} 張</b>，影片約 ${total >= 60 ? `${Math.floor(total / 60)} 分 ${total % 60} 秒` : `${total} 秒`}，製作時間也差不多這麼久。</p>
      <ul class="rcdays">${byDay.map(([d, n]) => `<li>${md(d.date)} ${esc(d.title)}<b>${n} 張</b></li>`).join("")}${other ? `<li>看不出拍攝日期<b>${other} 張</b></li>` : ""}</ul>` : "";
    $("rcgo").disabled = !f.length || RC.busy;
    $("rcsecs").querySelectorAll("button").forEach(b => b.classList.toggle("on", +b.dataset.s === RC.secs));
    $("rcmusic").checked = RC.music;
  };
  $("rcpick").addEventListener("change", async e => {
    const fs = [...(e.target.files || [])].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|heic|webp)$/i.test(f.name)).slice(0, 120);
    e.target.value = "";
    if (!fs.length) return;
    $("rcinfo").innerHTML = `<p class="note">讀取照片日期中…</p>`;
    const list = [];
    for (const [i, f] of fs.entries()) {
      let when = await exifDate(f);
      if (!when && f.lastModified) { const lm = keyOf(new Date(f.lastModified)); if (lm >= T.start && lm <= T.end) when = new Date(f.lastModified - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 19); }
      list.push({ f, when, i });
    }
    list.sort((a, b) => (a.when ? 0 : 1) - (b.when ? 0 : 1) || (a.when || "").localeCompare(b.when || "") || a.i - b.i);
    RC.files = list;
    drawRc();
  });
  $("rcsecs").addEventListener("click", e => { const b = e.target.closest("[data-s]"); if (!b) return; RC.secs = +b.dataset.s; drawRc(); });
  $("rcmusic").addEventListener("change", e => { RC.music = e.target.checked; });

  // 背景音樂：用程式現場合成的溫柔音樂盒（沒有版權問題）
  const makeMusic = (ac, dest, total) => {
    const master = ac.createGain(); master.gain.value = 0; master.connect(dest);
    const t0 = ac.currentTime + 0.1;
    master.gain.setValueAtTime(0, t0); master.gain.linearRampToValueAtTime(0.5, t0 + 2);
    master.gain.setValueAtTime(0.5, t0 + Math.max(2.5, total - 3)); master.gain.linearRampToValueAtTime(0, t0 + total);
    const hz = n => 440 * Math.pow(2, (n - 69) / 12);
    const CH = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]]; // C Am F G
    const beat = 60 / 76, bar = beat * 4;
    const note = (n, at, len, type, vol) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = hz(n);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0008, at + len);
      o.connect(g); g.connect(master); o.start(at); o.stop(at + len + 0.05);
    };
    for (let b = 0; b * bar < total; b++) {
      const ch = CH[b % 4], at = t0 + b * bar;
      ch.slice(0, 3).forEach(n => note(n - 12, at, bar * 1.1, "sine", 0.05));
      [0, 1, 2, 3, 2, 1, 3, 2].forEach((k, j) => note(ch[k] + 12, at + j * beat / 2, 1.4, "triangle", 0.07));
    }
  };

  const W = 720, H = 1280;
  const loadImg = async file => {
    let src;
    try { src = await createImageBitmap(file); }
    catch {
      src = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = URL.createObjectURL(file); });
    }
    const k = Math.min(1, 1600 / Math.max(src.width, src.height));
    const c = document.createElement("canvas");
    c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    src.close?.();
    return c;
  };
  const drawCover = (ctx, img, z, px, py, alpha = 1) => {
    const s = Math.max(W / img.width, H / img.height) * z;
    const w = img.width * s, h = img.height * s;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, (W - w) / 2 + px * (w - W) / 2, (H - h) / 2 + py * (h - H) / 2, w, h);
    ctx.globalAlpha = 1;
  };
  const drawPhoto = (ctx, img, p, idx, alpha) => {
    const z = 1.04 + 0.1 * p, dir = idx % 2 ? 1 : -1;
    if (img.width > img.height * 1.1) {
      // 橫的照片：背景放大變暗，前面放完整的照片
      drawCover(ctx, img, 1.3, 0, 0, alpha);
      ctx.globalAlpha = alpha * 0.55; ctx.fillStyle = "#0b1622"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
      const s = (W / img.width) * (1 + 0.05 * p), w = img.width * s, h = img.height * s;
      ctx.globalAlpha = alpha; ctx.drawImage(img, (W - w) / 2, (H - h) / 2 - 40, w, h); ctx.globalAlpha = 1;
    } else drawCover(ctx, img, z, dir * (p - 0.5) * 0.6, 0, alpha);
  };
  const wrapText = (ctx, txt, x, y, maxW, lh) => {
    let line = "", lines = [];
    for (const ch of txt) { if (ctx.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; } else line += ch; }
    if (line) lines.push(line);
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
    return lines.length;
  };
  const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
  const caption = (ctx, info, alpha) => {
    if (!info) return;
    ctx.globalAlpha = alpha;
    const g = ctx.createLinearGradient(0, H - 360, 0, H);
    g.addColorStop(0, "rgba(11,22,34,0)"); g.addColorStop(1, "rgba(11,22,34,.85)");
    ctx.fillStyle = g; ctx.fillRect(0, H - 360, W, 360);
    ctx.fillStyle = "#f4b860"; ctx.font = `700 34px ${FONT}`; ctx.textAlign = "left";
    ctx.fillText(`第 ${info.i + 1} 天・${md(info.d.date)}（${wd(info.d.date)}）`, 48, H - 170);
    ctx.fillStyle = "#fff"; ctx.font = `900 50px ${FONT}`;
    wrapText(ctx, info.d.title, 48, H - 104, W - 96, 60);
    ctx.globalAlpha = 1;
  };
  const titleCard = (ctx, cover, p, alpha) => {
    ctx.globalAlpha = alpha;
    if (cover) drawCover(ctx, cover, 1.05 + 0.08 * p, 0, 0, alpha);
    else { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#1b3654"); g.addColorStop(0.6, "#6f7fa6"); g.addColorStop(1, "#f5b98a"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    ctx.globalAlpha = alpha * 0.45; ctx.fillStyle = "#0b1622"; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = alpha; ctx.textAlign = "center"; ctx.fillStyle = "#fff";
    ctx.font = `900 120px ${FONT}`; ctx.fillText(T.title, W / 2, H / 2 - 20);
    ctx.font = `700 38px ${FONT}`; ctx.fillText(T.dates.replace(/（.）/g, ""), W / 2, H / 2 + 60);
    ctx.font = `400 32px ${FONT}`; ctx.fillText("家族冬季旅行回顧", W / 2, H / 2 + 116);
    ctx.globalAlpha = 1;
  };
  const endCard = (ctx, p, alpha) => {
    ctx.globalAlpha = alpha;
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#17324d"); g.addColorStop(1, "#0b1622");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#fff"; ctx.textAlign = "center";
    ctx.font = `900 64px ${FONT}`; ctx.fillText("謝謝一起旅行 ♡", W / 2, H / 2 - 120);
    ctx.font = `700 34px ${FONT}`; ctx.fillStyle = "#f4b860";
    T.route.forEach((r, i) => ctx.fillText(`${r.city}・${r.nights} 晚`, W / 2, H / 2 - 20 + i * 52));
    ctx.fillStyle = "#cdd6e0"; ctx.font = `400 30px ${FONT}`;
    ctx.fillText(`${T.days.length} 天・${T.people.split("・")[0]}`, W / 2, H / 2 + 20 + T.route.length * 52);
    ctx.globalAlpha = 1;
  };

  const makeVideo = async () => {
    if (RC.busy || !RC.files.length) return;
    const mime = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find(t => window.MediaRecorder?.isTypeSupported?.(t));
    const cv = $("rccv");
    if (!mime || !cv.captureStream) { $("rcmsg").innerHTML = `<p class="err">這個瀏覽器不能做影片。iPhone 請更新到最新的 iOS 並用 Safari；Android 請用 Chrome。</p>`; return; }
    // 音樂要在按下按鍵的當下就啟動（iPhone 規定）
    let ac = null, acReady = null;
    if (RC.music) {
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); acReady = ac.resume(); } catch { ac = null; }
    }
    RC.busy = true; drawRc();
    RC.ext = mime.startsWith("video/mp4") ? "mp4" : "webm";
    if (RC.url) { URL.revokeObjectURL(RC.url); RC.url = ""; }
    $("rcout").innerHTML = "";
    const ctx = cv.getContext("2d");
    let lock = null;
    try { lock = await navigator.wakeLock?.request("screen"); } catch {}

    const N = RC.files.length, D = RC.secs, X = 0.7, INTRO = 4, OUTRO = 4.5;
    const total = INTRO + N * D + OUTRO;
    let cover = null;
    try { cover = await loadImg(await (await fetch(typeof COVER !== "undefined" ? COVER : "cover.jpg")).blob()); } catch {}
    const cache = new Map();
    const want = i => { if (i >= 0 && i < N && !cache.has(i)) cache.set(i, loadImg(RC.files[i].f).catch(() => null)); };
    const ready = new Map();
    const prep = async i => { want(i); const r = await cache.get(i); ready.set(i, r); return r; };
    $("rcmsg").innerHTML = `<p class="note">準備照片中…</p>`;
    await Promise.all([prep(0), prep(1)]);

    // 錄影：畫布＋音樂
    const stream = cv.captureStream(30);
    if (ac) {
      try {
        await Promise.race([acReady, new Promise(r => setTimeout(r, 1500))]);
        if (ac.state !== "running") throw new Error("audio");
        const dest = ac.createMediaStreamDestination();
        makeMusic(ac, dest, total);
        dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
      } catch { ac?.close?.().catch(() => {}); ac = null; }
    }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
    const stopped = new Promise(ok => { rec.onstop = ok; });
    rec.start(1000);

    // 時間軸：照片還沒準備好就先暫停錄影
    let clock = 0, last = performance.now(), paused = false;
    const pauseFor = async p => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      paused = true; rec.pause(); await Promise.race([ac?.suspend(), wait(500)]);
      await p;
      await Promise.race([ac?.resume(), wait(500)]); rec.resume(); last = performance.now(); paused = false;
    };
    await new Promise(done => {
      const frame = async () => {
        const nowT = performance.now();
        if (!paused) clock += Math.min(0.1, (nowT - last) / 1000);
        last = nowT;
        const t = clock;
        ctx.fillStyle = "#0b1622"; ctx.fillRect(0, 0, W, H);
        if (t < INTRO) {
          titleCard(ctx, cover, t / INTRO, Math.min(1, t / 0.6));
        } else if (t < INTRO + N * D) {
          const pt = t - INTRO, i = Math.min(N - 1, Math.floor(pt / D)), p = (pt - i * D) / D;
          want(i + 1); want(i + 2);
          for (const k of [...cache.keys()]) if (k < i - 1) { cache.delete(k); ready.delete(k); }
          if (!ready.has(i) || (p > 0.5 && i + 1 < N && !ready.has(i + 1))) {
            const need = !ready.has(i) ? i : i + 1;
            if (!paused) pauseFor(prep(need));
          }
          if (i === 0 && pt < X) titleCard(ctx, cover, 1, 1);
          const img = ready.get(i), info = dayInfo(RC.files[i].when);
          const fadeIn = i === 0 ? Math.min(1, pt / X) : 1;
          if (img) drawPhoto(ctx, img, p, i, fadeIn);
          const prevInfo = i > 0 ? dayInfo(RC.files[i - 1].when) : null;
          const newDay = info && (!prevInfo || prevInfo.d.date !== info.d.date);
          caption(ctx, info, newDay ? Math.min(1, p * D / 0.6) : 1);
          // 交疊到下一張
          const into = (p * D) - (D - X);
          if (into > 0 && i + 1 < N && ready.get(i + 1)) {
            const a = into / X;
            drawPhoto(ctx, ready.get(i + 1), 0, i + 1, a);
            const ni = dayInfo(RC.files[i + 1].when);
            if (ni && info && ni.d.date === info.d.date) caption(ctx, ni, a);
          }
        } else if (t < total) {
          const et = t - INTRO - N * D;
          const lastImg = ready.get(N - 1);
          if (lastImg && et < X) drawPhoto(ctx, lastImg, 1, N - 1, 1);
          endCard(ctx, et / OUTRO, Math.min(1, et / X));
        } else { done(); return; }
        $("rcmsg").innerHTML = `<div class="bar"><i style="width:${Math.min(100, t / total * 100)}%"></i></div><p class="note">製作中 ${Math.round(t / total * 100)}%：請不要切換 App、不要鎖螢幕。</p>`;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    rec.stop();
    await stopped;
    stream.getTracks().forEach(t => t.stop());
    ac?.close().catch(() => {});
    lock?.release?.().catch(() => {});
    RC.blob = new Blob(chunks, { type: mime.split(";")[0] });
    RC.url = URL.createObjectURL(RC.blob);
    RC.busy = false; drawRc();
    $("rcmsg").innerHTML = "";
    $("rcout").innerHTML = `<video src="${RC.url}" controls playsinline></video>
      <button type="button" class="btn big" id="rcsave">存到手機</button>
      <p class="note">iPhone 按「存到手機」後選「儲存影片」，就會放進照片 App，可以傳到 LINE 給親友。</p>`;
  };
  $("rcgo").addEventListener("click", makeVideo);
  $("rcout").addEventListener("click", async e => {
    if (e.target.id !== "rcsave" || !RC.blob) return;
    const file = new File([RC.blob], `瑞士旅行回顧.${RC.ext}`, { type: RC.blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "瑞士旅行回顧" }); return; } catch (err) { if (err?.name === "AbortError") return; }
    }
    const a = document.createElement("a"); a.href = RC.url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  });
  drawRc();

  // ---------- 打開分頁時 ----------
  const onHash = () => {
    const h = location.hash.slice(1);
    if (h === "live") mtBody();
    if (h === "home") drawTools();
  };
  addEventListener("hashchange", onHash);
  onHash();
}
