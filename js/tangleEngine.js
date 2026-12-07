import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * 90 度圓弧曲線類別（局部座標系：起點 (0,0,0) 切線 +Z，終點 (R,0,R) 切線 +X）
 */
class QuarterArcCurve extends THREE.Curve {
  constructor(radius = 1.0) {
    super();
    this.radius = radius;
  }

  getPoint(t, optionalTarget = new THREE.Vector3()) {
    const angle = t * (Math.PI / 2);
    const x = this.radius * (1 - Math.cos(angle));
    const y = 0;
    const z = this.radius * Math.sin(angle);
    return optionalTarget.set(x, y, z);
  }
}

/**
 * 建立高畫質兩端微倒角（Tapered Bevel）的 90° 彎管幾何體
 * 採用高細分（48 x 36）確保邊緣與高光完全圓滑無折角
 */
function createBeveledQuarterTube(radius = 1.0, tubeRadius = 0.27, tubularSegments = 48, radialSegments = 36) {
  const curve = new QuarterArcCurve(radius);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, tubeRadius, radialSegments, false);
  const pos = geo.attributes.position;
  const center = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  const radial = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    let scale = 1.0;
    const edge = Math.min(t, 1 - t);
    if (edge < 0.065) {
      const k = edge / 0.065;
      scale = 0.948 + 0.052 * Math.sin(k * Math.PI * 0.5);
    }

    if (scale < 0.9999) {
      curve.getPointAt(t, center);
      for (let j = 0; j <= radialSegments; j++) {
        const idx = i * (radialSegments + 1) + j;
        vertex.fromBufferAttribute(pos, idx);
        radial.subVectors(vertex, center).multiplyScalar(scale);
        vertex.copy(center).add(radial);
        pos.setXYZ(idx, vertex.x, vertex.y, vertex.z);
      }
    }
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * 解 6x6 線性系統 Ax = b
 */
function solve6x6(A, b) {
  const n = 6;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        maxRow = row;
      }
    }
    if (maxVal < 1e-10) continue;
    if (maxRow !== col) {
      const tmp = M[col];
      M[col] = M[maxRow];
      M[maxRow] = tmp;
    }
    const pivot = M[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = M[row][col] / pivot;
      for (let k = col; k <= n; k++) {
        M[row][k] -= factor * M[col][k];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) sum -= M[i][j] * x[j];
    x[i] = Math.abs(M[i][i]) > 1e-10 ? sum / M[i][i] : 0;
  }
  return x;
}

/**
 * 在 Canvas 上繪製精緻的圓形 Facebook 粉絲專頁 ICON（向量繪製，銳利且不依賴字體）
 */
function drawFacebookIcon(ctx, cx, cy, radius, circleColor, letterColor) {
  ctx.save();
  // 圓形徽章底色
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = circleColor;
  ctx.fill();

  // 經典 f 標誌
  ctx.fillStyle = letterColor;
  ctx.font = `800 ${Math.round(radius * 1.68)}px Outfit, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('f', cx + radius * 0.04, cy + radius * 0.12);
  ctx.restore();
}

/**
 * 在目標 Canvas 上繪製對應主題背景與選配的低調署名浮水印（供高畫質拍照與錄影共用）
 * @param {{ showFb?: boolean, showCopyright?: boolean }} sigOptions
 */
function drawBackdropAndWatermark(ctx, width, height, bgTheme, sigOptions = {}) {
  const showFb = sigOptions?.showFb !== false;
  const showCopyright = sigOptions?.showCopyright !== false;

  const grad = ctx.createLinearGradient(0, 0, width, height);
  if (bgTheme === 'studio') {
    grad.addColorStop(0, '#faf8f5');
    grad.addColorStop(1, '#ede7dc');
  } else if (bgTheme === 'mist') {
    grad.addColorStop(0, '#e2ebf5');
    grad.addColorStop(1, '#f4e6ec');
  } else if (bgTheme === 'glow') {
    grad.addColorStop(0, '#03050c');
    grad.addColorStop(1, '#090d1f');
  } else {
    grad.addColorStop(0, '#0b1020');
    grad.addColorStop(1, '#162040');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  return () => {
    const isLight = bgTheme === 'studio' || bgTheme === 'mist';
    const baseSize = Math.max(14, Math.round(Math.min(width, height) * 0.022));

    ctx.save();
    // 右下角極簡低調品牌標誌
    ctx.font = `700 ${baseSize}px Outfit, "Noto Sans TC", sans-serif`;
    ctx.fillStyle = isLight ? 'rgba(30, 41, 59, 0.36)' : 'rgba(248, 250, 252, 0.4)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('TangleShen3D', width - baseSize * 1.2, height - baseSize * 1.0);

    const subSize = Math.max(12, Math.round(baseSize * 0.78));
    const copyY = height - subSize * 0.9;
    const fbCenterY = showCopyright ? height - subSize * 2.55 : height - subSize * 1.35;

    // 1. 快樂鯉魚秋老虎（精緻 Facebook 圓形 ICON + 文字，不寫「FB」字樣）
    if (showFb) {
      const text = '快樂鯉魚秋老虎';
      ctx.font = `600 ${subSize}px "Noto Sans TC", Outfit, sans-serif`;
      const textW = ctx.measureText(text).width;
      const iconR = subSize * 0.56;
      const gap = subSize * 0.42;
      const totalW = iconR * 2 + gap + textW;
      const startX = (width - totalW) / 2;

      const circleColor = isLight ? 'rgba(24, 119, 242, 0.65)' : 'rgba(56, 152, 255, 0.72)';
      const letterColor = isLight ? '#faf8f5' : '#0b1020';
      drawFacebookIcon(ctx, startX + iconR, fbCenterY, iconR, circleColor, letterColor);

      ctx.fillStyle = isLight ? 'rgba(30, 41, 59, 0.48)' : 'rgba(226, 232, 240, 0.52)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, startX + iconR * 2 + gap, fbCenterY + subSize * 0.04);
    }

    // 2. Copyright 版權文字
    if (showCopyright) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = isLight ? 'rgba(71, 85, 105, 0.42)' : 'rgba(148, 163, 184, 0.44)';
      ctx.font = `500 ${Math.round(subSize * 0.88)}px Outfit, "Noto Sans TC", sans-serif`;
      ctx.fillText('Copyright © Liyuchiutiger Gongminshen', width / 2, copyY);
    }
    ctx.restore();
  };
}

/**
 * 材質主題定義
 */
export const THEMES = {
  candy: {
    name: '糖果馬卡龍',
    colors: ['#ff6b9d', '#ffb347', '#ffe066', '#6ee7b7', '#60a5fa', '#c084fc'],
    roughness: 0.22,
    metalness: 0.08,
    clearcoat: 0.88,
    clearcoatRoughness: 0.1,
    transmission: 0,
    emissiveIntensity: 0.04,
  },
  neon: {
    name: '霓虹賽博',
    colors: ['#ff007f', '#00f5d4', '#9b5de5', '#00bbf9', '#fee440', '#ff5400'],
    roughness: 0.16,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transmission: 0,
    emissiveIntensity: 0.34,
  },
  chrome: {
    name: '金屬電鍍',
    colors: ['#f472b6', '#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#fb7185'],
    roughness: 0.12,
    metalness: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transmission: 0,
    emissiveIntensity: 0.05,
  },
  pastel: {
    name: '霧面療癒',
    colors: ['#e8a598', '#f2cc8f', '#81b29a', '#8ecae6', '#bdb2ff', '#ffc8dd'],
    roughness: 0.65,
    metalness: 0.02,
    clearcoat: 0.12,
    clearcoatRoughness: 0.55,
    transmission: 0,
    emissiveIntensity: 0.02,
  },
  crystal: {
    name: '果凍琉璃',
    colors: ['#ff7eb3', '#7afcff', '#feff9c', '#b5ff9c', '#a29bfe', '#fdcb6e'],
    roughness: 0.06,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transmission: 0.6,
    emissiveIntensity: 0.07,
  },
};

/**
 * 3D Tangle 高畫質核心引擎（含夜光模式、高解析拍照、60fps 錄影）
 */
export class TangleEngine {
  constructor(container, audio, callbacks = {}) {
    this.container = container;
    this.audio = audio;
    this.onStatsChange = callbacks.onStatsChange || null;
    this.onBreathPhase = callbacks.onBreathPhase || null;
    this.onColorsChange = callbacks.onColorsChange || null;

    // 幾何與運動學參數
    this.numSegments = 18;
    this.arcRadius = 1.0;
    this.tubeRadius = 0.27;
    this.angles = [];
    this.velocities = [];
    this.targetAngles = null;

    // 狀態與模式控制
    this.currentTheme = 'candy';
    this.currentTexture = 'smooth';
    this.customColors = null;
    this.autoFlow = false;
    this.autoFlowPhase = 0;
    this.breathMode = false;
    this.breathTimer = 0;
    this.lastBreathKey = '';
    this.isOpenLoop = false;
    this.detentEnabled = true;
    this.glowMode = false;

    // DIY 單節塗色模式
    this.paintMode = false;
    this.paintColor = '#ff6b9d';

    // 錄影狀態
    this.isRecording = false;
    this.recorder = null;
    this.recordChunks = [];
    this.recordCanvas = null;
    this.recordCtx = null;
    this.recordOptions = { bgTheme: 'nebula', showFb: true, showCopyright: true };

    // 統計與節能狀態
    this.twistCount = 0;
    this.accumulatedTwist = 0;
    this.isPaused = false;

    // 互動拖曳狀態
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.draggedSegmentIndex = -1;
    this.hoveredSegmentIndex = -1;
    this.dragPlane = new THREE.Plane();
    this.lastDragPoint = new THREE.Vector3();
    this.isDraggingTangle = false;
    this.activePointerId = null;

    this._qArc = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    this._tArc = new THREE.Vector3(this.arcRadius, 0, this.arcRadius);
    this._zAxis = new THREE.Vector3(0, 0, 1);

    this.bumpMaps = {
      smooth: null,
      textured: this._createBumpTexture('textured'),
      ribbed: this._createBumpTexture('ribbed'),
    };

    this._initScene();
    this._initLights();
    this._buildTangle(this.numSegments);
    this.applyPreset('classic', true);
    this._bindEvents();

    this.clock = new THREE.Clock();
    this._animate();
  }

  _createBumpTexture(type) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 512, 512);

    if (type === 'textured') {
      const cols = 14;
      const rows = 14;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = ((c + (r % 2) * 0.5) / cols) * 512;
          const y = ((r + 0.5) / rows) * 512;
          const grad = ctx.createRadialGradient(x, y, 2, x, y, 13);
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.65, '#b2b2b2');
          grad.addColorStop(1, '#808080');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(x, y, 13, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (type === 'ribbed') {
      for (let i = -512; i < 1024; i += 28) {
        const grad = ctx.createLinearGradient(i, 0, i + 28, 28);
        grad.addColorStop(0, '#404040');
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(1, '#404040');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 15;
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 512, 512);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    tex.anisotropy = 8;
    return tex;
  }

  _initScene() {
    this.scene = new THREE.Scene();

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    this.camera.position.set(0, 4.5, 9.2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    // 提升渲染解析度上限，畫面更銳利細緻
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 26;
    // 開啟右鍵（及雙指）平面平移移動畫面
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.panSpeed = 0.85;

    // 高質感虛擬攝影棚環境反射貼圖
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x1f2640);

    const panels = [
      { pos: [0, 10, 0], rot: [Math.PI / 2, 0, 0], size: [18, 18], color: 0xffffff },
      { pos: [-10, 3, 6], look: true, size: [12, 9], color: 0xa5e3ff },
      { pos: [10, -2, -6], look: true, size: [12, 9], color: 0xffc2e2 },
      { pos: [0, 2, 12], look: true, size: [14, 6], color: 0xf8fafc },
    ];
    panels.forEach((p) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(p.size[0], p.size[1]),
        new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide })
      );
      m.position.set(...p.pos);
      if (p.rot) m.rotation.set(...p.rot);
      if (p.look) m.lookAt(0, 0, 0);
      envScene.add(m);
    });

    this.envMap = pmremGenerator.fromScene(envScene, 0.04).texture;
    this.scene.environment = this.envMap;
    pmremGenerator.dispose();

    this.tangleGroup = new THREE.Group();
    this.scene.add(this.tangleGroup);

    // 柔和陰影接收地板
    const floorGeo = new THREE.PlaneGeometry(36, 36);
    this.floorMat = new THREE.ShadowMaterial({ opacity: 0.2 });
    this.floor = new THREE.Mesh(floorGeo, this.floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -3.4;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    // 夜光模式專屬地面漫射微光板（讓夜光 Tangle 在暗夜中溫柔映照下方）
    this.glowFloorMat = new THREE.MeshStandardMaterial({
      color: 0x090d1a,
      roughness: 0.45,
      metalness: 0.1,
      transparent: true,
      opacity: 0,
    });
    this.glowFloor = new THREE.Mesh(new THREE.CircleGeometry(7.5, 48), this.glowFloorMat);
    this.glowFloor.rotation.x = -Math.PI / 2;
    this.glowFloor.position.y = -3.41;
    this.scene.add(this.glowFloor);
  }

  _initLights() {
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(this.ambientLight);

    // 2048x2048 高畫質柔和陰影主燈
    this.keyLight = new THREE.DirectionalLight(0xfff9f2, 1.85);
    this.keyLight.position.set(6, 11, 7);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 26;
    const d = 6.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.radius = 4;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.92);
    this.rimLight.position.set(-8, 5, -7);
    this.scene.add(this.rimLight);

    this.fillLight = new THREE.DirectionalLight(0xf9a8d4, 0.65);
    this.fillLight.position.set(5, -5, -6);
    this.scene.add(this.fillLight);

    // 夜光模式動態彩色點光源（照亮暗夜地板）
    this.glowLightA = new THREE.PointLight(0x00f5d4, 0, 14, 1.8);
    this.glowLightA.position.set(1.5, -1.2, 1.5);
    this.scene.add(this.glowLightA);

    this.glowLightB = new THREE.PointLight(0xff4fd8, 0, 14, 1.8);
    this.glowLightB.position.set(-1.5, -1.2, -1.5);
    this.scene.add(this.glowLightB);
  }

  /**
   * 配合背景場景與夜光模式調整燈光與陰影
   */
  setLightingMood(mood) {
    if (this.glowMode) {
      this.ambientLight.intensity = 0.14;
      this.keyLight.intensity = 0.35;
      this.rimLight.intensity = 0.35;
      this.fillLight.intensity = 0.25;
      this.floorMat.opacity = 0.08;
      this.glowFloorMat.opacity = 0.65;
      this.glowLightA.intensity = 5.5;
      this.glowLightB.intensity = 5.0;
      this.renderer.toneMappingExposure = 1.24;
      return;
    }

    this.glowFloorMat.opacity = 0;
    this.glowLightA.intensity = 0;
    this.glowLightB.intensity = 0;

    if (mood === 'light') {
      this.ambientLight.intensity = 0.74;
      this.keyLight.intensity = 1.68;
      this.rimLight.intensity = 0.75;
      this.fillLight.intensity = 0.55;
      this.floorMat.opacity = 0.11;
      this.renderer.toneMappingExposure = 1.05;
    } else {
      this.ambientLight.intensity = 0.58;
      this.keyLight.intensity = 1.85;
      this.rimLight.intensity = 0.92;
      this.fillLight.intensity = 0.65;
      this.floorMat.opacity = 0.22;
      this.renderer.toneMappingExposure = 1.12;
    }
  }

  /**
   * 切換夜光模式（蓄光螢光自發光 + 柔和外光暈殼層）
   */
  setGlowMode(enabled, currentBgMood = 'dark') {
    this.glowMode = enabled;
    const theme = THEMES[this.currentTheme];

    this.segmentMaterials.forEach((mat, i) => {
      mat.emissiveIntensity = enabled ? 1.15 : theme.emissiveIntensity;
      mat.roughness = enabled ? 0.25 : theme.roughness;
      mat.needsUpdate = true;

      if (this.glowShells[i]) {
        this.glowShells[i].visible = enabled;
      }
    });

    this.setLightingMood(currentBgMood);
  }

  _buildTangle(count) {
    while (this.tangleGroup.children.length > 0) {
      this.tangleGroup.remove(this.tangleGroup.children[0]);
    }

    this.numSegments = count;
    this.angles = new Array(count).fill(0);
    this.velocities = new Array(count).fill(0);
    this.segmentMeshes = [];
    this.segmentGroups = [];
    this.segmentMaterials = [];
    this.glowShells = [];
    this.glowShellMaterials = [];

    // 高畫質微倒角 90° 彎管幾何體（48x36 高細分）
    const tubeGeo = createBeveledQuarterTube(this.arcRadius, this.tubeRadius, 48, 36);
    const capGeo = new THREE.SphereGeometry(this.tubeRadius * 0.948, 24, 18);
    // 夜光模式專屬柔和外光暈殼層
    const haloGeo = createBeveledQuarterTube(this.arcRadius, this.tubeRadius * 1.18, 24, 18);

    const theme = THEMES[this.currentTheme];

    for (let i = 0; i < count; i++) {
      const segGroup = new THREE.Group();
      const colorHex =
        this.customColors && this.customColors[i]
          ? this.customColors[i]
          : theme.colors[i % theme.colors.length];

      const mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(colorHex),
        emissive: new THREE.Color(colorHex),
        emissiveIntensity: this.glowMode ? 1.15 : theme.emissiveIntensity,
        roughness: this.glowMode ? 0.25 : theme.roughness,
        metalness: theme.metalness,
        clearcoat: theme.clearcoat,
        clearcoatRoughness: theme.clearcoatRoughness,
        transmission: theme.transmission,
        thickness: 0.85,
        ior: 1.45,
        bumpMap: this.bumpMaps[this.currentTexture],
        bumpScale: this.currentTexture === 'smooth' ? 0 : 0.024,
      });

      const tubeMesh = new THREE.Mesh(tubeGeo, mat);
      tubeMesh.castShadow = true;
      tubeMesh.receiveShadow = true;
      tubeMesh.userData.segmentIndex = i;
      segGroup.add(tubeMesh);

      const capStart = new THREE.Mesh(capGeo, mat);
      capStart.userData.segmentIndex = i;
      segGroup.add(capStart);

      const capEnd = new THREE.Mesh(capGeo, mat);
      capEnd.position.set(this.arcRadius, 0, this.arcRadius);
      capEnd.userData.segmentIndex = i;
      segGroup.add(capEnd);

      // 夜光模式柔和疊加外光暈（Additive Blending）
      const haloMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.BackSide,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.visible = this.glowMode;
      segGroup.add(haloMesh);

      this.tangleGroup.add(segGroup);
      this.segmentGroups.push(segGroup);
      this.segmentMeshes.push(tubeMesh);
      this.segmentMaterials.push(mat);
      this.glowShells.push(haloMesh);
      this.glowShellMaterials.push(haloMat);
    }

    if (this.camera) {
      const idealDist = this._getIdealCameraDistance();
      const dir = this.camera.position.clone().normalize();
      this.camera.position.copy(dir.multiplyScalar(idealDist));
    }
  }

  setSegmentCount(count, keepCustom = false) {
    if (count === this.numSegments) return;
    if (!keepCustom) this.customColors = null;
    this._buildTangle(count);
    this.applyPreset('classic', false);
    this.audio?.playMorphChime();
  }

  setTheme(themeKey, clearCustom = true) {
    if (!THEMES[themeKey]) return;
    this.currentTheme = themeKey;
    if (clearCustom) this.customColors = null;
    const theme = THEMES[themeKey];

    this.segmentMaterials.forEach((mat, i) => {
      const colorHex =
        this.customColors && this.customColors[i]
          ? this.customColors[i]
          : theme.colors[i % theme.colors.length];
      mat.color.set(colorHex);
      mat.emissive.set(colorHex);
      mat.emissiveIntensity = this.glowMode ? 1.15 : theme.emissiveIntensity;
      mat.roughness = this.glowMode ? 0.25 : theme.roughness;
      mat.metalness = theme.metalness;
      mat.clearcoat = theme.clearcoat;
      mat.clearcoatRoughness = theme.clearcoatRoughness;
      mat.transmission = theme.transmission;
      mat.needsUpdate = true;
      if (this.glowShellMaterials[i]) {
        this.glowShellMaterials[i].color.set(colorHex);
      }
    });
  }

  applyCustomColors(colors) {
    if (!Array.isArray(colors) || colors.length === 0) return;
    this.customColors = colors.slice(0, this.numSegments);
    this.segmentMaterials.forEach((mat, i) => {
      if (this.customColors[i]) {
        mat.color.set(this.customColors[i]);
        mat.emissive.set(this.customColors[i]);
        if (this.glowShellMaterials[i]) {
          this.glowShellMaterials[i].color.set(this.customColors[i]);
        }
      }
    });
  }

  getCurrentColors() {
    return this.segmentMaterials.map((mat) => `#${mat.color.getHexString()}`);
  }

  setPaintMode(enabled, colorHex) {
    this.paintMode = enabled;
    if (colorHex) this.paintColor = colorHex;
    if (this.renderer?.domElement) {
      this.renderer.domElement.style.cursor = enabled ? 'crosshair' : 'default';
    }
  }

  setPaintColor(colorHex) {
    this.paintColor = colorHex;
  }

  paintSegment(index, colorHex) {
    const mat = this.segmentMaterials[index];
    if (!mat) return;
    if (!this.customColors) this.customColors = this.getCurrentColors();
    this.customColors[index] = colorHex;
    mat.color.set(colorHex);
    mat.emissive.set(colorHex);
    if (this.glowShellMaterials[index]) {
      this.glowShellMaterials[index].color.set(colorHex);
    }

    const baseEmissive = this.glowMode ? 1.15 : THEMES[this.currentTheme].emissiveIntensity;
    mat.emissiveIntensity = baseEmissive + 0.55;
    setTimeout(() => {
      mat.emissiveIntensity = this.glowMode ? 1.15 : THEMES[this.currentTheme].emissiveIntensity;
    }, 180);

    this.audio?.playClick(0.65);
    this.onColorsChange?.(this.customColors);
  }

  setTexture(texKey) {
    if (!(texKey in this.bumpMaps)) return;
    this.currentTexture = texKey;
    const map = this.bumpMaps[texKey];
    this.segmentMaterials.forEach((mat) => {
      mat.bumpMap = map;
      mat.bumpScale = texKey === 'smooth' ? 0 : 0.024;
      mat.needsUpdate = true;
    });
  }

  setOpenLoop(isOpen) {
    if (this.isOpenLoop === isOpen) return;
    this.isOpenLoop = isOpen;
    this.targetAngles = null;

    if (isOpen) {
      for (let i = 0; i < this.numSegments; i++) {
        this.velocities[i] += (Math.random() - 0.5) * 0.14;
      }
      this.audio?.playPopSnap(true);
    } else {
      const closedTarget = [...this.angles];
      this._solveClosure(closedTarget, 45, 0.2);
      this.targetAngles = closedTarget;
      this.audio?.playPopSnap(false);
    }
  }

  setAutoFlow(enabled) {
    this.autoFlow = enabled;
    if (enabled) {
      this.breathMode = false;
      this.targetAngles = null;
      this.onBreathPhase?.(null);
    }
  }

  setBreathMode(enabled) {
    this.breathMode = enabled;
    this.breathTimer = 0;
    this.lastBreathKey = '';
    if (enabled) {
      this.autoFlow = false;
      this.targetAngles = null;
      if (this.isOpenLoop) this.setOpenLoop(false);
    } else {
      this.onBreathPhase?.(null);
    }
  }

  _computeFK(angles) {
    const N = angles.length;
    const positions = new Array(N + 1);
    const quaternions = new Array(N + 1);
    const axes = new Array(N);
    const centers = new Array(N);

    const p = new THREE.Vector3(0, 0, 0);
    const q = new THREE.Quaternion();
    positions[0] = p.clone();
    quaternions[0] = q.clone();

    const midLocal = new THREE.Vector3(
      this.arcRadius * (1 - Math.SQRT1_2),
      0,
      this.arcRadius * Math.SQRT1_2
    );
    const qTwist = new THREE.Quaternion();
    const stepVec = new THREE.Vector3();

    for (let i = 0; i < N; i++) {
      centers[i] = midLocal.clone().applyQuaternion(q).add(p);
      stepVec.copy(this._tArc).applyQuaternion(q);
      p.add(stepVec);
      q.multiply(this._qArc);

      axes[i] = this._zAxis.clone().applyQuaternion(q).normalize();
      qTwist.setFromAxisAngle(this._zAxis, angles[i]);
      q.multiply(qTwist).normalize();

      positions[i + 1] = p.clone();
      quaternions[i + 1] = q.clone();
    }

    return { positions, quaternions, axes, centers };
  }

  _solveClosure(angles, iterations = 6, damping = 0.25) {
    const N = angles.length;
    const qErr = new THREE.Quaternion();
    const rVec = new THREE.Vector3();
    const errPos = new THREE.Vector3();
    const errRot = new THREE.Vector3();
    const cross = new THREE.Vector3();

    for (let iter = 0; iter < iterations; iter++) {
      const fk = this._computeFK(angles);
      const pEnd = fk.positions[N];
      const qEnd = fk.quaternions[N];

      errPos.copy(fk.positions[0]).sub(pEnd);
      qErr.copy(qEnd).invert().premultiply(fk.quaternions[0]);
      if (qErr.w < 0) qErr.set(-qErr.x, -qErr.y, -qErr.z, -qErr.w);

      const sinHalf = Math.sqrt(qErr.x * qErr.x + qErr.y * qErr.y + qErr.z * qErr.z);
      if (sinHalf > 1e-6) {
        const theta = 2 * Math.atan2(sinHalf, qErr.w);
        errRot.set(qErr.x, qErr.y, qErr.z).multiplyScalar(theta / sinHalf);
      } else {
        errRot.set(0, 0, 0);
      }

      if (errPos.lengthSq() + errRot.lengthSq() < 1e-7) break;

      const e = [errPos.x, errPos.y, errPos.z, errRot.x, errRot.y, errRot.z];
      const J = [[], [], [], [], [], []];

      for (let i = 0; i < N; i++) {
        const axis = fk.axes[i];
        rVec.copy(pEnd).sub(fk.positions[i + 1]);
        cross.crossVectors(axis, rVec);
        J[0][i] = cross.x;
        J[1][i] = cross.y;
        J[2][i] = cross.z;
        J[3][i] = axis.x;
        J[4][i] = axis.y;
        J[5][i] = axis.z;
      }

      const A = Array.from({ length: 6 }, () => new Array(6).fill(0));
      const lam2 = damping * damping;
      for (let r = 0; r < 6; r++) {
        for (let c = r; c < 6; c++) {
          let sum = 0;
          for (let k = 0; k < N; k++) sum += J[r][k] * J[c][k];
          if (r === c) sum += lam2;
          A[r][c] = sum;
          A[c][r] = sum;
        }
      }

      const y = solve6x6(A, e);
      for (let i = 0; i < N; i++) {
        let dTheta = 0;
        for (let r = 0; r < 6; r++) dTheta += J[r][i] * y[r];
        angles[i] += Math.max(-0.45, Math.min(0.45, dTheta));
      }
    }
  }

  _applySelfCollisionRepulsion() {
    const N = this.numSegments;
    const fk = this._computeFK(this.angles);
    const minDist = this.tubeRadius * 2.15;
    const minDistSq = minDist * minDist;
    const diff = new THREE.Vector3();
    const rVec = new THREE.Vector3();
    const torqueDir = new THREE.Vector3();

    for (let i = 0; i < N; i++) {
      for (let j = i + 2; j < N; j++) {
        if (!this.isOpenLoop && i === 0 && j === N - 1) continue;
        diff.copy(fk.centers[j]).sub(fk.centers[i]);
        const dSq = diff.lengthSq();
        if (dSq < minDistSq && dSq > 1e-5) {
          const d = Math.sqrt(dSq);
          const push = (minDist - d) * 0.035;
          diff.divideScalar(d).multiplyScalar(push);
          const midJoint = Math.floor((i + j) / 2);
          rVec.copy(fk.centers[j]).sub(fk.positions[midJoint + 1]);
          torqueDir.crossVectors(fk.axes[midJoint], rVec);
          const delta = torqueDir.dot(diff);
          this.velocities[midJoint] += Math.max(-0.04, Math.min(0.04, delta));
        }
      }
    }
  }

  applyPreset(presetName, instant = false) {
    const N = this.numSegments;
    const seed = new Array(N).fill(0);

    switch (presetName) {
      case 'classic':
        for (let i = 0; i < N; i++) seed[i] = Math.sin((i / N) * Math.PI * 6) * 1.15 + 0.55;
        break;
      case 'infinity':
        for (let i = 0; i < N; i++) seed[i] = (i % 2 === 0 ? 1 : -1) * 1.35 + Math.cos((i / N) * Math.PI * 4) * 0.6;
        break;
      case 'crown':
        for (let i = 0; i < N; i++) seed[i] = Math.sin((i / N) * Math.PI * 12) * 1.55;
        break;
      case 'knot':
        for (let i = 0; i < N; i++) seed[i] = 1.45 * Math.cos((i / N) * Math.PI * 6) + 0.85;
        break;
      case 'blossom':
        for (let i = 0; i < N; i++) seed[i] = i % 3 === 0 ? 2.1 : -1.05;
        break;
      case 'random':
      default:
        for (let i = 0; i < N; i++) seed[i] = (Math.random() - 0.5) * 4.2;
        break;
    }

    if (!this.isOpenLoop) this._solveClosure(seed, 45, 0.2);

    if (instant) {
      this.angles = seed;
      this.velocities.fill(0);
      this.targetAngles = null;
      this._updateMeshes();
    } else {
      this.targetAngles = seed;
      this.autoFlow = false;
      this.breathMode = false;
      this.onBreathPhase?.(null);
      this.audio?.playMorphChime();
    }
  }

  jiggle() {
    this.targetAngles = null;
    for (let i = 0; i < this.numSegments; i++) {
      this.velocities[i] += (Math.random() - 0.5) * 0.24;
    }
    this.audio?.playClick(0.85);
  }

  _getIdealCameraDistance() {
    const baseDist = this.numSegments <= 12 ? 7.6 : this.numSegments <= 18 ? 9.4 : 11.4;
    const aspect = this.camera ? this.camera.aspect : 1;
    if (aspect < 0.85) {
      return (baseDist * 0.92) / Math.max(aspect, 0.44);
    }
    return baseDist;
  }

  resetCamera() {
    const idealDist = this._getIdealCameraDistance();
    this.camera.position.set(0, 4.2, idealDist);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  /**
   * 使用 camera.setViewOffset 以「目標原生解析度（最高 4K）」直接重新渲染取景範圍，
   * 完全避免小範圍裁切放大造成的模糊，達到單眼級銳利畫質！
   */
  captureHighResFrame(cropRect = null, targetSize = null) {
    const viewW = this.container.clientWidth || window.innerWidth;
    const viewH = this.container.clientHeight || window.innerHeight;

    const outW = Math.max(2, Math.round(targetSize?.width || viewW * 2));
    const outH = Math.max(2, Math.round(targetSize?.height || viewH * 2));

    // 限制單邊最高 4096 以相容所有 GPU 紋理上限
    const maxDim = Math.min(4096, this.renderer.capabilities.maxTextureSize || 4096);
    let renderW = outW;
    let renderH = outH;
    if (Math.max(renderW, renderH) > maxDim) {
      const s = maxDim / Math.max(renderW, renderH);
      renderW = Math.round(renderW * s);
      renderH = Math.round(renderH * s);
    }

    const prevRatio = this.renderer.getPixelRatio();
    const prevAspect = this.camera.aspect;

    // 暫時切換為目標原生高解析度直接渲染（不更動 CSS 顯示尺寸，畫面不閃爍）
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(renderW, renderH, false);

    if (cropRect) {
      const fullW = viewW;
      const fullH = viewH;
      this.camera.setViewOffset(
        fullW,
        fullH,
        cropRect.x * fullW,
        cropRect.y * fullH,
        cropRect.w * fullW,
        cropRect.h * fullH
      );
    } else {
      this.camera.aspect = renderW / renderH;
    }
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);

    const glCanvas = this.renderer.domElement;
    const rawCopy = document.createElement('canvas');
    rawCopy.width = outW;
    rawCopy.height = outH;
    const rawCtx = rawCopy.getContext('2d');
    rawCtx.imageSmoothingEnabled = true;
    rawCtx.imageSmoothingQuality = 'high';
    rawCtx.drawImage(glCanvas, 0, 0, outW, outH);

    // 立即還原主視窗攝影機與渲染尺寸
    this.camera.clearViewOffset();
    this.camera.aspect = prevAspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(prevRatio);
    this.renderer.setSize(viewW, viewH, false);
    this.renderer.render(this.scene, this.camera);

    this.audio?.playShutter();
    return rawCopy;
  }

  /**
   * 將原生高解析度 3D 幀合成背景與選配署名浮水印（已對齊目標尺寸，零拉伸）
   */
  composePhotoDataUrl(rawCanvas, bgTheme, sigOptions) {
    const outW = rawCanvas.width;
    const outH = rawCanvas.height;

    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const drawOverlay = drawBackdropAndWatermark(ctx, outW, outH, bgTheme, sigOptions);
    ctx.drawImage(rawCanvas, 0, 0, outW, outH);
    drawOverlay();
    return {
      dataUrl: out.toDataURL('image/png', 1.0),
      width: outW,
      height: outH,
    };
  }

  /**
   * 開始高畫質 60fps 錄影（原生子視錐直出渲染 + 超高碼率 16~32 Mbps）
   */
  startRecording(bgTheme, sigOptions, cropRect = null, targetSize = null) {
    if (this.isRecording || typeof MediaRecorder === 'undefined') return false;

    const glCanvas = this.renderer.domElement;
    const rawW = targetSize?.width ? Math.round(targetSize.width) : glCanvas.width;
    const rawH = targetSize?.height ? Math.round(targetSize.height) : glCanvas.height;
    const recW = Math.max(2, rawW - (rawW % 2));
    const recH = Math.max(2, rawH - (rawH % 2));

    this.recordCanvas = document.createElement('canvas');
    this.recordCanvas.width = recW;
    this.recordCanvas.height = recH;
    this.recordCtx = this.recordCanvas.getContext('2d');
    this.recordCtx.imageSmoothingEnabled = true;
    this.recordCtx.imageSmoothingQuality = 'high';
    this.recordOptions = {
      bgTheme,
      showFb: sigOptions?.showFb !== false,
      showCopyright: sigOptions?.showCopyright !== false,
      cropRect: cropRect ? { ...cropRect } : null,
      width: recW,
      height: recH,
    };

    const stream = this.recordCanvas.captureStream(60);
    const mimeCandidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=h264',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4',
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    // 依輸出解析度動態給予超高位元率（16M ~ 32M bps），徹底消除壓縮模糊
    const pixels = recW * recH;
    const bitrate = pixels > 4_000_000 ? 32_000_000 : pixels > 2_000_000 ? 22_000_000 : 16_000_000;

    try {
      this.recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: bitrate,
      });
    } catch (_) {
      return false;
    }

    this.recordChunks = [];
    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.recordChunks.push(e.data);
      }
    };

    this.isRecording = true;
    this.recorder.start(100);
    this.audio?.playClick(0.6);
    return { width: recW, height: recH };
  }

  /**
   * 停止錄影並回傳高畫質影片 Blob、副檔名與解析度
   */
  stopRecording() {
    return new Promise((resolve) => {
      if (!this.isRecording || !this.recorder) {
        resolve(null);
        return;
      }
      this.isRecording = false;
      const mimeType = this.recorder.mimeType || 'video/webm';
      const width = this.recordOptions.width || 0;
      const height = this.recordOptions.height || 0;
      this.recorder.onstop = () => {
        const blob = new Blob(this.recordChunks, { type: mimeType });
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        this.recordChunks = [];
        this.recorder = null;
        this.recordCanvas = null;
        this.recordCtx = null;
        this.audio?.playMorphChime();
        resolve({ blob, ext, mimeType, width, height });
      };
      this.recorder.stop();
    });
  }

  /**
   * 錄影期間更新背景或署名選項
   */
  updateRecordingOptions(patch) {
    this.recordOptions = { ...this.recordOptions, ...patch };
  }

  _updateMeshes() {
    const fk = this._computeFK(this.angles);
    const N = this.numSegments;
    const centroid = new THREE.Vector3();
    for (let i = 0; i < N; i++) centroid.add(fk.centers[i]);
    centroid.divideScalar(N);

    for (let i = 0; i < N; i++) {
      const grp = this.segmentGroups[i];
      grp.position.copy(fk.positions[i]).sub(centroid);
      grp.quaternion.copy(fk.quaternions[i]);
    }
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    const updatePointer = (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    this._onPointerDown = (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.segmentMeshes, false);

      if (hits.length > 0) {
        const hit = hits[0];
        const segIdx = hit.object.userData.segmentIndex;

        if (this.paintMode) {
          this.paintSegment(segIdx, this.paintColor);
          return;
        }

        this.draggedSegmentIndex = segIdx;
        this.isDraggingTangle = true;
        this.activePointerId = e.pointerId;
        this.targetAngles = null;
        this.controls.enabled = false;

        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        this.dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hit.point);
        this.lastDragPoint.copy(hit.point);

        dom.setPointerCapture(e.pointerId);
        dom.style.cursor = 'grabbing';
        this._highlightSegment(segIdx, true);
        this.audio?.playClick(0.5);
      }
    };

    this._onPointerMove = (e) => {
      updatePointer(e);

      if (this.isDraggingTangle && e.pointerId === this.activePointerId) {
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const currentPoint = new THREE.Vector3();
        if (this.raycaster.ray.intersectPlane(this.dragPlane, currentPoint)) {
          const deltaVec = currentPoint.clone().sub(this.lastDragPoint);
          this.lastDragPoint.copy(currentPoint);
          if (deltaVec.lengthSq() > 1e-6) {
            this._applyDragForce(this.draggedSegmentIndex, deltaVec);
          }
        }
        return;
      }

      if (e.pointerType === 'mouse') {
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hits = this.raycaster.intersectObjects(this.segmentMeshes, false);
        const nextHover = hits.length > 0 ? hits[0].object.userData.segmentIndex : -1;
        if (nextHover !== this.hoveredSegmentIndex) {
          if (this.hoveredSegmentIndex !== -1) this._highlightSegment(this.hoveredSegmentIndex, false);
          this.hoveredSegmentIndex = nextHover;
          if (this.hoveredSegmentIndex !== -1) {
            this._highlightSegment(this.hoveredSegmentIndex, true);
            dom.style.cursor = this.paintMode ? 'crosshair' : 'grab';
          } else {
            dom.style.cursor = this.paintMode ? 'crosshair' : 'default';
          }
        }
      }
    };

    this._onPointerUp = (e) => {
      if (this.isDraggingTangle && e.pointerId === this.activePointerId) {
        this.isDraggingTangle = false;
        this.controls.enabled = true;
        if (this.draggedSegmentIndex !== -1) {
          this._highlightSegment(this.draggedSegmentIndex, false);
        }
        this.draggedSegmentIndex = -1;
        this.activePointerId = null;
        dom.style.cursor = this.paintMode ? 'crosshair' : 'default';
        try {
          dom.releasePointerCapture(e.pointerId);
        } catch (_) {}
      }
    };

    this._onResize = () => {
      const width = this.container.clientWidth || window.innerWidth;
      const height = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
    };

    this._onVisibilityChange = () => {
      if (document.hidden && !this.isRecording) {
        this.isPaused = true;
        cancelAnimationFrame(this._rafId);
      } else if (!document.hidden && this.isPaused) {
        this.isPaused = false;
        this.clock.getDelta();
        this._animate();
      }
    };

    // 禁止畫布右鍵跳出瀏覽器原生選單，讓右鍵專心用於平移移動畫面
    this._onContextMenu = (e) => {
      e.preventDefault();
    };

    dom.addEventListener('contextmenu', this._onContextMenu);
    dom.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    window.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  _highlightSegment(index, active) {
    const mat = this.segmentMaterials[index];
    if (!mat) return;
    const baseEmissive = this.glowMode ? 1.15 : THEMES[this.currentTheme].emissiveIntensity;
    mat.emissiveIntensity = active ? baseEmissive + 0.36 : baseEmissive;
  }

  _applyDragForce(segIndex, deltaVec) {
    const N = this.numSegments;
    const fk = this._computeFK(this.angles);
    const targetPos = fk.centers[segIndex];
    const rVec = new THREE.Vector3();
    const jacobianCol = new THREE.Vector3();

    let totalMotion = 0;

    for (let i = 0; i < N; i++) {
      const rawDist = Math.abs(i - segIndex);
      const ringDist = this.isOpenLoop ? rawDist : Math.min(rawDist, N - rawDist);
      const weight = Math.exp(-ringDist * 0.38);

      rVec.copy(targetPos).sub(fk.positions[i + 1]);
      jacobianCol.crossVectors(fk.axes[i], rVec);

      const torque = jacobianCol.dot(deltaVec) * weight * 0.68;
      const clamped = Math.max(-0.28, Math.min(0.28, torque));
      this.angles[i] += clamped;
      this.velocities[i] = this.velocities[i] * 0.4 + clamped * 0.55;
      totalMotion += Math.abs(clamped);
    }

    if (!this.isOpenLoop) this._solveClosure(this.angles, 6, 0.22);

    this.accumulatedTwist += totalMotion;
    if (this.accumulatedTwist > 0.52) {
      this.twistCount += 1;
      this.accumulatedTwist = 0;
      this.audio?.playClick(Math.min(1, 0.38 + totalMotion * 0.8));
      this.onStatsChange?.({ twistCount: this.twistCount });
    }
  }

  _animate() {
    if (this.isPaused) return;
    this._rafId = requestAnimationFrame(() => this._animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    if (this.targetAngles) {
      let maxDiff = 0;
      for (let i = 0; i < this.numSegments; i++) {
        const diff = this.targetAngles[i] - this.angles[i];
        this.angles[i] += diff * Math.min(1, dt * 6.5);
        maxDiff = Math.max(maxDiff, Math.abs(diff));
      }
      if (!this.isOpenLoop) this._solveClosure(this.angles, 5, 0.22);
      if (maxDiff < 0.005) this.targetAngles = null;
    } else if (this.breathMode && !this.isDraggingTangle) {
      this.breathTimer = (this.breathTimer + dt) % 12;
      let phaseKey = 'inhale';
      let label = '緩慢吸氣 ‧ 舒展';
      let speed = 0;
      let scaleTarget = 1.0;

      if (this.breathTimer < 4) {
        phaseKey = 'inhale';
        label = '緩慢吸氣 ‧ 舒展';
        const p = this.breathTimer / 4;
        speed = Math.sin(p * Math.PI) * 0.016;
        scaleTarget = 1.0 + 0.09 * Math.sin(p * Math.PI * 0.5);
      } else if (this.breathTimer < 8) {
        phaseKey = 'hold';
        label = '靜心停頓 ‧ 專注';
        speed = 0.002;
        scaleTarget = 1.09;
      } else {
        phaseKey = 'exhale';
        label = '溫柔吐氣 ‧ 收攏';
        const p = (this.breathTimer - 8) / 4;
        speed = -Math.sin(p * Math.PI) * 0.016;
        scaleTarget = 1.09 - 0.09 * Math.sin(p * Math.PI * 0.5);
      }

      for (let i = 0; i < this.numSegments; i++) {
        this.angles[i] += speed * Math.cos((i / this.numSegments) * Math.PI * 4);
      }
      this.tangleGroup.scale.setScalar(
        THREE.MathUtils.lerp(this.tangleGroup.scale.x, scaleTarget, dt * 4)
      );
      if (!this.isOpenLoop) this._solveClosure(this.angles, 5, 0.24);

      if (phaseKey !== this.lastBreathKey) {
        this.lastBreathKey = phaseKey;
        this.onBreathPhase?.({ phase: phaseKey, label });
      }
    } else if (this.autoFlow && !this.isDraggingTangle) {
      this.tangleGroup.scale.setScalar(THREE.MathUtils.lerp(this.tangleGroup.scale.x, 1, dt * 4));
      this.autoFlowPhase += dt * 0.95;
      for (let i = 0; i < this.numSegments; i++) {
        this.angles[i] += Math.sin(this.autoFlowPhase + (i / this.numSegments) * Math.PI * 4) * 0.018;
      }
      this._applySelfCollisionRepulsion();
      if (!this.isOpenLoop) this._solveClosure(this.angles, 5, 0.25);
    } else {
      this.tangleGroup.scale.setScalar(THREE.MathUtils.lerp(this.tangleGroup.scale.x, 1, dt * 4));
      let hasMotion = false;
      const stepSnap = Math.PI / 4;

      for (let i = 0; i < this.numSegments; i++) {
        if (Math.abs(this.velocities[i]) > 0.0005) {
          this.angles[i] += this.velocities[i];
          this.velocities[i] *= 0.87;
          hasMotion = true;
        } else {
          this.velocities[i] = 0;
          if (this.detentEnabled && !this.isDraggingTangle) {
            const nearest = Math.round(this.angles[i] / stepSnap) * stepSnap;
            const diff = nearest - this.angles[i];
            if (Math.abs(diff) > 0.002 && Math.abs(diff) < 0.22) {
              this.angles[i] += diff * 0.04;
              hasMotion = true;
            }
          }
        }
      }

      if (hasMotion || this.isDraggingTangle) {
        this._applySelfCollisionRepulsion();
        if (!this.isOpenLoop) this._solveClosure(this.angles, 5, 0.24);
      }
    }

    // 夜光模式下讓柔和彩色點光與外光暈微微呼吸脈動
    if (this.glowMode) {
      const pulse = 0.2 + 0.06 * Math.sin(elapsed * 2.2);
      this.glowShellMaterials.forEach((m) => {
        m.opacity = pulse;
      });
      this.glowLightA.position.x = Math.cos(elapsed * 0.7) * 2.1;
      this.glowLightA.position.z = Math.sin(elapsed * 0.7) * 2.1;
      this.glowLightB.position.x = -Math.cos(elapsed * 0.55) * 2.1;
      this.glowLightB.position.z = -Math.sin(elapsed * 0.55) * 2.1;
    }

    this.tangleGroup.position.y = Math.sin(elapsed * 1.1) * 0.08;
    this._updateMeshes();
    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    // 錄影時使用原生子視錐直出高解析度渲染（不經小圖拉伸，影片與 4K 照片同樣銳利）
    if (this.isRecording && this.recordCtx && this.recordCanvas) {
      const { bgTheme, showFb, showCopyright, cropRect, width: recW, height: recH } = this.recordOptions;
      const viewW = this.container.clientWidth || window.innerWidth;
      const viewH = this.container.clientHeight || window.innerHeight;
      const prevRatio = this.renderer.getPixelRatio();
      const prevAspect = this.camera.aspect;

      this.renderer.setPixelRatio(1);
      this.renderer.setSize(recW, recH, false);
      if (cropRect) {
        this.camera.setViewOffset(
          viewW,
          viewH,
          cropRect.x * viewW,
          cropRect.y * viewH,
          cropRect.w * viewW,
          cropRect.h * viewH
        );
      } else {
        this.camera.aspect = recW / recH;
      }
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);

      const drawOverlay = drawBackdropAndWatermark(
        this.recordCtx,
        recW,
        recH,
        bgTheme,
        { showFb, showCopyright }
      );
      this.recordCtx.drawImage(this.renderer.domElement, 0, 0, recW, recH);
      drawOverlay();

      // 還原主視窗顯示
      this.camera.clearViewOffset();
      this.camera.aspect = prevAspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(prevRatio);
      this.renderer.setSize(viewW, viewH, false);
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.isPaused = true;
    cancelAnimationFrame(this._rafId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('contextmenu', this._onContextMenu);
    dom.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
