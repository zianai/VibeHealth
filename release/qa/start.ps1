# Start a file the way a double-click would (an executable, or a shortcut to one), through its shell association.
# Used with run-restricted.ps1: "runas /trustlevel" only accepts an executable, not a .lnk, so the shortcut is
# started by this script instead, under whatever token the script itself runs.
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File release\qa\start.ps1 -Path "<file or shortcut>"
# Pure ASCII on purpose (see inspect.ps1).
param(
  [Parameter(Mandatory = $true)][string]$Path
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $Path)) { throw "not found: $Path" }
$process = Start-Process -FilePath $Path -PassThru
if ($process) { "started process id $($process.Id)" } else { "started (the shell handed it to an existing process)" }
