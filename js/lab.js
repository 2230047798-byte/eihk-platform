/* 编程实验室：黑色编辑器（CodeMirror 5 自托管）+ xterm.js 终端（多标签会话）
   + 浏览器内 Python（Pyodide 懒加载）+ 可视化操作面板 + SSH 真连接
   （SSH 协议在浏览器端，/api/ssh 只做 WebSocket<->TCP 字节代理）。
   由 app.js 路由 #/lab 懒加载，window.initLab(root) 渲染。 */
(function () {
  'use strict';

  var EXAMPLES = [
    { id: 'joint', name: '关节角度计算.py', code: [
      '# 关节角度计算：已知大腿/小腿长度与目标落脚点，求髋、膝关节角',
      'import math', '',
      'L1, L2 = 0.35, 0.35          # 大腿、小腿长度（米，示例值）',
      'x, y = 0.20, -0.55           # 脚相对髋关节的目标位置（米）', '',
      'd2 = x * x + y * y',
      'cos_knee = (d2 - L1 * L1 - L2 * L2) / (2 * L1 * L2)',
      'knee = math.acos(max(-1, min(1, cos_knee)))',
      'hip = math.atan2(y, x) - math.atan2(L2 * math.sin(knee), L1 + L2 * math.cos(knee))', '',
      'print(f"髋关节角 hip  = {math.degrees(hip):.1f}°")',
      'print(f"膝关节角 knee = {math.degrees(knee):.1f}°")',
      'print("拖动下方滑杆改 x、y，再点运行")'
    ].join('\n') },
    { id: 'reducer', name: '减速比计算.py', code: [
      '# 减速比计算：电机转速/扭矩经减速器后到关节输出端',
      'def joint_output(motor_rpm, motor_torque_nm, ratio, efficiency=0.85):',
      '    return motor_rpm / ratio, motor_torque_nm * ratio * efficiency', '',
      'for name, ratio in [("行星", 4), ("RV", 33), ("谐波", 50)]:',
      '    rpm, torque = joint_output(3000, 0.5, ratio)',
      '    print(f"{name}减速器 {ratio}:1 -> 输出 {rpm:.1f} rpm, {torque:.1f} N·m")', '',
      'print("减速比越大，关节转得越慢、劲越大")'
    ].join('\n') },
    { id: 'motors', name: '电机编号查询.py', code: [
      '# 电机编号查询（示例数据：教学编号，非任何厂商官方编号）',
      'MOTORS = {',
      '    1: ("左髋侧摆", "髋部"), 2: ("左髋俯仰", "髋部"),',
      '    3: ("左膝", "大腿下端"), 4: ("左踝", "小腿下端"),',
      '    5: ("右髋侧摆", "髋部"), 6: ("右髋俯仰", "髋部"),',
      '    7: ("右膝", "大腿下端"), 8: ("右踝", "小腿下端"),',
      '    9: ("腰部旋转", "躯干"), 10: ("左肩", "肩部"),',
      '    11: ("左肘", "大臂"), 12: ("右肩", "肩部"),',
      '    13: ("右肘", "大臂"), 14: ("颈部", "头部"),',
      '}', '',
      'def find_motor(no):',
      '    name, where = MOTORS.get(no, ("未找到", "-"))',
      '    print(f"{no} 号电机：{name}，位于{where}")', '',
      'for no in (3, 9, 14):',
      '    find_motor(no)',
      'print(f"共 {len(MOTORS)} 个关节电机（示例）")'
    ].join('\n') }
  ];

  var pyodide = null, pyodideLoading = null, editor = null, currentExample = EXAMPLES[0];
  var sessions = [], activeSession = null, sessionSeq = 0;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      if (document.querySelector('script[src="' + src + '"]')) return resolve();
      var s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = function () { reject(new Error(src)); };
      document.head.appendChild(s);
    });
  }
  function loadCss(href) {
    if (document.querySelector('link[href="' + href + '"]')) return;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href;
    document.head.appendChild(l);
  }
  function ensurePyodide(onStage) {
    if (pyodide) return Promise.resolve(pyodide);
    if (pyodideLoading) return pyodideLoading;
    var bases = ['https://cdn.jsdelivr.net/pyodide/v0.26.4/full/', 'https://cdnjs.cloudflare.com/ajax/libs/pyodide/0.26.4/'];
    function tryBase(i) {
      if (i >= bases.length) return Promise.reject(new Error('Python 环境加载失败，请检查网络后重试'));
      onStage('正在加载 Python 运行环境（约 6~10MB，首次较慢）…');
      return loadScript(bases[i] + 'pyodide.js').then(function () {
        onStage('下载完成，正在初始化 Python…');
        return window.loadPyodide({ indexURL: bases[i] });
      }).catch(function () { return tryBase(i + 1); });
    }
    pyodideLoading = tryBase(0).then(function (py) { pyodide = py; return py; })
      .catch(function (e) { pyodideLoading = null; throw e; });
    return pyodideLoading;
  }

  window.initLab = function (root) {
    sessions = []; activeSession = null;
    root.innerHTML =
    '<div class="page lab-page">' +
    '<div class="page-head"><div class="crumb"><a href="#/">首页</a> / 编程实验室</div>' +
    '<h1>编程实验室 <span class="lab-en">CODE LAB</span></h1>' +
    '<p class="sub">不用懂编程也能玩：点按钮就能操作，终端里会同步显示对应命令，看着看着就学会了。也可以直接改代码点运行，还能 SSH 连到你自己的机器人。</p></div>' +

    '<div class="lab-panel" aria-label="可视化操作面板">' +
      '<div class="lab-panel-btns">' +
        '<button type="button" class="lab-pbtn primary" id="p-run">▶ 运行示例</button>' +
        '<button type="button" class="lab-pbtn" id="p-ls">📁 查看文件</button>' +
        '<button type="button" class="lab-pbtn" id="p-status">📊 系统状态</button>' +
        '<button type="button" class="lab-pbtn" id="p-connect">🔌 连接设备</button>' +
        '<button type="button" class="lab-pbtn" id="p-clear">🧹 清屏</button>' +
      '</div>' +
      '<div class="lab-sliders">' +
        '<label>脚往前伸 x <b id="v-x">0.20</b> 米<input type="range" id="s-x" min="-0.30" max="0.45" step="0.01" value="0.20"></label>' +
        '<label>脚往下踩 y <b id="v-y">-0.55</b> 米<input type="range" id="s-y" min="-0.68" max="-0.25" step="0.01" value="-0.55"></label>' +
        '<span class="lab-slider-note">拖动滑杆，代码里的 x、y 会跟着变，再点「运行示例」看关节角度</span>' +
      '</div>' +
    '</div>' +

    '<div class="lab-ide">' +
      '<div class="lab-titlebar"><span class="lab-dot r"></span><span class="lab-dot y"></span><span class="lab-dot g"></span>' +
      '<span class="lab-title">编程实验室 — Python 编辑器 + 终端</span>' +
      '<span class="lab-actions"><button type="button" class="lab-btn run" id="lab-run">▶ 运行</button></span></div>' +
      '<div class="lab-tabs" id="lab-tabs">' +
        EXAMPLES.map(function (e, i) { return '<button type="button" class="lab-tab' + (i === 0 ? ' on' : '') + '" data-ex="' + e.id + '">' + esc(e.name) + '</button>'; }).join('') +
      '</div>' +
      '<div class="lab-editor-wrap"><textarea id="lab-editor" aria-label="Python 代码编辑器"></textarea></div>' +
      '<div class="lab-term-wrap" id="lab-term-wrap">' +
      '<div class="lab-term-head"><span class="lab-term-title">终端</span><span class="lab-session-tabs" id="lab-session-tabs"></span>' +
        '<span class="lab-term-tools">' +
          '<button type="button" class="lab-tbtn" id="t-new" title="新建一个本地练习会话">＋ 新建</button>' +
          '<button type="button" class="lab-tbtn" id="t-split" title="两个会话并排看">分屏</button>' +
          '<button type="button" class="lab-tbtn" id="t-cmdlib" title="常用命令，点一下就执行">📚 命令库</button>' +
          '<button type="button" class="lab-tbtn" id="t-find" title="在终端输出里查找 (Ctrl+F)">🔍 查找</button>' +
          '<button type="button" class="lab-tbtn" id="t-copy" title="复制选中的文字">复制</button>' +
          '<button type="button" class="lab-tbtn" id="t-clear" title="清屏 (Ctrl+L)">清屏</button>' +
          '<button type="button" class="lab-tbtn" id="t-font-dec" title="字号减小">A−</button>' +
          '<button type="button" class="lab-tbtn" id="t-font-inc" title="字号加大">A＋</button>' +
          '<button type="button" class="lab-tbtn" id="t-theme" title="切换终端配色">🎨 主题</button>' +
          '<button type="button" class="lab-tbtn" id="t-full" title="终端全屏">⛶ 全屏</button>' +
        '</span></div>' +
      '<div class="lab-findbar" id="lab-findbar" hidden>' +
        '<input id="find-input" type="text" placeholder="查找终端里的文字…" autocomplete="off" aria-label="查找终端内容">' +
        '<span class="lab-find-count" id="find-count"></span>' +
        '<button type="button" class="lab-tbtn" id="find-prev" title="上一个">↑</button>' +
        '<button type="button" class="lab-tbtn" id="find-next" title="下一个">↓</button>' +
        '<button type="button" class="lab-tbtn" id="find-close" title="关闭查找">×</button>' +
      '</div>' +
      '<div class="lab-term-main">' +
        '<div class="lab-term-host" id="lab-term-host"></div>' +
        '<aside class="lab-cmdlib" id="lab-cmdlib" hidden aria-label="常用命令库"></aside>' +
      '</div>' +
      '<div class="lab-complete" id="lab-complete" hidden></div>' +
      '<div class="lab-ctxmenu" id="lab-ctxmenu" hidden></div>' +
      '<div class="lab-vkeys" id="lab-vkeys" aria-label="虚拟键盘工具条"></div>' +
      '<div class="lab-term-status" id="lab-term-status" role="status"></div>' +
      '</div>' +
    '</div>' +

    '<section class="lab-ssh" id="lab-ssh">' +
      '<h2>连接我的机器人 / 服务器（SSH）</h2>' +
      '<p class="sub">填你自己设备的公网地址和账号，点连接，终端里就能直接敲命令。密码只在你浏览器里用，不保存、不上传到本站服务器（本站只转发加密字节）。家里内网地址（192.168…）从公网连不到，需要公网 IP、路由器端口映射或隧道地址。</p>' +
      '<div class="lab-ssh-form">' +
        '<label>主机地址<input id="ssh-host" type="text" placeholder="公网 IP 或域名" autocomplete="off"></label>' +
        '<label>端口<input id="ssh-port" type="number" value="22" min="1" max="65535"></label>' +
        '<label>用户名<input id="ssh-user" type="text" placeholder="如 unitree" autocomplete="off"></label>' +
        '<label>密码<input id="ssh-pass" type="password" placeholder="不保存" autocomplete="off"></label>' +
        '<button type="button" class="lab-btn run" id="ssh-connect">连接</button>' +
        '<button type="button" class="lab-btn" id="ssh-save">保存主机</button>' +
      '</div>' +
      '<div class="lab-saved" id="ssh-saved"></div>' +
      '<p class="lab-ssh-status" id="ssh-status" role="status"></p>' +
    '</section>' +

    '<section class="lab-model">' +
      '<h2>小模型运行台（机器人感知演示）</h2>' +
      '<div class="lab-model-box">' +
        '<p class="sub">点一下，浏览器里直接跑一个目标检测小模型（YOLOS-tiny，量化版约 9.7MB，Apache-2.0），在图片上画出它认出的东西。首次要下载模型，之后浏览器缓存。机器人感知的第一步就是「看见并认出」。</p>' +
        '<div class="lab-panel-btns">' +
          '<button type="button" class="lab-pbtn primary" id="m-run">👁 用示例图检测</button>' +
          '<label class="lab-pbtn" for="m-file" style="cursor:pointer">🖼 上传我的图片</label>' +
          '<input type="file" id="m-file" accept="image/*" hidden>' +
        '</div>' +
        '<div class="lab-model-stage" id="m-stage"><img id="m-img" src="assets/robots/unitree-g1.webp" alt="示例机器人图片"><canvas id="m-canvas"></canvas></div>' +
        '<p class="lab-model-status" id="m-status" role="status">还没运行。模型在你浏览器本地推理，图片不上传。</p>' +
        '<div class="lab-model-results" id="m-results"></div>' +
      '</div>' +
    '</section>' +
    '</div>';

    /* ---------- 终端会话（xterm.js 多标签 + 工具栏/命令库/历史/查找） ---------- */
    var termHost = root.querySelector('#lab-term-host');
    var tabsHost = root.querySelector('#lab-session-tabs');
    var termWrap = root.querySelector('#lab-term-wrap');
    var statusBar = root.querySelector('#lab-term-status');
    var PROMPT = 'lab@robot:~$ ';
    var THEMES = [
      { id: 'black', name: '经典黑', bg: '#010409', theme: { background: '#010409', foreground: '#d6deeb', cursor: '#7ee787', cursorAccent: '#010409', selectionBackground: 'rgba(56,139,253,.45)', green: '#7ee787', blue: '#79c0ff', yellow: '#e3b341', red: '#ff7b72' } },
      { id: 'blue', name: '深蓝', bg: '#0a1628', theme: { background: '#0a1628', foreground: '#cfe3ff', cursor: '#ffb454', cursorAccent: '#0a1628', selectionBackground: 'rgba(255,180,84,.35)', green: '#7ee787', blue: '#79c0ff', yellow: '#e3b341', red: '#ff7b72' } },
      { id: 'green', name: '护眼绿', bg: '#0c1a12', theme: { background: '#0c1a12', foreground: '#c8e6c9', cursor: '#a5d6a7', cursorAccent: '#0c1a12', selectionBackground: 'rgba(129,199,132,.4)', green: '#a5d6a7', blue: '#81d4fa', yellow: '#dce775', red: '#ef9a9a' } }
    ];
    var themeIdx = Math.max(0, THEMES.findIndex(function (t) { return t.id === localStorage.getItem('eihk-lab-term-theme'); }));
    var termFont = Math.min(20, Math.max(10, Number(localStorage.getItem('eihk-lab-term-font')) || 13));
    var splitSession = null;
    var cmdHistory = [];
    try { cmdHistory = JSON.parse(localStorage.getItem('eihk-lab-history') || '[]'); } catch (e) { cmdHistory = []; }
    function pushHistory(cmd) {
      if (!cmd || cmdHistory[cmdHistory.length - 1] === cmd) return;
      cmdHistory.push(cmd);
      if (cmdHistory.length > 200) cmdHistory = cmdHistory.slice(-200);
      try { localStorage.setItem('eihk-lab-history', JSON.stringify(cmdHistory)); } catch (e) {}
    }

    /* 常用命令库：点一下执行（SSH 会话发真机，本地练习给人话说明），✎ 只填入不执行 */
    var CMDLIB = [
      { cat: '系统', items: [
        { cmd: 'uname -a', desc: '看系统版本信息' },
        { cmd: 'uptime', desc: '机器开机运行了多久、忙不忙' },
        { cmd: 'df -h', desc: '磁盘还剩多少空间' },
        { cmd: 'free -h', desc: '内存用了多少' },
        { cmd: 'top', desc: '谁在吃资源（按 q 退出）' },
        { cmd: 'date', desc: '看机器上的时间对不对' }
      ] },
      { cat: '文件', items: [
        { cmd: 'ls -la', desc: '列出当前文件夹所有文件' },
        { cmd: 'pwd', desc: '我现在在哪个文件夹' },
        { cmd: 'cd ..', desc: '回到上一层文件夹' },
        { cmd: 'cd ~', desc: '回到自己的家目录' },
        { cmd: 'cat ', desc: '看文件内容（后面填文件名）', fill: true },
        { cmd: 'tail -f ', desc: '实时盯着日志文件（后面填文件名）', fill: true }
      ] },
      { cat: '网络', items: [
        { cmd: 'hostname -I', desc: '看这台机器的 IP 地址' },
        { cmd: 'ip a', desc: '看所有网卡和 IP' },
        { cmd: 'ping -c 4 8.8.8.8', desc: '测网络通不通' },
        { cmd: 'ss -tlnp', desc: '看哪些端口在监听' }
      ] },
      { cat: '机器人', items: [
        { cmd: 'ros2 topic list', desc: 'ROS2 现在有哪些话题在发数据' },
        { cmd: 'ros2 node list', desc: 'ROS2 哪些程序在运行' },
        { cmd: 'nvidia-smi', desc: '显卡状态（跑模型前先看）' },
        { cmd: 'ls /dev/tty*', desc: '看串口设备（电机/传感器常走串口）' },
        { cmd: 'dmesg | tail -20', desc: '最近的硬件日志（插拔设备后看）' },
        { cmd: 'systemctl --failed', desc: '哪些系统服务挂了' }
      ] }
    ];
    var LOCAL_KNOWN = ['help', 'ls', 'cat', 'run', 'clear', 'echo', 'uname', 'ssh', 'pwd', 'whoami', 'date', 'history', 'hostname', 'cd'];

    var xtermReady = null;
    function ensureXterm() {
      if (xtermReady) return xtermReady;
      loadCss('vendor/xterm.min.css');
      xtermReady = loadScript('vendor/xterm.min.js')
        .then(function () { return loadScript('vendor/xterm-addon-fit.min.js'); });
      return xtermReady;
    }
    var statusFlash = '';
    function stateDot(s) {
      var c = s.state === 'connected' ? '#3fb950' : s.state === 'connecting' ? '#e3b341' : s.state === 'closed' ? '#f85149' : '#8b949e';
      var t = s.state === 'connected' ? '已连接' : s.state === 'connecting' ? '连接中' : s.state === 'closed' ? '已断开' : '本地练习';
      return '<span class="lab-dot-state" style="background:' + c + '" title="' + t + '"></span>';
    }
    function updateStatus() {
      var s = activeSession;
      if (!s) { statusBar.textContent = ''; return; }
      var st = s.state === 'connected' ? '🟢 已连接' : s.state === 'connecting' ? '🟡 连接中' :
               s.state === 'closed' ? '🔴 已断开（点标签上的 ⟳ 重连）' : '⚪ 本地练习（模拟终端）';
      var size = s.term ? s.term.cols + '×' + s.term.rows : '';
      statusBar.innerHTML = '<span>' + esc(s.title) + '</span><span>' + st + '</span><span>UTF-8</span>' +
        (size ? '<span>' + size + '</span>' : '') + '<span>' + THEMES[themeIdx].name + ' · ' + termFont + 'px</span>' +
        (statusFlash ? '<span class="lab-status-flash">' + esc(statusFlash) + '</span>' : '');
    }
    function flash(msg) {
      statusFlash = msg; updateStatus();
      setTimeout(function () { if (statusFlash === msg) { statusFlash = ''; updateStatus(); } }, 2600);
    }
    function renderTabs() {
      tabsHost.innerHTML = sessions.map(function (s) {
        return '<span class="lab-stab' + (s === activeSession ? ' on' : '') + '" data-sid="' + s.id + '" title="单击切换 · 双击关闭 · ✎ 重命名">' +
          stateDot(s) + '<span class="lab-stab-name">' + esc(s.title) + '</span>' +
          '<span class="lab-stab-x" data-rename="' + s.id + '" title="重命名">✎</span>' +
          (s.kind === 'ssh' && s.state === 'closed' ? '<span class="lab-stab-x" data-reconnect="' + s.id + '" title="一键重连">⟳</span>' : '') +
          (s.closable ? '<span class="lab-stab-x" data-close="' + s.id + '" title="关闭会话">×</span>' : '') + '</span>';
      }).join('');
      tabsHost.querySelectorAll('.lab-stab').forEach(function (b) {
        var s = sessions.find(function (x) { return x.id === Number(b.dataset.sid); });
        b.addEventListener('click', function (ev) {
          var a = ev.target.getAttribute && (ev.target.getAttribute('data-close') || ev.target.getAttribute('data-rename') || ev.target.getAttribute('data-reconnect'));
          if (ev.target.getAttribute && ev.target.getAttribute('data-close')) { closeSession(Number(a)); return; }
          if (ev.target.getAttribute && ev.target.getAttribute('data-rename')) { renameSession(s, b); return; }
          if (ev.target.getAttribute && ev.target.getAttribute('data-reconnect')) { reconnectSession(s); return; }
          activateSession(s);
        });
        b.addEventListener('dblclick', function () { if (s && s.closable) closeSession(s.id); });
        b.addEventListener('contextmenu', function (ev) {
          ev.preventDefault();
          showCtxMenu(ev, [
            { label: '重命名', fn: function () { renameSession(s, b); } },
            { label: '分屏显示', fn: function () { setSplit(s); } },
            s.kind === 'ssh' && s.state === 'closed' ? { label: '⟳ 一键重连', fn: function () { reconnectSession(s); } } : null,
            s.closable ? { label: '关闭会话', fn: function () { closeSession(s.id); } } : null
          ].filter(Boolean));
        });
      });
      updateStatus();
    }
    function renameSession(s, tabEl) {
      if (!s) return;
      var nameEl = tabEl.querySelector('.lab-stab-name');
      var input = document.createElement('input');
      input.className = 'lab-stab-input'; input.value = s.title;
      nameEl.replaceWith(input);
      input.focus(); input.select();
      var done = false;
      function commit() {
        if (done) return; done = true;
        var v = input.value.trim();
        if (v) s.title = v;
        renderTabs();
      }
      input.addEventListener('blur', commit);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') { done = true; renderTabs(); }
        e.stopPropagation();
      });
      input.addEventListener('click', function (e) { e.stopPropagation(); });
      input.addEventListener('dblclick', function (e) { e.stopPropagation(); });
    }
    function layoutSessions() {
      sessions.forEach(function (x) {
        var show = x === activeSession || x === splitSession;
        x.el.style.display = show ? 'block' : 'none';
        x.el.style.flex = show && splitSession ? '1 1 0' : '1 1 auto';
        x.el.classList.toggle('lab-term-split-on', !!splitSession && show);
      });
      termHost.classList.toggle('lab-term-split', !!splitSession);
      sessions.forEach(function (x) { if (x.fit && x.el.style.display !== 'none') { try { x.fit.fit(); } catch (e) {} } });
    }
    function activateSession(s) {
      if (!s) return;
      activeSession = s;
      if (splitSession === s) splitSession = null;
      layoutSessions();
      renderTabs();
      if (s.term) s.term.focus();
    }
    function setSplit(s) {
      if (!s || s === activeSession) {
        splitSession = splitSession ? null : sessions.find(function (x) { return x !== activeSession; }) || null;
        if (!splitSession) flash('只有一个会话，先新建或连接一个再分屏');
      } else splitSession = (splitSession === s) ? null : s;
      layoutSessions(); renderTabs();
      if (activeSession && activeSession.term) activeSession.term.focus();
    }
    function closeSession(id) {
      var i = sessions.findIndex(function (s) { return s.id === id; });
      if (i < 0) return;
      var s = sessions[i];
      if (s.ssh) s.ssh.close();
      if (s.term) s.term.dispose();
      s.el.remove();
      sessions.splice(i, 1);
      if (splitSession === s) splitSession = null;
      if (activeSession === s) activeSession = sessions[Math.max(0, i - 1)] || null;
      layoutSessions(); renderTabs();
      if (activeSession && activeSession.term) activeSession.term.focus();
    }
    function applyThemeFont() {
      var t = THEMES[themeIdx];
      termHost.style.background = t.bg;
      sessions.forEach(function (s) {
        if (!s.term) return;
        s.term.options.theme = t.theme;
        s.term.options.fontSize = termFont;
        if (s.fit) { try { s.fit.fit(); } catch (e) {} }
      });
      try {
        localStorage.setItem('eihk-lab-term-theme', t.id);
        localStorage.setItem('eihk-lab-term-font', String(termFont));
      } catch (e) {}
      updateStatus();
    }
    function copyText(text, okMsg) {
      if (!text) { flash('先用鼠标选中要复制的文字'); return; }
      function fallback() {
        var ta2 = document.createElement('textarea');
        ta2.value = text; ta2.style.position = 'fixed'; ta2.style.opacity = '0';
        document.body.appendChild(ta2); ta2.select();
        try { document.execCommand('copy'); flash(okMsg || '已复制'); } catch (e) { flash('复制失败，请手动选中复制'); }
        ta2.remove();
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { flash(okMsg || '已复制'); }, fallback);
      } else fallback();
    }
    function newSession(title, kind, closable) {
      var el = document.createElement('div');
      el.className = 'lab-term-el';
      termHost.appendChild(el);
      var s = { id: ++sessionSeq, title: title, kind: kind, el: el, term: null, fit: null, ssh: null,
                line: '', pos: 0, histIdx: -1, draft: '', state: kind === 'ssh' ? 'connecting' : 'local',
                closable: !!closable, conn: null, search: null };
      sessions.push(s);
      return ensureXterm().then(function () {
        s.term = new window.Terminal({
          cursorBlink: true, cursorStyle: 'bar', cursorWidth: 2, fontSize: termFont, scrollback: 5000,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Courier New", monospace',
          theme: THEMES[themeIdx].theme, allowTransparency: false
        });
        if (window.FitAddon) { s.fit = new window.FitAddon.FitAddon(); s.term.loadAddon(s.fit); }
        s.term.open(el);
        if (s.fit) { try { s.fit.fit(); } catch (e) {} }
        s.term.onResize(function (size) { if (s.ssh) s.ssh.resize(size.cols, size.rows); if (s === activeSession) updateStatus(); });
        var selTimer = null;
        s.term.onSelectionChange(function () {
          clearTimeout(selTimer);
          selTimer = setTimeout(function () {
            var sel = s.term.getSelection();
            if (sel && sel.trim()) copyText(sel, '已复制选中文字');
          }, 450);
        });
        s.term.attachCustomKeyEventHandler(function (e) {
          if (e.type !== 'keydown') return true;
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind(); return false; }
          return true;
        });
        return s;
      });
    }
    function localPrint(text) {
      var s = sessions.find(function (x) { return x.kind === 'local'; });
      if (s && s.term) s.term.write(String(text).replace(/\n/g, '\r\n') + '\r\n');
    }

    var localSessionP = newSession('本地练习', 'local', false).then(function (s) {
      activateSession(s);
      s.term.writeln('编程实验室终端。点上方按钮操作，或直接敲命令（help 查看）。');
      s.term.writeln('小技巧：↑↓ 翻历史 · Tab 补全 · Ctrl+R 搜历史 · Ctrl+F 查找 · 右键有菜单 · 📚命令库点一下就执行');
      s.term.write(PROMPT);
      s.term.onData(function (data) { localInput(s, data); });
      return s;
    }).catch(function () {
      termHost.innerHTML = '<p class="lab-term-fallback">终端组件加载失败，请刷新重试。</p>';
    });

    /* ----- 本地练习 shell：行编辑 / 历史 / Ctrl+R / 补全 ----- */
    function redrawLine(s) {
      var prompt = s.search ? "(reverse-i-search)`" + s.search.q + "': " : PROMPT;
      var shown = s.search ? (s.search.match || '') : s.line;
      s.term.write('\r\x1b[K' + prompt + shown);
      var back = s.search ? 0 : (s.line.length - s.pos);
      if (back > 0) s.term.write('\x1b[' + back + 'D');
    }
    function setLine(s, text) { s.line = text; s.pos = text.length; redrawLine(s); updateComplete(s); }
    function insertText(s, text) {
      text = text.replace(/[\r\n]+/g, ' ');
      s.line = s.line.slice(0, s.pos) + text + s.line.slice(s.pos);
      s.pos += text.length;
      redrawLine(s); updateComplete(s);
    }
    function localInput(s, data) {
      var i = 0;
      while (i < data.length) {
        var ch = data[i];
        if (ch === '\x1b' && data[i + 1] === '[') {
          var code = data[i + 2];
          if (code === 'A') { histNav(s, -1); i += 3; continue; }
          if (code === 'B') { histNav(s, 1); i += 3; continue; }
          if (code === 'C') { if (!s.search && s.pos < s.line.length) { s.pos++; redrawLine(s); } i += 3; continue; }
          if (code === 'D') { if (!s.search && s.pos > 0) { s.pos--; redrawLine(s); } i += 3; continue; }
          if (code === 'H') { s.pos = 0; redrawLine(s); i += 3; continue; }
          if (code === 'F') { s.pos = s.line.length; redrawLine(s); i += 3; continue; }
          if (code === '3' && data[i + 3] === '~') {
            if (s.pos < s.line.length) { s.line = s.line.slice(0, s.pos) + s.line.slice(s.pos + 1); redrawLine(s); updateComplete(s); }
            i += 4; continue;
          }
          i += 3; continue;
        }
        i++;
        if (s.search) { searchInput(s, ch); continue; }
        if (ch === '\r' || ch === '\n') {
          hideComplete();
          s.term.write('\r\n');
          var cmd = s.line.trim(); s.line = ''; s.pos = 0; s.histIdx = -1;
          pushHistory(cmd);
          runLocalCommand(cmd, s);
        } else if (ch === '\x7f') {
          if (s.pos > 0) { s.line = s.line.slice(0, s.pos - 1) + s.line.slice(s.pos); s.pos--; redrawLine(s); updateComplete(s); }
        } else if (ch === '\x03') { s.line = ''; s.pos = 0; hideComplete(); s.term.write('^C\r\n' + PROMPT); }
        else if (ch === '\x12') { s.search = { q: '', match: '', from: cmdHistory.length }; redrawLine(s); }
        else if (ch === '\x06') { openFind(); }
        else if (ch === '\x0c') { s.term.clear(); redrawLine(s); }
        else if (ch === '\x01') { s.pos = 0; redrawLine(s); }
        else if (ch === '\x05') { s.pos = s.line.length; redrawLine(s); }
        else if (ch === '\x15') { s.line = s.line.slice(s.pos); s.pos = 0; redrawLine(s); updateComplete(s); }
        else if (ch === '\x0b') { s.line = s.line.slice(0, s.pos); redrawLine(s); updateComplete(s); }
        else if (ch === '\t') { completeTab(s); }
        else if (ch === '\x1b') { hideComplete(); }
        else if (ch >= ' ') { insertText(s, ch); }
      }
    }
    function histNav(s, dir) {
      if (s.search) return;
      if (!cmdHistory.length) return;
      if (s.histIdx === -1) { if (dir > 0) return; s.draft = s.line; s.histIdx = cmdHistory.length; }
      s.histIdx += dir;
      if (s.histIdx >= cmdHistory.length) { s.histIdx = -1; setLine(s, s.draft); return; }
      if (s.histIdx < 0) s.histIdx = 0;
      setLine(s, cmdHistory[s.histIdx]);
    }
    function searchInput(s, ch) {
      var sr = s.search;
      function findMatch() {
        sr.match = '';
        for (var j = Math.min(sr.from, cmdHistory.length) - 1; j >= 0; j--) {
          if (cmdHistory[j].indexOf(sr.q) >= 0) { sr.match = cmdHistory[j]; sr.at = j; return; }
        }
      }
      if (ch === '\r' || ch === '\n' || ch === '\x1b') {
        var m = sr.match; s.search = null;
        setLine(s, m || '');
      } else if (ch === '\x03') { s.search = null; s.line = ''; s.pos = 0; s.term.write('^C\r\n' + PROMPT); }
      else if (ch === '\x12') { sr.from = (sr.at !== undefined ? sr.at : cmdHistory.length); findMatch(); redrawLine(s); }
      else if (ch === '\x7f') { sr.q = sr.q.slice(0, -1); sr.from = cmdHistory.length; findMatch(); redrawLine(s); }
      else if (ch >= ' ') { sr.q += ch; sr.from = cmdHistory.length; findMatch(); redrawLine(s); }
    }
    /* 自动补全下拉：常用命令 + 历史，Tab 补全，点选填入 */
    var completeEl = root.querySelector('#lab-complete');
    var completeItems = [], completeSel = 0;
    function completeCandidates(prefix) {
      if (!prefix) return [];
      var pool = [];
      CMDLIB.forEach(function (g) { g.items.forEach(function (it) { pool.push(it.cmd.trim()); }); });
      LOCAL_KNOWN.forEach(function (c) { pool.push(c); });
      cmdHistory.slice().reverse().forEach(function (c) { pool.push(c); });
      var seen = {}, out = [];
      pool.forEach(function (c) {
        if (c.length > prefix.length && c.indexOf(prefix) === 0 && !seen[c]) { seen[c] = 1; out.push(c); }
      });
      return out.slice(0, 6);
    }
    function updateComplete(s) {
      if (s !== activeSession || s.kind !== 'local' || s.search) { hideComplete(); return; }
      completeItems = completeCandidates(s.line);
      completeSel = 0;
      if (!completeItems.length) { hideComplete(); return; }
      completeEl.innerHTML = completeItems.map(function (c, i) {
        return '<button type="button" class="lab-complete-item' + (i === completeSel ? ' on' : '') + '" data-c="' + esc(c) + '">' +
          '<b>' + esc(s.line) + '</b>' + esc(c.slice(s.line.length)) + '</button>';
      }).join('') + '<div class="lab-complete-hint">Tab 补全 · 点一条填入</div>';
      completeEl.hidden = false;
      completeEl.querySelectorAll('.lab-complete-item').forEach(function (b) {
        b.addEventListener('mousedown', function (ev) {
          ev.preventDefault();
          setLine(s, b.dataset.c);
          hideComplete();
          s.term.focus();
        });
      });
    }
    function hideComplete() { completeEl.hidden = true; completeItems = []; }
    function completeTab(s) {
      if (!completeItems.length) { updateComplete(s); return; }
      setLine(s, completeItems[completeSel % completeItems.length]);
      completeSel++;
      updateComplete(s);
    }
    function runLocalCommand(cmd, s) {
      var done = function () { s.term.write(PROMPT); };
      if (!cmd) return done();
      var parts = cmd.split(/\s+/), c = parts[0];
      if (c === 'help') { s.term.writeln('可用命令：help / ls / cat <文件> / run / clear / echo <文字> / pwd / whoami / date / history'); s.term.writeln('真机命令（df、ros2 等）在 📚命令库 里，SSH 连上机器人后点一下就执行。'); done(); }
      else if (c === 'ls') { s.term.writeln(EXAMPLES.map(function (e) { return e.name; }).join('  ')); done(); }
      else if (c === 'cat') {
        var ex = EXAMPLES.find(function (e) { return e.name === parts[1]; });
        s.term.writeln(ex ? ex.code.replace(/\n/g, '\r\n') : 'cat: ' + (parts[1] || '') + ': 没有这个文件（先 ls 看看）');
        done();
      }
      else if (c === 'run' || c === 'python' || c === 'python3') { runCode().then(done); }
      else if (c === 'clear') { s.term.clear(); done(); }
      else if (c === 'echo') { s.term.writeln(parts.slice(1).join(' ')); done(); }
      else if (c === 'uname') { s.term.writeln('EIHK-Lab browser-python (Pyodide)'); done(); }
      else if (c === 'pwd') { s.term.writeln('/home/lab/robot'); done(); }
      else if (c === 'whoami') { s.term.writeln('lab'); done(); }
      else if (c === 'hostname') { s.term.writeln('robot-lab'); done(); }
      else if (c === 'date') { s.term.writeln(new Date().toString()); done(); }
      else if (c === 'cd') { s.term.writeln('（本地练习里文件夹是固定的，SSH 连真机后 cd 才真的走）'); done(); }
      else if (c === 'history') {
        cmdHistory.forEach(function (h, i) { s.term.writeln('  ' + (i + 1) + '  ' + h); });
        done();
      }
      else if (c === 'ssh') { s.term.writeln('在下方「连接我的机器人」填地址点连接即可。'); done(); }
      else {
        var known = null;
        CMDLIB.forEach(function (g) { g.items.forEach(function (it) { if (it.cmd.trim() === cmd) known = it; }); });
        if (known) s.term.writeln('「' + cmd + '」是真机命令：' + known.desc + '。SSH 连上机器人后，在命令库点它就执行。');
        else s.term.writeln(c + ': 命令未找到（输入 help，或点 📚命令库）');
        done();
      }
    }
    /* 可视化按钮：先把命令原文打进当前终端，再执行（顺便学命令） */
    function panelCommand(localCmd, sshCmd) {
      var s = activeSession;
      if (!s) return;
      if (s.kind === 'ssh' && s.ssh && s.state === 'connected') { s.ssh.write((sshCmd || localCmd) + '\r'); pushHistory(sshCmd || localCmd); return; }
      localSessionP.then(function (ls) {
        activateSession(ls);
        ls.term.write(localCmd + '\r\n');
        pushHistory(localCmd);
        runLocalCommand(localCmd, ls);
      });
    }
    /* 命令库点击：SSH 已连→真机执行；本地→填入并执行（本地会给人话说明） */
    function execFromLib(item) {
      var s = activeSession;
      if (!s) return;
      if (item.fill) {
        if (s.kind === 'ssh' && s.ssh && s.state === 'connected') { s.ssh.write(item.cmd); }
        else if (s.kind === 'local') setLine(s, item.cmd);
        flash('已填入，补上后面再按回车');
        if (s.term) s.term.focus();
        return;
      }
      if (s.kind === 'ssh' && s.ssh && s.state === 'connected') {
        s.ssh.write(item.cmd + '\r'); pushHistory(item.cmd);
      } else if (s.kind === 'local') {
        s.term.write(item.cmd + '\r\n'); pushHistory(item.cmd);
        runLocalCommand(item.cmd, s);
      } else flash('会话未连接，先连接或切到本地练习');
      if (s.term) s.term.focus();
    }
    function fillFromLib(item) {
      var s = activeSession;
      if (!s) return;
      if (s.kind === 'ssh' && s.ssh && s.state === 'connected') s.ssh.write(item.cmd);
      else if (s.kind === 'local') setLine(s, item.cmd);
      flash('已填入，按回车执行');
      if (s.term) s.term.focus();
    }
    (function renderCmdLib() {
      var lib = root.querySelector('#lab-cmdlib');
      lib.innerHTML = '<div class="lab-cmdlib-head">常用命令 <span>点命令直接执行 · ✎ 只填入</span></div>' +
        CMDLIB.map(function (g) {
          return '<div class="lab-cmdlib-cat">' + esc(g.cat) + '</div>' + g.items.map(function (it) {
            return '<div class="lab-cmdlib-item"><button type="button" class="lab-cmdlib-run" data-cmd="' + esc(it.cmd) + '">' +
              '<code>' + esc(it.cmd.trim()) + '</code><span>' + esc(it.desc) + '</span></button>' +
              '<button type="button" class="lab-cmdlib-fill" data-cmd="' + esc(it.cmd) + '" title="只填入终端，不执行">✎</button></div>';
          }).join('');
        }).join('');
      function findItem(cmd) {
        var found = null;
        CMDLIB.forEach(function (g) { g.items.forEach(function (it) { if (it.cmd === cmd) found = it; }); });
        return found;
      }
      lib.querySelectorAll('.lab-cmdlib-run').forEach(function (b) {
        b.addEventListener('click', function () { var it = findItem(b.dataset.cmd); if (it) execFromLib(it); });
      });
      lib.querySelectorAll('.lab-cmdlib-fill').forEach(function (b) {
        b.addEventListener('click', function () { var it = findItem(b.dataset.cmd); if (it) fillFromLib(it); });
      });
    })();

    /* ----- 终端内查找（Ctrl+F）：扫 buffer 定位高亮 ----- */
    var findbar = root.querySelector('#lab-findbar');
    var findInput = root.querySelector('#find-input');
    var findCount = root.querySelector('#find-count');
    var findMatches = [], findIdx = -1;
    function openFind() {
      findbar.hidden = false;
      findInput.focus(); findInput.select();
      if (findInput.value) doFind(0);
    }
    function closeFind() {
      findbar.hidden = true;
      if (activeSession && activeSession.term) { activeSession.term.clearSelection(); activeSession.term.focus(); }
    }
    function doFind(step) {
      var s = activeSession, q = findInput.value;
      findMatches = [];
      if (!s || !s.term || !q) { findCount.textContent = q ? '没找到' : ''; return; }
      var buf = s.term.buffer.active;
      for (var y = 0; y < buf.length; y++) {
        var line = buf.getLine(y);
        if (!line) continue;
        var text = line.translateToString(true);
        var at = text.indexOf(q);
        while (at >= 0) { findMatches.push({ x: at, y: y }); at = text.indexOf(q, at + 1); }
      }
      if (!findMatches.length) { findCount.textContent = '没找到'; findIdx = -1; return; }
      findIdx = ((findIdx + step) % findMatches.length + findMatches.length) % findMatches.length;
      if (step === 0 && findIdx < 0) findIdx = 0;
      var m = findMatches[findIdx];
      s.term.scrollToLine(Math.max(0, m.y - 3));
      s.term.select(m.x, m.y, q.length);
      findCount.textContent = (findIdx + 1) + ' / ' + findMatches.length;
    }
    findInput.addEventListener('input', function () { findIdx = -1; doFind(1); });
    findInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); doFind(e.shiftKey ? -1 : 1); }
      if (e.key === 'Escape') closeFind();
    });
    root.querySelector('#find-next').addEventListener('click', function () { doFind(1); });
    root.querySelector('#find-prev').addEventListener('click', function () { doFind(-1); });
    root.querySelector('#find-close').addEventListener('click', closeFind);

    /* ----- 右键菜单 ----- */
    var ctxMenu = root.querySelector('#lab-ctxmenu');
    function hideCtxMenu() { ctxMenu.hidden = true; }
    function showCtxMenu(ev, items) {
      ctxMenu.innerHTML = items.map(function (it, i) {
        return '<button type="button" class="lab-ctx-item" data-i="' + i + '">' + esc(it.label) + '</button>';
      }).join('');
      var wrapRect = termWrap.getBoundingClientRect();
      ctxMenu.hidden = false;
      ctxMenu.style.left = Math.min(ev.clientX - wrapRect.left, wrapRect.width - 170) + 'px';
      ctxMenu.style.top = (ev.clientY - wrapRect.top) + 'px';
      ctxMenu.querySelectorAll('.lab-ctx-item').forEach(function (b) {
        b.addEventListener('click', function () { hideCtxMenu(); items[Number(b.dataset.i)].fn(); });
      });
    }
    document.addEventListener('click', function (e) { if (!ctxMenu.contains(e.target)) hideCtxMenu(); });
    function pasteInto(s) {
      function insert(text) {
        if (!text) return;
        if (s.kind === 'ssh' && s.ssh && s.state === 'connected') s.ssh.write(text);
        else if (s.kind === 'local') insertText(s, text);
        if (s.term) s.term.focus();
      }
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(insert, function () { flash('浏览器不让读剪贴板，用 Ctrl+V 粘贴'); });
      } else flash('用 Ctrl+V 粘贴');
    }
    termHost.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      var s = activeSession;
      showCtxMenu(ev, [
        { label: '复制选中文字', fn: function () { if (s && s.term) copyText(s.term.getSelection()); } },
        { label: '粘贴', fn: function () { if (s) pasteInto(s); } },
        { label: '全选', fn: function () { if (s && s.term) s.term.selectAll(); } },
        { label: '🔍 查找 (Ctrl+F)', fn: openFind },
        { label: '清屏 (Ctrl+L)', fn: function () { if (s && s.term) s.term.clear(); } }
      ]);
    });
    termHost.addEventListener('paste', function (ev) {
      var s = activeSession;
      if (!s || s.kind !== 'local') return;
      var text = ev.clipboardData && ev.clipboardData.getData('text');
      if (text) { ev.preventDefault(); insertText(s, text); }
    });

    /* ----- 工具栏 ----- */
    root.querySelector('#t-new').addEventListener('click', function () {
      newSession('练习 ' + (sessions.filter(function (x) { return x.kind === 'local'; }).length + 1), 'local', true).then(function (s) {
        activateSession(s);
        s.term.writeln('新练习会话。敲 help 看命令，↑ 翻历史。');
        s.term.write(PROMPT);
        s.term.onData(function (data) { localInput(s, data); });
      });
    });
    root.querySelector('#t-split').addEventListener('click', function () { setSplit(activeSession); });
    root.querySelector('#t-cmdlib').addEventListener('click', function () {
      var lib = root.querySelector('#lab-cmdlib');
      lib.hidden = !lib.hidden;
      setTimeout(layoutSessions, 30);
    });
    root.querySelector('#t-find').addEventListener('click', openFind);
    root.querySelector('#t-copy').addEventListener('click', function () {
      if (activeSession && activeSession.term) copyText(activeSession.term.getSelection());
    });
    root.querySelector('#t-clear').addEventListener('click', function () {
      if (activeSession && activeSession.term) { activeSession.term.clear(); activeSession.term.focus(); }
    });
    root.querySelector('#t-font-dec').addEventListener('click', function () { termFont = Math.max(10, termFont - 1); applyThemeFont(); flash('字号 ' + termFont + 'px'); });
    root.querySelector('#t-font-inc').addEventListener('click', function () { termFont = Math.min(20, termFont + 1); applyThemeFont(); flash('字号 ' + termFont + 'px'); });
    root.querySelector('#t-theme').addEventListener('click', function () {
      themeIdx = (themeIdx + 1) % THEMES.length;
      applyThemeFont();
      flash('主题：' + THEMES[themeIdx].name);
    });
    root.querySelector('#t-full').addEventListener('click', function () {
      function after() { setTimeout(layoutSessions, 120); }
      if (document.fullscreenElement) { document.exitFullscreen().then(after, after); return; }
      if (termWrap.classList.contains('lab-term-full')) { termWrap.classList.remove('lab-term-full'); after(); return; }
      if (termWrap.requestFullscreen) {
        termWrap.requestFullscreen().then(after, function () { termWrap.classList.add('lab-term-full'); after(); });
      } else { termWrap.classList.add('lab-term-full'); after(); }
    });
    document.addEventListener('fullscreenchange', function () { setTimeout(layoutSessions, 120); });
    window.addEventListener('resize', function () { layoutSessions(); });

    /* ----- 手机虚拟键盘工具条 ----- */
    var VKEYS = [
      { label: 'Esc', send: '\x1b' }, { label: 'Tab', send: '\t' }, { label: 'Ctrl+C', send: '\x03' },
      { label: 'Ctrl+R', send: '\x12' }, { label: '↑', send: '\x1b[A' }, { label: '↓', send: '\x1b[B' },
      { label: '←', send: '\x1b[D' }, { label: '→', send: '\x1b[C' },
      { label: '|', send: '|' }, { label: '/', send: '/' }, { label: '-', send: '-' },
      { label: '_', send: '_' }, { label: '~', send: '~' }, { label: '.', send: '.' }, { label: '回车', send: '\r' }
    ];
    var vkeys = root.querySelector('#lab-vkeys');
    vkeys.innerHTML = VKEYS.map(function (k, i) {
      return '<button type="button" class="lab-vkey" data-i="' + i + '">' + esc(k.label) + '</button>';
    }).join('');
    vkeys.querySelectorAll('.lab-vkey').forEach(function (b) {
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () {
        var s = activeSession, data = VKEYS[Number(b.dataset.i)].send;
        if (!s) return;
        if (s.kind === 'ssh' && s.ssh && s.state === 'connected') s.ssh.write(data);
        else if (s.kind === 'local') localInput(s, data);
        if (s.term) s.term.focus();
      });
    });
    applyThemeFont();

    /* ---------- 编辑器 ---------- */
    var ta = root.querySelector('#lab-editor');
    ta.value = currentExample.code;
    loadCss('vendor/codemirror.min.css');
    loadCss('vendor/codemirror-material-darker.min.css');
    loadScript('vendor/codemirror.min.js')
      .then(function () { return loadScript('vendor/codemirror-python.min.js'); })
      .then(function () {
        editor = window.CodeMirror.fromTextArea(ta, {
          mode: 'python', theme: 'material-darker', lineNumbers: true,
          indentUnit: 4, tabSize: 4, lineWrapping: false
        });
        editor.setSize('100%', '300px');
      })
      .catch(function () { localPrint('编辑器组件加载失败，已切换为纯文本编辑，仍可运行。'); });
    function getCode() { return editor ? editor.getValue() : ta.value; }
    function setCode(code) { if (editor) editor.setValue(code); else ta.value = code; }

    root.querySelectorAll('.lab-tab').forEach(function (b) {
      b.addEventListener('click', function () {
        var ex = EXAMPLES.find(function (e) { return e.id === b.dataset.ex; });
        if (!ex) return;
        currentExample = ex;
        root.querySelectorAll('.lab-tab').forEach(function (x) { x.classList.toggle('on', x === b); });
        setCode(ex.code);
      });
    });

    var running = false;
    function runCode() {
      if (running) return Promise.resolve();
      running = true;
      var btn = root.querySelector('#lab-run');
      btn.disabled = true; btn.textContent = '运行中…';
      localPrint('$ python ' + currentExample.name);
      return ensurePyodide(function (stage) { localPrint(stage); })
        .then(function (py) {
          py.setStdout({ batched: function (line) { localPrint(line); } });
          py.setStderr({ batched: function (line) { localPrint(line); } });
          return py.runPythonAsync(getCode());
        })
        .then(function () { localPrint('— 运行结束 —'); })
        .catch(function (e) { localPrint(String(e && e.message ? e.message : e)); })
        .then(function () { running = false; btn.disabled = false; btn.textContent = '▶ 运行'; });
    }
    root.querySelector('#lab-run').addEventListener('click', function () {
      localSessionP.then(function (s) { activateSession(s); runCode(); });
    });

    /* ---------- 可视化面板 ---------- */
    root.querySelector('#p-run').addEventListener('click', function () { panelCommand('run'); });
    root.querySelector('#p-ls').addEventListener('click', function () { panelCommand('ls -la', 'ls -la'); });
    root.querySelector('#p-status').addEventListener('click', function () { panelCommand('uname -a', 'uname -a; uptime; df -h / | tail -1'); });
    root.querySelector('#p-clear').addEventListener('click', function () {
      if (activeSession && activeSession.term) activeSession.term.clear();
    });
    root.querySelector('#p-connect').addEventListener('click', function () {
      root.querySelector('#lab-ssh').scrollIntoView({ behavior: 'smooth' });
      root.querySelector('#ssh-host').focus();
    });
    function syncSliders() {
      var x = Number(root.querySelector('#s-x').value), y = Number(root.querySelector('#s-y').value);
      root.querySelector('#v-x').textContent = x.toFixed(2);
      root.querySelector('#v-y').textContent = y.toFixed(2);
      if (currentExample.id !== 'joint') return;
      var code = getCode().replace(/x, y = [-\d.]+, [-\d.]+/, 'x, y = ' + x.toFixed(2) + ', ' + y.toFixed(2));
      setCode(code);
    }
    root.querySelector('#s-x').addEventListener('input', syncSliders);
    root.querySelector('#s-y').addEventListener('input', syncSliders);

    /* ---------- SSH 连接 + 保存主机（不存密码） ---------- */
    var SAVED_KEY = 'eihk-lab-hosts';
    function loadSaved() { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); } catch (e) { return []; } }
    function renderSaved() {
      var list = loadSaved(), host = root.querySelector('#ssh-saved');
      host.innerHTML = list.length ? '<span class="lab-saved-title">已保存主机（不含密码）：</span>' + list.map(function (h, i) {
        return '<button type="button" class="lab-saved-item" data-i="' + i + '">' + esc(h.user + '@' + h.host + ':' + h.port) +
          ' <span class="lab-stab-x" data-del="' + i + '">×</span></button>';
      }).join('') : '';
      host.querySelectorAll('.lab-saved-item').forEach(function (b) {
        b.addEventListener('click', function (ev) {
          var del = ev.target.getAttribute && ev.target.getAttribute('data-del');
          var arr = loadSaved();
          if (del !== null && del !== undefined && ev.target !== b) {
            arr.splice(Number(del), 1);
            localStorage.setItem(SAVED_KEY, JSON.stringify(arr));
            renderSaved(); return;
          }
          var h = arr[Number(b.dataset.i)];
          if (!h) return;
          root.querySelector('#ssh-host').value = h.host;
          root.querySelector('#ssh-port').value = h.port;
          root.querySelector('#ssh-user').value = h.user;
          root.querySelector('#ssh-pass').focus();
        });
      });
    }
    renderSaved();
    root.querySelector('#ssh-save').addEventListener('click', function () {
      var host = root.querySelector('#ssh-host').value.trim();
      var user = root.querySelector('#ssh-user').value.trim();
      var port = Number(root.querySelector('#ssh-port').value || 22);
      var st = root.querySelector('#ssh-status');
      if (!host || !user) { st.textContent = '先填主机和用户名再保存。'; return; }
      var arr = loadSaved().filter(function (h) { return !(h.host === host && h.user === user && h.port === port); });
      arr.push({ host: host, user: user, port: port });
      localStorage.setItem(SAVED_KEY, JSON.stringify(arr));
      renderSaved();
      st.textContent = '已保存主机（密码不会保存）。';
    });

    function connectSsh(s, params, pass) {
      var st = root.querySelector('#ssh-status');
      s.conn = params;
      s.state = 'connecting';
      renderTabs();
      st.textContent = '正在连接 ' + params.user + '@' + params.host + ':' + params.port + ' …';
      return loadScript('js/ssh-client.js?v=20261229lab2').then(function () {
        var wsProto = location.protocol === 'https:' ? 'wss://' : 'ws://';
        s.ssh = new window.EihkSshClient({
          wsUrl: wsProto + location.host + '/api/ssh',
          host: params.host, port: params.port, username: params.user, password: pass,
          cols: s.term.cols, rows: s.term.rows,
          onData: function (d) { s.term.write(d); },
          onStatus: function (m) {
            st.textContent = m;
            s.term.writeln('\x1b[90m' + m + '\x1b[0m');
            if (/成功|已连接|authenticated/i.test(m)) { s.state = 'connected'; renderTabs(); }
          },
          onHostKey: function (fp) { s.term.writeln('\x1b[90m主机指纹 ' + fp + '（请与设备上核对一致）\x1b[0m'); },
          onClose: function () {
            s.state = 'closed'; s.ssh = null;
            s.term.writeln('\r\n\x1b[90m— 连接已关闭，点标签上的 ⟳ 可一键重连 —\x1b[0m');
            renderTabs();
          }
        });
        s.ssh.connect();
      }).catch(function (e) {
        s.state = 'closed'; renderTabs();
        st.textContent = '连接组件加载失败：' + (e && e.message || e);
      });
    }
    function reconnectSession(s) {
      if (!s || !s.conn) return;
      var pass = window.prompt('重新连接 ' + s.conn.user + '@' + s.conn.host + '，输入密码（不保存）：');
      if (pass === null) return;
      activateSession(s);
      s.term.writeln('\x1b[90m— 重新连接中… —\x1b[0m');
      connectSsh(s, s.conn, pass);
    }
    root.querySelector('#ssh-connect').addEventListener('click', function () {
      var host = root.querySelector('#ssh-host').value.trim();
      var port = Number(root.querySelector('#ssh-port').value || 22);
      var user = root.querySelector('#ssh-user').value.trim();
      var pass = root.querySelector('#ssh-pass').value;
      var st = root.querySelector('#ssh-status');
      if (!host || !user) { st.textContent = '先填主机地址和用户名。'; return; }
      if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(host) || host === 'localhost') {
        st.textContent = '这是内网地址，公网代理连不到。请填公网 IP/域名（路由器端口映射或隧道地址）。';
        return;
      }
      root.querySelector('#ssh-pass').value = '';
      newSession(user + '@' + host, 'ssh', true).then(function (s) {
        activateSession(s);
        s.term.onData(function (data) { if (s.ssh && s.state === 'connected') s.ssh.write(data); });
        connectSsh(s, { host: host, port: port, user: user }, pass);
      });
    });

    /* ---------- 小模型运行台：Transformers.js + YOLOS-tiny ---------- */
    var detectorP = null;
    function ensureDetector(statusEl) {
      if (detectorP) return detectorP;
      statusEl.textContent = '正在加载推理引擎和模型（约 9.7MB，首次较慢）…';
      detectorP = import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.2/dist/transformers.min.js')
        .then(function (tf) {
          tf.env.allowLocalModels = false;
          return tf.pipeline('object-detection', 'Xenova/yolos-tiny', {
            dtype: 'q8',
            progress_callback: function (p) {
              if (p && p.status === 'progress' && p.file && p.file.endsWith('.onnx')) {
                statusEl.textContent = '模型下载中 ' + Math.round(p.progress || 0) + '%（约 9.7MB）…';
              }
            }
          });
        })
        .catch(function (e) { detectorP = null; throw e; });
      return detectorP;
    }
    function runDetection() {
      var statusEl = root.querySelector('#m-status');
      var img = root.querySelector('#m-img');
      var canvas = root.querySelector('#m-canvas');
      var resultsEl = root.querySelector('#m-results');
      var btn = root.querySelector('#m-run');
      btn.disabled = true;
      ensureDetector(statusEl).then(function (detector) {
        statusEl.textContent = '模型就绪，正在检测…';
        return detector(img.src, { threshold: 0.5 });
      }).then(function (results) {
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        var ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.lineWidth = Math.max(2, canvas.width / 200);
        ctx.font = 'bold ' + Math.max(14, canvas.width / 28) + 'px sans-serif';
        results.forEach(function (r) {
          var b = r.box;
          ctx.strokeStyle = '#2ea043'; ctx.fillStyle = '#2ea043';
          ctx.strokeRect(b.xmin, b.ymin, b.xmax - b.xmin, b.ymax - b.ymin);
          ctx.fillText(r.label + ' ' + Math.round(r.score * 100) + '%', b.xmin + 4, Math.max(18, b.ymin - 6));
        });
        statusEl.textContent = results.length ? '检测完成：认出 ' + results.length + ' 个目标（框已画在图上）。' :
          '检测完成：这张图里没认出把握超过 50% 的目标，换一张试试。';
        resultsEl.innerHTML = results.map(function (r) {
          return '• ' + esc(r.label) + '（把握 ' + Math.round(r.score * 100) + '%）';
        }).join('<br>');
      }).catch(function (e) {
        statusEl.textContent = '运行失败：' + (e && e.message || e) + '。可能是网络拉不到模型，稍后重试；不会假装有结果。';
      }).then(function () { btn.disabled = false; });
    }
    root.querySelector('#m-run').addEventListener('click', runDetection);
    root.querySelector('#m-file').addEventListener('change', function (ev) {
      var f = ev.target.files && ev.target.files[0];
      if (!f) return;
      var img = root.querySelector('#m-img');
      img.src = URL.createObjectURL(f);
      img.onload = runDetection;
    });
  };
})();