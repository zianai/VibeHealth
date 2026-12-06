# Read-only inspection for the real-install QA (T-015). Nothing here sends input or changes system state.
# Usage (Windows PowerShell 5.1 or PowerShell 7):
#   powershell -NoProfile -ExecutionPolicy Bypass -File release\qa\inspect.ps1 [-ProcessName VibeHealth] [-InstallDir <dir>] [-WithNetwork]
# Prints one JSON document. This file is deliberately pure ASCII: Windows PowerShell 5.1 reads
# BOM-less scripts in the ANSI code page, so the legacy data folder name is built from char codes.
param(
  [string]$ProcessName = 'VibeHealth',
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\VibeHealth'),
  [switch]$WithNetwork,
  # Watch mode: every 200 ms, record the token of each live process with this name until they are all gone.
  [string]$Watch = '',
  [int]$WatchSeconds = 300
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class VhInspect {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  public delegate bool MonitorProc(IntPtr hMonitor, IntPtr hdc, ref RECT rect, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorProc cb, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO mi);
  [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr hMonitor, int type, out uint dpiX, out uint dpiY);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int index);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] public static extern int GetWindowLong(IntPtr hWnd, int index);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [StructLayout(LayoutKind.Sequential)] public struct SID_AND_ATTRIBUTES { public IntPtr Sid; public uint Attributes; }
  [StructLayout(LayoutKind.Sequential)] public struct TOKEN_GROUPS { public uint GroupCount; public SID_AND_ATTRIBUTES Groups; }
  [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
  [DllImport("advapi32.dll", SetLastError = true)] public static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
  [DllImport("advapi32.dll", SetLastError = true)] public static extern bool GetTokenInformation(IntPtr token, int kind, IntPtr info, int length, out int needed);
  [DllImport("advapi32.dll")] public static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
  [DllImport("advapi32.dll")] public static extern IntPtr GetSidSubAuthority(IntPtr sid, uint index);
  [DllImport("advapi32.dll")] public static extern bool IsWellKnownSid(IntPtr sid, int kind);

  // Reads a value shaped like TOKEN_GROUPS (a count, then SID_AND_ATTRIBUTES entries) and returns the attributes
  // of the entry whose SID is the given well-known SID, -1 when it is not there, -2 when it cannot be read.
  // TokenGroups does not report the required length reliably when the buffer is too small, so the buffer is grown
  // until the call succeeds.
  static int AttributesOf(IntPtr token, int kind, int wellKnown) {
    for (int size = 4096; size <= 1048576; size *= 2) {
      IntPtr buffer = Marshal.AllocHGlobal(size);
      int needed;
      if (!GetTokenInformation(token, kind, buffer, size, out needed)) { Marshal.FreeHGlobal(buffer); continue; }
      try {
        int count = Marshal.ReadInt32(buffer);
        IntPtr first = new IntPtr(buffer.ToInt64() + Marshal.OffsetOf(typeof(TOKEN_GROUPS), "Groups").ToInt64());
        int entrySize = Marshal.SizeOf(typeof(SID_AND_ATTRIBUTES));
        for (int i = 0; i < count; i++) {
          SID_AND_ATTRIBUTES entry = (SID_AND_ATTRIBUTES)Marshal.PtrToStructure(new IntPtr(first.ToInt64() + i * entrySize), typeof(SID_AND_ATTRIBUTES));
          if (IsWellKnownSid(entry.Sid, wellKnown)) return (int)entry.Attributes;
        }
        return -1;
      } finally { Marshal.FreeHGlobal(buffer); }
    }
    return -2;
  }

  // A one-byte value (BOOLEAN); -2 when it cannot be read.
  static int Byte(IntPtr token, int kind) {
    IntPtr buffer = Marshal.AllocHGlobal(16);
    int needed;
    int value = -2;
    if (GetTokenInformation(token, kind, buffer, 16, out needed)) value = Marshal.ReadByte(buffer);
    Marshal.FreeHGlobal(buffer);
    return value;
  }

  // What a process may do follows from its token. TokenElevation is not asked for: on a machine with UAC
  // switched off that query fails with ERROR_BAD_LENGTH for every process. What is reported instead:
  // the integrity level, whether the Administrators group is usable, deny-only, or absent, and whether the
  // token is a restricted one (hasRestrictions).
  public static string Token(uint pid) {
    IntPtr process = OpenProcess(0x1000, false, pid);
    if (process == IntPtr.Zero) return "unavailable (OpenProcess " + Marshal.GetLastWin32Error() + ")";
    try {
      IntPtr token;
      if (!OpenProcessToken(process, 0x0008, out token)) return "unavailable (OpenProcessToken " + Marshal.GetLastWin32Error() + ")";
      try {
        IntPtr buffer = Marshal.AllocHGlobal(4096);
        int needed;
        try {
          if (!GetTokenInformation(token, 25, buffer, 4096, out needed)) return "unreadable (GetTokenInformation " + Marshal.GetLastWin32Error() + ")";
          IntPtr label = Marshal.ReadIntPtr(buffer);
          int count = Marshal.ReadByte(GetSidSubAuthorityCount(label));
          int rid = Marshal.ReadInt32(GetSidSubAuthority(label, (uint)(count - 1)));
          string text = "integrityRid=0x" + rid.ToString("X") + (rid >= 0x3000 ? " (high)" : rid >= 0x2000 ? " (medium or above)" : rid >= 0x1000 ? " (low)" : " (untrusted)");
          int admins = AttributesOf(token, 2, 26);
          text += "; administrators=" + (admins == -2 ? "unreadable" : admins == -1 ? "absent" : (admins & 0x10) != 0 ? "deny-only" : (admins & 0x2) != 0 ? "enabled" : "present, disabled");
          return text + "; hasRestrictions=" + Byte(token, 21);
        } finally { Marshal.FreeHGlobal(buffer); }
      } finally { CloseHandle(token); }
    } finally { CloseHandle(process); }
  }

  public static List<string> Windows(HashSet<uint> pids) {
    var list = new List<string>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      if (!pids.Contains(pid)) return true;
      var cls = new StringBuilder(256);
      var title = new StringBuilder(256);
      GetClassName(h, cls, 256);
      GetWindowText(h, title, 256);
      RECT r;
      GetWindowRect(h, out r);
      long ex = GetWindowLongPtr(h, -20).ToInt64();
      int style = GetWindowLong(h, -16);
      list.Add(h.ToInt64() + "|" + (IsWindowVisible(h) ? 1 : 0) + "|" + cls + "|" + title + "|" + r.Left + "|" + r.Top + "|" + r.Right + "|" + r.Bottom + "|" + ex + "|" + style);
      return true;
    }, IntPtr.Zero);
    return list;
  }

  public static List<string> Monitors() {
    var list = new List<string>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr m, IntPtr dc, ref RECT r, IntPtr l) {
      MONITORINFO mi = new MONITORINFO();
      mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
      GetMonitorInfo(m, ref mi);
      uint dx, dy;
      GetDpiForMonitor(m, 0, out dx, out dy);
      list.Add(mi.rcMonitor.Left + "|" + mi.rcMonitor.Top + "|" + mi.rcMonitor.Right + "|" + mi.rcMonitor.Bottom + "|" + mi.rcWork.Left + "|" + mi.rcWork.Top + "|" + mi.rcWork.Right + "|" + mi.rcWork.Bottom + "|" + dx + "|" + mi.dwFlags);
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
"@
[void][VhInspect]::SetProcessDPIAware()

# Watch mode: used while the installer or the uninstaller runs under a restricted token, to record what
# token those processes actually had.
if ($Watch) {
  $samples = @()
  $seen = $false
  $deadline = (Get-Date).AddSeconds($WatchSeconds)
  while ((Get-Date) -lt $deadline) {
    $live = @(Get-Process -Name $Watch -ErrorAction SilentlyContinue | Where-Object { $_.Threads.Count -gt 0 })
    foreach ($p in $live) {
      $samples += @{ at = (Get-Date).ToString('HH:mm:ss.fff'); id = $p.Id; path = $p.Path; token = [VhInspect]::Token([uint32]$p.Id) }
    }
    if ($live.Count -gt 0) { $seen = $true } elseif ($seen) { break }
    Start-Sleep -Milliseconds 200
  }
  @{ watched = $Watch; seen = $seen; samples = $samples } | ConvertTo-Json -Depth 4
  exit 0
}

function Read-StateFile([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $raw = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
  $parsed = $null
  try { $parsed = $raw | ConvertFrom-Json } catch { $parsed = 'not valid JSON' }
  return @{ path = $Path; bytes = (Get-Item -LiteralPath $Path).Length; sha256 = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLower(); modified = (Get-Item -LiteralPath $Path).LastWriteTime.ToString('s'); content = $parsed }
}

function Read-Shortcut([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return @{ path = $Path; exists = $false } }
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($Path)
  $aumi = $null
  try {
    $folder = Split-Path -Parent $Path
    $name = Split-Path -Leaf $Path
    $aumi = (New-Object -ComObject Shell.Application).Namespace($folder).ParseName($name).ExtendedProperty('System.AppUserModel.ID')
  } catch { $aumi = 'unreadable: ' + $_.Exception.Message }
  return @{
    path = $Path; exists = $true; target = $link.TargetPath; arguments = $link.Arguments; workingDirectory = $link.WorkingDirectory
    iconLocation = $link.IconLocation; appUserModelId = $aumi
  }
}

$os = Get-CimInstance Win32_OperatingSystem
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
$adminGroup = $identity.Groups | Where-Object { $_.Value -eq 'S-1-5-32-544' }
# A process object without a single thread is not a running process: it has ended and only waits for the last
# handle to it to close. Such leftovers are listed separately so they do not count as the app running.
$listed = @(Get-Process -Name $ProcessName -ErrorAction SilentlyContinue | Sort-Object Id)
$dead = @($listed | Where-Object { $_.Threads.Count -eq 0 } | ForEach-Object { $_.Id })
$processes = @($listed | Where-Object { $_.Threads.Count -gt 0 })
$pids = New-Object 'System.Collections.Generic.HashSet[uint32]'
foreach ($p in $processes) { [void]$pids.Add([uint32]$p.Id) }

$processReport = @()
foreach ($p in $processes) {
  $info = $null
  try { $info = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($p.Path) } catch { }
  # The executable's preferred base is 0x140000000; a different base shows that Windows relocated it (ASLR).
  $base = $null
  try { $base = '0x{0:X}' -f $p.MainModule.BaseAddress.ToInt64() } catch { $base = 'unreadable' }
  $processReport += @{
    id = $p.Id; path = $p.Path; started = $p.StartTime.ToString('s'); responding = $p.Responding
    productVersion = $info.ProductVersion; fileVersion = $info.FileVersion; description = $info.FileDescription
    company = $info.CompanyName; copyright = $info.LegalCopyright; originalFilename = $info.OriginalFilename
    token = [VhInspect]::Token([uint32]$p.Id); mainModuleBase = $base
  }
}

$windowReport = @()
foreach ($row in [VhInspect]::Windows($pids)) {
  $f = $row.Split('|')
  $ex = [int64]$f[8]
  $windowReport += [ordered]@{
    hwnd = [int64]$f[0]; visible = ($f[1] -eq '1'); class = $f[2]; title = $f[3]
    rect = @{ left = [int]$f[4]; top = [int]$f[5]; right = [int]$f[6]; bottom = [int]$f[7] }
    exStyle = ('0x{0:X}' -f $ex)
    clickThrough = (($ex -band 0x20) -ne 0); topmost = (($ex -band 0x8) -ne 0); layered = (($ex -band 0x80000) -ne 0)
    toolWindow = (($ex -band 0x80) -ne 0); noActivate = (($ex -band 0x8000000) -ne 0)
    borderless = (([int64]$f[9] -band 0x00C00000) -eq 0)
  }
}

$monitorReport = @()
foreach ($row in [VhInspect]::Monitors()) {
  $f = $row.Split('|')
  $monitorReport += @{
    bounds = @{ left = [int]$f[0]; top = [int]$f[1]; right = [int]$f[2]; bottom = [int]$f[3] }
    workArea = @{ left = [int]$f[4]; top = [int]$f[5]; right = [int]$f[6]; bottom = [int]$f[7] }
    effectiveDpi = [int]$f[8]; scale = [math]::Round([int]$f[8] / 96, 4); primary = ([int]$f[9] -band 1) -eq 1
  }
}

$uninstall = @()
$uninstallRoots = @(
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
  'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
  'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'
)
foreach ($root in $uninstallRoots) {
  if (-not (Test-Path $root)) { continue }
  foreach ($key in Get-ChildItem $root -ErrorAction SilentlyContinue) {
    $entry = Get-ItemProperty $key.PSPath
    if ($entry.PSObject.Properties.Name -contains 'DisplayName' -and $entry.DisplayName -like 'VibeHealth*') {
      $uninstall += @{ hive = ($root -split '\\')[0]; keyName = $key.PSChildName; displayName = $entry.DisplayName; displayVersion = $entry.DisplayVersion
        publisher = $entry.Publisher; installLocation = $entry.InstallLocation; uninstallString = $entry.UninstallString
        quietUninstallString = $entry.QuietUninstallString; displayIcon = $entry.DisplayIcon; installDate = $entry.InstallDate; noModify = $entry.NoModify; noRepair = $entry.NoRepair }
    }
  }
}

# Electron writes the start-at-login entry under the application's identifier (com.vibehealth.app), not its
# display name, so every value that names the app or points at it is collected.
$runEntries = @()
foreach ($root in 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run') {
  if (-not (Test-Path $root)) { continue }
  $item = Get-Item $root
  foreach ($name in $item.GetValueNames()) {
    $value = [string]$item.GetValue($name, $null, 'DoNotExpandEnvironmentNames')
    if (($name + ' ' + $value) -notmatch 'VibeHealth') { continue }
    $runEntries += @{ key = $root; name = $name; value = $value }
  }
}

$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\VibeHealth.lnk'
$commonStartMenu = Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\VibeHealth.lnk'
$desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) 'VibeHealth.lnk'
$publicDesktop = Join-Path $env:PUBLIC 'Desktop\VibeHealth.lnk'
$shortcuts = @((Read-Shortcut $startMenu), (Read-Shortcut $commonStartMenu), (Read-Shortcut $desktop), (Read-Shortcut $publicDesktop))

$installFiles = @()
$installDirs = @()
if (Test-Path -LiteralPath $InstallDir) {
  $installFiles = @(Get-ChildItem -LiteralPath $InstallDir -File | Sort-Object Name | ForEach-Object { @{ name = $_.Name; bytes = $_.Length } })
  $installDirs = @(Get-ChildItem -LiteralPath $InstallDir -Directory | Sort-Object Name | ForEach-Object {
    $inside = @(Get-ChildItem -LiteralPath $_.FullName -File -Recurse)
    @{ name = $_.Name; files = $inside.Count; bytes = ($inside | Measure-Object Length -Sum).Sum }
  })
}
$exe = Join-Path $InstallDir 'VibeHealth.exe'
$exeInfo = $null
if (Test-Path -LiteralPath $exe) {
  $exeInfo = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($exe)
  $exeInfo = @{ productVersion = $exeInfo.ProductVersion; fileVersion = $exeInfo.FileVersion; description = $exeInfo.FileDescription
    company = $exeInfo.CompanyName; copyright = $exeInfo.LegalCopyright; originalFilename = $exeInfo.OriginalFilename
    sha256 = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLower() }
}

$legacyName = [string]::new([char[]]@(0x62A4, 0x773C, 0x7CBE, 0x7075))
$userData = Join-Path $env:APPDATA 'VibeHealth'
$legacyData = Join-Path $env:APPDATA $legacyName
function Folder-Listing([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  return @(Get-ChildItem -LiteralPath $Path -Force | Sort-Object Name | ForEach-Object { @{ name = $_.Name; bytes = $(if ($_.PSIsContainer) { $null } else { $_.Length }); modified = $_.LastWriteTime.ToString('s') } })
}

$network = $null
if ($WithNetwork -and $pids.Count -gt 0) {
  $tcp = @(Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { $pids.Contains([uint32]$_.OwningProcess) } | ForEach-Object {
    @{ protocol = 'tcp'; state = [string]$_.State; local = ($_.LocalAddress + ':' + $_.LocalPort); remote = ($_.RemoteAddress + ':' + $_.RemotePort); pid = $_.OwningProcess }
  })
  $udp = @(Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Where-Object { $pids.Contains([uint32]$_.OwningProcess) } | ForEach-Object {
    @{ protocol = 'udp'; local = ($_.LocalAddress + ':' + $_.LocalPort); pid = $_.OwningProcess }
  })
  $network = @{ sampledAt = (Get-Date).ToString('s'); tcp = $tcp; udp = $udp }
}

[ordered]@{
  sampledAt = (Get-Date).ToString('s')
  os = @{ caption = $os.Caption; version = $os.Version; build = $os.BuildNumber; architecture = $os.OSArchitecture }
  session = @{ user = $identity.Name; inspectorElevated = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator); memberOfAdministrators = [bool]$adminGroup }
  monitors = $monitorReport
  processes = $processReport
  deadProcessObjects = $dead
  windows = $windowReport
  uninstall = $uninstall
  runKey = $runEntries
  shortcuts = $shortcuts
  installDir = @{ path = $InstallDir; exists = (Test-Path -LiteralPath $InstallDir); files = $installFiles; subdirectories = $installDirs; executable = $exeInfo }
  userData = @{ path = $userData; listing = (Folder-Listing $userData); state = (Read-StateFile (Join-Path $userData 'state.json')) }
  legacyData = @{ path = $legacyData; listing = (Folder-Listing $legacyData); state = (Read-StateFile (Join-Path $legacyData 'state.json')) }
  network = $network
} | ConvertTo-Json -Depth 8
