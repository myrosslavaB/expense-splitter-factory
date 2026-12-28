namespace ExpenseSplitter.Web;

/// <summary>Reads request bodies with a size limit.</summary>
internal static class BodyReader
{
    public const int MaxBodyBytes = 65_536;

    /// <summary>
    /// Reads the whole body if it has at most <paramref name="limit"/> bytes, otherwise returns null.
    /// A declared length above the limit is rejected without reading.
    /// </summary>
    public static async Task<byte[]?> ReadLimitedAsync(
        Stream input, long declaredLength, int limit, CancellationToken cancellationToken)
    {
        if (declaredLength > limit)
            return null;

        var buffer = new byte[limit + 1];
        var count = 0;
        while (count < buffer.Length)
        {
            var read = await input.ReadAsync(buffer.AsMemory(count), cancellationToken);
            if (read == 0)
                break;
            count += read;
        }

        return count > limit ? null : buffer.AsSpan(0, count).ToArray();
    }

    /// <summary>Reads and discards up to <paramref name="maxBytes"/> remaining bytes, ignoring errors.</summary>
    public static async Task DrainAsync(Stream input, long maxBytes, TimeSpan timeout)
    {
        try
        {
            using var cancellation = new CancellationTokenSource(timeout);
            var buffer = new byte[16_384];
            long total = 0;
            while (total < maxBytes)
            {
                var read = await input.ReadAsync(buffer, cancellation.Token);
                if (read == 0)
                    break;
                total += read;
            }
        }
        catch (Exception)
        {
            // Draining is best effort; the connection is closed afterwards.
        }
    }
}
