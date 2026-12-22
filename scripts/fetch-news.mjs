// 具身智能人形机器人知识平台 · 新闻抓取脚本
// 位置：仓库 scripts/fetch-news.mjs（配合 .github/workflows/news-hourly.yml 每小时跑）
// 环境变量：SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY（GitHub Secrets 里放，不要写进代码）
//           TRANSLATE：google（默认，用 Google 免费端点把英文全文译成中文）或 off（不翻译，只存原文）
// 行为：从下面 FEEDS 逐个抓 RSS → 按关键词过滤到具身智能/人形机器人/AI 相关 →
//       只处理库里还没有的新文章（先查已有 id，避免每小时重复抓文章页、重复调翻译；
//       已入库但缺译文的旧文章每轮顺带补译）→
//       取图（media:content 取最大 → 文章页 og:image 原图 → media:thumbnail（BBC 的
//       ichef 缩略图把宽度改成 1024）→ enclosure 仅 image/* → 正文 HTML 里 w×h 最大的
//       <img>；取不到留空，不编图、不占位）→
//       全文（IT之家：RSS description 本身就是全文；其余源：抓文章页正文提取，零新增依赖，
//       纯 fetch + 正则；Robot Report 被 Cloudflare 机器人验证挡住，RSS 和文章页都抓不到，
//       该源失败即跳过，不阻塞其他源）→
//       英文全文翻译（TRANSLATE=google 时调 Google 翻译免费端点，分段译；该端点对同一 IP
//       连续大量调用会 429，因此每轮最多译 10 篇、失败重试 1 次、连续失败 2 次即熔断，
//       未译出的下轮继续补译；失败则只存英文原文，content_zh 留空，不阻塞写入）→
//       去重（链接 sha256 前 16 位作 id）→ upsert 进 Supabase news 表 → 删 60 天前的旧闻。
// 单个源失败只跳过该源；全部源失败或写库失败才以非零退出。
import { createHash } from 'node:crypto';
import Parser from 'rss-parser';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('缺少环境变量 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY（请在仓库 Settings → Secrets and variables → Actions 里添加）。');
  process.exit(1);
}
// 翻译开关：google（默认）| off。Google 免费端点无需密钥；被限流/失败时只存英文原文，不阻塞。
const TRANSLATE_MODE = (process.env.TRANSLATE || 'google').toLowerCase() === 'off' ? 'off' : 'google';
// BACKFILL=1：回填模式，不跳过已入库文章（用于一次性刷新旧文章的图和全文；
// 平时不要开，否则每小时重复抓文章页、重复调翻译）。
const BACKFILL = process.env.BACKFILL === '1';

// 关键词：标题或摘要命中任一才收录（综合源需要过滤；机器人专业源不过滤）
const ROBOT_KW = ['机器人', '人形', '具身', '灵巧手', '机械臂', '仿人', '四足', '双足', 'robot', 'humanoid', 'embodied', 'dexterous', 'manipulator', 'quadruped', 'biped'];
const AI_KW = ['大模型', '人工智能', 'AI ', 'AI，', 'AI。', 'LLM', 'VLA', 'multimodal', '多模态', 'agent', '智能体', 'GPT', 'Claude', 'Gemini', 'DeepSeek', 'Qwen', '通义', '豆包', 'Kimi', '智谱', '阶跃', 'openai', 'anthropic', 'google deepmind'];
const FEEDS = [
  { name: 'IT之家', url: 'https://www.ithome.com/rss/', filter: true, fullTextInRss: true },
  { name: 'The Robot Report', url: 'https://www.therobotreport.com/feed/', filter: false },
  { name: 'TechCrunch AI', url: 'https://techcrunch.com/category/artificial-intelligence/feed/', filter: true },
  { name: 'Hugging Face Blog', url: 'https://huggingface.co/blog/feed.xml', filter: false },
  { name: 'BBC Technology', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml', filter: true },
];

// 每源每轮最多处理 20 条（feed 按时间倒序，取最新的 20 条；配合已有 id 跳过，
// 既保证每小时只抓新文章、只译新文章，又避免首轮回填时一次抓上百个文章页、调上百次翻译）
const MAX_ITEMS_PER_FEED = 20;

const parser = new Parser({
  timeout: 15000,
  headers: { 'User-Agent': 'eihk-news-bot/1.0 (+https://jushenzhineng.pages.dev)' },
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail'],
      ['content:encoded', 'contentEncoded'],
    ],
  },
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => String(s || '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; } })
  .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ''; } });
const stripHtml = (s) => unescapeHtml(String(s || '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
// RSS description 里的 <p> 段落：按段抽出来、用 \n\n 连接，保留原文分段。
// （之前直接 stripHtml 会把全部空白压成一个空格，IT之家全文存成一长串、前端没法分段。）
const parasFromHtml = (html) => {
  const scope = String(html || '').replace(/<br\s*\/?>/gi, '\n\n');
  const paras = [...scope.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => stripHtml(m[1]))
    .filter((t) => t.length > 0);
  return paras.length ? paras.join('\n\n').slice(0, 20000) : null;
};
// 抓文章页（零新增依赖，纯 fetch；15 秒超时，失败抛错由调用方接住降级）
const fetchText = async (url, timeoutMs = 15000) => {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return await res.text();
};

// ---------- 图片 ----------
// BBC ichef 缩略图：/ace/standard/240/ 只是 240px 宽的裁切版，同一张图改宽度参数即得原图
// （实测 1024→1024×575、1536→1536×863；详情页用 1024 足够）。
const upscaleImageUrl = (u) => {
  const m = String(u || '').match(/^(https:\/\/ichef\.bbci\.co\.uk\/[^/]+\/standard\/)\d+(\/.*)$/);
  return m ? m[1] + '1024' + m[2] : u;
};
// 正文 HTML 里所有 <img>，按 w/h 属性取最大的一张（IT之家 description 的图带 w/h，如 1440×810）
const pickImageFromHtml = (html) => {
  let best = '', bestScore = -1, first = '';
  for (const m of String(html || '').matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = (tag.match(/src=["']([^"']+)["']/i) || [])[1];
    if (!src) continue;
    if (!first) first = src.trim();
    const w = parseInt((tag.match(/\bw=["']?(\d+)/i) || [])[1] || 0, 10) || 0;
    const h = parseInt((tag.match(/\bh=["']?(\d+)/i) || [])[1] || 0, 10) || 0;
    const score = w * h;
    if (score > bestScore) { bestScore = score; best = src.trim(); }
  }
  return best || first || null;
};
const attrUrl = (o) => String((o && (o.$?.url || o.url)) || '').trim();
const pickImage = (item) => {
  const mc = item.mediaContent;
  if (Array.isArray(mc) && mc.length) {
    let best = '', bestScore = -1;
    for (const m of mc) {
      const u = attrUrl(m);
      if (!u) continue;
      const a = m.$ || {};
      const score = (parseInt(a.width || 0, 10) || 0) * (parseInt(a.height || 0, 10) || 0)
        || (parseInt(a.fileSize || 0, 10) || 0);
      if (score >= bestScore) { bestScore = score; best = u; }
    }
    if (best) return best;
  }
  // media:thumbnail：BBC 只有 240px 缩略图，先放大到 1024；文章页 og:image（1200px）更清晰时由调用方覆盖
  const thumb = attrUrl(item.mediaThumbnail);
  if (thumb) return upscaleImageUrl(thumb);
  const enc = item.enclosure;
  if (enc && enc.url && /^image\//i.test(enc.type || '')) return enc.url.trim();
  const html = item.contentEncoded || item.content || item.description || '';
  const img = pickImageFromHtml(html);
  if (img) return img;
  return null;
};

// ---------- 全文提取（纯正则，零新增依赖） ----------
// 正文容器优先级：Hugging Face 的 .blog-content → <article> → <main> → 全页。
// 先删 <figure>/<script>/<style>，再取 <p> 文本，过滤图注、导航等杂段。
const JUNK_PARA = /^(image source|image caption|more from this author|back to articles|share this|advertisement|getty images$)/i;
const extractArticle = (html) => {
  let scope = html;
  const blogIdx = html.search(/<div[^>]*class="[^"]*blog-content[^"]*"/i);
  if (blogIdx >= 0) {
    scope = html.slice(blogIdx);
  } else {
    const am = html.match(/<article[\s>][\s\S]*?<\/article>/i) || html.match(/<main[\s>][\s\S]*?<\/main>/i);
    if (am) scope = am[0];
  }
  scope = scope
    .replace(/<figure[\s>][\s\S]*?<\/figure>/gi, ' ')
    .replace(/<figcaption[\s>][\s\S]*?<\/figcaption>/gi, ' ')
    .replace(/<script[\s>][\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s>][\s\S]*?<\/style>/gi, ' ');
  const paras = [...scope.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => stripHtml(m[1]))
    .filter((t) => t.length > 20 && !JUNK_PARA.test(t));
  return paras.join('\n\n').slice(0, 20000) || null;
};
const ogImage = (html) => {
  const m = html.match(/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
  return m ? unescapeHtml(m[1]).trim() : null;
};

// ---------- 翻译 ----------
// Google 翻译免费端点（translate.googleapis.com，client=gtx，无需密钥；2026-12-22 实测：
// 少量调用可用、英→中质量良好（约 0.9–2.3 秒/次），但同一 IP 连续调几十次会被 429 限流，
// 且限流窗口超过几分钟。因此工作流里只做有限量翻译：每轮最多译 MAX_TRANSLATE_PER_RUN 篇，
// 失败重试 1 次（隔 10 秒），连续失败 2 次即熔断（本轮不再调翻译）；已入库但未译出的文章
// 下一轮每小时重试补译，不会永久丢翻译。失败时抛错，由调用方接住：只存英文原文，
// content_zh 留空，不阻塞写入。
const MAX_TRANSLATE_PER_RUN = 10;
let translateAttempts = 0, translateConsecutiveFails = 0, translateTripped = false;
async function translateGoogle(text) {
  const chunks = [];
  let cur = '';
  for (const para of text.split(/\n\n+/)) {
    if (cur && (cur + '\n\n' + para).length > 3500) { chunks.push(cur); cur = para; }
    else cur = cur ? cur + '\n\n' + para : para;
  }
  if (cur) chunks.push(cur);
  const out = [];
  for (const c of chunks) {
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const u = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=' + encodeURIComponent(c);
        const res = await fetch(u, { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error('翻译接口 HTTP ' + res.status);
        const j = await res.json();
        out.push(j[0].map((x) => (x && x[0]) || '').join(''));
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
        if (attempt === 0) await sleep(10000);
      }
    }
    if (lastErr) throw lastErr;
    await sleep(200);
  }
  // 术语修正：Google 翻译常把 AI 语境里的 LLM 译成“法学硕士”，统一纠为“大语言模型”
  return out.join('\n\n').replace(/法学硕士/g, '大语言模型');
}
// 翻译一篇文章：受每轮预算 + 熔断保护；返回译文或 null（null 表示本轮不译/失败，调用方存英文原文）
async function tryTranslate(content) {
  if (TRANSLATE_MODE !== 'google' || translateTripped) return null;
  if (translateAttempts >= MAX_TRANSLATE_PER_RUN) return null;
  translateAttempts++;
  try {
    const zh = await translateGoogle(content);
    translateConsecutiveFails = 0;
    return zh;
  } catch (e) {
    translateConsecutiveFails++;
    console.log(`  翻译失败（连续 ${translateConsecutiveFails} 次）：${e.message}`);
    if (translateConsecutiveFails >= 2) {
      translateTripped = true;
      console.log('  翻译已熔断：本轮剩余文章不再调翻译接口，下一轮重试补译。');
    }
    return null;
  }
}

const hit = (text, kws) => { const t = ' ' + text.toLowerCase() + ' '; return kws.some(k => t.includes(k.toLowerCase())); };
const categoryOf = (text) => (hit(text, ROBOT_KW) ? '具身智能' : hit(text, AI_KW) ? 'AI 大模型' : '科技新闻');

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

// 只处理新文章：先查库里已有的 id，已入库的跳过（避免每小时重复抓文章页、重复调翻译）。
// 同时记下“已有英文全文但还没译文”的旧文章，本轮顺带补译（翻译失败/预算用完的下轮继续补）。
let existingIds = new Set();
const needsTranslation = new Map(); // id -> 英文全文
try {
  const { data } = await supabase.from('news').select('id,content,content_zh,content_lang').limit(500);
  if (data) {
    for (const r of data) {
      existingIds.add(String(r.id));
      if (r.content_lang === 'en' && r.content && !r.content_zh) needsTranslation.set(String(r.id), r.content);
    }
  }
  console.log(`库里已有 ${existingIds.size} 条，其中 ${needsTranslation.size} 条待补译，${BACKFILL ? '回填模式：已入库文章也重新抓取' : '将跳过已入库文章'}`);
} catch (e) {
  console.log('查询已有 id 失败，本次不过滤（可能重复抓页/重复翻译）: ' + e.message);
}

const rows = [];
const seen = new Set();
let skippedExisting = 0, fullTextCount = 0, translatedCount = 0;
for (const feed of FEEDS) {
  try {
    const parsed = await parser.parseURL(feed.url);
    let kept = 0, gotFull = 0, gotZh = 0;
    for (const item of (parsed.items || []).slice(0, MAX_ITEMS_PER_FEED)) {
      const title = stripHtml(item.title);
      const url = (item.link || '').trim();
      if (!title || !url || seen.has(url)) continue;
      const summary = stripHtml(item.contentSnippet || item.content || '').slice(0, 300);
      const text = title + ' ' + summary;
      if (feed.filter && !hit(text, [...ROBOT_KW, ...AI_KW])) continue;
      seen.add(url);
      const id = createHash('sha256').update(url).digest('hex').slice(0, 16);
      if (existingIds.has(id) && !BACKFILL) { skippedExisting++; continue; }
      const published = item.isoDate || item.pubDate || null;

      // 全文 + 配图
      let content = null, contentLang = null, imageUrl = pickImage(item);
      if (feed.fullTextInRss) {
        // IT之家：RSS description 本身就是全文（含图，图已是原图尺寸，如 1440×810）；
        // 按 <p> 抽段落保留分段，抽不到段落时才退回整串 stripHtml
        content = parasFromHtml(item.content || item.contentEncoded || '') || stripHtml(item.content || item.contentEncoded || '').slice(0, 20000) || null;
        contentLang = content ? 'zh' : null;
      } else {
        // 其余源：抓文章页，一次请求同时拿 og:image 原图 + 正文
        try {
          const html = await fetchText(url);
          const og = ogImage(html);
          if (og) imageUrl = og;
          content = extractArticle(html);
          contentLang = content ? 'en' : null;
        } catch (e) {
          console.log(`  [${feed.name}] 文章页抓取失败，只存标题摘要：${url}（${e.message}）`);
        }
      }
      if (content) { gotFull++; fullTextCount++; }

      // 英文全文 → 中文（受每轮预算与熔断保护；失败或预算用完则只存英文原文，下轮补译）
      let contentZh = null;
      if (content && contentLang === 'en') {
        contentZh = await tryTranslate(content);
        if (contentZh) { gotZh++; translatedCount++; }
      }

      rows.push({
        id,
        title: title.slice(0, 200),
        summary,
        url: url.slice(0, 500),
        image_url: imageUrl,
        source_name: feed.name,
        category: categoryOf(text),
        published_at: published ? new Date(published).toISOString() : new Date().toISOString(),
        content,
        content_zh: contentZh,
        content_lang: contentLang,
      });
      kept++;
    }
    console.log(`[${feed.name}] 抓到 ${parsed.items?.length || 0} 条，收录 ${kept} 条（全文 ${gotFull} 条，翻译 ${gotZh} 条）`);
  } catch (e) {
    console.log(`[${feed.name}] 抓取失败，跳过：${e.message}`);
  }
}

if (!rows.length && !needsTranslation.size) {
  console.log(`本次无新文章（已入库跳过 ${skippedExisting} 条），无需写入，退出码 0。`);
  process.exit(0);
}

// 给已入库的旧文章补译文（每轮预算内；只更新 content_zh，不动其他列）
let backfillCount = 0;
if (needsTranslation.size) {
  for (const [id, content] of needsTranslation) {
    if (translateAttempts >= MAX_TRANSLATE_PER_RUN || translateTripped) break;
    const zh = await tryTranslate(content);
    if (zh) { rows.push({ id, content_zh: zh }); backfillCount++; }
  }
  if (backfillCount) console.log(`补译旧文章 ${backfillCount} 条（剩余待补译 ${needsTranslation.size - backfillCount} 条，下轮继续）。`);
}

if (!rows.length) {
  console.log('本次无可写入内容（无新文章、补译也未成功），退出码 0。');
  process.exit(0);
}

const { error } = await supabase.from('news').upsert(rows, { onConflict: 'id' });
if (error) {
  console.error('写入 Supabase 失败：' + error.message);
  process.exit(1);
}
// 清理 60 天前的旧闻，保持表小巧
const cutoff = new Date(Date.now() - 60 * 86400e3).toISOString();
await supabase.from('news').delete().lt('published_at', cutoff);
console.log(`完成：共写入/更新 ${rows.length} 条新闻（新文章全文 ${fullTextCount} 条，新文章翻译 ${translatedCount} 条，补译旧文章 ${backfillCount} 条；已入库跳过 ${skippedExisting} 条）。`);
