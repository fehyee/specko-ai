$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $root 'pnpm-workspace.yaml'))) {
  $root = $PSScriptRoot
}

function Ensure-Junction([string]$Link, [string]$Target) {
  if (-not (Test-Path $Target)) {
    Write-Host "SKIP missing target: $Target"
    return
  }

  $parent = Split-Path -Parent $Link
  if (-not (Test-Path $parent)) {
    New-Item -ItemType Directory -Force -Path $parent | Out-Null
  }

  if (Test-Path $Link) {
    $item = Get-Item $Link -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
      cmd /c "rmdir `"$Link`""
    } else {
      Remove-Item -Recurse -Force $Link
    }
  }

  cmd /c "mklink /J `"$Link`" `"$Target`""
}

$packageNames = @('config', 'types', 'utils', 'prompts', 'sdk', 'ui')

foreach ($name in $packageNames) {
  Ensure-Junction `
    (Join-Path $root "node_modules\@sic-ai\$name") `
    (Join-Path $root "packages\$name")
}

$appMap = @{
  'apps\api' = @('config', 'types', 'utils', 'prompts')
  'apps\web' = @('config', 'types', 'sdk', 'ui')
  'apps\admin' = @('config', 'types', 'sdk', 'ui')
  'packages\sdk' = @('config', 'types')
  'packages\types' = @('config')
  'packages\utils' = @('config')
  'packages\prompts' = @('config')
  'packages\ui' = @('config')
}

foreach ($app in $appMap.Keys) {
  foreach ($name in $appMap[$app]) {
    Ensure-Junction `
      (Join-Path $root "$app\node_modules\@sic-ai\$name") `
      (Join-Path $root "packages\$name")
  }
}

Write-Host 'Done linking @sic-ai workspace packages via junctions.'
