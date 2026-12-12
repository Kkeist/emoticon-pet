param(
    [string]$CharId = "",
    [string]$TargetDir = "",
    [string]$ExePath = ""
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$projectRoot = Split-Path -Parent $PSScriptRoot
$makeIcons = Join-Path $PSScriptRoot "make-icons.ps1"
if (Test-Path -LiteralPath $makeIcons) {
    & powershell -NoProfile -ExecutionPolicy Bypass -File $makeIcons -ProjectRoot $projectRoot | Out-Null
}

$desktop = [Environment]::GetFolderPath("Desktop")
if ([string]::IsNullOrWhiteSpace($TargetDir)) {
    $TargetDir = Join-Path $desktop "emoticon-pet"
}

if (-not (Test-Path -LiteralPath $TargetDir)) {
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
}

$wscriptExe = Join-Path $env:SystemRoot "System32\wscript.exe"
$launchVbs = Join-Path $PSScriptRoot "launch.vbs"
$iconsDir = Join-Path $projectRoot "assets\icons"
$shell = New-Object -ComObject WScript.Shell
$createdFiles = @()

function New-AppShortcut {
    param(
        [string]$ShortcutName,
        [string]$ExtraArg,
        [string]$IconFile
    )
    $lnkPath = Join-Path $TargetDir "$ShortcutName.lnk"
    $sc = $shell.CreateShortcut($lnkPath)
    if (-not [string]::IsNullOrWhiteSpace($ExePath) -and (Test-Path -LiteralPath $ExePath)) {
        $sc.TargetPath = $ExePath
        $sc.Arguments = $ExtraArg
        $sc.WorkingDirectory = Split-Path -Parent $ExePath
    } else {
        $sc.TargetPath = $wscriptExe
        $sc.Arguments = "`"$launchVbs`" $ExtraArg"
        $sc.WorkingDirectory = $projectRoot
    }
    if (Test-Path -LiteralPath $IconFile) {
        $sc.IconLocation = "$IconFile,0"
    }
    $sc.Save()
    return "$ShortcutName.lnk"
}

if ([string]::IsNullOrWhiteSpace($CharId) -or $CharId -eq "__manager__") {
    $createdFiles += (New-AppShortcut -ShortcutName "emoticon pet" -ExtraArg "--manager" -IconFile (Join-Path $iconsDir "app.ico"))
}

if ($CharId -ne "__manager__") {
    $userCharsPath = Join-Path $projectRoot "user-data\characters.json"
    $presetsPath = Join-Path $projectRoot "data\presets.json"
    $srcPath = if (Test-Path -LiteralPath $userCharsPath) { $userCharsPath } else { $presetsPath }

    if (Test-Path -LiteralPath $srcPath) {
        $chars = Get-Content -LiteralPath $srcPath -Raw -Encoding UTF8 | ConvertFrom-Json
        foreach ($c in $chars) {
            if (-not [string]::IsNullOrWhiteSpace($CharId) -and $c.id -ne $CharId) { continue }
            $safeName = ([string]$c.name) -replace '[\\/:*?"<>|]', '_'
            $ico = Join-Path $iconsDir ("char_" + $c.id + ".ico")
            if (-not (Test-Path -LiteralPath $ico)) {
                $ico = Join-Path $iconsDir "app.ico"
            }
            $createdFiles += (New-AppShortcut -ShortcutName ("pet-" + $safeName) -ExtraArg ("--char=" + $c.id) -IconFile $ico)
        }
    }
}

@{
    ok = $true
    targetDir = $TargetDir
    files = $createdFiles
} | ConvertTo-Json -Compress
