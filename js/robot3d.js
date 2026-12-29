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
.r3d-tip{position:absolute;z-index:7;pointer-events:none;background:rgba(8,20,36,.92);color:#bfe6ff;border:1px solid #35b6ff;font-size:12.5px;border-radius:8px;padding:3px 9px;transform:translate(12px,14px);display:none;white-space:nowrap}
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
      <button data-r3d="viewToggle">👁 第一人称</button>
      <button data-act="wave">挥手</button><button data-act="bow">鞠躬</button>
      <button data-act="dance">舞蹈</button><button data-act="jump">跳</button></div>
    <div class="r3d-hint r3d-specs"><b>宇树 G1（官方规格）</b><br>身高 132cm · 重约35kg · 23自由度<br>
      膝关节扭矩 90N·m · 手臂负载约2kg<br>电池 9000mAh快拆 · 续航约2h<br>
      深度相机+3D激光雷达 · 行走约2m/s<br><span style="color:#8fb3d9">来源：宇树官网 G1 产品页；模型网格源自宇树开源 unitree_ros G1 URDF/STL（BSD-3-Clause，Copyright HangZhou YuShu TECHNOLOGY CO.,LTD.），经减面/材质/绑骨精修</span></div>
    <div class="r3d-hint r3d-keys">点一下舞台后：W/A/S/D 按视角方向移动 · Shift 疾跑 · 空格 跳 · 1/2/3 挥手/鞠躬/舞蹈<br>拖动旋转视角 · 滚轮缩放</div>
    <div class="r3d-seqbar">
      <div class="row"><span style="font-size:13px">动作编排：</span>
        <button data-add="wave">+挥手</button><button data-add="bow">+鞠躬</button>
        <button data-add="dance">+舞蹈</button><button data-add="jump">+跳</button>
        <button data-add="turn">+转圈</button></div>
      <div class="row"><span class="r3d-seqlist">（点上面按钮把动作排进来）</span>
        <button data-r3d="playSeq" class="on">▶ 表演</button><button data-r3d="clearSeq">清空</button></div>
    </div>
    <div class="r3d-tip"></div>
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
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x5d84a8, 18, 46);
  const camera = new THREE.PerspectiveCamera(48, 1, .05, 120);
  camera.position.set(2.0, 1.45, 3.1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, .68, 0); controls.enableDamping = true; controls.dampingFactor = .08;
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
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -5; sun.shadow.camera.right = 5; sun.shadow.camera.top = 5; sun.shadow.camera.bottom = -5;
  sun.shadow.bias = -0.0004;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xbfe0ff, .8); fill.position.set(-4, 3, 4); scene.add(fill);
  const rim = new THREE.DirectionalLight(0x7fc4ff, 1.1); rim.position.set(-3, 3.5, -4); scene.add(rim);

  // ---------- 科幻展厅场景（全程序化，无外部资源） ----------
  const ARENA_R = 11;
  const animated = []; // {obj, fn(t)}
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
    g.fillStyle = '#7d97ad'; g.fillRect(0, 0, 1024, 1024);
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
      new THREE.MeshStandardMaterial({ map: tex, roughness: .26, metalness: .18, envMapIntensity: .9 }));
    disc.rotation.x = -Math.PI / 2; disc.receiveShadow = true; scene.add(disc);
  }
  const glowMat = (c, i = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) });
  { // 边界光环（双层，呼吸脉冲）+ 地面放射灯带
    const ring1 = new THREE.Mesh(new THREE.RingGeometry(ARENA_R - .07, ARENA_R + .07, 96), glowMat(0x35b6ff, 1.5));
    ring1.rotation.x = -Math.PI / 2; ring1.position.y = .012; scene.add(ring1);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(ARENA_R - .55, ARENA_R - .48, 96), glowMat(0x7fd8ff, .9));
    ring2.rotation.x = -Math.PI / 2; ring2.position.y = .01; scene.add(ring2);
    animated.push({ fn: t => { const s = 1.25 + Math.sin(t * 2.2) * .35; ring1.material.color.setHex(0x35b6ff).multiplyScalar(s); } });
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_R - 1.2, .07), glowMat(0x54c8ff, .75));
      strip.rotation.x = -Math.PI / 2; strip.rotation.z = -a;
      strip.position.set(Math.cos(a) * (ARENA_R / 2 + .4), .008, Math.sin(a) * (ARENA_R / 2 + .4));
      scene.add(strip);
    }
    const center = new THREE.Mesh(new THREE.RingGeometry(.95, 1.05, 64), glowMat(0x35b6ff, 1.1));
    center.rotation.x = -Math.PI / 2; center.position.y = .01; scene.add(center);
  }
  { // 环形立柱 + 灯带、远景建筑剪影（窗格发光纹理）、漂浮全息环、尘埃粒子
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe4edf5, roughness: .35, metalness: .25, envMapIntensity: .8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x39506b, roughness: .5, metalness: .4 });
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2 + Math.PI / 12;
      const x = Math.cos(a) * (ARENA_R + 1.7), z = Math.sin(a) * (ARENA_R + 1.7);
      const p = new THREE.Mesh(new THREE.BoxGeometry(.42, 5.6, .42), pillarMat);
      p.position.set(x, 2.8, z); p.rotation.y = -a; p.castShadow = true; scene.add(p);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(.07, 5.2, .07), glowMat(0x54c8ff, 1.6));
      strip.position.set(Math.cos(a) * (ARENA_R + 1.44), 2.7, Math.sin(a) * (ARENA_R + 1.44)); scene.add(strip);
      const base = new THREE.Mesh(new THREE.BoxGeometry(.8, .35, .8), darkMat);
      base.position.set(x, .17, z); base.rotation.y = -a; scene.add(base);
    }
    const beam = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 1.7, .09, 10, 96), darkMat);
    beam.rotation.x = Math.PI / 2; beam.position.y = 5.6; scene.add(beam);
    const beamGlow = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 1.7, .035, 8, 96), glowMat(0x54c8ff, 1.4));
    beamGlow.rotation.x = Math.PI / 2; beamGlow.position.y = 5.45; scene.add(beamGlow);

    const wc = document.createElement('canvas'); wc.width = 128; wc.height = 256;
    const wg = wc.getContext('2d');
    wg.fillStyle = '#2e4d6e'; wg.fillRect(0, 0, 128, 256);
    for (let y = 8; y < 248; y += 14) for (let x = 8; x < 120; x += 14) {
      wg.fillStyle = Math.random() < .55 ? 'rgba(255,240,200,.95)' : 'rgba(190,220,245,.5)';
      wg.fillRect(x, y, 8, 9);
    }
    const wtex = new THREE.CanvasTexture(wc); wtex.colorSpace = THREE.SRGBColorSpace;
    const bMat = new THREE.MeshStandardMaterial({ map: wtex, roughness: .8, emissive: 0x8899aa, emissiveMap: wtex, emissiveIntensity: .35 });
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * Math.PI * 2 + (i % 3) * .06;
      const r = 24 + (i * 53 % 9), h = 5 + (i * 37 % 11), w = 2.6 + (i * 29 % 3);
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), bMat);
      b.position.set(Math.cos(a) * r, h / 2 - .1, Math.sin(a) * r); b.rotation.y = -a; scene.add(b);
    }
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
    animated.push({ fn: t => { dust.rotation.y = t * .02; } });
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
    robot.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(m => { if (m && 'envMapIntensity' in m) m.envMapIntensity = .85; });
      }
    });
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
    if (e.code === 'KeyV') toggleView();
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
    if (name === 'jump') { // 跳跃不锁移动：边跑边跳，落地自动回 locomotion
      if (state.jumping) return;
      state.jumping = true;
      const a = play('jump', { loop: false, fade: .12, timeScale: 1.3 });
      const dur = a ? a.getClip().duration / 1.3 * 1000 : 600;
      setTimeout(() => { state.jumping = false; }, dur);
      return;
    }
    state.performing = true;
    await playOnce(name);
    state.performing = false;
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
    if (mode === 'explode' && viewMode === 'fps') toggleView();
    clearHover();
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


  // ---------- 零件 hover 轮廓描边（保留原色，不洗白）+ 名称 tooltip ----------
  const tip = $('.r3d-tip');
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  let hoverMesh = null, hoverOutline = null, pointerDirty = false, pointerClient = { x: 0, y: 0 };
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x35c8ff, side: THREE.BackSide, depthTest: true });
  outlineMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n transformed += normal * 0.012;');
  };
  function clearHover() {
    if (hoverOutline) { hoverOutline.parent?.remove(hoverOutline); hoverOutline.geometry?.dispose?.(); }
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
    if (state.mode === 'explode') return explodeGroup && explodeGroup.visible ? parts.map(p => p.obj) : [];
    const arr = [];
    if (robot && robot.visible) robot.traverse(o => { if (o.isMesh) arr.push(o); });
    return arr;
  }
  function doHoverRaycast() {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.set(((pointerClient.x - rect.left) / rect.width) * 2 - 1,
      -((pointerClient.y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(hoverTargets(), false);
    if (hits.length) {
      const m = hits[0].object;
      const part = parts.find(p => p.obj === m);
      setHover(m, part ? part.label : partLabel(m.name || '零件'));
      tip.style.left = (pointerClient.x - stage.getBoundingClientRect().left) + 'px';
      tip.style.top = (pointerClient.y - stage.getBoundingClientRect().top) + 'px';
    } else clearHover();
  }
  renderer.domElement.addEventListener('pointermove', (e) => {
    pointerClient = { x: e.clientX, y: e.clientY }; pointerDirty = true;
    if (viewMode === 'fps' && lookDrag) {
      lookYaw -= (e.clientX - lookDrag.x) * .005;
      lookPitch = THREE.MathUtils.clamp(lookPitch - (e.clientY - lookDrag.y) * .004, -.7, .7);
      lookDrag = { x: e.clientX, y: e.clientY };
    }
  });
  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointerClient = { x: e.clientX, y: e.clientY }; pointerDirty = true; // 手机点选同样高亮
    if (viewMode === 'fps') lookDrag = { x: e.clientX, y: e.clientY };
  });
  addEventListener('pointerup', () => { lookDrag = null; });
  renderer.domElement.addEventListener('pointerleave', clearHover);

  // ---------- 第一/第三人称切换（按钮 + V 键，平滑过渡） ----------
  let viewMode = 'tps', lookYaw = 0, lookPitch = 0, lookDrag = null, camAnim = null;
  state.view = 'tps';
  function headWorldPos() {
    const fwdv = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading));
    const base = robot ? robot.position.clone() : new THREE.Vector3();
    return { pos: base.add(new THREE.Vector3(0, 1.24, 0)).addScaledVector(fwdv, .1), fwd: fwdv };
  }
  function toggleView() {
    if (state.mode !== 'game' || !robot) return;
    const fromPos = camera.position.clone(), fromTgt = controls.target.clone();
    viewMode = viewMode === 'tps' ? 'fps' : 'tps';
    state.view = viewMode;
    $('[data-r3d="viewToggle"]').textContent = viewMode === 'fps' ? '👁 第三人称' : '👁 第一人称';
    $('[data-r3d="viewToggle"]').classList.toggle('on', viewMode === 'fps');
    lookYaw = 0; lookPitch = 0; clearHover();
    let toPos, toTgt;
    if (viewMode === 'fps') {
      const h = headWorldPos(); toPos = h.pos; toTgt = h.pos.clone().addScaledVector(h.fwd, 3);
      controls.enabled = false;
    } else {
      const back = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading));
      toTgt = robot.position.clone().add(new THREE.Vector3(0, .68, 0));
      toPos = toTgt.clone().addScaledVector(back, -3.1).add(new THREE.Vector3(0, 1.0, 0));
      controls.enabled = true;
    }
    camAnim = { t: 0, fromPos, fromTgt, toPos, toTgt };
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

  const clock = new THREE.Clock();
  const vel = new THREE.Vector3();
  const camFwd = new THREE.Vector3(), camRight = new THREE.Vector3(), wish = new THREE.Vector3();
  const WALK = 2.2, RUN = 4.6; // m/s：游戏手感（真机约2m/s，操控演示提速）
  let raf = 0, elapsed = 0;
  function tick() {
    if (state.disposed) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), .5); // 低帧率不慢动作：指数阻尼公式大步长仍稳定
    elapsed += dt;
    for (const a of animated) a.fn(elapsed);
    if (mixer && state.mode === 'game') mixer.update(dt);
    if (robot && state.mode === 'game' && !state.performing) {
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
        camRight.crossVectors(camFwd, new THREE.Vector3(0, 1, 0)).negate();
        wish.addScaledVector(camFwd, iz).addScaledVector(camRight, -ix);
        if (wish.lengthSq() > 0) wish.normalize();
        // 朝向平滑转向移动方向（灵敏但不瞬移）
        const targetHeading = Math.atan2(wish.x, wish.z);
        let dh = targetHeading - state.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        state.heading += dh * Math.min(1, dt * 11);
      }
      const maxSpeed = (run ? RUN : WALK) * inputMag;
      const targetVel = wish.multiplyScalar(maxSpeed);
      const lambda = inputMag > .01 ? 9 : 11; // 起步快、停步干脆
      vel.lerp(targetVel, 1 - Math.exp(-lambda * dt));
      if (vel.lengthSq() < .0004 && inputMag <= .01) vel.set(0, 0, 0);
      state.speed = vel.length();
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
      const want = new THREE.Vector3(robot.position.x, .68, robot.position.z);
      const delta = want.sub(controls.target);
      if (delta.lengthSq() > 0.000001) {
        const step = delta.multiplyScalar(1 - Math.exp(-7 * dt));
        camera.position.add(step); controls.target.add(step);
      }
      sun.position.set(robot.position.x + 4, 6.5, robot.position.z + 3);
      sun.target.position.copy(robot.position);
    }
    if (robot && state.performing) robot.rotation.y = state.heading;
    if (pointerDirty && !lookDrag) { pointerDirty = false; doHoverRaycast(); }
    if (camAnim) {
      camAnim.t += dt / .55;
      const k = Math.min(1, camAnim.t), e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, e);
      controls.target.lerpVectors(camAnim.fromTgt, camAnim.toTgt, e);
      camera.lookAt(controls.target);
      if (k >= 1) camAnim = null;
    } else if (viewMode === 'fps' && robot && state.mode === 'game') {
      const h = headWorldPos();
      const bob = state.speed > .3 ? Math.sin(elapsed * (state.speed > 2.7 ? 11 : 8)) * .012 : 0;
      camera.position.copy(h.pos); camera.position.y += bob;
      const dir = new THREE.Vector3(
        Math.sin(state.heading + lookYaw) * Math.cos(lookPitch),
        Math.sin(lookPitch),
        Math.cos(state.heading + lookYaw) * Math.cos(lookPitch));
      camera.lookAt(camera.position.clone().add(dir));
      controls.target.copy(camera.position).add(dir);
    } else controls.update();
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
