param(
    [string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot)
)

Add-Type -AssemblyName System.Drawing

$iconsDir = Join-Path $ProjectRoot "assets\icons"
if (-not (Test-Path -LiteralPath $iconsDir)) {
    New-Item -ItemType Directory -Path $iconsDir -Force | Out-Null
}

function Write-IcoFromPng {
    param([string]$PngPath, [string]$IcoPath)
    $pngBytes = [System.IO.File]::ReadAllBytes($PngPath)
    $ms = New-Object System.IO.MemoryStream
    $bw = New-Object System.IO.BinaryWriter($ms)
    $bw.Write([UInt16]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]1)
    $bw.Write([byte]0)
    $bw.Write([byte]0)
    $bw.Write([byte]0)
    $bw.Write([byte]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]32)
    $bw.Write([UInt32]$pngBytes.Length)
    $bw.Write([UInt32]22)
    $bw.Write($pngBytes)
    $bw.Flush()
    [System.IO.File]::WriteAllBytes($IcoPath, $ms.ToArray())
    $bw.Dispose()
    $ms.Dispose()
}

function New-KaomojiIcon {
    param(
        [string]$Kaomoji,
        [string]$OutBaseName,
        [bool]$Invert = $false
    )
    $size = 256
    $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $g.Clear([System.Drawing.Color]::Transparent)

    $bgColor = if ($Invert) { [System.Drawing.Color]::FromArgb(255, 20, 20, 20) } else { [System.Drawing.Color]::FromArgb(255, 255, 255, 255) }
    $fgColor = if ($Invert) { [System.Drawing.Color]::FromArgb(255, 255, 255, 255) } else { [System.Drawing.Color]::FromArgb(255, 20, 20, 20) }

    $pad = 12
    $w = $size - ($pad * 2)
    $bgBrush = New-Object System.Drawing.SolidBrush($bgColor)
    $borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 20, 20, 20), 10)
    $g.FillRectangle($bgBrush, $pad, $pad, $w, $w)
    $g.DrawRectangle($borderPen, $pad, $pad, $w, $w)

    # Auto-fit kaomoji font size so it fills the icon width cleanly without clipping
    $maxTextWidth = $w - 28
    $fontSize = 68
    $font = $null
    while ($fontSize -ge 28) {
        if ($font) { $font.Dispose() }
        $font = New-Object System.Drawing.Font("Microsoft YaHei UI", $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
        $measured = $g.MeasureString($Kaomoji, $font)
        if ($measured.Width -le $maxTextWidth) { break }
        $fontSize -= 4
    }

    $fgBrush = New-Object System.Drawing.SolidBrush($fgColor)
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center

    $rect = New-Object System.Drawing.RectangleF(0, 4, $size, $size)
    $g.DrawString($Kaomoji, $font, $fgBrush, $rect, $sf)

    $pngPath = Join-Path $iconsDir "$OutBaseName.png"
    $icoPath = Join-Path $iconsDir "$OutBaseName.ico"
    $bmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-IcoFromPng -PngPath $pngPath -IcoPath $icoPath

    $sf.Dispose()
    $fgBrush.Dispose()
    $font.Dispose()
    $borderPen.Dispose()
    $bgBrush.Dispose()
    $g.Dispose()
    $bmp.Dispose()
}

# Load kaomoji lookup table from data/kaomoji.json
$kaomojiPath = Join-Path $ProjectRoot "data\kaomoji.json"
$kaomojiMap = @{}
if (Test-Path -LiteralPath $kaomojiPath) {
    $kList = Get-Content -LiteralPath $kaomojiPath -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($item in $kList) {
        $kaomojiMap[[string]$item.id] = [string]$item.kaomoji
    }
}

# Main app icon: inverted B&W kaomoji :3
New-KaomojiIcon -Kaomoji ":3" -OutBaseName "app" -Invert $true

$userCharsPath = Join-Path $ProjectRoot "user-data\characters.json"
$presetsPath = Join-Path $ProjectRoot "data\presets.json"
$srcPath = if (Test-Path -LiteralPath $userCharsPath) { $userCharsPath } else { $presetsPath }

if (Test-Path -LiteralPath $srcPath) {
    $chars = Get-Content -LiteralPath $srcPath -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($c in $chars) {
        $kId = [string]$c.defaultKaomoji
        $kText = if ($kaomojiMap.ContainsKey($kId)) { $kaomojiMap[$kId] } else { "(・ω・)" }
        New-KaomojiIcon -Kaomoji $kText -OutBaseName ("char_" + $c.id) -Invert $false
    }
}

Write-Host "Kaomoji icons generated in $iconsDir"
