Add-Type -AssemblyName System.Drawing
$root = (Get-Location).Path
$srcPath = Join-Path $root 'src\poses\stand.png'
$outDir = Join-Path $root 'tools\out'
$src = [System.Drawing.Bitmap]::FromFile($srcPath)
Write-Output "loaded: $($src.Width)x$($src.Height)"

$crops = @(
  @{ n = 'stand-head'; x = 130; y = 10; w = 190; h = 170 },
  @{ n = 'stand-hem'; x = 100; y = 240; w = 260; h = 95 }
)

foreach ($c in $crops) {
  $scale = 4
  $bw = $c.w * $scale
  $bh = $c.h * $scale
  $bmp = New-Object System.Drawing.Bitmap($bw, $bh)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
  $srcRect = New-Object System.Drawing.Rectangle($c.x, $c.y, $c.w, $c.h)
  $dstRect = New-Object System.Drawing.Rectangle(0, 0, $bw, $bh)
  $g.DrawImage($src, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()
  $outPath = Join-Path $outDir ("zoom-" + $c.n + ".png")
  $bmp.Save($outPath)
  $bmp.Dispose()
  Write-Output "saved $outPath"
}
$src.Dispose()
Write-Output 'done'
