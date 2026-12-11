param(
  [Parameter(Mandatory = $true)]
  [string]$Cmd,
  [switch]$IsolateExternal,
  [string]$AprendaMaisFlag = ''
)

$ErrorActionPreference = 'Stop'

function Abort-Neon([string]$Reason) {
  Write-Error "ABORTADO: $Reason"
  exit 1
}

function Parse-DbEnvFile([string]$FilePath) {
  $map = @{}
  if (-not (Test-Path -LiteralPath $FilePath)) {
    return $map
  }
  $lines = [IO.File]::ReadAllLines($FilePath, [Text.Encoding]::UTF8)
  foreach ($rawLine in $lines) {
    $line = $rawLine.Trim()
    if (-not $line -or $line.StartsWith('#')) { continue }
    $eqIdx = $line.IndexOf('=')
    if ($eqIdx -le 0) { continue }
    $key = $line.Substring(0, $eqIdx).Trim()
    if ($key -ne 'DATABASE_URL' -and $key -ne 'DIRECT_URL') { continue }
    $val = $line.Substring($eqIdx + 1).Trim()
    if (
      ($val.StartsWith('"') -and $val.EndsWith('"') -and $val.Length -ge 2) -or
      ($val.StartsWith("'") -and $val.EndsWith("'") -and $val.Length -ge 2)
    ) {
      $val = $val.Substring(1, $val.Length - 2)
    }
    $map[$key] = $val
  }
  return $map
}

function Try-GetHost([string]$ConnUrl) {
  if ([string]::IsNullOrWhiteSpace($ConnUrl)) { return $null }
  try {
    $u = [System.Uri]$ConnUrl
    if ([string]::IsNullOrWhiteSpace($u.Host)) { return $null }
    return $u.Host.ToLowerInvariant()
  } catch {
    return $null
  }
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$neonEnvPath = Join-Path $repoRoot '.env.neon.local'

if (-not (Test-Path -LiteralPath $neonEnvPath)) {
  Abort-Neon '.env.neon.local nao encontrado na raiz de fiorix.'
}

$neonVars = Parse-DbEnvFile $neonEnvPath
$neonDbUrl = $neonVars['DATABASE_URL']
$neonDirectUrl = $neonVars['DIRECT_URL']

if ([string]::IsNullOrWhiteSpace($neonDbUrl)) {
  Abort-Neon 'DATABASE_URL ausente em .env.neon.local.'
}
if ([string]::IsNullOrWhiteSpace($neonDirectUrl)) {
  $neonDirectUrl = $neonDbUrl
}

# Coleta apenas os hosts de .env e .env.local em memoria (jamais imprime)
$prodHosts = New-Object 'System.Collections.Generic.HashSet[string]'
foreach ($envFile in @('.env', '.env.local')) {
  $parsed = Parse-DbEnvFile (Join-Path $repoRoot $envFile)
  foreach ($k in @('DATABASE_URL', 'DIRECT_URL')) {
    $h = Try-GetHost $parsed[$k]
    if ($h) { [void]$prodHosts.Add($h) }
  }
}

foreach ($entry in @(
  @{ Name = 'DATABASE_URL'; Url = $neonDbUrl },
  @{ Name = 'DIRECT_URL';   Url = $neonDirectUrl }
)) {
  $h = Try-GetHost $entry.Url
  if (-not $h) {
    Abort-Neon "$($entry.Name) em .env.neon.local nao e uma URI valida."
  }
  if (-not $h.EndsWith('.neon.tech')) {
    Abort-Neon "$($entry.Name) nao aponta para host *.neon.tech."
  }
  if ($h -match 'supabase') {
    Abort-Neon "$($entry.Name) contem referencia proibida a supabase."
  }
  if ($prodHosts.Contains($h)) {
    Abort-Neon "$($entry.Name) coincide com host configurado em .env/.env.local."
  }
}

$primaryUri = [System.Uri]$neonDbUrl
$dbNameSafe = $primaryUri.AbsolutePath.TrimStart('/')
if ([string]::IsNullOrWhiteSpace($dbNameSafe)) { $dbNameSafe = 'neondb' }
$endpointSafe = ($primaryUri.Host -split '\.')[0]

$env:DATABASE_URL = $neonDbUrl
$env:DIRECT_URL = $neonDirectUrl
$env:ALLOW_APRENDA_MAIS_APPLY = 'neon'

if ($AprendaMaisFlag) {
  $env:FEATURE_APRENDA_MAIS_ENABLED = $AprendaMaisFlag
}

if ($IsolateExternal) {
  $externalVarsToBlank = @(
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_URL',
    'VAPID_PUBLIC_KEY',
    'VAPID_PRIVATE_KEY',
    'SMTP_HOST',
    'SMTP_USER',
    'SMTP_PASS',
    'RESEND_API_KEY',
    'CONNECTOR_SHARED_SECRET',
    'CONNECTOR_API_URL',
    'GOOGLE_GENERATIVE_AI_API_KEY',
    'GEMINI_API_KEY'
  )
  foreach ($varName in $externalVarsToBlank) {
    Set-Item -Path "Env:$varName" -Value ''
  }
  $env:FIORIX_AGENDA_SANDBOX_MODE = 'true'
  Write-Host 'Isolamento externo: ATIVO (sandbox agenda + env externos vazios)'
}

Write-Host "Neon OK: $endpointSafe/$dbNameSafe"

Push-Location $repoRoot
try {
  Invoke-Expression $Cmd
  $cmdExit = $LASTEXITCODE
} finally {
  Pop-Location
}

if ($null -eq $cmdExit) { $cmdExit = 0 }
exit $cmdExit
