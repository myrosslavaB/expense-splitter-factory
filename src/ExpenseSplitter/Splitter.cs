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

        return new SplitResult(total, results, input.Settle ? Settler.Settle(results) : null);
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
        foreach (var (payerId, amount, split) in expenses)
        {
            if (!paid.TryGetValue(payerId, out var paidSoFar))
                throw new InputException(ErrorCodes.UnknownPayer, $"Payer ID {payerId} is not a participant.");
            if (amount < 1)
                throw new InputException(ErrorCodes.NonPositiveExpense, $"Expense amount {amount} is not greater than zero.");
            if (amount > long.MaxValue - total)
                throw new InputException(ErrorCodes.TotalOverflow, "The total of all expenses exceeds the signed 64-bit maximum.");
            if (split is not null)
                CheckSplit(split, paid);

            total += amount;
            paid[payerId] = checked(paidSoFar + amount);
        }

        return total;
    }

    private static void CheckSplit(IReadOnlyList<SplitEntry> split, Dictionary<long, long> registered)
    {
        if (split.Count == 0)
            throw new InputException(ErrorCodes.EmptySplit, "A split must list at least one participant.");

        var seen = new HashSet<long>();
        long totalWeight = 0;
        foreach (var (id, weight) in split)
        {
            if (!registered.ContainsKey(id))
                throw new InputException(ErrorCodes.UnknownSplitParticipant, $"Split participant ID {id} is not a participant.");
            if (!seen.Add(id))
                throw new InputException(ErrorCodes.DuplicateSplitParticipant, $"Participant ID {id} appears more than once in a split.");
            if (weight < 1)
                throw new InputException(ErrorCodes.InvalidWeight, $"Weight {weight} of participant ID {id} is less than 1.");
            if (weight > long.MaxValue - totalWeight)
                throw new InputException(ErrorCodes.WeightOverflow, "The weights of a split add up to more than the signed 64-bit maximum.");

            totalWeight += weight;
        }
    }

    private static Dictionary<long, long> CalculateShares(IReadOnlyList<Expense> expenses, long[] sortedIds)
    {
        var shares = sortedIds.ToDictionary(id => id, _ => 0L);

        // Expenses without a split are pooled and rounded once; each split expense is rounded on its own.
        long pool = 0;
        foreach (var expense in expenses)
        {
            if (expense.Split is null)
                pool = checked(pool + expense.Amount);
            else
                AddPortions(expense.Amount, expense.Split, shares);
        }

        // With equal weights every remainder ties, so the pool's extra units go to the lowest IDs.
        AddPortions(pool, Array.ConvertAll(sortedIds, id => new SplitEntry(id, 1)), shares);
        return shares;
    }

    /// <summary>
    /// Splits the amount in proportion to the weights, rounding down; the units left over go one each by largest
    /// remainder, with ties in ascending ID order.
    /// </summary>
    private static void AddPortions(long amount, IReadOnlyList<SplitEntry> split, Dictionary<long, long> shares)
    {
        long totalWeight = 0;
        foreach (var entry in split)
            totalWeight = checked(totalWeight + entry.Weight);

        var unallocated = amount;
        var portions = new (long Id, long Units, long Remainder)[split.Count];
        for (var i = 0; i < portions.Length; i++)
        {
            // The product can exceed 64 bits, but the quotient is at most the amount.
            var (units, remainder) = Int128.DivRem((Int128)amount * split[i].Weight, totalWeight);
            portions[i] = (split[i].ParticipantId, checked((long)units), checked((long)remainder));
            unallocated = checked(unallocated - portions[i].Units);
        }

        Array.Sort(portions, (a, b) =>
        {
            var byRemainder = b.Remainder.CompareTo(a.Remainder);
            return byRemainder != 0 ? byRemainder : a.Id.CompareTo(b.Id);
        });

        for (var i = 0; i < portions.Length; i++)
        {
            var (id, units, _) = portions[i];
            var portion = i < unallocated ? checked(units + 1) : units;
            shares[id] = checked(shares[id] + portion);
        }
    }
}
