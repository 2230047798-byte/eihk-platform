// 三维课堂 · Three.js GLB 查看器（本地 vendor，无 CDN 依赖）
// 功能：旋转 / 缩放 / 平移 / 一键拆解 / 零件点选高亮 / 自动旋转 / 视角复位 / 灵巧手抓握
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const PALM_NORMAL = new THREE.Vector3(0, 0, 1);

// 节点名归一化，与 _collectUnits 里 disp() 完全一致
// （去 G\d+ 前缀、下划线转空格）。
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
    this.graspHidden = []; // 抓握时藏起来的刚性件：拇指对掌座（根部波纹管罩，固定在掌上不会跟拇指摆动）
    this.selected = null;
    this.hovered = null;
    this.isolated = null; // 零件清单隔离态：只显示这一个单元，其余隐藏，相机框满该零件居中
    this._camAnim = null; // 相机平滑移动（隔离聚焦/恢复整机），_loop 驱动，用户拖动即取消
    // 点选高亮色：默认墨绿，可在设置里切换（opts.hlColor 传入 '#RRGGBB'）
    this.hlColor = Viewer.parseHex(opts.hlColor) || 0x1a5c46;
    // 高亮样式：'outline' 轮廓（默认）/ 'glow' 整体发光，可在设置里切换（opts.hlStyle）
    this.hlStyle = opts.hlStyle === 'glow' ? 'glow' : 'outline';
    // 运转动画：opts.spin = { speed, axis, roles:[{ name, list:[名/组], ratio, dir, orbit? }] }
    // 每个角色自转角 = _spinAngle × ratio × dir（绕 axis 轴）；带 orbit 的角色几何中心
    // 还按 _spinAngle × orbit 绕主轴公转（行星轮 / RV 曲柄轴与摆线轮）。
    // 带 slide 的角色不旋转，而是沿 spin 轴平移：位移 = 三角波(_spinAngle × slide)，
    // 幅值 ±slideRange/2（行星滚柱丝杠课的螺母/推杆：丝杠转 → 螺母沿轴线往复平移）。
    // slide 只在 spinOn 时生效，停转即由 _applyUnitPositions() 恢复原位。
    // 旧写法（电机课）{ speed, rotor:[...], planet:[...], carrier:[...] }仍兼容：
    // rotor → ratio 1，carrier → 0.25，planet → 自转 -0.5、公转 +0.25，轴 X。
    // 电机 4:1（内齿圈 54 齿、太阳轮 18 齿，1+54/18=4）：转子/太阳轮 ω，行星架/法兰 ω/4；
    // 行星轮公转 ω/4、自转 -ω/2（固定内齿圈时 ωp = 2ωc - ωs）。
    this.spinCfg = opts.spin || null;
    if (this.spinCfg && !this.spinCfg.roles) {
      const c = this.spinCfg;
      this.spinCfg = {
        speed: c.speed,
        axis: 'x',
        roles: [
          { name: 'rotor', list: c.rotor || [], ratio: 1, dir: 1 },
          { name: 'carrier', list: c.carrier || [], ratio: 0.25, dir: 1 },
          { name: 'planet', list: c.planet || [], ratio: 0.5, dir: -1, orbit: 0.25 },
        ].filter(r => r.list.length),
      };
    }
    // 运转旋转轴（世界轴）：电机课 X；谐波/RV 模型轴向是 Y。默认 X。
    this._spinAxis = new THREE.Vector3(1, 0, 0);
    if (this.spinCfg) {
      const ax = String(this.spinCfg.axis || 'x').toLowerCase();
      if (ax === 'y') this._spinAxis.set(0, 1, 0);
      else if (ax === 'z') this._spinAxis.set(0, 0, 1);
    }
    this.spinOn = false;
    this._spinAngle = 0;
    this._spinT0 = 0; // 运转起始挂钟（转角按挂钟算，与帧率无关）
    // 深度扫描：opts.scan = { projector: '红外投射窗口', irLeft: '左红外摄像头镜片', irRight: '红外摄像头镜片' }
    // 只对深度相机课生效；850nm 红外人眼不可见，演示里用暗红/品红可见光表达。
    // 光束组挂在 scene 上（不进 modelRoot，不参与拆解位移与圆盘跟随），每帧按投射窗口的
    // 世界位置重新锚定，爆炸滑杆拉开后光束跟着窗口走；关掉时整组销毁，不留残影与定时器
    // （动画由 _loop 驱动，不另起 setInterval）。
    this.scanCfg = opts.scan || null;
    this.scanOn = false;
    this._scanT0 = 0; // 扫描起始挂钟（扫动角度按挂钟算，与帧率无关）
    this._scanGroup = null;
    this._scanParts = null; // { sweep, cone, cone2, glow, dots, dotGeo, dotBase, light, anchors }
    this._scanAnchor = null; // 投射窗口 mesh（每帧取其世界位置当锚点）
    // 爆炸位移加成 / 爆炸翻面：opts.explodeBoost（米）/ opts.explodeFlip（弧度），
    // key 为零件名或父组名（去 G\d+ 前缀后，如“驱动功率板”）；flip 默认从 f=0 开始，
    // opts.explodeFlipStart 可推迟翻面起始（0~1），避免翻面中途板边撞上后盖。
    // 爆炸锁定：opts.explodeLock（名字/组名数组）里的零件共用同一个爆炸位移，
    // 整组刚性平移，元件不从板子上散开（见 _storeUnitBases 末尾）。
    this.explodeBoost = opts.explodeBoost || {};
    this.explodeFlip = opts.explodeFlip || {};
    this.explodeFlipStart = (opts.explodeFlipStart === undefined) ? 0 : opts.explodeFlipStart;
    this.explodeLock = opts.explodeLock || [];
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

  // 设置页改高亮色：换色并立即重涂当前选中件（悬停琥珀色不动）
  setHighlightColor(hex) {
    const v = Viewer.parseHex(hex);
    if (v === null) return;
    this.hlColor = v;
    if (this.selected) this._applyHighlight(this.selected, 0.9);
  }

  // 设置页切换高亮样式：当前已选中零件立即按新样式重绘
  setHighlightStyle(style) {
    const s = style === 'glow' ? 'glow' : 'outline';
    if (s === this.hlStyle) return;
    this.hlStyle = s;
    if (this.selected) { this._clearHighlight(this.selected); this._applyHighlight(this.selected, 0.9); }
  }

  // ---- 电机运转动画：转子真的转起来 ----
  // 世界旋转 → 局部四元数：parentQuat⁻¹ × R × parentQuat（父级无旋转时等于 R 本身）。
  // 本模型 GLB 里所有节点都没有 rotation 字段，父级四元数恒为单位阵，但按通用公式写，
  // 换模型也不至于转错轴。
  _toLocalQuat(u, qWorld, out) {
    out.copy(u.parentQuat).invert().multiply(qWorld).multiply(u.parentQuat);
    return out;
  }

  // 组合朝向：爆炸翻面（绕世界 Y，角度 = flip × 翻面进度）× 运转自转（绕 spin 轴，角度 = _spinAngle × ratio × dir）× 原始朝向。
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
    if (this.spinOn && u.spinRole && u.spinSlide == null) {
      const a = this._spinAngle;
      const sa = a * u.spinRatio * u.spinDir;
      this._tmpQ2.setFromAxisAngle(this._spinAxis, sa);
      q.multiply(this._toLocalQuat(u, this._tmpQ2, this._tmpQ3));
    }
    u.obj.quaternion.copy(q).multiply(u.baseQuat);
  }

  // 带 orbit 的角色：几何中心绕 spin 轴按 angle × orbit 公转，自转角 angle × ratio × dir。
  // （电机行星轮：公转 +a/4、自转 -a/2；RV 曲柄轴：公转 +a/33、自转 -23a/33；摆线轮：公转 -23a/33、自转 +a/33。）
  // 中心按 +a/4 公转，mesh 原点 = 公转后中心 − 当前总朝向 × 中心偏移；
  // 位置在世界坐标下算完再换回局部坐标。朝向见 _applyUnitQuat。
  _applyPlanetPos(u) {
    const a = this._spinAngle;
    // 未公转的 mesh 原点世界坐标（含拆解位移）
    const wp = this._tmpV1.copy(u.parentPos).add(this._tmpV2.copy(u._pos0).applyQuaternion(u.parentQuat));
    // 未公转的几何中心世界坐标（只用原始朝向，不含自转）
    const cw = this._tmpV3.copy(wp).add(this._tmpV4.copy(u.orbitC).applyQuaternion(this._tmpQ1.copy(u.parentQuat).multiply(u.baseQuat)));
    // 中心按 a × orbit 公转
    cw.applyAxisAngle(this._spinAxis, a * u.spinOrbit);
    // 当前总朝向 = RotAxis(a × ratio × dir) × parentQuat × baseQuat（与 _applyUnitQuat 一致）
    this._tmpQ2.setFromAxisAngle(this._spinAxis, a * u.spinRatio * u.spinDir);
    this._tmpQ3.copy(u.parentQuat).multiply(u.baseQuat);
    this._tmpQ2.multiply(this._tmpQ3);
    const off = this._tmpV4.copy(u.orbitC).applyQuaternion(this._tmpQ2);
    const pw = cw.sub(off);
    u.obj.position.copy(pw.sub(u.parentPos)).applyQuaternion(this._tmpQ1.copy(u.parentQuat).invert());
  }

  // 带 slide 的角色：不旋转，沿 spin 轴方向平移，位移按三角波往复。
  // phase = (angle × slide) mod (2 × range)，offset = phase < range ? phase − range/2 : 3 × range/2 − phase，
  // 以装配位置为中心 ±range/2 往复。位置以 _pos0（含爆炸位移后的基准位置）为基准，
  // 沿世界 spin 轴换算到局部坐标（与 _applyPlanetPos 同一套世界→局部换算写法）。
  _applySlidePos(u) {
    const a = this._spinAngle;
    const range = u.spinSlideRange || 0;
    const slide = u.spinSlide || 0;
    if (!range || !slide) return;
    const two = 2 * range;
    let phase = (a * slide) % two;
    if (phase < 0) phase += two;
    const offset = phase < range ? phase - range / 2 : 3 * range / 2 - phase;
    const wp = this._tmpV1.copy(u.parentPos).add(this._tmpV2.copy(u._pos0).applyQuaternion(u.parentQuat));
    wp.addScaledVector(this._spinAxis, offset);
    u.obj.position.copy(wp.sub(u.parentPos)).applyQuaternion(this._tmpQ1.copy(u.parentQuat).invert());
  }

  // 运转开关：点一下转起来，再点停下并恢复原位（位置与朝向都回装配态）。
  // 没有 spin 配置的课程返回 false（按钮只在配了 spin 的课堂上显示）。
  setSpin(on) {
    if (!this.spinCfg) return false;
    on = !!on;
    if (on === this.spinOn) return this.spinOn;
    this.spinOn = on;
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

  // ---- 深度扫描：红外投射器向前打出激光扇面 + 光点阵列 ----
  // 锚点按名在模型里找（名字归一化比对，兼容 GLTFLoader 的下划线化）；
  // 找不到投射窗口时返回 false（按钮不生效），不在场景里凭空猜位置。
  _findScanMesh(name) {
    if (!this.modelRoot || !name) return null;
    const norm = (s) => (s || '').replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '');
    const want = norm(name);
    let hit = null;
    this.modelRoot.traverse((o) => { if (!hit && o.isMesh && norm(o.name) === want) hit = o; });
    return hit;
  }

  // 扫描开关：点一下开、再点停；模型还没加载完时先记态，_setModel 里补建光束组。
  // 没有 scan 配置的课程返回 false（按钮只在配了 scan 的课堂上显示）。
  setScan(on) {
    if (!this.scanCfg) return false;
    on = !!on;
    if (on === this.scanOn) return this.scanOn;
    this.scanOn = on;
    if (on) {
      this._scanT0 = performance.now();
      if (this.modelRoot && !this._buildScanGroup()) {
        this.scanOn = false;
        this._scanT0 = 0;
        return false;
      }
    } else {
      this._scanT0 = 0;
      this._destroyScanGroup();
    }
    return this.scanOn;
  }

  // 建光束组（只在开启时建）：投射窗口发出的主扇面 + 左右红外窗口的细光束 +
  // 前方光点阵列 + 扫动亮面 + 窗口辉光。全部用 MeshBasicMaterial/PointsMaterial
  //（加色混合、不写深度），不打实时阴影，帧成本可忽略；raycast 置空，不拦截点选。
  _buildScanGroup() {
    this._destroyScanGroup();
    const anchor = this._findScanMesh(this.scanCfg.projector);
    if (!anchor) {
      window.__viewerError = 'scan: projector window not found: ' + this.scanCfg.projector;
      return false;
    }
    this._scanAnchor = anchor;
    const grp = new THREE.Group();
    grp.name = '__scan_group';
    const noRay = (o) => { o.raycast = () => {}; };
    const beamMat = (color, opacity) => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    // 主扇面：从窗口向前张开的锥（850nm 红外演示色：深品红），长 0.16m，
    // 张角约 ±19°，盖住前方扫描面；内层再套一个更亮的小锥，中心亮、边缘淡。
    const coneGeo = new THREE.CylinderGeometry(0.004, 0.055, 0.16, 32, 1, true);
    const cone = new THREE.Mesh(coneGeo, beamMat(0xe0104f, 0.10));
    cone.rotation.x = -Math.PI / 2; // 圆柱轴 Y → -Z：顶端（细，r=0.004）落到窗口 z=0，底端（粗）到远端 z=0.16
    cone.position.z = 0.08;
    cone.renderOrder = 5; noRay(cone);
    const cone2Geo = new THREE.CylinderGeometry(0.003, 0.028, 0.16, 24, 1, true);
    const cone2 = new THREE.Mesh(cone2Geo, beamMat(0xff2a6d, 0.16));
    cone2.rotation.x = -Math.PI / 2;
    cone2.position.z = 0.08;
    cone2.renderOrder = 6; noRay(cone2);
    // 扫动亮面：竖直亮面绕窗口处的垂直轴左右摆动（±28°），扫过扇面，
    // 像一束激光在来回扫；亮面本身半透明，扫到哪里哪里亮。
    const sweepPivot = new THREE.Group();
    // 窄缝亮面（0.018m 宽）：扫过扇面时像一道激光线；之前 0.10m 宽的整面
    // 正对相机时像一块粉色大板子，不像扫描线。
    const sweepGeo = new THREE.PlaneGeometry(0.018, 0.10);
    const sweep = new THREE.Mesh(sweepGeo, beamMat(0xff5c8a, 0.45));
    sweep.position.set(0, 0, 0.10);
    sweep.renderOrder = 7; noRay(sweep);
    sweepPivot.add(sweep);
    // 光点阵列：前方 0.13m 处 16×11 的点阵（结构光投射的光斑），
    // 每个点的亮度由它到扫动亮面的距离决定——亮面扫过，点阵跟着亮起来。
    const cols = 16, rows = 11, dotZ = 0.13;
    const dotPos = new Float32Array(cols * rows * 3);
    const dotCol = new Float32Array(cols * rows * 3);
    const dotBase = new Float32Array(cols * rows); // 每点 x 坐标（算到扫面的距离用）
    let k = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = (c / (cols - 1) - 0.5) * 0.10;
        const y = (r / (rows - 1) - 0.5) * 0.07;
        dotPos[k * 3] = x; dotPos[k * 3 + 1] = y; dotPos[k * 3 + 2] = dotZ;
        dotBase[k] = x;
        k++;
      }
    }
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute('position', new THREE.BufferAttribute(dotPos, 3));
    dotGeo.setAttribute('color', new THREE.BufferAttribute(dotCol, 3));
    // 圆点贴图：PointsMaterial 默认是方点，用 Canvas 画一张径向渐变的圆点，
    // 光斑看起来才是圆的激光点（不贴图时是一片方形像素）。
    const dotTex = (() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const ctx = cv.getContext('2d');
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.4, 'rgba(255,255,255,0.9)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(cv);
      return tex;
    })();
    const dotMat = new THREE.PointsMaterial({
      size: 0.0032, map: dotTex, vertexColors: true, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    });
    const dots = new THREE.Points(dotGeo, dotMat);
    dots.renderOrder = 8; noRay(dots);
    // 窗口辉光：贴在投射窗口前 0.5mm 的亮盘，窗口本身"亮起来"，带呼吸脉动。
    const glowGeo = new THREE.CircleGeometry(0.0036, 24);
    const glow = new THREE.Mesh(glowGeo, beamMat(0xff4d7e, 0.7));
    glow.position.z = 0.0006;
    glow.renderOrder = 6; noRay(glow);
    // 左右红外窗口的细光束（比主扇面暗得多）：用户要"每个摄像头的深度探测仪"
    // 都有激光感；物理上只有投射器发光，两侧只是淡淡的示意束，略向中心收拢。
    const sideBeams = [];
    const q = new THREE.Quaternion();
    this.modelRoot.getWorldQuaternion(q);
    const qInv = q.clone().invert();
    const projW = new THREE.Vector3();
    anchor.getWorldPosition(projW);
    for (const key of ['irLeft', 'irRight']) {
      const m = this._findScanMesh(this.scanCfg[key]);
      if (!m) continue;
      const w = new THREE.Vector3();
      m.getWorldPosition(w);
      // 窗口相对投射器的偏移（换到模型局部帧，组坐标用它）
      const off = w.clone().sub(projW).applyQuaternion(qInv);
      const beamGeo = new THREE.CylinderGeometry(0.0011, 0.0016, 0.16, 10, 1, true);
      const beam = new THREE.Mesh(beamGeo, beamMat(0xd81b60, 0.22));
      beam.rotation.x = -Math.PI / 2; // 细端在窗口、粗端在远端（同主扇面）
      beam.position.z = 0.08;
      beam.renderOrder = 5; noRay(beam);
      // 细束从窗口出发、略向中心收拢：绕 Y 转小角（左窗向右偏、右窗向左偏）。
      // 注意 rotation.y 直接写在圆柱上无效（圆柱轴就是 Y，等于绕自身轴转），
      // 必须包一层 pivot 再转 Y。
      const pivot = new THREE.Group();
      pivot.position.set(off.x, off.y, off.z);
      pivot.rotation.y = off.x < 0 ? 0.06 : -0.06;
      pivot.add(beam);
      sideBeams.push(beam);
      grp.add(pivot);
    }
    // 红外辉光灯：窗口前一点品红点光源，照亮前壳一圈（强度低、距离短，不影响性能）。
    const light = new THREE.PointLight(0xff2a55, 0.35, 0.35, 2);
    light.position.set(0, 0, 0.02);
    grp.add(cone, cone2, sweepPivot, dots, glow, light);
    grp.traverse(noRay);
    this.scene.add(grp);
    this._scanGroup = grp;
    this._scanParts = { sweepPivot, sweep, cone, cone2, glow, dots, dotGeo, dotBase, light, sideBeams };
    this._updateScan(performance.now());
    return true;
  }

  // 每帧：锚点跟投射窗口的世界位置走（爆炸也跟得上），扫面按挂钟摆动，
  // 点阵亮度跟着扫面位置走，扇面与辉光轻微呼吸。
  _updateScan(now) {
    const grp = this._scanGroup, p = this._scanParts;
    if (!grp || !p || !this._scanAnchor) return;
    // 锚点零件被隔离隐藏时，光束也藏起来（不悬空）
    let vis = this._scanAnchor.visible;
    let o = this._scanAnchor.parent;
    while (vis && o && o !== this.scene) { vis = o.visible !== false; o = o.parent; }
    grp.visible = vis;
    if (!vis) return;
    const anchorW = this._tmpV1;
    this._scanAnchor.getWorldPosition(anchorW);
    grp.position.copy(anchorW);
    // 朝向：模型根节点的世界朝向（本模型无旋转，即 +Z 朝前）；窗口法线即 +Z。
    if (this.modelRoot) this.modelRoot.getWorldQuaternion(grp.quaternion);
    // 锚点贴在窗口表面外 0.5mm，免得锥底扎进壳里
    grp.translateZ(0.0005);
    const t = (now - (this._scanT0 || now)) / 1000;
    const sweepX = Math.sin(t * 1.4) * 0.042; // 扫面中心 x（米），±42mm
    p.sweepPivot.rotation.y = Math.asin(Math.max(-1, Math.min(1, sweepX / 0.10)));
    const breathe = 0.5 + 0.5 * Math.sin(t * 3.0);
    p.cone.material.opacity = 0.08 + 0.04 * breathe;
    p.cone2.material.opacity = 0.13 + 0.06 * breathe;
    p.sweep.material.opacity = 0.35 + 0.20 * breathe;
    p.glow.material.opacity = 0.55 + 0.35 * breathe;
    // 点阵：离扫面越近越亮（高斯 falloff，σ≈12mm），扫面扫过就亮起一排
    const col = p.dotGeo.attributes.color;
    const arr = col.array;
    const base = p.dotBase;
    for (let i = 0; i < base.length; i++) {
      const d = (base[i] - sweepX) / 0.012;
      const b = 0.18 + 0.82 * Math.exp(-d * d);
      arr[i * 3] = b; arr[i * 3 + 1] = b * 0.25; arr[i * 3 + 2] = b * 0.45;
    }
    col.needsUpdate = true;
  }

  // 关掉：整组从场景移除、几何与材质全部释放，不留残影与定时器。
  _destroyScanGroup() {
    if (!this._scanGroup) { this._scanParts = null; this._scanAnchor = null; return; }
    this._scanGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); }
      }
    });
    if (this._scanGroup.parent) this._scanGroup.parent.remove(this._scanGroup);
    this._scanGroup = null;
    this._scanParts = null;
    this._scanAnchor = null;
  }
  // 零件清单点选：只显示该零件，并把相机平滑移动到零件包围盒正前方居中框满。
  // 旧版只隐藏其他零件、相机不动——内六角螺丝这类小件在整机画幅里只有几个像素，
  // 用户 2026-12-28 反馈“点完根本看不到”。现在按零件尺寸算距离放大到占满视图，
  // 相机目标点对准包围盒中心，零件位于画面正中央。
  isolateUnit(unit) {
    this.isolated = unit || null;
    for (const u of this.units) u.obj.visible = !unit || u === unit;
    if (this.disc) this.disc.visible = !unit; // 隔离小件时地面圆盘会糊满背景，藏起来
    this._updateDisc();
    if (unit) this._focusUnit(unit);
  }
  // 恢复全部显示；restoreCamera=true（点「显示全部零件」/再点同一芯片）时相机
  // 平滑回到整机画幅。resetView 自己摆相机，传 false 并取消进行中的相机动画。
  showAllUnits(restoreCamera = true) {
    const wasIsolated = Boolean(this.isolated);
    this.isolated = null;
    for (const u of this.units) u.obj.visible = true;
    if (this.disc) this.disc.visible = true;
    this._updateDisc();
    if (!restoreCamera) { this._camAnim = null; return; }
    if (wasIsolated) this._frameWholeModel();
  }
  // 相机平滑移动到 (toPos, toTarget)，650ms 缓入缓出；用户一拖动画布即取消（_bindPointer）。
  _animateCamera(toPos, toTarget) {
    this._camAnim = {
      t0: performance.now(), dur: 650,
      fromPos: this.camera.position.clone(), toPos: toPos.clone(),
      fromTarget: this.controls.target.clone(), toTarget: toTarget.clone(),
    };
  }
  _focusUnit(unit) {
    if (!unit || !unit.obj) return;
    unit.obj.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(unit.obj);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, (this.modelSize || 1) * 0.002);
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * (this.camera.aspect || 1));
    // 包围球完整进画幅的距离，留 12% 边距；竖屏（手机）按水平视角算，不裁切
    const dist = radius / Math.sin(Math.min(vFov, hFov) / 2) * 1.12;
    // 沿当前视线方向靠近（不突然换角度）；方向退化时用默认斜视角
    let dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-10) dir.set(0.75, 0.5, 0.85);
    dir.normalize();
    // 整机 minDistance 会把小件特写顶回去、near 平面会裁掉贴脸的小件，都按特写距离放宽
    this.controls.minDistance = Math.min((this.modelSize || 1) * 0.35, dist * 0.35);
    this.camera.near = Math.max(dist / 200, 1e-6);
    this.camera.far = Math.max(100, dist * 50);
    this.camera.updateProjectionMatrix();
    this._animateCamera(center.clone().addScaledVector(dir, dist), center);
  }
  _frameWholeModel() {
    const want = (this.fitDistance || (this.modelSize || 1) * 2.1) * (1 + 0.8 * (this.explodeFactor || 0));
    let dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-10) dir.set(0.75, 0.5, 0.85);
    dir.normalize();
    this.controls.minDistance = (this.modelSize || 1) * 0.35;
    this.camera.near = 0.01;
    this.camera.far = 100;
    this.camera.updateProjectionMatrix();
    this._animateCamera(dir.multiplyScalar(want), new THREE.Vector3(0, 0, 0));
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
    el.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; this._dragging = true; this._camAnim = null; this._clearHover(); });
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

    // 相机适配（换模型时清隔离态与特写放宽的相机参数）
    this.isolated = null;
    this._camAnim = null;
    if (this.disc) this.disc.visible = true;
    this.camera.near = 0.01;
    this.camera.far = 100;
    this.camera.updateProjectionMatrix();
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

    // 零件列表回调
    if (this.opts.onParts) this.opts.onParts(this.units.map(u => u.name));
    // 扫描开着时点了"重新加载"（或加载前就点了扫描）：模型换了，锚点重建
    if (this.scanOn) this._buildScanGroup();
    this._fitStage();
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
      u._pos0 = u.base.clone(); // 未公转的基准位置（base + 拆解位移 + 夹爪偏移），行星轮公转以此为基准；加载时即 base（旧写法是零向量，base 非零的模型首次运转会整体偏移——行星对比模型）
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
      u.spinRatio = 1;
      u.spinDir = 1;
      u.spinOrbit = null;
      u.spinSlide = null;
      u.spinSlideRange = null;
      if (this.spinCfg) {
        const roles = this.spinCfg.roles || [];
        for (let i = 0; i < roles.length; i++) {
          const r = roles[i];
          if (r && r.list && matchList(r.list, u.name, u.group)) {
            u.spinRole = r.name || ('role' + i);
            u.spinRatio = (r.ratio === undefined ? 1 : r.ratio);
            u.spinDir = (r.dir === undefined ? 1 : r.dir);
            u.spinOrbit = (r.orbit === undefined || r.orbit === null) ? null : r.orbit;
            u.spinSlide = (r.slide === undefined || r.slide === null) ? null : r.slide;
            u.spinSlideRange = (r.slideRange === undefined || r.slideRange === null) ? null : r.slideRange;
            break;
          }
        }
      }
    }
    // 爆炸锁定：名字/组名在 explodeLock 里的零件共用同一个爆炸位移（方向+距离），
    // 整组刚性平移，元件不从板子上散开。参考位移取组里第一个“印制电路板”
    // 单元（板片本身），没有就取组里第一个单元。方向按各自父级换算回局部帧
    // （板片子 mesh 的父组与元件的父组不同，localDir 不能直接抄）。
    if (this.explodeLock && this.explodeLock.length) {
      const members = this.units.filter(u => matchList(this.explodeLock, u.name, u.group));
      if (members.length >= 2) {
        const ref = members.find(u => stripDup(u.name).indexOf('印制电路板') === 0) || members[0];
        for (const u of members) {
          if (u === ref) continue;
          u.dir.copy(ref.dir);
          u.dist = ref.dist;
          u.boost = ref.boost;
          u.localDir.copy(u.dir).applyQuaternion(u.parentQuat.clone().invert());
        }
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

  selectUnit(unit, opts = {}) {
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
    // 取消旧高亮
    if (this.selected) {
      const old = this.selected;
      this._clearHighlight(old);
    }
    this.selected = unit;
    // 隔离查看时不高亮（用户 2026-12-29：别高亮，显示渲染原色；高亮会把零件洗成白色）
    if (unit && opts.highlight !== false) this._applyHighlight(unit, 0.9);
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
      if (this.spinOn && u.spinOrbit != null) this._applyPlanetPos(u);
    }
  }

  setExplode(f) {
    this.explodeFactor = f;
    // 每个零件按它离模型中心的远近散开（离中心越远移得越远）：
    // 之前是所有零件移同样的距离，同侧零件的相对位置不变，
    // 所以整台电机只裂成前后两块。现在 19 组会沿轴向一节节散开。
    this._applyUnitPositions();
    // 隔离态下零件位置随爆炸滑杆变：相机重新对准该零件居中框满，
    // 不能走下面整机 fitDistance 的拉远逻辑（会把特写拽回整机画幅）。
    if (this.isolated) {
      this._focusUnit(this.isolated);
      this._updateDisc();
      return;
    }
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
    // 复位视角同时恢复全部显示（零件清单隔离态也一起解除）；相机这里直接摆，
    // 不走 showAllUnits 的平滑恢复动画，并还原特写时放宽的 minDistance/near/far
    this.showAllUnits(false);
    this.controls.minDistance = (this.modelSize || 1) * 0.35;
    this.camera.near = 0.01;
    this.camera.far = 100;
    this.camera.updateProjectionMatrix();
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
    const thumbAngles = [0.25, 0.3]; // 拇指两节卷曲角（第 5 轮）：卷曲是把指尖往掌面法向（+Z）抬，
    // 总卷曲 0.55 rad 时指尖刚好贴住四指前表面（球心 z≈0.038，四指前表面 0.030 + 球半径 0.008）；
    // 之前 [0.6, 0.8] 合计 1.4 rad 把指尖顶到 z≈0.053、悬在四指前方 20mm，侧面看是浮着的。
    // 卷曲只负责"贴上四指"，横过四指靠下面的对掌摆动，别用卷曲去够位置。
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
      if (f.name === '拇指' && pivots.length) {
        // 拇指根部对掌摆动：握拳时拇指先横过掌心、再卷曲压住四指。
        // 之前只有两节卷曲、根部不动，拇指原地卷曲会穿进掌心/四指。
        // 摆动轴 = 掌面法向（绕 Z 把拇指从 45° 外展位摆到与四指平行）；
        // 与近节卷曲合成一条记录（setGrasp 里先卷曲、再摆动），不新增场景节点，
        // 所以零件清单的单元数不受影响。
        // 第 5 轮：-0.8 rad 只把拇指从 45° 摆到约 0°（指向四指根部），指尖还停在掌面右上角；
        // -1.2 rad（约 -69°）摆到约 -24°，指尖落在食指/中指分界、x 盖住四指中段，
        // 与卷曲 [0.25, 0.3] 合成：球心 (-0.0008, -0.0044, 0.0384)，贴住四指正面。
        this.graspPivots.push({ pivot: pivots[0].pivot, axis: PALM_NORMAL.clone(), angle: -1.2 });
      }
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
    // 对掌座（拇指根部的波纹管罩）是固定在掌上的刚性件，不跟拇指摆动；
    // 抓握时它还竖在原地（45° 朝外上方），从正面看像一根没动的拇指——
    // 第 5 轮查实线上"拇指竖在掌顶、球在最上方手指上方"就是它，不是拇指本身
    // （拇指两节在旧参数下其实已经下来了，只是被它挡住了）。
    // 所以抓握时和腱绳一样藏起来，松开再显示；GLB 不动，零件数不受影响。
    const oppBase = byName['拇指对掌座'];
    if (oppBase) this.graspHidden.push(oppBase);
  }

  setGrasp(v) {
    // 同一 pivot 可能有多条记录（如拇指近节：卷曲 + 根部对掌摆动），
    // 按压入顺序 premultiply 合成：后压入的摆动在外层，先卷曲、再整体摆动。
    const composed = new Map();
    for (const g of this.graspPivots) {
      const eq = new THREE.Quaternion().setFromAxisAngle(g.axis, g.angle * v);
      const cur = composed.get(g.pivot);
      if (cur) cur.premultiply(eq);
      else composed.set(g.pivot, eq);
    }
    for (const [pivot, q] of composed) pivot.quaternion.copy(q);
    // 腱绳是通长细杆，卷起来没法跟着弯，抓握一开始就藏起来（它在真手里藏在指肚内侧）
    for (const t of this.graspTendons) t.visible = v < 0.02;
    // 对掌座波纹管罩同理：它是固定在掌上的，抓握时藏起来，松开再显示
    for (const o of this.graspHidden) o.visible = v < 0.02;
    // 卷曲会改变零件包围盒下沿，圆盘跟随（拆解态下尤其要跟住）
    this._updateDisc();
  }

  _fitStage() { this._resize(); }

  _loop() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._loop());
    this.controls.update();
    // 相机平滑移动（零件隔离聚焦/恢复整机）：挂钟进度，缓入缓出；
    // 目标点对准零件包围盒中心，零件始终居中。用户拖动会取消（_bindPointer）。
    if (this._camAnim) {
      const a = this._camAnim;
      const p = Math.min(1, (performance.now() - a.t0) / a.dur);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      this.camera.position.lerpVectors(a.fromPos, a.toPos, e);
      this.controls.target.lerpVectors(a.fromTarget, a.toTarget, e);
      this.camera.lookAt(this.controls.target);
      if (p >= 1) this._camAnim = null;
    }
    // 电机运转：转角按挂钟时间算（_spinT0 起算），与帧率无关。
    // 之前按帧累加 dt 且 dt 上限 0.05s：帧率一低（如 headless/切后台后节流）转速就按比例变慢，
    // 甚至 2.5 秒内一帧不跑、角度完全不动——这就是线上“点了运转却看不见转”的根因。
    // 挂钟算法下转角永远是“该转到的角度”，帧率只影响画面流畅度，不影响转速。
    if (this.spinOn && this.spinCfg) {
      this._spinAngle = ((performance.now() - (this._spinT0 || performance.now())) / 1000) * (this.spinCfg.speed || 2.094);
      for (const u of this.units) {
        if (!u.spinRole) continue;
        this._applyUnitQuat(u);
        if (u.spinSlide != null) this._applySlidePos(u);
        else if (u.spinOrbit != null) this._applyPlanetPos(u);
      }
    }
    // 深度扫描：扫面/点阵/呼吸按挂钟走，与帧率无关
    if (this.scanOn && this._scanGroup) this._updateScan(performance.now());
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.spinOn = false; // 停掉电机运转动画（渲染循环随 disposed 一起停）
    this.scanOn = false; // 停掉深度扫描并销毁光束组
    this._destroyScanGroup();
    // 清掉所有轮廓线对象（几何与材质随之释放），不许泄漏
    if (this.modelRoot) this.modelRoot.traverse((o) => { if (o.isMesh) this._removeOutline(o); });
    if (this._ro) this._ro.disconnect();
    if (this.tooltip && this.tooltip.parentNode) this.tooltip.parentNode.removeChild(this.tooltip);
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
  }
}
