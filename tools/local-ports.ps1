# Shared port helpers for the local launchers. Each local app keeps its own port range and moves to the next free
# port when its preferred one is taken by another local app; nothing that is already running is ever stopped.

function Test-LocalPortFree([int]$Port) {
    # A port is free only if nothing listens on it and this process can bind it on loopback.
    if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { return $false }
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    try { $listener.Start(); return $true } catch { return $false } finally { $listener.Stop() }
}

function Find-FreeLocalPort([int]$Preferred, [int]$First, [int]$Last) {
    if ($Preferred -ge $First -and $Preferred -le $Last -and (Test-LocalPortFree $Preferred)) { return $Preferred }
    for ($port = $First; $port -le $Last; $port++) {
        if ($port -ne $Preferred -and (Test-LocalPortFree $port)) { return $port }
    }
    throw "No hay puertos locales libres entre $First y $Last."
}

function Read-LocalPorts([string]$File) {
    # The last ports this launcher used, so a running instance is reused instead of started twice.
    if (-not (Test-Path -LiteralPath $File)) { return $null }
    try {
        $value = Get-Content -LiteralPath $File -Raw -Encoding UTF8 | ConvertFrom-Json
        if ([int]$value.web -gt 0 -and [int]$value.api -gt 0) { return $value }
    } catch { }
    return $null
}

function Write-LocalPorts([string]$File, [int]$Web, [int]$Api) {
    $directory = Split-Path $File -Parent
    if (-not (Test-Path -LiteralPath $directory)) { New-Item -ItemType Directory -Path $directory | Out-Null }
    $json = ConvertTo-Json -InputObject ([ordered]@{ web = $Web; api = $Api }) -Compress
    [IO.File]::WriteAllText($File, $json, [Text.UTF8Encoding]::new($false))
}
