using System;
using System.Collections.Generic;
using System.Linq;
using Shop.Domain;

namespace Shop.Services;

/// <summary>Discount rules: lambdas, method groups, a `with` expression and a field initializer.</summary>
public static class Pricing
{
    public static readonly Func<OrderLine, OrderLine> TenPercent = line => PercentOff(line, 0.10m);

    public static OrderLine PercentOff(OrderLine line, decimal rate) =>
        line with { UnitPrice = line.UnitPrice.Scaled(1 - rate) };

    public static Func<OrderLine, OrderLine> BulkRule(int minQuantity) =>
        line => line.Quantity >= minQuantity ? PercentOff(line, 0.05m) : line;

    public static decimal LineKey(OrderLine line) => line.Subtotal().Amount;

    public static IReadOnlyList<OrderLine> ApplyDiscounts(
        IEnumerable<OrderLine> lines,
        IEnumerable<Func<OrderLine, OrderLine>> rules)
    {
        var ruleList = rules.ToList();
        return lines
            .OrderByDescending(LineKey)
            .Select(line => ruleList.Aggregate(line, (current, rule) => rule(current)))
            .ToList();
    }

    public static OrderLine? Cheapest(IEnumerable<OrderLine> lines) =>
        lines.OrderBy(line => line.Subtotal().Amount).FirstOrDefault();
}
