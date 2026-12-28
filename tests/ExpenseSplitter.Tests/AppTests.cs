using System.Text;
using System.Text.Json;

namespace ExpenseSplitter.Tests;

public static class AppTests
{
    [UnitTest]
    public static void WritesResultDocument()
    {
        const string expected =
            """{"total":1500,"participants":[{"id":10,"paid":1000,"share":500,"balance":500},{"id":20,"paid":500,"share":500,"balance":0},{"id":30,"paid":0,"share":500,"balance":-500}]}""" + "\n";

        CheckSuccess(
            """{"participants":[30,10,20],"expenses":[{"payerId":10,"amount":1000},{"payerId":20,"amount":500}]}""",
            expected);
        // Element order and property order do not matter.
        CheckSuccess(
            """{ "expenses": [{"amount":500,"payerId":20}, {"amount":1000,"payerId":10}], "participants": [20,30,10] }""",
            expected);
    }

    [UnitTest]
    public static void AcceptsEscapedPropertyName() =>
        CheckSuccess(
            """{"\u0070articipants":[1],"expenses":[]}""",
            """{"total":0,"participants":[{"id":1,"paid":0,"share":0,"balance":0}]}""" + "\n");

    [UnitTest]
    public static void RejectsArgumentsBeforeInput() => CheckError("INVALID_ARGUMENTS", "", "--help");

    [UnitTest]
    public static void RejectsInvalidJson()
    {
        CheckError("INVALID_JSON", "");
        CheckError("INVALID_JSON", " \n");
        CheckError("INVALID_JSON", """{ "participants": [1] """);
        CheckError("INVALID_JSON", """{"participants":[1],"expenses":[]}{}""");
        CheckError("INVALID_JSON", """{"participants":[1,],"expenses":[]}""");
        CheckError("INVALID_JSON", """{"participants":[01],"expenses":[]}""");
        CheckError("INVALID_JSON", """{"participants":[1],/* note */"expenses":[]}""");
    }

    [UnitTest]
    public static void RejectsInvalidUtf8InsideString()
    {
        byte[] input = [.. "{\"participants\":[1],\"expenses\":[],\""u8, 0xFF, .. "\":1}"u8];
        CheckError("INVALID_JSON", input);
    }

    [UnitTest]
    public static void RejectsWrongStructure()
    {
        CheckError("INVALID_SCHEMA", "[]");
        CheckError("INVALID_SCHEMA", "null");
        CheckError("INVALID_SCHEMA", """{"participants":[1]}""");
        CheckError("INVALID_SCHEMA", """{"expenses":[]}""");
        CheckError("INVALID_SCHEMA", """{"participants":1,"expenses":[]}""");
        CheckError("INVALID_SCHEMA", """{"participants":[1],"expenses":null}""");
        CheckError("INVALID_SCHEMA", """{"participants":[1],"expenses":[1]}""");
        CheckError("INVALID_SCHEMA", """{"participants":[1],"expenses":[{"payerId":1}]}""");
        CheckError("INVALID_SCHEMA", """{"participants":[1],"expenses":[],"currency":"EUR"}""");
        CheckError("INVALID_SCHEMA", """{"Participants":[1],"expenses":[]}""");
        CheckError("INVALID_SCHEMA", """{"participants":[1],"participants":[1],"expenses":[]}""");
        CheckError("INVALID_SCHEMA", """{"participants":null,"participants":[1],"expenses":[]}""");
        CheckError("INVALID_SCHEMA", """{"participants":[1],"expenses":[{"payerId":1,"amount":1,"amount":1}]}""");
    }

    [UnitTest]
    public static void RejectsNonIntegers()
    {
        foreach (var value in new[] { "10.5", "1.0", "1e2", "1E2", "\"100\"", "null", "true", "[]", "{}" })
        {
            CheckError("INVALID_SCHEMA", Document("1", $$"""{"payerId":1,"amount":{{value}}}"""));
            CheckError("INVALID_SCHEMA", Document("1", $$"""{"payerId":{{value}},"amount":1}"""));
            CheckError("INVALID_SCHEMA", Document(value));
        }
    }

    [UnitTest]
    public static void TreatsDeepNestingAsSchemaError() =>
        CheckError("INVALID_SCHEMA", new string('[', 5000) + new string(']', 5000));

    [UnitTest]
    public static void TreatsLoneSurrogateNameAsSchemaError() =>
        CheckError("INVALID_SCHEMA", """{"participants":[1],"expenses":[],"\ud800":1}""");

    [UnitTest]
    public static void RejectsIntegersOutsideRange()
    {
        CheckError("OUT_OF_RANGE", Document("9223372036854775808"));
        CheckError("OUT_OF_RANGE", Document("-9223372036854775809"));
        CheckError("OUT_OF_RANGE", Document("1", """{"payerId":1,"amount":9223372036854775808}"""));
        CheckError("OUT_OF_RANGE", Document("1", """{"payerId":9223372036854775808,"amount":1}"""));
    }

    [UnitTest]
    public static void RejectsInvalidParticipants()
    {
        CheckError("NO_PARTICIPANTS", Document(""));
        CheckError("INVALID_PARTICIPANT_ID", Document("0,1"));
        CheckError("INVALID_PARTICIPANT_ID", Document("-0"));
        CheckError("INVALID_PARTICIPANT_ID", Document("-1"));
        CheckError("DUPLICATE_PARTICIPANT", Document("1,2,1"));
    }

    [UnitTest]
    public static void RejectsInvalidExpenses()
    {
        CheckError("UNKNOWN_PAYER", Document("1,2", """{"payerId":3,"amount":100}"""));
        CheckError("NON_POSITIVE_EXPENSE", Document("1", """{"payerId":1,"amount":0}"""));
        CheckError("NON_POSITIVE_EXPENSE", Document("1", """{"payerId":1,"amount":-50}"""));
        CheckError("TOTAL_OVERFLOW",
            Document("1", """{"payerId":1,"amount":9223372036854775807},{"payerId":1,"amount":1}"""));
    }

    [UnitTest]
    public static void ReportsFirstErrorInValidationOrder()
    {
        // Schema before range, range before business rules.
        CheckError("INVALID_SCHEMA", Document("9223372036854775808", """{"payerId":1,"amount":1.5}"""));
        CheckError("OUT_OF_RANGE", Document("", """{"payerId":1,"amount":9223372036854775808}"""));
        CheckError("NO_PARTICIPANTS", Document("", """{"payerId":1,"amount":0}"""));
        // Within a step, elements are checked in input order.
        CheckError("DUPLICATE_PARTICIPANT", Document("1,1,0"));
        CheckError("INVALID_PARTICIPANT_ID", Document("0,1,1"));
        CheckError("DUPLICATE_PARTICIPANT", Document("1,1", """{"payerId":9,"amount":100}"""));
        CheckError("UNKNOWN_PAYER", Document("1", """{"payerId":9,"amount":0}"""));
        CheckError("NON_POSITIVE_EXPENSE", Document("1", """{"payerId":1,"amount":0},{"payerId":9,"amount":1}"""));
    }

    [UnitTest]
    public static void AcceptsSplitInAnyPropertyOrder()
    {
        const string expected =
            """{"total":300,"participants":[{"id":1,"paid":300,"share":0,"balance":300},{"id":2,"paid":0,"share":150,"balance":-150},{"id":3,"paid":0,"share":150,"balance":-150}]}""" + "\n";

        CheckSuccess(
            Document("1,2,3", """{"payerId":1,"amount":300,"split":{"type":"equal","participants":[2,3]}}"""), expected);
        CheckSuccess(
            Document("1,2,3", """{"split":{"participants":[3,2],"type":"equal"},"amount":300,"payerId":1}"""), expected);
    }

    [UnitTest]
    public static void RejectsWrongSplitStructure()
    {
        string[] splits =
        [
            "null", "[]", "1", "\"equal\"", "{}",
            """{"type":"equal"}""",
            """{"participants":[1]}""",
            """{"type":"percent","participants":[1]}""",
            """{"type":"Equal","participants":[1]}""",
            """{"type":null,"participants":[1]}""",
            """{"type":1,"participants":[1]}""",
            """{"type":"\ud800","participants":[1]}""",
            """{"type":"equal","participants":null}""",
            """{"type":"equal","participants":1}""",
            """{"type":"equal","participants":[1.0]}""",
            """{"type":"equal","participants":["1"]}""",
            """{"type":"equal","participants":[1],"weights":[1]}""",
            """{"type":"equal","participants":[1],"note":"x"}""",
            """{"type":"equal","type":"equal","participants":[1]}""",
        ];
        foreach (var split in splits)
            CheckError("INVALID_SCHEMA", Document("1", $$"""{"payerId":1,"amount":10,"split":{{split}}}"""));

        CheckError("INVALID_SCHEMA", Document("1", $$"""{"payerId":1,"amount":10,{{Split("1")}},{{Split("1")}}}"""));
    }

    [UnitTest]
    public static void RejectsInvalidSplitParticipants()
    {
        CheckError("OUT_OF_RANGE", Document("1", SplitExpense("9223372036854775808")));
        CheckError("EMPTY_SPLIT", Document("1,2", SplitExpense("")));
        CheckError("UNKNOWN_SPLIT_PARTICIPANT", Document("1,2", SplitExpense("1,3")));
        CheckError("DUPLICATE_SPLIT_PARTICIPANT", Document("1,2", SplitExpense("2,2")));
    }

    [UnitTest]
    public static void ReportsFirstSplitErrorInValidationOrder()
    {
        // Schema and range come before business rules, even in a later expense.
        CheckError("INVALID_SCHEMA", Document("1", SplitExpense("99") + """,{"payerId":1,"amount":"x"}"""));
        CheckError("OUT_OF_RANGE", Document("1", SplitExpense("") + "," + SplitExpense("9223372036854775808")));
        // Participants, payer, amount and total come before the same expense's split.
        CheckError("DUPLICATE_PARTICIPANT", Document("1,1", SplitExpense("5")));
        CheckError("UNKNOWN_PAYER", Document("1", $$"""{"payerId":9,"amount":10,{{Split("")}}}"""));
        CheckError("NON_POSITIVE_EXPENSE", Document("1", $$"""{"payerId":1,"amount":0,{{Split("")}}}"""));
        CheckError("TOTAL_OVERFLOW",
            Document("1", """{"payerId":1,"amount":9223372036854775807},""" + SplitExpense("")));
        // Expenses, and the participants within a split, are checked in input order.
        CheckError("UNKNOWN_SPLIT_PARTICIPANT", Document("1", SplitExpense("2") + """,{"payerId":9,"amount":10}"""));
        CheckError("DUPLICATE_SPLIT_PARTICIPANT", Document("1", SplitExpense("1,1,2")));
        CheckError("UNKNOWN_SPLIT_PARTICIPANT", Document("1", SplitExpense("2,1,1")));
    }

    [UnitTest]
    public static void AcceptsWeightedSplitInAnyPropertyOrder()
    {
        const string expected =
            """{"total":300,"participants":[{"id":1,"paid":300,"share":200,"balance":100},{"id":2,"paid":0,"share":100,"balance":-100}]}""" + "\n";

        CheckSuccess(Document("1,2", """
            {"payerId":1,"amount":300,"split":{"type":"weighted","weights":[{"participantId":1,"weight":2},{"participantId":2,"weight":1}]}}
            """), expected);
        CheckSuccess(Document("1,2", """
            {"split":{"weights":[{"weight":1,"participantId":2},{"weight":2,"participantId":1}],"type":"weighted"},"amount":300,"payerId":1}
            """), expected);
    }

    [UnitTest]
    public static void RejectsWrongWeightedSplitStructure()
    {
        string[] splits =
        [
            """{"type":"weighted"}""",
            """{"type":"weighted","participants":[1]}""",
            """{"type":"weighted","participants":[1],"weights":[{"participantId":1,"weight":1}]}""",
            """{"type":"equal","weights":[{"participantId":1,"weight":1}]}""",
            """{"type":"Weighted","weights":[{"participantId":1,"weight":1}]}""",
            """{"weights":[{"participantId":1,"weight":1}]}""",
            """{"type":"weighted","weights":[],"weights":[]}""",
            """{"type":"weighted","weights":[],"note":"x"}""",
            """{"type":"weighted","weights":null}""",
            """{"type":"weighted","weights":{}}""",
            """{"type":"weighted","weights":[1]}""",
            """{"type":"weighted","weights":[null]}""",
            """{"type":"weighted","weights":[{"participantId":1}]}""",
            """{"type":"weighted","weights":[{"weight":1}]}""",
            """{"type":"weighted","weights":[{"participantId":1,"weight":1.5}]}""",
            """{"type":"weighted","weights":[{"participantId":1,"weight":"1"}]}""",
            """{"type":"weighted","weights":[{"participantId":1e0,"weight":1}]}""",
            """{"type":"weighted","weights":[{"participantId":1,"weight":1,"note":"x"}]}""",
            """{"type":"weighted","weights":[{"participantId":1,"weight":1,"weight":1}]}""",
        ];
        foreach (var split in splits)
            CheckError("INVALID_SCHEMA", Document("1", "{\"payerId\":1,\"amount\":10,\"split\":" + split + "}"));
    }

    [UnitTest]
    public static void RejectsInvalidWeights()
    {
        CheckError("EMPTY_SPLIT", Document("1,2", WeightedExpense()));
        CheckError("UNKNOWN_SPLIT_PARTICIPANT", Document("1,2", WeightedExpense(("1", "1"), ("3", "1"))));
        CheckError("DUPLICATE_SPLIT_PARTICIPANT", Document("1,2", WeightedExpense(("1", "1"), ("1", "2"))));
        CheckError("INVALID_WEIGHT", Document("1,2", WeightedExpense(("1", "0"), ("2", "1"))));
        CheckError("INVALID_WEIGHT", Document("1,2", WeightedExpense(("1", "-1"), ("2", "1"))));
        CheckError("WEIGHT_OVERFLOW", Document("1,2", WeightedExpense(("1", "9223372036854775807"), ("2", "1"))));
        CheckError("OUT_OF_RANGE", Document("1,2", WeightedExpense(("1", "9223372036854775808"), ("2", "1"))));
        CheckError("OUT_OF_RANGE", Document("1,2", WeightedExpense(("9223372036854775808", "1"))));
    }

    [UnitTest]
    public static void ReportsFirstWeightErrorInValidationOrder()
    {
        // Each entry is checked completely before the next one.
        CheckError("INVALID_WEIGHT", Document("1,2", WeightedExpense(("1", "0"), ("3", "1"))));
        CheckError("WEIGHT_OVERFLOW",
            Document("1,2", WeightedExpense(("1", "9223372036854775807"), ("2", "1"), ("3", "1"))));
        // Within an entry: registered, then unique, then weight.
        CheckError("UNKNOWN_SPLIT_PARTICIPANT", Document("1,2", WeightedExpense(("3", "0"))));
        CheckError("DUPLICATE_SPLIT_PARTICIPANT", Document("1,2", WeightedExpense(("1", "1"), ("1", "0"))));
    }

    [UnitTest]
    public static void WritesSettlementsOnlyWhenRequested()
    {
        const string result =
            """{"total":1000,"participants":[{"id":1,"paid":1000,"share":500,"balance":500},{"id":2,"paid":0,"share":500,"balance":-500}]""";
        const string settled = result + ""","settlements":[{"from":2,"to":1,"amount":500}]}""" + "\n";

        CheckSuccess("""{"participants":[1,2],"expenses":[{"payerId":1,"amount":1000}],"settle":true}""", settled);
        CheckSuccess("""{"settle":true,"expenses":[{"payerId":1,"amount":1000}],"participants":[2,1]}""", settled);
        CheckSuccess("""{"participants":[1,2],"expenses":[{"payerId":1,"amount":1000}],"settle":false}""", result + "}\n");
        CheckSuccess(
            """{"participants":[1],"expenses":[],"settle":true}""",
            """{"total":0,"participants":[{"id":1,"paid":0,"share":0,"balance":0}],"settlements":[]}""" + "\n");
    }

    [UnitTest]
    public static void RejectsInvalidSettle()
    {
        foreach (var value in new[] { "\"yes\"", "\"true\"", "null", "1", "0", "[]", "{}", "true,\"settle\":true" })
            CheckError("INVALID_SCHEMA", "{\"participants\":[1],\"expenses\":[],\"settle\":" + value + "}");

        CheckError("INVALID_SCHEMA", """{"participants":[1],"expenses":[],"Settle":true}""");
        // The structure is checked before any range.
        CheckError("INVALID_SCHEMA", """{"participants":[9223372036854775808],"expenses":[],"settle":1}""");
    }

    [UnitTest]
    public static void ValidatesInputWhenSettlementIsRequested() =>
        CheckError("UNKNOWN_PAYER", """{"participants":[1],"expenses":[{"payerId":2,"amount":10}],"settle":true}""");

    private static string WeightedExpense(params (string Id, string Weight)[] entries) =>
        "{\"payerId\":1,\"amount\":10,\"split\":{\"type\":\"weighted\",\"weights\":["
        + string.Join(",", entries.Select(e => "{\"participantId\":" + e.Id + ",\"weight\":" + e.Weight + "}"))
        + "]}}";

    private static string Split(string participants) =>
        "\"split\":{\"type\":\"equal\",\"participants\":[" + participants + "]}";

    private static string SplitExpense(string participants) =>
        "{\"payerId\":1,\"amount\":10," + Split(participants) + "}";

    private static string Document(string participants, string expenses = "") =>
        "{\"participants\":[" + participants + "],\"expenses\":[" + expenses + "]}";

    private static void CheckSuccess(string input, string expectedOutput)
    {
        var (exitCode, output, error) = Run(Encoding.UTF8.GetBytes(input));
        Check.Equal(0, exitCode);
        Check.Equal(expectedOutput, output);
        Check.Equal("", error);
    }

    private static void CheckError(string expectedCode, string input, params string[] args) =>
        CheckError(expectedCode, Encoding.UTF8.GetBytes(input), args);

    private static void CheckError(string expectedCode, byte[] input, params string[] args)
    {
        var (exitCode, output, error) = Run(input, args);
        Check.Equal(2, exitCode);
        Check.Equal("", output);

        using var document = JsonDocument.Parse(error);
        var body = document.RootElement.GetProperty("error");
        Check.Equal(expectedCode, body.GetProperty("code").GetString());
        Check.True(!string.IsNullOrWhiteSpace(body.GetProperty("message").GetString()), "Expected a message.");
    }

    private static (int ExitCode, string Output, string Error) Run(byte[] input, params string[] args)
    {
        using var output = new MemoryStream();
        using var error = new MemoryStream();
        var exitCode = App.Run(args, new MemoryStream(input), output, error);
        return (exitCode, Encoding.UTF8.GetString(output.ToArray()), Encoding.UTF8.GetString(error.ToArray()));
    }
}
