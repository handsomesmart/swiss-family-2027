// ============================================================
//  密碼門：行程資料是加密的 data-….enc，
//  輸入正確密碼才能解開。每支手機輸入一次，之後會記住。
// ============================================================
(() => {
  // Android 的「安裝」事件可能在輸入密碼前就發生，先存起來給 app.js 用
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); window.__bip = e; });
  const KEY = "swiss27-key", ITER = 300000;
  // 字體放大（首頁的開關）：一開始就套用，才不會先閃一下小字
  try { if (JSON.parse(localStorage.getItem("swiss27-big"))) document.documentElement.classList.add("big"); } catch {}
  // 版本號（打包時寫在 index.html 的 gate.js?v=…）：每個檔案都帶同一個版本，手機才不會新舊檔案混用
  const VER = (/[?&]v=(\w+)/.exec(document.currentScript?.src || "") || [])[1];
  const vq = f => VER ? f + "?v=" + VER : f;
  const SCRIPTS = ["app.js", "voice-data.js", "translate.js", "food.js", "game.js", "extras.js", "plan.js", "fun.js", "nav.js", "photofix.js", "ledger.js"];
  // 離線快取：有網路時打開過一次，之後沒網路（飛機上、山上）也能開
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  const b64 = { to: u => btoa(String.fromCharCode(...u)), from: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)) };
  // 打包時會換成這次的檔名（檔名帶內容的雜湊，內容沒變就不用重新下載）
  const DATA = "data-47558d40ab3761b1.enc";
  window.NAVFILES = {"f":"nav/c9b2f86b05bd8a90.enc","n":384438,"t":6424477}; // 離線地圖：{ f 基本資料的檔名, n 大小, t 全部的大小 }
  let blob = null;
  const getBlob = async () => {
    if (blob) return blob;
    const r = await fetch(DATA); if (!r.ok) throw new TypeError("data " + r.status);
    return (blob = new Uint8Array(await r.arrayBuffer()));
  };

  const derive = async pw => {
    const d = await getBlob();
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: d.slice(0, 16), iterations: ITER, hash: "SHA-256" }, base, 256));
  };
  // 解密：密碼錯會在 decrypt 這一步失敗（OperationError），其他的錯都是網路問題
  const unlock = async raw => {
    const d = await getBlob();
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: d.slice(16, 28) }, key, d.slice(28));
  };
  // 解密成功才載入網站
  let started = false;
  const start = async plain => {
    started = true;
    const s = document.createElement("script");
    s.textContent = new TextDecoder().decode(plain);
    document.body.appendChild(s);
    for (const src of SCRIPTS) {
      await new Promise((ok, no) => { const e = document.createElement("script"); e.src = vq(src); e.onload = ok; e.onerror = no; document.body.appendChild(e); });
    }
  };

  const LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M6 52 L26 18 L34 30 L40 22 L58 52Z" fill="#7d89ad"/><path d="M26 18 L31 26 L21 26Z" fill="#fff"/><rect x="4" y="52" width="56" height="4" rx="2" fill="#d23a2c"/></svg>`;
  // 開場畫面：網站還在打開時先顯示，不會一片空白；網路斷掉就說清楚，按一下重試
  const splash = document.createElement("div");
  splash.className = "gate splash";
  const showSplash = () => { splash.innerHTML = `<div class="spl" role="status">${LOGO}<b>瑞士</b><i class="spin" aria-hidden="true"></i><small>打開中…</small></div>`; document.body.appendChild(splash); };
  const hideSplash = () => { splash.classList.add("bye"); setTimeout(() => splash.remove(), 260); };
  const showFail = () => {
    gate.remove(); document.body.appendChild(splash);
    splash.innerHTML = `<div class="gbox">${LOGO}<h1>網路不太穩</h1><p>${navigator.onLine === false ? "現在沒有網路，網站還沒完整存進這支手機。連上網路後再試一次。" : "網站沒有載完。等一下再試一次，不用重新輸入密碼。"}</p><button type="button" class="btn big">再試一次</button></div>`;
    splash.querySelector("button").addEventListener("click", () => location.reload());
  };

  const gate = document.createElement("div");
  gate.className = "gate";
  gate.innerHTML = `<form class="gbox" autocomplete="off">
      ${LOGO}
      <h1>家族旅行</h1>
      <p>請輸入家人給你的密碼。這支手機輸入一次就好。</p>
      <input type="password" id="gpw" placeholder="密碼" aria-label="密碼" autocapitalize="none" spellcheck="false">
      <label class="gshow"><input type="checkbox" id="gshow"> 顯示密碼</label>
      <button class="btn big" type="submit" id="ggo">進入</button>
      <p class="gerr" id="gerr" aria-live="polite"></p>
    </form>`;

  const showGate = () => {
    document.body.appendChild(gate);
    const pw = gate.querySelector("#gpw"), err = gate.querySelector("#gerr"), go = gate.querySelector("#ggo");
    gate.querySelector("#gshow").addEventListener("change", e => { pw.type = e.target.checked ? "text" : "password"; });
    gate.querySelector("form").addEventListener("submit", async e => {
      e.preventDefault();
      const v = pw.value.trim().toLowerCase();
      if (!v) return;
      go.disabled = true; go.textContent = "檢查中…"; err.textContent = "";
      try {
        const raw = await derive(v), plain = await unlock(raw);
        try { localStorage.setItem(KEY, b64.to(raw)); } catch {} // 密碼是對的就先記住：後面網路斷掉，重試時不用再輸入
        go.textContent = "打開中…";
        await start(plain);
        gate.remove();
      } catch (x) {
        if (started) { showFail(); return; } // 密碼對了，是後面的檔案沒載完
        err.textContent = x?.name === "OperationError" ? "密碼不對，再試一次。" : navigator.onLine === false ? "沒有網路，連上網路再試一次。" : "網路不穩，連不上網站。等一下再按一次「進入」。";
        go.disabled = false; go.textContent = "進入";
        pw.select();
      }
    });
    pw.focus();
  };

  const saved = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
  // 解不開（密碼換了）才清掉記住的密碼、重新輸入；網路問題就留著，按一下重試
  if (saved) {
    showSplash();
    (async () => {
      try { await start(await unlock(b64.from(saved))); hideSplash(); }
      catch (e) {
        if (started || !/^(OperationError|InvalidCharacterError|DataError)$/.test(e?.name)) { showFail(); return; }
        try { localStorage.removeItem(KEY); } catch {}
        splash.remove(); showGate();
      }
    })();
  }
  else showGate();
})();
