param([Parameter(Mandatory)][int]$GitroomPid)

$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class GitroomDiffPosition {
    const int Style = -16;
    const int ChildStyle = 0x40000000;
    const uint Root = 2;
    const uint KeepZOrder = 4;
    const uint NoActivate = 0x10;

    [StructLayout(LayoutKind.Sequential)]
    public struct Rect {
        public int Left, Top, Right, Bottom;
        public int Width { get { return Right - Left; } }
        public int Height { get { return Bottom - Top; } }
    }

    delegate bool WindowVisitor(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(WindowVisitor visitor, IntPtr data);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int capacity);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect bounds);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int kind);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, uint kind);
    [DllImport("user32.dll", SetLastError = true)] static extern bool SetWindowPos(IntPtr window, IntPtr after,
        int left, int top, int width, int height, uint flags);

    public static IntPtr Find(int expectedPid, string title, bool matchPrefix) {
        var found = IntPtr.Zero;
        EnumWindows(delegate(IntPtr window, IntPtr data) {
            uint pid;
            GetWindowThreadProcessId(window, out pid);
            if (pid != expectedPid) return true;
            var buffer = new StringBuilder(256);
            GetWindowText(window, buffer, buffer.Capacity);
            var text = buffer.ToString();
            var matches = matchPrefix ? text.StartsWith(title, StringComparison.Ordinal) : text == title;
            if (!matches) return true;
            found = window;
            return false;
        }, IntPtr.Zero);
        return found;
    }

    public static bool TopLevel(IntPtr window) {
        return GetAncestor(window, Root) == window && (GetWindowLong(window, Style) & ChildStyle) == 0;
    }

    public static Rect Bounds(IntPtr window) {
        Rect bounds;
        if (!GetWindowRect(window, out bounds)) throw new InvalidOperationException("Window bounds unavailable");
        return bounds;
    }

    public static void Place(IntPtr window, int left, int top, int width, int height) {
        if (!SetWindowPos(window, IntPtr.Zero, left, top, width, height, KeepZOrder | NoActivate)) {
            throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        }
    }
}
'@

$main = [GitroomDiffPosition]::Find($GitroomPid, 'Gitroom', $false)
$diff = [GitroomDiffPosition]::Find($GitroomPid, 'Diff', $true)
if ($main -eq [IntPtr]::Zero -or $diff -eq [IntPtr]::Zero -or $main -eq $diff -or ![GitroomDiffPosition]::TopLevel($diff)) {
    throw 'Diff must be a separate top-level Windows window.'
}
$mainBounds = [GitroomDiffPosition]::Bounds($main)
$diffBounds = [GitroomDiffPosition]::Bounds($diff)
$testMainWidth = 640
$separation = 24
[GitroomDiffPosition]::Place($main, $mainBounds.Left, $mainBounds.Top, $testMainWidth, $mainBounds.Height)
$narrowMain = [GitroomDiffPosition]::Bounds($main)
[GitroomDiffPosition]::Place($diff, ($narrowMain.Right + $separation), $narrowMain.Top, $diffBounds.Width, $diffBounds.Height)
$outside = [GitroomDiffPosition]::Bounds($diff)
[GitroomDiffPosition]::Place($main, $mainBounds.Left, $mainBounds.Top, $mainBounds.Width, $mainBounds.Height)
[GitroomDiffPosition]::Place($diff, $diffBounds.Left, $diffBounds.Top, $diffBounds.Width, $diffBounds.Height)
if ($outside.Left -lt $narrowMain.Right) { throw 'Diff could not be placed outside the main window.' }
Write-Output "PASS native Diff is a top-level window at x=$($outside.Left), beyond the main window's right edge x=$($narrowMain.Right)"
