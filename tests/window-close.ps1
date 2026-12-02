param(
    [Parameter(Mandatory)][string]$Executable,
    [Parameter(Mandatory)][string]$TestDirectory
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class GitroomTestWindow {
    delegate bool EnumProc(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr data);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder text, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int size);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int left, top, right, bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct Point { public int x, y; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hwnd);

    public static Point FrameInsets(IntPtr hwnd) {
        Rect frame;
        var origin = new Point();
        if (!GetWindowRect(hwnd, out frame) || !ClientToScreen(hwnd, ref origin)) throw new Exception("Window bounds unavailable");
        return new Point { x = origin.x - frame.left, y = origin.y - frame.top };
    }
    [DllImport("user32.dll", SetLastError = true)] static extern bool PostMessage(IntPtr hwnd, uint message, IntPtr wparam, IntPtr lparam);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hwnd, uint message, IntPtr wparam, IntPtr lparam);
    [DllImport("user32.dll")] static extern int GetMenuItemCount(IntPtr menu);
    [DllImport("user32.dll")] static extern uint GetMenuItemID(IntPtr menu, int position);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetMenuString(IntPtr menu, uint position, StringBuilder text, int size, uint flags);
    [StructLayout(LayoutKind.Sequential)]
    struct MenuBarInfo {
        public uint size;
        public int left, top, right, bottom;
        public IntPtr menu, window;
        public uint flags;
    }
    [DllImport("user32.dll")] static extern bool GetMenuBarInfo(IntPtr hwnd, int objectId, int itemId, ref MenuBarInfo info);

    public static IntPtr Find(int processId, string className, string title) {
        IntPtr found = IntPtr.Zero;
        EnumWindows(delegate(IntPtr hwnd, IntPtr unused) {
            uint owner;
            GetWindowThreadProcessId(hwnd, out owner);
            if (owner != processId) return true;
            var text = new StringBuilder(256);
            GetClassName(hwnd, text, text.Capacity);
            if (className.Length != 0 && text.ToString() != className) return true;
            if (className == "#32768" && !IsWindowVisible(hwnd)) return true;
            GetWindowText(hwnd, text, text.Capacity);
            if (title.Length != 0 && text.ToString() != title) return true;
            found = hwnd;
            return false;
        }, IntPtr.Zero);
        return found;
    }

    public static void Post(IntPtr hwnd, uint message, int wparam, int lparam) {
        if (!PostMessage(hwnd, message, (IntPtr)wparam, (IntPtr)lparam))
            throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    }

    public static string LastMenu;
    public static bool ChooseMenuItem(IntPtr popup, IntPtr owner, string label) {
        var info = new MenuBarInfo { size = (uint)Marshal.SizeOf(typeof(MenuBarInfo)) };
        var menu = GetMenuBarInfo(popup, -4, 0, ref info) ? info.menu : IntPtr.Zero; // OBJID_CLIENT
        if (menu == IntPtr.Zero) menu = SendMessage(popup, 0x01E1, IntPtr.Zero, IntPtr.Zero);
        LastMenu = "popup=" + popup + " visible=" + IsWindowVisible(popup) + " menu=" + menu + " count=" + GetMenuItemCount(menu);
        for (int index = 0; index < GetMenuItemCount(menu); index++) {
            var text = new StringBuilder(256);
            GetMenuString(menu, (uint)index, text, text.Capacity, 0x400); // MF_BYPOSITION
            LastMenu += " [" + text + "]";
            if (text.ToString().Replace("&", "").Split('\t')[0] != label) continue;
            int command = (int)GetMenuItemID(menu, index);
            SendMessage(owner, 0x001F, IntPtr.Zero, IntPtr.Zero); // WM_CANCELMODE
            Post(owner, 0x0111, command, 0); // WM_COMMAND
            return true;
        }
        return false;
    }
}
'@

$exe = (Resolve-Path -LiteralPath $Executable).Path
if (Test-Path -LiteralPath $TestDirectory) { throw 'The close test needs a fresh profile.' }
$env:GITROOM_DATA_DIR = [IO.Path]::GetFullPath((Join-Path $TestDirectory 'appdata'))
$env:WEBVIEW2_USER_DATA_FOLDER = [IO.Path]::GetFullPath((Join-Path $TestDirectory 'webview'))
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--force-renderer-accessibility'
$preference = Join-Path $env:GITROOM_DATA_DIR 'window-close.json'
$client = $null

function Wait-Value([string]$description, [scriptblock]$probe) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while ($clock.Elapsed.TotalSeconds -lt 15) {
        $value = & $probe
        if ($value) { return $value }
        Start-Sleep -Milliseconds 75
    }
    throw "Timed out waiting for $description"
}

function Wait-Window([string]$className, [string]$title) {
    Wait-Value "window '$className' '$title'" {
        $handle = [GitroomTestWindow]::Find($client.Id, $className, $title)
        if ($handle -ne [IntPtr]::Zero) { $handle }
    }
}

function Start-Client {
    $start = New-Object Diagnostics.ProcessStartInfo
    $start.FileName = $exe
    $start.WorkingDirectory = [IO.Path]::GetDirectoryName($exe)
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $script:client = [Diagnostics.Process]::Start($start)
    $script:mainWindow = Wait-Window '' 'Gitroom'
    $script:trayWindow = Wait-Window 'tray_icon_app' ''
}

function Close-Main {
    # Exercise the system close request (Alt+F4) independently of the app's caption button.
    $null = Wait-Value 'enabled, visible title bar' {
        [GitroomTestWindow]::IsWindowVisible($mainWindow) -and [GitroomTestWindow]::IsWindowEnabled($mainWindow)
    }
    [GitroomTestWindow]::Post($mainWindow, 0x0112, 0xF060, 0)
}

function Wait-Visible([bool]$visible) {
    $step = $MyInvocation.ScriptLineNumber
    $null = Wait-Value "main window visible=$visible at test line $step" {
        !$client.HasExited -and ([GitroomTestWindow]::IsWindowVisible($mainWindow) -eq $visible)
    }
}

$radio = [Windows.Automation.ControlType]::RadioButton
$checkbox = [Windows.Automation.ControlType]::CheckBox
$button = [Windows.Automation.ControlType]::Button
$rememberLabel = 'Use this choice by default'

function Find-Control([string]$label, [Windows.Automation.ControlType]$type) {
    $root = [Windows.Automation.AutomationElement]::FromHandle($mainWindow)
    $name = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, $label)
    $role = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, $type)
    $root.FindFirst([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.AndCondition]::new($name, $role))
}

function Get-Pattern([string]$label, [Windows.Automation.ControlType]$type, [Windows.Automation.AutomationPattern]$pattern) {
    $element = Wait-Value "control '$label'" { Find-Control $label $type }
    $element.GetCurrentPattern($pattern)
}

function Press-Button([string]$label) {
    (Get-Pattern $label $button ([Windows.Automation.InvokePattern]::Pattern)).Invoke()
}

function Choose-Action([string]$label) {
    (Get-Pattern $label $radio ([Windows.Automation.SelectionItemPattern]::Pattern)).Select()
}

function Toggle-Remember {
    (Get-Pattern $rememberLabel $checkbox ([Windows.Automation.TogglePattern]::Pattern)).Toggle()
}

function Check-Dialog([string]$action, [bool]$remember) {
    if (!(Get-Pattern $action $radio ([Windows.Automation.SelectionItemPattern]::Pattern)).Current.IsSelected) {
        throw "Expected selected action '$action'"
    }
    $state = (Get-Pattern $rememberLabel $checkbox ([Windows.Automation.TogglePattern]::Pattern)).Current.ToggleState
    if (($state -eq [Windows.Automation.ToggleState]::On) -ne $remember) { throw "Expected remember=$remember" }
}

function Wait-DialogClosed {
    $null = Wait-Value 'close dialog dismissed' { !(Find-Control $rememberLabel $checkbox) }
}

function Wait-Launcher {
    $null = Wait-Value 'interactive repository launcher' {
        $open = Find-Control ('Choose directory' + [char]0x2026) $button
        $open -and $open.Current.IsEnabled -and !$open.Current.IsOffscreen
    }
}

function Tray-Click([int]$mouseMessage) {
    # tray-icon 0.25 registers 6002 as its Shell_NotifyIcon callback. Target only our test PID.
    [GitroomTestWindow]::Post($trayWindow, 6002, 0, $mouseMessage)
}

function Tray-Command([string]$label) {
    Tray-Click 0x0205
    try {
        $null = Wait-Value "tray menu item '$label'" {
            $popup = [GitroomTestWindow]::Find($client.Id, '#32768', '')
            $popup -ne [IntPtr]::Zero -and [GitroomTestWindow]::ChooseMenuItem($popup, $trayWindow, $label)
        }
    } catch { throw "$_ ($([GitroomTestWindow]::LastMenu))" }
}

function Wait-Exit([string]$source) {
    if (!$client.WaitForExit(15000)) { throw "Gitroom did not exit after $source" }
    if ($client.ExitCode -ne 0) { throw "Gitroom exited with code $($client.ExitCode)" }
    $client.Dispose()
    $script:client = $null
}

function Check-Preference([string]$action, [bool]$remember) {
    $null = Wait-Value "saved close preference '$action', remember=$remember" {
        if (Test-Path -LiteralPath $preference) {
            $saved = Get-Content -Raw -LiteralPath $preference | ConvertFrom-Json
            $saved.action -eq $action -and $saved.remember -eq $remember
        }
    }
}

function Check-RestoredFrame {
    $insets = [GitroomTestWindow]::FrameInsets($mainWindow)
    $maxTop = [Math]::Ceiling([GitroomTestWindow]::GetDpiForWindow($mainWindow) / 96.0)
    # The native shadow uses a side resize margin. Only the thin system border sits above the toolbar.
    if ($insets.x -le 0 -or $insets.y -lt 0 -or $insets.y -gt $maxTop) {
        throw "Unexpected restored frame insets: left=$($insets.x), top=$($insets.y)"
    }
}

try {
    Start-Client
    Close-Main
    Check-Dialog 'Run in background' $true
    Close-Main
    Press-Button 'Cancel'
    Wait-DialogClosed
    Wait-Visible $true
    if (Test-Path -LiteralPath $preference) { throw 'Cancel unexpectedly saved a preference' }
    Wait-Launcher
    Check-RestoredFrame
    Press-Button 'Maximize window'
    $null = Wait-Value 'maximized native window' { [GitroomTestWindow]::IsZoomed($mainWindow) }
    Press-Button 'Restore window'
    $null = Wait-Value 'restored native window' { ![GitroomTestWindow]::IsZoomed($mainWindow) }
    Check-RestoredFrame
    Press-Button 'Minimize window'
    $null = Wait-Value 'minimized native window' { [GitroomTestWindow]::IsIconic($mainWindow) }
    Tray-Click 0x0202
    $null = Wait-Value 'restored from minimized' { ![GitroomTestWindow]::IsIconic($mainWindow) }
    Wait-Launcher
    Write-Output 'PASS integrated title bar and native shadow frame on launch and restore, maximize and minimize'
    Press-Button 'Close window'
    Press-Button 'Hide to tray'
    Wait-Visible $false
    Check-Preference 'background' $true
    Tray-Click 0x0202
    Wait-Visible $true
    Wait-DialogClosed
    Wait-Launcher
    Press-Button 'Close window'
    Wait-Visible $false
    Tray-Command 'Quit Gitroom'
    Wait-Exit 'tray Quit Gitroom'
    Check-Preference 'background' $true
    Write-Output 'PASS first close, cancel, hide, restore and close directly to tray'

    Start-Client
    Wait-Launcher
    Close-Main
    Wait-Visible $false
    Tray-Command 'Open Gitroom'
    Wait-Visible $true
    Wait-Launcher
    Close-Main
    Wait-Visible $false
    Tray-Command ('Settings' + [char]0x2026)
    Wait-Visible $true
    Press-Button 'System Settings'
    Check-Dialog 'Run in background' $true
    Choose-Action 'Quit Gitroom'
    Toggle-Remember
    Press-Button 'Apply'
    Check-Preference 'quit' $false
    Close-Main
    Check-Dialog 'Quit Gitroom' $false
    Press-Button 'OK'
    Wait-DialogClosed
    Wait-Visible $true
    Check-Preference 'quit' $false
    Wait-Launcher
    Close-Main
    Check-Dialog 'Quit Gitroom' $false
    Press-Button 'Quit Gitroom'
    Wait-Exit 'confirming a one-time quit'
    Write-Output 'PASS background across restart and changing the close action from the tray'

    Start-Client
    Wait-Launcher
    Close-Main
    Check-Dialog 'Quit Gitroom' $false
    Toggle-Remember
    Press-Button 'Quit Gitroom'
    Wait-Exit 'confirming quit as the default'
    Check-Preference 'quit' $true

    Start-Client
    Wait-Launcher
    Press-Button 'Close window'
    Wait-Exit 'integrated close button with saved quit'
    Write-Output 'PASS Windows title-bar close, cancellation, tray settings, both saved actions and asking again across restarts'
} finally {
    if ($client) {
        if (!$client.HasExited) { $client.Kill(); $client.WaitForExit() }
        $client.Dispose()
    }
}
