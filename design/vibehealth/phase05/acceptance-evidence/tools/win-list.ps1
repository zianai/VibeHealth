# Acceptance helper (T-014), read-only: sample the visible top-level windows that belong to one
# process for a few seconds and report every distinct one that was seen. No input is sent.
# The foreground window is sampled too (by process id only), because Electron only shows a tray menu
# when its process manages to take the foreground.
param(
  [Parameter(Mandatory = $true)][int]$TargetPid,
  [int]$Seconds = 4,
  [switch]$IncludeHidden
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class AcceptWindowList {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public static uint ForegroundPid() { uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid); return pid; }
  public static List<string> Visible(uint target, bool includeHidden) {
    var list = new List<string>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      if (pid != target || (!includeHidden && !IsWindowVisible(h))) return true;
      var cls = new StringBuilder(256);
      var title = new StringBuilder(256);
      GetClassName(h, cls, 256);
      GetWindowText(h, title, 256);
      RECT r;
      GetWindowRect(h, out r);
      list.Add((IsWindowVisible(h) ? "visible " : "hidden  ") + h.ToInt64() + " | " + cls.ToString() + " | '" + title.ToString() + "' | " + (r.Right - r.Left) + "x" + (r.Bottom - r.Top) + " at " + r.Left + "," + r.Top);
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
"@
# 声明本进程按物理像素看屏幕：下面报出的窗口位置和大小都是物理像素。
[void][AcceptWindowList]::SetProcessDPIAware()
$seen = @{}
$front = @()
$lastFront = -1
$deadline = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $deadline) {
  foreach ($entry in [AcceptWindowList]::Visible([uint32]$TargetPid, [bool]$IncludeHidden)) {
    if (-not $seen.ContainsKey($entry)) { $seen[$entry] = (Get-Date).ToString('HH:mm:ss.fff') }
  }
  $nowFront = [AcceptWindowList]::ForegroundPid()
  if ($nowFront -ne $lastFront) {
    $lastFront = $nowFront
    $front += @{ at = (Get-Date).ToString('HH:mm:ss.fff'); pid = $nowFront; isTarget = ($nowFront -eq $TargetPid) }
  }
  Start-Sleep -Milliseconds 150
}
@{ pid = $TargetPid; foreground = $front; windows = @($seen.GetEnumerator() | Sort-Object Value | ForEach-Object { @{ firstSeen = $_.Value; window = $_.Key } }) } | ConvertTo-Json -Compress -Depth 5
