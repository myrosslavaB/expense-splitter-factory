namespace ExpenseSplitter;

/// <summary>Checks the business rules (validation steps 5 to 7) and calculates the shares and balances.</summary>
internal static class Splitter
{
    public static SplitResult Split(SplitInput input)
    {
        var paid = RegisterParticipants(input.Participants);
        var total = AddExpenses(input.Expenses, paid);

        var ids = paid.Keys.ToArray();
        Array.Sort(ids);

        var shares = CalculateShares(input.Expenses, ids);
        var results = new ParticipantResult[ids.Length];
        for (var i = 0; i < ids.Length; i++)
        {
            var id = ids[i];
            results[i] = new ParticipantResult(id, paid[id], shares[id], checked(paid[id] - shares[id]));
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
        foreach (var (payerId, amount, splitParticipants) in expenses)
        {
            if (!paid.TryGetValue(payerId, out var paidSoFar))
                throw new InputException(ErrorCodes.UnknownPayer, $"Payer ID {payerId} is not a participant.");
            if (amount < 1)
                throw new InputException(ErrorCodes.NonPositiveExpense, $"Expense amount {amount} is not greater than zero.");
            if (amount > long.MaxValue - total)
                throw new InputException(ErrorCodes.TotalOverflow, "The total of all expenses exceeds the signed 64-bit maximum.");
            if (splitParticipants is not null)
                CheckSplit(splitParticipants, paid);

            total += amount;
            paid[payerId] = checked(paidSoFar + amount);
        }

        return total;
    }

    private static void CheckSplit(IReadOnlyList<long> splitParticipants, Dictionary<long, long> registered)
    {
        if (splitParticipants.Count == 0)
            throw new InputException(ErrorCodes.EmptySplit, "A split must list at least one participant.");

        var seen = new HashSet<long>();
        foreach (var id in splitParticipants)
        {
            if (!registered.ContainsKey(id))
                throw new InputException(ErrorCodes.UnknownSplitParticipant, $"Split participant ID {id} is not a participant.");
            if (!seen.Add(id))
                throw new InputException(ErrorCodes.DuplicateSplitParticipant, $"Participant ID {id} appears more than once in a split.");
        }
    }

    private static Dictionary<long, long> CalculateShares(IReadOnlyList<Expense> expenses, long[] sortedIds)
    {
        var shares = sortedIds.ToDictionary(id => id, _ => 0L);

        // Expenses without a split are pooled and rounded once; each split expense is rounded on its own.
        long pool = 0;
        foreach (var expense in expenses)
        {
            if (expense.SplitParticipants is null)
            {
                pool = checked(pool + expense.Amount);
                continue;
            }

            var splitIds = expense.SplitParticipants.ToArray();
            Array.Sort(splitIds);
            AddEqualShares(expense.Amount, splitIds, shares);
        }

        AddEqualShares(pool, sortedIds, shares);
        return shares;
    }

    /// <summary>Splits the amount equally; the remainder units go one each to the lowest IDs.</summary>
    private static void AddEqualShares(long amount, long[] sortedIds, Dictionary<long, long> shares)
    {
        var (baseShare, remainder) = Math.DivRem(amount, sortedIds.Length);
        for (var i = 0; i < sortedIds.Length; i++)
        {
            var portion = i < remainder ? checked(baseShare + 1) : baseShare;
            shares[sortedIds[i]] = checked(shares[sortedIds[i]] + portion);
        }
    }
}
