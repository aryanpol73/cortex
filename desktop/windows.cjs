// The renderer never supplies PowerShell code, process arguments or executable paths.
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const path = require('node:path')
const fs = require('node:fs/promises')
const { check, fingerprint } = require('./files.cjs')
const { id } = require('./store.cjs')
const run = promisify(execFile)
const ps = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Collections.Generic;
public static class CortexWindow {
  private delegate bool Visitor(IntPtr hwnd, IntPtr state);
  [DllImport("user32.dll")] private static extern bool EnumWindows(Visitor cb, IntPtr state);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr hwnd, uint command);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
  public static Dictionary<int,IntPtr> MainWindows() {
    var found = new Dictionary<int,IntPtr>();
    EnumWindows(delegate(IntPtr hwnd, IntPtr ignored) {
      // GW_OWNER = 4. Ignore owned utility windows and hidden renderer surfaces.
      if (!IsWindowVisible(hwnd) || GetWindow(hwnd, 4) != IntPtr.Zero) return true;
      uint processId;
      GetWindowThreadProcessId(hwnd, out processId);
      Rect r;
      if (GetWindowRect(hwnd, out r) && r.Right-r.Left >= 100 && r.Bottom-r.Top >= 80
          && !found.ContainsKey((int)processId)) found.Add((int)processId, hwnd);
      return true;
    }, IntPtr.Zero);
    return found;
  }
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int height,uint flags);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
}
'@
$payload = ConvertFrom-Json -InputObject $env:CORTEX_WINDOW_PAYLOAD
function VisibleApps {
  $handles = [CortexWindow]::MainWindows()
  $currentSession = [Diagnostics.Process]::GetCurrentProcess().SessionId
  foreach ($key in $handles.Keys) {
    if ($key -eq $payload.self) {continue}
    $app = Get-Process -Id $key -ErrorAction SilentlyContinue
    if (!$app -or $app.SessionId -ne $currentSession) {continue}
    if ($app.Name -in @('ApplicationFrameHost','ShellExperienceHost','StartMenuExperienceHost','SearchHost','SystemSettings','explorer','TextInputHost')) {continue}
    try { $location = $app.Path } catch {continue}
    if ($location) { [PSCustomObject]@{Path=$location; MainWindowHandle=$handles[$key]} }
  }
}
if ($payload.action -eq 'list') {
  $rows = @(foreach ($p in VisibleApps) {
    $r = [CortexWindow+Rect]::new()
    $h = $p.MainWindowHandle
    if ([CortexWindow]::IsIconic($h)) {continue}
    if ([CortexWindow]::GetWindowRect($h, [ref]$r)) {
      [PSCustomObject]@{path=$p.Path; x=$r.Left; y=$r.Top; width=$r.Right-$r.Left; height=$r.Bottom-$r.Top; maximized=[CortexWindow]::IsZoomed($h)}
    }
  })
  ConvertTo-Json -InputObject $rows -Compress
} else {
  Add-Type -AssemblyName System.Windows.Forms
  $b = $payload.bounds
  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    $proc = VisibleApps | Where-Object { $_.Path -eq $payload.path } | Select-Object -First 1
    if ($proc) {
      $hwnd = $proc.MainWindowHandle
      $area = [System.Windows.Forms.Screen]::FromPoint([Drawing.Point]::new($b.x,$b.y)).WorkingArea
      $w = [Math]::Min([int]$b.width, $area.Width)
      $h = [Math]::Min([int]$b.height, $area.Height)
      $x = [Math]::Max($area.Left, [Math]::Min([int]$b.x, $area.Right-$w))
      $y = [Math]::Max($area.Top, [Math]::Min([int]$b.y, $area.Bottom-$h))
      [void][CortexWindow]::ShowWindowAsync($hwnd, 9)
      Start-Sleep -Milliseconds 100
      $ok = [CortexWindow]::SetWindowPos($hwnd,[IntPtr]::Zero,$x,$y,$w,$h,0x4014)
      if ($b.maximized) { [void][CortexWindow]::ShowWindowAsync($hwnd, 3) }
      if ($ok) { 'true'; exit }
    }
    Start-Sleep -Milliseconds 300
  }
  'false'
}
`
async function windows(payload) {
  const exe = path.join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  )
  const { stdout } = await run(exe, ['-NoProfile', '-NonInteractive', '-Command', ps], {
    env: { ...process.env, CORTEX_WINDOW_PAYLOAD: JSON.stringify({ ...payload, self: process.pid }) },
    windowsHide: true,
    timeout: 13500,
    maxBuffer: 1024 * 512,
  })
  return JSON.parse(stdout.trim())
}
async function application(selected, bounds) {
  const target = await fs.realpath(selected)
  const stat = await fs.lstat(target)
  const extension = path.extname(target).toLowerCase()
  if (process.platform === 'darwin')
    check(stat.isDirectory() && extension === '.app', 'Choose an application bundle.')
  else {
    check(stat.isFile(), 'Choose an executable file.')
    if (process.platform === 'win32')
      check(extension === '.exe' && !target.startsWith('\\\\'), 'Choose a local .exe file.')
    else check(stat.mode & 0o111, 'Choose an executable application.')
  }
  return {
    id: id(),
    type: 'app',
    name: path.basename(target, path.extname(target)) || path.basename(target),
    target,
    stamp: fingerprint(stat),
    bounds,
  }
}
async function capture() {
  if (process.platform !== 'win32') return []
  const rows = await windows({ action: 'list' }).catch(() => {
    throw new Error('Could not read windows. You can still add apps manually.')
  })
  const apps = []
  for (const { path: target, ...bounds } of rows) {
    try {
      if (bounds.width < 100 || bounds.height < 80 || apps.some((a) => a.target === target)) continue
      const item = await application(target, bounds)
      if (item.target !== process.execPath) apps.push(item)
    } catch {
      /* inaccessible or protected system process */
    }
  }
  return apps
}
async function place(item) {
  if (!item.bounds || process.platform !== 'win32') return true
  return windows({ action: 'place', path: item.target, bounds: item.bounds }).catch(() => false)
}
module.exports = { application, capture, place }
