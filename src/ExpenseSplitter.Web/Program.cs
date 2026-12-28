using System.Runtime.InteropServices;

namespace ExpenseSplitter.Web;

/// <summary>Entry point of the local web adapter (requirements section 9).</summary>
internal static class WebProgram
{
    public static readonly TimeSpan EngineTimeout = TimeSpan.FromSeconds(5);

    public static int Main(string[] args)
    {
        if (!AdapterOptions.TryParse(args, out var options, out var error))
        {
            Console.Error.WriteLine(error);
            Console.Error.WriteLine("Usage: ExpenseSplitter.Web [--port <1024-65535>]");
            return 2;
        }

        var baseDirectory = AppContext.BaseDirectory;
        var webRoot = Path.Combine(baseDirectory, "wwwroot");
        var enginePath = Path.Combine(baseDirectory, "ExpenseSplitter.dll");
        var hostPath = DotnetHost.Resolve(Environment.ProcessPath, RuntimeEnvironment.GetRuntimeDirectory());
        if (hostPath is null)
        {
            // Fail closed: without the .NET host that runs the adapter, no engine process is ever started
            // and every calculation is answered with 502 ENGINE_FAILURE.
            Console.Error.WriteLine(
                "Warning: the .NET host that runs the adapter could not be found; calculations are disabled.");
        }

        var engine = new EngineRunner(hostPath, enginePath, EngineTimeout);
        var server = new WebServer(options.Port, webRoot, engine);

        using var cancellation = new CancellationTokenSource();
        Console.CancelKeyPress += (_, e) =>
        {
            e.Cancel = true;
            cancellation.Cancel();
        };

        try
        {
            server.RunAsync(cancellation.Token).GetAwaiter().GetResult();
            return 0;
        }
        catch (System.Net.HttpListenerException e)
        {
            Console.Error.WriteLine($"Could not listen on http://127.0.0.1:{options.Port}/: {e.Message}");
            return 1;
        }
    }
}
