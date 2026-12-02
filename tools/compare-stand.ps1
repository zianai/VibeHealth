Add-Type -AssemblyName System.Drawing
$root = (Get-Location).Path
$outDir = Join-Path $root 'tools\out'

# frame-0 | frame-1 | frame-3 并排：看头滞后与躯干摆动
$frames = @('frame-0.png', 'frame-1.png', 'frame-3.png')
$cropDefs = @(
  @{ n = 'cmp-head'; x = 120; y = 10; w = 210; h = 175 },
  @{ n = 'cmp-torso'; x = 130; y = 150; w = 200; h = 130 }
)
foreach ($c in $cropDefs) {
  $scale = 3
  $cw = 3 * $c.w
  $ch = 3 * $c.h
  $gap = 8
  $totalW = 3 * $cw + 2 * $gap
  Write-Output "canvas $totalW x $ch"
  $canvas = New-Object System.Drawing.Bitmap -ArgumentList $totalW, $ch
  $g = [System.Drawing.Graphics]::FromImage($canvas)
  $bg = [System.Drawing.Color]::FromArgb(255, 40, 40, 46)
  $g.Clear($bg)
  for ($i = 0; $i -lt 3; $i = $i + 1) {
    $f = $frames[$i]
    $imgPath = Join-Path $outDir $f
    $img = [System.Drawing.Bitmap]::FromFile($imgPath)
    $ox = $i * ($cw + $gap)
    $srcRect = New-Object System.Drawing.Rectangle -ArgumentList $c.x, $c.y, $c.w, $c.h
    $dstRect = New-Object System.Drawing.Rectangle -ArgumentList $ox, 0, $cw, $ch
    $g.DrawImage($img, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    $img.Dispose()
  }
  $g.Dispose()
  $outPath = Join-Path $outDir ("zoom-" + $c.n + ".png")
  $canvas.Save($outPath)
  $canvas.Dispose()
  Write-Output "saved $outPath"
}
Write-Output 'done'
