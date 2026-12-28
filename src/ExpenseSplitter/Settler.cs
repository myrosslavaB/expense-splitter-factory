namespace ExpenseSplitter;

/// <summary>Calculates the transfers that bring every balance to zero.</summary>
internal static class Settler
{
    /// <summary>
    /// Repeatedly matches the first open debtor with the first open creditor. The participants must be in ascending
    /// ID order with balances that sum to zero; the transfers are then ordered by payer and recipient ID.
    /// </summary>
    public static IReadOnlyList<Settlement> Settle(IReadOnlyList<ParticipantResult> participants)
    {
        var debtors = participants.Where(p => p.Balance < 0).ToArray();
        var creditors = participants.Where(p => p.Balance > 0).ToArray();
        var settlements = new List<Settlement>();
        if (debtors.Length == 0 || creditors.Length == 0)
            return settlements;

        var (d, c) = (0, 0);
        var owedBy = checked(-debtors[0].Balance);
        var owedTo = creditors[0].Balance;
        while (true)
        {
            var amount = Math.Min(owedBy, owedTo);
            settlements.Add(new Settlement(debtors[d].Id, creditors[c].Id, amount));
            owedBy -= amount;
            owedTo -= amount;

            if (owedBy == 0)
            {
                if (++d == debtors.Length)
                    return settlements;
                owedBy = checked(-debtors[d].Balance);
            }

            if (owedTo == 0)
            {
                if (++c == creditors.Length)
                    return settlements;
                owedTo = creditors[c].Balance;
            }
        }
    }
}
