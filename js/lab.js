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
      '<div class="lab-term-head"><span>终端</span><span class="lab-session-tabs" id="lab-session-tabs"></span></div>' +
      '<div class="lab-term-host" id="lab-term-host"></div>' +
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

    /* ---------- 终端会话（xterm.js 多标签） ---------- */
    var termHost = root.querySelector('#lab-term-host');
    var tabsHost = root.querySelector('#lab-session-tabs');
    var xtermReady = null;
    function ensureXterm() {
      if (xtermReady) return xtermReady;
      loadCss('vendor/xterm.min.css');
      xtermReady = loadScript('vendor/xterm.min.js')
        .then(function () { return loadScript('vendor/xterm-addon-fit.min.js'); });
      return xtermReady;
    }
    function renderTabs() {
      tabsHost.innerHTML = sessions.map(function (s) {
        return '<button type="button" class="lab-stab' + (s === activeSession ? ' on' : '') + '" data-sid="' + s.id + '">' +
          esc(s.title) + (s.kind === 'ssh' ? ' <span class="lab-stab-x" data-close="' + s.id + '">×</span>' : '') + '</button>';
      }).join('');
      tabsHost.querySelectorAll('.lab-stab').forEach(function (b) {
        b.addEventListener('click', function (ev) {
          var closeId = ev.target.getAttribute && ev.target.getAttribute('data-close');
          if (closeId) { closeSession(Number(closeId)); return; }
          activateSession(sessions.find(function (s) { return s.id === Number(b.dataset.sid); }));
        });
      });
    }
    function activateSession(s) {
      if (!s) return;
      activeSession = s;
      sessions.forEach(function (x) { x.el.style.display = x === s ? 'block' : 'none'; });
      renderTabs();
      if (s.fit) { try { s.fit.fit(); } catch (e) {} }
      if (s.term) s.term.focus();
    }
    function closeSession(id) {
      var i = sessions.findIndex(function (s) { return s.id === id; });
      if (i < 0) return;
      var s = sessions[i];
      if (s.ssh) s.ssh.close();
      if (s.term) s.term.dispose();
      s.el.remove();
      sessions.splice(i, 1);
      activateSession(sessions[Math.max(0, i - 1)]);
    }
    function newSession(title, kind) {
      var el = document.createElement('div');
      el.className = 'lab-term-el';
      termHost.appendChild(el);
      var s = { id: ++sessionSeq, title: title, kind: kind, el: el, term: null, fit: null, ssh: null, line: '' };
      sessions.push(s);
      return ensureXterm().then(function () {
        s.term = new window.Terminal({
          cursorBlink: true, fontSize: 13, scrollback: 2000,
          fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
          theme: { background: '#010409', foreground: '#d6deeb', cursor: '#7ee787' }
        });
        if (window.FitAddon) { s.fit = new window.FitAddon.FitAddon(); s.term.loadAddon(s.fit); }
        s.term.open(el);
        if (s.fit) { try { s.fit.fit(); } catch (e) {} }
        s.term.onResize(function (size) { if (s.ssh) s.ssh.resize(size.cols, size.rows); });
        return s;
      });
    }
    function localPrint(text) {
      var s = sessions.find(function (x) { return x.kind === 'local'; });
      if (s && s.term) s.term.write(String(text).replace(/\n/g, '\r\n') + '\r\n');
    }

    var localSessionP = newSession('本地练习', 'local').then(function (s) {
      activateSession(s);
      s.term.writeln('编程实验室终端。点上方按钮操作，或直接敲命令（help 查看）。');
      s.term.write('lab@robot:~$ ');
      s.term.onData(function (data) { localInput(s, data); });
      return s;
    }).catch(function () {
      termHost.innerHTML = '<p class="lab-term-fallback">终端组件加载失败，请刷新重试。</p>';
    });

    function localInput(s, data) {
      for (var i = 0; i < data.length; i++) {
        var ch = data[i];
        if (ch === '\r' || ch === '\n') {
          s.term.write('\r\n');
          var cmd = s.line.trim(); s.line = '';
          runLocalCommand(cmd, s);
        } else if (ch === '\x7f') {
          if (s.line.length) { s.line = s.line.slice(0, -1); s.term.write('\b \b'); }
        } else if (ch === '\x03') {
          s.line = ''; s.term.write('^C\r\nlab@robot:~$ ');
        } else if (ch >= ' ') { s.line += ch; s.term.write(ch); }
      }
    }
    function runLocalCommand(cmd, s) {
      var done = function () { s.term.write('lab@robot:~$ '); };
      if (!cmd) return done();
      var parts = cmd.split(/\s+/), c = parts[0];
      if (c === 'help') { s.term.writeln('可用命令：help / ls / cat <文件> / run / clear / echo <文字> / uname'); done(); }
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
      else if (c === 'ssh') { s.term.writeln('在下方「连接我的机器人」填地址点连接即可。'); done(); }
      else { s.term.writeln(c + ': 命令未找到（输入 help）'); done(); }
    }
    /* 可视化按钮：先把命令原文打进当前终端，再执行（顺便学命令） */
    function panelCommand(localCmd, sshCmd) {
      var s = activeSession;
      if (!s) return;
      if (s.kind === 'ssh' && s.ssh) { s.ssh.write((sshCmd || localCmd) + '\r'); return; }
      localSessionP.then(function (ls) {
        activateSession(ls);
        ls.term.write(localCmd + '\r\n');
        runLocalCommand(localCmd, ls);
      });
    }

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
      st.textContent = '正在连接 ' + user + '@' + host + ':' + port + ' …';
      loadScript('js/ssh-client.js?v=20261229lab1').then(function () {
        return newSession(user + '@' + host, 'ssh');
      }).then(function (s) {
        activateSession(s);
        var wsProto = location.protocol === 'https:' ? 'wss://' : 'ws://';
        s.ssh = new window.EihkSshClient({
          wsUrl: wsProto + location.host + '/api/ssh',
          host: host, port: port, username: user, password: pass,
          cols: s.term.cols, rows: s.term.rows,
          onData: function (d) { s.term.write(d); },
          onStatus: function (m) { st.textContent = m; s.term.writeln('\x1b[90m' + m + '\x1b[0m'); },
          onHostKey: function (fp) { s.term.writeln('\x1b[90m主机指纹 ' + fp + '（请与设备上核对一致）\x1b[0m'); },
          onClose: function () { s.term.writeln('\r\n\x1b[90m— 连接已关闭 —\x1b[0m'); }
        });
        root.querySelector('#ssh-pass').value = '';
        s.term.onData(function (data) { if (s.ssh) s.ssh.write(data); });
        s.ssh.connect();
      }).catch(function (e) { st.textContent = '连接组件加载失败：' + (e && e.message || e); });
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