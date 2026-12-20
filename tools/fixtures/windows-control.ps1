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
$before=$sessions | ForEach-Object {$_.SourceAppUserModelId}
$player=[Windows.Media.Playback.MediaPlayer,Windows.Media.Playback,ContentType=WindowsRuntime]::new()
try {
  $player.IsMuted=$true
  $player.Volume=0
  $player.IsLoopingEnabled=$true
  $player.Source=[Windows.Media.Core.MediaSource,Windows.Media.Core,ContentType=WindowsRuntime]::CreateFromUri([uri]::new([System.IO.Path]::GetFullPath('tools/fixtures/audio/tone.wav')))
  $player.Play()
  Start-Sleep -Milliseconds 900
  $after=@($manager.GetSessions())
  $new=@($after | Where-Object {$before -notcontains $_.SourceAppUserModelId -and $_.SourceAppUserModelId -match 'powershell'})
  if($new.Count -ne 1 -or $new[0].SourceAppUserModelId -cne 'powershell.exe'){throw 'No unique test session'}
  [Console]::WriteLine('READY')
  $until=[DateTime]::UtcNow.AddSeconds(21)
  $last=''
  while([DateTime]::UtcNow -lt $until){
    $next=[string]$player.PlaybackSession.PlaybackState
    if($last -ne $next){
      [Console]::WriteLine($next)
      $last=$next
    }
    if($null -ne [Console]::In.ReadLine()){
      $request=[string]$player.PlaybackSession.PlaybackState
      [Console]::WriteLine(('STATE '+$request))
    }else{break}
  }
} finally {
  $player.Pause()
  $player.Dispose()
}
