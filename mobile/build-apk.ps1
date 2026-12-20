param([switch]$SkipDownloads)
$ErrorActionPreference = 'Stop'
$mobileRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$toolsRoot = Join-Path $mobileRoot '.toolchain'
$downloadRoot = Join-Path $toolsRoot 'downloads'
$sdkRoot = Join-Path $toolsRoot 'android-sdk'
$jdkArchive = Join-Path $downloadRoot 'microsoft-jdk-17.zip'
$sdkArchive = Join-Path $downloadRoot 'commandlinetools.zip'
$gradleArchive = Join-Path $downloadRoot 'gradle-8.13-bin.zip'
New-Item -ItemType Directory -Force -Path $downloadRoot,$sdkRoot | Out-Null

function Get-OfficialFile([string]$Url,[string]$Path) {
  if (Test-Path -LiteralPath $Path) { return }
  if ($SkipDownloads) { throw "缺少工具：$Path" }
  Write-Host "Downloading $Url"
  Invoke-WebRequest -Uri $Url -OutFile $Path -UseBasicParsing
}

# Cached installation archives are optional once their tools are installed.
$jdkContainer = Join-Path $toolsRoot 'jdk'
function Find-RippleJdk {
  if (!(Test-Path -LiteralPath $jdkContainer -PathType Container)) { return }
  (Get-ChildItem -LiteralPath $jdkContainer -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin\java.exe') } | Select-Object -First 1).FullName
}
$jdkRoot = Find-RippleJdk
if (-not $jdkRoot) {
  Get-OfficialFile 'https://aka.ms/download-jdk/microsoft-jdk-17-windows-x64.zip' $jdkArchive
  Expand-Archive -LiteralPath $jdkArchive -DestinationPath $jdkContainer -Force
  $jdkRoot = Find-RippleJdk
}
if (-not $jdkRoot) { throw '无法定位 JDK 17' }

$gradleRoot = Join-Path $toolsRoot 'gradle-8.13'
if (-not (Test-Path -LiteralPath (Join-Path $gradleRoot 'bin\gradle.bat'))) {
  Get-OfficialFile 'https://services.gradle.org/distributions/gradle-8.13-bin.zip' $gradleArchive
  Expand-Archive -LiteralPath $gradleArchive -DestinationPath $toolsRoot -Force
}

$sdkManager = Join-Path $sdkRoot 'cmdline-tools\latest\bin\sdkmanager.bat'
if (-not (Test-Path -LiteralPath $sdkManager)) {
  Get-OfficialFile 'https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip' $sdkArchive
  $actualSdkHash = (Get-FileHash -LiteralPath $sdkArchive -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actualSdkHash -ne '90ae805d20434428bffcb699c290860f19bb5f66a67e6b330067e3de801fb04a') { throw "Android 命令行工具校验失败：$actualSdkHash" }
  $sdkTemp = Join-Path $toolsRoot 'sdk-temp'
  New-Item -ItemType Directory -Force -Path $sdkTemp | Out-Null
  Expand-Archive -LiteralPath $sdkArchive -DestinationPath $sdkTemp -Force
  $latest = Join-Path $sdkRoot 'cmdline-tools\latest'
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $latest) | Out-Null
  Move-Item -LiteralPath (Join-Path $sdkTemp 'cmdline-tools') -Destination $latest
  Remove-Item -LiteralPath $sdkTemp -Recurse -Force
}

$env:JAVA_HOME = $jdkRoot
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$yes = (1..40 | ForEach-Object { 'y' }) -join [Environment]::NewLine
$yes | & $sdkManager --sdk_root=$sdkRoot --licenses | Out-Host
& $sdkManager --sdk_root=$sdkRoot 'platform-tools' 'platforms;android-36' 'build-tools;35.0.0'
if ($LASTEXITCODE -ne 0) { throw 'Android SDK 组件安装失败' }

& (Join-Path $gradleRoot 'bin\gradle.bat') -p $mobileRoot --no-daemon --stacktrace :app:assembleDebug
if ($LASTEXITCODE -ne 0) { throw 'APK 构建失败' }

$sourceApk = Join-Path $mobileRoot 'app\build\outputs\apk\debug\app-debug.apk'
$distRoot = Join-Path (Split-Path -Parent $mobileRoot) 'dist\mobile'
New-Item -ItemType Directory -Force -Path $distRoot | Out-Null
$outputApk = Join-Path $distRoot 'Ripple-Mobile-1.5.0.apk'
Copy-Item -LiteralPath $sourceApk -Destination $outputApk -Force
$hash = (Get-FileHash -LiteralPath $outputApk -Algorithm SHA256).Hash
Write-Host "APK: $outputApk"
Write-Host "SHA256: $hash"
