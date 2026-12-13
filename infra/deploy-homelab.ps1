[CmdletBinding()]
param(
  [string]$HostIp = '192.168.1.52',
  [string]$User = 'onnez',
  [string]$RemoteDir = '/home/onnez/stater',
  [string]$Password = $env:HOMELAB_SSH_PASSWORD,
  [switch]$ForceBase,
  [switch]$SkipMigrate
)

$ErrorActionPreference = 'Stop'
$swTotal = [System.Diagnostics.Stopwatch]::StartNew()

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$RemoteTarget = "${User}@${HostIp}"
$sq = [char]39
$dq = [char]34
$QuotedRemoteDir = $sq + ($RemoteDir -replace $sq, ($sq + $dq + $sq + $dq + $sq)) + $sq

$askpassFile = $null
$tmpBaseTar = $null
$tmpDistTar = $null

function Setup-SshAuth {
  if ([string]::IsNullOrEmpty($Password)) {
    return
  }
  $script:askpassFile = Join-Path $env:TEMP ("stater_askpass_" + [guid]::NewGuid().ToString("N") + ".cmd")
  $lines = @(
    '@echo off',
    ('echo ' + $Password)
  )
  Set-Content -Path $script:askpassFile -Value $lines -Encoding Ascii
  $env:SSH_ASKPASS = $script:askpassFile
  $env:SSH_ASKPASS_REQUIRE = 'force'
  $env:DISPLAY = 'none'
}

function Cleanup-Resources {
  if ($script:askpassFile) {
    Remove-Item $script:askpassFile -ErrorAction SilentlyContinue
  }
  if ($script:tmpBaseTar) {
    Remove-Item $script:tmpBaseTar -ErrorAction SilentlyContinue
  }
  if ($script:tmpDistTar) {
    Remove-Item $script:tmpDistTar -ErrorAction SilentlyContinue
  }
  Remove-Item Env:SSH_ASKPASS -ErrorAction SilentlyContinue
  Remove-Item Env:SSH_ASKPASS_REQUIRE -ErrorAction SilentlyContinue
  Remove-Item Env:DISPLAY -ErrorAction SilentlyContinue
}

function Invoke-HomelabSsh {
  param([Parameter(Mandatory = $true)][string]$BashScript)
  $lf = $BashScript -replace "`r`n", "`n"
  $b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($lf))
  $out = & ssh -o StrictHostKeyChecking=accept-new $RemoteTarget "echo $b64 | base64 -d | bash"
  if ($LASTEXITCODE -ne 0) {
    throw "SSH command failed with exit code $LASTEXITCODE"
  }
  return $out
}

function Invoke-HomelabScp {
  param(
    [Parameter(Mandatory = $true)][string]$LocalPath,
    [Parameter(Mandatory = $true)][string]$RemotePath
  )
  & scp -o StrictHostKeyChecking=accept-new $LocalPath "${RemoteTarget}:${RemotePath}"
  if ($LASTEXITCODE -ne 0) {
    throw "SCP upload to $RemotePath failed with exit code $LASTEXITCODE"
  }
}

function Get-DepsHash {
  $manifestPaths = @(
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    '.npmrc',
    'infra/Dockerfile.runtime-base',
    'apps/api/package.json',
    'apps/worker/package.json',
    'packages/catalog/package.json',
    'packages/core/package.json',
    'packages/db/package.json',
    'packages/integrations/package.json',
    'packages/validators/package.json'
  )
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $builder = New-Object System.Text.StringBuilder
    foreach ($rel in $manifestPaths) {
      $full = Join-Path $RepoRoot $rel
      if (-not (Test-Path $full)) {
        throw "Missing manifest file for deps hash: $full"
      }
      $bytes = [System.IO.File]::ReadAllBytes($full)
      $fileHash = [System.BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
      [void]$builder.Append($rel).Append(':').Append($fileHash).Append("`n")
    }
    $combinedBytes = [System.Text.Encoding]::UTF8.GetBytes($builder.ToString())
    $combinedHash = [System.BitConverter]::ToString($sha.ComputeHash($combinedBytes)).Replace('-', '').ToLowerInvariant()
    return $combinedHash.Substring(0, 16)
  } finally {
    $sha.Dispose()
  }
}

try {
  Setup-SshAuth

  Write-Host "[1/5] Checking homelab runtime base image and architecture..."
  $depsHash = Get-DepsHash
  $probeOut = Invoke-HomelabSsh @"
set -euo pipefail
echo "ARCH=`$(uname -m)"
HASH=`$(docker image inspect stater-runtime-base:latest --format '{{ index .Config.Labels "stater.deps.hash" }}' 2>/dev/null || echo 'missing')
echo "BASE_HASH=`${HASH}"
"@
  $probeText = ($probeOut | Out-String)
  $archMatch = [regex]::Match($probeText, 'ARCH=(\S+)')
  $hashMatch = [regex]::Match($probeText, 'BASE_HASH=(\S+)')
  $remoteArch = if ($archMatch.Success) { $archMatch.Groups[1].Value } else { 'x86_64' }
  $remoteHash = if ($hashMatch.Success) { $hashMatch.Groups[1].Value } else { 'missing' }
  $dockerPlatform = switch ($remoteArch) {
    'aarch64' { 'linux/arm64' }
    'arm64'   { 'linux/arm64' }
    default   { 'linux/amd64' }
  }

  if ($ForceBase -or ($remoteHash -ne $depsHash)) {
    Write-Host "  -> Updating stater-runtime-base ($dockerPlatform, hash=$depsHash, remote=$remoteHash)..."
    Push-Location $RepoRoot
    try {
      & docker build --platform $dockerPlatform --build-arg "DEPS_HASH=$depsHash" -f infra/Dockerfile.runtime-base -t stater-runtime-base:latest .
      if ($LASTEXITCODE -ne 0) {
        throw "Local docker build of stater-runtime-base failed."
      }
    } finally {
      Pop-Location
    }

    $script:tmpBaseTar = Join-Path $env:TEMP ("stater_base_" + [guid]::NewGuid().ToString("N") + ".tar")
    & docker save -o $script:tmpBaseTar stater-runtime-base:latest
    if ($LASTEXITCODE -ne 0) {
      throw "docker save of stater-runtime-base failed."
    }
    Write-Host "  -> Uploading base image to homelab..."
    Invoke-HomelabScp -LocalPath $script:tmpBaseTar -RemotePath '/tmp/stater-runtime-base.tar'
    Invoke-HomelabSsh @'
set -euo pipefail
docker load -i /tmp/stater-runtime-base.tar
rm -f /tmp/stater-runtime-base.tar
'@ | Out-Null
    Remove-Item $script:tmpBaseTar -ErrorAction SilentlyContinue
    $script:tmpBaseTar = $null
  } else {
    Write-Host "  -> Runtime base cache hit ($depsHash). Skipping base rebuild."
  }

  Write-Host "[2/5] Building api, worker, and web locally..."
  Push-Location (Join-Path $RepoRoot 'apps\api')
  try {
    & node ..\..\node_modules\tsup\dist\cli-default.js
    if ($LASTEXITCODE -ne 0) { throw 'API tsup build failed.' }
  } finally { Pop-Location }

  Push-Location (Join-Path $RepoRoot 'apps\worker')
  try {
    & node ..\..\node_modules\tsup\dist\cli-default.js
    if ($LASTEXITCODE -ne 0) { throw 'Worker tsup build failed.' }
  } finally { Pop-Location }

  $prevViteApiUrl = $env:VITE_API_URL
  $env:VITE_API_URL = ''
  Push-Location (Join-Path $RepoRoot 'apps\web')
  try {
    & node ..\..\node_modules\vite\bin\vite.js build
    if ($LASTEXITCODE -ne 0) { throw 'Web vite build failed.' }
  } finally {
    Pop-Location
    if ($null -eq $prevViteApiUrl) {
      Remove-Item Env:VITE_API_URL -ErrorAction SilentlyContinue
    } else {
      $env:VITE_API_URL = $prevViteApiUrl
    }
  }

  foreach ($artifact in @('apps\api\dist\server.js', 'apps\worker\dist\index.js', 'apps\web\dist\index.html')) {
    $full = Join-Path $RepoRoot $artifact
    if (-not (Test-Path $full)) {
      throw "Expected build artifact missing: $full"
    }
  }

  Write-Host "[3/5] Packaging and uploading dist artifacts..."
  $script:tmpDistTar = Join-Path $env:TEMP ("stater_dist_" + [guid]::NewGuid().ToString("N") + ".tar.gz")
  & tar.exe -czf $script:tmpDistTar -C $RepoRoot apps/api/dist apps/worker/dist apps/web/dist
  if ($LASTEXITCODE -ne 0) {
    throw "tar.exe failed while packaging dist artifacts."
  }
  Invoke-HomelabScp -LocalPath $script:tmpDistTar -RemotePath '/tmp/stater-dist.tar.gz'

  Write-Host "[4/5] Deploying prebuilt containers and running migrations on homelab..."
  $skipMigrateFlag = if ($SkipMigrate) { '1' } else { '0' }
  $deployOut = Invoke-HomelabSsh @"
set -euo pipefail
STATER_DIR=$QuotedRemoteDir
SKIP_MIGRATE='$skipMigrateFlag'

pkill -f 'docker-buildx bake' || true
git -C "`$STATER_DIR" fetch origin
git -C "`$STATER_DIR" pull --ff-only origin main
echo "REMOTE_COMMIT=`$(git -C "`$STATER_DIR" rev-parse --short HEAD)"

rm -rf "`$STATER_DIR/apps/api/dist" "`$STATER_DIR/apps/worker/dist" "`$STATER_DIR/apps/web/dist"
tar -xzf /tmp/stater-dist.tar.gz -C "`$STATER_DIR"
rm -f /tmp/stater-dist.tar.gz

cd "`$STATER_DIR"
docker compose -f infra/docker-compose.homelab.yml --env-file infra/.env up -d --build --wait

if [ "`$SKIP_MIGRATE" != "1" ]; then
  docker exec -w /app/packages/db stater-api node /app/node_modules/drizzle-kit/bin.cjs push --force
  docker exec -i stater-postgres psql -v ON_ERROR_STOP=1 -U stater -d stater < "`$STATER_DIR/packages/db/src/rls.sql"
  docker exec stater-postgres psql -U stater -d stater -c '\dt subscription*'
  docker restart stater-worker
  sleep 3
fi

docker compose -f infra/docker-compose.homelab.yml --env-file infra/.env ps
"@
  $deployOut | ForEach-Object { Write-Host $_ }

  Write-Host "[5/5] Verifying live homelab endpoints..."
  $verifyOut = Invoke-HomelabSsh @"
set -euo pipefail
STATER_DIR=$QuotedRemoteDir
WEB_PORT=`$(grep -E '^WEB_PORT=' "`$STATER_DIR/infra/.env" 2>/dev/null | head -n1 | cut -d= -f2- || true)
WEB_PORT=`${WEB_PORT:-8088}

for path in "/" "/health" "/api/auth/ok" "/api/trpc/health.ping" "/api/trpc/me.authProviders"; do
  code=`$(curl -sS -o /tmp/stater_probe.out -w '%{http_code}' "http://127.0.0.1:`${WEB_PORT}`${path}")
  body=`$(head -c 160 /tmp/stater_probe.out | tr '\n' ' ')
  echo "GET `${path} -> HTTP `${code} | `${body}"
  rm -f /tmp/stater_probe.out
  if [ "`$code" != "200" ]; then
    exit 1
  fi
done
"@
  $verifyOut | ForEach-Object { Write-Host $_ }

  $swTotal.Stop()
  Write-Host ("Deploy finished in {0:N1}s." -f $swTotal.Elapsed.TotalSeconds)
} finally {
  Cleanup-Resources
}
