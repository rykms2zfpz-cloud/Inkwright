# Spike day 3: call the Studio bridge over Remote Control the way Inkwright will. Writes day3_bridge.json.
$root = 'E:\Inkwright-Studio\InkwrightStudio'
$info = Get-Content "$root\Saved\inkwright-bridge.json" -Raw | ConvertFrom-Json
$url = 'http://127.0.0.1:30010/remote/object/call'
$out = [ordered]@{ objectPath = $info.objectPath }

function Call-Bridge($fn, $payload) {
  $body = @{ objectPath = $info.objectPath; functionName = $fn; parameters = @{ payload = $payload } } | ConvertTo-Json -Compress -Depth 5
  $t = Get-Date
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Method Put -Uri $url -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 120
    $res = ($r.Content | ConvertFrom-Json)
  } catch { $res = "HTTP error: $($_.ErrorDetails.Message)" }
  [ordered]@{ ms = [int]((Get-Date) - $t).TotalMilliseconds; result = $res }
}

$out.ping = Call-Bridge 'ping' '{}'
$elf = Get-Content "$root\sample-sheets\elf.json" -Raw | ConvertFrom-Json
$elf | Add-Member asset '/Game/Inkwright/Characters/bridge_aelith' -Force
$out.apply = Call-Bridge 'apply_sheet' ($elf | ConvertTo-Json -Depth 20 -Compress)
$out.poll = Call-Bridge 'poll_changes' '{}'
$out.badJson = Call-Bridge 'apply_sheet' '{not json'
# Must be refused: arbitrary Python is not on the allow-list.
$body = @{ objectPath = '/Script/PythonScriptPlugin.Default__PythonScriptLibrary'; functionName = 'ExecutePythonCommand'; parameters = @{ PythonCommand = 'print(1)' } } | ConvertTo-Json -Compress
try { Invoke-WebRequest -UseBasicParsing -Method Put -Uri $url -ContentType 'application/json' -Body $body | Out-Null; $out.pythonRefused = $false } catch { $out.pythonRefused = $true }
$out | ConvertTo-Json -Depth 8 | Set-Content "$root\Spike\day3_bridge.json" -Encoding ascii
$out | ConvertTo-Json -Depth 8
