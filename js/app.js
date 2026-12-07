import { TangleAudio } from './audio.js';
import { TangleEngine } from './tangleEngine.js';

const STORAGE_KEY = 'tangleshen_prefs_v3';

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function savePrefs(patch) {
  try {
    const current = loadPrefs();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...patch }));
  } catch (_) {}
}

/**
 * 初始化吉祥物全螢幕自由拖曳（並記憶拖曳後的位置）
 */
function initDraggableMascot(el, savedPos) {
  if (!el) return { resetPosition: () => {} };

  let isDragging = false;
  let hasMoved = false;
  let pointerId = null;
  let offsetX = 0;
  let offsetY = 0;

  const clampPosition = (left, top) => {
    const pad = 6;
    const maxLeft = Math.max(pad, window.innerWidth - el.offsetWidth - pad);
    const maxTop = Math.max(pad, window.innerHeight - el.offsetHeight - pad);
    return {
      left: Math.min(Math.max(pad, left), maxLeft),
      top: Math.min(Math.max(pad, top), maxTop),
    };
  };

  if (savedPos && typeof savedPos.left === 'number' && typeof savedPos.top === 'number') {
    const pos = clampPosition(savedPos.left, savedPos.top);
    el.style.left = `${pos.left}px`;
    el.style.top = `${pos.top}px`;
    el.style.bottom = 'auto';
    el.style.right = 'auto';
    hasMoved = true;
  }

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();

    const rect = el.getBoundingClientRect();
    isDragging = true;
    hasMoved = true;
    pointerId = e.pointerId;
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;

    el.style.left = `${rect.left}px`;
    el.style.top = `${rect.top}px`;
    el.style.bottom = 'auto';
    el.style.right = 'auto';

    el.classList.add('is-dragging');
    el.setPointerCapture(e.pointerId);
  });

  el.addEventListener('pointermove', (e) => {
    if (!isDragging || e.pointerId !== pointerId) return;
    e.stopPropagation();
    const pos = clampPosition(e.clientX - offsetX, e.clientY - offsetY);
    el.style.left = `${pos.left}px`;
    el.style.top = `${pos.top}px`;
  });

  const endDrag = (e) => {
    if (!isDragging || e.pointerId !== pointerId) return;
    isDragging = false;
    pointerId = null;
    el.classList.remove('is-dragging');
    try {
      el.releasePointerCapture(e.pointerId);
    } catch (_) {}

    const rect = el.getBoundingClientRect();
    savePrefs({ mascotPos: { left: Math.round(rect.left), top: Math.round(rect.top) } });
  };

  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);

  window.addEventListener('resize', () => {
    if (!hasMoved && el.style.bottom !== 'auto') return;
    const rect = el.getBoundingClientRect();
    const pos = clampPosition(rect.left, rect.top);
    el.style.left = `${pos.left}px`;
    el.style.top = `${pos.top}px`;
  });

  return {
    resetPosition: () => {
      hasMoved = false;
      el.style.left = '';
      el.style.top = '';
      el.style.bottom = '';
      el.style.right = '';
    },
  };
}

/**
 * 格式化錄影秒數為 MM:SS
 */
function formatSeconds(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

/**
 * 互動式取景框與輸出尺寸控制器（支援 9 種比例與 HD / 2K / 4K 三檔原生高畫質）
 */
function createCaptureFrameController({
  overlay,
  box,
  moveHandle,
  sizeLabel,
  btnCenter,
  btnClose,
  onChange,
}) {
  const RATIO_PRESETS = {
    full: { ratio: null },
    '1:1': { ratio: 1, sizes: { hd: [1080, 1080], '2k': [1600, 1600], '4k': [2160, 2160] } },
    '4:5': { ratio: 4 / 5, sizes: { hd: [1080, 1350], '2k': [1440, 1800], '4k': [2160, 2700] } },
    '9:16': { ratio: 9 / 16, sizes: { hd: [1080, 1920], '2k': [1440, 2560], '4k': [2160, 3840] } },
    '16:9': { ratio: 16 / 9, sizes: { hd: [1920, 1080], '2k': [2560, 1440], '4k': [3840, 2160] } },
    '4:3': { ratio: 4 / 3, sizes: { hd: [1600, 1200], '2k': [2048, 1536], '4k': [2880, 2160] } },
    '3:2': { ratio: 3 / 2, sizes: { hd: [1800, 1200], '2k': [2400, 1600], '4k': [3240, 2160] } },
    '21:9': { ratio: 21 / 9, sizes: { hd: [2520, 1080], '2k': [3360, 1440], '4k': [3840, 1646] } },
    free: { ratio: null },
  };

  let mode = 'full';
  let qualityTier = '2k'; // 'hd' | '2k' | '4k'
  let rect = { x: 0, y: 0, w: 320, h: 320 };

  const MIN_SIZE = 120;
  const TOP_SAFE = 48;
  const PAD = 12;

  const getTargetSize = () => {
    const preset = RATIO_PRESETS[mode];
    if (mode === 'full') {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      const longSide = qualityTier === '4k' ? 3840 : qualityTier === '2k' ? 2560 : 1920;
      const scale = longSide / Math.max(vw, vh);
      const w = Math.round(vw * scale);
      const h = Math.round(vh * scale);
      return { width: Math.max(2, w - (w % 2)), height: Math.max(2, h - (h % 2)) };
    }
    if (preset && preset.sizes && preset.sizes[qualityTier]) {
      const [w, h] = preset.sizes[qualityTier];
      return { width: w, height: h };
    }
    // 自由框：依畫質檔位設定長邊解析度
    const longSide = qualityTier === '4k' ? 3200 : qualityTier === '2k' ? 2160 : 1440;
    const aspect = rect.w / Math.max(1, rect.h);
    let w;
    let h;
    if (aspect >= 1) {
      w = longSide;
      h = Math.round(longSide / aspect);
    } else {
      h = longSide;
      w = Math.round(longSide * aspect);
    }
    return { width: Math.max(2, w - (w % 2)), height: Math.max(2, h - (h % 2)) };
  };

  const getNormalizedCrop = () => {
    if (mode === 'full') return null;
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    return {
      x: Math.max(0, Math.min(1, rect.x / vw)),
      y: Math.max(0, Math.min(1, rect.y / vh)),
      w: Math.max(0.05, Math.min(1, rect.w / vw)),
      h: Math.max(0.05, Math.min(1, rect.h / vh)),
    };
  };

  const renderBox = () => {
    const target = getTargetSize();
    if (mode === 'full') {
      overlay.hidden = true;
    } else {
      overlay.hidden = false;
      box.style.left = `${Math.round(rect.x)}px`;
      box.style.top = `${Math.round(rect.y)}px`;
      box.style.width = `${Math.round(rect.w)}px`;
      box.style.height = `${Math.round(rect.h)}px`;
      sizeLabel.textContent = `${target.width} × ${target.height}`;
    }
    onChange?.({
      mode,
      qualityTier,
      cropRect: getNormalizedCrop(),
      targetSize: target,
    });
  };

  const centerReset = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const availW = Math.max(MIN_SIZE, vw - PAD * 2 - 40);
    const availH = Math.max(MIN_SIZE, vh - TOP_SAFE - 110);
    const preset = RATIO_PRESETS[mode];

    let w;
    let h;
    if (preset && preset.ratio) {
      const r = preset.ratio;
      if (availW / availH > r) {
        h = Math.min(availH * 0.84, 580);
        w = h * r;
      } else {
        w = Math.min(availW * 0.84, 580);
        h = w / r;
      }
    } else {
      w = Math.min(availW * 0.72, 520);
      h = Math.min(availH * 0.72, 420);
    }

    rect = {
      w: Math.max(MIN_SIZE, w),
      h: Math.max(MIN_SIZE, h),
      x: Math.max(PAD, (vw - w) / 2),
      y: Math.max(TOP_SAFE, (vh - h) / 2),
    };
    renderBox();
  };

  const clampRect = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    rect.w = Math.min(Math.max(MIN_SIZE, rect.w), vw - PAD * 2);
    rect.h = Math.min(Math.max(MIN_SIZE, rect.h), vh - TOP_SAFE - PAD);
    rect.x = Math.min(Math.max(PAD, rect.x), vw - rect.w - PAD);
    rect.y = Math.min(Math.max(TOP_SAFE, rect.y), vh - rect.h - PAD);
  };

  // 拖曳頂部工具列平移取景框
  let dragType = null; // 'move' | 'nw' | 'ne' | 'sw' | 'se'
  let startPtr = { x: 0, y: 0 };
  let startRect = { x: 0, y: 0, w: 0, h: 0 };
  let activePid = null;

  const beginDrag = (type, e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('button.frame-mini-btn')) return;
    e.stopPropagation();
    dragType = type;
    activePid = e.pointerId;
    startPtr = { x: e.clientX, y: e.clientY };
    startRect = { ...rect };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  moveHandle.addEventListener('pointerdown', (e) => beginDrag('move', e));
  box.querySelectorAll('.frame-handle').forEach((handleEl) => {
    handleEl.addEventListener('pointerdown', (e) => beginDrag(handleEl.dataset.handle, e));
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragType || e.pointerId !== activePid) return;
    const dx = e.clientX - startPtr.x;
    const dy = e.clientY - startPtr.y;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (dragType === 'move') {
      rect.x = Math.min(Math.max(PAD, startRect.x + dx), vw - startRect.w - PAD);
      rect.y = Math.min(Math.max(TOP_SAFE, startRect.y + dy), vh - startRect.h - PAD);
      renderBox();
      return;
    }

    const lockedRatio = RATIO_PRESETS[mode]?.ratio || null;
    let newX = startRect.x;
    let newY = startRect.y;
    let newW = startRect.w;
    let newH = startRect.h;

    if (dragType.includes('e')) newW = startRect.w + dx;
    if (dragType.includes('s')) newH = startRect.h + dy;
    if (dragType.includes('w')) {
      newW = startRect.w - dx;
      newX = startRect.x + dx;
    }
    if (dragType.includes('n')) {
      newH = startRect.h - dy;
      newY = startRect.y + dy;
    }

    if (lockedRatio) {
      // 以寬度變化推算高度，保持鎖定長寬比並固定對角錨點
      newW = Math.max(MIN_SIZE, Math.min(newW, vw - PAD * 2));
      newH = newW / lockedRatio;
      const maxH = vh - TOP_SAFE - PAD;
      if (newH > maxH) {
        newH = maxH;
        newW = newH * lockedRatio;
      }
      if (newH < MIN_SIZE) {
        newH = MIN_SIZE;
        newW = newH * lockedRatio;
      }
      if (dragType.includes('w')) newX = startRect.x + startRect.w - newW;
      if (dragType.includes('n')) newY = startRect.y + startRect.h - newH;
    } else {
      if (newW < MIN_SIZE) {
        if (dragType.includes('w')) newX = startRect.x + startRect.w - MIN_SIZE;
        newW = MIN_SIZE;
      }
      if (newH < MIN_SIZE) {
        if (dragType.includes('n')) newY = startRect.y + startRect.h - MIN_SIZE;
        newH = MIN_SIZE;
      }
    }

    rect = { x: newX, y: newY, w: newW, h: newH };
    clampRect();
    renderBox();
  });

  const endDrag = (e) => {
    if (!dragType || e.pointerId !== activePid) return;
    dragType = null;
    activePid = null;
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  window.addEventListener('resize', () => {
    if (mode !== 'full') {
      clampRect();
      renderBox();
    }
  });

  btnCenter.addEventListener('click', (e) => {
    e.stopPropagation();
    centerReset();
  });

  btnClose.addEventListener('click', (e) => {
    e.stopPropagation();
    setMode('full');
  });

  const setMode = (nextMode) => {
    if (!RATIO_PRESETS[nextMode]) return;
    mode = nextMode;
    if (mode === 'full') {
      renderBox();
    } else {
      centerReset();
    }
  };

  const setQuality = (tier) => {
    if (['hd', '2k', '4k'].includes(tier)) {
      qualityTier = tier;
      renderBox();
    }
  };

  return {
    setMode,
    setQuality,
    getMode: () => mode,
    getQuality: () => qualityTier,
    getNormalizedCrop,
    getTargetSize,
  };
}

function bootstrap() {
  const prefs = loadPrefs();

  const loadingOverlay = document.getElementById('loading-overlay');
  const container = document.getElementById('canvas-container');
  const twistCountEl = document.getElementById('twist-count');

  const btnThemeMode = document.getElementById('btn-theme-mode');
  const btnGlowMode = document.getElementById('btn-glow-mode');
  const btnSound = document.getElementById('btn-sound');
  const btnAutoflow = document.getElementById('btn-autoflow');
  const btnBreath = document.getElementById('btn-breath');
  const btnPanelAutoflow = document.getElementById('btn-panel-autoflow');
  const btnPanelBreath = document.getElementById('btn-panel-breath');
  const btnSnapshot = document.getElementById('btn-snapshot');
  const btnRecord = document.getElementById('btn-record');
  const btnFrameQuick = document.getElementById('btn-frame-quick');
  const btnStopRecord = document.getElementById('btn-stop-record');
  const btnResetCam = document.getElementById('btn-reset-cam');
  const btnInfo = document.getElementById('btn-info');
  const btnJiggle = document.getElementById('btn-jiggle');
  const btnPaintToggle = document.getElementById('btn-paint-toggle');
  const btnToggleFb = document.getElementById('btn-toggle-fb');
  const btnToggleCopyright = document.getElementById('btn-toggle-copyright');
  const btnResetAll = document.getElementById('btn-reset-all');

  const hintBox = document.getElementById('interaction-hint');
  const btnCloseHint = document.getElementById('btn-close-hint');
  const recordBanner = document.getElementById('record-banner');
  const recordTimerEl = document.getElementById('record-timer');
  const breathBanner = document.getElementById('breath-banner');
  const breathLabel = document.getElementById('breath-label');
  const toastEl = document.getElementById('toast-msg');
  const siteFooter = document.getElementById('site-footer');
  const footerFbLink = document.getElementById('footer-fb-link');
  const footerCopyright = document.getElementById('footer-copyright');

  const controlPanel = document.getElementById('control-panel');
  const btnTogglePanel = document.getElementById('btn-toggle-panel');
  const infoModal = document.getElementById('info-modal');
  const btnCloseModal = document.getElementById('btn-close-modal');
  const mascotEl = document.getElementById('mascot-widget');

  // 預覽彈窗元素
  const previewModal = document.getElementById('preview-modal');
  const previewTitleText = document.getElementById('preview-title-text');
  const previewResBadge = document.getElementById('preview-res-badge');
  const previewImage = document.getElementById('preview-image');
  const previewVideo = document.getElementById('preview-video');
  const previewSigRow = document.getElementById('preview-sig-row');
  const btnPreviewFb = document.getElementById('btn-preview-fb');
  const btnPreviewCopyright = document.getElementById('btn-preview-copyright');
  const btnClosePreview = document.getElementById('btn-close-preview');
  const btnPreviewCancel = document.getElementById('btn-preview-cancel');
  const btnPreviewDownload = document.getElementById('btn-preview-download');

  let toastTimer = null;
  const showToast = (msg) => {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2400);
  };

  // 初始化音效
  const audio = new TangleAudio();
  if (typeof prefs.soundEnabled === 'boolean') audio.setEnabled(prefs.soundEnabled);
  if (prefs.soundProfile) audio.setProfile(prefs.soundProfile);

  // 初始化 3D 引擎
  const engine = new TangleEngine(container, audio, {
    onStatsChange: ({ twistCount }) => {
      if (twistCountEl) twistCountEl.textContent = String(twistCount);
    },
    onBreathPhase: (info) => {
      if (!info) {
        breathBanner.hidden = true;
      } else {
        hintBox?.classList.add('hidden');
        breathLabel.textContent = info.label;
        breathBanner.hidden = false;
      }
    },
    onColorsChange: (colors) => {
      savePrefs({ customColors: colors });
    },
  });

  const mascotCtrl = initDraggableMascot(mascotEl, prefs.mascotPos);

  // =====================================================
  // 拍攝取景框與尺寸比例控制
  // =====================================================
  const syncRatioUI = (ratioMode, quality) => {
    document.querySelectorAll('#ratio-group [data-ratio]').forEach((b) => {
      b.classList.toggle('active', b.dataset.ratio === ratioMode);
    });
    document.querySelectorAll('#quality-group [data-quality]').forEach((b) => {
      b.classList.toggle('active', b.dataset.quality === quality);
    });
    btnFrameQuick?.classList.toggle('active', ratioMode !== 'full');
  };

  const frameCtrl = createCaptureFrameController({
    overlay: document.getElementById('capture-frame-overlay'),
    box: document.getElementById('capture-frame-box'),
    moveHandle: document.getElementById('frame-move-handle'),
    sizeLabel: document.getElementById('frame-size-label'),
    btnCenter: document.getElementById('btn-frame-center'),
    btnClose: document.getElementById('btn-frame-close'),
    onChange: ({ mode, qualityTier, cropRect }) => {
      syncRatioUI(mode, qualityTier);
      engine.updateRecordingOptions({ cropRect });
    },
  });

  if (prefs.captureQuality && ['hd', '2k', '4k'].includes(prefs.captureQuality)) {
    frameCtrl.setQuality(prefs.captureQuality);
  }
  syncRatioUI(frameCtrl.getMode(), frameCtrl.getQuality());

  document.querySelectorAll('#ratio-group [data-ratio]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ratio = btn.dataset.ratio;
      frameCtrl.setMode(ratio);
      audio.playClick(0.45);
      if (ratio !== 'full') {
        showToast('已開啟取景框：可拖曳頂部移動、拖曳四角縮放範圍');
      } else {
        showToast('已切回全螢幕拍攝範圍');
      }
    });
  });

  document.querySelectorAll('#quality-group [data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.quality;
      frameCtrl.setQuality(q);
      savePrefs({ captureQuality: q });
      audio.playClick(0.45);
      const labels = { hd: 'HD 1080p', '2k': '2K 超清', '4k': '4K 極致高畫質' };
      showToast(`已切換為 ${labels[q] || q} 輸出`);
    });
  });

  btnFrameQuick?.addEventListener('click', () => {
    if (frameCtrl.getMode() === 'full') {
      frameCtrl.setMode('1:1');
      showToast('已開啟 1:1 取景框，可拖曳調整範圍或於療癒設定切換比例');
    } else {
      frameCtrl.setMode('full');
      showToast('已切回全螢幕拍攝範圍');
    }
    audio.playClick(0.45);
  });

  // =====================================================
  // 明暗模式、夜光模式與背景場景管理
  // =====================================================
  let currentBg = prefs.bg || 'nebula';
  let lastNonGlowBg = currentBg === 'glow' ? 'nebula' : currentBg;

  const applyBgTheme = (bgKey, persist = true) => {
    currentBg = bgKey;
    const isGlow = bgKey === 'glow';
    const isLight = bgKey === 'studio' || bgKey === 'mist';
    if (!isGlow) lastNonGlowBg = bgKey;

    document.documentElement.setAttribute('data-bg', bgKey);
    engine.setGlowMode(isGlow, isLight ? 'light' : 'dark');
    engine.updateRecordingOptions({ bgTheme: bgKey });

    // 同步頂部明暗切換按鈕（亮色時顯示月亮提示可切暗色，暗色時顯示太陽提示可切亮色）
    const modeIcon = btnThemeMode.querySelector('i');
    if (modeIcon) {
      modeIcon.className = isLight ? 'fa-solid fa-moon' : 'fa-solid fa-sun';
    }
    btnThemeMode.title = isLight ? '切換為深色模式' : '切換為明亮模式';

    // 同步夜光按鈕與面板場景按鈕
    btnGlowMode.classList.toggle('active', isGlow);
    document.querySelectorAll('#bg-group [data-bg]').forEach((b) => {
      b.classList.toggle('active', b.dataset.bg === bgKey);
    });

    if (persist) savePrefs({ bg: bgKey });
  };
  applyBgTheme(currentBg, false);

  btnThemeMode.addEventListener('click', () => {
    const isCurrentlyLight = currentBg === 'studio' || currentBg === 'mist';
    const nextBg = isCurrentlyLight ? 'nebula' : 'studio';
    applyBgTheme(nextBg, true);
    audio.playClick(0.45);
    showToast(nextBg === 'studio' ? '已切換為明亮模式' : '已切換為深色模式');
  });

  btnGlowMode.addEventListener('click', () => {
    const nextBg = currentBg === 'glow' ? lastNonGlowBg : 'glow';
    applyBgTheme(nextBg, true);
    audio.playClick(0.55);
    showToast(nextBg === 'glow' ? '已開啟夜光模式' : '已關閉夜光模式');
  });

  document.querySelectorAll('#bg-group [data-bg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyBgTheme(btn.dataset.bg, true);
      audio.playClick(0.4);
    });
  });

  // =====================================================
  // 頁尾與作品署名獨立顯示開關（快樂鯉魚秋老虎 / Copyright 分開控制）
  // =====================================================
  let showFb = typeof prefs.showFb === 'boolean' ? prefs.showFb : true;
  let showCopyright = typeof prefs.showCopyright === 'boolean' ? prefs.showCopyright : true;

  const applySignatureVisibility = (nextFb, nextCopyright, persist = true) => {
    showFb = nextFb;
    showCopyright = nextCopyright;

    if (footerFbLink) footerFbLink.hidden = !showFb;
    if (footerCopyright) footerCopyright.hidden = !showCopyright;
    siteFooter.classList.toggle('is-hidden', !showFb && !showCopyright);

    btnToggleFb.classList.toggle('active', showFb);
    btnToggleFb.setAttribute('aria-checked', String(showFb));
    btnToggleCopyright.classList.toggle('active', showCopyright);
    btnToggleCopyright.setAttribute('aria-checked', String(showCopyright));

    engine.updateRecordingOptions({ showFb, showCopyright });
    if (persist) savePrefs({ showFb, showCopyright });
  };
  applySignatureVisibility(showFb, showCopyright, false);

  btnToggleFb.addEventListener('click', () => {
    applySignatureVisibility(!showFb, showCopyright, true);
    audio.playClick(0.4);
    showToast(showFb ? '已顯示 快樂鯉魚秋老虎' : '已隱藏 快樂鯉魚秋老虎');
  });

  btnToggleCopyright.addEventListener('click', () => {
    applySignatureVisibility(showFb, !showCopyright, true);
    audio.playClick(0.4);
    showToast(
      showCopyright
        ? '已顯示 Copyright © Liyuchiutiger Gongminshen'
        : '已隱藏 Copyright © Liyuchiutiger Gongminshen'
    );
  });

  // =====================================================
  // 還原節數、主題、觸感與 DIY 顏色
  // =====================================================
  if (prefs.segments && [12, 18, 24].includes(prefs.segments)) {
    engine.setSegmentCount(prefs.segments, true);
    document.querySelectorAll('[data-segments]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.segments) === prefs.segments);
    });
  }

  if (prefs.theme) {
    engine.setTheme(prefs.theme, false);
    document.querySelectorAll('[data-theme]').forEach((b) => {
      b.classList.toggle('active', b.dataset.theme === prefs.theme);
    });
  }

  if (Array.isArray(prefs.customColors) && prefs.customColors.length === engine.numSegments) {
    engine.applyCustomColors(prefs.customColors);
  }

  if (prefs.texture) {
    engine.setTexture(prefs.texture);
    document.querySelectorAll('[data-texture]').forEach((b) => {
      b.classList.toggle('active', b.dataset.texture === prefs.texture);
    });
  }

  // 同步音效 UI
  const syncSoundUI = () => {
    btnSound.classList.toggle('active', audio.enabled);
    const icon = btnSound.querySelector('i');
    if (icon) icon.className = audio.enabled ? 'fa-solid fa-volume-high' : 'fa-solid fa-volume-xmark';
    document.querySelectorAll('[data-sound]').forEach((b) => {
      b.classList.toggle('active', b.dataset.sound === audio.profile);
    });
  };
  syncSoundUI();

  // 手機小螢幕預設收合控制面板
  const setPanelCollapsed = (collapsed) => {
    controlPanel.classList.toggle('collapsed', collapsed);
    btnTogglePanel.setAttribute('aria-expanded', String(!collapsed));
  };
  if (window.innerWidth <= 768) setPanelCollapsed(true);

  btnTogglePanel.addEventListener('click', () => {
    setPanelCollapsed(!controlPanel.classList.contains('collapsed'));
  });

  // 控制面板分頁切換
  const tabBtns = document.querySelectorAll('.panel-tab');
  const tabPanes = document.querySelectorAll('.tab-pane');
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      tabBtns.forEach((b) => {
        const isActive = b.dataset.tab === target;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-selected', String(isActive));
      });
      tabPanes.forEach((pane) => {
        pane.classList.toggle('active', pane.dataset.pane === target);
      });
    });
  });

  const hideHint = () => hintBox?.classList.add('hidden');
  btnCloseHint?.addEventListener('click', hideHint);
  setTimeout(hideHint, 8500);

  // 音效開關與風格
  btnSound.addEventListener('click', () => {
    const next = !audio.enabled;
    audio.setEnabled(next);
    savePrefs({ soundEnabled: next });
    syncSoundUI();
    if (next) audio.playClick(0.6);
  });

  document.querySelectorAll('[data-sound]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const profile = btn.dataset.sound;
      audio.setProfile(profile);
      savePrefs({ soundProfile: profile });
      syncSoundUI();
      audio.playClick(0.75);
    });
  });

  // 自動律動與呼吸引導同步
  const syncMotionBtns = () => {
    btnAutoflow?.classList.toggle('active', engine.autoFlow);
    btnPanelAutoflow?.classList.toggle('active', engine.autoFlow);
    btnBreath?.classList.toggle('active', engine.breathMode);
    btnPanelBreath?.classList.toggle('active', engine.breathMode);
  };

  const toggleAutoflow = () => {
    engine.setAutoFlow(!engine.autoFlow);
    syncMotionBtns();
    audio.playClick(0.5);
  };

  const toggleBreath = () => {
    const next = !engine.breathMode;
    engine.setBreathMode(next);
    syncMotionBtns();
    if (next) {
      document.querySelectorAll('[data-loop]').forEach((b) => {
        b.classList.toggle('active', b.dataset.loop === 'closed');
      });
    }
    audio.playClick(0.5);
  };

  btnAutoflow?.addEventListener('click', toggleAutoflow);
  btnPanelAutoflow?.addEventListener('click', toggleAutoflow);
  btnBreath?.addEventListener('click', toggleBreath);
  btnPanelBreath?.addEventListener('click', toggleBreath);

  // =====================================================
  // 高畫質拍照／錄影 ＋ 先預覽再下載系統
  // =====================================================
  let previewState = {
    type: null, // 'photo' | 'video'
    rawCanvas: null,
    bgTheme: 'nebula',
    showFb: true,
    showCopyright: true,
    dataUrl: null,
    videoUrl: null,
    videoExt: 'webm',
  };

  const closePreview = () => {
    previewModal.hidden = true;
    previewVideo.pause();
    previewVideo.removeAttribute('src');
    previewVideo.load();
    if (previewState.videoUrl) {
      URL.revokeObjectURL(previewState.videoUrl);
    }
    previewState = {
      type: null,
      rawCanvas: null,
      bgTheme: 'nebula',
      showFb,
      showCopyright,
      dataUrl: null,
      videoUrl: null,
      videoExt: 'webm',
    };
  };

  const refreshPhotoPreview = () => {
    if (previewState.type !== 'photo' || !previewState.rawCanvas) return;
    const composed = engine.composePhotoDataUrl(
      previewState.rawCanvas,
      previewState.bgTheme,
      { showFb: previewState.showFb, showCopyright: previewState.showCopyright }
    );
    previewState.dataUrl = composed.dataUrl;
    previewImage.src = composed.dataUrl;
    if (previewResBadge) previewResBadge.textContent = `${composed.width} × ${composed.height}`;
    btnPreviewFb.classList.toggle('active', previewState.showFb);
    btnPreviewFb.setAttribute('aria-checked', String(previewState.showFb));
    btnPreviewCopyright.classList.toggle('active', previewState.showCopyright);
    btnPreviewCopyright.setAttribute('aria-checked', String(previewState.showCopyright));
  };

  // 拍照並先開啟預覽視窗（直接以目標 2K/4K 原生解析度子視錐無損渲染）
  btnSnapshot.addEventListener('click', () => {
    const cropRect = frameCtrl.getNormalizedCrop();
    const targetSize = frameCtrl.getTargetSize();
    const rawCanvas = engine.captureHighResFrame(cropRect, targetSize);
    previewState = {
      type: 'photo',
      rawCanvas,
      bgTheme: currentBg,
      showFb,
      showCopyright,
      dataUrl: null,
      videoUrl: null,
      videoExt: 'png',
    };
    previewTitleText.textContent = '高畫質照片預覽';
    previewImage.hidden = false;
    previewVideo.hidden = true;
    previewSigRow.hidden = false;
    refreshPhotoPreview();
    previewModal.hidden = false;
  });

  // 拍照預覽內即時獨立切換「快樂鯉魚秋老虎」與「Copyright」
  btnPreviewFb.addEventListener('click', () => {
    if (previewState.type !== 'photo') return;
    previewState.showFb = !previewState.showFb;
    refreshPhotoPreview();
    audio.playClick(0.4);
  });

  btnPreviewCopyright.addEventListener('click', () => {
    if (previewState.type !== 'photo') return;
    previewState.showCopyright = !previewState.showCopyright;
    refreshPhotoPreview();
    audio.playClick(0.4);
  });

  // 錄影控制（60fps 高畫質 + 停止後開啟影片預覽）
  let recSeconds = 0;
  let recInterval = null;

  const stopAndPreviewRecording = async () => {
    clearInterval(recInterval);
    recInterval = null;
    recordBanner.hidden = true;
    btnRecord.classList.remove('is-recording');
    const recIcon = btnRecord.querySelector('i');
    if (recIcon) recIcon.className = 'fa-solid fa-video';

    const result = await engine.stopRecording();
    if (!result || !result.blob || result.blob.size === 0) {
      showToast('錄影時間過短，請再試一次');
      return;
    }

    const videoUrl = URL.createObjectURL(result.blob);
    previewState = {
      type: 'video',
      rawCanvas: null,
      bgTheme: currentBg,
      showFb,
      showCopyright,
      dataUrl: null,
      videoUrl,
      videoExt: result.ext,
    };

    previewTitleText.textContent = '高畫質錄影預覽';
    if (previewResBadge && result.width && result.height) {
      previewResBadge.textContent = `${result.width} × ${result.height}`;
    }
    previewImage.hidden = true;
    previewVideo.hidden = false;
    previewSigRow.hidden = true;
    previewVideo.src = videoUrl;
    previewModal.hidden = false;
  };

  btnRecord.addEventListener('click', () => {
    if (engine.isRecording) {
      stopAndPreviewRecording();
      return;
    }

    const started = engine.startRecording(
      currentBg,
      { showFb, showCopyright },
      frameCtrl.getNormalizedCrop(),
      frameCtrl.getTargetSize()
    );
    if (!started) {
      showToast('目前瀏覽器不支援畫布錄影功能');
      return;
    }

    hintBox?.classList.add('hidden');
    recSeconds = 0;
    recordTimerEl.textContent = '00:00';
    recordBanner.hidden = false;
    btnRecord.classList.add('is-recording');
    const recIcon = btnRecord.querySelector('i');
    if (recIcon) recIcon.className = 'fa-solid fa-stop';

    recInterval = setInterval(() => {
      recSeconds += 1;
      recordTimerEl.textContent = formatSeconds(recSeconds);
    }, 1000);
  });

  btnStopRecord.addEventListener('click', stopAndPreviewRecording);

  // 下載預覽中的照片或影片
  btnPreviewDownload.addEventListener('click', () => {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const link = document.createElement('a');
    if (previewState.type === 'photo' && previewState.dataUrl) {
      link.download = `TangleShen-HD-${stamp}.png`;
      link.href = previewState.dataUrl;
      link.click();
      showToast('已下載高畫質照片！');
    } else if (previewState.type === 'video' && previewState.videoUrl) {
      link.download = `TangleShen-HD-${stamp}.${previewState.videoExt}`;
      link.href = previewState.videoUrl;
      link.click();
      showToast('已下載高畫質影片！');
    }
    audio.playClick(0.5);
  });

  btnClosePreview.addEventListener('click', closePreview);
  btnPreviewCancel.addEventListener('click', closePreview);
  previewModal.addEventListener('click', (e) => {
    if (e.target === previewModal) closePreview();
  });

  // =====================================================
  // 其他互動控制（造型、開環、節數、材質、DIY 塗色、重置）
  // =====================================================
  btnResetCam?.addEventListener('click', () => {
    engine.resetCamera();
    audio.playClick(0.4);
  });

  btnJiggle.addEventListener('click', () => engine.jiggle());

  const presetBtns = document.querySelectorAll('[data-preset]');
  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      presetBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      engine.applyPreset(btn.dataset.preset, false);
      syncMotionBtns();
    });
  });

  const loopBtns = document.querySelectorAll('[data-loop]');
  loopBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const isOpen = btn.dataset.loop === 'open';
      loopBtns.forEach((b) => b.classList.toggle('active', b === btn));
      if (isOpen && engine.breathMode) {
        engine.setBreathMode(false);
        syncMotionBtns();
      }
      engine.setOpenLoop(isOpen);
      showToast(isOpen ? '已拆開成自由長鏈！' : '已磁吸扣回閉環！');
    });
  });

  const segBtns = document.querySelectorAll('[data-segments]');
  segBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const count = Number(btn.dataset.segments);
      segBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      engine.setSegmentCount(count);
      savePrefs({ segments: count, customColors: null });
      syncMotionBtns();
    });
  });

  const themeBtns = document.querySelectorAll('[data-theme]');
  themeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const theme = btn.dataset.theme;
      themeBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      engine.setTheme(theme, true);
      savePrefs({ theme, customColors: null });
      audio.playClick(0.45);
    });
  });

  const setPaintUI = (active) => {
    engine.setPaintMode(active);
    btnPaintToggle.classList.toggle('active', active);
    btnPaintToggle.setAttribute('aria-pressed', String(active));
    const labelSpan = btnPaintToggle.querySelector('span');
    if (labelSpan) labelSpan.textContent = active ? '塗色中...' : '開啟塗色';
  };

  btnPaintToggle.addEventListener('click', () => {
    const next = !engine.paintMode;
    setPaintUI(next);
    audio.playClick(0.5);
    showToast(next ? '已開啟塗色模式：點擊任一曲段即可上色' : '已切換回扭動模式');
  });

  const colorDots = document.querySelectorAll('.color-dot');
  colorDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      colorDots.forEach((d) => d.classList.remove('active'));
      dot.classList.add('active');
      engine.setPaintColor(dot.dataset.color);
      if (!engine.paintMode) {
        setPaintUI(true);
        showToast('已開啟塗色模式：點擊任一曲段即可上色');
      } else {
        audio.playClick(0.35);
      }
    });
  });

  const textureBtns = document.querySelectorAll('[data-texture]');
  textureBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tex = btn.dataset.texture;
      textureBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      engine.setTexture(tex);
      savePrefs({ texture: tex });
      audio.playClick(0.45);
    });
  });

  btnResetAll.addEventListener('click', () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
    mascotCtrl.resetPosition();
    applyBgTheme('nebula', false);
    applySignatureVisibility(true, true, false);
    setPaintUI(false);
    audio.setEnabled(true);
    audio.setProfile('plastic');
    syncSoundUI();
    engine.setOpenLoop(false);
    document.querySelectorAll('[data-loop]').forEach((b) => {
      b.classList.toggle('active', b.dataset.loop === 'closed');
    });
    engine.setSegmentCount(18);
    document.querySelectorAll('[data-segments]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.segments) === 18);
    });
    engine.setTheme('candy', true);
    document.querySelectorAll('[data-theme]').forEach((b) => {
      b.classList.toggle('active', b.dataset.theme === 'candy');
    });
    engine.setTexture('smooth');
    document.querySelectorAll('[data-texture]').forEach((b) => {
      b.classList.toggle('active', b.dataset.texture === 'smooth');
    });
    engine.resetCamera();
    showToast('已重置所有設定與吉祥物位置');
  });

  // 關於彈窗
  btnInfo.addEventListener('click', () => {
    infoModal.hidden = false;
  });
  btnCloseModal.addEventListener('click', () => {
    infoModal.hidden = true;
  });
  infoModal.addEventListener('click', (e) => {
    if (e.target === infoModal) infoModal.hidden = true;
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!previewModal.hidden) closePreview();
      if (!infoModal.hidden) infoModal.hidden = true;
    }
  });

  requestAnimationFrame(() => {
    setTimeout(() => {
      loadingOverlay?.classList.add('fade-out');
    }, 180);
  });
}

document.addEventListener('DOMContentLoaded', bootstrap);
