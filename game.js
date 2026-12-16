// ============================================================
//  小遊戲：飛行傘大冒險（不用網路）
//  按住畫面往上飛，放開慢慢往下滑；避開山和小鳥，吃巧克力和雪絨花加分。
// ============================================================
{
  const $ = id => document.getElementById(id);
  const cv = $("gcv"), ctx = cv.getContext("2d");
  const BEST = "swiss27-game-best";
  const getBest = () => { try { return +localStorage.getItem(BEST) || 0; } catch { return 0; } };
  let W = 360, H = 480, dpr = 1;

  const resize = () => {
    const r = cv.parentElement.getBoundingClientRect();
    W = Math.max(280, Math.floor(r.width));
    H = Math.max(320, Math.min(Math.floor(window.innerHeight * 0.62), 600));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr;
    cv.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!running) frame(0);
  };

  // ---------- 狀態 ----------
  let running = false, over = false, hold = false, last = 0, raf = 0;
  let g; // 一局的資料
  const rnd = (a, b) => a + Math.random() * (b - a);
  const reset = () => {
    g = {
      x: 0, speed: 150, t: 0, y: H * 0.35, vy: 0, lives: 3, hurt: 0, score: 0, bonus: 0,
      ph: [rnd(0, 6), rnd(0, 6), rnd(0, 6), rnd(0, 6)],
      birds: [], items: [], pops: [], nextBird: 2.5, nextItem: 1.2
    };
  };

  // 山的高度：幾條正弦波疊起來，越飛越陡
  const ground = wx => {
    const k = Math.min(1, wx / 9000), p = g.ph;
    const h = 0.2 + 0.08 * Math.sin(wx * 0.004 + p[0]) + (0.07 + 0.1 * k) * Math.sin(wx * 0.0093 + p[1])
      + (0.03 + 0.06 * k) * Math.sin(wx * 0.021 + p[2]) + 0.05 * k * Math.sin(wx * 0.047 + p[3]);
    return H * (1 - Math.max(0.08, Math.min(0.62, h)));
  };
  const PX = () => W * 0.28;
  const CLOUD = 34; // 雷雨雲的下緣

  // ---------- 更新 ----------
  const step = dt => {
    g.t += dt;
    g.speed = Math.min(340, 150 + g.t * 4);
    g.x += g.speed * dt;
    g.vy += (hold ? -540 : 250) * dt;
    g.vy = Math.max(-230, Math.min(170, g.vy));
    g.y += g.vy * dt;
    g.hurt = Math.max(0, g.hurt - dt);

    // 小鳥
    if ((g.nextBird -= dt) <= 0) {
      g.nextBird = rnd(Math.max(0.9, 2.6 - g.t / 40), Math.max(1.6, 4 - g.t / 30));
      const gx = g.x + W + 30, top = CLOUD + 50, bot = ground(gx) - 60;
      if (bot > top) g.birds.push({ wx: gx, y: rnd(top, bot), a: rnd(0, 6), v: rnd(30, 70) });
    }
    // 巧克力、雪絨花
    if ((g.nextItem -= dt) <= 0) {
      g.nextItem = rnd(0.9, 1.8);
      const gx = g.x + W + 20, gy = ground(gx);
      g.items.push({ wx: gx, y: rnd(CLOUD + 60, gy - 40), kind: Math.random() < 0.18 ? "flower" : "choc" });
    }
    const px = PX();
    for (const b of g.birds) { b.wx -= b.v * dt; b.a += dt * 6; }
    g.birds = g.birds.filter(b => b.wx - g.x > -40);
    g.items = g.items.filter(i => i.wx - g.x > -30 && !i.got);
    g.pops = g.pops.filter(p => (p.t -= dt) > 0);

    // 碰撞
    const hit = () => {
      if (g.hurt > 0) return;
      g.lives--; g.hurt = 1.6;
      navigator.vibrate?.(120);
      if (g.lives <= 0) return end();
      g.vy = -200;
      g.y = Math.min(g.y, ground(g.x + px) - 70);
    };
    // 頂端是雷雨雲：碰到會扣愛心，不能一直按著貼在上面
    if (g.y - 44 < CLOUD) { hit(); g.vy = 160; g.y = Math.max(g.y, CLOUD + 50); }
    if (g.y + 16 > ground(g.x + px) || g.y + 16 > ground(g.x + px + 14) || g.y + 16 > ground(g.x + px - 14)) hit();
    for (const b of g.birds) {
      const bx = b.wx - g.x, by = b.y + Math.sin(b.a) * 6;
      if (Math.hypot(bx - px, by - (g.y - 6)) < 22) { hit(); b.wx = -999 + g.x; }
    }
    for (const i of g.items) {
      const ix = i.wx - g.x;
      if (Math.hypot(ix - px, i.y - (g.y - 8)) < 26) {
        i.got = true;
        const v = i.kind === "flower" ? 25 : 10;
        g.bonus += v; g.pops.push({ x: ix, y: i.y, t: 0.8, v });
      }
    }
    g.score = Math.floor(g.x / 20) + g.bonus;
  };

  // ---------- 畫圖 ----------
  const far = (off, amp, base, col, seed) => {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, H);
    for (let sx = 0; sx <= W + 10; sx += 10) {
      const x = sx + off;
      ctx.lineTo(sx, H * base - amp * (Math.abs(Math.sin(x * 0.006 + seed)) * 0.7 + Math.abs(Math.sin(x * 0.017 + seed * 2)) * 0.3));
    }
    ctx.lineTo(W, H); ctx.fill();
  };
  const glider = (x, y, blink) => {
    if (blink) return;
    const tilt = Math.max(-0.25, Math.min(0.25, g ? g.vy / 600 : 0));
    ctx.save(); ctx.translate(x, y); ctx.rotate(tilt);
    // 傘
    ctx.fillStyle = "#d23a2c";
    ctx.beginPath(); ctx.ellipse(0, -34, 30, 12, 0, Math.PI, 0); ctx.lineTo(28, -33); ctx.quadraticCurveTo(0, -27, -28, -33); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillRect(-2.5, -44, 5, 13); ctx.fillRect(-7, -39.5, 14, 4.5);
    // 繩子
    ctx.strokeStyle = "rgba(40,40,60,.7)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-26, -32); ctx.lineTo(-3, -4); ctx.moveTo(26, -32); ctx.lineTo(3, -4); ctx.moveTo(-10, -30); ctx.lineTo(-2, -4); ctx.moveTo(10, -30); ctx.lineTo(2, -4); ctx.stroke();
    // 人
    ctx.fillStyle = "#17324d"; ctx.fillRect(-6, -5, 12, 14);
    ctx.fillStyle = "#f4c9a1"; ctx.beginPath(); ctx.arc(0, -9, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f4b860"; ctx.beginPath(); ctx.arc(0, -11, 5, Math.PI, 0); ctx.fill();
    ctx.restore();
  };
  const bird = (x, y, a) => {
    const f = Math.sin(a) * 6;
    ctx.strokeStyle = "#1d2833"; ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x - 12, y - f); ctx.quadraticCurveTo(x - 5, y - 4, x, y); ctx.quadraticCurveTo(x + 5, y - 4, x + 12, y - f); ctx.stroke();
  };
  const choc = (x, y) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.2);
    ctx.fillStyle = "#f4b860"; ctx.fillRect(-12, -7, 24, 14);
    ctx.fillStyle = "#6b3a1f"; ctx.fillRect(-12, -7, 15, 14);
    ctx.strokeStyle = "#4a2612"; ctx.lineWidth = 1; ctx.strokeRect(-12, -7, 15, 14);
    ctx.beginPath(); ctx.moveTo(-4.5, -7); ctx.lineTo(-4.5, 7); ctx.moveTo(-12, 0); ctx.lineTo(3, 0); ctx.stroke();
    ctx.restore();
  };
  const flower = (x, y, t) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(t);
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "#c9d3dc"; ctx.lineWidth = 1;
    for (let k = 0; k < 6; k++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.ellipse(0, -9, 4, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = "#f4b860"; ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };

  const frame = () => {
    const x0 = g ? g.x : 0;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#9cc6ea"); sky.addColorStop(0.7, "#e8f1f8"); sky.addColorStop(1, "#fdf0e3");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,230,170,.9)"; ctx.beginPath(); ctx.arc(W * 0.8, H * 0.16, 26, 0, Math.PI * 2); ctx.fill();
    far(x0 * 0.15, H * 0.35, 0.78, "#c3cbe0", 1.3);
    far(x0 * 0.35, H * 0.3, 0.86, "#a9b3cf", 4.1);
    if (!g) return;
    // 近處的山
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let sx = 0; sx <= W + 6; sx += 6) ctx.lineTo(sx, ground(x0 + sx));
    ctx.lineTo(W, H); ctx.closePath();
    const gr = ctx.createLinearGradient(0, H * 0.4, 0, H); gr.addColorStop(0, "#5e6a90"); gr.addColorStop(1, "#33506f");
    ctx.fillStyle = gr; ctx.fill();
    // 積雪
    ctx.strokeStyle = "#f4f1ee"; ctx.lineWidth = 6; ctx.lineJoin = "round"; ctx.beginPath();
    for (let sx = 0; sx <= W + 6; sx += 6) { const y = ground(x0 + sx) + 3; sx ? ctx.lineTo(sx, y) : ctx.moveTo(sx, y); }
    ctx.stroke();
    // 小木屋（每 520 像素一間）
    for (let n = Math.floor(x0 / 520); n <= Math.floor((x0 + W) / 520); n++) {
      const hx = n * 520 + 260 - x0, hy = ground(n * 520 + 260);
      if (hy > H * 0.55) { ctx.fillStyle = "#7a4a2c"; ctx.fillRect(hx - 9, hy - 12, 18, 12); ctx.fillStyle = "#f4f1ee"; ctx.beginPath(); ctx.moveTo(hx - 12, hy - 11); ctx.lineTo(hx, hy - 21); ctx.lineTo(hx + 12, hy - 11); ctx.fill(); ctx.fillStyle = "#ffd27a"; ctx.fillRect(hx - 3, hy - 8, 5, 4); }
    }
    // 頂端的雷雨雲
    ctx.fillStyle = "#6f7a8c";
    for (let sx = -((x0 * 0.9) % 46) - 46; sx < W + 46; sx += 46) { ctx.beginPath(); ctx.arc(sx, 6, 30, 0, Math.PI * 2); ctx.arc(sx + 24, CLOUD - 14, 18, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#f4b860";
    for (let sx = -((x0 * 0.9) % 184) + 60; sx < W; sx += 184) { ctx.beginPath(); ctx.moveTo(sx, CLOUD - 6); ctx.lineTo(sx - 6, CLOUD + 6); ctx.lineTo(sx, CLOUD + 5); ctx.lineTo(sx - 4, CLOUD + 15); ctx.lineTo(sx + 6, CLOUD + 1); ctx.lineTo(sx, CLOUD + 2); ctx.fill(); }
    for (const i of g.items) i.kind === "flower" ? flower(i.wx - x0, i.y, g.t) : choc(i.wx - x0, i.y);
    for (const b of g.birds) bird(b.wx - x0, b.y + Math.sin(b.a) * 6, b.a);
    glider(PX(), g.y, g.hurt > 0 && Math.floor(g.hurt * 10) % 2 === 0);
    ctx.font = "900 18px 'Noto Sans TC',sans-serif"; ctx.textAlign = "center";
    for (const p of g.pops) { ctx.fillStyle = `rgba(210,58,44,${p.t / 0.8})`; ctx.fillText(`+${p.v}`, p.x, p.y - (0.8 - p.t) * 40); }
    // 分數列
    ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = "900 22px 'Noto Sans TC',sans-serif";
    ctx.fillText(`${g.score} 分`, 12, 28);
    ctx.textAlign = "right"; ctx.font = "20px sans-serif"; ctx.fillStyle = "#ffd0c8";
    ctx.fillText("♥".repeat(Math.max(0, g.lives)) + "♡".repeat(Math.max(0, 3 - g.lives)), W - 12, 28);
  };

  const loop = ts => {
    if (!running) return;
    const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
    step(dt);
    if (running) { frame(); raf = requestAnimationFrame(loop); }
  };

  // ---------- 開始／結束 ----------
  const start = () => {
    resize(); reset(); over = false; hold = false;
    $("gmenu").hidden = true; running = true; last = performance.now();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  };
  const end = () => {
    running = false; over = true; frame();
    const best = getBest(), nb = g.score > best;
    if (nb) try { localStorage.setItem(BEST, g.score); } catch {}
    $("gtitle").textContent = nb && best ? "新紀錄！" : "降落囉";
    $("gtext").innerHTML = `這次 <b>${g.score}</b> 分　最高 <b>${Math.max(best, g.score)}</b> 分`;
    $("gstart").textContent = "再玩一次";
    $("gbest").textContent = `最高紀錄 ${Math.max(best, g.score)} 分`;
    $("gmenu").hidden = false;
  };
  const pause = () => {
    if (!running) return;
    running = false; hold = false;
    $("gtitle").textContent = "暫停中";
    $("gtext").innerHTML = `目前 <b>${g.score}</b> 分`;
    $("gstart").textContent = "繼續";
    $("gmenu").hidden = false;
  };
  $("gstart").addEventListener("click", () => {
    if (g && !over && $("gstart").textContent === "繼續") { $("gmenu").hidden = true; running = true; last = performance.now(); raf = requestAnimationFrame(loop); }
    else start();
  });

  // 按住往上：手指、滑鼠、空白鍵都可以
  cv.addEventListener("pointerdown", e => { e.preventDefault(); hold = true; cv.setPointerCapture?.(e.pointerId); });
  const up = () => { hold = false; };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); cv.addEventListener("lostpointercapture", up);
  cv.addEventListener("contextmenu", e => e.preventDefault());
  window.addEventListener("keydown", e => { if (location.hash === "#game" && (e.code === "Space" || e.code === "ArrowUp")) { e.preventDefault(); if (running) hold = true; else if (!$("gmenu").hidden) $("gstart").click(); } });
  window.addEventListener("keyup", e => { if (e.code === "Space" || e.code === "ArrowUp") hold = false; });
  document.addEventListener("visibilitychange", () => document.hidden && pause());
  window.addEventListener("hashchange", () => { location.hash === "#game" ? resize() : pause(); });
  window.addEventListener("resize", () => location.hash === "#game" && resize());

  $("gbest").textContent = getBest() ? `最高紀錄 ${getBest()} 分` : "";
  if (location.hash === "#game") resize();
}
