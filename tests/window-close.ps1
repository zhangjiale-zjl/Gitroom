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
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = ''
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
    # Title-bar X and Alt+F4 send SC_CLOSE to the top-level window.
    [GitroomTestWindow]::Post($mainWindow, 0x0112, 0xF060, 0)
}

function Wait-Visible([bool]$visible) {
    $null = Wait-Value "main window visible=$visible" {
        !$client.HasExited -and ([GitroomTestWindow]::IsWindowVisible($mainWindow) -eq $visible)
    }
}

function Invoke-Control([IntPtr]$handle, [string]$label) {
    $root = [Windows.Automation.AutomationElement]::FromHandle($handle)
    $condition = New-Object Windows.Automation.PropertyCondition(
        [Windows.Automation.AutomationElement]::NameProperty, $label)
    $null = Wait-Value "control '$label'" { $root.FindFirst([Windows.Automation.TreeScope]::Descendants, $condition) }
    $details = foreach ($element in $root.FindAll([Windows.Automation.TreeScope]::Descendants, $condition)) {
        $invoke = $null
        if ($element.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$invoke)) {
            $invoke.Invoke()
            return
        }
        $command = [regex]::Match($element.Current.AutomationId, '^CommandButton_(\d+)$')
        if ($command.Success) {
            # Common Controls v6 also exposes task-dialog buttons as windowless panes.
            [GitroomTestWindow]::Post($handle, 0x0466, [int]$command.Groups[1].Value, 0)
            return
        }
        if ($element.Current.ControlType -eq [Windows.Automation.ControlType]::Button -and $element.Current.NativeWindowHandle) {
            [GitroomTestWindow]::Post([IntPtr]$element.Current.NativeWindowHandle, 0x00F5, 0, 0)
            return
        }
        $element.Current.ControlType.ProgrammaticName + ' ' + $element.Current.ClassName + ' ' + $element.Current.AutomationId
    }
    throw "No actionable control named '$label': $details"
}

function Choose-Close([string]$choice) {
    Invoke-Control (Wait-Window '#32770' 'Close Gitroom') $choice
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

function Wait-Exit {
    if (!$client.WaitForExit(15000)) { throw 'Gitroom did not exit' }
    if ($client.ExitCode -ne 0) { throw "Gitroom exited with code $($client.ExitCode)" }
    $client.Dispose()
    $script:client = $null
}

function Check-Preference([string]$expected) {
    $null = Wait-Value "saved close preference '$expected'" {
        (Test-Path -LiteralPath $preference) -and ((Get-Content -Raw -LiteralPath $preference | ConvertFrom-Json) -eq $expected)
    }
}

try {
    Start-Client
    Close-Main
    $null = Wait-Window '#32770' 'Close Gitroom'
    Close-Main
    Choose-Close 'Cancel'
    $null = Wait-Value 'cancelled close dialog' { [GitroomTestWindow]::Find($client.Id, '#32770', 'Close Gitroom') -eq [IntPtr]::Zero }
    Wait-Visible $true
    if (Test-Path -LiteralPath $preference) { throw 'Cancel unexpectedly saved a preference' }
    Close-Main
    Choose-Close 'Run in background'
    Wait-Visible $false
    Check-Preference 'background'
    Tray-Click 0x0202
    Wait-Visible $true
    Close-Main
    Wait-Visible $false
    Tray-Command 'Quit Gitroom'
    Wait-Exit
    Check-Preference 'background'

    Start-Client
    Close-Main
    Wait-Visible $false
    Tray-Command 'Open Gitroom'
    Wait-Visible $true
    Tray-Command 'Ask on next close'
    Check-Preference 'ask'
    Close-Main
    Choose-Close 'Quit Gitroom'
    Wait-Exit
    Check-Preference 'quit'

    Start-Client
    Close-Main
    Wait-Exit
    Write-Output 'PASS Windows close prompt, cancellation, tray restore and quit, reset and remembered behavior across restarts'
} finally {
    if ($client) {
        if (!$client.HasExited) { $client.Kill(); $client.WaitForExit() }
        $client.Dispose()
    }
}
