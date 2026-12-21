param([Parameter(Mandatory)][string]$Executable)

$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;

public static class GitroomIcon {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern uint PrivateExtractIcons(string file, int index, int width, int height,
        out IntPtr icon, out uint id, uint count, uint flags);
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr icon);

    public static Bitmap Read(string file, int size) {
        IntPtr handle;
        uint id;
        if (PrivateExtractIcons(file, 0, size, size, out handle, out id, 1, 0) != 1 ||
            handle == IntPtr.Zero) throw new InvalidOperationException("Missing icon in " + file);
        using (var icon = Icon.FromHandle(handle)) {
            var pixels = icon.ToBitmap();
            DestroyIcon(handle);
            return pixels;
        }
    }

    public static bool Matches(string source, string executable, int size) {
        using (var expected = Read(source, size))
        using (var actual = Read(executable, size)) {
            if (expected.Size != new Size(size, size) || actual.Size != expected.Size) return false;
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++)
                    if (actual.GetPixel(x, y) != expected.GetPixel(x, y)) return false;
            return true;
        }
    }
}
'@

$source = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\src-tauri\icons\icon.ico')).Path
$binary = (Resolve-Path -LiteralPath $Executable).Path
$sizes = 16, 20, 24, 32, 48, 64, 128, 256
foreach ($size in $sizes) {
    if (![GitroomIcon]::Matches($source, $binary, $size)) {
        throw "Windows icon at ${size}px differs from icon.ico in $binary"
    }
}
Write-Output "PASS Windows executable icon matches icon.ico at $($sizes -join ', ') px"
