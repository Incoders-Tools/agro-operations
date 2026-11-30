# Single local entry point: starts Docker/PostgreSQL and the protected API in their own window
# (or reuses them), ensures the web dev server is running, then opens /backoffice.
# The synthetic demo stays available at / on the same web server.
# Ports: web prefers 3200 (3200-3299) and the API 5081 (5081-5099). A port taken by another local app is skipped,
# never stopped; the chosen ports are kept in .local/local-ports.json so the next launch reuses this instance.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$web = Join-Path $root 'web'
$apiScript = Join-Path $PSScriptRoot 'start-backoffice-api.ps1'
. (Join-Path $PSScriptRoot 'local-ports.ps1')
$portsFile = Join-Path $root '.local\local-ports.json'
$last = Read-LocalPorts $portsFile

if (-not (Test-Path -LiteralPath (Join-Path $web 'package.json'))) {
    throw "No se encontró la vista local en $web. Conserve este acceso directo junto con el repositorio."
}
$node = Get-Command node.exe -ErrorAction SilentlyContinue
$pnpm = Get-Command pnpm.cmd -ErrorAction SilentlyContinue
$runner = $null
$prefix = @()
$startPrefix = @()
if ($node -and $pnpm) {
    $runner = $pnpm.Source
} else {
    $fnm = Join-Path $HOME 'scoop\shims\fnm.exe'
    $userPnpm = Join-Path $env:APPDATA 'npm\pnpm.cmd'
    if (-not (Test-Path -LiteralPath $fnm) -or -not (Test-Path -LiteralPath $userPnpm)) {
        throw 'No se encontró Node.js/pnpm ni la instalación local de fnm. Compruebe fnm y pnpm.'
    }
    $runner = $fnm
    $prefix = @('exec', '--using=default', '--', $userPnpm)
    $startPrefix = @('exec', '--using=default', '--', "`"$userPnpm`"")
    & $runner @prefix --version | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'fnm no pudo iniciar pnpm con la versión predeterminada de Node.js.' }
}

function Test-ApiHealth([int]$Port) {
    try {
        $health = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/api/v1/health" -TimeoutSec 2
        return $health.StatusCode -eq 200 -and $health.Content -match '"status"\s*:\s*"healthy"'
    } catch { return $false }
}
function Get-ListenerProcess([int]$Port) {
    $listener = Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $listener) { return $null }
    return Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
}
function Test-OwnedApi([int]$Port) {
    # Only this repository's API build counts: an unrelated service on the port is never reused.
    $process = Get-ListenerProcess $Port
    $path = if ($process) { [string]$process.ExecutablePath } else { '' }
    return $path.StartsWith((Join-Path $root 'src\AgroOperations.Api') + '\', [StringComparison]::OrdinalIgnoreCase) -and (Test-ApiHealth $Port)
}
function Test-OwnedWeb([int]$Port) {
    # The listener must be Next's server script under this repository's web/node_modules (not an unused argument).
    $process = Get-ListenerProcess $Port
    if (-not $process -or $process.Name -ne 'node.exe') { return $false }
    $command = [regex]::Match([string]$process.CommandLine, '^(?:"[^"]*\\node\.exe"|\S*\\node\.exe)\s+(?:"(?<script>[^"]+)"|(?<script>\S+))$', 'IgnoreCase')
    if (-not $command.Success) { return $false }
    $scriptPath = ''
    try { $scriptPath = [IO.Path]::GetFullPath($command.Groups['script'].Value) } catch { return $false }
    return $scriptPath.StartsWith((Join-Path $web 'node_modules') + '\', [StringComparison]::OrdinalIgnoreCase) -and
        $scriptPath.EndsWith('\node_modules\next\dist\server\lib\start-server.js', [StringComparison]::OrdinalIgnoreCase)
}
function Test-WebPage([int]$Port, [int]$Attempts = 1) {
    # A dev server idle for a while can take a moment to recompile '/' on the first request.
    for ($i = 0; $i -lt $Attempts; $i++) {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/" -TimeoutSec 5
            if ($response.StatusCode -eq 200 -and $response.Content -match 'DEMOSTRACI[ÓO]N LOCAL') { return $true }
        } catch { }
        if ($i -lt $Attempts - 1) { Start-Sleep -Milliseconds 800 }
    }
    return $false
}

# API: reuse this repository's running API (last port, then the old fixed 5081), else start one on a free port.
$apiPort = $null
foreach ($candidate in @($(if ($last) { [int]$last.api }), 5081) | Where-Object { $_ } | Select-Object -Unique) {
    if (Test-OwnedApi $candidate) { $apiPort = $candidate; break }
}
if ($apiPort) {
    Write-Host "La API privada ya está iniciada en el puerto $apiPort; se reutiliza esa instancia."
} else {
    $preferredApi = if ($last) { [int]$last.api } else { 5081 }
    $apiPort = Find-FreeLocalPort -Preferred $preferredApi -First 5081 -Last 5099
    if ($apiPort -ne 5081) { Write-Host "El puerto 5081 está ocupado por otra aplicación; la API usará el puerto $apiPort." }
    Write-Host 'Iniciando Docker, la base de datos y la API privada en una ventana separada...'
    Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" `
        -ArgumentList @('-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$apiScript`"", '-ApiPort', $apiPort) | Out-Null
    # The first start may need to launch Docker Desktop and compile the API.
    $apiReady = $false
    for ($i = 0; -not $apiReady -and $i -lt 400; $i++) { Start-Sleep -Milliseconds 500; $apiReady = Test-ApiHealth $apiPort }
    if (-not $apiReady) { throw 'La API privada no respondió. Revise la ventana que se abrió para ver el error.' }
}
Write-Host 'Para ver el usuario y la contraseña de administrador local, ejecute en una consola:'
Write-Host "  powershell -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot 'show-backoffice-login.ps1')`""

# Web: reuse the last web server only if it is this repository's and proxies to the same API port.
if ($last -and [int]$last.api -eq $apiPort -and (Test-OwnedWeb ([int]$last.web)) -and (Test-WebPage ([int]$last.web) 5)) {
    Write-Host "La vista local ya está iniciada en el puerto $($last.web); abriendo el backoffice en esa instancia."
    Start-Process "http://127.0.0.1:$($last.web)/backoffice"
    return
}
$preferredWeb = if ($last) { [int]$last.web } else { 3200 }
$webPort = Find-FreeLocalPort -Preferred $preferredWeb -First 3200 -Last 3299
Write-LocalPorts $portsFile $webPort $apiPort
$webUrl = "http://127.0.0.1:$webPort/"
$backofficeUrl = "http://127.0.0.1:$webPort/backoffice"

if (-not (Test-Path -LiteralPath (Join-Path $web 'node_modules/next/package.json'))) {
    Write-Host 'Instalando dependencias de la vista local...'
    & $runner @prefix --dir $web install --frozen-lockfile --ignore-scripts
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron instalar las dependencias locales.' }
}
$env:LOCAL_PREVIEW = '1'
$env:NODE_ENV = 'development'
$env:AGRO_WEB_PORT = "$webPort"
$env:AGRO_API_PORT = "$apiPort"
Write-Host "Iniciando la vista local; se abrirá el backoffice privado en $backofficeUrl (demostración en /)"
Write-Host 'Para detener el servidor web, pulse Ctrl+C en esta ventana. La API privada queda en su propia ventana.'
$server = Start-Process -FilePath $runner -ArgumentList ($startPrefix + @('--dir', "`"$web`"", 'dev')) -WorkingDirectory $web -NoNewWindow -PassThru
try {
    $ready = $false
    for ($i = 0; $i -lt 80; $i++) {
        if ($server.HasExited) { throw "El servidor local terminó antes de responder (código $($server.ExitCode))." }
        if (Test-WebPage $webPort) { $ready = $true; break }
        Start-Sleep -Milliseconds 500
    }
    if (-not $ready) { throw "La vista local no respondió en el puerto $webPort dentro del tiempo esperado." }
    Start-Process $backofficeUrl
    Wait-Process -Id $server.Id
    if ($server.ExitCode -ne 0) { throw "El servidor local terminó con código $($server.ExitCode)." }
} finally {
    if (-not $server.HasExited) { & taskkill.exe /PID $server.Id /T /F 2>$null | Out-Null }
}
