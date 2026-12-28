using System.Text;
using System.Text.Json;
using ExpenseSplitter.Web;

namespace ExpenseSplitter.Tests;

public static class AdapterOptionsTests
{
    [UnitTest]
    public static void UsesDefaultPortWithoutArguments()
    {
        Check.True(AdapterOptions.TryParse([], out var options, out _));
        Check.Equal(5180, options.Port);
    }

    [UnitTest]
    public static void AcceptsPortArgument()
    {
        Check.True(AdapterOptions.TryParse(["--port", "8080"], out var options, out _));
        Check.Equal(8080, options.Port);
        Check.True(AdapterOptions.TryParse(["--port", "1024"], out options, out _));
        Check.Equal(1024, options.Port);
        Check.True(AdapterOptions.TryParse(["--port", "65535"], out options, out _));
        Check.Equal(65535, options.Port);
    }

    [UnitTest]
    public static void RejectsOtherArguments()
    {
        string[][] invalid =
        [
            ["--port"], ["--port", "1023"], ["--port", "65536"], ["--port", "-1"], ["--port", "+5000"],
            ["--port", "5e3"], ["--port", " 5000"], ["--port", "abc"], ["--port", ""], ["--port", "5000", "x"],
            ["--Port", "5000"], ["--urls", "http://0.0.0.0:5000"], ["5000"], ["--port", "0005000"],
        ];
        foreach (var args in invalid)
        {
            Check.True(!AdapterOptions.TryParse(args, out _, out var error), $"Expected rejection: {string.Join(' ', args)}");
            Check.True(error.Length > 0, "Expected an error message.");
        }
    }
}

public static class RequestRouterTests
{
    private const int Port = 5180;
    private const string Host = "127.0.0.1:5180";

    [UnitTest]
    public static void ChecksHostFirst()
    {
        WithWebRoot(root =>
        {
            foreach (var host in new string?[] { null, "", "evil.example:5180", "127.0.0.1", "127.0.0.1:5181", "0.0.0.0:5180" })
            {
                Check.Equal(RouteKind.ForbiddenHost, Route("GET", "/", host, root: root).Kind);
                Check.Equal(RouteKind.ForbiddenHost, Route("PUT", "/api/calculate", host, root: root).Kind);
            }
            Check.Equal(RouteKind.StaticFile, Route("GET", "/", "localhost:5180", root: root).Kind);
            Check.Equal(RouteKind.StaticFile, Route("GET", "/", "LOCALHOST:5180", root: root).Kind);
        });
    }

    [UnitTest]
    public static void AllowsOnlyPostOnCalculate()
    {
        WithWebRoot(root =>
        {
            foreach (var method in new[] { "GET", "HEAD", "PUT", "DELETE", "PATCH", "OPTIONS", "post" })
            {
                // The method check comes before the origin and media type checks.
                Check.Equal(RouteKind.ApiMethodNotAllowed,
                    Route(method, "/api/calculate", origin: "http://evil.example", contentType: "text/plain", root: root).Kind);
            }
            Check.Equal(RouteKind.Calculate, Route("POST", "/api/calculate", root: root).Kind);
            Check.Equal(RouteKind.Calculate, Route("POST", "/api/calculate?x=1", root: root).Kind);
        });
    }

    [UnitTest]
    public static void ChecksOriginBeforeMediaType()
    {
        WithWebRoot(root =>
        {
            foreach (var origin in new[] { "http://evil.example", "null", "", "https://127.0.0.1:5180", "http://127.0.0.1:5181", "http://127.0.0.1" })
            {
                Check.Equal(RouteKind.ForbiddenOrigin,
                    Route("POST", "/api/calculate", origin: origin, contentType: "text/plain", root: root).Kind);
            }
            Check.Equal(RouteKind.Calculate, Route("POST", "/api/calculate", origin: "http://127.0.0.1:5180", root: root).Kind);
            Check.Equal(RouteKind.Calculate, Route("POST", "/api/calculate", origin: "http://localhost:5180", root: root).Kind);
            Check.Equal(RouteKind.Calculate, Route("POST", "/api/calculate", origin: null, root: root).Kind);
        });
    }

    [UnitTest]
    public static void RequiresJsonMediaType()
    {
        foreach (var type in new[] { "application/json", "application/json; charset=utf-8", "Application/JSON;charset=UTF-8", " application/json " })
            Check.True(RequestRouter.IsJsonMediaType(type), type);
        foreach (var type in new[] { null, "", "text/plain", "application/jsonx", "application/json-patch+json", "text/json", "application/x-www-form-urlencoded" })
            Check.True(!RequestRouter.IsJsonMediaType(type), type ?? "null");

        WithWebRoot(root =>
            Check.Equal(RouteKind.UnsupportedMediaType, Route("POST", "/api/calculate", contentType: "text/plain", root: root).Kind));
    }

    [UnitTest]
    public static void ServesFilesFromWebRoot()
    {
        WithWebRoot(root =>
        {
            var index = Route("GET", "/", root: root);
            Check.Equal(RouteKind.StaticFile, index.Kind);
            Check.Equal(Path.Combine(root, "index.html"), index.FilePath);
            Check.Equal("text/html; charset=utf-8", index.ContentType);

            Check.Equal("text/html; charset=utf-8", Route("HEAD", "/", root: root).ContentType);
            Check.Equal("text/html; charset=utf-8", Route("GET", "/index.html", root: root).ContentType);
            Check.Equal("text/css; charset=utf-8", Route("GET", "/app.css", root: root).ContentType);
            Check.Equal("text/javascript; charset=utf-8", Route("GET", "/app.js?v=1", root: root).ContentType);
            Check.Equal("image/svg+xml", Route("GET", "/img/logo.svg", root: root).ContentType);
        });
    }

    [UnitTest]
    public static void AllowsOnlyGetAndHeadOnFiles()
    {
        WithWebRoot(root =>
        {
            foreach (var method in new[] { "POST", "PUT", "DELETE", "PATCH", "OPTIONS" })
            {
                Check.Equal(RouteKind.StaticMethodNotAllowed, Route(method, "/", root: root).Kind);
                Check.Equal(RouteKind.StaticMethodNotAllowed, Route(method, "/app.js", root: root).Kind);
                Check.Equal(RouteKind.NotFound, Route(method, "/missing.js", root: root).Kind);
            }
        });
    }

    [UnitTest]
    public static void RejectsEverythingElse()
    {
        WithWebRoot(root =>
        {
            string[] paths =
            [
                "/api/run", "/api/exec", "/api/shell", "/api/factory", "/evidence/SANITIZATION.json",
                "/factory/run.mjs", "/acceptance/cases.json", "/../ExpenseSplitter.dll",
                "/%2e%2e/ExpenseSplitter.Web.dll", "/..%2fExpenseSplitter.deps.json", "/ExpenseSplitter.dll",
                "/ExpenseSplitter.Web.runtimeconfig.json", "/wwwroot/index.html", "/.env", "/wwwroot/", "/api/",
                "/css/", "/js/", "/img/", "/img", "/data.json", "/notes.txt", "/.hidden/page.html", "/.secret.js",
                "/img/../index.html", "/img/./logo.svg", "/img//logo.svg", "/img\\logo.svg", "/img%2flogo.svg",
                "/index%2ehtml", "/api/calculate/", "/API/calculate", "index.html", "", "*",
                "http://127.0.0.1:5180/index.html", "/missing.html", "/index.HTML", "/app.js.map",
            ];
            foreach (var path in paths)
            {
                var decision = Route("GET", path, root: root);
                Check.True(decision.Kind == RouteKind.NotFound, $"Expected 404 for '{path}', got {decision.Kind}.");
                Check.True(Route("POST", path, root: root).Kind == RouteKind.NotFound, $"Expected POST 404 for '{path}'.");
            }
        });
    }

    [UnitTest]
    public static void RefusesLinksInAnyPathComponent()
    {
        WithWebRoot(root =>
        {
            var parent = Path.GetDirectoryName(root)!;
            var outside = Path.Combine(parent, "outside");
            Directory.CreateDirectory(outside);
            File.WriteAllText(Path.Combine(outside, "secret.html"), "secret");
            File.WriteAllText(Path.Combine(outside, "secret.js"), "secret");

            // Test change: the test now fails instead of returning early when links can't be created
            // (requirements 9.6), and also covers relative links and links that stay inside the web root.
            CreateLink(() => Directory.CreateSymbolicLink(Path.Combine(root, "linkdir"), outside));
            CreateLink(() => Directory.CreateSymbolicLink(Path.Combine(root, "img", "deep"), outside));
            CreateLink(() =>
                File.CreateSymbolicLink(Path.Combine(root, "link.js"), Path.Combine(outside, "secret.js")));
            CreateLink(() =>
                File.CreateSymbolicLink(Path.Combine(root, "relative.js"), Path.Combine("..", "outside", "secret.js")));
            CreateLink(() => File.CreateSymbolicLink(Path.Combine(root, "inside.html"), "index.html"));

            foreach (var path in new[]
                     {
                         "/linkdir/secret.html", "/linkdir/secret.js", "/img/deep/secret.html", "/link.js",
                         "/relative.js", "/inside.html",
                     })
            {
                var decision = Route("GET", path, root: root);
                Check.True(decision.Kind == RouteKind.NotFound, $"Expected 404 for '{path}', got {decision.Kind}.");
            }

            Check.True(!RequestRouter.IsContainedFile(Path.Combine(root, "linkdir", "secret.html"), root),
                "Expected a linked directory to be refused.");
            Check.True(RequestRouter.IsContainedFile(Path.Combine(root, "img", "logo.svg"), root),
                "Expected a real file to be accepted.");
            Check.Equal(RouteKind.StaticFile, Route("GET", "/img/logo.svg", root: root).Kind);
        });
    }

    [UnitTest]
    public static void ChecksContainmentBeforeReading()
    {
        WithWebRoot(root =>
        {
            Check.True(RequestRouter.IsContainedFile(Path.Combine(root, "index.html"), root));
            Check.True(!RequestRouter.IsContainedFile(Path.Combine(root, "missing.html"), root));
            Check.True(!RequestRouter.IsContainedFile(Path.Combine(root, "img"), root));
            Check.True(!RequestRouter.IsContainedFile(root, root));
            Check.True(!RequestRouter.IsContainedFile(Path.Combine(root, "..", "ExpenseSplitter.dll"), root));
            Check.True(!RequestRouter.IsContainedFile(Path.Combine(Path.GetDirectoryName(root)!, "ExpenseSplitter.dll"), root));
        });
    }

    [UnitTest]
    public static void RefusesEveryFileWhenWebRootIsALink()
    {
        WithWebRoot(root =>
        {
            var link = Path.Combine(Path.GetDirectoryName(root)!, "linked-root");
            CreateLink(() => Directory.CreateSymbolicLink(link, root));

            foreach (var webRoot in new[] { link, link + Path.DirectorySeparatorChar })
            {
                foreach (var path in new[] { "/", "/index.html", "/app.css", "/img/logo.svg" })
                {
                    var decision = Route("GET", path, root: webRoot);
                    Check.True(decision.Kind == RouteKind.NotFound, $"Expected 404 for '{path}', got {decision.Kind}.");
                }
                Check.True(!RequestRouter.IsContainedFile(Path.Combine(link, "index.html"), webRoot),
                    "Expected a linked web root to be refused before reading.");
                Check.Equal(RouteKind.Calculate, Route("POST", "/api/calculate", root: webRoot).Kind);
            }
        });
    }

    [UnitTest]
    public static void ReadsRealFilesUnchanged()
    {
        WithWebRoot(root =>
        {
            foreach (var file in new[] { Path.Combine(root, "index.html"), Path.Combine(root, "img", "logo.svg") })
            {
                var content = StaticFileReader.Read(file, root);
                Check.True(content is not null, $"Expected the content of {file}.");
                Check.Equal(Convert.ToHexString(File.ReadAllBytes(file)), Convert.ToHexString(content!));
            }

            File.WriteAllBytes(Path.Combine(root, "empty.js"), []);
            Check.Equal(0, StaticFileReader.Read(Path.Combine(root, "empty.js"), root)!.Length);

            Check.True(StaticFileReader.Read(Path.Combine(root, "missing.html"), root) is null);
            Check.True(StaticFileReader.Read(Path.Combine(root, "img"), root) is null);
            Check.True(StaticFileReader.Read(Path.Combine(root, "..", "ExpenseSplitter.dll"), root) is null);
        });
    }

    [UnitTest]
    public static void RefusesFileReplacedByALinkAfterRouting()
    {
        WithWebRoot(root =>
        {
            var outside = CreateOutside(root);
            var decision = Route("GET", "/img/logo.svg", root: root);
            Check.Equal(RouteKind.StaticFile, decision.Kind);

            File.Delete(decision.FilePath!);
            CreateLink(() => File.CreateSymbolicLink(decision.FilePath!, Path.Combine(outside, "logo.svg")));
            Check.True(StaticFileReader.Read(decision.FilePath!, root) is null, "Expected the link to be refused.");
        });
    }

    [UnitTest]
    public static void RefusesDirectoryReplacedByALinkAfterRouting()
    {
        WithWebRoot(root =>
        {
            var outside = CreateOutside(root);
            var decision = Route("GET", "/img/logo.svg", root: root);
            Check.Equal(RouteKind.StaticFile, decision.Kind);

            var directory = Path.Combine(root, "img");
            var moved = Path.Combine(root, "img-real");
            Directory.Move(directory, moved);
            CreateLink(() => Directory.CreateSymbolicLink(directory, outside));
            Check.True(StaticFileReader.Read(decision.FilePath!, root) is null, "Expected the link to be refused.");

            // Also when the link stays inside the web root.
            Directory.Delete(directory);
            CreateLink(() => Directory.CreateSymbolicLink(directory, moved));
            Check.True(StaticFileReader.Read(decision.FilePath!, root) is null,
                "Expected the link inside the web root to be refused.");
        });
    }

    [UnitTest]
    public static void ChecksEveryDirectoryOfANestedPathWhileOpening()
    {
        WithWebRoot(root =>
        {
            var outer = Path.Combine(root, "a");
            var file = Path.Combine(outer, "b", "c", "page.html");
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            File.WriteAllText(file, "nested");
            var content = StaticFileReader.Read(file, root);
            Check.True(content is not null, "Expected the nested file.");
            Check.Equal("nested", Encoding.UTF8.GetString(content!));

            // The outermost directory becomes a link; everything below it is real.
            var outside = Path.Combine(CreateOutside(root), "a");
            Directory.Move(outer, outside);
            CreateLink(() => Directory.CreateSymbolicLink(outer, outside));
            Check.True(File.Exists(file), "Expected the file to be reachable through the link.");
            Check.True(StaticFileReader.Read(file, root) is null, "Expected the outermost link to be refused.");

            // A link in the middle of the path.
            Directory.Delete(outer);
            Directory.CreateDirectory(outer);
            CreateLink(() => Directory.CreateSymbolicLink(Path.Combine(outer, "b"), Path.Combine(outside, "b")));
            Check.True(File.Exists(file), "Expected the file to be reachable through the link.");
            Check.True(StaticFileReader.Read(file, root) is null, "Expected the middle link to be refused.");
        });
    }

    [UnitTest]
    public static void RefusesWebRootReplacedByALinkAfterRouting()
    {
        WithWebRoot(root =>
        {
            var outside = CreateOutside(root);
            File.WriteAllText(Path.Combine(outside, "index.html"), "secret");
            var decision = Route("GET", "/", root: root);
            Check.Equal(RouteKind.StaticFile, decision.Kind);

            Directory.Move(root, root + "-real");
            CreateLink(() => Directory.CreateSymbolicLink(root, outside));
            Check.True(StaticFileReader.Read(decision.FilePath!, root) is null, "Expected the link to be refused.");
        });
    }

    [UnitTest]
    public static void NeverReadsThroughALinkWhileADirectoryIsBeingReplaced()
    {
        WithWebRoot(root =>
        {
            var outside = CreateOutside(root);
            var directory = Path.Combine(root, "img");
            var moved = Path.Combine(root, "img-real");
            var file = Path.Combine(directory, "logo.svg");
            var expected = Convert.ToHexString(File.ReadAllBytes(file));

            using var stop = new CancellationTokenSource();
            var reader = Task.Run(() =>
            {
                var unexpected = 0;
                while (!stop.IsCancellationRequested)
                {
                    var content = StaticFileReader.Read(file, root);
                    if (content is not null && Convert.ToHexString(content) != expected)
                        unexpected++;
                    Thread.Yield();
                }
                return unexpected;
            });
            try
            {
                for (var i = 0; i < 200; i++)
                {
                    Retry(() => Directory.Move(directory, moved));
                    CreateLink(() => Directory.CreateSymbolicLink(directory, outside));
                    Thread.Yield();
                    Retry(() => Directory.Delete(directory));
                    Retry(() => Directory.Move(moved, directory));
                }
            }
            finally
            {
                stop.Cancel();
                reader.Wait();
            }
            Check.Equal(0, reader.Result);
        });
    }

    /// <summary>Creates a directory next to the web root whose files must never be served.</summary>
    private static string CreateOutside(string root)
    {
        var outside = Path.Combine(Path.GetDirectoryName(root)!, "outside");
        Directory.CreateDirectory(outside);
        File.WriteAllText(Path.Combine(outside, "logo.svg"), "secret");
        return outside;
    }

    /// <summary>Windows refuses to move a directory while a file in it is open, so the change is retried.</summary>
    private static void Retry(Action change)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                change();
                return;
            }
            catch (Exception e) when (attempt < 500 && e is IOException or UnauthorizedAccessException)
            {
                Thread.Sleep(1);
            }
        }
    }

    private static void CreateLink(Action create)
    {
        try
        {
            create();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or PlatformNotSupportedException)
        {
            throw new InvalidOperationException(
                $"This test needs permission to create symbolic links: {e.Message}", e);
        }
    }

    [UnitTest]
    public static void ExtractsRawPathWithoutQuery()
    {
        Check.Equal("/api/calculate", RequestRouter.ExtractPath("/api/calculate?a=b"));
        Check.Equal("/", RequestRouter.ExtractPath("/"));
        Check.Equal("/%2e%2e/x.js", RequestRouter.ExtractPath("/%2e%2e/x.js"));
        Check.Equal(null, RequestRouter.ExtractPath("x"));
        Check.Equal(null, RequestRouter.ExtractPath(null));
    }

    private static RouteDecision Route(
        string method, string rawUrl, string? host = Host, string? origin = null,
        string? contentType = "application/json", string root = "") =>
        RequestRouter.Route(method, rawUrl, host, origin, contentType, Port, root);

    private static void WithWebRoot(Action<string> test)
    {
        var parent = Path.Combine(Path.GetTempPath(), "expense-splitter-tests-" + Guid.NewGuid().ToString("N"));
        var root = Path.Combine(parent, "wwwroot");
        try
        {
            Directory.CreateDirectory(Path.Combine(root, "img"));
            Directory.CreateDirectory(Path.Combine(root, ".hidden"));
            Directory.CreateDirectory(Path.Combine(root, "wwwroot"));
            File.WriteAllText(Path.Combine(root, "index.html"), "<!doctype html><title>Expense Splitter</title>");
            File.WriteAllText(Path.Combine(root, "app.css"), "body{}");
            File.WriteAllText(Path.Combine(root, "app.js"), "\"use strict\";");
            File.WriteAllText(Path.Combine(root, "app.js.map"), "{}");
            File.WriteAllText(Path.Combine(root, "data.json"), "{}");
            File.WriteAllText(Path.Combine(root, "notes.txt"), "x");
            File.WriteAllText(Path.Combine(root, ".env"), "SECRET=1");
            File.WriteAllText(Path.Combine(root, ".secret.js"), "x");
            File.WriteAllText(Path.Combine(root, ".hidden", "page.html"), "x");
            File.WriteAllText(Path.Combine(root, "img", "logo.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\"/>");
            File.WriteAllText(Path.Combine(parent, "ExpenseSplitter.dll"), "x");
            File.WriteAllText(Path.Combine(parent, "ExpenseSplitter.Web.runtimeconfig.json"), "{}");
            test(root);
        }
        finally
        {
            try
            {
                Directory.Delete(parent, recursive: true);
            }
            catch (IOException)
            {
            }
        }
    }
}

public static class BodyReaderTests
{
    [UnitTest]
    public static void AcceptsBodyUpToLimit()
    {
        var input = new byte[BodyReader.MaxBodyBytes];
        Array.Fill(input, (byte)' ');
        var body = Read(input, input.Length);
        Check.True(body is not null, "Expected the body.");
        Check.Equal(BodyReader.MaxBodyBytes, body!.Length);

        // Without a declared length (chunked).
        Check.Equal(BodyReader.MaxBodyBytes, Read(input, -1)!.Length);
        Check.Equal(0, Read([], 0)!.Length);
    }

    [UnitTest]
    public static void RejectsBodyAboveLimit()
    {
        var input = new byte[BodyReader.MaxBodyBytes + 1];
        Check.True(Read(input, input.Length) is null, "Expected rejection by declared length.");
        Check.True(Read(input, -1) is null, "Expected rejection while reading.");
        Check.True(Read(new byte[70_000], -1) is null, "Expected rejection of a large chunked body.");
        // A declared length that understates the body does not bypass the limit.
        Check.True(Read(input, 10) is null, "Expected rejection of an understated length.");
    }

    [UnitTest]
    public static void DoesNotReadWhenDeclaredLengthIsTooLarge()
    {
        using var stream = new MemoryStream(new byte[100]);
        var body = BodyReader.ReadLimitedAsync(stream, BodyReader.MaxBodyBytes + 1L, BodyReader.MaxBodyBytes,
            CancellationToken.None).GetAwaiter().GetResult();
        Check.True(body is null, "Expected rejection.");
        Check.Equal(0L, stream.Position);
    }

    [UnitTest]
    public static void StopsReadingAtTheFirstByteOverTheLimit()
    {
        using var stream = new MemoryStream(new byte[BodyReader.MaxBodyBytes * 2]);
        var body = BodyReader.ReadLimitedAsync(stream, -1, BodyReader.MaxBodyBytes, CancellationToken.None)
            .GetAwaiter().GetResult();
        Check.True(body is null, "Expected rejection.");
        Check.Equal(BodyReader.MaxBodyBytes + 1L, stream.Position);
    }

    [UnitTest]
    public static void KeepsBodyBytesUnchanged()
    {
        byte[] input = [0xEF, 0xBB, 0xBF, (byte)'{', 0xFF, (byte)'}', (byte)'\n'];
        var body = Read(input, -1)!;
        Check.Equal(Convert.ToHexString(input), Convert.ToHexString(body));
    }

    private static byte[]? Read(byte[] input, long declaredLength)
    {
        using var stream = new MemoryStream(input);
        return BodyReader.ReadLimitedAsync(stream, declaredLength, BodyReader.MaxBodyBytes, CancellationToken.None)
            .GetAwaiter().GetResult();
    }
}

public static class WebResponseTests
{
    [UnitTest]
    public static void ErrorDocumentUsesEngineFormat()
    {
        var bytes = ErrorDocument.Create(ErrorDocument.NotFound, "Not \"here\".");
        var text = Encoding.UTF8.GetString(bytes);
        Check.True(text.EndsWith('\n'), "Expected a final line feed.");

        using var document = JsonDocument.Parse(text);
        var error = document.RootElement.GetProperty("error");
        Check.Equal("NOT_FOUND", error.GetProperty("code").GetString());
        Check.Equal("Not \"here\".", error.GetProperty("message").GetString());
        Check.Equal(1, document.RootElement.EnumerateObject().Count());
        Check.Equal(2, error.EnumerateObject().Count());
    }

    [UnitTest]
    public static void SendsStrictSecurityHeaders()
    {
        var headers = WebServer.SecurityHeaders.ToDictionary(h => h.Key, h => h.Value);
        Check.Equal(4, headers.Count);
        Check.Equal(
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            headers["Content-Security-Policy"]);
        Check.Equal("nosniff", headers["X-Content-Type-Options"]);
        Check.Equal("no-referrer", headers["Referrer-Policy"]);
        Check.Equal("no-store", headers["Cache-Control"]);
        Check.True(!headers.Keys.Any(k => k.StartsWith("Access-Control-", StringComparison.OrdinalIgnoreCase)));
    }

    [UnitTest]
    public static void ListensOnLoopbackOnly() =>
        Check.Equal("http://127.0.0.1:5180/", new WebServer(5180, "wwwroot", new EngineRunner("dotnet", "e.dll", TimeSpan.FromSeconds(5))).Prefix);
}

public static class EngineRunnerTests
{
    [UnitTest]
    public static void StartsFixedHostWithEngineAsOnlyArgument()
    {
        var engine = Path.Combine(AppContext.BaseDirectory, "ExpenseSplitter.dll");
        var startInfo = new EngineRunner("/usr/bin/dotnet", engine, TimeSpan.FromSeconds(5)).CreateStartInfo();
        Check.Equal("/usr/bin/dotnet", startInfo.FileName);
        Check.Equal(1, startInfo.ArgumentList.Count);
        Check.Equal(engine, startInfo.ArgumentList[0]);
        Check.Equal("", startInfo.Arguments);
        Check.True(!startInfo.UseShellExecute, "Expected no shell.");
        Check.True(startInfo.RedirectStandardInput && startInfo.RedirectStandardOutput && startInfo.RedirectStandardError);
        Check.Equal(0, startInfo.StandardInputEncoding!.GetPreamble().Length);
    }

    [UnitTest]
    public static void ReportsFailureWhenHostCannotStart()
    {
        var missing = Path.Combine(Path.GetTempPath(), "missing-" + Guid.NewGuid().ToString("N"), "dotnet");
        var result = new EngineRunner(missing, "ExpenseSplitter.dll", TimeSpan.FromSeconds(5))
            .RunAsync("{}"u8.ToArray()).GetAwaiter().GetResult();
        Check.Equal(EngineOutcome.Failure, result.Outcome);
    }

    [UnitTest]
    public static void RunsEngineProcessAndReturnsItsBytes()
    {
        // Test change: a missing engine, runtime configuration or host now fails the test instead of
        // returning early (requirements 9.6).
        var (host, engine) = RequireEngine();
        var runner = new EngineRunner(host, engine, TimeSpan.FromSeconds(30));

        var success = runner.RunAsync(
            """{"participants":[1,2],"expenses":[{"payerId":1,"amount":1000}],"settle":true}"""u8.ToArray())
            .GetAwaiter().GetResult();
        Check.Equal(EngineOutcome.Success, success.Outcome);
        Check.Equal(
            """{"total":1000,"participants":[{"id":1,"paid":1000,"share":500,"balance":500},{"id":2,"paid":0,"share":500,"balance":-500}],"settlements":[{"from":2,"to":1,"amount":500}]}""" + "\n",
            Encoding.UTF8.GetString(success.Body));

        var invalid = runner.RunAsync("{"u8.ToArray()).GetAwaiter().GetResult();
        Check.Equal(EngineOutcome.InvalidInput, invalid.Outcome);
        using var document = JsonDocument.Parse(invalid.Body);
        Check.Equal("INVALID_JSON", document.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    // The tests below use a zero timeout, which expires while the engine process is still starting.

    [UnitTest]
    public static void ReportsTimeoutOnlyAfterTheEngineHasExited()
    {
        var (host, engine) = RequireEngine();
        var processId = 0;
        using var log = new StringWriter();
        var runner = new EngineRunner(host, engine, TimeSpan.Zero, kill: process =>
        {
            processId = process.Id;
            process.Kill(entireProcessTree: true);
        }, exitTimeout: TimeSpan.FromSeconds(30), errorLog: log);

        var result = runner.RunAsync("{}"u8.ToArray()).GetAwaiter().GetResult();
        Check.Equal(EngineOutcome.Timeout, result.Outcome);
        Check.Equal("", log.ToString());
        Check.True(processId != 0, "Expected the engine to be killed.");
        Check.True(!IsRunning(processId), "Expected the engine process to have exited.");
    }

    [UnitTest]
    public static void ReportsFailureWhenTheExitIsNotConfirmed()
    {
        var (host, engine) = RequireEngine();
        var processId = 0;
        using var log = new StringWriter();
        var runner = new EngineRunner(host, engine, TimeSpan.Zero, kill: process => processId = process.Id,
            exitTimeout: TimeSpan.Zero, errorLog: log);

        var result = runner.RunAsync("{}"u8.ToArray()).GetAwaiter().GetResult();
        Check.Equal(EngineOutcome.Failure, result.Outcome);
        Check.True(log.ToString().Contains($"process {processId} "), "Expected the process ID in the error log.");
    }

    [UnitTest]
    public static void ReportsFailureWhenTheKillFails()
    {
        var (host, engine) = RequireEngine();
        var processId = 0;
        using var log = new StringWriter();
        var runner = new EngineRunner(host, engine, TimeSpan.Zero, kill: process =>
        {
            processId = process.Id;
            throw new InvalidOperationException("Simulated failure.");
        }, errorLog: log);

        var result = runner.RunAsync("{}"u8.ToArray()).GetAwaiter().GetResult();
        Check.Equal(EngineOutcome.Failure, result.Outcome);
        Check.True(log.ToString().Contains($"process {processId} "), "Expected the process ID in the error log.");
    }

    private static bool IsRunning(int processId)
    {
        try
        {
            using var process = System.Diagnostics.Process.GetProcessById(processId);
            return !process.HasExited;
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException)
        {
            return false;
        }
    }

    private static (string Host, string Engine) RequireEngine()
    {
        var engine = Path.Combine(AppContext.BaseDirectory, "ExpenseSplitter.dll");
        var runtimeConfig = Path.Combine(AppContext.BaseDirectory, "ExpenseSplitter.runtimeconfig.json");
        Check.True(File.Exists(engine), $"The engine is missing: {engine}");
        Check.True(File.Exists(runtimeConfig), $"The engine's runtime configuration is missing: {runtimeConfig}");
        var host = DotnetHost.Resolve(
            Environment.ProcessPath,
            System.Runtime.InteropServices.RuntimeEnvironment.GetRuntimeDirectory());
        Check.True(host is not null, "The .NET host that runs the tests could not be found.");
        return (host!, engine);
    }
}

public static class DotnetHostTests
{
    [UnitTest]
    public static void UsesHostThatRunsTheAdapter()
    {
        // Test change: Resolve no longer takes the DOTNET_HOST_PATH value (fixed host, requirements 9.2).
        Check.Equal("/usr/share/dotnet/dotnet", DotnetHost.Resolve("/usr/share/dotnet/dotnet", null));
        Check.Equal(@"C:\Program Files\dotnet\dotnet.exe",
            DotnetHost.Resolve(@"C:\Program Files\dotnet\dotnet.exe", null));
    }

    [UnitTest]
    public static void FailsClosedWhenHostIsUnavailable()
    {
        var missingRoot = Path.Combine(Path.GetTempPath(), "missing-" + Guid.NewGuid().ToString("N"));
        var missingRuntime = Path.Combine(missingRoot, "shared", "Microsoft.NETCore.App", "10.0.0");
        var apphost = Path.Combine(AppContext.BaseDirectory, "ExpenseSplitter.Web");

        // Never the apphost itself, and never a bare file name resolved through PATH.
        Check.Equal(null, DotnetHost.Resolve(apphost, missingRuntime));
        Check.Equal(null, DotnetHost.Resolve(apphost + ".exe", null));
        Check.Equal(null, DotnetHost.Resolve(null, null));
        Check.Equal(null, DotnetHost.Resolve(null, ""));
    }

    [UnitTest]
    public static void IgnoresEnvironmentSelectedHost()
    {
        var directory = Path.Combine(Path.GetTempPath(), "fake-host-" + Guid.NewGuid().ToString("N"));
        var fake = Path.Combine(directory, DotnetHost.HostFileName);
        var previous = Environment.GetEnvironmentVariable("DOTNET_HOST_PATH");
        try
        {
            Directory.CreateDirectory(directory);
            File.WriteAllText(fake, "x");
            Environment.SetEnvironmentVariable("DOTNET_HOST_PATH", fake);
            var apphost = Path.Combine(AppContext.BaseDirectory, "ExpenseSplitter.Web");
            Check.True(DotnetHost.Resolve(apphost, null) is null, "Expected DOTNET_HOST_PATH to be ignored.");
            var runtime = System.Runtime.InteropServices.RuntimeEnvironment.GetRuntimeDirectory();
            Check.True(DotnetHost.Resolve(apphost, runtime) != fake, "Expected DOTNET_HOST_PATH to be ignored.");
        }
        finally
        {
            Environment.SetEnvironmentVariable("DOTNET_HOST_PATH", previous);
            try
            {
                Directory.Delete(directory, recursive: true);
            }
            catch (IOException)
            {
            }
        }
    }

    [UnitTest]
    public static void FindsHostOfTheSharedRuntime()
    {
        var root = Path.Combine(Path.GetTempPath(), "dotnet-root-" + Guid.NewGuid().ToString("N"));
        var runtime = Path.Combine(root, "shared", "Microsoft.NETCore.App", "10.0.1");
        var host = Path.Combine(root, DotnetHost.HostFileName);
        try
        {
            Directory.CreateDirectory(runtime);
            Check.Equal(host, DotnetHost.FromRuntimeDirectory(runtime + Path.DirectorySeparatorChar));
            // The host must exist.
            Check.Equal(null, DotnetHost.Resolve(Path.Combine(root, "ExpenseSplitter.Web"), runtime));
            File.WriteAllText(host, "x");
            Check.Equal(host, DotnetHost.Resolve(Path.Combine(root, "ExpenseSplitter.Web"), runtime));

            // Other layouts are refused.
            Check.Equal(null, DotnetHost.FromRuntimeDirectory(Path.Combine(root, "shared", "Other.App", "10.0.1")));
            Check.Equal(null, DotnetHost.FromRuntimeDirectory(Path.Combine(root, "x", "Microsoft.NETCore.App", "10.0.1")));
            Check.Equal(null, DotnetHost.FromRuntimeDirectory("relative/shared/Microsoft.NETCore.App/10.0.1"));
        }
        finally
        {
            try
            {
                Directory.Delete(root, recursive: true);
            }
            catch (IOException)
            {
            }
        }
    }

    [UnitTest]
    public static void EngineRunnerWithoutHostStartsNothing()
    {
        var runner = new EngineRunner(null, "ExpenseSplitter.dll", TimeSpan.FromSeconds(5));
        Check.Equal(null, runner.HostPath);
        var result = runner.RunAsync("{}"u8.ToArray()).GetAwaiter().GetResult();
        Check.Equal(EngineOutcome.Failure, result.Outcome);
        Check.Equal(0, result.Body.Length);
    }

    [UnitTest]
    public static void RecognizesDotnetHost()
    {
        Check.True(DotnetHost.IsDotnetHost("/usr/bin/dotnet"));
        Check.True(DotnetHost.IsDotnetHost(@"C:\dotnet\DOTNET.EXE"));
        Check.True(!DotnetHost.IsDotnetHost("/app/ExpenseSplitter.Web"));
        Check.True(!DotnetHost.IsDotnetHost(null));
        Check.True(!DotnetHost.IsDotnetHost(""));
    }
}
