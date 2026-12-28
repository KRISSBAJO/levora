param([switch]$NoPlay,[switch]$ServerOnly)
$ErrorActionPreference='Stop'
$root=Join-Path (Split-Path $PSScriptRoot -Parent) ".levora-ai"
$repo=Join-Path $root 'ACE-Step-1.5'
$revision='2e59c9d00d62c86ddb3d3b779203a20663f001f7'
$port='48731' # Levora's own, so other local services on 8001 are left alone
$api="http://127.0.0.1:$port"
$ProgressPreference='SilentlyContinue'
function Assert-LevoraExit { if($LASTEXITCODE -ne 0){throw "Command failed with exit code $LASTEXITCODE"} }
function Test-LevoraEngine {
 try { $h=Invoke-RestMethod "$api/health" -TimeoutSec 5
 return ($h.data.status -eq 'ok' -and $h.data.service -match 'ACE-Step') }catch{return $false}
}
New-Item -ItemType Directory -Force -Path $root | Out-Null
foreach($name in 'TEMP','UV_CACHE_DIR','UV_PYTHON_INSTALL_DIR','HF_HOME','ACESTEP_TMPDIR','TORCH_HOME','XDG_CACHE_HOME','MPLCONFIGDIR','NUMBA_CACHE_DIR','MODELSCOPE_CACHE'){
 $dir=Join-Path $root $name
 New-Item -ItemType Directory -Force -Path $dir | Out-Null
 [Environment]::SetEnvironmentVariable($name,$dir,'Process')
}
$env:TMP=$env:TEMP
$env:ACESTEP_DEVICE='cpu'
$env:ACESTEP_USE_FLASH_ATTENTION='false'
$env:ACESTEP_INIT_LLM='false'
$env:ACESTEP_CONFIG_PATH='acestep-v15-turbo'
$env:ACESTEP_API_HOST='127.0.0.1'
$env:ACESTEP_API_PORT=$port
$env:ACESTEP_QUEUE_WORKERS='1'
$env:ACESTEP_QUEUE_MAXSIZE='1'
$env:ACESTEP_NO_INIT='true'
$env:ACESTEP_VAE_ON_CPU='1'
$env:ACESTEP_GENERATION_TIMEOUT='3600'
$env:OMP_NUM_THREADS='6'
$env:HF_HUB_DISABLE_SYMLINKS_WARNING='1'
if(!(Test-LevoraEngine)){
 $uv=Join-Path $root 'uv.exe'
 if(!(Test-Path $uv)){
   Write-Host 'Installing uv for Levora'
   $zip=Join-Path $root 'uv.zip'
   Invoke-WebRequest -UseBasicParsing 'https://github.com/astral-sh/uv/releases/download/0.14.0/uv-x86_64-pc-windows-msvc.zip' -OutFile $zip
   if((Get-FileHash $zip).Hash -ne '4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f'){throw 'Installer checksum mismatch'}
   Expand-Archive -LiteralPath $zip -DestinationPath $root -Force
 }
 if(!(Test-Path "$repo\.git")){
   git init $repo
   Assert-LevoraExit
 }
 Set-Location -LiteralPath $repo
 if(!(Test-Path "$repo\uv.lock")){
   git fetch --depth=1 https://github.com/ACE-Music/ACE-Step-1.5.git $revision
   Assert-LevoraExit
   git checkout --detach $revision
   Assert-LevoraExit
 }
 if((git rev-parse HEAD) -ne $revision){throw 'Unexpected ACE-Step version. Use a clean LevoraAI folder.'}
 $python=Join-Path $repo '.venv\Scripts\python.exe'
 $server=Join-Path $repo '.venv\Scripts\acestep-api.exe'
 if(!(Test-Path $server)){
   $py=(Get-ChildItem "$root\UV_PYTHON_INSTALL_DIR\cpython-3.11.*\python.exe"|Select-Object -First 1).FullName
   if(!$py){ & $uv python install 3.11 --no-bin; $py=(Get-ChildItem "$root\UV_PYTHON_INSTALL_DIR\cpython-3.11.*\python.exe"|Select-Object -First 1).FullName }
   if(!$py){throw 'missing Python'}
   if(!(Test-Path .venv\Scripts\python.exe)){& $uv venv --python $py .venv}
   & $uv export --frozen --no-dev --no-emit-project --no-hashes -o ../cpu-base.txt | Out-Null
   (Get-Content ../cpu-base.txt | Where-Object {$_ -notmatch '^(flash-attn|triton|nvidia-|torch(vision|audio)?==|\./|torchao==|torchcodec==)'}) + @('torch==2.7.1','torchvision==0.22.1','torchaudio==2.7.1') | Set-Content ../cpu.txt -Encoding ascii
   & $uv pip install --python .venv\Scripts\python.exe --no-deps -r ../cpu.txt --index-url https://pypi.org/simple
   if($LASTEXITCODE){throw 'CPU dependency install failed'}
   & $uv pip install --python .venv\Scripts\python.exe --no-deps -e .
   Assert-LevoraExit
 }
 if(!(Test-Path "$repo\.levora-model-ready")){
   & node (Join-Path $PSScriptRoot 'download-ace.cjs')
   Assert-LevoraExit
 }
 $env:HF_HUB_OFFLINE='1'
 $env:TRANSFORMERS_OFFLINE='1'
 $runner=Join-Path $PSScriptRoot 'levora_engine.py'
 $proc=Start-Process -FilePath $python -ArgumentList @('-u',('"{0}"' -f $runner)) -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput "$root\server.log" -RedirectStandardError "$root\errors.log"
 Write-Host "Starting local model. See $root\errors.log for details."
 $limit=(Get-Date).AddMinutes(15)
 while(!(Test-LevoraEngine)){
   if($proc.HasExited -or (Get-Date) -gt $limit){throw "Engine failed to start. See $root\errors.log"}
   Start-Sleep 4
 }
}
if($ServerOnly){return}
$out=Join-Path $root 'Nigerian-Fast-Praise.wav'
if(!(Test-Path $out)){
 $params=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'praise-test.json')
 $job=Invoke-RestMethod "$api/release_task" -Method Post -ContentType 'application/json' -Body $params
 $id=$job.data.task_id
 if(!$id){throw "Generation failed $($job.error)"}
 Write-Host "Rendering Nigerian fast praise. Task $id"
 $limit=(Get-Date).AddHours(1)
 do{
   Start-Sleep 4
   $res=Invoke-RestMethod "$api/query_result" -Method Post -ContentType 'application/json' -Body (@{task_id_list=@($id)}|ConvertTo-Json)
   $row=$res.data[0]
   if(!$row -or $row.status -eq 2 -or (Get-Date) -gt $limit){throw "Generation failed or timed out. See $root\errors.log"}
 }while($row.status -ne 1)
 $file=@($row.result | ConvertFrom-Json)[0].file
 if($file -notlike '/v1/audio[?]path=*'){throw 'Unexpected audio response'}
 Invoke-WebRequest -UseBasicParsing -Uri "$api$file" -MaximumRedirection 0 -OutFile "$out.partial"
 $bytes=[IO.File]::ReadAllBytes("$out.partial")
 if([Text.Encoding]::ASCII.GetString($bytes,0,4) -ne 'RIFF' -or [Text.Encoding]::ASCII.GetString($bytes,8,4) -ne 'WAVE'){throw 'Invalid WAV file'}
 Rename-Item -LiteralPath "$out.partial" -NewName 'Nigerian-Fast-Praise.wav'
}
Write-Host "Local engine ready. Audio ready at $out"
if(!$NoPlay){
 $pcm=Join-Path $root 'Praise-Playback.wav'
 & "$repo\.venv\Scripts\python.exe" -c "import soundfile as sf,sys; x,s=sf.read(sys.argv[1]);sf.write(sys.argv[2],x,s,subtype='PCM_16')" $out $pcm
 Assert-LevoraExit
 (New-Object System.Media.SoundPlayer $pcm).PlaySync()
}



