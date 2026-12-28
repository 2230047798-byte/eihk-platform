// 具身智能人形机器人知识平台 · 新闻抓取脚本
// 位置：仓库 scripts/fetch-news.mjs（配合 .github/workflows/news-hourly.yml 每小时跑）
// 环境变量：SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY（GitHub Secrets 里放，不要写进代码）
//           TRANSLATE：google（默认，用 Google 免费端点把英文全文译成中文）或 off（不翻译，只存原文）
// 行为：从下面 FEEDS 逐个抓 RSS → 按相关性门槛过滤（标题信号优先，消费品/无关标题排除，
//       见 assessNews；机器人专业源与 Hugging Face Blog 不过门槛）→ 分类同样标题优先 →
//       每轮顺带清理库里已有新闻（删无关条目、修正分类，待删超一半时保险丝跳过删除）→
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
//       英文标题翻译（2026-12-28 用户指出标题没翻译：英文标题批量译成中文存 title_zh，
//       前端列表/详情优先显示中文题、英文原题折叠在「英文原文」里；已有英文标题每轮
//       顺带回填，批量 10 条/次、每轮最多 60 条，与全文翻译共用熔断。title_zh 列未建时
//       自动跳过标题翻译、照常抓取写入，建列后下一轮自动生效）→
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

// ---------- 相关性门槛 + 分类 ----------
// 2026-12-28 用户指出九号电摩被标成「AI 大模型」：旧规则是标题或摘要任一关键词命中即收录、
// 任一命中即定类，且「智能体验」会误命中「智能体」。新规则（与 js/cloud.js 的前端过滤保持一致，
// 改一处要同步另一处）：
//   标题信号优先——标题命中强词才直接收录；标题只有弱信号（裸 AI）需摘要有强词配合；
//   标题无信号需摘要 ≥2 个不同强词。消费品/无关标题（电摩、游戏本、手机官宣等）直接排除，
//   除非标题含核心主题词（机器人/具身/大模型/智能体/多模态/人工智能/模型）。
//   分类同样标题优先：标题有机器人强词 → 具身智能；标题有 AI 强词 → AI 大模型
//   （摘要机器人强词明显占优时归具身，如智能体控制机器人）；无标题信号看摘要。
// 机器人专业源（The Robot Report）与 Hugging Face Blog 不过门槛（整源相关），但分类照此规则。
const ROBOT_STRONG = ['机器人', '人形', '具身', '灵巧手', '机械臂', '四足', '双足', '仿人',
  '运动控制', '遥操作', '宇树', '智元', '优必选', '波士顿动力', '擎天柱',
  'humanoid', 'embodied', 'quadruped', 'biped', 'dexterous', 'manipulator', 'robot',
  'isaac', 'mujoco', 'sim-to-real', 'sim2real', 'teleoperation', 'boston dynamics',
  'optimus', 'agility robotics', 'apptronik'];
const AI_STRONG = ['大模型', '大语言模型', '语言模型', '多模态', '智能体', '人工智能', '生成式',
  '神经网络', '深度学习', '机器学习', '推理模型', '开源模型', '通义', '豆包', '月之暗面',
  '智谱', '阶跃', '混元', '文心', '讯飞星火', '腾讯元宝', '百川', '零一万物', '可灵', '即梦',
  'ai模型', 'ai 模型', 'ai芯片', 'ai 芯片', 'ai搜索', 'ai 搜索', 'ai数据中心', 'ai 数据中心',
  'ai安全', '算力', '火山引擎', '奥特曼', '英伟达', '预训练', '微调', '文生图', '文生视频', '编程助手',
  'llm', 'vla', 'multimodal', 'agent', 'gpt', 'claude', 'gemini', 'deepseek', 'qwen', 'kimi',
  'glm', 'openai', 'anthropic', 'deepmind', 'grok', 'llama', 'mistral', 'chatgpt', 'aigc',
  'altman', 'amodei', 'hassabis', 'lecun', 'karpathy', 'nvidia', 'ai model', 'ai chip',
  'ai safety', 'ai lab', 'model', 'inference', 'fine-tuning', 'moe', 'parameters', 'benchmark',
  'transformer', 'diffusion', 'embedding', 'speech model', 'vision-language', 'open-weight',
  'open weight', 'tokenizer', 'language model', 'foundation model', 'chatbot', 'copilot',
  'sora', 'cursor', 'windsurf', 'devin', 'manus', 'runway', 'midjourney'];
const EXCLUDE_TITLE = ['电摩', '电动摩托', '电动车', '汽车', '新车', '轿车', 'suv', '手机发布',
  '手机官宣', '系列手机', '游戏本', '笔记本', '平板电脑', '内存条', 'lpdimm', 'dram', '迷你主机',
  '游戏', '电竞', '蛋白粉', '劲酒', '白酒', '电视', '耳机', '智能手表', '手环', '冰箱', '空调',
  '洗衣机', 'ipod'];
const CORE_TITLE = ['机器人', '具身', '大模型', '智能体', '多模态', '人工智能', '模型'];
const EXEMPT_SOURCES = ['The Robot Report', 'Hugging Face Blog'];
const normText = (s) => String(s || '').toLowerCase()
  .replace(/智能体验|智能体育/g, '智能').replace(/聊天机器人/g, '聊天模型');
const kwHits = (text, kws) => kws.filter((k) => text.includes(k));
function assessNews(title, summary) {
  const t = normText(title), s = normText(summary);
  const tRobot = kwHits(t, ROBOT_STRONG), tAI = kwHits(t, AI_STRONG);
  const tWeak = /(^|[^a-z])ai([^a-z]|$)/.test(t);
  const sRobot = kwHits(s, ROBOT_STRONG), sAI = kwHits(s, AI_STRONG);
  const excluded = EXCLUDE_TITLE.some((k) => t.includes(k));
  const core = CORE_TITLE.some((k) => t.includes(k));
  let keep = false;
  if (excluded && !core) keep = false;
  else if (tRobot.length || tAI.length) keep = true;
  else if (tWeak && (sRobot.length || sAI.length)) keep = true;
  else if (sRobot.length + sAI.length >= 2) keep = true;
  let category = '科技新闻';
  if (tRobot.length) category = '具身智能';
  else if (tAI.length) category = (sRobot.length >= 2 && sRobot.length > sAI.length) ? '具身智能' : 'AI 大模型';
  else if (sRobot.length && sRobot.length >= sAI.length) category = '具身智能';
  else if (sAI.length) category = 'AI 大模型';
  return { keep, category };
}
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

// ---------- 标题翻译 ----------
// 英文标题判定：正文语言为 en，或标题以拉丁字母为主（中文标题里夹 GPT/Claude 等
// 模型名不算英文标题）。中文标题 title_zh 留空，前端退回原题。
function isEnglishTitle(title, lang) {
  if (lang === 'en') return true;
  const t = String(title || '');
  const ascii = (t.match(/[A-Za-z]/g) || []).length;
  const cjk = (t.match(/[\u4e00-\u9fff]/g) || []).length;
  return ascii >= 4 && ascii > cjk * 2;
}
// 标题短，批量译：多条标题换行拼接一次调用，译文按行拆回并校验行数；
// 行数对不上（接口合并/拆分了行）就逐条退回单译。标题批次有独立的每轮上限，
// 但与全文翻译共用同一熔断（连续失败 2 次本轮停译），避免把免费端点打到 429。
const MAX_TITLES_PER_RUN = 60;
const MAX_TITLE_BATCHES_PER_RUN = 10;
let titleBatchAttempts = 0;
async function tryTranslateTitleBatch(titles) {
  if (TRANSLATE_MODE !== 'google' || translateTripped) return null;
  if (titleBatchAttempts >= MAX_TITLE_BATCHES_PER_RUN) return null;
  titleBatchAttempts++;
  try {
    const zh = await translateGoogle(titles.join('\n'));
    const lines = zh.split('\n').map((x) => x.trim());
    translateConsecutiveFails = 0;
    if (lines.length === titles.length && lines.every(Boolean)) return lines;
    return null;
  } catch (e) {
    translateConsecutiveFails++;
    console.log(`  标题翻译失败（连续 ${translateConsecutiveFails} 次）：${e.message}`);
    if (translateConsecutiveFails >= 2) {
      translateTripped = true;
      console.log('  翻译已熔断：本轮剩余内容不再调翻译接口，下一轮重试补译。');
    }
    return null;
  }
}
// 批量翻译一组标题，返回与入参对齐的数组（译不出的位置为 null，下轮再补）
async function translateTitles(titles) {
  const out = new Array(titles.length).fill(null);
  for (let i = 0; i < titles.length; i += 10) {
    const chunk = titles.slice(i, i + 10);
    let res = await tryTranslateTitleBatch(chunk);
    if (!res && chunk.length > 1 && !translateTripped) {
      res = [];
      for (const t of chunk) {
        const one = await tryTranslateTitleBatch([t]);
        res.push(one ? one[0] : null);
      }
    }
    if (res) res.forEach((v, j) => { out[i + j] = v; });
    if (translateTripped) break;
  }
  return out;
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

// 只处理新文章：先查库里已有的 id，已入库的跳过（避免每小时重复抓文章页、重复调翻译）。
// 同时记下“已有英文全文但还没译文”的旧文章，本轮顺带补译（翻译失败/预算用完的下轮继续补）。
// 已有行全量留一份给下面的清理环节（删无关、修分类）。
let existingIds = new Set();
let existingRows = [];
const needsTranslation = new Map(); // id -> 英文全文
const needsTitleZh = new Map(); // id -> 英文标题（已有行缺 title_zh，本轮回填）
let titleZhColumn = true; // title_zh 列未建时置 false，本轮跳过标题翻译、不写该列
try {
  let { data, error } = await supabase.from('news').select('id,title,title_zh,summary,category,source_name,content,content_zh,content_lang').limit(1000);
  if (error && /title_zh/.test(error.message || '')) {
    titleZhColumn = false;
    console.log('news 表尚无 title_zh 列，本轮跳过标题翻译（建列后下一轮自动生效）。');
    ({ data, error } = await supabase.from('news').select('id,title,summary,category,source_name,content,content_zh,content_lang').limit(1000));
  }
  if (error) throw new Error(error.message);
  if (data) {
    existingRows = data;
    for (const r of data) {
      existingIds.add(String(r.id));
      if (r.content_lang === 'en' && r.content && !r.content_zh) needsTranslation.set(String(r.id), r.content);
      if (titleZhColumn && !r.title_zh && isEnglishTitle(r.title, r.content_lang)) needsTitleZh.set(String(r.id), r.title);
    }
  }
  console.log(`库里已有 ${existingIds.size} 条，其中 ${needsTranslation.size} 条待补译全文、${needsTitleZh.size} 条待补译标题，${BACKFILL ? '回填模式：已入库文章也重新抓取' : '将跳过已入库文章'}`);
} catch (e) {
  console.log('查询已有 id 失败，本次不过滤（可能重复抓页/重复翻译）: ' + e.message);
}

// 清理已有新闻：按新门槛删除无关条目、修正分类（每小时跑，旧噪声一轮清掉）。
// 保险丝：待删超过已有行数一半说明规则可能误伤，跳过删除只修分类并大声日志。
// 清理失败只日志、不阻塞抓取写入。返回已删 id 集合（补译名单要同步剔除）。
async function cleanupExisting() {
  const deleted = new Set();
  if (!existingRows.length) return deleted;
  try {
    const toDelete = [], toRecat = [];
    for (const r of existingRows) {
      const a = assessNews(r.title, r.summary || '');
      if (!a.keep && !EXEMPT_SOURCES.includes(r.source_name)) toDelete.push(String(r.id));
      else if (a.category !== r.category) toRecat.push({ id: String(r.id), category: a.category });
    }
    if (toDelete.length > existingRows.length / 2) {
      console.log(`清理保险丝触发：待删 ${toDelete.length}/${existingRows.length} 条超过一半，疑似规则误伤，本轮跳过删除（分类修正照常）。`);
    } else if (toDelete.length) {
      for (let i = 0; i < toDelete.length; i += 100) {
        const chunk = toDelete.slice(i, i + 100);
        const { error } = await supabase.from('news').delete().in('id', chunk);
        if (error) throw new Error('删除无关新闻失败：' + error.message);
        chunk.forEach((id) => deleted.add(id));
      }
    }
    if (toRecat.length) {
      for (let i = 0; i < toRecat.length; i += 100) {
        const { error } = await supabase.from('news').upsert(toRecat.slice(i, i + 100), { onConflict: 'id' });
        if (error) throw new Error('修正新闻分类失败：' + error.message);
      }
    }
    if (deleted.size || toRecat.length) console.log(`清理已有新闻：删除无关 ${deleted.size} 条，修正分类 ${toRecat.length} 条。`);
  } catch (e) {
    console.log('清理已有新闻失败（不阻塞本轮抓取）: ' + e.message);
  }
  return deleted;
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
      const assessed = assessNews(title, summary);
      if (feed.filter && !assessed.keep) continue;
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
        category: assessed.category,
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

// 清理已有新闻（删无关、修分类）；已删条目从补译名单剔除，避免补译 upsert 复活残行
const deletedIds = await cleanupExisting();
for (const id of deletedIds) { needsTranslation.delete(id); needsTitleZh.delete(id); }

if (!rows.length && !needsTranslation.size && !needsTitleZh.size) {
  console.log(`本次无新文章（已入库跳过 ${skippedExisting} 条），无需写入，退出码 0。`);
  process.exit(0);
}

// 标题翻译：新文章的英文标题 + 已有行缺 title_zh 的回填，合并批量译（每轮最多 60 条）。
// 新文章直接写进待 upsert 的行；已有行只 upsert {id, title_zh}，不动其他列。
// 分类/相关性判定始终用原标题（assessNews 不受影响）。
let titleZhCount = 0;
if (titleZhColumn) {
  const jobs = [];
  const jobIds = new Set();
  for (const r of rows) {
    if (r.title && isEnglishTitle(r.title, r.content_lang) && !jobIds.has(r.id)) {
      jobs.push({ id: r.id, title: r.title, row: r }); jobIds.add(r.id);
    }
  }
  for (const [id, title] of needsTitleZh) {
    if (!jobIds.has(id)) { jobs.push({ id, title }); jobIds.add(id); }
  }
  const capped = jobs.slice(0, MAX_TITLES_PER_RUN);
  if (capped.length) {
    const zhList = await translateTitles(capped.map((j) => j.title));
    zhList.forEach((zh, i) => {
      if (!zh) return;
      const j = capped[i];
      if (j.row) j.row.title_zh = zh.slice(0, 200);
      else rows.push({ id: j.id, title_zh: zh.slice(0, 200) });
      titleZhCount++;
    });
    console.log(`标题翻译：本轮译出 ${titleZhCount}/${capped.length} 条（待译共 ${jobs.length} 条${jobs.length > capped.length ? '，超出每轮上限的下轮继续' : ''}）。`);
  }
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
console.log(`完成：共写入/更新 ${rows.length} 条新闻（新文章全文 ${fullTextCount} 条，新文章翻译 ${translatedCount} 条，补译旧文章 ${backfillCount} 条，标题翻译 ${titleZhCount} 条；已入库跳过 ${skippedExisting} 条）。`);
