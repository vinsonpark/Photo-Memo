import { useCallback, useEffect, useRef, useState } from "react"

import {
  MAX_SOURCE_SIDE,
  TARGET_LONG_SIDES,
  type MemoValues,
} from "@/lib/constants"
import {
  buildFileBaseName,
  canvasToBlob,
  clearRecent as clearRecentStore,
  deliverFile,
  isIOS,
  loadImageSource,
  loadRecent,
  loadSettings,
  rememberRecent,
  saveSettings,
  scaleSource,
  timestampString,
  todayString,
  type PhotoSource,
} from "@/lib/photo"
import { drawOverlay, fitRect, overlayGeometry, type Rect } from "@/lib/overlay"

export type EngineMode = "camera" | "editor"

/* eslint-disable @typescript-eslint/no-explicit-any */
type SpeechRecognitionLike = any

/** shadcn 토스트는 App 레이어의 Toaster가 수신하도록 윈도우 이벤트로 전달한다. */
function dispatchToast(message: string) {
  window.dispatchEvent(new CustomEvent("photo-memo-toast", { detail: message }))
}

interface EngineState {
  mode: EngineMode
  values: MemoValues
  source: PhotoSource | null
  current: PhotoSource | null
  imageRect: Rect
  view: { w: number; h: number; dpr: number }
  cameraZoom: number
  cameraOrigin: { x: number; y: number }
  cameraStream: MediaStream | null
  cameraReady: boolean
  cameraStarting: boolean
  cameraPreview: boolean
  editorZoom: { scale: number; tx: number; ty: number }
  activeRow: number
  busy: boolean
  showDate: boolean
  recognition: SpeechRecognitionLike | null
  speechRow: number
  renderQueued: boolean
}

const CAMERA_IDLE_MESSAGE = "4:3 비율 · 촬영하거나 사진을 불러오세요."

export interface EngineRefs {
  stageWrapRef: React.RefObject<HTMLDivElement | null>
  stageRef: React.RefObject<HTMLDivElement | null>
  videoRef: React.RefObject<HTMLVideoElement | null>
  cameraCanvasRef: React.RefObject<HTMLCanvasElement | null>
  photoCanvasRef: React.RefObject<HTMLCanvasElement | null>
}

export function useEngine(refs: EngineRefs) {
  const { stageWrapRef, stageRef, videoRef, cameraCanvasRef, photoCanvasRef } = refs
  const toast = dispatchToast

  const [mode, setMode] = useState<EngineMode>("camera")
  const [values, setValues] = useState<MemoValues>(() => loadSettings().values)
  const [resolutionIndex, setResolutionIndexState] = useState(
    () => loadSettings().resolutionIndex,
  )
  const [busy, setBusyState] = useState(false)
  const [busyText, setBusyText] = useState("")
  const [status, setStatus] = useState(CAMERA_IDLE_MESSAGE)
  const [activeRow, setActiveRowState] = useState(-1)
  const [cameraMessage, setCameraMessage] = useState("")
  const [cameraRetry, setCameraRetry] = useState(false)
  const [listeningRow, setListeningRow] = useState(-1)
  const [recent, setRecent] = useState(() => loadRecent())
  const [rowEditor, setRowEditor] = useState<{ index: number; open: boolean }>({
    index: -1,
    open: false,
  })
  const [dateEditorOpen, setDateEditorOpen] = useState(false)
  const [showDate, setShowDateState] = useState(() => loadSettings().showDate)

  const stateRef = useRef<EngineState>({
    mode: "camera",
    values: [null, null, null],
    source: null,
    current: null,
    imageRect: { x: 0, y: 0, w: 0, h: 0 },
    view: { w: 1, h: 1, dpr: 1 },
    cameraZoom: 1,
    cameraOrigin: { x: 0.5, y: 0.5 },
    cameraStream: null,
    cameraReady: false,
    cameraStarting: false,
    cameraPreview: false,
    editorZoom: { scale: 1, tx: 0, ty: 0 },
    activeRow: -1,
    busy: false,
    showDate: true,
    recognition: null,
    speechRow: -1,
    renderQueued: false,
  })
  const previewRef = useRef<{ kind: "rvfc" | "raf" | null; id: number; timer: number; ticks: number }>({
    kind: null,
    id: 0,
    timer: 0,
    ticks: 0,
  })

  const goToCameraRef = useRef<() => void>(() => {})

  const sync = useCallback((patch: Partial<EngineState>) => {
    Object.assign(stateRef.current, patch)
  }, [])

  /* ---------------- refs mirror ---------------- */

  const setValue = useCallback(
    (index: 0 | 1 | 2, text: string | null, persist = true) => {
      const value = text == null ? null : String(text).trim()
      const next: MemoValues = [...stateRef.current.values] as MemoValues
      next[index] = value && value.length ? value : null
      sync({ values: next })
      setValues(next)
      if (persist) saveSettings(next, resolutionIndexRef.current, stateRef.current.showDate)
      if (stateRef.current.mode === "editor") requestRender()
    },
     
    [],
  )

  const resolutionIndexRef = useRef(resolutionIndex)
  resolutionIndexRef.current = resolutionIndex

  const setValueRef = useRef(setValue)
  setValueRef.current = setValue

  /* ---------------- camera ---------------- */

  const stopCameraPreview = useCallback(() => {
    const s = stateRef.current
    s.cameraPreview = false
    const preview = previewRef.current
    if (preview.timer) {
      window.clearTimeout(preview.timer)
      preview.timer = 0
    }
    const video = videoRef.current as RVFCVideo | null
    if (preview.kind === "rvfc" && video && typeof video.cancelVideoFrameCallback === "function") {
      video.cancelVideoFrameCallback(preview.id)
    } else if (preview.kind === "raf") {
      cancelAnimationFrame(preview.id)
    }
    preview.kind = null
    preview.id = 0
    preview.ticks = 0

    const canvas = cameraCanvasRef.current
    if (canvas) {
      const ctx = canvas.getContext("2d")
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
      }
    }
  }, [])

  const drawCameraFrame = useCallback(() => {
    const canvas = cameraCanvasRef.current
    const video = videoRef.current
    const s = stateRef.current
    if (!canvas || !video) return

    const rect = canvas.getBoundingClientRect()
    const viewWidth = Math.max(1, rect.width)
    const viewHeight = Math.max(1, rect.height)
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, viewWidth, viewHeight)

    if (
      s.mode !== "camera" ||
      !s.cameraStream ||
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight
    ) {
      return
    }

    ctx.fillStyle = "#111318"
    ctx.fillRect(0, 0, viewWidth, viewHeight)

    // object-fit: cover 환산 + 핀치 확대(미리보기와 동일한 좌표)
    const scale = Math.max(viewWidth / video.videoWidth, viewHeight / video.videoHeight)
    const drawWidth = video.videoWidth * scale
    const drawHeight = video.videoHeight * scale
    const drawX = (viewWidth - drawWidth) / 2
    const drawY = (viewHeight - drawHeight) / 2

    ctx.save()
    ctx.translate(s.cameraOrigin.x * viewWidth, s.cameraOrigin.y * viewHeight)
    ctx.scale(s.cameraZoom, s.cameraZoom)
    ctx.translate(-s.cameraOrigin.x * viewWidth, -s.cameraOrigin.y * viewHeight)
    ctx.drawImage(video, drawX, drawY, drawWidth, drawHeight)
    ctx.restore()
  }, [])

  const startCameraPreview = useCallback(() => {
    stopCameraPreview()
    const s = stateRef.current
    if (!s.cameraStream || s.mode !== "camera") return

    s.cameraPreview = true
    const preview = previewRef.current
    preview.ticks = 0

    const video = videoRef.current as RVFCVideo | null
    const tick = () => {
      if (!s.cameraPreview) return
      preview.ticks++
      drawCameraFrame()
      if (video && typeof video.requestVideoFrameCallback === "function") {
        preview.kind = "rvfc"
        preview.id = video.requestVideoFrameCallback(tick)
      } else {
        preview.kind = "raf"
        preview.id = requestAnimationFrame(tick)
      }
    }
    tick()

    // rvfc가 지원되지만 발화하지 않는 환경 대비 폴백.
    if (video && typeof video.requestVideoFrameCallback === "function") {
      preview.timer = window.setTimeout(() => {
        if (!s.cameraPreview || preview.ticks > 1) return
        if (preview.kind === "rvfc" && typeof video.cancelVideoFrameCallback === "function") {
          video.cancelVideoFrameCallback(preview.id)
        }
        const rafTick = () => {
          if (!s.cameraPreview) return
          drawCameraFrame()
          preview.kind = "raf"
          preview.id = requestAnimationFrame(rafTick)
        }
        preview.kind = "raf"
        preview.id = requestAnimationFrame(rafTick)
      }, 900)
    }
  }, [drawCameraFrame, stopCameraPreview])

  const stopCamera = useCallback(() => {
    stopCameraPreview()
    const s = stateRef.current
    if (s.cameraStream) {
      s.cameraStream.getTracks().forEach((track) => track.stop())
      s.cameraStream = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
    s.cameraReady = false
  }, [stopCameraPreview])

  const playPreview = useCallback(async () => {
    const video = videoRef.current
    if (!video) return false
    try {
      await video.play()
      return true
    } catch {
      await new Promise((resolve) => window.setTimeout(resolve, 150))
      return !video.paused && video.readyState >= 2
    }
  }, [])

  const applyCameraTransform = useCallback(() => {
    const video = videoRef.current
    const s = stateRef.current
    if (video) {
      video.style.transformOrigin = `${s.cameraOrigin.x * 100}% ${s.cameraOrigin.y * 100}%`
      video.style.transform = `scale(${s.cameraZoom})`
    }
    if (s.cameraPreview) drawCameraFrame()
  }, [drawCameraFrame])

  const startCamera = useCallback(async () => {
    const s = stateRef.current
    if (s.mode !== "camera" || s.cameraStarting) return

    if (s.cameraStream && s.cameraStream.active) {
      const video = videoRef.current
      if (video) video.srcObject = s.cameraStream
      applyCameraTransform()
      const playing = await playPreview()
      s.cameraReady = playing
      setCameraRetry(!playing)
      setCameraMessage(playing ? "" : "미리보기를 시작하려면 '카메라 켜기'를 눌러주세요.")
      if (playing) {
        startCameraPreview()
        setStatus(CAMERA_IDLE_MESSAGE)
      }
      return
    }

    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraMessage("카메라를 사용하려면 HTTPS 또는 localhost로 접속하세요.")
      setCameraRetry(true)
      return
    }

    s.cameraStarting = true
    setCameraMessage("카메라를 준비하는 중…")
    setCameraRetry(false)

    const permissionHint = window.setTimeout(() => {
      if (!stateRef.current.cameraReady) {
        setCameraMessage("카메라 권한을 확인해 주세요. 권한 창이 보이면 허용을 선택하세요.")
      }
    }, 5000)

    const constraintsList: MediaStreamConstraints[] = [
      {
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 4096 },
          height: { ideal: 3072 },
          aspectRatio: { ideal: 4 / 3 },
        },
      },
      {
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          aspectRatio: { ideal: 4 / 3 },
        },
      },
      { audio: false, video: true },
    ]

    let stream: MediaStream | null = null
    let lastError: unknown = null
    try {
      for (const constraints of constraintsList) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints)
          break
        } catch (error) {
          lastError = error
          if (!shouldRetryCamera(error)) throw error
        }
      }
      if (!stream) throw lastError ?? new Error("카메라 스트림을 만들지 못했습니다.")

      if (stateRef.current.mode !== "camera") {
        stream.getTracks().forEach((t) => t.stop())
        return
      }

      s.cameraStream = stream
      const video = videoRef.current
      if (video) video.srcObject = stream
      applyCameraTransform()

      const playing = await playPreview()
      if (!playing) {
        s.cameraReady = false
        setCameraMessage("미리보기를 시작하려면 '카메라 켜기'를 눌러주세요.")
        setCameraRetry(true)
        return
      }

      s.cameraReady = true
      setCameraMessage("")
      setCameraRetry(false)
      startCameraPreview()
      setStatus(CAMERA_IDLE_MESSAGE)
    } catch (error) {
      s.cameraReady = false
      setCameraMessage(cameraErrorMessage(error))
      setCameraRetry(true)
      console.warn("Camera start failed:", error)
    } finally {
      window.clearTimeout(permissionHint)
      s.cameraStarting = false
    }
  }, [applyCameraTransform, playPreview, startCameraPreview])

  const prepareCamera = useCallback(async () => {
    let permission: string = "unknown"
    try {
      if (navigator.permissions && typeof navigator.permissions.query === "function") {
        const status = await navigator.permissions.query({ name: "camera" as PermissionName })
        permission = status.state || "unknown"
      }
    } catch {
      permission = "unknown"
    }

    if (permission === "granted") {
      void startCamera()
      return
    }
    if (permission === "denied") {
      setCameraMessage(
        "카메라 권한이 차단되어 있습니다. 브라우저의 사이트 설정에서 카메라를 허용한 뒤 '카메라 켜기'를 눌러주세요.",
      )
      setCameraRetry(true)
      return
    }

    setCameraMessage("카메라 미리보기를 시작하려면 아래 '카메라 켜기'를 눌러주세요.")
    setCameraRetry(true)
    setStatus("카메라를 켜면 4:3 미리보기가 시작됩니다.")
  }, [startCamera])

  /* ---------------- capture / import / save ---------------- */

  const captureFrame = useCallback(() => {
    const video = videoRef.current
    const vw = video?.videoWidth ?? 0
    const vh = video?.videoHeight ?? 0
    if (!video || !vw || !vh) throw new Error("카메라가 아직 준비되지 않았습니다.")

    const s = stateRef.current
    const target = TARGET_LONG_SIDES[resolutionIndexRef.current] ?? 0
    const longSide =
      target > 0 ? target : Math.min(MAX_SOURCE_SIDE, Math.max(vw, Math.round((vh * 4) / 3)))
    const width = Math.max(4, Math.round(longSide))
    const height = Math.max(3, Math.round((longSide * 3) / 4))

    // CameraX의 4:3 촬영처럼 센서 이미지를 중앙 크롭.
    let cropWidth: number
    let cropHeight: number
    if (vw / vh > 4 / 3) {
      cropHeight = vh
      cropWidth = (vh * 4) / 3
    } else {
      cropWidth = vw
      cropHeight = (vw * 3) / 4
    }
    const sourceX = (vw - cropWidth) / 2
    const sourceY = (vh - cropHeight) / 2

    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")!
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = "high"
    ctx.fillStyle = "#F2F2F2"
    ctx.fillRect(0, 0, width, height)

    ctx.save()
    ctx.translate(s.cameraOrigin.x * width, s.cameraOrigin.y * height)
    ctx.scale(s.cameraZoom, s.cameraZoom)
    ctx.translate(-s.cameraOrigin.x * width, -s.cameraOrigin.y * height)
    ctx.drawImage(video, sourceX, sourceY, cropWidth, cropHeight, 0, 0, width, height)
    ctx.restore()

    return { image: canvas, width, height }
  }, [])

  const renderExport = useCallback(() => {
    const s = stateRef.current
    const current = s.current
    if (!current) return null
    const canvas = document.createElement("canvas")
    canvas.width = current.width
    canvas.height = current.height
    const ctx = canvas.getContext("2d")!
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(current.image, 0, 0, current.width, current.height)
    drawOverlay(ctx, { x: 0, y: 0, w: current.width, h: current.height }, s.values, {
      activeRow: -1,
      editing: false,
      showDate: s.showDate,
    })
    return canvas
  }, [])

  const savePhoto = useCallback(
    async (returnToCamera: boolean) => {
      const s = stateRef.current
      if (s.busy || !s.current) return
      setBusy(true, "이미지를 저장하는 중...")
      try {
        const exportCanvas = renderExport()
        if (!exportCanvas) throw new Error("저장할 이미지가 없습니다.")
        const blob = await canvasToBlob(exportCanvas)
        const base = buildFileBaseName(s.values[0]) || `PhotoCells_${timestampString()}`
        const filename = `${base}.jpg`
        const shared = await deliverFile(blob, filename, !returnToCamera && isIOS())
        rememberRecent(s.values)
        setRecent(loadRecent())

        if (returnToCamera) {
          goToCameraRef.current()
        } else {
          setBusy(false, null)
          updateEditorStatus()
        }
        toast(shared ? "사진 앱으로 저장했습니다." : "이미지를 다운로드했습니다.")
      } catch (error) {
        setBusy(false, null)
        if (s.mode === "editor") updateEditorStatus()
        if (error instanceof Error && error.name === "AbortError") {
          toast("저장을 취소했습니다.")
        } else {
          toast(`저장 실패: ${error instanceof Error ? error.message : error}`)
        }
      }
    },
    [renderExport],
  )

  const enterEditor = useCallback(
    (source: PhotoSource) => {
      const s = stateRef.current
      s.mode = "editor"
      stopCamera()
      s.source = source
      s.current = applyResolution(source)
      s.editorZoom = { scale: 1, tx: 0, ty: 0 }
      s.activeRow = -1
      setMode("editor")
      setActiveRowState(-1)

      if (!s.values[2]) setValueRef.current(2, todayString())
      setStatus(CAMERA_IDLE_MESSAGE)
      updateEditorStatus()
      requestRender()
    },
     
    [stopCamera],
  )

  const takePhoto = useCallback(async () => {
    const s = stateRef.current
    if (s.busy) return
    const video = videoRef.current
    if (!s.cameraReady || !video?.videoWidth) {
      toast("카메라가 아직 준비되지 않았습니다.")
      return
    }

    setBusy(true, "사진 촬영 중...")
    try {
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
      )
      const shot = captureFrame()
      enterEditor(shot)
      setBusy(false, null)

      const hasMeta = Boolean(s.values[0] && s.values[1])
      if (hasMeta) await savePhotoRef.current(true)
    } catch (error) {
      setBusy(false, null)
      setStatus("사진을 처리하지 못했습니다.")
      toast(`촬영 실패: ${error instanceof Error ? error.message : error}`)
    }
  }, [captureFrame, enterEditor])

  const importPhoto = useCallback(
    async (file: File) => {
      const s = stateRef.current
      if (!file || s.busy) return
      setBusy(true, "사진 불러오는 중...")
      try {
        let source = await loadImageSource(file)
        if (Math.max(source.width, source.height) > MAX_SOURCE_SIDE) {
          source = scaleSource(source, MAX_SOURCE_SIDE)
        }
        enterEditor(source)
        setBusy(false, null)
      } catch (error) {
        setBusy(false, null)
        setStatus("사진을 불러오지 못했습니다.")
        toast(`불러오기 실패: ${error instanceof Error ? error.message : error}`)
      }
    },
    [enterEditor],
  )

  const goToCamera = useCallback(() => {
    const s = stateRef.current
    s.mode = "camera"
    s.source = null
    s.current = null
    s.editorZoom = { scale: 1, tx: 0, ty: 0 }
    s.activeRow = -1
    setMode("camera")
    setActiveRowState(-1)

    if (!s.values[2]) setValueRef.current(2, todayString())
    setBusy(false, null)
    setStatus(CAMERA_IDLE_MESSAGE)
    void startCamera()
  }, [startCamera])

  goToCameraRef.current = () => {
    goToCamera()
  }

  /* ---------------- editor render ---------------- */

  const renderPreview = useCallback(() => {
    const s = stateRef.current
    const canvas = photoCanvasRef.current
    const video = videoRef.current
    const camCanvas = cameraCanvasRef.current
    if (!canvas || !video || !camCanvas) return
    if (!s.current) return

    const { w: viewWidth, h: viewHeight, dpr } = s.view
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, viewWidth, viewHeight)
    ctx.fillStyle = "#F2F2F2"
    ctx.fillRect(0, 0, viewWidth, viewHeight)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = "high"

    const imageRect = fitRect(s.current.width, s.current.height, viewWidth, viewHeight)
    sync({ imageRect })

    const zoom = s.editorZoom
    ctx.save()
    ctx.translate(zoom.tx, zoom.ty)
    ctx.scale(zoom.scale, zoom.scale)
    ctx.drawImage(s.current.image, imageRect.x, imageRect.y, imageRect.w, imageRect.h)
    ctx.restore()

    drawOverlay(ctx, imageRect, s.values, { activeRow: s.activeRow, editing: true, showDate: s.showDate })
  }, [sync])

  const requestRender = useCallback(() => {
    const s = stateRef.current
    if (s.renderQueued) return
    s.renderQueued = true
    requestAnimationFrame(() => {
      s.renderQueued = false
      if (stateRef.current.mode === "editor") renderPreview()
    })
  }, [renderPreview])

  /* ---------------- layout ---------------- */

  const layout = useCallback(() => {
    const wrap = stageWrapRef.current
    const stage = stageRef.current
    const video = videoRef.current
    const photoCanvas = photoCanvasRef.current
    const camCanvas = cameraCanvasRef.current
    if (!wrap || !stage || !video || !photoCanvas || !camCanvas) return

    const area = wrap.getBoundingClientRect()
    const availableWidth = Math.max(1, area.width)
    const availableHeight = Math.max(1, area.height)

    let width = Math.min(availableWidth, (availableHeight * 4) / 3)
    width = Math.max(4, Math.floor(width / 4) * 4)
    const height = (width * 3) / 4

    stage.style.width = `${width}px`
    stage.style.height = `${height}px`

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    stateRef.current.view = { w: width, h: height, dpr }
    photoCanvas.width = Math.max(1, Math.round(width * dpr))
    photoCanvas.height = Math.max(1, Math.round(height * dpr))
    camCanvas.width = Math.max(1, Math.round(width * dpr))
    camCanvas.height = Math.max(1, Math.round(height * dpr))

    if (stateRef.current.mode === "editor") renderPreview()
  }, [renderPreview])

  /* ---------------- gestures ---------------- */

  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{
    startTime: number
    startX: number
    startY: number
    moved: boolean
    maxPointers: number
    pinch: {
      type: "camera" | "editor"
      startDistance: number
      startZoom?: number
      startScale?: number
      startTx?: number
      startTy?: number
      focal?: { x: number; y: number }
    } | null
  } | null>(null)

  const onPointerDown = useCallback((event: React.PointerEvent) => {
    const s = stateRef.current
    if (s.busy) return
    if (event.pointerType === "mouse" && event.button !== 0) return
    const stage = stageRef.current
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    pointers.current.set(event.pointerId, point)
    try {
      stage.setPointerCapture(event.pointerId)
    } catch {
      // 포처 캡처 실패은 무시.
    }

    if (pointers.current.size === 1) {
      gesture.current = {
        startTime: performance.now(),
        startX: point.x,
        startY: point.y,
        moved: false,
        maxPointers: 1,
        pinch: null,
      }
    } else if (pointers.current.size === 2 && gesture.current) {
      gesture.current.maxPointers = 2
      gesture.current.moved = true
      startPinch()
    }
    event.preventDefault()
  }, [])

  const startPinch = useCallback(() => {
    const s = stateRef.current
    const points = Array.from(pointers.current.values()).slice(0, 2)
    if (points.length < 2) return
    const midpoint = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 }
    const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1

    if (s.mode === "camera") {
      s.cameraOrigin = {
        x: clamp(midpoint.x / s.view.w, 0, 1),
        y: clamp(midpoint.y / s.view.h, 0, 1),
      }
      applyCameraTransform()
      gesture.current!.pinch = {
        type: "camera",
        startDistance: distance,
        startZoom: s.cameraZoom,
      }
    } else {
      gesture.current!.pinch = {
        type: "editor",
        startDistance: distance,
        startScale: s.editorZoom.scale,
        startTx: s.editorZoom.tx,
        startTy: s.editorZoom.ty,
        focal: midpoint,
      }
    }
  }, [applyCameraTransform])

  const onPointerMove = useCallback((event: React.PointerEvent) => {
    const g = gesture.current
    if (!pointers.current.has(event.pointerId) || !g) return
    const stage = stageRef.current
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    pointers.current.set(event.pointerId, point)

    if (pointers.current.size >= 2 && g.pinch) {
      const s = stateRef.current
      const points = Array.from(pointers.current.values()).slice(0, 2)
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1
      const ratio = distance / g.pinch.startDistance

      if (g.pinch.type === "camera") {
        s.cameraZoom = clamp(g.pinch.startZoom! * ratio, 1, 4)
        applyCameraTransform()
      } else {
        const scale = clamp(g.pinch.startScale! * ratio, 1, 6)
        if (scale <= 1.001) {
          s.editorZoom = { scale: 1, tx: 0, ty: 0 }
        } else {
          const scaleRatio = scale / g.pinch.startScale!
          const focal = g.pinch.focal!
          s.editorZoom = {
            scale,
            tx: focal.x - (focal.x - g.pinch.startTx!) * scaleRatio,
            ty: focal.y - (focal.y - g.pinch.startTy!) * scaleRatio,
          }
        }
        requestRender()
      }
      g.moved = true
    } else if (pointers.current.size === 1) {
      const distance = Math.hypot(point.x - g.startX, point.y - g.startY)
      if (distance > 8) g.moved = true
    }
    event.preventDefault()
  }, [applyCameraTransform, requestRender])

  const onPointerUp = useCallback(
    (event: React.PointerEvent) => {
      const point = pointers.current.get(event.pointerId)
      pointers.current.delete(event.pointerId)
      const g = gesture.current

      if (pointers.current.size === 0 && g) {
        const elapsed = performance.now() - g.startTime
        const isTap = !g.moved && g.maxPointers === 1 && elapsed < 600
        if (isTap && point) handleStageTap(point.x, point.y)
        gesture.current = null
      }
    },
     
    [],
  )

  const onPointerCancel = useCallback((event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size === 0) gesture.current = null
  }, [])

  function handleStageTap(x: number, y: number) {
    const s = stateRef.current
    if (s.mode !== "editor" || !s.current) return
    const row = rowAt(x, y)
    if (row === 2 && !s.showDate) return
    if (row >= 0) openRowEditor(row)
  }

  function rowAt(x: number, y: number): number {
    const s = stateRef.current
    const geom = overlayGeometry(s.imageRect)
    if (
      x < geom.inner.x ||
      x > geom.inner.x + geom.inner.w ||
      y < geom.inner.y ||
      y > geom.inner.y + geom.inner.h
    ) {
      return -1
    }
    return Math.min(2, Math.floor((y - geom.inner.y) / geom.rowHeight))
  }

  /* ---------------- row editor ---------------- */

  function openRowEditor(index: number) {
    if (index === 2) {
      openDateEditor()
      return
    }
    const s = stateRef.current
    s.activeRow = index
    setActiveRowState(index)
    setRowEditor({ index, open: true })
    requestRender()
  }

  function openDateEditor() {
    const s = stateRef.current
    s.activeRow = 2
    setActiveRowState(2)
    setDateEditorOpen(true)
    requestRender()
  }

  function setShowDate(value: boolean) {
    const s = stateRef.current
    s.showDate = value
    setShowDateState(value)
    if (s.activeRow === 2 && !value) {
      s.activeRow = -1
      setActiveRowState(-1)
      setDateEditorOpen(false)
    }
    saveSettings(s.values, resolutionIndexRef.current, value)
    requestRender()
  }

  function closeRowEditor(action: "cancel" | "delete" | "save", text?: string) {
    const s = stateRef.current
    const index = rowEditor.index
    if (index >= 0 && index < 2) {
      if (action === "save") setValue(index as 0 | 1, text ?? null)
      else if (action === "delete") setValue(index as 0 | 1, null)
    }
    s.activeRow = -1
    setActiveRowState(-1)
    setRowEditor({ index: -1, open: false })
    requestRender()
  }

  function closeDateEditor() {
    const s = stateRef.current
    s.activeRow = -1
    setActiveRowState(-1)
    setDateEditorOpen(false)
    requestRender()
  }

  /* ---------------- speech ---------------- */

  const startVoiceInput = useCallback(
    (index: 0 | 1) => {
      const s = stateRef.current
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      if (!SpeechRecognition) {
        toast("음성 인식을 사용할 수 없습니다.")
        return
      }

      if (s.recognition) {
        try {
          s.recognition.abort()
        } catch {
          // 무시.
        }
        s.recognition = null
        s.speechRow = -1
        setListeningRow(-1)
        return
      }

      const recognition = new SpeechRecognition()
      recognition.lang = "ko-KR"
      recognition.interimResults = false
      recognition.maxAlternatives = 1
      recognition.continuous = false

      s.recognition = recognition
      s.speechRow = index
      setListeningRow(index)

      recognition.onresult = (event: any) => {
        const result = event.results && event.results[0] && event.results[0][0]
        if (result && result.transcript) setValueRef.current(index, result.transcript)
      }
      recognition.onerror = (event: any) => {
        if (event.error !== "aborted" && event.error !== "no-speech") {
          toast("음성 인식에 실패했습니다.")
        }
      }
      recognition.onend = () => {
        if (stateRef.current.recognition === recognition) {
          stateRef.current.recognition = null
          stateRef.current.speechRow = -1
          setListeningRow(-1)
        }
      }

      try {
        recognition.start()
        toast(["위치", "내용"][index] + " 음성 입력…")
      } catch {
        s.recognition = null
        s.speechRow = -1
        setListeningRow(-1)
        toast("음성 인식을 시작할 수 없습니다.")
      }
    },
    [toast],
  )

  /* ---------------- history ---------------- */

  const pickRecent = useCallback((index: 0 | 1, value: string) => {
    setValueRef.current(index, value)
  }, [])

  const clearRecentList = useCallback((index: 0 | 1) => {
    clearRecentStore(index)
    setRecent(loadRecent())
    toast("저장 이력을 지웠습니다.")
  }, [])

  /* ---------------- resolution ---------------- */

  function applyResolution(source: PhotoSource | null): PhotoSource | null {
    if (!source) return null
    const target = TARGET_LONG_SIDES[resolutionIndexRef.current] || MAX_SOURCE_SIDE
    return scaleSource(source, target)
  }

  function setResolutionIndex(index: number) {
    const s = stateRef.current
    resolutionIndexRef.current = index
    setResolutionIndexState(index)
    saveSettings(s.values, index, s.showDate)
    if (s.mode === "editor" && s.source) {
      s.current = applyResolution(s.source)
      s.editorZoom = { scale: 1, tx: 0, ty: 0 }
      updateEditorStatus()
      requestRender()
    }
  }

  /* ---------------- helpers ---------------- */

  function setBusy(value: boolean, message: string | null) {
    stateRef.current.busy = value
    setBusyState(value)
    setBusyText(value ? message || "" : "")
    if (value && message) setStatus(message)
  }

  function updateEditorStatus() {
    const s = stateRef.current
    if (!s.current) {
      setStatus("사진을 준비하는 중...")
      return
    }
    setStatus(`사진을 탭해 위치·내용·날짜를 입력하세요 · ${s.current.width} × ${s.current.height} px`)
  }


  /* ---------------- effects ---------------- */

  useEffect(() => {
    const s = stateRef.current
    s.values = values
    s.busy = busy
    s.activeRow = activeRow
    s.showDate = showDate
  }, [values, busy, activeRow, showDate])

  // 초기 레이아웃 및 리사이즈 추적
  useEffect(() => {
    layout()
    const wrap = stageWrapRef.current
    if (!wrap) return
    let queued = false
    const observer = new ResizeObserver(() => {
      if (queued) return
      queued = true
      requestAnimationFrame(() => {
        queued = false
        layout()
      })
    })
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [layout])

  // 카메라 준비 및 visibility 처리
  useEffect(() => {
    if (window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function") {
       
      void prepareCamera()
    } else {
      setCameraMessage("카메라를 사용하려면 HTTPS 또는 localhost로 접속하세요.")
      setCameraRetry(true)
    }

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return
      const s = stateRef.current
      if (s.mode !== "camera" || s.busy) return
      const video = videoRef.current
      if (s.cameraStream?.active) {
        if (video?.paused) {
          void playPreview().then((playing) => {
            if (!playing) return
            s.cameraReady = true
            startCameraPreview()
            setStatus(CAMERA_IDLE_MESSAGE)
          })
        } else {
          startCameraPreview()
        }
        return
      }
      void startCamera()
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      stopCamera()
    }
     
  }, [])

  // 값/활성 행이 바뀌면 에디터 다시 그리기
  useEffect(() => {
    if (stateRef.current.mode === "editor") requestRender()
  }, [requestRender])

  /* ---------------- refs for late-bound functions ---------------- */

  const savePhotoRef = useRef(savePhoto)
  savePhotoRef.current = savePhoto

  /* ---------------- public api ---------------- */

  return {
    mode,
    values,
    resolutionIndex,
    busy,
    busyText,
    status,
    activeRow,
    cameraMessage,
    cameraRetry,
    listeningRow,
    recent,
    rowEditor,
    dateEditorOpen,
    openDateEditor,
    setShowDate,
    showDate,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    // actions
    startCamera: () => void startCamera(),
    capture: () => void takePhoto(),
    importFile: (file: File) => void importPhoto(file),
    save: (returnToCamera: boolean) => void savePhoto(returnToCamera),
    goToCamera: () => void goToCamera(),
    setValue,
    setResolutionIndex,
    closeRowEditor,
    closeDateEditor,
    startVoiceInput,
    pickRecent,
    clearRecentList,
    toast: (message: string) => toast(message),
  }
}

type RVFCVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (time: number) => void) => number
  cancelVideoFrameCallback?: (handle: number) => void
}

function shouldRetryCamera(error: unknown): boolean {
  const name = (error as { name?: string })?.name
  return (
    name === "OverconstrainedError" ||
    name === "ConstraintNotSatisfiedError" ||
    name === "TypeError" ||
    name === "NotReadableError"
  )
}

function cameraErrorMessage(error: unknown): string {
  const name = (error as { name?: string })?.name
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "카메라 권한이 필요합니다. '카메라 켜기'를 눌러 권한을 허용하거나 '불러오기'로 사진을 선택하세요."
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "카메라를 찾을 수 없습니다. '불러오기'로 사진을 선택할 수 있습니다."
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "카메라가 다른 앱에서 사용 중입니다. 잠시 후 '카메라 켜기'를 눌러주세요."
  }
  return "카메라를 시작하지 못했습니다. '카메라 켜기'를 다시 눌러주세요."
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}
