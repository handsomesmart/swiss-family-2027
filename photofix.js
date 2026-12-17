// ============================================================
//  AI 修圖（相簿頁）：選一張照片 → 自動調亮度、色彩、清晰度 → 存回手機
//  在 Claude 裡打開時：Claude 看照片決定怎麼調（人像護膚色、風景加天空藍）
//  在一般瀏覽器（GitHub Pages）：手機自己分析照片自動修
//  照片只在這支手機上處理，不會上傳到雲端相簿。
// ============================================================
{
  const S = window.SW || {};
  const $ = id => document.getElementById(id);
  const esc = S.esc || (s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const IN_CLAUDE = !!window.claude?.use;
  const sampleP = S.sampleP || (IN_CLAUDE ? window.claude.use("sample").catch(() => null) : Promise.resolve(null));
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const num = (v, a, b) => (typeof v === "number" && isFinite(v) ? clamp(v, a, b) : 0);

  // 可以調的項目與範圍（Claude 回傳的數字也會被限制在這裡面）
  const RANGE = {
    exposure: [-1, 1], contrast: [-1, 1], highlights: [-1, 1], shadows: [-1, 1],
    warmth: [-1, 1], tint: [-1, 1], saturation: [-1, 1], vibrance: [-1, 1],
    sharpen: [0, 1], vignette: [0, 1], straighten: [-8, 8]
  };
  const STYLES = {
    natural: { n: "自然", hint: "自然、真實，只修正缺點，不要像濾鏡", add: {} },
    vivid: { n: "鮮明", hint: "色彩鮮明、有層次，適合藍天雪山與湖景", add: { vibrance: .25, contrast: .12, sharpen: .1 } },
    warm: { n: "溫暖", hint: "溫暖柔和，像傍晚的陽光，人像膚色好看", add: { warmth: .25, highlights: -.1, contrast: -.05 } },
    fresh: { n: "清爽", hint: "明亮清爽、偏冷一點，適合雪景", add: { exposure: .15, warmth: -.15, shadows: .15 } },
    bw: { n: "黑白", hint: "有質感的黑白照片", add: { contrast: .2, sharpen: .1 }, mono: true }
  };

  // ---------- 讀照片（照手機拍的方向轉正） ----------
  const loadBitmap = async file => {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch { return await createImageBitmap(file); }
  };
  const toCanvas = (bmp, maxSide) => {
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  };

  // ---------- 手機自己分析：黑白點、白平衡、亮度、飽和度 ----------
  const analyze = c => {
    const s = toCanvas(c, 320), d = s.getContext("2d").getImageData(0, 0, s.width, s.height).data;
    const hist = new Uint32Array(256);
    let sr = 0, sg = 0, sb = 0, nGray = 0, sat = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const l = (r * 77 + g * 150 + b * 29) >> 8;
      hist[l]++; n++;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      sat += mx ? (mx - mn) / mx : 0;
      // 白平衡只看中間亮度、不太鮮豔的像素（避開藍天與草地）
      if (l > 40 && l < 230 && mx - mn < 60) { sr += r; sg += g; sb += b; nGray++; }
    }
    const pct = p => { let acc = 0; const t = n * p; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= t) return v; } return 255; };
    const lo = pct(.005), hi = pct(.995), mid = pct(.5);
    // 黑白點：只拉一部分，避免太硬
    const black = clamp(lo * .7, 0, 40) / 255, white = clamp(255 - (255 - hi) * .7, 200, 255) / 255;
    let gains = [1, 1, 1];
    if (nGray > n * .03) {
      const m = (sr + sg + sb) / 3 / nGray;
      // 只修一半，保留雪地的藍、夕陽的橘
      gains = [sr, sg, sb].map(v => clamp(1 + (m / (v / nGray) - 1) * .5, .85, 1.15));
    }
    const midN = (mid / 255 - black) / (white - black);
    const exposure = clamp((.46 - midN) * 1.6, -.5, .6);
    const meanSat = sat / n;
    return {
      base: { black, white, gains },
      auto: {
        exposure, contrast: .1, highlights: hi > 245 ? -.25 : -.1, shadows: lo < 12 ? .25 : .1,
        warmth: 0, tint: 0, saturation: 0, vibrance: clamp((.38 - meanSat) * 1.2, 0, .35),
        sharpen: .25, vignette: .08, straighten: 0
      }
    };
  };

  // ---------- 修圖：每個像素依參數調整 ----------
  const render = (src, base, p, k, mono) => {
    const P = {};
    for (const key in RANGE) P[key] = num(p[key], ...RANGE[key]) * k;
    const kb = Math.min(1, k);
    const black = base.black * kb, white = 1 - (1 - base.white) * kb;
    const W = src.width, H = src.height;
    const out = document.createElement("canvas");
    out.width = W; out.height = H;
    const ctx = out.getContext("2d");
    // 拉正：旋轉並放大到剛好填滿
    if (Math.abs(P.straighten) > .05) {
      const a = P.straighten * Math.PI / 180, ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a));
      const z = Math.max((W * ca + H * sa) / W, (W * sa + H * ca) / H);
      ctx.translate(W / 2, H / 2); ctx.rotate(a); ctx.scale(z, z);
      ctx.drawImage(src, -W / 2, -H / 2);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else ctx.drawImage(src, 0, 0);
    const img = ctx.getImageData(0, 0, W, H), d = img.data;

    // 色調曲線 LUT（三個顏色各一個，含白平衡）
    const warm = P.warmth * .12, tint = P.tint * .08;
    const g = base.gains.map(v => 1 + (v - 1) * kb);
    const gain = [g[0] * (1 + warm), g[1] * (1 - tint), g[2] * (1 - warm)];
    const gamma = Math.pow(2, -P.exposure);
    const luts = gain.map(gc => {
      const L = new Uint8ClampedArray(256);
      for (let v = 0; v < 256; v++) {
        let x = clamp((v / 255 * gc - black) / (white - black), 0, 1);
        x = Math.pow(x, gamma);
        x += P.shadows * .5 * x * (1 - x) * (1 - x) * 2.5;
        x += P.highlights * .5 * x * x * (1 - x) * 2.5;
        x = clamp(x, 0, 1);
        const sCurve = x * x * (3 - 2 * x);
        x += P.contrast * (P.contrast >= 0 ? .6 : .4) * (sCurve - x);
        L[v] = Math.round(clamp(x, 0, 1) * 255);
      }
      return L;
    });
    const [LR, LG, LB] = luts;
    const sat = 1 + P.saturation, vib = P.vibrance;
    const lum = new Float32Array(W * H);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      let r = LR[d[i]], gg = LG[d[i + 1]], b = LB[d[i + 2]];
      const l = r * .299 + gg * .587 + b * .114;
      if (mono) { r = gg = b = l; }
      else {
        const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
        // 膚色（偏橘、不太鮮豔）少加一點鮮豔度，人看起來才自然
        const skin = r > gg && gg > b && r - b > 20 && r - b < 130 && r > 90 ? .4 : 1;
        const f = sat * (1 + vib * (1 - (mx - mn) / 255) * skin);
        r = l + (r - l) * f; gg = l + (gg - l) * f; b = l + (b - l) * f;
      }
      d[i] = r; d[i + 1] = gg; d[i + 2] = b;
      lum[j] = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114;
    }

    // 銳利化（只加在亮度上，不會出現彩色雜邊）＋ 暗角
    const amt = P.sharpen * 1.2, vig = P.vignette * .45;
    if (amt > .01 || vig > .01) {
      let blur = null;
      if (amt > .01) {
        const rad = Math.max(1, Math.round(Math.max(W, H) / 1500));
        const tmp = new Float32Array(W * H); blur = new Float32Array(W * H);
        const span = rad * 2 + 1;
        for (let y = 0; y < H; y++) {
          const o = y * W; let acc = 0;
          for (let x = -rad; x <= rad; x++) acc += lum[o + clamp(x, 0, W - 1)];
          for (let x = 0; x < W; x++) { tmp[o + x] = acc / span; acc += lum[o + Math.min(W - 1, x + rad + 1)] - lum[o + Math.max(0, x - rad)]; }
        }
        for (let x = 0; x < W; x++) {
          let acc = 0;
          for (let y = -rad; y <= rad; y++) acc += tmp[clamp(y, 0, H - 1) * W + x];
          for (let y = 0; y < H; y++) { blur[y * W + x] = acc / span; acc += tmp[Math.min(H - 1, y + rad + 1) * W + x] - tmp[Math.max(0, y - rad) * W + x]; }
        }
      }
      const cx = W / 2, cy = H / 2, rr = 1 / (cx * cx + cy * cy);
      for (let y = 0, j = 0; y < H; y++) {
        const dy = (y - cy) * (y - cy);
        for (let x = 0; x < W; x++, j++) {
          const i = j * 4;
          let add = blur ? clamp((lum[j] - blur[j]) * amt, -40, 40) : 0;
          let m = 1;
          if (vig > .01) { const t = ((x - cx) * (x - cx) + dy) * rr; m = 1 - vig * t * t; }
          d[i] = (d[i] + add) * m; d[i + 1] = (d[i + 1] + add) * m; d[i + 2] = (d[i + 2] + add) * m;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return out;
  };

  // ---------- 請 Claude 看照片決定怎麼調 ----------
  const askClaude = async (s, previewCanvas, style) => {
    const blob = await new Promise(r => previewCanvas.toBlob(r, "image/jpeg", .85));
    const keys = Object.keys(RANGE).map(k => `"${k}"`).join(", ");
    return s.json(
      `你是專業的旅遊攝影修圖師。這張是家人在瑞士旅行拍的照片（已經自動修正過黑白點和白平衡）。` +
      `請看照片內容，決定還要怎麼調整，讓人物或風景更好看，風格：${STYLES[style].hint}。\n` +
      `原則：人像要膚色自然紅潤、臉部亮一點、不要過度銳利；風景可以讓天空更藍、雪更白、山和湖更有層次；逆光就拉亮暗部、壓亮部；地平線歪了用 straighten 拉正（正數是逆時針轉）。寧可少調，不要做成假假的濾鏡。\n` +
      `只回傳 JSON：{"subject":"照片主角，例如：三個人在雪山前合照","look":"一句話說修完的感覺","notes":["用一句話說調了什麼，最多 4 條，給長輩看得懂"],"params":{${keys} 各一個數字}}\n` +
      `params 範圍：sharpen 和 vignette 是 0 到 1，straighten 是 -8 到 8（度），其他都是 -1 到 1，0 表示不調。一般照片的數字多半在 ±0.3 以內。`,
      { images: [blob] });
  };

  // ---------- 畫面 ----------
  const FX = { file: null, bmp: null, prev: null, base: null, params: null, style: "natural", k: 1, busy: false, info: null, out: null, outUrl: null, origUrl: null, by: "" };

  const drawPreview = () => {
    if (!FX.prev) return;
    const st = STYLES[FX.style];
    const c = render(FX.prev, FX.base, FX.params, FX.k, st.mono);
    FX.out = c;
    const img = $("fximg");
    c.toBlob(b => {
      if (FX.outUrl) URL.revokeObjectURL(FX.outUrl);
      FX.outUrl = URL.createObjectURL(b);
      if (!img.dataset.hold) img.src = FX.outUrl;
    }, "image/jpeg", .9);
  };

  const draw = () => {
    const box = $("fxout");
    if (!FX.file) { box.innerHTML = ""; return; }
    if (FX.busy) {
      box.innerHTML = `<div class="res"><img src="${FX.origUrl}" alt="選的照片"><span class="wait">${esc(FX.busy)}</span></div>`;
      return;
    }
    const i = FX.info;
    box.innerHTML = `<div class="fxwrap">
        <img id="fximg" alt="修好的照片" draggable="false">
        <span class="fxbadge" id="fxbadge">修好的</span>
      </div>
      <button type="button" class="btn ghost fxhold" id="fxhold">按住不放看原圖</button>
      ${i ? `<div class="res">
        ${i.subject ? `<div class="main" style="font-size:18px">${esc(i.subject)}</div>` : ""}
        ${i.look ? `<div class="sub">${esc(i.look)}</div>` : ""}
        ${i.notes?.length ? `<ul class="fxnotes">${i.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      </div>` : ""}
      <p class="note">${esc(FX.by)}</p>
      <h3 class="fxh">風格</h3>
      <div class="fxstyles">${Object.entries(STYLES).map(([k, v]) => `<button type="button" class="${k === FX.style ? "on" : ""}" data-fxs="${k}">${v.n}</button>`).join("")}</div>
      <h3 class="fxh">修圖強度</h3>
      <input type="range" id="fxk" min="0" max="1.5" step="0.05" value="${FX.k}" aria-label="修圖強度">
      <div class="fxscale"><span>原圖</span><span>剛好</span><span>加強</span></div>
      <button type="button" class="btn big" id="fxsave">存到手機</button>
      <p class="note">iPhone 按「存到手機」後選「儲存影像」，就會放進照片 App；想放雲端相簿，再到上面的紅色按鈕上傳。</p>
      <label class="btn ghost" for="fxpick" style="width:100%;margin-top:10px">換一張照片</label>`;
    drawPreview();
  };

  const process = async () => {
    const s = await sampleP;
    const lim = s ? await s.limits?.().catch(() => null) : null;
    const st = STYLES[FX.style];
    const mix = p => { const o = { ...p }; for (const k in st.add) o[k] = (o[k] || 0) + st.add[k]; return o; };
    FX.info = null;
    if (s && lim?.images) {
      FX.busy = "Claude 正在看照片、想怎麼修…"; draw();
      try {
        const neutral = render(toCanvas(FX.prev, 1024), FX.base, {}, 1, false);
        const r = await askClaude(s, neutral, FX.style);
        FX.params = r?.params && typeof r.params === "object" ? r.params : mix(FX.auto);
        FX.info = { subject: r?.subject, look: r?.look, notes: Array.isArray(r?.notes) ? r.notes.slice(0, 4) : [] };
        FX.by = "Claude 看過照片後決定的調整，可以用下面的強度微調。";
      } catch (e) {
        FX.params = mix(FX.auto);
        FX.by = e?.code === "rate_limited" ? "Claude 次數暫時用完了，先用手機自動修圖。" : "這次 Claude 沒有回應，先用手機自動修圖。";
      }
    } else {
      FX.params = mix(FX.auto);
      FX.by = "手機自動分析照片的亮度和色彩後修的。在 Claude App 裡打開這個網站，會改由 Claude 看照片幫你修。";
    }
    FX.busy = false; draw();
  };

  const pick = async input => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    FX.file = file; FX.k = 1;
    if (FX.origUrl) URL.revokeObjectURL(FX.origUrl);
    FX.origUrl = URL.createObjectURL(file);
    FX.busy = "讀取照片中…"; draw();
    try {
      FX.bmp = await loadBitmap(file);
      FX.prev = toCanvas(FX.bmp, 1280);
      const a = analyze(FX.prev);
      FX.base = a.base; FX.auto = a.auto;
      await process();
    } catch {
      FX.file = null; FX.busy = false;
      $("fxout").innerHTML = `<p class="err">這張照片打不開。iPhone 的 HEIC 照片如果不行，請先在照片 App 裡「拷貝」再選一次，或換一張。</p>`;
    }
  };

  const save = async btn => {
    if (!FX.bmp) return;
    btn.disabled = true; btn.textContent = "處理原尺寸照片中…";
    await new Promise(r => setTimeout(r, 30));
    try {
      const full = render(toCanvas(FX.bmp, 4096), FX.base, FX.params, FX.k, STYLES[FX.style].mono);
      const blob = await new Promise(r => full.toBlob(r, "image/jpeg", .92));
      const name = (FX.file.name || "photo").replace(/\.[^.]+$/, "") + "-修圖.jpg";
      const file = new File([blob], name, { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: "修好的照片" }); return; } catch (err) { if (err?.name === "AbortError") return; }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60e3);
    } catch {
      alert("照片太大，手機處理不來。請換一張或稍後再試。");
    } finally { btn.disabled = false; btn.textContent = "存到手機"; }
  };

  const box = $("fxout");
  if (box) {
    $("fxpick").addEventListener("change", e => pick(e.target));
    $("fxcam").addEventListener("change", e => pick(e.target));
    let t = 0;
    box.addEventListener("input", e => {
      if (e.target.id !== "fxk") return;
      FX.k = +e.target.value;
      clearTimeout(t); t = setTimeout(drawPreview, 60);
    });
    box.addEventListener("click", e => {
      const b = e.target.closest("[data-fxs]");
      if (b && !FX.busy) { FX.style = b.dataset.fxs; process(); return; }
      if (e.target.id === "fxsave") save(e.target);
    });
    const hold = on => {
      const img = $("fximg"); if (!img) return;
      if (on) { img.dataset.hold = "1"; img.src = FX.origUrl; $("fxbadge").textContent = "原圖"; }
      else { delete img.dataset.hold; if (FX.outUrl) img.src = FX.outUrl; $("fxbadge").textContent = "修好的"; }
    };
    box.addEventListener("pointerdown", e => { if (e.target.id === "fxhold" || e.target.id === "fximg") { e.preventDefault(); hold(true); } });
    ["pointerup", "pointercancel", "pointerleave"].forEach(ev => box.addEventListener(ev, e => { if (e.target.id === "fxhold" || e.target.id === "fximg") hold(false); }));
    box.addEventListener("contextmenu", e => { if (e.target.id === "fxhold" || e.target.id === "fximg") e.preventDefault(); });
  }
}
