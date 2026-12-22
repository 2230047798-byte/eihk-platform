// 三维课堂 · Three.js GLB 查看器（本地 vendor，无 CDN 依赖）
// 功能：旋转 / 缩放 / 平移 / 一键拆解 / 零件点选高亮 / 自动旋转 / 视角复位 / 灵巧手抓握
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const PALM_NORMAL = new THREE.Vector3(0, 0, 1);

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
    // 点选高亮色：默认墨绿，可在设置里切换（opts.hlColor 传入 '#RRGGBB'）
    this.hlColor = Viewer.parseHex(opts.hlColor) || 0x1a5c46;
    this.discBaseY = null;
    this.disposed = false;
    this._buildStage();
  }

  // '#RRGGBB' -> 整数色值；非法返回 null
  static parseHex(hex) {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || '').trim());
    return m ? parseInt(m[1], 16) : null;
  }

  // 设置页改高亮色：换色并立即重涂当前选中件（悬停琥珀色不动）
  setHighlightColor(hex) {
    const v = Viewer.parseHex(hex);
    if (v === null) return;
    this.hlColor = v;
    if (this.selected) {
      this.selected.obj.traverse((o) => {
        if (o.isMesh && o.material && o.material.emissive) {
          o.material.emissive.setHex(v);
          o.material.emissiveIntensity = 0.9;
        }
      });
    }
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

  load(url) {
    const loading = this.container.querySelector('.viewer-loading');
    const bar = loading ? loading.querySelector('.bar i') : null;
    const label = loading ? loading.querySelector('.load-label') : null;
    return new Promise((resolve, reject) => {
      new GLTFLoader().load(url, (gltf) => {
        try {
          if (this.disposed) { window.__viewerError = 'onLoad after dispose'; return; }
          this._setModel(gltf.scene);
        } catch (e) {
          window.__viewerError = 'setModel: ' + (e && e.message) + ' | ' + (e && e.stack || '').split('\n').slice(0, 3).join(' / ');
          if (loading) loading.innerHTML = '<p>模型解析失败：' + (e && e.message) + '</p>';
          reject(e);
          return;
        }
        if (loading) loading.style.display = 'none';
        resolve(gltf);
      }, (xhr) => {
        if (xhr.total > 0 && bar) bar.style.width = Math.round(xhr.loaded / xhr.total * 100) + '%';
        if (label && xhr.total > 0) label.textContent = '模型加载中 ' + Math.round(xhr.loaded / xhr.total * 100) + '%';
      }, (err) => {
        window.__viewerError = 'load error: ' + String(err && err.message || err);
        if (loading) loading.innerHTML = '<p>模型加载失败，请检查网络或刷新页面。</p><p style="font-size:12px;opacity:.7">' + String(err && err.message || err) + '</p>';
        reject(err);
      });
    });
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

    // 零件列表回调
    if (this.opts.onParts) this.opts.onParts(this.units.map(u => u.name));
    this._fitStage();
  }

  _collectUnits(scene) {
    // 注意：GLTFLoader 会把节点名里的空格/点号清理成下划线
    // （"G01 后盖紧固螺钉" -> "G01_后盖紧固螺钉"），所以前缀用 [_ ] 匹配；
    // 展示时再把下划线还原为空格。
    const disp = (n) => (n || '零件').replace(/^G\d+[_\s]+/, '').replace(/_/g, ' ');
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
      u.gripOffset = new THREE.Vector3(); // 夹爪开合偏移，默认零，与拆解位移叠加
      const b = new THREE.Box3().setFromObject(u.obj);
      const c = b.getCenter(new THREE.Vector3());
      const dir = c.clone().sub(center);
      u.dist = dir.length();
      if (dir.lengthSq() < 1e-8) dir.set(0, 1, 0);
      u.dir = dir.normalize();
      // 局部方向：父级若有旋转要换算
      const pq = new THREE.Quaternion();
      if (u.obj.parent) u.obj.parent.getWorldQuaternion(pq);
      u.localDir = u.dir.clone().applyQuaternion(pq.invert());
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
    // 取消旧高亮
    if (this.selected) {
      this.selected.obj.traverse((o) => {
        if (o.isMesh && o.material && o.material.emissive) o.material.emissive.setHex(o.userData._em || 0x000000);
      });
    }
    this.selected = unit;
    if (unit) {
      unit.obj.traverse((o) => {
        if (o.isMesh && o.material && o.material.emissive) {
          if (o.userData._em === undefined) o.userData._em = o.material.emissive.getHex();
          o.material.emissive.setHex(this.hlColor);
          o.material.emissiveIntensity = 0.9;
        }
      });
    }
    this.onPart(unit ? unit.name : '');
  }

  // 统一应用零件位置：base + 拆解位移 + 夹爪开合偏移（三者叠加共存）
  _applyUnitPositions() {
    const f = this.explodeFactor || 0;
    for (const u of this.units) {
      const d = ((u.dist || 0) * 1.5 + this.modelSize * 0.15) * f;
      u.obj.position.copy(u.base).addScaledVector(u.localDir, d);
      if (u.gripOffset) u.obj.position.add(u.gripOffset);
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
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    if (this._ro) this._ro.disconnect();
    if (this.tooltip && this.tooltip.parentNode) this.tooltip.parentNode.removeChild(this.tooltip);
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
  }
}
