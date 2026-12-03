using System.Collections.Generic;
using System.Linq;
using Shop.Domain;
using Shop.Ports;
using Shop.Utils;

namespace Shop.Services;

/// <summary>Reports; `lines.Count` is the list property, not a project member.</summary>
public static class Reporting
{
    public static IReadOnlyDictionary<string, int> StatusCounts(IOrderRepository repo)
    {
        var counts = new SortedDictionary<string, int>();
        foreach (var order in repo.ListPending())
        {
            var label = order.Status.Label();
            counts[label] = counts.GetValueOrDefault(label) + 1;
        }
        return counts;
    }

    public static string Describe(Order order)
    {
        var prefix = order.Status switch
        {
            OrderStatus.New => "new",
            _ => order.Status.Label().ToLowerInvariant(),
        };
        return $"[{prefix}] {Text.Slugify(order.Customer)} {order.Summary().Truncate(20)}";
    }

    public static string DailyReport(IOrderRepository repo)
    {
        var lines = repo.ListPending().Select(Describe).ToList();
        return lines.Count == 0
            ? "no pending orders"
            : $"{lines.Count} pending\n{string.Join("\n", lines)}\n{Order.Meta.Describe()}";
    }
}
