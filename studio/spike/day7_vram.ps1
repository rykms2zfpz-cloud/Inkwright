# Spike day 7: GPU memory with and without Studio and the writer model. Writes day7_vram.json.
$d = 'E:\Inkwright-Studio\InkwrightStudio\Spike'
$ue = 'E:\Epic Games\UE_5.9\Engine\Binaries\Win64\UnrealEditor.exe'
$p = 'E:\Inkwright-Studio\InkwrightStudio\InkwrightStudio.uproject'
$writer = 'mistral-nemo:12b'
function Used { [int](nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits).Trim() }
function Unload { Invoke-RestMethod -Method Post http://127.0.0.1:11434/api/generate -Body (@{ model = $writer; keep_alive = 0 } | ConvertTo-Json) | Out-Null }
function Load { $t = Get-Date; Invoke-RestMethod -Method Post http://127.0.0.1:11434/api/generate -TimeoutSec 600 -Body (@{ model = $writer; prompt = 'Say hi.'; stream = $false; keep_alive = '10m'; options = @{ num_ctx = 16384 } } | ConvertTo-Json) | Out-Null; [int]((Get-Date) - $t).TotalSeconds }
$r = [ordered]@{ totalMiB = [int](nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits).Trim() }
Unload; Start-Sleep 5
$r.idle = Used
$r.writerLoadS = Load; Start-Sleep 3
$r.writerOnly = Used
$r.writerProcessor = (ollama ps | Select-Object -Skip 1) -join ' '
Unload; Start-Sleep 5
Remove-Item "$d\day7_ready.txt" -ErrorAction SilentlyContinue
$proc = Start-Process $ue -ArgumentList "`"$p`"", "-ExecCmds=`"py E:/Inkwright-Studio/InkwrightStudio/Spike/day7_hold.py`"", '-WinX=-1080', '-WinY=-480', '-ResX=1080', '-ResY=1800', '-Windowed', '-NoSplash' -PassThru
while (-not (Test-Path "$d\day7_ready.txt")) { Start-Sleep 2 }
Start-Sleep 60
$r.studioOnly = Used
$r.writerLoadWithStudioS = Load; Start-Sleep 3
$r.studioPlusWriter = Used
$r.writerProcessorWithStudio = (ollama ps | Select-Object -Skip 1) -join ' '
$t = Get-Date
$g = Invoke-RestMethod -Method Post http://127.0.0.1:11434/api/generate -TimeoutSec 600 -Body (@{ model = $writer; prompt = 'Write two sentences about a lighthouse.'; stream = $false; options = @{ num_ctx = 16384; num_predict = 120 } } | ConvertTo-Json)
$r.writerTokPerSWithStudio = [math]::Round($g.eval_count / ($g.eval_duration / 1e9), 1)
Unload
$null = $proc.WaitForExit(600000)
$h = Get-Content "$d\day7_hold.json" -Raw | ConvertFrom-Json
$r.captureMs = $h.captures
$r.holdError = $h.error
$t = Get-Date
$g = Invoke-RestMethod -Method Post http://127.0.0.1:11434/api/generate -TimeoutSec 600 -Body (@{ model = $writer; prompt = 'Write two sentences about a lighthouse.'; stream = $false; options = @{ num_ctx = 16384; num_predict = 120 } } | ConvertTo-Json)
$r.writerTokPerSAlone = [math]::Round($g.eval_count / ($g.eval_duration / 1e9), 1)
Unload
$r | ConvertTo-Json -Depth 4 | Set-Content "$d\day7_vram.json" -Encoding ascii
$r | ConvertTo-Json -Depth 4
