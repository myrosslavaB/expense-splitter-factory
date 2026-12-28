using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace ExpenseSplitter.Web;

/// <summary>
/// Opens and reads files of the web root without ever following a link (requirements 9.3).
/// The no-link rule is enforced on the opened handle, and the content is read from that same handle, so
/// replacing a file or directory with a link at any moment can't redirect the read. The .NET file API has no
/// way to refuse links while opening, so the system calls of the operating system are used directly.
/// </summary>
internal static class StaticFileReader
{
    /// <summary>
    /// Returns the content of <paramref name="filePath"/>, or null when it is not a regular file that is
    /// reached from <paramref name="webRoot"/> through real directories only.
    /// </summary>
    public static byte[]? Read(string filePath, string webRoot)
    {
        try
        {
            using var file = Open(filePath, webRoot);
            if (file is null)
                return null;

            // Throws NotSupportedException for pipes and other files that are not seekable.
            var content = new byte[RandomAccess.GetLength(file)];
            var count = 0;
            while (count < content.Length)
            {
                var read = RandomAccess.Read(file, content.AsSpan(count), count);
                if (read == 0)
                    break;
                count += read;
            }
            return count == content.Length ? content : content[..count];
        }
        catch (Exception e) when (IsFileError(e))
        {
            return null;
        }
    }

    /// <summary>Opens the file for reading under the same rules as <see cref="Read"/>, or returns null.</summary>
    public static SafeFileHandle? Open(string filePath, string webRoot)
    {
        SafeFileHandle? file = null;
        try
        {
            var root = RequestRouter.NormalizeRoot(webRoot);
            var full = Path.GetFullPath(filePath);
            if (!full.StartsWith(root, StringComparison.Ordinal))
                return null;
            var segments = full[root.Length..].Split(Path.DirectorySeparatorChar);
            if (segments.Contains(""))
                return null;

            // Without the trailing separator, so that a link at the web root itself is refused.
            root = Path.TrimEndingDirectorySeparator(root);
            file = OperatingSystem.IsWindows() ? OpenOnWindows(root, segments) : OpenOnUnix(root, segments);
            if (file is null || IsLinkOrDirectory(file))
            {
                file?.Dispose();
                return null;
            }
            return file;
        }
        catch (Exception e) when (IsFileError(e))
        {
            file?.Dispose();
            return null;
        }
    }

    private static bool IsFileError(Exception e) =>
        e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException;

    private static bool IsLinkOrDirectory(SafeFileHandle handle) =>
        (File.GetAttributes(handle) & (FileAttributes.ReparsePoint | FileAttributes.Directory)) != 0;

    // Unix: each component is opened relative to the handle of its already opened parent directory, and
    // O_NOFOLLOW makes the kernel refuse a link as part of the open itself.

    private static SafeFileHandle? OpenOnUnix(string root, string[] segments)
    {
        var flags = UnixFlags.ForCurrentPlatform();
        var current = ToHandle(UnixOpen(root, flags.Directory));
        try
        {
            for (var i = 0; i < segments.Length && !current.IsInvalid; i++)
            {
                var next = ToHandle(UnixOpenAt(
                    current, segments[i], i == segments.Length - 1 ? flags.File : flags.Directory));
                current.Dispose();
                current = next;
            }

            if (!current.IsInvalid)
                return current;
        }
        catch
        {
            current.Dispose();
            throw;
        }

        current.Dispose();
        return null;
    }

    private static SafeFileHandle ToHandle(int descriptor) => new(descriptor, ownsHandle: true);

    /// <summary>Values of the open flags, which differ between operating systems and processors.</summary>
    private readonly record struct UnixFlags(int Directory, int File)
    {
        public static UnixFlags ForCurrentPlatform()
        {
            int directory, noFollow, closeOnExec, nonBlocking;
            if (OperatingSystem.IsLinux())
            {
                var armOrPower = RuntimeInformation.ProcessArchitecture
                    is Architecture.Arm or Architecture.Armv6 or Architecture.Arm64 or Architecture.Ppc64le;
                directory = armOrPower ? 0x4000 : 0x10000;
                noFollow = armOrPower ? 0x8000 : 0x20000;
                closeOnExec = 0x80000;
                nonBlocking = 0x800;
            }
            else if (OperatingSystem.IsMacOS())
            {
                directory = 0x100000;
                noFollow = 0x100;
                closeOnExec = 0x1000000;
                nonBlocking = 0x4;
            }
            else
            {
                // Fail closed: no file is served where the flags are unknown.
                throw new PlatformNotSupportedException();
            }

            // O_RDONLY is 0. O_NONBLOCK keeps the open from waiting if the file is a named pipe.
            return new UnixFlags(directory | noFollow | closeOnExec, noFollow | closeOnExec | nonBlocking);
        }
    }

    [DllImport("libc", EntryPoint = "open")]
    private static extern int UnixOpen([MarshalAs(UnmanagedType.LPUTF8Str)] string path, int flags);

    [DllImport("libc", EntryPoint = "openat")]
    private static extern int UnixOpenAt(
        SafeFileHandle directory, [MarshalAs(UnmanagedType.LPUTF8Str)] string name, int flags);

    // Windows: the web root and the file are opened without following a link at their last component. Then the
    // actual location of the opened file, as reported for its handle, must be the requested one below the
    // actual location of the opened web root. A link at any directory in between gives another location.

    private const uint GenericRead = 0x80000000;
    private const uint FileReadAttributes = 0x80;
    private const uint ShareAll = 0x7;
    private const uint OpenExisting = 3;
    private const uint BackupSemantics = 0x02000000;
    private const uint OpenReparsePoint = 0x00200000;
    private const int MaxWindowsPath = 32_768;

    private static SafeFileHandle? OpenOnWindows(string root, string[] segments)
    {
        using var rootHandle = CreateFile(
            root, FileReadAttributes, ShareAll, 0, OpenExisting, BackupSemantics | OpenReparsePoint, 0);
        if (rootHandle.IsInvalid || File.GetAttributes(rootHandle).HasFlag(FileAttributes.ReparsePoint))
            return null;

        var relative = string.Join('\\', segments);
        var file = CreateFile(
            Path.Combine(root, relative), GenericRead, ShareAll, 0, OpenExisting, OpenReparsePoint, 0);
        try
        {
            if (!file.IsInvalid)
            {
                var expected = GetFinalPath(rootHandle).TrimEnd('\\') + '\\' + relative;
                if (GetFinalPath(file).Equals(expected, StringComparison.OrdinalIgnoreCase))
                    return file;
            }
        }
        catch
        {
            file.Dispose();
            throw;
        }

        file.Dispose();
        return null;
    }

    private static string GetFinalPath(SafeFileHandle handle)
    {
        var buffer = new char[MaxWindowsPath];
        var length = GetFinalPathNameByHandle(handle, buffer, (uint)buffer.Length, 0);
        if (length == 0 || length >= buffer.Length)
            throw new IOException("The location of an opened file could not be determined.");
        return new string(buffer, 0, (int)length);
    }

    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern SafeFileHandle CreateFile(
        string path, uint access, uint share, nint securityAttributes, uint disposition, uint flags, nint template);

    [DllImport("kernel32.dll", EntryPoint = "GetFinalPathNameByHandleW", CharSet = CharSet.Unicode,
        ExactSpelling = true)]
    private static extern uint GetFinalPathNameByHandle(
        SafeFileHandle handle, [Out] char[] path, uint length, uint flags);
}
