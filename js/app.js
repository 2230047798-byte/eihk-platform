// 具身智能人形机器人知识平台 · 公开版 SPA
// Hash 路由 + localStorage 学习进度/收藏；账号、评论、新闻云端同步走 js/cloud.js（Supabase）
// 未填 js/cloud-config.js 时自动退回游客模式，本机数据照常可用。
import { Viewer } from './viewer.js?v=20261229nohl1'; // 零件清单点选隔离+相机居中框满小件，改版本参数强制取新版
import { cloud } from './cloud.js?v=20261228newsfix1'; // 新闻标题中文翻译（title_zh），改版本参数强制取新版
import { initHeroFx, countUp, initReveal, runWelcome, fxReduced } from './fx.js';

const D = window.SITE_DATA;
const app = document.getElementById('app');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtAt = (iso) => { if (!iso) return ''; try { const d = new Date(iso); if (isNaN(d.getTime())) return ''; return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); } catch (e) { return ''; } };
const VIDEO_BASE = () => (((window.CLOUD_CONFIG && window.CLOUD_CONFIG.videoCdn) || D.meta.videoCdn || '').replace(/\/$/, ''));
const videoUrl = (p) => VIDEO_BASE() ? VIDEO_BASE() + '/' + p.replace(/^assets\/videos\//, '') : p;
const fmtTime = (sec) => { sec = Math.round(sec); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); };
const t2s = (t) => { const [m, s] = t.split(':').map(Number); return m * 60 + (s || 0); };

/* ---------------- 本地存储 ---------------- */
const KEY = 'eihk-public-v1';
let store = { done: {}, fav: {}, scores: {}, lang: 'zh', fx: 'full' };
try { Object.assign(store, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
const saveStore = (skipCloud) => {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
  if (!skipCloud) cloud.syncSoon();
};
// 正文字号：给根元素加 class，全站生效（CSS 里用 zoom 缩放整页）
const applyFontSize = () => {
  const fs = store.fontSize || 'std';
  document.documentElement.classList.toggle('fs-large', fs === 'large');
  document.documentElement.classList.toggle('fs-xl', fs === 'xl');
};
// 深色 / 浅色主题：读 store.theme（'light' | 'dark' | 'system'，默认 'light'）；
// 'system' 时按系统偏好解析，并跟随系统变化（仅 system 模式下）
const THEME_MQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const resolveTheme = () => {
  const th = store.theme || 'light';
  if (th === 'system') return THEME_MQ && THEME_MQ.matches ? 'dark' : 'light';
  return th === 'dark' ? 'dark' : 'light';
};
const applyTheme = () => { document.documentElement.dataset.theme = resolveTheme(); };
if (THEME_MQ) {
  const onSysTheme = () => { if ((store.theme || 'light') === 'system') applyTheme(); };
  if (THEME_MQ.addEventListener) THEME_MQ.addEventListener('change', onSysTheme);
  else if (THEME_MQ.addListener) THEME_MQ.addListener(onSysTheme);
}
// 三维课堂自动旋转速度：慢/中/快 = 0.6/1.2/2.4，默认中 1.2。
// viewer.js 的 setAutoRotate 内部会把速度写回 1.2，所以每次调完 setAutoRotate 都要重设。
const ROTATE_SPEEDS = { slow: 0.6, mid: 1.2, fast: 2.4 };
const rotateSpeedVal = () => ROTATE_SPEEDS[store.rotateSpeed] || 1.2;
const applyRotateSpeed = (viewer) => { if (viewer && viewer.controls) viewer.controls.autoRotateSpeed = rotateSpeedVal(); };
// 供 cloud.js 读写本机 store（用 getter，store 被整体替换时也不失效）
Object.defineProperty(window, '__store', { get: () => store, configurable: true });
window.__saveStore = (skipCloud) => saveStore(skipCloud);
const isFav = (id) => !!store.fav[id];
const toggleFav = (id) => { store.fav[id] = !store.fav[id]; if (!store.fav[id]) delete store.fav[id]; saveStore(); };
const markDone = (id) => { store.done[id] = true; saveStore(); };
const unmarkDone = (id) => { delete store.done[id]; saveStore(); };

/* ---------------- 界面语言（仅界面文字，内容保持中文） ---------------- */
const I18N = {
  zh: {
    home: '首页', courses: '课程库', robots: '认识机器人', ai: '了解 AI 大模型', glossary: '术语词典', news: '科技新闻', learning: '我的学习', settings: '设置', account: '我的账号',
    searchPh: '搜课程、机器人、大模型、术语…', searchAria: '搜索', openMenu: '打开菜单', navAria: '主导航', mobileNavAria: '移动端导航', emailPh: '例如 robot@example.com', start: '开始学习', next: '下一课', markDone: '标记已学完', unmark: '取消已学完',
    fav: '收藏', favd: '已收藏', favThis: '收藏这款', favdThis: '♥ 已收藏', allCourses: '全部课程', back: '返回',
    enterModule: '进入模块 →', noQuiz: '本课暂无练习题。', qNum: '第 {n} 题', explain: '解析：', quizSubmit: '提交判分', quizRetry: '重新作答',
    quizScore: '答对 {score} / {total} 题。', quizScoreAll: '全部答对，本节已掌握。', quizScoreRetry: '可以修改答案后再次提交，或点“重新作答”。',
    bestScore: '最佳成绩：{score} / {total} 题', videoHint: '点播播放 · 章节可跳转 · 视频较大时请耐心等待加载',
    heroL1: '了解具身智能，', heroL2: '从这里开始', seeRobots: '看看机器人档案', modulesTitle: '六大模块', todayQuiz: '今日一题', goCourses: '去课程库 →',
    dailyQuiz: '每天一题 · {from}', dailyQuizFrom: '出自「{from}」课后练习 · 每天换一题',
    teardownTitle: '拆解课程', jointModuleTitle: '关节模组',
    jointModuleDesc: '行星、谐波、RV 三种减速器：课程拆解加统一对比，速比、齿数、输出方向一次看懂。',
    hostLowerTitle: '上位机与下位机',
    hostLowerDesc: '一个想，一个动：上位机做感知、决策与规划，下位机做电机驱动与实时控制，中间靠通信连成一条线。',
    otherTeardownTitle: '其他拆解课程', publicNote: '本站说明：',
    coursesSub: '六大模块：拆解课程把机器人拆开讲，数据采集讲清机器人怎么学干活，数据质检把住数据质量关，机器人档案、AI 大模型和术语词典帮你把行业拼完整。',
    teardownCount: '拆解课程 · {n} 门', dcTitle: '数据采集',
    dcArticleTitle: '数据采集方法总览', dcArticleDesc: '有本体采集与无本体采集，五种方法、一张总表、常见误区。',
    dcVideoTitle: '数据采集解说视频', dcVideoDesc: '机器人是怎么学会干活的 · 9 章 · 05:09',
    dcVideoDesc2: '机器人是怎么学会干活的 · 普通话解说 · 9 章 · 05:09',
    dcArticleDesc2: '有本体采集：VR 遥操作、主从臂、外骨骼；无本体采集：UMI、Ego。五种方法怎么选，一张总表讲清。',
    tagQuizCount: '3 道', chatShotAlt: '聊天界面截图', mobileShot: '手机端', webShot: '网页端',
    dcQuizTitle: '数据采集课后练习', dcQuizDesc: '3 道题，测一测你分不分得清有本体与无本体采集。',
    tagArticle: '文章', tagVideo: '视频', tagQuiz: '练习', tagSections: '5 节',
    tabModel: '三维拆解', tabPrinciple: '运转原理', tabVideo: '解说视频', tabQuiz: '课后练习', tabComments: '讨论',
    videoLen: '视频 {len}', notePrefix: '注：', doneUndo: '✓ 已学完，点击取消',
    loadingModel: '模型加载中…',
    noModelTitle: '本课暂无三维模型', noModelNote: '以结构示意图与文字讲解为主；三维模型上线后会在此更新。',
    viewerHint: '左键拖动旋转 · 右键/中键拖动平移 · 滚轮缩放 · 触屏双指缩放与平移 · 点击零件查看名称',
    viewerHintShort: '左键拖动旋转 · 右键/中键拖动平移 · 滚轮缩放 · 点击零件查看名称',
    explode: '一键拆解', restore: '复原装配', autoRotate: '自动旋转', stopRotate: '停止旋转', resetView: '复位视角', explodeLabel: '拆解',
    grasp: '✊ 抓握', graspOpen: '张开', graspFist: '握拳',
    gripLabel: '开合', gripOpen: '张开', gripClose: '夹紧',
    spinRun: '▶ 电机运转', spinStop: '⏸ 停止运转', spinRotor: '转子', spinStopped: '已停止', spinRunReducer: '▶ 减速器运转', spinLabelWave: '波发生器', spinLabelInput: '输入轴', spinLabelSun: '太阳轮', spinLabelScrew: '丝杠', spinRunScrew: '▶ 丝杠运转',
    scanRun: '▶ 深度扫描', scanStop: '⏸ 停止扫描',
    partsList: '零件清单', partsCount: '共 {n} 个零件', partsHint: '模型加载后显示全部零件，点零件名可单独放大查看，再点一次恢复。', groupsTitle: '分组',
    selected: '选中：', groupMulti: '分组「{g}」由多个零件组成，请在零件清单中点选。',
    seeInModel: '模型里看：', viewPart: '看{look} ↗', explodedAlt: '爆炸拆解图',
    lastBest: '上次最佳成绩：{score} / {total} 题',
    commentsLoading: '评论加载中…', commentsOfflineTitle: '讨论区尚未接通',
    commentsOffline1: '评论同步需要接通 Supabase（在 js/cloud-config.js 里填入项目 URL 与 anon key，见部署指南）。接通前这里不显示假评论，也不接受发表。',
    commentsOffline2: '现在可以先学习本课内容，进度与收藏会保存在本机浏览器里。',
    noComments: '还没有人讨论，来发表第一条吧。', commentPh: '写下你的问题或心得（2000 字以内）…', postComment: '发表评论', posting: '发表中…',
    commentLoginHint: '评论所有人可见；发表评论请先登录。', goLogin: '去登录 / 注册 →', commentEmpty: '评论内容不能为空。', postFailed: '发表失败：',
    del: '删除', confirmDelComment: '确定删除这条评论吗？', student: '学员',
    ratio: '速比', ratioText: '速比 {t}', compareTitle: '三种减速器对比',
    cmpReducer: '减速器', cmpRatio: '速比', cmpOutSpeed: '输出转速', cmpDirection: '输出方向', cmpTeeth: '齿数关键',
    cmpHarm: '谐波减速器', cmpPlan: '行星减速器', cmpRv: 'RV 减速器', cmpReverse: '反向', cmpSame: '同向',
    cmpHarmTeeth: '柔轮 100 齿，刚轮 102 齿', cmpPlanTeeth: '太阳轮 18 齿，内齿圈 54 齿', cmpRvTeeth: '一级 18→24 齿；摆线轮 23 齿配 24 根针齿',
    cmpOutHarm: '60 转/分', cmpOutPlan: '750 转/分', cmpOutRv: '约 91 转/分',
    reducerQuiz: '课后练习 · 6 道', seeMore: '想看完整深挖：', linkHarmonic: '谐波减速器拆解 →', linkJoint: '行星减速器 →', linkRv: 'RV 减速器拆解 →',
    inputLabel: '输入', meshLabel: '啮合', outputLabel: '输出',
    rvWorking: 'RV 减速器三维模型制作中',
    rvWorkingBody: 'RV 减速器包含一级齿轮减速与二级摆线传动，结构复杂，模型正在制作。先看下面的结构数据、运转原理与对比表；模型完成后会在此上线（预留路径 assets/models/rv.glb）。',
    rvWorkingSpec: '一级 18 齿输入轮 → 24 齿正齿轮；二级 23 齿摆线轮与 24 根针齿啮合；速比 33 : 1，同向输出。',
    reducersNote: '结构分解为示意图，部分支承、紧固件与密封件省略；不同连接方式会改变速比与方向；示例不对应具体产品型号。',
    dcSub: '机器人是怎么向人学干活的：有本体采集与无本体采集，五种方法、一条总表。文章、视频、练习三页分开，各自独立。',
    glossarySub: '具身智能、人形机器人常用词，一句话讲清：点一个词看解释，搜一个词找答案。',
    glossarySearchPh: '搜术语，比如：减速器、ZMP、VLA…',
    glossaryAll: '全部',
    glossaryTerms: '共 {n} 个词条',
    glossaryEmpty: '没有找到相关词条，换个关键词试试。',
    glossaryRelated: '相关课程',
    glossaryDetail: '详细介绍', glossaryExample: '真实案例', glossaryVideo: '相关视频',
    glossaryRelatedTerms: '相关词条',
    backToGlossary: '← 返回术语词典',
    dcDiagrams: '五种方法示意图', dcArticleSub: '有本体采集与无本体采集 · 五种方法 · 一张总表 · 常见误区',
    statsAria: '平台数据',
    dcCapOverview: '五种采集方法总览', dcCapVr: 'VR 手柄遥操作', dcCapLeader: '主从机械臂',
    dcCapExo: '外骨骼采集', dcCapUmi: 'UMI 手持采集', dcCapEgo: 'Ego 第一人称采集',
    dcVideoSub: '数据采集解说视频 · 普通话男声 · 9 章 · 05:09', dcQuizSub: '3 道题 · 选出答案再查看解析',
    watchVideo: '看解说视频 →', doQuiz: '做课后练习 →', readArticle: '读文章 →', howRobotsLearn: '机器人是怎么学会干活的',
    robotsSub: '{h} 款人形机器人 + {a} 款机械臂 + {p} 款机器人部件，按公司分组。卡片只显示图片、名字和公司，详情点进去看。',
    robotSearchPh: '搜机器人名字或公司…', robotSearchAria: '搜索机器人', typeLabel: '类型', humanoid: '人形机器人', arm: '机械臂', parts: '机器人部件',
    allCompanies: '全部公司', countModels: '共 {n} 款', noRobots: '没有符合条件的机器人，请换个关键词或分组试试。',
    spec_height: '身高', spec_weight: '重量', spec_dof: '自由度', spec_compute: '算力', spec_payload: '负载', spec_price: '售价',
    spec_release: '发布时间', spec_runtime: '续航', spec_sensors: '传感器', spec_speed: '速度', spec_use: '用途', spec_model_alias: '别名', spec_company_en: '英文名',
    robotImgNote: '图片为公开产品图。参数以公开资料为准，未公开的标“待确认”，不编造数字。',
    backToList: '← 返回列表', otherModels: '{co}的其他机型', armsSection: '机械臂档案',
    cmpAdd: '＋ 对比', cmpAdded: '✓ 已加入对比', cmpGo: '开始对比', cmpClear: '清空', cmpTitle: '机器人横向对比',
    cmpHint: '在列表点「＋ 对比」勾选 2–3 台，参数并排看；不同的格子会高亮。未公开的参数不编造。',
    cmpPickMore: '再选 1 台就能对比', cmpMax: '最多对比 3 台，先移出一台', cmpRemove: '移出', cmpDiff: '高亮 = 各台不同',
    spec_status: '成熟度', st_mass: '已量产', st_released: '已发布', st_upcoming: '还未发布', st_concept: '概念/原型',
    relParts: '相关零部件', relAi: '相关 AI 模型', relTerms: '相关术语', relCourses: '相关拆解课',
    sortLabel: '排序', sortDefault: '默认排序', sortPriceAsc: '价格从低到高', sortPriceDesc: '价格从高到低',
    sortHeight: '身高从高到低', sortDof: '自由度从多到少', notPublic: '未公开',
    armsNote: '人形机器人之外，{n} 款机械臂也在列表里：', goArmsList: '去机械臂列表 →',
    aiSub: '{n} 张模型卡片：通用大模型与具身大模型（VLA）并行；下面还有 11 篇行业要点文章。',
    aiArticles: '行业要点文章 · 11 篇',
    aiNote: '聊天类模型卡片使用官方图标（共 14 张），研究型模型与 Llama 卡片使用中性字母标识，不冒用官方 Logo；简介为公开信息的概括，不含未公开的版本号与参数。',
    chatUI: '聊天界面', chatShotNote: '下载 {name} 后打开，就是这样的对话界面（截图来自官方应用页 / 产品实拍）。',
    prosTitle: '优势', consTitle: '不足',
    backToCards: '← 返回全部卡片', noChatFallback: '该模型没有面向用户的聊天软件，所以没有聊天界面截图。', aiCardIconAlt: '图标',
    industryPoints: '行业要点', industryArticle: '行业要点文章', backToAi: '← 返回 AI 大模型', industryArticles: '行业文章',
    newsSub: '具身智能与人形机器人行业动态。本页为本地快照（{date}），云端接通时会每小时自动更新。',
    newsSynced: '具身智能与人形机器人行业动态。已同步云端最新新闻（每小时自动更新），共 {n} 条。',
    newsDetail: '详情', newsOrigTitle: '英文原文',
    readFull: '去{source}阅读全文 ↗', sourceFallback: '原文', backToNews: '← 返回新闻列表',
    sumTitle: '新闻总结', sumWeekly: '每周总结', sumMonthly: '每月总结',
    sumExpand: '展开全文', sumCollapse: '收起全文', sumEvents: '本期大事件',
    sumVideoLen: '视频 {len}', sumPublished: '{date} 发布',
    learningSubIn: '已登录，学习进度与收藏会同步到云端。', learningSubGuest: '未登录：进度只保存在本机浏览器；登录后同步到云端。',
    learningSubOff: '学习进度与收藏只保存在本机浏览器；接通账号后可同步到云端。',
    courseProgress: '拆解课程进度', progressSummary: '已学完 {done} / {total} 门 · 测验最佳成绩 {n} 项有记录', continueLearning: '继续学习 →',
    courseProgressTitle: '课程进度', doneMark: '✓ 已学完', notDone: '未学完', bestQuiz: '测验最佳 {score}/{total}', review: '复习', learn: '学习',
    myFavs: '我的收藏', noFavs: '还没有收藏。点课程或机器人卡片上的 ♡ 即可收藏。',
    settingsSub: '外观、三维课堂、视频、学习数据与版本信息。', uiLang: '界面语言',
    uiLangDesc: '只切换导航与按钮等界面文字；课程内容、视频与图片保持中文。',
    fxTitle: '动效与动画', fxLabel: '界面动效',
    fxDesc: '完整动效包含首页粒子、入场动画与欢迎动画；精简动效会关掉它们，手机更省电、不发烫。',
    fxFull: '完整动效', fxReduced: '精简动效', fxSwitched: '动效设置已保存，下次打开首页生效。',
    hlTitle: '选中高亮', hlLabel: '高亮颜色', hlDesc: '在三维课堂里点选零件时的高亮颜色；换色后进课程点一个零件就能看到。', hlSwitched: '高亮颜色已保存，进三维课堂点一个零件就能看到。',
    hlCustom: '自定义颜色', hlStyleLabel: '高亮样式', hlStyleDesc: '轮廓：在零件边缘画一圈高亮轮廓线；整体发光：整块零件发光。', hlOutline: '轮廓', hlGlow: '整体发光', hlStyleSwitched: '高亮样式已保存，进三维课堂点一个零件就能看到。',
    fontTitle: '正文字号', fontLabel: '正文字号', fontDesc: '全站正文大小，改完立即生效。', fontStd: '标准', fontLarge: '大', fontXl: '特大', fontSwitched: '正文字号已调整。',
    rotateTitle: '三维课堂', rotateLabel: '自动旋转默认开启', rotateDesc: '打开三维课堂时，自动旋转是默认开着还是关着。', rotateSwitched: '自动旋转设置已保存。',
    autoNextTitle: '学完后', autoNextLabel: '标记已学完后自动进入下一课', autoNextDesc: '开启后，点“标记已学完”会自动跳到下一课。', autoNextSwitched: '自动进入下一课设置已保存。',
    themeTitle: '主题', themeLabel: '深色 / 浅色主题', themeDesc: '浅色是现在的样子；深色全站换深空配色；跟随系统按手机或电脑的系统设置走。', themeLight: '浅色', themeDark: '深色', themeSystem: '跟随系统', themeSwitched: '主题已切换。',
    setGroupAppearance: '外观', setGroupViewer: '三维课堂', setGroupVideo: '视频', setGroupData: '学习数据', setGroupAbout: '关于',
    welcomeLabel: '欢迎动画', welcomeDesc: '每次会话首次打开首页时播放欢迎动画；关掉后直接进入首页。', welcomeSwitched: '欢迎动画设置已保存。',
    rotateSpeedLabel: '自动旋转速度', rotateSpeedDesc: '三维课堂自动旋转的快慢，改完进课堂立即生效。', rotateSpeedSlow: '慢', rotateSpeedMid: '中', rotateSpeedFast: '快', rotateSpeedSwitched: '自动旋转速度已保存。',
    explodeDefLabel: '默认爆炸程度', explodeDefDesc: '打开三维课堂时，模型默认拆开的程度；课堂里仍可随时拖动调整。', explodeDefSwitched: '默认爆炸程度已保存，下次打开三维课堂生效。',
    videoTitle: '视频', videoRateLabel: '默认倍速', videoRateDesc: '解说视频打开时的初始播放速度，播放器里仍可随时改。', videoRateSwitched: '默认倍速已保存，下次打开视频生效。',
    videoMutedLabel: '默认静音', videoMutedDesc: '解说视频打开时默认静音，点一下喇叭就能恢复声音。', videoMutedSwitched: '默认静音设置已保存。',
    switchOn: '开', switchOff: '关', showAllParts: '显示全部',
    filterSource: '按来源', filterCat: '按主题', filterTopic: '按专题', relNews: '相关文章', relArticles: '相关行业要点', filterAll: '全部', filterNone: '没有符合筛选的新闻，换个筛选试试。', newsFiltered: '已按筛选显示，共 {n} 条。',
    newsSearchPh: '搜新闻：输入标题或正文关键词', newsSearchClear: '清空搜索', filterTime: '按时间', timeToday: '今天', time7d: '最近7天', time30d: '最近30天',
    localData: '学习数据（本机）', exportLabel: '导出学习数据', exportDesc: '把本机保存的进度、收藏与测验成绩导出为 JSON 文件。', exportJson: '导出 JSON',
    clearLabel: '清除学习记录', clearDesc: '删除本机保存的全部进度、收藏与测验成绩，不可恢复。', clearBtn: '清除',
    about: '关于本站',
    about1: '具身智能人形机器人知识平台 · 已上线：账号登录与邮箱验证、学习进度与收藏云端同步、评论同步、科技新闻每小时自动更新。前端在 Cloudflare Pages，账号与数据在 Supabase。',
    about2: '部署说明：两门超大视频已压缩到 Pages 限制内，直接由 Pages 提供，无需对象存储。',
    about3: '已知缺口：5 款机器人部件档案待补（钛虎 PG、绿的 KGU-20、科峰 KR090-25、卧龙无框电机、速腾 MX，白底真图暂缺；乐聚夸父 3.0 已按要求删除）、机器人多图画廊暂缺、13 张 AI 模型官方图标已补（剩下 11 张：10 个研究型模型 + Llama，仍用字母标识）、8 门课的 6 步原理专属配图暂缺（现用爆炸图）、夹爪 v3 专属文案待同步。',
    langSwitched: '已切换界面语言，内容保持中文。', exported: '已导出学习数据 JSON。', confirmClear: '确定清除本机全部学习记录吗？', cleared: '已清除本机学习记录。',
    accountOfflineSub: '账号系统在接通 Supabase 后开放。', loginNotOpen: '暂未开放登录',
    accountOffline1: '本站还没有填入 Supabase 配置（js/cloud-config.js），所以现在还不能注册或登录。这里不做假登录界面，也不编造账号。',
    accountOffline2: '接通后会带来：邮箱注册与验证登录、学习进度与收藏云端同步、评论同步、个人资料（生日、性别、民族等）。',
    accountOffline3: '现在可以先用本站学习：进度与收藏会保存在本机浏览器里，见',
    goLearn: '先去学习 →', authSub: '邮箱注册，验证邮件激活后登录；进度、收藏与评论会同步到云端。', loginSignup: '登录 / 注册',
    authNote: '注册只用邮箱验证，不发短信验证码。密码只存在 Supabase，不会明文保存。注册后请去邮箱点验证链接激活账号，再回来登录。',
    login: '登录', signup: '注册', nickname: '昵称（显示在评论里）', nicknamePh: '例如：机器人爱好者', email: '邮箱', password: '密码', min6: '至少 6 位',
    forgotPass: '忘记密码？发重置邮件', fillEmailFirst: '先在上面填邮箱，再点忘记密码。',
    resetSent: '重置邮件已发送到 {email}，请去邮箱点链接重设密码（也看看垃圾箱）。', sendFailed: '发送失败：', passMin6: '密码至少 6 位。',
    signingUp: '注册中…', signingIn: '登录中…',
    signupOk: '注册成功！验证邮件已发送到 {email}，请去邮箱点链接激活账号，再回来登录（也看看垃圾箱）。',
    loginOk: '登录成功，正在同步你的学习数据…', loggedInAs: '已登录：{email}', admin: '管理员', myProfile: '我的资料',
    nicknameLabel: '昵称', nicknameLabelPh: '显示在评论里的名字', phoneLabel: '手机号（仅作资料，不验证）', phonePh: '例如 13800000000',
    birthday: '生日', gender: '性别', genderNotSet: '不填', genderMale: '男', genderFemale: '女', genderOther: '其他', genderPrivate: '不愿透露',
    ethnicity: '民族', ethnicityPh: '例如：汉族', bio: '个人简介', bioPh: '一句话介绍自己（选填）', saveProfile: '保存资料', saving: '保存中…',
    saveFailed: '保存失败：', saved: '已保存。', logout: '退出登录', cloudSync: '云端同步',
    cloudSync1: '学习进度、收藏与测验成绩在登录后自动同步到云端；换设备登录也会合并过来。',
    cloudSyncLast: '上次同步：', cloudSyncOnce: '本次打开页面时已同步过一次。',
    cloudSync2: '评论在每门课的「讨论」页签里发表，所有人可见，发表需要登录。',
    seeLearning: '看我的学习 →',
    searchTitle: '搜索「{q}」', searchFound: '共找到 {total} 条结果（课程、机器人、大模型、文章、新闻）',
    searchHint: '在上方搜索框输入关键词，搜课程、机器人、大模型、文章与新闻。', searchEmpty: '没有找到相关内容，换个关键词试试。',
    searchCrumb: '搜索', notFound: '页面不存在', notFoundSub: '这个链接可能写错了，或者内容还没上线。', goHome: '回首页 →',
    courseCoverAlt: '课程封面',
    footerTagline: '· 让普通人和行业人都能实时、全面地了解具身智能。',
  },
  en: {
    home: 'Home', courses: 'Courses', robots: 'Robots', ai: 'AI Models', glossary: 'Glossary', news: 'News', learning: 'My Learning', settings: 'Settings', account: 'Account',
    searchPh: 'Search courses, robots, models, terms…', searchAria: 'Search', openMenu: 'Open menu', navAria: 'Main navigation', mobileNavAria: 'Mobile navigation', emailPh: 'e.g. robot@example.com', start: 'Start learning', next: 'Next lesson', markDone: 'Mark as done', unmark: 'Mark as not done',
    fav: 'Favorite', favd: 'Favorited', favThis: 'Favorite this one', favdThis: '♥ Favorited', allCourses: 'All courses', back: 'Back',
    enterModule: 'Enter module →', noQuiz: 'No practice questions for this lesson yet.', qNum: 'Question {n}', explain: 'Explanation: ', quizSubmit: 'Check answers', quizRetry: 'Try again',
    quizScore: 'You got {score} of {total} right. ', quizScoreAll: 'All correct — you have mastered this lesson.', quizScoreRetry: 'You can change your answers and submit again, or start over.',
    bestScore: 'Best score: {score} / {total}', videoHint: 'Tap to play · Jump between chapters · Large videos may take a moment to load',
    heroL1: 'Understand Embodied Intelligence,', heroL2: 'Start Here.', seeRobots: 'Browse robot profiles', modulesTitle: 'Six modules', todayQuiz: 'Question of the day', goCourses: 'Go to courses →',
    dailyQuiz: 'Daily question · {from}', dailyQuizFrom: 'From the “{from}” practice set · A new question every day',
    teardownTitle: 'Teardown courses', jointModuleTitle: 'Joint Module',
    jointModuleDesc: 'Planetary, harmonic and RV reducers: teardown courses plus a unified comparison — ratios, tooth counts and output direction, all in one place.',
    hostLowerTitle: 'Host & Lower Computers',
    hostLowerDesc: 'One thinks, one moves: the host computer handles perception, decisions and planning, the lower computer drives motors and real-time control — linked by communication.',
    otherTeardownTitle: 'More Teardowns', publicNote: 'About this site: ',
    coursesSub: 'Six modules: teardowns take robots apart piece by piece, data collection shows how robots learn from people, data quality check keeps bad data out, and robot profiles, AI models and the glossary complete the picture.',
    teardownCount: 'Teardown courses · {n}', dcTitle: 'Data collection',
    dcArticleTitle: 'Data collection methods at a glance', dcArticleDesc: 'Embodied and non-embodied collection: five methods, one comparison table, common pitfalls.',
    dcVideoTitle: 'Data collection, explained on video', dcVideoDesc: 'How robots learn to work · 9 chapters · 05:09',
    dcVideoDesc2: 'How robots learn to work · Mandarin narration · 9 chapters · 05:09',
    dcArticleDesc2: 'Embodied collection: VR teleoperation, leader–follower arms, exoskeletons. Non-embodied: UMI, Ego. How to choose between the five methods, in one table.',
    tagQuizCount: '3 questions', chatShotAlt: 'chat interface screenshot', mobileShot: 'Mobile app', webShot: 'Web',
    dcQuizTitle: 'Data collection practice', dcQuizDesc: '3 questions — can you tell embodied from non-embodied collection?',
    tagArticle: 'Article', tagVideo: 'Video', tagQuiz: 'Practice', tagSections: '5 sections',
    tabModel: '3D teardown', tabPrinciple: 'How it works', tabVideo: 'Video lesson', tabQuiz: 'Practice', tabComments: 'Discussion',
    videoLen: 'Video {len}', notePrefix: 'Note: ', doneUndo: '✓ Done — tap to undo',
    loadingModel: 'Loading model…',
    noModelTitle: 'No 3D model for this lesson yet', noModelNote: 'Taught with the structure diagram and text for now; the 3D model will be added here when it is ready.',
    viewerHint: 'Left-drag to rotate · Right/middle-drag to pan · Scroll to zoom · Two-finger drag on touch · Tap a part to see its name',
    viewerHintShort: 'Left-drag to rotate · Right/middle-drag to pan · Scroll to zoom · Tap a part to see its name',
    explode: 'Explode', restore: 'Reassemble', autoRotate: 'Auto-rotate', stopRotate: 'Stop rotation', resetView: 'Reset view', explodeLabel: 'Explode',
    grasp: '✊ Grip', graspOpen: 'Open', graspFist: 'Fist',
    gripLabel: 'Open / Close', gripOpen: 'Open', gripClose: 'Closed',
    spinRun: '▶ Run motor', spinStop: '⏸ Stop', spinRotor: 'Rotor', spinStopped: 'Stopped', spinRunReducer: '▶ Run reducer', spinLabelWave: 'Wave generator', spinLabelInput: 'Input shaft', spinLabelSun: 'Sun gear', spinLabelScrew: 'Screw', spinRunScrew: '▶ Run screw',
    scanRun: '▶ Depth scan', scanStop: '⏸ Stop scan',
    partsList: 'Parts list', partsCount: '{n} parts', partsHint: 'All parts appear here once the model loads — tap a name to view it enlarged on its own; tap again to restore.', groupsTitle: 'Groups',
    selected: 'Selected: ', groupMulti: 'Group “{g}” contains several parts — pick one from the parts list.',
    seeInModel: 'See in the model: ', viewPart: 'View {look} ↗', explodedAlt: 'Exploded view',
    lastBest: 'Last best score: {score} / {total}',
    commentsLoading: 'Loading comments…', commentsOfflineTitle: 'Discussion is not connected yet',
    commentsOffline1: 'Comment sync needs Supabase — add the project URL and anon key in js/cloud-config.js (see the deployment guide). Until then, no placeholder comments are shown and posting is disabled.',
    commentsOffline2: 'You can keep learning for now — progress and favorites are saved in this browser.',
    noComments: 'No discussion yet — be the first to post.', commentPh: 'Write your question or thoughts (up to 2000 characters)…', postComment: 'Post comment', posting: 'Posting…',
    commentLoginHint: 'Comments are visible to everyone. Sign in to post.', goLogin: 'Sign in / Sign up →', commentEmpty: 'Comment cannot be empty.', postFailed: 'Failed to post: ',
    del: 'Delete', confirmDelComment: 'Delete this comment?', student: 'Learner',
    ratio: 'Ratio', ratioText: 'Ratio {t}', compareTitle: 'Three-Reducer Comparison',
    cmpReducer: 'Reducer', cmpRatio: 'Ratio', cmpOutSpeed: 'Output speed', cmpDirection: 'Output direction', cmpTeeth: 'Key tooth counts',
    cmpHarm: 'Harmonic reducer', cmpPlan: 'Planetary reducer', cmpRv: 'RV reducer', cmpReverse: 'Reverse', cmpSame: 'Same direction',
    cmpHarmTeeth: 'Flexspline 100 teeth, circular spline 102 teeth', cmpPlanTeeth: 'Sun gear 18 teeth, ring gear 54 teeth', cmpRvTeeth: 'Stage 1: 18→24 teeth; cycloidal disc 23 teeth with 24 pins',
    cmpOutHarm: '60 rpm', cmpOutPlan: '750 rpm', cmpOutRv: '≈ 91 rpm',
    reducerQuiz: 'Practice · 6 questions', seeMore: 'Go deeper: ', linkHarmonic: 'Harmonic reducer teardown →', linkJoint: 'Planetary reducer →', linkRv: 'RV reducer teardown →',
    inputLabel: 'Input', meshLabel: 'Meshing', outputLabel: 'Output',
    rvWorking: 'RV reducer 3D model in progress',
    rvWorkingBody: 'The RV reducer combines a first-stage gear reduction with a second-stage cycloidal drive — a complex build, and the model is still in production. See the specs, working principle and comparison below; the model will appear here when ready.',
    rvWorkingSpec: 'Stage 1: 18-tooth input gear → 24-tooth spur gear. Stage 2: 23-tooth cycloidal disc meshes with 24 pins. Ratio 33:1, same-direction output.',
    reducersNote: 'The breakdown is schematic — some supports, fasteners and seals are omitted. Different connections change the ratio and direction. The example does not match any specific product.',
    dcSub: 'How robots learn to work from people: embodied and non-embodied collection, five methods, one comparison table. Article, video and practice each have their own page.',
    glossarySub: 'Everyday terms in embodied intelligence and humanoid robots, explained in one sentence each. Tap a term for its definition, or search for one.',
    glossarySearchPh: 'Search terms, e.g. reducer, ZMP, VLA…',
    glossaryAll: 'All',
    glossaryTerms: '{n} terms',
    glossaryEmpty: 'No matching terms. Try another keyword.',
    glossaryRelated: 'Related courses',
    glossaryDetail: 'In detail', glossaryExample: 'Real-world example', glossaryVideo: 'Related video',
    glossaryRelatedTerms: 'Related terms',
    backToGlossary: '← Back to glossary',
    dcDiagrams: 'The five methods, illustrated', dcArticleSub: 'Embodied and non-embodied collection · Five methods · One comparison table · Common pitfalls',
    statsAria: 'Platform stats',
    dcCapOverview: 'Five collection methods at a glance', dcCapVr: 'VR controller teleoperation', dcCapLeader: 'Leader–follower arms',
    dcCapExo: 'Exoskeleton capture', dcCapUmi: 'UMI handheld capture', dcCapEgo: 'Ego first-person capture',
    dcVideoSub: 'Data collection video · Mandarin narration · 9 chapters · 05:09', dcQuizSub: '3 questions · Pick an answer to see the explanation',
    watchVideo: 'Watch the video →', doQuiz: 'Try the practice →', readArticle: 'Read the article →', howRobotsLearn: 'How robots learn to work',
    robotsSub: '{h} humanoid robots + {a} robotic arms + {p} robot parts, grouped by company. Cards show the image, name and company — tap for details.',
    robotSearchPh: 'Search robot or company…', robotSearchAria: 'Search robots', typeLabel: 'Type', humanoid: 'Humanoid robots', arm: 'Robotic arms', parts: 'Robot parts',
    allCompanies: 'All companies', countModels: '{n} models', noRobots: 'No matching robots — try a different keyword or group.',
    spec_height: 'Height', spec_weight: 'Weight', spec_dof: 'DOF', spec_compute: 'Compute', spec_payload: 'Payload', spec_price: 'Price',
    spec_release: 'Released', spec_runtime: 'Battery life', spec_sensors: 'Sensors', spec_speed: 'Speed', spec_use: 'Use', spec_model_alias: 'Also known as', spec_company_en: 'English name',
    robotImgNote: 'Public product photos. Specs follow public sources; unpublished figures are marked “to be confirmed” — nothing is made up.',
    backToList: '← Back to list', otherModels: 'More from {co}', armsSection: 'Robotic arm profiles',
    cmpAdd: '+ Compare', cmpAdded: '✓ In compare', cmpGo: 'Compare now', cmpClear: 'Clear', cmpTitle: 'Robot comparison',
    cmpHint: 'Tap “+ Compare” on 2–3 robots to see specs side by side; differing cells are highlighted. Unpublished specs are never made up.',
    cmpPickMore: 'Pick 1 more to compare', cmpMax: 'Compare up to 3 — remove one first', cmpRemove: 'Remove', cmpDiff: 'Highlighted = differs',
    spec_status: 'Maturity', st_mass: 'In production', st_released: 'Released', st_upcoming: 'Not yet released', st_concept: 'Concept / prototype',
    relParts: 'Related parts', relAi: 'Related AI models', relTerms: 'Related terms', relCourses: 'Related teardown courses',
    sortLabel: 'Sort', sortDefault: 'Default order', sortPriceAsc: 'Price: low to high', sortPriceDesc: 'Price: high to low',
    sortHeight: 'Height: tall to short', sortDof: 'DOF: most to fewest', notPublic: 'Not published',
    armsNote: 'Besides humanoids, {n} robotic arms are in the list too: ', goArmsList: 'See the arm list →',
    aiSub: '{n} model cards: general-purpose models and embodied (VLA) models side by side — plus 11 industry briefing articles below.',
    aiArticles: 'Industry briefings · 11 articles',
    aiNote: 'The 14 chat-model cards use official icons; research-model cards and Llama use neutral letter marks and never borrow official logos. Intros summarize public information, with no unpublished version numbers or specs.',
    chatUI: 'Chat interface', chatShotNote: 'This is what you see after downloading {name} and opening it (screenshot from the official app page / product shots).',
    prosTitle: 'Strengths', consTitle: 'Limitations',
    backToCards: '← Back to all cards', noChatFallback: 'This model has no consumer chat app, so there is no chat screenshot.', aiCardIconAlt: 'icon',
    industryPoints: 'Industry briefings', industryArticle: 'Industry briefing', backToAi: '← Back to AI models', industryArticles: 'Industry articles',
    newsSub: 'Embodied intelligence and humanoid robot industry news. This page is a local snapshot ({date}); when the cloud is connected, an hourly job keeps it fresh.',
    newsSynced: 'Embodied intelligence and humanoid robot industry news. Synced with the cloud (updated hourly) — {n} stories.',
    newsDetail: 'Story', newsOrigTitle: 'Original text (English)',
    readFull: 'Read the full story at {source} ↗', sourceFallback: 'the source', backToNews: '← Back to news',
    sumTitle: 'News summaries', sumWeekly: 'Weekly', sumMonthly: 'Monthly',
    sumExpand: 'Read the full summary', sumCollapse: 'Collapse', sumEvents: 'Big events this period',
    sumVideoLen: 'Video {len}', sumPublished: 'Published {date}',
    learningSubIn: 'Signed in — progress and favorites sync to the cloud.', learningSubGuest: 'Not signed in: progress is saved in this browser only; sign in to sync it to the cloud.',
    learningSubOff: 'Progress and favorites are saved in this browser only; they sync to the cloud once accounts are connected.',
    courseProgress: 'Teardown course progress', progressSummary: '{done} of {total} courses done · Best quiz scores recorded for {n}', continueLearning: 'Keep learning →',
    courseProgressTitle: 'Course progress', doneMark: '✓ Done', notDone: 'Not done', bestQuiz: 'Best quiz {score}/{total}', review: 'Review', learn: 'Learn',
    myFavs: 'My favorites', noFavs: 'No favorites yet. Tap ♡ on a course or robot card to save it.',
    settingsSub: 'Appearance, 3D classroom, video, learning data and version info.', uiLang: 'Interface language',
    uiLangDesc: 'Switches navigation, buttons and other interface text only. Course content, videos and images stay in Chinese.',
    fxTitle: 'Motion & animation', fxLabel: 'Interface motion',
    fxDesc: 'Full motion includes hero particles, entrance animations and the welcome animation. Reduced motion turns them off to save battery and keep phones cool.',
    fxFull: 'Full motion', fxReduced: 'Reduced motion', fxSwitched: 'Motion setting saved — it takes effect the next time you open the home page.',
    hlTitle: 'Selection highlight', hlLabel: 'Highlight color', hlDesc: 'Color used to highlight a selected part in the 3D classroom. Change it, then select a part in a course to see it.', hlSwitched: 'Highlight color saved — select a part in the 3D classroom to see it.',
    hlCustom: 'Custom color', hlStyleLabel: 'Highlight style', hlStyleDesc: 'Outline draws a highlight contour around the part edges; Glow lights up the whole part.', hlOutline: 'Outline', hlGlow: 'Glow', hlStyleSwitched: 'Highlight style saved — select a part in the 3D classroom to see it.',
    fontTitle: 'Text size', fontLabel: 'Text size', fontDesc: 'Text size across the whole site. Applies immediately.', fontStd: 'Standard', fontLarge: 'Large', fontXl: 'Extra large', fontSwitched: 'Text size changed.',
    rotateTitle: '3D classroom', rotateLabel: 'Auto-rotate on by default', rotateDesc: 'Whether the 3D classroom starts auto-rotating when you open it.', rotateSwitched: 'Auto-rotate setting saved.',
    autoNextTitle: 'After finishing', autoNextLabel: 'Go to the next lesson after marking one done', autoNextDesc: 'When on, tapping “Mark as done” jumps straight to the next lesson.', autoNextSwitched: 'Auto-advance setting saved.',
    themeTitle: 'Theme', themeLabel: 'Dark / light theme', themeDesc: 'Light is the current look; dark switches the whole site to a deep-space palette; System follows your device setting.', themeLight: 'Light', themeDark: 'Dark', themeSystem: 'System', themeSwitched: 'Theme switched.',
    setGroupAppearance: 'Appearance', setGroupViewer: '3D classroom', setGroupVideo: 'Video', setGroupData: 'Learning data', setGroupAbout: 'About',
    welcomeLabel: 'Welcome animation', welcomeDesc: 'Plays the first time you open the home page in a session. Turn it off to go straight to the home page.', welcomeSwitched: 'Welcome animation setting saved.',
    rotateSpeedLabel: 'Auto-rotate speed', rotateSpeedDesc: 'How fast the 3D classroom auto-rotates. Applies as soon as you open a classroom.', rotateSpeedSlow: 'Slow', rotateSpeedMid: 'Medium', rotateSpeedFast: 'Fast', rotateSpeedSwitched: 'Auto-rotate speed saved.',
    explodeDefLabel: 'Default explode level', explodeDefDesc: 'How far apart the model starts when you open the 3D classroom. You can still drag the slider any time.', explodeDefSwitched: 'Default explode level saved — it applies the next time you open the 3D classroom.',
    videoTitle: 'Video', videoRateLabel: 'Default speed', videoRateDesc: 'Initial playback speed for lesson videos. You can still change it in the player.', videoRateSwitched: 'Default video speed saved — it applies the next time you open a video.',
    videoMutedLabel: 'Muted by default', videoMutedDesc: 'Lesson videos start muted; tap the speaker icon to turn sound back on.', videoMutedSwitched: 'Default mute setting saved.',
    switchOn: 'On', switchOff: 'Off', showAllParts: 'Show all',
    filterSource: 'By source', filterCat: 'By topic', filterTopic: 'By collection', relNews: 'Related stories', relArticles: 'Related briefings', filterAll: 'All', filterNone: 'No news matches these filters — try a different one.', newsFiltered: 'Filtered view, {n} stories.',
    newsSearchPh: 'Search news: title or text', newsSearchClear: 'Clear search', filterTime: 'By time', timeToday: 'Today', time7d: 'Last 7 days', time30d: 'Last 30 days',
    localData: 'Learning data (this device)', exportLabel: 'Export learning data', exportDesc: 'Save the progress, favorites and quiz scores stored in this browser as a JSON file.', exportJson: 'Export JSON',
    clearLabel: 'Clear learning history', clearDesc: 'Delete all progress, favorites and quiz scores saved in this browser. This cannot be undone.', clearBtn: 'Clear',
    about: 'About this site',
    about1: 'Embodied Intelligence Humanoid Robot Knowledge Platform · Live: accounts with email verification, cloud sync for progress and favorites, comment sync, and hourly news updates. Frontend on Cloudflare Pages, accounts and data on Supabase.',
    about2: 'Deployment: the two oversized lesson videos were compressed to fit Pages and stream directly, so no object storage is needed.',
    about3: 'Known gaps: 5 robot-part profiles still pending (Ti5 PG, Leaderdrive KGU-20, Kofon KR090-25, Wolong frameless motor, RoboSense MX — no suitable white-background product photo yet; Leju Kuavo 3.0 removed as requested), multi-image robot galleries missing, 13 AI model icons added (11 left — 10 research models + Llama — still use letter marks), dedicated step illustrations missing for 8 courses (exploded views used instead), and gripper v3 copy still to sync.',
    langSwitched: 'Language switched. Content stays in Chinese.', exported: 'Learning data exported as JSON.', confirmClear: 'Clear all learning history saved in this browser?', cleared: 'Learning history cleared.',
    accountOfflineSub: 'Accounts open once Supabase is connected.', loginNotOpen: 'Sign-in is not open yet',
    accountOffline1: 'No Supabase configuration has been added yet (js/cloud-config.js), so sign-up and sign-in are not available. There is no fake login screen here, and no accounts are made up.',
    accountOffline2: 'Once connected you get: email sign-up with verification, cloud sync for progress and favorites, comment sync, and a profile (birthday, gender, ethnicity and more).',
    accountOffline3: 'You can keep learning for now — progress and favorites are saved in this browser. See ',
    goLearn: 'Start learning →', authSub: 'Sign up with email, activate via the verification link, then sign in — progress, favorites and comments sync to the cloud.', loginSignup: 'Sign in / Sign up',
    authNote: 'Sign-up uses email verification only — no SMS codes. Passwords live in Supabase and are never stored in plain text. After signing up, click the verification link in your email to activate, then come back and sign in.',
    login: 'Sign in', signup: 'Sign up', nickname: 'Nickname (shown in comments)', nicknamePh: 'e.g. Robot fan', email: 'Email', password: 'Password', min6: 'At least 6 characters',
    forgotPass: 'Forgot password? Send a reset email', fillEmailFirst: 'Enter your email above first, then tap “Forgot password”.',
    resetSent: 'A reset email was sent to {email} — click the link in it to set a new password (check spam too).', sendFailed: 'Failed to send: ', passMin6: 'Password must be at least 6 characters.',
    signingUp: 'Signing up…', signingIn: 'Signing in…',
    signupOk: 'Signed up! A verification email was sent to {email} — click the link to activate your account, then come back and sign in (check spam too).',
    loginOk: 'Signed in — syncing your learning data…', loggedInAs: 'Signed in as {email}', admin: 'Admin', myProfile: 'My profile',
    nicknameLabel: 'Nickname', nicknameLabelPh: 'Name shown in comments', phoneLabel: 'Phone (profile only, not verified)', phonePh: 'e.g. 13800000000',
    birthday: 'Birthday', gender: 'Gender', genderNotSet: 'Not specified', genderMale: 'Male', genderFemale: 'Female', genderOther: 'Other', genderPrivate: 'Prefer not to say',
    ethnicity: 'Ethnicity', ethnicityPh: 'e.g. Han', bio: 'Bio', bioPh: 'Introduce yourself in one line (optional)', saveProfile: 'Save profile', saving: 'Saving…',
    saveFailed: 'Failed to save: ', saved: 'Saved.', logout: 'Sign out', cloudSync: 'Cloud sync',
    cloudSync1: 'Progress, favorites and quiz scores sync to the cloud automatically after sign-in, and merge when you sign in on another device.',
    cloudSyncLast: 'Last sync: ', cloudSyncOnce: 'Synced once when this page was opened.',
    cloudSync2: 'Comments are posted under each course’s “Discussion” tab, visible to everyone; posting requires sign-in.',
    seeLearning: 'See my learning →',
    searchTitle: 'Search “{q}”', searchFound: '{total} results (courses, robots, AI models, articles, news)',
    searchHint: 'Type a keyword in the search box above to search courses, robots, AI models, articles and news.', searchEmpty: 'Nothing found — try a different keyword.',
    searchCrumb: 'Search', notFound: 'Page not found', notFoundSub: 'This link may be mistyped, or the content is not live yet.', goHome: 'Back to home →',
    courseCoverAlt: 'course cover',
    footerTagline: '· Helping everyone — newcomers and professionals alike — keep up with embodied intelligence, in real time and in full.',
  },
};
const t = (k) => (I18N[store.lang] || I18N.zh)[k] || k;
const tf = (k, vars) => {
  let s = t(k);
  for (const [key, val] of Object.entries(vars || {})) s = s.split('{' + key + '}').join(String(val));
  return s;
};
const isEn = () => store.lang === 'en';
/* 内容字段的英文对照：界面标签按语言切换，深层内容（详情正文、参数值）保持中文 */
const CATEGORY_EN = { '传动': 'Transmission', '末端执行器': 'End Effector', '感知系统': 'Perception', '驱动系统': 'Drive System', '控制系统': 'Control System', '数据采集': 'Data Collection', '数据质检': 'Data Quality Check' };
const catLabel = (c) => isEn() ? (CATEGORY_EN[c.category] || c.category) : c.category;
const DIFF_EN = { '入门': 'Beginner', '进阶': 'Intermediate' };
const diffLabel = (c) => isEn() ? (DIFF_EN[c.difficulty] || c.difficulty) : c.difficulty;
const partsLabel = (c) => {
  if (!isEn()) return c.partsLabel;
  const m = /(\d+)\s*组\s*·\s*(\d+)\s*个零件/.exec(c.partsLabel || '');
  return m ? m[1] + ' groups · ' + m[2] + ' parts' : c.partsLabel;
};
const badgeLabel = (c) => isEn() ? (c.badge === '通用示意模型' ? 'Generic schematic model' : c.badge) : c.badge;
const AI_KIND_EN = {
  '通用大模型 · 个人 AI 助手': 'General model · Personal AI assistant',
  '通用大模型': 'General-purpose model',
  '通用大模型 · 开源': 'General model · Open source',
  'VLA · 具身大模型': 'VLA · Embodied model',
  'VLA · 开源具身模型': 'VLA · Open-source embodied model',
  'VLA · 人形机器人': 'VLA · Humanoid robots',
  '具身基础模型': 'Embodied foundation model',
  '具身大模型': 'Embodied model',
  'VLA · 抓取操作': 'VLA · Grasping & manipulation',
  '具身智能 · 方向': 'Embodied intelligence',
};
const aiKindLabel = (a) => isEn() ? (AI_KIND_EN[a.kind] || a.kind) : a.kind;
const NEWS_CAT_EN = { 'AI 大模型': 'AI models', '具身智能': 'Embodied intelligence', '前沿科技': 'Frontier tech', '科技新闻': 'Tech news' };
// 本地快照的“前沿科技”和云端的“科技新闻”是同一个兜底类：筛选时归一
const newsCatKey = (n) => { const c = n.category || '科技新闻'; return c === '前沿科技' ? '科技新闻' : c; };
const newsCatLabel = (n) => isEn() ? (NEWS_CAT_EN[n.category] || n.category || '') : (n.category || '');
const ARTICLE_TAG_EN = { '世界模型': 'World models', '数据': 'Data', '仿真': 'Simulation', '触觉': 'Touch', '端侧部署': 'On-device deployment', '量产': 'Mass production', '安全': 'Safety' };
const articleTagLabel = (a) => isEn() ? (ARTICLE_TAG_EN[a.tag] || a.tag) : a.tag;
function applyLang() {
  document.documentElement.lang = store.lang === 'en' ? 'en' : 'zh-CN';
  const nav = { home: t('home'), courses: t('courses'), robots: t('robots'), ai: t('ai'), glossary: t('glossary'), news: t('news'), learning: t('learning'), settings: t('settings'), account: t('account') };
  $$('.topnav a, .mobile-nav a, .footer-links a').forEach(a => { const k = a.dataset.nav; if (nav[k]) a.textContent = nav[k]; });
  $$('#mobile-nav a').forEach(a => {
    const map = { '#/': t('home'), '#/courses': t('courses'), '#/robots': t('robots'), '#/ai': t('ai'), '#/glossary': t('glossary'), '#/news': t('news'), '#/learning': t('learning'), '#/settings': t('settings'), '#/account': t('account') };
    if (map[a.getAttribute('href')]) a.textContent = map[a.getAttribute('href')];
  });
  $$('[data-i18n]').forEach(el => { const v = t(el.dataset.i18n); if (v && v !== el.dataset.i18n) el.innerHTML = v; });
  const si = $('#top-search-input'); if (si) si.placeholder = t('searchPh');
  const sb = $('.top-search button'); if (sb) sb.setAttribute('aria-label', t('searchAria'));
  const tn = $('.topnav'); if (tn) tn.setAttribute('aria-label', t('navAria'));
  const mn = $('.mobile-nav'); if (mn) mn.setAttribute('aria-label', t('mobileNavAria'));
  const mb = $('#menu-btn'); if (mb) mb.setAttribute('aria-label', t('openMenu'));
  const ib = $('.icon-btn'); if (ib) ib.setAttribute('aria-label', t('settings'));
  const ab = $('.account-btn'); if (ab) ab.textContent = cloud.user ? cloud.shortName(cloud.user) : t('account');
  document.documentElement.lang = store.lang === 'en' ? 'en' : 'zh-CN';
}

/* ---------------- 路由 ---------------- */
let currentViewer = null;
let currentRobot3D = null; // 机器人详情 3D 操控/拆解（js/robot3d.js，懒加载）
// 已接入 3D 操控/拆解的机器人配置（新机器人建好模型后在此加一条）
const ROBOT3D = {
  'unitree-g1': {
    intro: '在浏览器里操控宇树 G1：WASD/方向键移动、Shift 跑、空格跳，动作编排表演；切到拆解模式可爆炸拆开、按官方电机编号点选零件。模型约 11MB，点开才加载。',
    foot: '官方规格：身高 132cm · 重约 35kg · 23 自由度 · 膝关节扭矩 90N·m · 手臂负载约 2kg · 电池 9000mAh 快拆续航约 2h · 深度相机+3D 激光雷达 · 行走约 2m/s（来源：宇树官网 G1 产品页）。模型网格源自宇树开源 unitree_ros G1 URDF/STL（BSD-3-Clause，Copyright HangZhou YuShu TECHNOLOGY CO.,LTD.），经减面/材质/绑骨精修；内部件外形为通用示意。',
    robot: null, // robot3d.js 默认即 G1
  },
  'leju-kuavo-4pro': {
    intro: '在浏览器里操控乐聚夸父 Kuavo 4Pro：WASD/方向键移动、Shift 跑、空格跳，动作编排表演；末端可在「二指夹爪 / 五指灵巧手」间自由更换；切到拆解模式可爆炸拆开、按官方关节序号点选零件。模型约 5.5MB，点开才加载。',
    foot: '官方规格：身高 166cm · 重 55kg · 28 自由度（头2+单臂7×2+单腿6×2）· 电池 60V/6Ah 续航约 1h · D435 深度相机+MID-360 激光雷达（来源：乐聚官方手册《KUAVO_4pro 产品介绍》）。机身网格源自乐聚官方开源 kuavo-ros-opensource biped_s47（MIT License，Copyright 2026 Leju (Shenzhen) Robotics Co.Ltd.），经减面/材质/绑骨精修；灵巧手末端为参数化五指手示意；内部件外形为通用示意。',
    robot: {
      name: '乐聚夸父 Kuavo 4Pro', loading: '正在加载夸父 Kuavo 4Pro 模型（约 5.5MB）…', draco: true,
      centerY: .83, headY: 1.52, camDist: 3.9,
      specsHtml: `<b>乐聚夸父 Kuavo 4Pro（官方规格）</b><br>身高 166cm · 重 55kg · 28自由度<br>
        头2+单臂7×2+单腿6×2 · 长臂单臂长 790mm<br>电池 60V/6Ah · 续航约1h · 充电 ≤1.5h<br>
        D435 深度相机+MID-360 激光雷达<br><span style="color:#8fb3d9">来源：乐聚官方手册《KUAVO_4pro 产品介绍》；机身网格源自乐聚开源 kuavo-ros-opensource biped_s47（MIT，Copyright 2026 Leju (Shenzhen) Robotics Co.Ltd.），经减面/材质/绑骨精修；灵巧手末端为参数化五指手示意</span>`,
      noteHtml: '电机编号为乐聚官方手册关节序号 0–27（头0–1、左臂2–8、右臂9–15、左腿16–21、右腿22–27）。内部件外形为通用示意，非夸父真实内部构造。',
      motorNote: '编号为乐聚官方手册关节序号。', internalNote: '内部结构为通用示意，非夸父真实构造。',
      variants: [
        { key: 'gripper', label: '✌ 二指夹爪', modelUrl: 'assets/models/leju-kuavo-4pro.glb?v=20261229night1', explodeUrl: 'assets/models/leju-kuavo-4pro-explode.glb?v=20261229night1' },
        { key: 'dexterous', label: '🖐 五指灵巧手', modelUrl: 'assets/models/leju-kuavo-4pro-dexterous.glb?v=20261229night1', explodeUrl: 'assets/models/leju-kuavo-4pro-dexterous-explode.glb?v=20261229night1' },
      ],
    },
  },
  'leju-roban-2': {
    intro: '在浏览器里操控乐聚小鲁班 ROBAN 2：WASD/方向键移动、Shift 跑、空格跳，动作编排表演；切到拆解模式可爆炸拆开、点选零件（背面双电池仓、红急停、USB 接口按真机图精修）。模型约 7MB，点开才加载。',
    foot: '官方规格：身高 124cm · 重 41kg · 灵动版 23 自由度（头2+腰1+单臂4×2+单腿6×2）· 臂展 1160mm · RK3588（来源：乐聚官方手册）。机身网格源自乐聚官方开源 LejuLab-Train robanS17（Apache-2.0），经减面/材质/绑骨精修并按真机照片修正背面细节；电机编号为教学编号（官方未公开序号）；内部件外形为通用示意。',
    robot: {
      name: '乐聚小鲁班 ROBAN 2', loading: '正在加载小鲁班 ROBAN 2 模型（约 7MB）…', draco: true,
      centerY: .62, headY: 1.14, camDist: 3.0,
      specsHtml: `<b>乐聚小鲁班 ROBAN 2（官方规格）</b><br>身高 124cm · 重 41kg · 灵动版 23自由度<br>
        头2+腰1+单臂4×2+单腿6×2 · 臂展 1160mm<br>RK3588 · 站立热插拔电池 · 单臂末端负载 ≥1kg<br>
        <span style="color:#8fb3d9">来源：乐聚官方手册；机身网格源自乐聚开源 LejuLab-Train robanS17（Apache-2.0），经精修并按真机照片修正</span>`,
      noteHtml: '电机编号为教学编号（乐聚官方未公开 ROBAN 2 关节序号），按头→腰→臂→腿顺序编排。内部件外形为通用示意，非鲁班真实内部构造。',
      motorNote: '编号为教学编号（官方未公开序号）。', internalNote: '内部结构为通用示意，非鲁班真实构造。',
      variants: [
        { key: 'default', label: '', modelUrl: 'assets/models/leju-roban-2.glb?v=20261229night1', explodeUrl: 'assets/models/leju-roban-2-explode.glb?v=20261229aaa1' },
      ],
    },
  },
  'leju-kuavo-5': {
    intro: '在浏览器里操控乐聚夸父五代 Kuavo-5：WASD/方向键移动、Shift 跑、空格跳，动作编排表演；切到拆解模式可爆炸拆开 359 个部件、按官方电机编号点选。Blender 逐件建模高精模型约 13MB，点开才加载，请耐心等进度条。',
    foot: '官方规格：身高 173cm · 重 63.5kg（进阶版）· 29 自由度（头2+腰1+单臂7×2+单腿6×2）· 电池 60V/6Ah 可换 · Gemini 335L 深度相机+MID-360 激光雷达（来源：乐聚官方手册）。模型为 Blender 逐关节/逐部件单独建模装配，关节尺寸源自乐聚官方开源 biped_s50 URDF（MIT License，Copyright Leju (Shenzhen) Robotics Co.Ltd.）；内部件外形为通用示意。',
    robot: {
      name: '乐聚夸父五代 Kuavo-5', loading: '正在加载夸父五代高精模型（约 13MB）…', draco: true,
      centerY: .87, headY: 1.6, camDist: 4.0,
      specsHtml: `<b>乐聚夸父五代 Kuavo-5（官方规格）</b><br>身高 173cm · 重 63.5kg（进阶版）· 29自由度<br>
        头2+腰1+单臂7×2+单腿6×2 · 膝扭矩 90N·m<br>电池 60V/6Ah 可换 · Gemini 335L+MID-360+6MIC<br>
        <span style="color:#8fb3d9">来源：乐聚官方手册；Blender 逐件建模，关节尺寸源自乐聚开源 biped_s50 URDF（MIT，Copyright Leju (Shenzhen) Robotics Co.Ltd.）</span>`,
      noteHtml: '电机编号为乐聚官方手册 ID 0–28（头0–1、腰2、左臂3–9、右臂10–16、左腿17–22、右腿23–28）。内部件外形为通用示意，非夸父五代真实内部构造。',
      motorNote: '编号为乐聚官方手册电机 ID。', internalNote: '内部结构为通用示意，非夸父五代真实构造。',
      variants: [
        { key: 'default', label: '', modelUrl: 'assets/models/leju-kuavo-5.glb?v=20261229night1', explodeUrl: 'assets/models/leju-kuavo-5-explode.glb?v=20261229night1' },
      ],
    },
  },
  'westlake-titan-o1': {
    intro: '在浏览器里操控泰坦 o1（西湖机器人）：WASD/方向键移动、Shift 跑、空格跳，动作编排表演；切到拆解模式可爆炸拆开 340 个部件、点选零件。Blender 逐件建模模型约 8MB，点开才加载。',
    foot: '公开参数：身高约 134cm · 重约 34kg · 29 个自研一体关节 · 单臂负载约 3kg · 快拆电池约 2h（来源：公开报道，待官方手册核）。模型为 Blender 逐关节/逐部件单独建模，依据真机照片还原橙黑银外观；电机编号为教学编号（官方顺序未公开）；内部件外形为通用示意。',
    robot: {
      name: '泰坦 o1（西湖机器人）', loading: '正在加载泰坦 o1 模型（约 8MB）…', draco: true,
      centerY: .67, headY: 1.24, camDist: 3.4,
      specsHtml: `<b>泰坦 o1（公开参数）</b><br>身高约 134cm · 重约 34kg · 29 自由度<br>单臂负载约 3kg · 快拆电池续航约 2h<br><span style="color:#8fb3d9">来源：公开报道（待官方手册核）；Blender 逐件建模，依据真机照片还原</span>`,
      noteHtml: '电机编号为教学编号（官方顺序未公开），按腰→臂→腿顺序编排。内部件外形为通用示意，非泰坦真实内部构造。',
      motorNote: '编号为教学编号（官方未公开序号）。', internalNote: '内部结构为通用示意，非泰坦真实构造。',
      variants: [
        { key: 'default', label: '', modelUrl: 'assets/models/westlake-titan-o1.glb?v=20261229titan2', explodeUrl: 'assets/models/westlake-titan-o1-explode.glb?v=20261229titan2' },
      ],
    },
  },
};
let tfRunToken = 0; // 触觉课演示动画的运行令牌：切走标签页后旧动画回调直接退出
function disposeViewer() { if (currentViewer) { try { currentViewer.dispose(); } catch (e) {} currentViewer = null; } }
function disposeRobot3D() { if (currentRobot3D) { try { currentRobot3D.dispose(); } catch (e) {} currentRobot3D = null; } }

function route() {
  disposeViewer();
  disposeRobot3D();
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
  else if (seg[0] === 'courses' && seg[1] === 'teardown') view = viewTeardown;
  else if (seg[0] === 'courses') view = viewCourses;
  else if (seg[0] === 'course' && seg[1]) view = () => viewCourse(seg[1], params.get('tab') || 'model');
  else if (seg[0] === 'reducers') view = () => viewReducers(params.get('type') || 'harmonic');
  else if (seg[0] === 'dc' && seg[1] === 'article') view = viewDcArticle;
  else if (seg[0] === 'dc' && seg[1] === 'video') view = viewDcVideo;
  else if (seg[0] === 'dc' && seg[1] === 'quiz') view = viewDcQuiz;
  else if (seg[0] === 'dc') view = viewDc;
  else if (seg[0] === 'qc') view = viewQc;
  else if (seg[0] === 'robots' && seg[1] === 'compare') view = () => viewCompare(params.get('ids') || '');
  else if (seg[0] === 'robots' && seg[1]) view = () => viewRobot(seg[1]);
  else if (seg[0] === 'robots') view = viewRobots;
  else if (seg[0] === 'ai' && seg[1]) view = () => viewAiDetail(seg[1]);
  else if (seg[0] === 'ai') view = viewAi;
  else if (seg[0] === 'article' && seg[1]) view = () => viewArticle(seg[1]);
  else if (seg[0] === 'news' && seg[1]) view = () => viewNewsDetail(seg[1]);
  else if (seg[0] === 'news') view = () => viewNews(params);
  else if (seg[0] === 'learning') view = viewLearning;
  else if (seg[0] === 'settings') view = viewSettings;
  else if (seg[0] === 'account') view = viewAccount;
  else if (seg[0] === 'glossary' && seg[1]) view = () => viewGlossaryDetail(seg[1]);
  else if (seg[0] === 'glossary') view = () => viewGlossary(params);
  else if (seg[0] === 'lab') view = viewLab;
  else if (seg[0] === 'search') view = () => viewSearch(params.get('q') || '');
  else view = viewNotFound;
  view();
  const navMap = { '': 'home', courses: 'courses', course: 'courses', reducers: 'courses', dc: 'courses', robots: 'robots', ai: 'ai', article: 'ai', glossary: 'glossary', news: 'news', learning: 'learning', settings: null, account: null, search: null, lab: 'lab' };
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
  const mainTitle = isEn() ? c.en : c.title;
  const subTitle = isEn() ? c.title : c.en;
  return `<article class="card">
    ${done ? `<span class="done-mark">${t('doneMark')}</span>` : ''}
    ${favBtn('course:' + c.id)}
    <a href="#/course/${c.id}" style="display:block;color:inherit">
      <img class="cover" src="${esc(c.cover)}" alt="${esc(c.title)} ${t('courseCoverAlt')}" loading="lazy" onerror="this.style.visibility='hidden'">
      <div class="c-body">
        <h3>${esc(mainTitle)}</h3>
        <div class="c-en">${esc(subTitle)}</div>
        <p class="c-desc">${esc(c.intro)}</p>
        <div class="c-meta">
          <span class="tag">${esc(catLabel(c))}</span>
          <span class="tag gray">${esc(diffLabel(c))}</span>
          <span class="tag gray">${esc(partsLabel(c))}</span>
          ${c.badge ? `<span class="tag warn">${esc(badgeLabel(c))}</span>` : ''}
        </div>
      </div>
    </a>
  </article>`;
}
function moduleCard(m) {
  const href = m.id === 'disassembly' ? '#/courses/teardown' : m.id === 'data' ? '#/dc' : m.id === 'qc' ? '#/qc' : m.id === 'robots' ? '#/robots' : m.id === 'glossary' ? '#/glossary' : '#/ai';
  const mainTitle = isEn() ? m.en : m.title;
  const subTitle = isEn() ? m.title : m.en;
  const desc = isEn() && m.descEn ? m.descEn : m.desc;
  return `<a class="module-card" href="${href}">
    <img src="${esc(m.cover)}" alt="${esc(m.title)}" loading="lazy" onerror="this.style.visibility='hidden'">
    <div class="mc-body"><h3>${esc(mainTitle)}<span class="en">${esc(subTitle)}</span></h3><p>${esc(desc)}</p><span class="go">${t('enterModule')}</span></div>
  </a>`;
}
function allQuizzes() {
  const out = [];
  for (const c of D.courses) for (const [i, q] of (c.quiz || []).entries()) out.push({ ...q, from: c.title, qid: 'course:' + c.id + ':' + i });
  for (const [i, q] of (D.dataCollection.quiz || []).entries()) out.push({ ...q, from: '数据采集', qid: 'dc:' + i });
  for (const [i, q] of (D.reducer.quiz || []).entries()) out.push({ ...q, from: '关节模组', qid: 'reducer:' + i });
  return out;
}
/* 测验组件：渲染题目，提交后判分并保存最佳成绩 */
function quizHtml(quiz, qidPrefix) {
  if (!quiz || !quiz.length) return `<p class="empty">${t('noQuiz')}</p>`;
  return `<div class="quiz" data-quiz="${esc(qidPrefix)}">
    ${quiz.map((q, i) => `<div class="quiz-q" data-q="${i}">
      <h3>${tf('qNum', { n: i + 1 })} · ${esc(q.q)}</h3>
      <div class="opts">${q.options.map((o, j) => `<button type="button" class="opt" data-opt="${j}">${'ABCD'[j]}. ${esc(o)}</button>`).join('')}</div>
      <div class="explain"><b>${t('explain')}</b>${esc(q.explain || '')}</div>
    </div>`).join('')}
    <button type="button" class="btn quiz-submit">${t('quizSubmit')}</button>
    <button type="button" class="btn ghost quiz-reset" hidden>${t('quizRetry')}</button>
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
    sc.innerHTML = `${tf('quizScore', { score, total: quiz.length })}${score === quiz.length ? t('quizScoreAll') : t('quizScoreRetry')}<small>${tf('bestScore', { score: store.scores[qidPrefix].score, total: quiz.length })}</small>`;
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
  return `<div class="video-box"><video controls preload="metadata" poster="${esc(poster || '')}" src="${esc(videoUrl(videoSrc))}"></video></div>
  <p class="search-meta">${t('videoHint')}</p>
  ${ch ? `<div class="chapters">${ch}</div>` : ''}`;
}
/* 章节跳转：本站托管不支持 HTTP Range 请求时，跳到未缓冲处会失败（视频回到 0:00 重播）。
   先正常 seek，2.5 秒内不到目标就把整段视频取成 blob 再播——blob 一定可 seek。
   blob 按源地址缓存，同一视频只取一次，之后跳转都是即时的。 */
const videoBlobUrls = new Map(); // 绝对地址 -> objectURL
const videoBlobFetching = new Map(); // 绝对地址 -> Promise<objectURL>
function videoSeekTo(v, sec, btn) {
  const target = Number(sec);
  const key = v.dataset.vkey || (v.currentSrc || v.src);
  const playIt = () => { v.play().catch(() => {}); };
  const setLoading = (on) => {
    if (!btn) return;
    if (on) { btn.dataset.origText = btn.innerHTML; btn.disabled = true; btn.querySelector('span').textContent = '加载中…'; }
    else if (btn.dataset.origText) { btn.innerHTML = btn.dataset.origText; btn.disabled = false; }
  };
  const tryBlob = async () => {
    setLoading(true);
    try {
      let url = videoBlobUrls.get(key);
      if (!url) {
        let p = videoBlobFetching.get(key);
        if (!p) {
          p = (async () => {
            const res = await fetch(key);
            if (!res.ok) throw new Error('fetch ' + res.status);
            const u = URL.createObjectURL(await res.blob());
            videoBlobUrls.set(key, u);
            return u;
          })();
          videoBlobFetching.set(key, p);
        }
        url = await p;
      }
      if (v.src !== url) {
        v.src = url; v.dataset.blobSrc = key; v.load();
        await new Promise((res, rej) => { v.addEventListener('loadedmetadata', res, { once: true }); v.addEventListener('error', rej, { once: true }); });
      }
      v.currentTime = target;
      playIt();
    } catch (e) { /* blob 也失败：保持原样，用户可继续从头看 */ }
    setLoading(false);
  };
  if (v.dataset.blobSrc) { v.currentTime = target; playIt(); return; }
  if (v.readyState < 1) {
    v.load();
    v.addEventListener('loadedmetadata', () => videoSeekTo(v, target, btn), { once: true });
    return;
  }
  let settled = false;
  const finish = (ok) => { if (settled) return; settled = true; if (ok) playIt(); else tryBlob(); };
  const onSeeked = () => { clearTimeout(timer); finish(Math.abs(v.currentTime - target) <= 1.5); };
  const timer = setTimeout(() => {
    v.removeEventListener('seeked', onSeeked);
    if (v.seeking) { // 还在 seek：再给 2.5 秒，仍不到就走 blob
      const t2 = setTimeout(() => { if (Math.abs(v.currentTime - target) > 1.5) finish(false); else finish(true); }, 2500);
      v.addEventListener('seeked', () => { clearTimeout(t2); finish(Math.abs(v.currentTime - target) <= 1.5); }, { once: true });
    } else finish(Math.abs(v.currentTime - target) <= 1.5);
  }, 2500);
  v.addEventListener('seeked', onSeeked, { once: true });
  v.currentTime = target;
}
function bindVideo(container) {
  const v = $('video', container);
  if (!v) return;
  // 视频默认倍速 / 默认静音（设置里可改）：只定初始状态，用户仍可在播放器里改
  const rate = [0.75, 1, 1.25, 1.5].includes(Number(store.videoRate)) ? Number(store.videoRate) : 1;
  v.playbackRate = rate;
  v.muted = store.videoMuted === true;
  try { v.dataset.vkey = new URL(v.getAttribute('src'), location.href).href; } catch (e) { v.dataset.vkey = v.src; }
  if (videoBlobUrls.has(v.dataset.vkey)) { v.src = videoBlobUrls.get(v.dataset.vkey); v.dataset.blobSrc = v.dataset.vkey; }
  $$('.chapter', container).forEach(b => b.addEventListener('click', () => {
    videoSeekTo(v, Number(b.dataset.sec), b);
    v.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));
}

/* ---------------- 首页 ---------------- */
/* 标题逐字弹入：中文按字、拉丁按词，延迟递增 */
const splitChars = (text, base = 0, step = 0.06) => [...text].map((ch, i) =>
  `<span class="h-char" style="--d:${(base + i * step).toFixed(2)}s">${esc(ch === ' ' ? ' ' : ch)}</span>`).join('');
const splitWords = (text, base = 0, step = 0.12) => text.split(' ').map((w, i) =>
  `<span class="h-char" style="--d:${(base + i * step).toFixed(2)}s">${esc(w)}</span>`).join(' ');
function viewHome() {
  const stats = D.meta.stats;
  const ht = isEn() && D.meta.heroTitleEn ? D.meta.heroTitleEn : D.meta.heroTitle;
  const qs = allQuizzes();
  const day = Math.floor(Date.now() / 86400000);
  const today = qs[day % qs.length];
  const split = isEn() ? splitWords : splitChars;
  app.innerHTML = `<div class="page">
    <section class="hero" id="hero">
      <canvas id="hero-fx" aria-hidden="true"></canvas>
      <div class="hero-inner">
        <p class="hero-eyebrow"><span class="hero-dot"></span>EMBODIED INTELLIGENCE · HUMANOID ROBOT</p>
        <h1><span class="h-line">${split(ht[0], 0.05)}</span><span class="h-line grad">${split(ht[1], 0.35)}</span></h1>
        <p class="hero-en">EMBODIED INTELLIGENCE HUMANOID ROBOT KNOWLEDGE PLATFORM</p>
        <p class="hero-intro">${esc(isEn() && D.meta.heroIntroEn ? D.meta.heroIntroEn : D.meta.heroIntro)}</p>
        <div class="hero-cta">
          <a class="btn" href="#/courses">${t('start')} →</a>
          <a class="btn ghost-dark" href="#/robots">${t('seeRobots')}</a>
        </div>
        <section class="stats" aria-label="${t('statsAria')}">
          ${stats.map(s => `<div class="stat"><b><span class="stat-num" data-n="${esc(s.n)}">0</span>${isEn() ? '' : `<small>${esc(s.unit)}</small>`}</b><span>${esc(isEn() && s.labelEn ? s.labelEn : s.label)}</span></div>`).join('')}
        </section>
      </div>
    </section>
    <section class="section reveal">
      <h2>${t('modulesTitle')}</h2>
      <div class="module-grid">${D.modules.map(moduleCard).join('')}<a class="module-card" href="#/lab"><div class="mc-body"><h3>编程实验室<span class="en">CODE LAB</span></h3><p>黑色代码编辑器加终端，浏览器里直接写 Python 运行，关节角度、减速比、电机编号示例开箱可改。</p><span class="go">进入实验室 →</span></div></a></div>
    </section>
    <section class="section reveal" data-d="1">
      <h2>${t('todayQuiz')} <a class="more" href="#/courses">${t('goCourses')}</a></h2>
      <div class="today-quiz" id="today-quiz">
        <h3>${tf('dailyQuiz', { from: esc(today.from) })}</h3>
        <p class="tq-q">${esc(today.q)}</p>
        <div class="opts">${today.options.map((o, j) => `<button type="button" class="opt" data-opt="${j}">${'ABCD'[j]}. ${esc(o)}</button>`).join('')}</div>
        <div class="tq-explain" hidden><b>${t('explain')}</b>${esc(today.explain || '')}</div>
        <p class="tq-from">${tf('dailyQuizFrom', { from: esc(today.from) })}</p>
      </div>
    </section>
    <section class="section reveal" data-d="2">
      <h2>${t('teardownTitle')} <a class="more" href="#/courses">${t('allCourses')} →</a></h2>
      <div class="grid">${D.courses.filter(c => c.module !== 'dc' && c.module !== 'qc').map(courseCard).join('')}</div>
      <div style="margin-top:14px"><a class="module-card" href="#/reducers">
        <div class="mc-body"><h3>${t('jointModuleTitle')}<span class="en">JOINT MODULE</span></h3><p>${t('jointModuleDesc')}</p><span class="go">${t('enterModule')}</span></div>
      </a></div>
    </section>
    <div class="notice reveal" data-d="3"><b>${t('publicNote')}</b>${esc(isEn() && D.meta.noticeEn ? D.meta.noticeEn : D.meta.notice)}</div>
  </div>`;
  // 首页动效：粒子 + 数字滚动 + 滚动显现
  initHeroFx($('#hero-fx'));
  initReveal(app);
  $$('.stat-num', app).forEach(el => countUp(el, Number(el.dataset.n)));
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
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('courses')}</div>
      <h1>${t('courses')}</h1><p class="sub">${t('coursesSub')}</p></div>
    <section class="section"><h2>${t('modulesTitle')}</h2><div class="module-grid">${D.modules.map(moduleCard).join('')}</div></section>
  </div>`;
}
function viewTeardown() {
  const mod = D.modules.find(m => m.id === 'disassembly');
  const title = isEn() ? mod.en : mod.title;
  const desc = isEn() && mod.descEn ? mod.descEn : mod.desc;
  const others = D.courses.filter(c => c.category !== '传动' && c.id !== 'upper-lower' && c.module !== 'dc' && c.module !== 'qc');
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/courses">${t('courses')}</a> / ${esc(title)}</div>
      <h1>${esc(title)}</h1><p class="sub">${esc(desc)}</p></div>
    <section class="section"><h2>${tf('teardownCount', { n: D.courses.filter(c => c.module !== 'dc' && c.module !== 'qc').length })}</h2>
      <div style="margin-top:14px;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px"><a class="module-card" href="#/reducers">
        <div class="mc-body"><h3>${t('jointModuleTitle')}<span class="en">JOINT MODULE</span></h3><p>${t('jointModuleDesc')}</p><span class="go">${t('enterModule')}</span></div>
      </a><a class="module-card" href="#/course/upper-lower">
        <div class="mc-body"><h3>${t('hostLowerTitle')}<span class="en">HOST &amp; LOWER COMPUTERS</span></h3><p>${t('hostLowerDesc')}</p><span class="go">${t('enterModule')}</span></div>
      </a></div>
      <div class="sub-sec"><h3>${t('otherTeardownTitle')}</h3>
        <div class="grid">${others.map(courseCard).join('')}</div>
      </div>
    </section>
  </div>`;
  bindFavButtons(app);
}

/* ---------------- 课程详情 ---------------- */
function viewCourse(id, tab) {
  const c = D.courses.find(x => x.id === id);
  if (!c) return viewNotFound();
  const idx = D.courses.findIndex(x => x.id === id);
  const next = D.courses[(idx + 1) % D.courses.length];
  const tabs = [['model', t('tabModel')], ['principle', t('tabPrinciple')], ['video', t('tabVideo')], ['quiz', t('tabQuiz')], ['comments', t('tabComments')]];
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/courses">${t('courses')}</a> / ${esc(c.title)}</div></div>
    <div class="detail-hero">
      <img class="poster" src="${esc(c.cover)}" alt="${esc(c.title)} ${t('courseCoverAlt')}" onerror="this.style.visibility='hidden'">
      <div class="detail-info">
        <h1>${esc(c.title)}</h1>
        <p class="lead">${esc(c.lead)}</p>
        <p style="color:var(--ink-soft);font-size:15px">${esc(c.intro)}</p>
        <div class="c-meta">
          <span class="tag">${esc(catLabel(c))}</span><span class="tag gray">${esc(diffLabel(c))}</span>
          <span class="tag gray">${esc(partsLabel(c))}</span>
          ${c.badge ? `<span class="tag warn">${esc(badgeLabel(c))}</span>` : ''}
          <span class="tag gray">${tf('videoLen', { len: esc(c.videoLen) })}</span>
        </div>
        ${c.note ? `<p style="font-size:13.5px;color:var(--ink-faint);margin-top:10px">${t('notePrefix')}${esc(c.note)}</p>` : ''}
        <div class="detail-actions">
          <button type="button" class="btn" id="mark-done">${store.done[c.id] ? t('doneUndo') : t('markDone')}</button>
          <button type="button" class="btn ghost${isFav('course:' + c.id) ? ' on' : ''}" id="fav-course">${isFav('course:' + c.id) ? t('favdThis') : '♡ ' + t('favThis')}</button>
          <a class="btn ghost" href="#/course/${next.id}">${t('next')}：${esc(next.title)} →</a>
        </div>
      </div>
    </div>
    <nav class="tabs" role="tablist">${tabs.map(([k, label]) => `<button type="button" role="tab" class="tab${tab === k ? ' active' : ''}" data-tab="${k}">${label}</button>`).join('')}</nav>
    <div class="tab-body" id="tab-body"></div>
  </div>`;
  $('#mark-done').addEventListener('click', (e) => {
    if (store.done[c.id]) { unmarkDone(c.id); e.target.textContent = t('markDone'); }
    else {
      markDone(c.id); e.target.textContent = t('doneUndo');
      // 设置里开了“自动进入下一课”：标完即跳下一课
      if (store.autoNext === true && next) location.hash = '#/course/' + next.id;
    }
  });
  $('#fav-course').addEventListener('click', (e) => {
    toggleFav('course:' + c.id);
    e.target.classList.toggle('on', isFav('course:' + c.id));
    e.target.textContent = isFav('course:' + c.id) ? t('favdThis') : '♡ ' + t('favThis');
  });
  $$('.tab', app).forEach(b => b.addEventListener('click', () => {
    history.replaceState(null, '', '#/course/' + c.id + '?tab=' + b.dataset.tab);
    viewCourseTab(c, b.dataset.tab);
    $$('.tab', app).forEach(x => x.classList.toggle('active', x === b));
  }));
  viewCourseTab(c, tab);
}
/* 零件清单点选隔离：点芯片只显示该零件并高亮，再点同一芯片恢复全部。
   3D 视图内直接点零件、分组芯片、“按图找零件”保持只高亮、不隔离。 */
function bindPartIsolation(listEl, viewer, showAllBtn) {
  let isolated = null;
  const clear = () => {
    isolated = null;
    viewer.showAllUnits();
    viewer.selectUnit(null);
    $$('.part-chip', listEl).forEach(x => x.classList.remove('sel'));
    if (showAllBtn) showAllBtn.hidden = true;
  };
  $$('.part-chip', listEl).forEach(ch => ch.addEventListener('click', () => {
    const u = viewer.units.find(u => u.name === ch.dataset.part);
    if (!u) return;
    if (isolated === u) { clear(); return; }
    isolated = u;
    $$('.part-chip', listEl).forEach(x => x.classList.remove('sel'));
    ch.classList.add('sel');
    viewer.isolateUnit(u);
    viewer.selectUnit(u, { highlight: false }); // 隔离放大显示原色，不高亮洗白
    if (showAllBtn) showAllBtn.hidden = false;
  }));
  if (showAllBtn) showAllBtn.addEventListener('click', clear);
  return { clear };
}
/* ---------------- 链路图：机器人是怎么动起来的 ----------------
   仅上位机与下位机课有 c.chain 时渲染；节点/步骤全部走数据，文案在 data.js 里。 */
function chainHtml(ch) {
  return `<section class="chain" aria-label="${esc(ch.title)}">
    <h2 class="chain-title">${esc(ch.title)}</h2>
    ${ch.intro ? `<p class="chain-intro">${esc(ch.intro)}</p>` : ''}
    <p class="chain-hint">👆 点任意一步，对应节点就会亮起来；往下读，节点会跟着走</p>
    <div class="chain-flow">${(ch.nodes || []).map((n, i) => `${i ? '<div class="chain-arrow" aria-hidden="true">→</div>' : ''}<div class="chain-node chain-node-${i + 1}" data-node="${i}" tabindex="0" role="button" aria-label="第 ${i + 1} 步：${esc(n.t)}"><span class="chain-num">${esc(String(n.n))}</span><b>${esc(n.t)}</b><span class="chain-sub">${esc(n.s)}</span></div>`).join('')}</div>
    ${ch.feedback ? `<div class="chain-feedback"><span class="chain-fb-label">↩ 反馈闭环</span><span>${esc(ch.feedback)}</span></div>` : ''}
    <div class="step-list chain-steps">${(ch.steps || []).map((s, i) => `<div class="step chain-step" data-step="${i}" tabindex="0"><div class="num">${i + 1}</div><div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div></div>`).join('')}</div>
    ${ch.summary ? `<p class="chain-summary">${esc(ch.summary)}</p>` : ''}
  </section>`;
}
/* 链路图按步骤高亮：点步骤/节点联动 + 滚动到哪步亮哪步（IntersectionObserver，手机无 hover 也能用）。
   仅上位机与下位机课有 .chain 时生效；切标签页时 viewCourseTab 会断开旧的 observer。 */
let chainObserver = null;
function bindChainHighlight() {
  const section = document.querySelector('.chain');
  if (!section) return;
  if (chainObserver) { chainObserver.disconnect(); chainObserver = null; }
  const nodes = [...section.querySelectorAll('.chain-node')];
  const steps = [...section.querySelectorAll('.chain-step')];
  const arrows = [...section.querySelectorAll('.chain-arrow')];
  const feedback = section.querySelector('.chain-feedback');
  if (!nodes.length || !steps.length) return;
  let active = -1;
  // 点选粘住：点步骤/节点后，该步一直亮着，直到用户往下翻、把点选的那一步完全翻出中部带上方
  // （即真正读到更靠后的步骤），滚动联动才接管。只比下标不够：1920 下实测，滚回链式图看图时
  // 第 2 步正好落在中部带里（第 1 步在 287–394，第 2 步在 406–560，中部带 345–518），
  // “滚到更靠后才接管”会被误触发——点第 1 步后滚回看图，第 2 步在带里、下标更大，
  // 就把点中的第 1 步改成了节点 2（线上曾是节点 5，因反馈条也在 observer 目标里）。
  // 所以接管条件改成位置：点选步还在中部带里或带下方（看图/重读），都不覆盖；
  // 只有点选步已完全滚出中部带上方（用户确实往下翻过了它），才允许滚动联动接管。
  let sticky = -1; // 最后一次点选的步骤下标；-1 表示无点选，滚动联动正常工作
  let lastClickAt = 0; // 点完 300ms 内的 observer 触发忽略（点选本身引起的布局微移）
  let lastProgrammaticScrollAt = 0; // 点节点时 scrollIntoView 的时刻（它自己引起的 observer 触发要忽略）
  const setActive = (i, opts = {}) => {
    if (i === active && !opts.force) return;
    active = i;
    nodes.forEach((n, k) => {
      n.classList.toggle('is-active', k === i);
      n.classList.toggle('is-read', k < i);
      n.setAttribute('aria-current', k === i ? 'true' : 'false');
    });
    steps.forEach((s, k) => {
      s.classList.toggle('is-active', k === i);
      s.classList.toggle('is-read', k < i);
    });
    arrows.forEach((a, k) => a.classList.toggle('is-active', k < i)); // 走过的箭头也亮
    if (feedback) feedback.classList.toggle('is-active', i === nodes.length - 1);
  };
  steps.forEach((s, i) => {
    const pick = () => { sticky = i; lastClickAt = Date.now(); setActive(i); };
    s.addEventListener('click', pick);
    s.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  });
  nodes.forEach((n, i) => {
    const go = () => { sticky = i; lastClickAt = Date.now(); setActive(i); lastProgrammaticScrollAt = Date.now(); steps[i].scrollIntoView({ behavior: 'auto', block: 'start' }); };
    n.addEventListener('click', go);
    n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
  // 滚动联动：步骤进入视口中部带（40%–60%）时成为当前步。
  // 只观察步骤本身，不观察反馈条——反馈条在节点图与步骤之间，滚回看图时它会落入中部带，
  // 而它被映射为第 5 步，会把点选的第 1/3 步误改成节点 5。
  // 每次重算全部步骤在中部带的交集比率再挑最大——不能只在 observer 传来的 entries
  // （仅含交集“变了”的目标）里挑，否则一次布局微移会让带里比率低的步骤反超带里最高的步骤。
  const bestInBand = () => {
    const vh = window.innerHeight;
    const bandTop = vh * 0.4, bandBot = vh * 0.6;
    let best = -1; let bestRatio = 0;
    steps.forEach((t, ti) => {
      const r = t.getBoundingClientRect();
      if (!r.height) return;
      const inter = Math.max(0, Math.min(r.bottom, bandBot) - Math.max(r.top, bandTop));
      const ratio = inter / r.height;
      if (ratio > bestRatio) { bestRatio = ratio; best = ti; }
    });
    return best;
  };
  chainObserver = new IntersectionObserver(() => {
    // 点选或程序化滚动刚发生：忽略这次触发（点选自己引起的布局/滚动微移）。
    if (Date.now() - lastClickAt < 300) return;
    if (Date.now() - lastProgrammaticScrollAt < 600) return;
    const want = bestInBand();
    if (want < 0) return; // 中部带里没有步骤（例如正在看链式图）：保持当前点亮，不改
    if (sticky >= 0) {
      // 点选步还在中部带里或带下方（正在看图/重读它）：点选粘住，不覆盖。
      // 只有点选步已完全滚出中部带上方（用户往下翻过了它——例如滚到第 5 步居中时，
      // 第 3 步的底边已在带顶之上），才允许滚动联动接管到更靠后的步骤。
      // 注意：不能用“点选步完全滚出视口”做条件——视口够高时，第 5 步居中了第 3 步
      // 还在视口内（底边约 189px），那样滚动联动永远接管不了（上一版的教训）。
      const r = steps[sticky].getBoundingClientRect();
      const bandTop = window.innerHeight * 0.4;
      if (r.bottom > bandTop || want <= sticky) return;
    }
    sticky = -1; // 滚动联动接管
    setActive(want);
  }, { rootMargin: '-40% 0px -40% 0px', threshold: 0 });
  steps.forEach(t => chainObserver.observe(t));
  setActive(0, { force: true }); // 初始默认亮第 1 步
}
/* ---------------- 关节课（行星减速器）三维课堂专属配置 ----------------
   爆炸加成：后盖组件多推 50mm、驱动板多推 12mm（原逻辑只按离中心距离散开，
   后盖与板子只差 6mm，100% 爆炸时仍贴在一起）。板子不翻面（2026-12-24 他说的：
   一键拆解时板子不该转，哪个位置冲哪边就冲哪边，保持装配时的朝向），
   板片+全部元件用 explodeLock 锁成一块刚性平移（MOSFET、小芯片等都留在板子上，
   不单拎出来散开）。电机运转：减速比 4:1（课内数据：内齿圈 54 齿、
   太阳轮 18 齿，1+54/18=4；电机 400rpm → 法兰 100rpm），转子 120°/s。 */
const JOINT_VIEWER_OPTS = {
  // 注意：板子在新版 GLB 里是 G03“驱动功率板”组下的 53 个子节点（板片“印制电路板”是其中一个 mesh，
  // 其余是 MOSFET、STM32、USB 等立体元件），所有子节点的父组名去 G03 前缀后都是“驱动功率板”。
  // 但板片 mesh 有 2 个材质槽，three.js 会把它拆成 2 个子 mesh（“印制电路板 1/2”），
  // 它们的父组名是“印制电路板”而不是“驱动功率板”。所以锁定要写两个 key：
  // “驱动功率板”管全部元件，“印制电路板”管板片本身，缺一个就会板片与元件散开。
  // 旧的 explodeFlip（板子翻 180°）已删掉：他不要板子转，翻面会让元件面与板片错开。
  explodeBoost: { '后盖紧固螺钉': 0.05, '驱动端后盖': 0.05, '驱动功率板': 0.012, '印制电路板': 0.012 },
  explodeLock: ['驱动功率板', '印制电路板'], // 板片+全部元件共用一个爆炸位移，整块刚性平移，不转、不散开
  spin: {
    speed: 2.094, // 转子 120°/s，一眼能看出在转，又不会快成一团糊
    rotor: ['永磁转子与轴', '太阳轮', '编码器磁钢与座'],
    planet: ['三枚行星轮'],
    carrier: ['行星架与销轴', '输出安装法兰'],
  },
};
/* ---------------- 谐波减速器三维课堂专属配置 ----------------
   减速比 50:1（课文案：波发生器转一周，柔轮相对刚轮转过 2 个齿；2 齿差 + 50:1
   反推柔轮 100 齿、刚轮 102 齿）。刚轮固定，柔轮输出反向：输出 = -输入/50。
   模型在 Blender 里轴向是 Y，导出后是 viewer 世界 Z（电机课的模型在 Blender 里轴向是 X，导出后仍是 X）。柔轮真实椭圆变形未模拟（刚性网格无法逐帧变形），
   以"波发生器快转 + 柔轮慢速反向转"的转速差表达啮合关系。 */
const HARMONIC_VIEWER_OPTS = {
  spin: {
    speed: 2.094, // 输入轴 120°/s，与电机课一致
    axis: 'z', // 注意：模型在 Blender 里轴向是 Y，经 glTF 导出（Blender (x,y,z) → glTF (x,z,−y)）转成 viewer 世界 Z；viewer.js 的 axis 是世界轴，所以填 'z'，填 'y' 会让齿轮绕径向翻跟头
    label: 'spinLabelWave', // 读数标签：波发生器
    roles: [
      { name: 'input', list: ['输入轴', '椭圆凸轮', '柔性轴承内圈', '柔性轴承外圈', '滚珠组', '保持架'], ratio: 1, dir: 1 },
      { name: 'output', list: ['杯形柔轮', '柔轮外齿', '膜片过渡区', '输出法兰盘', '输出轴'], ratio: 1 / 50, dir: -1 },
    ],
  },
};
/* ---------------- RV 减速器三维课堂专属配置 ----------------
   减速比 33:1（课文案：速比 = 1 + (24/18)×24 = 33；输入和输出是同一个方向转）。
   输出 = +输入/33；曲柄轴绝对转速 = -23/33 × 输入（自转），中心随输出架 +1/33 公转；
   摆线轮自转 +1/33，中心随曲柄偏心 -23/33 公转。模型在 Blender 里轴向是 Y，导出后是 viewer 世界 Z。
   摆线轮偏心距实测仅约 0.2mm（课文案 2mm 未在模型里体现），公转肉眼不可见，
   可见的是摆线轮 +1/33 的慢速自转与输出架同速。 */
const RV_VIEWER_OPTS = {
  spin: {
    speed: 2.094, // 输入轴 120°/s，与电机课一致
    axis: 'z', // 注意：模型在 Blender 里轴向是 Y，经 glTF 导出（Blender (x,y,z) → glTF (x,z,−y)）转成 viewer 世界 Z；viewer.js 的 axis 是世界轴，所以填 'z'，填 'y' 会让齿轮绕径向翻跟头
    label: 'spinLabelInput', // 读数标签：输入轴
    roles: [
      { name: 'input', list: ['输入轴', '18齿输入正齿轮'], ratio: 1, dir: 1 },
      { name: 'crank', list: ['曲柄轴 A', '曲柄轴 B', '24齿正齿轮 A', '24齿正齿轮 B'], ratio: 23 / 33, dir: -1, orbit: 1 / 33 },
      { name: 'cycloid', list: ['摆线轮 A', '摆线轮 B'], ratio: 1 / 33, dir: 1, orbit: -23 / 33 },
      { name: 'output', list: ['输出架', '输出轴'], ratio: 1 / 33, dir: 1 },
    ],
  },
};
/* ---------------- 行星滚柱丝杠三维课堂专属配置 ----------------
   轴向是 X（内容包 §7.1：X 轴为丝杠轴线方向，+X 为推杆伸出方向）。
   丝杠转 → 8 根滚柱自转+公转（保持架半速跟转）→ 螺母/推杆沿轴线平移：
   滚柱自转比 3.2、公转 0.5 为通用示意值 ※（导程/头数示意，未按某款真实产品反推）；
   slide 角色不旋转，沿 X 轴三角波往复：slide 0.008 m/rad，slideRange 0.12 m
   （推杆行程约 120 mm ※，见内容包 §7.1）。explodeBoost 单位米，沿各自爆炸方向追加。 */
const ROLLER_SCREW_VIEWER_OPTS = {
  spin: {
    speed: 2.094, // 丝杠 120°/s，与其他运转课一致
    axis: 'x',
    label: 'spinLabelScrew', // 读数标签：丝杠
    runKey: 'spinRunScrew', // 运转按钮文案：▶ 丝杠运转（不是减速器）
    roles: [
      { name: 'input', list: ['中心丝杠'], ratio: 1, dir: 1 },
      { name: 'roller', list: ['螺纹滚柱 1', '螺纹滚柱 2', '螺纹滚柱 3', '螺纹滚柱 4', '螺纹滚柱 5', '螺纹滚柱 6', '螺纹滚柱 7', '螺纹滚柱 8'], ratio: 3.2, dir: -1, orbit: 0.5 },
      { name: 'keeper', list: ['滚柱保持架前', '滚柱保持架后', '滚柱端部齿轮环前', '滚柱端部齿轮环后'], ratio: 0.5, dir: 1 },
      { name: 'slide', list: ['螺母', '推杆', '推杆端接头'], slide: 0.008, slideRange: 0.12 },
    ],
  },
  explodeBoost: { '螺母': 0.06, '推杆': 0.10, '推杆端接头': 0.12, '电机法兰': 0.04, '联轴器': 0.03 },
};
/* ---------------- 行星减速器（对比页 planetary 模型）三维课堂专属配置 ----------------
   减速比 4:1（与关节课同一套行星轮系：太阳轮输入、内齿圈固定，行星架输出 = 输入/4）。
   模型是独立的行星减速器（planetary-reducer.glb，16 件），节点名与电机课的关节模型不同，
   故单独配一份。轴向是 X（包围盒 32.4×74×74mm，薄边在 X）。 */
const PLANETARY_VIEWER_OPTS = {
  spin: {
    speed: 2.094, // 太阳轮 120°/s，与电机课一致
    axis: 'x',
    label: 'spinLabelSun', // 读数标签：太阳轮
    roles: [
      // 输入：太阳轮（齿圈 + 轴孔倒角，随太阳轮转）
      { name: 'input', list: ['太阳轮齿圈', '太阳轮轴孔倒角'], ratio: 1, dir: 1 },
      // 行星轮：自转 -1/2，中心随行星架 +1/4 公转
      { name: 'planet', list: ['行星轮 1', '行星轮 2', '行星轮 3'], ratio: 1 / 2, dir: -1, orbit: 1 / 4 },
      // 输出：行星架 + 销轴/挡圈/衬套（随行星架走）+ 输出法兰组件，= 输入/4
      { name: 'output', list: ['行星架', '淬硬销轴', '销轴挡圈', '行星轮衬套', '法兰盘', '轴颈与定位凸台', '端面车削纹', '法兰孔口与轴肩圆角'], ratio: 1 / 4, dir: 1 },
      // 不动：内齿圈（固定）、外缘安装圈、齿圈定位端面
    ],
  },
};
/* ---------------- 深度相机三维课堂专属配置 ----------------
   深度扫描：只对深度相机课生效（viewer.setScan，独立于 spin，不走运转代码路径）。
   锚点取自 GLB 实测节点名（2026-12-24 探针）：红外投射窗口在模型坐标
   (-0.004, -0.0158, 0)，前壳最前沿 y=-0.0161；左右红外镜片 x=±0.025（基线 50mm），
   RGB 镜片 x=0.009；正面朝 -Y（模型坐标），进 viewer 经 glTF Y-up 转换后朝 +Z。 */
const DEPTH_CAMERA_VIEWER_OPTS = {
  scan: {
    projector: '红外投射窗口',
    irLeft: '左红外摄像头镜片',
    irRight: '红外摄像头镜片',
  },
};
// 电机运转读数：轮询 viewer._spinAngle（挂钟运转，速率 2.094 rad/s = 120°/s = 20 rpm）。
// 只读数字、不动三维场景；角度取 0–359°，转速由 spinCfg.speed 换算。
function spinReadoutText(viewer, angle, stopped) {
  const twoPi = Math.PI * 2;
  const deg = Math.round((((angle % twoPi) + twoPi) % twoPi) * 180 / Math.PI);
  const speed = (viewer.spinCfg && viewer.spinCfg.speed) || 2.094;
  const rpm = Math.round(speed * 60 / twoPi);
  const label = viewer.spinCfg && viewer.spinCfg.label ? t(viewer.spinCfg.label) : t('spinRotor');
  return stopped ? `${label} ${deg}° · ${t('spinStopped')}` : `${label} ${deg}° · ${rpm} rpm`;
}
// 电机运转按钮接线（课程页与关节模组页共用）：点一下转、再点停；复位视角时一并停下
function bindSpinButton(viewer, box) {
  const btn = box.querySelector('#vc-spin');
  if (!btn || typeof viewer.setSpin !== 'function') return null;
  const readout = box.querySelector('#vc-spin-readout');
  const runText = viewer.spinCfg && viewer.spinCfg.runKey ? t(viewer.spinCfg.runKey) : (viewer.spinCfg && viewer.spinCfg.label ? t('spinRunReducer') : t('spinRun'));
  const stopReadout = () => { if (box._spinTimer) { clearInterval(box._spinTimer); box._spinTimer = null; } };
  const startReadout = () => {
    stopReadout();
    if (readout) { readout.hidden = false; readout.textContent = spinReadoutText(viewer, viewer._spinAngle, false); }
    box._spinTimer = setInterval(() => {
      // 停转、读数已离页或课堂已销毁时自停，不留泄漏的定时器
      if (!viewer.spinOn || !readout || !document.contains(readout)) { stopReadout(); return; }
      readout.textContent = spinReadoutText(viewer, viewer._spinAngle, false);
    }, 100);
  };
  btn.addEventListener('click', () => {
    const wasOn = viewer.spinOn;
    const angleBefore = viewer._spinAngle; // setSpin(false) 会把角度清零，先记下来再停
    const on = viewer.setSpin(!wasOn);
    btn.classList.toggle('on', on);
    btn.textContent = on ? t('spinStop') : runText;
    if (on) startReadout();
    else {
      stopReadout();
      if (readout) { readout.hidden = false; readout.textContent = spinReadoutText(viewer, angleBefore, true); }
    }
  });
  box._stopSpinReadout = stopReadout; // 供 stopSpinButton（复位视角）调用
  return btn;
}
function stopSpinButton(viewer, box) {
  if (!viewer || !viewer.spinOn) return;
  const angleBefore = viewer._spinAngle; // setSpin(false) 会把角度清零，先记下来
  viewer.setSpin(false);
  if (box && box._stopSpinReadout) box._stopSpinReadout();
  const btn = box ? box.querySelector('#vc-spin') : null;
  if (btn) { btn.classList.remove('on'); btn.textContent = viewer.spinCfg && viewer.spinCfg.runKey ? t(viewer.spinCfg.runKey) : (viewer.spinCfg && viewer.spinCfg.label ? t('spinRunReducer') : t('spinRun')); }
  const readout = box ? box.querySelector('#vc-spin-readout') : null;
  if (readout) { readout.hidden = false; readout.textContent = spinReadoutText(viewer, angleBefore, true); }
}
// 深度扫描按钮接线（只给深度相机课，独立于 spin 的运转路径）：点一下开、再点停；复位视角时一并停下
function bindScanButton(viewer, box) {
  const btn = box.querySelector('#vc-scan');
  if (!btn) return null;
  // 按钮在 HTML 里只给深度相机课渲染；没配 scan 的 viewer 上出现按钮属于异常，直接摘掉，不留死按钮
  if (typeof viewer.setScan !== 'function' || !viewer.scanCfg) { btn.remove(); return null; }
  btn.addEventListener('click', () => {
    const on = viewer.setScan(!viewer.scanOn);
    btn.classList.toggle('on', on);
    btn.textContent = on ? t('scanStop') : t('scanRun');
  });
  return btn;
}
function stopScanButton(viewer, box) {
  if (!viewer || !viewer.scanOn) return;
  viewer.setScan(false);
  const btn = box ? box.querySelector('#vc-scan') : null;
  if (btn) { btn.classList.remove('on'); btn.textContent = t('scanRun'); }
}
function viewCourseTab(c, tab) {
  const body = $('#tab-body');
  if (!body) return;
  disposeViewer();
  if (chainObserver) { chainObserver.disconnect(); chainObserver = null; }
  if (tab === 'model') {
    if (!c.model) {
      body.innerHTML = `<div class="settings-card"><h2>${t('noModelTitle')}</h2>
        <p style="font-size:15px;color:var(--ink-soft)">${esc(c.note || '') || t('noModelNote')}</p>
        ${c.exploded ? `<img class="exploded-img" src="${esc(c.exploded)}" alt="${esc(c.title)} ${t('explodedAlt')}" loading="lazy">` : ''}</div>`;
      return;
    }
    body.innerHTML = `<div class="viewer" id="viewer-box">
      <div class="viewer-stage">
        <div class="viewer-loading"><div class="bar"><i></i></div><span class="load-label">${t('loadingModel')}</span></div>
        <div class="viewer-part" id="viewer-part"></div>
        <div class="viewer-hint">${t('viewerHint')}</div>
      </div>
      <div class="viewer-controls">
        <button type="button" class="vc-btn" id="vc-explode">${t('explode')}</button>
        <button type="button" class="vc-btn" id="vc-rotate">${t('autoRotate')}</button>
        <button type="button" class="vc-btn" id="vc-reset">${t('resetView')}</button>
        ${['joint', 'harmonic', 'rv', 'roller-screw'].includes(c.id) ? `<button type="button" class="vc-btn" id="vc-spin">${t(c.id === 'joint' ? 'spinRun' : c.id === 'roller-screw' ? 'spinRunScrew' : 'spinRunReducer')}</button><span class="vc-spin-readout" id="vc-spin-readout" hidden></span>` : ''}
        ${c.id === 'depth-camera' ? `<button type="button" class="vc-btn" id="vc-scan">${t('scanRun')}</button>` : ''}
        <label class="vc-slider">${t('explodeLabel')} <input type="range" id="vc-explode-range" min="0" max="100" value="0"> <span id="vc-explode-val">0%</span></label>
      </div>
      ${c.grasp ? `<div class="grasp-row"><span>${t('grasp')}</span><input type="range" id="vc-grasp" min="0" max="100" value="0"><span id="vc-grasp-val">${t('graspOpen')}</span></div>` : ''}
      ${c.grip ? `<div class="grip-row"><span>${t('gripLabel')}</span><input type="range" id="vc-grip" min="0" max="100" value="0"><span id="vc-grip-val">${t('gripOpen')}</span></div>` : ''}
    </div>
    ${c.id === 'tactile-force' ? `<div id="tf-panel" style="margin-top:14px;padding:12px;background:var(--stage-2);border-radius:10px">
      <h3 style="margin:0 0 4px;color:#EAF6F1">触觉/力觉演示 <span style="font-size:12px;font-weight:400;color:#8A9BA8">通用示意模型 · 数值均为示意值 ※</span></h3>
      <p style="margin:0 0 10px;font-size:13px;color:#C7D2CE">六维力告诉你“一共多大的力”，触觉皮肤告诉你“力分布在哪”。</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px">
        <span style="font-size:13px;color:#C7D2CE">图层</span>
        <button type="button" class="vc-btn on" data-tf-layer="六维力矢量">六维力矢量</button>
        <button type="button" class="vc-btn on" data-tf-layer="指尖触觉阵列">指尖触觉阵列</button>
        <button type="button" class="vc-btn" data-tf-layer="滑移检测">滑移检测</button>
        <button type="button" class="vc-btn" data-tf-layer="柔顺控制">柔顺控制</button>
        <button type="button" class="vc-btn" data-tf-layer="碰撞检测">碰撞检测</button>
      </div>
      <div id="tf-force-readout" style="font-size:13px;color:#C7D2CE;margin-bottom:10px">Fx 1.6 N · Fy 0.7 N · Fz 1.0 N · Mx 0.12 N·m · My 0.08 N·m · Mz 0.10 N·m ※</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px">
        <button type="button" class="vc-btn" id="tf-demo1">捏鸡蛋，看力阈值</button>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:#C7D2CE">抓握力 <input type="range" id="tf-force" min="0" max="10" step="0.1" value="2" style="width:150px;accent-color:var(--accent)"> <span id="tf-force-val">2.0 N</span></label>
        <span id="tf-gauge" style="display:inline-block;padding:2px 10px;border-radius:999px;background:#15803D;color:#fff;font-size:13px">稳定抓握</span>
        <span id="tf-demo1-status" style="font-size:13px;color:#C7D2CE"></span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px">
        <span style="font-size:13px;color:#C7D2CE">换物体</span>
        <button type="button" class="vc-btn on" data-tf-obj="egg">鸡蛋</button>
        <button type="button" class="vc-btn" data-tf-obj="cup">纸杯</button>
        <button type="button" class="vc-btn" data-tf-obj="steel">钢块</button>
        <span id="tf-obj-note" style="font-size:13px;color:#C7D2CE">鸡蛋：稳定抓握约 1–3 N ※，超过 8 N 碎裂（示意）；刚度调软。</span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px">
        <button type="button" class="vc-btn" id="tf-demo3">推一把，看碰撞停止</button>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:#C7D2CE">推力 <input type="range" id="tf-push" min="5" max="50" step="1" value="20" style="width:130px;accent-color:var(--accent)"> <span id="tf-push-val">20 N</span></label>
        <span id="tf-stop-time" style="font-size:13px;color:#C7D2CE"></span>
      </div>
      <div id="tf-collision-banner" hidden style="background:#B91C1C;color:#fff;font-weight:700;padding:8px 12px;border-radius:8px;margin-bottom:8px">碰撞检测！已停止并后退</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px">
        <span style="font-size:13px;color:#C7D2CE">柔顺模式</span>
        <button type="button" class="vc-btn on" data-tf-mode="impedance">阻抗控制</button>
        <button type="button" class="vc-btn" data-tf-mode="admittance">导纳控制</button>
        <button type="button" class="vc-btn" data-tf-mode="hybrid">力位混合控制</button>
      </div>
      <p id="tf-mode-note" style="margin:0 0 6px;font-size:13px;color:#C7D2CE">阻抗控制：手与物体之间像一根可调弹簧加阻尼——外力推手，手按弹簧规律让位，力被限制在设定值内；刚度 K 大手硬、定位准，K 小手软、安全。</p>
      <p id="tf-curve-note" style="margin:0;font-size:13px;color:#C7D2CE">力曲线（示意）：外力上升时手后退让位，力被限制在设定值附近，不随位移直线上升。</p>
      <div id="tf-foot" hidden style="margin-top:10px;padding:10px;background:#26313C;border-radius:8px">
        <div style="font-size:13px;font-weight:700;color:#EAF6F1;margin-bottom:6px">足底力反馈（示意 ※）</div>
        <div style="font-size:13px;color:#C7D2CE" id="tf-foot-text">左脚前掌 62% · 后跟 38% · 压力中心前移；右脚分布均匀。地面软硬、有没有打滑，脚底都知道，再送回步态调步子、调质心。</div>
        <div style="display:flex;gap:6px;margin-top:8px">
          <div style="flex:62;background:#15803D;color:#fff;font-size:12px;text-align:center;padding:3px 0;border-radius:4px">前掌 62%</div>
          <div style="flex:38;background:#166534;color:#fff;font-size:12px;text-align:center;padding:3px 0;border-radius:4px">后跟 38%</div>
        </div>
      </div>
    </div>` : ''}
    ${c.id === 'roller-screw' ? `<div id="rs-panel" style="margin-top:14px;padding:12px;background:var(--stage-2);border-radius:10px">
      <h3 style="margin:0 0 4px;color:#EAF6F1">对比演示 <span style="font-size:12px;font-weight:400;color:#8A9BA8">通用示意模型 · 数值均为示意值 ※</span></h3>
      <p style="margin:0 0 10px;font-size:13px;color:#C7D2CE">点接触只有一个小点传力，线接触是整条螺纹线传力；标准式螺母在外圈，反向式螺母在中段、轴向更短。</p>
      <div id="rs-row-contact" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px">
        <span style="font-size:13px;color:#C7D2CE">点接触 vs 线接触</span>
        <button type="button" class="vc-btn" data-rs-cmp="ball">滚珠丝杠（点接触）</button>
        <button type="button" class="vc-btn" data-rs-cmp="roller">滚柱丝杠（线接触）</button>
      </div>
      <div id="rs-row-type" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
        <span style="font-size:13px;color:#C7D2CE">反向式 vs 标准式</span>
        <button type="button" class="vc-btn" data-rs-cmp="standard">标准式</button>
        <button type="button" class="vc-btn" data-rs-cmp="reverse">反向式</button>
      </div>
    </div>` : ''}
    <div class="parts-panel"><h3>${t('partsList')} <span class="parts-count" id="parts-count"></span><button type="button" class="btn ghost small" id="show-all-parts" hidden>${t('showAllParts')}</button></h3>
      <div class="parts-list" id="parts-list"><p class="search-meta">${t('partsHint')}</p></div>
    </div>
    <h3 style="margin-top:22px">${t('groupsTitle')}</h3>
    <div class="groups">${(c.groups || []).map(g => `<span class="group-chip"><button type="button" data-group="${esc(g)}">${esc(g)}</button></span>`).join('')}</div>
    ${c.exploded ? `<img class="exploded-img" src="${esc(c.exploded)}" alt="${esc(c.title)} ${t('explodedAlt')}" loading="lazy">` : ''}
    ${c.refImage ? `<figure class="ref-figure"><img class="ref-img" src="${esc(c.refImage)}" alt="灵巧手外形参考"><figcaption>${esc(c.refCaption || '')}</figcaption></figure>` : ''}`;
    const box = $('#viewer-box');
    let partIsolation = null; // 零件清单隔离态（复位视角时一并解除）
    const viewer = new Viewer(box, {
      ...(c.id === 'joint' ? JOINT_VIEWER_OPTS : c.id === 'harmonic' ? HARMONIC_VIEWER_OPTS : c.id === 'rv' ? RV_VIEWER_OPTS : c.id === 'roller-screw' ? ROLLER_SCREW_VIEWER_OPTS : c.id === 'depth-camera' ? DEPTH_CAMERA_VIEWER_OPTS : {}),
      grasp: !!c.grasp,
      grip: !!c.grip,
      hlColor: store.hlColor || '#1A5C46',
      hlStyle: store.hlStyle || 'outline',
      onPart: (name) => { const el = $('#viewer-part'); if (el) el.textContent = name ? t('selected') + name : ''; },
      onParts: (names) => {
        const list = $('#parts-list'); if (!list) return;
        $('#parts-count').textContent = tf('partsCount', { n: names.length });
        list.innerHTML = names.map(n => `<button type="button" class="part-chip" data-part="${esc(n)}">${esc(n)}</button>`).join('');
        partIsolation = bindPartIsolation(list, viewer, $('#show-all-parts'));
      },
    });
    currentViewer = viewer;
    window.__viewer = viewer; // 供自动化验证调用
    bindSpinButton(viewer, box);
    bindScanButton(viewer, box);
    const modelPromise = viewer.load(c.model).catch(() => {});
    // 自动旋转默认态（设置里可改）：创建时即按设置定初始态
    if (store.autoRotate === true) {
      viewer.setAutoRotate(true);
      applyRotateSpeed(viewer);
      const rb = $('#vc-rotate');
      if (rb) { rb.classList.add('on'); rb.textContent = t('stopRotate'); }
    }
    const range = $('#vc-explode-range');
    const applyExplode = (v) => {
      viewer.setExplode(v / 100);
      $('#vc-explode-val').textContent = v + '%';
      $('#vc-explode').textContent = v > 0 ? t('restore') : t('explode');
      $('#vc-explode').classList.toggle('on', v > 0);
    };
    // 默认爆炸程度（设置里可改）：模型加载后才应用——加载前 setExplode 只存系数，
    // _setModel 建单元时不重算位置，所以必须等 load 完成
    const defEx = [0, 50, 100].includes(Number(store.explodeDefault)) ? Number(store.explodeDefault) : 0;
    if (defEx) modelPromise.then(() => { range.value = defEx; applyExplode(defEx); });
    range.addEventListener('input', () => applyExplode(Number(range.value)));
    $('#vc-explode').addEventListener('click', () => {
      const v = Number(range.value) > 0 ? 0 : 100;
      range.value = v; applyExplode(v);
    });
    $('#vc-rotate').addEventListener('click', (e) => {
      const on = !viewer.controls.autoRotate;
      viewer.setAutoRotate(on);
      applyRotateSpeed(viewer);
      e.target.classList.toggle('on', on);
      e.target.textContent = on ? t('stopRotate') : t('autoRotate');
    });
    $('#vc-reset').addEventListener('click', () => { stopSpinButton(viewer, box); stopScanButton(viewer, box); viewer.resetView(); range.value = 0; applyExplode(0); if (partIsolation) partIsolation.clear(); });
    const grasp = $('#vc-grasp');
    if (grasp) grasp.addEventListener('input', () => {
      const v = Number(grasp.value);
      viewer.setGrasp(v / 100);
      $('#vc-grasp-val').textContent = v === 0 ? t('graspOpen') : v >= 100 ? t('graspFist') : v + '%';
    });
    const grip = $('#vc-grip');
    if (grip) grip.addEventListener('input', () => {
      const v = Number(grip.value);
      if (typeof viewer.setGrip === 'function') viewer.setGrip(v / 100);
      $('#vc-grip-val').textContent = v === 0 ? t('gripOpen') : v >= 100 ? t('gripClose') : v + '%';
    });
    /* ---- 触觉/力觉课专属课堂（仅 c.id === 'tactile-force' 时生效）----
       图层开关按 viewer.units 的顶层组名查找；指尖触觉格子在模型加载后
       attach 到对应远节指骨的抓握 pivot 上（加载时抓握为 0，贴合才准），
       所以图层开关要同时管格子本身；resetView 会 showAllUnits，全开一遍，
       复位监听里按开关状态重新应用一次。演示抓握上限 60%：Blender 实测
       0/0.3/0.6 三档手指与鸡蛋零穿模，0.65 起穿模（握拳态手里本就容不下蛋）；
       杯/钢块按物体设上限（杯 40%、钢块 25%，Blender BVH 实测，再大手指就穿进去了）。 */
    if (c.id === 'tactile-force') {
      const tfRun = ++tfRunToken;
      const TF_OBJ = {
        egg: { unit: '抓握物·鸡蛋', short: '鸡蛋', stable: 2, stableMax: 3, slip: 1, crush: 8, graspMax: 60,
          note: '鸡蛋：稳定抓握约 1–3 N ※，超过 8 N 碎裂（示意）；刚度调软。' },
        cup: { unit: '抓握物·纸杯', short: '纸杯', stable: 1, stableMax: 2, slip: 0.6, crush: 4, graspMax: 40,
          note: '纸杯：杯壁薄、阈值更低，超过 4 N 压瘪（示意）；刚度调软；手指只合到约 40%（示意）就贴住了。' },
        steel: { unit: '抓握物·钢块', short: '钢块', stable: 3, stableMax: 10, slip: 2.5, crush: Infinity, graspMax: 25,
          note: '钢块：阈值高但摩擦小、滑移阈值低、易滑；刚度可调硬，捏不碎；块大、手只能合到约 25%（示意），靠摩擦力拿着。' },
      };
      const TF_MODE_NOTE = {
        impedance: '阻抗控制：手与物体之间像一根可调弹簧加阻尼——外力推手，手按弹簧规律让位，力被限制在设定值内；刚度 K 大手硬、定位准，K 小手软、安全。',
        admittance: '导纳控制：与阻抗控制互为对偶——测到力，就改位置指令，让手顺着力走；力→位置，适合力传感器直接驱动位置环的场合。',
        hybrid: '力位混合控制：任务空间分方向——沿桌面方向控位置（滑动到位），垂直桌面方向控力（轻压不压碎）；两个方向各用一半。',
      };
      const TF_CURVE_NOTE = {
        impedance: '力曲线（示意）：外力上升时手后退让位，力被限制在设定值附近，不随位移直线上升。',
        admittance: '力曲线（示意）：力一上来，位置指令跟着改，手顺着力走，力—位移曲线比阻抗模式更平。',
        hybrid: '力曲线（示意）：位置方向的力随位移走、力方向的力被钳在设定值——同一时刻，两条曲线各走各的。',
      };
      const TF_FOOT_TEXT = '左脚前掌 62% · 后跟 38% · 压力中心前移；右脚分布均匀。地面软硬、有没有打滑，脚底都知道，再送回步态调步子、调质心。';
      const tf = {
        ready: false, force: 2, target: 2, obj: 'egg', mode: 'impedance',
        layers: { '六维力矢量': true, '指尖触觉阵列': true, '滑移检测': false, '柔顺控制': false, '碰撞检测': false },
        cells: [], arrows: {}, arcs: [], eggMeshes: [], cupMeshes: [], cupMesh: null, springMeshes: [], damperMeshes: [],
        baseModelPos: null, raf: 0, timers: [], demo1Running: false, demo3Running: false, crushed: false,
      };
      const tfEl = (id) => document.getElementById(id);
      const findUnit = (name) => viewer.units.find(u => u.name === name);
      const later = (fn, ms) => { const id = setTimeout(() => { if (tfRun === tfRunToken) fn(); }, ms); tf.timers.push(id); return id; };
      // 力→抓握：按物体设上限（Blender BVH 实测：蛋 60% 干净、杯 40%、钢块 25%；
      // 再大手指就穿进杯壁/钢块了——块大本就合不拢）。鸡蛋两段式：先合拢、再加力；
      // 杯/钢线性到各自上限。
      const graspForForce = (f) => {
        const gm = TF_OBJ[tf.obj].graspMax;
        if (tf.obj === 'egg') return (f <= 0 ? 15 : f < 0.5 ? 15 + (f / 0.5) * 45 : 60);
        const sm = TF_OBJ[tf.obj].stableMax;
        return Math.min(gm, 15 + (Math.min(f, sm) / sm) * (gm - 15));
      };
      const updateGauge = () => {
        const g = tfEl('tf-gauge'); if (!g) return;
        const cfg = TF_OBJ[tf.obj];
        const f = tf.force;
        let text, bg;
        if (tf.crushed) { text = tf.obj === 'cup' ? '压瘪（示意）' : '碎裂（示意）'; bg = '#B91C1C'; }
        else if (f < cfg.slip) { text = '接近滑移'; bg = '#B45309'; }
        else if (f <= cfg.stableMax) { text = '稳定抓握'; bg = '#15803D'; }
        else if (f <= cfg.crush) { text = '力偏大，小心'; bg = '#B45309'; }
        else { text = tf.obj === 'cup' ? '压瘪（示意）' : '碎裂（示意）'; bg = '#B91C1C'; }
        g.textContent = text; g.style.background = bg;
      };
      const applyForce = (f) => {
        f = Math.max(0, Math.min(10, Number(f) || 0));
        tf.force = f;
        const fv = tfEl('tf-force-val'); if (fv) fv.textContent = f.toFixed(1) + ' N';
        const fs = tfEl('tf-force'); if (fs && document.activeElement !== fs) fs.value = String(f);
        const ro = tfEl('tf-force-readout');
        if (ro) ro.textContent = `Fx ${(f * 0.8).toFixed(1)} N · Fy ${(f * 0.35).toFixed(1)} N · Fz ${(f * 0.5).toFixed(1)} N · Mx ${(f * 0.06).toFixed(2)} N·m · My ${(f * 0.04).toFixed(2)} N·m · Mz ${(f * 0.05).toFixed(2)} N·m ※`;
        updateGauge();
        if (!tf.ready) return;
        viewer.setGrasp(graspForForce(f) / 100);
        const gs = $('#vc-grasp');
        if (gs) { gs.value = String(Math.round(graspForForce(f))); $('#vc-grasp-val').textContent = Math.round(graspForForce(f)) + '%'; }
        const s = 0.6 + f * 0.14;
        if (tf.arrows['力箭头Fx']) tf.arrows['力箭头Fx'].scale.set(s, 1, 1);
        if (tf.arrows['力箭头Fy']) tf.arrows['力箭头Fy'].scale.set(1, s, 1);
        if (tf.arrows['力箭头Fz']) tf.arrows['力箭头Fz'].scale.set(1, 1, s);
        const t = f / 10;
        for (const cell of tf.cells) {
          const m = cell.material;
          if (!m || !m.emissive) continue;
          m.color.setRGB(0.10 + 0.90 * t, 0.35 - 0.20 * t, 0.95 - 0.85 * t);
          m.emissive.setRGB(0.05 + 0.75 * t, 0.15 - 0.05 * t, 0.60 - 0.50 * t);
        }
        if (!tf.crushed && f > TF_OBJ[tf.obj].crush) triggerCrush();
      };
      const triggerCrush = () => {
        if (tf.crushed) return;
        tf.crushed = true;
        const st = tfEl('tf-demo1-status');
        if (tf.obj === 'cup') {
          for (const m of tf.cupMeshes) {
            if (!m.material) continue;
            m.material.color.setRGB(0.9, 0.25, 0.2);
            if (m.material.emissive) m.material.emissive.setRGB(0.6, 0.08, 0.05);
          }
          if (tf.cupMesh) tf.cupMesh.scale.set(1, 0.78, 1);
          if (st) st.textContent = '压瘪了（示意）——已换新纸杯';
        } else {
          for (const m of tf.eggMeshes) {
            if (!m.material) continue;
            m.material.color.setRGB(0.9, 0.12, 0.1);
            if (m.material.emissive) m.material.emissive.setRGB(0.7, 0.05, 0.03);
          }
          if (st) st.textContent = '碎裂（示意）——已换新鸡蛋';
        }
        updateGauge();
        later(() => {
          tf.crushed = false;
          for (const m of tf.eggMeshes) {
            if (!m.material) continue;
            m.material.color.setHex(m.material.userData._c0);
            if (m.material.emissive) m.material.emissive.setHex(m.material.userData._e0);
          }
          for (const m of tf.cupMeshes) {
            if (!m.material) continue;
            m.material.color.setHex(m.material.userData._c0);
            if (m.material.emissive) m.material.emissive.setHex(m.material.userData._e0);
          }
          if (tf.cupMesh) tf.cupMesh.scale.set(1, 1, 1);
          const st2 = tfEl('tf-demo1-status'); if (st2) st2.textContent = '';
          applyForce(TF_OBJ[tf.obj].stable);
        }, 1500);
      };
      const applyLayers = () => {
        if (!tf.ready) return;
        for (const [name, on] of Object.entries(tf.layers)) {
          const u = findUnit(name);
          if (u) u.obj.visible = on;
          if (name === '指尖触觉阵列') for (const cell of tf.cells) cell.visible = on;
        }
        const ro = tfEl('tf-force-readout'); if (ro) ro.style.display = tf.layers['六维力矢量'] ? '' : 'none';
        const foot = tfEl('tf-foot'); if (foot) foot.hidden = !tf.layers['碰撞检测'];
        $$('[data-tf-layer]', body).forEach(b => b.classList.toggle('on', !!tf.layers[b.dataset.tfLayer]));
      };
      const setObject = (key) => {
        tf.obj = key;
        const cfg = TF_OBJ[key];
        if (tf.ready) {
          for (const k of Object.keys(TF_OBJ)) {
            const u = findUnit(TF_OBJ[k].unit);
            if (u) u.obj.visible = (k === key);
          }
        }
        $$('[data-tf-obj]', body).forEach(b => b.classList.toggle('on', b.dataset.tfObj === key));
        const note = tfEl('tf-obj-note'); if (note) note.textContent = cfg.note;
        const b1 = tfEl('tf-demo1'); if (b1 && !tf.demo1Running) b1.textContent = '捏' + cfg.short + '，看力阈值';
        const gs = $('#vc-grasp'); if (gs) gs.max = cfg.graspMax;
        tf.target = cfg.stable;
        const fs = tfEl('tf-force'); if (fs) fs.value = String(cfg.stable);
        const st = tfEl('tf-demo1-status'); if (st) st.textContent = '';
        applyForce(cfg.stable);
      };
      const setMode = (m, autoShow = true) => {
        tf.mode = m;
        $$('[data-tf-mode]', body).forEach(b => b.classList.toggle('on', b.dataset.tfMode === m));
        const mn = tfEl('tf-mode-note'); if (mn) mn.textContent = TF_MODE_NOTE[m];
        const cn = tfEl('tf-curve-note'); if (cn) cn.textContent = TF_CURVE_NOTE[m];
        if (!tf.ready) return;
        const glow = (meshes, on) => {
          for (const mesh of meshes) {
            if (!mesh.material || !mesh.material.emissive) continue;
            mesh.material.emissive.setHex(on ? 0x8a6d1b : 0x000000);
            mesh.material.emissiveIntensity = on ? 0.6 : 0;
          }
        };
        glow(tf.springMeshes, m !== 'admittance');
        glow(tf.damperMeshes, m !== 'impedance');
        if (autoShow && !tf.layers['柔顺控制']) { tf.layers['柔顺控制'] = true; applyLayers(); }
      };
      const demo1 = () => {
        if (!tf.ready || tf.demo1Running || tf.crushed) return;
        tf.demo1Running = true;
        const btn = tfEl('tf-demo1');
        if (btn) { btn.disabled = true; btn.textContent = '捏合中…'; }
        const target = tf.target;
        const st = tfEl('tf-demo1-status');
        if (st) st.textContent = '';
        const t0 = performance.now();
        const step = (now) => {
          if (tfRun !== tfRunToken) return;
          const t = Math.min(1, (now - t0) / 4000);
          let f;
          if (t < 0.2) f = 0.5 * (t / 0.2);
          else f = 0.5 + (target - 0.5) * ((t - 0.2) / 0.8);
          applyForce(f);
          if (t < 1 && !tf.crushed) { tf.raf = requestAnimationFrame(step); }
          else {
            tf.demo1Running = false;
            if (btn) { btn.disabled = false; btn.textContent = '捏' + TF_OBJ[tf.obj].short + '，看力阈值'; }
            if (!tf.crushed && st) st.textContent = target <= TF_OBJ[tf.obj].stableMax ? '捏住了，没碎（示意）' : '力偏大——再大就碎了（示意）';
          }
        };
        tf.raf = requestAnimationFrame(step);
      };
      const demo3 = () => {
        if (!tf.ready || tf.demo3Running) return;
        tf.demo3Running = true;
        const btn = tfEl('tf-demo3');
        if (btn) btn.disabled = true;
        const push = Number((tfEl('tf-push') || {}).value || 20);
        const banner = tfEl('tf-collision-banner');
        if (banner) banner.hidden = false;
        const stopMs = Math.max(3, Math.round(14 - push * 0.2));
        const st = tfEl('tf-stop-time');
        if (st) st.textContent = `推力 ${push} N ※ · 示意停机时间约 ${stopMs} ms ※`;
        if (!tf.layers['碰撞检测']) { tf.layers['碰撞检测'] = true; applyLayers(); }
        const fx = tf.arrows['力箭头Fx'], fy = tf.arrows['力箭头Fy'], fz = tf.arrows['力箭头Fz'];
        if (fx) { fx.scale.set(2.2, 2.2, 2.2); fx.rotation.z = 0.1; }
        if (fy) { fy.scale.set(2.2, 2.2, 2.2); fy.rotation.z = -0.1; }
        if (fz) { fz.scale.set(2.2, 2.2, 2.2); fz.rotation.x = 0.1; }
        if (viewer.modelRoot && tf.baseModelPos) viewer.modelRoot.position.copy(tf.baseModelPos).x -= 0.02;
        const ft = tfEl('tf-foot-text');
        if (ft) ft.textContent = '受推后：压力中心向后偏移约 12 mm ※，步态调整中；松开后恢复。';
        later(() => {
          if (fx) { fx.rotation.z = 0; }
          if (fy) { fy.rotation.z = 0; }
          if (fz) { fz.rotation.x = 0; }
          if (viewer.modelRoot && tf.baseModelPos) viewer.modelRoot.position.copy(tf.baseModelPos);
          applyForce(tf.force);
        }, 600);
        later(() => {
          if (banner) banner.hidden = true;
          if (ft) ft.textContent = TF_FOOT_TEXT;
          if (btn) btn.disabled = false;
          tf.demo3Running = false;
        }, 2500);
      };
      const tfCam = () => {
        // 本课默认视角拉近：平台按包围盒取景，模型细长，默认太远、手太小；
        // 只改本课（复位按钮也会恢复到这个视角，见 resetTf）。
        if (!viewer.camera || !viewer.controls) return;
        const d = (viewer.fitDistance || 0.68) * 0.62;
        const len = Math.hypot(0.75, 0.5, 0.85);
        viewer.camera.position.set(0.75 * d / len, 0.5 * d / len, 0.85 * d / len);
        viewer.controls.target.set(0, 0, 0);
        viewer.controls.update();
      };
      const resetTf = () => {
        if (!tf.ready) return;
        cancelAnimationFrame(tf.raf);
        for (const id of tf.timers) clearTimeout(id);
        tf.timers = [];
        tf.demo1Running = false; tf.demo3Running = false; tf.crushed = false;
        if (viewer.modelRoot && tf.baseModelPos) viewer.modelRoot.position.copy(tf.baseModelPos);
        const banner = tfEl('tf-collision-banner'); if (banner) banner.hidden = true;
        const st = tfEl('tf-stop-time'); if (st) st.textContent = '';
        const st1 = tfEl('tf-demo1-status'); if (st1) st1.textContent = '';
        const ft = tfEl('tf-foot-text'); if (ft) ft.textContent = TF_FOOT_TEXT;
        tf.layers = { '六维力矢量': true, '指尖触觉阵列': true, '滑移检测': false, '柔顺控制': false, '碰撞检测': false };
        applyLayers();
        setObject('egg');
        setMode('impedance', false);
        tfCam();
      };
      $$('[data-tf-layer]', body).forEach(b => b.addEventListener('click', () => {
        if (!tf.ready) return;
        tf.layers[b.dataset.tfLayer] = !tf.layers[b.dataset.tfLayer];
        applyLayers();
      }));
      const demo1Btn = tfEl('tf-demo1');
      if (demo1Btn) demo1Btn.addEventListener('click', demo1);
      const forceSlider = tfEl('tf-force');
      if (forceSlider) forceSlider.addEventListener('input', () => {
        tf.target = Number(forceSlider.value);
        if (!tf.crushed) applyForce(tf.target);
      });
      $$('[data-tf-obj]', body).forEach(b => b.addEventListener('click', () => { if (tf.ready) setObject(b.dataset.tfObj); }));
      const pushSlider = tfEl('tf-push');
      if (pushSlider) pushSlider.addEventListener('input', () => { const v = tfEl('tf-push-val'); if (v) v.textContent = pushSlider.value + ' N'; });
      const demo3Btn = tfEl('tf-demo3');
      if (demo3Btn) demo3Btn.addEventListener('click', demo3);
      $$('[data-tf-mode]', body).forEach(b => b.addEventListener('click', () => { if (tf.ready) setMode(b.dataset.tfMode); }));
      const resetBtn = $('#vc-reset');
      if (resetBtn) resetBtn.addEventListener('click', resetTf);
      modelPromise.then(() => {
        if (tfRun !== tfRunToken || !viewer.modelRoot || !viewer.units.length) return;
        const tactileUnit = findUnit('指尖触觉阵列');
        if (tactileUnit) {
          const cells = [];
          tactileUnit.obj.traverse(o => { if (o.isMesh && o.name.indexOf('触觉格子') === 0) cells.push(o); });
          tf.cells = cells;
          viewer.setGrasp(0);
          const pivotByName = {};
          for (const g of viewer.graspPivots) pivotByName[g.pivot.name] = g.pivot;
          for (const cell of cells) {
            const m = /^触觉格子·(.+?)远节/.exec(cell.name);
            if (!m) continue;
            const pivot = pivotByName[m[1] + '远节指骨'];
            if (pivot) pivot.attach(cell);
          }
        }
        const forceUnit = findUnit('六维力矢量');
        if (forceUnit) forceUnit.obj.traverse(o => {
          if (o.name === '力箭头Fx' || o.name === '力箭头Fy' || o.name === '力箭头Fz') tf.arrows[o.name] = o;
          else if (o.isMesh && /^力矩箭头M/.test(o.name) && o.name.indexOf('·头') === -1) tf.arcs.push(o);
        });
        const eggUnit = findUnit('抓握物·鸡蛋');
        if (eggUnit) eggUnit.obj.traverse(o => {
          if (!o.isMesh) return;
          tf.eggMeshes.push(o);
          if (o.material) { o.material.userData._c0 = o.material.color.getHex(); o.material.userData._e0 = o.material.emissive ? o.material.emissive.getHex() : 0; }
        });
        const cupUnit = findUnit('抓握物·纸杯');
        if (cupUnit) cupUnit.obj.traverse(o => {
          if (!o.isMesh) return;
          tf.cupMeshes.push(o);
          if (o.name === '纸杯') tf.cupMesh = o;
          if (o.material) { o.material.userData._c0 = o.material.color.getHex(); o.material.userData._e0 = o.material.emissive ? o.material.emissive.getHex() : 0; }
        });
        const complyUnit = findUnit('柔顺控制');
        if (complyUnit) complyUnit.obj.traverse(o => {
          if (!o.isMesh) return;
          if (o.name === '弹簧') tf.springMeshes.push(o);
          else tf.damperMeshes.push(o);
        });
        if (viewer.modelRoot) tf.baseModelPos = viewer.modelRoot.position.clone();
        tf.ready = true;
        applyLayers();
        setObject('egg');
        setMode('impedance', false);
        tfCam();
      });
    }
    /* ---- 行星滚柱丝杠课专属课堂（仅 c.id === 'roller-screw' 时生效）----
       对比模型按节点名前缀找 unit（'对比·滚珠丝杠' / '对比·滚柱丝杠' /
       '对比·标准式' / '对比·反向式'，名字或父组名任一命中即算）；
       一个对比模型可能由多个 mesh 组成，故用 filter 全量切换，不用 find 只取一个。
       默认全部隐藏；点按钮显示对应一组、再点收起；同组内两按钮互斥。
       模型里找不到某一组时，对应按钮隐藏；一组两个都找不到时，整行隐藏，不留死按钮。
       resetView 会 showAllUnits，全开一遍，复位监听里按开关状态重新应用一次
       （仿照触觉课 resetTf 后重应用图层的做法）；零件清单“显示全部零件”同样会
       showAllUnits，用 setTimeout 在其后重应用一次。 */
    if (c.id === 'roller-screw') {
      // 本课默认视角拉近：平台按包围盒取景，模型细长（长 0.349m、直径仅 0.064m），默认太远、整机太小；
      // 只改本课（复位按钮也会恢复到这个视角，见下方 reset 监听，仿触觉课 tfCam/resetTf 的做法）。
      const rsCam = () => {
        if (!viewer.camera || !viewer.controls) return;
        const d = (viewer.fitDistance || 0.68) * 0.55;
        const len = Math.hypot(0.75, 0.5, 0.85);
        viewer.camera.position.set(0.75 * d / len, 0.5 * d / len, 0.85 * d / len);
        viewer.controls.target.set(0, 0, 0);
        viewer.controls.update();
      };
      const RS_CMP = {
        ball: { prefix: '对比·滚珠丝杠', group: 'contact' },
        roller: { prefix: '对比·滚柱丝杠', group: 'contact' },
        standard: { prefix: '对比·标准式', group: 'type' },
        reverse: { prefix: '对比·反向式', group: 'type' },
      };
      const rsState = { contact: null, type: null }; // 每组当前显示哪一套，null = 都不显示
      const rsFind = (prefix) => viewer.units.filter(u =>
        (u.name || '').indexOf(prefix) === 0 || (u.group || '').indexOf(prefix) === 0);
      const applyCompare = () => {
        for (const [key, cfg] of Object.entries(RS_CMP)) {
          const show = rsState[cfg.group] === key;
          for (const u of rsFind(cfg.prefix)) u.obj.visible = show;
        }
        $$('[data-rs-cmp]', body).forEach(b => {
          const cfg = RS_CMP[b.dataset.rsCmp];
          if (cfg) b.classList.toggle('on', rsState[cfg.group] === b.dataset.rsCmp);
        });
      };
      $$('[data-rs-cmp]', body).forEach(b => b.addEventListener('click', () => {
        const cfg = RS_CMP[b.dataset.rsCmp];
        if (!cfg) return;
        rsState[cfg.group] = rsState[cfg.group] === b.dataset.rsCmp ? null : b.dataset.rsCmp;
        applyCompare();
      }));
      const resetBtn = $('#vc-reset');
      if (resetBtn) resetBtn.addEventListener('click', () => applyCompare());
      if (resetBtn) resetBtn.addEventListener('click', () => rsCam()); // 复位后回到本课拉近视角
      const rsShowAll = $('#show-all-parts');
      if (rsShowAll) rsShowAll.addEventListener('click', () => setTimeout(applyCompare, 0));
      modelPromise.then(() => {
        if (!viewer.units.length) return;
        applyCompare(); // 默认全部隐藏
        rsCam(); // 模型加载后拉近到本课默认视角
        // 找不到的对比组：按钮隐藏；一组两个都找不到：整行隐藏
        for (const rowId of ['rs-row-contact', 'rs-row-type']) {
          const row = document.getElementById(rowId);
          if (!row) continue;
          let any = false;
          $$('[data-rs-cmp]', row).forEach(b => {
            const cfg = RS_CMP[b.dataset.rsCmp];
            const found = cfg && rsFind(cfg.prefix).length > 0;
            b.hidden = !found;
            if (found) any = true;
          });
          if (!any) row.hidden = true;
        }
      });
    }
    $$('[data-group]', body).forEach(b => b.addEventListener('click', () => {
      const g = b.dataset.group;
      const u = viewer.units.find(u => u.name === g) || viewer.units.find(u => u.name.includes(g) || g.includes(u.name));
      if (u) { viewer.selectUnit(u); $('#viewer-part').textContent = t('selected') + u.name; }
      else { $('#viewer-part').textContent = tf('groupMulti', { g }); }
    }));
  } else if (tab === 'principle') {
    body.innerHTML = `${c.chain ? chainHtml(c.chain) : ''}
    ${c.chain ? `<h2 class="chain-subhead">上下位机分工 · 六步讲清</h2>` : ''}
    <div class="step-list">${(c.steps || []).map(s => `<div class="step">
      <div class="num">${String(s.n).padStart(2, '0')}</div>
      <div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>
      ${s.look ? `<div class="look">${t('seeInModel')}<button type="button" data-look="${esc(s.look)}">${tf('viewPart', { look: esc(s.look) })}</button></div>` : ''}
      ${c.exploded && c.id !== 'upper-lower' && c.id !== 'data-qc' ? `<img class="step-img" src="${esc(c.exploded)}" alt="${t('explodedAlt')}" loading="lazy">` : ''}</div>
    </div>`).join('')}</div>
    ${c.id === 'upper-lower' && c.exploded ? `<figure class="chain-ref"><img class="exploded-img" src="${esc(c.exploded)}" alt="${esc(c.title)} 结构总图" loading="lazy"><figcaption>结构总图（参考）——整条链路的总览图，不是某一步的配图；每一步讲什么，看上面链路图里亮起的节点</figcaption></figure>` : ''}
    ${c.id === 'data-qc' && c.exploded ? `<figure class="chain-ref"><img class="exploded-img" src="${esc(c.exploded)}" alt="${esc(c.title)} 流程总图" loading="lazy"><figcaption>流程总图（参考）——数据质检六步流程的总览，不是某一步的配图</figcaption></figure>` : ''}
    ${(c.whys || []).map(w => `<div class="why-box"><h3>💡 ${esc(w.title)}</h3><p>${esc(w.text)}</p></div>`).join('')}
    ${c.hold ? `<div class="why-box" style="background:#FFF7E6;border-left-color:#B45309"><h3>🤔 ${esc(c.hold.q)}</h3><p>${esc(c.hold.text)}</p></div>` : ''}`;
    bindChainHighlight();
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
    if (!c.video) {
      body.innerHTML = `<h3 style="margin-bottom:12px">${esc(c.videoTitle || c.title)}</h3>
        ${c.exploded ? `<img class="exploded-img" src="${esc(c.exploded)}" alt="${esc(c.title)} ${t('explodedAlt')}" loading="lazy">` : ''}`;
      return;
    }
    body.innerHTML = `<h3 style="margin-bottom:12px">${esc(c.videoTitle || c.title)}</h3>
      ${videoHtml(c, c.video, c.chapters, c.cover)}`;
    bindVideo(body);
  } else if (tab === 'quiz') {
    body.innerHTML = quizHtml(c.quiz, 'course:' + c.id);
    bindQuiz(body, c.quiz, 'course:' + c.id);
    const sc = store.scores['course:' + c.id];
    if (sc) body.insertAdjacentHTML('beforeend', `<p class="search-meta">${tf('lastBest', { score: sc.score, total: sc.total })}</p>`);
  } else if (tab === 'comments') {
    body.innerHTML = `<div id="comments-box"><p class="search-meta">${t('commentsLoading')}</p></div>`;
    renderComments(c, $('#comments-box'));
  }
}
/* 课程讨论：评论存在 Supabase comments 表，按课共享；未接通时不编造评论 */
async function renderComments(c, box) {
  const lessonId = 'course:' + c.id;
  if (!cloud.enabled()) {
    box.innerHTML = `<div class="settings-card"><h2>${t('commentsOfflineTitle')}</h2>
      <p style="font-size:15px;color:var(--ink-soft)">${t('commentsOffline1')}</p>
      <p style="font-size:15px;color:var(--ink-soft)">${t('commentsOffline2')}</p></div>`;
    return;
  }
  const [list, profile] = await Promise.all([cloud.loadComments(lessonId), cloud.getProfile()]);
  const me = cloud.user;
  const isAdmin = profile && profile.is_admin;
  const canDelete = (cm) => me && (cm.user_id === me.id || isAdmin);
  box.innerHTML = `
    <div class="comment-list">
      ${list.length ? list.map(cm => `<div class="comment-item" data-cid="${esc(cm.id)}">
        <div class="cm-head"><b>${esc(cm.author_name || t('student'))}</b><span class="cm-time">${esc(fmtAt(cm.created_at))}</span>
        ${canDelete(cm) ? `<button type="button" class="cm-del" data-del="${esc(cm.id)}">${t('del')}</button>` : ''}</div>
        <p class="cm-body">${esc(cm.body)}</p>
      </div>`).join('') : `<p class="empty">${t('noComments')}</p>`}
    </div>
    <div class="comment-form">
      ${me ? `<textarea id="comment-text" rows="3" maxlength="2000" placeholder="${t('commentPh')}"></textarea>
      <div class="detail-actions"><button type="button" class="btn" id="comment-submit">${t('postComment')}</button></div>
      <p class="search-meta" id="comment-msg"></p>`
      : `<p class="search-meta">${t('commentLoginHint')}</p><a class="btn" href="#/account">${t('goLogin')}</a>`}
    </div>`;
  const submit = $('#comment-submit', box);
  if (submit) submit.addEventListener('click', async () => {
    const ta = $('#comment-text', box);
    const msg = $('#comment-msg', box);
    const text = ta.value.trim();
    if (!text) { msg.textContent = t('commentEmpty'); return; }
    submit.disabled = true;
    submit.textContent = t('posting');
    const r = await cloud.postComment(lessonId, text);
    if (r.error) { msg.textContent = t('postFailed') + r.error; submit.disabled = false; submit.textContent = t('postComment'); return; }
    renderComments(c, box);
  });
  $$('[data-del]', box).forEach(b => b.addEventListener('click', async () => {
    if (!confirm(t('confirmDelComment'))) return;
    await cloud.deleteComment(b.dataset.del);
    renderComments(c, box);
  }));
}

/* ---------------- 关节模组 ---------------- */
function viewReducers(type) {
  const R = D.reducer;
  const cur = R.types.find(x => x.id === type) || R.types[0];
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/courses">${t('courses')}</a> / ${t('jointModuleTitle')}</div>
      <h1>${t('jointModuleTitle')}</h1><p class="sub">${esc(R.intro)}</p>
      <p class="search-meta">${t('reducersNote')}</p></div>
    <section class="section"><div class="grid">${['joint', 'harmonic', 'rv'].map(id => D.courses.find(c => c.id === id)).filter(Boolean).map(courseCard).join('')}</div></section>
    <div class="reducer-switch">${R.types.map(x => `<button type="button" class="reducer-tab${x.id === cur.id ? ' on' : ''}" data-type="${x.id}">
      <div class="r-no">${x.no} · ${esc(x.en)}</div><div class="r-name">${esc(x.name)}</div><div class="r-ratio">${t('ratio')} ${x.ratio} : 1 · ${x.direction === '反向' ? t('cmpReverse') : t('cmpSame')}</div>
    </button>`).join('')}</div>
    <div class="section" id="reducer-body"></div>
    <section class="section"><h2>${t('compareTitle')}</h2>
      <div style="overflow-x:auto"><table class="compare-table"><thead><tr><th>${t('cmpReducer')}</th><th>${t('cmpRatio')}</th><th>${t('cmpOutSpeed')}</th><th>${t('cmpDirection')}</th><th>${t('cmpTeeth')}</th></tr></thead><tbody>
      <tr><td>${t('cmpHarm')}</td><td>50 : 1</td><td>${t('cmpOutHarm')}</td><td>${t('cmpReverse')}</td><td>${t('cmpHarmTeeth')}</td></tr>
      <tr><td>${t('cmpPlan')}</td><td>4 : 1</td><td>${t('cmpOutPlan')}</td><td>${t('cmpSame')}</td><td>${t('cmpPlanTeeth')}</td></tr>
      <tr><td>${t('cmpRv')}</td><td>33 : 1</td><td>${t('cmpOutRv')}</td><td>${t('cmpSame')}</td><td>${t('cmpRvTeeth')}</td></tr>
      </tbody></table></div>
      <p class="search-meta" style="margin-top:10px">${esc(R.compare.speedNote)}<br>${esc(R.compare.torqueNote)}<br>${esc(R.compare.selectNote)}</p>
    </section>
    <section class="section"><h2>${t('reducerQuiz')}</h2><div id="reducer-quiz"></div></section>
  </div>`;
  $$('.reducer-tab', app).forEach(b => b.addEventListener('click', () => {
    history.replaceState(null, '', '#/reducers?type=' + b.dataset.type);
    viewReducers(b.dataset.type);
  }));
  const body = $('#reducer-body');
  if (cur.model) {
    body.innerHTML = `<div class="viewer" id="viewer-box">
      <div class="viewer-stage">
        <div class="viewer-loading"><div class="bar"><i></i></div><span class="load-label">${t('loadingModel')}</span></div>
        <div class="viewer-part" id="viewer-part"></div>
        <div class="viewer-hint">${t('viewerHintShort')}</div>
      </div>
      <div class="viewer-controls">
        <button type="button" class="vc-btn" id="vc-explode">${t('explode')}</button>
        <button type="button" class="vc-btn" id="vc-rotate">${t('autoRotate')}</button>
        <button type="button" class="vc-btn" id="vc-reset">${t('resetView')}</button>
        ${['joint', 'harmonic', 'rv', 'planetary'].includes(cur.id) ? `<button type="button" class="vc-btn" id="vc-spin">${t(cur.id === 'joint' ? 'spinRun' : 'spinRunReducer')}</button><span class="vc-spin-readout" id="vc-spin-readout" hidden></span>` : ''}
        <label class="vc-slider">${t('explodeLabel')} <input type="range" id="vc-explode-range" min="0" max="100" value="0"> <span id="vc-explode-val">0%</span></label>
      </div>
    </div>
    <div class="parts-panel"><h3>${t('partsList')} <span class="parts-count" id="parts-count"></span><button type="button" class="btn ghost small" id="show-all-parts" hidden>${t('showAllParts')}</button></h3><div class="parts-list" id="parts-list"></div></div>`;
    let partIsolation = null; // 零件清单隔离态（复位视角时一并解除）
    const viewer = new Viewer($('#viewer-box'), {
      ...(cur.id === 'joint' ? JOINT_VIEWER_OPTS : cur.id === 'harmonic' ? HARMONIC_VIEWER_OPTS : cur.id === 'rv' ? RV_VIEWER_OPTS : cur.id === 'planetary' ? PLANETARY_VIEWER_OPTS : {}),
      hlColor: store.hlColor || '#1A5C46',
      hlStyle: store.hlStyle || 'outline',
      onPart: (name) => { const el = $('#viewer-part'); if (el) el.textContent = name ? t('selected') + name : ''; },
      onParts: (names) => {
        $('#parts-count').textContent = tf('partsCount', { n: names.length });
        $('#parts-list').innerHTML = names.map(n => `<button type="button" class="part-chip" data-part="${esc(n)}">${esc(n)}</button>`).join('');
        partIsolation = bindPartIsolation($('#parts-list'), viewer, $('#show-all-parts'));
      },
    });
    currentViewer = viewer;
    window.__viewer = viewer; // 供自动化验证调用
    bindSpinButton(viewer, $('#viewer-box'));
    const modelPromise = viewer.load(cur.model).catch(() => {});
    // 自动旋转默认态（设置里可改）：创建时即按设置定初始态
    if (store.autoRotate === true) {
      viewer.setAutoRotate(true);
      applyRotateSpeed(viewer);
      const rb = $('#vc-rotate');
      if (rb) rb.classList.add('on');
    }
    const range = $('#vc-explode-range');
    const applyExplode = (v) => { viewer.setExplode(v / 100); $('#vc-explode-val').textContent = v + '%'; $('#vc-explode').textContent = v > 0 ? t('restore') : t('explode'); };
    // 默认爆炸程度（设置里可改）：模型加载后才应用（见课程页同款注释）
    const defEx = [0, 50, 100].includes(Number(store.explodeDefault)) ? Number(store.explodeDefault) : 0;
    if (defEx) modelPromise.then(() => { range.value = defEx; applyExplode(defEx); });
    range.addEventListener('input', () => applyExplode(Number(range.value)));
    $('#vc-explode').addEventListener('click', () => { const v = Number(range.value) > 0 ? 0 : 100; range.value = v; applyExplode(v); });
    $('#vc-rotate').addEventListener('click', (e) => { const on = !viewer.controls.autoRotate; viewer.setAutoRotate(on); applyRotateSpeed(viewer); e.target.classList.toggle('on', on); });
    $('#vc-reset').addEventListener('click', () => { stopSpinButton(viewer, $('#viewer-box')); viewer.resetView(); range.value = 0; applyExplode(0); if (partIsolation) partIsolation.clear(); });
  } else {
    body.innerHTML = `<div class="rv-placeholder"><div class="big">⚙️</div>
      <h3 style="color:#fff">${t('rvWorking')}</h3>
      <p>${t('rvWorkingBody')}</p>
      <p>${t('rvWorkingSpec')}</p></div>`;
  }
  body.insertAdjacentHTML('beforeend', `
    <h3 style="margin-top:20px">${esc(cur.name)} · ${esc(cur.tagline)}</h3>
    <div class="c-meta" style="margin-bottom:12px">
      <span class="tag">${t('inputLabel')}：${esc(cur.input)}</span><span class="tag">${t('meshLabel')}：${esc(cur.mesh)}</span>
      <span class="tag">${t('outputLabel')}：${esc(cur.output)}</span><span class="tag gray">${esc(cur.teeth)}</span>
      <span class="tag gray">${tf('ratioText', { t: esc(cur.ratioText) })}</span>
    </div>
    <p style="color:var(--ink-soft)">${esc(cur.turns)}。${esc(cur.note)}</p>
    <div class="step-list" style="margin-top:14px">${cur.steps.map((s, i) => `<div class="step"><div class="num">${String(i + 1).padStart(2, '0')}</div><div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div></div>`).join('')}</div>
    <p class="search-meta" style="margin-top:12px">${t('seeMore')}<a href="#/course/harmonic">${t('linkHarmonic')}</a> · <a href="#/course/joint">${t('linkJoint')}</a> · <a href="#/course/rv">${t('linkRv')}</a></p>`);
  const qbox = $('#reducer-quiz');
  qbox.innerHTML = quizHtml(R.quiz, 'reducer');
  bindQuiz(qbox, R.quiz, 'reducer');
  bindFavButtons(app);
}

/* ---------------- 数据采集 ---------------- */
const DC_DIAGRAMS = [
  ['assets/dc/data-collection-overview.png', 'dcCapOverview'],
  ['assets/dc/data-collection-vr-teleop.png', 'dcCapVr'],
  ['assets/dc/data-collection-leader-follower.png', 'dcCapLeader'],
  ['assets/dc/data-collection-exoskeleton.png', 'dcCapExo'],
  ['assets/dc/data-collection-umi.png', 'dcCapUmi'],
  ['assets/dc/data-collection-ego.png', 'dcCapEgo'],
];
function viewDc() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('dcTitle')}</div>
      <h1>${t('dcTitle')}</h1><p class="sub">${t('dcSub')}</p></div>
    <div class="grid">
      <a class="card" href="#/dc/article"><img class="cover" src="assets/covers/data-collection-cover.png" alt="${t('dcArticleTitle')}" loading="lazy"><div class="c-body"><h3>${t('dcArticleTitle')}</h3><p class="c-desc">${t('dcArticleDesc2')}</p><div class="c-meta"><span class="tag">${t('tagArticle')}</span><span class="tag gray">${t('tagSections')}</span></div></div></a>
      <a class="card" href="#/dc/video"><img class="cover" src="assets/covers/data-collection-cover.png" alt="${t('dcVideoTitle')}" loading="lazy"><div class="c-body"><h3>${t('dcVideoTitle')}</h3><p class="c-desc">${t('dcVideoDesc2')}</p><div class="c-meta"><span class="tag">${t('tagVideo')}</span><span class="tag gray">05:09</span></div></div></a>
      <a class="card" href="#/dc/quiz"><div class="c-body"><h3>${t('dcQuizTitle')}</h3><p class="c-desc">${t('dcQuizDesc')}</p><div class="c-meta"><span class="tag">${t('tagQuiz')}</span><span class="tag gray">${t('tagQuizCount')}</span></div></div></a>
    </div>
<section class="section"><h2>${t('dcDiagrams')}</h2>
      <div class="dc-diagrams">${DC_DIAGRAMS.map(([src, key]) => { const cap = t(key); return `<figure><img src="${esc(src)}" alt="${esc(cap)}" loading="lazy" onerror="this.closest('figure').style.display='none'"><figcaption>${esc(cap)}</figcaption></figure>`; }).join('')}</div>
    </section>
  </div>`;
}
function viewDcArticle() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/dc">${t('dcTitle')}</a> / ${t('tagArticle')}</div>
      <h1>${t('dcArticleTitle')}</h1><p class="sub">${t('dcArticleSub')}</p></div>
    <div class="dc-article">${D.dataCollection.articleHtml}</div>
    <div class="detail-actions"><a class="btn" href="#/dc/video">${t('watchVideo')}</a><a class="btn ghost" href="#/dc/quiz">${t('doQuiz')}</a></div>
  </div>`;
}
function viewDcVideo() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/dc">${t('dcTitle')}</a> / ${t('tagVideo')}</div>
      <h1>${t('howRobotsLearn')}</h1><p class="sub">${t('dcVideoSub')}</p></div>
    <div id="dc-video">${videoHtml({ title: '数据采集' }, 'assets/videos/data-collection-lesson.mp4', D.dataCollection.chapters, 'assets/covers/data-collection-cover.png')}</div>
    <div class="detail-actions"><a class="btn ghost" href="#/dc/article">${t('readArticle')}</a><a class="btn ghost" href="#/dc/quiz">${t('doQuiz')}</a></div>
  </div>`;
  bindVideo($('#dc-video'));
}
function viewDcQuiz() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/dc">${t('dcTitle')}</a> / ${t('tagQuiz')}</div>
      <h1>${t('dcQuizTitle')}</h1><p class="sub">${t('dcQuizSub')}</p></div>
    <div id="dc-quiz">${quizHtml(D.dataCollection.quiz, 'dc')}</div>
    <div class="detail-actions"><a class="btn ghost" href="#/dc/article">${t('readArticle')}</a><a class="btn ghost" href="#/dc/video">${t('watchVideo')}</a></div>
  </div>`;
  bindQuiz($('#dc-quiz'), D.dataCollection.quiz, 'dc');
}

function viewQc() {
  const mod = D.modules.find(m => m.id === 'qc');
  const title = isEn() ? mod.en : mod.title;
  const desc = isEn() && mod.descEn ? mod.descEn : mod.desc;
  const list = D.courses.filter(c => c.module === 'qc');
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/courses">${t('courses')}</a> / ${esc(title)}</div>
      <h1>${esc(title)}</h1><p class="sub">${esc(desc)}</p></div>
    <section class="section"><div class="grid">${list.map(courseCard).join('')}</div></section>
  </div>`;
  bindFavButtons(app);
}

/* ---------------- 认识人形机器人 ---------------- */
/* 成熟度状态（学 Humanoid World 状态标签）：只标有依据的。
   还未发布三台据 2026-12-28 enrich 核查（Optimus Gen3 2027Q4 量产、Iron 2027-01 硬件量产、Digit 5 2027 上半年早期访问）；
   Atlas 已发布未量产、NEO 商用版已发布交付延期、K2 字段明示 2025 年量产、CyberOne 原型机未量产。
   其余机型按发布时间字段推断「已发布」（含 ≤2026 年份）；推断不出则不标。 */
const ROBOT_STATUS = {
  'tesla-optimus': 'upcoming', 'xpeng-iron': 'upcoming', 'agility-digit5': 'upcoming',
  'boston-dynamics-atlas': 'released', 'one-x-neo': 'released',
  'kepler-k2': 'mass', 'xiaomi-cyberone': 'concept', 'agibot-nora': 'concept',
};
function robotStatus(r) {
  if (ROBOT_STATUS[r.id]) return ROBOT_STATUS[r.id];
  const rel = (r.fields && r.fields.release) || r.year || '';
  const m = rel.match(/(20\d{2})/);
  if (m && +m[1] <= 2026) return 'released';
  return '';
}
function statusBadge(r, always) {
  const st = robotStatus(r);
  if (!st || (!always && st === 'released')) return '';
  return `<span class="status-badge st-${st}">${t('st_' + st)}</span>`;
}
/* 统一参数字段顺序（学 Humanoid World 统一字段）：详情与对比共用；缺失显示未公开，不编造 */
const SPEC_ORDER = ['status', 'height', 'weight', 'dof', 'payload', 'speed', 'runtime', 'compute', 'sensors', 'price', 'release', 'use', 'model_alias', 'company_en'];
function specValue(r, k) {
  if (k === 'status') { const st = robotStatus(r); return st ? t('st_' + st) : ''; }
  return (r.fields && r.fields[k]) || '';
}
function specRows(r) {
  const hasEnFields = r.fields && SPEC_ORDER.some(k => r.fields[k]);
  if (!hasEnFields) { // 零部件档案字段为中文键，保持原样呈现
    return Object.entries(r.fields || {}).filter(([, v]) => v)
      .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
  }
  return SPEC_ORDER.map(k => {
    const v = specValue(r, k);
    return `<tr><th>${t('spec_' + k)}</th><td>${v ? esc(v) : `<span class="spec-na">${t('notPublic')}</span>`}</td></tr>`;
  }).join('');
}
/* 横向对比（学 Humanoid World 对比工具）：勾选 2–3 台，参数并排、差异高亮 */
let compareIds = [];
try { compareIds = JSON.parse(sessionStorage.getItem('eihk-compare') || '[]').filter(id => D.robots.some(r => r.id === id)).slice(0, 3); } catch (e) { compareIds = []; }
function saveCompare() { try { sessionStorage.setItem('eihk-compare', JSON.stringify(compareIds)); } catch (e) {} }
function toggleCompare(id) {
  const i = compareIds.indexOf(id);
  if (i >= 0) compareIds.splice(i, 1);
  else if (compareIds.length >= 3) { alert(t('cmpMax')); return false; }
  else compareIds.push(id);
  saveCompare();
  return true;
}
function compareBarHtml() {
  if (!compareIds.length) return '';
  const names = compareIds.map(id => { const r = D.robots.find(x => x.id === id); return r ? esc(r.name) : ''; }).filter(Boolean);
  return `<div class="compare-bar" id="compare-bar">
    <span class="cb-names">${names.join(' · ')}</span>
    ${compareIds.length >= 2
      ? `<a class="btn" href="#/robots/compare?ids=${compareIds.join(',')}">${t('cmpGo')}（${compareIds.length}）</a>`
      : `<span class="cb-hint">${t('cmpPickMore')}</span>`}
    <button type="button" class="btn ghost" id="cmp-clear">${t('cmpClear')}</button>
  </div>`;
}
function bindCompareButtons(root) {
  $$('[data-cmp]', root).forEach(b => b.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!toggleCompare(b.dataset.cmp)) return;
    const on = compareIds.includes(b.dataset.cmp);
    b.classList.toggle('on', on);
    b.textContent = on ? t('cmpAdded') : t('cmpAdd');
    const bar = $('#compare-bar');
    if (bar) bar.outerHTML = compareBarHtml() || '<div id="compare-bar"></div>';
    else app.insertAdjacentHTML('beforeend', compareBarHtml());
    bindCompareBar();
  }));
  bindCompareBar();
}
function bindCompareBar() {
  const c = $('#cmp-clear');
  if (c) c.addEventListener('click', () => {
    compareIds = []; saveCompare();
    $$('[data-cmp]').forEach(b => { b.classList.remove('on'); b.textContent = t('cmpAdd'); });
    const bar = $('#compare-bar'); if (bar) bar.remove();
  });
}
function robotCard(r) {
  const comparable = D.robots.some(x => x.id === r.id);
  const on = compareIds.includes(r.id);
  return `<a class="robot-card" href="#/robots/${esc(r.id)}">
    <img src="${esc(r.image || '')}" alt="${esc(r.name)}" loading="lazy" onerror="this.style.visibility='hidden'">
    <div class="rc-body"><h3>${esc(r.name)} ${statusBadge(r)}</h3><div class="rc-co">${esc(r.companyShort || r.company)}</div>
    ${comparable ? `<button type="button" class="cmp-btn${on ? ' on' : ''}" data-cmp="${esc(r.id)}">${on ? t('cmpAdded') : t('cmpAdd')}</button>` : ''}</div>
  </a>`;
}
/* 排序（双排行榜前置）：价格/身高/自由度从现有字段提取数字，提取不到排最后，不编造 */
function specNum(r, k) {
  const v = (r.fields && r.fields[k]) || '';
  if (/待确认|未公开|未公布|目标|报道|估算/.test(v) && k === 'price') return null;
  const m = String(v).replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (k === 'price') {
    if (/万美元|US\$|\$/.test(v)) n *= 7.2;
    if (/万元/.test(v)) n *= 10000;
    if (/万/.test(v) && !/万元/.test(v)) n *= 10000;
  }
  return n;
}
function sortRobots(list, mode) {
  if (!mode || mode === 'default') return list;
  const key = mode.startsWith('price') ? 'price' : mode;
  const dir = mode === 'priceAsc' ? 1 : -1;
  return [...list].sort((a, b) => {
    const na = specNum(a, key), nb = specNum(b, key);
    if (na == null && nb == null) return 0;
    if (na == null) return 1;
    if (nb == null) return -1;
    return (na - nb) * dir;
  });
}
function viewRobots() {
  const parts = D.parts || [];
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('robots')}</div>
      <h1>${t('robots')}</h1><p class="sub">${tf('robotsSub', { h: D.robots.length, a: D.arms.length, p: parts.length })}</p>
      <p class="sub">${t('cmpHint')}</p></div>
    <div class="filter-bar">
      <input type="search" id="robot-q" placeholder="${t('robotSearchPh')}" aria-label="${t('robotSearchAria')}">
      <select id="robot-kind" aria-label="${t('typeLabel')}"><option value="humanoid">${t('humanoid')}</option><option value="arm">${t('arm')}</option><option value="parts">${t('parts')}</option></select>
      <select id="robot-sort" aria-label="${t('sortLabel')}">
        <option value="default">${t('sortDefault')}</option>
        <option value="priceAsc">${t('sortPriceAsc')}</option>
        <option value="priceDesc">${t('sortPriceDesc')}</option>
        <option value="height">${t('sortHeight')}</option>
        <option value="dof">${t('sortDof')}</option>
      </select>
    </div>
    <div class="chip-row" id="company-chips"></div>
    <div id="robot-results"></div>
  </div>${compareBarHtml()}`;
  let co = '';
  const render = () => {
    const q = ($('#robot-q').value || '').trim().toLowerCase();
    const kind = $('#robot-kind').value;
    const pool = kind === 'arm' ? D.arms : kind === 'parts' ? parts : D.robots;
    const companies = [...new Set(pool.map(r => r.companyShort).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh'));
    if (!companies.includes(co)) co = '';
    $('#company-chips').innerHTML = `<button type="button" class="chip${co === '' ? ' on' : ''}" data-co="">${t('allCompanies')}</button>${companies.map(c => `<button type="button" class="chip${co === c ? ' on' : ''}" data-co="${esc(c)}">${esc(c)}</button>`).join('')}`;
    $$('#company-chips .chip').forEach(ch => ch.addEventListener('click', () => { co = ch.dataset.co; render(); }));
    const list = sortRobots(pool.filter(r =>
      (!co || r.companyShort === co) &&
      (!q || (r.name + r.company + (r.companyShort || '')).toLowerCase().includes(q))), $('#robot-sort').value);
    $('#robot-results').innerHTML = list.length
      ? `<p class="search-meta" style="margin-top:14px">${tf('countModels', { n: list.length })}</p><div class="robot-grid">${list.map(robotCard).join('')}</div>`
      : `<p class="empty">${t('noRobots')}</p>`;
    bindCompareButtons($('#robot-results'));
  };
  $('#robot-q').addEventListener('input', render);
  $('#robot-kind').addEventListener('change', render);
  $('#robot-sort').addEventListener('change', render);
  render();
}
function viewCompare(idsParam) {
  const ids = idsParam.split(',').filter(Boolean).slice(0, 3);
  const list = ids.map(id => D.robots.find(r => r.id === id)).filter(Boolean);
  if (list.length < 2) {
    app.innerHTML = `<div class="page"><div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/robots">${t('robots')}</a> / ${t('cmpTitle')}</div>
      <h1>${t('cmpTitle')}</h1><p class="sub">${t('cmpHint')}</p></div>
      <div class="detail-actions"><a class="btn" href="#/robots">${t('backToList')}</a></div></div>`;
    return;
  }
  compareIds = list.map(r => r.id); saveCompare();
  const head = list.map(r => `<th class="cmp-head">
      <a href="#/robots/${esc(r.id)}"><img src="${esc(r.image || '')}" alt="${esc(r.name)}" onerror="this.style.visibility='hidden'">
      <span>${esc(r.name)}</span></a>
      <span class="rc-co">${esc(r.companyShort || r.company)}</span> ${statusBadge(r, true)}
      <button type="button" class="cmp-btn" data-cmp-remove="${esc(r.id)}">${t('cmpRemove')}</button>
    </th>`).join('');
  const rows = SPEC_ORDER.map(k => {
    const vals = list.map(r => specValue(r, k));
    const diff = new Set(vals.map(v => v || '')).size > 1;
    return `<tr><th>${t('spec_' + k)}</th>${vals.map(v =>
      `<td class="${diff ? 'cmp-diff' : ''}">${v ? esc(v) : `<span class="spec-na">${t('notPublic')}</span>`}</td>`).join('')}</tr>`;
  }).join('');
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/robots">${t('robots')}</a> / ${t('cmpTitle')}</div>
      <h1>${t('cmpTitle')}</h1><p class="sub">${t('cmpHint')} ${t('cmpDiff')}。</p></div>
    <div class="cmp-wrap"><table class="cmp-table"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="detail-actions"><a class="btn ghost" href="#/robots">${t('backToList')}</a></div>
  </div>`;
  $$('[data-cmp-remove]').forEach(b => b.addEventListener('click', () => {
    const rest = list.map(r => r.id).filter(id => id !== b.dataset.cmpRemove);
    compareIds = rest; saveCompare();
    location.hash = rest.length >= 2 ? '#/robots/compare?ids=' + rest.join(',') : '#/robots';
  }));
}
/* 交叉索引（学 Humano 五维关联）：详情页底部关联零部件/AI模型/术语/拆解课，关键词匹配现有数据 */
function robotCrossLinks(r) {
  const text = [r.name, r.summary, r.fields && r.fields.sensors, r.fields && r.fields.compute, r.fields && r.fields.use].filter(Boolean).join(' ');
  const kw = [
    [/灵巧手|五指|手指/, ['inspire-rh56f1', 'brainco-revo3', 'oymotion-rohand', 'paxini-dexh13', 'linkerbot-l20'], ['hand'], ['end-effector', 'tendon-drive', 'grasp']],
    [/夹爪|电爪/, ['dh-pge-100-26', 'jodell-epg50-100', 'hitbot-efg-80-200', 'robotiq-2f85'], ['gripper'], ['end-effector', 'grasp']],
    [/谐波/, ['eyou-phu-f'], ['harmonic'], ['harmonic-reducer', 'flexspline', 'wave-generator']],
    [/关节|力矩|电机/, ['laifu-joint-dc', 'kinco-fmk', 'maxon-eci40', 'kollmorgen-akm'], ['joint', 'internal-driver'], ['joint-module', 'frameless-motor', 'torque', 'servo-motor']],
    [/激光雷达|LiDAR/i, ['hesai-at128'], ['lidar'], ['lidar', 'point-cloud', 'slam']],
    [/深度相机|双目|Gemini|RealSense/i, ['orbbec-gemini335'], ['depth-camera'], ['depth-camera', 'rgbd', 'tof']],
    [/触觉/, ['tashan-tsf', 'paxini-dexh13'], ['tactile-force'], ['tactile-sensor', 'compliance']],
    [/六维力|力传感器|力控/, ['kunwei-kwr'], ['tactile-force'], ['force-sensor', 'impedance-control']],
    [/IMU|陀螺仪/, [], ['imu'], ['imu', 'calibration']],
    [/减速器/, [], ['joint', 'harmonic', 'rv'], ['planetary-reducer', 'harmonic-reducer', 'rv-reducer', 'gear-ratio']],
  ];
  const partIds = new Set(), courseIds = new Set(), termIds = new Set(['dof', 'payload']);
  for (const [re, p, c, tm] of kw) if (re.test(text)) { p.forEach(x => partIds.add(x)); c.forEach(x => courseIds.add(x)); tm.forEach(x => termIds.add(x)); }
  if (!courseIds.size) ['joint', 'hand'].forEach(x => courseIds.add(x));
  const parts = (D.parts || []).filter(p => partIds.has(p.id)).slice(0, 4);
  const courses = (D.courses || []).filter(c => courseIds.has(c.id) && c.id !== 'roller-screw').slice(0, 4);
  const terms = ((window.GLOSSARY && window.GLOSSARY.terms) || []).filter(x => termIds.has(x.id)).slice(0, 6);
  const ai = D.aiCards.filter(a => /VLA|具身/.test(a.kind || '')).slice(0, 4);
  const group = (title, items) => items.length
    ? `<div class="rel-group"><h3>${title}</h3><div class="chip-row">${items.join('')}</div></div>` : '';
  return `<section class="section rel-links">
    ${group(t('relParts'), parts.map(p => `<a class="chip" href="#/robots/${esc(p.id)}">${esc(p.name)}</a>`))}
    ${group(t('relAi'), ai.map(a => `<a class="chip" href="#/ai/${esc(a.id)}">${esc(a.name)}</a>`))}
    ${group(t('relTerms'), terms.map(x => `<a class="chip" href="#/glossary/${esc(x.id)}">${esc(x.t)}</a>`))}
    ${group(t('relCourses'), courses.map(c => `<a class="chip" href="#/course/${esc(c.id)}">${esc(c.title)}</a>`))}
  </section>`;
}
function viewRobot(id) {
  const r = D.robots.find(x => x.id === id) || D.arms.find(x => x.id === id) || (D.parts || []).find(x => x.id === id);
  if (!r) return viewNotFound();
  const isArm = D.arms.some(x => x.id === id);
  const isPart = (D.parts || []).some(x => x.id === id);
  const rows = specRows(r);
  const pool = isArm ? D.arms : isPart ? (D.parts || []) : D.robots;
  const sameCo = pool.filter(x => x.companyShort === r.companyShort && x.id !== r.id);
  const comparable = !isArm && !isPart;
  const on = compareIds.includes(r.id);
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/robots">${t('robots')}</a> / ${esc(r.name)}</div></div>
    <div class="robot-detail">
      <div><img class="main" src="${esc(r.image || '')}" alt="${esc(r.name)}" onerror="this.style.visibility='hidden'">
        <p class="search-meta">${t('robotImgNote')}</p></div>
      <div>
        <h1 style="font-size:24px">${esc(r.name)} ${statusBadge(r, true)}</h1>
        <p style="color:var(--ink-soft)">${esc(r.company)}</p>
        <p>${esc(r.summary || '')}</p>
        ${rows ? `<table class="spec-table"><tbody>${rows}</tbody></table>` : ''}
        <div class="detail-actions">
          <button type="button" class="btn ghost${isFav('robot:' + r.id) ? ' on' : ''}" id="fav-robot">${isFav('robot:' + r.id) ? t('favdThis') : '♡ ' + t('favThis')}</button>
          ${comparable ? `<button type="button" class="btn ghost${on ? ' on' : ''}" data-cmp="${esc(r.id)}">${on ? t('cmpAdded') : t('cmpAdd')}</button>` : ''}
          <a class="btn ghost" href="#/robots">${t('backToList')}</a>
        </div>
      </div>
    </div>
    ${ROBOT3D[r.id] ? `<section class="section" id="robot3d-section">
      <h2>3D 操控 / 拆解</h2>
      <p class="search-meta">${ROBOT3D[r.id].intro}</p>
      <div id="robot3d-mount"><button type="button" class="btn" id="robot3d-open">🎮 进入 3D 操控 / 拆解</button></div>
      <p class="search-meta">${ROBOT3D[r.id].foot}</p>
    </section>` : ''}
    ${comparable ? robotCrossLinks(r) : ''}
    ${sameCo.length ? `<section class="section"><h2>${tf('otherModels', { co: esc(r.companyShort) })}</h2><div class="robot-grid">${sameCo.map(robotCard).join('')}</div></section>` : ''}
    ${isArm || isPart ? '' : `<section class="section"><h2>${t('armsSection')}</h2><p class="search-meta">${tf('armsNote', { n: D.arms.length })}<a href="#/robots">${t('goArmsList')}</a></p></section>`}
  </div>${compareBarHtml()}`;
  $('#fav-robot').addEventListener('click', (e) => {
    toggleFav('robot:' + r.id);
    e.target.classList.toggle('on', isFav('robot:' + r.id));
    e.target.textContent = isFav('robot:' + r.id) ? t('favdThis') : '♡ ' + t('favThis');
  });
  bindCompareButtons(app);
  const r3dBtn = $('#robot3d-open');
  if (r3dBtn) r3dBtn.addEventListener('click', async () => {
    const mount = $('#robot3d-mount');
    r3dBtn.disabled = true; r3dBtn.textContent = '正在加载 3D…';
    try {
      const { mountRobot3D } = await import('./robot3d.js?v=20261229act3');
      if (!document.body.contains(mount)) return; // 已切走页面
      mount.innerHTML = '';
      currentRobot3D = mountRobot3D(mount, { robot: ROBOT3D[r.id].robot });
      mount.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (e) {
      r3dBtn.disabled = false; r3dBtn.textContent = '🎮 进入 3D 操控 / 拆解（加载失败，点此重试）';
    }
  });
}

/* ---------------- 了解 AI 大模型 ---------------- */
function viewAi() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('ai')}</div>
      <h1>${t('ai')}</h1><p class="sub">${tf('aiSub', { n: D.aiCards.length })}</p></div>
    <div class="ai-grid">${D.aiCards.map(a => `<a class="ai-card" href="#/ai/${esc(a.id)}">
      <span class="ai-icon" style="background:${esc(a.color)}">${a.icon ? `<img src="${esc(a.icon)}" alt="${esc(a.name)} ${t('aiCardIconAlt')}">` : esc(a.mono || a.name.slice(0, 2))}</span>
      <span><h3>${esc(a.name)}</h3><span class="ai-vendor">${esc(a.vendor)} · ${esc(aiKindLabel(a))}</span><p>${esc(a.intro)}</p></span>
    </a>`).join('')}</div>
    <section class="section"><h2>${t('aiArticles')}</h2>
      <div class="article-list">${D.articles.map(a => `<a class="article-item" href="#/article/${esc(a.id)}"><h3>${esc(a.title)}</h3><p><span class="tag">${esc(articleTagLabel(a))}</span></p></a>`).join('')}</div>
    </section>
    <p class="search-meta" style="margin-top:16px">${t('aiNote')}</p>
  </div>`;
}
function viewAiDetail(id) {
  const a = D.aiCards.find(x => x.id === id);
  if (!a) return viewNotFound();
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/ai">${t('ai')}</a> / ${esc(a.name)}</div></div>
    <div style="display:flex;gap:16px;align-items:center;margin-top:10px">
      <span class="ai-icon" style="background:${esc(a.color)};width:72px;height:72px;font-size:24px;border-radius:16px">${a.icon ? `<img src="${esc(a.icon)}" alt="${esc(a.name)} ${t('aiCardIconAlt')}">` : esc(a.mono || a.name.slice(0, 2))}</span>
      <div><h1 style="font-size:26px;margin:0">${esc(a.name)}</h1><p style="color:var(--ink-soft);margin:2px 0 0">${esc(a.vendor)} · ${esc(aiKindLabel(a))}</p></div>
    </div>
    <p class="article-body" style="margin-top:18px">${esc(a.detail)}</p>
    ${a.pros && a.pros.length ? `<div class="why-box"><h3>${t('prosTitle')}</h3><ul>${a.pros.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
    ${a.cons && a.cons.length ? `<div class="why-box"><h3>${t('consTitle')}</h3><ul>${a.cons.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
    ${a.chatImg ? `<section class="section"><h2>${t('chatUI')}</h2><p class="search-meta">${tf('chatShotNote', { name: esc(a.name) })}</p><div class="chat-shots"><figure><img class="chat-shot" src="${esc(a.chatImg)}" alt="${esc(a.name)} ${t('chatShotAlt')}" loading="lazy"><figcaption class="search-meta">${t('mobileShot')}</figcaption></figure>${a.chatImgWeb ? `<figure><img class="chat-shot chat-shot-web" src="${esc(a.chatImgWeb)}" alt="${esc(a.name)} ${t('chatShotAlt')}" loading="lazy"><figcaption class="search-meta">${t('webShot')}</figcaption></figure>` : ''}</div></section>` : `<p class="search-meta" style="margin-top:18px">${esc(a.noChat || t('noChatFallback'))}</p>`}
    <div class="detail-actions"><a class="btn ghost" href="#/ai">${t('backToCards')}</a></div>
  </div>`;
}
function viewArticle(id) {
  const a = D.articles.find(x => x.id === id);
  if (!a) return viewNotFound();
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/ai">${t('ai')}</a> / ${t('industryPoints')}</div>
      <h1>${esc(a.title)}</h1><p class="sub"><span class="tag">${esc(articleTagLabel(a))}</span> · ${t('industryArticle')}</p></div>
    <div class="article-body">${a.body.split('\n\n').map(p => `<p>${esc(p)}</p>`).join('')}</div>
    ${(() => {
      const rel = D.articles.filter(x => x.id !== a.id);
      const relNews = (cloudNews.length ? cloudNews : D.news)
        .filter(n => newsTags(n).some(tag => (a.tag + a.title).includes(tag)) || (n.title + (n.summary || '')).includes(a.tag))
        .slice(0, 3);
      return `${rel.length ? `<section class="section"><h2>${t('relArticles')}</h2><div class="article-list">${rel.map(x => `<a class="article-item" href="#/article/${esc(x.id)}"><h3>${esc(x.title)}</h3><p><span class="tag">${esc(articleTagLabel(x))}</span></p></a>`).join('')}</div></section>` : ''}
      ${relNews.length ? `<section class="section"><h2>${t('relNews')}</h2><div class="news-list">${relNews.map(newsItemHtml).join('')}</div></section>` : ''}`;
    })()}
    <div class="detail-actions"><a class="btn ghost" href="#/ai">${t('backToAi')}</a></div>
  </div>`;
}

/* ---------------- 科技新闻 ---------------- */
// 云端新闻缓存（接通 Supabase 后由定时任务每小时更新；未接通用本地快照）
let cloudNews = [];
// 显示标题：英文源新闻优先中文译题（云端 title_zh / 本地快照 title_zh），无译题退回原题。
// 原英文题保留在 origTitle（云端映射）或 title（本地快照）里，详情页「英文原文」里展示，搜索也匹配。
const newsTitle = (n) => n.title_zh || n.title;
const newsOrigTitle = (n) => n.origTitle || (n.title_zh && n.title !== n.title_zh ? n.title : '');
/* 文章库专题（学机器之心/智东西文章库组织）：标签由标题+摘要+正文关键词在前端派生，不编造内容。
   两组专题：机器人厂商、技术方向。命中才打标；专题筛选与相关推荐共用。 */
const NEWS_TOPICS = [
  ['宇树', /宇树|Unitree/i], ['乐聚夸父', /乐聚|夸父|Kuavo/i], ['智元', /智元|远征|灵犀|AgiBot/i],
  ['优必选', /优必选|Walker|UBTECH/i], ['特斯拉', /特斯拉|Optimus|Tesla/i], ['Figure', /Figure/i],
  ['波士顿动力', /波士顿动力|Atlas|Boston Dynamics/i], ['傅利叶', /傅利叶|GR-?[123]|Fourier/i],
  ['众擎', /众擎|EngineAI|PM01|T800/i], ['小鹏', /小鹏|Iron/i], ['小米', /小米|CyberOne/i],
  ['银河通用', /银河通用|Galbot/i], ['星动纪元', /星动纪元|RobotEra|STAR1/i], ['魔法原子', /魔法原子|MagicBot/i],
  ['VLA', /VLA|视觉.?语言.?动作/i], ['世界模型', /世界模型|world model/i], ['灵巧手', /灵巧手/],
  ['减速器', /减速器/], ['量产', /量产|产能|出货|交付/], ['融资', /融资|估值|投资/],
  ['开源', /开源|open.?source/i], ['数据集', /数据集|数据采集|数采/], ['仿真', /仿真|Isaac|MuJoCo|sim2real/i],
  ['触觉', /触觉|力控|力传感器/], ['大模型', /大模型|GPT|Claude|Gemini|DeepSeek/i],
];
function newsTags(n) {
  const hay = [n.title, n.title_zh, n.summary, n.content_zh].filter(Boolean).join(' ');
  return NEWS_TOPICS.filter(([, re]) => re.test(hay)).map(([name]) => name);
}
function newsTagChips(n, link) {
  const tags = newsTags(n).slice(0, 4);
  if (!tags.length) return '';
  return `<div class="news-tags">${tags.map(tag => link
    ? `<a class="chip" href="#/news?tag=${encodeURIComponent(tag)}">${esc(tag)}</a>`
    : `<span class="chip">${esc(tag)}</span>`).join('')}</div>`;
}
function relatedNewsHtml(n) {
  const pool = (newsAll.length ? newsAll : cloudNews.concat(D.news));
  const myTags = new Set(newsTags(n));
  const scored = pool.filter(x => String(x.id) !== String(n.id)).map(x => {
    const shared = newsTags(x).filter(tag => myTags.has(tag)).length;
    return { x, score: shared * 2 + (newsCatKey(x) === newsCatKey(n) ? 1 : 0) };
  }).filter(o => o.score > 0).sort((a, b) => b.score - a.score).slice(0, 4);
  if (!scored.length) return '';
  return `<section class="section"><h2>${t('relNews')}</h2><div class="news-list">${scored.map(o => newsItemHtml(o.x)).join('')}</div></section>`;
}
function newsItemHtml(n) {
  return `<a class="news-item" href="#/news/${esc(n.id)}">
      ${n.image_url ? `<img class="news-thumb" src="${esc(n.image_url)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
      <div class="news-text"><h3>${esc(newsTitle(n))}</h3><p>${esc(n.summary || '')}</p>
      <div class="n-meta">${[n.source ? `<b>${esc(n.source)}</b>` : '', esc(fmtAt(n.published) || ''), esc(newsCatLabel(n))].filter(Boolean).join(' · ')}</div>${newsTagChips(n, false)}</div>
    </a>`;
}
// 新闻筛选状态（来源 + 主题 + 搜索 + 时间，四条件取交集；进 hash，刷新不丢）
let newsFilter = { src: '', cat: '', q: '', time: '', tag: '' };
const NEWS_TIME_VALUES = ['', 'today', '7d', '30d'];
// 时间筛选：按 published 的本地日期与今天比较；无日期的旧条目只在"全部"出现
function newsDateOf(n) {
  if (!n || !n.published) return null;
  const d = new Date(n.published);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function newsTimeMatch(n, time) {
  if (!time) return true;
  const d = newsDateOf(n);
  if (!d) return false;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today - d) / 86400000);
  if (time === 'today') return diff === 0;
  if (time === '7d') return diff >= 0 && diff < 7;
  if (time === '30d') return diff >= 0 && diff < 30;
  return true;
}
// 搜索：中英文标题 + 摘要 + 正文（content / content_zh），大小写不敏感
function newsSearchMatch(n, q) {
  if (!q) return true;
  const hay = [n.title, n.title_zh, n.origTitle, n.summary, n.content, n.content_zh, newsTags(n).join(' ')].filter(Boolean).join(' ').toLowerCase();
  return hay.includes(String(q).toLowerCase());
}
let newsAll = [];   // 当前列表全部条目（云端 + 本地快照）
let newsCloud = []; // 其中云端部分（来源 chips 由此动态生成）
function renderNewsFilters() {
  const srcBox = $('#filter-src'), catBox = $('#filter-cat');
  if (!srcBox || !catBox) return;
  const srcCounts = {};
  for (const n of newsAll) if (n.source) srcCounts[n.source] = (srcCounts[n.source] || 0) + 1;
  const sources = [...new Set(newsCloud.map(n => n.source).filter(Boolean))];
  srcBox.innerHTML = [`<button type="button" class="chip${!newsFilter.src ? ' on' : ''}" data-src="">${t('filterAll')}</button>`]
    .concat(sources.map(s => `<button type="button" class="chip${newsFilter.src === s ? ' on' : ''}" data-src="${esc(s)}">${esc(s)} (${srcCounts[s] || 0})</button>`)).join('');
  const catCounts = {};
  for (const n of newsAll) { const k = newsCatKey(n); catCounts[k] = (catCounts[k] || 0) + 1; }
  const cats = ['AI 大模型', '具身智能', '科技新闻'];
  catBox.innerHTML = [`<button type="button" class="chip${!newsFilter.cat ? ' on' : ''}" data-cat="">${t('filterAll')}</button>`]
    .concat(cats.map(k => `<button type="button" class="chip${newsFilter.cat === k ? ' on' : ''}" data-cat="${esc(k)}">${esc(newsCatLabel({ category: k }))} (${catCounts[k] || 0})</button>`)).join('');
  $$('#filter-src .chip').forEach(ch => ch.addEventListener('click', () => {
    newsFilter.src = ch.dataset.src || '';
    syncNewsHash(); renderNewsFilters(); renderNewsList();
  }));
  $$('#filter-cat .chip').forEach(ch => ch.addEventListener('click', () => {
    newsFilter.cat = ch.dataset.cat || '';
    syncNewsHash(); renderNewsFilters(); renderNewsList();
  }));
  const timeBox = $('#filter-time');
  if (timeBox) {
    const timeOpts = [['', t('filterAll')], ['today', t('timeToday')], ['7d', t('time7d')], ['30d', t('time30d')]];
    timeBox.innerHTML = timeOpts.map(([v, label]) => `<button type="button" class="chip${newsFilter.time === v ? ' on' : ''}" data-time="${v}">${esc(label)}</button>`).join('');
    $$('#filter-time .chip').forEach(ch => ch.addEventListener('click', () => {
      newsFilter.time = ch.dataset.time || '';
      syncNewsHash(); renderNewsFilters(); renderNewsList();
    }));
  }
  const tagBox = $('#filter-tag');
  if (tagBox) {
    const tagCounts = {};
    for (const n of newsAll) for (const tag of newsTags(n)) tagCounts[tag] = (tagCounts[tag] || 0) + 1;
    const tags = Object.keys(tagCounts).sort((a, b) => tagCounts[b] - tagCounts[a]);
    tagBox.innerHTML = [`<button type="button" class="chip${!newsFilter.tag ? ' on' : ''}" data-tag="">${t('filterAll')}</button>`]
      .concat(tags.map(tag => `<button type="button" class="chip${newsFilter.tag === tag ? ' on' : ''}" data-tag="${esc(tag)}">${esc(tag)} (${tagCounts[tag]})</button>`)).join('');
    $$('#filter-tag .chip').forEach(ch => ch.addEventListener('click', () => {
      newsFilter.tag = ch.dataset.tag || '';
      syncNewsHash(); renderNewsFilters(); renderNewsList();
    }));
  }
}
function syncNewsHash() {
  const q = new URLSearchParams();
  if (newsFilter.src) q.set('src', newsFilter.src);
  if (newsFilter.cat) q.set('cat', newsFilter.cat);
  if (newsFilter.q) q.set('q', newsFilter.q.slice(0, 20));
  if (newsFilter.time) q.set('time', newsFilter.time);
  if (newsFilter.tag) q.set('tag', newsFilter.tag);
  const s = q.toString();
  history.replaceState(null, '', '#/news' + (s ? '?' + s : ''));
}
function renderNewsList() {
  const listEl = document.querySelector('.news-list');
  if (!listEl) return;
  const items = newsAll.filter(n => (!newsFilter.src || n.source === newsFilter.src) && (!newsFilter.cat || newsCatKey(n) === newsFilter.cat) && newsSearchMatch(n, newsFilter.q) && newsTimeMatch(n, newsFilter.time) && (!newsFilter.tag || newsTags(n).includes(newsFilter.tag)));
  listEl.innerHTML = items.length ? items.map(newsItemHtml).join('') : `<p class="empty">${t('filterNone')}</p>`;
  const sub = $('#news-sub');
  if (sub) {
    if (newsFilter.src || newsFilter.cat || newsFilter.q || newsFilter.time || newsFilter.tag) sub.textContent = tf('newsFiltered', { n: items.length });
    else if (newsCloud.length) sub.textContent = tf('newsSynced', { n: newsAll.length });
  }
}
/* ---------------- 新闻总结（每周/每月大事件，数据在 js/news-summaries.js） ---------------- */
// 数据文件加载失败或为空时整段不渲染，新闻页照常可用。
function newsSummaries() {
  const arr = window.NEWS_SUMMARIES;
  return Array.isArray(arr) ? arr.filter(s => s && s.id && s.title) : [];
}
let sumPeriod = ''; // 当前选中的总结周期（'weekly' | 'monthly'），空 = 自动选有数据的
function summaryCardHtml(s) {
  const paras = String(s.text || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const events = Array.isArray(s.events) ? s.events : [];
  return `<article class="sum-card" data-sum="${esc(s.id)}">
    <div class="sum-head">
      <span class="tag">${esc(s.category || '')}</span>
      <span class="sum-range">${esc(s.dateRange || '')}</span>
      ${s.published ? `<span class="sum-pub">${esc(tf('sumPublished', { date: s.published }))}</span>` : ''}
    </div>
    <h3>${esc(s.title)}</h3>
    ${s.video ? `<video class="sum-video" controls preload="metadata" playsinline${s.poster ? ` poster="${esc(s.poster)}"` : ''} src="${esc(videoUrl(s.video))}"></video>` : ''}
    <p class="sum-intro">${esc(s.intro || '')}</p>
    <div class="sum-meta">${s.videoLen ? `<span>${esc(tf('sumVideoLen', { len: s.videoLen }))}</span>` : ''}<span>${t('sumEvents')} · ${events.length}</span></div>
    <button type="button" class="btn ghost small sum-toggle" aria-expanded="false">${t('sumExpand')}</button>
    <div class="sum-full" hidden>
      <div class="article-body">${paras.map(p => `<p>${esc(p)}</p>`).join('')}</div>
      ${events.length ? `<h4 class="sum-events-title">${t('sumEvents')}</h4>
      <ol class="sum-events">${events.map(ev => `<li>
        <div class="sum-ev-head">${esc(ev.headline || '')}</div>
        <p>${esc(ev.detail || '')}</p>
        <div class="n-meta">${[ev.source ? `<b>${esc(ev.source)}</b>` : '', esc(ev.date || '')].filter(Boolean).join(' · ')}</div>
      </li>`).join('')}</ol>` : ''}
    </div>
  </article>`;
}
function summariesSectionHtml() {
  const all = newsSummaries();
  if (!all.length) return '';
  const periods = ['weekly', 'monthly'].filter(p => all.some(s => s.period === p));
  if (!periods.includes(sumPeriod)) sumPeriod = periods[0];
  const items = all.filter(s => s.period === sumPeriod);
  return `<section class="section sum-section">
    <div class="sum-bar">
      <h2>${t('sumTitle')}</h2>
      ${periods.length > 1 ? `<div class="chip-row" id="sum-periods">${periods.map(p =>
        `<button type="button" class="chip${p === sumPeriod ? ' on' : ''}" data-period="${p}">${p === 'weekly' ? t('sumWeekly') : t('sumMonthly')}</button>`).join('')}</div>` : ''}
    </div>
    <div class="sum-grid" id="sum-grid">${items.map(summaryCardHtml).join('')}</div>
  </section>`;
}
function bindSummaries() {
  const grid = $('#sum-grid');
  if (!grid) return;
  const bindCards = () => {
    $$('.sum-toggle', grid).forEach(btn => btn.addEventListener('click', () => {
      const full = btn.parentElement.querySelector('.sum-full');
      if (!full) return;
      const open = full.hidden;
      full.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? t('sumCollapse') : t('sumExpand');
    }));
  };
  bindCards();
  $$('#sum-periods .chip').forEach(ch => ch.addEventListener('click', () => {
    sumPeriod = ch.dataset.period || 'weekly';
    $$('#sum-periods .chip').forEach(x => x.classList.toggle('on', x === ch));
    grid.innerHTML = newsSummaries().filter(s => s.period === sumPeriod).map(summaryCardHtml).join('');
    bindCards();
  }));
}
function viewNews(params) {
  const timeParam = (params && params.get('time')) || '';
  newsFilter = { src: (params && params.get('src')) || '', cat: (params && params.get('cat')) || '', q: (params && params.get('q')) || '', time: NEWS_TIME_VALUES.includes(timeParam) ? timeParam : '', tag: (params && params.get('tag')) || '' };
  newsAll = D.news;
  newsCloud = [];
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('news')}</div>
      <h1>${t('news')}</h1><p class="sub" id="news-sub">${tf('newsSub', { date: esc(fmtAt(D.newsGenerated) || D.newsGenerated) })}</p></div>
    ${summariesSectionHtml()}
    <div class="news-filters">
      <div class="news-search"><input type="search" id="news-q" placeholder="${esc(t('newsSearchPh'))}" value="${esc(newsFilter.q)}" autocomplete="off"><button type="button" class="news-clear" id="news-q-clear" aria-label="${esc(t('newsSearchClear'))}" title="${esc(t('newsSearchClear'))}">×</button></div>
      <div class="filter-row"><span class="filter-label">${t('filterSource')}</span><div class="chip-row" id="filter-src"></div></div>
      <div class="filter-row"><span class="filter-label">${t('filterCat')}</span><div class="chip-row" id="filter-cat"></div></div>
      <div class="filter-row"><span class="filter-label">${t('filterTime')}</span><div class="chip-row" id="filter-time"></div></div>
      <div class="filter-row"><span class="filter-label">${t('filterTopic')}</span><div class="chip-row" id="filter-tag"></div></div>
    </div>
    <div class="news-list"></div>
  </div>`;
  renderNewsFilters();
  renderNewsList();
  bindSummaries();
  // 搜索框：输入即实时过滤；清空按钮清空并恢复列表（搜索框不参与筛选栏重渲染，输入不丢焦点）
  const qInput = $('#news-q');
  if (qInput) {
    qInput.addEventListener('input', () => {
      newsFilter.q = qInput.value.trim();
      syncNewsHash(); renderNewsList();
    });
    const qClear = $('#news-q-clear');
    if (qClear) qClear.addEventListener('click', () => {
      qInput.value = '';
      newsFilter.q = '';
      syncNewsHash(); renderNewsList();
      qInput.focus();
    });
  }
  // 已接通时从云端拉最新新闻（云端在前、本地快照去重补后），失败则保留快照
  if (cloud.enabled()) {
    cloud.loadNews().then(fresh => {
      if (!fresh || !document.querySelector('.news-list') || location.hash.replace(/^#\/?/, '').split('?')[0] !== 'news') return;
      cloudNews = fresh;
      newsCloud = fresh;
      const seen = new Set(fresh.map(n => n.id));
      const seenUrl = new Set(fresh.map(n => n.url).filter(Boolean));
      newsAll = fresh.concat(D.news.filter(n => !seen.has(String(n.id)) && !(n.url && seenUrl.has(n.url))));
      renderNewsFilters();
      renderNewsList();
    }).catch(() => {});
  }
}
async function viewNewsDetail(id) {
  let n = D.news.find(x => x.id === id) || cloudNews.find(x => x.id === id);
  // 静态快照只有摘要：同一篇文章云端有全文时优先用云端那条（按 URL 匹配）。
  const byUrl = u => u && cloudNews.find(x => x.url && x.url === u);
  if (n && !n.content && !n.content_zh) {
    const better = byUrl(n.url);
    if (better) n = better;
  }
  if ((!n || (!n.content && !n.content_zh)) && cloud.enabled()) {
    // 先用本地快照渲染（不白等云端），全文回来且仍在本页时再升级重渲染
    const local = n;
    cloud.loadNews().then(fresh => {
      if (!fresh) return;
      cloudNews = fresh;
      const better = cloudNews.find(x => x.id === id) || byUrl(local && local.url);
      if (better && (better.content || better.content_zh) && location.hash === '#/news/' + id) viewNewsDetail(id);
    }).catch(() => {});
    if (!n) {
      const fresh = await cloud.loadNews().catch(() => null);
      if (fresh && location.hash === '#/news/' + id) {
        cloudNews = fresh;
        n = cloudNews.find(x => x.id === id) || byUrl(n && n.url) || n;
      }
    }
  }
  // 云端加载期间用户已跳去别的页面：别把新闻详情盖到当前页上
  if (location.hash !== '#/news/' + id) return;
  if (!n) return viewNotFound();
  // 全文：英文源优先显示中文译文（content_zh），原文折叠在下方；中文源直接显示 content；
  // 老数据/本地快照没有全文时只显示摘要（"本页只含标题与摘要"那句提示已按要求删除）。
  const fullZh = n.content_zh || '';
  const fullEn = (n.content_lang === 'en' && n.content) ? n.content : '';
  const full = fullZh || n.content || '';
  // 分段：先按空行拆（新抓的文章自带 \n\n 段落，直接保留原文分段）；
  // 无断段的旧数据（IT之家 8 条是整串）按句末标点切句、每 3~4 句合成一段——
  // 只切分、不改写、不编造、不加小标题。
  const splitSentences = (text) => {
    const parts = text.split(/(?<=[。！？；][”’"'）】」』]*)|(?<=[.!?][”’"'）】」』]*)(?=\s+[A-Z0-9\u4e00-\u9fa5“"（(]|$)/).map(s => s.trim()).filter(Boolean);
    return parts.length >= 2 ? parts : null;
  };
  const groupSentences = (text) => {
    const sents = splitSentences(text);
    if (!sents) return [text];
    const out = [];
    for (let i = 0; i < sents.length; i += 3) {
      const g = sents.slice(i, i + 3);
      // 最后只剩一句时并入上一段，别留孤零零的一句
      if (i + 3 >= sents.length && g.length === 1 && out.length) out[out.length - 1] += g[0];
      else out.push(g.join(''));
    }
    return out;
  };
  const paras = s => {
    const blocks = s.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    if (blocks.length === 1) {
      const lines = blocks[0].split(/\n+/).map(x => x.trim()).filter(Boolean);
      if (lines.length > 1) return lines.map(p => `<p>${esc(p)}</p>`).join('');
      return groupSentences(blocks[0]).map(p => `<p>${esc(p)}</p>`).join('');
    }
    return blocks.map(p => `<p>${esc(p)}</p>`).join('');
  };
  const origTitle = newsOrigTitle(n);
  const showOrig = (fullZh && fullEn && fullEn !== fullZh) || (origTitle && origTitle !== newsTitle(n));
  app.innerHTML = `<div class="page news-detail">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/news">${t('news')}</a> / ${t('newsDetail')}</div>
      <h1 style="font-size:24px">${esc(newsTitle(n))}</h1>
      <p class="sub">${[n.source ? `<b>${esc(n.source)}</b>` : '', esc(fmtAt(n.published) || ''), esc(newsCatLabel(n))].filter(Boolean).join(' · ')}</p></div>
    ${n.image_url ? `<img class="news-hero" src="${esc(n.image_url)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
    <div class="article-body">${full ? paras(full) : `<p>${esc(n.summary || '')}</p>`}</div>
    ${showOrig ? `<details class="news-orig"><summary>${t('newsOrigTitle')}</summary>${origTitle && origTitle !== newsTitle(n) ? `<p class="news-orig-title">${esc(origTitle)}</p>` : ''}${fullEn && fullEn !== fullZh ? `<div class="article-body">${paras(fullEn)}</div>` : ''}</details>` : ''}
    <div class="news-source">
      ${n.url ? `<a class="btn" href="${esc(n.url)}" target="_blank" rel="noopener">${tf('readFull', { source: esc(n.source) || t('sourceFallback') })}</a>` : ''}
      <a class="btn ghost" href="#/news">${t('backToNews')}</a>
    </div>
    ${newsTagChips(n, true)}
    ${relatedNewsHtml(n)}
  </div>`;
}

/* ---------------- 我的学习 ---------------- */
function viewLearning() {
  const total = D.courses.length;
  const doneCount = D.courses.filter(c => store.done[c.id]).length;
  const pct = Math.round(doneCount / total * 100);
  const favCourses = D.courses.filter(c => isFav('course:' + c.id));
  const favRobots = [...D.robots, ...D.arms, ...(D.parts || [])].filter(r => isFav('robot:' + r.id));
  const scoreEntries = Object.entries(store.scores);
  const R = 34, CIRC = 2 * Math.PI * R;
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('learning')}</div><h1>${t('learning')}</h1><p class="sub">${cloud.user ? t('learningSubIn') : (cloud.enabled() ? t('learningSubGuest') : t('learningSubOff'))}</p></div>
    <div class="progress-ring">
      <svg class="ring" viewBox="0 0 84 84"><circle cx="42" cy="42" r="${R}" fill="none" stroke="#EFEAE0" stroke-width="8"/><circle cx="42" cy="42" r="${R}" fill="none" stroke="#0E7A5F" stroke-width="8" stroke-linecap="round" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC * (1 - pct / 100)}" transform="rotate(-90 42 42)"/><text x="42" y="48" text-anchor="middle">${pct}%</text></svg>
      <div><h2 style="font-size:18px;margin:0">${t('courseProgress')}</h2><p style="margin:4px 0 0;color:var(--ink-soft)">${tf('progressSummary', { done: doneCount, total, n: scoreEntries.length })}</p><a class="btn small" style="margin-top:10px" href="#/courses">${t('continueLearning')}</a></div>
    </div>
    <section class="section"><h2>${t('courseProgressTitle')}</h2>
      <div class="learn-list">${D.courses.map(c => {
        const sc = store.scores['course:' + c.id];
        return `<div class="learn-row"><img src="${esc(c.cover)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
        <div class="lr-main"><h3><a href="#/course/${c.id}" style="color:inherit">${esc(c.title)}</a></h3>
        <div class="lr-sub">${store.done[c.id] ? t('doneMark') : t('notDone')}${sc ? ` · ${tf('bestQuiz', { score: sc.score, total: sc.total })}` : ''}</div>
        <div class="lr-bar"><i style="width:${store.done[c.id] ? 100 : sc ? 50 : 0}%"></i></div></div>
        <a class="btn ghost small" href="#/course/${c.id}">${store.done[c.id] ? t('review') : t('learn')} →</a></div>`;
      }).join('')}</div>
    </section>
    <section class="section"><h2>${t('myFavs')}</h2>
      ${favCourses.length || favRobots.length ? `
        ${favCourses.length ? `<div class="grid">${favCourses.map(courseCard).join('')}</div>` : ''}
        ${favRobots.length ? `<div class="robot-grid" style="margin-top:12px">${favRobots.map(robotCard).join('')}</div>` : ''}`
      : `<p class="empty">${t('noFavs')}</p>`}
    </section>
  </div>`;
  bindFavButtons(app);
}

/* ---------------- 设置 ---------------- */
function viewSettings() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('settings')}</div><h1>${t('settings')}</h1><p class="sub">${t('settingsSub')}</p></div>
    <h2 class="settings-group">${t('setGroupAppearance')}</h2>
    <div class="settings-card"><h2>${t('themeTitle')}</h2>
      <div class="settings-row"><div><div class="s-label">${t('themeLabel')}</div><div class="s-desc">${t('themeDesc')}</div></div>
        <div class="fx-switch"><button type="button" data-theme="light" class="${(store.theme || 'light') === 'light' ? 'on' : ''}">${t('themeLight')}</button><button type="button" data-theme="dark" class="${store.theme === 'dark' ? 'on' : ''}">${t('themeDark')}</button><button type="button" data-theme="system" class="${store.theme === 'system' ? 'on' : ''}">${t('themeSystem')}</button></div></div>
    </div>
    <div class="settings-card"><h2>${t('uiLang')}</h2>
      <div class="settings-row"><div><div class="s-label">${t('uiLang')}</div><div class="s-desc">${t('uiLangDesc')}</div></div>
        <div class="lang-switch"><button type="button" data-lang="zh" class="${store.lang === 'zh' ? 'on' : ''}">中文</button><button type="button" data-lang="en" class="${store.lang === 'en' ? 'on' : ''}">English</button></div></div>
    </div>
    <div class="settings-card"><h2>${t('fxTitle')}</h2>
      <div class="settings-row"><div><div class="s-label">${t('fxLabel')}</div><div class="s-desc">${t('fxDesc')}</div></div>
        <div class="fx-switch"><button type="button" data-fx="full" class="${store.fx !== 'reduced' ? 'on' : ''}">${t('fxFull')}</button><button type="button" data-fx="reduced" class="${store.fx === 'reduced' ? 'on' : ''}">${t('fxReduced')}</button></div></div>
      <div class="settings-row"><div><div class="s-label">${t('welcomeLabel')}</div><div class="s-desc">${t('welcomeDesc')}</div></div>
        <div class="fx-switch"><button type="button" data-welcome="on" class="${store.noWelcome !== true ? 'on' : ''}">${t('switchOn')}</button><button type="button" data-welcome="off" class="${store.noWelcome === true ? 'on' : ''}">${t('switchOff')}</button></div></div>
    </div>
    <div class="settings-card"><h2>${t('fontTitle')}</h2>
      <div class="settings-row"><div><div class="s-label">${t('fontLabel')}</div><div class="s-desc">${t('fontDesc')}</div></div>
        <div class="fx-switch"><button type="button" data-fontsize="std" class="${(store.fontSize || 'std') === 'std' ? 'on' : ''}">${t('fontStd')}</button><button type="button" data-fontsize="large" class="${store.fontSize === 'large' ? 'on' : ''}">${t('fontLarge')}</button><button type="button" data-fontsize="xl" class="${store.fontSize === 'xl' ? 'on' : ''}">${t('fontXl')}</button></div></div>
    </div>
    <h2 class="settings-group">${t('setGroupViewer')}</h2>
    <div class="settings-card"><h2>${t('hlTitle')}</h2>
      <div class="settings-row"><div><div class="s-label">${t('hlLabel')}</div><div class="s-desc">${t('hlDesc')}</div></div>
        <div class="hl-swatches">${['#1A5C46', '#0891B2', '#D97706', '#E11D48', '#6D5DF6'].map(c => `<button type="button" class="hl-swatch${(store.hlColor || '#1A5C46').toUpperCase() === c ? ' on' : ''}" data-hl="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}<input type="color" id="hl-custom" class="hl-color-input" value="${esc(store.hlColor || '#1A5C46')}" aria-label="${t('hlCustom')}" title="${t('hlCustom')}"></div></div>
      <div class="settings-row"><div><div class="s-label">${t('hlStyleLabel')}</div><div class="s-desc">${t('hlStyleDesc')}</div></div>
        <div class="fx-switch"><button type="button" data-hlstyle="outline" class="${(store.hlStyle || 'outline') === 'outline' ? 'on' : ''}">${t('hlOutline')}</button><button type="button" data-hlstyle="glow" class="${store.hlStyle === 'glow' ? 'on' : ''}">${t('hlGlow')}</button></div></div>
    </div>
    <div class="settings-card"><h2>${t('rotateTitle')}</h2>
      <div class="settings-row"><div><div class="s-label">${t('rotateLabel')}</div><div class="s-desc">${t('rotateDesc')}</div></div>
        <div class="fx-switch"><button type="button" data-rotate="on" class="${store.autoRotate === true ? 'on' : ''}">${t('switchOn')}</button><button type="button" data-rotate="off" class="${store.autoRotate !== true ? 'on' : ''}">${t('switchOff')}</button></div></div>
      <div class="settings-row"><div><div class="s-label">${t('rotateSpeedLabel')}</div><div class="s-desc">${t('rotateSpeedDesc')}</div></div>
        <div class="fx-switch"><button type="button" data-speed="slow" class="${(store.rotateSpeed || 'mid') === 'slow' ? 'on' : ''}">${t('rotateSpeedSlow')}</button><button type="button" data-speed="mid" class="${(store.rotateSpeed || 'mid') === 'mid' ? 'on' : ''}">${t('rotateSpeedMid')}</button><button type="button" data-speed="fast" class="${(store.rotateSpeed || 'mid') === 'fast' ? 'on' : ''}">${t('rotateSpeedFast')}</button></div></div>
      <div class="settings-row"><div><div class="s-label">${t('explodeDefLabel')}</div><div class="s-desc">${t('explodeDefDesc')}</div></div>
        <div class="fx-switch"><button type="button" data-explode="0" class="${(store.explodeDefault || 0) === 0 ? 'on' : ''}">0%</button><button type="button" data-explode="50" class="${store.explodeDefault === 50 ? 'on' : ''}">50%</button><button type="button" data-explode="100" class="${store.explodeDefault === 100 ? 'on' : ''}">100%</button></div></div>
    </div>
    <h2 class="settings-group">${t('setGroupVideo')}</h2>
    <div class="settings-card"><h2>${t('videoTitle')}</h2>
      <div class="settings-row"><div><div class="s-label">${t('videoRateLabel')}</div><div class="s-desc">${t('videoRateDesc')}</div></div>
        <div class="fx-switch">${[0.75, 1, 1.25, 1.5].map(r => `<button type="button" data-rate="${r}" class="${(store.videoRate || 1) === r ? 'on' : ''}">${r}×</button>`).join('')}</div></div>
      <div class="settings-row"><div><div class="s-label">${t('videoMutedLabel')}</div><div class="s-desc">${t('videoMutedDesc')}</div></div>
        <div class="fx-switch"><button type="button" data-vmuted="on" class="${store.videoMuted === true ? 'on' : ''}">${t('switchOn')}</button><button type="button" data-vmuted="off" class="${store.videoMuted !== true ? 'on' : ''}">${t('switchOff')}</button></div></div>
    </div>
    <h2 class="settings-group">${t('setGroupData')}</h2>
    <div class="settings-card"><h2>${t('autoNextTitle')}</h2>
      <div class="settings-row"><div><div class="s-label">${t('autoNextLabel')}</div><div class="s-desc">${t('autoNextDesc')}</div></div>
        <div class="fx-switch"><button type="button" data-autonext="on" class="${store.autoNext === true ? 'on' : ''}">${t('switchOn')}</button><button type="button" data-autonext="off" class="${store.autoNext !== true ? 'on' : ''}">${t('switchOff')}</button></div></div>
    </div>
    <div class="settings-card"><h2>${t('localData')}</h2>
      <div class="settings-row"><div><div class="s-label">${t('exportLabel')}</div><div class="s-desc">${t('exportDesc')}</div></div><button type="button" class="btn ghost small" id="export-data">${t('exportJson')}</button></div>
      <div class="settings-row"><div><div class="s-label">${t('clearLabel')}</div><div class="s-desc">${t('clearDesc')}</div></div><button type="button" class="btn ghost small" id="clear-data">${t('clearBtn')}</button></div>
      <p class="s-desc" id="settings-status" style="margin-top:10px"></p>
    </div>
    <h2 class="settings-group">${t('setGroupAbout')}</h2>
    <div class="settings-card"><h2>${t('about')}</h2>
      <p style="font-size:15px;color:var(--ink-soft)">${t('about1')}</p>
      <p style="font-size:15px;color:var(--ink-soft)">${t('about2')}</p>
      <p style="font-size:15px;color:var(--ink-soft)">${t('about3')}</p>
    </div>
  </div>`;
  $$('[data-lang]', app).forEach(b => b.addEventListener('click', () => {
    store.lang = b.dataset.lang; saveStore(); applyLang();
    route(); // 立即按新语言重渲染本页，不用刷新
    $('#settings-status').textContent = t('langSwitched');
  }));
  $$('[data-fx]', app).forEach(b => b.addEventListener('click', () => {
    store.fx = b.dataset.fx; saveStore();
    document.body.classList.toggle('fx-reduced', store.fx === 'reduced');
    $$('[data-fx]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = t('fxSwitched');
  }));
  // 高亮颜色：点色块即存，当前选中打勾；三维课堂创建查看器时按它着色
  $$('[data-hl]', app).forEach(b => b.addEventListener('click', () => {
    store.hlColor = b.dataset.hl; saveStore();
    $$('[data-hl]', app).forEach(x => x.classList.toggle('on', x === b));
    const hc = $('#hl-custom'); if (hc) hc.value = b.dataset.hl;
    if (currentViewer) currentViewer.setHighlightColor(store.hlColor);
    $('#settings-status').textContent = t('hlSwitched');
  }));
  // 自由取色器：选任意颜色即存为 hlColor，色块无匹配时都不打勾
  const hlCustom = $('#hl-custom');
  if (hlCustom) hlCustom.addEventListener('input', () => {
    store.hlColor = hlCustom.value.toUpperCase(); saveStore();
    $$('[data-hl]', app).forEach(x => x.classList.toggle('on', x.dataset.hl.toUpperCase() === store.hlColor));
    if (currentViewer) currentViewer.setHighlightColor(store.hlColor);
    $('#settings-status').textContent = t('hlSwitched');
  });
  // 高亮样式：轮廓 / 整体发光，默认轮廓；当前查看器立即重绘
  $$('[data-hlstyle]', app).forEach(b => b.addEventListener('click', () => {
    store.hlStyle = b.dataset.hlstyle; saveStore();
    $$('[data-hlstyle]', app).forEach(x => x.classList.toggle('on', x === b));
    if (currentViewer) currentViewer.setHighlightStyle(store.hlStyle);
    $('#settings-status').textContent = t('hlStyleSwitched');
  }));
  // 正文字号：给根元素加 class，全站立即缩放
  $$('[data-fontsize]', app).forEach(b => b.addEventListener('click', () => {
    store.fontSize = b.dataset.fontsize; saveStore(); applyFontSize();
    $$('[data-fontsize]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = t('fontSwitched');
  }));
  // 三维课堂自动旋转默认态
  $$('[data-rotate]', app).forEach(b => b.addEventListener('click', () => {
    store.autoRotate = b.dataset.rotate === 'on'; saveStore();
    $$('[data-rotate]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = t('rotateSwitched');
  }));
  // 标记已学完后自动进入下一课
  $$('[data-autonext]', app).forEach(b => b.addEventListener('click', () => {
    store.autoNext = b.dataset.autonext === 'on'; saveStore();
    $$('[data-autonext]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = t('autoNextSwitched');
  }));
  // 主题：点即存、立即全站生效
  $$('[data-theme]', app).forEach(b => b.addEventListener('click', () => {
    store.theme = b.dataset.theme; saveStore(); applyTheme();
    $$('[data-theme]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = t('themeSwitched');
  }));
  // 欢迎动画：关掉后写 sessionStorage 标志，本会话不再播；再打开则清标志重播
  $$('[data-welcome]', app).forEach(b => b.addEventListener('click', () => {
    store.noWelcome = b.dataset.welcome === 'off'; saveStore();
    try {
      if (store.noWelcome) sessionStorage.setItem('eihk-welcome-v1', '1');
      else sessionStorage.removeItem('eihk-welcome-v1');
    } catch (e) {}
    $$('[data-welcome]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = t('welcomeSwitched');
  }));
  // 三维课堂自动旋转速度：当前查看器（如在课堂页）立即重设
  $$('[data-speed]', app).forEach(b => b.addEventListener('click', () => {
    store.rotateSpeed = b.dataset.speed; saveStore();
    if (currentViewer) applyRotateSpeed(currentViewer);
    $$('[data-speed]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = t('rotateSpeedSwitched');
  }));
  // 默认爆炸程度：下次打开三维课堂时生效
  $$('[data-explode]', app).forEach(b => b.addEventListener('click', () => {
    store.explodeDefault = Number(b.dataset.explode); saveStore();
    $$('[data-explode]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = t('explodeDefSwitched');
  }));
  // 视频默认倍速 / 默认静音：下次打开视频时生效
  $$('[data-rate]', app).forEach(b => b.addEventListener('click', () => {
    store.videoRate = Number(b.dataset.rate); saveStore();
    $$('[data-rate]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = t('videoRateSwitched');
  }));
  $$('[data-vmuted]', app).forEach(b => b.addEventListener('click', () => {
    store.videoMuted = b.dataset.vmuted === 'on'; saveStore();
    $$('[data-vmuted]', app).forEach(x => x.classList.toggle('on', x === b));
    $('#settings-status').textContent = t('videoMutedSwitched');
  }));
  $('#export-data').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'eihk-learning-data.json'; a.click();
    URL.revokeObjectURL(a.href);
    $('#settings-status').textContent = t('exported');
  });
  $('#clear-data').addEventListener('click', () => {
    if (!confirm(t('confirmClear'))) return;
    // 只清学习记录（进度/收藏/测验）；界面偏好（语言、动效、高亮色、高亮样式、字号、自动旋转、自动下一课、主题、欢迎动画、旋转速度、默认爆炸程度、视频倍速与静音）保留
    store = { done: {}, fav: {}, scores: {}, lang: store.lang, fx: store.fx, hlColor: store.hlColor || '#1A5C46', hlStyle: store.hlStyle || 'outline', fontSize: store.fontSize || 'std', autoRotate: !!store.autoRotate, autoNext: !!store.autoNext, theme: store.theme || 'light', noWelcome: !!store.noWelcome, rotateSpeed: store.rotateSpeed || 'mid', explodeDefault: [0, 50, 100].includes(Number(store.explodeDefault)) ? Number(store.explodeDefault) : 0, videoRate: [0.75, 1, 1.25, 1.5].includes(Number(store.videoRate)) ? Number(store.videoRate) : 1, videoMuted: !!store.videoMuted };
    saveStore();
    $('#settings-status').textContent = t('cleared');
  });
}

/* ---------------- 我的账号（真实账号：Supabase Auth） ---------------- */
const ETHNIC_GROUPS = ['汉族', '蒙古族', '回族', '藏族', '维吾尔族', '苗族', '彝族', '壮族', '布依族', '朝鲜族', '满族', '侗族', '瑶族', '白族', '土家族', '哈尼族', '哈萨克族', '傣族', '黎族', '傈僳族', '佤族', '畲族', '高山族', '拉祜族', '水族', '东乡族', '纳西族', '景颇族', '柯尔克孜族', '土族', '达斡尔族', '仫佬族', '羌族', '布朗族', '撒拉族', '毛南族', '仡佬族', '锡伯族', '阿昌族', '普米族', '塔吉克族', '怒族', '乌孜别克族', '俄罗斯族', '鄂温克族', '德昂族', '保安族', '裕固族', '京族', '塔塔尔族', '独龙族', '鄂伦春族', '赫哲族', '门巴族', '珞巴族', '基诺族', '其他'];
/* 账号错误文案：按当前界面语言返回中文或英文 */
const authErr = (m) => {
  const s = String(m || '');
  const en = store.lang === 'en';
  if (/Invalid login credentials/i.test(s)) return en ? 'Wrong email or password, or the account has not been activated via the verification email yet.' : '邮箱或密码不对，或账号还没点验证邮件激活。';
  if (/User already registered|already registered/i.test(s)) return en ? 'This email is already registered — please sign in.' : '这个邮箱已注册，请直接登录。';
  if (/Email not confirmed/i.test(s)) return en ? 'Please click the activation link in the verification email first, then sign in.' : '请先点验证邮件里的链接激活账号，再登录。';
  if (/Password should be at least/i.test(s)) return en ? 'Password must be at least 6 characters.' : '密码至少 6 位。';
  if (/Unable to validate email|invalid email/i.test(s)) return en ? 'That email address looks invalid — please check it.' : '邮箱格式不对，请检查。';
  if (/rate limit|too many requests/i.test(s)) return en ? 'Too many attempts — please try again later.' : '尝试太频繁了，请稍后再试。';
  return s || (en ? 'Something went wrong — please try again later.' : '操作失败，请稍后再试。');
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
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('account')}</div><h1>${t('account')}</h1><p class="sub">${t('accountOfflineSub')}</p></div>
    <div class="settings-card">
      <h2>${t('loginNotOpen')}</h2>
      <p style="font-size:15px;color:var(--ink-soft)">${t('accountOffline1')}</p>
      <p style="font-size:15px;color:var(--ink-soft)">${t('accountOffline2')}</p>
      <p style="font-size:15px;color:var(--ink-soft)">${t('accountOffline3')}<a href="#/learning">${t('learning')}</a>${store.lang === 'en' ? '.' : '。'}</p>
      <a class="btn" href="#/courses">${t('goLearn')}</a>
    </div>
  </div>`;
    return;
  }
  if (!cloud.user) { renderAuthForms(); return; }
  renderProfile();
}
function renderAuthForms() {
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('account')}</div><h1>${t('account')}</h1><p class="sub">${t('authSub')}</p></div>
    <div class="settings-card">
      <h2>${t('loginSignup')}</h2>
      <p style="font-size:15px;color:var(--ink-soft)">${t('authNote')}</p>
      <div class="auth-tabs" role="tablist">
        <button type="button" class="auth-tab on" data-auth-tab="login">${t('login')}</button>
        <button type="button" class="auth-tab" data-auth-tab="signup">${t('signup')}</button>
      </div>
      <form id="auth-form" class="auth-form">
        <div class="field" id="field-name" hidden><label for="auth-name">${t('nickname')}</label><input type="text" id="auth-name" maxlength="30" placeholder="${t('nicknamePh')}" autocomplete="nickname"></div>
        <div class="field"><label for="auth-email">${t('email')}</label><input type="email" id="auth-email" required placeholder="${t('emailPh')}" autocomplete="email"></div>
        <div class="field"><label for="auth-pass">${t('password')}</label><input type="password" id="auth-pass" required minlength="6" placeholder="${t('min6')}" autocomplete="current-password"></div>
        <div id="turnstile-box"></div>
        <button class="btn" type="submit" id="auth-submit">${t('login')}</button>
        <p class="search-meta"><a href="#" id="auth-forgot">${t('forgotPass')}</a></p>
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
    $('#auth-submit').textContent = mode === 'signup' ? t('signup') : t('login');
    $('#auth-pass').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    msg.textContent = '';
  }));
  mountTurnstile($('#turnstile-box'));
  $('#auth-forgot').addEventListener('click', async (e) => {
    e.preventDefault();
    const email = $('#auth-email').value.trim();
    if (!email) { msg.textContent = t('fillEmailFirst'); return; }
    const r = await cloud.resetPassword(email);
    msg.textContent = r.error ? t('sendFailed') + authErr(r.error) : tf('resetSent', { email });
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#auth-email').value.trim();
    const pass = $('#auth-pass').value;
    const name = $('#auth-name').value.trim();
    const btn = $('#auth-submit');
    if (pass.length < 6) { msg.textContent = t('passMin6'); return; }
    btn.disabled = true;
    btn.textContent = mode === 'signup' ? t('signingUp') : t('signingIn');
    const token = turnstileToken || undefined;
    const r = mode === 'signup'
      ? await cloud.signUp(email, pass, name, token)
      : await cloud.signIn(email, pass, token);
    btn.disabled = false;
    btn.textContent = mode === 'signup' ? t('signup') : t('login');
    if (r.error) { msg.textContent = authErr(r.error); return; }
    if (mode === 'signup' && r.needsConfirm) {
      msg.textContent = tf('signupOk', { email });
      return;
    }
    msg.textContent = t('loginOk');
  });
}
async function renderProfile() {
  const u = cloud.user;
  const profile = await cloud.getProfile();
  const p = profile || {};
  const lastSync = cloud.lastSyncAt ? new Date(cloud.lastSyncAt) : null;
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('account')}</div><h1>${t('account')}</h1><p class="sub">${tf('loggedInAs', { email: esc(u.email || '') })}${p.is_admin ? ' · ' + t('admin') : ''}</p></div>
    <div class="settings-card">
      <h2>${t('myProfile')}</h2>
      <form id="profile-form" class="auth-form">
        <div class="field"><label for="pf-name">${t('nicknameLabel')}</label><input type="text" id="pf-name" maxlength="30" value="${esc(p.display_name || '')}" placeholder="${t('nicknameLabelPh')}"></div>
        <div class="field"><label for="pf-phone">${t('phoneLabel')}</label><input type="tel" id="pf-phone" maxlength="20" value="${esc(p.phone || '')}" placeholder="${t('phonePh')}"></div>
        <div class="field"><label for="pf-birthday">${t('birthday')}</label><input type="date" id="pf-birthday" value="${esc(p.birthday || '')}"></div>
        <div class="field"><label for="pf-gender">${t('gender')}</label><select id="pf-gender">
          ${[['', 'genderNotSet'], ['男', 'genderMale'], ['女', 'genderFemale'], ['其他', 'genderOther'], ['不愿透露', 'genderPrivate']].map(([v, k]) => `<option value="${v}"${p.gender === v ? ' selected' : ''}>${t(k)}</option>`).join('')}
        </select></div>
        <div class="field"><label for="pf-ethnicity">${t('ethnicity')}</label><input type="text" id="pf-ethnicity" list="ethnic-list" maxlength="20" value="${esc(p.ethnicity || '')}" placeholder="${t('ethnicityPh')}">
        <datalist id="ethnic-list">${ETHNIC_GROUPS.map(g => `<option value="${g}">`).join('')}</datalist></div>
        <div class="field"><label for="pf-bio">${t('bio')}</label><textarea id="pf-bio" rows="2" maxlength="200" placeholder="${t('bioPh')}">${esc(p.bio || '')}</textarea></div>
        <button class="btn" type="submit" id="pf-save">${t('saveProfile')}</button>
        <p class="search-meta" id="pf-msg"></p>
      </form>
      <div class="detail-actions"><button type="button" class="btn ghost" id="logout-btn">${t('logout')}</button></div>
    </div>
    <div class="settings-card"><h2>${t('cloudSync')}</h2>
      <p style="font-size:15px;color:var(--ink-soft)">${t('cloudSync1')}${lastSync ? t('cloudSyncLast') + lastSync.toLocaleString(store.lang === 'en' ? 'en-US' : 'zh-CN') + (store.lang === 'en' ? '.' : '。') : t('cloudSyncOnce')}</p>
      <p style="font-size:15px;color:var(--ink-soft)">${t('cloudSync2')}</p>
      <a class="btn ghost" href="#/learning">${t('seeLearning')}</a>
    </div>
  </div>`;
  $('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#pf-save');
    const msg = $('#pf-msg');
    btn.disabled = true; btn.textContent = t('saving');
    const r = await cloud.updateProfile({
      display_name: $('#pf-name').value.trim() || null,
      phone: $('#pf-phone').value.trim() || null,
      birthday: $('#pf-birthday').value || null,
      gender: $('#pf-gender').value || null,
      ethnicity: $('#pf-ethnicity').value.trim() || null,
      bio: $('#pf-bio').value.trim() || null
    });
    btn.disabled = false; btn.textContent = t('saveProfile');
    msg.textContent = r.error ? t('saveFailed') + authErr(r.error) : t('saved');
    if (!r.error) applyLang();
  });
  $('#logout-btn').addEventListener('click', async () => { await cloud.signOut(); });
}

/* ---------------- 全局搜索 ---------------- */
/* ---------------- 术语词典 ---------------- */
function glossaryTermCard(tm) {
  const cat = (window.GLOSSARY ? GLOSSARY.categories.find(c => c.id === tm.cat) : null);
  const catName = cat ? (isEn() ? cat.en : cat.name) : '';
  return `<a class="glossary-card" href="#/glossary/${esc(tm.id)}">
    <div class="g-top"><h3>${esc(tm.t)}</h3>${catName ? `<span class="tag">${esc(catName)}</span>` : ''}</div>
    <div class="g-en">${esc(tm.en)}</div>
    <p class="g-def">${esc(tm.def)}</p>
  </a>`;
}
function viewGlossary(params) {
  const G = window.GLOSSARY || { categories: [], terms: [] };
  const q0 = (params.get('q') || '').trim();
  const cat0 = params.get('cat') || 'all';
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('glossary')}</div>
      <h1>${t('glossary')}</h1><p class="sub">${t('glossarySub')}</p>
      <p class="search-meta">${tf('glossaryTerms', { n: G.terms.length })}</p></div>
    <div class="glossary-search"><input id="glossary-search" type="search" placeholder="${esc(t('glossarySearchPh'))}" value="${esc(q0)}" aria-label="${esc(t('glossarySearchPh'))}"></div>
    <div class="chip-row" id="glossary-chips">
      <button type="button" class="chip${cat0 === 'all' ? ' on' : ''}" data-cat="all">${t('glossaryAll')}</button>
      ${G.categories.map(c => `<button type="button" class="chip${cat0 === c.id ? ' on' : ''}" data-cat="${esc(c.id)}">${esc(isEn() ? c.en : c.name)}</button>`).join('')}
    </div>
    <div class="glossary-grid" id="glossary-grid"></div>
    <p class="empty" id="glossary-empty" style="display:none">${t('glossaryEmpty')}</p>
  </div>`;
  const grid = $('#glossary-grid'), empty = $('#glossary-empty'), input = $('#glossary-search');
  let cat = cat0;
  const render = () => {
    const ql = input.value.trim().toLowerCase();
    const list = G.terms.filter(tm => (cat === 'all' || tm.cat === cat) && (!ql || (tm.t + tm.en + tm.def + (tm.detail||'') + (tm.example||'')).toLowerCase().includes(ql)));
    grid.innerHTML = list.map(glossaryTermCard).join('');
    empty.style.display = list.length ? 'none' : '';
  };
  input.addEventListener('input', render);
  $$('#glossary-chips .chip').forEach(ch => ch.addEventListener('click', () => {
    $$('#glossary-chips .chip').forEach(x => x.classList.remove('on'));
    ch.classList.add('on'); cat = ch.dataset.cat; render();
  }));
  render();
}
function viewGlossaryDetail(id) {
  const G = window.GLOSSARY || { categories: [], terms: [] };
  const tm = G.terms.find(x => x.id === id);
  if (!tm) return viewNotFound();
  const cat = G.categories.find(c => c.id === tm.cat);
  const relCourses = (tm.rel || []).filter(r => D.courses.some(c => c.id === r));
  const relSpecial = (tm.rel || []).filter(r => r === 'dc' || r === 'reducers');
  const relTerms = (tm.see || []).map(s => G.terms.find(x => x.id === s)).filter(Boolean);
  const courseLink = (r) => {
    const c = D.courses.find(x => x.id === r);
    return c ? `<a class="chip" href="#/course/${esc(c.id)}">${esc(isEn() ? c.en : c.title)}</a>` : '';
  };
  const specialLink = (r) => r === 'dc' ? `<a class="chip" href="#/dc">${t('dcTitle')}</a>` : `<a class="chip" href="#/reducers">${t('jointModuleTitle')}</a>`;
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / <a href="#/glossary">${t('glossary')}</a> / ${esc(tm.t)}</div>
      <h1>${esc(tm.t)}</h1><div class="g-en">${esc(tm.en)}</div></div>
    <p class="g-detail-def">${esc(tm.def)}</p>
    <p class="g-meta"><span class="tag">${esc(cat ? (isEn() ? cat.en : cat.name) : '')}</span></p>
    ${tm.media && tm.media.image ? `<figure class="g-figure"><img src="${esc(tm.media.image)}" alt="${esc(tm.t)}" loading="lazy"></figure>` : ''}
    ${tm.detail ? `<section class="section g-block"><h2>${t('glossaryDetail')}</h2><p class="g-detail-text">${esc(tm.detail)}</p></section>` : ''}
    ${tm.example ? `<section class="section g-block"><h2>${t('glossaryExample')}</h2><div class="g-example">${esc(tm.example)}</div></section>` : ''}
    ${tm.media && tm.media.video ? `<section class="section g-block"><h2>${t('glossaryVideo')}</h2><video class="g-video" controls preload="none" ${tm.media.image ? `poster="${esc(tm.media.image)}"` : ''} src="${esc(tm.media.video)}"></video></section>` : ''}
    ${relCourses.length || relSpecial.length ? `<section class="section"><h2>${t('glossaryRelated')}</h2><div class="chip-row">${relCourses.map(courseLink).join('')}${relSpecial.map(specialLink).join('')}</div></section>` : ''}
    ${relTerms.length ? `<section class="section"><h2>${t('glossaryRelatedTerms')}</h2><div class="chip-row">${relTerms.map(x => `<a class="chip" href="#/glossary/${esc(x.id)}">${esc(x.t)}</a>`).join('')}</div></section>` : ''}
    <a class="btn ghost" href="#/glossary">${t('backToGlossary')}</a>
  </div>`;
}

function viewSearch(q) {
  q = (q || '').trim();
  const ql = q.toLowerCase();
  const results = { courses: [], robots: [], ai: [], articles: [], news: [], glossary: [] };
  if (ql) {
    results.courses = D.courses.filter(c => (c.title + c.intro + c.en + c.category).toLowerCase().includes(ql));
    results.robots = [...D.robots, ...D.arms, ...(D.parts || [])].filter(r => (r.name + r.company + (r.companyShort || '')).toLowerCase().includes(ql));
    results.ai = D.aiCards.filter(a => (a.name + a.vendor + a.intro + a.kind).toLowerCase().includes(ql));
    results.articles = D.articles.filter(a => (a.title + a.body).toLowerCase().includes(ql));
    results.news = D.news.filter(n => (n.title + (n.title_zh || '') + (n.summary || '')).toLowerCase().includes(ql));
    results.glossary = (window.GLOSSARY ? GLOSSARY.terms : []).filter(tm => (tm.t + tm.en + tm.def + (tm.detail||'') + (tm.example||'')).toLowerCase().includes(ql));
  }
  const total = Object.values(results).reduce((s, a) => s + a.length, 0);
  app.innerHTML = `<div class="page">
    <div class="page-head"><div class="crumb"><a href="#/">${t('home')}</a> / ${t('searchCrumb')}</div>
      <h1>${tf('searchTitle', { q: esc(q) })}</h1><p class="search-meta">${ql ? tf('searchFound', { total }) : t('searchHint')}</p></div>
    ${total === 0 && ql ? `<p class="empty">${t('searchEmpty')}</p>` : ''}
    ${results.courses.length ? `<section class="section"><h2>${t('courses')}</h2><div class="grid">${results.courses.map(courseCard).join('')}</div></section>` : ''}
    ${results.robots.length ? `<section class="section"><h2>${t('robots')}</h2><div class="robot-grid">${results.robots.map(robotCard).join('')}</div></section>` : ''}
    ${results.ai.length ? `<section class="section"><h2>${t('ai')}</h2><div class="ai-grid">${results.ai.map(a => `<a class="ai-card" href="#/ai/${esc(a.id)}"><span class="ai-icon" style="background:${esc(a.color)}">${a.icon ? `<img src="${esc(a.icon)}" alt="">` : esc(a.mono || a.name.slice(0, 2))}</span><span><h3>${esc(a.name)}</h3><span class="ai-vendor">${esc(a.vendor)} · ${esc(aiKindLabel(a))}</span><p>${esc(a.intro)}</p></span></a>`).join('')}</div></section>` : ''}
    ${results.articles.length ? `<section class="section"><h2>${t('industryArticles')}</h2><div class="article-list">${results.articles.map(a => `<a class="article-item" href="#/article/${esc(a.id)}"><h3>${esc(a.title)}</h3></a>`).join('')}</div></section>` : ''}
    ${results.news.length ? `<section class="section"><h2>${t('news')}</h2><div class="news-list">${results.news.map(n => `<a class="news-item" href="#/news/${esc(n.id)}"><h3>${esc(newsTitle(n))}</h3><p>${esc(n.summary || '')}</p></a>`).join('')}</div></section>` : ''}
    ${results.glossary.length ? `<section class="section"><h2>${t('glossary')}</h2><div class="glossary-grid">${results.glossary.map(glossaryTermCard).join('')}</div></section>` : ''}
  </div>`;
  bindFavButtons(app);
}


/* ---------------- 编程实验室 ---------------- */
function viewLab() {
  app.innerHTML = '<div class="page"><p class="sub" style="padding:28px 0">编程实验室加载中…</p></div>';
  const start = () => { if (window.initLab) window.initLab(app); };
  if (window.initLab) { start(); return; }
  const s = document.createElement('script');
  s.src = 'js/lab.js?v=20261229lab2';
  s.onload = start;
  s.onerror = () => { app.innerHTML = '<div class="page"><p class="sub" style="padding:28px 0">编程实验室加载失败，请刷新重试。</p></div>'; };
  document.head.appendChild(s);
}

function viewNotFound() {
  app.innerHTML = `<div class="page"><div class="page-head"><h1>${t('notFound')}</h1><p class="sub">${t('notFoundSub')}</p></div><a class="btn" href="#/">${t('goHome')}</a></div>`;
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
if (store.fx === 'reduced' || fxReduced()) document.body.classList.add('fx-reduced');
applyFontSize(); // 正文字号：启动即按保存的设置缩放
applyTheme(); // 主题：首次路由渲染前按保存的设置定 data-theme，防闪烁
// 欢迎动画开关：关掉后先写 sessionStorage 标志，runWelcome 直接跳过
if (store.noWelcome === true) { try { sessionStorage.setItem('eihk-welcome-v1', '1'); } catch (e) {} }
// 先渲染首页（不等云端会话，避免首屏白 4–5 秒）；欢迎动画盖在上面播，内容在下面照常渲染
runWelcome();
route();
window.__appReady = true;
window.__heroAt = Math.round(performance.now() - (window.__t0 || 0));
// 会话在后台恢复：接通后刷新顶栏文案；验证回跳改了 hash 时重路由到账号页
cloud.init().then(() => {
  applyLang();
  const h = location.hash;
  if (h === '#/account' || h.startsWith('#/account')) route();
}).catch(() => {});
cloud.onAuthChange(() => {
  applyLang();
  const h = location.hash;
  if (h === '#/account' || h.startsWith('#/account') || h === '#/learning' || h.startsWith('#/learning')) route();
});
