$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
function Wait-RippleMediaOperation([object]$Operation,[Type]$Expected) {
  $bridge=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  } | Select-Object -First 1
  $job=$bridge.MakeGenericMethod($Expected).Invoke($null,@($Operation))
  if(-not $job.Wait(3500)){ throw 'Windows media service did not respond' }
  return $job.Result
}
$kind=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$manager=Wait-RippleMediaOperation ($kind::RequestAsync()) $kind
$sessions=@($manager.GetSessions())

# Read transport information only. No request for content titles or artwork.
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
$command=$env:RIPPLE_MEDIA_ACTION
$target=$env:RIPPLE_MEDIA_TARGET
$entries=[System.Collections.Generic.List[object]]::new()
$hash=[System.Security.Cryptography.SHA256]::Create()
$acted=$false
$matched=$false
try {
  foreach($group in @($sessions | Group-Object -Property SourceAppUserModelId)) {
    $id=[string]$group.Name
    if(-not $id -or $id -match '(?i)(^|[.\\!])ripple([.!]|$)'){continue}
    $key=[BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($id))).Replace('-','').ToLowerInvariant()
    $source=$group.Group[0]
    try { $info=$source.GetPlaybackInfo() } catch {continue}
    if(-not $info){continue}
    $controls=$info.Controls
    $enabled=($group.Count -eq 1)
    if($key -ceq $target -and $enabled -and $command -ne 'list') {
      $matched=$true
      $action=$null
      switch($command) {
        'play' { if($controls.IsPlayEnabled){$action=$source.TryPlayAsync()} }
        'pause' { if($controls.IsPauseEnabled){$action=$source.TryPauseAsync()} }
        'next' { if($controls.IsNextEnabled){$action=$source.TrySkipNextAsync()} }
        'prev' { if($controls.IsPreviousEnabled){$action=$source.TrySkipPreviousAsync()} }
      }
      if($action) {
        $acted=Wait-RippleMediaOperation $action ([bool])
        for($attempt=0;$attempt -lt 5;$attempt++) {
          Start-Sleep -Milliseconds 140
          try { $info=$source.GetPlaybackInfo();$controls=$info.Controls } catch {break}
          if($command -eq 'pause' -and [string]$info.PlaybackStatus -eq 'Playing'){continue}
          if($command -eq 'play' -and [string]$info.PlaybackStatus -ne 'Playing'){continue}
          break
        }
      }
    }
    $entries.Add([pscustomobject]@{
      key=$key;name=[System.IO.Path]::GetFileName($id);
      state=[string]$info.PlaybackStatus;count=$group.Count;
      play=[bool]$controls.IsPlayEnabled;pause=[bool]$controls.IsPauseEnabled;
      next=[bool]$controls.IsNextEnabled;prev=[bool]$controls.IsPreviousEnabled
    })
  }
  [pscustomobject]@{ok=($command -eq 'list' -or $acted);matched=$matched;rows=$entries.ToArray()} | ConvertTo-Json -Compress -Depth 4
} finally { $hash.Dispose() }
