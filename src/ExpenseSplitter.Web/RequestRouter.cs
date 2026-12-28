namespace ExpenseSplitter.Web;

internal enum RouteKind
{
    ForbiddenHost,
    ApiMethodNotAllowed,
    ForbiddenOrigin,
    UnsupportedMediaType,
    Calculate,
    StaticFile,
    StaticMethodNotAllowed,
    NotFound,
}

internal sealed record RouteDecision(RouteKind Kind, string? FilePath = null, string? ContentType = null);

/// <summary>
/// Decides how a request is answered, applying the checks of requirements 9.3 in order.
/// The body size check (step 5) is applied by the server while reading the body.
/// </summary>
internal static class RequestRouter
{
    public const string CalculatePath = "/api/calculate";
    public const string IndexFile = "index.html";
    private const int MaxPathLength = 1024;
    private static readonly char[] QueryStart = ['?', '#'];

    private static readonly Dictionary<string, string> ContentTypes = new(StringComparer.Ordinal)
    {
        [".html"] = "text/html; charset=utf-8",
        [".css"] = "text/css; charset=utf-8",
        [".js"] = "text/javascript; charset=utf-8",
        [".svg"] = "image/svg+xml",
    };

    public static RouteDecision Route(
        string method, string? rawUrl, string? host, string? origin, string? contentType, int port, string webRoot)
    {
        // Step 1.
        if (!IsAllowedHost(host, port))
            return new RouteDecision(RouteKind.ForbiddenHost);

        var path = ExtractPath(rawUrl);

        if (path == CalculatePath)
        {
            // Steps 2 to 4.
            if (method != "POST")
                return new RouteDecision(RouteKind.ApiMethodNotAllowed);
            if (origin is not null && !IsAllowedOrigin(origin, port))
                return new RouteDecision(RouteKind.ForbiddenOrigin);
            if (!IsJsonMediaType(contentType))
                return new RouteDecision(RouteKind.UnsupportedMediaType);
            return new RouteDecision(RouteKind.Calculate);
        }

        // Steps 7 to 9.
        var file = ResolveStaticFile(path, webRoot);
        if (file is null)
            return new RouteDecision(RouteKind.NotFound);

        return method is "GET" or "HEAD"
            ? new RouteDecision(RouteKind.StaticFile, file, ContentTypes[Path.GetExtension(file).ToLowerInvariant()])
            : new RouteDecision(RouteKind.StaticMethodNotAllowed);
    }

    public static bool IsAllowedHost(string? host, int port)
    {
        if (host is null)
            return false;
        var value = host.Trim();
        return value.Equals($"127.0.0.1:{port}", StringComparison.OrdinalIgnoreCase)
            || value.Equals($"localhost:{port}", StringComparison.OrdinalIgnoreCase);
    }

    public static bool IsAllowedOrigin(string origin, int port)
    {
        var value = origin.Trim();
        return value.Equals($"http://127.0.0.1:{port}", StringComparison.OrdinalIgnoreCase)
            || value.Equals($"http://localhost:{port}", StringComparison.OrdinalIgnoreCase);
    }

    public static bool IsJsonMediaType(string? contentType)
    {
        if (contentType is null)
            return false;
        var separator = contentType.IndexOf(';');
        var mediaType = (separator < 0 ? contentType : contentType[..separator]).Trim();
        return mediaType.Equals("application/json", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Returns the raw (undecoded) path of an origin-form request target, without the query.</summary>
    public static string? ExtractPath(string? rawUrl)
    {
        if (string.IsNullOrEmpty(rawUrl) || rawUrl[0] != '/')
            return null;
        var end = rawUrl.IndexOfAny(QueryStart);
        return end < 0 ? rawUrl : rawUrl[..end];
    }

    /// <summary>
    /// Maps a raw request path to a file in <paramref name="webRoot"/>, or returns null.
    /// Rejects encoded characters, backslashes, hidden segments, dot segments, directory paths
    /// and file types other than .html, .css, .js and .svg.
    /// </summary>
    public static string? ResolveStaticFile(string? path, string webRoot)
    {
        if (path is null || path.Length > MaxPathLength || path[0] != '/')
            return null;

        string[] segments;
        if (path == "/")
        {
            segments = [IndexFile];
        }
        else
        {
            if (path.EndsWith('/'))
                return null;
            segments = path[1..].Split('/');
            foreach (var segment in segments)
            {
                if (!IsSafeSegment(segment))
                    return null;
            }
        }

        var extension = Path.GetExtension(segments[^1]);
        if (!ContentTypes.ContainsKey(extension))
            return null;

        return ResolveContained(webRoot, segments);
    }

    /// <summary>
    /// Re-checks, immediately before a file is read, that <paramref name="filePath"/> still lies inside
    /// <paramref name="webRoot"/> through real directories only.
    /// </summary>
    public static bool IsContainedFile(string filePath, string webRoot)
    {
        try
        {
            var root = NormalizeRoot(webRoot);
            var full = Path.GetFullPath(filePath);
            if (!full.StartsWith(root, StringComparison.Ordinal) || full.Length == root.Length)
                return false;
            var segments = full[root.Length..].Split(Path.DirectorySeparatorChar);
            return ResolveContained(webRoot, segments) == full;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException
                                      or NotSupportedException)
        {
            return false;
        }
    }

    /// <summary>
    /// Walks from the web root through every path component. The web root and each intermediate component
    /// must be an existing real directory and the last one an existing real file; a symbolic link, junction
    /// or other reparse point at any of them is refused, so no component can lead outside the web root.
    /// </summary>
    private static string? ResolveContained(string webRoot, string[] segments)
    {
        try
        {
            var root = NormalizeRoot(webRoot);
            var current = Path.TrimEndingDirectorySeparator(root);

            // Without the trailing separator, so the link itself is inspected and not its target.
            var rootInfo = new DirectoryInfo(current);
            if (!rootInfo.Exists || IsLink(rootInfo))
                return null;

            for (var i = 0; i < segments.Length; i++)
            {
                var segment = segments[i];
                if (segment.Length == 0 || segment == "." || segment == ".."
                    || segment.IndexOfAny([Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar]) >= 0)
                    return null;

                current = Path.Combine(current, segment);
                var full = Path.GetFullPath(current);
                if (!full.StartsWith(root, StringComparison.Ordinal) || full != current)
                    return null;

                FileSystemInfo info = i == segments.Length - 1 ? new FileInfo(current) : new DirectoryInfo(current);
                if (!info.Exists || IsLink(info))
                    return null;
                var isDirectory = info.Attributes.HasFlag(FileAttributes.Directory);
                if (isDirectory != (i < segments.Length - 1))
                    return null;
            }

            return current;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException
                                      or NotSupportedException)
        {
            return null;
        }
    }

    private static bool IsLink(FileSystemInfo info) =>
        info.LinkTarget is not null || info.Attributes.HasFlag(FileAttributes.ReparsePoint);

    private static string NormalizeRoot(string webRoot)
    {
        var root = Path.GetFullPath(webRoot);
        if (!root.EndsWith(Path.DirectorySeparatorChar))
            root += Path.DirectorySeparatorChar;
        return root;
    }

    private static bool IsSafeSegment(string segment)
    {
        if (segment.Length == 0 || segment[0] == '.')
            return false;
        foreach (var c in segment)
        {
            var allowed = c is >= 'a' and <= 'z' or >= 'A' and <= 'Z' or >= '0' and <= '9' or '-' or '_' or '.';
            if (!allowed)
                return false;
        }
        return !segment.Contains("..", StringComparison.Ordinal);
    }
}
