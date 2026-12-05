# Sinh icon PWA (giai đoạn 10) giống favicon.svg: nền đỏ son #b4231b, chữ 学 trắng ngà. Chạy trên Windows (System.Drawing):
#   powershell -ExecutionPolicy Bypass -File scripts/pwa/make-icons.ps1
# Kết quả ghi vào apps/web/public/icons/.
Add-Type -AssemblyName System.Drawing

$out = Join-Path $PSScriptRoot "..\..\apps\web\public\icons"
New-Item -ItemType Directory -Force $out | Out-Null

function New-Icon([int]$size, [string]$name, [bool]$maskable) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.Clear([System.Drawing.Color]::Transparent)
  $red = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(180, 35, 27))
  if ($maskable) {
    # Maskable: phủ kín nền, chữ nằm trong vùng an toàn (80% giữa).
    $g.FillRectangle($red, 0, 0, $size, $size)
    $fontPx = $size * 0.45
  } else {
    $r = [int]($size * 0.22)
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $path.AddArc(0, 0, $d, $d, 180, 90)
    $path.AddArc($size - $d, 0, $d, $d, 270, 90)
    $path.AddArc($size - $d, $size - $d, $d, $d, 0, 90)
    $path.AddArc(0, $size - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    $g.FillPath($red, $path)
    $fontPx = $size * 0.6
  }
  $fontName = "Microsoft YaHei"
  $font = New-Object System.Drawing.Font $fontName, ([single]$fontPx), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = [System.Drawing.StringAlignment]::Center
  $fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
  $rect = New-Object System.Drawing.RectangleF 0, ([single]($size * 0.02)), $size, $size
  $g.DrawString([string][char]0x5B66, $font, [System.Drawing.Brushes]::White, $rect, $fmt)
  $bmp.Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

New-Icon 192 "icon-192.png" $false
New-Icon 512 "icon-512.png" $false
New-Icon 512 "maskable-512.png" $true
New-Icon 180 "apple-touch-icon.png" $true
Write-Output "Đã ghi icon vào $out"
