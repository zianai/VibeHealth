# Acceptance helper (T-014). In a tray context menu that is already open, find the menu item by its
# text and trigger it with UI Automation. No mouse movement, no real clicks.
#
# Electron on Windows draws tray menus in its own window (class Chrome_WidgetWin_*), not in a Win32
# "#32768" popup, so both shapes are looked for. Only windows that belong to the Electron process
# given by -TargetPid are touched, so no other application's menu can be hit by mistake.
# The menu itself is popped up by accept.cjs inside the Electron process.
param(
  [Parameter(Mandatory = $true)][string]$Item,
  [int]$TargetPid = 0,
  [int]$TimeoutSec = 8
)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class AcceptMenuEnum {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  public static IntPtr Foreground() { return GetForegroundWindow(); }
  public static List<long> Menus(uint target) {
    var list = new List<long>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h)) return true;
      var cls = new StringBuilder(256);
      var title = new StringBuilder(256);
      GetClassName(h, cls, 256);
      GetWindowText(h, title, 256);
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      if (target != 0 && pid != target) return true;
      if (cls.ToString() == "#32768") { list.Add(h.ToInt64()); return true; }
      if (cls.ToString().StartsWith("Chrome_WidgetWin") && title.Length == 0) list.Add(h.ToInt64());
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
"@

$scope = [System.Windows.Automation.TreeScope]
$types = [System.Windows.Automation.AutomationElement]
$menuItem = New-Object System.Windows.Automation.PropertyCondition($types::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem)
$byName = New-Object System.Windows.Automation.PropertyCondition($types::NameProperty, $Item)
$strict = New-Object System.Windows.Automation.AndCondition($menuItem, $byName)
$looseTypes = New-Object System.Windows.Automation.OrCondition(
  $menuItem,
  (New-Object System.Windows.Automation.PropertyCondition($types::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)),
  (New-Object System.Windows.Automation.PropertyCondition($types::ControlTypeProperty, [System.Windows.Automation.ControlType]::ListItem)))
$loose = New-Object System.Windows.Automation.AndCondition($looseTypes, $byName)

function Find-Item {
  foreach ($handle in [AcceptMenuEnum]::Menus([uint32]$TargetPid)) {
    $menu = $types::FromHandle([IntPtr]$handle)
    if (-not $menu) { continue }
    $found = $menu.FindFirst($scope::Descendants, $strict)
    $how = 'MenuItem'
    if (-not $found) { $found = $menu.FindFirst($scope::Descendants, $loose); $how = 'control with that name' }
    if ($found) { return @{ element = $found; handle = $handle; how = $how } }
  }
  return $null
}

$deadline = (Get-Date).AddSeconds($TimeoutSec)
$hit = $null
$maxMenus = 0
$oursInFront = $false
# Electron only shows the menu when SetForegroundWindow succeeds, so whether this process ever held
# the foreground is recorded: it tells the fallback path why the native menu never appeared.
while (-not $hit -and (Get-Date) -lt $deadline) {
  $hit = Find-Item
  if (-not $hit) {
    $maxMenus = [Math]::Max($maxMenus, @([AcceptMenuEnum]::Menus([uint32]$TargetPid)).Count)
    $frontPid = 0
    [void][AcceptMenuEnum]::GetWindowThreadProcessId([AcceptMenuEnum]::Foreground(), [ref]$frontPid)
    if ($frontPid -eq $TargetPid) { $oursInFront = $true }
    Start-Sleep -Milliseconds 60
  }
}

if (-not $hit) {
  # The menu is open but the item was not found: close that one menu so it does not stay on screen.
  # Escape is only sent when exactly one menu window of ours is open, so nothing else can be hit.
  $open = @([AcceptMenuEnum]::Menus([uint32]$TargetPid))
  $closed = $false
  if ($open.Count -eq 1) {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
    $closed = $true
  }
  @{ ok = $false; error = 'menu item not found'; maxMenuWindows = $maxMenus; processHeldForeground = $oursInFront; openMenuWindows = $open.Count; dismissedWithEscape = $closed } | ConvertTo-Json -Compress
  exit 3
}

try {
  $hit.element.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  $invoked = 'InvokePattern'
} catch {
  $hit.element.GetCurrentPattern([System.Windows.Automation.LegacyIAccessiblePattern]::Pattern).DoDefaultAction()
  $invoked = 'LegacyIAccessible.DoDefaultAction'
}
@{ ok = $true; item = $Item; matchedAs = $hit.how; invokedWith = $invoked; menuWindow = $hit.handle } | ConvertTo-Json -Compress
exit 0
