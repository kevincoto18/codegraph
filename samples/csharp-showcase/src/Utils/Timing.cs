using System;
using System.Diagnostics;
using System.Threading.Tasks;

namespace Shop.Utils;

/// <summary>Timing and retry helpers that take delegates.</summary>
public static class Timing
{
    public static T Timed<T>(string label, Func<T> work)
    {
        var watch = Stopwatch.StartNew();
        try
        {
            return work();
        }
        finally
        {
            Report(label, watch.ElapsedMilliseconds);
        }
    }

    public static async Task<T> TimedAsync<T>(string label, Func<Task<T>> work)
    {
        var watch = Stopwatch.StartNew();
        var result = await work();
        Report(label, watch.ElapsedMilliseconds);
        return result;
    }

    public static T Retry<T>(int times, Func<T> work)
    {
        for (var attempt = 1; attempt < times; attempt++)
        {
            try
            {
                return work();
            }
            catch (InvalidOperationException)
            {
                Report($"retry {attempt}", 0);
            }
        }
        return work();
    }

    private static void Report(string label, long millis) => Console.WriteLine($"{label}: {millis}ms");
}
