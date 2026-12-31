// 机器人 3D 操控/拆解（多机器人配置：宇树 G1 / 乐聚夸父 Kuavo 4Pro）
// 逻辑源自 joint-explorer-build/robot-3d-20261228/control-test.html，作用域化进平台：
// 容器内渲染、键盘仅在舞台激活时接管、dispose 释放全部监听与 WebGL 资源。
// G1 网格源自宇树开源 unitree_ros（BSD-3-Clause）；夸父网格源自乐聚开源
// kuavo-ros-opensource biped_s47（MIT，Copyright 2026 Leju (Shenzhen) Robotics
// Co.Ltd.），Draco 压缩需 vendor/draco 解码器；参数面板保留版权声明。
// mountRobot3D(stage, { robot: {...} })，不传 robot 时默认 G1（兼容旧调用）。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { DRACOLoader } from 'three/addons/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

const ROBOT_DEFAULTS = {
  name: '宇树 G1', loading: '正在加载宇树 G1 模型（约 12.3MB）…',
  specsHtml: `<b>宇树 G1（官方规格）</b><br>身高 132cm · 重约35kg · 23自由度<br>
      膝关节扭矩 90N·m · 手臂负载约2kg<br>电池 9000mAh快拆 · 续航约2h<br>
      深度相机+3D激光雷达 · 行走约2m/s<br><span style="color:#8fb3d9">来源：宇树官网 G1 产品页；模型网格源自宇树开源 unitree_ros G1 URDF/STL（BSD-3-Clause，Copyright HangZhou YuShu TECHNOLOGY CO.,LTD.），经减面/材质/绑骨精修</span>`,
  noteHtml: '电机编号为宇树官方 SDK 关节索引（左腿0–5、右腿6–11、腰12、左臂15–19、右臂22–26；13/14/20/21/27/28 为 29 自由度版才有）。内部件外形为通用示意，非 G1 真实内部构造。',
  motorNote: '编号为宇树官方 SDK 关节索引。', internalNote: '内部结构为通用示意，非 G1 真实构造。',
  centerY: .66, headY: 1.24, camDist: 3.1, draco: false,
  variants: [{ key: 'default', label: '', modelUrl: 'assets/models/unitree-g1.glb?v=20261229night1', explodeUrl: 'assets/models/unitree-g1-explode.glb?v=20261229night1' }],
};

const CSS = `
.r3d-stage{position:relative;height:min(72vh,640px);min-height:420px;border-radius:16px;overflow:hidden;background:#0d1420;color:#e8eef7;outline:none}
.r3d-stage:focus-visible{box-shadow:0 0 0 2px #2e9eff}
.r3d-stage canvas{display:block}
.r3d-bar{position:absolute;left:0;right:0;top:0;display:flex;gap:8px;align-items:center;padding:10px 12px;z-index:5;flex-wrap:wrap}
.r3d-bar h3{color:#e8eef7;font-size:15px;margin:0 6px 0 0;text-shadow:0 1px 4px #000}
.r3d-stage button{background:rgba(20,34,54,.88);color:#e8eef7;border:1px solid #33507a;border-radius:10px;padding:7px 12px;font-size:13.5px;cursor:pointer}
.r3d-stage button.on{background:#1677ff;border-color:#1677ff;color:#fff}
.r3d-stage button:active{transform:scale(.96)}
.r3d-hint{position:absolute;left:12px;bottom:12px;z-index:5;font-size:12.5px;line-height:1.7;background:rgba(10,18,30,.72);padding:8px 12px;border-radius:10px;max-width:min(46%,300px)}
.r3d-specs{bottom:auto;top:54px;max-width:250px}
.r3d-seqbar{position:absolute;left:50%;transform:translateX(-50%);bottom:12px;z-index:6;display:flex;flex-direction:column;gap:6px;align-items:center;background:rgba(10,18,30,.78);padding:6px 10px;border-radius:14px;max-width:96%}
.r3d-seqbar .row{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;align-items:center}
.r3d-seqbar .r3d-seqbody{display:none;flex-direction:column;gap:6px;align-items:center}
.r3d-seqbar.open .r3d-seqbody{display:flex}
.r3d-seqbar .r3d-seqtoggle{min-height:44px;min-width:132px;font-size:13.5px;border-radius:999px}
.r3d-seqlist{font-size:13px;color:#9fd0ff;min-height:18px;max-height:76px;overflow-y:auto}
.r3d-chip{background:#173a63;border-radius:999px;padding:2px 10px;font-size:12.5px}
.r3d-joy{position:absolute;left:18px;bottom:118px;width:118px;height:118px;border-radius:50%;z-index:6;background:rgba(255,255,255,.07);border:1.5px solid rgba(255,255,255,.25);touch-action:none;display:none}
.r3d-stick{position:absolute;left:50%;top:50%;width:50px;height:50px;border-radius:50%;background:rgba(80,160,255,.75);transform:translate(-50%,-50%)}
.r3d-touch{position:absolute;right:16px;bottom:118px;z-index:6;display:none;flex-direction:column;gap:10px}
.r3d-touch button{width:62px;height:62px;border-radius:50%;font-size:14px;padding:0}
@media (pointer:coarse){.r3d-joy{display:block}.r3d-touch{display:flex}.r3d-keys{display:none}.r3d-specs{display:none}}
.r3d-explode{position:absolute;right:10px;top:118px;z-index:6;width:216px;max-height:calc(100% - 240px);display:none;flex-direction:column;gap:8px;background:rgba(10,18,30,.88);border-radius:14px;padding:11px}
.r3d-explode input[type=range]{width:100%}
.r3d-partlist{overflow-y:auto;display:flex;flex-direction:column;gap:4px;min-height:0}
.r3d-partlist button{text-align:left;padding:6px 9px;font-size:12.5px;border-radius:8px}
.r3d-partinfo{font-size:12.5px;line-height:1.6;color:#cfe4ff}
.r3d-note{font-size:11.5px;color:#8fb3d9;line-height:1.55}
.r3d-tip{position:absolute;z-index:7;pointer-events:none;background:rgba(8,20,36,.92);color:#bfe6ff;border:1px solid #35b6ff;font-size:12.5px;border-radius:8px;padding:3px 9px;transform:translate(12px,14px);display:none;white-space:nowrap}
.r3d-prompt{position:absolute;left:50%;transform:translateX(-50%);bottom:118px;z-index:7;background:rgba(8,24,42,.9);border:1px solid #35b6ff;color:#d8f2ff;font-size:13.5px;border-radius:999px;padding:7px 16px;display:none;white-space:nowrap;box-shadow:0 0 18px rgba(53,182,255,.35)}
.r3d-battery{position:absolute;right:12px;bottom:12px;z-index:5;background:rgba(10,18,30,.78);border-radius:10px;padding:7px 11px;font-size:12.5px;color:#cfe4ff}
.r3d-battery .bar{display:inline-block;vertical-align:middle;width:64px;height:9px;border:1px solid #4a7ca8;border-radius:5px;margin-left:6px;overflow:hidden}
.r3d-battery .fill{display:block;height:100%;background:linear-gradient(90deg,#2ee66b,#8dff57);transition:width .3s}
.r3d-battery.low{border:1px solid #ff8c1a;color:#ffd9a8;animation:r3dPulse 1s infinite}
.r3d-battery.dead{border:1px solid #ff5a3c;color:#ffb3a3}
.r3d-battery.charging{border:1px solid #2ee66b;color:#b9ffd2}
.r3d-powerwarn{position:absolute;left:50%;transform:translateX(-50%);top:56px;z-index:8;display:none;align-items:center;gap:10px;background:rgba(60,24,4,.92);border:1.5px solid #ff8c1a;color:#ffe1b8;font-size:14.5px;font-weight:600;border-radius:12px;padding:9px 16px;box-shadow:0 4px 22px rgba(255,120,0,.35);white-space:nowrap;max-width:94%}
.r3d-powerwarn.dead{background:rgba(56,8,4,.94);border-color:#ff5a3c;color:#ffd2c4;animation:r3dPulse 1.2s infinite}
.r3d-powerwarn button{background:#1677ff;border-color:#1677ff;color:#fff;font-weight:600}
@keyframes r3dPulse{0%,100%{opacity:1}50%{opacity:.72}}
.r3d-mlabel{position:absolute;left:0;top:0;will-change:transform;z-index:4;pointer-events:none;background:#ff8c1a;color:#111;font-weight:700;font-size:11px;border-radius:999px;padding:1px 6px;transform:translate(-50%,-50%);display:none}
.r3d-loading{position:absolute;inset:0;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;z-index:9;background:#0d1420;font-size:15px;text-align:center;padding:20px}
.r3d-loadbar{width:min(72%,340px);height:10px;border:1px solid #33507a;border-radius:999px;overflow:hidden;background:rgba(255,255,255,.06)}
.r3d-loadbar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#1677ff,#35b6ff);transition:width .18s}
.r3d-loadpct{font-size:13px;color:#9fd0ff;font-variant-numeric:tabular-nums}
.r3d-loadbadge{position:absolute;left:50%;transform:translateX(-50%);top:104px;z-index:8;display:none;align-items:center;gap:9px;background:rgba(10,18,30,.88);border:1px solid #33507a;border-radius:999px;padding:7px 14px;font-size:12.5px;color:#cfe4ff;font-variant-numeric:tabular-nums;white-space:nowrap;max-width:94%}
.r3d-loadbadge .r3d-loadbar{width:110px;height:7px}
@media (max-width:640px){.r3d-stage{height:78vh;min-height:480px}.r3d-explode{width:178px}.r3d-specs,.r3d-keys{display:none}.r3d-seqbar{bottom:8px;padding:7px 8px}.r3d-stage button{padding:6px 9px;font-size:12.5px}}
/* 拆解模式只留模式/变体/静音：动作/姿态/第一人称/摇杆在拆解里点了会被静默吞掉，直接隐藏不留死按钮 */
.r3d-stage.r3d-explode-mode [data-act],.r3d-stage.r3d-explode-mode [data-posture],
.r3d-stage.r3d-explode-mode [data-r3d="viewToggle"],.r3d-stage.r3d-explode-mode .r3d-joy,
.r3d-stage.r3d-explode-mode .r3d-touch{display:none!important}
`;

export function mountRobot3D(stage, opts = {}) {
  if (!document.getElementById('r3d-style')) {
    const st = document.createElement('style'); st.id = 'r3d-style'; st.textContent = CSS;
    document.head.appendChild(st);
  }
  const R = { ...ROBOT_DEFAULTS, ...(opts.robot || {}) };
  if (opts.modelUrl || opts.explodeUrl) { // 旧调用兼容
    R.variants = [{ key: 'default', label: '', modelUrl: opts.modelUrl || R.variants[0].modelUrl,
      explodeUrl: opts.explodeUrl || R.variants[0].explodeUrl }];
  }
  let variant = R.variants[0];
  const variantBtns = R.variants.length > 1
    ? R.variants.map((v, i) => `<button data-variant="${v.key}" class="${i === 0 ? 'on' : ''}">${v.label}</button>`).join('')
    : '';
  stage.classList.add('r3d-stage');
  stage.tabIndex = 0;
  stage.innerHTML = `
    <div class="r3d-loading"><div data-r3d="loadText">${R.loading}</div>
      <div class="r3d-loadbar"><i data-r3d="loadFill"></i></div>
      <div class="r3d-loadpct" data-r3d="loadPct">0% · 0.0MB</div>
      <button type="button" data-r3d="loadRetry" style="display:none">重新加载模型</button></div>
    <div class="r3d-loadbadge" data-r3d="loadBadge"><span data-r3d="loadBadgeText"></span>
      <span class="r3d-loadbar"><i data-r3d="loadBadgeFill"></i></span></div>
    <div class="r3d-bar"><h3>${R.name} · 3D 操控</h3>
      <button data-r3d="modeGame" class="on">🎮 操控</button>
      <button data-r3d="modeExplode">🔧 拆解</button>
      <button data-r3d="viewToggle">👁 第一人称</button>${variantBtns}
      <button data-act="wave">挥手</button><button data-act="bow">鞠躬</button>
      <button data-act="dance">舞蹈</button><button data-act="jump">跳</button>
      <button data-posture="crouch">蹲</button><button data-posture="prone">趴</button>
      <button data-posture="sit">坐</button><button data-posture="lie">躺</button>
      <button data-posture="crawl">爬</button><button data-posture="stand">站起</button>
      <button data-r3d="mute" title="音效开关">🔊</button></div>
    <div class="r3d-hint r3d-specs">${R.specsHtml}</div>
    <div class="r3d-hint r3d-keys">点一下舞台后：W/A/S/D 按视角方向移动 · Shift 疾跑 · 空格 跳 · E 交互（充电桩/全息牌/踢训练足球）· 1/2/3 挥手/鞠躬/舞蹈<br>推箱子（空格跨箱）、踢训练足球、站上传送带 · C 蹲（可蹲行）X 趴 Z 坐 · 拖动旋转视角 · 滚轮缩放</div>
    <div class="r3d-seqbar">
      <button type="button" class="r3d-seqtoggle" data-r3d="seqToggle" aria-expanded="false">动作编排 ▸</button>
      <div class="r3d-seqbody">
      <div class="row"><span style="font-size:13px">动作编排：</span>
        <button data-add="wave">+挥手</button><button data-add="bow">+鞠躬</button>
        <button data-add="dance">+舞蹈</button><button data-add="jump">+跳</button>
        <button data-add="turn">+转圈</button><button data-add="crouch">+蹲</button>
        <button data-add="prone">+趴</button><button data-add="sit">+坐</button>
        <button data-add="lie">+躺</button><button data-add="crawl">+爬</button></div>
      <div class="row"><span class="r3d-seqlist">（点上面按钮把动作排进来）</span>
        <button data-r3d="playSeq" class="on">▶ 表演</button><button data-r3d="clearSeq">清空</button></div>
      </div>
    </div>
    <div class="r3d-tip"></div>
    <div class="r3d-prompt"></div>
    <div class="r3d-powerwarn" data-r3d="powerWarn"><span data-r3d="powerWarnText"></span><button data-r3d="dragCharge" style="display:none">拖到充电桩</button></div>
    <div class="r3d-battery">🔋 电量 <span data-r3d="battVal">68%</span><span class="bar"><span class="fill" data-r3d="battFill" style="width:68%"></span></span></div>
    <div class="r3d-joy"><div class="r3d-stick"></div></div>
    <div class="r3d-touch"><button data-r3d="tInteract">交互</button><button data-r3d="tRun">跑</button><button data-r3d="tJump">跳</button><button data-r3d="tWave">挥手</button></div>
    <div class="r3d-explode">
      <div><b>爆炸拆解</b> <span data-r3d="exVal">0%</span></div>
      <input data-r3d="exSlider" type="range" min="0" max="100" value="0" aria-label="爆炸拆解程度">
      <div class="r3d-note">${R.noteHtml}</div>
      <div class="r3d-partinfo">点零件清单任意一件，单独居中放大查看。</div>
      <button data-r3d="showAll">显示全部</button>
      <div class="r3d-partlist"></div>
    </div>`;
  // ---------- 音效系统：WebAudio 程序合成，首次交互后启动 ----------
  // 按重量/体型分音色：G1 轻快、夸父沉重、五代更沉、鲁班小步高频、泰坦中音
  const SFX_PROFILE = /五代|Kuavo-5/.test(R.name)
    ? { label: 'kuavo5-heavy', stride: .78, stepHz: 62, stepGain: .5, servoHz: 210, servoGain: .028, bpm: 96 }
    : /夸父|Kuavo/.test(R.name)
    ? { label: 'kuavo-heavy', stride: .72, stepHz: 70, stepGain: .46, servoHz: 240, servoGain: .026, bpm: 100 }
    : /鲁班|ROBAN/.test(R.name)
    ? { label: 'roban-small', stride: .4, stepHz: 128, stepGain: .3, servoHz: 520, servoGain: .02, bpm: 132 }
    : /泰坦|Titan/.test(R.name)
    ? { label: 'titan-mid', stride: .54, stepHz: 92, stepGain: .38, servoHz: 340, servoGain: .024, bpm: 112 }
    : { label: 'g1-light', stride: .56, stepHz: 108, stepGain: .34, servoHz: 430, servoGain: .022, bpm: 120 };
  const SFX = (() => {
    let ctx = null, master = null, servoOsc = null, servoGain = null, servoFilter = null;
    let beltSrc = null, beltGain = null, danceTimer = null;
    let disposed = false, danceToken = 0; const pendingTimers = new Set();
    const later = (fn, ms) => { const id = setTimeout(() => { pendingTimers.delete(id); if (!disposed) fn(); }, ms); pendingTimers.add(id); return id; };
    let muted = false;
    try { muted = localStorage.getItem('r3d-muted') === '1'; } catch (e) {}
    const info = { profile: SFX_PROFILE.label, ready: false, muted, steps: 0, last: '' };
    function ensure() {
      if (disposed) return false; // dispose 后定时器/残留监听不得复活 AudioContext
      if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return true; }
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain(); master.gain.value = muted ? 0 : .9; master.connect(ctx.destination);
        // 电机伺服声：持续振荡器，增益/频率随速度与动作调制
        servoOsc = ctx.createOscillator(); servoOsc.type = 'sawtooth'; servoOsc.frequency.value = SFX_PROFILE.servoHz;
        servoFilter = ctx.createBiquadFilter(); servoFilter.type = 'bandpass'; servoFilter.frequency.value = SFX_PROFILE.servoHz * 2.2; servoFilter.Q.value = 6;
        servoGain = ctx.createGain(); servoGain.gain.value = 0;
        servoOsc.connect(servoFilter).connect(servoGain).connect(master); servoOsc.start();
        // 传送带嗡鸣：循环噪声低通
        const len = ctx.sampleRate, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        beltSrc = ctx.createBufferSource(); beltSrc.buffer = buf; beltSrc.loop = true;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
        beltGain = ctx.createGain(); beltGain.gain.value = 0;
        beltSrc.connect(lp).connect(beltGain).connect(master); beltSrc.start();
        info.ready = true;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return true;
      } catch (e) { info.error = String(e && e.message || e); return false; }
    }
    function tone(f0, f1, dur, type = 'sine', gain = .18, delay = 0, pan = 0) {
      if (!ensure() || muted) return;
      const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      let out = g;
      if (pan && ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = pan; g.connect(pn); out = pn; }
      o.connect(g); out.connect(master); o.start(t); o.stop(t + dur + .02);
    }
    function noise(dur, freq, gain = .2, type = 'lowpass', delay = 0, pan = 0) {
      if (!ensure() || muted) return;
      const t = ctx.currentTime + delay, len = Math.max(1, ctx.sampleRate * dur | 0);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = gain;
      let out = g;
      if (pan && ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = pan; g.connect(pn); out = pn; }
      src.connect(f).connect(g); out.connect(master); src.start(t);
    }
    const mark = (n) => { info.last = n; };
    let stepDist = 0, stepSide = 1;
    return {
      info, ensure,
      get muted() { return muted; },
      toggleMute() {
        muted = !muted; info.muted = muted;
        try { localStorage.setItem('r3d-muted', muted ? '1' : '0'); } catch (e) {}
        if (master) master.gain.value = muted ? 0 : .9;
        if (!muted) { ensure(); tone(880, 1320, .09, 'sine', .12); }
        return muted;
      },
      click() { mark('click'); tone(1250, 900, .05, 'triangle', .08); },
      step(speed) { // 脚步：低频踩踏+地面噪声，左右交替声像，音高随机器人
        stepSide = -stepSide; info.steps++; mark('step');
        const run = speed > 2.7, f = SFX_PROFILE.stepHz * (run ? 1.18 : 1) * (stepSide > 0 ? 1 : .93);
        tone(f, f * .45, run ? .1 : .13, 'sine', SFX_PROFILE.stepGain * (run ? 1.15 : .9), 0, stepSide * .28);
        noise(.06, 900, .1, 'lowpass', 0, stepSide * .28);
      },
      accumulateStep(dist, speed, airborne) {
        if (airborne || speed < .25) { stepDist = 0; return; }
        stepDist += dist;
        const stride = SFX_PROFILE.stride * (speed > 2.7 ? 1.45 : 1);
        while (stepDist >= stride) { stepDist -= stride; this.step(speed); }
      },
      servo(speed, performing) {
        if (!ctx || !servoGain) return;
        const on = !muted && (speed > .2 || performing);
        const target = on ? SFX_PROFILE.servoGain * (performing ? 1.5 : .6 + Math.min(1, speed / 4.6)) : 0;
        servoGain.gain.setTargetAtTime(target, ctx.currentTime, .08);
        servoOsc.frequency.setTargetAtTime(
          SFX_PROFILE.servoHz * (1 + Math.min(1, speed / 4.6) * .9 + (performing ? .35 : 0)), ctx.currentTime, .1);
      },
      conveyor(on) { if (beltGain) beltGain.gain.setTargetAtTime(!muted && on ? .05 : 0, ctx.currentTime, .15); },
      crate() { mark('crate'); noise(.22, 420, .16); tone(96, 60, .18, 'triangle', .12); },
      kick() { mark('kick'); tone(150, 52, .16, 'sine', .4); noise(.08, 1400, .12); },
      ballBounce() { mark('ball'); tone(210, 90, .1, 'sine', .16); },
      gate() { mark('gate'); tone(1046, 1046, .12, 'sine', .14); tone(1568, 1568, .16, 'sine', .12, .09); },
      holo(on) { mark('holo'); tone(on ? 520 : 1180, on ? 1420 : 460, .22, 'sine', .12); tone(on ? 1040 : 590, on ? 2840 : 230, .22, 'triangle', .05); },
      chargeBeep(pct) { mark('charge'); tone(660 + pct * 5, 660 + pct * 5, .09, 'sine', .07); },
      chargeFull() { mark('full'); [880, 1174, 1568].forEach((f, i) => tone(f, f, .18, 'sine', .13, i * .11)); },
      lowWarn() { mark('low'); tone(988, 988, .11, 'square', .045); tone(740, 740, .13, 'square', .045, .14); },
      powerDown() { mark('powerDown'); tone(720, 68, .85, 'sawtooth', .1); tone(360, 42, .9, 'sine', .16); },
      thud() { mark('thud'); tone(84, 38, .3, 'sine', .5); noise(.18, 300, .22); },
      powerUp() { mark('powerUp'); [392, 587, 880, 1174].forEach((f, i) => tone(f, f, .16, 'triangle', .13, i * .1)); },
      drag() { mark('drag'); noise(.5, 520, .14); },
      action(name, dur = 1) {
        mark(name);
        if (name === 'wave') { tone(500, 980, .3, 'sine', .07); tone(980, 520, .3, 'sine', .07, .32); }
        else if (name === 'bow') { tone(420, 190, .55, 'sine', .09); tone(190, 430, .5, 'sine', .08, Math.max(.3, dur - .55)); }
        else if (name === 'jump') {
          noise(.28, 1800, .1, 'bandpass'); tone(300, 760, .26, 'sine', .08);
          later(() => { mark('land'); tone(SFX_PROFILE.stepHz, SFX_PROFILE.stepHz * .4, .16, 'sine', .42); noise(.09, 700, .14); },
            Math.max(200, dur * 820));
        } else if (name === 'dance') {
          this.stopDance();
          const beatMs = 60000 / SFX_PROFILE.bpm; let beat = 0;
          const tickBeat = () => {
            mark('danceBeat');
            tone(beat % 4 === 0 ? 130 : 98, 48, .14, 'sine', .34); // 底鼓
            noise(.04, 6000, .06, 'highpass', beatMs / 2000); // 踩镲
            if (beat % 2 === 1) noise(.09, 1900, .1, 'bandpass'); // 军鼓
            tone([440, 523, 659, 784][beat % 4], [440, 523, 659, 784][beat % 4], .12, 'triangle', .06);
            beat++;
          };
          tickBeat(); danceTimer = setInterval(tickBeat, beatMs);
          const tok = danceToken; // 旧舞蹈的停乐定时器不得掐掉后开的新舞蹈
          later(() => { if (tok === danceToken) this.stopDance(); }, dur * 1000);
        }
      },
      stopDance() { danceToken++; if (danceTimer) { clearInterval(danceTimer); danceTimer = null; } },
      dispose() {
        disposed = true;
        for (const id of pendingTimers) clearTimeout(id);
        pendingTimers.clear();
        this.stopDance();
        try { servoOsc?.stop(); beltSrc?.stop(); ctx?.close(); } catch (e) {}
        ctx = null; info.ready = false;
      },
    };
  })();
  const onStageSfxPointer = () => SFX.ensure();
  stage.addEventListener('pointerdown', onStageSfxPointer, { passive: true });
  const onStageClick = (e) => {
    const btn = e.target.closest('button');
    if (btn) { SFX.click(); btn.blur(); stage.focus({ preventScroll: true }); } // 点击后焦点回舞台，键盘立即恢复接管
  };
  stage.addEventListener('click', onStageClick);
  const muteBtn = stage.querySelector('[data-r3d="mute"]');
  const syncMuteBtn = () => { muteBtn.textContent = SFX.muted ? '🔇' : '🔊'; muteBtn.classList.toggle('on', SFX.muted); };
  muteBtn.onclick = () => { SFX.toggleMute(); syncMuteBtn(); };
  syncMuteBtn();
  const $ = (s) => stage.querySelector(s);
  const $$ = (s) => [...stage.querySelectorAll(s)];
  const loading = $('.r3d-loading');

  // 流畅性优化（模型精度不变：不减面/不降贴图/不改几何，只调渲染参数）：
  // pixelRatio 封顶（手机 1.75 / 桌面 2）+ 帧率自适应动态分辨率，掉帧自动降档、流畅自动升回。
  const IS_MOBILE = (matchMedia && matchMedia('(pointer:coarse)').matches) || innerWidth < 820;
  const PR_CAP = Math.min(devicePixelRatio || 1, IS_MOBILE ? 1.75 : 2);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(PR_CAP);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // 阴影隔帧更新（见 tick），影子肉眼无差、省一半阴影通道
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x5d84a8, 18, 46);
  const camera = new THREE.PerspectiveCamera(48, 1, .05, 120);
  camera.position.set(R.camDist*.65, R.centerY+.8, R.camDist);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, R.centerY, 0); controls.enableDamping = true; controls.dampingFactor = .08;
  controls.maxPolarAngle = Math.PI * .52; controls.minDistance = .5; controls.maxDistance = 14;

  // 环境光照：程序化 PMREM（等效 RoomEnvironment，无外部资源），银灰金属靠它出质感
  {
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x9db8d4);
    const panel = (w, h, d, x, y, z, c, i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) }));
      m.position.set(x, y, z); env.add(m);
    };
    panel(10, .2, 10, 0, 6, 0, 0xffffff, 5);        // 顶光
    panel(8, 3, .2, 0, 2.5, -6, 0xd6ecff, 2.2);    // 正面冷光墙
    panel(.2, 3, 8, -6, 2.5, 0, 0x9fd0ff, 1.6);
    panel(.2, 3, 8, 6, 2.5, 0, 0xffe2b8, 1.3);     // 侧面暖光
    panel(10, .2, 10, 0, -2, 0, 0x5a6b7d, 1);      // 地面反光
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(env, .04).texture;
    pmrem.dispose();
  }

  scene.add(new THREE.HemisphereLight(0xd8ecff, 0x51606f, .75));
  const sun = new THREE.DirectionalLight(0xfff2df, 2.6);
  sun.position.set(4, 6.5, 3); sun.castShadow = true;
  const SHADOW0 = IS_MOBILE ? 1024 : 2048;
  sun.shadow.mapSize.set(SHADOW0, SHADOW0);
  sun.shadow.camera.left = -4; sun.shadow.camera.right = 4; sun.shadow.camera.top = 4; sun.shadow.camera.bottom = -4;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 18;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = .02;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xbfe0ff, .8); fill.position.set(-4, 3, 4); scene.add(fill);
  const rim = new THREE.DirectionalLight(0x7fc4ff, 1.1); rim.position.set(-3, 3.5, -4); scene.add(rim);

  // ---------- 科幻展厅场景（全程序化，无外部资源） ----------
  const ARENA_R = 11;
  const colliders = []; // 静态碰撞：{x,z,r} 圆 / {x,z,hw,hd,ry} 旋转盒（长椅等）
  const animated = []; // {obj, fn(t)}
  let dustPoints = null, dustTotal = 0;
  // 静态物合并：同材质几何烘焙变换后合并成一个 Mesh，减少 draw call（外观/精度不变）
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _sc = new THREE.Vector3(1, 1, 1);
  function mergeStatic(items, parent = scene) {
    const byMat = new Map();
    for (const it of items) {
      const g = it.geo.clone();
      _e.set(it.rx || 0, it.ry || 0, it.rz || 0); _q.setFromEuler(_e);
      _v.set(it.x || 0, it.y || 0, it.z || 0);
      _m4.compose(_v, _q, _sc); g.applyMatrix4(_m4);
      if (!byMat.has(it.mat)) byMat.set(it.mat, []);
      byMat.get(it.mat).push(g);
    }
    for (const [mat, geos] of byMat) {
      const merged = mergeGeometries(geos, false);
      geos.forEach(g => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
    }
  }
  { // 天空渐变穹顶
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#1d3f63'); gr.addColorStop(.45, '#4a7ca8');
    gr.addColorStop(.72, '#8fb6d4'); gr.addColorStop(1, '#c2d9ea');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(55, 32, 16),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false }));
    scene.add(sky);
  }
  { // 地面：大理石感展厅地 + 中央展台圆盘（canvas 纹理同心环/放射线）
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48),
      new THREE.MeshStandardMaterial({ color: 0x4d657c, roughness: .32, metalness: .12, envMapIntensity: .7 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -.02; floor.receiveShadow = true; scene.add(floor);
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const g = c.getContext('2d');
    g.fillStyle = '#5f7f9c'; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 2600; i++) { // 石纹噪点
      g.fillStyle = `rgba(${120 + Math.random() * 80 | 0},${140 + Math.random() * 70 | 0},${160 + Math.random() * 60 | 0},.10)`;
      g.fillRect(Math.random() * 1024, Math.random() * 1024, 2.5, 2.5);
    }
    g.translate(512, 512);
    for (let r = 70; r <= 500; r += 62) {
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
      g.strokeStyle = r % 124 < 62 ? 'rgba(70,110,150,.30)' : 'rgba(70,110,150,.16)';
      g.lineWidth = 2; g.stroke();
    }
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2;
      g.beginPath(); g.moveTo(Math.cos(a) * 70, Math.sin(a) * 70);
      g.lineTo(Math.cos(a) * 500, Math.sin(a) * 500);
      g.strokeStyle = 'rgba(70,110,150,.13)'; g.lineWidth = 2; g.stroke();
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + .6, 72),
      new THREE.MeshStandardMaterial({ map: tex, roughness: .2, metalness: .22, envMapIntensity: 1.0 }));
    disc.rotation.x = -Math.PI / 2; disc.receiveShadow = true; scene.add(disc);
  }
  const glowMat = (c, i = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) });
  { // 边界光环（双层，呼吸脉冲）+ 地面放射灯带
    const ring1 = new THREE.Mesh(new THREE.RingGeometry(ARENA_R - .07, ARENA_R + .07, 96), glowMat(0x35b6ff, 1.5));
    ring1.rotation.x = -Math.PI / 2; ring1.position.y = .012; scene.add(ring1);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(ARENA_R - .55, ARENA_R - .48, 96), glowMat(0x7fd8ff, .9));
    ring2.rotation.x = -Math.PI / 2; ring2.position.y = .01; scene.add(ring2);
    animated.push({ fn: t => { const s = 1.25 + Math.sin(t * 2.2) * .35; ring1.material.color.setHex(0x35b6ff).multiplyScalar(s); } });
    { const stripMat = glowMat(0x54c8ff, .75), items = [];
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        items.push({ geo: new THREE.PlaneGeometry(ARENA_R - 1.2, .07), mat: stripMat,
          rx: -Math.PI / 2, rz: -a,
          x: Math.cos(a) * (ARENA_R / 2 + .4), y: .008, z: Math.sin(a) * (ARENA_R / 2 + .4) });
      }
      mergeStatic(items); }
    const center = new THREE.Mesh(new THREE.RingGeometry(.95, 1.05, 64), glowMat(0x35b6ff, 1.1));
    center.rotation.x = -Math.PI / 2; center.position.y = .01; scene.add(center);
  }
  { // 环形立柱 + 灯带、远景建筑剪影（窗格发光纹理）、漂浮全息环、尘埃粒子
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe4edf5, roughness: .35, metalness: .25, envMapIntensity: .8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x39506b, roughness: .5, metalness: .4 });
    { const stripMat = glowMat(0x54c8ff, 1.6), items = [];
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2 + Math.PI / 12;
        const x = Math.cos(a) * (ARENA_R + 1.7), z = Math.sin(a) * (ARENA_R + 1.7);
        colliders.push({ x, z, r: .58, label: '立柱' }); // 柱基.8×.8；本身在边界外，双保险
        items.push({ geo: new THREE.BoxGeometry(.42, 5.6, .42), mat: pillarMat, x, y: 2.8, z, ry: -a });
        items.push({ geo: new THREE.BoxGeometry(.07, 5.2, .07), mat: stripMat,
          x: Math.cos(a) * (ARENA_R + 1.44), y: 2.7, z: Math.sin(a) * (ARENA_R + 1.44) });
        items.push({ geo: new THREE.BoxGeometry(.8, .35, .8), mat: darkMat, x, y: .17, z, ry: -a });
      }
      items.push({ geo: new THREE.TorusGeometry(ARENA_R + 1.7, .09, 10, 96), mat: darkMat, rx: Math.PI / 2, y: 5.6 });
      items.push({ geo: new THREE.TorusGeometry(ARENA_R + 1.7, .035, 8, 96), mat: glowMat(0x54c8ff, 1.4), rx: Math.PI / 2, y: 5.45 });
      mergeStatic(items); } // 立柱在阴影相机范围外，不投阴影（原 castShadow 纯浪费）

    const wc = document.createElement('canvas'); wc.width = 128; wc.height = 256;
    const wg = wc.getContext('2d');
    wg.fillStyle = '#2e4d6e'; wg.fillRect(0, 0, 128, 256);
    for (let y = 8; y < 248; y += 14) for (let x = 8; x < 120; x += 14) {
      wg.fillStyle = Math.random() < .55 ? 'rgba(255,240,200,.95)' : 'rgba(190,220,245,.5)';
      wg.fillRect(x, y, 8, 9);
    }
    const wtex = new THREE.CanvasTexture(wc); wtex.colorSpace = THREE.SRGBColorSpace;
    const bMat = new THREE.MeshStandardMaterial({ map: wtex, roughness: .8, emissive: 0x8899aa, emissiveMap: wtex, emissiveIntensity: .35 });
    { const items = [];
      for (let i = 0; i < 26; i++) {
        const a = i / 26 * Math.PI * 2 + (i % 3) * .06;
        const r = 24 + (i * 53 % 9), h = 5 + (i * 37 % 11), w = 2.6 + (i * 29 % 3);
        items.push({ geo: new THREE.BoxGeometry(w, h, w), mat: bMat,
          x: Math.cos(a) * r, y: h / 2 - .1, z: Math.sin(a) * r, ry: -a });
      }
      mergeStatic(items); }
    for (let i = 0; i < 3; i++) { // 全息环
      const holo = new THREE.Mesh(new THREE.TorusGeometry(1.5 + i * .55, .014, 8, 80),
        new THREE.MeshBasicMaterial({ color: 0x54c8ff, transparent: true, opacity: .5 - i * .12 }));
      holo.rotation.x = Math.PI / 2 + (i - 1) * .16; holo.position.y = 3.1 + i * .5; scene.add(holo);
      animated.push({ fn: t => { holo.rotation.z = t * (.25 + i * .12) * (i % 2 ? -1 : 1); holo.position.y = 3.1 + i * .5 + Math.sin(t * .8 + i) * .09; } });
    }
    const N = 420, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (ARENA_R + 2);
      pos.set([Math.cos(a) * r, .2 + Math.random() * 4.6, Math.sin(a) * r], i * 3);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(dg, new THREE.PointsMaterial({
      color: 0xcfeaff, size: .035, transparent: true, opacity: .55, depthWrite: false }));
    scene.add(dust);
    dustPoints = dust; dustTotal = N;
    animated.push({ fn: t => { dust.rotation.y = t * .02; } });
  }

  // ---------- 展厅丰富化（墙面/全息屏/展台/绿植/远景，静态合并保帧率） ----------
  {
    const stdMat = (c, r = .45, m = .3) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, envMapIntensity: .8 });
    // 地面反射感：展台盘降粗糙度 + 中央柔光反射晕（假反射，不开实时反射探头）
    const haloC = document.createElement('canvas'); haloC.width = haloC.height = 256;
    const hg = haloC.getContext('2d');
    const hgr = hg.createRadialGradient(128, 128, 10, 128, 128, 128);
    hgr.addColorStop(0, 'rgba(120,200,255,.10)'); hgr.addColorStop(.55, 'rgba(80,160,230,.04)');
    hgr.addColorStop(1, 'rgba(80,160,230,0)');
    hg.fillStyle = hgr; hg.fillRect(0, 0, 256, 256);
    const haloTex = new THREE.CanvasTexture(haloC);
    const halo = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + .4, 48),
      new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = .006; scene.add(halo);

    // 环形墙面：分格面板 + 发光窗带 + 顶部光环（内侧可见，雾化融入远景）
    const wc2 = document.createElement('canvas'); wc2.width = 1024; wc2.height = 256;
    const wg2 = wc2.getContext('2d');
    const wgr = wg2.createLinearGradient(0, 0, 0, 256);
    wgr.addColorStop(0, '#27435f'); wgr.addColorStop(.7, '#33597c'); wgr.addColorStop(1, '#1d3349');
    wg2.fillStyle = wgr; wg2.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 16; i++) { // 面板竖缝 + 窗格
      wg2.fillStyle = 'rgba(10,22,36,.55)'; wg2.fillRect(i * 64, 0, 3, 256);
      for (let r = 0; r < 3; r++) {
        wg2.fillStyle = (i + r) % 3 ? 'rgba(150,210,250,.28)' : 'rgba(255,232,190,.34)';
        wg2.fillRect(i * 64 + 10, 34 + r * 46, 44, 30);
      }
    }
    wg2.fillStyle = 'rgba(84,200,255,.85)'; wg2.fillRect(0, 196, 1024, 5); // 腰线光带
    wg2.fillStyle = 'rgba(84,200,255,.35)'; wg2.fillRect(0, 210, 1024, 3);
    const wallTex = new THREE.CanvasTexture(wc2); wallTex.colorSpace = THREE.SRGBColorSpace;
    wallTex.wrapS = THREE.RepeatWrapping; wallTex.repeat.x = 3;
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(17.5, 17.5, 8.5, 64, 1, true),
      new THREE.MeshBasicMaterial({ map: wallTex, side: THREE.BackSide, fog: true }));
    wall.position.y = 4.25; scene.add(wall);
    const ceilRing = new THREE.Mesh(new THREE.TorusGeometry(6.4, .07, 10, 96), glowMat(0x9fdcff, 1.5));
    ceilRing.rotation.x = Math.PI / 2; ceilRing.position.y = 6.6; scene.add(ceilRing);
    const ceilRing2 = new THREE.Mesh(new THREE.TorusGeometry(3.4, .05, 8, 72), glowMat(0x54c8ff, 1.2));
    ceilRing2.rotation.x = Math.PI / 2; ceilRing2.position.y = 6.9; scene.add(ceilRing2);
    animated.push({ fn: t => { ceilRing.rotation.z = t * .05; ceilRing2.rotation.z = -t * .08; } });

    // 氛围点光（无阴影，2 盏）：青蓝 + 暖金，呼吸脉冲
    const pl1 = new THREE.PointLight(0x35b6ff, 7, 24, 2); pl1.position.set(-6.5, 4.2, -6.5); scene.add(pl1);
    const pl2 = new THREE.PointLight(0xffc98a, 5, 22, 2); pl2.position.set(6.5, 3.6, 5.5); scene.add(pl2);
    animated.push({ fn: t => { pl1.intensity = 7 + Math.sin(t * 1.3) * 1.6; pl2.intensity = 5 + Math.sin(t * 1.1 + 2) * 1.2; } });

    // 大型全息屏 ×3：展厅主题/部件/数据闭环（canvas 内容，浮动）
    const screenDefs = [
      { title: '具身智能展厅', sub: '人形机器人 · 拆解 · 操控', bars: [.86, .64, .92, .5] },
      { title: '关节模组', sub: '谐波 / RV / 行星减速器', bars: [.7, .95, .58, .8] },
      { title: '数据闭环', sub: '采集 → 质检 → 训练 → 部署', bars: [.55, .78, .66, .9] },
    ];
    screenDefs.forEach((def, i) => {
      const c = document.createElement('canvas'); c.width = 640; c.height = 360;
      const g = c.getContext('2d');
      g.fillStyle = 'rgba(7,26,46,.92)'; g.fillRect(0, 0, 640, 360);
      g.strokeStyle = '#35b6ff'; g.lineWidth = 5; g.strokeRect(8, 8, 624, 344);
      g.fillStyle = '#d8f2ff'; g.textAlign = 'center';
      g.font = 'bold 58px sans-serif'; g.fillText(def.title, 320, 92);
      g.font = '30px sans-serif'; g.fillStyle = '#8fd4ff'; g.fillText(def.sub, 320, 142);
      def.bars.forEach((b, j) => {
        g.fillStyle = 'rgba(84,200,255,.22)'; g.fillRect(90, 182 + j * 40, 460, 20);
        g.fillStyle = j % 2 ? '#2ee66b' : '#35b6ff'; g.fillRect(90, 182 + j * 40, 460 * b, 20);
      });
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const a = i / 3 * Math.PI * 2 + .55;
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.02),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: .94, side: THREE.DoubleSide, depthWrite: false }));
      scr.position.set(Math.cos(a) * 10.1, 3.35, Math.sin(a) * 10.1);
      scr.lookAt(0, 3.0, 0); scene.add(scr);
      const fr = new THREE.LineSegments(new THREE.EdgesGeometry(scr.geometry),
        new THREE.LineBasicMaterial({ color: 0x54c8ff, transparent: true, opacity: .8 }));
      fr.position.copy(scr.position); fr.quaternion.copy(scr.quaternion); scene.add(fr);
      animated.push({ fn: t => { const y = 3.35 + Math.sin(t * .7 + i * 2.1) * .09;
        scr.position.y = y; fr.position.y = y; } });
    });

    // 展台 ×4：底座 + 光环 + 部件展品 + 标签（谐波/电机/相机/灵巧手抽象件）
    const pedMat = stdMat(0x39506b, .4, .5), exhibitMat = stdMat(0xc7d5e2, .3, .75);
    const darkEx = stdMat(0x22344a, .45, .6);
    const exhibits = ['谐波减速器', '关节电机', '深度相机', '灵巧手'];
    const mergeItems = [];
    exhibits.forEach((label, i) => {
      const a = i / 4 * Math.PI * 2 + Math.PI / 4 + .35;
      const x = Math.cos(a) * 8.9, z = Math.sin(a) * 8.9;
      colliders.push({ x, z, r: .66, label: '展台:' + label }); // 展台底座半径.62
      mergeItems.push({ geo: new THREE.CylinderGeometry(.52, .62, .92, 24), mat: pedMat, x, y: .46, z });
      mergeItems.push({ geo: new THREE.TorusGeometry(.54, .028, 8, 40), mat: glowMat(0x54c8ff, 1.25), rx: Math.PI / 2, x, y: .94, z });
      if (i === 0) { // 齿轮环
        mergeItems.push({ geo: new THREE.TorusGeometry(.3, .09, 12, 36), mat: exhibitMat, x, y: 1.32, z, ry: -a });
        for (let tI = 0; tI < 12; tI++) { const ta = tI / 12 * Math.PI * 2;
          mergeItems.push({ geo: new THREE.BoxGeometry(.09, .09, .1), mat: darkEx,
            x: x + Math.cos(ta) * .38, y: 1.32 + Math.sin(ta) * .38, z, rz: ta }); }
      } else if (i === 1) { // 电机圆筒 + 轴
        mergeItems.push({ geo: new THREE.CylinderGeometry(.26, .26, .44, 28), mat: exhibitMat, x, y: 1.24, z });
        mergeItems.push({ geo: new THREE.CylinderGeometry(.07, .07, .3, 16), mat: darkEx, x, y: 1.6, z });
        mergeItems.push({ geo: new THREE.TorusGeometry(.27, .03, 8, 32), mat: glowMat(0xff8c1a, 1.1), rx: Math.PI / 2, x, y: 1.24, z });
      } else if (i === 2) { // 相机盒 + 双镜头
        mergeItems.push({ geo: new THREE.BoxGeometry(.58, .3, .24), mat: darkEx, x, y: 1.24, z, ry: -a + Math.PI / 2 });
        for (const sgn of [-1, 1])
          mergeItems.push({ geo: new THREE.CylinderGeometry(.075, .075, .06, 20), mat: glowMat(0x54c8ff, 1.3),
            rx: Math.PI / 2, ry: -a, x: x + Math.cos(a + Math.PI / 2) * sgn * .16 - Math.cos(a) * .14,
            y: 1.24, z: z + Math.sin(a + Math.PI / 2) * sgn * .16 - Math.sin(a) * .14 });
      } else { // 灵巧手抽象：掌 + 五指节
        mergeItems.push({ geo: new THREE.BoxGeometry(.3, .36, .12), mat: exhibitMat, x, y: 1.22, z, ry: -a + Math.PI / 2 });
        for (let fI = 0; fI < 5; fI++)
          mergeItems.push({ geo: new THREE.CylinderGeometry(.032, .028, .3 - Math.abs(fI - 2) * .035, 10), mat: darkEx,
            x: x + Math.cos(a + Math.PI / 2) * (fI - 2) * .075, y: 1.55, z: z + Math.sin(a + Math.PI / 2) * (fI - 2) * .075 });
      }
      const lt = textTexture([{ text: label, big: true }], 384, 128, '#0a1c30', '#bfe6ff');
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(.86, .29),
        new THREE.MeshBasicMaterial({ map: lt, transparent: true, side: THREE.DoubleSide }));
      lab.position.set(x - Math.cos(a) * .58, .62, z - Math.sin(a) * .58);
      lab.lookAt(0, .62, 0); scene.add(lab);
    });

    // 绿植 ×6 + 长椅/信息台：合并静态
    const potMat = stdMat(0xe8eef4, .5, .15);
    const leafMats = [stdMat(0x2e7d4f, .8, 0), stdMat(0x3da35d, .8, 0), stdMat(0x256b45, .85, 0)];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + .28;
      const x = Math.cos(a) * 10.25, z = Math.sin(a) * 10.25;
      colliders.push({ x, z, r: .42, label: '绿植' }); // 花盆半径.34+叶丛
      mergeItems.push({ geo: new THREE.CylinderGeometry(.34, .27, .52, 18), mat: potMat, x, y: .26, z });
      mergeItems.push({ geo: new THREE.CylinderGeometry(.035, .05, .55, 8), mat: darkEx, x, y: .78, z });
      for (let j = 0; j < 4; j++) {
        const la = j / 4 * Math.PI * 2 + i;
        mergeItems.push({ geo: new THREE.SphereGeometry(.34 - j * .045, 14, 10), mat: leafMats[(i + j) % 3],
          x: x + Math.cos(la) * .17, y: 1.18 + j * .17, z: z + Math.sin(la) * .17 });
      }
    }
    for (let i = 0; i < 3; i++) { // 长椅
      const a = i / 3 * Math.PI * 2 + 1.15;
      const x = Math.cos(a) * 9.7, z = Math.sin(a) * 9.7;
      colliders.push({ x, z, hw: .88, hd: .34, ry: -a + Math.PI / 2, r: .94, label: '长椅' }); // 1.7×.46 旋转盒，r 供箱/球近似
      mergeItems.push({ geo: new THREE.BoxGeometry(1.7, .09, .46), mat: stdMat(0x8a6a4a, .65, .1), x, y: .46, z, ry: -a + Math.PI / 2 });
      mergeItems.push({ geo: new THREE.BoxGeometry(1.7, .4, .07), mat: stdMat(0x8a6a4a, .65, .1),
        x: x + Math.cos(a) * .24, y: .78, z: z + Math.sin(a) * .24, ry: -a + Math.PI / 2 });
      for (const sgn of [-1, 1])
        mergeItems.push({ geo: new THREE.BoxGeometry(.08, .46, .42), mat: darkEx,
          x: x + Math.cos(a + Math.PI / 2) * sgn * .72, y: .23, z: z + Math.sin(a + Math.PI / 2) * sgn * .72, ry: -a + Math.PI / 2 });
    }
    mergeStatic(mergeItems);

    // 远景第二层天际线（墙外高楼剪影 + 航空灯点）
    const farMat = new THREE.MeshBasicMaterial({ color: 0x2c4a68, fog: true });
    const farItems = [];
    for (let i = 0; i < 30; i++) {
      const a = i / 30 * Math.PI * 2 + (i % 4) * .045;
      const r = 34 + (i * 41 % 8), h = 9 + (i * 37 % 13);
      farItems.push({ geo: new THREE.BoxGeometry(3.4, h, 3.4), mat: farMat,
        x: Math.cos(a) * r, y: h / 2 - .2, z: Math.sin(a) * r, ry: -a });
    }
    mergeStatic(farItems);
  }

  // ---------- 可交互场景（推箱子/滚球/充电桩/全息牌/传送带/台阶/感应门） ----------
  const interact = {
    battery: 68, charging: false, holoOn: false, gateCount: 0, gateInside: false,
    dead: false, deadK: 0, power: 'normal', // normal|low|dead|recovering；deadK 0站立→1倒地
    crates: [], ball: null, prompt: '', groundY: 0, onConveyor: false,
    pushUntil: -9, pushK: 0, vault: null, vaultY: 0, // 推箱姿态权重 / 跨箱序列
  };
  const propGroup = new THREE.Group(); scene.add(propGroup);
  const stdMat = (c, r = .45, m = .3) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, envMapIntensity: .8 });
  function textTexture(lines, w = 512, h = 320, bg = '#0a1c30', fg = '#bfe6ff') {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#35b6ff'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg; g.textAlign = 'center';
    lines.forEach((ln, i) => {
      g.font = `${ln.big ? 'bold 54px' : '30px'} sans-serif`;
      g.fillText(ln.text, w / 2, 78 + i * 52);
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  // 可推箱子 ×3（带发光边框与标识）
  {
    const crateTex = textTexture([{ text: 'EIHK', big: true }, { text: '机器人零件' }, { text: '可推动' }], 256, 256, '#274b6e', '#eaf6ff');
    const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: .55, metalness: .25, envMapIntensity: .7 });
    const edgeMat = glowMat(0x35b6ff, 1.2);
    for (const [x, z, ry] of [[2.6, 2.4, .4], [-3.2, 3.4, -.3], [4.2, -1.6, .9]]) {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(.76, .76, .76), crateMat);
      box.position.y = .38; box.castShadow = true; box.receiveShadow = true; g.add(box);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry),
        new THREE.LineBasicMaterial({ color: 0x6fd2ff }));
      edges.position.y = .38; g.add(edges);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(.8, .05, .8), edgeMat);
      lid.position.y = .79; g.add(lid);
      g.position.set(x, 0, z); g.rotation.y = ry;
      propGroup.add(g);
      interact.crates.push({ obj: g, x, z, vx: 0, vz: 0, r: .52, spin: 0 });
    }
  }
  // 训练足球：可滚/可踢（黑白五边形贴图，一眼认出是足球，不是莫名大球）
  {
    const bc = document.createElement('canvas'); bc.width = 512; bc.height = 256;
    const bg = bc.getContext('2d');
    bg.fillStyle = '#f4f7fa'; bg.fillRect(0, 0, 512, 256);
    const pent = (cx, cy, r, rot) => { bg.beginPath();
      for (let i = 0; i < 5; i++) { const a = rot + i / 5 * Math.PI * 2;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        i ? bg.lineTo(x, y) : bg.moveTo(x, y); }
      bg.closePath(); bg.fill(); };
    bg.fillStyle = '#16202c';
    for (let row = 0; row < 3; row++) for (let col = 0; col < 6; col++)
      pent(42 + col * 86 + (row % 2) * 43, 42 + row * 86, 30, row * .7 + col);
    bg.strokeStyle = 'rgba(22,32,44,.35)'; bg.lineWidth = 2;
    for (let i = 0; i <= 6; i++) { bg.beginPath(); bg.moveTo(i * 86, 0); bg.lineTo(i * 86, 256); bg.stroke(); }
    const ballTex = new THREE.CanvasTexture(bc); ballTex.colorSpace = THREE.SRGBColorSpace;
    const BALL_R = .19; // 直径 38cm 训练足球（旧版 60cm 橙球过大、看不出用途）
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 36, 24),
      new THREE.MeshStandardMaterial({ map: ballTex, roughness: .42, metalness: .05, envMapIntensity: .8 }));
    ball.castShadow = true; ball.name = 'trainingSoccerBall';
    ball.position.set(-3.3, BALL_R, 1.4);
    propGroup.add(ball);
    interact.ball = { obj: ball, x: -3.3, z: 1.4, vx: 0, vz: 0, r: BALL_R };
    // 训练区地面圈 + 小标识牌：说明这球是干嘛的（球踢走后标识留在训练点）
    const spot = new THREE.Mesh(new THREE.RingGeometry(.42, .5, 40), glowMat(0x2ee66b, .9));
    spot.rotation.x = -Math.PI / 2; spot.position.set(-3.3, .014, 1.4); propGroup.add(spot);
    const signTex = textTexture([{ text: '⚽ 训练足球', big: true }, { text: '走近按 E 踢球' }], 384, 192, '#0d2b1a', '#b9ffd2');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.05, .52),
      new THREE.MeshBasicMaterial({ map: signTex, transparent: true, side: THREE.DoubleSide }));
    sign.position.set(-4.25, .78, .85); sign.rotation.y = Math.PI / 4; propGroup.add(sign);
    const pole = new THREE.Mesh(new THREE.BoxGeometry(.05, .78, .05), stdMat(0xdfeaf4, .35, .3));
    pole.position.set(-4.25, .39, .85); propGroup.add(pole);
    colliders.push({ x: -4.25, z: .85, r: .14, label: '足球标识牌' });
  }
  // 充电桩：站上充电垫自动充电，拱门光环+光柱
  const charger = { x: -7.4, z: -5.8, r: 1.05 };
  let chargerRing, chargerBeam;
  {
    const g = new THREE.Group(); g.position.set(charger.x, 0, charger.z);
    g.rotation.y = Math.atan2(-charger.x, -charger.z);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, .09, 36), stdMat(0x2c4a68, .35, .5));
    pad.position.y = .045; pad.receiveShadow = true; g.add(pad);
    chargerRing = new THREE.Mesh(new THREE.RingGeometry(.72, .86, 40), glowMat(0x2ee66b, 1.2));
    chargerRing.rotation.x = -Math.PI / 2; chargerRing.position.y = .095; g.add(chargerRing);
    const boltTex = textTexture([{ text: '⚡', big: true }, { text: '充电桩' }, { text: '站上来充电' }], 256, 256, '#0d2b1a', '#8dff57');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(.85, .85),
      new THREE.MeshBasicMaterial({ map: boltTex, transparent: true, opacity: .95, side: THREE.DoubleSide }));
    sign.position.set(0, 1.85, -.95); g.add(sign);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.14, 2.3, .14), stdMat(0xdfeaf4, .35, .3));
      post.position.set(sx * .95, 1.15, -.95); post.castShadow = true; g.add(post);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(.05, 2.1, .05), glowMat(0x2ee66b, 1.5));
      strip.position.set(sx * .86, 1.15, -.9); g.add(strip);
      colliders.push({ x: charger.x + Math.cos(g.rotation.y) * sx * .95 + Math.sin(g.rotation.y) * -.95,
                       z: charger.z - Math.sin(g.rotation.y) * sx * .95 + Math.cos(g.rotation.y) * -.95, r: .22 });
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.05, .16, .16), stdMat(0xdfeaf4, .35, .3));
    top.position.set(0, 2.34, -.95); g.add(top);
    chargerBeam = new THREE.Mesh(new THREE.CylinderGeometry(.55, .8, 2.1, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x2ee66b, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    chargerBeam.position.y = 1.1; g.add(chargerBeam);
    propGroup.add(g);
    animated.push({ fn: t => {
      const on = interact.charging;
      chargerRing.material.color.setHex(0x2ee66b).multiplyScalar(on ? 1.9 + Math.sin(t * 7) * .6 : 1.05 + Math.sin(t * 2) * .25);
      chargerBeam.material.opacity += ((on ? .16 : 0) - chargerBeam.material.opacity) * .12;
      chargerBeam.rotation.y = t * 1.6;
    }});
  }
  // 全息信息牌：E 开关，显示当前机器人规格
  const holo = { x: 6.6, z: -4.8 };
  let holoScreen;
  {
    const g = new THREE.Group(); g.position.set(holo.x, 0, holo.z);
    g.rotation.y = Math.atan2(-holo.x, -holo.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.42, .55, .5, 8), stdMat(0x39506b, .4, .5));
    base.position.y = .25; base.castShadow = true; g.add(base);
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(.16, .3, .18, 8), glowMat(0x35b6ff, 1.4));
    emitter.position.y = .58; g.add(emitter);
    const plain = R.specsHtml.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '');
    const lines = plain.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 5)
      .map((text, i) => ({ text: text.length > 18 ? text.slice(0, 18) + '…' : text, big: i === 0 }));
    holoScreen = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.45),
      new THREE.MeshBasicMaterial({ map: textTexture(lines, 640, 400, 'rgba(8,28,48,0.92)'),
        transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    holoScreen.position.y = 1.65; holoScreen.name = 'holoScreen'; g.add(holoScreen);
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(holoScreen.geometry),
      new THREE.LineBasicMaterial({ color: 0x54c8ff, transparent: true, opacity: 0 }));
    frame.position.copy(holoScreen.position); g.add(frame);
    holoScreen.userData.frame = frame;
    propGroup.add(g);
    colliders.push({ x: holo.x, z: holo.z, r: .6 });
    animated.push({ fn: t => {
      const target = interact.holoOn ? .96 : 0;
      holoScreen.material.opacity += (target - holoScreen.material.opacity) * .14;
      frame.material.opacity = holoScreen.material.opacity;
      holoScreen.position.y = 1.65 + Math.sin(t * 1.7) * .045;
      frame.position.y = holoScreen.position.y;
      holoScreen.visible = frame.visible = holoScreen.material.opacity > .02;
    }});
  }
  // 传送带：站上去被带走（+X 方向），滚筒+流动条纹
  const conveyor = { x0: -3.4, x1: 3.4, z: 6.6, halfW: .85, h: .2, speed: 1.5 };
  let beltTex;
  {
    const g = new THREE.Group();
    const len = conveyor.x1 - conveyor.x0;
    const frameM = stdMat(0x39506b, .4, .55);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(len, .16, conveyor.halfW * 2), frameM);
    bed.position.set(0, conveyor.h - .08, conveyor.z); bed.castShadow = true; bed.receiveShadow = true; g.add(bed);
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1d2f45'; ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#35b6ff';
    for (let x = 0; x < 256; x += 64) { ctx.beginPath(); ctx.moveTo(x + 8, 10); ctx.lineTo(x + 34, 32); ctx.lineTo(x + 8, 54); ctx.lineTo(x + 20, 32); ctx.fill(); }
    beltTex = new THREE.CanvasTexture(c); beltTex.colorSpace = THREE.SRGBColorSpace;
    beltTex.wrapS = THREE.RepeatWrapping; beltTex.repeat.set(6, 1);
    const belt = new THREE.Mesh(new THREE.PlaneGeometry(len, conveyor.halfW * 2 - .12),
      new THREE.MeshStandardMaterial({ map: beltTex, roughness: .6, metalness: .2, emissive: 0x0a2c44, emissiveIntensity: .6 }));
    belt.rotation.x = -Math.PI / 2; belt.position.set(0, conveyor.h + .005, conveyor.z);
    belt.receiveShadow = true; g.add(belt);
    for (const sz of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, .07, .07), glowMat(0x54c8ff, 1.1));
      rail.position.set(0, conveyor.h + .1, conveyor.z + sz * (conveyor.halfW - .03)); g.add(rail);
      for (let i = 0; i <= 6; i++) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(.09, conveyor.h, .09), frameM);
        leg.position.set(conveyor.x0 + i * len / 6, conveyor.h / 2 - .02, conveyor.z + sz * (conveyor.halfW - .12));
        g.add(leg);
      }
    }
    const signTex = textTexture([{ text: '传送带 →', big: true }, { text: '站上去试试' }], 384, 192, '#0a1c30', '#bfe6ff');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .75),
      new THREE.MeshBasicMaterial({ map: signTex, transparent: true, side: THREE.DoubleSide }));
    sign.position.set(conveyor.x0 - .4, 1.05, conveyor.z); sign.rotation.y = Math.PI / 2; g.add(sign);
    const pole = new THREE.Mesh(new THREE.BoxGeometry(.07, 1.05, .07), frameM);
    pole.position.set(conveyor.x0 - .4, .52, conveyor.z); g.add(pole);
    colliders.push({ x: conveyor.x0 - .4, z: conveyor.z, r: .15, label: '传送带标识牌' });
    propGroup.add(g);
    animated.push({ fn: (t, dt) => { beltTex.offset.x -= dt * conveyor.speed / len * 6; } });
  }
  // 台阶观景台：三级台阶可走上去
  const steps = { x: 7.2, z: 4.6, w: 2.6, d: 1.05, h: .17 };
  {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(steps.w, steps.h * (i + 1), steps.d),
        stdMat(i === 2 ? 0x4a7396 : 0x5d84a8, .4, .3));
      s.position.set(steps.x, steps.h * (i + 1) / 2, steps.z + (2 - i) * steps.d);
      s.castShadow = true; s.receiveShadow = true; g.add(s);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(steps.w, .03, .05), glowMat(0x54c8ff, 1.3));
      glow.position.set(steps.x, steps.h * (i + 1) + .01, steps.z + (2 - i) * steps.d + steps.d / 2);
      g.add(glow);
    }
    propGroup.add(g);
  }
  // 感应门：穿过计数，光幕变色
  const gate = { x: 0, z: -7.2, halfW: 1.15 };
  let gateCurtain;
  {
    const g = new THREE.Group(); g.position.set(gate.x, 0, gate.z);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.16, 2.5, .16), stdMat(0xdfeaf4, .35, .3));
      post.position.set(sx * gate.halfW, 1.25, 0); post.castShadow = true; g.add(post);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(.05, 2.3, .05), glowMat(0xffb84d, 1.4));
      strip.position.set(sx * (gate.halfW - .1), 1.25, 0); g.add(strip);
      colliders.push({ x: gate.x + sx * gate.halfW, z: gate.z, r: .24 });
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(gate.halfW * 2 + .3, .18, .18), stdMat(0xdfeaf4, .35, .3));
    top.position.y = 2.56; g.add(top);
    gateCurtain = new THREE.Mesh(new THREE.PlaneGeometry(gate.halfW * 2, 2.4),
      new THREE.MeshBasicMaterial({ color: 0xffb84d, transparent: true, opacity: .13, side: THREE.DoubleSide, depthWrite: false }));
    gateCurtain.position.y = 1.25; g.add(gateCurtain);
    propGroup.add(g);
    animated.push({ fn: t => {
      gateCurtain.material.opacity = .1 + Math.sin(t * 3) * .04 + (interact.gateInside ? .22 : 0);
      gateCurtain.material.color.setHex(interact.gateInside ? 0x2ee66b : 0xffb84d);
    }});
  }
  function groundHeightAt(x, z) {
    if (x >= conveyor.x0 && x <= conveyor.x1 && Math.abs(z - conveyor.z) <= conveyor.halfW) return conveyor.h;
    if (Math.abs(x - steps.x) <= steps.w / 2) {
      for (let i = 0; i < 3; i++) {
        const cz = steps.z + (2 - i) * steps.d;
        if (Math.abs(z - cz) <= steps.d / 2) return steps.h * (i + 1);
      }
    }
    return 0;
  }

  // 真实加载进度：LoadingManager 计文件数，XHR onProgress 计字节（百分比+已下载MB/总MB）
  const loadManager = new THREE.LoadingManager();
  loadManager.onProgress = (url, loaded, total) => { state.loadItems = { loaded, total }; };
  const loader = new GLTFLoader(loadManager);
  const fmtMB = b => (b / 1048576).toFixed(1) + 'MB';
  const totalCache = {};
  // 探不到总大小时的兜底（本地模型实测字节，模型更新后同步改；只影响进度条分母）
  const MODEL_SIZES = { 'unitree-g1.glb': 12901696, 'unitree-g1-explode.glb': 9138692,
    'leju-kuavo-4pro.glb': 5740788, 'leju-kuavo-4pro-explode.glb': 7199480,
    'leju-kuavo-4pro-dexterous.glb': 5230344, 'leju-kuavo-4pro-dexterous-explode.glb': 6555816,
    'leju-kuavo-5.glb': 402836, 'leju-kuavo-5-explode.glb': 241180,
    'leju-roban-2.glb': 7078620, 'leju-roban-2-explode.glb': 8035772,
    'westlake-titan-o1.glb': 7821432, 'westlake-titan-o1-explode.glb': 8885736 };
  async function probeTotal(url) { // Pages 不一定给 content-length：Range 探一次总大小，拿到头就断开
    if (totalCache[url]) return totalCache[url];
    try {
      const ctl = new AbortController();
      const r = await fetch(url, { headers: { Range: 'bytes=0-0' }, signal: ctl.signal });
      const cr = r.headers.get('content-range');
      const total = cr ? parseInt(cr.split('/')[1], 10) : parseInt(r.headers.get('content-length') || '0', 10);
      ctl.abort();
      if (total > 0) totalCache[url] = total;
      return total || MODEL_SIZES[url.split('?')[0].split('/').pop()] || 0;
    } catch { return MODEL_SIZES[url.split('?')[0].split('/').pop()] || 0; }
  }
  function showProgress(label, loadedBytes, totalBytes, overlay) {
    if (state.disposed) return; // 切走页面后加载回调不得再摸已清空的舞台 DOM（state 调用时已初始化）
    const pct = totalBytes > 0 ? Math.min(100, Math.round(loadedBytes / totalBytes * 100)) : null;
    const txt = pct === null ? `已下载 ${fmtMB(loadedBytes)}` : `${pct}% · ${fmtMB(loadedBytes)} / ${fmtMB(totalBytes)}`;
    state.loadProgress = { label, pct, loadedMB: +(loadedBytes / 1048576).toFixed(2),
      totalMB: totalBytes ? +(totalBytes / 1048576).toFixed(2) : null };
    if (overlay) {
      $('[data-r3d="loadText"]').textContent = label;
      $('[data-r3d="loadPct"]').textContent = txt;
      $('[data-r3d="loadFill"]').style.width = (pct ?? 8) + '%';
    } else {
      const badge = $('[data-r3d="loadBadge"]');
      badge.style.display = 'flex';
      $('[data-r3d="loadBadgeText"]').textContent = `${label} ${txt}`;
      $('[data-r3d="loadBadgeFill"]').style.width = (pct ?? 8) + '%';
    }
  }
  function hideBadge() { const b = $('[data-r3d="loadBadge"]'); if (b) b.style.display = 'none'; }
  function showLoadError(msg) { // 拆解/变体加载失败必须让用户看见（partinfo 在隐藏面板里等于没说）
    if (state.disposed) return;
    const badge = $('[data-r3d="loadBadge"]'); if (!badge) return;
    badge.style.display = 'flex';
    $('[data-r3d="loadBadgeText"]').textContent = msg;
    $('[data-r3d="loadBadgeFill"]').style.width = '0%';
    setTimeout(() => { // 期间开始了新加载则进度文案已变，不误藏
      if (!state.disposed && $('[data-r3d="loadBadgeText"]')?.textContent === msg) hideBadge();
    }, 3600);
  }
  function loadGLB(url, label, overlay) {
    return new Promise((res, rej) => {
      let total = 0;
      probeTotal(url).then(t => { total = t; showProgress(label, 0, total, overlay); });
      showProgress(label, 0, 0, overlay);
      loader.load(url, g => { showProgress(label, total || 1, total || 1, overlay); if (!overlay) hideBadge(); res(g); },
        e => showProgress(label, e.loaded || 0, e.total || total, overlay),
        err => { if (!overlay) hideBadge(); rej(err); });
    });
  }
  let dracoLoader = null;
  if (R.draco) {
    const draco = dracoLoader = new DRACOLoader();
    draco.setDecoderPath('vendor/draco/');
    draco.setWorkerLimit(Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1))); // 解码走 Worker 池，不堵主线程
    loader.setDRACOLoader(draco);
  }
  let robot = null, mixer = null, actions = {}, current = null, currentName = '';
  let headBone = null; // 第一人称眼位锚点
  let bones = {}; // 程序化姿态叠加（推箱/跨箱）
  let restLeg = {}; // 腿骨静止姿态四元数：姿态叠加前把 walk 摆腿阻尼回静止，防蹲/趴/坐腿还在转
  const restLegCache = {}; // 变体首次安装（bind 姿态）捕获并缓存：切走再切回时骨骼停在旧动作姿态，重捕获会污染静止姿态
  let actionToken = 0, jumpToken = 0; // 动作/跳跃令牌：被打断的旧定时器不得杀掉新动作、提前解跳跃锁
  const beginJump = () => { state.jumping = true; return ++jumpToken; };
  const endJump = (tok) => { if (tok === jumpToken) state.jumping = false; };
  const cancelJump = () => { jumpToken++; state.jumping = false; };
  // 第一人称隐藏头部：单网格蒙皮模型无法单独藏头网格，用 shader 丢弃以 head 骨为主权重的顶点
  // 小鲁班头壳/书包离眼位更近且头壳多绑 chest/neck：藏头半径加大到 30cm、眼位再前移/上抬，
  // 否则第一人称被头壳/背部电池仓遮挡看不到场景；其余四台保持 21cm 原参数
  const FPS_EYE = /鲁班|ROBAN/.test(R.name) ? { up: .05, fwd: .07, radius: .30 }
                                             : { up: .035, fwd: .04, radius: .21 };
  const fpsHideUniforms = { uHideHead: { value: 0 }, uHeadBone: { value: -1 },
    uEyePos: { value: new THREE.Vector3(0, -99, 0) }, uHideRadius: { value: FPS_EYE.radius } };
  function patchHeadHide(mat) {
    if (!mat || mat.userData.fpsHidePatched) return;
    mat.userData.fpsHidePatched = true;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uHideHead = fpsHideUniforms.uHideHead;
      shader.uniforms.uHeadBone = fpsHideUniforms.uHeadBone;
      shader.uniforms.uEyePos = fpsHideUniforms.uEyePos;
      shader.uniforms.uHideRadius = fpsHideUniforms.uHideRadius;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vFpsHeadW;\nvarying vec3 vFpsWorldPos;')
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
          vFpsWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFpsHeadW = 0.0;
          #ifdef USE_SKINNING
            if (int(skinIndex.x) == int(uHeadBoneV)) vFpsHeadW += skinWeight.x;
            if (int(skinIndex.y) == int(uHeadBoneV)) vFpsHeadW += skinWeight.y;
            if (int(skinIndex.z) == int(uHeadBoneV)) vFpsHeadW += skinWeight.z;
            if (int(skinIndex.w) == int(uHeadBoneV)) vFpsHeadW += skinWeight.w;
          #endif`)
        .replace('#include <common>', '#include <common>\nuniform float uHeadBoneV;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFpsHeadW;\nvarying vec3 vFpsWorldPos;\nuniform float uHideHead;\nuniform vec3 uEyePos;')
        // 小鲁班头壳大量顶点绑 chest/neck 骨，只按 head 骨丢弃藏不干净、眼位在壳内看不到东西；
        // 再按眼位距离丢弃半径内片段（鲁班 30cm/其余 21cm；头壳+书包全清，双手在半径外保留）
        .replace('#include <common>', '#include <common>\nuniform float uHideRadius;')
        .replace('#include <clipping_planes_fragment>',
          'if (uHideHead > 0.5 && (vFpsHeadW > 0.45 || distance(vFpsWorldPos, uEyePos) < uHideRadius)) discard;\n#include <clipping_planes_fragment>');
      // 顶点侧骨序号走同一 uniform 对象（uHeadBoneV 别名到 uHeadBone）
      shader.uniforms.uHeadBoneV = fpsHideUniforms.uHeadBone;
    };
    mat.customProgramCacheKey = () => 'fps-head-hide';
  }
  const state = { mode: 'game', heading: 0, speed: 0, performing: false, jumping: false, ready: false, disposed: false, variant: variant.key };
  stage.__r3dState = state;
  stage.__r3dRenderer = renderer; stage.__r3dScene = scene; stage.__r3dCamera = camera; // 性能调试/审计用

  function play(name, { loop = true, fade = .22, timeScale = 1, silent = false } = {}) {
    const a = actions[name]; if (!a) return null;
    if (currentName === name && loop) { a.timeScale = timeScale; return a; }
    if (!loop && !silent) SFX.action(name, a.getClip().duration / timeScale); // silent：变体切换续播动作不重播音效/舞蹈乐
    a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    a.clampWhenFinished = !loop; a.timeScale = timeScale; a.enabled = true;
    a.fadeIn(fade); a.play();
    if (current && current !== a) current.fadeOut(fade);
    current = a; currentName = name; state.anim = name;
    return a;
  }
  function playOnce(name) {
    return new Promise(res => {
      const a = play(name, { loop: false, fade: .18 });
      if (!a) return res();
      setTimeout(res, a.getClip().duration * 1000);
    });
  }

  const variantCache = {}; // key -> gltf（操控模型，切换不重复下载）
  function disposeObject3D(root) { // 丢弃的拆解组释放几何/材质，防反复切变体攒 GPU 资源
    root?.traverse(o => {
      if (o.isMesh) { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m?.dispose()); }
    });
  }
  function installRobot(gltf, keep) {
    robot = gltf.scene;
    headBone = robot.getObjectByName('head') || null;
    bones = {};
    for (const bn of ['root','pelvis','spine','chest','neck','head','upper_arm.L','forearm.L','hand.L',
      'upper_arm.R','forearm.R','hand.R','thigh.L','shin.L','foot.L','thigh.R','shin.R','foot.R'])
      bones[bn] = robot.getObjectByName(bn) || robot.getObjectByName(bn.replace('.', '')) || null; // GLTFLoader 会去掉骨名里的点：hand.L→handL
    if (restLegCache[variant.key]) restLeg = restLegCache[variant.key]; // 切回旧变体复用首次捕获，防残留姿态污染
    else {
      restLeg = {};
      for (const bn of ['thigh.L','shin.L','foot.L','thigh.R','shin.R','foot.R'])
        if (bones[bn]) restLeg[bn] = bones[bn].quaternion.clone();
      restLegCache[variant.key] = restLeg;
    }
    let casters = 0, meshCount = 0;
    fpsHideUniforms.uHeadBone.value = -1; // 变体切换先清旧骨序号，防第一人称藏错骨
    robot.traverse(o => {
      if (o.isSkinnedMesh && o.skeleton) {
        const hi = o.skeleton.bones.findIndex(b => b.name === 'head');
        if (hi >= 0) fpsHideUniforms.uHeadBone.value = hi;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(patchHeadHide);
      }
      if (o.isMesh) {
        meshCount++;
        // 微小零件（螺丝/标签等）不进阴影通道：影子肉眼无差，省大量 shadow draw call；几何/材质不动
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        o.castShadow = (o.geometry.boundingSphere?.radius || 0) > .035;
        if (o.castShadow) casters++;
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(m => { if (m && 'envMapIntensity' in m) m.envMapIntensity = .85; });
      }
    });
    state.perf = { ...(state.perf || {}), robotMeshes: meshCount, shadowCasters: casters };
    hoverCache = null;
    robot.rotation.order = 'YXZ'; // 先朝向再前倾倒地，倒地方向跟随朝向
    if (keep) { robot.position.copy(keep.pos); robot.rotation.y = state.heading; }
    robot.visible = state.mode === 'game';
    scene.add(robot);
    mixer = new THREE.AnimationMixer(robot);
    actions = {}; current = null; currentName = '';
    for (const clip of gltf.animations) actions[clip.name] = mixer.clipAction(clip);
    state.clips = Object.keys(actions);
    if (interact.dead) { currentName = 'dead'; state.anim = 'dead'; } // 没电倒地中换末端不复活
    else {
      const a = play(keep?.anim && actions[keep.anim] ? keep.anim : 'idle',
        { loop: !(keep?.anim && ['wave', 'bow', 'dance', 'jump'].includes(keep.anim)), fade: .05, silent: true });
      if (a && keep?.time) a.time = keep.time % a.getClip().duration;
    }
  }
  function loadVariantModel(v, overlay = false) {
    if (variantCache[v.key]) return Promise.resolve(variantCache[v.key]);
    return loadGLB(v.modelUrl, overlay ? R.loading : '模型加载中', overlay)
      .then(g => { variantCache[v.key] = g; return g; });
  }
  // 末端/变体切换（夸父 夹爪⇄灵巧手）：保位置/朝向/速度/当前动画与时刻，拆解同步换
  async function switchVariant(key) {
    const v = R.variants.find(x => x.key === key);
    if (!v || v === variant || state.switching || state.disposed) return;
    state.switching = true;
    $$('[data-variant]').forEach(b => { b.disabled = true; b.classList.toggle('on', b.dataset.variant === key); });
    try {
      const gltf = await loadVariantModel(v);
      if (state.disposed) return;
      const keep = robot ? { pos: robot.position.clone(), anim: currentName, time: current?.time || 0 } : null;
      if (robot) { scene.remove(robot); clearHover(); }
      variant = v; state.variant = key;
      installRobot(gltf, keep);
      if (explodeGroup) { // 拆解已加载：换变体拆解，保爆炸程度
        clearHover(); clearIsolation(); // 清旧零件隔离/说明，防新变体还挂着旧零件信息
        scene.remove(explodeGroup); disposeObject3D(explodeGroup); explodeGroup = null; parts = [];
        motorLabels.forEach(l => l.el.remove()); motorLabels = []; isolated = null; state.isolated = '';
        if (state.mode === 'explode') {
          try { await loadExplode(); } catch (e) { /* 下面统一回退操控，不留空白舞台 */ }
          if (state.disposed) return;
          if (explodeGroup) {
            explodeGroup.visible = true; applyExplode();
            // 隔离小零件时切变体：相机还贴在旧零件近景，新拆解整机不在画面里，重置取景
            controls.target.set(0, R.centerY, 0);
            camera.position.set(R.camDist*.62, R.centerY+.7, R.camDist*.95);
            renderer.shadowMap.needsUpdate = true;
          } else { await setMode('game'); showLoadError('新末端拆解模型加载失败，已回到操控模式。'); }
        }
      }
      state.ready = true;
      if (loading.style.display !== 'none') { // 初始模型未到就切了变体：新模型已装好，撤加载层并预载其拆解
        loading.style.display = 'none'; scheduleExplodePreload();
      }
    } catch (e) {
      state.error = String(e && e.message || e);
      if (!state.disposed) showLoadError('末端模型加载失败，请检查网络后重试。');
      $$('[data-variant]').forEach(b => b.classList.toggle('on', b.dataset.variant === variant.key));
    } finally {
      state.switching = false;
      $$('[data-variant]').forEach(b => { b.disabled = false; });
    }
  }
  stage.__r3dSwitch = switchVariant;
  $$('[data-variant]').forEach(b => b.onclick = () => switchVariant(b.dataset.variant));

  function scheduleExplodePreload() {
    // 空闲预加载拆解模型（省流量/慢网不预载），切拆解不卡顿等待
    const conn = navigator.connection;
    if (!conn?.saveData && !/2g/.test(conn?.effectiveType || '')) {
      const idle = window.requestIdleCallback || (fn => setTimeout(fn, 2500));
      idle(() => { if (!state.disposed) loadExplode().catch(() => {}); }, { timeout: 6000 });
    }
  }
  const initialVariant = variant, loadRetryBtn = $('[data-r3d="loadRetry"]');
  function startInitialLoad() {
    loadVariantModel(initialVariant, true).then(gltf => {
      if (state.disposed) return;
      if (variant !== initialVariant) { // 加载期间已切变体并装好新模型：旧模型不得覆盖回来
        loading.style.display = 'none'; return;
      }
      installRobot(gltf, null);
      state.ready = true;
      loading.style.display = 'none';
      scheduleExplodePreload();
    }).catch(e => {
      if (state.disposed || variant !== initialVariant || state.ready) return;
      $('[data-r3d="loadText"]').textContent = '模型加载失败，请检查网络后重试。';
      $('[data-r3d="loadPct"]').textContent = ''; state.error = String(e && e.message || e);
      loadRetryBtn.style.display = ''; // 不用整页刷新，点按钮重新拉模型
    });
  }
  loadRetryBtn.onclick = () => {
    loadRetryBtn.style.display = 'none';
    $('[data-r3d="loadText"]').textContent = R.loading;
    startInitialLoad();
  };
  startInitialLoad();

  // ---------- 操控（键盘仅舞台激活时接管，避免劫持页面滚动/搜索） ----------
  const keys = {};
  let stageActive = false;
  const onKeyDown = (e) => {
    if (!stageActive || state.disposed) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return; // 输入框/滑杆聚焦时不接管键盘
    // 焦点在按钮上只拦空格/回车的按钮激活（防空格重复触发按钮），WASD 等照常接管——
    // 旧守卫把所有键都挡了，点过任意按钮后键盘全失灵
    keys[e.code] = true;
    if (['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.code === 'Space' && !e.repeat) doJump();
    if (e.code === 'KeyV' && !e.repeat) toggleView();
    if (e.code === 'KeyE' && !e.repeat) doInteract();
    if (e.code === 'Digit1' && !e.repeat) doAction('wave');
    if (e.code === 'Digit2' && !e.repeat) doAction('bow');
    if (e.code === 'Digit3' && !e.repeat) doAction('dance');
    if (e.code === 'KeyC' && !e.repeat) setPosture('crouch');
    if (e.code === 'KeyX' && !e.repeat) setPosture('prone');
    if (e.code === 'KeyZ' && !e.repeat) setPosture('sit');
  };
  const onKeyUp = (e) => { keys[e.code] = false; };
  const onBlur = () => { for (const k in keys) keys[k] = false; clearJoy(); };
  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', onKeyUp);
  addEventListener('blur', onBlur);
  const onStagePointerFocus = () => { stageActive = true; stage.focus({ preventScroll: true }); };
  const onStageFocusIn = () => { stageActive = true; };
  const onStageFocusOut = (e) => { if (!stage.contains(e.relatedTarget)) { stageActive = false; for (const k in keys) keys[k] = false; clearJoy(); } };
  stage.addEventListener('pointerdown', onStagePointerFocus);
  stage.addEventListener('focusin', onStageFocusIn);
  stage.addEventListener('focusout', onStageFocusOut);

  let joyVec = { x: 0, y: 0 }, touchRun = false;
  const joy = $('.r3d-joy'), stick = $('.r3d-stick');
  function joyMove(e) {
    const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
    const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    joyVec = { x: dx, y: dy };
    stick.style.transform = `translate(calc(-50% + ${dx * 34}px),calc(-50% + ${dy * 34}px))`;
  }
  let joyId = null; // 只认第一根按摇杆的手指，第二指混进来方向会跳变抽搐
  function clearJoy() { // 切拆解/失焦时摇杆被隐藏，pointerup 可能不再送达：不清会回操控后自己走
    joyId = null; joyVec = { x: 0, y: 0 }; stick.style.transform = 'translate(-50%,-50%)';
  }
  joy.addEventListener('pointerdown', e => { if (joyId !== null) return; joyId = e.pointerId;
    try { joy.setPointerCapture(e.pointerId); } catch {} joyMove(e); });
  joy.addEventListener('pointermove', e => { if (e.pointerId === joyId && e.buttons) joyMove(e); });
  const joyEnd = e => { if (e.pointerId !== joyId) return; clearJoy(); };
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);
  $('[data-r3d="tRun"]').onclick = e => { touchRun = !touchRun; e.target.classList.toggle('on', touchRun); };
  $('[data-r3d="tJump"]').onclick = () => doJump();
  $('[data-r3d="tWave"]').onclick = () => doAction('wave');

  // ---------- 动作库姿态：蹲/趴/坐/躺/爬（程序化姿态+权重过渡） ----------
  const POSTURES = ['crouch', 'prone', 'sit', 'lie', 'crawl'];
  interact.postureW = { crouch: 0, prone: 0, sit: 0, lie: 0, crawl: 0 };
  interact.postureY = 0; interact.crawlPhase = 0;
  state.posture = 'stand';
  const isRecovering = () => interact.deadK > .02; // 充到20%后约0.9s站起过程：移动已锁，动作/姿态/编排同样不得叠在倒地姿态上
  function setPosture(name, { force = false, fromSeq = false } = {}) {
    if (state.mode !== 'game' || !robot || interact.dead || isRecovering() || state.vaulting) return;
    if (!fromSeq) SFX.stopDance();
    if (!fromSeq && state.performing) { state.performing = false; state.seqPlaying = false; state.seqToken = (state.seqToken || 0) + 1; actionToken++; } // 手动切姿态立即打断表演锁，旧动作定时器作废
    state.posture = (!force && name === state.posture) ? 'stand' : name; // 手动再点一次站起；编排强制到指定姿态
    $$('[data-posture]').forEach(b => b.classList.toggle('on', b.dataset.posture === state.posture));
    // 趴/坐/躺不可移动：硬停 walk/run/表演动作并切 idle、清速度。只 fadeOut 不够：
    // 走路/舞蹈中点趴，旧动作权重残留期间腿继续摆/转；stop() 立即停用，腿当帧静止。
    // vel 残留站起还会窜出去，一并清零。
    if (['prone', 'sit', 'lie'].includes(state.posture)) {
      vel.set(0, 0, 0); state.speed = 0;
      for (const n of ['walk', 'run', 'jump', 'wave', 'bow', 'dance']) actions[n]?.stop();
      cancelJump();
      play('idle', { fade: .12 });
    } else if (['crouch', 'crawl'].includes(state.posture)) {
      // 蹲/爬保留 walk（蹲行/爬行），但表演动作必须停，否则舞蹈/鞠躬的腿部动作叠在姿态上转
      for (const n of ['jump', 'wave', 'bow', 'dance']) actions[n]?.stop();
      cancelJump();
      if (!['idle', 'walk', 'run'].includes(currentName)) play('idle', { fade: .12 });
    }
  }
  $$('[data-posture]').forEach(b => b.onclick = () => setPosture(b.dataset.posture));
  async function doAction(name) {
    if (state.mode !== 'game' || state.performing || !robot || state.disposed || interact.dead || isRecovering()) return;
    if (name === 'jump') { // 跳跃不锁移动：边跑边跳，落地自动回 locomotion
      if (state.jumping || state.vaulting) return;
      if (state.posture !== 'stand') { // 蹲/趴/坐/躺/爬先站起，站稳后自动跳，避免姿态叠加穿模
        setPosture('stand', { force: true });
        setTimeout(() => { if (!state.disposed && !interact.dead && state.posture === 'stand') doAction('jump'); }, 420);
        return;
      }
      if (tryVault()) return; // 面向箱子：撑箱跨越到另一侧
      const jumpTok = beginJump();
      const a = play('jump', { loop: false, fade: .12, timeScale: 1.3 });
      const dur = a ? a.getClip().duration / 1.3 * 1000 : 600;
      setTimeout(() => endJump(jumpTok), dur); // 旧跳跃定时器不得提前解新跳跃的锁
      return;
    }
    if (state.jumping || state.vaulting) return; // 跳跃/跨箱中不叠表演动作
    vel.set(0, 0, 0); state.speed = 0; // 表演不残留移动速度，防耗电/音效误判和演完窜出
    state.performing = true;
    const actTok = ++actionToken;
    if (state.posture !== 'stand') { // 先站稳再表演，防躺着挥手/鞠躬叠姿态穿模
      setPosture('stand', { force: true, fromSeq: true });
      await new Promise(r => setTimeout(r, 480));
      if (state.disposed || interact.dead || actTok !== actionToken) return; // 已被打断/新动作接管
    }
    await playOnce(name);
    if (actTok !== actionToken) return; // 被打断的旧动作不得清新动作的表演锁、不得切 idle 掐掉新动作
    state.performing = false;
    if (!state.disposed && !interact.dead) play('idle');
  }
  function doJump() { doAction('jump'); }
  $$('[data-act]').forEach(b => b.onclick = () => doAction(b.dataset.act));

  // ---------- 动作编排 ----------
  const NAMES = { wave: '挥手', bow: '鞠躬', dance: '舞蹈', jump: '跳', turn: '转圈', crouch: '蹲', prone: '趴', sit: '坐', lie: '躺', crawl: '爬' };
  let seq = [];
  const seqList = $('.r3d-seqlist');
  function renderSeq() {
    seqList.innerHTML = seq.length ? seq.map(s => `<span class="r3d-chip">${NAMES[s]}</span>`).join(' → ')
      : '（点上面按钮把动作排进来）';
  }
  const seqBar = $('.r3d-seqbar'), seqToggle = $('[data-r3d="seqToggle"]');
  seqToggle.onclick = () => { // 编排面板默认收起不挡画面，点小箭头展开/收起（手机大触控区）
    const open = seqBar.classList.toggle('open');
    seqToggle.textContent = open ? '动作编排 ▾' : '动作编排 ▸';
    seqToggle.setAttribute('aria-expanded', String(open));
    state.seqOpen = open;
  };
  state.seqOpen = false;
  $$('[data-add]').forEach(b => b.onclick = () => { seq.push(b.dataset.add); renderSeq(); });
  $('[data-r3d="clearSeq"]').onclick = () => {
    seq = []; renderSeq();
    if (state.seqPlaying) { // 清空同时停止本轮表演
      state.seqToken = (state.seqToken || 0) + 1; actionToken++;
      state.performing = false; state.seqPlaying = false; SFX.stopDance();
      setPosture('stand', { force: true, fromSeq: true });
      if (!interact.dead) play('idle');
    }
  };
  $('[data-r3d="playSeq"]').onclick = async () => {
    // 跨箱中点表演：vault 落地会 play(idle) 掐掉编排动作且姿态叠加穿模，与 doAction/setPosture 一样拦截
    if (!seq.length || state.performing || state.mode !== 'game' || !robot || interact.dead || isRecovering() || state.vaulting) return;
    const runSeq = [...seq]; // 播放中增删编排不影响本轮
    vel.set(0, 0, 0); state.speed = 0;
    if (state.posture !== 'stand') setPosture('stand', { force: true, fromSeq: true });
    cancelJump(); actionToken++;
    state.performing = true; state.seqPlaying = true;
    const seqToken = (state.seqToken = (state.seqToken || 0) + 1);
    for (const s of runSeq) {
      if (state.disposed || interact.dead || state.seqToken !== seqToken) break; // 没电/手动打断：停演
      if (POSTURES.includes(s)) {
        setPosture(s, { force: true, fromSeq: true });
        await new Promise(r => setTimeout(r, 1800));
        if (state.disposed || interact.dead || state.seqToken !== seqToken) break; // 等待中被手动打断：不得把手动姿态覆盖成站起
        setPosture('stand', { force: true, fromSeq: true });
        await new Promise(r => setTimeout(r, 700));
      } else if (s === 'turn') {
        play('walk');
        const t0 = performance.now(), h0 = state.heading;
        await new Promise(r => {
          const iv = setInterval(() => {
            if (state.seqToken !== seqToken) { clearInterval(iv); r(); return; } // 清空/切拆解/手动打断后立即停转
            const k = (performance.now() - t0) / 1600;
            state.heading = h0 + Math.PI * 2 * Math.min(1, k);
            if (k >= 1 || state.disposed || interact.dead || ['prone','sit','lie'].includes(state.posture)) { clearInterval(iv); r(); }
          }, 16);
        });
      } else {
        if (state.posture !== 'stand') {
          setPosture('stand', { force: true, fromSeq: true });
          await new Promise(r => setTimeout(r, 480));
          if (state.disposed || interact.dead || state.seqToken !== seqToken) break;
        }
        const jumpTok = s === 'jump' ? beginJump() : null;
        await playOnce(s);
        if (jumpTok !== null) endJump(jumpTok); // 不得清掉打断后手动跳跃的锁
      }
    }
    if (state.seqToken === seqToken) { state.performing = false; state.seqPlaying = false; }
    if (!state.disposed && !interact.dead && state.seqToken === seqToken) play('idle');
  };

  // ---------- 拆解模式 ----------
  let explodeGroup = null, explodeLoading = null, parts = [], motorLabels = [], explodeK = 0, isolated = null;
  const matsOf = o => { const out = []; o.traverse(m => { if (m.isMesh) out.push(...(Array.isArray(m.material) ? m.material : [m.material])); }); return out; };
  const explodeUI = $('.r3d-explode');
  const exSlider = $('[data-r3d="exSlider"]');
  function classify(name) {
    if (name.startsWith('Motor')) return '关节电机';
    if (name.startsWith('Internal')) return '内部件（通用示意）';
    if (/Helmet|Visor|Face|Light|Sensor|Chin|Neck|head|camera|radar/.test(name)) return '头部';
    if (/Torso|Chest|Pelvis|Waist|Backpack|Side|base_link/.test(name)) return '躯干';
    if (/Shoulder|UpperArm|Elbow|Forearm|Wrist|Palm|Finger|Thumb|Knuckle|zarm|bar|finger|hand/.test(name)) return '手臂';
    if (/Hip|Thigh|Knee|Shin|Ankle|Foot|leg_/.test(name)) return '腿';
    return '其他';
  }
  const CN = { Helmet: '头盔', Visor: '面罩', FaceLoop: '面部环框', LightArc: '蓝色光圈', LightBar: '光带',
    Sensor: '传感器', ChinLink: '下巴连接件', Neck: '颈部', NeckCollar: '颈部底座', Torso: '躯干外壳',
    ChestPanel: '胸口面板', ChestSeam: '胸口接缝', ChestLogo: '胸口标志', SidePanel: '侧面面板', Led: '状态灯',
    Backpack: '背部电池仓外壳', BackpackSeam: '电池仓接缝', Pelvis: '骨盆', WaistRing: '腰部环', WaistPost: '腰椎柱',
    WaistTrim: '腰部饰环', Shoulder: '肩关节壳', ShoulderCap: '肩盖', UpperArm: '大臂', Elbow: '肘关节',
    ElbowRing: '肘部黑环', Forearm: '小臂', ForearmSeam: '小臂接缝', Wrist: '腕部', Palm: '手掌', Finger: '手指',
    Thumb: '拇指', WristCuff: '腕部连接环', PalmBack: '手背外壳', Knuckle: '指关节', HeadLightArc: '头部青色光弧',
    ChestGrille: '胸口扬声器格栅', HipDisc: '髋关节盘', Thigh: '大腿', ThighCap: '大腿白色圆盖', ThighSeam: '大腿接缝',
    KneeDisc: '膝关节盘', KneeBall: '膝关节球', Shin: '小腿', AnkleMech: '踝部机构', AnkleDisc: '踝关节盘', Foot: '脚' };
  function partLabel(name) {
    name = String(name || '零件').replace(/\s+geometry$/i, '').replace(/^([LR])_/, (_, s) => s === 'L' ? '左' : '右');
    if (name.startsWith('Motor')) {
      const m = name.match(/^Motor(\d+)_(.+?)(_线圈环)?$/);
      return m ? `${parseInt(m[1])}号电机 · ${m[2]}${m[3] ? '（线圈环）' : ''}` : name;
    }
    if (name.startsWith('Internal_')) return name.replace('Internal_', '').replace(/_/g, ' ');
    if (name.startsWith('G1_')) {
      const LINK = { pelvis: '骨盆', pelvis_contour_link: '骨盆外壳', waist_yaw_link: '腰部旋转机构', waist_support_link: '腰部支撑',
        torso_link: '躯干外壳', logo_link: '胸口标志', head_link: '头部',
        hip_pitch_link: '髋俯仰连杆', hip_roll_link: '髋侧摆连杆', hip_yaw_link: '大腿（髋旋转连杆）', knee_link: '小腿（膝连杆）',
        ankle_pitch_link: '踝俯仰连杆', ankle_roll_link: '脚（踝侧摆连杆）',
        shoulder_pitch_link: '肩俯仰连杆', shoulder_roll_link: '大臂（肩侧摆连杆）', shoulder_yaw_link: '肩旋转连杆',
        elbow_link: '小臂（肘连杆）', wrist_roll_rubber_hand: '手（腕旋转）' };
      let n = name.slice(3), side = '';
      if (n.startsWith('left_')) { side = '左'; n = n.slice(5); } else if (n.startsWith('right_')) { side = '右'; n = n.slice(6); }
      return side + (LINK[n] || n);
    }
    if (name.startsWith('Kuavo_')) {
      const KL = { base_link: '躯干外壳', camera: '深度相机', radar: '激光雷达',
        zhead_1_link: '头部旋转机构', zhead_2_link: '头部俯仰机构',
        l_hand_camera: '左腕相机', r_hand_camera: '右腕相机' };
      if (KL[name.slice(6)]) return KL[name.slice(6)];
      const m = name.slice(6).match(/^(leg|zarm)_([lr])(\d)_link$/);
      if (m) {
        const side = m[2] === 'l' ? '左' : '右', n = +m[3];
        const leg = ['髋侧摆连杆', '髋旋转连杆', '大腿（髋前摆连杆）', '小腿（膝连杆）', '踝上连杆', '脚（踝下连杆）'];
        const arm = ['肩前摆连杆', '肩侧摆连杆', '大臂（臂旋转连杆）', '小臂（肘连杆）', '腕旋转连杆', '腕前摆连杆', '腕侧摆连杆'];
        return side + (m[1] === 'leg' ? leg[n - 1] : arm[n - 1]);
      }
      const g = name.slice(6).match(/^([lr])_([fb])_(bar-\d|bar_\d|fingers|finger)$/);
      if (g) return (g[1] === 'l' ? '左' : '右') + '二指夹爪' + (g[3].includes('finger') ? '指' : '连杆');
      return name.slice(6);
    }
    const WORD = { pelvis: '骨盆', torso: '躯干', head: '头部', waist: '腰部', chest: '胸口',
      thigh: '大腿', shin: '小腿', knee: '膝关节', ankle: '踝关节', foot: '脚', hip: '髋关节',
      shoulder: '肩关节', elbow: '肘关节', wrist: '腕部', hand: '手', arm: '手臂', leg: '腿' };
    const clean = name.replace(/_?\d+_?$/, '').replace(/_$/, '');
    const base = clean.replace(/[LR]$/, '');
    const side = clean.match(/([LR])$/)?.[1];
    const word = Object.keys(WORD).find(k => base.toLowerCase().includes(k));
    return (side ? (side === 'L' ? '左' : '右') : '') + (CN[base] || (word ? WORD[word] : base));
  }
  function loadExplode() {
    if (explodeGroup) return Promise.resolve();
    if (explodeLoading) {
      if (explodeLoading.key === variant.key) return explodeLoading.promise; // 预加载与点击并发只加载一次
      return explodeLoading.promise.catch(() => {}).then(() => loadExplode()); // 变体已切换：旧拆解完成后再加载新变体
    }
    const loadingKey = variant.key;
    const promise = loadGLB(variant.explodeUrl, '拆解模型预加载', false).then(gltf => {
      if (state.disposed || loadingKey !== variant.key) return; // 已切走页面/加载期间切了末端：丢弃，不摸已清空 DOM
      explodeGroup = gltf.scene; explodeGroup.visible = false;
      const center = new THREE.Vector3(0, R.centerY, 0);
      const rawMeshes = [];
      explodeGroup.traverse(o => { if (o.isMesh) rawMeshes.push(o); });
      const partObjs = [], seenPartObj = new Set();
      for (const m of rawMeshes) {
        // 多材质 primitive 是同父组下的多个子网格：按父组聚合为一个零件
        //（夸父五代 33 部件否则碎成 183 条同名清单，隔离只亮一个材质碎片）
        const parent = m.parent;
        const siblings = parent ? parent.children.filter(c => c.isMesh) : [];
        const obj = (parent && parent !== explodeGroup && siblings.length > 1) ? parent : m;
        if (!seenPartObj.has(obj)) { seenPartObj.add(obj); partObjs.push(obj); }
      }
      for (const o of partObjs) {
        o.traverse(m => {
          if (!m.isMesh) return;
          m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone();
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          m.castShadow = (m.geometry.boundingSphere?.radius || 0) > .035;
        });
        const box = new THREE.Box3().setFromObject(o);
        const c = box.getCenter(new THREE.Vector3());
        let dir = c.clone().sub(center);
        dir.x *= 1.6; dir.z *= 1.6; dir.y *= 1.15;
        if (dir.length() < .05) dir.set(0, .3, 0);
        dir.normalize();
        const isMotor = o.name.startsWith('Motor');
        let dist = (isMotor ? .55 : .38) + c.distanceTo(center) * .55;
        // G1 左胸可插拔电池：径向爆炸方向以向上为主，电池出不了仓口；指定滑出方向/距离
        // （躯干爆炸偏移 (0,0.56,0)*k：电池=躯干偏移+向左滑出，导轨/插槽随躯干留在仓内，
        //  仓门框/拉手/侧面板左移露出仓口）
        if (o.name.includes('可插拔电池')) { dir.set(0.636, 0.771, 0); dist = 0.726; }
        else if (/电池仓(上导轨|下导轨|前导向|后导向|插槽)/.test(o.name)) { dir.set(0, 1, 0); dist = 0.56; }
        else if (o.name.includes('电池仓') || o.name === 'SidePanel' ||
                 o.name.startsWith('SideSwitch') || o.name.startsWith('SideLed')) {
          dir.set(0.44, 0.90, 0); dist = 0.62;
        }
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        parts.push({ obj: o, name: o.name, label: partLabel(o.name), group: classify(o.name),
          center: c, basePos: o.position.clone(), radius: Math.max(.012, sphere.radius), dir, dist, isMotor });
      }
      const labelCount = {};
      for (const part of parts) labelCount[part.label] = (labelCount[part.label] || 0) + 1;
      for (const part of parts) if (labelCount[part.label] > 1 && !part.isMotor)
        part.label = `${part.label}（${part.name}）`; // 重名补原始名区分
      hoverCache = null;
      scene.add(explodeGroup);
      renderer.shadowMap.needsUpdate = true; // 新拆解组入场：爆炸程度没变也要刷新阴影图
      buildPartList(); buildMotorLabels();
    }).finally(() => { if (explodeLoading?.promise === promise) explodeLoading = null; });
    explodeLoading = { key: loadingKey, promise };
    return promise;
  }
  function buildMotorLabels() {
    for (const p of parts) {
      if (!p.isMotor || p.name.includes('线圈环')) continue;
      const d = document.createElement('div'); d.className = 'r3d-mlabel';
      d.textContent = parseInt(p.name.match(/\d+/)[0]);
      stage.appendChild(d);
      motorLabels.push({ el: d, part: p });
    }
  }
  function buildPartList() {
    const list = $('.r3d-partlist'); list.innerHTML = '';
    const groups = {};
    for (const p of parts) { (groups[p.group] ??= []).push(p); }
    for (const [g, ps] of Object.entries(groups)) {
      const h = document.createElement('div'); h.textContent = g;
      h.style.cssText = 'font-size:12px;color:#8fb3d9;margin-top:6px'; list.appendChild(h);
      for (const p of ps) {
        const b = document.createElement('button'); b.textContent = p.label;
        b.onclick = () => isolate(p, b); list.appendChild(b);
      }
    }
  }
  function isolate(p, btn) {
    isolated = p;
    $$('.r3d-partlist button').forEach(b => b.classList.remove('on'));
    btn?.classList.add('on');
    for (const q of parts) for (const m of matsOf(q.obj)) {
      m.transparent = true;
      m.opacity = q === p ? 1 : .07;
      m.depthWrite = q === p;
    }
    const target = p.center.clone().add(p.dir.clone().multiplyScalar(p.dist * explodeK));
    controls.target.copy(target);
    // 按零件包围球半径+FOV取景：小螺丝/标签也真正放大居中，大件不裁切；保持原色不洗白
    const vFit = p.radius / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const hFit = vFit / Math.max(.45, camera.aspect || 1);
    const d = THREE.MathUtils.clamp(Math.max(vFit, hFit) * 1.45, .16, 3.2);
    camera.position.copy(target).add(new THREE.Vector3(d * .48, d * .34, d * .81).normalize().multiplyScalar(d));
    $('.r3d-partinfo').innerHTML =
      `<b>${p.label}</b><br>` + (p.isMotor
        ? `负责关节：${p.label.split('· ')[1] || ''}。${R.motorNote}`
        : p.group.includes('内部') ? R.internalNote : '已单独居中放大，拖动可旋转查看。');
    state.isolated = p.label;
  }
  function clearIsolation() { // 恢复全部零件不透明并清隔离状态（模式切换也调用，防切回拆解其余零件仍幽灵透明）
    isolated = null;
    for (const q of parts) for (const m of matsOf(q.obj)) { m.opacity = 1; m.transparent = false; m.depthWrite = true; }
    $('.r3d-partinfo').textContent = '点零件清单任意一件，单独居中放大查看。';
    state.isolated = '';
    $$('.r3d-partlist button').forEach(b => b.classList.remove('on'));
  }
  $('[data-r3d="showAll"]').onclick = () => {
    clearIsolation();
    controls.target.set(0, R.centerY, 0); camera.position.set(R.camDist*.55, R.centerY+.6, R.camDist*.85);
  };
  exSlider.oninput = () => {
    explodeK = exSlider.value / 100;
    $('[data-r3d="exVal"]').textContent = exSlider.value + '%'; applyExplode();
    if (isolated) { // 隔离中拖滑杆：相机目标跟随零件
      const from = controls.target.clone();
      const to = isolated.center.clone().addScaledVector(isolated.dir, isolated.dist * explodeK);
      camera.position.add(to.clone().sub(from)); controls.target.copy(to);
    }
  };
  function applyExplode() {
    // 必须保留零件节点原始平移再叠爆炸偏移；直接覆写会让带平移的细节件/电机塌到原点附近
    for (const p of parts) p.obj.position.copy(p.basePos).addScaledVector(p.dir, p.dist * explodeK);
  }
  async function setMode(mode) {
    if (mode === 'explode' && viewMode === 'fps') toggleView(); // 改 mode 前先退第一人称，否则守卫拦截、拆解无法拖动
    const modeChanged = state.mode !== mode;
    if (mode === 'explode') {
      state.seqToken = (state.seqToken || 0) + 1; actionToken++;
      state.performing = false; state.seqPlaying = false; SFX.stopDance();
      vel.set(0, 0, 0); state.speed = 0;
      clearJoy(); for (const k in keys) keys[k] = false; // 摇杆/按键残留不得在回操控时自己走
    }
    if (modeChanged) clearIsolation(); // 切模式清隔离，防幽灵透明残留到下次进拆解
    state.mode = mode;
    controls.minDistance = mode === 'explode' ? .08 : .5; // 拆解隔离小零件取景距离可到0.16m，操控的0.5m下限会把相机顶回去、小件放不大
    stage.classList.toggle('r3d-explode-mode', mode === 'explode'); // 拆解时隐藏动作/姿态/第一人称等死按钮
    $('[data-r3d="modeGame"]').classList.toggle('on', mode === 'game');
    $('[data-r3d="modeExplode"]').classList.toggle('on', mode === 'explode');
    $('.r3d-seqbar').style.display = mode === 'game' ? 'flex' : 'none';
    clearHover();
    if (document.activeElement && stage.contains(document.activeElement)) document.activeElement.blur();
    if (mode === 'explode') {
      try {
        await loadExplode();
        // 加载中切了变体：旧变体拆解被丢弃、explodeGroup 为空，按新变体再加载一次（旧代码直接 .visible 抛错空白卡死）
        if (!explodeGroup && !state.disposed && state.mode === 'explode') await loadExplode();
        if (!explodeGroup) throw new Error('explode model unavailable');
      } catch (e) {
        if (state.disposed) return;
        state.mode = 'game'; controls.minDistance = .5;
        stage.classList.remove('r3d-explode-mode');
        $('[data-r3d="modeGame"]').classList.add('on'); $('[data-r3d="modeExplode"]').classList.remove('on');
        $('.r3d-seqbar').style.display = 'flex'; explodeUI.style.display = 'none';
        if (robot) robot.visible = true;
        $('.r3d-partinfo').textContent = '拆解模型加载失败，请检查网络后重试。';
        showLoadError('拆解模型加载失败，请检查网络后重试。'); return;
      }
      if (state.disposed || state.mode !== 'explode') return;
      if (robot) robot.visible = false;
      explodeGroup.visible = true;
      explodeUI.style.display = 'flex';
      if (explodeK === 0) { exSlider.value = 65; exSlider.oninput(); }
      controls.target.set(0, R.centerY, 0); camera.position.set(R.camDist*.62, R.centerY+.7, R.camDist*.95);
      renderer.shadowMap.needsUpdate = true;
    } else {
      vel.set(0, 0, 0); state.speed = 0;
      if (explodeGroup) explodeGroup.visible = false;
      if (robot) robot.visible = true;
      explodeUI.style.display = 'none';
      motorLabels.forEach(l => l.el.style.display = 'none');
      if (robot && modeChanged) { // 相机对回机器人（边缘趴下进拆解再回来，相机跟随在趴姿下不工作、会找不到机器人）
        const offset = camera.position.clone().sub(controls.target);
        if (offset.length() < .8 || offset.length() > 8) offset.set(R.camDist * .55, .7, R.camDist * .85);
        controls.target.set(robot.position.x, R.centerY, robot.position.z);
        camera.position.copy(controls.target).add(offset);
      }
      if (!interact.dead) play('idle');
    }
  }
  $('[data-r3d="modeGame"]').onclick = () => setMode('game');
  $('[data-r3d="modeExplode"]').onclick = () => setMode('explode');


  // ---------- 零件 hover 轮廓描边（保留原色，不洗白）+ 名称 tooltip ----------
  const tip = $('.r3d-tip');
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  let hoverMesh = null, hoverOutline = null, pointerDirty = false, pointerClient = { x: 0, y: 0 };
  let hoverCache = null, lastHoverAt = 0, pointerForce = false; // 射线节流：高面数网格逐帧射线是卡顿大头
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x35c8ff, side: THREE.BackSide, depthTest: true });
  outlineMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n transformed += normal * 0.012;');
  };
  function clearHover() {
    if (hoverOutline) hoverOutline.parent?.remove(hoverOutline); // 描边共享 geometry，绝不能 dispose
    hoverOutline = null; hoverMesh = null; tip.style.display = 'none'; state.hover = '';
  }
  function setHover(mesh, label) {
    if (hoverMesh === mesh) return;
    clearHover();
    if (!mesh) return;
    hoverMesh = mesh;
    let o;
    if (mesh.isSkinnedMesh) {
      o = new THREE.SkinnedMesh(mesh.geometry, outlineMat);
      o.bind(mesh.skeleton, mesh.bindMatrix);
    } else {
      o = new THREE.Mesh(mesh.geometry, outlineMat);
    }
    o.raycast = () => {}; o.frustumCulled = false; o.renderOrder = 5;
    if (mesh.isSkinnedMesh && mesh.parent) { // 与原网格同父级同变换，避免蒙皮双重变换
      o.position.copy(mesh.position); o.quaternion.copy(mesh.quaternion); o.scale.copy(mesh.scale);
      mesh.parent.add(o);
    } else mesh.add(o);
    hoverOutline = o;
    tip.textContent = label; tip.style.display = 'block'; state.hover = label;
  }
  function hoverTargets() {
    if (hoverCache && hoverCache.mode === state.mode) return hoverCache.list;
    let list;
    if (state.mode === 'explode') list = explodeGroup && explodeGroup.visible ? parts.map(p => p.obj) : [];
    else { list = []; if (robot && robot.visible) robot.traverse(o => { if (o.isMesh) list.push(o); }); }
    hoverCache = { mode: state.mode, list };
    return list;
  }
  function doHoverRaycast() {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.set(((pointerClient.x - rect.left) / rect.width) * 2 - 1,
      -((pointerClient.y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(hoverTargets(), true);
    if (hits.length) {
      const m = hits[0].object;
      let part = null;
      for (let n = m; n && !part; n = n.parent) part = parts.find(p => p.obj === n);
      setHover(m, part ? part.label : partLabel(m.name || '零件'));
      tip.style.left = (pointerClient.x - stage.getBoundingClientRect().left) + 'px';
      tip.style.top = (pointerClient.y - stage.getBoundingClientRect().top) + 'px';
    } else clearHover();
  }
  renderer.domElement.addEventListener('pointermove', (e) => {
    pointerClient = { x: e.clientX, y: e.clientY }; pointerDirty = true;
    // 只认按下视角的那根手指：双指（摇杆+拖视角）时另一指的move混进来
    // 会让 lookYaw 大幅跳变，相机抽搐、机器人跟着转圈
    if (viewMode === 'fps' && lookDrag && e.pointerId === lookDrag.id) {
      lookYaw -= (e.clientX - lookDrag.x) * .005;
      lookPitch = THREE.MathUtils.clamp(lookPitch - (e.clientY - lookDrag.y) * .004, -.7, .7);
      lookDrag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    }
  });
  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointerClient = { x: e.clientX, y: e.clientY }; pointerDirty = true; pointerForce = true; // 手机点选同样高亮
    if (viewMode === 'fps' && !lookDrag) lookDrag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  const onPointerUp = (e) => { if (lookDrag && e.pointerId === lookDrag.id) lookDrag = null; };
  addEventListener('pointerup', onPointerUp);
  addEventListener('pointercancel', onPointerUp);
  renderer.domElement.addEventListener('pointerleave', clearHover);

  // ---------- 程序化姿态叠加：推箱（双手前推+前倾）/ 跨箱（撑箱收腿翻越） ----------
  const _pq = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _rq = new THREE.Quaternion();
  function pitchBone(bone, angle) { // 绕机器人左轴旋转：正=躯干前倾/小腿后折，负=手臂/大腿前抬（骨名点号问题修复后实测）
    if (!bone || !angle) return;
    const axis = _axis.set(Math.cos(state.heading), 0, -Math.sin(state.heading));
    bone.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(_pq);
    bone.getWorldQuaternion(_wq);
    _rq.setFromAxisAngle(axis, angle);
    bone.quaternion.copy(_pq.invert().multiply(_rq).multiply(_wq));
  }
  function tryVault() {
    if (!robot || state.mode !== 'game' || interact.dead || isRecovering() || state.performing) return false;
    const fwd = { x: Math.sin(state.heading), z: Math.cos(state.heading) };
    for (const c of interact.crates) {
      const dx = c.x - robot.position.x, dz = c.z - robot.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.75 && d > .2 && (dx * fwd.x + dz * fwd.z) / d > .5) {
        const to = { x: c.x + fwd.x * (c.r + .68), z: c.z + fwd.z * (c.r + .68) };
        // 箱子贴边界/展台时落点在场外或障碍里：不跨，退回原地跳（跨箱过程不走边界钳制，会穿墙落地）
        if (Math.hypot(to.x, to.z) > ARENA_R - .35) continue;
        if (colliders.some(o => Math.hypot(to.x - o.x, to.z - o.z) < o.r + .3)) continue;
        interact.vault = { t: 0, dur: .82,
          from: { x: robot.position.x, z: robot.position.z }, to };
        state.vaulting = true; state.anim = 'vault';
        SFX.jump?.(); play('jump', { loop: false, fade: .1, timeScale: 1.15 });
        return true;
      }
    }
    return false;
  }
  function pitchLeg(side, thighA, shinA, footA = 0) { // 先小腿后大腿：世界轴叠加顺序决定最终朝向
    pitchBone(bones['shin.' + side], shinA);
    if (footA) pitchBone(bones['foot.' + side], footA);
    pitchBone(bones['thigh.' + side], thighA);
  }
  function dampLegs(k) { // 腿骨先阻尼回静止姿态再叠姿态角：walk 摆腿残留/蹲行摆幅压到 ~1/5，
    if (k <= .01) return; // 蹲/趴/坐时腿不再绕着转（五台通用，静止姿态按各自骨骼捕获）
    for (const bn in restLeg) bones[bn]?.quaternion.slerp(restLeg[bn], Math.min(1, k));
  }
  function applyActionPose(dt) {
    if (!robot || state.mode !== 'game') return;
    if (interact.dead) { // 没电时 mixer 无动作写入骨骼，姿态叠加角会逐帧累积成旋转：权重直接清零
      interact.pushK = 0;
      for (const pn of POSTURES) interact.postureW[pn] = 0;
      interact.postureY *= Math.max(0, 1 - dt * 2);
      if (interact.vault) { interact.vault = null; interact.vaultY = 0; state.vaulting = false; }
    }
    // 推箱权重平滑进出
    const pushing = !interact.dead && ((elapsed < interact.pushUntil && state.speed > .12) || elapsed < (interact.forcePushUntil || -9));
    interact.pushK += ((pushing ? 1 : 0) - interact.pushK) * Math.min(1, dt * 7);
    if (interact.pushK < .01 && !pushing) interact.pushK = 0;
    state.pushing = pushing; state.pushK = +interact.pushK.toFixed(2);
    // 跨箱序列推进
    let vaultK = 0;
    if (interact.vault) {
      const v = interact.vault;
      v.t += dt / v.dur;
      const t = Math.min(1, v.t), e = t * t * (3 - 2 * t);
      robot.position.x = v.from.x + (v.to.x - v.from.x) * e;
      robot.position.z = v.from.z + (v.to.z - v.from.z) * e;
      interact.vaultY = Math.sin(Math.PI * t) * 1.02; // 弧线峰值脚高过箱顶(.82)
      vaultK = Math.sin(Math.PI * t);
      state.vaultT = +t.toFixed(2);
      if (v.t >= 1) {
        interact.vault = null; interact.vaultY = 0; state.vaulting = false;
        vel.set(Math.sin(state.heading) * .6, 0, Math.cos(state.heading) * .6);
        SFX.thud?.(); play('idle');
      }
    }
    if (viewMode === 'fps' && !interact.dead && !state.performing) { // 第一人称双手入画（表演时不叠加，防挥手/鞠躬/舞蹈手臂被程序姿态拧歪）：手臂微抬+走路摆臂（真机摆臂在视野外，游戏惯例抬臂）
      const sw = state.speed > .3 ? Math.sin(elapsed * (state.speed > 2.7 ? 11 : 8)) * .22 : 0;
      pitchBone(bones['upper_arm.L'], -.42 - sw);
      pitchBone(bones['upper_arm.R'], -.42 + sw);
      pitchBone(bones['forearm.L'], -.55 + sw * .6);
      pitchBone(bones['forearm.R'], -.55 - sw * .6);
    }
    const pk = interact.pushK;
    if (pk > .01) { // 推箱：身体前倾、双手前推抵箱、头抬起看前方
      pitchBone(bones.spine, .16 * pk);
      pitchBone(bones.chest, .24 * pk);
      pitchBone(bones.head, -.18 * pk);
      pitchBone(bones['upper_arm.L'], -1.08 * pk);
      pitchBone(bones['upper_arm.R'], -1.08 * pk);
      pitchBone(bones['forearm.L'], -.22 * pk);
      pitchBone(bones['forearm.R'], -.22 * pk);
    }
    if (vaultK > .01) { // 跨箱：撑箱前倾、双手下撑、收腿跨越
      pitchBone(bones.spine, .2 * vaultK);
      pitchBone(bones.chest, .3 * vaultK);
      pitchBone(bones.head, -.22 * vaultK);
      pitchBone(bones['upper_arm.L'], -.72 * vaultK);
      pitchBone(bones['upper_arm.R'], -.72 * vaultK);
      pitchBone(bones['forearm.L'], -.3 * vaultK);
      pitchBone(bones['forearm.R'], -.3 * vaultK);
      pitchLeg('L', -.95 * vaultK, -1.15 * vaultK);
      pitchLeg('R', -.7 * vaultK, -.95 * vaultK);
    }
    // 动作库姿态权重过渡 + 姿态叠加
    for (const pn of POSTURES) {
      const target = (!interact.dead && state.posture === pn) ? 1 : 0;
      interact.postureW[pn] += (target - interact.postureW[pn]) * Math.min(1, dt * 4.2);
      if (Math.abs(interact.postureW[pn] - target) < .01) interact.postureW[pn] = target;
    }
    const W = interact.postureW;
    state.postureW = { ...Object.fromEntries(Object.entries(W).map(([k, v]) => [k, +v.toFixed(2)])) };
    {
      const dk = interact.deadK, de = dk * dk * (3 - 2 * dk);
      robot.rotation.x = W.prone * 1.3 - W.lie * 1.36 + W.crawl * .94 + de * 1.42; // 合并倒地俯仰，恢复平滑起身不瞬移
      if (!interact.dead) {
        if (bones.root) bones.root.position.z = -0.6 * W.prone + 0.6 * W.lie - 0.45 * W.crawl;
        const ps = THREE.MathUtils.clamp(R.centerY / .75, .72, 1.18); // 按身高缩放下沉，防小鲁班贴地/五代悬空
        interact.postureY = (-W.crouch * .45 - W.sit * .42 - W.prone * .4 - W.lie * .41 - W.crawl * .16) * ps;
      }
    }
    if (W.crouch > .01) { const k = W.crouch; // 深蹲：屈髋屈膝、躯干前倾、手垂膝前
      dampLegs(.78 * k); // 蹲行只留小幅步态，walk 大摆腿叠深蹲角看起来像腿在旋转
      pitchBone(bones.spine, .3 * k); pitchBone(bones.chest, .22 * k); pitchBone(bones.head, -.34 * k);
      pitchLeg('L', -1.6 * k, -2.35 * k, -.3 * k);
      pitchLeg('R', -1.6 * k, -2.35 * k, -.3 * k);
      pitchBone(bones['upper_arm.L'], -.38 * k); pitchBone(bones['upper_arm.R'], -.38 * k);
      pitchBone(bones['forearm.L'], -.3 * k); pitchBone(bones['forearm.R'], -.3 * k);
    }
    if (W.sit > .01) { const k = W.sit; // 坐：髋膝各屈90°、手搭膝
      dampLegs(.9 * k);
      pitchBone(bones.spine, .1 * k); pitchBone(bones.head, -.1 * k);
      pitchLeg('L', -1.45 * k, -2.2 * k);
      pitchLeg('R', -1.45 * k, -2.2 * k); // 小腿叠加角经骨骼坐标实测标定（-2.2 时小腿竖直向下）
      pitchBone(bones['upper_arm.L'], -.3 * k); pitchBone(bones['upper_arm.R'], -.3 * k);
      pitchBone(bones['forearm.L'], -.5 * k); pitchBone(bones['forearm.R'], -.5 * k);
    }
    if (W.prone > .01) { const k = W.prone; // 趴/卧倒：双臂前伸撑地、抬头
      dampLegs(.9 * k);
      pitchBone(bones.head, -.6 * k); pitchBone(bones.chest, -.12 * k);
      pitchBone(bones['upper_arm.L'], -.95 * k); pitchBone(bones['upper_arm.R'], -.95 * k);
      pitchBone(bones['forearm.L'], -.35 * k); pitchBone(bones['forearm.R'], -.35 * k);
      pitchBone(bones['shin.L'], -.07 * k); pitchBone(bones['shin.R'], -.07 * k);
    }
    if (W.lie > .01) { const k = W.lie; // 躺：仰卧放松
      dampLegs(.9 * k);
      pitchBone(bones.head, .12 * k);
      pitchBone(bones['upper_arm.L'], -.14 * k); pitchBone(bones['upper_arm.R'], -.14 * k);
      pitchBone(bones['forearm.L'], -.22 * k); pitchBone(bones['forearm.R'], -.22 * k);
      pitchLeg('L', -.07 * k, -.12 * k);
      pitchLeg('R', -.07 * k, -.12 * k);
    }
    if (W.crawl > .01) { const k = W.crawl; // 爬行：四肢交替（移动时相位推进）
      if (state.speed > .08) interact.crawlPhase += dt * state.speed * 5.2;
      const ph = Math.sin(interact.crawlPhase);
      dampLegs(.85 * k); // 爬行腿部动作由下面程序化交替给出，walk 摆腿先压掉
      pitchBone(bones.head, -.55 * k); pitchBone(bones.chest, -.1 * k);
      pitchBone(bones['upper_arm.L'], -(.95 + ph * .42) * k);
      pitchBone(bones['upper_arm.R'], -(.95 - ph * .42) * k);
      pitchBone(bones['forearm.L'], -(.4 - ph * .25) * k);
      pitchBone(bones['forearm.R'], -(.4 + ph * .25) * k);
      pitchLeg('L', -(.55 - ph * .38) * k, -(1.55 - ph * .3) * k);
      pitchLeg('R', -(.55 + ph * .38) * k, -(1.55 + ph * .3) * k);
    }
  }

  // ---------- 第一/第三人称切换（按钮 + V 键，平滑过渡） ----------
  let viewMode = 'tps', lookYaw = 0, lookPitch = 0, lookDrag = null, camAnim = null;
  state.view = 'tps';
  const FPS_FOV = 100, TPS_FOV = 48;
  const _eye = new THREE.Vector3();
  function headWorldPos() {
    const fwdv = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading));
    // 真第一人称：相机贴到头部眼睛位置（头骨世界坐标 + 眼高微抬 + 前移 4cm 到面罩内侧），
    // 头部网格由 shader 按 head 骨权重丢弃，只剩双手/身体下部入画——不再是越肩俯瞰
    if (headBone) {
      headBone.getWorldPosition(_eye);
      _eye.y += FPS_EYE.up;
      _eye.addScaledVector(fwdv, FPS_EYE.fwd);
      fpsHideUniforms.uEyePos.value.copy(_eye); // 藏头 shader 按眼距丢弃头壳
      return { pos: _eye.clone(), fwd: fwdv };
    }
    const base = robot ? robot.position.clone() : new THREE.Vector3();
    const pos = base.add(new THREE.Vector3(0, R.headY, 0)).addScaledVector(fwdv, FPS_EYE.fwd);
    fpsHideUniforms.uEyePos.value.copy(pos);
    return { pos, fwd: fwdv };
  }
  function toggleView() {
    if (state.mode !== 'game' || !robot) return;
    const fromPos = camera.position.clone(), fromTgt = controls.target.clone();
    viewMode = viewMode === 'tps' ? 'fps' : 'tps';
    state.view = viewMode; state.fpsHeadHidden = viewMode === 'fps';
    $('[data-r3d="viewToggle"]').textContent = viewMode === 'fps' ? '👁 第三人称' : '👁 第一人称';
    $('[data-r3d="viewToggle"]').classList.toggle('on', viewMode === 'fps');
    lookYaw = 0; lookPitch = viewMode === 'fps' ? (/鲁班|ROBAN/.test(R.name) ? -.25 : -.45) : 0; clearHover(); // 第一人称默认微下倾：地平线在上、双手/身体下部在下；鲁班胸口离眼近，俯角调浅防胸口占满画面
    fpsHideUniforms.uHideHead.value = viewMode === 'fps' ? 1 : 0;
    camera.near = viewMode === 'fps' ? .015 : .05; camera.updateProjectionMatrix(); // 眼位近裁剪：胸口/手臂不被切
    let toPos, toTgt;
    if (viewMode === 'fps') {
      const h = headWorldPos(); toPos = h.pos; toTgt = h.pos.clone().addScaledVector(h.fwd, 3);
      controls.enabled = false;
    } else {
      const back = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading));
      toTgt = robot.position.clone().add(new THREE.Vector3(0, R.centerY, 0));
      toPos = toTgt.clone().addScaledVector(back, -R.camDist).add(new THREE.Vector3(0, 1.0, 0));
      controls.enabled = true;
    }
    camAnim = { t: 0, fromPos, fromTgt, toPos, toTgt,
      fromFov: camera.fov, toFov: viewMode === 'fps' ? FPS_FOV : TPS_FOV };
  }
  $('[data-r3d="viewToggle"]').onclick = toggleView;

  // ---------- 尺寸与主循环 ----------
  function resize() {
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize); ro.observe(stage);

  // 帧率自适应质量：只调 pixelRatio/阴影贴图/粒子数/阴影类型，模型精度永不动
  const TIERS = [
    { pr: 1, shadow: SHADOW0, dust: 1, soft: true },
    { pr: .85, shadow: 1024, dust: .7, soft: true },
    { pr: .7, shadow: 1024, dust: .45, soft: true },
    { pr: .55, shadow: 512, dust: .25, soft: false },
    { pr: .42, shadow: 512, dust: .12, soft: false },
  ];
  let tier = 0, tierCooldownUntil = performance.now() + 2500, frameAcc = 0, frameCnt = 0, goodStreak = 0, lastFrameAt = performance.now(); // 加载期不误判降档
  let stageVisible = true;
  const io = new IntersectionObserver(es => { stageVisible = es[0].isIntersecting; }, { threshold: .02 });
  io.observe(stage);
  function applyTier(t) {
    tier = t;
    const cfg = TIERS[t];
    renderer.setPixelRatio(Math.max(.6, PR_CAP * cfg.pr));
    resize();
    if (sun.shadow.mapSize.x !== cfg.shadow) {
      sun.shadow.mapSize.set(cfg.shadow, cfg.shadow);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    const wantType = cfg.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (renderer.shadowMap.type !== wantType) {
      renderer.shadowMap.type = wantType;
      scene.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m) m.needsUpdate = true; }); });
    }
    if (dustPoints) dustPoints.geometry.setDrawRange(0, Math.floor(dustTotal * cfg.dust));
    state.perf = { ...(state.perf || {}), tier, pixelRatio: +renderer.getPixelRatio().toFixed(2), shadow: cfg.shadow };
  }
  function adaptQuality(now) {
    let dtMs = now - lastFrameAt; lastFrameAt = now;
    if (dtMs > 500) dtMs = 500; // 超长帧按500ms计（极慢设备也要降档；切后台由可见性暂停处理）
    frameAcc += dtMs; frameCnt++;
    if ((frameCnt < 45 && frameAcc < 1500) || now < tierCooldownUntil) return; // 极慢设备不等满45帧
    const avg = frameAcc / frameCnt;
    frameAcc = 0; frameCnt = 0;
    state.perf = { ...(state.perf || {}), tier, fps: Math.round(1000 / avg), frameMs: +avg.toFixed(1),
      pixelRatio: +renderer.getPixelRatio().toFixed(2), drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles };
    if (avg > 21 && tier < TIERS.length - 1) { // 掉帧降档（很卡直接降两档）
      applyTier(Math.min(TIERS.length - 1, tier + (avg > 36 ? 2 : 1)));
      tierCooldownUntil = now + 1600; goodStreak = 0;
    } else if (avg < 11.5 && tier > 0) { // 持续流畅才升回，避免来回跳
      if (++goodStreak >= 3) { applyTier(tier - 1); tierCooldownUntil = now + 2500; goodStreak = 0; }
    } else goodStreak = 0;
  }
  const clock = new THREE.Clock();
  const vel = new THREE.Vector3();
  const camFwd = new THREE.Vector3(), camRight = new THREE.Vector3(), wish = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), _want = new THREE.Vector3(), _dir = new THREE.Vector3(), _axis = new THREE.Vector3(), _lbl = new THREE.Vector3();
  const WALK = 2.2, RUN = 4.6; // m/s：游戏手感（真机约2m/s，操控演示提速）
  let raf = 0, elapsed = 0;
  // ---------- 交互逻辑（物理/触发/HUD） ----------
  const promptEl = $('.r3d-prompt'), battVal = $('[data-r3d="battVal"]'), battFill = $('[data-r3d="battFill"]');
  const battBox = $('.r3d-battery'), powerWarn = $('[data-r3d="powerWarn"]'),
    powerWarnText = $('[data-r3d="powerWarnText"]'), dragBtn = $('[data-r3d="dragCharge"]');
  const onChargerPad = () => robot && Math.hypot(robot.position.x - charger.x, robot.position.z - charger.z) < charger.r;
  function dragToCharger() { // 没电倒地走不动：拖到充电垫上充电（否则死局）
    if (!robot || !interact.dead) return;
    robot.position.x = charger.x; robot.position.z = charger.z;
    state.heading = Math.atan2(-charger.x, -charger.z);
    vel.set(0, 0, 0); state.speed = 0;
  }
  dragBtn.onclick = () => { SFX.drag(); dragToCharger(); };
  function nearestAction() {
    if (!robot || state.mode !== 'game') return null;
    const p = robot.position;
    if (interact.dead)
      return onChargerPad()
        ? { id: 'charge', text: `⚡ 充电中 ${Math.floor(interact.battery)}%… 充到 20% 站起来` }
        : { id: 'drag', text: '🪫 电量耗尽，去充电桩充电（按 E 拖过去）' };
    if (Math.hypot(p.x - holo.x, p.z - holo.z) < 2.4)
      return { id: 'holo', text: interact.holoOn ? 'E 关闭全息信息牌' : 'E 打开全息信息牌（机器人规格）' };
    for (const c of interact.crates)
      if (Math.hypot(p.x - c.x, p.z - c.z) < 1.7)
        return { id: 'crate', text: '推箱子：走动推 · 面向箱子按空格跨越 📦' };
    const b = interact.ball;
    if (Math.hypot(p.x - b.x, p.z - b.z) < 1.5) return { id: 'kick', text: 'E 踢训练足球 ⚽' };
    if (Math.hypot(p.x - charger.x, p.z - charger.z) < charger.r)
      return { id: 'charge', text: interact.battery >= 99.5 ? '⚡ 已充满电' : `⚡ 充电中 ${Math.floor(interact.battery)}%… 站着别动` };
    if (interact.onConveyor) return { id: 'belt', text: '传送带带着你走 →' };
    return null;
  }
  function doInteract() {
    if (!interact.dead && isRecovering()) return false; // 站起过程中不踢球/开全息牌（没电拖充电桩不受影响）
    const a = nearestAction();
    if (!a) return false;
    if (a.id === 'drag') { SFX.drag(); dragToCharger(); return true; }
    if (a.id === 'holo') { interact.holoOn = !interact.holoOn; SFX.holo(interact.holoOn); return true; }
    if (a.id === 'kick') {
      const b = interact.ball;
      b.vx = Math.sin(state.heading) * 4.6; b.vz = Math.cos(state.heading) * 4.6;
      SFX.kick(); return true;
    }
    return false;
  }
  $('[data-r3d="tInteract"]').onclick = () => doInteract();
  // 点击全息牌/球/箱子也能触发（与拖动旋转区分：位移小才算点击）
  let downPos = null;
  renderer.domElement.addEventListener('pointerdown', e => { downPos = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!downPos || state.mode !== 'game') return;
    const moved = Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]);
    downPos = null;
    if (moved > 6) return;
    const rect = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1), camera);
    const hits = raycaster.intersectObjects(propGroup.children, true)
      .filter(h => h.object.visible && (!robot || h.point.distanceTo(robot.position) < 4.5)); // 不远程隔场触发
    if (!hits.length) return;
    let o = hits[0].object;
    if (o === holoScreen) { interact.holoOn = !interact.holoOn; SFX.holo(interact.holoOn); return; }
    if (o === interact.ball.obj || o.parent === interact.ball.obj) {
      const b = interact.ball, d = hits[0].point;
      const dx = b.x - d.x, dz = b.z - d.z, l = Math.hypot(dx, dz) || 1;
      b.vx = dx / l * 3.6; b.vz = dz / l * 3.6; SFX.kick(); return;
    }
    for (const c of interact.crates) {
      let n = o; while (n && n !== c.obj) n = n.parent;
      if (n === c.obj) {
        const d = hits[0].point, dx = c.x - d.x, dz = c.z - d.z, l = Math.hypot(dx, dz) || 1;
        c.vx += dx / l * 1.6; c.vz += dz / l * 1.6; SFX.crate(); return;
      }
    }
  });
  stage.__r3dDebug = {
    setPos(x, z, heading) { if (robot) { robot.position.x = x; robot.position.z = z; if (heading !== undefined) state.heading = heading; } },
    setBattery(v) { interact.battery = Math.max(0, Math.min(100, v)); },
    doInteract, interact, tryVault,
    snapCam() { if (robot) { controls.target.set(robot.position.x, R.centerY, robot.position.z);
      camera.position.set(robot.position.x + R.camDist * .55, R.centerY + .7, robot.position.z + R.camDist * .85); } },
    forcePush(sec = 3) { interact.forcePushUntil = elapsed + sec; }, setPosture,
    bonePos(name) { const b = bones[name]; if (!b) return null; const v = new THREE.Vector3();
      b.getWorldPosition(v); return { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3) }; },
    setCrate(i, x, z) { const c = interact.crates[i]; if (c) { c.x = x; c.z = z; c.vx = c.vz = 0; c.obj.position.set(x, 0, z); } },
    colliders, robotPos() { return robot ? { x: robot.position.x, z: robot.position.z } : null; },
  };
  function updateInteract(dt) {
    if (!robot) return;
    const p = robot.position;
    if (state.mode === 'game') {
      // 高台阻挡：目标地面比当前高太多（台阶侧面）则退回
      const targetH = groundHeightAt(p.x, p.z);
      if (targetH - interact.groundY > .34 && state._px !== undefined) {
        p.x = state._px; p.z = state._pz;
      }
      interact.onConveyor = groundHeightAt(p.x, p.z) === conveyor.h &&
        p.x >= conveyor.x0 && p.x <= conveyor.x1 && Math.abs(p.z - conveyor.z) <= conveyor.halfW;
      if (interact.onConveyor && !state.performing && !interact.dead && !['prone','sit','lie'].includes(state.posture)) p.x = Math.min(p.x + conveyor.speed * dt, conveyor.x1 + .6);
      const gh = groundHeightAt(p.x, p.z);
      interact.groundY += (gh - interact.groundY) * Math.min(1, dt * 10);
      p.y = interact.groundY + interact.deadK * .1 + interact.vaultY + interact.postureY; // 倒地抬高不穿地；vaultY 跨箱弧线
      // 静态碰撞：展台/绿植/长椅/立柱/标识牌/充电桩/全息台/感应门柱，全部不可穿
      // （环形墙 r17.5 与立柱 r12.7 在竞技场边界 r11 外，边界本身即墙；全息屏底边高2.34m 悬空可从下走过）
      for (const c of colliders) {
        if (c.hw) { // 旋转盒（长椅）：世界→局部为 Y 旋转逆变换
          const cos = Math.cos(c.ry), sin = Math.sin(c.ry);
          const dx = p.x - c.x, dz = p.z - c.z;
          const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
          const qx = THREE.MathUtils.clamp(lx, -c.hw, c.hw), qz = THREE.MathUtils.clamp(lz, -c.hd, c.hd);
          let px = lx - qx, pz = lz - qz; const d = Math.hypot(px, pz);
          if (d < .3) {
            if (d < .001) { // 中心在盒内：沿最小穿透轴推出
              if (c.hw - Math.abs(lx) < c.hd - Math.abs(lz)) { px = Math.sign(lx || 1); pz = 0; }
              else { px = 0; pz = Math.sign(lz || 1); }
              const nlx = qx + px * .3, nlz = qz + pz * .3;
              const bc = Math.cos(c.ry), bs = Math.sin(c.ry);
              p.x = c.x + nlx * bc + nlz * bs; p.z = c.z - nlx * bs + nlz * bc;
            } else {
              const nlx = qx + px / d * .3, nlz = qz + pz / d * .3;
              const bc = Math.cos(c.ry), bs = Math.sin(c.ry);
              p.x = c.x + nlx * bc + nlz * bs; p.z = c.z - nlx * bs + nlz * bc;
            }
          }
          continue;
        }
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), min = c.r + .3;
        if (d > .001 && d < min) { p.x = c.x + dx / d * min; p.z = c.z + dz / d * min; }
        else if (d <= .001) { p.x = c.x + min; }
      }
      state.colliders = colliders.length;
      // 充电 / 耗电 / 低电 / 耗尽倒地 / 充电恢复站起
      const onPad = onChargerPad();
      interact.charging = onPad && interact.battery < 100;
      if (interact.charging) interact.battery = Math.min(100, interact.battery + dt * 7);
      if (onPad && interact.battery >= 100 && !interact._fullSfx) { interact._fullSfx = true; SFX.chargeFull(); }
      else if (!interact.dead) interact.battery = Math.max(0, interact.battery - dt * (state.speed > .3 ? .3 : .03));
      if (!interact.dead && interact.battery <= 0) { // 耗尽：停动作、倒地待机、不可操控
        interact.dead = true; state.performing = false; state.seqPlaying = false; cancelJump(); actionToken++; state.seqToken = (state.seqToken || 0) + 1;
        state.posture = 'stand'; // 耗尽时清姿态，充到20%站起后不突然回到趴/坐/躺
        $$('[data-posture]').forEach(b => b.classList.toggle('on', b.dataset.posture === 'stand'));
        if (bones.root) bones.root.position.z = 0;
        vel.set(0, 0, 0); state.speed = 0;
        if (current) current.fadeOut(.18);
        current = null; currentName = 'dead'; state.anim = 'dead';
        SFX.stopDance(); SFX.powerDown();
      }
      if (interact.dead && interact.battery >= 20) { // 充到 20% 恢复站起
        interact.dead = false;
        SFX.powerUp();
        if (robot) play('idle', { fade: .3 });
      }
      if (interact.battery < 98) interact._fullSfx = false;
      interact.deadK = THREE.MathUtils.clamp(
        interact.deadK + (interact.dead ? dt / 1.1 : -dt / .9), 0, 1);
      interact.power = interact.dead ? 'dead'
        : interact.deadK > .02 ? 'recovering'
        : interact.battery < 20 ? 'low' : 'normal';
      state.power = interact.power; state.dead = interact.dead;
      { // 倒地姿态：身体前倾下沉到躺倒，站起反向
        const k = interact.deadK, e = k * k * (3 - 2 * k);
        robot.rotation.y = state.heading;
        robot.rotation.x = e * 1.42;
      }
      // 感应门计数
      const inGate = Math.abs(p.x - gate.x) < gate.halfW && Math.abs(p.z - gate.z) < .4;
      if (inGate && !interact.gateInside) { interact.gateCount++; SFX.gate(); }
      interact.gateInside = inGate;
    } else {
      interact.charging = false; interact.onConveyor = false;
      p.y += (0 - p.y) * Math.min(1, dt * 8); interact.groundY = p.y;
    }
    // 箱子物理：摩擦、被机器人推、互撞、边界（跳跃/跨箱在空中不推箱，防腾空把箱子蹬走）
    const canPush = state.mode === 'game' && !state.jumping && !state.vaulting;
    for (const c of interact.crates) {
      if (canPush) {
        const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz), min = c.r + .3;
        if (d > .001 && d < min) {
          const push = Math.max(state.speed * 1.05, .8);
          c.vx = dx / d * push + vel.x * .35; c.vz = dz / d * push + vel.z * .35;
          interact.pushUntil = elapsed + .3; // 正在推箱：触发双手前推姿态
          c.spin = (Math.random() - .5) * 1.4;
          if (state.speed > .5 && elapsed - (c._sfxT || -9) > .45) { c._sfxT = elapsed; SFX.crate(); }
          c.x = p.x + dx / d * min; c.z = p.z + dz / d * min;
        }
      }
      c.x += c.vx * dt; c.z += c.vz * dt;
      const fr = Math.exp(-3.2 * dt); c.vx *= fr; c.vz *= fr;
      const rr = Math.hypot(c.x, c.z);
      if (rr > ARENA_R - .6) { const s = (ARENA_R - .6) / rr; c.x *= s; c.z *= s; c.vx *= -.3; c.vz *= -.3; }
      for (const o of colliders) {
        const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz), min = c.r + o.r;
        if (d > .001 && d < min) { c.x = o.x + dx / d * min; c.z = o.z + dz / d * min; c.vx *= -.25; c.vz *= -.25; }
      }
      c.obj.position.set(c.x, groundHeightAt(c.x, c.z), c.z);
      c.obj.rotation.y += c.spin * dt * Math.min(1, Math.hypot(c.vx, c.vz));
    }
    for (let i = 0; i < interact.crates.length; i++) for (let j = i + 1; j < interact.crates.length; j++) {
      const a = interact.crates[i], b = interact.crates[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = a.r + b.r;
      if (d > .001 && d < min) {
        const push = (min - d) / 2, nx = dx / d, nz = dz / d;
        a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
        const tvx = a.vx; a.vx = b.vx * .6; b.vx = tvx * .6;
        const tvz = a.vz; a.vz = b.vz * .6; b.vz = tvz * .6;
      }
    }
    if (canPush) { // 双向最小距离：箱子被边界/障碍/另一箱顶住无处可去时回推机器人，防机器人走进箱体穿模
      for (const c of interact.crates) {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), min = c.r + .3;
        if (d > .001 && d < min) { p.x = c.x + dx / d * min; p.z = c.z + dz / d * min; }
        else if (d <= .001) { p.x = c.x + min; }
      }
      const rr = Math.hypot(p.x, p.z); // 回推不得把机器人推出竞技场
      if (rr > ARENA_R - .35) { const s = (ARENA_R - .35) / rr; p.x *= s; p.z *= s; }
    }
    // 球物理：滚动、弹跳、被推
    const b = interact.ball;
    if (canPush) {
      const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz), min = b.r + .32;
      if (d > .001 && d < min) {
        const push = Math.max(state.speed * 1.25, 1.1);
        b.vx = dx / d * push + vel.x * .4; b.vz = dz / d * push + vel.z * .4;
        if (state.speed > .8 && elapsed - (b._sfxT || -9) > .5) { b._sfxT = elapsed; SFX.ballBounce(); }
        b.x = p.x + dx / d * min; b.z = p.z + dz / d * min;
      }
    }
    b.x += b.vx * dt; b.z += b.vz * dt;
    const bfr = Math.exp(-.9 * dt); b.vx *= bfr; b.vz *= bfr;
    const br = Math.hypot(b.x, b.z);
    if (br > ARENA_R - .45) {
      const nx = b.x / br, nz = b.z / br, s = (ARENA_R - .45) / br;
      b.x *= s; b.z *= s;
      const dot = b.vx * nx + b.vz * nz;
      if (dot > 0) { b.vx -= 1.7 * dot * nx; b.vz -= 1.7 * dot * nz; }
    }
    for (const o of [...colliders, ...interact.crates]) {
      const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz), min = b.r + o.r;
      if (d > .001 && d < min) {
        const nx = dx / d, nz = dz / d;
        b.x = o.x + nx * min; b.z = o.z + nz * min;
        const dot = b.vx * nx + b.vz * nz;
        if (dot < 0) { b.vx -= 1.65 * dot * nx; b.vz -= 1.65 * dot * nz; }
      }
    }
    const bs = Math.hypot(b.vx, b.vz);
    if (bs > .01) {
      b.obj.rotateOnWorldAxis(_axis.set(b.vz / bs, 0, -b.vx / bs), bs * dt / b.r);
    }
    b.obj.position.set(b.x, groundHeightAt(b.x, b.z) + b.r, b.z);
    if (canPush) { // 球贴墙/贴箱无处可滚时同样回推机器人，不穿球
      const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz), min = b.r + .32;
      if (d > .001 && d < min) { p.x = b.x + dx / d * min; p.z = b.z + dz / d * min; }
    }
    // HUD（DOM 更新节流到 ~8Hz，物理仍逐帧；逐帧写 DOM 是移动端掉帧源）
    interact._hudAcc = (interact._hudAcc || 0) + dt;
    if (interact._hudAcc < .12) { state.pos = { x: +p.x.toFixed(2), z: +p.z.toFixed(2) }; return; }
    interact._hudAcc = 0;
    const act = nearestAction();
    const txt = act ? act.text : '';
    if (txt !== interact.prompt) {
      interact.prompt = txt;
      promptEl.textContent = txt;
      promptEl.style.display = txt ? 'block' : 'none';
    }
    const pct = Math.floor(interact.battery);
    if (battVal.textContent !== pct + '%') {
      battVal.textContent = pct + '%';
      battFill.style.width = pct + '%';
      battFill.style.background = pct < 20 ? 'linear-gradient(90deg,#ff5a3c,#ffb84d)' : '';
    }
    battBox.classList.toggle('low', interact.power === 'low' && !interact.charging);
    battBox.classList.toggle('dead', interact.dead);
    battBox.classList.toggle('charging', interact.charging);
    const battLabel = interact.dead ? '🪫 电量 ' : interact.charging ? '⚡ 充电 ' : '🔋 电量 ';
    if (battBox.firstChild.textContent !== battLabel) battBox.firstChild.textContent = battLabel;
    let warn = '', warnDead = false, showDrag = false;
    if (state.mode === 'game' && interact.dead) {
      warnDead = true;
      warn = onChargerPad() ? `⚡ 电量耗尽，充电中 ${pct}%… 充到 20% 站起来` : '🪫 电量耗尽，去充电桩充电';
      showDrag = !onChargerPad();
    } else if (state.mode === 'game' && interact.power === 'recovering') {
      warn = `⚡ 充电恢复中 ${pct}%… 正在站起来`;
    } else if (state.mode === 'game' && interact.power === 'low') {
      warn = interact.charging ? `⚡ 电量低（${pct}%），充电中…` : `⚠️ 电量低（${pct}%），去充电桩充电`;
    }
    if (powerWarnText.textContent !== warn) powerWarnText.textContent = warn;
    powerWarn.style.display = warn ? 'flex' : 'none';
    powerWarn.classList.toggle('dead', warnDead);
    dragBtn.style.display = showDrag ? '' : 'none';
    // 周期音效
    interact._sfxAcc = (interact._sfxAcc || 0) + Math.max(dt, .12); // HUD节流块内按间隔累计，周期音效约1秒一次
    if (interact._sfxAcc > 1) {
      interact._sfxAcc = 0;
      if (state.mode === 'game' && interact.charging && interact.battery < 100) SFX.chargeBeep(pct);
      else if (state.mode === 'game' && interact.power === 'low' && !interact.charging) SFX.lowWarn();
    }
    if (interact.dead && interact.deadK >= 1 && !interact._thudSfx) { interact._thudSfx = true; SFX.thud(); }
    if (!interact.dead) interact._thudSfx = false;
    SFX.conveyor(state.mode === 'game' && interact.onConveyor && !interact.dead);
    state.audio = SFX.info;
    state.pos = { x: +p.x.toFixed(2), z: +p.z.toFixed(2) };
    state.interact = {
      battery: +interact.battery.toFixed(1), charging: interact.charging, holoOn: interact.holoOn,
      power: interact.power, dead: interact.dead, deadK: +interact.deadK.toFixed(2),
      gateCount: interact.gateCount, onConveyor: interact.onConveyor, groundY: +interact.groundY.toFixed(2),
      prompt: interact.prompt,
      crates: interact.crates.map(c => [+c.x.toFixed(2), +c.z.toFixed(2)]),
      ball: [+b.x.toFixed(2), +b.z.toFixed(2)],
    };
  }

  function tick() {
    if (state.disposed) return;
    raf = requestAnimationFrame(tick);
    if (!stageVisible || document.hidden) { clock.getDelta(); lastFrameAt = performance.now(); return; } // 不可见不渲染
    adaptQuality(performance.now());
    const dt = Math.min(clock.getDelta(), .05); // 上限50ms防低帧率单帧窜2.3m穿墙/穿箱
    elapsed += dt;
    for (const a of animated) a.fn(elapsed, dt);
    if (mixer && state.mode === 'game') mixer.update(dt);
    if (robot && state.mode === 'game' && !state.performing && !state.vaulting && !interact.dead && interact.deadK <= .02 && !['prone','sit','lie'].includes(state.posture)) {
      // 相机相对方向：W 朝视角前方，A/D 横移转向（主流第三人称手感）
      let ix = 0, iz = 0;
      if (keys.KeyW || keys.ArrowUp) iz += 1;
      if (keys.KeyS || keys.ArrowDown) iz -= 1;
      if (keys.KeyD || keys.ArrowRight) ix += 1;
      if (keys.KeyA || keys.ArrowLeft) ix -= 1;
      const joyMag = Math.hypot(joyVec.x, joyVec.y);
      if (joyMag > .15) { ix += joyVec.x; iz += -joyVec.y; }
      const inputMag = Math.min(1, Math.hypot(ix, iz));
      const run = keys.ShiftLeft || keys.ShiftRight || touchRun || joyMag > .92;
      wish.set(0, 0, 0);
      if (inputMag > .01) {
        camera.getWorldDirection(camFwd); camFwd.y = 0; camFwd.normalize();
        camRight.crossVectors(camFwd, UP).negate();
        wish.addScaledVector(camFwd, iz).addScaledVector(camRight, -ix);
        if (wish.lengthSq() > 0) wish.normalize();
        // 朝向平滑转向移动方向（指数阻尼，帧率无关、不超调打转）
        const targetHeading = Math.atan2(wish.x, wish.z);
        let dh = targetHeading - state.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        if (Math.abs(dh) > .01) {
          // 转身限速：低帧率/相机方向跳变时指数阻尼会一帧snap到目标，
          // 目标再跳回就成抽搐转圈；限到 4.2rad/s 平滑追赶
          const maxTurn = 4.2 * dt;
          const dHeading = THREE.MathUtils.clamp(dh * (1 - Math.exp(-11 * dt)), -maxTurn, maxTurn);
          state.heading = Math.atan2(Math.sin(state.heading + dHeading), Math.cos(state.heading + dHeading));
          // 第一人称相机朝向=heading+lookYaw：把转身量从 lookYaw 扣掉，
          // 相机世界方向保持稳定，机器人转正后直行——否则目标方向每帧跟着转，永远追不上、一直打转
          if (viewMode === 'fps') lookYaw -= dHeading;
        }
      }
      const postureSlow = state.posture === 'crouch' ? .42 : state.posture === 'crawl' ? .3 : 1;
      const maxSpeed = (postureSlow < 1 ? WALK : run ? RUN : WALK) * inputMag * postureSlow * (interact.pushK > .4 ? .5 : 1); // 推箱负重/蹲行/爬行减速
      const targetVel = wish.multiplyScalar(maxSpeed);
      const lambda = inputMag > .01 ? 9 : 11; // 起步快、停步干脆
      vel.lerp(targetVel, 1 - Math.exp(-lambda * dt));
      if (vel.lengthSq() < .0004 && inputMag <= .01) vel.set(0, 0, 0);
      state.speed = vel.length();
      SFX.accumulateStep(state.speed * dt, state.speed, state.jumping);
      state._px = robot.position.x; state._pz = robot.position.z;
      robot.position.addScaledVector(vel, dt);
      const r = Math.hypot(robot.position.x, robot.position.z);
      if (r > ARENA_R - .35) {
        const s = (ARENA_R - .35) / r;
        robot.position.x *= s; robot.position.z *= s;
      }
      if (!state.jumping) {
        if (state.speed > 2.7) play('run', { timeScale: THREE.MathUtils.clamp(state.speed / 2.9, .85, 1.65) });
        else if (state.speed > .18) play('walk', { timeScale: THREE.MathUtils.clamp(state.speed / 1.35, .65, 1.95) });
        else if (currentName === 'walk' || currentName === 'run' || currentName === 'jump') play('idle');
        else if (currentName === 'walk' || currentName === 'run') { /* 步频随速 */ }
        if ((currentName === 'walk' || currentName === 'run') && actions[currentName])
          actions[currentName].timeScale = currentName === 'run'
            ? THREE.MathUtils.clamp(state.speed / 2.9, .85, 1.65)
            : THREE.MathUtils.clamp(state.speed / 1.35, .65, 1.95);
      }
      robot.rotation.y = state.heading;
      state.pos = { x: +robot.position.x.toFixed(2), z: +robot.position.z.toFixed(2) };
      // 相机跟随（平滑，不抢视角方向）
      const want = _want.set(robot.position.x, R.centerY, robot.position.z);
      const delta = want.sub(controls.target);
      if (delta.lengthSq() > 0.000001) {
        const step = delta.multiplyScalar(1 - Math.exp(-7 * dt));
        camera.position.add(step); controls.target.add(step);
      }
      sun.position.set(robot.position.x + 4, 6.5, robot.position.z + 3);
      sun.target.position.copy(robot.position);
    }
    if (robot && (state.performing || interact.dead || interact.deadK > .02)) robot.rotation.y = state.heading;
    SFX.servo(interact.dead ? 0 : state.speed, state.performing && !interact.dead);
    updateInteract(dt);
    { // 阴影相机跟随当前主体：拖到充电桩/跨箱落地/传送带位移后不更新会丢影子；拆解主体在原点
      const tgt = (state.mode === 'explode' || !robot) ? _want.set(0, 0, 0) : robot.position;
      sun.position.set(tgt.x + 4, 6.5, tgt.z + 3);
      sun.target.position.copy(tgt);
      if (tick._sunMode !== state.mode) { tick._sunMode = state.mode; renderer.shadowMap.needsUpdate = true; }
    }
    if (pointerDirty && !lookDrag) {
      const nowMs = performance.now();
      // 节流 ~14Hz；机器人高速移动时跳过（点选 pointerForce 不受限）
      if (pointerForce || (nowMs - lastHoverAt > 70 && state.speed < .6)) {
        pointerDirty = false; pointerForce = false; lastHoverAt = nowMs; doHoverRaycast();
      }
    }
    // 兜底：趴/坐/躺期间任何路径（编排转圈/跨箱落地等）把 walk/run 播回来都立即切回 idle
    if (['prone', 'sit', 'lie'].includes(state.posture) && (currentName === 'walk' || currentName === 'run'))
      play('idle', { fade: .1 });
    applyActionPose(dt); // 推箱/跨箱姿态叠加（mixer 之后、相机之前，眼位跟随头骨）
    if (camAnim) {
      if (viewMode === 'fps' && robot && state.mode === 'game') {
        const h = headWorldPos();
        camAnim.toPos.copy(h.pos);
        camAnim.toTgt.copy(h.pos).addScaledVector(h.fwd, 3);
      }
      camAnim.t += dt / .55;
      const k = Math.min(1, camAnim.t), e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, e);
      controls.target.lerpVectors(camAnim.fromTgt, camAnim.toTgt, e);
      camera.fov = camAnim.fromFov + (camAnim.toFov - camAnim.fromFov) * e;
      camera.updateProjectionMatrix(); state.fov = Math.round(camera.fov);
      camera.lookAt(controls.target);
      if (k >= 1) camAnim = null;
    } else if (viewMode === 'fps' && robot && state.mode === 'game') {
      const h = headWorldPos();
      const bob = state.speed > .3 ? Math.sin(elapsed * (state.speed > 2.7 ? 11 : 8)) * .012 : 0;
      camera.position.copy(h.pos); camera.position.y += bob;
      const dir = _dir.set(
        Math.sin(state.heading + lookYaw) * Math.cos(lookPitch),
        Math.sin(lookPitch),
        Math.cos(state.heading + lookYaw) * Math.cos(lookPitch));
      controls.target.copy(camera.position).add(dir);
      camera.lookAt(controls.target);
    } else controls.update();
    if (state.mode === 'explode' && explodeK <= .12 && tick._lblShown) {
      tick._lblShown = false;
      motorLabels.forEach(l => l.el.style.display = 'none');
    }
    if (state.mode === 'explode' && explodeK > .12 && (tick._lblAcc = (tick._lblAcc || 0) + dt) > .033) {
      tick._lblShown = true;
      tick._lblAcc = 0; // 标签 ~30Hz + transform（不触发布局）
      const w = stage.clientWidth, h = stage.clientHeight;
      for (const l of motorLabels) {
        _lbl.copy(l.part.center).addScaledVector(l.part.dir, l.part.dist * explodeK).project(camera);
        const vis = _lbl.z < 1 && (!isolated || isolated === l.part);
        l.el.style.display = vis ? 'block' : 'none';
        if (vis) l.el.style.transform = `translate(${((_lbl.x * .5 + .5) * w).toFixed(1)}px,${((-_lbl.y * .5 + .5) * h).toFixed(1)}px) translate(-50%,-50%)`;
      }
    }
    // 阴影更新节流：操控模式按档位隔 1/2/3 帧，拆解模式仅爆炸程度变化时更新
    tick._frameNo = (tick._frameNo || 0) + 1;
    if (state.mode === 'explode') {
      if (tick._shadowK !== explodeK) { tick._shadowK = explodeK; renderer.shadowMap.needsUpdate = true; }
    } else if (tier === 0 || tick._frameNo % (tier >= 3 ? 3 : 2) === 0) {
      renderer.shadowMap.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }
  tick();

  return {
    state, switchVariant,
    dispose() {
      state.disposed = true;
      actionToken++; jumpToken++; state.seqToken = (state.seqToken || 0) + 1; // 残留定时器全部作废
      SFX.dispose();
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      removeEventListener('keydown', onKeyDown);
      removeEventListener('keyup', onKeyUp);
      removeEventListener('blur', onBlur);
      removeEventListener('pointerup', onPointerUp);
      removeEventListener('pointercancel', onPointerUp);
      // 舞台元素本身可能被复用重挂：舞台级监听不摘会与新实例叠加（旧 SFX 已 dispose、焦点还会互相抢）
      stage.removeEventListener('pointerdown', onStageSfxPointer);
      stage.removeEventListener('click', onStageClick);
      stage.removeEventListener('pointerdown', onStagePointerFocus);
      stage.removeEventListener('focusin', onStageFocusIn);
      stage.removeEventListener('focusout', onStageFocusOut);
      motorLabels.forEach(l => l.el.remove()); motorLabels = [];
      dracoLoader?.dispose?.();
      controls.dispose();
      scene.traverse(o => {
        if (o.isMesh) { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m?.dispose()); }
      });
      renderer.dispose();
      renderer.forceContextLoss?.(); // 主动释放 WebGL 上下文：反复进出五台详情不攒上下文（浏览器上限约 8-16 个）
      renderer.domElement.remove();
      stage.innerHTML = ''; stage.classList.remove('r3d-stage'); stage.classList.remove('r3d-explode-mode');
    },
  };
}
