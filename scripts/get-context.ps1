[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class ActiveWinHelper {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);

    [DllImport("user32.dll")]
    public static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    public static List<Tuple<uint, string>> GetTopWindows() {
        var result = new List<Tuple<uint, string>>();
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;
            int len = GetWindowTextLength(hWnd);
            if (len <= 0) return true;
            var sb = new StringBuilder(len + 1);
            GetWindowText(hWnd, sb, sb.Capacity);
            string title = sb.ToString().Trim();
            if (string.IsNullOrEmpty(title)) return true;
            uint pid = 0;
            GetWindowThreadProcessId(hWnd, out pid);
            if (pid > 0) result.Add(Tuple.Create(pid, title));
            return result.Count < 16;
        }, IntPtr.Zero);
        return result;
    }
}
"@

try {
    $ignoredProcs = @('electron', 'emoticon-pet', 'emoticon pet', 'applicationframehost', 'textinputhost', 'shellexperiencehost', 'startmenuexperiencehost', 'searchhost')
    $ignoredTitles = @('Program Manager', 'Windows 输入体验', 'Microsoft Text Input Application', 'emoticon pet')
    $wins = [ActiveWinHelper]::GetTopWindows()
    foreach ($w in $wins) {
        $procName = ""
        try {
            $proc = Get-Process -Id $w.Item1 -ErrorAction Stop
            $procName = $proc.ProcessName
        } catch { continue }
        if ($ignoredProcs -contains $procName.ToLower()) { continue }
        if ($ignoredTitles -contains $w.Item2) { continue }
        @{
            processName = $procName
            title = $w.Item2
        } | ConvertTo-Json -Compress
        exit 0
    }
    @{ processName = ""; title = "" } | ConvertTo-Json -Compress
} catch {
    @{ processName = ""; title = "" } | ConvertTo-Json -Compress
}
