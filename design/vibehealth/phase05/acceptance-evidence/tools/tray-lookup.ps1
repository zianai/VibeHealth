# 验收夹具的辅助脚本（只读）：在任务栏与托盘溢出区里，按名称查找托盘图标。
# 不点击、不移动鼠标。找不到不等于失败——Windows 可能把图标收进溢出区或不向 UI Automation 暴露。
param(
  [Parameter(Mandatory = $true)][string]$Name
)
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$classes = @('Shell_TrayWnd', 'NotifyIconOverflowWindow', 'Shell_SecondaryTrayWnd')
$nameCondition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $Name)
$found = @()
foreach ($class in $classes) {
  $classCondition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, $class)
  $windows = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $classCondition)
  foreach ($window in $windows) {
    $hits = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $nameCondition)
    foreach ($hit in $hits) {
      $found += @{ name = $hit.Current.Name; controlType = $hit.Current.ControlType.ProgrammaticName; container = $class; offscreen = $hit.Current.IsOffscreen }
    }
  }
}
@{ name = $Name; found = $found } | ConvertTo-Json -Compress -Depth 4
