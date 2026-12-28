namespace ExpenseSplitter.Tests;

public static class SplitterTests
{
    [UnitTest]
    public static void SplitsEvenly() =>
        CheckSplit([1, 2], [new(1, 1000)], 1000, new(1, 1000, 500, 500), new(2, 0, 500, -500));

    [UnitTest]
    public static void SumsSeveralExpensesPerPayer() =>
        CheckSplit([1, 2, 3], [new(1, 600), new(2, 300), new(1, 300)], 1200,
            new(1, 900, 400, 500), new(2, 300, 400, -100), new(3, 0, 400, -400));

    [UnitTest]
    public static void GivesRemainderToLowestIds() =>
        CheckSplit([30, 10, 20], [new(30, 11)], 11,
            new(10, 0, 4, -4), new(20, 0, 4, -4), new(30, 11, 3, 8));

    [UnitTest]
    public static void HandlesTotalSmallerThanGroup() =>
        CheckSplit([1, 2, 3], [new(2, 2)], 2, new(1, 0, 1, -1), new(2, 2, 1, 1), new(3, 0, 0, 0));

    [UnitTest]
    public static void SplitsCombinedTotalOnce() =>
        CheckSplit([1, 2], [new(1, 1), new(2, 1)], 2, new(1, 1, 1, 0), new(2, 1, 1, 0));

    [UnitTest]
    public static void OrdersIdsNumerically() =>
        CheckSplit([100, 9, 10], [new(100, 4)], 4,
            new(9, 0, 2, -2), new(10, 0, 1, -1), new(100, 4, 1, 3));

    [UnitTest]
    public static void AcceptsSingleParticipant() =>
        CheckSplit([7], [new(7, 250)], 250, new ParticipantResult(7, 250, 250, 0));

    [UnitTest]
    public static void AcceptsNoExpenses() =>
        CheckSplit([2, 1], [], 0, new(1, 0, 0, 0), new(2, 0, 0, 0));

    [UnitTest]
    public static void HandlesMaximumTotal() =>
        CheckSplit([1, 2], [new(1, long.MaxValue)], long.MaxValue,
            new(1, long.MaxValue, 4611686018427387904, 4611686018427387903),
            new(2, 0, 4611686018427387903, -4611686018427387903));

    [UnitTest]
    public static void CombinesPoolWithSplitExpense()
    {
        ParticipantResult[] expected = [new(1, 900, 300, 600), new(2, 300, 450, -150), new(3, 0, 450, -450)];

        CheckSplit([1, 2, 3], [new(1, 900), new(2, 300, [2, 3])], 1200, expected);
        CheckSplit([3, 2, 1], [new(2, 300, [3, 2]), new(1, 900)], 1200, expected);
    }

    [UnitTest]
    public static void GivesSplitRemainderToLowestListedIds()
    {
        CheckSplit([1, 2, 3, 4], [new(4, 100, [3, 1, 2])], 100,
            new(1, 0, 34, -34), new(2, 0, 33, -33), new(3, 0, 33, -33), new(4, 100, 0, 100));
        CheckSplit([1, 2, 10, 9], [new(1, 5, [10, 9, 2])], 5,
            new(1, 5, 0, 5), new(2, 0, 2, -2), new(9, 0, 2, -2), new(10, 0, 1, -1));
    }

    [UnitTest]
    public static void RoundsEachSplitExpenseOnItsOwn() =>
        CheckSplit([1, 2], [new(1, 1, [1, 2]), new(2, 1, [1, 2])], 2, new(1, 1, 2, -1), new(2, 1, 0, 1));

    [UnitTest]
    public static void PoolsUnsplitExpensesAroundSplitExpense() =>
        CheckSplit([1, 2], [new(1, 1), new(1, 5, [2]), new(2, 1)], 7, new(1, 6, 1, 5), new(2, 1, 6, -5));

    [UnitTest]
    public static void HandlesMaximumTotalWithSplit() =>
        CheckSplit([1, 2], [new(1, long.MaxValue - 1, [2]), new(1, 1, [2])], long.MaxValue,
            new(1, long.MaxValue, 0, long.MaxValue), new(2, 0, long.MaxValue, -long.MaxValue));

    [UnitTest]
    public static void SplitsInProportionToWeights() =>
        CheckSplit([1, 2, 3], [new(1, 1000, Weights((1, 1), (2, 2), (3, 2)))], 1000,
            new(1, 1000, 200, 800), new(2, 0, 400, -400), new(3, 0, 400, -400));

    [UnitTest]
    public static void GivesWeightedUnitsToLargestRemainders()
    {
        CheckSplit([1, 2, 3], [new(1, 100, Weights((1, 1), (2, 2), (3, 4)))], 100,
            new(1, 100, 14, 86), new(2, 0, 29, -29), new(3, 0, 57, -57));
        // Remainders 3, 3, 4 of 5 leave two units: one for the largest remainder, one for the lower tied ID.
        CheckSplit([1, 2, 3], [new(1, 3, Weights((2, 1), (3, 3), (1, 1)))], 3,
            new(1, 3, 1, 2), new(2, 0, 0, 0), new(3, 0, 2, -2));
    }

    [UnitTest]
    public static void BreaksRemainderTiesByLowestId() =>
        CheckSplit([5, 6, 7], [new(7, 10, Weights((7, 1), (6, 1), (5, 2)))], 10,
            new(5, 0, 5, -5), new(6, 0, 3, -3), new(7, 10, 2, 8));

    [UnitTest]
    public static void TreatsEqualWeightsAsEqualSplit() =>
        CheckSplit([1, 2, 3], [new(3, 100, Weights((3, 7), (2, 7), (1, 7)))], 100,
            new(1, 0, 34, -34), new(2, 0, 33, -33), new(3, 100, 33, 67));

    [UnitTest]
    public static void CombinesPoolWithEqualAndWeightedSplits()
    {
        ParticipantResult[] expected =
            [new(1, 1003, 327, 676), new(2, 200, 276, -76), new(3, 101, 351, -250), new(4, 0, 350, -350)];

        CheckSplit([1, 2, 3, 4],
            [new(1, 1003), new(2, 200, [3, 4]), new(3, 101, Weights((1, 3), (2, 1)))], 1304, expected);
        CheckSplit([4, 3, 2, 1],
            [new(3, 101, Weights((2, 1), (1, 3))), new(2, 200, [4, 3]), new(1, 1003)], 1304, expected);
    }

    [UnitTest]
    public static void AllocatesMaximumAmountExactly()
    {
        CheckSplit([1, 2],
            [new(1, long.MaxValue, Weights((1, 4611686018427387903), (2, 4611686018427387904)))], long.MaxValue,
            new(1, long.MaxValue, 4611686018427387903, 4611686018427387904),
            new(2, 0, 4611686018427387904, -4611686018427387904));
        CheckSplit([1, 2], [new(1, long.MaxValue, Weights((1, 3), (2, 5)))], long.MaxValue,
            new(1, long.MaxValue, 3458764513820540928, 5764607523034234879),
            new(2, 0, 5764607523034234879, -5764607523034234879));
        CheckSplit([1, 2], [new(1, long.MaxValue, Weights((2, long.MaxValue)))], long.MaxValue,
            new(1, long.MaxValue, 0, long.MaxValue), new(2, 0, long.MaxValue, -long.MaxValue));
    }

    private static SplitEntry[] Weights(params (long Id, long Weight)[] entries) =>
        Array.ConvertAll(entries, entry => new SplitEntry(entry.Id, entry.Weight));

    private static void CheckSplit(long[] participants, Expense[] expenses, long total, params ParticipantResult[] expected)
    {
        var result = Splitter.Split(new SplitInput(participants, expenses));

        Check.Equal(total, result.Total);
        Check.Equal(expected.Length, result.Participants.Count);
        for (var i = 0; i < expected.Length; i++)
            Check.Equal(expected[i], result.Participants[i]);

        Check.Equal(total, result.Participants.Aggregate(0L, (sum, p) => checked(sum + p.Share)));
        Check.Equal(total, result.Participants.Aggregate(0L, (sum, p) => checked(sum + p.Paid)));
        Check.Equal(0L, result.Participants.Aggregate(0L, (sum, p) => checked(sum + p.Balance)));
    }
}
