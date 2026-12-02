param([string]$ExpectedFolder, [string]$ExistingWindows)

$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject Shell.Application
if (!$ExpectedFolder) {
    # Protect any Explorer windows that were already open before the UI action.
    (@($shell.Windows()) | ForEach-Object { [string]$_.HWND }) -join ','
    return
}

$expected = (Resolve-Path -LiteralPath $ExpectedFolder).Path
$existing = $ExistingWindows -split ','
$clock = [Diagnostics.Stopwatch]::StartNew()
while ($clock.Elapsed.TotalSeconds -lt 15) {
    $windows = @($shell.Windows())
    foreach ($window in $windows) {
        try { $folder = $window.Document.Folder.Self.Path } catch { continue }
        if ($folder -ne $expected) { continue }
        $handle = [string]$window.HWND
        $tabs = @($windows | Where-Object { [string]$_.HWND -eq $handle })
        if ($handle -notin $existing -and $tabs.Count -eq 1) { $window.Quit() }
        return
    }
    Start-Sleep -Milliseconds 100
}
throw "File Explorer did not open the repository root '$expected'."
