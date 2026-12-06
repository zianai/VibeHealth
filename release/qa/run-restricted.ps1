# Launch a program with a RESTRICTED token: the Administrators group becomes deny-only and privileges are
# stripped, so the program cannot do anything that needs administrator rights. Used for the real-install QA
# when the QA session itself is elevated or UAC is off, to show that the per-user install path needs no
# administrator rights: if it did, the installer would fail or stop at a prompt nobody answers.
#
# It is NOT the same as a standard user's session: the integrity level stays High, and a machine with UAC
# disabled never shows consent prompts at all. "No UAC prompt" therefore cannot be observed this way; the
# QA record says so where it matters.
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File release\qa\run-restricted.ps1 -CommandLine "<exe and args>" [-WaitForName <process name>] [-TimeoutSeconds 300]
#
# "runas /trustlevel:0x20000" needs no password for the current user and changes nothing on the machine.
# Pure ASCII on purpose (see inspect.ps1).
param(
  [Parameter(Mandatory = $true)][string]$CommandLine,
  [string]$WaitForName = '',
  [int]$TimeoutSeconds = 300
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$escaped = $CommandLine.Replace('"', '\"')
$info = New-Object System.Diagnostics.ProcessStartInfo
$info.FileName = [System.IO.Path]::Combine($env:SystemRoot, 'System32', 'runas.exe')
$info.Arguments = '/trustlevel:0x20000 "' + $escaped + '"'
$info.UseShellExecute = $false
$info.CreateNoWindow = $true
$launcher = [System.Diagnostics.Process]::Start($info)
$launcher.WaitForExit()

$report = [ordered]@{ method = 'runas /trustlevel:0x20000 (restricted token)'; commandLine = $CommandLine; startedAt = (Get-Date).ToString('s'); launched = ($launcher.ExitCode -eq 0); runasExitCode = $launcher.ExitCode }
if ($WaitForName) {
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  $seen = @{}
  $appeared = Get-Date
  while ((Get-Date) -lt $deadline) {
    $running = @(Get-Process -Name $WaitForName -ErrorAction SilentlyContinue)
    foreach ($p in $running) { $seen[$p.Id] = $true }
    if ($running.Count -gt 0) { $appeared = Get-Date }
    # finished once the process has been seen at least once and has gone away again
    if ($seen.Count -gt 0 -and $running.Count -eq 0 -and ((Get-Date) - $appeared).TotalMilliseconds -gt 1500) { break }
    Start-Sleep -Milliseconds 400
  }
  $still = @(Get-Process -Name $WaitForName -ErrorAction SilentlyContinue)
  $report.processName = $WaitForName
  $report.processIds = @($seen.Keys | Sort-Object)
  $report.stillRunning = $still.Count
  $report.timedOut = ($still.Count -gt 0 -or $seen.Count -eq 0)
}
$report | ConvertTo-Json -Compress
# ($report is an ordered dictionary: look keys up through .Keys, a method call like ContainsKey is not resolved on it)
if (-not $report.launched -or (($report.Keys -contains 'timedOut') -and $report.timedOut)) { exit 1 }
