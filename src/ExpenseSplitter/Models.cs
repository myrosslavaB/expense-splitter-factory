namespace ExpenseSplitter;

/// <summary>An expense; the amount is in minor units.</summary>
internal readonly record struct Expense(long PayerId, long Amount);

/// <summary>A structurally valid input document whose business rules are not yet checked.</summary>
internal sealed record SplitInput(IReadOnlyList<long> Participants, IReadOnlyList<Expense> Expenses);

/// <summary>One participant's result; money is in minor units.</summary>
internal readonly record struct ParticipantResult(long Id, long Paid, long Share, long Balance);

/// <summary>The calculation result, with participants in ascending ID order.</summary>
internal sealed record SplitResult(long Total, IReadOnlyList<ParticipantResult> Participants);
