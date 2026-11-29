Add-Type -AssemblyName System.Drawing

$projectRoot = Split-Path -Parent $PSScriptRoot
$buildDirectory = Join-Path $projectRoot 'build'
New-Item -ItemType Directory -Path $buildDirectory -Force | Out-Null
$outputPath = Join-Path $buildDirectory 'icon.png'

$size = 512
$bitmap = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$graphics.Clear([System.Drawing.Color]::FromArgb(255, 7, 9, 17))

$backgroundRect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
$backgroundBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $backgroundRect,
  [System.Drawing.Color]::FromArgb(255, 20, 29, 58),
  [System.Drawing.Color]::FromArgb(255, 8, 8, 19),
  138
)
$graphics.FillRectangle($backgroundBrush, $backgroundRect)

$auraBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(34, 104, 135, 255))
$graphics.FillEllipse($auraBrush, 76, 76, 360, 360)

$barWidths = @(20, 20, 20, 20, 20)
$barHeights = @(138, 224, 314, 224, 138)
$barX = @(116, 181, 246, 311, 376)
for ($index = 0; $index -lt 5; $index += 1) {
  $height = $barHeights[$index]
  $x = $barX[$index]
  $y = ($size - $height) / 2
  $rect = New-Object System.Drawing.Rectangle($x, $y, $barWidths[$index], $height)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect,
    [System.Drawing.Color]::FromArgb(255, 116, 205, 255),
    [System.Drawing.Color]::FromArgb(255, 126, 101, 255),
    90
  )
  $graphics.FillRectangle($brush, $rect)
  $graphics.FillEllipse($brush, $x, $y - 10, 20, 20)
  $graphics.FillEllipse($brush, $x, $y + $height - 10, 20, 20)
  $brush.Dispose()
}

$bitmap.Save($outputPath, [System.Drawing.Imaging.ImageFormat]::Png)
$auraBrush.Dispose()
$backgroundBrush.Dispose()
$graphics.Dispose()
$bitmap.Dispose()
Write-Output $outputPath
