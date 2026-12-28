using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text;
using ExpenseSplitter.Web;

namespace ExpenseSplitter.Tests;

/// <summary>Body limit of requirements 9.3 step 5, checked with raw requests to a running adapter.</summary>
public static class RequestLimitTests
{
    [UnitTest]
    public static void AnswersDeclaredOversizeWithoutWaitingForTheBody()
    {
        WithServer((client, port) =>
        {
            var stream = client.GetStream();
            var watch = Stopwatch.StartNew();
            Send(stream, Head(port, "Content-Length: 1000000") + "{\"participants\":");
            var response = ReadResponse(stream);
            Check.True(watch.Elapsed < TimeSpan.FromSeconds(1), $"The response took {watch.Elapsed}.");
            CheckTooLarge(response);
            Check.True(IsClosedByServer(stream), "Expected the adapter to close the connection.");
        });
    }

    [UnitTest]
    public static void AnswersFullySentOversizeBody()
    {
        WithServer((client, port) =>
        {
            var stream = client.GetStream();
            Send(stream, Head(port, "Content-Length: 65537") + new string(' ', 65_537));
            CheckTooLarge(ReadResponse(stream));
        });
    }

    [UnitTest]
    public static void AnswersChunkedOversizeWithoutWaitingForTheEnd()
    {
        WithServer((client, port) =>
        {
            var stream = client.GetStream();
            // One chunk of 70,000 bytes; the terminating chunk is never sent.
            Send(stream, Head(port, "Transfer-Encoding: chunked") + "11170\r\n" + new string(' ', 70_000) + "\r\n");
            CheckTooLarge(ReadResponse(stream));
            Check.True(IsClosedByServer(stream), "Expected the adapter to close the connection.");
        });
    }

    [UnitTest]
    public static void StopsWaitingForAStalledBody()
    {
        using var stream = new StalledStream();
        using var cancellation = new CancellationTokenSource(TimeSpan.FromMilliseconds(50));
        var read = BodyReader.ReadLimitedAsync(stream, -1, BodyReader.MaxBodyBytes, cancellation.Token);
        Check.True(Task.WhenAny(read, Task.Delay(TimeSpan.FromSeconds(10))).GetAwaiter().GetResult() == read,
            "Expected the read to stop.");
        Check.True(read.IsCanceled, "Expected the read to be cancelled.");
    }

    private static string Head(int port, string bodyHeader) =>
        $"POST /api/calculate HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\n{bodyHeader}\r\n\r\n";

    private static void Send(NetworkStream stream, string text) => stream.Write(Encoding.ASCII.GetBytes(text));

    private static void CheckTooLarge(string response)
    {
        // The server has no engine host, so starting a calculation would give 502 instead.
        Check.True(response.StartsWith("HTTP/1.1 413 ", StringComparison.Ordinal), $"Unexpected response: {response}");
        Check.True(response.Contains("\r\nConnection: close\r\n", StringComparison.OrdinalIgnoreCase),
            "Expected Connection: close.");
        Check.True(response.Contains("\"REQUEST_TOO_LARGE\""), "Expected the error code.");
    }

    /// <summary>Reads the headers and exactly the declared number of body bytes.</summary>
    private static string ReadResponse(NetworkStream stream)
    {
        const string lengthHeader = "\r\nContent-Length:";
        var text = new StringBuilder();
        var buffer = new byte[4096];
        while (true)
        {
            var read = stream.Read(buffer);
            Check.True(read > 0, "The connection was closed before the response was complete.");
            text.Append(Encoding.ASCII.GetString(buffer, 0, read));

            var response = text.ToString();
            var headEnd = response.IndexOf("\r\n\r\n", StringComparison.Ordinal);
            if (headEnd < 0)
                continue;
            var start = response.IndexOf(lengthHeader, StringComparison.OrdinalIgnoreCase);
            Check.True(start >= 0 && start < headEnd, "Expected a Content-Length header.");
            start += lengthHeader.Length;
            var end = response.IndexOf("\r\n", start, StringComparison.Ordinal);
            if (response.Length >= headEnd + 4 + int.Parse(response[start..end].Trim()))
                return response;
        }
    }

    private static bool IsClosedByServer(NetworkStream stream)
    {
        try
        {
            return stream.Read(new byte[1]) == 0;
        }
        catch (IOException e)
        {
            // A reset is a close too; a receive timeout is not.
            return e.InnerException is SocketException { SocketErrorCode: not SocketError.TimedOut and not SocketError.WouldBlock };
        }
    }

    private static void WithServer(Action<TcpClient, int> test)
    {
        var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        var port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();

        using var cancellation = new CancellationTokenSource();
        var engine = new EngineRunner(null, "ExpenseSplitter.dll", TimeSpan.FromSeconds(5));
        // The listener is started before RunAsync returns its task.
        var server = new WebServer(port, "wwwroot", engine).RunAsync(cancellation.Token);
        if (server.IsFaulted)
            server.GetAwaiter().GetResult();
        try
        {
            using var client = new TcpClient { ReceiveTimeout = 10_000, SendTimeout = 10_000 };
            client.Connect(IPAddress.Loopback, port);
            test(client, port);
        }
        finally
        {
            cancellation.Cancel();
        }
    }

    /// <summary>A stream whose reads never complete and ignore cancellation, like those of HttpListener.</summary>
    private sealed class StalledStream : MemoryStream
    {
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
            new(new TaskCompletionSource<int>().Task);
    }
}
