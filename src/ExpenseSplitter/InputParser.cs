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
        var root = ReadObject(document.RootElement, "The document", "participants", "expenses");
        var participants = ReadArray(root[0], "participants");
        var expenses = ReadArray(root[1], "expenses");

        for (var i = 0; i < participants.Count; i++)
            RequireInteger(participants[i], $"participants[{i}]");

        var expenseFields = new List<JsonElement[]>(expenses.Count);
        for (var i = 0; i < expenses.Count; i++)
        {
            var fields = ReadObject(expenses[i], $"expenses[{i}]", "payerId", "amount");
            RequireInteger(fields[0], $"expenses[{i}].payerId");
            RequireInteger(fields[1], $"expenses[{i}].amount");
            expenseFields.Add(fields);
        }

        var ids = new List<long>(participants.Count);
        for (var i = 0; i < participants.Count; i++)
            ids.Add(ToInt64(participants[i], $"participants[{i}]"));

        var parsedExpenses = new List<Expense>(expenseFields.Count);
        for (var i = 0; i < expenseFields.Count; i++)
        {
            var payerId = ToInt64(expenseFields[i][0], $"expenses[{i}].payerId");
            var amount = ToInt64(expenseFields[i][1], $"expenses[{i}].amount");
            parsedExpenses.Add(new Expense(payerId, amount));
        }

        return new SplitInput(ids, parsedExpenses);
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

    /// <summary>Returns the values of exactly the named properties, in the order of <paramref name="names"/>.</summary>
    private static JsonElement[] ReadObject(JsonElement element, string path, params string[] names)
    {
        if (element.ValueKind != JsonValueKind.Object)
            throw SchemaError($"{path} must be an object.");

        var values = new JsonElement[names.Length];
        foreach (var property in element.EnumerateObject())
        {
            var index = Array.IndexOf(names, NameOf(property));
            if (index < 0)
                throw SchemaError($"{path} contains an unknown property.");
            if (values[index].ValueKind != JsonValueKind.Undefined)
                throw SchemaError($"{path} contains the property {names[index]} more than once.");
            values[index] = property.Value;
        }

        for (var i = 0; i < names.Length; i++)
        {
            if (values[i].ValueKind == JsonValueKind.Undefined)
                throw SchemaError($"{path} is missing the property {names[i]}.");
        }

        return values;
    }

    private static string? NameOf(JsonProperty property)
    {
        try
        {
            return property.Name;
        }
        catch (InvalidOperationException)
        {
            // An escaped lone surrogate is valid JSON syntax but has no string value, so it matches no known name.
            return null;
        }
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

    private static long ToInt64(JsonElement element, string path)
    {
        if (!long.TryParse(element.GetRawText(), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var value))
            throw new InputException(ErrorCodes.OutOfRange, $"{path} is outside the signed 64-bit range.");
        return value;
    }

    private static InputException SchemaError(string message) => new(ErrorCodes.InvalidSchema, message);
}
