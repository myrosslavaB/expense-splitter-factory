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

    // Windows: as on Unix, each component is opened relative to the handle of its already opened parent
    // directory. A link is opened as itself, never followed, and is refused before anything below it is opened.
    // CreateFile can't open relative to a handle, so NtCreateFile is used below the web root.

    private const uint FileReadAttributes = 0x80;
    private const uint FileTraverse = 0x20;
    private const uint Synchronize = 0x00100000;
    private const uint FileGenericRead = 0x00120089;
    private const uint ShareAll = 0x7;
    private const uint OpenExisting = 3;
    private const uint BackupSemantics = 0x02000000;

    // The value is the same for CreateFile (flag) and NtCreateFile (create option).
    private const uint OpenReparsePoint = 0x00200000;

    private const uint NtOpenExisting = 1;
    private const uint NtDirectoryFile = 0x1;
    private const uint NtSynchronousIo = 0x20;
    private const uint NtNonDirectoryFile = 0x40;
    private const uint CaseInsensitive = 0x40;

    private static SafeFileHandle? OpenOnWindows(string root, string[] segments)
    {
        // A colon would select an alternate data stream.
        if (segments.Any(segment => segment.Contains(':')))
            return null;

        var current = CreateFile(root, FileReadAttributes | FileTraverse, ShareAll, 0, OpenExisting,
            BackupSemantics | OpenReparsePoint, 0);
        try
        {
            for (var i = 0; i < segments.Length && IsRealDirectory(current); i++)
            {
                var isFile = i == segments.Length - 1;
                var next = OpenRelative(current, segments[i], isFile);
                current.Dispose();
                current = next;

                // The caller checks the attributes of the file itself.
                if (isFile && !current.IsInvalid)
                    return current;
            }
        }
        catch
        {
            current.Dispose();
            throw;
        }

        current.Dispose();
        return null;
    }

    private static bool IsRealDirectory(SafeFileHandle handle) =>
        !handle.IsInvalid
        && (File.GetAttributes(handle) & (FileAttributes.ReparsePoint | FileAttributes.Directory))
            == FileAttributes.Directory;

    /// <summary>
    /// Opens one entry of an opened directory without following a link. The handle is invalid on failure.
    /// </summary>
    private static SafeFileHandle OpenRelative(SafeFileHandle directory, string name, bool isFile)
    {
        var nameBuffer = Marshal.StringToHGlobalUni(name);
        nint nameStruct = 0;
        try
        {
            var byteLength = checked((ushort)(name.Length * sizeof(char)));
            nameStruct = Marshal.AllocHGlobal(Marshal.SizeOf<UnicodeString>());
            Marshal.StructureToPtr(
                new UnicodeString { Length = byteLength, MaximumLength = byteLength, Buffer = nameBuffer },
                nameStruct, fDeleteOld: false);

            // The caller disposes the directory handle only after this method has returned.
            var attributes = new ObjectAttributes
            {
                Length = Marshal.SizeOf<ObjectAttributes>(),
                RootDirectory = directory.DangerousGetHandle(),
                ObjectName = nameStruct,
                Attributes = CaseInsensitive,
            };
            var status = NtCreateFile(
                out var handle,
                isFile ? FileGenericRead : FileReadAttributes | FileTraverse | Synchronize,
                ref attributes, out _, 0, 0, ShareAll, NtOpenExisting,
                (isFile ? NtNonDirectoryFile : NtDirectoryFile) | NtSynchronousIo | OpenReparsePoint, 0, 0);
            if (status >= 0)
                return new SafeFileHandle(handle, ownsHandle: true);
            return new SafeFileHandle(-1, ownsHandle: false);
        }
        finally
        {
            Marshal.FreeHGlobal(nameStruct);
            Marshal.FreeHGlobal(nameBuffer);
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct UnicodeString
    {
        public ushort Length;
        public ushort MaximumLength;
        public nint Buffer;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ObjectAttributes
    {
        public int Length;
        public nint RootDirectory;
        public nint ObjectName;
        public uint Attributes;
        public nint SecurityDescriptor;
        public nint SecurityQualityOfService;
    }

    private readonly record struct IoStatusBlock(nint Status, nint Information);

    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern SafeFileHandle CreateFile(
        string path, uint access, uint share, nint securityAttributes, uint disposition, uint flags, nint template);

    [DllImport("ntdll.dll", ExactSpelling = true)]
    private static extern int NtCreateFile(
        out nint handle, uint access, ref ObjectAttributes attributes, out IoStatusBlock ioStatus,
        nint allocationSize, uint fileAttributes, uint share, uint disposition, uint options,
        nint extendedAttributes, uint extendedAttributesLength);
}
