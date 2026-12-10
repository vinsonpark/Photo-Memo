(() => {
  "use strict";

  const ROW_COUNT = 3;
  const LABELS = ["위치", "내용", "날짜"];
  const MAX_SOURCE_SIDE = 4096;
  const TARGET_LONG_SIDES = [0, 4000, 3000, 2000, 1200];
  const STORAGE_KEY = "photoMemo.v1";
  const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

  const OVERLAY = {
    panelWidth: 0.31,
    lineHeight: 0.039,
    padding: 0.007,
    margin: 0,
    labelWidth: 0.30,
    rows: 3
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    stage: $("stage"),
    stageArea: $("stageArea"),
    video: $("camera"),
    cameraCanvas: $("cameraCanvas"),
    canvas: $("photoCanvas"),
    cameraPlaceholder: $("cameraPlaceholder"),
    cameraMessage: $("cameraMessage"),
    cameraRetry: $("cameraRetry"),
    busy: $("busy"),
    busyText: $("busyText"),
    resolution: $("resolution"),
    captureBtn: $("captureBtn"),
    importBtn: $("importBtn"),
    saveBtn: $("saveBtn"),
    valueLocation: $("valueLocation"),
    valueContent: $("valueContent"),
    valueDate: $("valueDate"),
    dateInput: $("dateInput"),
    micLocation: $("micLocation"),
    micContent: $("micContent"),
    historyLocation: $("historyLocation"),
    historyContent: $("historyContent"),
    status: $("statusText"),
    fileInput: $("fileInput"),
    rowDialog: $("rowDialog"),
    rowTitle: $("rowTitle"),
    rowInput: $("rowInput"),
    toast: $("toast"),
    historyMenu: $("historyMenu"),
    historyMenuTitle: $("historyMenuTitle"),
    historyMenuList: $("historyMenuList"),
    historyClear: $("historyClear")
  };

  const state = {
    mode: "camera",
    values: [null, null, null],
    resolutionIndex: 0,
    source: null,
    current: null,
    cameraStream: null,
    cameraReady: false,
    cameraStarting: false,
    cameraPreview: false,
    cameraZoom: 1,
    cameraOrigin: { x: 0.5, y: 0.5 },
    editorZoom: { scale: 1, tx: 0, ty: 0 },
    activeRow: -1,
    imageRect: { x: 0, y: 0, w: 0, h: 0 },
    view: { w: 1, h: 1, dpr: 1 },
    busy: false,
    recognition: null,
    speechRow: -1,
    renderQueued: false
  };

  let toastTimer = 0;
  let resizeQueued = false;
  let previewFallbackTimer = 0;
  let previewTicks = 0;
  const previewFrame = { kind: null, id: 0 };

  init();

  function init() {
    restoreSettings();
    syncInputs();
    bindEvents();
    layoutStage();
    ensureDefaultDate();
    updateBusyUI();

    if (window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      prepareCamera();
    } else {
      showCameraError("카메라를 사용하려면 HTTPS 또는 localhost로 접속하세요.");
    }

    registerServiceWorker();
  }

  /* ---------------- settings ---------------- */

  /* ---------------- recent input history ---------------- */

  const RECENT_KEY = "photoMemo.recent.v1";
  const MAX_RECENT = 10;

  function loadRecent() {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      const data = raw ? JSON.parse(raw) : null;
      if (data && Array.isArray(data.location) && Array.isArray(data.content)) {
        return { location: data.location, content: data.content };
      }
    } catch (error) {
      // Ignore malformed storage.
    }
    return { location: [], content: [] };
  }

  function saveRecent(data) {
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(data));
    } catch (error) {
      // Storage can be unavailable in private mode.
    }
  }

  /** Records the values used for a save; duplicates are moved to the top. */
  function rememberRecent(values) {
    const data = loadRecent();
    const buckets = [data.location, data.content];
    for (let i = 0; i < 2; i++) {
      const value = typeof values[i] === "string" ? values[i].trim() : "";
      if (!value) continue;
      const list = buckets[i];
      const at = list.indexOf(value);
      if (at !== -1) list.splice(at, 1);
      list.unshift(value);
      while (list.length > MAX_RECENT) list.pop();
    }
    saveRecent(data);
  }

  function clearRecent(index) {
    const data = loadRecent();
    const key = index === 0 ? "location" : "content";
    data[key] = [];
    saveRecent(data);
  }

  let activeMenuIndex = -1;

  function closeHistoryMenu() {
    els.historyMenu.hidden = true;
    activeMenuIndex = -1;
  }

  function renderHistoryMenu() {
    const list = els.historyMenuList;
    list.textContent = "";
    const data = loadRecent();
    const values = activeMenuIndex === 0 ? data.location : data.content;
    els.historyMenuTitle.textContent = activeMenuIndex === 0 ? "위치 저장 이력" : "내용 저장 이력";
    if (!values.length) {
      const empty = document.createElement("p");
      empty.className = "history-menu-empty";
      empty.textContent = "저장 이력이 없습니다.";
      list.appendChild(empty);
      return;
    }
    for (const value of values) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "history-menu-item";
      item.textContent = value;
      item.title = value;
      item.addEventListener("click", () => {
        setValue(activeMenuIndex, value, true);
        closeHistoryMenu();
      });
      list.appendChild(item);
    }
  }

  function openHistoryMenu(index, anchor) {
    if (activeMenuIndex === index && !els.historyMenu.hidden) {
      closeHistoryMenu();
      return;
    }
    activeMenuIndex = index;
    renderHistoryMenu();
    els.historyMenu.hidden = false;
    // Keep the menu inside the viewport.
    const rect = anchor.getBoundingClientRect();
    const menuWidth = 240;
    const menuHeight = Math.min(320, els.historyMenu.offsetHeight || 240);
    let left = rect.right - menuWidth;
    let top = rect.bottom + 6;
    if (left < 8) left = 8;
    if (top + menuHeight > window.innerHeight) top = Math.max(8, rect.top - menuHeight - 6);
    els.historyMenu.style.left = left + "px";
    els.historyMenu.style.top = top + "px";
    els.historyMenu.style.width = menuWidth + "px";
  }

  function closeHistoryMenuOnOutside(event) {
    if (els.historyMenu.hidden) return;
    if (els.historyMenu.contains(event.target)) return;
    if (event.target === els.historyLocation || event.target === els.historyContent) return;
    closeHistoryMenu();
  }

  function restoreSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (Array.isArray(saved.values)) {
        // Location and content are kept between visits; the date always starts
        // at today, matching the Android app's launch behavior.
        for (let i = 0; i < 2; i++) {
          const value = saved.values[i];
          state.values[i] = typeof value === "string" && value.trim() ? value.trim() : null;
        }
      }
      if (Number.isInteger(saved.resolutionIndex)
          && saved.resolutionIndex >= 0
          && saved.resolutionIndex < TARGET_LONG_SIDES.length) {
        state.resolutionIndex = saved.resolutionIndex;
      }
    } catch (error) {
      // Ignore malformed storage.
    }
  }

  function persistSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        values: [state.values[0], state.values[1]],
        resolutionIndex: state.resolutionIndex
      }));
    } catch (error) {
      // Storage can be unavailable in private mode.
    }
  }

  function syncInputs() {
    els.valueLocation.value = state.values[0] || "";
    els.valueContent.value = state.values[1] || "";
    els.valueDate.textContent = state.values[2] || "";
    els.dateInput.value = state.values[2] || "";
    els.resolution.value = String(state.resolutionIndex);
  }

  function setValue(index, text, syncField) {
    const value = text == null ? null : String(text).trim();
    state.values[index] = value ? value : null;

    if (syncField) {
      if (index === 2) {
        els.valueDate.textContent = state.values[2] || "";
        els.dateInput.value = state.values[2] || "";
      } else {
        const input = index === 0 ? els.valueLocation : els.valueContent;
        const target = state.values[index] || "";
        if (input.value !== target) {
          input.value = target;
        }
      }
    }

    persistSettings();
    if (state.mode === "editor") {
      requestRender();
    }
  }

  function todayString() {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }

  function ensureDefaultDate() {
    if (!state.values[2]) {
      setValue(2, todayString(), true);
    }
  }

  function hasPrefilledMeta() {
    return Boolean(state.values[0] && state.values[1]);
  }

  /* ---------------- layout ---------------- */

  function layoutStage() {
    const area = els.stageArea.getBoundingClientRect();
    const availableWidth = Math.max(1, area.width);
    const availableHeight = Math.max(1, area.height);

    let width = Math.min(availableWidth, availableHeight * 4 / 3);
    // Keep the stage on an exact 4:3 grid so the photo has no letterbox slivers.
    width = Math.max(4, Math.floor(width / 4) * 4);
    const height = width * 3 / 4;

    els.stage.style.width = `${width}px`;
    els.stage.style.height = `${height}px`;
    resizeCanvas();
    if (state.mode === "camera") {
      resizeCameraCanvas();
    }

    if (state.mode === "editor") {
      renderPreview();
    }
  }

  function resizeCanvas() {
    const rect = els.stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    state.view = { w: rect.width, h: rect.height, dpr };
    els.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    els.canvas.height = Math.max(1, Math.round(rect.height * dpr));
  }

  function requestRender() {
    if (state.renderQueued) return;
    state.renderQueued = true;
    requestAnimationFrame(() => {
      state.renderQueued = false;
      if (state.mode === "editor") {
        renderPreview();
      }
    });
  }

  /* ---------------- camera preview ---------------- */

  // Draw the live camera into a canvas instead of relying on the <video>
  // element itself. Some Chrome/GPU combinations composite the video layer as
  // black while drawImage() still receives valid frames, so the canvas is the
  // reliable preview surface. The <video> stays underneath as a fallback.
  function resizeCameraCanvas() {
    const rect = els.stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (els.cameraCanvas.width !== width) els.cameraCanvas.width = width;
    if (els.cameraCanvas.height !== height) els.cameraCanvas.height = height;
  }

  function drawCameraFrame() {
    const canvas = els.cameraCanvas;
    const video = els.video;
    if (!canvas || !video) return;

    const rect = els.stage.getBoundingClientRect();
    const viewWidth = Math.max(1, rect.width);
    const viewHeight = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewWidth, viewHeight);

    if (state.mode !== "camera" || !state.cameraStream
      || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return;
    }

    ctx.fillStyle = "#111318";
    ctx.fillRect(0, 0, viewWidth, viewHeight);

    // object-fit: cover equivalent for the live stream.
    const scale = Math.max(viewWidth / video.videoWidth, viewHeight / video.videoHeight);
    const drawWidth = video.videoWidth * scale;
    const drawHeight = video.videoHeight * scale;
    const drawX = (viewWidth - drawWidth) / 2;
    const drawY = (viewHeight - drawHeight) / 2;

    // Mirror the CSS pinch transform of the old <video> preview.
    const originX = state.cameraOrigin.x * viewWidth;
    const originY = state.cameraOrigin.y * viewHeight;
    ctx.save();
    ctx.translate(originX, originY);
    ctx.scale(state.cameraZoom, state.cameraZoom);
    ctx.translate(-originX, -originY);
    ctx.drawImage(video, drawX, drawY, drawWidth, drawHeight);
    ctx.restore();
  }

  function startCameraPreview() {
    stopCameraPreview();
    if (!state.cameraStream || state.mode !== "camera") return;

    state.cameraPreview = true;
    previewTicks = 0;
    resizeCameraCanvas();

    const tick = () => {
      if (!state.cameraPreview) return;
      previewTicks++;
      drawCameraFrame();
      if (typeof els.video.requestVideoFrameCallback === "function") {
        previewFrame.kind = "rvfc";
        previewFrame.id = els.video.requestVideoFrameCallback(tick);
      } else {
        previewFrame.kind = "raf";
        previewFrame.id = requestAnimationFrame(tick);
      }
    };
    tick();

    // If requestVideoFrameCallback is supported but never fires (some GPU or
    // remote-camera setups), fall back to a plain animation-frame loop.
    if (typeof els.video.requestVideoFrameCallback === "function") {
      previewFallbackTimer = window.setTimeout(() => {
        if (!state.cameraPreview || previewTicks > 1) return;
        if (previewFrame.kind === "rvfc"
          && typeof els.video.cancelVideoFrameCallback === "function") {
          els.video.cancelVideoFrameCallback(previewFrame.id);
        }
        const rafTick = () => {
          if (!state.cameraPreview) return;
          drawCameraFrame();
          previewFrame.kind = "raf";
          previewFrame.id = requestAnimationFrame(rafTick);
        };
        previewFrame.kind = "raf";
        previewFrame.id = requestAnimationFrame(rafTick);
      }, 900);
    }
  }

  function stopCameraPreview() {
    state.cameraPreview = false;
    clearTimeout(previewFallbackTimer);
    previewFallbackTimer = 0;
    if (previewFrame.kind === "rvfc"
      && typeof els.video.cancelVideoFrameCallback === "function") {
      els.video.cancelVideoFrameCallback(previewFrame.id);
    } else if (previewFrame.kind === "raf") {
      cancelAnimationFrame(previewFrame.id);
    }
    previewFrame.kind = null;
    previewFrame.id = 0;

    const canvas = els.cameraCanvas;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  /* ---------------- camera ---------------- */

  async function prepareCamera() {
    let permission = "unknown";
    try {
      if (navigator.permissions && typeof navigator.permissions.query === "function") {
        const status = await navigator.permissions.query({ name: "camera" });
        permission = status.state || "unknown";
      }
    } catch (error) {
      permission = "unknown";
    }

    if (permission === "granted") {
      startCamera();
      return;
    }

    if (permission === "denied") {
      showCameraError("카메라 권한이 차단되어 있습니다. 브라우저의 사이트 설정에서 카메라를 허용한 뒤 '카메라 켜기'를 눌러주세요.");
      return;
    }

    // First visit or a browser without the Permissions API: wait for a tap so
    // the permission prompt is tied to a real user gesture (required by iOS).
    els.cameraPlaceholder.hidden = false;
    els.cameraMessage.textContent = "카메라 미리보기를 시작하려면 아래 '카메라 켜기'를 눌러주세요.";
    els.cameraRetry.hidden = false;
    setStatus("카메라를 켜면 4:3 미리보기가 시작됩니다.");
  }

  async function startCamera() {
    if (state.mode !== "camera" || state.cameraStarting) return;

    if (state.cameraStream && state.cameraStream.active) {
      els.video.srcObject = state.cameraStream;
      applyCameraTransform();
      const playing = await playPreview();
      state.cameraReady = playing;
      els.cameraPlaceholder.hidden = playing;
      if (playing) {
        startCameraPreview();
        setStatus("4:3 비율 · 촬영하거나 사진을 불러오세요.");
      } else {
        showCameraError("미리보기를 시작하려면 '카메라 켜기'를 눌러주세요.");
      }
      return;
    }

    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCameraError("카메라를 사용하려면 HTTPS 또는 localhost로 접속하세요.");
      return;
    }

    state.cameraStarting = true;
    els.cameraPlaceholder.hidden = false;
    els.cameraMessage.textContent = "카메라를 준비하는 중…";
    els.cameraRetry.hidden = true;

    const permissionHint = setTimeout(() => {
      if (!state.cameraReady) {
        els.cameraMessage.textContent = "카메라 권한을 확인해 주세요. 권한 창이 보이면 허용을 선택하세요.";
      }
    }, 5000);

    // Try the best 4:3 environment camera first, then relax the constraints.
    // Some mobile browsers reject the high-resolution request outright.
    const attempts = [
      {
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 4096 },
          height: { ideal: 3072 },
          aspectRatio: { ideal: 4 / 3 }
        }
      },
      {
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          aspectRatio: { ideal: 4 / 3 }
        }
      },
      {
        audio: false,
        video: true
      }
    ];

    let stream = null;
    let lastError = null;
    try {
      for (const constraints of attempts) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (error) {
          lastError = error;
          if (!shouldRetryCamera(error)) {
            throw error;
          }
        }
      }
      if (!stream) {
        throw lastError || new Error("카메라 스트림을 만들지 못했습니다.");
      }

      if (state.mode !== "camera") {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      state.cameraStream = stream;
      els.video.srcObject = stream;
      applyCameraTransform();

      const playing = await playPreview();
      if (!playing) {
        state.cameraReady = false;
        showCameraError("미리보기를 시작하려면 '카메라 켜기'를 눌러주세요.");
        return;
      }

      state.cameraReady = true;
      els.cameraPlaceholder.hidden = true;
      startCameraPreview();
      setStatus("4:3 비율 · 촬영하거나 사진을 불러오세요.");
    } catch (error) {
      state.cameraReady = false;
      showCameraError(cameraErrorMessage(error));
      if (window.console && console.warn) {
        console.warn("Camera start failed:", error && (error.name || error.message || error));
      }
    } finally {
      clearTimeout(permissionHint);
      state.cameraStarting = false;
    }
  }

  async function playPreview() {
    try {
      await els.video.play();
      return true;
    } catch (error) {
      // Some browsers reject play() even though muted autoplay is already
      // running. Treat a live video frame as success in that case.
      await new Promise((resolve) => setTimeout(resolve, 150));
      return !els.video.paused && els.video.readyState >= 2;
    }
  }

  function shouldRetryCamera(error) {
    const name = error && error.name;
    return name === "OverconstrainedError"
      || name === "ConstraintNotSatisfiedError"
      || name === "TypeError"
      || name === "NotReadableError";
  }

  function stopCamera() {
    stopCameraPreview();
    if (state.cameraStream) {
      state.cameraStream.getTracks().forEach((track) => track.stop());
      state.cameraStream = null;
    }
    els.video.srcObject = null;
    state.cameraReady = false;
  }

  function showCameraError(message) {
    els.cameraPlaceholder.hidden = false;
    els.cameraMessage.textContent = message;
    els.cameraRetry.hidden = false;
    setStatus(message);
  }

  function cameraErrorMessage(error) {
    const name = error && error.name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      return "카메라 권한이 필요합니다. '카메라 켜기'를 눌러 권한을 허용하거나 '불러오기'로 사진을 선택하세요.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "카메라를 찾을 수 없습니다. '불러오기'로 사진을 선택할 수 있습니다.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "카메라가 다른 앱에서 사용 중입니다. 잠시 후 '카메라 켜기'를 눌러주세요.";
    }
    return "카메라를 시작하지 못했습니다. '카메라 켜기'를 다시 눌러주세요.";
  }

  function applyCameraTransform() {
    els.video.style.transformOrigin = `${state.cameraOrigin.x * 100}% ${state.cameraOrigin.y * 100}%`;
    els.video.style.transform = `scale(${state.cameraZoom})`;
    if (state.cameraPreview) {
      drawCameraFrame();
    }
  }

  function captureFrame() {
    const video = els.video;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) {
      throw new Error("카메라가 아직 준비되지 않았습니다.");
    }

    const target = selectedLongSide();
    const longSide = target > 0
      ? target
      : Math.min(MAX_SOURCE_SIDE, Math.max(vw, Math.round(vh * 4 / 3)));
    const width = Math.max(4, Math.round(longSide));
    const height = Math.max(3, Math.round(longSide * 3 / 4));

    // Match CameraX's 4:3 capture: center-crop the sensor image to 4:3.
    let cropWidth;
    let cropHeight;
    if (vw / vh > 4 / 3) {
      cropHeight = vh;
      cropWidth = vh * 4 / 3;
    } else {
      cropWidth = vw;
      cropHeight = vw * 3 / 4;
    }
    const sourceX = (vw - cropWidth) / 2;
    const sourceY = (vh - cropHeight) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#F2F2F2";
    ctx.fillRect(0, 0, width, height);

    // Replicate the preview's CSS zoom around the pinch focus.
    const focusX = state.cameraOrigin.x * width;
    const focusY = state.cameraOrigin.y * height;
    ctx.save();
    ctx.translate(focusX, focusY);
    ctx.scale(state.cameraZoom, state.cameraZoom);
    ctx.translate(-focusX, -focusY);
    ctx.drawImage(video, sourceX, sourceY, cropWidth, cropHeight, 0, 0, width, height);
    ctx.restore();

    return { image: canvas, width, height };
  }

  /* ---------------- capture / import / save ---------------- */

  async function takePhoto() {
    if (state.busy) return;
    if (!state.cameraReady || !els.video.videoWidth) {
      toast("카메라가 아직 준비되지 않았습니다.");
      return;
    }

    setBusy(true, "사진 촬영 중...");
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const shot = captureFrame();
      enterEditor(shot);
      setBusy(false, null);
      updateEditorStatus();

      if (hasPrefilledMeta()) {
        await savePhoto(true);
      }
    } catch (error) {
      setBusy(false, null);
      setStatus("사진을 처리하지 못했습니다.");
      toast(`촬영 실패: ${error.message || error}`);
    }
  }

  async function importPhoto(file) {
    if (!file || state.busy) return;
    setBusy(true, "사진 불러오는 중...");
    try {
      let source = await loadImageSource(file);
      if (Math.max(source.width, source.height) > MAX_SOURCE_SIDE) {
        source = scaleSource(source, MAX_SOURCE_SIDE);
      }
      enterEditor(source);
      setBusy(false, null);
      updateEditorStatus();
    } catch (error) {
      setBusy(false, null);
      setStatus("사진을 불러오지 못했습니다.");
      toast(`불러오기 실패: ${error.message || error}`);
    }
  }

  async function loadImageSource(file) {
    if ("createImageBitmap" in window) {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        return { image: bitmap, width: bitmap.width, height: bitmap.height };
      } catch (error) {
        // Fall through to the <img> decoder.
      }
    }

    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("이미지를 읽을 수 없습니다."));
        img.src = url;
      });
      return { image, width: image.naturalWidth, height: image.naturalHeight };
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  }

  function scaleSource(source, targetLongSide) {
    const longSide = Math.max(source.width, source.height);
    if (longSide <= targetLongSide) return source;

    const scale = targetLongSide / longSide;
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source.image, 0, 0, width, height);
    return { image: canvas, width, height };
  }

  function applyResolution(source) {
    if (!source) return null;
    const target = selectedLongSide() || MAX_SOURCE_SIDE;
    return scaleSource(source, target);
  }

  function enterEditor(source) {
    state.mode = "editor";
    stopCamera();

    state.source = source;
    state.current = applyResolution(source);
    state.editorZoom = { scale: 1, tx: 0, ty: 0 };
    state.activeRow = -1;

    ensureDefaultDate();
    els.video.hidden = true;
    els.cameraCanvas.hidden = true;
    els.canvas.hidden = false;
    els.cameraPlaceholder.hidden = true;
    els.saveBtn.disabled = false;

    updateEditorStatus();
    renderPreview();
  }

  function showCameraMode() {
    state.mode = "camera";
    state.source = null;
    state.current = null;
    state.editorZoom = { scale: 1, tx: 0, ty: 0 };
    state.activeRow = -1;

    els.canvas.hidden = true;
    els.cameraCanvas.hidden = false;
    els.video.hidden = false;
    els.saveBtn.disabled = true;

    ensureDefaultDate();
    setBusy(false, null);
    setStatus("4:3 비율 · 촬영하거나 사진을 불러오세요.");
    startCamera();
  }

  async function savePhoto(returnToCamera) {
    if (state.busy || !state.current) return;

    setBusy(true, "이미지를 저장하는 중...");
    try {
      const exportCanvas = renderExport();
      const blob = await canvasToBlob(exportCanvas);
      const filename = `${buildFileBaseName()}.jpg`;
      const shared = await deliverFile(blob, filename, !returnToCamera && isIOS());
      rememberRecent(state.values);

      if (returnToCamera) {
        showCameraMode();
        toast(shared ? "사진 앱으로 저장했습니다." : "이미지를 다운로드했습니다.");
      } else {
        setBusy(false, null);
        updateEditorStatus();
        toast(shared ? "사진 앱으로 저장했습니다." : "이미지를 다운로드했습니다.");
      }
    } catch (error) {
      setBusy(false, null);
      if (state.mode === "editor") {
        updateEditorStatus();
      }
      if (error && error.name === "AbortError") {
        toast("저장을 취소했습니다.");
      } else {
        toast(`저장 실패: ${error.message || error}`);
      }
    }
  }

  async function deliverFile(blob, filename, useShare) {
    if (useShare && navigator.canShare && navigator.share && typeof File !== "undefined") {
      try {
        const file = new File([blob], filename, { type: "image/jpeg" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: "Photo Memo" });
          return true;
        }
      } catch (error) {
        if (error && error.name === "AbortError") {
          throw error;
        }
        // Fall back to a normal download.
      }
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return false;
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("이미지 인코딩에 실패했습니다."));
      }, "image/jpeg", 0.95);
    });
  }

  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  /* ---------------- rendering ---------------- */

  function renderPreview() {
    if (!state.current) return;

    const { w: viewWidth, h: viewHeight, dpr } = state.view;
    const ctx = els.canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewWidth, viewHeight);
    ctx.fillStyle = "#F2F2F2";
    ctx.fillRect(0, 0, viewWidth, viewHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const imageRect = fitRect(state.current.width, state.current.height, viewWidth, viewHeight);
    state.imageRect = imageRect;

    const zoom = state.editorZoom;
    ctx.save();
    ctx.translate(zoom.tx, zoom.ty);
    ctx.scale(zoom.scale, zoom.scale);
    ctx.drawImage(state.current.image, imageRect.x, imageRect.y, imageRect.w, imageRect.h);
    ctx.restore();

    drawOverlay(ctx, imageRect, state.values, {
      activeRow: state.activeRow,
      editing: true
    });
  }

  function renderExport() {
    const width = state.current.width;
    const height = state.current.height;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(state.current.image, 0, 0, width, height);
    drawOverlay(ctx, { x: 0, y: 0, w: width, h: height }, state.values, {
      activeRow: -1,
      editing: false
    });
    return canvas;
  }

  function fitRect(imageWidth, imageHeight, viewWidth, viewHeight) {
    const scale = Math.min(viewWidth / imageWidth, viewHeight / imageHeight);
    const width = imageWidth * scale;
    const height = imageHeight * scale;
    return {
      x: (viewWidth - width) / 2,
      y: (viewHeight - height) / 2,
      w: width,
      h: height
    };
  }

  function overlayGeometry(imageRect) {
    const base = Math.min(imageRect.w, imageRect.h);
    const panelWidth = base * OVERLAY.panelWidth;
    const lineHeight = base * OVERLAY.lineHeight;
    const padding = base * OVERLAY.padding;
    const panelHeight = lineHeight * OVERLAY.rows + padding * 2;
    const margin = base * OVERLAY.margin;

    const panel = {
      x: imageRect.x + imageRect.w - margin - panelWidth,
      y: imageRect.y + imageRect.h - margin - panelHeight,
      w: panelWidth,
      h: panelHeight
    };
    const border = Math.max(1, panelWidth * 0.006);
    const inner = {
      x: panel.x + border,
      y: panel.y + border,
      w: panel.w - border * 2,
      h: panel.h - border * 2
    };
    return { panel, inner, border, rowHeight: inner.h / OVERLAY.rows, base };
  }

  function drawOverlay(ctx, imageRect, values, options) {
    if (!imageRect || imageRect.w <= 0 || imageRect.h <= 0) return;

    const geom = overlayGeometry(imageRect);
    const panel = geom.panel;
    const inner = geom.inner;
    const radius = Math.max(2, panel.w * 0.025);
    const gap = Math.max(1, panel.w * 0.006);
    const line = Math.max(1, panel.w * 0.004);
    const labelWidth = inner.w * OVERLAY.labelWidth;
    const rowHeight = geom.rowHeight;

    ctx.save();

    // Soft glass shadow under the panel.
    ctx.fillStyle = "rgba(0, 0, 0, 0.1216)";
    roundRectPath(ctx, panel.x, panel.y + panel.h * 0.035, panel.w, panel.h, radius);
    ctx.fill();

    roundRectPath(ctx, panel.x, panel.y, panel.w, panel.h, radius);
    ctx.save();
    ctx.clip();

    // Frosted glass body.
    const panelGradient = ctx.createLinearGradient(
      panel.x, panel.y, panel.x + panel.w, panel.y + panel.h);
    panelGradient.addColorStop(0, "rgba(255, 255, 255, 0.5490)");
    panelGradient.addColorStop(1, "rgba(201, 210, 222, 0.3020)");
    ctx.fillStyle = panelGradient;
    ctx.fillRect(panel.x, panel.y, panel.w, panel.h);

    const labelGradient = ctx.createLinearGradient(0, inner.y, 0, inner.y + inner.h);
    labelGradient.addColorStop(0, "rgba(224, 224, 224, 0.5020)");
    labelGradient.addColorStop(1, "rgba(204, 204, 204, 0.4000)");

    const valueGradient = ctx.createLinearGradient(0, inner.y, 0, inner.y + inner.h);
    valueGradient.addColorStop(0, "rgba(251, 251, 251, 0.6000)");
    valueGradient.addColorStop(1, "rgba(224, 224, 224, 0.4392)");

    const labelSize = rowHeight * 0.42;
    const maxTextSize = rowHeight * 0.44;
    const minTextSize = Math.max(4, rowHeight * 0.16);
    const textInset = rowHeight * 0.18;
    const verticalInset = rowHeight * 0.12;

    ctx.font = fontString(700, labelSize);
    ctx.fillStyle = "#3A3A3A";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let row = 0; row < OVERLAY.rows; row++) {
      const rowTop = inner.y + row * rowHeight;
      const top = rowTop + gap * 0.5;
      const bottom = rowTop + rowHeight - gap * 0.5;

      const labelCell = {
        x: inner.x + gap * 0.5,
        y: top,
        w: labelWidth - gap * 0.5,
        h: bottom - top
      };
      ctx.fillStyle = labelGradient;
      ctx.fillRect(labelCell.x, labelCell.y, labelCell.w, labelCell.h);
      ctx.font = fontString(700, labelSize);
      ctx.fillStyle = "#3A3A3A";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(LABELS[row], labelCell.x + labelCell.w / 2, labelCell.y + labelCell.h / 2);

      const valueCell = {
        x: inner.x + labelWidth + gap,
        y: top,
        w: inner.x + inner.w - gap * 0.5 - (inner.x + labelWidth + gap),
        h: bottom - top
      };
      ctx.fillStyle = valueGradient;
      ctx.fillRect(valueCell.x, valueCell.y, valueCell.w, valueCell.h);

      const value = values[row];
      if (value) {
        drawCellText(ctx, value, valueCell, row === 2, maxTextSize, minTextSize,
          textInset, verticalInset);
      }
    }

    // Crisp white separators between the glass cells.
    ctx.fillStyle = "rgba(255, 255, 255, 0.7020)";
    for (let row = 1; row < OVERLAY.rows; row++) {
      const y = inner.y + row * rowHeight;
      ctx.fillRect(inner.x, y - line * 0.5, inner.w, line);
    }
    const separatorX = inner.x + labelWidth;
    ctx.fillRect(separatorX - line * 0.5, inner.y, line, inner.h);

    // Top specular line.
    const shineInset = panel.w * 0.12;
    const shineY = panel.y + Math.max(2, panel.h * 0.015);
    ctx.fillRect(panel.x + shineInset, shineY,
      panel.w - shineInset * 2, line * 0.8);

    // Rim light.
    const strokeWidth = Math.max(1.2, panel.w * 0.005);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.7020)";
    ctx.lineWidth = strokeWidth;
    roundRectPath(ctx, panel.x + strokeWidth / 2, panel.y + strokeWidth / 2,
      panel.w - strokeWidth, panel.h - strokeWidth, radius);
    ctx.stroke();

    if (options.editing && options.activeRow >= 0 && options.activeRow < OVERLAY.rows) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.9020)";
      ctx.lineWidth = Math.max(1.5, panel.w * 0.008);
      ctx.strokeRect(inner.x, inner.y + options.activeRow * rowHeight, inner.w, rowHeight);
    }

    ctx.restore();
    ctx.restore();
  }

  function drawCellText(ctx, text, cell, singleLine, maxSize, minSize,
                         horizontalInset, verticalInset) {
    const width = cell.w - horizontalInset * 2;
    const height = cell.h - verticalInset * 2;
    if (width <= 1 || height <= 1) return;

    let size = maxSize;
    let lines = [];
    let lineHeight = size * 1.16;

    for (;;) {
      ctx.font = fontString(400, size);
      lineHeight = size * 1.16;
      lines = singleLine
        ? [ellipsize(ctx, String(text), width)]
        : wrapText(ctx, String(text), width);

      if (singleLine) break;
      if (lines.length * lineHeight <= height || size <= minSize) break;

      const next = Math.max(minSize, size * 0.9);
      if (next >= size) break;
      size = next;
    }

    const totalHeight = lines.length * lineHeight;
    const startY = cell.y + cell.h / 2 - totalHeight / 2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(cell.x, cell.y, cell.w, cell.h);
    ctx.clip();
    ctx.font = fontString(400, size);
    ctx.fillStyle = "#1F1F1F";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], cell.x + horizontalInset, startY + lineHeight * (i + 0.5));
    }
    ctx.restore();
  }

  function wrapText(ctx, text, maxWidth) {
    const paragraphs = String(text).split(/\r?\n/);
    const lines = [];

    for (const paragraph of paragraphs) {
      if (!paragraph) {
        lines.push("");
        continue;
      }

      let line = "";
      const words = paragraph.split(" ");
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
          line = candidate;
          continue;
        }

        if (line) {
          lines.push(line);
          line = "";
        }

        if (ctx.measureText(word).width <= maxWidth) {
          line = word;
          continue;
        }

        let chunk = "";
        for (const char of word) {
          const test = chunk + char;
          if (ctx.measureText(test).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = char;
          } else {
            chunk = test;
          }
        }
        line = chunk;
      }

      if (line) lines.push(line);
    }

    return lines.length ? lines : [""];
  }

  function ellipsize(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let shortened = text;
    while (shortened.length > 1
      && ctx.measureText(`${shortened}…`).width > maxWidth) {
      shortened = shortened.slice(0, -1);
    }
    return `${shortened}…`;
  }

  function fontString(weight, size) {
    return `${weight} ${size}px ${FONT_FAMILY}`;
  }

  function roundRectPath(ctx, x, y, width, height, radius) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.arcTo(x + width, y, x + width, y + r, r);
    ctx.lineTo(x + width, y + height - r);
    ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
    ctx.lineTo(x + r, y + height);
    ctx.arcTo(x, y + height, x, y + height - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  /* ---------------- row editing ---------------- */

  function rowAt(x, y) {
    const geom = overlayGeometry(state.imageRect);
    if (x < geom.inner.x || x > geom.inner.x + geom.inner.w
      || y < geom.inner.y || y > geom.inner.y + geom.inner.h) {
      return -1;
    }
    return Math.min(OVERLAY.rows - 1, Math.floor((y - geom.inner.y) / geom.rowHeight));
  }

  function handleStageTap(x, y) {
    if (state.mode !== "editor" || !state.current) return;
    const row = rowAt(x, y);
    if (row >= 0) {
      openRowEditor(row);
    }
  }

  function openRowEditor(index) {
    if (index === 2) {
      state.activeRow = 2;
      requestRender();
      openDatePicker();
      return;
    }

    state.activeRow = index;
    requestRender();

    els.rowTitle.textContent = LABELS[index];
    els.rowInput.value = state.values[index] || "";
    els.rowDialog.returnValue = "";
    if (!els.rowDialog.open) {
      els.rowDialog.showModal();
    }
    setTimeout(() => {
      els.rowInput.focus();
      els.rowInput.select();
    }, 30);
  }

  function openDatePicker() {
    try {
      if (typeof els.dateInput.showPicker === "function") {
        els.dateInput.showPicker();
        return;
      }
    } catch (error) {
      // Some browsers require the input itself to be tapped.
    }
    els.dateInput.focus();
    els.dateInput.click();
  }

  /* ---------------- speech ---------------- */

  function startVoiceInput(index) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast("음성 인식을 사용할 수 없습니다.");
      return;
    }

    if (state.recognition) {
      try {
        state.recognition.abort();
      } catch (error) {
        // Ignore.
      }
      state.recognition = null;
      state.speechRow = -1;
      updateMicUI();
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "ko-KR";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    state.recognition = recognition;
    state.speechRow = index;
    updateMicUI();

    recognition.onresult = (event) => {
      const result = event.results && event.results[0] && event.results[0][0];
      if (result && result.transcript) {
        setValue(index, result.transcript, true);
      }
    };
    recognition.onerror = (event) => {
      if (event.error !== "aborted" && event.error !== "no-speech") {
        toast("음성 인식에 실패했습니다.");
      }
    };
    recognition.onend = () => {
      if (state.recognition === recognition) {
        state.recognition = null;
        state.speechRow = -1;
        updateMicUI();
      }
    };

    try {
      recognition.start();
      toast(`${LABELS[index]} 음성 입력…`);
    } catch (error) {
      state.recognition = null;
      state.speechRow = -1;
      updateMicUI();
      toast("음성 인식을 시작할 수 없습니다.");
    }
  }

  function updateMicUI() {
    els.micLocation.classList.toggle("listening", state.speechRow === 0);
    els.micContent.classList.toggle("listening", state.speechRow === 1);
  }

  /* ---------------- pointer gestures ---------------- */

  const pointers = new Map();
  let gesture = null;

  function onPointerDown(event) {
    if (state.busy) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    const rect = els.stage.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    pointers.set(event.pointerId, point);
    try {
      els.stage.setPointerCapture(event.pointerId);
    } catch (error) {
      // Ignore capture failures.
    }

    if (pointers.size === 1) {
      gesture = {
        startTime: performance.now(),
        startX: point.x,
        startY: point.y,
        moved: false,
        maxPointers: 1,
        pinch: null
      };
    } else if (pointers.size === 2 && gesture) {
      gesture.maxPointers = 2;
      gesture.moved = true;
      startPinch();
    }

    event.preventDefault();
  }

  function startPinch() {
    const points = Array.from(pointers.values()).slice(0, 2);
    const a = points[0];
    const b = points[1];
    const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;

    if (state.mode === "camera") {
      state.cameraOrigin = {
        x: clamp(midpoint.x / state.view.w, 0, 1),
        y: clamp(midpoint.y / state.view.h, 0, 1)
      };
      gesture.pinch = {
        type: "camera",
        startDistance: distance,
        startZoom: state.cameraZoom
      };
      applyCameraTransform();
    } else {
      gesture.pinch = {
        type: "editor",
        startDistance: distance,
        startScale: state.editorZoom.scale,
        startTx: state.editorZoom.tx,
        startTy: state.editorZoom.ty,
        focal: midpoint
      };
    }
  }

  function onPointerMove(event) {
    if (!pointers.has(event.pointerId) || !gesture) return;

    const rect = els.stage.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    pointers.set(event.pointerId, point);

    if (pointers.size >= 2 && gesture.pinch) {
      const points = Array.from(pointers.values()).slice(0, 2);
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1;
      const ratio = distance / gesture.pinch.startDistance;

      if (gesture.pinch.type === "camera") {
        state.cameraZoom = clamp(gesture.pinch.startZoom * ratio, 1, 4);
        applyCameraTransform();
      } else {
        const scale = clamp(gesture.pinch.startScale * ratio, 1, 6);
        if (scale <= 1.001) {
          state.editorZoom = { scale: 1, tx: 0, ty: 0 };
        } else {
          const scaleRatio = scale / gesture.pinch.startScale;
          const focal = gesture.pinch.focal;
          state.editorZoom = {
            scale,
            tx: focal.x - (focal.x - gesture.pinch.startTx) * scaleRatio,
            ty: focal.y - (focal.y - gesture.pinch.startTy) * scaleRatio
          };
        }
        requestRender();
      }
      gesture.moved = true;
    } else if (pointers.size === 1) {
      const distance = Math.hypot(point.x - gesture.startX, point.y - gesture.startY);
      if (distance > 8) {
        gesture.moved = true;
      }
    }

    event.preventDefault();
  }

  function onPointerUp(event) {
    const point = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);

    if (pointers.size === 0 && gesture) {
      const elapsed = performance.now() - gesture.startTime;
      const isTap = !gesture.moved && gesture.maxPointers === 1 && elapsed < 600;
      if (isTap && point) {
        handleStageTap(point.x, point.y);
      }
      gesture = null;
    }
  }

  function onPointerCancel(event) {
    pointers.delete(event.pointerId);
    if (pointers.size === 0) {
      gesture = null;
    }
  }

  /* ---------------- helpers / ui ---------------- */

  function selectedLongSide() {
    if (state.resolutionIndex < 0 || state.resolutionIndex >= TARGET_LONG_SIDES.length) {
      return 0;
    }
    return TARGET_LONG_SIDES[state.resolutionIndex];
  }

  function setBusy(value, message) {
    state.busy = value;
    els.busy.hidden = !value;
    els.busyText.textContent = message || "";
    els.captureBtn.disabled = value;
    els.importBtn.disabled = value;
    els.saveBtn.disabled = value || state.mode !== "editor" || !state.current;
    els.resolution.disabled = value;
    if (value && message) {
      setStatus(message);
    }
  }

  function updateBusyUI() {
    setBusy(false, null);
  }

  function setStatus(message) {
    els.status.textContent = message;
  }

  function updateEditorStatus() {
    if (!state.current) {
      setStatus("사진을 준비하는 중...");
      return;
    }
    setStatus(`사진을 탭해 위치·내용·날짜를 입력하세요 · ${state.current.width} × ${state.current.height} px`);
  }

  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove("show");
    }, 2600);
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function timestampString() {
    const now = new Date();
    return `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`
      + `_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  }

  /** Uses the 위치 value as the file name; falls back to the old timestamped name. */
  function buildFileBaseName() {
    const location = sanitizeFileName(state.values[0]);
    return location || `PhotoCells_${timestampString()}`;
  }

  function sanitizeFileName(raw) {
    if (!raw) return "";
    let name = String(raw)
      .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^[. ]+|[. ]+$/g, "");
    if (name.length > 60) {
      name = name.slice(0, 60);
      if (/[\uD800-\uDBFF]$/.test(name)) name = name.slice(0, -1);
      name = name.replace(/[. ]+$/g, "");
    }
    return name;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  /* ---------------- events ---------------- */

  function bindEvents() {
    els.captureBtn.addEventListener("click", () => {
      if (state.mode === "editor") {
        showCameraMode();
      } else {
        takePhoto();
      }
    });

    els.importBtn.addEventListener("click", () => els.fileInput.click());
    els.fileInput.addEventListener("change", () => {
      const file = els.fileInput.files && els.fileInput.files[0];
      els.fileInput.value = "";
      if (file) importPhoto(file);
    });

    els.saveBtn.addEventListener("click", () => savePhoto(false));
    els.cameraRetry.addEventListener("click", startCamera);

    els.resolution.addEventListener("change", () => {
      state.resolutionIndex = Number.parseInt(els.resolution.value, 10) || 0;
      persistSettings();
      if (state.mode === "editor" && state.source) {
        state.current = applyResolution(state.source);
        state.editorZoom = { scale: 1, tx: 0, ty: 0 };
        updateEditorStatus();
        requestRender();
      }
    });

    for (let index = 0; index < 2; index++) {
      const input = index === 0 ? els.valueLocation : els.valueContent;
      input.addEventListener("input", () => {
        setValue(index, input.value, false);
      });
    }

    els.micLocation.addEventListener("click", () => startVoiceInput(0));
    els.micContent.addEventListener("click", () => startVoiceInput(1));

    els.historyLocation.addEventListener("click", (event) => {
      event.stopPropagation();
      openHistoryMenu(0, els.historyLocation);
    });
    els.historyContent.addEventListener("click", (event) => {
      event.stopPropagation();
      openHistoryMenu(1, els.historyContent);
    });
    els.historyClear.addEventListener("click", (event) => {
      event.stopPropagation();
      if (activeMenuIndex >= 0) {
        clearRecent(activeMenuIndex);
        renderHistoryMenu();
        toast("저장 이력을 지웠습니다.");
      }
    });
    document.addEventListener("click", closeHistoryMenuOnOutside);

    els.dateInput.addEventListener("change", () => {
      setValue(2, els.dateInput.value, true);
      state.activeRow = -1;
      requestRender();
    });
    els.dateInput.addEventListener("blur", () => {
      if (state.activeRow === 2) {
        state.activeRow = -1;
        requestRender();
      }
    });

    els.rowDialog.addEventListener("close", () => {
      const action = els.rowDialog.returnValue;
      if (state.activeRow >= 0 && state.activeRow < 2) {
        if (action === "save") {
          setValue(state.activeRow, els.rowInput.value, true);
        } else if (action === "delete") {
          setValue(state.activeRow, null, true);
        }
      }
      state.activeRow = -1;
      requestRender();
    });

    els.rowInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        els.rowDialog.close("save");
      }
    });

    els.stage.addEventListener("pointerdown", onPointerDown);
    els.stage.addEventListener("pointermove", onPointerMove);
    els.stage.addEventListener("pointerup", onPointerUp);
    els.stage.addEventListener("pointercancel", onPointerCancel);
    els.stage.addEventListener("contextmenu", (event) => event.preventDefault());

    window.addEventListener("resize", () => {
      if (resizeQueued) return;
      resizeQueued = true;
      requestAnimationFrame(() => {
        resizeQueued = false;
        layoutStage();
      });
    });
    window.addEventListener("orientationchange", () => setTimeout(layoutStage, 120));

    window.addEventListener("pagehide", stopCamera);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      if (state.mode !== "camera" || state.busy) return;
      if (state.cameraStream && state.cameraStream.active) {
        if (els.video.paused) {
          playPreview().then((playing) => {
            if (!playing) return;
            state.cameraReady = true;
            els.cameraPlaceholder.hidden = true;
            startCameraPreview();
            setStatus("4:3 비율 · 촬영하거나 사진을 불러오세요.");
          });
        } else {
          startCameraPreview();
        }
        return;
      }
      startCamera();
    });
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) {
      return;
    }
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        // The app still works without offline caching.
      });
    });
  }
})();
