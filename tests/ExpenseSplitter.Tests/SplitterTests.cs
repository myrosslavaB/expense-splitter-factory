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
