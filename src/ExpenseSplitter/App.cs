namespace ExpenseSplitter;

/// <summary>Runs one calculation over the given streams and returns the process exit code.</summary>
internal static class App
{
    public const int Success = 0;
    public const int InvalidInput = 2;

    public static int Run(string[] args, Stream input, Stream output, Stream error)
    {
        try
        {
            if (args.Length > 0)
                throw new InputException(ErrorCodes.InvalidArguments, "The program takes no command-line arguments.");

            var result = Splitter.Split(InputParser.Parse(ReadToEnd(input)));
            output.Write(OutputWriter.WriteResult(result));
            return Success;
        }
        catch (InputException e)
        {
            error.Write(OutputWriter.WriteError(e.Code, e.Message));
            return InvalidInput;
        }
    }

    private static byte[] ReadToEnd(Stream input)
    {
        using var buffer = new MemoryStream();
        input.CopyTo(buffer);
        return buffer.ToArray();
    }
}
