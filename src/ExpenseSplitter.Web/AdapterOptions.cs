using System.Globalization;

namespace ExpenseSplitter.Web;

/// <summary>Command-line options of the adapter. The only optional argument is <c>--port &lt;n&gt;</c>.</summary>
internal sealed record AdapterOptions(int Port)
{
    public const int DefaultPort = 5180;
    public const int MinPort = 1024;
    public const int MaxPort = 65535;

    public static bool TryParse(string[] args, out AdapterOptions options, out string error)
    {
        options = new AdapterOptions(DefaultPort);
        error = "";

        if (args.Length == 0)
            return true;

        if (args.Length != 2 || args[0] != "--port")
        {
            error = "The only supported argument is --port <n>.";
            return false;
        }

        if (!TryParsePort(args[1], out var port))
        {
            error = $"The port must be a whole number from {MinPort} to {MaxPort}.";
            return false;
        }

        options = new AdapterOptions(port);
        return true;
    }

    private static bool TryParsePort(string text, out int port)
    {
        port = 0;
        if (text.Length is 0 or > 5)
            return false;
        if (!int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var value))
            return false;
        if (value < MinPort || value > MaxPort)
            return false;
        port = value;
        return true;
    }
}
