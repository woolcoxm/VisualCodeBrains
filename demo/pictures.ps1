# Takes a picture of the VS Code window at each pause of the scripted lesson (demo/run.ts)
# and tells the lesson to go on. Only that one window is captured, nothing else on screen.
# Run it in a second terminal while `npm run demo` is running:
#
#   powershell -ExecutionPolicy Bypass -File demo/pictures.ps1
#
# The pictures end up in build/demo/shot-<n>.png. When a picture is asked for with
# "KEYS=..." at the end of its line, the pointer is clicked into the right-hand half of the
# window first and those keys are pressed, so that what runs there is shown being played.
param([int]$TimeoutSeconds = 3600)

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Window {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr handle, out RECT rect);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr handle);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, int dx, int dy, uint data, UIntPtr extra);
}
"@
[Window]::SetProcessDPIAware() | Out-Null

$root = Join-Path $PSScriptRoot '..'
$result = Join-Path $root 'build\demo-result.txt'
$out = Join-Path $root 'build\demo'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)

function Click([int]$X, [int]$Y) {
  [Window]::SetCursorPos($X, $Y) | Out-Null
  Start-Sleep -Milliseconds 150
  [Window]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  [Window]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
}

function Save-Window([string]$File, [string]$Keys) {
  $target = Get-Process Code -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowTitle -like '*Extension Development Host*' } |
    Select-Object -First 1
  if (-not $target) { return $false }
  [Window]::SetForegroundWindow($target.MainWindowHandle) | Out-Null
  Start-Sleep -Milliseconds 1500
  $rect = New-Object Window+RECT
  [Window]::GetWindowRect($target.MainWindowHandle, [ref]$rect) | Out-Null
  $width = $rect.Right - $rect.Left
  $height = $rect.Bottom - $rect.Top
  # With a fresh profile, VS Code can put its own "sign in to Copilot" box over everything. Escape closes it.
  [System.Windows.Forms.SendKeys]::SendWait("{ESC}")
  Start-Sleep -Milliseconds 800
  # Newer builds put up a "Welcome to VS Code" box instead, which Escape leaves alone. It sits in the
  # middle of the window and is known by its blue sign-in button, whose white words can be where a single
  # look lands; so several points across the button are looked at. Its own cross closes it.
  $probe = New-Object System.Drawing.Bitmap 1, 1
  $graphics = [System.Drawing.Graphics]::FromImage($probe)
  $blue = 0
  foreach ($across in @(0.465, 0.48, 0.495, 0.51, 0.525, 0.54, 0.555)) {
    foreach ($down in @(0.475, 0.483, 0.49, 0.497, 0.505)) {
      $graphics.CopyFromScreen($rect.Left + [int]($width * $across), $rect.Top + [int]($height * $down), 0, 0, $probe.Size)
      $pixel = $probe.GetPixel(0, 0)
      if ($pixel.B -gt 150 -and $pixel.R -lt 60) { $blue += 1 }
    }
  }
  $graphics.Dispose()
  $probe.Dispose()
  if ($blue -ge 4) {
    Click ($rect.Left + [int]($width * 0.7315)) ($rect.Top + [int]($height * 0.2676))
    Start-Sleep -Milliseconds 1200
  }
  if ($Keys) {
    # One click in the middle of the right-hand half, where what was made is running, puts it in
    # line for the keys; they are then pressed one at a time.
    Click ([int]($width * 0.75) + $rect.Left) ([int]($height / 2) + $rect.Top)
    Start-Sleep -Milliseconds 350
    foreach ($key in ($Keys -split ' ')) {
      [System.Windows.Forms.SendKeys]::SendWait($key)
      Start-Sleep -Milliseconds 400
    }
    Start-Sleep -Milliseconds 600
    # The pointer is put back over the Brain panel, where nothing changes because it is there.
    [Window]::SetCursorPos($rect.Left + 120, $rect.Top + 60) | Out-Null
    Start-Sleep -Milliseconds 400
  }
  $bitmap = New-Object System.Drawing.Bitmap $width, $height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size)
  $bitmap.Save($File, [System.Drawing.Imaging.ImageFormat]::Png)
  $graphics.Dispose()
  $bitmap.Dispose()
  return $true
}

Write-Output 'Waiting for the lesson to ask for its first picture...'
while ((Get-Date) -lt $deadline) {
  if (Test-Path $result) {
    # Only what the run in hand has written counts: the notes of the run before are still there until it starts.
    $written = @(Get-Content $result -ErrorAction SilentlyContinue)
    $last = -1
    for ($i = 0; $i -lt $written.Count; $i++) { if ($written[$i] -match '^STARTED') { $last = $i } }
    if ($last -ge 0) { $written = $written[$last..($written.Count - 1)] }
    $tail = $written | Select-Object -Last 8
    $line = $tail | Select-Object -Last 1
    if ($line -match '^SHOT (\d+) (.*)$') {
      $number = $Matches[1]
      $done = Join-Path $out "shot-$number.done"
      $file = Join-Path $out "shot-$number.png"
      $keys = if ($line -match ' KEYS=(.*)$') { $Matches[1].Trim() } else { '' }
      if (-not (Test-Path $done)) {
        if (Save-Window $file $keys) {
          New-Item -ItemType File -Force -Path $done | Out-Null
          Write-Output "Picture $number taken: $($Matches[2])"
        }
      }
    }
    # A failure ends with lines saying where it happened, so the end is looked for over the last lines.
    $ended = $tail | Where-Object { $_ -match '^(DONE|FAILED)' } | Select-Object -First 1
    if ($ended) {
      New-Item -ItemType File -Force -Path (Join-Path $out 'finish') | Out-Null
      Write-Output "The lesson is finished: $ended"
      exit 0
    }
  }
  Start-Sleep -Milliseconds 500
}
Write-Output 'Gave up waiting for the lesson.'
exit 1
