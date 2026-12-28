namespace ExpenseSplitter;

internal static class ErrorCodes
{
    public const string InvalidArguments = "INVALID_ARGUMENTS";
    public const string InvalidJson = "INVALID_JSON";
    public const string InvalidSchema = "INVALID_SCHEMA";
    public const string OutOfRange = "OUT_OF_RANGE";
    public const string NoParticipants = "NO_PARTICIPANTS";
    public const string InvalidParticipantId = "INVALID_PARTICIPANT_ID";
    public const string DuplicateParticipant = "DUPLICATE_PARTICIPANT";
    public const string UnknownPayer = "UNKNOWN_PAYER";
    public const string NonPositiveExpense = "NON_POSITIVE_EXPENSE";
    public const string TotalOverflow = "TOTAL_OVERFLOW";
}

/// <summary>The input was rejected. Reported to the user as the error document.</summary>
internal sealed class InputException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}
