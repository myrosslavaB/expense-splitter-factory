using System.Net;

namespace ExpenseSplitter.Web;

/// <summary>The HTTP side of the adapter: listens on 127.0.0.1 only and answers each request concurrently.</summary>
internal sealed class WebServer(int port, string webRoot, EngineRunner engine)
{
    public const string JsonContentType = "application/json; charset=utf-8";
    private const long MaxDrainBytes = 1_048_576;
    // Well below 1 second, so that the connection is also closed within the limit of requirements 9.3 step 5.
    private static readonly TimeSpan LingerTimeout = TimeSpan.FromMilliseconds(400);
    private static readonly TimeSpan BodyReadTimeout = TimeSpan.FromSeconds(10);

    public static readonly IReadOnlyList<KeyValuePair<string, string>> SecurityHeaders =
    [
        new("Content-Security-Policy",
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; "
            + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"),
        new("X-Content-Type-Options", "nosniff"),
        new("Referrer-Policy", "no-referrer"),
        new("Cache-Control", "no-store"),
    ];

    public string Prefix => $"http://127.0.0.1:{port}/";

    public async Task RunAsync(CancellationToken cancellationToken)
    {
        using var listener = new HttpListener();
        listener.Prefixes.Add(Prefix);
        listener.IgnoreWriteExceptions = true;
        listener.Start();
        Console.WriteLine($"Expense Splitter is available at {Prefix}");

        using var registration = cancellationToken.Register(() =>
        {
            try
            {
                listener.Stop();
            }
            catch (ObjectDisposedException)
            {
            }
        });

        while (!cancellationToken.IsCancellationRequested)
        {
            HttpListenerContext context;
            try
            {
                context = await listener.GetContextAsync();
            }
            catch (Exception e) when (e is HttpListenerException or ObjectDisposedException or InvalidOperationException
                                          && cancellationToken.IsCancellationRequested)
            {
                break;
            }
            catch (HttpListenerException)
            {
                continue;
            }

            _ = Task.Run(() => HandleAsync(context));
        }
    }

    private async Task HandleAsync(HttpListenerContext context)
    {
        var request = context.Request;
        var response = context.Response;
        var sendBody = request.HttpMethod != "HEAD";
        try
        {
            foreach (var (name, value) in SecurityHeaders)
                response.Headers[name] = value;

            var decision = RequestRouter.Route(
                request.HttpMethod,
                request.RawUrl,
                request.Headers["Host"],
                request.Headers["Origin"],
                request.Headers["Content-Type"],
                port,
                webRoot);

            switch (decision.Kind)
            {
                case RouteKind.ForbiddenHost:
                    await WriteErrorAsync(response, 403, ErrorDocument.ForbiddenHost,
                        "The Host header is not allowed.", sendBody);
                    break;
                case RouteKind.ApiMethodNotAllowed:
                    response.Headers["Allow"] = "POST";
                    await WriteErrorAsync(response, 405, ErrorDocument.MethodNotAllowed,
                        "Only POST is allowed for /api/calculate.", sendBody);
                    break;
                case RouteKind.ForbiddenOrigin:
                    await WriteErrorAsync(response, 403, ErrorDocument.ForbiddenOrigin,
                        "The Origin header is not allowed.", sendBody);
                    break;
                case RouteKind.UnsupportedMediaType:
                    await WriteErrorAsync(response, 415, ErrorDocument.UnsupportedMediaType,
                        "The request body must have Content-Type application/json.", sendBody);
                    break;
                case RouteKind.Calculate:
                    await CalculateAsync(request, response);
                    break;
                case RouteKind.StaticFile:
                    await ServeFileAsync(response, decision.FilePath!, decision.ContentType!, sendBody);
                    break;
                case RouteKind.StaticMethodNotAllowed:
                    response.Headers["Allow"] = "GET, HEAD";
                    await WriteErrorAsync(response, 405, ErrorDocument.MethodNotAllowed,
                        "Only GET and HEAD are allowed for this resource.", sendBody);
                    break;
                default:
                    await WriteErrorAsync(response, 404, ErrorDocument.NotFound,
                        "The requested resource was not found.", sendBody);
                    break;
            }
        }
        catch (Exception)
        {
            try
            {
                await WriteErrorAsync(response, 500, ErrorDocument.InternalError,
                    "The adapter could not handle the request.", sendBody);
            }
            catch (Exception)
            {
                // The response was already started or the connection is gone.
            }
        }
        finally
        {
            try
            {
                response.Close();
            }
            catch (Exception)
            {
                // The client disconnected.
            }
        }
    }

    private async Task CalculateAsync(HttpListenerRequest request, HttpListenerResponse response)
    {
        byte[]? body;
        try
        {
            using var readTimeout = new CancellationTokenSource(BodyReadTimeout);
            body = await BodyReader.ReadLimitedAsync(
                request.InputStream, request.ContentLength64, BodyReader.MaxBodyBytes, readTimeout.Token);
        }
        catch (Exception)
        {
            response.KeepAlive = false;
            await WriteErrorAsync(response, 400, "INVALID_REQUEST", "The request body could not be read.", true);
            return;
        }

        if (body is null)
        {
            // Step 5: the engine is not started and the complete response is sent at once.
            response.KeepAlive = false;
            await WriteErrorAsync(response, 413, ErrorDocument.RequestTooLarge,
                $"The request body is larger than {BodyReader.MaxBodyBytes} bytes.", true);

            // Closing a socket with unread input resets the connection, which can destroy the response before
            // the client has read it. So, only after answering, discard what is still arriving for a short time.
            await BodyReader.DrainAsync(request.InputStream, MaxDrainBytes, LingerTimeout);
            return;
        }

        // Step 6.
        var result = await engine.RunAsync(body);
        switch (result.Outcome)
        {
            case EngineOutcome.Success:
                await WriteAsync(response, 200, JsonContentType, result.Body, true);
                break;
            case EngineOutcome.InvalidInput:
                await WriteAsync(response, 422, JsonContentType, result.Body, true);
                break;
            case EngineOutcome.Timeout:
                await WriteErrorAsync(response, 504, ErrorDocument.EngineTimeout,
                    "The calculation took too long and was stopped.", true);
                break;
            default:
                await WriteErrorAsync(response, 502, ErrorDocument.EngineFailure,
                    "The calculation engine failed.", true);
                break;
        }
    }

    private async Task ServeFileAsync(
        HttpListenerResponse response, string filePath, string contentType, bool sendBody)
    {
        byte[] content;
        try
        {
            // Re-check every path component right before reading, so a link created after routing is refused.
            if (!RequestRouter.IsContainedFile(filePath, webRoot))
                throw new IOException("The file is not inside the web root.");
            content = await File.ReadAllBytesAsync(filePath);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            await WriteErrorAsync(response, 404, ErrorDocument.NotFound, "The requested resource was not found.",
                sendBody);
            return;
        }

        await WriteAsync(response, 200, contentType, content, sendBody);
    }

    private static Task WriteErrorAsync(
        HttpListenerResponse response, int status, string code, string message, bool sendBody) =>
        WriteAsync(response, status, JsonContentType, ErrorDocument.Create(code, message), sendBody);

    private static async Task WriteAsync(
        HttpListenerResponse response, int status, string contentType, byte[] body, bool sendBody)
    {
        response.StatusCode = status;
        response.ContentType = contentType;
        response.ContentLength64 = body.Length;
        if (sendBody && body.Length > 0)
            await response.OutputStream.WriteAsync(body);
    }
}
