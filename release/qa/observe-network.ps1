# Read-only network observation for the installed app (T-015, WIN40).
# Every 100 ms, for the given number of seconds, record the TCP and UDP endpoints (IPv4 and IPv6) owned by the
# app's processes, by asking the system's IP Helper API. Nothing is sent to the app and nothing is changed.
# The system-wide DNS cache is deliberately NOT compared: it cannot be attributed to one process, and writing
# it down would record what unrelated software on the machine was doing.
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File release\qa\observe-network.ps1 [-ProcessName VibeHealth] [-Seconds 60]
#
# Output: one JSON document. Start the observer BEFORE the app so that the startup is covered, and start the
# app WITHOUT --remote-debugging-port: that switch opens a local listener of its own which has nothing to do
# with the app's behavior.
# Pure ASCII on purpose (see inspect.ps1).
param(
  [string]$ProcessName = 'VibeHealth',
  [int]$Seconds = 60
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -Namespace VibeHealthQa -Name Net -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("iphlpapi.dll", SetLastError = true)] static extern uint GetExtendedTcpTable(IntPtr table, ref int size, bool sort, int family, int tableClass, uint reserved);
[System.Runtime.InteropServices.DllImport("iphlpapi.dll", SetLastError = true)] static extern uint GetExtendedUdpTable(IntPtr table, ref int size, bool sort, int family, int tableClass, uint reserved);
static string Ip4(uint addr) { byte[] b = System.BitConverter.GetBytes(addr); return b[0] + "." + b[1] + "." + b[2] + "." + b[3]; }
static string Ip6(IntPtr p) { byte[] b = new byte[16]; System.Runtime.InteropServices.Marshal.Copy(p, b, 0, 16); return new System.Net.IPAddress(b).ToString(); }
static int Port(uint raw) { return (int)(((raw & 0xff) << 8) | ((raw >> 8) & 0xff)); }
static bool Wanted(uint[] pids, uint pid) { return System.Array.IndexOf(pids, pid) >= 0; }

// Endpoints of the given processes. Each line: "tcp <local> -> <remote> (STATE) pid N" or "udp <local> pid N".
public static System.Collections.Generic.List<string> Endpoints(uint[] pids) {
  var result = new System.Collections.Generic.List<string>();
  foreach (int family in new int[] { 2, 23 }) {
    int size = 0;
    GetExtendedTcpTable(IntPtr.Zero, ref size, false, family, 5, 0);
    if (size > 0) {
      IntPtr buffer = System.Runtime.InteropServices.Marshal.AllocHGlobal(size);
      try {
        if (GetExtendedTcpTable(buffer, ref size, false, family, 5, 0) == 0) {
          int count = System.Runtime.InteropServices.Marshal.ReadInt32(buffer);
          int rowSize = family == 2 ? 24 : 56;
          for (int i = 0; i < count; i++) {
            IntPtr row = new IntPtr(buffer.ToInt64() + 4 + i * rowSize);
            uint pid = (uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, rowSize - 4);
            if (!Wanted(pids, pid)) continue;
            uint state = (uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, family == 2 ? 0 : 48);
            string local, remote;
            if (family == 2) {
              local = Ip4((uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, 4)) + ":" + Port((uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, 8));
              remote = Ip4((uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, 12)) + ":" + Port((uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, 16));
            } else {
              local = Ip6(row) + ":" + Port((uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, 20));
              remote = Ip6(new IntPtr(row.ToInt64() + 24)) + ":" + Port((uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, 44));
            }
            result.Add("tcp " + local + " -> " + remote + " (state " + state + ") pid " + pid);
          }
        }
      } finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(buffer); }
    }
    size = 0;
    GetExtendedUdpTable(IntPtr.Zero, ref size, false, family, 1, 0);
    if (size > 0) {
      IntPtr buffer = System.Runtime.InteropServices.Marshal.AllocHGlobal(size);
      try {
        if (GetExtendedUdpTable(buffer, ref size, false, family, 1, 0) == 0) {
          int count = System.Runtime.InteropServices.Marshal.ReadInt32(buffer);
          int rowSize = family == 2 ? 12 : 28;
          for (int i = 0; i < count; i++) {
            IntPtr row = new IntPtr(buffer.ToInt64() + 4 + i * rowSize);
            uint pid = (uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, rowSize - 4);
            if (!Wanted(pids, pid)) continue;
            string local = family == 2 ? Ip4((uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, 0)) + ":" + Port((uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, 4))
                                       : Ip6(row) + ":" + Port((uint)System.Runtime.InteropServices.Marshal.ReadInt32(row, 20));
            result.Add("udp " + local + " pid " + pid);
          }
        }
      } finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(buffer); }
    }
  }
  return result;
}
'@

$states = @{ 1 = 'CLOSED'; 2 = 'LISTEN'; 3 = 'SYN_SENT'; 4 = 'SYN_RCVD'; 5 = 'ESTABLISHED'; 6 = 'FIN_WAIT1'; 7 = 'FIN_WAIT2'; 8 = 'CLOSE_WAIT'; 9 = 'CLOSING'; 10 = 'LAST_ACK'; 11 = 'DELETE_TCB'; 12 = 'TIME_WAIT' }
$seen = @{}
$all = New-Object 'System.Collections.Generic.HashSet[uint32]'
$samples = 0
$clock = [System.Diagnostics.Stopwatch]::StartNew()
while ($clock.Elapsed.TotalSeconds -lt $Seconds) {
  # A process object without threads has ended; it is not a running process.
  $live = @([System.Diagnostics.Process]::GetProcessesByName($ProcessName) | Where-Object { $_.Threads.Count -gt 0 })
  $ids = [uint32[]]@($live | ForEach-Object { [uint32]$_.Id })
  foreach ($id in $ids) { [void]$all.Add($id) }
  $samples++
  if ($ids.Length -gt 0) {
    foreach ($line in [VibeHealthQa.Net]::Endpoints($ids)) {
      if ($line -match '\(state (\d+)\)') { $line = $line -replace "\(state \d+\)", ('(' + $states[[int]$Matches[1]] + ')') }
      $seen[$line] = [int]$seen[$line] + 1
    }
  }
  Start-Sleep -Milliseconds 100
}

$endpoints = @()
foreach ($k in $seen.Keys) { $endpoints += @{ endpoint = $k; samples = $seen[$k] } }

[ordered]@{
  processName = $ProcessName
  observedSeconds = [int][math]::Round($clock.Elapsed.TotalSeconds)
  samples = $samples
  processesSeen = @($all | Sort-Object)
  endpoints = @($endpoints | Sort-Object { $_.endpoint })
} | ConvertTo-Json -Depth 5
