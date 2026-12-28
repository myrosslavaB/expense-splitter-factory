// Factory-owned unit test harness. Mark public static parameterless methods with [UnitTest].
using System.Reflection;

namespace ExpenseSplitter.Tests;

[AttributeUsage(AttributeTargets.Method)]
public sealed class UnitTestAttribute : Attribute;

public static class Check
{
    public static void True(bool condition, string message = "Expected true.")
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    public static void Equal<T>(T expected, T actual)
    {
        if (!EqualityComparer<T>.Default.Equals(expected, actual))
            throw new InvalidOperationException($"Expected {expected}, got {actual}.");
    }
}

public static class TestHarness
{
    public static int Main()
    {
        var tests = typeof(TestHarness).Assembly.GetTypes()
            .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static))
            .Where(m => m.GetCustomAttribute<UnitTestAttribute>() is not null)
            .OrderBy(m => $"{m.DeclaringType!.FullName}.{m.Name}", StringComparer.Ordinal)
            .ToList();

        var failed = 0;
        foreach (var test in tests)
        {
            var name = $"{test.DeclaringType!.Name}.{test.Name}";
            try
            {
                test.Invoke(null, null);
                Console.WriteLine($"PASS {name}");
            }
            catch (Exception e)
            {
                failed++;
                Console.WriteLine($"FAIL {name}: {(e.InnerException ?? e).Message}");
            }
        }

        Console.WriteLine($"UNIT_TESTS total={tests.Count} failed={failed}");
        return tests.Count > 0 && failed == 0 ? 0 : 1;
    }
}
