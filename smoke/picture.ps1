# Takes a picture of the VS Code window that the check (smoke/run.ts) runs in, and of
# nothing else on screen. It is only asked for when the check is started with
# BRAIN_PICTURES=1: the window is brought to the front for a moment, which would be in
# the way on every run.
#   powershell -NoProfile -ExecutionPolicy Bypass -File smoke/picture.ps1 <out.png>
param([string]$Out)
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
$target = Get-Process Code -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowTitle -like '*Extension Development Host*' } |
  Select-Object -First 1
if (-not $target) { Write-Output 'no window'; exit 1 }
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
# middle of the window and is known by its blue sign-in button; its own cross closes it.
$probe = New-Object System.Drawing.Bitmap 1, 1
$graphics = [System.Drawing.Graphics]::FromImage($probe)
# Several points across the button: its white words can be where a single look lands.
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
  [Window]::SetCursorPos($rect.Left + [int]($width * 0.7315), $rect.Top + [int]($height * 0.2676)) | Out-Null
  Start-Sleep -Milliseconds 150
  [Window]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  [Window]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 1200
}
# The pointer is put back over the top corner of the window, where nothing changes because it is there.
[Window]::SetCursorPos($rect.Left + 120, $rect.Top + 40) | Out-Null
Start-Sleep -Milliseconds 500
$bitmap = New-Object System.Drawing.Bitmap $width, $height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size)
$bitmap.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bitmap.Dispose()
Write-Output 'taken'
