# Regenerates android/app/libs/NewPipeExtractor-0.27.1-android11.jar
#
# Upstream NewPipeExtractor calls URLEncoder.encode(String, Charset) and
# URLDecoder.decode(String, Charset), which only exist from Android 13 (API 33).
# On Android 11/12 those throw NoSuchMethodError and every YouTube extraction
# fails, so the jar is rewritten to use the API-1 overloads (charset name).
#
# Usage:  powershell -File tools/np-patch/build-patched-jar.ps1

$ErrorActionPreference = 'Stop'

$here     = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo     = Resolve-Path (Join-Path $here '..\..')
$version  = 'v0.27.1'
$asmUrl   = 'https://repo1.maven.org/maven2/org/ow2/asm/asm/9.7.1/asm-9.7.1.jar'
$asmJar   = Join-Path $here 'asm.jar'
$outDir   = Join-Path $repo 'android\app\libs'
$outJar   = Join-Path $outDir 'NewPipeExtractor-0.27.1-android11.jar'

$source = Get-ChildItem -Path (Join-Path $env:USERPROFILE '.gradle\caches\modules-2\files-2.1\com.github.TeamNewPipe\NewPipeExtractor') `
    -Recurse -Filter "NewPipeExtractor-$version.jar" -ErrorAction SilentlyContinue |
    Select-Object -First 1

if (-not $source) {
    Write-Host "Downloading upstream $version from JitPack..."
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
    $source = Join-Path $outDir "NewPipeExtractor-$version.jar"
    Invoke-WebRequest -Uri "https://jitpack.io/com/github/TeamNewPipe/NewPipeExtractor/$version/NewPipeExtractor-$version.jar" `
        -OutFile $source -UseBasicParsing
}

if (-not (Test-Path $asmJar)) {
    Write-Host 'Downloading ASM...'
    Invoke-WebRequest -Uri $asmUrl -OutFile $asmJar -UseBasicParsing
}

Write-Host "Compiling patcher..."
& javac -cp $asmJar -d (Join-Path $here 'out') (Join-Path $here 'PatchNewPipe.java')

New-Item -ItemType Directory -Path $outDir -Force | Out-Null

Write-Host "Patching $($source.FullName)"
& java -cp "$asmJar;$(Join-Path $here 'out')" PatchNewPipe $source $outJar

Write-Host "Done: $outJar"
