using System.Globalization;
using System.Text.Json;
using System.Text.Unicode;

namespace ExpenseSplitter;

/// <summary>Turns the raw input bytes into a <see cref="SplitInput"/> (validation steps 2 to 4).</summary>
internal static class InputParser
{
    // Nesting depth is a schema concern, not a syntax error, so the parser's default limit is lifted.
    private static readonly JsonDocumentOptions Options = new() { MaxDepth = int.MaxValue };

    public static SplitInput Parse(byte[] utf8)
    {
        using var document = ParseJson(utf8);

        // The whole structure is checked before any range, so integers stay unconverted until then.
        var root = ReadObject(document.RootElement, "The document", ["participants", "expenses"]);
        var participants = ReadIntegerArray(root[0], "participants");
        var expenses = ReadArray(root[1], "expenses");

        var rawExpenses = new List<RawExpense>(expenses.Count);
        for (var i = 0; i < expenses.Count; i++)
            rawExpenses.Add(ReadExpense(expenses[i], $"expenses[{i}]"));

        var ids = ToInt64List(participants, "participants");

        var parsedExpenses = new List<Expense>(rawExpenses.Count);
        for (var i = 0; i < rawExpenses.Count; i++)
        {
            var raw = rawExpenses[i];
            var payerId = ToInt64(raw.PayerId, $"expenses[{i}].payerId");
            var amount = ToInt64(raw.Amount, $"expenses[{i}].amount");
            var split = raw.SplitParticipants is null
                ? null
                : ToInt64List(raw.SplitParticipants, $"expenses[{i}].split.participants");
            parsedExpenses.Add(new Expense(payerId, amount, split));
        }

        return new SplitInput(ids, parsedExpenses);
    }

    /// <summary>An expense whose structure is checked but whose integers are not yet converted.</summary>
    private readonly record struct RawExpense(
        JsonElement PayerId, JsonElement Amount, List<JsonElement>? SplitParticipants);

    private static RawExpense ReadExpense(JsonElement element, string path)
    {
        var fields = ReadObject(element, path, ["payerId", "amount"], "split");
        RequireInteger(fields[0], $"{path}.payerId");
        RequireInteger(fields[1], $"{path}.amount");

        // An explicit null is a present split of the wrong type, not an omitted one.
        var split = fields[2].ValueKind == JsonValueKind.Undefined
            ? null
            : ReadSplit(fields[2], $"{path}.split");
        return new RawExpense(fields[0], fields[1], split);
    }

    private static List<JsonElement> ReadSplit(JsonElement element, string path)
    {
        var fields = ReadObject(element, path, ["type", "participants"]);
        if (fields[0].ValueKind != JsonValueKind.String || StringOrNull(fields[0].GetString) != "equal")
            throw SchemaError($"{path}.type must be \"equal\".");
        return ReadIntegerArray(fields[1], $"{path}.participants");
    }

    private static JsonDocument ParseJson(byte[] utf8)
    {
        // The JSON reader does not validate the bytes inside strings.
        if (!Utf8.IsValid(utf8))
            throw new InputException(ErrorCodes.InvalidJson, "The input is not valid UTF-8.");

        try
        {
            return JsonDocument.Parse(utf8, Options);
        }
        catch (JsonException)
        {
            throw new InputException(ErrorCodes.InvalidJson, "The input is not a single valid JSON document.");
        }
    }

    /// <summary>
    /// Returns the values of the required properties in the given order, followed by the value of the optional
    /// property if one is named. An absent optional property has the kind <see cref="JsonValueKind.Undefined"/>.
    /// </summary>
    private static JsonElement[] ReadObject(
        JsonElement element, string path, string[] required, string? optional = null)
    {
        if (element.ValueKind != JsonValueKind.Object)
            throw SchemaError($"{path} must be an object.");

        string[] names = optional is null ? required : [.. required, optional];
        var values = new JsonElement[names.Length];
        foreach (var property in element.EnumerateObject())
        {
            var index = Array.IndexOf(names, StringOrNull(() => property.Name));
            if (index < 0)
                throw SchemaError($"{path} contains an unknown property.");
            if (values[index].ValueKind != JsonValueKind.Undefined)
                throw SchemaError($"{path} contains the property {names[index]} more than once.");
            values[index] = property.Value;
        }

        for (var i = 0; i < required.Length; i++)
        {
            if (values[i].ValueKind == JsonValueKind.Undefined)
                throw SchemaError($"{path} is missing the property {required[i]}.");
        }

        return values;
    }

    private static string? StringOrNull(Func<string?> read)
    {
        try
        {
            return read();
        }
        catch (InvalidOperationException)
        {
            // An escaped lone surrogate is valid JSON syntax but has no string value, so it matches no known text.
            return null;
        }
    }

    private static List<JsonElement> ReadIntegerArray(JsonElement element, string path)
    {
        var items = ReadArray(element, path);
        for (var i = 0; i < items.Count; i++)
            RequireInteger(items[i], $"{path}[{i}]");
        return items;
    }

    private static List<JsonElement> ReadArray(JsonElement element, string path)
    {
        if (element.ValueKind != JsonValueKind.Array)
            throw SchemaError($"{path} must be an array.");
        return [.. element.EnumerateArray()];
    }

    private static void RequireInteger(JsonElement element, string path)
    {
        // The text is already a valid JSON number, so only a fraction or an exponent can disqualify it.
        if (element.ValueKind != JsonValueKind.Number || element.GetRawText().AsSpan().ContainsAny('.', 'e', 'E'))
            throw SchemaError($"{path} must be an integer.");
    }

    private static List<long> ToInt64List(List<JsonElement> elements, string path)
    {
        var values = new List<long>(elements.Count);
        for (var i = 0; i < elements.Count; i++)
            values.Add(ToInt64(elements[i], $"{path}[{i}]"));
        return values;
    }

    private static long ToInt64(JsonElement element, string path)
    {
        if (!long.TryParse(element.GetRawText(), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var value))
            throw new InputException(ErrorCodes.OutOfRange, $"{path} is outside the signed 64-bit range.");
        return value;
    }

    private static InputException SchemaError(string message) => new(ErrorCodes.InvalidSchema, message);
}
