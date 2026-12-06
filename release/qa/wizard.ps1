# Talk to the installer's own windows: list them and their controls, capture a window with PrintWindow, and
# operate controls with window messages. Nothing here moves the mouse, types, or captures the screen.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File release\qa\wizard.ps1 -Command List
#   powershell ... -Command Capture -Hwnd <handle> -Out <file.png>
#   powershell ... -Command Click    -Hwnd <handle> -Id <control id>                 (push button)
#   powershell ... -Command SetText  -Hwnd <handle> -Id <control id> -Text "<text>"  (edit box)
#   powershell ... -Command SetCheck -Hwnd <handle> -Id <control id> -State off|on   (check box)
#
# Output of List: one block per visible top-level window of the installer, then its controls, one per line:
#   window  <handle> class=<class> rect=<l,t,r,b> title=<title>
#   control <handle> class=<class> id=<id> visible=<0|1> enabled=<0|1> rect=<l,t,r,b> [checked=<0|1>] text=<text>
# Pure ASCII on purpose (see inspect.ps1).
param(
  [Parameter(Mandatory = $true)][ValidateSet('List', 'Capture', 'Click', 'Press', 'SetText', 'SetCheck')][string]$Command,
  [string]$ProcessName = 'VibeHealth-Setup-0.1.0-x64',
  [int64]$Hwnd = 0,
  [int]$Id = 0,
  [string]$Text = '',
  [string]$State = 'off',
  [string]$Out = ''
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Drawing
Add-Type -Namespace VibeHealthQa -Name Wizard -MemberDefinition @'
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lParam);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
[System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, System.Text.StringBuilder sb, int max);
[System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder sb, int max);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr hWnd);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr hWnd);
// SendMessage (not SendMessageTimeout): only it carries buffer-carrying system messages such as WM_GETTEXT
// across to another process.
[System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode, EntryPoint = "SendMessageW")] public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
[System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode, EntryPoint = "SendMessageW")] public static extern IntPtr SendMessageBuffer(IntPtr hWnd, uint msg, IntPtr wParam, System.Text.StringBuilder lParam);
[System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode, EntryPoint = "SendMessageW")] public static extern IntPtr SendMessageString(IntPtr hWnd, uint msg, IntPtr wParam, string lParam);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdc, uint flags);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetProcessDPIAware();

static string Cls(IntPtr h) { System.Text.StringBuilder sb = new System.Text.StringBuilder(256); GetClassName(h, sb, 256); return sb.ToString(); }
static string Text(IntPtr h) {
  int length = (int)SendMessage(h, 0x000E, IntPtr.Zero, IntPtr.Zero);          // WM_GETTEXTLENGTH
  if (length <= 0) return "";
  System.Text.StringBuilder sb = new System.Text.StringBuilder(length + 1);
  SendMessageBuffer(h, 0x000D, new IntPtr(length + 1), sb);                     // WM_GETTEXT
  return sb.ToString().Replace("\r", "\\r").Replace("\n", "\\n").Replace("|", "/");
}
static string Box(IntPtr h) { RECT r; GetWindowRect(h, out r); return r.Left + "," + r.Top + "," + r.Right + "," + r.Bottom; }
static string Row(IntPtr h) {
  string cls = Cls(h);
  string check = cls == "Button" ? " checked=" + SendMessage(h, 0x00F0, IntPtr.Zero, IntPtr.Zero).ToInt64() : "";   // BM_GETCHECK
  return h.ToInt64() + "|" + cls + "|" + GetDlgCtrlID(h) + "|" + (IsWindowVisible(h) ? 1 : 0) + "|" + (IsWindowEnabled(h) ? 1 : 0) + "|" + Box(h) + check + "|" + Text(h);
}

public static System.Collections.Generic.List<string> Top(System.Collections.Generic.HashSet<uint> pids) {
  var list = new System.Collections.Generic.List<string>();
  EnumWindows(delegate(IntPtr h, IntPtr l) {
    uint pid;
    GetWindowThreadProcessId(h, out pid);
    if (!pids.Contains(pid) || !IsWindowVisible(h)) return true;
    System.Text.StringBuilder t = new System.Text.StringBuilder(512);
    GetWindowText(h, t, 512);
    list.Add("window " + h.ToInt64() + " class=" + Cls(h) + " rect=" + Box(h) + " title=" + t.ToString().Replace("|", "/"));
    return true;
  }, IntPtr.Zero);
  return list;
}
public static System.Collections.Generic.List<string> Controls(IntPtr parent) {
  var list = new System.Collections.Generic.List<string>();
  EnumChildWindows(parent, delegate(IntPtr h, IntPtr l) {
    list.Add("control " + Row(h));
    return true;
  }, IntPtr.Zero);
  return list;
}
static IntPtr ById(IntPtr parent, int id) {
  IntPtr found = IntPtr.Zero;
  EnumChildWindows(parent, delegate(IntPtr h, IntPtr l) {
    if (found == IntPtr.Zero && GetDlgCtrlID(h) == id && IsWindowVisible(h)) found = h;
    return true;
  }, IntPtr.Zero);
  return found;
}
// What a push button does when it is clicked is send WM_COMMAND with BN_CLICKED to its dialog; the same
// message is sent here, so the installer runs exactly the code it would run for a real click.
public static string Click(IntPtr dialog, int id) {
  IntPtr control = ById(dialog, id);
  if (control == IntPtr.Zero) return "no visible control with id " + id;
  SendMessage(dialog, 0x0111, new IntPtr(id), control);
  return "clicked id " + id + " (" + Cls(control) + " \"" + Text(control) + "\")";
}
// A radio button or check box is pressed directly: the control then changes its own state and notifies its
// dialog, exactly as it does for a real click.
public static string Press(IntPtr dialog, int id) {
  IntPtr control = ById(dialog, id);
  if (control == IntPtr.Zero) return "no visible control with id " + id;
  SendMessage(control, 0x00F5, IntPtr.Zero, IntPtr.Zero);
  return "pressed id " + id + " \"" + Text(control) + "\", checked=" + SendMessage(control, 0x00F0, IntPtr.Zero, IntPtr.Zero).ToInt64();
}
public static string SetText(IntPtr dialog, int id, string text) {
  IntPtr control = ById(dialog, id);
  if (control == IntPtr.Zero) return "no visible control with id " + id;
  SendMessageString(control, 0x000C, IntPtr.Zero, text);
  return "set id " + id + " to \"" + text + "\", now reads \"" + Text(control) + "\"";
}
public static string SetCheck(IntPtr dialog, int id, bool on) {
  IntPtr control = ById(dialog, id);
  if (control == IntPtr.Zero) return "no visible control with id " + id;
  SendMessage(control, 0x00F1, on ? new IntPtr(1) : IntPtr.Zero, IntPtr.Zero);
  return "check box id " + id + " \"" + Text(control) + "\" is now " + (SendMessage(control, 0x00F0, IntPtr.Zero, IntPtr.Zero) == IntPtr.Zero ? "off" : "on");
}
'@
[void][VibeHealthQa.Wizard]::SetProcessDPIAware()

$pids = New-Object 'System.Collections.Generic.HashSet[uint32]'
foreach ($p in [System.Diagnostics.Process]::GetProcessesByName($ProcessName)) { if ($p.Threads.Count -gt 0) { [void]$pids.Add([uint32]$p.Id) } }
$dialog = [IntPtr]$Hwnd

switch ($Command) {
  'List' {
    $windows = [VibeHealthQa.Wizard]::Top($pids)
    if ($windows.Count -eq 0) { 'no visible window of any process named ' + $ProcessName }
    foreach ($line in $windows) {
      $line
      [VibeHealthQa.Wizard]::Controls([IntPtr][int64]($line -split ' ')[1]) | ForEach-Object { '  ' + $_ }
    }
  }
  'Capture' {
    $rect = New-Object VibeHealthQa.Wizard+RECT
    [void][VibeHealthQa.Wizard]::GetWindowRect($dialog, [ref]$rect)
    $bitmap = New-Object System.Drawing.Bitmap(($rect.Right - $rect.Left), ($rect.Bottom - $rect.Top))
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $hdc = $graphics.GetHdc()
    $ok = [VibeHealthQa.Wizard]::PrintWindow($dialog, $hdc, 2)
    $graphics.ReleaseHdc($hdc)
    $bitmap.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $bitmap.Dispose()
    'captured ' + $dialog + ' (' + $ok + ') to ' + $Out
  }
  'Click' { [VibeHealthQa.Wizard]::Click($dialog, $Id) }
  'Press' { [VibeHealthQa.Wizard]::Press($dialog, $Id) }
  'SetText' { [VibeHealthQa.Wizard]::SetText($dialog, $Id, $Text) }
  'SetCheck' { [VibeHealthQa.Wizard]::SetCheck($dialog, $Id, $State -eq 'on') }
}
