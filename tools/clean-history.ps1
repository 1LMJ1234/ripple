param([switch]$Apply)
$ErrorActionPreference = 'Stop'
$workspace = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$current = (Get-Content -LiteralPath (Join-Path $workspace 'package.json') -Raw | ConvertFrom-Json).version
$release = [IO.Path]::GetFullPath((Join-Path $workspace "dist/release-$current"))
$evidence = [IO.Path]::GetFullPath((Join-Path $workspace "artifacts/qa-$($current -replace '\.0$','')"))
$executable = Join-Path $release "Ripple-$current-Windows-x64.exe"
if (!(Test-Path -LiteralPath $executable)) { throw 'Build the current executable before cleaning.' }
$keepTools = @('advanced-audio-contract.md','prepare-audio-fixtures.js','render-app-icon.ps1','run-layout-qa.js','run-native-ui-qa.js','run-next-stage-qa.js','run-queue-qa.js','verify-runtime-package.js','run-desktop-qa.js','qa-library.js','qa-popovers.js','qa-pcm-playback.js','clean-history.ps1','run-current-qa.ps1','write-current-acceptance.js')
$targets = [Collections.Generic.List[object]]::new()
function Add-Target($item) {
  $targetPath = [IO.Path]::GetFullPath($item.FullName)
  if (!$targetPath.StartsWith($workspace + '\',[StringComparison]::OrdinalIgnoreCase)) { throw "Outside workspace: $targetPath" }
  $currentBuildTemp = $targetPath -eq (Join-Path $release 'win-unpacked') -or $targetPath -eq (Join-Path $release 'builder-debug.yml') -or $targetPath -eq (Join-Path $release '.icon-ico')
  $currentQaTemp = $item.DirectoryName -eq $evidence -or $item.Parent.FullName -eq $evidence
  $currentQaTemp = $currentQaTemp -and ($item.Name -eq 'baseline' -or $item.Name -like 'source-*' -or $item.Name -like 'final-runs*.log')
  if ($targetPath -eq $release -or $targetPath -eq $evidence -or ($targetPath.StartsWith($release+'\',[StringComparison]::OrdinalIgnoreCase) -and !$currentBuildTemp) -or ($targetPath.StartsWith($evidence+'\',[StringComparison]::OrdinalIgnoreCase) -and !$currentQaTemp)) { throw "Refusing current output: $targetPath" }
  if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw "Refusing linked target: $targetPath" }
  $targets.Add($item)
}
Get-ChildItem -LiteralPath (Join-Path $workspace 'dist') -Directory | Where-Object { ($_.Name -like 'release-*' -and $_.FullName -ne $release) -or $_.Name -like 'visual-checks-*' -or $_.Name -eq 'promo-video-qa' } | ForEach-Object { Add-Target $_ }
Get-ChildItem -LiteralPath (Join-Path $workspace 'dist') -File | Where-Object { $_.Extension -in '.exe','.png','.json','.log','.yml' } | ForEach-Object { Add-Target $_ }
Get-ChildItem -LiteralPath (Join-Path $workspace 'dist/mobile') -File | Where-Object { $_.Name -match '^Ripple-Mobile-\d+\.\d+\.\d+\.apk$' -and $_.Name -ne 'Ripple-Mobile-1.5.0.apk' } | ForEach-Object { Add-Target $_ }
Get-ChildItem -LiteralPath (Join-Path $workspace 'artifacts') -Directory | Where-Object { $_.Name -like 'qa-*' -and $_.FullName -ne $evidence } | ForEach-Object { Add-Target $_ }
Get-ChildItem -LiteralPath $workspace -File | Where-Object { ($_.Name -like 'RELEASE-*.md' -and $_.Name -ne "RELEASE-$current.md") -or $_.Name -like 'tune-check-*.json' } | ForEach-Object { Add-Target $_ }
Get-ChildItem -LiteralPath $PSScriptRoot -File | Where-Object { $_.Name -notin $keepTools } | ForEach-Object { Add-Target $_ }
Get-ChildItem -LiteralPath $evidence -Directory | Where-Object { $_.Name -eq 'baseline' -or $_.Name -like 'source-*' } | ForEach-Object { Add-Target $_ }
Get-ChildItem -LiteralPath $evidence -File | Where-Object { $_.Name -like 'final-runs*.log' } | ForEach-Object { Add-Target $_ }
Get-ChildItem -LiteralPath $release -Force | Where-Object { $_.Name -in 'win-unpacked','builder-debug.yml','.icon-ico' } | ForEach-Object { Add-Target $_ }
$records = foreach ($item in $targets) {
  $files = if ($item.PSIsContainer) { @(Get-ChildItem -LiteralPath $item.FullName -File -Recurse -Force) } else { @($item) }
  if ($item.PSIsContainer -and @(Get-ChildItem -LiteralPath $item.FullName -Recurse -Force | Where-Object { ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 }).Count) { throw "Linked child in $($item.FullName)" }
  [pscustomobject]@{ path=$item.FullName.Substring($workspace.Length+1); directory=$item.PSIsContainer; files=$files.Count; bytes=($files | Measure-Object Length -Sum).Sum }
}
$fixtures = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'fixtures/audio') -File -Filter '*.wav' | ForEach-Object { [pscustomobject]@{ file=$_.Name; sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash } })
if ($fixtures.Count -lt 10) { throw 'Audio fixture migration incomplete.' }
$manifest = [ordered]@{ version=$current; applied=[bool]$Apply; timestamp=(Get-Date).ToString('o'); currentExeSha256=(Get-FileHash -LiteralPath $executable -Algorithm SHA256).Hash; targets=@($records); files=($records | Measure-Object files -Sum).Sum; bytes=($records | Measure-Object bytes -Sum).Sum; fixtureHashes=$fixtures; preserved=@('src','node_modules','mobile source and toolchain','latest mobile APK','MP4 creative assets','build/icon.png','user prompt documents','requirements and scene design inputs','user AppData') }
if ($Apply) {
  foreach ($name in @('final-layout-common','final-layout-small','final-motion-common','final-motion-small','final-next-stage')) {
    $reportName = if ($name -eq 'final-next-stage') { 'next-stage-qa.json' } elseif ($name -like 'final-motion-*') { 'menu-motion-qa.json' } else { 'ui-qa.json' }
    $qa = Get-Content -LiteralPath (Join-Path $evidence "$name/$reportName") -Raw | ConvertFrom-Json
    if (!$qa.ok -or $qa.packagedSource.exeSha256 -ne $manifest.currentExeSha256.ToLowerInvariant()) { throw "Current EXE verification missing: $name" }
  }
  $manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $evidence 'cleanup-manifest.json') -Encoding UTF8
  foreach ($item in $targets) { Remove-Item -LiteralPath $item.FullName -Recurse -Force }
  foreach ($fixture in $fixtures) { if ((Get-FileHash -LiteralPath (Join-Path $PSScriptRoot "fixtures/audio/$($fixture.file)") -Algorithm SHA256).Hash -ne $fixture.sha256) { throw 'Fixture changed during cleanup.' } }
  if ((Get-FileHash -LiteralPath $executable -Algorithm SHA256).Hash -ne $manifest.currentExeSha256) { throw 'Current EXE changed during cleanup.' }
}
[pscustomobject]@{ applied=[bool]$Apply; targets=$records.Count; files=$manifest.files; bytes=$manifest.bytes; gigabytes=[math]::Round($manifest.bytes/1GB,2) } | ConvertTo-Json
