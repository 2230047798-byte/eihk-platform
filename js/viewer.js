// 三维课堂 · Three.js GLB 查看器（本地 vendor，无 CDN 依赖）
// 功能：旋转 / 缩放 / 平移 / 一键拆解 / 零件点选高亮 / 自动旋转 / 视角复位 / 灵巧手抓握
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const PALM_NORMAL = new THREE.Vector3(0, 0, 1);

// 电路运行可视化：节点名归一化，与 _collectUnits 里 disp() 完全一致
// （去 G\d+ 前缀、下划线转空格），配置里的 GLB 原始节点名经此归一化后再比对 unit 名。
const dispName = (n) => (n || '零件').replace(/^G\d+[_\s]+/, '').replace(/_/g, ' ').replace(/\//g, '');
// 去重后缀（同名零件的“（N）”）后再比对
const stripDup = (s) => (s || '').replace(/（\d+）$/, '');
// 按名查配置：先精确匹配零件名，再匹配父组名（去 G\d+ 前缀后，如“驱动功率板”）
const matchMap = (map, name, group) => {
  if (!map) return undefined;
  const n = stripDup(name), g = stripDup(group);
  if (Object.prototype.hasOwnProperty.call(map, n)) return map[n];
  if (g && Object.prototype.hasOwnProperty.call(map, g)) return map[g];
  return undefined;
};
const matchList = (list, name, group) => {
  if (!list) return false;
  const n = stripDup(name), g = stripDup(group);
  return list.includes(n) || (g && list.includes(g));
};

export class Viewer {
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = opts;
    this.onPart = opts.onPart || (() => {});
    this.explodeFactor = 0;
    this.gripValue = 0;
    this.gripAxis = null;   // 夹爪开合轴线（世界坐标，+轴从左夹持垫指向右夹持垫）
    this.gripTravel = 0;    // 夹爪行程 = 左右夹持垫沿轴线的间隙
    this._gripMoves = null; // Map<mesh, 'L'|'R'>：随开合平移的件
    this.units = [];       // {obj, base, dir}
    this.graspPivots = []; // {pivot, axis, angle}
    this.graspTendons = []; // 通长腱绳：抓握时藏起来（刚性转不动，会变成斜插的棍子）
    this.selected = null;
    this.hovered = null;
    this.isolated = null; // 零件清单隔离态：只显示这一个单元，其余隐藏
    // 电路运行可视化态：{ cfg, step, stepUnits, glowUnits, timer, onStep }，null = 未开启
    this.circuit = null;
    this._circuitLit = new Map(); // 电路点亮的 unit -> 亮度（当前步 0.9，之前步骤 0.35）
    // 点选高亮色：默认墨绿，可在设置里切换（opts.hlColor 传入 '#RRGGBB'）
    this.hlColor = Viewer.parseHex(opts.hlColor) || 0x1a5c46;
    // 高亮样式：'outline' 轮廓（默认）/ 'glow' 整体发光，可在设置里切换（opts.hlStyle）
    this.hlStyle = opts.hlStyle === 'glow' ? 'glow' : 'outline';
    // 电机运转动画（关节课）：opts.spin = { speed, rotor:[名/组], planet:[...], carrier:[...] }
    // 减速比 4:1（课内数据：内齿圈 54 齿、太阳轮 18 齿，1+54/18=4）：转子/太阳轮 ω，
    // 行星架/法兰 ω/4；行星轮公转 ω/4、自转 -ω/2（固定内齿圈时 ωp = 2ωc - ωs）。
    this.spinCfg = opts.spin || null;
    this.spinOn = false;
    this._spinAngle = 0;
    this._spinT0 = 0; // 运转起始挂钟（转角按挂钟算，与帧率无关）
    // 爆炸位移加成 / 爆炸翻面：opts.explodeBoost（米）/ opts.explodeFlip（弧度），
    // key 为零件名或父组名（去 G\d+ 前缀后，如“驱动功率板”）；flip 默认从 f=0 开始，
    // opts.explodeFlipStart 可推迟翻面起始（0~1），避免翻面中途板边撞上后盖。
    this.explodeBoost = opts.explodeBoost || {};
    this.explodeFlip = opts.explodeFlip || {};
    this.explodeFlipStart = (opts.explodeFlipStart === undefined) ? 0 : opts.explodeFlipStart;
    // 临时对象：运转/翻面每帧复用，不分配
    this._tmpQ1 = new THREE.Quaternion();
    this._tmpQ2 = new THREE.Quaternion();
    this._tmpQ3 = new THREE.Quaternion();
    this._tmpV1 = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._tmpV3 = new THREE.Vector3();
    this._tmpV4 = new THREE.Vector3();
    this._tmpX = new THREE.Vector3(1, 0, 0);
    this._tmpY = new THREE.Vector3(0, 1, 0);
    this.discBaseY = null;
    this.disposed = false;
    this._buildStage();
  }

  // '#RRGGBB' -> 整数色值；非法返回 null
  static parseHex(hex) {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || '').trim());
    return m ? parseInt(m[1], 16) : null;
  }

  // ---- 集中高亮：零件点选、零件清单隔离、“按图找零件”、电路分步点亮都走同一套 ----
  // hlStyle 'outline'（默认）：EdgesGeometry 轮廓线（LineSegments，颜色取 hlColor）叠加显示，
  // 再加极淡发光（0.12）帮深色舞台上看清被选中的体；'glow'：整块发光（原有 emissive 行为）。
  // 原态保存在 userData._em/_emi（与悬停的琥珀色共用同一槽位，先存者为准）。
  _applyHighlight(unit, intensity = 0.9) {
    if (!unit) return;
    unit.obj.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      if (this.hlStyle === 'outline') {
        this._addOutline(o, intensity);
        if (o.material.emissive) {
          if (o.userData._em === undefined) { o.userData._em = o.material.emissive.getHex(); o.userData._emi = o.material.emissiveIntensity; }
          o.material.emissive.setHex(this.hlColor);
          o.material.emissiveIntensity = 0.12 * intensity;
        }
      } else if (o.material.emissive) {
        if (o.userData._em === undefined) { o.userData._em = o.material.emissive.getHex(); o.userData._emi = o.material.emissiveIntensity; }
        o.material.emissive.setHex(this.hlColor);
        o.material.emissiveIntensity = intensity;
      }
    });
  }

  _clearHighlight(unit) {
    if (!unit) return;
    unit.obj.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      this._removeOutline(o);
      if (o.material.emissive && o.userData._em !== undefined) {
        o.material.emissive.setHex(o.userData._em);
        o.material.emissiveIntensity = o.userData._emi;
        delete o.userData._em;
        delete o.userData._emi;
      }
    });
  }

  // 轮廓线挂在 mesh 自身下面，跟随拆解位移、抓握卷曲、夹爪开合；不参与点选射线。
  // 已有轮廓线时只更新颜色与透明度（换色/换步时不重建几何）。
  _addOutline(mesh, opacity = 0.9) {
    if (!mesh.geometry) return null;
    const old = mesh.userData._outline;
    if (old) {
      if (old.material) { old.material.color.setHex(this.hlColor); old.material.opacity = opacity; }
      return old;
    }
    let geo;
    try { geo = new THREE.EdgesGeometry(mesh.geometry, 30); } catch (e) { return null; }
    if (!geo.attributes.position || geo.attributes.position.count === 0) { geo.dispose(); return null; }
    const mat = new THREE.LineBasicMaterial({ color: this.hlColor, transparent: true, opacity });
    const line = new THREE.LineSegments(geo, mat);
    line.name = '__hl_outline';
    line.raycast = () => {};
    mesh.add(line);
    mesh.userData._outline = line;
    return line;
  }

  _removeOutline(mesh) {
    const l = mesh.userData._outline;
    if (!l) return;
    if (l.parent) l.parent.remove(l);
    if (l.geometry) l.geometry.dispose();
    if (l.material) l.material.dispose();
    delete mesh.userData._outline;
  }

  // 设置页改高亮色：换色并立即重涂当前选中件与电路已点亮的步骤（悬停琥珀色不动）
  setHighlightColor(hex) {
    const v = Viewer.parseHex(hex);
    if (v === null) return;
    this.hlColor = v;
    if (this.selected) this._applyHighlight(this.selected, 0.9);
    if (this.circuit) {
      for (const [u, inten] of this._circuitLit) {
        if (u === this.selected) continue;
        this._applyHighlight(u, inten);
      }
    }
  }

  // 设置页切换高亮样式：当前已选中/已点亮的零件立即按新样式重绘
  setHighlightStyle(style) {
    const s = style === 'glow' ? 'glow' : 'outline';
    if (s === this.hlStyle) return;
    this.hlStyle = s;
    if (this.selected) { this._clearHighlight(this.selected); this._applyHighlight(this.selected, 0.9); }
    if (this.circuit) {
      for (const [u, inten] of this._circuitLit) {
        if (u === this.selected) continue;
        this._clearHighlight(u);
        this._applyHighlight(u, inten);
      }
    }
  }

  // ---- 电机运转动画：转子真的转起来 ----
  // 世界旋转 → 局部四元数：parentQuat⁻¹ × R × parentQuat（父级无旋转时等于 R 本身）。
  // 本模型 GLB 里所有节点都没有 rotation 字段，父级四元数恒为单位阵，但按通用公式写，
  // 换模型也不至于转错轴。
  _toLocalQuat(u, qWorld, out) {
    out.copy(u.parentQuat).invert().multiply(qWorld).multiply(u.parentQuat);
    return out;
  }

  // 组合朝向：爆炸翻面（绕世界 Y，角度 = flip × 翻面进度）× 运转自转（绕电机轴 X）× 原始朝向。
  // 翻面进度：f 小于 explodeFlipStart 时为 0，之后线性到 1（板子先散开、再翻面，不撞后盖）。
  _applyUnitQuat(u) {
    if (!u.baseQuat) return;
    const q = this._tmpQ1;
    q.identity();
    if (u.flip) {
      const f = this.explodeFactor || 0;
      const p = Math.max(0, Math.min(1, (f - (this.explodeFlipStart || 0)) / Math.max(1e-6, 1 - (this.explodeFlipStart || 0))));
      if (p > 0) {
        this._tmpQ2.setFromAxisAngle(this._tmpY, u.flip * p);
        q.multiply(this._toLocalQuat(u, this._tmpQ2, this._tmpQ3));
      }
    }
    if (this.spinOn && u.spinRole) {
      const a = this._spinAngle;
      const sa = u.spinRole === 'rotor' ? a : u.spinRole === 'carrier' ? a / 4 : -a / 2;
      this._tmpQ2.setFromAxisAngle(this._tmpX, sa);
      q.multiply(this._toLocalQuat(u, this._tmpQ2, this._tmpQ3));
    }
    u.obj.quaternion.copy(q).multiply(u.baseQuat);
  }

  // 行星轮公转：几何中心绕电机轴（世界 X 轴）转 angle/4，自转绝对角 -angle/2。
  // 中心按 +a/4 公转，mesh 原点 = 公转后中心 − 当前总朝向 × 中心偏移；
  // 位置在世界坐标下算完再换回局部坐标。朝向见 _applyUnitQuat。
  _applyPlanetPos(u) {
    const a = this._spinAngle;
    // 未公转的 mesh 原点世界坐标（含拆解位移）
    const wp = this._tmpV1.copy(u.parentPos).add(this._tmpV2.copy(u._pos0).applyQuaternion(u.parentQuat));
    // 未公转的几何中心世界坐标（只用原始朝向，不含自转）
    const cw = this._tmpV3.copy(wp).add(this._tmpV4.copy(u.orbitC).applyQuaternion(this._tmpQ1.copy(u.parentQuat).multiply(u.baseQuat)));
    // 中心按 +a/4 公转
    cw.applyAxisAngle(this._tmpX, a / 4);
    // 当前总朝向 = RotX(-a/2) × parentQuat × baseQuat（与 _applyUnitQuat 一致）
    this._tmpQ2.setFromAxisAngle(this._tmpX, -a / 2);
    this._tmpQ3.copy(u.parentQuat).multiply(u.baseQuat);
    this._tmpQ2.multiply(this._tmpQ3);
    const off = this._tmpV4.copy(u.orbitC).applyQuaternion(this._tmpQ2);
    const pw = cw.sub(off);
    u.obj.position.copy(pw.sub(u.parentPos)).applyQuaternion(this._tmpQ1.copy(u.parentQuat).invert());
  }

  // 电机运转开关：点一下转起来，再点停下并恢复原位（位置与朝向都回装配态）。
  // 没有 spin 配置的课程返回 false（按钮只在有关节课的课堂上显示）。
  setSpin(on) {
    if (!this.spinCfg) return false;
    on = !!on;
    if (on === this.spinOn) return this.spinOn;
    this.spinOn = on;
    if (this._spinMarker) this._spinMarker.visible = on; // 运转指示标：转时显示、停时隐藏
    if (on) {
      this._spinAngle = 0;
      this._spinT0 = performance.now();
    } else {
      this._spinAngle = 0;
      this._spinT0 = 0;
      this._applyUnitPositions(); // 位置与朝向全部恢复原状
    }
    return this.spinOn;
  }

  // 零件清单隔离：只显示这一个单元，其余全部隐藏；传 null 恢复全部
  isolateUnit(unit) {
    this.isolated = unit || null;
    for (const u of this.units) u.obj.visible = !unit || u === unit;
    this._updateDisc();
  }
  showAllUnits() {
    this.isolated = null;
    for (const u of this.units) u.obj.visible = true;
    this._updateDisc();
  }

  // ---- 电路运行可视化：分步点亮 + 走线发光流动 ----
  // 步骤高亮与点选共用 _applyHighlight/_clearHighlight（轮廓/整体发光按设置走）；
  // 按配置名找 unit：配置写 GLB 原始节点名，先按 dispName() 归一化再比对 unit 名
  // （unit 名里同名零件的“（N）”去重后缀也去掉再比）。
  _findCircuitUnit(name) {
    const want = dispName(name).replace(/（\d+）$/, '');
    return this.units.find(u => u.name.replace(/（\d+）$/, '') === want) || null;
  }

  // 开启 / 关闭电路模式。config 为 null 时退出：停播放、恢复所有材质原态、清除选中。
  // 与拆解滑杆可共存：高亮是改材质 emissive，与零件位置无关，拆解时步骤高亮仍跟随对应单元。
  setCircuitMode(config) {
    this.circuitStop();
    if (this.circuit) this._circuitClearAll();
    this.circuit = null;
    if (!config) { this.selectUnit(null); this._clearHover(); return; }
    const stepUnits = (config.steps || []).map(s => (s.nodes || []).map(n => this._findCircuitUnit(n)).filter(Boolean));
    const glowUnits = (config.glowTraces || []).map(n => this._findCircuitUnit(n)).filter(Boolean);
    this.circuit = { cfg: config, step: -1, stepUnits, glowUnits, timer: null, onStep: null };
    this.selectUnit(null); // 进模式先清点选，避免两种高亮叠在一起
  }

  // 跳到第 i 步：当前步全亮（0.9），之前步骤弱亮（0.35），之后步骤不亮。
  // 与点选共用 _applyHighlight：轮廓模式下步骤显示轮廓（当前步不透明、之前步骤半透明），
  // 整体发光模式下按亮度区分。选中件的高亮优先，不被步骤覆盖或清除。
  circuitStep(i) {
    const c = this.circuit;
    if (!c || !c.stepUnits.length) return -1;
    const idx = Math.max(0, Math.min(c.stepUnits.length - 1, i));
    for (const [u] of this._circuitLit) {
      if (u === this.selected) continue; // 选中件的高亮不动，记录保留
      this._clearHighlight(u);
      this._circuitLit.delete(u);
    }
    c.stepUnits.forEach((units, si) => {
      if (si > idx) return;
      const inten = si === idx ? 0.9 : 0.35;
      for (const u of units) {
        this._circuitLit.set(u, inten);
        if (u === this.selected) continue; // 选中态优先
        this._applyHighlight(u, inten);
      }
    });
    c.step = idx;
    return idx;
  }

  // 自动播放：每 1.7s 前进一步，每步回调 onStep(i)；走到最后一步自动停。
  circuitPlay(onStep) {
    const c = this.circuit;
    if (!c) return;
    this.circuitStop();
    c.onStep = onStep || null;
    c.timer = setInterval(() => {
      if (this.disposed || !this.circuit) { this.circuitStop(); return; }
      const next = this.circuit.step < 0 ? 0 : this.circuit.step + 1;
      if (next >= this.circuit.stepUnits.length) { this.circuitStop(); if (c.onStep) c.onStep(this.circuit.step); return; }
      const idx = this.circuitStep(next);
      if (c.onStep) c.onStep(idx);
    }, 1700);
  }

  circuitStop() {
    const c = this.circuit;
    if (c && c.timer) { clearInterval(c.timer); c.timer = null; }
  }

  // 走线发光专用恢复（_cem/_cemi 槽位，只供渲染循环的 glow 脉冲用，与点选/步骤的 _em 槽位分开）
  _circuitRestore(unit) {
    unit.obj.traverse((o) => {
      if (!o.isMesh || !o.material || !o.material.emissive) return;
      if (o.userData._cem !== undefined) {
        o.material.emissive.setHex(o.userData._cem);
        o.material.emissiveIntensity = o.userData._cemi;
        delete o.userData._cem;
        delete o.userData._cemi;
      }
    });
  }

  // 退出电路模式时清掉全部步骤高亮与走线发光；选中件随后由 setCircuitMode(null) 里的 selectUnit(null) 清除
  _circuitClearAll() {
    for (const [u] of this._circuitLit) {
      if (u !== this.selected) this._clearHighlight(u);
    }
    this._circuitLit.clear();
    const c = this.circuit;
    if (c) for (const u of c.glowUnits) this._circuitRestore(u);
  }

  _buildStage() {
    const stage = this.container.querySelector('.viewer-stage');
    this.stage = stage;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    stage.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x2b333d);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100);
    this.camera.position.set(0.35, 0.25, 0.45);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

    // 灯光：主光 + 补光 + 顶光 + 环境光，黑色金属也要看得清轮廓和细节
    const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2a3138, 1.2);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(0.5, 0.8, 0.6);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xcfe8ff, 1.2);
    fill.position.set(-0.6, 0.2, -0.4);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffffff, 1.1);
    rim.position.set(0, -0.5, -0.8);
    this.scene.add(rim);
    const top = new THREE.DirectionalLight(0xfff2dd, 0.9);
    top.position.set(0, 1, 0.2);
    this.scene.add(top);

    // 简易影棚环境：给金属材质一点反光，黑零件不再是一团黑
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new THREE.Scene();
    const panel = (color, k, w, h, x, y, z) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })
      );
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    panel(0xffffff, 6, 4, 2, 0, 3, 2);    // 顶面大柔光
    panel(0xfff1d6, 4, 3, 2, -3, 1, 1);   // 左侧暖光
    panel(0xcfe8ff, 4, 3, 2, 3, 0.5, -1); // 右侧冷光
    this.scene.environment = pmrem.fromScene(env, 0.04).texture;
    pmrem.dispose();

    // 地面微光圆盘，衬托深色舞台
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      new THREE.MeshBasicMaterial({ color: 0x232c35, transparent: true, opacity: 0.9 })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -0.001;
    this.disc = disc;
    this.scene.add(disc);

    // 悬停 tooltip：挂在 stage 上，只用行内样式；stage 相对定位也在 JS 里设
    this.stage.style.position = 'relative';
    const tip = document.createElement('div');
    tip.style.cssText = 'position:absolute;display:none;pointer-events:none;z-index:5;background:rgba(20,26,32,.92);color:#f5f7fa;font-size:12px;line-height:1.4;padding:4px 8px;border-radius:6px;border:1px solid rgba(255,255,255,.18);white-space:nowrap;';
    stage.appendChild(tip);
    this.tooltip = tip;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this._bindPointer();
    this._resize();
    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(stage);
    this._loop();
  }

  _resize() {
    if (this.disposed) return;
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _bindPointer() {
    const el = this.renderer.domElement;
    let downAt = null;
    this._dragging = false;
    el.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; this._dragging = true; this._clearHover(); });
    el.addEventListener('pointerup', (e) => {
      this._dragging = false;
      if (!downAt) return;
      const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
      downAt = null;
      if (moved > 6) return; // 拖动不是点选
      const r = el.getBoundingClientRect();
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.modelRoot.children, true);
      if (hits.length) this.selectUnit(this._unitOf(hits[0].object));
    });
    el.addEventListener('pointercancel', () => { this._dragging = false; downAt = null; });
    // 悬停：触屏跳过，拖动中跳过，requestAnimationFrame 节流
    this._hoverPending = false;
    this._hoverEvt = null;
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || this._dragging) return;
      this._hoverEvt = e;
      if (this._hoverPending) return;
      this._hoverPending = true;
      requestAnimationFrame(() => { this._hoverPending = false; this._doHover(this._hoverEvt); });
    });
    el.addEventListener('pointerleave', () => this._clearHover());
  }

  _doHover(evt) {
    if (!this.modelRoot || this.disposed || !evt) return;
    const el = this.renderer.domElement;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.pointer.set(((evt.clientX - r.left) / r.width) * 2 - 1, -((evt.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.modelRoot.children, true);
    this._setHover(hits.length ? this._unitOf(hits[0].object) : null, evt);
  }

  _setHover(unit, evt) {
    if (this.hovered === unit) {
      if (unit && evt) this._moveTooltip(evt);
      return;
    }
    this._clearHover();
    this.hovered = unit;
    if (!unit) return;
    // 悬停高亮用琥珀色，与点击选中的绿色区分；已选中件不覆盖
    if (unit !== this.selected) {
      unit.obj.traverse((o) => {
        if (o.isMesh && o.material && o.material.emissive) {
          if (o.userData._em === undefined) o.userData._em = o.material.emissive.getHex();
          if (o.userData._emi === undefined) o.userData._emi = o.material.emissiveIntensity;
          o.material.emissive.setHex(0x8a6d1b);
          o.material.emissiveIntensity = 0.6;
        }
      });
    }
    this.tooltip.textContent = unit.name;
    this.tooltip.style.display = 'block';
    if (evt) this._moveTooltip(evt);
  }

  _clearHover() {
    const u = this.hovered;
    this.hovered = null;
    if (this.tooltip) this.tooltip.style.display = 'none';
    if (!u || u === this.selected) return; // 选中件的高亮不动
    u.obj.traverse((o) => {
      if (o.isMesh && o.material && o.material.emissive) {
        o.material.emissive.setHex(o.userData._em || 0x000000);
        if (o.userData._emi !== undefined) o.material.emissiveIntensity = o.userData._emi;
      }
    });
  }

  _moveTooltip(evt) {
    const r = this.stage.getBoundingClientRect();
    const x = evt.clientX - r.left, y = evt.clientY - r.top;
    this.tooltip.style.left = Math.min(x + 14, Math.max(r.width - 120, 0)) + 'px';
    this.tooltip.style.top = Math.max(y + 14, 0) + 'px';
  }

  // 模型加载：超时 + 自动重试（国内手机网络下载卡住时，进度条不再永远停住）
  // 规则：20 秒收不到任何进度事件，或 60 秒没下载完 → 中断并自动重试一次；
  // 重试也卡住 → 显示失败提示 + “重新加载”按钮（点按钮重新调 load）。
  // 进度显示：label 显示已下载 MB 数（total 未知也显示）；3 秒无进度事件 → 进度条切不定式动画。
  // 进度字节数透传：this.loadProgress = { loaded, total }，并调 opts.onLoadProgress?.(loaded, total)。
  // 实现：不用 GLTFLoader.load（它内部请求中断不掉），改用 fetch(AbortController) + parseAsync，
  // 正常流程（_setModel、onParts、自动旋转、爆炸滑杆）一律不动。
  load(url) {
    const loading = this.container.querySelector('.viewer-loading');
    // 失败提示里点过“重新加载”后，loading 可能是失败文案，先恢复成进度条结构
    if (loading) {
      loading.style.display = '';
      loading.classList.remove('indeterminate');
      loading.innerHTML = '<div class="bar"><i></i></div><span class="load-label">模型加载中…</span>';
    }
    this.loadProgress = { loaded: 0, total: 0 };
    this.loadAttempts = 0;
    return this._loadAttempt(url, 0);
  }

  _loadAttempt(url, attempt) {
    const loading = this.container.querySelector('.viewer-loading');
    const bar = loading ? loading.querySelector('.bar i') : null;
    const label = loading ? loading.querySelector('.load-label') : null;
    this.loadAttempts = attempt + 1;
    const fmtMB = (b) => (b / 1048576).toFixed(1) + ' MB';
    return new Promise((resolve, reject) => {
      const ctrl = new AbortController();
      const startedAt = Date.now();
      let lastProgressAt = startedAt;
      let loadedBytes = 0, totalBytes = 0;
      let finished = false;
      const updateLabel = () => {
        if (!label) return;
        if (totalBytes > 0) label.textContent = '模型加载中 ' + Math.round(loadedBytes / totalBytes * 100) + '% · 已下载 ' + fmtMB(loadedBytes) + ' / ' + fmtMB(totalBytes);
        else if (loadedBytes > 0) label.textContent = '已下载 ' + fmtMB(loadedBytes) + '…';
      };
      const reportProgress = () => {
        this.loadProgress = { loaded: loadedBytes, total: totalBytes };
        if (this.opts.onLoadProgress) { try { this.opts.onLoadProgress(loadedBytes, totalBytes); } catch (e) {} }
      };
      const finish = () => { finished = true; clearInterval(watchdog); if (loading) loading.classList.remove('indeterminate'); };
      // 看门狗：1 秒检查一次。20 秒无进度 / 60 秒未完成 → 中断；3 秒无进度 → 不定式动画。
      const watchdog = setInterval(() => {
        if (finished) return;
        if (this.disposed) { finish(); ctrl.abort(); reject(new Error('disposed')); return; }
        const now = Date.now();
        const stalled = now - lastProgressAt > 20000;
        const tooSlow = now - startedAt > 60000;
        if (loading) {
          const indet = now - lastProgressAt > 3000;
          loading.classList.toggle('indeterminate', indet);
          if (indet && loadedBytes === 0 && label) label.textContent = '正在连接服务器…';
        }
        if (!stalled && !tooSlow) return;
        ctrl.abort();
        finish();
        if (attempt < 1) {
          this._loadAttempt(url, attempt + 1).then(resolve, reject); // 自动重试一次，计时器重置
        } else {
          const reason = stalled ? '下载停滞超过 20 秒' : '下载超过 60 秒未完成';
          this._showLoadFailed(loading, url, reason);
          reject(new Error(stalled ? 'load stalled 20s' : 'load timeout 60s'));
        }
      }, 1000);
      fetch(url, { signal: ctrl.signal }).then((res) => {
        if (finished) return null;
        if (!res.ok) throw new Error('HTTP ' + res.status);
        totalBytes = Number(res.headers.get('content-length')) || 0;
        lastProgressAt = Date.now();
        reportProgress();
        if (!res.body) {
          return res.arrayBuffer().then((ab) => {
            loadedBytes = ab.byteLength; lastProgressAt = Date.now();
            if (!totalBytes) totalBytes = ab.byteLength;
            updateLabel(); reportProgress();
            return [new Uint8Array(ab)];
          });
        }
        const reader = res.body.getReader();
        const chunks = [];
        const pump = () => reader.read().then(({ done, value }) => {
          if (finished) return null;
          if (done) return chunks;
          chunks.push(value);
          loadedBytes += value.byteLength;
          lastProgressAt = Date.now();
          if (bar && totalBytes > 0) bar.style.width = Math.round(loadedBytes / totalBytes * 100) + '%';
          if (loading) loading.classList.remove('indeterminate');
          updateLabel();
          reportProgress();
          return pump();
        });
        return pump();
      }).then((chunks) => {
        if (finished || !chunks) return null;
        let len = 0;
        for (const c of chunks) len += c.byteLength;
        const buf = new Uint8Array(len);
        let off = 0;
        for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
        const path = url.slice(0, url.lastIndexOf('/') + 1);
        return new GLTFLoader().parseAsync(buf.buffer, path);
      }).then((gltf) => {
        if (finished || !gltf) return;
        try {
          if (this.disposed) { window.__viewerError = 'onLoad after dispose'; return; }
          this._setModel(gltf.scene);
        } catch (e) {
          finish();
          window.__viewerError = 'setModel: ' + (e && e.message) + ' | ' + (e && e.stack || '').split('\n').slice(0, 3).join(' / ');
          if (loading) loading.innerHTML = '<p>模型解析失败：' + (e && e.message) + '</p>';
          reject(e);
          return;
        }
        finish();
        if (loading) loading.style.display = 'none';
        resolve(gltf);
      }).catch((err) => {
        if (finished) return; // 已是超时中断（看门狗接管重试/失败），或已 dispose
        if (err && err.name === 'AbortError') return;
        finish();
        if (attempt < 1) {
          this._loadAttempt(url, attempt + 1).then(resolve, reject); // 网络错误也自动重试一次
        } else {
          this._showLoadFailed(loading, url, String(err && err.message || err));
          window.__viewerError = 'load error: ' + String(err && err.message || err);
          reject(err);
        }
      });
    });
  }

  // 重试也失败：沿用原有失败文案，再加一个“重新加载”按钮
  _showLoadFailed(loading, url, reason) {
    window.__viewerError = 'load error: ' + reason;
    if (!loading) return;
    loading.classList.remove('indeterminate');
    loading.innerHTML = '<p>模型加载失败，请检查网络或刷新页面。</p><p style="font-size:12px;opacity:.7">' + reason + '</p><button type="button" class="btn load-retry">重新加载</button>';
    const btn = loading.querySelector('.load-retry');
    if (btn) btn.addEventListener('click', () => { this.load(url).catch(() => {}); });
  }

  _setModel(scene) {
    if (this.modelRoot) this.scene.remove(this.modelRoot);
    this.modelRoot = scene;
    this.scene.add(scene);
    // 每个 mesh 独占一份材质：GLB 里多个零件共用同一份材质（行星减速器 13 种材质对应 103 个零件），
    // 高亮是改材质的 emissive，不克隆的话点一个零件会把共用材质的所有零件一起点亮。
    scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      if (Array.isArray(o.material)) o.material = o.material.map((m) => m.clone());
      else o.material = o.material.clone();
    });
    // 环境反光别太强：白塑料模型会曝掉，黑金属又需要反光，0.6 是折中
    scene.traverse((o) => {
      if (o.isMesh && o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = 0.6;
    });

    // 板面照片提亮：pcb_photo 是实拍照片烘成的贴图（本身很暗，圆盘区均值仅约 35/255），
    // 在查看器灯光下走线/丝印看不清。只提亮这一张材质（漫反射颜色 ×1.8 + 环境反光 1.8），
    // 不走 emissive——高亮机制接管 emissive，A2 试过加自发光实测零变化；其他材质一律不动。
    // 实测（100% 爆炸 + 板面特写）：板面裁剪区均值 59.9→70.1、p90 125→175，整机其他零件外观不变。
    scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (m.name === 'pcb_photo') {
          if (m.color) m.color.setScalar(1.8);
          if ('envMapIntensity' in m) m.envMapIntensity = 1.8;
        }
      }
    });

    // 归一化：居中 + 缩放到统一尺寸
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    this.modelSize = Math.max(size.x, size.y, size.z) || 1;
    this.modelCenter = center.clone();
    scene.position.sub(center);
    // 关键：刚改完 scene.position，必须先刷新矩阵，否则后续 Box3 拿到的是旧的世界矩阵，
    // 抓握枢轴会落到错误位置（曾导致手指绕指尖旋转、向外甩）。
    scene.updateMatrixWorld(true);
    // 地面圆盘放到模型底部；半径只取 0.55×modelSize：拆解态零件向外散开后，
    // 投影要落在圆盘椭圆之外才不像压在盘面上（1.1 倍时拆开的零件全落在盘里）。
    // 装配态模型底面半径一般 < 0.5×modelSize，0.55 倍仍能托住。
    this.disc.position.y = -size.y / 2 - this.modelSize * 0.02;
    this.discBaseY = this.disc.position.y;
    this.disc.scale.setScalar(this.modelSize * 0.55);

    // 相机适配
    const dist = this.modelSize * 2.1;
    this.camera.position.set(dist * 0.75, dist * 0.5, dist * 0.85);
    this.controls.target.set(0, 0, 0);
    this.fitDistance = this.camera.position.distanceTo(this.controls.target);
    this.controls.minDistance = this.modelSize * 0.35;
    this.controls.maxDistance = this.modelSize * 6;
    this.controls.update();

    // 灵巧手：先建抓握关节（会重组手指节点）
    if (this.opts.grasp) this._buildGrasp(scene);

    // 夹爪：先算开合轴线与行程（只记录件与左右，不重组节点）
    if (this.opts.grip) this._buildGrip(scene);

    // 拆解单元：抓握模型按组拆（grasp pivots 依赖分组），其余按单个 mesh 拆
    this.units = this._collectUnits(scene);
    this._storeUnitBases();

    // 夹爪开合：把 _buildGrip 记的左右件映射到 unit，算各自的局部轴向
    if (this.opts.grip && this._gripMoves && this.gripAxis) {
      for (const u of this.units) {
        const side = this._gripMoves.get(u.obj);
        if (!side) continue;
        u.gripSide = side;
        const pq = new THREE.Quaternion();
        if (u.obj.parent) u.obj.parent.getWorldQuaternion(pq);
        u.gripLocalAxis = this.gripAxis.clone().applyQuaternion(pq.invert());
      }
      if (this.gripValue) this.setGrip(this.gripValue);
    }

    // 运转指示标：法兰盘面上的亮色圆点，跟着法兰一起转（只在运转时显示）
    this._buildSpinMarker();

    // 零件列表回调
    if (this.opts.onParts) this.opts.onParts(this.units.map(u => u.name));
    this._fitStage();
  }

  // 运转指示标：输出法兰外端面上的亮橙色小圆点，偏心 65% 半径，跟着法兰一起绕电机轴转（30°/s）。
  // 转子/太阳轮转得快（120°/s）但装配态藏在壳里看不见；法兰是装配/爆炸都露在外面的输出面，
  // 偏心圆点绕轴转最直观——点一下运转，圆点立刻开始绕圈，停下即消失，不动模型本身、不参与点选。
  _buildSpinMarker() {
    if (!this.spinCfg || this._spinMarker) return;
    const flange = this.units.find(u => u.spinRole === 'carrier' && /输出安装法兰/.test(u.name))
      || this.units.find(u => u.spinRole === 'carrier' && /法兰/.test(u.name));
    if (!flange || !flange.obj) return;
    flange.obj.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(flange.obj);
    if (!box || box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.y, size.z) / 2; // 法兰面在 Y-Z 平面
    if (!radius || radius <= 0) return;
    // 外端面：离整机中心更远的那一面（输出侧）
    const sceneBox = new THREE.Box3().setFromObject(this.modelRoot);
    const sceneCenter = sceneBox.isEmpty() ? center : sceneBox.getCenter(new THREE.Vector3());
    const faceX = (box.max.x - sceneCenter.x) >= (sceneCenter.x - box.min.x) ? box.max.x : box.min.x;
    const worldPos = new THREE.Vector3(faceX + (faceX >= sceneCenter.x ? 0.0012 : -0.0012), center.y + radius * 0.65, center.z);
    const localPos = flange.obj.worldToLocal(worldPos);
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(0.0035, radius * 0.09), 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff3d00, emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.1 })
    );
    marker.position.copy(localPos);
    marker.raycast = () => {}; // 不参与零件点选
    marker.visible = false;
    marker.name = '__spinMarker';
    flange.obj.add(marker);
    this._spinMarker = marker;
    this._spinMarkerUnit = flange;
  }

  _collectUnits(scene) {
    // 注意：GLTFLoader 会把节点名里的空格/点号清理成下划线
    // （"G01 后盖紧固螺钉" -> "G01_后盖紧固螺钉"），所以前缀用 [_ ] 匹配；
    // 展示时再把下划线还原为空格。
    const disp = (n) => (n || '零件').replace(/^G\d+[_\s]+/, '').replace(/_/g, ' ').replace(/\//g, '');
    // 抓握模型（灵巧手）保持按组拆解：grasp pivots 依赖分组
    if (this.opts.grasp) {
      const gNodes = [];
      scene.traverse((o) => { if (/^G\d+[_\s]/.test(o.name || '')) gNodes.push(o); });
      let roots;
      if (gNodes.length >= 2) {
        roots = gNodes;
      } else if (scene.children.length === 1 && scene.children[0].children.length > 1) {
        roots = scene.children[0].children.slice();
      } else {
        roots = scene.children.slice();
      }
      return roots.filter(o => o.name && !/^(FIXED_BODY|OUTPUT_LINK)$/.test(o.name) || gNodes.length >= 2)
        .map(o => ({ obj: o, name: disp(o.name) }));
    }
    // 其余模型按单个 mesh 拆解：关节 GLB 有 103 个带名字的 mesh。
    // mesh 可能在 G-group 之下，位移方向按 _storeUnitBases 的 localDir 逻辑处理。
    const meshes = [];
    scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const counts = {};
    return meshes.map((o) => {
      let name = o.name ? disp(o.name) : '零件';
      counts[name] = (counts[name] || 0) + 1;
      if (counts[name] > 1) name = name + '（' + counts[name] + '）';
      return { obj: o, name };
    });
  }

  _storeUnitBases() {
    const center = new THREE.Vector3(0, 0, 0);
    for (const u of this.units) {
      u.base = u.obj.position.clone();
      u.baseQuat = u.obj.quaternion.clone();
      u.gripOffset = new THREE.Vector3(); // 夹爪开合偏移，默认零，与拆解位移叠加
      u._pos0 = new THREE.Vector3(); // 未公转的基准位置（base + 拆解位移 + 夹爪偏移），行星轮公转以此为基准
      const b = new THREE.Box3().setFromObject(u.obj);
      const c = b.getCenter(new THREE.Vector3());
      const dir = c.clone().sub(center);
      u.dist = dir.length();
      if (dir.lengthSq() < 1e-8) dir.set(0, 1, 0);
      u.dir = dir.normalize();
      // 局部方向：父级若有旋转要换算（注意：先 clone 再 invert，parentQuat 要留原值）
      const pq = new THREE.Quaternion();
      if (u.obj.parent) u.obj.parent.getWorldQuaternion(pq);
      u.parentQuat = pq.clone();
      const pp = new THREE.Vector3();
      if (u.obj.parent) u.obj.parent.getWorldPosition(pp);
      u.parentPos = pp;
      // 行星轮公转基准：几何中心相对 mesh 原点的偏移（局部帧，静止态）。
      // 行星轮 mesh 原点在主轴上，几何中心偏离约 18mm；公转时中心按 +a/4 走、
      // 自转按 -a/2，位置必须按中心算——直接转 _pos0（≈原点）等于没转（旧 bug）。
      const p0 = new THREE.Vector3();
      u.obj.getWorldPosition(p0);
      u.orbitC = c.clone().sub(p0).applyQuaternion(pq.clone().multiply(u.baseQuat).invert());
      u.localDir = u.dir.clone().applyQuaternion(pq.invert());
      // 爆炸加成 / 翻面 / 运转角色：按零件名或父组名匹配（如“驱动功率板”是 G03 组的组名）
      u.group = u.obj.parent ? dispName(u.obj.parent.name) : '';
      u.boost = matchMap(this.explodeBoost, u.name, u.group) || 0;
      u.flip = matchMap(this.explodeFlip, u.name, u.group) || 0;
      u.spinRole = null;
      if (this.spinCfg) {
        if (matchList(this.spinCfg.rotor, u.name, u.group)) u.spinRole = 'rotor';
        else if (matchList(this.spinCfg.planet, u.name, u.group)) u.spinRole = 'planet';
        else if (matchList(this.spinCfg.carrier, u.name, u.group)) u.spinRole = 'carrier';
      }
    }
  }

  _unitOf(obj) {
    let o = obj;
    while (o) {
      const u = this.units.find(x => x.obj === o);
      if (u) return u;
      o = o.parent;
    }
    return null;
  }

  selectUnit(unit) {
    // 选中悬停中的零件时先清悬停态：悬停的琥珀色不能残留，也不能在
    // 之后 pointerleave 时把选中高亮恢复掉
    if (this.hovered) {
      const h = this.hovered;
      this.hovered = null;
      if (this.tooltip) this.tooltip.style.display = 'none';
      if (h !== unit && h !== this.selected) {
        h.obj.traverse((o) => {
          if (o.isMesh && o.material && o.material.emissive) {
            o.material.emissive.setHex(o.userData._em || 0x000000);
            if (o.userData._emi !== undefined) o.material.emissiveIntensity = o.userData._emi;
          }
        });
      }
    }
    // 取消旧高亮：若旧选中件同时是电路已点亮的步骤，恢复后按电路亮度重涂（不丢步骤高亮）
    if (this.selected) {
      const old = this.selected;
      this._clearHighlight(old);
      if (this.circuit && this._circuitLit.has(old)) this._applyHighlight(old, this._circuitLit.get(old));
    }
    this.selected = unit;
    if (unit) this._applyHighlight(unit, 0.9);
    this.onPart(unit ? unit.name : '');
  }

  // 统一应用零件位置：base + 拆解位移（+ 后盖/板子加成）+ 夹爪开合偏移（三者叠加共存）
  // 翻面朝向也在这里统一应用；运转动画开着时行星轮位置由 _loop 按公转角重算。
  _applyUnitPositions() {
    const f = this.explodeFactor || 0;
    for (const u of this.units) {
      const d = ((u.dist || 0) * 1.5 + this.modelSize * 0.15 + (u.boost || 0)) * f;
      u.obj.position.copy(u.base).addScaledVector(u.localDir, d);
      if (u.gripOffset) u.obj.position.add(u.gripOffset);
      u._pos0.copy(u.obj.position);
      this._applyUnitQuat(u);
      if (this.spinOn && u.spinRole === 'planet') this._applyPlanetPos(u);
    }
  }

  setExplode(f) {
    this.explodeFactor = f;
    // 每个零件按它离模型中心的远近散开（离中心越远移得越远）：
    // 之前是所有零件移同样的距离，同侧零件的相对位置不变，
    // 所以整台电机只裂成前后两块。现在 19 组会沿轴向一节节散开。
    this._applyUnitPositions();
    // 拆解时把相机沿当前视线拉远，保证拆开的零件仍在画面内；
    // 复原时回到适配距离（RV 这类大外壳零件全拆后会超出原画幅）。
    if (this.fitDistance) {
      const target = this.controls.target;
      const dir = this.camera.position.clone().sub(target);
      if (dir.lengthSq() > 1e-8) {
        const want = this.fitDistance * (1 + 0.8 * f);
        this.camera.position.copy(target).addScaledVector(dir.normalize(), want);
        this.controls.update();
      }
    }
    // 地面圆盘跟随拆解后的整体包围盒：拆开后零件散得更低，
    // 圆盘必须沉到最低零件下方，否则零件穿过圆盘；
    // f=0 时回到原位（抓握/夹合把零件压得更低时也一样跟随）。
    this._updateDisc();
  }

  // 圆盘跟随：沉到当前最低零件下方，留出肉眼可见的间隙。
  // 只留世界坐标的间隙不够：默认相机约 24° 俯视，零件虽在盘上方，
  // 投影仍会落在圆盘椭圆里，看着像压在盘面上。所以间隙随拆解加深
  // 到 modelSize*0.25（f=1，约 65px），再配合 0.55 倍的小圆盘，
  // 拆开的零件投影基本落在椭圆之外、明显浮在圆盘上方。
  // 圆盘永不高于装配原位：零件收拢时回到 discBaseY。
  // 只算可见零件：隔离态下隐藏的零件不参与（否则圆盘还沉在隐藏件下方）；
  // 抓握藏起的腱绳等不可见 mesh 也不参与。
  _updateDisc() {
    if (!this.modelRoot || !this.modelSize) return;
    const box = new THREE.Box3();
    let any = false;
    this.modelRoot.traverse((o) => {
      if (!o.isMesh || o.visible === false) return;
      const u = this._unitOf(o);
      if (u && u.obj.visible === false) return;
      box.expandByObject(o);
      any = true;
    });
    if (!any) box.setFromObject(this.modelRoot);
    const gap = this.modelSize * (0.02 + 0.23 * (this.explodeFactor || 0));
    const y = box.min.y - gap;
    this.disc.position.y = (this.discBaseY !== null && this.discBaseY !== undefined) ? Math.min(y, this.discBaseY) : y;
  }

  // ---- 夹爪开合：左右件沿丝杠轴线平移，丝杠只转不动 ----
  // 注意：scene 已居中（scene.position = -modelCenter），Box3 给的是世界坐标，
  // 轴线是世界坐标下的方向，落到 unit 上时再按父级四元数换算（同 localDir）。
  _buildGrip(scene) {
    // 名字归一化：只留中英数，兼容 GLTFLoader 的下划线化与全角括号
    const norm = (s) => (s || '').replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '');
    const byName = new Map();
    scene.traverse((o) => { if (o.name) byName.set(norm(o.name), o); });
    const screw = byName.get(norm('双向丝杠轴'));
    const padL = byName.get(norm('左夹持垫'));
    const padR = byName.get(norm('右夹持垫'));
    if (!screw || !padL || !padR) {
      window.__viewerError = 'grip: missing screw/pads';
      return;
    }
    // 轴线取双向丝杠轴包围盒的最长轴
    const sbox = new THREE.Box3().setFromObject(screw);
    const ssize = sbox.getSize(new THREE.Vector3());
    const axis = new THREE.Vector3(1, 0, 0);
    if (ssize.y >= ssize.x && ssize.y >= ssize.z) axis.set(0, 1, 0);
    else if (ssize.z >= ssize.x && ssize.z >= ssize.y) axis.set(0, 0, 1);
    // mesh 沿轴线的投影区间（取包围盒 8 个角点投影）
    const interval = (obj) => {
      const b = new THREE.Box3().setFromObject(obj);
      let mn = Infinity, mx = -Infinity;
      const p = new THREE.Vector3();
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
        const t = p.dot(axis);
        if (t < mn) mn = t;
        if (t > mx) mx = t;
      }
      return { min: mn, max: mx };
    };
    const iL = interval(padL), iR = interval(padR);
    const cL = (iL.min + iL.max) / 2, cR = (iR.min + iR.max) / 2;
    if (cR < cL) axis.negate(); // +轴：从左夹持垫指向右夹持垫
    // 行程 = 两垫沿轴线的间隙，v=1 时各移 travel/2，两垫正好接触
    this.gripAxis = axis;
    this.gripTravel = Math.max(0, Math.max(iL.min, iR.min) - Math.min(iL.max, iR.max));
    // 移动件（左右镜像）：其余件（丝杠/导轨/电机/壳体/传感器）不动
    this._gripMoves = new Map();
    const bases = ['夹指基座', '夹指臂', '夹指尖板', '夹持垫', '防滑纹', '指尖力传感片', '夹指连接销', '上滑块', '下滑块', '驱动螺母', '滑块防尘刮片'];
    for (const b of bases) {
      const l = byName.get(norm('左' + b)), r = byName.get(norm('右' + b));
      if (l) this._gripMoves.set(l, 'L');
      if (r) this._gripMoves.set(r, 'R');
    }
    const rl = byName.get(norm('位移读数头（左）')), rr = byName.get(norm('位移读数头（右）'));
    if (rl) this._gripMoves.set(rl, 'L');
    if (rr) this._gripMoves.set(rr, 'R');
  }

  // 夹爪开合：v∈[0,1]，0 张开、1 完全夹紧；与拆解共存（叠加在 base+拆解位移上）
  setGrip(v) {
    this.gripValue = Math.max(0, Math.min(1, v || 0));
    const half = (this.gripTravel || 0) * 0.5 * this.gripValue;
    for (const u of this.units) {
      if (!u.gripSide || !u.gripLocalAxis) continue;
      u.gripOffset.copy(u.gripLocalAxis).multiplyScalar(u.gripSide === 'L' ? half : -half);
    }
    this._applyUnitPositions();
    // 开合会改变零件包围盒下沿，圆盘跟随（拆解态下尤其要跟住）
    this._updateDisc();
  }

  setAutoRotate(on) {
    this.controls.autoRotate = !!on;
    this.controls.autoRotateSpeed = 1.2;
  }

  resetView() {
    // 复位视角同时恢复全部显示（零件清单隔离态也一起解除）
    this.showAllUnits();
    const dist = this.modelSize * 2.1;
    this.camera.position.set(dist * 0.75, dist * 0.5, dist * 0.85);
    this.controls.target.set(0, 0, 0);
    this.setExplode(0);
    this.controls.update();
  }

  // ---- 灵巧手抓握：按手指关节链建 pivot，绕掌面法向的垂线卷曲 ----
  // 注意：scene 已居中（scene.position = -modelCenter），Box3 给的是世界坐标，
  // pivot 的局部坐标要用模型坐标（世界坐标 + modelCenter）。
  _buildGrasp(scene) {
    const C = this.modelCenter; // 模型包围盒中心（模型坐标）
    const toModel = (v) => v.clone().add(C);
    const fingers = [
      { name: '食指', segs: ['食指近节指骨', '食指中节指骨', '食指远节指骨'] },
      { name: '中指', segs: ['中指近节指骨', '中指中节指骨', '中指远节指骨'] },
      { name: '无名指', segs: ['无名指近节指骨', '无名指中节指骨', '无名指远节指骨'] },
      { name: '小指', segs: ['小指近节指骨', '小指中节指骨', '小指远节指骨'] },
      { name: '拇指', segs: ['拇指近节指骨', '拇指远节指骨'] },
    ];
    const byName = {};
    scene.traverse((o) => { if (o.name) byName[o.name] = o; });
    const maxAngles = [1.5, 1.8, 1.2]; // 近 / 中 / 远节最大卷曲角（弧度）——要握成拳，指尖得扣到掌心：真人握拳三节合计约 260°，之前 [0.55, 0.75, 0.9] 只卷一半，成不了拳
    const thumbAngles = [1.1, 1.4]; // 拇指两节：横过掌心压住四指即可，太大反而穿进手指
    for (const f of fingers) {
      const meshes = f.segs.map(n => byName[n]).filter(Boolean);
      if (meshes.length < 2) continue;
      // 手指方向：近节中心 -> 远节中心（模型坐标）
      const c0 = toModel(new THREE.Box3().setFromObject(meshes[0]).getCenter(new THREE.Vector3()));
      const c1 = toModel(new THREE.Box3().setFromObject(meshes[meshes.length - 1]).getCenter(new THREE.Vector3()));
      const dir = c1.clone().sub(c0);
      dir.z = 0; // 投到掌面
      if (dir.lengthSq() < 1e-8) dir.set(1, 0, 0);
      dir.normalize();
      const axis = new THREE.Vector3().crossVectors(dir, PALM_NORMAL).normalize();
      let parent = scene;
      let parentBase = new THREE.Vector3(0, 0, 0);
      const pivots = []; // { pivot, base }，供手指外壳/腱绳等附件挂靠
      meshes.forEach((mesh, i) => {
        const b = new THREE.Box3().setFromObject(mesh);
        const min = toModel(b.min), ctr = toModel(b.getCenter(new THREE.Vector3()));
        // 关节枢轴：沿手指方向的最近端，y/z 取段中心
        const base = new THREE.Vector3();
        if (Math.abs(dir.x) >= Math.abs(dir.y)) base.set(min.x, ctr.y, ctr.z);
        else base.set(ctr.x, min.y, ctr.z);
        const pivot = new THREE.Group();
        pivot.name = mesh.name; // 零件列表里显示指节名
        pivot.position.copy(base).sub(parentBase);
        parent.add(pivot);
        // 把 mesh 移进 pivot：保持世界位置不变
        mesh.position.copy(new THREE.Vector3(0, 0, 0).sub(base));
        pivot.add(mesh);
        const angles = f.name === '拇指' ? thumbAngles : maxAngles;
      const angle = angles[i] || 0.7;
        this.graspPivots.push({ pivot, axis: axis.clone(), angle });
        pivots.push({ pivot, base });
        parent = pivot;
        parentBase = base;
      });
      // 手指上的附件也要跟着卷，不然骨头卷了、外壳和腱绳还直挺挺留在原地，
      // 从正面看手指就像没动（之前“握不成拳”就是这个原因）：
      // 外壳挂近节枢轴（跟掌指关节走），触觉传感器挂中节，指尖盖和腱绳固定座挂远节。
      // 腱绳是根通长细杆（从掌心一直到指尖），刚性转不动——卷起来会变成一根斜插的棍子，
      // 所以不挂枢轴，抓握时藏起来（真手的腱绳藏在指肚里，本来也看不见）。
      const extras = [
        { name: `手指外壳（${f.name}）`, pivot: 0 },
        { name: `指尖触觉传感器（${f.name}）`, pivot: 1 },
        { name: `${f.name}指尖盖`, pivot: 2 },
        { name: `腱绳固定座（${f.name}）`, pivot: 2 },
      ];
      for (const ex of extras) {
        const mesh = byName[ex.name];
        if (!mesh) continue;
        const target = pivots[Math.min(ex.pivot, pivots.length - 1)];
        if (!target) continue;
        mesh.position.copy(new THREE.Vector3(0, 0, 0).sub(target.base));
        target.pivot.add(mesh);
      }
      const tendon = byName[`屈肌腱绳（${f.name}）`];
      if (tendon) this.graspTendons.push(tendon);
    }
  }

  setGrasp(v) {
    for (const g of this.graspPivots) {
      g.pivot.quaternion.setFromAxisAngle(g.axis, g.angle * v);
    }
    // 腱绳是通长细杆，卷起来没法跟着弯，抓握一开始就藏起来（它在真手里藏在指肚内侧）
    for (const t of this.graspTendons) t.visible = v < 0.02;
    // 卷曲会改变零件包围盒下沿，圆盘跟随（拆解态下尤其要跟住）
    this._updateDisc();
  }

  _fitStage() { this._resize(); }

  _loop() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._loop());
    this.controls.update();
    // 电机运转：转角按挂钟时间算（_spinT0 起算），与帧率无关。
    // 之前按帧累加 dt 且 dt 上限 0.05s：帧率一低（如 headless/切后台后节流）转速就按比例变慢，
    // 甚至 2.5 秒内一帧不跑、角度完全不动——这就是线上“点了运转却看不见转”的根因。
    // 挂钟算法下转角永远是“该转到的角度”，帧率只影响画面流畅度，不影响转速。
    if (this.spinOn && this.spinCfg) {
      this._spinAngle = ((performance.now() - (this._spinT0 || performance.now())) / 1000) * (this.spinCfg.speed || 2.094);
      for (const u of this.units) {
        if (!u.spinRole) continue;
        this._applyUnitQuat(u);
        if (u.spinRole === 'planet') this._applyPlanetPos(u);
      }
    }
    // 电路模式：走线发光流动——给 glowTraces 里的 mesh 做 emissiveIntensity 脉冲，
    // 每条走线相位不同，形成“亮度波”沿走线方向流动的近似效果（不要求逐点动画）。
    if (this.circuit && this.circuit.glowUnits.length) {
      const tsec = performance.now() / 1000;
      this.circuit.glowUnits.forEach((u, ui) => {
        u.obj.traverse((o) => {
          if (!o.isMesh || !o.material || !o.material.emissive) return;
          if (o.userData._cem === undefined) {
            o.userData._cem = o.material.emissive.getHex();
            o.userData._cemi = o.material.emissiveIntensity;
          }
          o.material.emissive.setHex(0x2fd4a7);
          o.material.emissiveIntensity = 0.5 + 0.45 * Math.sin(tsec * 3 + ui * 1.7);
        });
      });
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.spinOn = false; // 停掉电机运转动画（渲染循环随 disposed 一起停）
    this.circuitStop(); // 停掉电路自动播放的定时器
    // 清掉所有轮廓线对象（几何与材质随之释放），不许泄漏
    if (this.modelRoot) this.modelRoot.traverse((o) => { if (o.isMesh) this._removeOutline(o); });
    if (this._ro) this._ro.disconnect();
    if (this.tooltip && this.tooltip.parentNode) this.tooltip.parentNode.removeChild(this.tooltip);
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
  }
}
