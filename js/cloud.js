// 具身智能人形机器人知识平台 · 云端能力（Supabase）
// 未配置（cloud-config.js 为空）或 CDN 加载失败时，全部函数静默走本地模式，
// 网站照常可用：进度/收藏只保存在本机，评论与新闻用本地快照。
// 本模块不打印任何 console.error，避免污染验证；失败一律静默返回本地结果。

const cfg = () => (window.CLOUD_CONFIG || {});
// 界面语言：app.js 把 store 挂在 window.__store 上；cloud.js 的错误文案按它返回中/英文
const isEn = () => Boolean(window.__store && window.__store.lang === 'en');
const L = (zh, en) => (isEn() ? en : zh);
export const cloudEnabled = () => Boolean(cfg().supabaseUrl && cfg().supabaseAnonKey && window.supabase);

let client = null;
let user = null;
let syncTimer = null;
let lastSyncAt = 0;
const authListeners = [];

function getClient() {
  if (client) return client;
  if (!cloudEnabled()) return null;
  try {
    client = window.supabase.createClient(cfg().supabaseUrl, cfg().supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  } catch (e) { client = null; }
  return client;
}

function emitAuth() { authListeners.forEach(fn => { try { fn(user); } catch (e) {} }); }
function shortName(u) {
  if (!u) return '';
  const meta = u.user_metadata || {};
  return meta.display_name || (u.email ? u.email.split('@')[0] : '学员');
}

// ---------- 新闻相关性门槛 + 分类（前端过滤，与 scripts/fetch-news.mjs 保持一致，改一处同步另一处） ----------
// 2026-12-28：九号电摩曾被标成「AI 大模型」——旧规则任一关键词命中即收录定类，
// 且「智能体验」误命中「智能体」。新规则标题信号优先、消费品标题排除、分类标题优先。
// 抓取脚本每小时还会清理库中无关条目；前端这层保证列表立刻干净、分类立刻正确。
const NEWS_ROBOT_STRONG = ['机器人', '人形', '具身', '灵巧手', '机械臂', '四足', '双足', '仿人',
  '运动控制', '遥操作', '宇树', '智元', '优必选', '波士顿动力', '擎天柱',
  'humanoid', 'embodied', 'quadruped', 'biped', 'dexterous', 'manipulator', 'robot',
  'isaac', 'mujoco', 'sim-to-real', 'sim2real', 'teleoperation', 'boston dynamics',
  'optimus', 'agility robotics', 'apptronik'];
const NEWS_AI_STRONG = ['大模型', '大语言模型', '语言模型', '多模态', '智能体', '人工智能', '生成式',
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
const NEWS_EXCLUDE_TITLE = ['电摩', '电动摩托', '电动车', '汽车', '新车', '轿车', 'suv', '手机发布',
  '手机官宣', '系列手机', '游戏本', '笔记本', '平板电脑', '内存条', 'lpdimm', 'dram', '迷你主机',
  '游戏', '电竞', '蛋白粉', '劲酒', '白酒', '电视', '耳机', '智能手表', '手环', '冰箱', '空调',
  '洗衣机', 'ipod'];
const NEWS_CORE_TITLE = ['机器人', '具身', '大模型', '智能体', '多模态', '人工智能', '模型'];
const NEWS_EXEMPT_SOURCES = ['The Robot Report', 'Hugging Face Blog'];
function assessNews(title, summary) {
  const norm = (s) => String(s || '').toLowerCase()
    .replace(/智能体验|智能体育/g, '智能').replace(/聊天机器人/g, '聊天模型');
  const hits = (text, kws) => kws.filter((k) => text.includes(k));
  const t = norm(title), s = norm(summary);
  const tRobot = hits(t, NEWS_ROBOT_STRONG), tAI = hits(t, NEWS_AI_STRONG);
  const tWeak = /(^|[^a-z])ai([^a-z]|$)/.test(t);
  const sRobot = hits(s, NEWS_ROBOT_STRONG), sAI = hits(s, NEWS_AI_STRONG);
  const excluded = NEWS_EXCLUDE_TITLE.some((k) => t.includes(k));
  const core = NEWS_CORE_TITLE.some((k) => t.includes(k));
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

export const cloud = {
  enabled: cloudEnabled,
  get user() { return user; },
  get lastSyncAt() { return lastSyncAt; },
  // 最近一次 loadNews 失败的原因（null = 未失败过）；失败不再静默吞掉，
  // 控制台 + 这个字段都能定位是超时、网络还是权限问题。
  lastNewsError: null,
  shortName,

  onAuthChange(fn) { authListeners.push(fn); },

  // 初始化：恢复会话；处理邮箱验证回跳（PKCE ?code= 或隐式 #access_token）
  async init() {
    const sb = getClient();
    if (!sb) return { user: null };
    let recovered = false;
    try {
      const { data } = await sb.auth.getSession();
      user = data && data.session ? data.session.user : null;
      recovered = Boolean(user) && (location.search.includes('code=') || location.hash.includes('access_token'));
      // 清理验证回跳参数，避免路由把它当成页面
      if (location.search.includes('code=') || location.hash.includes('access_token')) {
        history.replaceState(null, '', '#/account');
      }
      // 已登录状态打开页面：先把云端进度/收藏/成绩合并到本机，再把本机推上去
      if (user) { try { await this.syncDown(); await this.syncUp(); } catch (e) {} }
    } catch (e) { user = null; }
    try {
      sb.auth.onAuthStateChange(async (event, session) => {
        const next = session ? session.user : null;
        const wasIn = Boolean(user), nowIn = Boolean(next);
        user = next;
        if (event === 'SIGNED_IN' && nowIn) {
          try { await this.syncDown(); await this.syncUp(); } catch (e) {}
        }
        if (wasIn !== nowIn) emitAuth();
      });
    } catch (e) {}
    return { user, recovered };
  },

  // ---------- 账号 ----------
  async signUp(email, password, displayName, captchaToken) {
    const sb = getClient();
    if (!sb) return { error: L('未配置 Supabase', 'Supabase is not configured') };
    const opts = { data: { display_name: displayName || '' }, emailRedirectTo: location.origin + '/' };
    if (captchaToken) opts.captchaToken = captchaToken;
    const { data, error } = await sb.auth.signUp({ email, password, options: opts });
    if (error) return { error: error.message };
    // 需要邮箱验证时 data.session 为空；已验证或关闭验证时直接有 session
    if (data && data.session) user = data.session.user;
    return { data, needsConfirm: !(data && data.session) };
  },

  async signIn(email, password, captchaToken) {
    const sb = getClient();
    if (!sb) return { error: L('未配置 Supabase', 'Supabase is not configured') };
    const opts = {};
    if (captchaToken) opts.captchaToken = captchaToken;
    const { data, error } = await sb.auth.signInWithPassword({ email, password, options: opts });
    if (error) return { error: error.message };
    if (data && data.session) { user = data.session.user; emitAuth(); }
    return { data };
  },

  async signOut() {
    const sb = getClient();
    if (sb) { try { await sb.auth.signOut(); } catch (e) {} }
    user = null;
    emitAuth();
  },

  async resetPassword(email) {
    const sb = getClient();
    if (!sb) return { error: L('未配置 Supabase', 'Supabase is not configured') };
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/' });
    if (error) return { error: error.message };
    return { ok: true };
  },

  async getProfile() {
    const sb = getClient();
    if (!sb || !user) return null;
    try {
      const { data } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
      return data || null;
    } catch (e) { return null; }
  },

  async updateProfile(fields) {
    const sb = getClient();
    if (!sb || !user) return { error: L('未登录', 'Not signed in') };
    const row = { id: user.id, ...fields };
    const { error } = await sb.from('profiles').upsert(row, { onConflict: 'id' });
    if (error) return { error: error.message };
    return { ok: true };
  },

  // ---------- 同步：本地 store <-> 云端 ----------
  // store 结构（app.js）：{ done: {courseId: true}, fav: {'course:x'|'robot:y': true}, scores: {quizId: {score,total,at}} }
  syncSoon() {
    if (!cloudEnabled() || !user) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => { this.syncUp().catch(() => {}); }, 1000);
  },

  async syncUp() {
    const sb = getClient();
    if (!sb || !user) return false;
    const store = window.__store;
    if (!store) return false;
    try {
      const uid = user.id;
      const doneIds = Object.keys(store.done || {}).filter(k => store.done[k]);
      const favIds = Object.keys(store.fav || {}).filter(k => store.fav[k]);
      const scoreRows = Object.entries(store.scores || {}).map(([quiz_id, s]) => ({
        user_id: uid, quiz_id, score: s.score || 0, total: s.total || 0
      }));
      if (doneIds.length) {
        await sb.from('progress').upsert(
          doneIds.map(id => ({ user_id: uid, lesson_id: 'course:' + id, done: true })),
          { onConflict: 'user_id,lesson_id' });
      }
      await sb.from('progress').delete().eq('user_id', uid)
        .not('lesson_id', 'in', doneIds.length ? '(' + doneIds.map(id => '"course:' + id + '"').join(',') + ')' : '("___none___")');
      if (favIds.length) {
        await sb.from('favorites').upsert(
          favIds.map(id => ({ user_id: uid, item_id: id, item_type: id.startsWith('robot:') ? 'robot' : 'course' })),
          { onConflict: 'user_id,item_id' });
      }
      await sb.from('favorites').delete().eq('user_id', uid)
        .not('item_id', 'in', favIds.length ? '(' + favIds.map(id => '"' + id + '"').join(',') + ')' : '("___none___")');
      if (scoreRows.length) {
        await sb.from('quiz_scores').upsert(scoreRows, { onConflict: 'user_id,quiz_id' });
      }
      lastSyncAt = Date.now();
      return true;
    } catch (e) { return false; }
  },

  async syncDown() {
    const sb = getClient();
    if (!sb || !user) return false;
    const store = window.__store;
    if (!store) return false;
    try {
      const uid = user.id;
      const [p, f, s] = await Promise.all([
        sb.from('progress').select('lesson_id').eq('user_id', uid).eq('done', true),
        sb.from('favorites').select('item_id').eq('user_id', uid),
        sb.from('quiz_scores').select('quiz_id,score,total,updated_at').eq('user_id', uid)
      ]);
      let changed = false;
      (p.data || []).forEach(r => {
        const id = String(r.lesson_id || '').replace(/^course:/, '');
        if (id && !store.done[id]) { store.done[id] = true; changed = true; }
      });
      (f.data || []).forEach(r => {
        if (r.item_id && !store.fav[r.item_id]) { store.fav[r.item_id] = true; changed = true; }
      });
      (s.data || []).forEach(r => {
        const cur = store.scores[r.quiz_id];
        if (!cur || (r.score || 0) > cur.score) {
          store.scores[r.quiz_id] = { score: r.score || 0, total: r.total || 0, at: Date.parse(r.updated_at) || Date.now() };
          changed = true;
        }
      });
      if (changed && window.__saveStore) window.__saveStore(true);
      lastSyncAt = Date.now();
      return true;
    } catch (e) { return false; }
  },

  // ---------- 评论 ----------
  async loadComments(lessonId) {
    const sb = getClient();
    if (!sb) return [];
    try {
      const { data } = await sb.from('comments')
        .select('id,lesson_id,user_id,author_name,body,created_at')
        .eq('lesson_id', lessonId).eq('is_deleted', false)
        .order('created_at', { ascending: true });
      return data || [];
    } catch (e) { return []; }
  },

  async postComment(lessonId, body) {
    const sb = getClient();
    if (!sb || !user) return { error: L('请先登录', 'Please sign in first') };
    const text = String(body || '').trim();
    if (!text) return { error: L('评论内容不能为空', 'Comment cannot be empty') };
    if (text.length > 2000) return { error: L('评论不能超过 2000 字', 'Comments are limited to 2000 characters') };
    const { error } = await sb.from('comments').insert({
      lesson_id: lessonId, user_id: user.id, author_name: shortName(user), body: text
    });
    if (error) return { error: error.message };
    return { ok: true };
  },

  async deleteComment(id) {
    const sb = getClient();
    if (!sb || !user) return { error: L('请先登录', 'Please sign in first') };
    const { error } = await sb.from('comments').update({ is_deleted: true }).eq('id', id);
    if (error) return { error: error.message };
    return { ok: true };
  },

  // ---------- 新闻（云端优先，本地快照兜底） ----------
  // 注意：loadNews 没有超时会一直挂起——Supabase 在境外，从慢网络访问时请求可能
  // 长时间不返回，新闻页就永远停留在无缩略图的本地快照上（2026-12-22 00:40 线上
  // 核查就是这个症状）。8 秒超时 + 重试一次，仍失败返回 null 走快照兜底。
  // select 列表：全文三列（content / content_zh / content_lang）已接通，见迁移 SQL。
  async loadNews(limit = 80) {
    const sb = getClient();
    if (!sb) return null;
    // title_zh：英文源新闻的中文译题（2026-12-28 用户指出标题没翻译）。
    // 列还没建好时 PostgREST 会整表报错——识别到 title_zh 相关错误就退回不带该列的
    // select，云端新闻照常加载（标题暂显英文），绝不能因缺列把新闻页打挂。
    const fetchOnce = (withTitleZh) => Promise.race([
      sb.from('news')
        .select('id,title,' + (withTitleZh ? 'title_zh,' : '') + 'summary,url,source_name,category,published_at,image_url,content,content_zh,content_lang')
        .order('published_at', { ascending: false, nullsFirst: false })
        .limit(limit)
        .then(r => { if (r.error) throw r.error; return r.data; }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('news timeout')), 8000))
    ]);
    let data = null;
    let withTitleZh = true;
    for (let attempt = 0; attempt < 2 && !data; attempt++) {
      try { data = await fetchOnce(withTitleZh); } catch (e) {
        data = null; this.lastNewsError = e;
        if (withTitleZh && /title_zh/.test((e && e.message) || '')) {
          withTitleZh = false;
          attempt--; // 缺列降级不算一次重试机会
        }
      }
    }
    if (!data && this.lastNewsError) console.warn('[cloud] loadNews failed after 2 attempts:', this.lastNewsError.message || this.lastNewsError);
    try {
      if (!data || !data.length) return null;
      // 相关性过滤 + 分类修正（与抓取脚本同一套规则）：无关条目不进列表，
      // 分类以标题信号为准，不用库里旧的关键词分类。
      const mapped = data
        .map(n => ({ n, a: assessNews(n.title, n.summary || '') }))
        .filter(({ n, a }) => a.keep || NEWS_EXEMPT_SOURCES.includes(n.source_name))
        .map(({ n, a }) => ({
          id: String(n.id),
          // 显示标题优先中文译题；原英文题留 origTitle（详情页「英文原文」+ 搜索匹配）
          title: n.title_zh || n.title, title_zh: n.title_zh || '', origTitle: n.title,
          summary: n.summary || '',
          url: n.url, source: n.source_name || '', category: a.category,
          published: n.published_at ? String(n.published_at).slice(0, 10) : '',
          image_url: n.image_url || '',
          content: n.content || '', content_zh: n.content_zh || '', content_lang: n.content_lang || ''
        }));
      return mapped.length ? mapped : null;
    } catch (e) { this.lastNewsError = e; console.warn('[cloud] loadNews mapping failed:', e); return null; }
  }
};
