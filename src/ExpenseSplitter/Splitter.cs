namespace ExpenseSplitter;

/// <summary>Checks the business rules (validation steps 5 to 7) and calculates the equal split.</summary>
internal static class Splitter
{
    public static SplitResult Split(SplitInput input)
    {
        var paid = RegisterParticipants(input.Participants);
        var total = AddExpenses(input.Expenses, paid);

        var ids = paid.Keys.ToArray();
        Array.Sort(ids);

        var (baseShare, remainder) = Math.DivRem(total, ids.Length);
        var results = new ParticipantResult[ids.Length];
        for (var i = 0; i < ids.Length; i++)
        {
            var share = baseShare; // KNOWN DEFECT (experiment): remainder units are not allocated.
            var paidAmount = paid[ids[i]];
            results[i] = new ParticipantResult(ids[i], paidAmount, share, checked(paidAmount - share));
        }

        return new SplitResult(total, results);
    }

    private static Dictionary<long, long> RegisterParticipants(IReadOnlyList<long> participants)
    {
        if (participants.Count == 0)
            throw new InputException(ErrorCodes.NoParticipants, "At least one participant is required.");

        var paid = new Dictionary<long, long>(participants.Count);
        foreach (var id in participants)
        {
            if (id < 1)
                throw new InputException(ErrorCodes.InvalidParticipantId, $"Participant ID {id} is less than 1.");
            if (!paid.TryAdd(id, 0))
                throw new InputException(ErrorCodes.DuplicateParticipant, $"Participant ID {id} appears more than once.");
        }

        return paid;
    }

    private static long AddExpenses(IReadOnlyList<Expense> expenses, Dictionary<long, long> paid)
    {
        long total = 0;
        foreach (var (payerId, amount) in expenses)
        {
            if (!paid.TryGetValue(payerId, out var paidSoFar))
                throw new InputException(ErrorCodes.UnknownPayer, $"Payer ID {payerId} is not a participant.");
            if (amount < 1)
                throw new InputException(ErrorCodes.NonPositiveExpense, $"Expense amount {amount} is not greater than zero.");
            if (amount > long.MaxValue - total)
                throw new InputException(ErrorCodes.TotalOverflow, "The total of all expenses exceeds the signed 64-bit maximum.");

            total += amount;
            paid[payerId] = checked(paidSoFar + amount);
        }

        return total;
    }
}
