// 机器人 3D 操控/拆解（样板：宇树 G1）
// 逻辑源自 joint-explorer-build/robot-3d-20261228/control-test.html，作用域化进平台：
// 容器内渲染、键盘仅在舞台激活时接管、dispose 释放全部监听与 WebGL 资源。
// 模型网格源自宇树开源 unitree_ros G1 URDF/STL（BSD-3-Clause，Copyright HangZhou YuShu
// TECHNOLOGY CO.,LTD.），经减面/材质/绑骨精修；参数面板保留版权声明。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';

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
.r3d-seqbar{position:absolute;left:50%;transform:translateX(-50%);bottom:12px;z-index:6;display:flex;flex-direction:column;gap:6px;align-items:center;background:rgba(10,18,30,.78);padding:9px 12px;border-radius:14px;max-width:96%}
.r3d-seqbar .row{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;align-items:center}
.r3d-seqlist{font-size:13px;color:#9fd0ff;min-height:18px}
.r3d-chip{background:#173a63;border-radius:999px;padding:2px 10px;font-size:12.5px}
.r3d-joy{position:absolute;left:18px;bottom:118px;width:118px;height:118px;border-radius:50%;z-index:6;background:rgba(255,255,255,.07);border:1.5px solid rgba(255,255,255,.25);touch-action:none;display:none}
.r3d-stick{position:absolute;left:50%;top:50%;width:50px;height:50px;border-radius:50%;background:rgba(80,160,255,.75);transform:translate(-50%,-50%)}
.r3d-touch{position:absolute;right:16px;bottom:118px;z-index:6;display:none;flex-direction:column;gap:10px}
.r3d-touch button{width:62px;height:62px;border-radius:50%;font-size:14px;padding:0}
@media (pointer:coarse){.r3d-joy{display:block}.r3d-touch{display:flex}.r3d-keys{display:none}.r3d-specs{display:none}}
.r3d-explode{position:absolute;right:10px;top:54px;z-index:6;width:216px;max-height:calc(100% - 180px);display:none;flex-direction:column;gap:8px;background:rgba(10,18,30,.88);border-radius:14px;padding:11px}
.r3d-explode input[type=range]{width:100%}
.r3d-partlist{overflow-y:auto;display:flex;flex-direction:column;gap:4px;min-height:0}
.r3d-partlist button{text-align:left;padding:6px 9px;font-size:12.5px;border-radius:8px}
.r3d-partinfo{font-size:12.5px;line-height:1.6;color:#cfe4ff}
.r3d-note{font-size:11.5px;color:#8fb3d9;line-height:1.55}
.r3d-mlabel{position:absolute;z-index:4;pointer-events:none;background:#ff8c1a;color:#111;font-weight:700;font-size:11px;border-radius:999px;padding:1px 6px;transform:translate(-50%,-50%);display:none}
.r3d-loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;z-index:9;background:#0d1420;font-size:15px;text-align:center;padding:20px}
@media (max-width:640px){.r3d-stage{height:78vh;min-height:480px}.r3d-explode{width:178px}.r3d-specs,.r3d-keys{display:none}.r3d-seqbar{bottom:8px;padding:7px 8px}.r3d-stage button{padding:6px 9px;font-size:12.5px}}
`;

export function mountRobot3D(stage, opts = {}) {
  if (!document.getElementById('r3d-style')) {
    const st = document.createElement('style'); st.id = 'r3d-style'; st.textContent = CSS;
    document.head.appendChild(st);
  }
  const modelUrl = opts.modelUrl || 'assets/models/unitree-g1.glb';
  const explodeUrl = opts.explodeUrl || 'assets/models/unitree-g1-explode.glb';
  stage.classList.add('r3d-stage');
  stage.tabIndex = 0;
  stage.innerHTML = `
    <div class="r3d-loading">正在加载宇树 G1 模型（约 4.3MB）…</div>
    <div class="r3d-bar"><h3>宇树 G1 · 3D 操控</h3>
      <button data-r3d="modeGame" class="on">🎮 操控</button>
      <button data-r3d="modeExplode">🔧 拆解</button>
      <button data-act="wave">挥手</button><button data-act="bow">鞠躬</button>
      <button data-act="dance">舞蹈</button><button data-act="jump">跳</button></div>
    <div class="r3d-hint r3d-specs"><b>宇树 G1（官方规格）</b><br>身高 132cm · 重约35kg · 23自由度<br>
      膝关节扭矩 90N·m · 手臂负载约2kg<br>电池 9000mAh快拆 · 续航约2h<br>
      深度相机+3D激光雷达 · 行走约2m/s<br><span style="color:#8fb3d9">来源：宇树官网 G1 产品页；模型网格源自宇树开源 unitree_ros G1 URDF/STL（BSD-3-Clause，Copyright HangZhou YuShu TECHNOLOGY CO.,LTD.），经减面/材质/绑骨精修</span></div>
    <div class="r3d-hint r3d-keys">点一下舞台后：W 前进 · S 后退 · A/D 转向 · Shift 跑 · 空格 跳<br>拖动旋转视角 · 滚轮缩放</div>
    <div class="r3d-seqbar">
      <div class="row"><span style="font-size:13px">动作编排：</span>
        <button data-add="wave">+挥手</button><button data-add="bow">+鞠躬</button>
        <button data-add="dance">+舞蹈</button><button data-add="jump">+跳</button>
        <button data-add="turn">+转圈</button></div>
      <div class="row"><span class="r3d-seqlist">（点上面按钮把动作排进来）</span>
        <button data-r3d="playSeq" class="on">▶ 表演</button><button data-r3d="clearSeq">清空</button></div>
    </div>
    <div class="r3d-joy"><div class="r3d-stick"></div></div>
    <div class="r3d-touch"><button data-r3d="tRun">跑</button><button data-r3d="tJump">跳</button><button data-r3d="tWave">挥手</button></div>
    <div class="r3d-explode">
      <div><b>爆炸拆解</b> <span data-r3d="exVal">0%</span></div>
      <input data-r3d="exSlider" type="range" min="0" max="100" value="0" aria-label="爆炸拆解程度">
      <div class="r3d-note">电机编号为宇树官方 SDK 关节索引（左腿0–5、右腿6–11、腰12、左臂15–19、右臂22–26；13/14/20/21/27/28 为 29 自由度版才有）。内部件外形为通用示意，非 G1 真实内部构造。</div>
      <div class="r3d-partinfo">点零件清单任意一件，单独居中放大查看。</div>
      <button data-r3d="showAll">显示全部</button>
      <div class="r3d-partlist"></div>
    </div>`;
  const $ = (s) => stage.querySelector(s);
  const $$ = (s) => [...stage.querySelectorAll(s)];
  const loading = $('.r3d-loading');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  stage.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101a2a);
  scene.fog = new THREE.Fog(0x101a2a, 9, 22);
  const camera = new THREE.PerspectiveCamera(45, 1, .05, 60);
  camera.position.set(1.7, 1.25, 2.6);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, .68, 0); controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * .52; controls.minDistance = .5; controls.maxDistance = 9;

  scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x2a3340, .95));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(3, 5, 2.5); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -4; sun.shadow.camera.right = 4; sun.shadow.camera.top = 4; sun.shadow.camera.bottom = -4;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x66aaff, 1.0); rim.position.set(-3, 2.5, -3); scene.add(rim);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(6.4, 64),
    new THREE.MeshStandardMaterial({ color: 0x1a2739, roughness: .95 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const grid = new THREE.GridHelper(12.8, 32, 0x2e5f9e, 0x22384f);
  grid.position.y = .002; scene.add(grid);
  const ring = new THREE.Mesh(new THREE.RingGeometry(6.28, 6.4, 72),
    new THREE.MeshBasicMaterial({ color: 0x2e9eff, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .004; scene.add(ring);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2, h = .5 + ((i * 37) % 10) / 10 * 1.1;
    const p = new THREE.Mesh(new THREE.BoxGeometry(.28, h, .28),
      new THREE.MeshStandardMaterial({ color: i % 2 ? 0x243650 : 0x1d4d6e, roughness: .8 }));
    p.position.set(Math.cos(a) * 5.4, h / 2, Math.sin(a) * 5.4); p.castShadow = true; scene.add(p);
  }

  const loader = new GLTFLoader();
  let robot = null, mixer = null, actions = {}, current = null, currentName = '';
  const state = { mode: 'game', heading: 0, speed: 0, performing: false, jumping: false, ready: false, disposed: false };
  stage.__r3dState = state;

  function play(name, { loop = true, fade = .22, timeScale = 1 } = {}) {
    const a = actions[name]; if (!a) return null;
    if (currentName === name && loop) { a.timeScale = timeScale; return a; }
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

  loader.load(modelUrl, gltf => {
    if (state.disposed) return;
    robot = gltf.scene;
    robot.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    scene.add(robot);
    mixer = new THREE.AnimationMixer(robot);
    for (const clip of gltf.animations) actions[clip.name] = mixer.clipAction(clip);
    state.clips = Object.keys(actions);
    play('idle');
    state.ready = true;
    loading.style.display = 'none';
  }, undefined, e => { loading.textContent = '模型加载失败，请检查网络后刷新页面重试。'; state.error = String(e && e.message || e); });

  // ---------- 操控（键盘仅舞台激活时接管，避免劫持页面滚动/搜索） ----------
  const keys = {};
  let stageActive = false;
  const onKeyDown = (e) => {
    if (!stageActive || state.disposed) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
    keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.code === 'Space') doJump();
    if (e.code === 'Digit1') doAction('wave');
    if (e.code === 'Digit2') doAction('bow');
    if (e.code === 'Digit3') doAction('dance');
  };
  const onKeyUp = (e) => { keys[e.code] = false; };
  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', onKeyUp);
  stage.addEventListener('pointerdown', () => { stageActive = true; stage.focus({ preventScroll: true }); });
  stage.addEventListener('focusin', () => { stageActive = true; });
  stage.addEventListener('focusout', (e) => { if (!stage.contains(e.relatedTarget)) { stageActive = false; for (const k in keys) keys[k] = false; } });

  let joyVec = { x: 0, y: 0 }, touchRun = false;
  const joy = $('.r3d-joy'), stick = $('.r3d-stick');
  function joyMove(e) {
    const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
    const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    joyVec = { x: dx, y: dy };
    stick.style.transform = `translate(calc(-50% + ${dx * 34}px),calc(-50% + ${dy * 34}px))`;
  }
  joy.addEventListener('pointerdown', e => { joy.setPointerCapture(e.pointerId); joyMove(e); });
  joy.addEventListener('pointermove', e => { if (e.buttons) joyMove(e); });
  const joyEnd = () => { joyVec = { x: 0, y: 0 }; stick.style.transform = 'translate(-50%,-50%)'; };
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);
  $('[data-r3d="tRun"]').onclick = e => { touchRun = !touchRun; e.target.classList.toggle('on', touchRun); };
  $('[data-r3d="tJump"]').onclick = () => doJump();
  $('[data-r3d="tWave"]').onclick = () => doAction('wave');

  async function doAction(name) {
    if (state.mode !== 'game' || state.performing || !robot || state.disposed) return;
    state.performing = true;
    if (name === 'jump') state.jumping = true;
    await playOnce(name);
    state.jumping = false; state.performing = false;
    if (!state.disposed) play('idle');
  }
  function doJump() { doAction('jump'); }
  $$('[data-act]').forEach(b => b.onclick = () => doAction(b.dataset.act));

  // ---------- 动作编排 ----------
  const NAMES = { wave: '挥手', bow: '鞠躬', dance: '舞蹈', jump: '跳', turn: '转圈' };
  let seq = [];
  const seqList = $('.r3d-seqlist');
  function renderSeq() {
    seqList.innerHTML = seq.length ? seq.map(s => `<span class="r3d-chip">${NAMES[s]}</span>`).join(' → ')
      : '（点上面按钮把动作排进来）';
  }
  $$('[data-add]').forEach(b => b.onclick = () => { seq.push(b.dataset.add); renderSeq(); });
  $('[data-r3d="clearSeq"]').onclick = () => { seq = []; renderSeq(); };
  $('[data-r3d="playSeq"]').onclick = async () => {
    if (!seq.length || state.performing || state.mode !== 'game') return;
    state.performing = true; state.seqPlaying = true;
    for (const s of seq) {
      if (state.disposed) break;
      if (s === 'turn') {
        play('walk');
        const t0 = performance.now(), h0 = state.heading;
        await new Promise(r => {
          const iv = setInterval(() => {
            const k = (performance.now() - t0) / 1600;
            state.heading = h0 + Math.PI * 2 * Math.min(1, k);
            if (k >= 1 || state.disposed) { clearInterval(iv); r(); }
          }, 16);
        });
      } else {
        if (s === 'jump') state.jumping = true;
        await playOnce(s);
        state.jumping = false;
      }
    }
    state.performing = false; state.seqPlaying = false;
    if (!state.disposed) play('idle');
  };

  // ---------- 拆解模式 ----------
  let explodeGroup = null, parts = [], motorLabels = [], explodeK = 0, isolated = null;
  const explodeUI = $('.r3d-explode');
  const exSlider = $('[data-r3d="exSlider"]');
  function classify(name) {
    if (name.startsWith('Motor')) return '关节电机';
    if (name.startsWith('Internal')) return '内部件（通用示意）';
    if (/Helmet|Visor|Face|Light|Sensor|Chin|Neck/.test(name)) return '头部';
    if (/Torso|Chest|Pelvis|Waist|Backpack|Side/.test(name)) return '躯干';
    if (/Shoulder|UpperArm|Elbow|Forearm|Wrist|Palm|Finger|Thumb/.test(name)) return '手臂';
    if (/Hip|Thigh|Knee|Shin|Ankle|Foot/.test(name)) return '腿';
    return '其他';
  }
  const CN = { Helmet: '头盔', Visor: '面罩', FaceLoop: '面部环框', LightArc: '蓝色光圈', LightBar: '光带',
    Sensor: '传感器', ChinLink: '下巴连接件', Neck: '颈部', NeckCollar: '颈部底座', Torso: '躯干外壳',
    ChestPanel: '胸口面板', ChestSeam: '胸口接缝', ChestLogo: '胸口标志', SidePanel: '侧面面板', Led: '状态灯',
    Backpack: '背部电池仓外壳', BackpackSeam: '电池仓接缝', Pelvis: '骨盆', WaistRing: '腰部环', WaistPost: '腰椎柱',
    WaistTrim: '腰部饰环', Shoulder: '肩关节壳', ShoulderCap: '肩盖', UpperArm: '大臂', Elbow: '肘关节',
    ElbowRing: '肘部黑环', Forearm: '小臂', ForearmSeam: '小臂接缝', Wrist: '腕部', Palm: '手掌', Finger: '手指',
    Thumb: '拇指', HipDisc: '髋关节盘', Thigh: '大腿', ThighCap: '大腿白色圆盖', ThighSeam: '大腿接缝',
    KneeDisc: '膝关节盘', KneeBall: '膝关节球', Shin: '小腿', AnkleMech: '踝部机构', AnkleDisc: '踝关节盘', Foot: '脚' };
  function partLabel(name) {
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
    const base = name.replace(/[LR]\d*$/, '').replace(/\d+$/, '');
    const side = name.match(/([LR])\d*$/)?.[1];
    return (side ? (side === 'L' ? '左' : '右') : '') + (CN[base] || base);
  }
  function loadExplode() {
    if (explodeGroup) return Promise.resolve();
    return new Promise((res, rej) => loader.load(explodeUrl, gltf => {
      explodeGroup = gltf.scene; explodeGroup.visible = false;
      const center = new THREE.Vector3(0, .66, 0);
      explodeGroup.traverse(o => {
        if (!o.isMesh) return;
        o.material = o.material.clone(); o.castShadow = true;
        const box = new THREE.Box3().setFromObject(o);
        const c = box.getCenter(new THREE.Vector3());
        let dir = c.clone().sub(center);
        dir.x *= 1.6; dir.z *= 1.6; dir.y *= 1.15;
        if (dir.length() < .05) dir.set(0, .3, 0);
        dir.normalize();
        const isMotor = o.name.startsWith('Motor');
        parts.push({ obj: o, name: o.name, label: partLabel(o.name), group: classify(o.name),
          center: c, dir, dist: (isMotor ? .55 : .38) + c.distanceTo(center) * .55, isMotor });
      });
      scene.add(explodeGroup);
      buildPartList(); buildMotorLabels();
      res();
    }, undefined, rej));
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
    for (const q of parts) {
      q.obj.material.transparent = true;
      q.obj.material.opacity = q === p ? 1 : .07;
      q.obj.material.depthWrite = q === p;
    }
    const target = p.center.clone().add(p.dir.clone().multiplyScalar(p.dist * explodeK));
    controls.target.copy(target);
    const d = Math.max(.55, p.center.distanceTo(new THREE.Vector3(0, .66, 0)) + .9);
    camera.position.copy(target).add(new THREE.Vector3(d * .55, d * .38, d * .85));
    $('.r3d-partinfo').innerHTML =
      `<b>${p.label}</b><br>` + (p.isMotor
        ? `负责关节：${p.label.split('· ')[1] || ''}。编号为宇树官方 SDK 关节索引。`
        : p.group.includes('内部') ? '内部结构为通用示意，非 G1 真实构造。' : '已单独居中放大，拖动可旋转查看。');
    state.isolated = p.label;
  }
  $('[data-r3d="showAll"]').onclick = () => {
    isolated = null;
    for (const q of parts) { q.obj.material.opacity = 1; q.obj.material.transparent = false; q.obj.material.depthWrite = true; }
    controls.target.set(0, .66, 0); camera.position.set(1.7, 1.25, 2.6);
    $('.r3d-partinfo').textContent = '点零件清单任意一件，单独居中放大查看。';
  };
  exSlider.oninput = () => {
    explodeK = exSlider.value / 100;
    $('[data-r3d="exVal"]').textContent = exSlider.value + '%'; applyExplode();
  };
  function applyExplode() {
    for (const p of parts) p.obj.position.copy(p.dir).multiplyScalar(p.dist * explodeK);
  }
  async function setMode(mode) {
    state.mode = mode;
    $('[data-r3d="modeGame"]').classList.toggle('on', mode === 'game');
    $('[data-r3d="modeExplode"]').classList.toggle('on', mode === 'explode');
    $('.r3d-seqbar').style.display = mode === 'game' ? 'flex' : 'none';
    if (mode === 'explode') {
      try { await loadExplode(); } catch (e) { $('.r3d-partinfo').textContent = '拆解模型加载失败，请检查网络后重试。'; return; }
      if (state.disposed) return;
      if (robot) robot.visible = false;
      explodeGroup.visible = true;
      explodeUI.style.display = 'flex';
      if (explodeK === 0) { exSlider.value = 65; exSlider.oninput(); }
      controls.target.set(0, .66, 0); camera.position.set(1.9, 1.35, 2.9);
    } else {
      if (explodeGroup) explodeGroup.visible = false;
      if (robot) robot.visible = true;
      explodeUI.style.display = 'none';
      motorLabels.forEach(l => l.el.style.display = 'none');
      play('idle');
    }
  }
  $('[data-r3d="modeGame"]').onclick = () => setMode('game');
  $('[data-r3d="modeExplode"]').onclick = () => setMode('explode');

  // ---------- 尺寸与主循环 ----------
  function resize() {
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize); ro.observe(stage);

  const clock = new THREE.Clock();
  const fwd = new THREE.Vector3();
  let raf = 0;
  function tick() {
    if (state.disposed) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), .05);
    if (mixer && state.mode === 'game') mixer.update(dt);
    if (robot && state.mode === 'game' && !state.performing) {
      let f = 0, turn = 0;
      if (keys.KeyW || keys.ArrowUp) f += 1;
      if (keys.KeyS || keys.ArrowDown) f -= 1;
      if (keys.KeyA || keys.ArrowLeft) turn += 1;
      if (keys.KeyD || keys.ArrowRight) turn -= 1;
      if (Math.abs(joyVec.y) > .18) f += -joyVec.y;
      if (Math.abs(joyVec.x) > .18) turn += -joyVec.x;
      f = THREE.MathUtils.clamp(f, -1, 1);
      const run = keys.ShiftLeft || keys.ShiftRight || touchRun;
      state.heading += turn * 2.1 * dt;
      const target = f * (run ? 2.3 : 1.05);
      state.speed += (target - state.speed) * Math.min(1, dt * 7);
      if (Math.abs(state.speed) > .04) {
        fwd.set(Math.sin(state.heading), 0, Math.cos(state.heading));
        robot.position.addScaledVector(fwd, state.speed * dt);
        const r = Math.hypot(robot.position.x, robot.position.z);
        if (r > 5.9) { robot.position.x *= 5.9 / r; robot.position.z *= 5.9 / r; }
        const movingRun = run && f > 0;
        play(movingRun ? 'run' : 'walk', { timeScale: (f < 0 ? -.75 : 1) * (movingRun ? 1.05 : .95) });
      } else if (currentName === 'walk' || currentName === 'run') play('idle');
      robot.rotation.y = state.heading;
      const delta = robot.position.clone().sub(controls.target).setY(0);
      if (delta.lengthSq() > 0.0001) { camera.position.add(delta); controls.target.add(delta); }
      controls.target.y = .68;
    }
    if (robot && state.performing) robot.rotation.y = state.heading;
    controls.update();
    if (state.mode === 'explode' && explodeK > .12) {
      const v = new THREE.Vector3();
      const w = stage.clientWidth, h = stage.clientHeight;
      for (const l of motorLabels) {
        v.copy(l.part.center).addScaledVector(l.part.dir, l.part.dist * explodeK).project(camera);
        const vis = v.z < 1;
        l.el.style.display = vis ? 'block' : 'none';
        if (vis) { l.el.style.left = (v.x * .5 + .5) * w + 'px'; l.el.style.top = (-v.y * .5 + .5) * h + 'px'; }
      }
    }
    renderer.render(scene, camera);
  }
  tick();

  return {
    state,
    dispose() {
      state.disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      removeEventListener('keydown', onKeyDown);
      removeEventListener('keyup', onKeyUp);
      controls.dispose();
      scene.traverse(o => {
        if (o.isMesh) { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m?.dispose()); }
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
