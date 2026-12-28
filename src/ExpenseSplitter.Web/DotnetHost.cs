namespace ExpenseSplitter.Web;

/// <summary>
/// Finds the fixed .NET host (<c>dotnet</c>) that runs the adapter itself, which then runs the engine DLL
/// (requirements 9.2). The host is never chosen by an environment variable, and when it can't be
/// determined the result is null, so no engine process is started (fail closed).
/// </summary>
internal static class DotnetHost
{
    /// <summary>
    /// Returns <paramref name="processPath"/> when the adapter itself runs under the .NET host
    /// (<c>dotnet ExpenseSplitter.Web.dll</c>, including <c>dotnet run</c> without an apphost).
    /// When the adapter was started through its apphost, returns the host of the .NET installation whose
    /// shared runtime is running the adapter (<c>&lt;root&gt;/shared/Microsoft.NETCore.App/&lt;version&gt;/</c>
    /// gives <c>&lt;root&gt;/dotnet</c>). Returns null when neither is available.
    /// </summary>
    public static string? Resolve(string? processPath, string? runtimeDirectory)
    {
        // The process path is the executable that is running the adapter right now.
        if (IsDotnetHost(processPath))
            return processPath;

        var fromRuntime = FromRuntimeDirectory(runtimeDirectory);
        if (fromRuntime is not null && IsRegularFile(fromRuntime))
            return fromRuntime;

        return null;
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

    public static string HostFileName => OperatingSystem.IsWindows() ? "dotnet.exe" : "dotnet";

    /// <summary>
    /// Maps the shared runtime directory <c>&lt;root&gt;/shared/Microsoft.NETCore.App/&lt;version&gt;</c>
    /// to <c>&lt;root&gt;/dotnet</c>. Any other directory layout gives null.
    /// </summary>
    public static string? FromRuntimeDirectory(string? runtimeDirectory)
    {
        if (string.IsNullOrEmpty(runtimeDirectory))
            return null;
        try
        {
            var trimmed = runtimeDirectory.TrimEnd('/', '\\');
            if (trimmed.Length == 0 || !Path.IsPathFullyQualified(trimmed))
                return null;
            var version = new DirectoryInfo(trimmed);
            var framework = version.Parent;
            var shared = framework?.Parent;
            var root = shared?.Parent;
            if (framework is null || shared is null || root is null
                || !framework.Name.Equals("Microsoft.NETCore.App", StringComparison.OrdinalIgnoreCase)
                || !shared.Name.Equals("shared", StringComparison.OrdinalIgnoreCase))
                return null;
            return Path.Combine(root.FullName, HostFileName);
        }
        catch (Exception e) when (e is ArgumentException or IOException or System.Security.SecurityException
                                      or NotSupportedException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private static bool IsRegularFile(string path)
    {
        try
        {
            return Path.IsPathFullyQualified(path) && File.Exists(path);
        }
        catch (Exception e) when (e is ArgumentException or IOException or UnauthorizedAccessException
                                      or NotSupportedException)
        {
            return false;
        }
    }
}
