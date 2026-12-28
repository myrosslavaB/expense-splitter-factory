using System.Diagnostics;
using System.Text;

namespace ExpenseSplitter.Web;

internal enum EngineOutcome
{
    /// <summary>Exit code 0; the body is the engine's standard output.</summary>
    Success,

    /// <summary>Exit code 2; the body is the engine's standard error.</summary>
    InvalidInput,

    /// <summary>The engine ran longer than the timeout and was killed.</summary>
    Timeout,

    /// <summary>The engine could not be started or ended with another exit code.</summary>
    Failure,
}

internal sealed record EngineResult(EngineOutcome Outcome, byte[] Body);

/// <summary>
/// Runs the unchanged console engine as a child process: the fixed .NET host with the engine DLL
/// as its only argument, no shell, the request body on standard input, and a timeout.
/// </summary>
internal sealed class EngineRunner(string? hostPath, string enginePath, TimeSpan timeout)
{
    /// <summary>The fixed .NET host, or null when it is unavailable (then no process is ever started).</summary>
    public string? HostPath { get; } = string.IsNullOrEmpty(hostPath) ? null : hostPath;
    public string EnginePath { get; } = enginePath;
    public TimeSpan Timeout { get; } = timeout;

    public ProcessStartInfo CreateStartInfo()
    {
        if (HostPath is null)
            throw new InvalidOperationException("The .NET host is unavailable.");
        var startInfo = new ProcessStartInfo(HostPath)
        {
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
            StandardInputEncoding = new UTF8Encoding(false),
            WorkingDirectory = Path.GetDirectoryName(EnginePath) ?? AppContext.BaseDirectory,
        };
        startInfo.ArgumentList.Add(EnginePath);
        return startInfo;
    }

    public async Task<EngineResult> RunAsync(byte[] input)
    {
        // Fail closed: without the fixed host nothing is started.
        if (HostPath is null)
            return new EngineResult(EngineOutcome.Failure, []);

        Process process;
        try
        {
            process = Process.Start(CreateStartInfo()) ?? throw new InvalidOperationException("No process.");
        }
        catch (Exception)
        {
            return new EngineResult(EngineOutcome.Failure, []);
        }

        using (process)
        {
            var exchange = ExchangeAsync(process, input);
            try
            {
                await exchange.WaitAsync(Timeout);
            }
            catch (TimeoutException)
            {
                Kill(process);
                _ = exchange.ContinueWith(t => { _ = t.Exception; }, TaskScheduler.Default);
                return new EngineResult(EngineOutcome.Timeout, []);
            }
            catch (Exception)
            {
                Kill(process);
                return new EngineResult(EngineOutcome.Failure, []);
            }

            var (output, error) = exchange.Result;
            return process.ExitCode switch
            {
                0 => new EngineResult(EngineOutcome.Success, output),
                2 => new EngineResult(EngineOutcome.InvalidInput, error),
                _ => new EngineResult(EngineOutcome.Failure, []),
            };
        }
    }

    private static async Task<(byte[] Output, byte[] Error)> ExchangeAsync(Process process, byte[] input)
    {
        var output = ReadAllAsync(process.StandardOutput.BaseStream);
        var error = ReadAllAsync(process.StandardError.BaseStream);

        try
        {
            var stdin = process.StandardInput.BaseStream;
            await stdin.WriteAsync(input);
            await stdin.FlushAsync();
        }
        catch (IOException)
        {
            // The engine closed its input early; its exit code decides the response.
        }
        finally
        {
            try
            {
                process.StandardInput.Close();
            }
            catch (IOException)
            {
            }
        }

        await process.WaitForExitAsync();
        return (await output, await error);
    }

    private static async Task<byte[]> ReadAllAsync(Stream stream)
    {
        using var buffer = new MemoryStream();
        await stream.CopyToAsync(buffer);
        return buffer.ToArray();
    }

    private static void Kill(Process process)
    {
        try
        {
            if (!process.HasExited)
                process.Kill(entireProcessTree: true);
        }
        catch (Exception)
        {
            // The process may already have exited.
        }
    }
}
