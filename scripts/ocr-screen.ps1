param(
    [string]$ImagePath = ""
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ownTemp = $false
$targetFile = $ImagePath

if ([string]::IsNullOrWhiteSpace($targetFile)) {
    $targetFile = Join-Path $env:TEMP ("rp_ocr_" + [Guid]::NewGuid().ToString("N") + ".png")
    $ownTemp = $true
}

try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime

    if ($ownTemp) {
        Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class DpiAwareHelper {
    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();
}
"@ -ErrorAction SilentlyContinue
        try { [void][DpiAwareHelper]::SetProcessDPIAware() } catch {}

        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
        $bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
        $gfx = [System.Drawing.Graphics]::FromImage($bmp)
        $gfx.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
        $bmp.Save($targetFile, [System.Drawing.Imaging.ImageFormat]::Png)
        $gfx.Dispose()
        $bmp.Dispose()
    }

    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and
        $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]

    function Await-WinRt($WinRtTask, $ResultType) {
        $netTask = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
        $netTask.Wait(-1) | Out-Null
        return $netTask.Result
    }

    [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
    [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
    [Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
    [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null

    $storageFile = Await-WinRt ([Windows.Storage.StorageFile]::GetFileFromPathAsync($targetFile)) ([Windows.Storage.StorageFile])
    $stream = Await-WinRt ($storageFile.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await-WinRt ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $softwareBmp = Await-WinRt ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

    $engine = $null
    $langs = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages
    foreach ($lang in $langs) {
        if ($lang.LanguageTag -like 'zh*') {
            $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
            if ($null -ne $engine) { break }
        }
    }
    if ($null -eq $engine) {
        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    }
    if ($null -eq $engine) {
        @{ ok = $false; error = "系统未安装可用的 OCR 语言包" } | ConvertTo-Json -Compress
        exit 0
    }

    $ocrResult = Await-WinRt ($engine.RecognizeAsync($softwareBmp)) ([Windows.Media.Ocr.OcrResult])
    $lines = @()
    foreach ($line in $ocrResult.Lines) {
        $t = $line.Text.Trim()
        if ($t.Length -gt 0) { $lines += $t }
    }
    $stream.Dispose()

    @{
        ok = $true
        text = ($lines -join "`n")
        linesCount = $lines.Count
    } | ConvertTo-Json -Compress
} catch {
    @{
        ok = $false
        error = $_.Exception.Message
    } | ConvertTo-Json -Compress
} finally {
    if ($ownTemp -and (Test-Path -LiteralPath $targetFile)) {
        Remove-Item -LiteralPath $targetFile -Force -ErrorAction SilentlyContinue
    }
}
