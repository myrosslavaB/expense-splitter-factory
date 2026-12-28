namespace ExpenseSplitter;

/// <summary>One participant who shares an expense, in proportion to the weight.</summary>
internal readonly record struct SplitEntry(long ParticipantId, long Weight);

/// <summary>
/// An expense; the amount is in minor units. <paramref name="Split"/> lists who shares it,
/// or is null when the whole group shares it through the pool.
/// </summary>
internal readonly record struct Expense(long PayerId, long Amount, IReadOnlyList<SplitEntry>? Split = null)
{
    /// <summary>Creates an expense shared equally by the listed participants, each with weight 1.</summary>
    public Expense(long payerId, long amount, IReadOnlyList<long> equalParticipants)
        : this(payerId, amount, equalParticipants.Select(id => new SplitEntry(id, 1)).ToArray())
    {
    }
}

/// <summary>A structurally valid input document whose business rules are not yet checked.</summary>
internal sealed record SplitInput(
    IReadOnlyList<long> Participants, IReadOnlyList<Expense> Expenses, bool Settle = false);

/// <summary>One participant's result; money is in minor units.</summary>
internal readonly record struct ParticipantResult(long Id, long Paid, long Share, long Balance);

/// <summary>A transfer in which <paramref name="From"/> pays the amount, in minor units, to <paramref name="To"/>.</summary>
internal readonly record struct Settlement(long From, long To, long Amount);

/// <summary>
/// The calculation result, with participants in ascending ID order.
/// <paramref name="Settlements"/> is null when settlement was not requested.
/// </summary>
internal sealed record SplitResult(
    long Total, IReadOnlyList<ParticipantResult> Participants, IReadOnlyList<Settlement>? Settlements = null);
