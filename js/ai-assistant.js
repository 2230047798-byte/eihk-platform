/**
 * js/ai-assistant.js — 小具 · 平台助手前端组件（自包含）
 *
 * 集成方式：在 index.html 里加一行
 *   <script defer src="js/ai-assistant.js?v=YYYYMMDD"></script>
 * 它自己注入样式和 DOM（右下角悬浮按钮 + 聊天面板），不依赖 app.js。
 * 请求 POST /api/chat（functions/api/chat.js），历史只存内存。
 * 主动接待：进站约 1.5 秒主动打招呼（每天一次），切板块给贴合当前页的
 * 接待提示（每板块每天一次）；打招呼/提示全是本地文案，不调接口省额度。
 * 关掉接待气泡后本次访问不再主动弹；"别再主动弹出"记 localStorage 永久关。
 * 语音交互：麦克风语音输入（Web Speech API）+ 回复语音播报
 * + 「语音聊天」连续对话（说完自动发、回复自动读、读完自动听下一句）
 * + 「语音唤醒」开关：喊「小具小具」应答进连续对话（只在本机匹配唤醒词，
 *   不上传其他内容；页面开着才有效）。
 * 播报自然度：语音模式优先云端神经语音（/api/tts，晓晓音色），失败回退
 * speechSynthesis（整段预排队连贯朗读，不再逐句断读）。
 * 不支持语音识别的浏览器麦克风置灰并明示，不假装能用。
 * 动手能力：本地意图（打开/去看/带我去+机器人/课程/板块名、对比两款、
 * 站内搜索、打开测验）用 window.SITE_DATA 直接匹配导航，不等模型；
 * 匹配不到才走 /api/chat，服务端返回 action 时同样执行跳转。
 * 跳转后小具面板保持打开，语音模式继续聊。
 * 粒子音波：语音聊天时面板中央数千细小粒子组成球面波纹，
 * 随真实音频频谱分频段细腻起伏（AnalyserNode），单色冰蓝微光、
 * 阻尼平滑、克制高级；无麦克风权限合成频谱呼吸降级。文字界面同步
 * 科幻化：网格背景 + 气泡描边发光。
 * 本地测试可预先设置 window.EIHK_AI_ENDPOINT 指向 stub 接口。
 */
(function () {
  'use strict';
  if (window.__eihkAiAssistantMounted) return;
  window.__eihkAiAssistantMounted = true;

  var ENDPOINT = window.EIHK_AI_ENDPOINT || '/api/chat';
  var TTS_ENDPOINT = window.EIHK_TTS_ENDPOINT || '/api/tts';
  var TYPE_LABEL = { course: '课程', part: '零部件', robot: '机器人', ai: 'AI 大模型', term: '术语', news: '新闻' };
  var PROVIDER_LABEL = { gemini: '由 Gemini 回答', doubao: '由豆包回答' };
  var QUICK_QUESTIONS = [
    '谐波减速器和 RV 有什么区别？',
    '我想学人形机器人，从哪开始？',
    '宇树 G1 和乐聚夸父有什么不同？',
    '考考我，出道题',
  ];

  /* ---------------- 样式（沿用平台 CSS 变量，深浅色自动适配） ---------------- */
  var css = [
    '.eihk-ai-fab{position:fixed;right:18px;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:9000;display:flex;align-items:center;gap:8px;padding:11px 18px 11px 14px;border:none;border-radius:999px;cursor:pointer;font-family:var(--font,system-ui,sans-serif);font-size:15px;font-weight:600;color:#fff;background:linear-gradient(135deg,var(--accent,#0B7C9C),var(--accent-2,#6D5DF6));box-shadow:var(--shadow-glow,0 8px 28px rgba(34,211,238,.35));transition:transform .18s ease,box-shadow .18s ease}',
    '.eihk-ai-fab:hover{transform:translateY(-2px)}',
    '.eihk-ai-fab svg{width:22px;height:22px;flex:none}',
    '.eihk-ai-panel{position:fixed;right:18px;bottom:calc(78px + env(safe-area-inset-bottom,0px));z-index:9001;width:min(400px,calc(100vw - 24px));height:min(600px,calc(100dvh - 110px));display:flex;flex-direction:column;background:var(--card,#fff);color:var(--ink,#0E1B26);border:1px solid var(--line,#D6E0E8);border-radius:18px;box-shadow:var(--shadow-lg,0 14px 34px rgba(7,18,36,.25));overflow:hidden;font-family:var(--font,system-ui,sans-serif);opacity:0;transform:translateY(12px) scale(.98);pointer-events:none;transition:opacity .2s ease,transform .2s ease}',
    '.eihk-ai-panel.open{opacity:1;transform:none;pointer-events:auto}',
    '.eihk-ai-head{display:flex;align-items:center;gap:10px;padding:14px 16px;color:#fff;background:linear-gradient(135deg,var(--accent,#0B7C9C),var(--accent-2,#6D5DF6))}',
    '.eihk-ai-head svg{width:26px;height:26px;flex:none}',
    '.eihk-ai-head .t{font-size:16px;font-weight:700;line-height:1.25}',
    '.eihk-ai-head .s{font-size:12px;opacity:.85;line-height:1.3}',
    '.eihk-ai-close{margin-left:auto;flex:none;width:32px;height:32px;border:none;border-radius:50%;background:rgba(255,255,255,.18);color:#fff;font-size:17px;line-height:1;cursor:pointer}',
    '.eihk-ai-close:hover{background:rgba(255,255,255,.32)}',
    '.eihk-ai-panel{border-color:rgba(34,211,238,.45);box-shadow:0 0 0 1px rgba(34,211,238,.18),0 0 32px rgba(14,165,233,.28),var(--shadow-lg,0 14px 34px rgba(7,18,36,.25))}',
    '.eihk-ai-msgs{flex:1;overflow-y:auto;padding:14px 14px 6px;display:flex;flex-direction:column;gap:10px;background-color:var(--bg,#EFF3F6);background-image:linear-gradient(rgba(56,189,248,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(56,189,248,.07) 1px,transparent 1px);background-size:26px 26px}',
    '.eihk-ai-orbwrap{overflow:visible;display:none;flex:none;flex-direction:column;align-items:center;padding:10px 0 2px;background:radial-gradient(ellipse 75% 88% at 50% 44%,rgba(10,32,52,.88),rgba(3,9,18,.97) 78%);border-bottom:1px solid rgba(147,197,253,.14)}',
    '.eihk-ai-panel.voice-on .eihk-ai-orbwrap{display:flex}',
    '.eihk-ai-panel.voice-on .eihk-ai-quick{display:none!important}',
    '.eihk-ai-orb{width:240px;height:240px;display:block}',
    '.eihk-ai-orblabel{margin-top:-8px;padding-bottom:10px;font-size:13px;letter-spacing:.14em;color:rgba(203,230,255,.82);text-shadow:0 0 10px rgba(147,197,253,.35);font-weight:500}',
    '@media (max-width:640px){.eihk-ai-orb{width:200px;height:200px}}',
    '.eihk-ai-row{display:flex;flex-direction:column;max-width:88%}',
    '.eihk-ai-row.me{align-self:flex-end;align-items:flex-end}',
    '.eihk-ai-row.bot{align-self:flex-start;align-items:flex-start}',
    '.eihk-ai-bubble{padding:10px 13px;border-radius:14px;font-size:14.5px;line-height:1.65;word-break:break-word;white-space:normal}',
    '.eihk-ai-row.me .eihk-ai-bubble{background:linear-gradient(135deg,var(--accent,#0B7C9C),var(--accent-2,#6D5DF6));color:#fff;border:1px solid rgba(125,211,252,.55);box-shadow:0 0 14px rgba(56,189,248,.35);border-bottom-right-radius:4px}',
    '.eihk-ai-row.bot .eihk-ai-bubble{background:var(--card,#fff);color:var(--ink,#0E1B26);border:1px solid rgba(34,211,238,.5);box-shadow:0 0 12px rgba(34,211,238,.22),inset 0 0 18px rgba(34,211,238,.06);border-bottom-left-radius:4px}',
    '.eihk-ai-bubble.err{color:var(--warn,#B45309)}',
    '.eihk-ai-srcs{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px}',
    '.eihk-ai-src{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;border:1px solid var(--accent,#0B7C9C);background:var(--accent-soft,#DFF4FA);color:var(--accent,#0B7C9C);font-size:12px;cursor:pointer;font-family:inherit;max-width:100%}',
    '.eihk-ai-src:hover{background:var(--accent,#0B7C9C);color:#fff}',
    '.eihk-ai-src .k{opacity:.75;font-size:11px;flex:none}',
    '.eihk-ai-src .n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.eihk-ai-provider{margin-top:5px;font-size:11px;color:var(--ink-faint,#7B8DA0)}',
    '.eihk-ai-quick{display:flex;flex-wrap:wrap;gap:7px;padding:2px 14px 10px;background:var(--bg,#EFF3F6)}',
    '.eihk-ai-quick button{padding:6px 12px;border-radius:999px;border:1px solid var(--line,#D6E0E8);background:var(--card,#fff);color:var(--ink-soft,#43566B);font-size:13px;cursor:pointer;font-family:inherit}',
    '.eihk-ai-quick button:hover{border-color:var(--accent,#0B7C9C);color:var(--accent,#0B7C9C)}',
    '.eihk-ai-typing{display:inline-flex;gap:4px;padding:12px 14px}',
    '.eihk-ai-typing i{width:7px;height:7px;border-radius:50%;background:var(--ink-faint,#7B8DA0);animation:eihk-ai-blink 1.2s infinite}',
    '.eihk-ai-typing i:nth-child(2){animation-delay:.2s}',
    '.eihk-ai-typing i:nth-child(3){animation-delay:.4s}',
    '@keyframes eihk-ai-blink{0%,80%,100%{opacity:.25}40%{opacity:1}}',
    '.eihk-ai-inputrow{display:flex;gap:8px;align-items:flex-end;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--line,#D6E0E8);background:var(--card,#fff)}',
    '.eihk-ai-input{flex:1;resize:none;border:1px solid var(--line,#D6E0E8);border-radius:12px;padding:9px 12px;font-family:inherit;font-size:15px;line-height:1.45;color:var(--ink,#0E1B26);background:var(--bg-soft,#E3EBF0);outline:none;max-height:96px}',
    '.eihk-ai-input:focus{border-color:var(--accent,#0B7C9C)}',
    '.eihk-ai-send{flex:none;border:none;border-radius:12px;padding:10px 16px;font-family:inherit;font-size:15px;font-weight:600;color:#fff;background:linear-gradient(135deg,var(--accent,#0B7C9C),var(--accent-2,#6D5DF6));cursor:pointer}',
    '.eihk-ai-send:disabled{opacity:.5;cursor:default}',
    /* 主动接待卡（打招呼 / 板块提示） */
    '.eihk-ai-greet{position:fixed;right:18px;bottom:calc(78px + env(safe-area-inset-bottom,0px));z-index:8999;width:min(348px,calc(100vw - 24px));background:var(--card,#fff);color:var(--ink,#0E1B26);border:1px solid var(--line,#D6E0E8);border-radius:18px;box-shadow:var(--shadow-lg,0 14px 34px rgba(7,18,36,.25));padding:16px 16px 12px;font-family:var(--font,system-ui,sans-serif);opacity:0;transform:translateY(14px);pointer-events:none;transition:opacity .35s ease,transform .35s ease}',
    '.eihk-ai-greet.show{opacity:1;transform:none;pointer-events:auto}',
    '.eihk-ai-greet .hd{display:flex;align-items:center;gap:9px;margin-bottom:8px}',
    '.eihk-ai-greet .ava{flex:none;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;background:linear-gradient(135deg,var(--accent,#0B7C9C),var(--accent-2,#6D5DF6))}',
    '.eihk-ai-greet .ava svg{width:22px;height:22px}',
    '.eihk-ai-greet .tt{font-size:15.5px;font-weight:700;line-height:1.3}',
    '.eihk-ai-greet .x{margin-left:auto;flex:none;width:28px;height:28px;border:none;border-radius:50%;background:var(--bg-soft,#E3EBF0);color:var(--ink-soft,#43566B);font-size:15px;line-height:1;cursor:pointer}',
    '.eihk-ai-greet .x:hover{color:var(--ink,#0E1B26)}',
    '.eihk-ai-greet .tx{font-size:14.5px;line-height:1.65;color:var(--ink,#0E1B26)}',
    '.eihk-ai-greet .opts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}',
    '.eihk-ai-greet .opts button,.eihk-ai-greet .act{padding:9px 10px;border-radius:12px;border:1px solid var(--accent,#0B7C9C);background:var(--accent-soft,#DFF4FA);color:var(--accent,#0B7C9C);font-size:13.5px;font-weight:600;cursor:pointer;font-family:inherit;line-height:1.35}',
    '.eihk-ai-greet .opts button:hover,.eihk-ai-greet .act:hover{background:var(--accent,#0B7C9C);color:#fff}',
    '.eihk-ai-greet .act{margin-top:12px;width:100%}',
    '.eihk-ai-greet .ft{margin-top:10px;text-align:right}',
    '.eihk-ai-greet .never{border:none;background:none;padding:2px 0;font-size:12px;color:var(--ink-faint,#7B8DA0);cursor:pointer;font-family:inherit;text-decoration:underline;text-underline-offset:2px}',
    '.eihk-ai-greet .never:hover{color:var(--ink-soft,#43566B)}',
    /* 语音交互：语音聊天大按钮 / 播报开关 / 状态 / 麦克风 */
    '.eihk-ai-voicebar{display:flex;gap:8px;align-items:stretch;padding:8px 12px 0;background:var(--bg,#EFF3F6)}',
    '.eihk-ai-voicechat{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;border:none;border-radius:12px;padding:11px 12px;font-family:inherit;font-size:15px;font-weight:700;color:#fff;background:linear-gradient(135deg,var(--accent,#0B7C9C),var(--accent-2,#6D5DF6));cursor:pointer}',
    '.eihk-ai-voicechat svg{width:20px;height:20px;flex:none}',
    '.eihk-ai-voicechat.on{background:linear-gradient(135deg,#DC2626,#F97316)}',
    '.eihk-ai-voicechat:disabled,.eihk-ai-mic:disabled{opacity:.45;cursor:not-allowed;filter:grayscale(1)}',
    '.eihk-ai-speak{flex:none;border:1px solid var(--line,#D6E0E8);border-radius:12px;padding:8px 10px;font-family:inherit;font-size:12.5px;font-weight:600;background:var(--card,#fff);color:var(--ink-soft,#43566B);cursor:pointer;line-height:1.3}',
    '.eihk-ai-speak[aria-pressed="true"]{border-color:var(--accent,#0B7C9C);color:var(--accent,#0B7C9C);background:var(--accent-soft,#DFF4FA)}',
    '.eihk-ai-speak:disabled{opacity:.45;cursor:not-allowed}',
    '.eihk-ai-voicestatus{display:none;align-items:center;gap:8px;padding:7px 14px 0;background:var(--bg,#EFF3F6);font-size:13px;color:var(--ink-soft,#43566B)}',
    '.eihk-ai-voicestatus.show{display:flex}',
    '.eihk-ai-voicestatus .dot{flex:none;width:9px;height:9px;border-radius:50%;background:var(--ink-faint,#7B8DA0)}',
    '.eihk-ai-voicestatus.listening .dot{background:#DC2626;animation:eihk-ai-pulse 1s ease-in-out infinite}',
    '.eihk-ai-voicestatus.thinking .dot{background:#F59E0B;animation:eihk-ai-blink 1.2s infinite}',
    '.eihk-ai-voicestatus.speaking .dot{background:var(--accent,#0B7C9C);animation:eihk-ai-pulse 1s ease-in-out infinite}',
    '.eihk-ai-voicestatus .stop{margin-left:auto;flex:none;border:1px solid var(--line,#D6E0E8);border-radius:999px;padding:3px 12px;font-family:inherit;font-size:12.5px;background:var(--card,#fff);color:var(--ink-soft,#43566B);cursor:pointer}',
    '.eihk-ai-mic{flex:none;width:42px;height:42px;border:1px solid var(--line,#D6E0E8);border-radius:12px;background:var(--card,#fff);color:var(--ink-soft,#43566B);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}',
    '.eihk-ai-mic svg{width:20px;height:20px}',
    '.eihk-ai-mic.rec{color:#fff;background:#DC2626;border-color:#DC2626;animation:eihk-ai-pulse 1s ease-in-out infinite}',
    '@keyframes eihk-ai-pulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.14);opacity:.72}}',
    '.eihk-ai-greet .voicebtn{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:10px;width:100%;padding:11px 10px;border-radius:12px;border:none;color:#fff;background:linear-gradient(135deg,var(--accent,#0B7C9C),var(--accent-2,#6D5DF6));font-size:14.5px;font-weight:700;cursor:pointer;font-family:inherit}',
    '.eihk-ai-greet .voicebtn svg{width:19px;height:19px;flex:none}',
    '.eihk-ai-greet .voicebtn:disabled{opacity:.45;cursor:not-allowed;filter:grayscale(1)}',
    '.eihk-ai-wakebar{display:flex;align-items:center;gap:8px;padding:7px 12px 0;background:var(--bg,#EFF3F6)}',
    '.eihk-ai-wake{flex:none;border:1px solid var(--line,#D6E0E8);border-radius:999px;padding:5px 12px;font-family:inherit;font-size:12.5px;font-weight:600;background:var(--card,#fff);color:var(--ink-soft,#43566B);cursor:pointer}',
    '.eihk-ai-wake[aria-pressed="true"]{border-color:var(--accent,#0B7C9C);color:#fff;background:var(--accent,#0B7C9C)}',
    '.eihk-ai-wake:disabled{opacity:.45;cursor:not-allowed}',
    '.eihk-ai-wakenote{flex:1;font-size:11px;line-height:1.45;color:var(--ink-faint,#7B8DA0)}',
    '@media (max-width:480px){.eihk-ai-panel{right:12px;left:12px;width:auto;height:min(620px,calc(100dvh - 104px))}.eihk-ai-fab{right:14px}.eihk-ai-greet{right:12px;left:12px;width:auto}}',
  ].join('\n');
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  var ROBOT_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 8V4"/><circle cx="12" cy="3" r="1" fill="currentColor"/>' +
    '<circle cx="9" cy="13" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="13" r="1.1" fill="currentColor" stroke="none"/>' +
    '<path d="M9.5 16.5h5"/></svg>';
  var MIC_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/><path d="M8.5 21h7"/></svg>';

  /* ---------------- DOM ---------------- */
  var fab = document.createElement('button');
  fab.className = 'eihk-ai-fab';
  fab.setAttribute('aria-label', '打开小具，平台助手');
  fab.innerHTML = ROBOT_SVG + '<span>小具</span>';

  var panel = document.createElement('div');
  panel.className = 'eihk-ai-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '小具 · 平台助手');
  panel.innerHTML =
    '<div class="eihk-ai-head">' + ROBOT_SVG +
    '<div><div class="t">小具 · 平台助手 <span class="eihk-ai-ver" style="font-size:10px;font-weight:400;opacity:.75">voice6</span></div><div class="s">陪你学具身智能和 AI 大模型</div></div>' +
    '<button class="eihk-ai-close" aria-label="关闭">×</button></div>' +
    '<div class="eihk-ai-orbwrap"><canvas class="eihk-ai-orb" width="392" height="392"></canvas><div class="eihk-ai-orblabel">小具</div></div>' +
    '<div class="eihk-ai-msgs"></div>' +
    '<div class="eihk-ai-quick"></div>' +
    '<div class="eihk-ai-voicebar">' +
    '<button class="eihk-ai-voicechat" type="button">' + MIC_SVG + '<span>语音聊天</span></button>' +
    '<button class="eihk-ai-speak" type="button" aria-pressed="true">语音播报<br>开</button></div>' +
    '<div class="eihk-ai-voicestatus" aria-live="polite"><span class="dot"></span>' +
    '<span class="txt"></span><button class="stop" type="button">停止</button></div>' +
    '<div class="eihk-ai-wakebar">' +
    '<button class="eihk-ai-wake" type="button" aria-pressed="false">语音唤醒 关</button>' +
    '<span class="eihk-ai-wakenote">开着时页面开着就会听「小具小具」，只在本机认唤醒词、不上传；关页面就不听了。需先授权麦克风，比较耗电。</span></div>' +
    '<div class="eihk-ai-inputrow">' +
    '<button class="eihk-ai-mic" type="button" aria-label="语音输入">' + MIC_SVG + '</button>' +
    '<textarea class="eihk-ai-input" rows="1" maxlength="500" placeholder="问课程、机器人、术语…"></textarea>' +
    '<button class="eihk-ai-send">发送</button></div>';

  document.body.appendChild(fab);
  document.body.appendChild(panel);

  var msgsEl = panel.querySelector('.eihk-ai-msgs');
  var orbCanvas = panel.querySelector('.eihk-ai-orb');
  var orbLabel = panel.querySelector('.eihk-ai-orblabel');
  var quickEl = panel.querySelector('.eihk-ai-quick');
  var inputEl = panel.querySelector('.eihk-ai-input');
  var sendBtn = panel.querySelector('.eihk-ai-send');
  var micBtn = panel.querySelector('.eihk-ai-mic');
  var voiceChatBtn = panel.querySelector('.eihk-ai-voicechat');
  var speakBtn = panel.querySelector('.eihk-ai-speak');
  var voiceStatusEl = panel.querySelector('.eihk-ai-voicestatus');
  var voiceStatusTxt = voiceStatusEl.querySelector('.txt');
  var wakeBtn = panel.querySelector('.eihk-ai-wake');
  var wakeNoteEl = panel.querySelector('.eihk-ai-wakenote');

  var history = []; // 只存内存：[{role:'user'|'assistant', content}]
  var busy = false;
  var welcomed = false;

  /* ---------------- 语音交互 ----------------
   * 输入：Web Speech API 识别（zh-CN，实时转写进输入框）；
   * 输出：speechSynthesis 朗读回复（中文女声优先，语速 1.05）；
   * 连续对话：说完自动发送 → 回复自动朗读 → 读完自动开麦听下一句。
   * 识别/合成都做能力检测：不支持就置灰明示，绝不假装能用。
   * 播报默认开，但只在用户手势（点按钮/发消息）之后才真正发声，
   * 符合浏览器自动播放策略；开关记 localStorage。 */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var ttsOk = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  var LS_SPEAK = 'eihk-ai-voice-speak';
  var speakOn = true;
  try { speakOn = localStorage.getItem(LS_SPEAK) !== '0'; } catch (e) { /* 无痕模式默认开 */ }
  var voiceChat = false;    // 连续对话模式中
  var listening = false;    // 正在听
  var speaking = false;     // 正在朗读
  var recog = null;
  var recogFinal = '';      // 本次识别的最终文本
  var recogErrored = false; // 本次识别已报错（onend 不再重复处理）
  var recogManualStop = false; // 用户手动停（不再自动重试/发送）
  var voiceRetry = 0;       // 连续模式识别失败自动重试计数（最多 1 次）
  var speakToken = 0;       // 朗读代次：打断旧朗读时递增，旧回调失效
  var cachedVoice = null;
  var cloudAudio = null;    // 云端 TTS 的 Audio 元素（打断时停掉）
  var cloudAbort = null;    // 云端 TTS 请求的 AbortController
  var keepAliveTimer = null; // Chrome 长朗读保活定时器
  var LS_WAKE = 'eihk-ai-wake';
  var wakeOn = false;       // 语音唤醒开关（默认关）
  try { wakeOn = localStorage.getItem(LS_WAKE) === '1'; } catch (e) { /* 默认关 */ }
  var wakeRecog = null;     // 唤醒常听识别器
  var wakeArmed = false;    // 已获得用户手势/授权，可常听
  var wakeRestartTimer = null;

  function setVoiceStatus(mode, text) {
    // mode: '' 隐藏 | listening 听你说 | thinking 思考中 | speaking 正在说 | info 提示
    voiceStatusEl.className = 'eihk-ai-voicestatus' + (mode ? ' show ' + mode : '');
    voiceStatusTxt.textContent = text || '';
    voiceStatusEl.querySelector('.stop').style.display =
      (voiceChat || listening || speaking) ? '' : 'none';
  }
  function refreshVoiceUI() {
    micBtn.classList.toggle('rec', listening);
    micBtn.setAttribute('aria-label', listening ? '停止语音输入' : '语音输入');
    voiceChatBtn.classList.toggle('on', voiceChat);
    voiceChatBtn.querySelector('span').textContent = voiceChat ? '停止语音聊天' : '语音聊天';
    speakBtn.setAttribute('aria-pressed', speakOn ? 'true' : 'false');
    speakBtn.innerHTML = '语音播报<br>' + (speakOn ? '开' : '关');
    wakeBtn.setAttribute('aria-pressed', wakeOn ? 'true' : 'false');
    wakeBtn.textContent = '语音唤醒 ' + (wakeOn ? (wakeRecog ? '听着呢' : '开') : '关');
  }
  function initVoiceUI() {
    if (!SR) {
      micBtn.disabled = true;
      micBtn.title = '当前浏览器不支持语音输入，可打字';
      micBtn.setAttribute('aria-label', '当前浏览器不支持语音输入，可打字');
      voiceChatBtn.disabled = true;
      voiceChatBtn.title = '当前浏览器不支持语音输入，可打字';
      voiceChatBtn.querySelector('span').textContent = '语音聊天（当前浏览器不支持）';
      setVoiceStatus('info', '当前浏览器不支持语音输入，可打字聊。');
    }
    if (!ttsOk) {
      speakBtn.disabled = true;
      speakBtn.innerHTML = '语音播报<br>不可用';
      speakBtn.title = '当前浏览器不支持语音播报';
    }
    if (!SR) {
      wakeBtn.disabled = true;
      wakeBtn.textContent = '语音唤醒 不可用';
      wakeNoteEl.textContent = '当前浏览器不支持语音识别，唤醒用不了，可点「语音聊天」或打字。';
    }
    refreshVoiceUI();
    if (SR && wakeOn) {
      // 上次开着唤醒：浏览器要求先有用户手势/麦克风授权，第一次点页面任意处再开始常听
      wakeNoteEl.textContent = '唤醒开着，点一下页面任意处授权麦克风后开始听「小具小具」。只在本机认唤醒词、不上传；关页面就不听了，比较耗电。';
      document.addEventListener('pointerdown', function armOnce() {
        document.removeEventListener('pointerdown', armOnce);
        wakeArmed = true;
        startWakeListening();
      });
    }
    if (ttsOk && speechSynthesis.addEventListener) {
      speechSynthesis.addEventListener('voiceschanged', function () { cachedVoice = null; });
    }
  }

  function pickVoice() {
    if (cachedVoice) return cachedVoice;
    var voices = [];
    try { voices = speechSynthesis.getVoices() || []; } catch (e) { voices = []; }
    var zh = voices.filter(function (v) { return /^zh/i.test(v.lang || ''); });
    if (!zh.length) return null;
    // 按自然度打分：神经/在线音色 > 晓晓/谷歌普通话/婷婷等 > 普通本地声
    function score(v) {
      var n = (v.name || '').toLowerCase();
      var sc = 0;
      if (/xiaoxiao|晓晓/.test(n)) sc += 100;
      if (/google/.test(n) && /普通话|mandarin|中文/.test(n)) sc += 90;
      if (/tingting|婷婷/.test(n)) sc += 80;
      if (/meijia|美佳/.test(n)) sc += 70;
      if (/yaoyao|瑶瑶|huihui|慧慧/.test(n)) sc += 60;
      if (/natural|neural|online/.test(n)) sc += 50;
      if (/female|女/.test(n)) sc += 10;
      if (/^zh[-_]CN/i.test(v.lang || '')) sc += 10;
      if (v.localService === false) sc += 5; // 在线声通常更自然
      return sc;
    }
    zh.sort(function (a, b) { return score(b) - score(a); });
    cachedVoice = zh[0];
    return cachedVoice;
  }
  function cleanForSpeech(s) {
    return String(s || '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')       // markdown 链接只留文字
      .replace(/https?:\/\/\S+/g, '')                  // 裸链接不读
      .replace(/#\/[^\s，。；、）)]*/g, '')              // 站内路由不读
      .replace(/[*_`#>~|]/g, '')                       // markdown 符号
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '') // emoji
      .replace(/\s+/g, ' ')
      .trim();
  }
  // 切成大段（约 120 字，在标点处断）：整段预排队连贯读，不再逐句断读。
  // 旧版按句切块、读完一句才排下一句，句间停顿明显，像磕磕巴巴念稿。
  function chunkForSpeech(clean) {
    if (clean.length <= 140) return [clean];
    var parts = clean.match(/[^。！？!?；;，、]+[。！？!?；;，、]?/g) || [clean];
    var chunks = [];
    var cur = '';
    parts.forEach(function (part) {
      if (cur && (cur + part).length > 120) { chunks.push(cur); cur = part; }
      else cur += part;
    });
    if (cur) chunks.push(cur);
    return chunks;
  }
  function stopKeepAlive() {
    if (keepAliveTimer) { clearInterval(keepAliveTimer); keepAliveTimer = null; }
  }
  // 本地朗读（speechSynthesis）：全部段落一次排进队列无缝连读；
  // Chrome 长文本会中途停住，用定时 pause/resume 保活（社区通用技巧）。
  function speakLocal(clean, token, done) {
    if (!ttsOk) { speaking = false; refreshVoiceUI(); done(); return; }
    var chunks = chunkForSpeech(clean);
    var v = pickVoice();
    var finished = false;
    function finish() {
      if (finished || token !== speakToken) return;
      finished = true;
      stopKeepAlive();
      speaking = false;
      refreshVoiceUI();
      done();
    }
    chunks.forEach(function (chunk, idx) {
      var u = new SpeechSynthesisUtterance(chunk.trim());
      u.lang = 'zh-CN';
      u.rate = 1.0;
      u.pitch = 1.0;
      if (v) u.voice = v;
      if (idx === chunks.length - 1) { u.onend = finish; u.onerror = finish; }
      try { speechSynthesis.speak(u); } catch (e) { if (idx === chunks.length - 1) finish(); }
    });
    stopKeepAlive();
    keepAliveTimer = setInterval(function () {
      if (token !== speakToken) { stopKeepAlive(); return; }
      try {
        if (speechSynthesis.speaking && !speechSynthesis.paused) {
          speechSynthesis.pause();
          speechSynthesis.resume();
        }
      } catch (e) { /* 忽略 */ }
    }, 10000);
  }
  // 云端朗读（/api/tts，晓晓神经音色）：拿到 mp3 播放；任何失败回退本地。
  function speakCloud(clean, token, done) {
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    cloudAbort = ctrl;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
    fetch(TTS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean.slice(0, 600) }),
      signal: ctrl ? ctrl.signal : undefined,
    }).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) throw new Error('tts ' + res.status);
      return res.blob();
    }).then(function (blob) {
      if (token !== speakToken) return; // 已被打断
      var url = URL.createObjectURL(blob);
      var audio = new Audio(url);
      cloudAudio = audio;
      if (voiceChat) orbHookPlayback(audio); // 光球随播放音频跳动
      function finish() {
        URL.revokeObjectURL(url);
        if (cloudAudio === audio) cloudAudio = null;
        if (token !== speakToken) return;
        speaking = false;
        refreshVoiceUI();
        done();
      }
      audio.onended = finish;
      audio.onerror = function () {
        URL.revokeObjectURL(url);
        if (cloudAudio === audio) cloudAudio = null;
        if (token === speakToken) speakLocal(clean, token, done);
      };
      var p = audio.play();
      if (p && p.catch) p.catch(function () { audio.onerror(); });
    }).catch(function () {
      clearTimeout(timer);
      if (token === speakToken) speakLocal(clean, token, done); // 云端不行就本地读，不哑巴
    });
  }
  // 朗读文本；onDone 在读完/被跳过时回调（连续模式靠它接下一句）。
  // opts.cloud=true（语音聊天/唤醒应答）优先云端神经语音，失败回退本地。
  function speakReply(text, onDone, opts) {
    var done = typeof onDone === 'function' ? onDone : function () {};
    if (!speakOn || (!ttsOk && !(opts && opts.cloud))) { done(); return; }
    var clean = cleanForSpeech(text);
    if (!clean) { done(); return; }
    stopSpeaking(); // 新回复打断旧朗读
    var token = ++speakToken;
    speaking = true;
    refreshVoiceUI();
    if (voiceChat) setVoiceStatus('speaking', '小具正在说…（点停止可打断）');
    if (opts && opts.cloud) speakCloud(clean, token, done);
    else speakLocal(clean, token, done);
  }
  function stopSpeaking() {
    speakToken++;
    speaking = false;
    stopKeepAlive();
    if (cloudAbort) { try { cloudAbort.abort(); } catch (e) { /* 忽略 */ } cloudAbort = null; }
    if (cloudAudio) {
      try { cloudAudio.pause(); cloudAudio.removeAttribute('src'); } catch (e) { /* 忽略 */ }
      cloudAudio = null;
    }
    if (ttsOk) { try { speechSynthesis.cancel(); } catch (e) { /* 忽略 */ } }
    refreshVoiceUI();
  }


  /* ---------------- 小具粒子音波（克制高级版） ----------------
   * 数千细小粒子分布在球面上，径向位移/亮度/大小随真实音频频谱
   * 分频段细腻起伏（AnalyserNode frequency data）；单色系冷白/冰蓝
   * 微光，辉光用预渲染贴图（不用 shadowBlur），帧间淡出留拖尾。
   * 动效全部带阻尼平滑：频段包络快攻慢放、转速/半径缓动趋近目标，
   * 无夸张弹跳。思考=粒子汇聚缓转；聆听=微青白；说话=冰蓝。
   * 无麦克风权限/本地朗读 → 合成频谱呼吸降级，不报错不打扰。
   * 粒子数按屏幕宽度自适应，帧率不够自动降档，保流畅优先。 */
  var orbCtx = null;        // AudioContext（懒创建，借用户手势解锁）
  var orbMicAnalyser = null;
  var orbMicStream = null;
  var orbPlayAnalyser = null;
  var orbRaf = 0;
  var orbLevel = 0;         // 平滑后的当前电平 0..1
  var ORB_BANDS = 48;
  var orbBands = new Float32Array(ORB_BANDS);   // 平滑后的频段包络
  var orbFreqBuf = null;
  var orbRot = 0, orbSpinVel = 0.06;            // 球面旋转角 / 当前角速度（缓动）
  var orbShell = 1;                              // 球壳半径系数（思考汇聚 <1，缓动）
  var orbLastT = 0, orbFrameMs = 16, orbActive = 0;
  // 粒子：球面均匀分布（黄金角螺旋），三层球壳错开半径
  var orbParticles = [];
  (function () {
    var N = 3400, GA = Math.PI * (3 - Math.sqrt(5));
    for (var i = 0; i < N; i++) {
      var y = 1 - (i / (N - 1)) * 2;
      var rad = Math.sqrt(Math.max(0, 1 - y * y));
      var th = GA * i;
      var h = Math.sin(i * 127.1) * 43758.5453; h = h - Math.floor(h);
      orbParticles.push({
        x: Math.cos(th) * rad, y: y, z: Math.sin(th) * rad,
        layer: i % 3,
        band: Math.min(ORB_BANDS - 1, Math.floor(h * ORB_BANDS)),
        phase: h * Math.PI * 2, hash: h,
        sz: 0.45 + h * 0.75,
        disp: 0, vel: 0
      });
    }
  })();
  function orbParticleBudget() {
    var w = window.innerWidth || 1024;
    var cores = navigator.hardwareConcurrency || 4;
    var n = w < 640 ? 1900 : 3400;
    if (cores <= 4) n = Math.floor(n * 0.75);
    return n;
  }
  // 预渲染辉光贴图：冷白芯 → 冰蓝柔边，一张图全粒子共用
  var orbSpriteW = null, orbSpriteB = null;
  function orbMakeSprite(mid, edge) {
    var s = document.createElement('canvas'); s.width = s.height = 32;
    var g = s.getContext('2d');
    var grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.14, mid);
    grad.addColorStop(0.38, edge);
    grad.addColorStop(1, 'rgba(96,165,250,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
    return s;
  }
  // 波前涟漪池：音频起音触发，波前沿球面扩散
  var orbRipples = [], orbPrevLow = 0, orbLow = 0, orbHigh = 0, orbLastRipple = 0, orbRippleSeed = 0;
  function orbAudioCtx() {
    if (orbCtx) { if (orbCtx.state === 'suspended') orbCtx.resume(); return orbCtx; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { orbCtx = new AC(); } catch (e) { orbCtx = null; }
    return orbCtx;
  }
  function orbStartMic() {
    if (orbMicStream || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    var ctx = orbAudioCtx();
    if (!ctx) return;
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then(function (stream) {
        if (!voiceChat) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        orbMicStream = stream;
        var src = ctx.createMediaStreamSource(stream);
        orbMicAnalyser = ctx.createAnalyser();
        orbMicAnalyser.fftSize = 512;
        orbMicAnalyser.smoothingTimeConstant = 0.62;
        src.connect(orbMicAnalyser); // 只分析不回放，避免啸叫
      })
      .catch(function () { /* 无权限：合成频谱呼吸降级，不打扰 */ });
  }
  function orbStopMic() {
    if (orbMicStream) { orbMicStream.getTracks().forEach(function (t) { t.stop(); }); orbMicStream = null; }
    orbMicAnalyser = null;
  }
  // 云端 mp3 播放时把 Audio 元素接进分析器（同源 blob，无 CORS 问题）
  function orbHookPlayback(audio) {
    var ctx = orbAudioCtx();
    if (!ctx || !audio) return;
    try {
      var src = ctx.createMediaElementSource(audio);
      orbPlayAnalyser = ctx.createAnalyser();
      orbPlayAnalyser.fftSize = 512;
      orbPlayAnalyser.smoothingTimeConstant = 0.58;
      src.connect(orbPlayAnalyser);
      orbPlayAnalyser.connect(ctx.destination);
    } catch (e) { orbPlayAnalyser = null; }
  }
  // 读真实频谱 → 48 个对数频段（人声能量区），返回平均电平；无分析器返回 -1
  function orbReadSpectrum(an, out) {
    if (!an) return -1;
    if (!orbFreqBuf || orbFreqBuf.length !== an.frequencyBinCount)
      orbFreqBuf = new Uint8Array(an.frequencyBinCount);
    an.getByteFrequencyData(orbFreqBuf);
    var bins = orbFreqBuf.length, sum = 0;
    for (var b = 0; b < ORB_BANDS; b++) {
      var f0 = Math.floor(2 * Math.pow(90, b / ORB_BANDS));       // 2..~180 bin 对数分布
      var f1 = Math.max(f0 + 1, Math.floor(2 * Math.pow(90, (b + 1) / ORB_BANDS)));
      var s = 0, n = 0;
      for (var i = f0; i < Math.min(f1, bins); i++) { s += orbFreqBuf[i]; n++; }
      out[b] = Math.min(1, (n ? s / n : 0) / 165);
      sum += out[b];
    }
    return Math.min(1, sum / ORB_BANDS * 1.6);
  }
  function orbState() {
    if (busy) return 'thinking';
    if (speaking) return 'speaking';
    if (listening) return 'listening';
    return 'idle';
  }
  var orbRawBands = new Float32Array(ORB_BANDS);
  function orbDraw(now) {
    if (!voiceChat) { orbRaf = 0; return; }
    orbRaf = requestAnimationFrame(orbDraw);
    var c = orbCanvas.getContext('2d');
    var W = orbCanvas.width, H = orbCanvas.height, cx = W / 2, cy = H / 2;
    var t = now / 1000;
    var dt = orbLastT ? Math.min(0.05, (now - orbLastT) / 1000) : 0.016;
    orbLastT = now;
    orbFrameMs += ((now - (orbDraw._p || now)) - orbFrameMs) * 0.1;
    orbDraw._p = now;
    if (!orbActive) orbActive = orbParticleBudget();
    if (orbFrameMs > 30 && orbActive > 700) { orbActive = Math.floor(orbActive * 0.8); orbFrameMs = 16; }
    var state = orbState();
    var lvl = -1;
    if (state === 'listening') lvl = orbReadSpectrum(orbMicAnalyser, orbRawBands);
    else if (state === 'speaking') lvl = orbReadSpectrum(orbPlayAnalyser, orbRawBands);
    if (lvl < 0) {
      var amp = state === 'speaking' ? 0.55 : state === 'thinking' ? 0.24
        : state === 'listening' ? 0.14 : 0.1;
      lvl = amp * (0.75 + 0.25 * Math.sin(t * 1.7));
      for (var b = 0; b < ORB_BANDS; b++) {
        var fall = Math.exp(-b / 26);
        orbRawBands[b] = amp * fall *
          (0.55 + 0.45 * Math.sin(t * (2.1 + b * 0.11) + b * 0.85) *
                  Math.sin(t * 1.3 - b * 0.37));
      }
    }
    for (var b2 = 0; b2 < ORB_BANDS; b2++) {
      var cur = orbBands[b2], tgt = Math.max(0, orbRawBands[b2]);
      orbBands[b2] = cur + (tgt - cur) * (tgt > cur ? 0.42 : 0.085);
    }
    orbLevel += (lvl - orbLevel) * 0.14;
    var level = Math.max(0.03, Math.min(1, orbLevel));
    // 低频驱动核心呼吸，高频驱动表面细闪
    var low = 0, high = 0, bi;
    for (bi = 0; bi < 8; bi++) low += orbBands[bi];
    for (bi = 32; bi < ORB_BANDS; bi++) high += orbBands[bi];
    low /= 8; high /= (ORB_BANDS - 32);
    orbLow += (low - orbLow) * 0.12;
    orbHigh += (high - orbHigh) * 0.2;
    // 起音检测 → 触发一道球面波前（说话/聆听时；思考时缓慢自发）
    var onset = orbLow - orbPrevLow;
    orbPrevLow = orbLow;
    var wantRipple = (state !== 'idle') &&
      ((onset > 0.045 && orbLow > 0.16) ||
       (state === 'thinking' && now - orbLastRipple > 1400) ||
       (state === 'speaking' && now - orbLastRipple > 1100 && level > 0.2));
    if (wantRipple && now - orbLastRipple > 260 && orbRipples.length < 5) {
      orbLastRipple = now; orbRippleSeed++;
      var sa = orbRippleSeed * 2.39996, sy = Math.sin(orbRippleSeed * 1.7) * 0.7;
      var sr = Math.sqrt(Math.max(0, 1 - sy * sy));
      orbRipples.push({ t0: t, x: Math.cos(sa) * sr, y: sy, z: Math.sin(sa) * sr,
        amp: 0.5 + Math.min(0.7, orbLow) });
    }
    for (var ri = orbRipples.length - 1; ri >= 0; ri--)
      if (t - orbRipples[ri].t0 > 1.9) orbRipples.splice(ri, 1);
    var spinTgt = state === 'thinking' ? 0.3 : state === 'speaking' ? 0.09 : 0.05;
    orbSpinVel += (spinTgt - orbSpinVel) * 0.03;
    orbRot += orbSpinVel * dt;
    var shellTgt = state === 'thinking' ? 0.84 : 1 + level * 0.05;
    orbShell += (shellTgt - orbShell) * 0.045;
    // 拖尾淡出（比 v2 更干净，避免糊成一团）
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = 'rgba(0,0,0,0.46)';
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    if (!orbSpriteW) {
      orbSpriteW = orbMakeSprite('rgba(240,248,255,.9)', 'rgba(191,224,255,.26)');
      orbSpriteB = orbMakeSprite('rgba(205,232,255,.88)', 'rgba(125,190,252,.3)');
    }
    /* 安全边距：baseR 取短边 27%，最大扩张（球壳1.05×层1.1×位移钳制1.24
       ×透视）+ 粒子辉光后仍 ≤ 短边 44%，四周留 ≥12% 空白，绝不裁剪 */
    var baseR = Math.min(W, H) * 0.28 * orbShell;
    var unit = Math.min(W, H) / 392;
    // 深空尘埃（极淡，衬景深）
    c.fillStyle = 'rgba(190,220,255,1)';
    for (var di = 0; di < 64; di++) {
      var dh = Math.sin(di * 311.7) * 24634.6; dh = dh - Math.floor(dh);
      var dh2 = Math.sin(di * 74.7) * 12543.2; dh2 = dh2 - Math.floor(dh2);
      c.globalAlpha = 0.05 + 0.1 * Math.abs(Math.sin(t * 0.4 + di));
      var dAng2 = dh * Math.PI * 2, dRad = (0.31 + dh2 * 0.06) * Math.min(W, H);
      c.fillRect(cx + Math.cos(dAng2) * dRad, cy + Math.sin(dAng2) * dRad,
        Math.max(1, unit), Math.max(1, unit));
    }
    c.globalAlpha = 1;
    // 核心辉光：多层衰减，低频呼吸；不再是一团白（v2 过曝）
    var coreR = baseR * (0.62 + orbLow * 0.55);
    var grad = c.createRadialGradient(cx, cy, 0, cx, cy, coreR);
    grad.addColorStop(0, 'rgba(238,247,255,' + (0.3 + orbLow * 0.3) + ')');
    grad.addColorStop(0.35, 'rgba(186,222,253,' + (0.15 + orbLow * 0.16) + ')');
    grad.addColorStop(0.7, 'rgba(147,197,253,' + (0.05 + orbLow * 0.06) + ')');
    grad.addColorStop(1, 'rgba(147,197,253,0)');
    c.fillStyle = grad;
    c.beginPath(); c.arc(cx, cy, coreR, 0, Math.PI * 2); c.fill();
    var bodyG = c.createRadialGradient(cx - baseR * 0.38, cy - baseR * 0.42, baseR * 0.08,
      cx, cy, baseR * 1.06);
    bodyG.addColorStop(0, 'rgba(140,190,240,' + (0.27 + orbLow * 0.12) + ')');
    bodyG.addColorStop(0.55, 'rgba(70,120,190,0.1)');
    bodyG.addColorStop(0.88, 'rgba(40,80,150,0.05)');
    bodyG.addColorStop(1, 'rgba(30,60,120,0)');
    c.fillStyle = bodyG;
    c.beginPath(); c.arc(cx, cy, baseR * 1.06, 0, Math.PI * 2); c.fill();
    // 两道倾斜细环（克制的仪器感），半径留边距内
    c.save(); c.translate(cx, cy); c.rotate(-0.3 + Math.sin(t * 0.1) * 0.03);
    c.scale(1, 0.34);
    c.strokeStyle = 'rgba(170,212,255,0.13)'; c.lineWidth = Math.max(1, unit);
    c.beginPath(); c.arc(0, 0, Math.min(W, H) * 0.39, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(170,212,255,0.06)';
    c.beginPath(); c.arc(0, 0, Math.min(W, H) * 0.365, 0, Math.PI * 2); c.stroke();
    c.restore();
    // 粒子球：透视投影 + 法线光照 + 深度衰减 + 波前位移 + 弹簧惯性
    var cosR = Math.cos(orbRot), sinR = Math.sin(orbRot);
    var tilt = 0.18, cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    var layerR = [0.88, 1, 1.07];
    var layerSp = [1.22, 1, 0.82];
    var sprite = state === 'listening' ? orbSpriteW : orbSpriteB;
    var stride = orbParticles.length / orbActive;
    var Lx = -0.42, Ly = 0.52, Lz = 0.74;   // 主光方向（左上前方）
    for (var i = 0; i < orbActive; i++) {
      var pt = orbParticles[Math.floor(i * stride)];
      var band = orbBands[pt.band];
      // 波前：角距离与扩散前锋的差 → 高斯隆起，沿法线推出
      var rip = 0;
      for (var rj = 0; rj < orbRipples.length; rj++) {
        var rp = orbRipples[rj], age = t - rp.t0;
        var dot = pt.x * rp.x + pt.y * rp.y + pt.z * rp.z;
        var ang = Math.acos(Math.max(-1, Math.min(1, dot)));
        var front = age * 2.3, dAng = (ang - front) / 0.34;
        rip += rp.amp * Math.exp(-dAng * dAng) * Math.exp(-age * 1.5);
      }
      // 弹簧-阻尼惯性：位移不瞬移，像流体表面
      var target = band * 0.09 + rip * 0.17 + 0.01 * Math.sin(t * 0.9 + pt.phase);
      pt.vel += ((target - pt.disp) * 110 - pt.vel * 11) * dt;
      pt.disp += pt.vel * dt;
      if (pt.disp > 0.16) pt.disp = 0.16; else if (pt.disp < -0.04) pt.disp = -0.04;
      var rr = baseR * layerR[pt.layer] * (1 + pt.disp + level * 0.03);
      var a = layerSp[pt.layer] - 1;
      var ca = Math.cos(orbRot * a), sa2 = Math.sin(orbRot * a);
      var x0 = pt.x * ca + pt.z * sa2, z0 = -pt.x * sa2 + pt.z * ca;
      var x = x0 * cosR + z0 * sinR;
      var z = -x0 * sinR + z0 * cosR;
      var y = pt.y * cosT - z * sinT;
      var zc = pt.y * sinT + z * cosT;             // -1 背面 .. 1 正面
      var persp = 3.2 / (3.2 - zc);                // 近大远小
      // 微湍流切向漂移
      var turb = (0.6 + level * 1.6) * unit;
      var px = cx + x * rr * persp + Math.sin(t * 0.7 + pt.y * 4.2 + pt.phase) * turb;
      var py = cy + y * rr * persp + Math.cos(t * 0.6 + pt.x * 4.2 + pt.phase) * turb;
      // 法线光照：朝光面亮、背光面沉下去，球体有体积
      var diff = x * Lx - y * Ly + zc * Lz;
      if (diff < 0) diff = 0;
      var light = 0.45 + 0.68 * Math.pow(diff, 1.4) + Math.pow(diff, 26) * 0.7;
      var depthA = 0.08 + 0.92 * Math.pow((zc + 1) / 2, 2.0);   // 背面几乎隐没
      var sparkle = orbHigh > 0.12
        ? Math.pow(Math.max(0, Math.sin(t * 21 + pt.hash * 43)), 10) * orbHigh : 0;
      var alpha = depthA * light * (0.68 + band * 0.8 + level * 0.24 + rip * 0.75 + sparkle * 0.9);
      if (alpha > 0.92) alpha = 0.92;
      if (alpha < 0.012) continue;
      var size = pt.sz * (1.0 + (zc + 1) * 0.85) * persp * unit *
        (1 + band * 0.45 + sparkle * 0.8);
      c.globalAlpha = alpha;
      c.drawImage(sprite, px - size, py - size, size * 2, size * 2);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    var label = state === 'listening' ? '听 你 说' : state === 'thinking' ? '思 考 中'
      : state === 'speaking' ? '小 具 正 在 说' : '小 具';
    if (orbLabel.textContent !== label) orbLabel.textContent = label;
  }
  function orbOn() {
    panel.classList.add('voice-on');
    orbAudioCtx();
    orbStartMic();
    orbActive = 0; orbLastT = 0; orbFrameMs = 16;
    orbRipples.length = 0; orbLow = 0; orbHigh = 0; orbPrevLow = 0;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var cw = orbCanvas.clientWidth || 196;
    orbCanvas.width = Math.round(cw * dpr);
    orbCanvas.height = Math.round(cw * dpr);
    var c = orbCanvas.getContext('2d');
    c.clearRect(0, 0, orbCanvas.width, orbCanvas.height);
    if (!orbRaf) orbRaf = requestAnimationFrame(orbDraw);
    scrollDown();
  }
  function orbOff() {
    panel.classList.remove('voice-on');
    if (orbRaf) { cancelAnimationFrame(orbRaf); orbRaf = 0; }
    orbStopMic();
    orbLevel = 0;
    orbBands.fill(0);
  }

  function startListening() {
    if (!SR || listening || busy) return;
    recogFinal = '';
    recogErrored = false;
    recogManualStop = false;
    var r;
    try { r = new SR(); } catch (e) { recogFailed('start'); return; }
    recog = r;
    r.lang = 'zh-CN';
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = function (ev) {
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var res = ev.results[i];
        if (res.isFinal) recogFinal += res[0].transcript;
        else interim += res[0].transcript;
      }
      var shown = (recogFinal + interim).trim();
      if (shown) { inputEl.value = shown; autoGrow(); }
      setVoiceStatus('listening', shown ? '听你说：' + shown : '听你说…');
    };
    r.onerror = function (ev) {
      recogErrored = true;
      recogFailed(ev && ev.error ? ev.error : 'error');
    };
    r.onend = function () {
      listening = false;
      recog = null;
      refreshVoiceUI();
      if (recogManualStop || recogErrored) return;
      var text = recogFinal.trim();
      if (text) {
        voiceRetry = 0;
        if (voiceChat) { send(text); }
        else setVoiceStatus('info', '听到了，检查一下再点发送，或直接按回车。');
      } else {
        recogFailed('no-speech');
      }
    };
    try {
      r.start();
      listening = true;
      refreshVoiceUI();
      setVoiceStatus('listening', '听你说…说完停顿一下就好');
    } catch (e) {
      listening = false;
      recogFailed('start');
    }
  }
  function stopListening(manual) {
    recogManualStop = !!manual;
    if (recog) {
      try { recog.stop(); } catch (e) { /* 已停 */ }
    }
    listening = false;
    refreshVoiceUI();
  }
  // 识别失败：连续模式自动重试一次，再失败就停下提示；单次模式直接提示
  function recogFailed(kind) {
    listening = false;
    refreshVoiceUI();
    if (kind === 'not-allowed' || kind === 'service-not-allowed') {
      voiceChat = false;
      refreshVoiceUI();
      setVoiceStatus('info', '麦克风没开权限，允许后点「语音聊天」再试，或打字聊。');
      return;
    }
    if (kind === 'aborted') { // 多为手动停止，不打扰
      if (!voiceChat) setVoiceStatus('', '');
      return;
    }
    if (voiceChat && voiceRetry < 1) {
      voiceRetry++;
      setVoiceStatus('listening', '没听清，再说一次…');
      setTimeout(function () { if (voiceChat && !busy) startListening(); }, 450);
      return;
    }
    var wasChat = voiceChat;
    voiceChat = false;
    refreshVoiceUI();
    setVoiceStatus('info', wasChat
      ? '还是没听清，先停一下。点「语音聊天」重新开始，或打字聊。'
      : '没听清，点麦克风再说一次，或打字聊。');
  }
  function startVoiceChat(ackText) {
    if (!SR) return;
    hideProactive();
    welcomed = true; // 语音开聊不再念长欢迎语
    openPanel(true);
    stopWakeListening(); // 进连续对话先停唤醒常听，免得听见自己的声音
    voiceChat = true;
    voiceRetry = 0;
    refreshVoiceUI();
    orbOn(); // 贾维斯光球登场
    // 借这次点击/唤醒手势解锁音频，之后朗读才出声；应答语云端优先
    if (speakOn) {
      setVoiceStatus('speaking', '小具正在说…');
      speakReply(ackText || '你好，我是小具，你说，我听着。', function () {
        if (voiceChat) startListening();
      }, { cloud: true });
      return;
    }
    startListening();
  }
  function stopVoiceChat(quiet) {
    voiceChat = false;
    orbOff();
    voiceRetry = 0;
    stopListening(true);
    stopSpeaking();
    refreshVoiceUI();
    if (wakeOn && wakeArmed) startWakeListening(); // 退出连续对话，唤醒继续常听
    if (!quiet) setVoiceStatus('info', '语音聊天已停止，打字或点「语音聊天」继续。');
    else setVoiceStatus(SR ? '' : 'info', SR ? '' : '当前浏览器不支持语音输入，可打字聊。');
  }

  /* ---------------- 语音唤醒 ----------------
   * 开关默认关、记 localStorage。开启后 continuous 识别常听，只在本机
   * 匹配唤醒词（识别可能听成近音字，匹配放宽），其他内容不发送不上传。
   * 听到 → 应答「哎，我在，你说」→ 进连续对话。识别被 Chrome 自动停掉
   * 就自动重启。诚实限制：需先点一次授权麦克风，页面开着才有效，
   * 关页面不监听，比较耗电（UI 小字已明示）。 */
  var WAKE_RE = /小(具|橘|菊|句|据)/;
  function startWakeListening() {
    if (!SR || !wakeOn || wakeRecog || voiceChat || listening || speaking || busy) return;
    var r;
    try { r = new SR(); } catch (e) { return; }
    wakeRecog = r;
    r.lang = 'zh-CN';
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = function (ev) {
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var transcript = ev.results[i][0].transcript || '';
        if (WAKE_RE.test(transcript)) {
          stopWakeListening();
          startVoiceChat('哎，我在，你说。');
          return;
        }
      }
    };
    r.onerror = function (ev) {
      var kind = ev && ev.error ? ev.error : '';
      if (kind === 'not-allowed' || kind === 'service-not-allowed') {
        wakeOn = false;
        try { localStorage.setItem(LS_WAKE, '0'); } catch (e) { /* 忽略 */ }
        wakeNoteEl.textContent = '麦克风没开权限，唤醒已关。允许麦克风后点「语音唤醒」再开。';
        refreshVoiceUI();
      }
      // 其他错误（no-speech/network 等）交给 onend 自动重启
    };
    r.onend = function () {
      if (wakeRecog === r) wakeRecog = null;
      refreshVoiceUI();
      if (wakeOn && wakeArmed && !voiceChat) {
        // Chrome 常听会自动停，稍等一下自动重启接着听
        if (wakeRestartTimer) clearTimeout(wakeRestartTimer);
        wakeRestartTimer = setTimeout(startWakeListening, 400);
      }
    };
    try {
      r.start();
      refreshVoiceUI();
    } catch (e) {
      wakeRecog = null;
      if (wakeRestartTimer) clearTimeout(wakeRestartTimer);
      wakeRestartTimer = setTimeout(startWakeListening, 1000);
    }
  }
  function stopWakeListening() {
    if (wakeRestartTimer) { clearTimeout(wakeRestartTimer); wakeRestartTimer = null; }
    if (wakeRecog) {
      var r = wakeRecog;
      wakeRecog = null;
      r.onend = null; // 主动停不触发自动重启
      try { r.stop(); } catch (e) { /* 已停 */ }
    }
    refreshVoiceUI();
  }
  wakeBtn.addEventListener('click', function () {
    if (!SR) return;
    wakeOn = !wakeOn;
    try { localStorage.setItem(LS_WAKE, wakeOn ? '1' : '0'); } catch (e) { /* 忽略 */ }
    if (wakeOn) {
      wakeArmed = true; // 这次点击就是授权手势
      wakeNoteEl.textContent = '唤醒开着，喊「小具小具」我就应答。只在本机认唤醒词、不上传；关页面就不听了，比较耗电。';
      startWakeListening();
    } else {
      stopWakeListening();
      wakeNoteEl.textContent = '开着时页面开着就会听「小具小具」，只在本机认唤醒词、不上传；关页面就不听了。需先授权麦克风，比较耗电。';
    }
    refreshVoiceUI();
  });

  micBtn.addEventListener('click', function () {
    if (!SR) return;
    if (voiceChat) { stopVoiceChat(); return; }
    if (listening) { stopListening(true); setVoiceStatus('', ''); return; }
    stopSpeaking(); // 开口前先让小具闭嘴
    startListening();
  });
  voiceChatBtn.addEventListener('click', function () {
    if (voiceChat) stopVoiceChat();
    else startVoiceChat();
  });
  voiceStatusEl.querySelector('.stop').addEventListener('click', function () {
    if (voiceChat) stopVoiceChat();
    else { stopListening(true); stopSpeaking(); setVoiceStatus('', ''); }
  });
  speakBtn.addEventListener('click', function () {
    if (!ttsOk) return;
    speakOn = !speakOn;
    try { localStorage.setItem(LS_SPEAK, speakOn ? '1' : '0'); } catch (e) { /* 忽略 */ }
    refreshVoiceUI();
    if (!speakOn && speaking) {
      stopSpeaking();
      if (voiceChat && !busy) startListening(); // 关播报不断连续对话
    }
  });
  initVoiceUI();

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function renderText(s) {
    return esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }
  function scrollDown() {
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  function addRow(who) {
    var row = document.createElement('div');
    row.className = 'eihk-ai-row ' + who;
    msgsEl.appendChild(row);
    return row;
  }
  function addBubble(who, text, isErr) {
    var row = addRow(who);
    var b = document.createElement('div');
    b.className = 'eihk-ai-bubble' + (isErr ? ' err' : '');
    b.innerHTML = renderText(text);
    row.appendChild(b);
    scrollDown();
    return row;
  }
  function addSources(row, sources, provider) {
    if (sources && sources.length) {
      var wrap = document.createElement('div');
      wrap.className = 'eihk-ai-srcs';
      sources.slice(0, 5).forEach(function (s) {
        if (!s || !s.link || !s.title) return;
        var chip = document.createElement('button');
        chip.className = 'eihk-ai-src';
        chip.innerHTML =
          '<span class="k">' + esc(TYPE_LABEL[s.type] || '条目') + '</span>' +
          '<span class="n">' + esc(s.title) + '</span>';
        chip.addEventListener('click', function () {
          closePanel();
          if (location.hash === s.link) {
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          } else {
            location.hash = s.link;
          }
        });
        wrap.appendChild(chip);
      });
      if (wrap.children.length) row.appendChild(wrap);
    }
    if (provider && PROVIDER_LABEL[provider]) {
      var p = document.createElement('div');
      p.className = 'eihk-ai-provider';
      p.textContent = PROVIDER_LABEL[provider];
      row.appendChild(p);
    }
    scrollDown();
  }

  function showQuick() {
    quickEl.innerHTML = '';
    QUICK_QUESTIONS.forEach(function (q) {
      var b = document.createElement('button');
      b.textContent = q;
      b.addEventListener('click', function () { send(q); });
      quickEl.appendChild(b);
    });
    quickEl.style.display = '';
  }

  function welcome() {
    if (welcomed) return;
    welcomed = true;
    addBubble('bot',
      '你好，我是小具，平台助手。脑子里装着整个平台的知识：12 门拆解课、81 台机器人和零部件档案、' +
      '25 张 AI 大模型卡片、77 条术语，还有每周大事件。\n' +
      '可以问我原理和参数，让我规划学习路径，说"考考我"我来出题；也可以直接让我动手，比如"打开宇树 G1 介绍""对比 G1 和夸父"。\n' +
      (SR ? '想语音聊就点下面「语音聊天」，对着我说就行；也可以开「语音唤醒」，喊我「小具小具」。' : ''));
    showQuick();
  }

  function openPanel(noFocus) {
    hideProactive();
    panel.classList.add('open');
    fab.setAttribute('aria-label', '关闭小具');
    welcome();
    if (!noFocus) setTimeout(function () { inputEl.focus(); }, 60);
  }
  function closePanel() {
    if (voiceChat || listening || speaking) stopVoiceChat(true); // 关面板即停语音
    panel.classList.remove('open');
    fab.setAttribute('aria-label', '打开小具，平台助手');
    if (document.activeElement === inputEl) inputEl.blur(); // 否则主动提示误判"正在打字"
  }
  fab.addEventListener('click', function () {
    if (panel.classList.contains('open')) closePanel(); else openPanel();
  });
  panel.querySelector('.eihk-ai-close').addEventListener('click', closePanel);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && panel.classList.contains('open')) closePanel();
  });

  function autoGrow() {
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(inputEl.scrollHeight, 96) + 'px';
  }
  inputEl.addEventListener('input', autoGrow);
  inputEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send(inputEl.value);
    }
  });
  sendBtn.addEventListener('click', function () { send(inputEl.value); });


  /* ---------------- 动手能力：本地意图导航 ----------------
   * 用户说「打开宇树 G1 介绍」这类明确指令时，不等模型回复，
   * 直接用站内数据匹配目标页并跳转；匹配不到才走 /api/chat
   * （服务端 action 协议兜底）。跳转后小具面板保持打开，
   * 语音模式读完确认语继续听下一句。 */
  // 归一化：去空格标点 + 语音识别变体（G一/鸡一→g1、玉树→宇树、全角→半角），
  // 否则用户口头说法和站内名称对不上，只会回文字不跳转（2026-12-29 实测）。
  function normName(s) {
    return String(s || '').toLowerCase()
      .replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); })
      .replace(/玉树|预树|羽树/g, '宇树')
      .replace(/跨父|夸付/g, '夸父')
      .replace(/鸡一|机一|积一/g, 'g1')
      .replace(/([a-z])一/g, '$11').replace(/([a-z])二/g, '$12')
      .replace(/([a-z])三/g, '$13').replace(/([a-z])四/g, '$14')
      .replace(/([a-z])五/g, '$15').replace(/([a-z])六/g, '$16')
      .replace(/[\s·・\-_/（）()【】\[\]，。！？、:：;；'"“”‘’]/g, '');
  }
  var SECTION_INTENTS = [
    { aliases: ['首页', '主页', '回到首页'], route: '#/', label: '首页' },
    { aliases: ['拆解课程', '拆解课', '三维课堂', '课程列表'], route: '#/courses/teardown', label: '拆解课程' },
    { aliases: ['减速器对比', '三大减速器', '减速器'], route: '#/reducers', label: '减速器对比' },
    { aliases: ['认识人形机器人', '机器人列表', '机器人档案', '机器人图鉴', '机器人页面', '机器人页', '人形机器人页面', '人形机器人'], route: '#/robots', label: '认识人形机器人' },
    { aliases: ['了解ai大模型', 'ai大模型', '大模型列表'], route: '#/ai', label: '了解 AI 大模型' },
    { aliases: ['术语词典', '术语'], route: '#/glossary', label: '术语词典' },
    { aliases: ['科技新闻', '新闻', '大事件'], route: '#/news', label: '科技新闻' },
    { aliases: ['数据采集'], route: '#/dc', label: '数据采集' },
    { aliases: ['数据质检'], route: '#/qc', label: '数据质检' },
    { aliases: ['编程实验室', '编程', '终端'], route: '#/lab', label: '编程实验室' },
    { aliases: ['我的学习', '学习中心'], route: '#/learning', label: '我的学习' },
  ];
  function intentIndex() {
    var idx = [];
    function add(alias, route, label, kind, id) {
      var a = normName(alias);
      if (a.length >= 2) idx.push({ alias: a, route: route, label: label, kind: kind, id: id || '' });
    }
    SECTION_INTENTS.forEach(function (sec) {
      sec.aliases.forEach(function (a) {
        add(a, sec.route, sec.label, 'section');
        add(a + '页面', sec.route, sec.label, 'section'); // 「机器人页面」「新闻页面」口头说法
      });
    });
    var D = window.SITE_DATA || {};
    ['robots', 'arms', 'parts'].forEach(function (list) {
      (D[list] || []).forEach(function (r) {
        if (!r || !r.id || !r.name) return;
        var route = '#/robots/' + r.id;
        add(r.name, route, r.name, 'robot', r.id);
        if (r.companyShort) add(r.companyShort + r.name, route, r.name, 'robot', r.id);
        // 中文简称：「夸父 KUAVO 4Pro」→「夸父」，用户口头只说简称
        var cjkHead = String(r.name).match(/^[\u4e00-\u9fff]{2,}/);
        if (cjkHead) add(cjkHead[0], route, r.name, 'robot', r.id);
      });
    });
    (D.courses || []).forEach(function (c) {
      if (!c || !c.id || !c.title) return;
      if (c.status && c.status !== 'live') return; // 未上线课程不导航（如滚柱丝杠）
      var route = '#/course/' + c.id;
      add(c.title, route, c.title, 'course', c.id);
      add(c.title.replace(/拆解$/, ''), route, c.title, 'course', c.id);
      if (c.en) add(c.en, route, c.title, 'course', c.id);
    });
    (D.aiCards || []).forEach(function (a) {
      if (a && a.id && a.name) add(a.name, '#/ai/' + a.id, a.name, 'ai', a.id);
    });
    (D.articles || []).forEach(function (a) {
      if (a && a.id && a.title) add(a.title, '#/article/' + a.id, a.title, 'article', a.id);
    });
    var terms = (window.GLOSSARY && window.GLOSSARY.terms) || [];
    terms.forEach(function (t) {
      if (t && t.id && t.t) add(t.t, '#/glossary/' + t.id, t.t, 'term', t.id);
    });
    return idx;
  }
  // 在归一化问句里找命中的实体：别名越长越优先（宇树G1 胜过 G1），
  // 同一页面只保留最佳别名；返回按得分排序、带出现位置的列表。
  function matchEntities(qn, kinds) {
    var byRoute = {};
    intentIndex().forEach(function (e) {
      if (kinds && kinds.indexOf(e.kind) === -1) return;
      var pos = qn.indexOf(e.alias);
      if (pos === -1) return;
      var score = e.alias.length * 10 + (e.alias === qn ? 100 : 0);
      var old = byRoute[e.route];
      if (!old || score > old.score) {
        byRoute[e.route] = { route: e.route, label: e.label, kind: e.kind, id: e.id, alias: e.alias, pos: pos, score: score };
      }
    });
    return Object.keys(byRoute).map(function (k) { return byRoute[k]; })
      .sort(function (a, b) { return b.score - a.score; });
  }
  function localIntent(q) {
    var text = String(q || '').replace(/^小(具|橘|菊|句|据)[，,、\s]*/, '');
    var qn = normName(text);
    if (!qn) return null;
    // 对比两款机器人：「对比宇树G1和夸父」「把G1和H1对比一下」
    if (/对比|比较/.test(text)) {
      var bots = matchEntities(qn, ['robot'])
        .sort(function (a, b) { return a.pos - b.pos; }).slice(0, 3);
      if (bots.length >= 2) {
        var names = bots.map(function (b) { return b.label; }).join(' 和 ');
        return {
          type: 'compare',
          route: '#/robots/compare?ids=' + bots.map(function (b) { return b.id; }).join(','),
          reply: '好，把 ' + names + ' 放到对比页了，参数差异高亮标出来了。',
        };
      }
    }
    // 打开测验：「打开谐波减速器测验」「去做数据采集练习题」
    if (/(测验|练习题|做题)/.test(text) && /(打开|去|带我|做|开始)/.test(text)) {
      if (/数据采集/.test(text)) {
        return { type: 'quiz', route: '#/dc/quiz', reply: '好，带你去做数据采集的测验。' };
      }
      var course = matchEntities(qn, ['course'])[0];
      if (course) {
        return { type: 'quiz', route: course.route + '?tab=quiz', reply: '好，带你去做《' + course.label + '》的测验。' };
      }
    }
    // 站内搜索：「搜一下谐波减速器」「帮我搜索灵巧手」
    var sm = text.match(/(?:帮我|帮忙|请)?(?:站内)?(?:搜索|搜一下|搜一搜)\s*(.+)/);
    if (sm) {
      var kw = sm[1].replace(/(的内容|一下|。|！|？|\?)+$/, '').trim();
      if (kw.length >= 2 && kw.length <= 30) {
        return { type: 'search', route: '#/search?q=' + encodeURIComponent(kw), reply: '好，帮你在站内搜「' + kw + '」。' };
      }
    }
    // 打开某页：动词放宽（2026-12-29 实测「我想看/看一下/查看/跳转」全没跳）。
    // 强动词（打开/进入/带我…）无条件跳；弱动词（看/去…）遇纯提问不跳；
    // 无动词但整句就是「目标名+介绍/页面」也跳。
    var strongNav = /(打开|点开|进入|进到|跳转|跳到|带我|去看|去到|导航)/.test(text);
    var weakNav = /(我想看|想看|看一下|看看|查看|去|看)/.test(text);
    var isQuestion = /(是什么|多少钱|价格|参数|为什么|怎么|区别|哪个|哪些|多少|吗[。？?]?$|[？?])/.test(text);
    if (strongNav || (weakNav && !isQuestion)) {
      var best = matchEntities(qn)[0];
      if (best) {
        return { type: 'navigate', route: best.route, reply: '好，带你去看「' + best.label + '」。' };
      }
    }
    if (!isQuestion) {
      var core = qn.replace(/(的)?(介绍|页面|详情页|详情|主页)$/, '');
      var exact = matchEntities(qn).filter(function (e) { return e.alias === qn; })[0] ||
        matchEntities(core).filter(function (e) { return e.alias === core; })[0];
      if (exact && core.length >= 2) {
        return { type: 'navigate', route: exact.route, reply: '好，带你去看「' + exact.label + '」。' };
      }
    }
    return null;
  }
  var ROUTE_RE = /^#\/[a-zA-Z0-9/_?=&%,-]*$/;
  function execAction(action) {
    if (!action || !action.route || !ROUTE_RE.test(action.route)) return false;
    if (location.hash === action.route) {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else {
      location.hash = action.route;
    }
    return true; // 面板保持打开，不 closePanel
  }

  function send(text) {
    var q = String(text || '').trim();
    if (!q || busy) return;
    // 本地意图命中（打开某页/对比/搜索/测验）：直接动手，不等模型
    var intent = localIntent(q);
    if (intent) {
      stopSpeaking();
      quickEl.style.display = 'none';
      inputEl.value = '';
      autoGrow();
      addBubble('me', q);
      addBubble('bot', intent.reply);
      history.push({ role: 'user', content: q });
      history.push({ role: 'assistant', content: intent.reply });
      if (history.length > 20) history = history.slice(-20);
      execAction(intent);
      if (voiceChat) {
        speakReply(intent.reply, function () {
          if (voiceChat && !busy) startListening(); // 跳完页继续听下一句
        }, { cloud: true });
      } else if (speakOn) {
        speakReply(intent.reply);
      }
      return;
    }
    busy = true;
    sendBtn.disabled = true;
    stopSpeaking(); // 新问题打断上一句朗读
    if (voiceChat) setVoiceStatus('thinking', '思考中…');
    quickEl.style.display = 'none';
    inputEl.value = '';
    autoGrow();
    addBubble('me', q);

    var typingRow = addRow('bot');
    var typing = document.createElement('div');
    typing.className = 'eihk-ai-bubble eihk-ai-typing';
    typing.innerHTML = '<i></i><i></i><i></i>';
    typingRow.appendChild(typing);
    scrollDown();

    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: q, history: history.slice(-10), voice: !!voiceChat }),
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { status: res.status, data: data };
        });
      })
      .then(function (r) {
        typingRow.remove();
        var replyText = '';
        if (r.status === 200 && r.data.reply) {
          replyText = r.data.reply;
          var row = addBubble('bot', r.data.reply);
          addSources(row, r.data.sources, r.data.provider);
          if (r.data.action) execAction(r.data.action); // 小具动手跳转，面板保持打开
          history.push({ role: 'user', content: q });
          history.push({ role: 'assistant', content: r.data.reply });
          if (history.length > 20) history = history.slice(-20);
        } else if (r.status === 503 || r.data.code === 'not_configured') {
          replyText = '小具正在配置中，马上就好，稍后再来试试。';
          addBubble('bot', replyText, true);
        } else {
          replyText = r.data.error || '出了点小问题，稍后再试。';
          addBubble('bot', replyText, true);
        }
        return replyText;
      })
      .catch(function () {
        typingRow.remove();
        var replyText = '网络好像不太通，检查一下连接再问我。';
        addBubble('bot', replyText, true);
        return replyText;
      })
      .then(function (replyText) {
        busy = false;
        sendBtn.disabled = false;
        if (voiceChat) {
          // 连续对话：云端神经语音读回复，读完自动开麦听下一句（播报关则直接听）
          speakReply(replyText, function () {
            if (voiceChat && !busy) startListening();
          }, { cloud: true });
        } else {
          if (speakOn) speakReply(replyText);
          inputEl.focus();
        }
      });
  }

  /* ---------------- 主动接待（大堂接待模式） ----------------
   * 进站主动打招呼 + 切板块贴合提示，全是本地文案，不调 /api/chat。
   * 频率铁律：打招呼每天最多一次；每板块提示每天最多一次；
   * 关掉接待气泡后本次访问不再主动弹；"别再主动弹出"永久关（localStorage）；
   * 聊天打开 / 正在打字 / 页面不可见时绝不弹。 */
  var LS_NO = 'eihk-ai-no-proactive';
  var LS_GREET = 'eihk-ai-greet-date';
  var LS_TIPS = 'eihk-ai-tips';
  var sessionQuiet = false;   // 本次访问不再主动弹
  var greetEl = null;
  var tipEl = null;
  var greetTimer = null;
  var tipTimer = null;
  var greetAutoTimer = null;
  var tipCloseCount = 0;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 无痕模式等，忽略 */ } }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function proactiveOff() { return lsGet(LS_NO) === '1'; }
  function panelOpen() { return panel.classList.contains('open'); }
  function userTyping() {
    var a = document.activeElement;
    return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' ||
      a.tagName === 'SELECT' || a.isContentEditable);
  }
  function canPop() {
    return !sessionQuiet && !proactiveOff() && !document.hidden &&
      !panelOpen() && !userTyping();
  }
  function hideProactive() {
    if (greetEl) { greetEl.classList.remove('show'); }
    if (tipEl) { tipEl.classList.remove('show'); }
    if (greetAutoTimer) { clearTimeout(greetAutoTimer); greetAutoTimer = null; }
  }
  function neverProactive() {
    lsSet(LS_NO, '1');
    sessionQuiet = true;
    hideProactive();
  }
  // 点接待选项/提示动作：打开面板并自动提问（忙时等上一答结束）
  function askFromProactive(q) {
    hideProactive();
    welcomed = true; // 接待卡已经打过招呼，不再重复长欢迎语
    openPanel();
    var tries = 0;
    (function go() {
      if (!busy) { send(q); return; }
      if (++tries > 40) return;
      setTimeout(go, 250);
    })();
  }

  /* ---- 进站打招呼 ---- */
  var GREET_OPTIONS = [
    { label: '新手从哪开始学', q: '我是新手，想学人形机器人，从哪开始学？' },
    { label: '看 3D 拆解课', q: '带我看看 3D 拆解课，先学哪门好？' },
    { label: '今天有什么大事件', q: '今天具身智能和 AI 有什么大事件？' },
    { label: '考考我', q: '考考我，出道题' },
  ];

  function buildGreet() {
    var el = document.createElement('div');
    el.className = 'eihk-ai-greet';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '小具打招呼');
    var opts = GREET_OPTIONS.map(function (o, i) {
      return '<button data-i="' + i + '">' + esc(o.label) + '</button>';
    }).join('');
    el.innerHTML =
      '<div class="hd"><span class="ava">' + ROBOT_SVG + '</span>' +
      '<span class="tt">你好，我是小具</span>' +
      '<button class="x" aria-label="关闭">×</button></div>' +
      '<div class="tx">欢迎来到具身智能人形机器人知识平台。' +
      '你是刚入门，还是行业里的？想学什么、找什么，跟我说，我带你逛，全程陪学。</div>' +
      '<div class="opts">' + opts + '</div>' +
      '<button class="voicebtn" type="button"' + (SR ? '' : ' disabled title="当前浏览器不支持语音输入，可打字"') + '>' +
      MIC_SVG + '<span>' + (SR ? '语音聊天，对着我说' : '语音聊天（当前浏览器不支持）') + '</span></button>' +
      '<div class="ft"><button class="never">别再主动弹出</button></div>';
    el.querySelector('.x').addEventListener('click', function () {
      sessionQuiet = true; // 关过之后本次访问不再主动弹
      hideProactive();
    });
    el.querySelector('.never').addEventListener('click', neverProactive);
    el.querySelector('.voicebtn').addEventListener('click', function () {
      hideProactive();
      startVoiceChat(); // 点麦克风直接开聊（连续对话）
    });
    Array.prototype.forEach.call(el.querySelectorAll('.opts button'), function (b) {
      b.addEventListener('click', function () {
        askFromProactive(GREET_OPTIONS[Number(b.getAttribute('data-i'))].q);
      });
    });
    document.body.appendChild(el);
    return el;
  }

  function showGreet() {
    if (!canPop()) return;
    if (!greetEl) greetEl = buildGreet();
    lsSet(LS_GREET, todayStr()); // 弹出即记账：同一访客一天最多一次
    // 下一帧再加 show，让滑入动画生效
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { greetEl.classList.add('show'); });
    });
    if (greetAutoTimer) clearTimeout(greetAutoTimer);
    greetAutoTimer = setTimeout(hideProactive, 30000); // 没人理就自己收起，不纠缠
  }

  // 返回 true 表示已安排打招呼（此时不再叠加首屏板块提示）
  function maybeGreet() {
    if (proactiveOff() || lsGet(LS_GREET) === todayStr()) return false;
    greetTimer = setTimeout(function fire() {
      if (document.hidden) { // 页面不可见不弹，等切回来再说
        document.addEventListener('visibilitychange', function onVis() {
          if (document.hidden) return;
          document.removeEventListener('visibilitychange', onVis);
          fire();
        });
        return;
      }
      if (panelOpen()) { // 访客已自己打开聊天，不用再接待，今天也不再弹
        lsSet(LS_GREET, todayStr());
        return;
      }
      showGreet();
    }, 1500);
    return true;
  }

  /* ---- 板块接待提示 ---- */
  function lookupName(list, id, field) {
    try {
      var arr = window.SITE_DATA && window.SITE_DATA[list];
      if (!arr) return null;
      for (var i = 0; i < arr.length; i++) {
        if (arr[i] && arr[i].id === id && arr[i][field]) return String(arr[i][field]);
      }
    } catch (e) { /* 取不到就用通用话术 */ }
    return null;
  }

  // hash 路由 → 板块接待话术；null = 这个页面不打扰
  function sectionTip(hash) {
    var h = String(hash || '').replace(/^#/, '');
    var seg = h.split('?')[0].split('/').filter(Boolean); // ['course','harmonic']
    var id = seg[1] ? decodeURIComponent(seg[1]) : '';
    switch (seg[0] || '') {
      case 'course': {
        var t = lookupName('courses', id, 'title');
        return {
          key: 'course',
          text: t
            ? '你正在看《' + t + '》这门拆解课。要我先用一分钟给你讲清它的原理，再陪你拆 3D 模型吗？'
            : '这门拆解课有能旋转缩放的 3D 模型，还能点零件单独放大看。要我先用一分钟给你讲清原理吗？',
          action: '好，讲讲原理',
          q: t ? '用一分钟给我讲清《' + t + '》这门课的原理' : '用一分钟给我讲清这门拆解课的原理',
        };
      }
      case 'courses':
        return { key: 'courses', text: '拆解课都在这儿了，关节、灵巧手、传感器、减速器都有 3D 模型能拆开看。不知道先学哪门？我给你排个顺序。', action: '给我排顺序', q: '拆解课先学哪门好？给我推荐一个学习顺序' };
      case 'reducers':
        return { key: 'reducers', text: '这里是行星、谐波、RV 三大减速器的对比。它们到底差在哪、关节里该用哪个，要我给你讲清吗？', action: '讲讲区别', q: '行星、谐波、RV 三大减速器有什么区别？关节里分别用在哪？' };
      case 'robots': {
        if (id) {
          var rn = lookupName('robots', id, 'name');
          return {
            key: 'robots',
            text: rn ? '在看' + rn + '呀。要我给你讲讲它的亮点和关键参数吗？'
                     : '这台机器人的档案在这儿。要我给你讲讲它的亮点和关键参数吗？',
            action: '讲讲这台', q: rn ? '给我讲讲' + rn + '的亮点和关键参数' : '给我讲讲这台机器人的亮点和关键参数',
          };
        }
        return { key: 'robots', text: '机器人图鉴在这儿。想找哪款机器人？我帮你挑，也可以给你对比两款。', action: '帮我挑一款', q: '帮我挑一款值得了解的人形机器人，说说为什么' };
      }
      case 'ai': {
        if (id) {
          var an = lookupName('aiCards', id, 'name');
          return {
            key: 'ai',
            text: an ? '在看' + an + '呀。要我给你讲讲它强在哪、适合干什么吗？'
                    : '这个大模型的卡片在这儿。要我给你讲讲它强在哪、适合干什么吗？',
            action: '讲讲这个模型', q: an ? '给我讲讲' + an + '强在哪、适合干什么' : '给我讲讲这个大模型强在哪、适合干什么',
          };
        }
        return { key: 'ai', text: 'AI 大模型都在这儿了。想了解哪个，或者不知道该用哪个？我帮你选。', action: '帮我选模型', q: '这么多 AI 大模型，我该用哪个？帮我选一下' };
      }
      case 'glossary':
        return { key: 'glossary', text: '术语词典在这儿。哪个词看不懂，直接问我，我用大白话给你讲。', action: '举个例子讲讲', q: '举个例子，用大白话给我讲讲 VLA 是什么意思' };
      case 'news':
        return { key: 'news', text: '科技新闻每小时都在更新，页面顶部还有每周、每月大事件总结。要我给你讲讲这周的大事件吗？', action: '讲讲本周大事件', q: '这周具身智能和 AI 有什么大事件？' };
      case 'dc':
        return { key: 'dc', text: '这里是数据采集：遥操作、动捕、仿真数据怎么来。要我给你讲讲机器人是怎么"喂"数据的吗？', action: '讲讲数据采集', q: '人形机器人的训练数据是怎么采集的？' };
      case 'qc':
        return { key: 'qc', text: '这里是数据质检：采回来的数据怎么查、怎么筛。要我给你讲讲为什么数据质量比数量重要吗？', action: '讲讲数据质检', q: '为什么机器人训练数据质量比数量重要？' };
      case 'article':
        return { key: 'article', text: '这篇文章看不懂的地方，或者想让我用更简单的话讲一遍，随时喊我。', action: '简单讲一遍', q: '把这篇文章用简单的话给我讲一遍' };
      default:
        return null; // 首页（打招呼覆盖）、学习/账号/设置/搜索等工具页不打扰
    }
  }

  function tipsShownToday() {
    try {
      var v = JSON.parse(lsGet(LS_TIPS) || 'null');
      if (v && v.date === todayStr() && Array.isArray(v.sections)) return v.sections;
    } catch (e) { /* 坏数据当没记过 */ }
    return [];
  }
  function recordTip(key) {
    var sections = tipsShownToday();
    if (sections.indexOf(key) === -1) sections.push(key);
    lsSet(LS_TIPS, JSON.stringify({ date: todayStr(), sections: sections }));
  }

  function buildTip(tip) {
    var el = document.createElement('div');
    el.className = 'eihk-ai-greet eihk-ai-tip';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '小具提示');
    el.innerHTML =
      '<div class="hd"><span class="ava">' + ROBOT_SVG + '</span>' +
      '<span class="tt">小具 · 平台助手</span>' +
      '<button class="x" aria-label="关闭提示">×</button></div>' +
      '<div class="tx"></div>' +
      '<button class="act"></button>' +
      '<button class="voicebtn" type="button"' + (SR ? '' : ' disabled title="当前浏览器不支持语音输入，可打字"') + '>' +
      MIC_SVG + '<span>' + (SR ? '语音聊天，对着我说' : '语音聊天（当前浏览器不支持）') + '</span></button>' +
      '<div class="ft"><button class="never">别再主动弹出</button></div>';
    el.querySelector('.tx').textContent = tip.text;
    var act = el.querySelector('.act');
    act.textContent = tip.action;
    act.addEventListener('click', function () { askFromProactive(tip.q); });
    el.querySelector('.voicebtn').addEventListener('click', function () {
      hideProactive();
      startVoiceChat();
    });
    el.querySelector('.x').addEventListener('click', function () {
      hideProactive();
      if (++tipCloseCount >= 2) sessionQuiet = true; // 连关两次，本次访问安静
    });
    el.querySelector('.never').addEventListener('click', neverProactive);
    document.body.appendChild(el);
    return el;
  }

  function maybeTip(delay) {
    if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; }
    var tip = sectionTip(location.hash);
    if (!tip) return;
    if (tipsShownToday().indexOf(tip.key) !== -1) return; // 每板块每天最多一次
    var hashAtSchedule = location.hash;
    tipTimer = setTimeout(function () {
      tipTimer = null;
      if (location.hash !== hashAtSchedule) return; // 已经切走了
      if (greetEl && greetEl.classList.contains('show')) return; // 接待卡在，不叠弹
      if (!canPop()) return; // 聊天中/打字中/不可见：不弹，也不消耗今日名额
      if (tipsShownToday().indexOf(tip.key) !== -1) return;
      if (tipEl) tipEl.remove();
      tipEl = buildTip(tip);
      recordTip(tip.key);
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { if (tipEl) tipEl.classList.add('show'); });
      });
    }, delay || 1200);
  }

  window.addEventListener('hashchange', function () {
    if (tipEl) tipEl.classList.remove('show');
    maybeTip(1200);
  });

  // 启动：先打招呼；今天已打过招呼则直接看当前板块要不要接待提示
  if (!maybeGreet()) maybeTip(2000);
})();
