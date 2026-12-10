# Photo Memo 앱 아이콘 생성 스크립트 (System.Drawing 사용)
# 결과물: icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot "..\icons"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-RoundedRect([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90) | Out-Null
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90) | Out-Null
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90) | Out-Null
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 180) | Out-Null
  $p.CloseFigure()
  return $p
}

function Draw-Glyph($g, $size, $scale) {
  # 흰색 사진 액자 + 해 + 산 (经典的 이미지 글리프)
  $white = [System.Drawing.Color]::White
  $frameW = $size * 0.62 * $scale
  $frameH = $frameW * 0.74
  $gx = ($size - $frameW) / 2
  $gy = ($size - $frameH) / 2

  $pen = New-Object System.Drawing.Pen($white, ($size * 0.055 * $scale))
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $rr = New-RoundedRect $gx $gy $frameW $frameH ($size * 0.06 * $scale)
  $g.DrawPath($pen, $rr)

  # 해 (sun)
  $sunR = $size * 0.055 * $scale
  $sunCx = $gx + $frameW * 0.72
  $sunCy = $gy + $frameH * 0.30
  $g.FillEllipse([System.Drawing.SolidBrush]::new($white), ($sunCx - $sunR), ($sunCy - $sunR), ($sunR * 2), ($sunR * 2))

  # 산 (mountains) - 액자 하단에 밀착
  $pad = $size * 0.03 * $scale
  $bx0 = $gx + $pad; $bx1 = $gx + $frameW - $pad
  $byTop = $gy + $pad; $byBot = $gy + $frameH - $pad
  $mid = $byTop + ($byBot - $byTop) * 0.45
  $pts = @(
    [System.Drawing.PointF]::new($bx0, $byBot),
    [System.Drawing.PointF]::new($bx0 + ($bx1 - $bx0) * 0.38, $mid),
    [System.Drawing.PointF]::new($bx0 + ($bx1 - $bx0) * 0.58, $mid + ($byBot - $mid) * 0.35),
    [System.Drawing.PointF]::new($bx0 + ($bx1 - $bx0) * 0.75, $mid - ($byBot - $mid) * 0.10),
    [System.Drawing.PointF]::new($bx1, $byBot)
  )
  $g.FillPolygon([System.Drawing.SolidBrush]::new($white), $pts)

  # 초록 메모 핀Accent (Photo Memo의 메모 표시)
  $pinR = $size * 0.075 * $scale
  $pinCx = $gx + $frameW * 0.82
  $pinCy = $gy + $frameH * 0.82
  $pin = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 34, 197, 94))
  $g.FillEllipse($pin, ($pinCx - $pinR), ($pinCy - $pinR), ($pinR * 2), ($pinR * 2))

  $pen.Dispose(); $rr.Dispose(); $pin.Dispose()
}

function New-Icon {
  param([int]$size, [string]$file, [bool]$fullBleed = $false, [bool]$transparent = $false)

  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic

  if (-not $transparent) {
    # 세로 그라디언트 배경 (클립 방식으로 둥근 사각형 채우기)
    $rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
    $top = [System.Drawing.Color]::FromArgb(255, 74, 123, 232)
    $bot = [System.Drawing.Color]::FromArgb(255, 46, 91, 198)
    $lg = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $top, $bot, [System.Drawing.Drawing2D.LinearGradientMode]::Vertical)
    if ($fullBleed) {
      $g.FillRectangle($lg, 0, 0, $size, $size)
    } else {
      $r = $size * 0.18
      $rr = New-RoundedRect 0 0 $size $size $r
      $g.SetClip($rr, [System.Drawing.Drawing2D.CombineMode]::Replace)
      $g.FillRectangle($lg, 0, 0, $size, $size)
      $g.ResetClip()
      $rr.Dispose()
    }
    $lg.Dispose()
  }

  $glyphScale = if ($fullBleed) { 0.78 } else { 1.0 }
  Draw-Glyph $g $size $glyphScale

  $bmp.Save((Join-Path $outDir $file), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

New-Icon -size 192 -file "icon-192.png"
New-Icon -size 512 -file "icon-512.png"
New-Icon -size 512 -file "icon-maskable-512.png" -fullBleed $true
New-Icon -size 180 -file "apple-touch-icon.png" -fullBleed $true
Write-Host "icons -> $((Resolve-Path $outDir))"
