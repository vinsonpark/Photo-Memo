import { MAX_RECENT, RECENT_KEY, SETTINGS_KEY, type MemoValues, type RecentInputs } from "@/lib/constants"

export interface PhotoSource {
  image: CanvasImageSource & { width: number; height: number }
  width: number
  height: number
}

export function todayString(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
}

export function timestampString(): string {
  const now = new Date()
  return (
    `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}` +
    `_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`
  )
}

export function pad2(value: number): string {
  return String(value).padStart(2, "0")
}

/** 위치 값을 파일명으로 사용한다. 비어 있으면 빈 문자열을 반환한다. */
export function buildFileBaseName(location: string | null): string {
  return sanitizeFileName(location)
}

export function sanitizeFileName(raw: string | null): string {
  if (!raw) return ""
  let name = String(raw)
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[. ]+|[. ]+$/g, "")
  if (name.length > 60) {
    name = name.slice(0, 60)
    if (/[\uD800-\uDBFF]$/.test(name)) name = name.slice(0, -1)
    name = name.replace(/[. ]+$/g, "")
  }
  return name
}

export function isIOS(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  )
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error("이미지 인코딩에 실패했습니다."))
      },
      "image/jpeg",
      0.95,
    )
  })
}

export async function loadImageSource(file: File): Promise<PhotoSource> {
  if ("createImageBitmap" in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
      return { image: bitmap, width: bitmap.width, height: bitmap.height }
    } catch {
      // <img> 디코더로 폴백.
    }
  }

  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error("이미지를 읽을 수 없습니다."))
      img.src = url
    })
    return { image, width: image.naturalWidth, height: image.naturalHeight }
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
}

export function scaleSource(source: PhotoSource, targetLongSide: number): PhotoSource {
  const longSide = Math.max(source.width, source.height)
  if (longSide <= targetLongSide) return source

  const scale = targetLongSide / longSide
  const width = Math.max(1, Math.round(source.width * scale))
  const height = Math.max(1, Math.round(source.height * scale))
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(source.image, 0, 0, width, height)
  return { image: canvas, width, height }
}

/** 파일 다운로드. iOS에서는 공유 시트를 먼저 시도한다. */
export async function deliverFile(blob: Blob, filename: string, useShare: boolean): Promise<boolean> {
  if (useShare && navigator.canShare && navigator.share && typeof File !== "undefined") {
    try {
      const file = new File([blob], filename, { type: "image/jpeg" })
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Photo Memo" })
        return true
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw error
      // 일반 다운로드로는 진행.
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.rel = "noopener"
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  return false
}

/* ---------------- persistence ---------------- */

export function loadSettings(): { values: MemoValues; resolutionIndex: number; showDate: boolean } {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { values: [null, null, null], resolutionIndex: 0, showDate: true }
    const saved = JSON.parse(raw)
    const values: MemoValues = [null, null, null]
    if (Array.isArray(saved.values)) {
      for (let i = 0; i < 2; i++) {
        const value = saved.values[i]
        values[i] = typeof value === "string" && value.trim() ? value.trim() : null
      }
    }
    let resolutionIndex = 0
    if (Number.isInteger(saved.resolutionIndex) && saved.resolutionIndex >= 0 && saved.resolutionIndex < 5) {
      resolutionIndex = saved.resolutionIndex
    }
    const showDate = saved.showDate !== false
    return { values, resolutionIndex, showDate }
  } catch {
    return { values: [null, null, null], resolutionIndex: 0, showDate: true }
  }
}

export function saveSettings(values: MemoValues, resolutionIndex: number, showDate: boolean) {
  try {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ values: [values[0], values[1]], resolutionIndex, showDate }),
    )
  } catch {
    // 시크릿 모드 등 저장 실패은 무시.
  }
}

export function loadRecent(): RecentInputs {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    const data = raw ? JSON.parse(raw) : null
    if (data && Array.isArray(data.location) && Array.isArray(data.content)) {
      return { location: data.location, content: data.content }
    }
  } catch {
    // 손상된 저장값은 무시.
  }
  return { location: [], content: [] }
}

export function saveRecent(data: RecentInputs) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(data))
  } catch {
    // 무시.
  }
}

/** 저장에 사용된 위치/내용을 이력에 남긴다. 중복은 맨 위로 이동. */
export function rememberRecent(values: MemoValues) {
  const data = loadRecent()
  const buckets = [data.location, data.content]
  for (let i = 0; i < 2; i++) {
    const value = typeof values[i] === "string" ? (values[i] as string).trim() : ""
    if (!value) continue
    const list = buckets[i]
    const at = list.indexOf(value)
    if (at !== -1) list.splice(at, 1)
    list.unshift(value)
    while (list.length > MAX_RECENT) list.pop()
  }
  saveRecent(data)
}

export function clearRecent(index: number) {
  const data = loadRecent()
  const key = index === 0 ? "location" : "content"
  data[key] = []
  saveRecent(data)
}
