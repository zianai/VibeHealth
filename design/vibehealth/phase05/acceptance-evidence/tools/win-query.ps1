# 验收夹具的辅助脚本（只读）：查一个顶层窗口的扩展样式位，以及系统对若干屏幕点的命中测试结果。
# 用法：win-query.ps1 -Hwnd <十进制句柄> [-Points "x,y;x,y"]（点是物理像素的屏幕坐标）
# 不移动鼠标，不发送任何输入。
param(
  [Parameter(Mandatory = $true)][long]$Hwnd,
  [string]$Points = ''
)
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class AcceptWin32 {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT point);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
# 声明本进程按物理像素看屏幕：否则 Windows 会把坐标按主屏缩放折算，副屏上的点就对不上了。
[void][AcceptWin32]::SetProcessDPIAware()
$h = [IntPtr]$Hwnd
$ex = [AcceptWin32]::GetWindowLongPtr($h, -20).ToInt64()
$style = [AcceptWin32]::GetWindowLong($h, -16)
$rect = New-Object AcceptWin32+RECT
[void][AcceptWin32]::GetWindowRect($h, [ref]$rect)
$hits = @()
if ($Points) {
  foreach ($pair in $Points.Split(';')) {
    if (-not $pair) { continue }
    $xy = $pair.Split(',')
    $p = New-Object AcceptWin32+POINT
    $p.X = [int]$xy[0]
    $p.Y = [int]$xy[1]
    $at = [AcceptWin32]::WindowFromPoint($p)
    $root = [IntPtr]::Zero
    if ($at -ne [IntPtr]::Zero) { $root = [AcceptWin32]::GetAncestor($at, 2) }
    $hits += @{ x = $p.X; y = $p.Y; hitIsTarget = ($root -eq $h) }
  }
}
@{
  hwnd          = $Hwnd
  visible       = [AcceptWin32]::IsWindowVisible($h)
  exStyle       = ('0x{0:X}' -f $ex)
  wsExTransparent = (($ex -band 0x20) -ne 0)
  wsExTopmost     = (($ex -band 0x8) -ne 0)
  wsExLayered     = (($ex -band 0x80000) -ne 0)
  wsExToolWindow  = (($ex -band 0x80) -ne 0)
  wsExNoActivate  = (($ex -band 0x8000000) -ne 0)
  wsStyleDisabled = (($style -band 0x8) -ne 0)
  rect           = @{ left = $rect.Left; top = $rect.Top; right = $rect.Right; bottom = $rect.Bottom }
  hits           = $hits
} | ConvertTo-Json -Compress -Depth 4
