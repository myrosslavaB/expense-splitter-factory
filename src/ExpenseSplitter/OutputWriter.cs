using System.Text.Json;

namespace ExpenseSplitter;

/// <summary>Serializes the result and error documents as compact UTF-8 JSON followed by a line feed.</summary>
internal static class OutputWriter
{
    public static byte[] WriteResult(SplitResult result) => Write(json =>
    {
        json.WriteNumber("total", result.Total);
        json.WriteStartArray("participants");
        foreach (var participant in result.Participants)
        {
            json.WriteStartObject();
            json.WriteNumber("id", participant.Id);
            json.WriteNumber("paid", participant.Paid);
            json.WriteNumber("share", participant.Share);
            json.WriteNumber("balance", participant.Balance);
            json.WriteEndObject();
        }
        json.WriteEndArray();

        if (result.Settlements is null)
            return;

        json.WriteStartArray("settlements");
        foreach (var settlement in result.Settlements)
        {
            json.WriteStartObject();
            json.WriteNumber("from", settlement.From);
            json.WriteNumber("to", settlement.To);
            json.WriteNumber("amount", settlement.Amount);
            json.WriteEndObject();
        }
        json.WriteEndArray();
    });

    public static byte[] WriteError(string code, string message) => Write(json =>
    {
        json.WriteStartObject("error");
        json.WriteString("code", code);
        json.WriteString("message", message);
        json.WriteEndObject();
    });

    private static byte[] Write(Action<Utf8JsonWriter> writeProperties)
    {
        using var buffer = new MemoryStream();
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            writeProperties(json);
            json.WriteEndObject();
        }
        buffer.WriteByte((byte)'\n');
        return buffer.ToArray();
    }
}
