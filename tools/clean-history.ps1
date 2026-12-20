# Windows release housekeeping. Default is read-only. Never remove a portable
# EXE, another release, historical archives, tools, profiles or QA evidence.
[CmdletBinding()]
param([switch]$Apply, [string]$SevenZipPath)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$current = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
if ($current -cnotmatch '^\d+\.\d+\.\d+$') { throw 'Unexpected version in package.json.' }
$release = Join-Path $root "dist\release-$current"
$folder = Join-Path $release 'win-unpacked'
$exe = Join-Path $release "Ripple-$current-Windows-x64.exe"
$relative = "dist\release-$current\win-unpacked"

function Assert-RippleLocalPath([string]$FilePath) {
  $full = [IO.Path]::GetFullPath($FilePath)
  if (!$full.StartsWith($root + '\',[StringComparison]::OrdinalIgnoreCase) -or
      $full.Substring($root.Length).Contains(':') -or
      (Resolve-Path -LiteralPath $full).ProviderPath -ne $full) { throw "Unexpected location: $full" }
  while ($full) {
    if ([IO.File]::GetAttributes($full) -band [IO.FileAttributes]::ReparsePoint) { throw "Link skipped: $full" }
    if ($full -eq $root) { return }
    $full = [IO.Path]::GetDirectoryName($full)
  }
  throw 'Path outside the Ripple project.'
}

function Get-RippleUnpackedItems {
  # Inspect each directory before descending. Never follow a junction.
  $pending = [Collections.Generic.Stack[string]]::new()
  $pending.Push($folder)
  while ($pending.Count) {
    $dir = $pending.Pop()
    Assert-RippleLocalPath $dir
    foreach ($item in (Get-ChildItem -LiteralPath $dir -Force)) {
      Assert-RippleLocalPath $item.FullName
      if ($item.PSIsContainer) { $pending.Push($item.FullName) }
      $item
    }
  }
}

function Get-RippleSevenZip {
  if ($SevenZipPath) { return (Get-Item -LiteralPath $SevenZipPath -ErrorAction Stop).FullName }
  $cache = Join-Path $env:LOCALAPPDATA 'electron-builder\Cache'
  if (Test-Path -LiteralPath $cache) {
    $candidates = @(Get-ChildItem -Path "$cache\7zip@*\7zip-win-x64-*\bin\7za.exe" -File |
      Sort-Object LastWriteTime -Descending)
    if ($candidates.Count) { return $candidates[0].FullName }
  }
  $installed = Join-Path $env:ProgramFiles '7-Zip\7z.exe'
  if (Test-Path -LiteralPath $installed -PathType Leaf) { return $installed }
  throw 'No 7-Zip reader found. Specify -SevenZipPath to verify the portable build.'
}

function Get-RippleArchiveEntries([string]$Reader) {
  $lines = & $Reader l -ba -slt -sccUTF-8 -- $exe
  if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect portable archive.' }
  $seen = @{}
  foreach ($block in (($lines -join [Environment]::NewLine) -split '\r?\n\r?\n')) {
    if (!$block.Trim()) { continue }
    $info = @{}
    foreach ($line in ($block -split '\r?\n')) {
      if ($line -match '^([^=]+?) = (.*)$') { $info[$Matches[1]] = $Matches[2] }
    }
    $name = ([string]$info.Path).Replace('/','\')
    if (!$name -or $seen.ContainsKey($name) -or $info.Size -notmatch '^\d+$' -or
        $info.Encrypted -ne '-' -or $info.Attributes -notmatch '^(A|D)$') { throw "Unknown entry: $name" }
    $seen[$name] = $true
    [pscustomobject]@{ name=$name; length=[long]$info.Size; directory=$info.Attributes -eq 'D' }
  }
  if (!$seen['Ripple.exe'] -or !$seen['resources\app.asar']) { throw 'Not a Ripple desktop package.' }
}

function Confirm-RippleArchiveBytes([string]$Reader, $Entries, $LocalFiles) {
  # Read an uncompressed byte stream only. Extract no files or paths to disk.
  # 7-Zip emits bytes in archive order. Any unexpected ordering fails closed.
  $start = [Diagnostics.ProcessStartInfo]::new()
  $start.UseShellExecute = $false
  $start.CreateNoWindow = $true
  $start.FileName = $Reader
  $start.Arguments = 'x -so -bd -bb0 -- "' + $exe + '"'
  $start.RedirectStandardOutput = $true
  $process = [Diagnostics.Process]::Start($start)
  $buffer = [byte[]]::new(256KB)
  try {
    $inputStream = $process.StandardOutput.BaseStream
    foreach ($entry in $Entries) {
      if ($entry.directory) { continue }
      $sha = [Security.Cryptography.SHA256]::Create()
      try {
        $remaining = $entry.length
        while ($remaining -gt 0) {
          $read = $inputStream.Read($buffer,0,[int][Math]::Min([long]$buffer.Length,$remaining))
          if (!$read) { throw "Truncated archive at $($entry.name)" }
          [void]$sha.TransformBlock($buffer,0,$read,$buffer,0)
          $remaining -= $read
        }
        [void]$sha.TransformFinalBlock($buffer,0,0)
        $entryHash = [BitConverter]::ToString($sha.Hash).Replace('-','')
        if ($entryHash -ne $LocalFiles[$entry.name].hash) { throw "Different file: $($entry.name)" }
      } finally { $sha.Dispose() }
    }
    if ($inputStream.ReadByte() -ne -1) { throw 'Excess archive data.' }
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw 'Portable package could not be decoded.' }
  } finally {
    if (!$process.HasExited) { $process.Kill() }
    $process.Dispose()
  }
}

function Confirm-RippleIdle {
  $running = Get-CimInstance Win32_Process -Filter "Name LIKE 'Ripple%' OR Name='electron.exe'" -ErrorAction Stop
  foreach ($p in $running) {
    foreach ($s in @($p.ExecutablePath,$p.CommandLine)) {
      if ($s -and $s.IndexOf($folder,[StringComparison]::OrdinalIgnoreCase) -ge 0) {
        throw 'Close the running unpacked application before removing it.'
      }
    }
  }
}

$summary = [ordered]@{version=$current; applied=$false; targets=0; files=0; bytes=0L; gigabytes=0}
if (!(Test-Path -LiteralPath $folder)) {
  $summary | ConvertTo-Json
  return
}
Assert-RippleLocalPath $folder
Assert-RippleLocalPath $exe
if ($folder -cne (Join-Path $root $relative) -or !(Test-Path -LiteralPath $folder -PathType Container)) {
  throw 'Unexpected unpacked directory.'
}

$exeHash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash
$reader = Get-RippleSevenZip
$entries = @(Get-RippleArchiveEntries $reader)
$items = @(Get-RippleUnpackedItems)
if ($entries.Count -ne $items.Count) { throw 'Entries differ. The unpacked directory is preserved.' }
$local = @{}
foreach ($item in $items) {
  $name = $item.FullName.Substring($folder.Length+1)
  $local[$name] = [pscustomobject]@{item=$item;hash=''}
}
foreach ($entry in $entries) {
  $match = $local[$entry.name]
  if (!$match -or $entry.directory -ne $match.item.PSIsContainer -or
      (!$entry.directory -and $entry.length -ne $match.item.Length)) { throw "Unmatched: $($entry.name)" }
  if (!$entry.directory) {
    $match.hash = (Get-FileHash -LiteralPath $match.item.FullName -Algorithm SHA256).Hash
    $summary.bytes += $entry.length
    $summary.files++
  }
}
Confirm-RippleArchiveBytes $reader $entries $local
$summary.gigabytes = [math]::Round($summary.bytes / 1GB, 3)
$summary.targets = 1
$summary.path = $relative
$summary.currentExeSha256 = $exeHash
if ($Apply) {
  Confirm-RippleIdle
  # Recheck ALL files before removing any. Unknown or modified content survives.
  $check = @(Get-RippleUnpackedItems)
  if ($check.Count -ne $items.Count) { throw 'The unpacked directory changed.' }
  foreach ($item in $check) {
    $expected = $local[$item.FullName.Substring($folder.Length+1)]
    if (!$expected -or $item.PSIsContainer -ne $expected.item.PSIsContainer -or
        (!$item.PSIsContainer -and (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash -ne $expected.hash)) {
      throw "Unpacked data changed: $($item.Name)"
    }
  }
  $evidence = Join-Path $root "artifacts\qa-$current"
  foreach ($path in @((Join-Path $root 'artifacts'),$evidence)) {
    if (!(Test-Path -LiteralPath $path)) { [void][IO.Directory]::CreateDirectory($path) }
    Assert-RippleLocalPath $path
  }
  $manifest = Join-Path $evidence 'cleanup-manifest.json'
  if (Test-Path -LiteralPath $manifest) { Assert-RippleLocalPath $manifest }
  Assert-RippleLocalPath $exe
  if ((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -ne $exeHash) { throw 'Portable changed.' }
  foreach ($item in $check) {
    if ($item.PSIsContainer) { continue }
    Assert-RippleLocalPath $item.FullName
    if (!$item.FullName.StartsWith($folder + '\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Unexpected target.' }
    Remove-Item -LiteralPath $item.FullName -Force -ErrorAction Stop
  }
  foreach ($dir in ($check | Where-Object PSIsContainer | Sort-Object { $_.FullName.Length } -Descending)) {
    Assert-RippleLocalPath $dir.FullName
    [IO.Directory]::Delete($dir.FullName,$false)
  }
  Assert-RippleLocalPath $folder
  [IO.Directory]::Delete($folder,$false)
  $summary.applied = $true
  $record = [ordered]@{path=$relative;directory=$true;files=$summary.files;bytes=$summary.bytes}
  $result = [ordered]@{version=$current;applied=$true;timestamp=(Get-Date).ToString('o');currentExeSha256=$exeHash;
    targets=@($record);files=$summary.files;bytes=$summary.bytes;verifiedBy='7-Zip stream, individual SHA-256'}
  $result | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $manifest -Encoding UTF8
}
$summary | ConvertTo-Json
