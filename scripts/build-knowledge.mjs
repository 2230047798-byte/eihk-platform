#!/usr/bin/env node
/**
 * build-knowledge.mjs — 蒸馏知识库构建脚本
 *
 * 把平台现有内容（js/data.js、js/glossary-data.js、js/news-summaries.js）
 * 蒸馏成紧凑的检索条目，写入 functions/api/_knowledge.json，
 * 供 functions/api/chat.js（平台 AI 助手）做关键词检索 + 上下文拼装。
 *
 * 用法：node scripts/build-knowledge.mjs
 * 每日学习任务更新平台内容后重跑本脚本，再随推送一起上线，
 * AI 助手的知识就跟着平台一起长。
 *
 * 注意：roller-screw（行星滚柱丝杠）课程用户 2026-12-27 说"先不推"，
 * 本地 data.js 里有、线上没有，所以默认排除；等课程正式推送后
 * 把它从 EXCLUDE_COURSE_IDS 里删掉再重跑即可。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'functions', 'api', '_knowledge.json');

// 尚未正式上线、不能进知识库的课程 id（见文件头说明）
const EXCLUDE_COURSE_IDS = new Set(['roller-screw']);

/* ---------- 加载浏览器全局脚本（只读，不改源文件） ---------- */
function loadGlobal(rel) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const ctx = { window: {}, console };
  ctx.globalThis = ctx;
  vm.runInNewContext(code, ctx, { filename: rel });
  return ctx.window;
}
const D = loadGlobal('js/data.js').SITE_DATA;
const G = loadGlobal('js/glossary-data.js').GLOSSARY;
const SUMMARIES = loadGlobal('js/news-summaries.js').NEWS_SUMMARIES || [];

/* ---------- 文本清洗/蒸馏工具 ---------- */
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
function clean(s) {
  if (s == null) return '';
  return String(s)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '。')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, '。')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] || ' ')
    .replace(/[#>*`_]{1,3}/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/。{2,}/g, '。')
    .replace(/ 。/g, '。')
    .trim();
}
/** 按句截断到 max 字以内，尽量不在半句话上切。 */
function cap(s, max) {
  s = clean(s);
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('；'), cut.lastIndexOf('！'), cut.lastIndexOf('？'));
  return (lastStop > max * 0.55 ? cut.slice(0, lastStop + 1) : cut.trim()) + '…';
}
const joinParts = (arr, sep = ' ') => arr.map((x) => clean(x)).filter(Boolean).join(sep);
const isUnknown = (v) => !v || /待确认|未公开|暂无|未知/.test(String(v));

const entries = [];
function add(id, type, title, text, link) {
  const t = clean(title);
  const body = clean(text);
  if (!t || body.length < 8) return;
  entries.push({ id, type, title: t, text: body, link });
}

/* ---------- 平台总览（回答"从哪开始学/平台有什么"） ---------- */
const liveCourses = (D.courses || []).filter((c) => !EXCLUDE_COURSE_IDS.has(c.id));
add(
  'platform-overview', 'course', '平台总览与学习路径',
  cap(
    `${D.meta?.heroIntro || ''} 平台六个模块：${(D.modules || []).map((m) => `${m.title}（${m.desc}）`).join('；')}。` +
    `拆解课程共 ${liveCourses.length} 门：${liveCourses.map((c) => c.title).join('、')}。` +
    `机器人档案收录人形机器人 ${(D.robots || []).length} 台、机械臂 ${(D.arms || []).length} 台、关键零部件 ${(D.parts || []).length} 件；` +
    `AI 大模型卡片 ${(D.aiCards || []).length} 张、概念文章 ${(D.articles || []).length} 篇；术语词典 ${(G.terms || []).length} 条。` +
    '新手推荐路径：先看行星减速器和三大减速器对比打传动基础，再按兴趣选灵巧手/夹爪（末端执行器）、激光雷达/深度相机（感知）、内部驱动器（驱动）、上位机与下位机（控制），最后用数据采集和数据质检理解机器人怎么向人学干活；遇到生词查术语词典，想看真机参数去认识人形机器人，想懂大脑去了解 AI 大模型。',
    900,
  ),
  '#/',
);

/* ---------- 拆解课程：总览 + 每步 + 为什么 + 测验 ---------- */
for (const c of liveCourses) {
  const link = `#/course/${c.id}`;
  const stepTitles = (c.steps || []).map((s) => s.title).join('、');
  add(
    `course-${c.id}`, 'course', c.title,
    cap(joinParts([
      `《${c.title}》是拆解课程，分类${c.category || ''}，难度${c.difficulty || ''}。`,
      c.intro, c.lead,
      stepTitles ? `课程分 ${(c.steps || []).length} 步：${stepTitles}。` : '',
      c.groups?.length ? `零件分组：${c.groups.join('、')}。` : '',
      '课程页有可旋转缩放的 3D 模型（可爆炸拆解、点零件单独放大）、原理短片和测验题。',
    ]), 620),
    link,
  );
  (c.steps || []).forEach((s, i) => {
    add(
      `course-${c.id}-step-${i + 1}`, 'course',
      `${c.title} · 第${s.n || i + 1}步 ${s.title}`,
      cap(joinParts([s.text, s.look ? `看图重点：${s.look}。` : '']), 760),
      link,
    );
  });
  (c.whys || []).forEach((w, i) => {
    add(`course-${c.id}-why-${i + 1}`, 'course', `${c.title} · ${w.title}`, cap(w.text, 520), link);
  });
  (c.quiz || []).forEach((q, i) => {
    const ans = Array.isArray(q.options) ? q.options[q.answer] : '';
    add(
      `course-${c.id}-quiz-${i + 1}`, 'course', `${c.title} · 测验题`,
      cap(joinParts([`题目：${q.q}`, ans ? `正确答案：${ans}。` : '', q.explain ? `讲解：${q.explain}` : '']), 420),
      link,
    );
  });
}

/* ---------- 三大减速器对比（关节模组） ---------- */
if (D.reducer) {
  const r = D.reducer;
  for (const t of r.types || []) {
    add(
      `reducer-${t.id}`, 'course', `${t.name}（三大减速器对比）`,
      cap(joinParts([
        `${t.name}（${t.en || ''}）：${t.tagline || ''}。`,
        t.input ? `输入：${t.input}。` : '',
        t.mesh ? `啮合：${t.mesh}。` : '',
        t.output ? `输出：${t.output}。` : '',
        t.teeth ? `齿数：${t.teeth}。` : '',
        t.ratioText ? `速比算例：${t.ratioText}，约 ${t.ratio}:1，${t.direction || ''}。` : '',
        t.turns || '',
        t.note ? `选型提示：${t.note}。` : '',
        (t.steps || []).map((s) => `${s.title}：${s.text}`).join(' '),
      ]), 760),
      `#/reducers?type=${t.id}`,
    );
  }
  if (r.compare) {
    add(
      'reducer-compare', 'course', '三大减速器怎么选：谐波、行星、RV 对比',
      cap(joinParts([
        r.intro,
        '谐波减速器速比大（算例 50:1）、体积小、回差小，适合腕部等空间紧的关节，但柔轮是弹性件、刚度和寿命要核对。',
        '行星减速器结构直观、速比小（算例 4:1）、效率高、成本低，适合需要转速的关节。',
        'RV 减速器速比大（算例约 33:1）、刚度高、抗冲击，适合腰部、髋部等大负载关节，但体积重量大。',
        r.compare.speedNote, r.compare.torqueNote, r.compare.selectNote,
      ]), 760),
      '#/reducers',
    );
  }
}

/* ---------- 数据采集文章（按小节切分） ---------- */
if (D.dataCollection?.articleHtml) {
  const html = D.dataCollection.articleHtml;
  const sections = html.split(/<h2[^>]*>/i).slice(1);
  sections.forEach((sec, i) => {
    const titleMatch = sec.match(/^([\s\S]*?)<\/h2>/i);
    const title = titleMatch ? clean(titleMatch[1]) : `数据采集 · 第${i + 1}节`;
    const body = clean(sec.replace(/^[\s\S]*?<\/h2>/i, ''));
    // 跳过写作说明类小节
    if (/内容性质|写作原则|待确认清单|来源与参考/.test(title) || body.length < 60) return;
    add(`dc-${i + 1}`, 'course', `数据采集 · ${title}`, cap(body, 680), '#/dc/article');
  });
  (D.dataCollection.quiz || []).forEach((q, i) => {
    const ans = Array.isArray(q.options) ? q.options[q.answer] : '';
    add(
      `dc-quiz-${i + 1}`, 'course', '数据采集 · 测验题',
      cap(joinParts([`题目：${q.q}`, ans ? `正确答案：${ans}。` : '', q.explain ? `讲解：${q.explain}` : '']), 420),
      '#/dc/quiz',
    );
  });
}

/* ---------- 机器人 / 机械臂 / 零部件档案 ---------- */
const FIELD_LABELS = {
  height: '身高', weight: '重量', dof: '自由度', payload: '负载', speed: '速度',
  sensors: '传感器', compute: '算力', runtime: '续航', price: '售价',
  release: '发布', use: '用途', model_alias: '别名',
};
function fieldsText(item, maxFields = 9) {
  const f = item.fields || {};
  const parts = [];
  const seen = new Set();
  const push = (label, v) => {
    if (isUnknown(v) || seen.has(label)) return;
    seen.add(label);
    parts.push(`${label} ${clean(v)}`);
  };
  // 顶层常用字段优先
  push('身高', item.height); push('重量', item.weight); push('自由度', item.dof);
  push('发布', item.year); push('售价', item.price);
  for (const [k, v] of Object.entries(f)) {
    if (k === 'company_en') continue;
    push(FIELD_LABELS[k] || k, v);
    if (parts.length >= maxFields) break;
  }
  return parts.join('；');
}
for (const r of D.robots || []) {
  add(
    `robot-${r.id}`, 'robot', r.name,
    cap(joinParts([
      `${r.name} 是${r.companyShort || r.company || ''}的人形机器人。`,
      r.summary,
      fieldsText(r) ? `关键参数：${fieldsText(r)}。` : '',
    ]), 560),
    `#/robots/${r.id}`,
  );
}
for (const a of D.arms || []) {
  add(
    `arm-${a.id}`, 'robot', a.name,
    cap(joinParts([
      `${a.name} 是${a.companyShort || a.company || ''}的机械臂。`,
      a.summary,
      fieldsText(a) ? `关键参数：${fieldsText(a)}。` : '',
    ]), 560),
    `#/robots/${a.id}`,
  );
}
for (const p of D.parts || []) {
  add(
    `part-${p.id}`, 'part', p.name,
    cap(joinParts([
      `${p.name}，${p.companyShort || p.company || ''}的关键零部件。`,
      p.summary,
      fieldsText(p) ? `关键参数：${fieldsText(p)}。` : '',
    ]), 560),
    `#/robots/${p.id}`,
  );
}

/* ---------- AI 大模型卡片 + 概念文章 ---------- */
for (const a of D.aiCards || []) {
  add(
    `ai-${a.id}`, 'ai', a.name,
    cap(joinParts([
      `${a.name}（${a.vendor || ''}，${a.kind || ''}）。`,
      a.intro,
      a.pros?.length ? `优点：${a.pros.slice(0, 3).join('；')}。` : '',
      a.cons?.length ? `短板：${a.cons.slice(0, 2).join('；')}。` : '',
    ]), 680),
    `#/ai/${a.id}`,
  );
}
for (const art of D.articles || []) {
  add(`article-${art.id}`, 'ai', art.title, cap(art.body, 760), `#/article/${art.id}`);
}

/* ---------- 术语词典 ---------- */
const termById = new Map((G.terms || []).map((t) => [t.id, t]));
const catName = new Map((G.categories || []).map((c) => [c.id, c.name]));
for (const t of G.terms || []) {
  const rel = [...(t.rel || []), ...(t.see || [])]
    .map((id) => termById.get(id)?.t).filter(Boolean);
  add(
    `term-${t.id}`, 'term', t.t,
    cap(joinParts([
      `${t.t}${t.en ? `（${t.en}）` : ''}，术语词典「${catName.get(t.cat) || t.cat}」类。`,
      t.def,
      t.detail || '',
      t.example ? `案例：${t.example}` : '',
      rel.length ? `相关术语：${[...new Set(rel)].join('、')}。` : '',
    ]), 760),
    `#/glossary/${t.id}`,
  );
}

/* ---------- 新闻总结事件（每周/每月大事件） ---------- */
for (const s of SUMMARIES) {
  (s.events || []).forEach((e, i) => {
    add(
      `news-${s.id}-${i + 1}`, 'news', e.headline,
      cap(joinParts([
        `${s.category}${s.period === 'monthly' ? '每月' : '每周'}大事件（${s.dateRange}）${e.date ? `，${e.date}` : ''}：${e.headline}。`,
        e.detail,
        e.source ? `来源：${e.source}。` : '',
      ]), 520),
      '#/news',
    );
  });
}

/* ---------- 写出 + 统计 ---------- */
const payload = {
  generated: new Date().toISOString(),
  note: '由 scripts/build-knowledge.mjs 从平台内容蒸馏生成，勿手改；内容更新后重跑脚本。',
  count: entries.length,
  entries,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const json = JSON.stringify(payload);
fs.writeFileSync(OUT, json);

const byType = {};
let textChars = 0;
for (const e of entries) {
  byType[e.type] = (byType[e.type] || 0) + 1;
  textChars += e.text.length;
}
console.log(`知识库已生成：${path.relative(ROOT, OUT)}`);
console.log(`条目总数 ${entries.length}，各类型：${Object.entries(byType).map(([k, v]) => `${k}=${v}`).join(' ')}`);
console.log(`文本总字数 ${textChars}，文件体积 ${(Buffer.byteLength(json) / 1024).toFixed(1)} KB`);
console.log(`已排除未上线课程：${[...EXCLUDE_COURSE_IDS].join(', ') || '无'}`);
