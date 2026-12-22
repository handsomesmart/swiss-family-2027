{
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const enc = encodeURIComponent;

  const LANGS = [
    { k: "de", n: "德文", sp: "de-DE" },
    { k: "fr", n: "法文", sp: "fr-FR" },
    { k: "it", n: "義大利文", sp: "it-IT" },
    { k: "en", n: "英文", sp: "en-GB" }
  ];

  const PHRASES = [
    { zh: "你好", de: "Grüezi", fr: "Bonjour", it: "Buongiorno", en: "Hello" },
    { zh: "非常謝謝", de: "Danke vielmal", fr: "Merci beaucoup", it: "Grazie mille", en: "Thank you very much" },
    { zh: "不好意思，可以問一下嗎？", de: "Entschuldigung, darf ich etwas fragen?", fr: "Excusez-moi, je peux vous demander quelque chose ?", it: "Mi scusi, posso chiedere una cosa?", en: "Excuse me, may I ask something?" },
    { zh: "廁所在哪裡？", de: "Wo ist die Toilette?", fr: "Où sont les toilettes ?", it: "Dov'è il bagno?", en: "Where is the toilet?" },
    { zh: "這班車有到 ___ 嗎？", de: "Fährt dieser Zug nach ___?", fr: "Ce train va-t-il à ___ ?", it: "Questo treno va a ___?", en: "Does this train go to ___?" },
    { zh: "我要在哪裡換車？", de: "Wo muss ich umsteigen?", fr: "Où dois-je changer de train ?", it: "Dove devo cambiare treno?", en: "Where do I need to change trains?" },
    { zh: "我們有訂位，三個人", de: "Wir haben eine Reservierung für drei Personen.", fr: "Nous avons une réservation pour trois personnes.", it: "Abbiamo una prenotazione per tre persone.", en: "We have a reservation for three." },
    { zh: "請給我一杯自來水", de: "Ein Glas Leitungswasser, bitte.", fr: "Un verre d'eau du robinet, s'il vous plaît.", it: "Un bicchiere d'acqua del rubinetto, per favore.", en: "A glass of tap water, please." },
    { zh: "我對 ___ 過敏", de: "Ich bin allergisch gegen ___.", fr: "Je suis allergique à ___.", it: "Sono allergico a ___.", en: "I'm allergic to ___." },
    { zh: "請給我帳單", de: "Die Rechnung, bitte.", fr: "L'addition, s'il vous plaît.", it: "Il conto, per favore.", en: "The bill, please." },
    { zh: "可以刷卡嗎？", de: "Kann ich mit Karte bezahlen?", fr: "Je peux payer par carte ?", it: "Posso pagare con la carta?", en: "Can I pay by card?" },
    { zh: "我迷路了，可以幫我嗎？", de: "Ich habe mich verlaufen. Können Sie mir helfen?", fr: "Je suis perdu. Pouvez-vous m'aider ?", it: "Mi sono perso. Può aiutarmi?", en: "I'm lost. Can you help me?" },
    { zh: "請幫我叫救護車！", de: "Bitte rufen Sie einen Krankenwagen!", fr: "Appelez une ambulance, s'il vous plaît !", it: "Chiami un'ambulanza, per favore!", en: "Please call an ambulance!" }
  ];

  const store = {
    get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} }
  };

  let dir = "out";
  let lang = LANGS.find(l => l.k === store.get("swiss27-lang", "de")) || LANGS[0];

  // ---------- Claude 功能（沒有就退回 Google 翻譯） ----------
  const IN_CLAUDE = !!window.claude?.use;
  const use = n => (IN_CLAUDE ? window.claude.use(n).catch(() => null) : Promise.resolve(null));
  const sampleP = use("sample");
  const ttsP = use("tts");
  let D = null;

  sampleP.then(s => {
    $("aihint").textContent = s
      ? "翻譯由 Claude 提供，第一次使用會詢問是否允許。"
      : IN_CLAUDE
        ? "這支手機沒辦法使用 Claude 翻譯，按「翻譯」會改開 Google 翻譯。"
        : "文字翻譯使用免費的 MyMemory 翻譯服務，重要的事請再用 Google 翻譯確認。";
  });

  // 一般瀏覽器：拍照改用 Google 翻譯的相機
  if (!IN_CLAUDE) {
    const two = document.querySelector("#translate .two");
    if (two) two.outerHTML = `<a class="btn big" href="https://translate.google.com/?op=images" target="_blank" rel="noopener">📷 打開 Google 翻譯 App 拍照</a>
      <p class="note">會直接打開手機上的 Google 翻譯 App，按下方的「相機」，鏡頭對著菜單或看板就會直接顯示中文，也可以選相簿裡的照片。還沒裝 App 的話會告訴你去哪裡下載。</p>`;
  }

  // ---------- 語言選擇 ----------
  const drawLangs = () => {
    $("langs").innerHTML = LANGS.map(l => `<button type="button" data-l="${l.k}" class="${l.k === lang.k ? "on" : ""}">${l.n}</button>`).join("");
    drawPhrases();
  };
  $("langs").addEventListener("click", e => {
    const k = e.target.dataset.l;
    if (!k) return;
    lang = LANGS.find(l => l.k === k);
    store.set("swiss27-lang", k);
    drawLangs();
  });

  const setDir = d => {
    dir = d;
    $("dirout").classList.toggle("on", d === "out");
    $("dirin").classList.toggle("on", d === "in");
    $("src").placeholder = d === "out" ? "輸入或說出想翻譯的中文" : "輸入或說出對方的話（任何語言）";
    $("txtout").innerHTML = "";
  };
  $("dirout").addEventListener("click", () => setDir("out"));
  $("dirin").addEventListener("click", () => setDir("in"));

  // ---------- 念出來 ----------
  // iPhone 規定：一定要在按下按鍵的「當下」就開始念，中間不能等任何東西，否則會沒有聲音。
  let T = null;
  ttsP.then(t => { T = t; });
  const SS = "speechSynthesis" in window ? window.speechSynthesis : null;
  let voices = [];
  const loadVoices = () => { try { voices = SS.getVoices() || []; } catch {} };
  if (SS) { loadVoices(); SS.addEventListener?.("voiceschanged", loadVoices); }
  const pickVoice = l => {
    const want = l.sp.toLowerCase(), base = l.k;
    const norm = v => String(v.lang || "").replace("_", "-").toLowerCase();
    return voices.find(v => norm(v) === want && v.localService)
      || voices.find(v => norm(v) === want)
      || voices.find(v => norm(v).startsWith(base + "-"))
      || voices.find(v => norm(v) === base) || null;
  };

  let tip = null, tipTimer = 0;
  // alt：{ words, l } 會多一個「改用 Google 翻譯念」的按鈕（一定念得出來）
  const tipEl = () => {
    if (!tip) {
      tip = document.createElement("div"); tip.className = "saytip"; tip.setAttribute("role", "status"); document.body.appendChild(tip);
      tip.addEventListener("click", e => { if (e.target.closest(".x, a")) tip.hidden = true; });
    }
    return tip;
  };
  const sayTip = (msg, alt) => {
    tipEl().innerHTML = `<button type="button" class="x" aria-label="關閉">✕</button><p>${esc(msg)}</p>` + (alt ? `<a class="btn" target="_blank" rel="noopener" href="https://translate.google.com/?sl=${alt.l.k}&tl=zh-TW&op=translate&text=${enc(alt.words)}">改用 Google 翻譯念</a><small>打開後按外文那一邊的 🔊 喇叭</small>` : "");
    tip.hidden = false;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => { tip.hidden = true; }, alt ? 15000 : 7000);
  };
  const NO_SOUND = "沒聽到聲音嗎？先確定 iPhone 沒有開靜音（側邊開關看不到橘色；新款 iPhone 從控制中心的鈴鐺關掉靜音），再把音量調大。";
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const ANDROID = /Android/i.test(navigator.userAgent);

  // ---------- Google 翻譯：手機上先開 App（不用登入），沒裝 App 才用網頁 ----------
  // 網站裡所有 https://translate.google.com/ 的按鈕都走這裡。
  document.addEventListener("click", e => {
    const a = e.target.closest?.('a[href^="https://translate.google.com/"]');
    if (!a || a.hasAttribute("data-web") || !(IOS || ANDROID) || IN_CLAUDE) return;
    const web = a.href, u = new URL(web), p = u.searchParams;
    const q = p.get("text") ? `sl=${enc(p.get("sl") || "auto")}&tl=${enc(p.get("tl") || "zh-TW")}&text=${enc(p.get("text"))}` : "";
    e.preventDefault();
    if (ANDROID) {
      location.href = `intent://translate.google.com/${q ? "?" + q : ""}#Intent;scheme=https;package=com.google.android.apps.translate;S.browser_fallback_url=${enc(web)};end`;
      return;
    }
    // iPhone：打開 App；1.5 秒後網頁還在前面，表示沒有裝 App
    let left = false;
    const away = () => { if (document.hidden) left = true; };
    document.addEventListener("visibilitychange", away);
    window.addEventListener("pagehide", away);
    location.href = "googletranslate://" + (q ? "?" + q : "");
    setTimeout(() => {
      document.removeEventListener("visibilitychange", away);
      window.removeEventListener("pagehide", away);
      if (left || document.hidden) return;
      const t = tipEl();
      t.innerHTML = `<button type="button" class="x" aria-label="關閉">✕</button><p>這支 iPhone 好像還沒裝 Google 翻譯 App。裝了以後拍照翻譯不用登入，鏡頭對著菜單就會直接顯示中文。</p>
        <a class="btn" target="_blank" rel="noopener" href="https://apps.apple.com/app/id414706506">下載 Google 翻譯 App（免費）</a>
        <a class="btn ghost2" target="_blank" rel="noopener" href="${esc(web)}" data-web>先用網頁版</a>`;
      t.hidden = false;
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => { t.hidden = true; }, 20000);
    }, 1500);
  }, true);
  // iPhone（iOS 17 以後）：把網頁的聲音設成「播放」類，靜音模式下也會出聲
  const unmute = () => { try { if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback"; } catch {} };

  // 正在念的按鈕顯示「念出中…」。同一時間只有一個：換念別句、念到一半再按一次，都先把原本的字換回來
  let lit = null;
  const unlight = () => { if (lit) { lit.b.textContent = lit.t; lit = null; } };
  const light = b => { unlight(); if (b) { lit = { b, t: b.textContent }; b.textContent = "念出中…"; } };

  let keep = null; // 留住正在念的句子，免得被瀏覽器提早丟掉而中斷
  const sayBrowser = (words, l, btn) => {
    if (!SS) { sayTip("這支手機的瀏覽器不能念出來。", { words, l }); return; }
    try {
      unmute(); unlight();
      if (SS.speaking || SS.pending) SS.cancel();
      if (SS.paused) SS.resume();
      if (!voices.length) loadVoices();
      const u = new SpeechSynthesisUtterance(words);
      u.lang = l.sp;
      // iPhone 指定聲音有時反而沒聲音（聲音沒下載），只給語言讓它自己挑
      const v = IOS ? null : pickVoice(l);
      if (v) u.voice = v;
      u.rate = 0.9;
      keep = u;
      let started = false;
      const fin = () => { if (keep === u) { keep = null; unlight(); } }; // 已經換念別句的，不要動到新的那句
      u.onstart = () => { started = true; if (keep === u) light(btn); };
      u.onend = fin;
      SS.speak(u);
      // 2.5 秒還沒開始念，多半是靜音或手機沒有這個語言的聲音。
      // iPhone 有時「開始念」了卻沒聲音，所以 iPhone 一律給一個改用 Google 翻譯念的按鈕。
      setTimeout(() => {
        if (!started && keep === u) sayTip(NO_SOUND, { words, l });
        else if (IOS) sayTip("沒聽到聲音？可以改用 Google 翻譯念。", { words, l });
      }, 2500);
      u.onerror = e => { fin(); if (e?.error !== "interrupted" && e?.error !== "canceled") sayTip(NO_SOUND, { words, l }); };
    } catch { sayTip(NO_SOUND, { words, l }); }
  };

  // 常用句先做好了 mp3（tools/build-voice.js），直接播音檔：iPhone 最穩，沒網路也能念
  let player = null;
  const sayFile = (words, l, btn) => {
    const id = window.VOICE?.[l.k + "|" + words];
    if (!id) return false;
    unmute();
    keep = null;
    try { if (SS && (SS.speaking || SS.pending)) SS.cancel(); } catch {}
    if (player) { player.onended = player.onerror = null; player.pause(); }
    const a = player = new Audio("say/" + id + ".mp3");
    light(btn);
    const done = () => { if (player === a) unlight(); };
    const fail = () => { if (player !== a) return; done(); player = null; sayBrowser(words, l, btn); };
    a.onended = done;
    a.onerror = fail;
    const p = a.play();
    if (p) p.catch(e => { if (e?.name !== "AbortError") fail(); });
    return true;
  };

  const say = (text, l, btn) => {
    const words = String(text || "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
    if (!words) return;
    if (sayFile(words, l, btn)) return;
    if (T) {
      light(btn); const me = lit;
      T.speak(words, { language: l.k })
        .catch(e => {
          if (e?.code === "busy") sayTip("正在用麥克風聽，先按停止再念。");
          else if (e?.code === "rate_limited") sayTip("念太多次了，過一下再試。");
          else if (e?.code !== "viewer_stopped") sayTip(NO_SOUND, { words, l });
        })
        .finally(() => { if (me && lit === me) unlight(); });
      return;
    }
    sayBrowser(words, l, btn);
  };
  // 給 plan.js 的訂位電話稿用：say("文字", "de", 按鈕)
  window.SAY = (text, k, btn) => say(text, LANGS.find(x => x.k === k) || LANGS[0], btn);

  // ---------- 放大給對方看 ----------
  let showLang = lang;
  const openShow = (text, sub, l) => {
    showLang = l;
    $("showtxt").textContent = text;
    $("showsub").textContent = sub || "";
    $("showsay").hidden = !l;
    $("show").hidden = false;
  };
  $("showx").addEventListener("click", () => { $("show").hidden = true; });
  $("showsay").addEventListener("click", () => say($("showtxt").textContent, showLang, $("showsay")));

  // ---------- 常用句 ----------
  function drawPhrases() {
    $("phrases").innerHTML = PHRASES.map((p, i) => `<button type="button" class="ph" data-i="${i}"><b>${esc(p.zh)}</b><span>${esc(p[lang.k])}</span></button>`).join("");
  }
  $("phrases").addEventListener("click", e => {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    const p = PHRASES[b.dataset.i];
    openShow(p[lang.k], p.zh, lang);
  });

  // ---------- 錯誤訊息 ----------
  const errMsg = e => ({
    not_granted: "需要允許使用 Claude 才能翻譯。",
    rate_limited: "翻譯次數暫時用完了，過幾分鐘再試。"
  }[e?.code] || "翻譯失敗，請再試一次，或改用 Google 翻譯。");

  const gtUrl = text => dir === "out"
    ? `https://translate.google.com/?sl=zh-TW&tl=${lang.k}&text=${enc(text)}&op=translate`
    : `https://translate.google.com/?sl=auto&tl=zh-TW&text=${enc(text)}&op=translate`;

  // ---------- 文字翻譯 ----------
  let busy = false;
  const translate = async () => {
    const text = $("src").value.trim();
    if (!text || busy) return;
    busy = true;
    const out = $("txtout");
    out.innerHTML = `<div class="res"><span class="wait">翻譯中…</span></div>`;
    const s = await sampleP;
    if (!s && !IN_CLAUDE) {
      // 免費翻譯 MyMemory：一次最多 500 位元組（中文約 160 字）
      if (new TextEncoder().encode(text).length > 500) {
        out.innerHTML = `<div class="res"><p class="err">這段太長了，免費翻譯一次大約只能翻 160 個中文字。可以分成幾段，或直接用 Google 翻譯：</p><a class="btn" href="${esc(gtUrl(text))}" target="_blank" rel="noopener">用 Google 翻譯開啟</a></div>`;
        busy = false; return;
      }
      try {
        const pair = dir === "out" ? `zh-TW|${lang.k}` : `${lang.k}|zh-TW`;
        const d = await (await fetch(`https://api.mymemory.translated.net/get?q=${enc(text)}&langpair=${enc(pair)}`)).json();
        const t = String(d?.responseData?.translatedText ?? "");
        if (!t || d?.quotaFinished || d?.responseStatus !== 200) throw new Error("mm");
        out.innerHTML = `<div class="res">
          <div class="main" ${dir === "out" ? `lang="${lang.k}"` : ""}>${esc(t)}</div>
          <div class="sub">${dir === "out" ? `中文：${esc(text)}` : `原文（${esc(lang.n)}）：${esc(text)}`}</div>
          <div class="acts">
            ${dir === "out" ? `<button type="button" class="btn" data-act="say">念出來</button><button type="button" class="btn ghost" data-act="show">放大給對方看</button><button type="button" class="btn ghost" data-act="copy">複製</button>` : ""}
            <a class="btn ghost" href="${esc(gtUrl(text))}" target="_blank" rel="noopener">用 Google 翻譯確認</a>
          </div></div>`;
        out.dataset.t = dir === "out" ? t : ""; out.dataset.l = lang.k;
        out.dataset.sub = text;
      } catch {
        out.innerHTML = `<div class="res"><p class="err">免費翻譯暫時不能用。</p><a class="btn" href="${esc(gtUrl(text))}" target="_blank" rel="noopener">用 Google 翻譯開啟</a></div>`;
      }
      busy = false;
      return;
    }
    if (!s) {
      out.innerHTML = `<div class="res"><a class="btn" href="${esc(gtUrl(text))}" target="_blank" rel="noopener">用 Google 翻譯開啟</a></div>`;
      busy = false;
      return;
    }
    try {
      if (dir === "out") {
        const r = await s.json(
          `你是瑞士旅行的翻譯助手。把使用者的中文翻成${lang.n}，要讓當地人一看就懂：禮貌、自然、簡短。` +
          (lang.k === "de" ? "用標準德語書寫，不要用瑞士德語拼法。" : "") +
          `\n只回傳 JSON：{"text":"譯文","back":"把譯文直譯回繁體中文，讓使用者確認意思"}\n\n使用者的中文：\n"""${text}"""`,
          { modelTier: "quick" });
        const t = String(r?.text ?? "");
        out.innerHTML = `<div class="res">
          <div class="main" lang="${lang.k}">${esc(t)}</div>
          <div class="sub">意思：${esc(r?.back)}</div>
          <div class="acts">
            <button type="button" class="btn" data-act="say">念出來</button>
            <button type="button" class="btn ghost" data-act="show">放大給對方看</button>
            <button type="button" class="btn ghost" data-act="copy">複製</button>
          </div></div>`;
        out.dataset.t = t; out.dataset.l = lang.k;
        out.dataset.sub = text;
      } else {
        const r = await s.json(
          `把下面的外文翻成自然的繁體中文（台灣用語）。只回傳 JSON：{"zh":"中文翻譯","lang":"原文語言，用中文寫，例如德文","note":"若有文化或用法要提醒，用一句話說明；沒有就空字串"}\n\n原文：\n"""${text}"""`,
          { modelTier: "quick" });
        out.innerHTML = `<div class="res">
          <div class="main">${esc(r?.zh)}</div>
          <div class="sub">原文是${esc(r?.lang || "外文")}${r?.note ? "・" + esc(r.note) : ""}</div></div>`;
      }
    } catch (e) {
      out.innerHTML = `<div class="res"><p class="err">${esc(errMsg(e))}</p><a class="btn ghost" href="${esc(gtUrl(text))}" target="_blank" rel="noopener">用 Google 翻譯開啟</a></div>`;
    }
    busy = false;
  };
  $("go").addEventListener("click", translate);

  $("txtout").addEventListener("click", e => {
    const act = e.target.dataset.act;
    const t = $("txtout").dataset.t;
    if (!act || !t) return;
    const l = LANGS.find(x => x.k === $("txtout").dataset.l) || lang; // 翻好之後才換語言：還是用翻譯時的語言念
    if (act === "say") say(t, l, e.target);
    if (act === "show") openShow(t, $("txtout").dataset.sub, l);
    if (act === "copy") {
      navigator.clipboard?.writeText(t).then(() => { e.target.textContent = "已複製"; }, () => { e.target.textContent = "請長按文字複製"; });
    }
  });

  // ---------- 語音輸入 ----------
  let base = "";
  use("dictation").then(d => {
    D = d;
    if (!d) return;
    $("mic").hidden = false;
    $("michint").textContent = "按紅色麥克風說話，說完再按一次就會自動翻譯。";
    const sep = () => (dir === "out" || !base ? "" : " ");
    d.onPartial(({ text }) => { $("src").value = base + sep() + text; });
    d.onFinal(({ text }) => { base = base + sep() + text; $("src").value = base; });
    d.onState(({ state, reason }) => {
      $("mic").classList.toggle("live", state === "listening");
      if (state === "idle" && (reason === "stopped" || reason === "viewer_stopped") && $("src").value.trim()) translate();
    });
  });
  // 一般瀏覽器：用手機內建的語音辨識
  const SR = !IN_CLAUDE && (window.SpeechRecognition || window.webkitSpeechRecognition);
  let rec = null;
  if (SR) {
    $("mic").hidden = false;
    $("michint").textContent = "按紅色麥克風說話，說完會自動翻譯。";
  }
  const startSR = () => {
    rec = new SR();
    rec.lang = dir === "out" ? "zh-TW" : lang.sp;
    rec.interimResults = true;
    base = $("src").value.trim();
    const sep = dir === "out" || !base ? "" : " ";
    let finalTxt = "", heard = false;
    rec.onresult = e => {
      heard = true;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalTxt += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      $("src").value = base + sep + finalTxt + interim;
    };
    rec.onend = () => {
      $("mic").classList.remove("live");
      rec = null;
      if (heard && $("src").value.trim()) translate(); // 沒聽到話（沒開麥克風、太小聲）就不要自己翻譯
    };
    rec.onerror = e => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        $("michint").textContent = "麥克風沒有開放，可以按手機鍵盤上的麥克風說話。";
      } else if (e.error === "no-speech") $("michint").textContent = "沒有聽到聲音，靠近一點再按一次麥克風。";
      else if (e.error === "network") $("michint").textContent = "語音輸入要有網路，可以改用打字。";
    };
    try { rec.start(); $("mic").classList.add("live"); } catch { rec = null; }
  };

  $("mic").addEventListener("click", () => {
    if (SR) { if (rec) rec.stop(); else startSR(); return; }
    if (!D) return;
    if ($("mic").classList.contains("live")) { D.stop().catch(() => {}); return; }
    base = $("src").value.trim();
    D.start().catch(e => {
      if (e?.code === "not_granted") {
        $("mic").hidden = true;
        $("michint").textContent = "麥克風沒有開放，可以按手機鍵盤上的麥克風說話。";
      }
    });
  });

  // ---------- 拍照翻譯 ----------
  const shrink = async file => {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(b => r(b || file), "image/jpeg", 0.85));
    } catch { return file; }
  };

  const onPhoto = async input => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const out = $("camout");
    const url = URL.createObjectURL(file);
    out.innerHTML = `<div class="res"><img src="${url}" alt="拍下的照片"><span class="wait">正在看照片、翻譯中…</span></div>`;
    const s = await sampleP;
    const lim = s ? await s.limits?.().catch(() => null) : null;
    if (!s || !lim?.images) {
      out.innerHTML = `<div class="res"><img src="${url}" alt="拍下的照片"><p class="err">這支手機沒辦法用 Claude 翻譯照片。</p><p class="sub">可以改用 Google 翻譯 App 的「相機」功能。</p><a class="btn ghost" href="https://translate.google.com/?op=images" target="_blank" rel="noopener">開啟 Google 翻譯（圖片）</a></div>`;
      return;
    }
    try {
      const blob = await shrink(file);
      const r = await s.json(
        `這是家人在瑞士旅行時拍的照片，可能是菜單、告示、車站或火車公告、商品標籤。把照片裡的外文翻成繁體中文（台灣用語）。\n` +
        `只回傳 JSON：{"what":"這是什麼，例如：餐廳菜單","summary":"用一到三句話說重點，例如這道菜是什麼、這個告示要我們做什麼","lines":[{"src":"原文","zh":"中文"}]}\n` +
        `lines 最多 25 條，照照片由上到下的順序。照片裡沒有文字的話，lines 給空陣列並在 summary 說明。`,
        { images: [blob] });
      const lines = Array.isArray(r?.lines) ? r.lines : [];
      out.innerHTML = `<div class="res">
        <img src="${url}" alt="拍下的照片">
        <div class="main" style="font-size:19px">${esc(r?.what || "翻譯結果")}</div>
        <div class="sub">${esc(r?.summary)}</div>
        ${lines.length ? `<ul class="lines">${lines.map(l => `<li><div class="o">${esc(l?.src)}</div><div class="z">${esc(l?.zh)}</div></li>`).join("")}</ul>` : ""}
      </div>`;
    } catch (e) {
      out.innerHTML = `<div class="res"><img src="${url}" alt="拍下的照片"><p class="err">${esc(errMsg(e))}</p><a class="btn ghost" href="https://translate.google.com/?op=images" target="_blank" rel="noopener">開啟 Google 翻譯（圖片）</a></div>`;
    }
  };
  $("camin").addEventListener("change", e => onPhoto(e.target));
  $("picin").addEventListener("change", e => onPhoto(e.target));

  drawLangs();
  setDir("out");
}
