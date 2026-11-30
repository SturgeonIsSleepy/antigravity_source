using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

internal static class Launcher
{
    [STAThread]
    private static void Main()
    {
        string home = AppDomain.CurrentDomain.BaseDirectory;
        string script = Path.Combine(home, "Proxy-Desktop.ps1");
        try
        {
            if (!File.Exists(script))
                throw new FileNotFoundException("找不到 Proxy-Desktop.ps1。");
            Process.Start(new ProcessStartInfo {
                FileName = FindPowerShell(),
                Arguments = "-NoProfile -STA -WindowStyle Hidden -File \"" + script + "\"",
                WorkingDirectory = home,
                UseShellExecute = false,
                CreateNoWindow = true
            });
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, "代理客户端", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private static string FindPowerShell()
    {
        string configured = Environment.GetEnvironmentVariable("PROXY_DESKTOP_PWSH");
        if (File.Exists(configured))
            return Path.GetFullPath(configured);

        string path = Environment.GetEnvironmentVariable("PATH") ?? String.Empty;
        foreach (string entry in path.Split(Path.PathSeparator))
        {
            string directory = entry.Trim().Trim('"');
            if (directory.Length == 0)
                continue;

            string candidate = Path.Combine(directory, "pwsh.exe");
            if (File.Exists(candidate))
                return Path.GetFullPath(candidate);
        }

        throw new FileNotFoundException("找不到 PowerShell 7 的 pwsh.exe。请将其加入 PATH，或设置 PROXY_DESKTOP_PWSH。");
    }
}