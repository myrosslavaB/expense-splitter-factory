namespace ExpenseSplitter.Web;

/// <summary>Finds the .NET host (<c>dotnet</c>) that runs the engine DLL.</summary>
internal static class DotnetHost
{
    /// <summary>
    /// Returns <paramref name="processPath"/> when the adapter itself runs under the .NET host
    /// (<c>dotnet ExpenseSplitter.Web.dll</c>). When the adapter was started through its apphost,
    /// falls back to <c>DOTNET_HOST_PATH</c> and then to the host next to the shared runtime.
    /// </summary>
    public static string Resolve(string? processPath, string? hostPathVariable, string? runtimeDirectory)
    {
        if (IsDotnetHost(processPath))
            return processPath!;

        if (IsDotnetHost(hostPathVariable) && File.Exists(hostPathVariable))
            return hostPathVariable!;

        var fromRuntime = FromRuntimeDirectory(runtimeDirectory);
        if (fromRuntime is not null && File.Exists(fromRuntime))
            return fromRuntime;

        return processPath ?? HostFileName;
    }

    public static bool IsDotnetHost(string? path)
    {
        if (string.IsNullOrEmpty(path))
            return false;
        // Treat both separators as separators on every platform, so Windows-style
        // paths are recognised even when the adapter runs on Linux or macOS.
        var name = path.Substring(path.LastIndexOfAny(['/', '\\']) + 1);
        return name.Equals("dotnet", StringComparison.OrdinalIgnoreCase)
            || name.Equals("dotnet.exe", StringComparison.OrdinalIgnoreCase);
    }

    private static string HostFileName => OperatingSystem.IsWindows() ? "dotnet.exe" : "dotnet";

    /// <summary>The shared runtime lives in <c>&lt;root&gt;/shared/Microsoft.NETCore.App/&lt;version&gt;/</c>.</summary>
    private static string? FromRuntimeDirectory(string? runtimeDirectory)
    {
        if (string.IsNullOrEmpty(runtimeDirectory))
            return null;
        try
        {
            var directory = new DirectoryInfo(runtimeDirectory.TrimEnd('/', '\\'));
            var root = directory.Parent?.Parent?.Parent;
            return root is null ? null : Path.Combine(root.FullName, HostFileName);
        }
        catch (Exception e) when (e is ArgumentException or IOException or System.Security.SecurityException
                                      or NotSupportedException)
        {
            return null;
        }
    }
}
