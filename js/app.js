// 具身智能人形机器人知识平台 · 公开静态版 SPA
// Hash 路由 + localStorage 学习进度/收藏；账号、评论、新闻云端同步走 js/cloud.js（Supabase）
// 未填 js/cloud-config.js 时自动退回游客模式，本机数据照常可用。
import { Viewer } from './viewer.js';
import { cloud } from './cloud.js';

const D = window.SITE_DATA;
const app = document.getElementById('app');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const VIDEO_BASE = () => (((window.CLOUD_CONFIG && window.CLOUD_CONFIG.videoCdn) || D.meta.videoCdn || '').replace(/\/$/, ''));
const videoUrl = (p) => VIDEO_BASE() ? VIDEO_BASE() + '/' + p.replace(/^assets\/videos\//, '') : p;
const fmtTime = (sec) => { sec = Math.round(sec); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); };
const t2s = (t) => { const [m, s] = t.split(':').map(Number); return m * 60 + (s || 0); };

/* ---------------- 本地存储 ---------------- */
const KEY = 'eihk-public-v1';
let store = { done: {}, fav: {}, scores: {}, lang: 'zh' };
try { Object.assign(store, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
const saveStore = (skipCloud) => {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
  if (!skipCloud) cloud.syncSoon();
};
// 供 cloud.js 读写本机 store（用 getter，store 被整体替换时也不失效）
Object.defineProperty(window, '__store', { get: () => store, configurable: true });
window.__saveStore = (skipCloud) => saveStore(skipCloud);
const isFav = (id) => !!store.fav[id];
const toggleFav = (id) => { store.fav[id] = !store.fav[id]; if (!store.fav[id]) delete store.fav[id]; saveStore(); };
const markDone = (id) => { store.done[id] = true; saveStore(); };
const unmarkDone = (id) => { delete store.done[id]; saveStore(); };

/* ---------------- 界面语言（仅界面文字，内容保持中文） ---------------- */
const I18N = {
  zh: { home: '首页', courses: '课程库', robots: '认识机器人', ai: '了解 AI 大模型', news: '科技新闻', learning: '我的学习', settings: '设置', account: '我的账号', searchPh: '搜课程、机器人、大模型…', start: '开始学习', next: '下一课', markDone: '标记已学完', unmark: '取消已学完', fav: '收藏', favd: '已收藏', allCourses: '全部课程', back: '返回' },
  en: { home: 'Home', courses: 'Courses', robots: 'Robots', ai: 'AI Models', news: 'News', learning: 'My Learning', settings: 'Settings', account: 'Account', searchPh: 'Search courses, robots, models…', start: 'Start learning', next: 'Next lesson', markDone: 'Mark as done', unmark: 'Mark as not done', fav: 'Favorite', favd: 'Favorited', allCourses: 'All courses', back: 'Back' },
};
const t = (k) => (I18N[store.lang] || I18N.zh)[k] || k;
function applyLang() {
  const nav = { home: t('home'), courses: t('courses'), robots: t('robots'), ai: t('ai'), news: t('news'), learning: t('learning') };
  $$('.topnav a').forEach(a => { const k = a.dataset.nav; if (nav[k]) a.textContent = nav[k]; });
  $$('#mobile-nav a').forEach(a => {
    const map = { '#/': t('home'), '#/courses': t('courses'), '#/robots': t('robots'), '#/ai': t('ai'), '#/news': t('news'), '#/learning': t('learning'), '#/settings': t('settings'), '#/account': t('account') };
    if (map[a.getAttribute('href')]) a.textContent = map[a.getAttribute('href')];
  });
  const si = $('#top-search-input'); if (si) si.placeholder = t('searchPh');
  const ab = $('.account-btn'); if (ab) ab.textContent = cloud.user ? cloud.shortName(cloud.user) : t('account');
  document.documentElement.lang = store.lang === 'en' ? 'en' : 'zh-CN';
}

/* ---------------- 路由 ---------------- */
let currentViewer = null;
function disposeViewer() { if (currentViewer) { try { currentViewer.dispose(); } catch (e) {} currentViewer = null; } }

function route() {
  disposeViewer();
  const hash = location.hash.replace(/^#\/?/, '');
  const [path, query] = hash.split('?');
  const seg = path.split('/').filter(Boolean);
  const params = new URLSearchParams(query || '');
  window.scrollTo(0, 0);
  $('#mobile-nav').classList.remove('open');
  $('#menu-btn').setAttribute('aria-expanded', 'false');
  $$('.topnav a, #mobile-nav a').forEach(a => a.classList.remove('active'));

  let view;
  if (seg.length === 0) view = viewHome;
  else if (seg[0] === 'courses') view = viewCourses;
  else if (seg[0] === 'course' && seg[1]) view = () => viewCourse(seg[1], params.get('tab') || 'model');
  else if (seg[0] === 'reducers') view = () => viewReducers(params.get('type') || 'harmonic');
  else if (seg[0] === 'dc' && seg[1] === 'article') view = viewDcArticle;
  else if (seg[0] === 'dc' && seg[1] === 'video') view = viewDcVideo;
  else if (seg[0] === 'dc' && seg[1] === 'quiz') view = viewDcQuiz;
  else if (seg[0] === 'dc') view = viewDc;
  else if (seg[0] === 'robots' && seg[1]) view = () => viewRobot(seg[1]);
  else if (seg[0] === 'robots') view = viewRobots;
  else if (seg[0] === 'ai' && seg[1]) view = () => viewAiDetail(seg[1]);
  else if (seg[0] === 'ai') view = viewAi;
  else if (seg[0] === 'article' && seg[1]) view = () => viewArticle(seg[1]);
  else if (seg[0] === 'news' && seg[1]) view = () => viewNewsDetail(seg[1]);
  else if (seg[0] === 'news') view = viewNews;
  else if (seg[0] === 'learning') view = viewLearning;
  else if (seg[0] === 'settings') view = viewSettings;
  else if (seg[0] === 'account') view = viewAccount;
  else if (seg[0] === 'search') view = () => viewSearch(params.get('q') || '');
  else view = viewNotFound;
  view();
  const navMap = { '': 'home', courses: 'courses', course: 'courses', reducers: 'courses', dc: 'courses', robots: 'robots', ai: 'ai', article: 'ai', news: 'news', learning: 'learning', settings: null, account: null, search: null };
  const navKey = navMap[seg[0] || ''];
  if (navKey) $$('[data-nav="' + navKey + '"]').forEach(a => a.classList.add('active'));
  $$('#mobile-nav a').forEach(a => { if (a.getAttribute('href') === '#/' + (seg[0] || '') || (seg.length === 0 && a.getAttribute('href') === '#/')) a.classList.add('active'); });
}
window.addEventListener('hashchange', route);

/* ---------------- 通用组件 ---------------- */
function favBtn(id, label) {
  return `<button type="button" class="fav-btn${isFav(id) ? ' on' : ''}" data-fav="${esc(id)}" aria-label="${isFav(id) ? t('favd') : t('fav')}">${isFav(id) ? '♥' : '♡'}</button>`;
}
function courseCard(c) {
  const done = store.done[c.id];
  return `<article class="card">
    ${done ? '<span class="done-mark">✓ 已学完</span>' : ''}
    ${favBtn('course:' + c.id)}
    <a href="#/course/${c.id}" style="display:block;color:inherit">
      <img class="cover" src="${esc(c.cover)}" alt="${esc(c.title)} 课程封面" loading="lazy" onerror="this.style.visibility='hidden'">
      <div class="c-body">
        <h3>${esc(c.title)}</h3>
        <div class="c-en">${esc(c.en)}</div>
        <p class="c-desc">${esc(c.intro)}</p>
        <div class="c-meta">
          <span class="tag">${esc(c.category)}</span>
          <span class="tag gray">${esc(c.difficulty)}</span>
          <span class="tag gray">${esc(c.partsLabel)}</span>
          ${c.badge ? `<span class="tag warn">${esc(c.badge)}</span>` : ''}
        </div>
      </div>
    </a>
  </article>`;
}
function moduleCard(m) {
  const href = m.id === 'disassembly' ? '#/courses' : m.id === 'data' ? '#/dc' : m.id === 'robots' ? '#/robots' : '#/ai';
  return `<a class="module-card" href="${href}">
    <img src="${esc(m.cover)}" alt="${esc(m.title)}" loading="lazy" onerror="this.style.visibility='hidden'">
    <div class="mc-body"><h3>${esc(m.title)}<span class="en">${esc(m.en)}</span></h3><p>${esc(m.desc)}</p><span class="go">进入模块 →</span></div>
  </a>`;
}
function allQuizzes() {
  const out = [];
  for (const c of D.courses) for (const [i, q] of (c.quiz || []).entries()) out.push({ ...q, from: c.title, qid: 'course:' + c.id + ':' + i });
  for (const [i, q] of (D.dataCollection.quiz || []).entries()) out.push({ ...q, from: '数据采集', qid: 'dc:' + i });
  for (const [i, q] of (D.reducer.quiz || []).entries()) out.push({ ...q, from: '三大减速器', qid: 'reducer:' + i });
  return out;
}
/* 测验组件：渲染题目，提交后判分并保存最佳成绩 */
function quizHtml(quiz, qidPrefix) {
  if (!quiz || !quiz.length) return '<p class="empty">本课暂无练习题。</p>';
  return `<div class="quiz" data-quiz="${esc(qidPrefix)}">
    ${quiz.map((q, i) => `<div class="quiz-q" data-q="${i}">
      <h3>第 ${i + 1} 题 · ${esc(q.q)}</h3>
      <div class="opts">${q.options.map((o, j) => `<button type="button" class="opt" data-opt="${j}">${'ABCD'[j]}. ${esc(o)}</button>`).join('')}</div>
      <div class="explain"><b>解析：</b>${esc(q.explain || '')}</div>
    </div>`).join('')}
    <button type="button" class="btn quiz-submit">提交判分</button>
    <button type="button" class="btn ghost quiz-reset" hidden>重新作答</button>
    <div class="quiz-score" hidden></div>
  </div>`;
}
function bindQuiz(container, quiz, qidPrefix) {
  const root = $('.quiz', container);
  if (!root) return;
  const answers = {};
  $$('.quiz-q', root).forEach(qEl => {
    $$('.opt', qEl).forEach(btn => btn.addEventListener('click', () => {
      if (root.dataset.graded) return;
      $$('.opt', qEl).forEach(b => b.classList.remove('sel'));
      btn.classList.add('sel');
      answers[qEl.dataset.q] = Number(btn.dataset.opt);
    }));
  });
  $('.quiz-submit', root).addEventListener('click', () => {
    let score = 0;
    quiz.forEach((q, i) => {
      const qEl = $(`.quiz-q[data-q="${i}"]`, root);
      const picked = answers[i];
      $$('.opt', qEl).forEach(b => {
        const j = Number(b.dataset.opt);
        if (j === q.answer) b.classList.add('right');
        else if (j === picked) b.classList.add('wrong');
      });
      if (picked === q.answer) score++;
      $('.explain', qEl).classList.add('show');
    });
    root.dataset.graded = '1';
    const best = store.scores[qidPrefix];
    if (!best || score > best.score) store.scores[qidPrefix] = { score, total: quiz.length, at: Date.now() };
    saveStore();
    const sc = $('.quiz-score', root);
    sc.hidden = false;
    sc.innerHTML = `答对 ${score} / ${quiz.length} 题。${score === quiz.length ? '全部答对，本节已掌握。' : '可以修改答案后再次提交，或点“重新作答”。'}<small>最佳成绩：${store.scores[qidPrefix].score} / ${quiz.length} 题</small>`;
    $('.quiz-submit', root).hidden = true;
    $('.quiz-reset', root).hidden = false;
  });
  $('.quiz-reset', root).addEventListener('click', () => {
    delete root.dataset.graded;
    $$('.opt', root).forEach(b => b.classList.remove('sel', 'right', 'wrong'));
    $$('.explain', root).forEach(e => e.classList.remove('show'));
    $('.quiz-score', root).hidden = true;
    $('.quiz-submit', root).hidden = false;
    $('.quiz-reset', root).hidden = true;
    Object.keys(answers).forEach(k => delete answers[k]);
  });
}
function videoHtml(course, videoSrc, chapters, poster) {
  const ch = (chapters || []).map(c => `<button type="button" class="chapter" data-sec="${c.sec ?? t2s(c.t)}"><time>${esc(c.t)}</time><span>${esc(c.title)}</span></button>`).join('');
  return `<div class="video-box"><video controls preload="none" poster="${esc(poster || '')}" src="${esc(videoUrl(videoSrc))}"></video></div>
  <p class="search-meta">点播播放 · 章节可跳转 · 视频较大时请耐心等待加载</p>
  ${ch ? `<div class="chapters">${ch}</div>` : ''}`;
}
function bindVideo(container) {
  const v = $('video', container);
  if (!v) return;
  $$('.chapter', container).forEach(b => b.addEventListener('click', () => {
    v.currentTime = Number(b.dataset.sec);
    v.play().catch(() => {});
    v.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));
}

/* ---------------- 首页 ---------------- */
function viewHome() {
  const stats = D.meta.stats;
  const qs = allQuizzes();
  const day = Math.floor(Date.now() / 86400000);
  const today = qs[day % qs.length];
  app.innerHTML = `<div class="page">
    <section class="hero">
      <h1><span class="line1">机器人，</span><span class="line2">拆开来看。</span></h1>
      <p class="hero-en">EMBODIED INTELLIGENCE HUMANOID ROBOT KNOWLEDGE PLATFORM</p>
      <p class="hero-intro">${esc(D.meta.heroIntro)}</p>
      <div class="hero-cta">
        <a class="btn" href="#/courses">${t('start')} →</a>
        <a class="btn ghost" href="#/robots">看看机器人档案</a>
      </div>
    </section>
    <section class="stats" aria-label="平台数据">
      ${stats.map(s => `<div class="stat"><b>${esc(s.n)}<small>${esc(s.unit)}</small></b><span>${esc(s.label)}</span></div>`).join('')}
    </section>
    <section class="section">
      <h2>四大模块 · 并行</h2>
      <div class="module-grid">${D.modules.map(moduleCard).join('')}</div>
    </section>
    <section class="section">
      <h2>今日一题 <a class="more" href="#/courses">去课程库 →</a></h2>
      <div class="today-quiz" id="today-quiz">
        <h3>每天一题 · ${esc(today.from)}</h3>
        <p class="tq-q">${esc(today.q)}</p>
        <div class="opts">${today.options.map((o, j) => `<button type="button" class="opt" data-opt="${j}">${'ABCD'[j]}. ${esc(o)}</button>`).join('')}</div>
        <div class="tq-explain" hidden><b>解析：</b>${esc(today.explain || '')}</div>
        <p class="tq-from">出自「${esc(today.from)}」课后练习 · 每天换一题</p>
      </div>
    </section>
    <section class="section">
      <h2>拆解课程 <a class="more" href="#/courses">全部课程 →</a></h2>
      <div class="grid">${D.courses.map(courseCard).join('')}</div>
      <div style="margin-top:14px"><a class="module-card" href="#/reducers">
        <div class="mc-body"><h3>三大减速器统一拆解<span class="en">THREE MAIN REDUCERS</span></h3><p>谐波、行星、RV 一次讲透：速比、齿数、输出方向与选型，一张表看懂。</p><span class="go">进入统一模块 →</span></div>
      </a></div>
    </section>
    <div class="notice"><b>公开静态版说明：</b>${esc(D.meta.notice)}</div>
  </div>`;
  // 今日一题交互
  const tq = $('#today-quiz');
  $$('.opt', tq).forEach(b => b.addEventListener('click', () => {
    if (tq.dataset.done) return;
    tq.dataset.done = '1';
    const j = Number(b.dataset.opt);
    $$('.opt', tq).forEach(x => {
      if (Number(x.dataset.opt) === today.answer) x.classList.add('right');
      else if (x === b) x.classList.add('wrong');
    });
    $('.tq-explain', tq).hidden = false;
  }));
  bindFavButtons(app);
}
function bindFavButtons(root) {
  $$('[data-fav]', root).forEach(b => b.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    toggleFav(b.dataset.fav);
    b.classList.toggle('on', isFav(b.dataset.fav));
    b.textContent = isFav(b.dataset.fav) ? '♥' : '♡';
  }));
}

/* ---------------- 课程库 ---------------- */
function viewCourses() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 课程库</div>
      <h1>课程库</h1><p class="sub">四大模块并行：拆解课程把机器人拆开讲，数据采集讲清机器人怎么学干活，机器人档案和 AI 大模型帮你把行业拼完整。</p></div>
    <section class="section"><h2>四大模块</h2><div class="module-grid">${D.modules.map(moduleCard).join('')}</div></section>
    <section class="section" id="disassembly-section"><h2>拆解课程 · ${D.courses.length} 门</h2>
      <div class="grid">${D.courses.map(courseCard).join('')}</div>
      <div style="margin-top:14px"><a class="module-card" href="#/reducers">
        <div class="mc-body"><h3>三大减速器统一拆解<span class="en">THREE MAIN REDUCERS</span></h3><p>谐波、行星、RV 一次讲透：速比、齿数、输出方向与选型，一张表看懂；RV 完整课程也已上线。</p><span class="go">进入统一模块 →</span></div>
      </a></div>
    </section>
    <section class="section"><h2>数据采集</h2>
      <div class="grid">
        <a class="card" href="#/dc/article"><div class="c-body"><h3>数据采集方法总览</h3><p class="c-desc">有本体采集与无本体采集，五种方法、一张总表、常见误区。</p><div class="c-meta"><span class="tag">文章</span></div></div></a>
        <a class="card" href="#/dc/video"><div class="c-body"><h3>数据采集解说视频</h3><p class="c-desc">机器人是怎么学会干活的 · 9 章 · 05:09</p><div class="c-meta"><span class="tag">视频</span></div></div></a>
        <a class="card" href="#/dc/quiz"><div class="c-body"><h3>数据采集课后练习</h3><p class="c-desc">3 道题，测一测你分不分得清有本体与无本体采集。</p><div class="c-meta"><span class="tag">练习</span></div></div></a>
      </div>
    </section>
  </div>`;
  bindFavButtons(app);
  // 拆解模块卡片指向 #/courses（即本页），在课程库页内点击时改为滚动到下方课程区
  const disCard = $('.module-grid .module-card', app);
  if (disCard) disCard.addEventListener('click', (e) => {
    e.preventDefault();
    const el = $('#disassembly-section');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

/* ---------------- 课程详情 ---------------- */
function viewCourse(id, tab) {
  const c = D.courses.find(x => x.id === id);
  if (!c) return viewNotFound();
  const idx = D.courses.findIndex(x => x.id === id);
  const next = D.courses[(idx + 1) % D.courses.length];
  const tabs = [['model', '三维拆解'], ['principle', '运转原理'], ['video', '解说视频'], ['quiz', '课后练习'], ['comments', '讨论']];
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / <a href="#/courses">课程库</a> / ${esc(c.title)}</div></div>
    <div class="detail-hero">
      <img class="poster" src="${esc(c.cover)}" alt="${esc(c.title)} 课程封面" onerror="this.style.visibility='hidden'">
      <div class="detail-info">
        <h1>${esc(c.title)}</h1>
        <p class="lead">${esc(c.lead)}</p>
        <p style="color:var(--ink-soft);font-size:15px">${esc(c.intro)}</p>
        <div class="c-meta">
          <span class="tag">${esc(c.category)}</span><span class="tag gray">${esc(c.difficulty)}</span>
          <span class="tag gray">${esc(c.partsLabel)}</span>
          ${c.badge ? `<span class="tag warn">${esc(c.badge)}</span>` : ''}
          <span class="tag gray">视频 ${esc(c.videoLen)}</span>
        </div>
        ${c.note ? `<p style="font-size:13.5px;color:var(--ink-faint);margin-top:10px">注：${esc(c.note)}</p>` : ''}
        <div class="detail-actions">
          <button type="button" class="btn" id="mark-done">${store.done[c.id] ? '✓ 已学完，点击取消' : t('markDone')}</button>
          <button type="button" class="btn ghost" id="fav-course">${isFav('course:' + c.id) ? '♥ 已收藏' : '♡ ' + t('fav')}</button>
          <a class="btn ghost" href="#/course/${next.id}">${t('next')}：${esc(next.title)} →</a>
        </div>
      </div>
    </div>
    <nav class="tabs" role="tablist">${tabs.map(([k, label]) => `<button type="button" role="tab" class="tab${tab === k ? ' active' : ''}" data-tab="${k}">${label}</button>`).join('')}</nav>
    <div class="tab-body" id="tab-body"></div>
  </div>`;
  $('#mark-done').addEventListener('click', (e) => {
    if (store.done[c.id]) { unmarkDone(c.id); e.target.textContent = t('markDone'); }
    else { markDone(c.id); e.target.textContent = '✓ 已学完，点击取消'; }
  });
  $('#fav-course').addEventListener('click', (e) => {
    toggleFav('course:' + c.id);
    e.target.textContent = isFav('course:' + c.id) ? '♥ 已收藏' : '♡ ' + t('fav');
  });
  $$('.tab', app).forEach(b => b.addEventListener('click', () => {
    history.replaceState(null, '', '#/course/' + c.id + '?tab=' + b.dataset.tab);
    viewCourseTab(c, b.dataset.tab);
    $$('.tab', app).forEach(x => x.classList.toggle('active', x === b));
  }));
  viewCourseTab(c, tab);
}
function viewCourseTab(c, tab) {
  const body = $('#tab-body');
  if (!body) return;
  disposeViewer();
  if (tab === 'model') {
    body.innerHTML = `<div class="viewer" id="viewer-box">
      <div class="viewer-stage">
        <div class="viewer-loading"><div class="bar"><i></i></div><span class="load-label">模型加载中…</span></div>
        <div class="viewer-part" id="viewer-part"></div>
        <div class="viewer-hint">左键拖动旋转 · 右键/中键拖动平移 · 滚轮缩放 · 触屏双指缩放与平移 · 点击零件查看名称</div>
      </div>
      <div class="viewer-controls">
        <button type="button" class="vc-btn" id="vc-explode">一键拆解</button>
        <button type="button" class="vc-btn" id="vc-rotate">自动旋转</button>
        <button type="button" class="vc-btn" id="vc-reset">复位视角</button>
        <label class="vc-slider">拆解 <input type="range" id="vc-explode-range" min="0" max="100" value="0"> <span id="vc-explode-val">0%</span></label>
      </div>
      ${c.grasp ? `<div class="grasp-row"><span>✊ 抓握</span><input type="range" id="vc-grasp" min="0" max="100" value="0"><span id="vc-grasp-val">张开</span></div>` : ''}
    </div>
    <div class="parts-panel"><h3>零件清单 <span class="parts-count" id="parts-count"></span></h3>
      <div class="parts-list" id="parts-list"><p class="search-meta">模型加载后显示全部零件，点零件名可高亮定位。</p></div>
    </div>
    <h3 style="margin-top:22px">分组</h3>
    <div class="groups">${(c.groups || []).map(g => `<span class="group-chip"><button type="button" data-group="${esc(g)}">${esc(g)}</button></span>`).join('')}</div>
    ${c.exploded ? `<img class="exploded-img" src="${esc(c.exploded)}" alt="${esc(c.title)} 爆炸拆解图" loading="lazy">` : ''}`;
    const box = $('#viewer-box');
    const viewer = new Viewer(box, {
      grasp: !!c.grasp,
      onPart: (name) => { const el = $('#viewer-part'); if (el) el.textContent = name ? '选中：' + name : ''; },
      onParts: (names) => {
        const list = $('#parts-list'); if (!list) return;
        $('#parts-count').textContent = '共 ' + names.length + ' 个零件';
        list.innerHTML = names.map(n => `<button type="button" class="part-chip" data-part="${esc(n)}">${esc(n)}</button>`).join('');
        $$('.part-chip', list).forEach(ch => ch.addEventListener('click', () => {
          $$('.part-chip', list).forEach(x => x.classList.remove('sel'));
          ch.classList.add('sel');
          const u = viewer.units.find(u => u.name === ch.dataset.part);
          if (u) viewer.selectUnit(u);
        }));
      },
    });
    currentViewer = viewer;
    window.__viewer = viewer; // 供自动化验证调用
    viewer.load(c.model).catch(() => {});
    const range = $('#vc-explode-range');
    const applyExplode = (v) => {
      viewer.setExplode(v / 100);
      $('#vc-explode-val').textContent = v + '%';
      $('#vc-explode').textContent = v > 0 ? '复原装配' : '一键拆解';
      $('#vc-explode').classList.toggle('on', v > 0);
    };
    range.addEventListener('input', () => applyExplode(Number(range.value)));
    $('#vc-explode').addEventListener('click', () => {
      const v = Number(range.value) > 0 ? 0 : 100;
      range.value = v; applyExplode(v);
    });
    $('#vc-rotate').addEventListener('click', (e) => {
      const on = !viewer.controls.autoRotate;
      viewer.setAutoRotate(on);
      e.target.classList.toggle('on', on);
      e.target.textContent = on ? '停止旋转' : '自动旋转';
    });
    $('#vc-reset').addEventListener('click', () => { viewer.resetView(); range.value = 0; applyExplode(0); });
    const grasp = $('#vc-grasp');
    if (grasp) grasp.addEventListener('input', () => {
      const v = Number(grasp.value);
      viewer.setGrasp(v / 100);
      $('#vc-grasp-val').textContent = v === 0 ? '张开' : v >= 100 ? '握拳' : v + '%';
    });
    $$('[data-group]', body).forEach(b => b.addEventListener('click', () => {
      const g = b.dataset.group;
      const u = viewer.units.find(u => u.name === g) || viewer.units.find(u => u.name.includes(g) || g.includes(u.name));
      if (u) { viewer.selectUnit(u); $('#viewer-part').textContent = '选中：' + u.name; }
      else { $('#viewer-part').textContent = '分组「' + g + '」由多个零件组成，请在零件清单中点选。'; }
    }));
  } else if (tab === 'principle') {
    body.innerHTML = `<div class="step-list">${(c.steps || []).map(s => `<div class="step">
      <div class="num">${String(s.n).padStart(2, '0')}</div>
      <div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>
      ${s.look ? `<div class="look">模型里看：<button type="button" data-look="${esc(s.look)}">看${esc(s.look)} ↗</button></div>` : ''}
      ${c.exploded ? `<img class="step-img" src="${esc(c.exploded)}" alt="爆炸拆解图" loading="lazy">` : ''}</div>
    </div>`).join('')}</div>
    ${(c.whys || []).map(w => `<div class="why-box"><h3>💡 ${esc(w.title)}</h3><p>${esc(w.text)}</p></div>`).join('')}
    ${c.hold ? `<div class="why-box" style="background:#FFF7E6;border-left-color:#B45309"><h3>🤔 ${esc(c.hold.q)}</h3><p>${esc(c.hold.text)}</p></div>` : ''}
    <p class="search-meta" style="margin-top:14px">运转原理每步配图：目前用爆炸拆解图作为步骤配图；各步专属示意图待后续从平台同步补齐。</p>`;
    $$('[data-look]', body).forEach(b => b.addEventListener('click', () => {
      history.replaceState(null, '', '#/course/' + c.id + '?tab=model');
      viewCourseTab(c, 'model');
      $$('.tab', app).forEach(x => x.classList.toggle('active', x.dataset.tab === 'model'));
      setTimeout(() => {
        if (!currentViewer) return;
        const u = currentViewer.units.find(u => u.name.includes(b.dataset.look) || b.dataset.look.includes(u.name));
        if (u) currentViewer.selectUnit(u);
      }, 1200);
    }));
  } else if (tab === 'video') {
    body.innerHTML = `<h3 style="margin-bottom:12px">${esc(c.videoTitle || c.title)}</h3>
      ${videoHtml(c, c.video, c.chapters, c.cover)}`;
    bindVideo(body);
  } else if (tab === 'quiz') {
    body.innerHTML = quizHtml(c.quiz, 'course:' + c.id);
    bindQuiz(body, c.quiz, 'course:' + c.id);
    const sc = store.scores['course:' + c.id];
    if (sc) body.insertAdjacentHTML('beforeend', `<p class="search-meta">上次最佳成绩：${sc.score} / ${sc.total} 题</p>`);
  } else if (tab === 'comments') {
    body.innerHTML = `<div id="comments-box"><p class="search-meta">评论加载中…</p></div>`;
    renderComments(c, $('#comments-box'));
  }
}
/* 课程讨论：评论存在 Supabase comments 表，按课共享；未接通时不编造评论 */
async function renderComments(c, box) {
  const lessonId = 'course:' + c.id;
  if (!cloud.enabled()) {
    box.innerHTML = `<div class="settings-card"><h2>讨论区尚未接通</h2>
      <p style="font-size:15px;color:var(--ink-soft)">评论同步需要接通 Supabase（在 js/cloud-config.js 里填入项目 URL 与 anon key，见部署指南）。接通前这里不显示假评论，也不接受发表。</p>
      <p style="font-size:15px;color:var(--ink-soft)">现在可以先学习本课内容，进度与收藏会保存在本机浏览器里。</p></div>`;
    return;
  }
  const [list, profile] = await Promise.all([cloud.loadComments(lessonId), cloud.getProfile()]);
  const me = cloud.user;
  const isAdmin = profile && profile.is_admin;
  const canDelete = (cm) => me && (cm.user_id === me.id || isAdmin);
  const fmtAt = (iso) => { try { const d = new Date(iso); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); } catch (e) { return ''; } };
  box.innerHTML = `
    <div class="comment-list">
      ${list.length ? list.map(cm => `<div class="comment-item" data-cid="${esc(cm.id)}">
        <div class="cm-head"><b>${esc(cm.author_name || '学员')}</b><span class="cm-time">${esc(fmtAt(cm.created_at))}</span>
        ${canDelete(cm) ? `<button type="button" class="cm-del" data-del="${esc(cm.id)}">删除</button>` : ''}</div>
        <p class="cm-body">${esc(cm.body)}</p>
      </div>`).join('') : '<p class="empty">还没有人讨论，来发表第一条吧。</p>'}
    </div>
    <div class="comment-form">
      ${me ? `<textarea id="comment-text" rows="3" maxlength="2000" placeholder="写下你的问题或心得（2000 字以内）…"></textarea>
      <div class="detail-actions"><button type="button" class="btn" id="comment-submit">发表评论</button></div>
      <p class="search-meta" id="comment-msg"></p>`
      : `<p class="search-meta">评论所有人可见；发表评论请先登录。</p><a class="btn" href="#/account">去登录 / 注册 →</a>`}
    </div>`;
  const submit = $('#comment-submit', box);
  if (submit) submit.addEventListener('click', async () => {
    const ta = $('#comment-text', box);
    const msg = $('#comment-msg', box);
    const text = ta.value.trim();
    if (!text) { msg.textContent = '评论内容不能为空。'; return; }
    submit.disabled = true;
    submit.textContent = '发表中…';
    const r = await cloud.postComment(lessonId, text);
    if (r.error) { msg.textContent = '发表失败：' + r.error; submit.disabled = false; submit.textContent = '发表评论'; return; }
    renderComments(c, box);
  });
  $$('[data-del]', box).forEach(b => b.addEventListener('click', async () => {
    if (!confirm('确定删除这条评论吗？')) return;
    await cloud.deleteComment(b.dataset.del);
    renderComments(c, box);
  }));
}

/* ---------------- 三大减速器 ---------------- */
function viewReducers(type) {
  const R = D.reducer;
  const cur = R.types.find(x => x.id === type) || R.types[0];
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / <a href="#/courses">课程库</a> / 三大减速器统一拆解</div>
      <h1>三大减速器统一拆解</h1><p class="sub">${esc(R.intro)}</p>
      <p class="search-meta">结构分解为示意图，部分支承、紧固件与密封件省略；不同连接方式会改变速比与方向；示例不对应具体产品型号。</p></div>
    <div class="reducer-switch">${R.types.map(x => `<button type="button" class="reducer-tab${x.id === cur.id ? ' on' : ''}" data-type="${x.id}">
      <div class="r-no">${x.no} · ${esc(x.en)}</div><div class="r-name">${esc(x.name)}</div><div class="r-ratio">速比 ${x.ratio} : 1 · ${esc(x.direction)}</div>
    </button>`).join('')}</div>
    <div class="section" id="reducer-body"></div>
    <section class="section"><h2>三者对比 · 同样输入 3000 转/分</h2>
      <div style="overflow-x:auto"><table class="compare-table"><thead><tr><th>减速器</th><th>速比</th><th>输出转速</th><th>输出方向</th><th>齿数关键</th></tr></thead><tbody>
      <tr><td>谐波减速器</td><td>50 : 1</td><td>60 转/分</td><td>反向</td><td>柔轮 100 齿，刚轮 102 齿</td></tr>
      <tr><td>行星减速器</td><td>4 : 1</td><td>750 转/分</td><td>同向</td><td>太阳轮 18 齿，内齿圈 54 齿</td></tr>
      <tr><td>RV 减速器</td><td>33 : 1</td><td>约 91 转/分</td><td>同向</td><td>一级 18→24 齿；摆线轮 23 齿配 24 根针齿</td></tr>
      </tbody></table></div>
      <p class="search-meta" style="margin-top:10px">${esc(R.compare.speedNote)}<br>${esc(R.compare.torqueNote)}<br>${esc(R.compare.selectNote)}</p>
    </section>
    <section class="section"><h2>课后练习 · 6 道</h2><div id="reducer-quiz"></div></section>
  </div>`;
  $$('.reducer-tab', app).forEach(b => b.addEventListener('click', () => {
    history.replaceState(null, '', '#/reducers?type=' + b.dataset.type);
    viewReducers(b.dataset.type);
  }));
  const body = $('#reducer-body');
  if (cur.model) {
    body.innerHTML = `<div class="viewer" id="viewer-box">
      <div class="viewer-stage">
        <div class="viewer-loading"><div class="bar"><i></i></div><span class="load-label">模型加载中…</span></div>
        <div class="viewer-part" id="viewer-part"></div>
        <div class="viewer-hint">左键拖动旋转 · 右键/中键拖动平移 · 滚轮缩放 · 点击零件查看名称</div>
      </div>
      <div class="viewer-controls">
        <button type="button" class="vc-btn" id="vc-explode">一键拆解</button>
        <button type="button" class="vc-btn" id="vc-rotate">自动旋转</button>
        <button type="button" class="vc-btn" id="vc-reset">复位视角</button>
        <label class="vc-slider">拆解 <input type="range" id="vc-explode-range" min="0" max="100" value="0"> <span id="vc-explode-val">0%</span></label>
      </div>
    </div>
    <div class="parts-panel"><h3>零件清单 <span class="parts-count" id="parts-count"></span></h3><div class="parts-list" id="parts-list"></div></div>`;
    const viewer = new Viewer($('#viewer-box'), {
      onPart: (name) => { const el = $('#viewer-part'); if (el) el.textContent = name ? '选中：' + name : ''; },
      onParts: (names) => {
        $('#parts-count').textContent = '共 ' + names.length + ' 个零件';
        $('#parts-list').innerHTML = names.map(n => `<button type="button" class="part-chip" data-part="${esc(n)}">${esc(n)}</button>`).join('');
        $$('.part-chip', $('#parts-list')).forEach(ch => ch.addEventListener('click', () => {
          $$('.part-chip', $('#parts-list')).forEach(x => x.classList.remove('sel'));
          ch.classList.add('sel');
          const u = viewer.units.find(u => u.name === ch.dataset.part);
          if (u) viewer.selectUnit(u);
        }));
      },
    });
    currentViewer = viewer;
    window.__viewer = viewer; // 供自动化验证调用
    viewer.load(cur.model).catch(() => {});
    const range = $('#vc-explode-range');
    const applyExplode = (v) => { viewer.setExplode(v / 100); $('#vc-explode-val').textContent = v + '%'; $('#vc-explode').textContent = v > 0 ? '复原装配' : '一键拆解'; };
    range.addEventListener('input', () => applyExplode(Number(range.value)));
    $('#vc-explode').addEventListener('click', () => { const v = Number(range.value) > 0 ? 0 : 100; range.value = v; applyExplode(v); });
    $('#vc-rotate').addEventListener('click', (e) => { const on = !viewer.controls.autoRotate; viewer.setAutoRotate(on); e.target.classList.toggle('on', on); });
    $('#vc-reset').addEventListener('click', () => { viewer.resetView(); range.value = 0; applyExplode(0); });
  } else {
    body.innerHTML = `<div class="rv-placeholder"><div class="big">⚙️</div>
      <h3 style="color:#fff">RV 减速器三维模型制作中</h3>
      <p>RV 减速器包含一级齿轮减速与二级摆线传动，结构复杂，模型正在制作。先看下面的结构数据、运转原理与对比表；模型完成后会在此上线（预留路径 assets/models/rv.glb）。</p>
      <p>一级 18 齿输入轮 → 24 齿正齿轮；二级 23 齿摆线轮与 24 根针齿啮合；速比 33 : 1，同向输出。</p></div>`;
  }
  body.insertAdjacentHTML('beforeend', `
    <h3 style="margin-top:20px">${esc(cur.name)} · ${esc(cur.tagline)}</h3>
    <div class="c-meta" style="margin-bottom:12px">
      <span class="tag">输入：${esc(cur.input)}</span><span class="tag">啮合：${esc(cur.mesh)}</span>
      <span class="tag">输出：${esc(cur.output)}</span><span class="tag gray">${esc(cur.teeth)}</span>
      <span class="tag gray">速比 ${esc(cur.ratioText)}</span>
    </div>
    <p style="color:var(--ink-soft)">${esc(cur.turns)}。${esc(cur.note)}</p>
    <div class="step-list" style="margin-top:14px">${cur.steps.map((s, i) => `<div class="step"><div class="num">${String(i + 1).padStart(2, '0')}</div><div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div></div>`).join('')}</div>
    <p class="search-meta" style="margin-top:12px">想看完整深挖：<a href="#/course/harmonic">谐波减速器拆解 →</a> · <a href="#/course/joint">行星关节模组 →</a> · <a href="#/course/rv">RV 减速器拆解 →</a></p>`);
  const qbox = $('#reducer-quiz');
  qbox.innerHTML = quizHtml(R.quiz, 'reducer');
  bindQuiz(qbox, R.quiz, 'reducer');
}

/* ---------------- 数据采集 ---------------- */
const DC_DIAGRAMS = [
  ['assets/dc/data-collection-overview.png', '五种采集方法总览'],
  ['assets/dc/data-collection-vr-teleop.png', 'VR 手柄遥操作'],
  ['assets/dc/data-collection-leader-follower.png', '主从机械臂'],
  ['assets/dc/data-collection-exoskeleton.png', '外骨骼采集'],
  ['assets/dc/data-collection-umi.png', 'UMI 手持采集'],
  ['assets/dc/data-collection-ego.png', 'Ego 第一人称采集'],
];
function viewDc() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 数据采集</div>
      <h1>数据采集</h1><p class="sub">机器人是怎么向人学干活的：有本体采集与无本体采集，五种方法、一条总表。文章、视频、练习三页分开，各自独立。</p></div>
    <div class="grid">
      <a class="card" href="#/dc/article"><img class="cover" src="assets/covers/data-collection-cover.png" alt="数据采集文章" loading="lazy"><div class="c-body"><h3>数据采集方法总览</h3><p class="c-desc">有本体采集：VR 遥操作、主从臂、外骨骼；无本体采集：UMI、Ego。五种方法怎么选，一张总表讲清。</p><div class="c-meta"><span class="tag">文章</span><span class="tag gray">5 节</span></div></div></a>
      <a class="card" href="#/dc/video"><img class="cover" src="assets/covers/data-collection-cover.png" alt="数据采集视频" loading="lazy"><div class="c-body"><h3>数据采集解说视频</h3><p class="c-desc">机器人是怎么学会干活的 · 普通话解说 · 9 章 · 05:09</p><div class="c-meta"><span class="tag">视频</span><span class="tag gray">05:09</span></div></div></a>
      <a class="card" href="#/dc/quiz"><div class="c-body"><h3>数据采集课后练习</h3><p class="c-desc">3 道题，测一测你分不分得清有本体与无本体采集。</p><div class="c-meta"><span class="tag">练习</span><span class="tag gray">3 道</span></div></div></a>
    </div>
    <section class="section"><h2>五种方法示意图</h2>
      <div class="dc-diagrams">${DC_DIAGRAMS.map(([src, cap]) => `<figure><img src="${esc(src)}" alt="${esc(cap)}" loading="lazy" onerror="this.closest('figure').style.display='none'"><figcaption>${esc(cap)}</figcaption></figure>`).join('')}</div>
    </section>
  </div>`;
}
function viewDcArticle() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / <a href="#/dc">数据采集</a> / 文章</div>
      <h1>数据采集方法总览</h1><p class="sub">有本体采集与无本体采集 · 五种方法 · 一张总表 · 常见误区</p></div>
    <div class="dc-article">${D.dataCollection.articleHtml}</div>
    <div class="detail-actions"><a class="btn" href="#/dc/video">看解说视频 →</a><a class="btn ghost" href="#/dc/quiz">做课后练习 →</a></div>
  </div>`;
}
function viewDcVideo() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / <a href="#/dc">数据采集</a> / 视频</div>
      <h1>机器人是怎么学会干活的</h1><p class="sub">数据采集解说视频 · 普通话男声 · 9 章 · 05:09</p></div>
    <div id="dc-video">${videoHtml({ title: '数据采集' }, 'assets/videos/data-collection-lesson.mp4', D.dataCollection.chapters, 'assets/covers/data-collection-cover.png')}</div>
    <div class="detail-actions"><a class="btn ghost" href="#/dc/article">读文章 →</a><a class="btn ghost" href="#/dc/quiz">做课后练习 →</a></div>
  </div>`;
  bindVideo($('#dc-video'));
}
function viewDcQuiz() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / <a href="#/dc">数据采集</a> / 练习</div>
      <h1>数据采集课后练习</h1><p class="sub">3 道题 · 选出答案再查看解析</p></div>
    <div id="dc-quiz">${quizHtml(D.dataCollection.quiz, 'dc')}</div>
    <div class="detail-actions"><a class="btn ghost" href="#/dc/article">读文章 →</a><a class="btn ghost" href="#/dc/video">看解说视频 →</a></div>
  </div>`;
  bindQuiz($('#dc-quiz'), D.dataCollection.quiz, 'dc');
}

/* ---------------- 认识人形机器人 ---------------- */
function robotCard(r) {
  return `<a class="robot-card" href="#/robots/${esc(r.id)}">
    <img src="${esc(r.image || '')}" alt="${esc(r.name)}" loading="lazy" onerror="this.style.visibility='hidden'">
    <div class="rc-body"><h3>${esc(r.name)}</h3><div class="rc-co">${esc(r.companyShort || r.company)}</div></div>
  </a>`;
}
function viewRobots() {
  const companies = [...new Set(D.robots.map(r => r.companyShort).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh'));
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 认识人形机器人</div>
      <h1>认识人形机器人</h1><p class="sub">${D.robots.length} 款人形机器人 + ${D.arms.length} 款机械臂，按公司分组。卡片只显示图片、名字和公司，详情点进去看。</p></div>
    <div class="filter-bar">
      <input type="search" id="robot-q" placeholder="搜机器人名字或公司…" aria-label="搜索机器人">
      <select id="robot-kind" aria-label="类型"><option value="humanoid">人形机器人</option><option value="arm">机械臂</option></select>
    </div>
    <div class="chip-row" id="company-chips"><button type="button" class="chip on" data-co="">全部公司</button>${companies.map(c => `<button type="button" class="chip" data-co="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div id="robot-results"></div>
  </div>`;
  const render = () => {
    const q = ($('#robot-q').value || '').trim().toLowerCase();
    const kind = $('#robot-kind').value;
    const co = $('.chip.on', $('#company-chips')).dataset.co;
    const list = (kind === 'arm' ? D.arms : D.robots).filter(r =>
      (!co || r.companyShort === co) &&
      (!q || (r.name + r.company + (r.companyShort || '')).toLowerCase().includes(q)));
    $('#robot-results').innerHTML = list.length
      ? `<p class="search-meta" style="margin-top:14px">共 ${list.length} 款</p><div class="robot-grid">${list.map(robotCard).join('')}</div>`
      : '<p class="empty">没有符合条件的机器人，请换个关键词或分组试试。</p>';
  };
  $('#robot-q').addEventListener('input', render);
  $('#robot-kind').addEventListener('change', render);
  $$('#company-chips .chip').forEach(ch => ch.addEventListener('click', () => {
    $$('#company-chips .chip').forEach(x => x.classList.remove('on'));
    ch.classList.add('on'); render();
  }));
  render();
}
function viewRobot(id) {
  const r = D.robots.find(x => x.id === id) || D.arms.find(x => x.id === id);
  if (!r) return viewNotFound();
  const isArm = D.arms.some(x => x.id === id);
  const labels = { height: '身高', weight: '重量', dof: '自由度', compute: '算力', payload: '负载', price: '售价', release: '发布时间', runtime: '续航', sensors: '传感器', speed: '速度', use: '用途', model_alias: '别名', company_en: '英文名' };
  const rows = Object.entries(r.fields || {}).filter(([, v]) => v).map(([k, v]) => `<tr><th>${labels[k] || k}</th><td>${esc(v)}</td></tr>`).join('');
  const sameCo = D.robots.filter(x => x.companyShort === r.companyShort && x.id !== r.id);
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / <a href="#/robots">认识人形机器人</a> / ${esc(r.name)}</div></div>
    <div class="robot-detail">
      <div><img class="main" src="${esc(r.image || '')}" alt="${esc(r.name)}" onerror="this.style.visibility='hidden'">
        <p class="search-meta">图片为公开产品图。参数以公开资料为准，未公开的标“待确认”，不编造数字。</p></div>
      <div>
        <h1 style="font-size:24px">${esc(r.name)}</h1>
        <p style="color:var(--ink-soft)">${esc(r.company)}</p>
        <p>${esc(r.summary || '')}</p>
        ${rows ? `<table class="spec-table"><tbody>${rows}</tbody></table>` : ''}
        <div class="detail-actions">
          <button type="button" class="btn ghost" id="fav-robot">${isFav('robot:' + r.id) ? '♥ 已收藏' : '♡ 收藏这款'}</button>
          <a class="btn ghost" href="#/robots">← 返回列表</a>
        </div>
      </div>
    </div>
    ${sameCo.length ? `<section class="section"><h2>${esc(r.companyShort)}的其他机型</h2><div class="robot-grid">${sameCo.map(robotCard).join('')}</div></section>` : ''}
    ${isArm ? '' : `<section class="section"><h2>机械臂档案</h2><p class="search-meta">人形机器人之外，${D.arms.length} 款机械臂也在列表里：<a href="#/robots">去机械臂列表 →</a></p></section>`}
  </div>`;
  $('#fav-robot').addEventListener('click', (e) => {
    toggleFav('robot:' + r.id);
    e.target.textContent = isFav('robot:' + r.id) ? '♥ 已收藏' : '♡ 收藏这款';
  });
}

/* ---------------- 了解 AI 大模型 ---------------- */
function viewAi() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 了解 AI 大模型</div>
      <h1>了解 AI 大模型</h1><p class="sub">${D.aiCards.length} 张模型卡片：通用大模型与具身大模型（VLA）并行；下面还有 8 篇行业要点文章。</p></div>
    <div class="ai-grid">${D.aiCards.map(a => `<a class="ai-card" href="#/ai/${esc(a.id)}">
      <span class="ai-icon" style="background:${esc(a.color)}">${a.icon ? `<img src="${esc(a.icon)}" alt="${esc(a.name)} 图标">` : esc(a.mono || a.name.slice(0, 2))}</span>
      <span><h3>${esc(a.name)}</h3><span class="ai-vendor">${esc(a.vendor)} · ${esc(a.kind)}</span><p>${esc(a.intro)}</p></span>
    </a>`).join('')}</div>
    <section class="section"><h2>行业要点文章 · 8 篇</h2>
      <div class="article-list">${D.articles.map(a => `<a class="article-item" href="#/article/${esc(a.id)}"><h3>${esc(a.title)}</h3><p><span class="tag">${esc(a.tag)}</span></p></a>`).join('')}</div>
    </section>
    <p class="search-meta" style="margin-top:16px">除 Muse 使用官方图标外，其他模型卡片使用中性字母标识，不冒用官方 Logo；简介为公开信息的概括，不含未公开的版本号与参数。</p>
  </div>`;
}
function viewAiDetail(id) {
  const a = D.aiCards.find(x => x.id === id);
  if (!a) return viewNotFound();
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / <a href="#/ai">了解 AI 大模型</a> / ${esc(a.name)}</div></div>
    <div style="display:flex;gap:16px;align-items:center;margin-top:10px">
      <span class="ai-icon" style="background:${esc(a.color)};width:72px;height:72px;font-size:24px;border-radius:16px">${a.icon ? `<img src="${esc(a.icon)}" alt="${esc(a.name)} 图标">` : esc(a.mono || a.name.slice(0, 2))}</span>
      <div><h1 style="font-size:26px;margin:0">${esc(a.name)}</h1><p style="color:var(--ink-soft);margin:2px 0 0">${esc(a.vendor)} · ${esc(a.kind)}</p></div>
    </div>
    <p class="article-body" style="margin-top:18px">${esc(a.detail)}</p>
    ${a.chatImg ? `<section class="section"><h2>聊天界面</h2><p class="search-meta">下载 ${esc(a.name)} 后打开，就是这样的对话界面（截图来自官方应用页 / 产品实拍）。</p><img class="chat-shot" src="${esc(a.chatImg)}" alt="${esc(a.name)} 聊天界面截图" loading="lazy"></section>` : `<p class="search-meta" style="margin-top:18px">${esc(a.noChat || '该模型没有面向用户的聊天软件，所以没有聊天界面截图。')}</p>`}
    <div class="detail-actions"><a class="btn ghost" href="#/ai">← 返回全部卡片</a></div>
  </div>`;
}
function viewArticle(id) {
  const a = D.articles.find(x => x.id === id);
  if (!a) return viewNotFound();
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / <a href="#/ai">了解 AI 大模型</a> / 行业要点</div>
      <h1>${esc(a.title)}</h1><p class="sub"><span class="tag">${esc(a.tag)}</span> · 行业要点文章</p></div>
    <div class="article-body">${a.body.split('\n\n').map(p => `<p>${esc(p)}</p>`).join('')}</div>
    <div class="detail-actions"><a class="btn ghost" href="#/ai">← 返回 AI 大模型</a></div>
  </div>`;
}

/* ---------------- 科技新闻 ---------------- */
// 云端新闻缓存（接通 Supabase 后由定时任务每小时更新；未接通用静态快照）
let cloudNews = [];
function newsItemHtml(n) {
  return `<a class="news-item" href="#/news/${esc(n.id)}">
      <h3>${esc(n.title)}</h3><p>${esc(n.summary || '')}</p>
      <div class="n-meta">${[n.source ? `<b>${esc(n.source)}</b>` : '', esc(n.published || ''), esc(n.category || '')].filter(Boolean).join(' · ')}</div>
    </a>`;
}
function viewNews() {
  const items = D.news;
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 科技新闻</div>
      <h1>科技新闻</h1><p class="sub" id="news-sub">具身智能与人形机器人行业动态。本页为静态快照（${esc(D.newsGenerated)}），接通 Supabase 后由定时任务每小时自动更新。</p></div>
    <div class="news-list">${items.map(newsItemHtml).join('')}</div>
  </div>`;
  // 已接通时从云端拉最新新闻（云端在前、静态快照去重补后），失败则保留快照
  if (cloud.enabled()) {
    cloud.loadNews().then(fresh => {
      if (!fresh || !document.querySelector('.news-list') || location.hash !== '#/news') return;
      cloudNews = fresh;
      const seen = new Set(fresh.map(n => n.id));
      const seenUrl = new Set(fresh.map(n => n.url).filter(Boolean));
      const merged = fresh.concat(D.news.filter(n => !seen.has(String(n.id)) && !(n.url && seenUrl.has(n.url))));
      document.querySelector('.news-list').innerHTML = merged.map(newsItemHtml).join('');
      const sub = $('#news-sub');
      if (sub) sub.textContent = '具身智能与人形机器人行业动态。已同步云端最新新闻（每小时自动更新），共 ' + merged.length + ' 条。';
    }).catch(() => {});
  }
}
function viewNewsDetail(id) {
  const n = D.news.find(x => x.id === id) || cloudNews.find(x => x.id === id);
  if (!n) return viewNotFound();
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / <a href="#/news">科技新闻</a> / 详情</div>
      <h1 style="font-size:24px">${esc(n.title)}</h1>
      <p class="sub">${[n.source ? `<b>${esc(n.source)}</b>` : '', esc(n.published || ''), esc(n.category || '')].filter(Boolean).join(' · ')}</p></div>
    <p class="article-body">${esc(n.summary || '')}</p>
    <div class="news-source">
      <p class="search-meta">本页为静态快照，只含标题与摘要；全文请到原网站阅读。</p>
      ${n.url ? `<a class="btn" href="${esc(n.url)}" target="_blank" rel="noopener">去${esc(n.source || '原文')}阅读全文 ↗</a>` : ''}
      <a class="btn ghost" href="#/news">← 返回新闻列表</a>
    </div>
  </div>`;
}

/* ---------------- 我的学习 ---------------- */
function viewLearning() {
  const total = D.courses.length;
  const doneCount = D.courses.filter(c => store.done[c.id]).length;
  const pct = Math.round(doneCount / total * 100);
  const favCourses = D.courses.filter(c => isFav('course:' + c.id));
  const favRobots = [...D.robots, ...D.arms].filter(r => isFav('robot:' + r.id));
  const scoreEntries = Object.entries(store.scores);
  const R = 34, CIRC = 2 * Math.PI * R;
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 我的学习</div><h1>我的学习</h1><p class="sub">${cloud.user ? '已登录，学习进度与收藏会同步到云端。' : (cloud.enabled() ? '未登录：进度只保存在本机浏览器；登录后同步到云端。' : '学习进度与收藏只保存在本机浏览器；接通账号后可同步到云端。')}</p></div>
    <div class="progress-ring">
      <svg class="ring" viewBox="0 0 84 84"><circle cx="42" cy="42" r="${R}" fill="none" stroke="#EFEAE0" stroke-width="8"/><circle cx="42" cy="42" r="${R}" fill="none" stroke="#0E7A5F" stroke-width="8" stroke-linecap="round" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC * (1 - pct / 100)}" transform="rotate(-90 42 42)"/><text x="42" y="48" text-anchor="middle">${pct}%</text></svg>
      <div><h2 style="font-size:18px;margin:0">拆解课程进度</h2><p style="margin:4px 0 0;color:var(--ink-soft)">已学完 ${doneCount} / ${total} 门 · 测验最佳成绩 ${scoreEntries.length} 项有记录</p><a class="btn small" style="margin-top:10px" href="#/courses">继续学习 →</a></div>
    </div>
    <section class="section"><h2>课程进度</h2>
      <div class="learn-list">${D.courses.map(c => {
        const sc = store.scores['course:' + c.id];
        return `<div class="learn-row"><img src="${esc(c.cover)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
        <div class="lr-main"><h3><a href="#/course/${c.id}" style="color:inherit">${esc(c.title)}</a></h3>
        <div class="lr-sub">${store.done[c.id] ? '✓ 已学完' : '未学完'}${sc ? ` · 测验最佳 ${sc.score}/${sc.total}` : ''}</div>
        <div class="lr-bar"><i style="width:${store.done[c.id] ? 100 : sc ? 50 : 0}%"></i></div></div>
        <a class="btn ghost small" href="#/course/${c.id}">${store.done[c.id] ? '复习' : '学习'} →</a></div>`;
      }).join('')}</div>
    </section>
    <section class="section"><h2>我的收藏</h2>
      ${favCourses.length || favRobots.length ? `
        ${favCourses.length ? `<div class="grid">${favCourses.map(courseCard).join('')}</div>` : ''}
        ${favRobots.length ? `<div class="robot-grid" style="margin-top:12px">${favRobots.map(robotCard).join('')}</div>` : ''}`
      : '<p class="empty">还没有收藏。点课程或机器人卡片上的 ♡ 即可收藏。</p>'}
    </section>
  </div>`;
  bindFavButtons(app);
}

/* ---------------- 设置 ---------------- */
function viewSettings() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 设置</div><h1>设置</h1><p class="sub">界面语言、学习数据与版本信息。</p></div>
    <div class="settings-card"><h2>界面语言</h2>
      <div class="settings-row"><div><div class="s-label">界面语言</div><div class="s-desc">只切换导航与按钮等界面文字；课程内容、视频与图片保持中文（多语言内容是后续大工程）。</div></div>
        <div class="lang-switch"><button type="button" data-lang="zh" class="${store.lang === 'zh' ? 'on' : ''}">中文</button><button type="button" data-lang="en" class="${store.lang === 'en' ? 'on' : ''}">English</button></div></div>
    </div>
    <div class="settings-card"><h2>学习数据（本机）</h2>
      <div class="settings-row"><div><div class="s-label">导出学习数据</div><div class="s-desc">把本机保存的进度、收藏与测验成绩导出为 JSON 文件。</div></div><button type="button" class="btn ghost small" id="export-data">导出 JSON</button></div>
      <div class="settings-row"><div><div class="s-label">清除学习记录</div><div class="s-desc">删除本机保存的全部进度、收藏与测验成绩，不可恢复。</div></div><button type="button" class="btn ghost small" id="clear-data">清除</button></div>
      <p class="s-desc" id="settings-status" style="margin-top:10px"></p>
    </div>
    <div class="settings-card"><h2>关于本站</h2>
      <p style="font-size:15px;color:var(--ink-soft)">具身智能人形机器人知识平台 · 公开静态版（部署第 1 步）。纯静态文件，可部署到 Cloudflare Pages 等静态托管。</p>
      <p style="font-size:15px;color:var(--ink-soft)"><b>第 2 步路线图：</b>Supabase 账号登录与邮箱验证、学习进度与收藏云端同步、评论同步、科技新闻每小时自动抓取、视频迁移到 R2 对象存储。</p>
      <p style="font-size:15px;color:var(--ink-soft)"><b>已知缺口：</b>约 22 款机器人档案暂缺（本地只有 31 款人形机器人 + 10 款机械臂）、机器人多图画廊暂缺、24 张 AI 模型官方图标暂缺（现用中性字母标识）、8 门课的 6 步原理专属配图暂缺（现用爆炸图）、夹爪 v3 专属文案待同步。</p>
    </div>
  </div>`;
  $$('[data-lang]', app).forEach(b => b.addEventListener('click', () => {
    store.lang = b.dataset.lang; saveStore(); applyLang();
    $$('[data-lang]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = store.lang === 'en' ? 'Language switched. Content stays in Chinese.' : '已切换界面语言，内容保持中文。';
  }));
  $('#export-data').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'eihk-learning-data.json'; a.click();
    URL.revokeObjectURL(a.href);
    $('#settings-status').textContent = '已导出学习数据 JSON。';
  });
  $('#clear-data').addEventListener('click', () => {
    if (!confirm('确定清除本机全部学习记录吗？')) return;
    store = { done: {}, fav: {}, scores: {}, lang: store.lang };
    saveStore();
    $('#settings-status').textContent = '已清除本机学习记录。';
  });
}

/* ---------------- 我的账号（真实账号：Supabase Auth） ---------------- */
const ETHNIC_GROUPS = ['汉族', '蒙古族', '回族', '藏族', '维吾尔族', '苗族', '彝族', '壮族', '布依族', '朝鲜族', '满族', '侗族', '瑶族', '白族', '土家族', '哈尼族', '哈萨克族', '傣族', '黎族', '傈僳族', '佤族', '畲族', '高山族', '拉祜族', '水族', '东乡族', '纳西族', '景颇族', '柯尔克孜族', '土族', '达斡尔族', '仫佬族', '羌族', '布朗族', '撒拉族', '毛南族', '仡佬族', '锡伯族', '阿昌族', '普米族', '塔吉克族', '怒族', '乌孜别克族', '俄罗斯族', '鄂温克族', '德昂族', '保安族', '裕固族', '京族', '塔塔尔族', '独龙族', '鄂伦春族', '赫哲族', '门巴族', '珞巴族', '基诺族', '其他'];
const authErrZh = (m) => {
  const s = String(m || '');
  if (/Invalid login credentials/i.test(s)) return '邮箱或密码不对，或账号还没点验证邮件激活。';
  if (/User already registered|already registered/i.test(s)) return '这个邮箱已注册，请直接登录。';
  if (/Email not confirmed/i.test(s)) return '请先点验证邮件里的链接激活账号，再登录。';
  if (/Password should be at least/i.test(s)) return '密码至少 6 位。';
  if (/Unable to validate email|invalid email/i.test(s)) return '邮箱格式不对，请检查。';
  if (/rate limit|too many requests/i.test(s)) return '尝试太频繁了，请稍后再试。';
  return s || '操作失败，请稍后再试。';
};
let turnstileToken = null;
let turnstileScriptAdded = false;
function mountTurnstile(container) {
  const key = window.CLOUD_CONFIG && window.CLOUD_CONFIG.turnstileSiteKey;
  if (!key || !container) return;
  turnstileToken = null;
  const render = () => {
    if (!window.turnstile || !container.isConnected) return;
    try {
      window.turnstile.render(container, {
        sitekey: key,
        callback: (tok) => { turnstileToken = tok; }
      });
    } catch (e) {}
  };
  if (window.turnstile) { render(); return; }
  if (!turnstileScriptAdded) {
    turnstileScriptAdded = true;
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    s.async = true; s.defer = true;
    s.onload = render;
    document.head.appendChild(s);
  } else {
    // 脚本正在加载途中：1.5 秒后重试一次，避免重渲染后挂件丢失
    setTimeout(render, 1500);
  }
}
function viewAccount() {
  // 未接通 Supabase：保留原占位说明，不做假登录（验证脚本也以此为准）
  if (!cloud.enabled()) {
    app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 我的账号</div><h1>我的账号</h1><p class="sub">账号系统在接通 Supabase 后开放。</p></div>
    <div class="settings-card">
      <h2>暂未开放登录</h2>
      <p style="font-size:15px;color:var(--ink-soft)">本站还没有填入 Supabase 配置（js/cloud-config.js），所以现在还不能注册或登录。这里不做假登录界面，也不编造账号。</p>
      <p style="font-size:15px;color:var(--ink-soft)"><b>接通后会带来：</b>邮箱注册与验证登录、学习进度与收藏云端同步、评论同步、个人资料（生日、性别、民族等）。</p>
      <p style="font-size:15px;color:var(--ink-soft)">现在可以先用本站学习：进度与收藏会保存在本机浏览器里，见 <a href="#/learning">我的学习</a>。</p>
      <a class="btn" href="#/courses">先去学习 →</a>
    </div>
  </div>`;
    return;
  }
  if (!cloud.user) { renderAuthForms(); return; }
  renderProfile();
}
function renderAuthForms() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 我的账号</div><h1>我的账号</h1><p class="sub">邮箱注册，验证邮件激活后登录；进度、收藏与评论会同步到云端。</p></div>
    <div class="settings-card">
      <h2>登录 / 注册</h2>
      <p style="font-size:15px;color:var(--ink-soft)">注册只用邮箱验证，不发短信验证码。密码只存在 Supabase，不会明文保存。注册后请去邮箱点验证链接激活账号，再回来登录。</p>
      <div class="auth-tabs" role="tablist">
        <button type="button" class="auth-tab on" data-auth-tab="login">登录</button>
        <button type="button" class="auth-tab" data-auth-tab="signup">注册</button>
      </div>
      <form id="auth-form" class="auth-form">
        <div class="field" id="field-name" hidden><label for="auth-name">昵称（显示在评论里）</label><input type="text" id="auth-name" maxlength="30" placeholder="例如：机器人爱好者" autocomplete="nickname"></div>
        <div class="field"><label for="auth-email">邮箱</label><input type="email" id="auth-email" required placeholder="例如 2230047798@qq.com" autocomplete="email"></div>
        <div class="field"><label for="auth-pass">密码</label><input type="password" id="auth-pass" required minlength="6" placeholder="至少 6 位" autocomplete="current-password"></div>
        <div id="turnstile-box"></div>
        <button class="btn" type="submit" id="auth-submit">登录</button>
        <p class="search-meta"><a href="#" id="auth-forgot">忘记密码？发重置邮件</a></p>
        <p class="search-meta" id="auth-msg"></p>
      </form>
    </div>
  </div>`;
  let mode = 'login';
  const form = $('#auth-form');
  const msg = $('#auth-msg');
  $$('.auth-tab', app).forEach(b => b.addEventListener('click', () => {
    mode = b.dataset.authTab;
    $$('.auth-tab', app).forEach(x => x.classList.toggle('on', x === b));
    $('#field-name').hidden = mode !== 'signup';
    $('#auth-submit').textContent = mode === 'signup' ? '注册' : '登录';
    $('#auth-pass').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    msg.textContent = '';
  }));
  mountTurnstile($('#turnstile-box'));
  $('#auth-forgot').addEventListener('click', async (e) => {
    e.preventDefault();
    const email = $('#auth-email').value.trim();
    if (!email) { msg.textContent = '先在上面填邮箱，再点忘记密码。'; return; }
    const r = await cloud.resetPassword(email);
    msg.textContent = r.error ? '发送失败：' + authErrZh(r.error) : '重置邮件已发送到 ' + email + '，请去邮箱点链接重设密码（也看看垃圾箱）。';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#auth-email').value.trim();
    const pass = $('#auth-pass').value;
    const name = $('#auth-name').value.trim();
    const btn = $('#auth-submit');
    if (pass.length < 6) { msg.textContent = '密码至少 6 位。'; return; }
    btn.disabled = true;
    btn.textContent = mode === 'signup' ? '注册中…' : '登录中…';
    const token = turnstileToken || undefined;
    const r = mode === 'signup'
      ? await cloud.signUp(email, pass, name, token)
      : await cloud.signIn(email, pass, token);
    btn.disabled = false;
    btn.textContent = mode === 'signup' ? '注册' : '登录';
    if (r.error) { msg.textContent = authErrZh(r.error); return; }
    if (mode === 'signup' && r.needsConfirm) {
      msg.textContent = '注册成功！验证邮件已发送到 ' + email + '，请去邮箱点链接激活账号，再回来登录（也看看垃圾箱）。';
      return;
    }
    msg.textContent = '登录成功，正在同步你的学习数据…';
  });
}
async function renderProfile() {
  const u = cloud.user;
  const profile = await cloud.getProfile();
  const p = profile || {};
  const lastSync = cloud.lastSyncAt ? new Date(cloud.lastSyncAt) : null;
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 我的账号</div><h1>我的账号</h1><p class="sub">已登录：${esc(u.email || '')}${p.is_admin ? ' · 管理员' : ''}</p></div>
    <div class="settings-card">
      <h2>我的资料</h2>
      <form id="profile-form" class="auth-form">
        <div class="field"><label for="pf-name">昵称</label><input type="text" id="pf-name" maxlength="30" value="${esc(p.display_name || '')}" placeholder="显示在评论里的名字"></div>
        <div class="field"><label for="pf-phone">手机号（仅作资料，不验证）</label><input type="tel" id="pf-phone" maxlength="20" value="${esc(p.phone || '')}" placeholder="例如 13800000000"></div>
        <div class="field"><label for="pf-birthday">生日</label><input type="date" id="pf-birthday" value="${esc(p.birthday || '')}"></div>
        <div class="field"><label for="pf-gender">性别</label><select id="pf-gender">
          ${['', '男', '女', '其他', '不愿透露'].map(g => `<option value="${g}"${p.gender === g ? ' selected' : ''}>${g || '不填'}</option>`).join('')}
        </select></div>
        <div class="field"><label for="pf-ethnicity">民族</label><input type="text" id="pf-ethnicity" list="ethnic-list" maxlength="20" value="${esc(p.ethnicity || '')}" placeholder="例如：汉族">
        <datalist id="ethnic-list">${ETHNIC_GROUPS.map(g => `<option value="${g}">`).join('')}</datalist></div>
        <div class="field"><label for="pf-bio">个人简介</label><textarea id="pf-bio" rows="2" maxlength="200" placeholder="一句话介绍自己（选填）">${esc(p.bio || '')}</textarea></div>
        <button class="btn" type="submit" id="pf-save">保存资料</button>
        <p class="search-meta" id="pf-msg"></p>
      </form>
      <div class="detail-actions"><button type="button" class="btn ghost" id="logout-btn">退出登录</button></div>
    </div>
    <div class="settings-card"><h2>云端同步</h2>
      <p style="font-size:15px;color:var(--ink-soft)">学习进度、收藏与测验成绩在登录后自动同步到云端；换设备登录也会合并过来。${lastSync ? '上次同步：' + lastSync.toLocaleString('zh-CN') + '。' : '本次打开页面时已同步过一次。'}</p>
      <p style="font-size:15px;color:var(--ink-soft)">评论在每门课的「讨论」页签里发表，所有人可见，发表需要登录。</p>
      <a class="btn ghost" href="#/learning">看我的学习 →</a>
    </div>
  </div>`;
  $('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#pf-save');
    const msg = $('#pf-msg');
    btn.disabled = true; btn.textContent = '保存中…';
    const r = await cloud.updateProfile({
      display_name: $('#pf-name').value.trim() || null,
      phone: $('#pf-phone').value.trim() || null,
      birthday: $('#pf-birthday').value || null,
      gender: $('#pf-gender').value || null,
      ethnicity: $('#pf-ethnicity').value.trim() || null,
      bio: $('#pf-bio').value.trim() || null
    });
    btn.disabled = false; btn.textContent = '保存资料';
    msg.textContent = r.error ? '保存失败：' + authErrZh(r.error) : '已保存。';
    if (!r.error) applyLang();
  });
  $('#logout-btn').addEventListener('click', async () => { await cloud.signOut(); });
}

/* ---------------- 全局搜索 ---------------- */
function viewSearch(q) {
  q = (q || '').trim();
  const ql = q.toLowerCase();
  const results = { courses: [], robots: [], ai: [], articles: [], news: [] };
  if (ql) {
    results.courses = D.courses.filter(c => (c.title + c.intro + c.en + c.category).toLowerCase().includes(ql));
    results.robots = [...D.robots, ...D.arms].filter(r => (r.name + r.company + (r.companyShort || '')).toLowerCase().includes(ql));
    results.ai = D.aiCards.filter(a => (a.name + a.vendor + a.intro + a.kind).toLowerCase().includes(ql));
    results.articles = D.articles.filter(a => (a.title + a.body).toLowerCase().includes(ql));
    results.news = D.news.filter(n => (n.title + (n.summary || '')).toLowerCase().includes(ql));
  }
  const total = Object.values(results).reduce((s, a) => s + a.length, 0);
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">首页</a> / 搜索</div>
      <h1>搜索「${esc(q)}」</h1><p class="search-meta">${ql ? `共找到 ${total} 条结果（课程、机器人、大模型、文章、新闻）` : '在上方搜索框输入关键词，搜课程、机器人、大模型、文章与新闻。'}</p></div>
    ${total === 0 && ql ? '<p class="empty">没有找到相关内容，换个关键词试试。</p>' : ''}
    ${results.courses.length ? `<section class="section"><h2>课程</h2><div class="grid">${results.courses.map(courseCard).join('')}</div></section>` : ''}
    ${results.robots.length ? `<section class="section"><h2>机器人</h2><div class="robot-grid">${results.robots.map(robotCard).join('')}</div></section>` : ''}
    ${results.ai.length ? `<section class="section"><h2>AI 大模型</h2><div class="ai-grid">${results.ai.map(a => `<a class="ai-card" href="#/ai/${esc(a.id)}"><span class="ai-icon" style="background:${esc(a.color)}">${a.icon ? `<img src="${esc(a.icon)}" alt="">` : esc(a.mono || a.name.slice(0, 2))}</span><span><h3>${esc(a.name)}</h3><span class="ai-vendor">${esc(a.vendor)} · ${esc(a.kind)}</span><p>${esc(a.intro)}</p></span></a>`).join('')}</div></section>` : ''}
    ${results.articles.length ? `<section class="section"><h2>行业文章</h2><div class="article-list">${results.articles.map(a => `<a class="article-item" href="#/article/${esc(a.id)}"><h3>${esc(a.title)}</h3></a>`).join('')}</div></section>` : ''}
    ${results.news.length ? `<section class="section"><h2>科技新闻</h2><div class="news-list">${results.news.map(n => `<a class="news-item" href="#/news/${esc(n.id)}"><h3>${esc(n.title)}</h3><p>${esc(n.summary || '')}</p></a>`).join('')}</div></section>` : ''}
  </div>`;
  bindFavButtons(app);
}

function viewNotFound() {
  app.innerHTML = `<div class="page"><div class="page-head"><h1>页面不存在</h1><p class="sub">这个链接可能写错了，或者内容还没上线。</p></div><a class="btn" href="#/">回首页 →</a></div>`;
}

/* ---------------- 启动 ---------------- */
$('#top-search').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#top-search-input').value.trim();
  if (q) location.hash = '#/search?q=' + encodeURIComponent(q);
});
$('#menu-btn').addEventListener('click', () => {
  const nav = $('#mobile-nav');
  const open = nav.classList.toggle('open');
  $('#menu-btn').setAttribute('aria-expanded', String(open));
});
$$('#mobile-nav a').forEach(a => a.addEventListener('click', () => $('#mobile-nav').classList.remove('open')));
applyLang();
// 先恢复登录会话（接通时顺带合并一次云端数据），再渲染；3 秒兜底，离线也不卡住首页
Promise.race([cloud.init(), new Promise(r => setTimeout(() => r(null), 3000))]).then(() => {
  applyLang();
  route();
  window.__appReady = true;
  cloud.onAuthChange(() => {
    applyLang();
    const h = location.hash;
    if (h === '#/account' || h.startsWith('#/account') || h === '#/learning' || h.startsWith('#/learning')) route();
  });
}).catch(() => { route(); window.__appReady = true; });
