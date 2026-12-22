// ============================================================
//  可愛小東西：瑞士小牛 Mooh、封面下雪、彩蛋、驚喜、冷知識、使用教學
// ============================================================
{
  const T = TRIP, S = window.SW || {};
  const $ = id => document.getElementById(id);
  const esc = S.esc || (s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const store = S.store || { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const toast = (m, ms) => window.TOAST ? window.TOAST(m, ms) : null;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const keyOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const tKey = () => keyOf(new Date());
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

  // ---------- 聲音（要在點擊時才能開） ----------
  let ac = null;
  const actx = () => {
    try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== "running") ac.resume(); return ac; } catch { return null; }
  };
  const moo = () => {
    const a = actx(); if (!a) return;
    const t = a.currentTime + .02, f = a.createBiquadFilter(), g = a.createGain();
    f.type = "lowpass"; f.Q.value = 7;
    f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(1100, t + .3); f.frequency.linearRampToValueAtTime(450, t + 1.1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.22, t + .12); g.gain.setValueAtTime(.22, t + .8); g.gain.linearRampToValueAtTime(0, t + 1.2);
    f.connect(g).connect(a.destination);
    [0, 9].forEach(dt => {
      const o = a.createOscillator(); o.type = "sawtooth"; o.detune.value = dt;
      o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(170, t + .25); o.frequency.linearRampToValueAtTime(115, t + 1.15);
      o.connect(f); o.start(t); o.stop(t + 1.25);
    });
  };
  const bell = (a, f, t, dur = .7, vol = .16) => {
    [1, 1.5, 2.76].forEach((r, k) => {
      const o = a.createOscillator(), g = a.createGain();
      o.type = k ? "sine" : "triangle"; o.frequency.value = f * r;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol / (k + 1), t + .006); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + .05);
    });
  };
  const yodel = () => {
    const a = actx(); if (!a) return;
    const N = [392, 523, 659, 784, 659, 523, 587, 494, 392, 523];
    N.forEach((f, i) => bell(a, f, a.currentTime + .05 + i * .19, .55));
  };
  const chime = () => { const a = actx(); if (!a) return; [784, 988, 1175].forEach((f, i) => bell(a, f, a.currentTime + .03 + i * .11, .6, .12)); };

  // ---------- 彩帶 ----------
  const confetti = (kind = "flag", n = 140) => {
    if (reduced) n = Math.min(n, 30);
    const cv = document.createElement("canvas");
    cv.className = "confetti"; cv.setAttribute("aria-hidden", "true");
    document.body.appendChild(cv);
    const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const c = cv.getContext("2d"); c.scale(dpr, dpr);
    const COL = { flag: ["#d23a2c", "#ffffff"], paper: ["#ff6b6b", "#ffd93d", "#6bcb77", "#4d96ff", "#c77dff", "#ff9f43"], heart: ["#ff5d8f", "#ff8fab", "#d23a2c"], snow: ["#ffffff", "#e8f1f8"], gold: ["#f4b860", "#ffd93d", "#ffffff"] }[kind] || ["#d23a2c", "#fff"];
    const ps = Array.from({ length: n }, () => ({
      x: Math.random() * W, y: kind === "snow" ? -Math.random() * H : -20 - Math.random() * H * .5,
      vx: (Math.random() - .5) * (kind === "snow" ? 1 : 3), vy: kind === "snow" ? 1 + Math.random() * 2 : 2 + Math.random() * 3,
      r: Math.random() * 6.28, vr: (Math.random() - .5) * .2, s: kind === "snow" ? 2 + Math.random() * 4 : 7 + Math.random() * 7,
      col: COL[Math.floor(Math.random() * COL.length)], sh: kind === "flag" ? (Math.random() < .5 ? "cross" : "sq") : kind
    }));
    const heart = s => { c.beginPath(); c.moveTo(0, s * .3); c.bezierCurveTo(0, 0, -s * .5, 0, -s * .5, s * .3); c.bezierCurveTo(-s * .5, s * .6, 0, s * .8, 0, s); c.bezierCurveTo(0, s * .8, s * .5, s * .6, s * .5, s * .3); c.bezierCurveTo(s * .5, 0, 0, 0, 0, s * .3); c.fill(); };
    const t0 = performance.now();
    const step = now => {
      c.clearRect(0, 0, W, H);
      let alive = 0;
      for (const p of ps) {
        p.x += p.vx + Math.sin((now - t0) / 400 + p.r) * .6; p.y += p.vy; p.r += p.vr;
        if (p.y < H + 30) alive++;
        c.save(); c.translate(p.x, p.y); c.rotate(p.r);
        if (p.sh === "cross") { c.fillStyle = "#d23a2c"; c.fillRect(-p.s / 2, -p.s / 2, p.s, p.s); c.fillStyle = "#fff"; c.fillRect(-p.s * .1, -p.s * .32, p.s * .2, p.s * .64); c.fillRect(-p.s * .32, -p.s * .1, p.s * .64, p.s * .2); }
        else if (p.sh === "heart") { c.fillStyle = p.col; heart(p.s * 1.3); }
        else if (p.sh === "snow" || p.sh === "gold") { c.fillStyle = p.col; c.beginPath(); c.arc(0, 0, p.s / 2, 0, 6.28); c.fill(); }
        else { c.fillStyle = p.col; c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); }
        c.restore();
      }
      if (alive && now - t0 < 7000) requestAnimationFrame(step); else cv.remove();
    };
    requestAnimationFrame(step);
  };

  // ---------- 彩蛋 ----------
  const EGGS = [
    { id: "moo", n: "小牛會說話", hint: "摸摸封面上的小牛" },
    { id: "party", n: "小牛派對", hint: "小牛好像很喜歡被連續摸…" },
    { id: "glow", n: "阿爾卑斯晚霞", hint: "在封面照片上按住不放" },
    { id: "storm", n: "暴風雪", hint: "連點「瑞士」這兩個字" },
    { id: "pack", n: "行李準備好了", hint: "把行李清單全部打勾" },
    { id: "todo", n: "待辦全清空", hint: "把待辦與預訂全部完成" },
    { id: "love", n: "全家愛心", hint: "頁尾的愛心多點幾下" },
    { id: "night", n: "夜貓子", hint: "晚上 10 點後去找小牛" }
  ];
  const EK = "swiss27-eggs";
  let found = new Set(store.get(EK, []));
  const egg = id => {
    if (found.has(id)) return;
    found.add(id); store.set(EK, [...found]);
    const e = EGGS.find(x => x.id === id);
    chime();
    setTimeout(() => toast(`🥚 找到彩蛋：${e.n}（${found.size}/${EGGS.length}）`, 3500), 400);
    drawEggLine();
    if (found.size === EGGS.length) setTimeout(() => { $("herocow")?.classList.add("king"); confetti("gold", 200); toast("👑 全部找到了！你是彩蛋大師！", 4500); }, 1600);
  };

  // ============================================================
  //  瑞士小牛 Mooh
  // ============================================================
  const COW = `<svg viewBox="0 0 100 100" aria-hidden="true">
    <g class="cw-ear"><ellipse cx="17" cy="40" rx="12" ry="7" transform="rotate(-20 17 40)" fill="#f6d5c4" stroke="#3a2a20" stroke-width="2.5"/><ellipse cx="83" cy="40" rx="12" ry="7" transform="rotate(20 83 40)" fill="#f6d5c4" stroke="#3a2a20" stroke-width="2.5"/></g>
    <path d="M31 24 Q26 12 33 8 Q33 17 38 22Z M69 24 Q74 12 67 8 Q67 17 62 22Z" fill="#fff4dc" stroke="#3a2a20" stroke-width="2.2" stroke-linejoin="round"/>
    <ellipse cx="50" cy="50" rx="31" ry="32" fill="#fff" stroke="#3a2a20" stroke-width="2.6"/>
    <path d="M27 34 Q30 22 44 24 Q46 34 37 40 Q30 42 27 34Z" fill="#3a2a20"/><path d="M68 56 Q78 52 80 60 Q76 68 69 64Z" fill="#3a2a20"/>
    <g class="cw-eyes"><circle cx="39" cy="47" r="4" fill="#222"/><circle cx="61" cy="47" r="4" fill="#222"/><circle cx="40.3" cy="45.6" r="1.3" fill="#fff"/><circle cx="62.3" cy="45.6" r="1.3" fill="#fff"/></g>
    <g class="cw-sleep" fill="none" stroke="#222" stroke-width="2.4" stroke-linecap="round"><path d="M34 48 Q39 52 44 48"/><path d="M56 48 Q61 52 66 48"/></g>
    <circle cx="30" cy="58" r="4.5" fill="#ffb3c1" opacity=".75"/><circle cx="70" cy="58" r="4.5" fill="#ffb3c1" opacity=".75"/>
    <ellipse cx="50" cy="68" rx="20" ry="13" fill="#f7b6c2" stroke="#3a2a20" stroke-width="2.4"/>
    <ellipse cx="43" cy="68" rx="2.6" ry="3.4" fill="#8a4a55"/><ellipse cx="57" cy="68" rx="2.6" ry="3.4" fill="#8a4a55"/>
    <path class="cw-mouth" d="M45 75 Q50 78 55 75" fill="none" stroke="#8a4a55" stroke-width="2" stroke-linecap="round"/>
    <path d="M38 83 Q50 88 62 83" fill="none" stroke="#d23a2c" stroke-width="4" stroke-linecap="round"/>
    <path d="M44 86 h12 l2 9 h-16Z" fill="#f4b860" stroke="#3a2a20" stroke-width="2" stroke-linejoin="round"/><circle cx="50" cy="96" r="2" fill="#3a2a20"/>
    <g class="cw-glass"><rect x="29" y="40" width="18" height="12" rx="4" fill="#111"/><rect x="53" y="40" width="18" height="12" rx="4" fill="#111"/><path d="M47 45 h6" stroke="#111" stroke-width="3"/><path d="M32 43 l5 0" stroke="#fff" stroke-width="1.5" opacity=".6"/></g>
    <g class="cw-crown"><path d="M33 20 L36 6 L44 14 L50 3 L56 14 L64 6 L67 20Z" fill="#f4b860" stroke="#3a2a20" stroke-width="2" stroke-linejoin="round"/><circle cx="50" cy="12" r="2.2" fill="#d23a2c"/></g>
    <g class="cw-z" fill="#fff" font-weight="900" font-family="system-ui"><text x="80" y="22" font-size="13">z</text><text x="88" y="12" font-size="10">z</text></g>
  </svg>`;
  const hero = $("hero");
  const cow = document.createElement("button");
  cow.type = "button"; cow.id = "herocow"; cow.className = "cow"; cow.setAttribute("aria-label", "瑞士小牛 Mooh，點我");
  cow.innerHTML = COW + `<span class="cowsay" hidden></span>`;
  hero?.appendChild(cow);
  if (found.size === EGGS.length) cow.classList.add("king");
  const night = () => { const h = new Date().getHours(); return h >= 22 || h < 6; };
  const setSleep = () => cow.classList.toggle("sleep", night());
  setSleep(); setInterval(setSleep, 60e3);

  const FACTS = [
    "瑞士國旗是正方形的！全世界只有瑞士和梵蒂岡是正方形國旗。",
    "瑞士有 4 種官方語言：德語、法語、義大利語和羅曼什語。",
    "牛奶巧克力是瑞士人發明的：1875 年 Daniel Peter 加了煉乳做出來。",
    "瑞士法律規定天竺鼠不能只養一隻，因為牠們會寂寞。",
    "魔鬼氈是瑞士工程師看到狗毛上黏著芒刺，得到靈感發明的。",
    "瑞士火車站的大時鐘，秒針走到 12 會停一下下，等整分再一起跳。",
    "世界上最長的鐵路隧道 Gotthard 基線隧道就在瑞士，長 57 公里。",
    "三角形的 Toblerone 巧克力，1908 年在伯恩誕生。",
    "全球資訊網 WWW 是在日內瓦的 CERN 研究中心發明的。",
    "瑞士的縮寫 CH 來自拉丁文 Confoederatio Helvetica。",
    "瑞士法律上沒有「首都」，伯恩的正式稱呼是「聯邦城市」。",
    "瑞士德語打招呼說 Grüezi（格呂誒奇），道謝說 Merci vielmal！",
    "愛因斯坦在伯恩專利局上班的時候，寫出了相對論。",
    "瑞士的牛脖子上掛著牛鈴，走在山上叮叮噹噹，找牛很方便。"
  ];
  const greet = () => {
    const h = new Date().getHours(), tk = tKey(), day = T.days.find(d => d.date === tk);
    const dl = Math.round((parse(T.depart || T.start) - parse(tk)) / 864e5);
    const g = h < 11 ? "Grüezi！早安 ☀️" : h < 17 ? "Grüezi！午安～" : "晚安～今天開心嗎？";
    if (day) return `${g} 今天是第 ${T.days.indexOf(day) + 1} 天：${day.title} ${window.DAYEMO?.[tk] || ""}`;
    if (dl > 0) return `${g} 還有 ${dl} 天出發！行李準備了嗎？🧳`;
    return `${g} 我是瑞士小牛 Mooh，摸摸我會告訴你冷知識 🐮`;
  };
  let sayT = null, taps = [], fi = Math.floor(Math.random() * FACTS.length), greeted = false;
  const say = txt => {
    const b = cow.querySelector(".cowsay");
    b.textContent = txt; b.hidden = false; b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop");
    clearTimeout(sayT); sayT = setTimeout(() => { b.hidden = true; }, 5200);
  };
  cow.addEventListener("click", e => {
    e.stopPropagation();
    if (cow.classList.contains("sleep")) {
      egg("night"); say("呼…呼…這麼晚還不睡？明天還要早起喔 😴");
      cow.classList.remove("wiggle"); void cow.offsetWidth; cow.classList.add("wiggle");
      return;
    }
    const now = Date.now();
    taps = taps.filter(t => now - t < 2500); taps.push(now);
    cow.classList.remove("wiggle"); void cow.offsetWidth; cow.classList.add("wiggle");
    if (taps.length >= 5) {
      taps = [];
      yodel(); confetti("flag", 160);
      cow.classList.add("party"); setTimeout(() => cow.classList.remove("party"), 6000);
      say("🎶 Yodel-ay-ee-oo！小牛派對！");
      egg("party");
      return;
    }
    moo(); egg("moo");
    if (!greeted) { greeted = true; say(greet()); return; }
    fi = (fi + 1) % FACTS.length; say("🐮 " + FACTS[fi]);
  });

  // ---------- 封面下雪 ----------
  if (hero) {
    const cv = document.createElement("canvas");
    cv.className = "snowcv"; cv.setAttribute("aria-hidden", "true");
    hero.querySelector(".txt")?.before(cv);
    const c = cv.getContext("2d");
    let W = 0, H = 0, flakes = [], storm = 0, visible = true, raf = 0;
    const size = () => { const r = hero.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const mkF = y => ({ x: Math.random() * W, y: y ?? Math.random() * H, r: .8 + Math.random() * 2.2, v: .3 + Math.random() * .8, w: Math.random() * 6.28 });
    const target = () => (reduced ? 0 : 45) + storm * 260;
    const loop = () => {
      raf = 0;
      if (!visible || document.visibilityState !== "visible" || !$("home")?.classList.contains("on")) return;
      c.clearRect(0, 0, W, H);
      while (flakes.length < target()) flakes.push(mkF(-5));
      if (flakes.length > target() + 5) flakes.length = target();
      const sp = 1 + storm * 3.5;
      c.fillStyle = "rgba(255,255,255,.9)";
      for (const f of flakes) {
        f.y += f.v * sp; f.w += .02; f.x += Math.sin(f.w) * .4 + storm * 2.2;
        if (f.y > H + 4 || f.x > W + 10) Object.assign(f, mkF(-4), { x: storm ? Math.random() * W - 40 : Math.random() * W });
        c.beginPath(); c.arc(f.x, f.y, f.r * (1 + storm * .3), 0, 6.28); c.fill();
      }
      raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    size(); addEventListener("resize", () => { size(); kick(); });
    new IntersectionObserver(es => { visible = es[0].isIntersecting; kick(); }).observe(hero);
    document.addEventListener("visibilitychange", kick);
    addEventListener("hashchange", () => setTimeout(() => { size(); kick(); }, 50));
    if (!reduced) kick();
    // 彩蛋：連點「瑞士」7 下 → 暴風雪
    let tt = [];
    $("title")?.addEventListener("click", () => {
      const now = Date.now(); tt = tt.filter(t => now - t < 3000); tt.push(now);
      if (tt.length >= 7) {
        tt = []; storm = 1; hero.classList.add("shake"); kick();
        egg("storm"); say("❄️ 哇！暴風雪來了！快把外套穿好！");
        setTimeout(() => { storm = .4; hero.classList.remove("shake"); }, 3500);
        setTimeout(() => { storm = 0; }, 6500);
      }
    });
    // 彩蛋：按住封面 → 阿爾卑斯晚霞
    const glow = document.createElement("div"); glow.className = "glowov"; glow.setAttribute("aria-hidden", "true");
    hero.querySelector(".txt")?.before(glow);
    let lp = null, sx = 0, sy = 0;
    hero.addEventListener("pointerdown", e => {
      if (e.target.closest(".cow, #title")) return;
      sx = e.clientX; sy = e.clientY;
      lp = setTimeout(() => {
        hero.classList.add("glow"); egg("glow"); say("🌄 這是 Alpenglühen，阿爾卑斯山的晚霞！");
        setTimeout(() => hero.classList.remove("glow"), 6000);
      }, 900);
    });
    const cancel = () => { clearTimeout(lp); lp = null; };
    hero.addEventListener("pointermove", e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 12) cancel(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(t => hero.addEventListener(t, cancel));
    hero.addEventListener("contextmenu", e => e.preventDefault());
  }

  // ---------- 行李全部打勾、待辦全部完成 ----------
  const watchDone = (id, re, eggId, msg) => {
    const el = $(id); if (!el) return;
    let was = re.test(el.textContent);
    new MutationObserver(() => {
      const now = re.test(el.textContent);
      if (now && !was) { confetti("flag", 150); toast(msg, 3500); egg(eggId); }
      was = now;
    }).observe(el, { childList: true, characterData: true, subtree: true });
  };
  watchDone("progtxt", /全部準備好了/, "pack", "🧳 行李全部準備好了！可以出發囉！");
  watchDone("todostat", /都完成了/, "todo", "✅ 待辦全部完成！你太可靠了！");

  // ---------- 頁尾愛心 ----------
  const foot = document.querySelector("footer");
  if (foot) {
    foot.innerHTML = `一路平安，玩得開心 <button type="button" class="heart" id="heartbtn" aria-label="送愛心">♡</button><div id="eggline"></div>`;
    let hn = 0;
    $("heartbtn").addEventListener("click", e => {
      hn++;
      const b = e.currentTarget; b.textContent = "♥"; b.classList.remove("beat"); void b.offsetWidth; b.classList.add("beat");
      const f = document.createElement("span"); f.className = "hfloat"; f.textContent = ["❤️", "💕", "💖", "🧡", "💛"][hn % 5];
      f.style.left = `${40 + Math.random() * 20}%`; foot.appendChild(f); setTimeout(() => f.remove(), 1200);
      if (hn === 10) { confetti("heart", 120); toast("💕 全家的愛心收到了！", 3000); egg("love"); }
    });
  }
  const drawEggLine = () => {
    const el = $("eggline"); if (!el) return;
    el.innerHTML = found.size ? `<button type="button" class="eggbtn" data-eggs>🥚 彩蛋收集 ${found.size}/${EGGS.length}</button>` : `<small class="egghint">這個網站藏了 ${EGGS.length} 個彩蛋，找找看 🐮</small>`;
  };
  drawEggLine();
  document.addEventListener("click", e => {
    if (e.target.closest("[data-eggs]")) {
      window.PLAN?.openSheet(`<h3>🥚 彩蛋收集冊（${found.size}/${EGGS.length}）</h3><ul class="eggs">${EGGS.map(x => found.has(x.id)
        ? `<li class="got"><span>✅</span><b>${esc(x.n)}</b></li>` : `<li><span>❓</span><small>提示：${esc(x.hint)}</small></li>`).join("")}</ul>
        ${found.size === EGGS.length ? `<p class="note">👑 全部找到了！小牛戴上皇冠了。</p>` : ""}`);
    }
    if (e.target.closest("[data-tour]")) { e.preventDefault(); tour.start(); }
    if (e.target.closest("[data-fact]")) { fi = (fi + 1) % FACTS.length; const p = $("factp"); if (p) { p.textContent = FACTS[fi]; p.classList.remove("pop"); void p.offsetWidth; p.classList.add("pop"); } }
  });

  // ---------- 小牛冷知識卡片 ----------
  const tools = document.querySelector("#homebody .tools");
  if (tools) tools.insertAdjacentHTML("afterend", `<div class="box factbox"><div class="fh"><span class="fcow">${COW}</span><div><b>小牛冷知識</b><p id="factp">${esc(FACTS[fi])}</p></div></div><button type="button" class="lnk" data-fact>再一則 ›</button></div>`);

  // ---------- 特別日子的驚喜 ----------
  {
    const tk = tKey(), seen = store.get("swiss27-surp", {});
    const once = (k, fn) => { if (seen[k]) return; seen[k] = 1; store.set("swiss27-surp", seen); setTimeout(fn, 1200); };
    const dl = Math.round((parse(T.depart || T.start) - parse(tk)) / 864e5);
    if ([100, 60, 30, 14, 7, 3, 2, 1].includes(dl)) once("c" + dl, () => { confetti("flag", 120); toast(`🎉 還有 ${dl} 天就出發！`, 3500); });
    if (tk === T.depart) once(tk, () => { hero?.classList.add("plane"); toast("✈️ 一路順風！我們瑞士見！", 4000); setTimeout(() => hero?.classList.remove("plane"), 6000); });
    if (tk === "2027-02-04") once(tk, () => { confetti("paper", 200); toast("🎭 Fasnacht 嘉年華快樂！", 3500); });
    if (tk === "2027-02-14") once(tk, () => { confetti("heart", 140); toast("💕 情人節快樂！謝謝一起旅行的家人", 4000); });
    if (tk === T.end) once(tk, () => toast("🏠 最後一天了，謝謝這趟美好的旅程 ❤️", 4500));
  }

  // ============================================================
  //  使用教學（一步一步帶著看）
  // ============================================================
  const tour = (() => {
    let i = 0, root = null, spot = null, bub = null, clean = null, typing = null, busy = false;
    const demoCk = () => {
      const box = $("plancard"); if (!box || box.innerHTML.trim()) return null;
      box.innerHTML = `<div class="box ck demo"><div class="ckh"><span class="ckemo">⏰</span><div><b>再 25 分鐘：圖恩湖冬季遊船</b><small>14:10・Interlaken West → Spiez</small></div></div><p>一切順利嗎？</p><div class="two"><button type="button" class="btn" tabindex="-1">👍 順利，照計畫</button><button type="button" class="btn ghost" tabindex="-1">有狀況要改</button></div><span class="demotag">示範</span></div>`;
      return () => { box.innerHTML = ""; };
    };
    const demoWx = () => {
      const box = $("wxalert"); if (!box || box.innerHTML.trim()) return null;
      box.innerHTML = `<div class="box wxal demo"><div class="ckh"><span class="ckemo">🌨️</span><div><b>一小時後天氣會變差</b><small>Rigi Kulm 約 14:00 起開始下雪，氣溫 -4°C。</small></div></div><p>山上的纜車和登山火車可能停駛，早一點下山比較保險。</p><span class="demotag">示範</span></div>`;
      return () => { box.innerHTML = ""; };
    };
    const demoHere = () => {
      const box = $("herecard"); if (!box || box.innerHTML.trim()) return null;
      const sp = (T.spots || [])[0]; if (!sp) return null;
      box.innerHTML = `<div class="box here demo"><div class="hh"><span class="emo bob">${sp.emo}</span><div><small>📍 你在這裡・定位確認</small><b>${esc(sp.n)}</b></div></div>
        <div class="htabs"><button type="button" class="on" tabindex="-1">🎯 推薦做<small>${sp.do.length}</small></button><button type="button" tabindex="-1">🍴 推薦吃<small>${sp.eat.length}</small></button><button type="button" tabindex="-1">🎁 伴手禮<small>${sp.buy.length}</small></button></div>
        <div class="hlist">${sp.do.slice(0, 2).map(e => `<span class="hitem"><span><b>${esc(e.t)}</b><small>${esc(e.d.slice(0, 30))}…</small></span><i>›</i></span>`).join("")}</div><span class="demotag">示範</span></div>`;
      return () => { box.innerHTML = ""; };
    };
    // 行程頁：全部收起來時（例如旅行結束後）先展開一天來示範，離開這一步再收起
    const demoDay = sel => () => {
      const X = window.DAYS; if (!X || [...document.querySelectorAll(sel)].some(e => e.offsetParent)) return null;
      const d = T.days.find(x => x.items.some(it => it.ride))?.date; if (!d || X.isOpen(d)) return null;
      X.open(d); return () => X.shut(d);
    };
    const STEPS = [
      { page: "home", sel: "#hero", text: "嗨！我是瑞士小牛 Mooh 🐮 這是我們全家的瑞士旅行網站。我帶你花一分鐘逛一圈！", block: "start" },
      { page: "home", sel: "#herocow", text: "這是我！摸摸我會說冷知識。網站裡還藏了 8 個彩蛋，有空找找看 🥚" },
      { page: "home", sel: "#plancard .ck", demo: demoCk, text: "旅行的時候，每天早上和每個行程前 30 分鐘，這裡會問你「照計畫走嗎？」。有狀況就按「有狀況要改」，我會幫你重排行程、重查火車。" },
      { page: "home", sel: "#wxalert .wxal", demo: demoWx, text: "如果一小時後天氣會變差，這裡會跳出提醒，告訴你該注意什麼。" },
      { page: "home", sel: "#nextride .nextr", text: "下一段要搭的車：幾點、哪個月台、要不要另外買票。出發前會自動檢查有沒有誤點、改月台或取消。" },
      { page: "home", sel: "#herecard .here", demo: demoHere, text: "到了景點，這裡會出現推薦做什麼、吃什麼、買什麼伴手禮，點一下就有介紹和怎麼走。" },
      { page: "home", sel: "#homebody .tools", text: "旅行工具都在這裡：緊急求助、待辦、票券夾、行事曆、餐廳預約、吃喝玩買…" },
      { page: "days", sel: "#datebar", text: "「行程」頁：一開始只展開今天。點上面的日期，就會打開那一天；點每天的標題可以打開或收起。", block: "start" },
      { page: "days", sel: ".day .ticket .top", demo: demoDay(".day .ticket .top"), text: "每段交通都有一張車票卡：建議搭哪一班、月台、轉車，還有 Swiss Travel Pass 能不能免費搭。" },
      { page: "days", sel: ".day .chgbtn", demo: demoDay(".day .chgbtn"), text: "打開每一天都有這個按鈕，臨時想改行程就按它。" },
      { page: "cal", sel: "#calgrid", text: "「行事曆」一眼看完整趟旅行，點日期看那天的安排。" },
      { page: "cal", sel: "#icsbtn", text: "按這個把行程加進手機的行事曆，手機會在每天早上和行程前準時提醒你。" },
      { page: "dine", sel: "#dinerec .dcard", text: "想吃的餐廳都幫你挑好了。按「幫我訂位」，就會寫好德文或法文的訂位信，還有打電話用的念稿。" },
      { page: "home", sel: "nav.tabs", text: "最下面的按鈕可以切換頁面：首頁、行程、地圖（沒網路也能用）、記帳。點「更多」還有美食、住宿、行李、相簿、翻譯、緊急求助和票券夾。小遊戲在首頁。" },
      { page: "home", sel: "#hero", text: "就這樣，教學完成！之後想再看，到首頁「旅行工具」按「使用教學」。祝玩得開心 🎉", block: "start", end: true }
    ];
    const visibleEl = sel => [...document.querySelectorAll(sel)].find(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    const place = el => {
      const vw = innerWidth, vh = innerHeight;
      let r = el ? el.getBoundingClientRect() : null;
      if (r) {
        const p = 8, top = Math.max(6, r.top - p), bot = Math.min(vh - 6, r.bottom + p);
        Object.assign(spot.style, { left: `${Math.max(6, r.left - p)}px`, top: `${top}px`, width: `${Math.min(vw - 12, r.width + p * 2)}px`, height: `${Math.max(20, bot - top)}px`, opacity: 1 });
        r = { top, bottom: bot, left: r.left, width: r.width };
      } else Object.assign(spot.style, { left: `${vw / 2}px`, top: `${vh / 2}px`, width: "0px", height: "0px", opacity: 0 });
      const bw = Math.min(360, vw - 24); bub.style.width = `${bw}px`;
      const bh = bub.offsetHeight || 200;
      let top;
      if (!r) top = (vh - bh) / 2;
      else if (vh - r.bottom > bh + 20) top = r.bottom + 12;
      else if (r.top > bh + 20) top = r.top - bh - 12;
      else top = Math.max(12, vh - bh - 16);
      const left = r ? Math.min(vw - bw - 12, Math.max(12, r.left + r.width / 2 - bw / 2)) : (vw - bw) / 2;
      Object.assign(bub.style, { top: `${top}px`, left: `${left}px` });
    };
    const type = txt => {
      const p = bub.querySelector(".tt"); clearInterval(typing);
      if (reduced) { p.textContent = txt; return; }
      let k = 0; p.textContent = "";
      typing = setInterval(() => { k += 1; p.textContent = txt.slice(0, k); if (k >= txt.length) clearInterval(typing); }, 24);
      p.onclick = () => { clearInterval(typing); p.textContent = txt; };
    };
    const go = async n => {
      if (busy) return; busy = true;
      const my = root, gone = () => root !== my; // 等的時候按了「跳過」：後面都不用做了
      clean?.(); clean = null; i = n;
      const s = STEPS[i];
      bub.classList.remove("in");
      if (s.page && (location.hash.slice(1) || "home") !== s.page) {
        // 換頁但不多留瀏覽紀錄：教學做到一半按返回，是結束教學、回到原本的頁面
        try { history.replaceState({ ov: 1 }, "", "#" + s.page); dispatchEvent(new HashChangeEvent("hashchange")); }
        catch { location.hash = "#" + s.page; }
        await wait(380); if (gone()) return;
      }
      if (s.demo) clean = s.demo();
      await wait(50); if (gone()) return;
      const el = visibleEl(s.sel);
      if (el) { el.scrollIntoView({ block: s.block || "center", behavior: reduced ? "auto" : "smooth" }); await wait(480); if (gone()) return; }
      bub.querySelector(".tn").textContent = `${i + 1} / ${STEPS.length}`;
      bub.querySelector("[data-tprev]").hidden = i === 0;
      bub.querySelector("[data-tnext]").textContent = s.end ? "完成 🎉" : "下一步 ›";
      bub.querySelector(".tdots").innerHTML = STEPS.map((_, k) => `<i class="${k === i ? "on" : k < i ? "done" : ""}"></i>`).join("");
      place(el); type(s.text);
      requestAnimationFrame(() => { place(el); bub.classList.add("in"); });
      root._el = el;
      busy = false;
    };
    const end = done => {
      clearInterval(typing); clean?.(); clean = null; busy = false;
      root?.remove(); root = null;
      removeEventListener("resize", onRe); removeEventListener("scroll", onRe, true);
      store.set("swiss27-tour", 1);
      window.SW?.overlay?.sync(); // 退回開始教學的那一頁
      if (done) { confetti("paper", 160); chime(); }
    };
    const onRe = () => { if (root) place(root._el); };
    const start = () => {
      if (root) return;
      window.PLAN?.closeSheet?.();
      root = document.createElement("div");
      root.className = "tour"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "使用教學");
      root.innerHTML = `<div class="tspot"></div><div class="tbub"><div class="th"><span class="tcow">${COW}</span><span class="tn"></span><button type="button" class="tx" data-tskip aria-label="跳過教學">跳過</button></div>
        <p class="tt" aria-live="polite"></p><div class="tdots"></div>
        <div class="tb"><button type="button" class="btn ghost" data-tprev>‹ 上一步</button><button type="button" class="btn" data-tnext>下一步 ›</button></div></div>`;
      document.body.appendChild(root);
      spot = root.querySelector(".tspot"); bub = root.querySelector(".tbub");
      root.addEventListener("click", e => {
        if (e.target.closest("[data-tskip]")) end(false);
        else if (e.target.closest("[data-tprev]")) go(Math.max(0, i - 1));
        else if (e.target.closest("[data-tnext]")) { if (STEPS[i].end) end(true); else go(i + 1); }
      });
      addEventListener("resize", onRe); addEventListener("scroll", onRe, true);
      window.SW?.overlay?.sync();
      go(0);
    };
    window.SW?.overlay?.add({ on: () => !!root, close: () => end(false), sticky: true });
    return { start };
  })();
  window.TOUR = tour;
  // 第一次打開自動開始
  if (!store.get("swiss27-tour", 0)) setTimeout(() => { if ((location.hash.slice(1) || "home") === "home" && !document.querySelector(".sheet:not([hidden])")) tour.start(); }, 1500);

  window.FUN = { confetti, egg, moo, yodel };
}
