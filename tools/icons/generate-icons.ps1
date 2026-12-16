# Generates every app icon and the splash logo from icon_app.jpg.
#
# The source is a rounded-square illustration on a white background, so the
# white corners are clipped away with a slightly larger rounded mask before
# compositing. Outputs:
#
#   assets/icon.png             1024  launcher icon (dark background)
#   assets/adaptive-icon.png    1024  adaptive foreground (transparent, safe zone)
#   assets/splash-icon.png       512  splash logo (transparent)
#   assets/favicon.png            48  web favicon
#   res/mipmap-*/ic_launcher.png            48..192
#   res/mipmap-*/ic_launcher_round.png      48..192
#   res/mipmap-*/ic_launcher_foreground.png 108..432
#   res/drawable-*/splashscreen_logo.png    200..800
#
# Usage: powershell -File tools/icons/generate-icons.ps1

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$here   = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo   = Resolve-Path (Join-Path $here '..\..')
$source = Join-Path $repo 'icon_app.jpg'
$res    = Join-Path $repo 'android\app\src\main\res'
$assets = Join-Path $repo 'assets'

$background = [System.Drawing.ColorTranslator]::FromHtml('#121212')

# The illustration's own corner radius is ~14.6% of its side; clipping at 17%
# guarantees no white sliver is left.
$sourceRadius = 0.17

function New-RoundedPath([double]$w, [double]$h, [double]$radius) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $radius * 2

    if ($radius -le 0) {
        $path.AddRectangle((New-Object System.Drawing.RectangleF 0, 0, $w, $h))
        return $path
    }

    $path.AddArc(0, 0, $d, $d, 180, 90)
    $path.AddArc($w - $d, 0, $d, $d, 270, 90)
    $path.AddArc($w - $d, $h - $d, $d, $d, 0, 90)
    $path.AddArc(0, $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

function New-Icon {
    param(
        [System.Drawing.Image]$Image,
        [int]$Size,
        [double]$Scale,               # 1.0 = logo fills the canvas
        [double]$Radius,              # rounded-corner ratio of the logo
        [System.Drawing.Color]$Background,
        [string]$Path,
        [switch]$Round                # circular clip (legacy round launcher icon)
    )

    $bitmap = New-Object System.Drawing.Bitmap $Size, $Size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.Clear($Background)

    $logoSize = [int][math]::Round($Size * $Scale)
    $offset = [int](($Size - $logoSize) / 2)

    $clip = if ($Round) {
        $p = New-Object System.Drawing.Drawing2D.GraphicsPath
        $p.AddEllipse(0, 0, $Size - 1, $Size - 1)
        $p
    } else {
        New-RoundedPath $logoSize $logoSize ($logoSize * $Radius)
    }

    $state = $graphics.Save()
    if ($Round) {
        $graphics.SetClip($clip)
    } else {
        $graphics.TranslateTransform($offset, $offset)
        $graphics.SetClip($clip)
    }

    $graphics.DrawImage($Image, 0, 0, $logoSize, $logoSize)
    $graphics.Restore($state)

    $directory = Split-Path -Parent $Path
    if (-not (Test-Path $directory)) {
        New-Item -ItemType Directory -Path $directory -Force | Out-Null
    }

    $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)

    $graphics.Dispose()
    $bitmap.Dispose()
    $clip.Dispose()
}

$raw = [System.Drawing.Image]::FromFile($source)

# Work on a square canvas with the white corners already removed, so every
# output can be scaled from it.
$master = New-Object System.Drawing.Bitmap 2048, 2048, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$masterGraphics = [System.Drawing.Graphics]::FromImage($master)
$masterGraphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$masterGraphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$masterGraphics.Clear([System.Drawing.Color]::Transparent)

$masterClip = New-RoundedPath 2048 2048 (2048 * $sourceRadius)
$masterGraphics.SetClip($masterClip)
$masterGraphics.DrawImage($raw, 0, 0, 2048, 2048)
$masterGraphics.Dispose()
$masterClip.Dispose()
$raw.Dispose()

Write-Host 'Generating assets/ ...'

New-Icon -Image $master -Size 1024 -Scale 0.90 -Radius 0.20 -Background $background `
    -Path (Join-Path $assets 'icon.png')

New-Icon -Image $master -Size 1024 -Scale 0.62 -Radius 0.24 -Background ([System.Drawing.Color]::Transparent) `
    -Path (Join-Path $assets 'adaptive-icon.png')

New-Icon -Image $master -Size 512 -Scale 1.0 -Radius 0.17 -Background ([System.Drawing.Color]::Transparent) `
    -Path (Join-Path $assets 'splash-icon.png')

New-Icon -Image $master -Size 48 -Scale 0.90 -Radius 0.20 -Background $background `
    -Path (Join-Path $assets 'favicon.png')

Write-Host 'Generating android mipmaps ...'

$mipmaps = @(
    @{ Dir = 'mdpi';    Launcher = 48;  Foreground = 108; Splash = 200 },
    @{ Dir = 'hdpi';    Launcher = 72;  Foreground = 162; Splash = 300 },
    @{ Dir = 'xhdpi';   Launcher = 96;  Foreground = 216; Splash = 400 },
    @{ Dir = 'xxhdpi';  Launcher = 144; Foreground = 324; Splash = 600 },
    @{ Dir = 'xxxhdpi'; Launcher = 192; Foreground = 432; Splash = 800 }
)

foreach ($density in $mipmaps) {
    $mapDir = Join-Path $res ("mipmap-" + $density.Dir)

    New-Icon -Image $master -Size $density.Launcher -Scale 0.90 -Radius 0.20 -Background $background `
        -Path (Join-Path $mapDir 'ic_launcher.png')

    New-Icon -Image $master -Size $density.Launcher -Scale 0.92 -Radius 0 -Background $background -Round `
        -Path (Join-Path $mapDir 'ic_launcher_round.png')

    # Adaptive foreground: content must stay inside the 66dp safe zone of 108dp.
    New-Icon -Image $master -Size $density.Foreground -Scale 0.62 -Radius 0.24 `
        -Background ([System.Drawing.Color]::Transparent) `
        -Path (Join-Path $mapDir 'ic_launcher_foreground.png')

    New-Icon -Image $master -Size $density.Splash -Scale 1.0 -Radius 0.17 `
        -Background ([System.Drawing.Color]::Transparent) `
        -Path (Join-Path $res (('drawable-' + $density.Dir) + '\splashscreen_logo.png'))
}

$master.Dispose()

# AAPT2 refuses to have both ic_launcher.png and ic_launcher.webp in one folder.
Get-ChildItem -Path $res -Recurse -Filter '*.webp' | Remove-Item -Force

Write-Host 'Done.'
