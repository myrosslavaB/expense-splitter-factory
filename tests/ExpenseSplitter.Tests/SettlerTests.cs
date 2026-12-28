namespace ExpenseSplitter.Tests;

public static class SettlerTests
{
    [UnitTest]
    public static void SettlesSeveralDebtorsWithOneCreditor() =>
        CheckSettle([1, 2, 3], [new(1, 600), new(2, 300), new(1, 300)], new(2, 1, 100), new(3, 1, 400));

    [UnitTest]
    public static void SettlesOneDebtorWithSeveralCreditors() =>
        CheckSettle([1, 2, 3], [new(1, 150), new(2, 150)], new(3, 1, 50), new(3, 2, 50));

    [UnitTest]
    public static void SkipsZeroBalances() =>
        CheckSettle([1, 2, 3, 4], [new(1, 300), new(2, 100)], new(3, 1, 100), new(4, 1, 100));

    [UnitTest]
    public static void CarriesOutstandingAmountsAcrossTransfers()
    {
        Settlement[] expected = [new(1, 3, 30), new(2, 3, 30), new(2, 4, 40)];

        CheckSettle([1, 2, 3, 4], [new(3, 60, [1, 2]), new(4, 40, [2])], expected);
        CheckSettle([4, 2, 3, 1], [new(4, 40, [2]), new(3, 60, [2, 1])], expected);
    }

    [UnitTest]
    public static void MovesToNextPairWhenBothReachZero() =>
        CheckSettle([1, 2, 3, 4], [new(3, 10, [1]), new(4, 20, [2])], new(1, 3, 10), new(2, 4, 20));

    [UnitTest]
    public static void ReturnsNoTransfersWhenAllBalancesAreZero()
    {
        CheckSettle([1, 2], [new(1, 1), new(2, 1)]);
        CheckSettle([7], [new(7, 250)]);
        CheckSettle([1, 2], []);
    }

    [UnitTest]
    public static void SettlesMaximumAmounts()
    {
        CheckSettle([1, 2], [new(1, long.MaxValue)], new Settlement(2, 1, 4611686018427387903));
        CheckSettle([1, 2], [new(1, long.MaxValue, [2])], new Settlement(2, 1, long.MaxValue));
    }

    [UnitTest]
    public static void OmitsSettlementsUnlessRequested() =>
        Check.True(Splitter.Split(new SplitInput([1, 2], [new(1, 1000)])).Settlements is null, "Expected no settlements.");

    private static void CheckSettle(long[] participants, Expense[] expenses, params Settlement[] expected)
    {
        var result = Splitter.Split(new SplitInput(participants, expenses, Settle: true));
        var actual = result.Settlements ?? throw new InvalidOperationException("Expected settlements.");

        Check.Equal(expected.Length, actual.Count);
        for (var i = 0; i < expected.Length; i++)
            Check.Equal(expected[i], actual[i]);

        // Applying every transfer must leave each balance at zero.
        var balances = result.Participants.ToDictionary(p => p.Id, p => p.Balance);
        foreach (var transfer in actual)
        {
            balances[transfer.From] = checked(balances[transfer.From] + transfer.Amount);
            balances[transfer.To] = checked(balances[transfer.To] - transfer.Amount);
        }

        Check.True(balances.Values.All(balance => balance == 0), "Expected every balance to be settled.");
    }
}
