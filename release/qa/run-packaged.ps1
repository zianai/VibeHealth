# Start the packaged app with the given arguments, wait for it to exit, and report exit code and output.
#
# The error mode set here is inherited by the child: a crash in the app (for example the deliberate integrity
# test) does not open a Windows Error Reporting dialog that nobody would dismiss.
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File release\qa\run-packaged.ps1 -Exe <exe> [-Arguments "--selftest"] [-TimeoutSeconds 240]
#
# Output: one JSON line: exe, arguments, exitCode, timedOut, durationMs, stdout, stderr.
# Pure ASCII on purpose (see inspect.ps1).
param(
  [Parameter(Mandatory = $true)][string]$Exe,
  [string]$Arguments = '',
  [int]$TimeoutSeconds = 240
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -Namespace VibeHealthQa -Name Native -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("kernel32.dll")]
public static extern uint SetErrorMode(uint uMode);
'@
# SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX | SEM_NOOPENFILEERRORBOX
$null = [VibeHealthQa.Native]::SetErrorMode(0x8003)

$info = New-Object System.Diagnostics.ProcessStartInfo
$info.FileName = $Exe
$info.Arguments = $Arguments
$info.UseShellExecute = $false
$info.CreateNoWindow = $true
$info.RedirectStandardOutput = $true
$info.RedirectStandardError = $true
$process = New-Object System.Diagnostics.Process
$process.StartInfo = $info
$clock = [System.Diagnostics.Stopwatch]::StartNew()
$null = $process.Start()
# Read on other threads so a full pipe cannot block the app; the handles are also inherited by the app's
# child processes, so the reads are not waited on beyond a short grace period after the main process exits.
$stdout = $process.StandardOutput.ReadToEndAsync()
$stderr = $process.StandardError.ReadToEndAsync()
$timedOut = -not $process.WaitForExit($TimeoutSeconds * 1000)
if ($timedOut) {
  try { $process.Kill() } catch {}
  $process.WaitForExit()
}
$null = $stdout.Wait(5000)
$null = $stderr.Wait(5000)
$clock.Stop()

[ordered]@{
  exe = $Exe
  arguments = $Arguments
  exitCode = $process.ExitCode
  timedOut = $timedOut
  durationMs = $clock.ElapsedMilliseconds
  stdout = $stdout.Result
  stderr = $stderr.Result
} | ConvertTo-Json -Compress
