// 具身智能人形机器人知识平台 · 动效引擎（首页粒子 / 数字滚动 / 滚动显现 / 欢迎动画）
// 性能原则：粒子数按屏幕面积与设备能力分档；切后台或英雄区滚出视野时停跑；
// 系统“减弱动效”或设置里选“精简动效”时不跑粒子与入场动画。

const reducedSystem = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const storeFx = () => {
  try { const s = JSON.parse(localStorage.getItem('eihk-public-v1') || '{}'); return s.fx || 'full'; } catch (e) { return 'full'; }
};
export const fxReduced = () => storeFx() === 'reduced' || reducedSystem();
export const fxOn = () => !fxReduced();

/* ---------------- 首页粒子（星座连线） ---------------- */
export function initHeroFx(canvas) {
  if (!canvas) return null;
  const state = { raf: 0, running: false, dots: [], mouse: null, visible: true, w: 0, h: 0 };
  window.__heroFx = state;
  if (fxReduced()) { state.count = 0; return state; }

  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  // 能力分档：低端机减半，手机再减
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  const lowEnd = cores <= 4 || mem <= 4;
  const isMobile = Math.min(window.innerWidth, window.innerHeight) < 720 || ('ontouchstart' in window && window.innerWidth < 900);

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    state.w = Math.max(320, rect.width);
    state.h = Math.max(240, rect.height);
    canvas.width = Math.round(state.w * dpr);
    canvas.height = Math.round(state.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const area = state.w * state.h;
    let n = Math.round(Math.min(95, Math.max(26, area / 15000)));
    if (lowEnd) n = Math.round(n * 0.55);
    if (isMobile) n = Math.min(n, 42);
    state.count = n;
    state.dots = Array.from({ length: n }, () => ({
      x: Math.random() * state.w,
      y: Math.random() * state.h,
      vx: (Math.random() - 0.5) * 0.28,
      vy: (Math.random() - 0.5) * 0.28,
      r: Math.random() * 1.6 + 0.7,
      hub: Math.random() < 0.14,
    }));
  }
  function step() {
    if (!state.running) return;
    ctx.clearRect(0, 0, state.w, state.h);
    const dots = state.dots;
    for (const d of dots) {
      d.x += d.vx; d.y += d.vy;
      if (d.x < -8) d.x = state.w + 8; if (d.x > state.w + 8) d.x = -8;
      if (d.y < -8) d.y = state.h + 8; if (d.y > state.h + 8) d.y = -8;
      if (state.mouse) {
        const dx = d.x - state.mouse.x, dy = d.y - state.mouse.y;
        const dist2 = dx * dx + dy * dy;
        if (dist2 < 120 * 120 && dist2 > 0.01) {
          const dist = Math.sqrt(dist2);
          const f = (120 - dist) / 120 * 0.35;
          d.x += (dx / dist) * f; d.y += (dy / dist) * f;
        }
      }
    }
    // 连线
    for (let i = 0; i < dots.length; i++) {
      for (let j = i + 1; j < dots.length; j++) {
        const a = dots[i], b = dots[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 115 * 115) {
          const alpha = (1 - Math.sqrt(d2) / 115) * 0.16;
          ctx.strokeStyle = `rgba(103, 232, 249, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    // 点
    for (const d of dots) {
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = d.hub ? 'rgba(139, 124, 255, .95)' : 'rgba(103, 232, 249, .8)';
      ctx.fill();
      if (d.hub) {
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r + 4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(139, 124, 255, .14)';
        ctx.fill();
      }
    }
    state.raf = requestAnimationFrame(step);
  }
  function start() {
    if (state.running || fxReduced()) return;
    state.running = true;
    state.raf = requestAnimationFrame(step);
  }
  function stop() {
    state.running = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }
  state.start = start; state.stop = stop;
  state.destroy = () => {
    stop();
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', onResize);
    if (io) io.disconnect();
    canvas.parentElement.removeEventListener('pointermove', onMove);
    canvas.parentElement.removeEventListener('pointerleave', onLeave);
    window.__heroFx = null;
  };
  function onVis() { if (document.hidden) stop(); else if (state.visible) start(); }
  let rsT = 0;
  function onResize() { clearTimeout(rsT); rsT = setTimeout(() => { resize(); }, 180); }
  function onMove(e) {
    const rect = canvas.getBoundingClientRect();
    state.mouse = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function onLeave() { state.mouse = null; }
  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver((entries) => {
      state.visible = entries[0] && entries[0].isIntersecting;
      if (state.visible) start(); else stop();
    }, { threshold: 0.05 });
    io.observe(canvas.parentElement);
  }
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('resize', onResize);
  if (!isMobile) {
    canvas.parentElement.addEventListener('pointermove', onMove);
    canvas.parentElement.addEventListener('pointerleave', onLeave);
  }
  resize();
  if (state.visible !== false) start();
  return state;
}

/* ---------------- 数字滚动 ---------------- */
export function countUp(el, target, duration = 1100) {
  if (!el) return;
  if (fxReduced()) { el.textContent = String(target); return; }
  const t0 = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = String(Math.round(target * eased));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------------- 滚动显现 ---------------- */
export function initReveal(root) {
  if (!root || fxReduced()) {
    root && root.querySelectorAll('.reveal').forEach(el => el.classList.add('in'));
    return;
  }
  if (!('IntersectionObserver' in window)) {
    root.querySelectorAll('.reveal').forEach(el => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }
  }, { threshold: 0.12 });
  root.querySelectorAll('.reveal').forEach(el => io.observe(el));
}

/* ---------------- 欢迎动画 ---------------- */
const BOOT_LINES = [
  ['> 正在加载关节模型', 'ok'],
  ['> 校准传感器 · 激光雷达 · IMU', 'ok'],
  ['> 连接云端 · 同步学习进度', 'ok'],
  ['> 系统就绪 — 欢迎回来', 'ok'],
];
export function runWelcome() {
  const ov = document.getElementById('welcome');
  if (!ov) return Promise.resolve(false);
  const done = () => {
    try { sessionStorage.setItem('eihk-welcome-v1', '1'); } catch (e) {}
    document.documentElement.classList.remove('welcome-first');
    ov.classList.add('leaving');
    setTimeout(() => { ov.style.display = 'none'; ov.setAttribute('aria-hidden', 'true'); window.__welcomeGoneAt = Math.round(performance.now() - (window.__t0 || 0)); }, 480);
    window.__welcomeDone = true;
  };
  // 不是首次访问，或精简动效：直接跳过
  let first = false;
  try { first = !sessionStorage.getItem('eihk-welcome-v1'); } catch (e) { first = true; }
  if (!first || fxReduced()) { done(); return Promise.resolve(false); }
  ov.setAttribute('aria-hidden', 'false');
  window.__welcomeDone = false;
  const boot = document.getElementById('welcome-boot');
  const bar = document.getElementById('welcome-bar');
  const skip = document.getElementById('welcome-skip');
  let finished = false;
  let timers = [];
  const finish = () => { if (finished) return; finished = true; timers.forEach(clearTimeout); done(); };
  skip.addEventListener('click', finish, { once: true });
  ov.addEventListener('click', (e) => { if (e.target === ov) finish(); });
  document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { finish(); document.removeEventListener('keydown', esc); } });
  // 逐行打印启动日志 + 进度条
  BOOT_LINES.forEach(([text, cls], i) => {
    timers.push(setTimeout(() => {
      if (finished) return;
      const div = document.createElement('div');
      div.textContent = text;
      if (cls) div.classList.add(cls);
      boot.appendChild(div);
      if (bar) bar.style.width = Math.round(((i + 1) / BOOT_LINES.length) * 100) + '%';
    }, 320 + i * 380));
  });
  timers.push(setTimeout(finish, 320 + BOOT_LINES.length * 380 + 420));
  return new Promise((res) => { const check = setInterval(() => { if (finished) { clearInterval(check); res(true); } }, 120); });
}
