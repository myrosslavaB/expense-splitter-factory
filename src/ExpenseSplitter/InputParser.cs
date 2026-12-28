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
        var root = ReadObject(document.RootElement, "The document", ["participants", "expenses"], "settle");
        var participants = ReadIntegerArray(root[0], "participants");
        var expenses = ReadArray(root[1], "expenses");
        var settle = ReadOptionalBoolean(root[2], "settle");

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
            var split = raw.Split is null ? null : ToSplitEntries(raw.Split, $"expenses[{i}].split");
            parsedExpenses.Add(new Expense(payerId, amount, split));
        }

        return new SplitInput(ids, parsedExpenses, settle);
    }

    /// <summary>An expense whose structure is checked but whose integers are not yet converted.</summary>
    private readonly record struct RawExpense(JsonElement PayerId, JsonElement Amount, List<RawSplitEntry>? Split);

    /// <summary>An unconverted split entry; the weight is null in an equal split.</summary>
    private readonly record struct RawSplitEntry(JsonElement ParticipantId, JsonElement? Weight);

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

    private static List<RawSplitEntry> ReadSplit(JsonElement element, string path)
    {
        var fields = ReadObject(element, path, ["type"], "participants", "weights");
        var (participants, weights) = (fields[1], fields[2]);
        switch (fields[0].ValueKind == JsonValueKind.String ? StringOrNull(fields[0].GetString) : null)
        {
            case "equal":
                RequireOnly(participants, "participants", weights, "weights", path);
                return ReadIntegerArray(participants, $"{path}.participants")
                    .ConvertAll(id => new RawSplitEntry(id, null));
            case "weighted":
                RequireOnly(weights, "weights", participants, "participants", path);
                return ReadWeights(weights, $"{path}.weights");
            default:
                throw SchemaError($"{path}.type must be \"equal\" or \"weighted\".");
        }
    }

    /// <summary>Checks that a split has the list its type requires and not the list of the other type.</summary>
    private static void RequireOnly(
        JsonElement required, string requiredName, JsonElement disallowed, string disallowedName, string path)
    {
        if (required.ValueKind == JsonValueKind.Undefined)
            throw SchemaError($"{path} is missing the property {requiredName}.");
        if (disallowed.ValueKind != JsonValueKind.Undefined)
            throw SchemaError($"{path} must not have the property {disallowedName} with this type.");
    }

    private static List<RawSplitEntry> ReadWeights(JsonElement element, string path)
    {
        var items = ReadArray(element, path);
        var entries = new List<RawSplitEntry>(items.Count);
        for (var i = 0; i < items.Count; i++)
        {
            var fields = ReadObject(items[i], $"{path}[{i}]", ["participantId", "weight"]);
            RequireInteger(fields[0], $"{path}[{i}].participantId");
            RequireInteger(fields[1], $"{path}[{i}].weight");
            entries.Add(new RawSplitEntry(fields[0], fields[1]));
        }

        return entries;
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
    /// Returns the values of the required properties in the given order, followed by the values of the optional
    /// properties. An absent optional property has the kind <see cref="JsonValueKind.Undefined"/>.
    /// </summary>
    private static JsonElement[] ReadObject(
        JsonElement element, string path, string[] required, params string[] optional)
    {
        if (element.ValueKind != JsonValueKind.Object)
            throw SchemaError($"{path} must be an object.");

        string[] names = [.. required, .. optional];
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

    /// <summary>Returns the boolean value, or false when the property is absent.</summary>
    private static bool ReadOptionalBoolean(JsonElement element, string path) => element.ValueKind switch
    {
        JsonValueKind.True => true,
        JsonValueKind.False or JsonValueKind.Undefined => false,
        _ => throw SchemaError($"{path} must be true or false."),
    };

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

    private static List<SplitEntry> ToSplitEntries(List<RawSplitEntry> rawEntries, string path)
    {
        var entries = new List<SplitEntry>(rawEntries.Count);
        for (var i = 0; i < rawEntries.Count; i++)
        {
            var raw = rawEntries[i];
            entries.Add(raw.Weight is { } weight
                ? new SplitEntry(
                    ToInt64(raw.ParticipantId, $"{path}.weights[{i}].participantId"),
                    ToInt64(weight, $"{path}.weights[{i}].weight"))
                : new SplitEntry(ToInt64(raw.ParticipantId, $"{path}.participants[{i}]"), 1));
        }

        return entries;
    }

    private static long ToInt64(JsonElement element, string path)
    {
        if (!long.TryParse(element.GetRawText(), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var value))
            throw new InputException(ErrorCodes.OutOfRange, $"{path} is outside the signed 64-bit range.");
        return value;
    }

    private static InputException SchemaError(string message) => new(ErrorCodes.InvalidSchema, message);
}
