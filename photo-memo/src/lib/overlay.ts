import { LABELS, OVERLAY } from "@/lib/constants"

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'

export function fitRect(
  imageWidth: number,
  imageHeight: number,
  viewWidth: number,
  viewHeight: number,
): Rect {
  const scale = Math.min(viewWidth / imageWidth, viewHeight / imageHeight)
  const width = imageWidth * scale
  const height = imageHeight * scale
  return {
    x: (viewWidth - width) / 2,
    y: (viewHeight - height) / 2,
    w: width,
    h: height,
  }
}

export function overlayGeometry(imageRect: Rect) {
  const base = Math.min(imageRect.w, imageRect.h)
  const panelWidth = base * OVERLAY.panelWidth
  const lineHeight = base * OVERLAY.lineHeight
  const padding = base * OVERLAY.padding
  const panelHeight = lineHeight * OVERLAY.rows + padding * 2
  const margin = base * OVERLAY.margin

  const panel = {
    x: imageRect.x + imageRect.w - margin - panelWidth,
    y: imageRect.y + imageRect.h - margin - panelHeight,
    w: panelWidth,
    h: panelHeight,
  }
  const border = Math.max(1, panelWidth * 0.006)
  const inner = {
    x: panel.x + border,
    y: panel.y + border,
    w: panel.w - border * 2,
    h: panel.h - border * 2,
  }
  return { panel, inner, border, rowHeight: inner.h / OVERLAY.rows, base }
}

/** 이미지 표 위에 위치·내용·날짜 글래스 표를 그린다. */
export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  imageRect: Rect,
  values: readonly (string | null)[],
  options: { activeRow: number; editing: boolean; showDate?: boolean },
) {
  if (!imageRect || imageRect.w <= 0 || imageRect.h <= 0) return

  const geom = overlayGeometry(imageRect)
  const panel = geom.panel
  const inner = geom.inner
  const radius = Math.max(2, panel.w * 0.025)
  const gap = Math.max(1, panel.w * 0.006)
  const line = Math.max(1, panel.w * 0.004)
  const labelWidth = inner.w * OVERLAY.labelWidth
  const rowHeight = geom.rowHeight

  ctx.save()

  // 패널 아래 부드러운 � 그림자.
  ctx.fillStyle = "rgba(0, 0, 0, 0.1216)"
  roundRectPath(ctx, panel.x, panel.y + panel.h * 0.035, panel.w, panel.h, radius)
  ctx.fill()

  roundRectPath(ctx, panel.x, panel.y, panel.w, panel.h, radius)
  ctx.save()
  ctx.clip()

  // 반투명 글래스 본체.
  const panelGradient = ctx.createLinearGradient(
    panel.x,
    panel.y,
    panel.x + panel.w,
    panel.y + panel.h,
  )
  panelGradient.addColorStop(0, "rgba(255, 255, 255, 0.5490)")
  panelGradient.addColorStop(1, "rgba(201, 210, 222, 0.3020)")
  ctx.fillStyle = panelGradient
  ctx.fillRect(panel.x, panel.y, panel.w, panel.h)

  const labelGradient = ctx.createLinearGradient(0, inner.y, 0, inner.y + inner.h)
  labelGradient.addColorStop(0, "rgba(224, 224, 224, 0.5020)")
  labelGradient.addColorStop(1, "rgba(204, 204, 204, 0.4000)")

  const valueGradient = ctx.createLinearGradient(0, inner.y, 0, inner.y + inner.h)
  valueGradient.addColorStop(0, "rgba(251, 251, 251, 0.6000)")
  valueGradient.addColorStop(1, "rgba(224, 224, 224, 0.4392)")

  const labelSize = rowHeight * 0.42
  const maxTextSize = rowHeight * 0.44
  const minTextSize = Math.max(4, rowHeight * 0.16)
  const textInset = rowHeight * 0.18
  const verticalInset = rowHeight * 0.12

  ctx.textAlign = "center"
  ctx.textBaseline = "middle"

  for (let row = 0; row < OVERLAY.rows; row++) {
    const rowTop = inner.y + row * rowHeight
    const top = rowTop + gap * 0.5
    const bottom = rowTop + rowHeight - gap * 0.5

    const labelCell = {
      x: inner.x + gap * 0.5,
      y: top,
      w: labelWidth - gap * 0.5,
      h: bottom - top,
    }
    ctx.fillStyle = labelGradient
    ctx.fillRect(labelCell.x, labelCell.y, labelCell.w, labelCell.h)
    ctx.font = fontString(700, labelSize)
    ctx.fillStyle = "#3A3A3A"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(LABELS[row], labelCell.x + labelCell.w / 2, labelCell.y + labelCell.h / 2)

    const valueCell = {
      x: inner.x + labelWidth + gap,
      y: top,
      w: inner.x + inner.w - gap * 0.5 - (inner.x + labelWidth + gap),
      h: bottom - top,
    }
    ctx.fillStyle = valueGradient
    ctx.fillRect(valueCell.x, valueCell.y, valueCell.w, valueCell.h)

    const value = row === 2 && options.showDate === false ? null : values[row]
    if (value) {
      drawCellText(ctx, value, valueCell, row === 2, maxTextSize, minTextSize, textInset, verticalInset)
    }
  }

  // 셀 사이의 하얀 구분선.
  ctx.fillStyle = "rgba(255, 255, 255, 0.7020)"
  for (let row = 1; row < OVERLAY.rows; row++) {
    const y = inner.y + row * rowHeight
    ctx.fillRect(inner.x, y - line * 0.5, inner.w, line)
  }
  const separatorX = inner.x + labelWidth
  ctx.fillRect(separatorX - line * 0.5, inner.y, line, inner.h)

  // 상단 반사광 라인.
  const shineInset = panel.w * 0.12
  const shineY = panel.y + Math.max(2, panel.h * 0.015)
  ctx.fillRect(panel.x + shineInset, shineY, panel.w - shineInset * 2, line * 0.8)

  // 테두리 리듬 라이트.
  const strokeWidth = Math.max(1.2, panel.w * 0.005)
  ctx.strokeStyle = "rgba(255, 255, 255, 0.7020)"
  ctx.lineWidth = strokeWidth
  roundRectPath(
    ctx,
    panel.x + strokeWidth / 2,
    panel.y + strokeWidth / 2,
    panel.w - strokeWidth,
    panel.h - strokeWidth,
    radius,
  )
  ctx.stroke()

  if (options.editing && options.activeRow >= 0 && options.activeRow < OVERLAY.rows) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9020)"
    ctx.lineWidth = Math.max(1.5, panel.w * 0.008)
    ctx.strokeRect(inner.x, inner.y + options.activeRow * rowHeight, inner.w, rowHeight)
  }

  ctx.restore()
  ctx.restore()
}

function drawCellText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cell: Rect,
  singleLine: boolean,
  maxSize: number,
  minSize: number,
  horizontalInset: number,
  verticalInset: number,
) {
  const width = cell.w - horizontalInset * 2
  const height = cell.h - verticalInset * 2
  if (width <= 1 || height <= 1) return

  let size = maxSize
  let lines: string[]
  let lineHeight: number

  for (;;) {
    ctx.font = fontString(400, size)
    lineHeight = size * 1.16
    lines = singleLine ? [ellipsize(ctx, String(text), width)] : wrapText(ctx, String(text), width)

    if (singleLine) break
    if (lines.length * lineHeight <= height || size <= minSize) break

    const next = Math.max(minSize, size * 0.9)
    if (next >= size) break
    size = next
  }

  const totalHeight = lines.length * lineHeight
  const startY = cell.y + cell.h / 2 - totalHeight / 2

  ctx.save()
  ctx.beginPath()
  ctx.rect(cell.x, cell.y, cell.w, cell.h)
  ctx.clip()
  ctx.font = fontString(400, size)
  ctx.fillStyle = "#1F1F1F"
  ctx.textAlign = "left"
  ctx.textBaseline = "middle"
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], cell.x + horizontalInset, startY + lineHeight * (i + 0.5))
  }
  ctx.restore()
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const limit = maxWidth
  const paragraphs = String(text).split(/\r?\n/)
  const lines: string[] = []

  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push("")
      continue
    }

    let line = ""
    const words = paragraph.split(" ")
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (ctx.measureText(candidate).width <= limit) {
        line = candidate
        continue
      }

      if (line) {
        lines.push(line)
      }

      if (ctx.measureText(word).width <= limit) {
        line = word
        continue
      }

      let chunk = ""
      for (const char of word) {
        const test = chunk + char
        if (ctx.measureText(test).width > limit && chunk) {
          lines.push(chunk)
          chunk = char
        } else {
          chunk = test
        }
      }
      line = chunk
    }

    if (line) lines.push(line)
  }

  return lines.length ? lines : [""]
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text
  let shortened = text
  while (shortened.length > 1 && ctx.measureText(`${shortened}…`).width > maxWidth) {
    shortened = shortened.slice(0, -1)
  }
  return `${shortened}…`
}

function fontString(weight: number, size: number) {
  return `${weight} ${size}px ${FONT_FAMILY}`
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.arcTo(x + width, y, x + width, y + r, r)
  ctx.lineTo(x + width, y + height - r)
  ctx.arcTo(x + width, y + height, x + width - r, y + height, r)
  ctx.lineTo(x + r, y + height)
  ctx.arcTo(x, y + height, x, y + height - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}
