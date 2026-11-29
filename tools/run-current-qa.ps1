param([int]$StartAt = 0)
$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $taskRoot
$taskVersion = (Get-Content package.json -Raw | ConvertFrom-Json).version
$taskExe = "dist/release-$taskVersion/Ripple-$taskVersion-Windows-x64.exe"
$taskOut = "artifacts/qa-$($taskVersion -replace '\.0$','')"
# Portable launchers share an extraction mutex: run native EXE checks sequentially.
$cases = @(
  @('run-layout-qa.js','final-layout-common','common'),
  @('run-layout-qa.js','final-layout-small','small'),
  @('run-native-ui-qa.js','final-motion-common','common'),
  @('run-native-ui-qa.js','final-motion-small','small'),
  @('run-next-stage-qa.js','final-next-stage','common','full'),
  @('run-next-stage-qa.js','final-next-stage-small','small','full'),
  @('run-layout-qa.js','final-layout-wide','wide'),
  @('run-layout-qa.js','final-layout-dpi2','dpi2'),
  @('run-queue-qa.js','final-queue','small')
)
function Reset-QaProfile([string]$directory) {
  $qaBase = [IO.Path]::GetFullPath((Join-Path $taskRoot $taskOut))
  $qaProfile = [IO.Path]::GetFullPath((Join-Path $qaBase "$directory/profile"))
  if (!$qaProfile.StartsWith($qaBase+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'QA profile outside evidence directory.' }
  if (Test-Path -LiteralPath $qaProfile) { Remove-Item -LiteralPath $qaProfile -Recurse -Force }
}
for ($caseIndex=$StartAt; $caseIndex -lt $cases.Count; $caseIndex++) {
  $case=$cases[$caseIndex]
  Reset-QaProfile $case[1]
  Write-Output "Checking $($case[1])"
  $extra = @($case | Select-Object -Skip 3)
  & node "tools/$($case[0])" $taskExe "$taskOut/$($case[1])" $case[2] @extra
  if ($LASTEXITCODE -ne 0) { throw "Native QA failed: $($case[1])" }
}
$env:RIPPLE_QA_COMPACT = '1'
foreach ($script in @('qa-pcm-playback','qa-library','qa-popovers')) {
  Reset-QaProfile "final-$script"
  Write-Output "Checking $script"
  & node tools/run-desktop-qa.js $taskExe "tools/$script.js" "$taskOut/final-$script"
  if ($LASTEXITCODE -ne 0) { throw "Native QA failed: $script" }
}
