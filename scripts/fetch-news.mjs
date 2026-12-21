// 具身智能人形机器人知识平台 · 新闻抓取脚本
// 位置：仓库 scripts/fetch-news.mjs（配合 .github/workflows/news-hourly.yml 每小时跑）
// 环境变量：SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY（GitHub Secrets 里放，不要写进代码）
// 行为：从下面 FEEDS 逐个抓 RSS → 按关键词过滤到具身智能/人形机器人/AI 相关 →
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

// 关键词：标题或摘要命中任一才收录（综合源需要过滤；机器人专业源不过滤）
const ROBOT_KW = ['机器人', '人形', '具身', '灵巧手', '机械臂', '仿人', '四足', '双足', 'robot', 'humanoid', 'embodied', 'dexterous', 'manipulator', 'quadruped', 'biped'];
const AI_KW = ['大模型', '人工智能', 'AI ', 'AI，', 'AI。', 'LLM', 'VLA', 'multimodal', '多模态', 'agent', '智能体', 'GPT', 'Claude', 'Gemini', 'DeepSeek', 'Qwen', '通义', '豆包', 'Kimi', '智谱', '阶跃', 'openai', 'anthropic', 'google deepmind'];
const FEEDS = [
  { name: 'IT之家', url: 'https://www.ithome.com/rss/', filter: true },
  { name: 'The Robot Report', url: 'https://www.therobotreport.com/feed/', filter: false },
  { name: 'TechCrunch AI', url: 'https://techcrunch.com/category/artificial-intelligence/feed/', filter: true },
  { name: 'Hugging Face Blog', url: 'https://huggingface.co/blog/feed.xml', filter: false },
  { name: 'BBC Technology', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml', filter: true },
];

const parser = new Parser({
  timeout: 15000,
  headers: { 'User-Agent': 'eihk-news-bot/1.0 (+https://jushenzhineng.pages.dev)' },
});

const stripHtml = (s) => String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const hit = (text, kws) => { const t = ' ' + text.toLowerCase() + ' '; return kws.some(k => t.includes(k.toLowerCase())); };
const categoryOf = (text) => (hit(text, ROBOT_KW) ? '具身智能' : hit(text, AI_KW) ? 'AI 大模型' : '科技新闻');

const rows = [];
const seen = new Set();
for (const feed of FEEDS) {
  try {
    const parsed = await parser.parseURL(feed.url);
    let kept = 0;
    for (const item of parsed.items || []) {
      const title = stripHtml(item.title);
      const url = (item.link || '').trim();
      if (!title || !url || seen.has(url)) continue;
      const summary = stripHtml(item.contentSnippet || item.content || '').slice(0, 300);
      const text = title + ' ' + summary;
      if (feed.filter && !hit(text, [...ROBOT_KW, ...AI_KW])) continue;
      seen.add(url);
      const id = createHash('sha256').update(url).digest('hex').slice(0, 16);
      const published = item.isoDate || item.pubDate || null;
      rows.push({
        id,
        title: title.slice(0, 200),
        summary,
        url: url.slice(0, 500),
        source_name: feed.name,
        category: categoryOf(text),
        published_at: published ? new Date(published).toISOString() : new Date().toISOString(),
      });
      kept++;
    }
    console.log(`[${feed.name}] 抓到 ${parsed.items?.length || 0} 条，收录 ${kept} 条`);
  } catch (e) {
    console.log(`[${feed.name}] 抓取失败，跳过：${e.message}`);
  }
}

if (!rows.length) {
  console.error('全部新闻源都失败或无新内容，退出码 1。');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const { error } = await supabase.from('news').upsert(rows, { onConflict: 'id' });
if (error) {
  console.error('写入 Supabase 失败：' + error.message);
  process.exit(1);
}
// 清理 60 天前的旧闻，保持表小巧
const cutoff = new Date(Date.now() - 60 * 86400e3).toISOString();
await supabase.from('news').delete().lt('published_at', cutoff);
console.log(`完成：共写入/更新 ${rows.length} 条新闻（来源：${FEEDS.map(f => f.name).join('、')}）。`);
