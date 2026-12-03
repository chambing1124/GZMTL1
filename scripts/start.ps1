$ErrorActionPreference = 'Stop'
if (-not (Get-Command node -ErrorAction SilentlyContinue) -or [int](& node -p "process.versions.node.split('.')[0]") -lt 24) {
    throw 'Node.js 24 or newer is required.'
}
& node (Join-Path $PSScriptRoot '../server/scripts/start-local.mjs') @args
exit $LASTEXITCODE
