using System.Collections.Generic;
using System.Linq;

namespace Shop.Domain;

/// <summary>An order; `lines.Add` is the list method, not <see cref="AddLine"/>.</summary>
public class Order
{
    private readonly List<OrderLine> lines = new();

    public Order(string customer)
    {
        Customer = customer;
    }

    public string Customer { get; }

    public OrderStatus Status { get; private set; } = OrderStatus.New;

    public IReadOnlyList<OrderLine> Lines => lines;

    public bool IsEmpty => lines.Count == 0;

    public static Order Create(string customer, params OrderLine[] lines)
    {
        var order = new Order(customer);
        order.lines.AddRange(lines);
        return order;
    }

    public OrderLine AddLine(string sku, int quantity, decimal price)
    {
        var line = new OrderLine(sku, quantity, Money.Of(price));
        lines.Add(line);
        return line;
    }

    public Money Total()
    {
        var amount = Money.Of(0);
        foreach (var line in lines)
        {
            amount = amount.Add(line.Subtotal());
        }
        return amount;
    }

    public string Summary() => $"{Customer}: {Status.Label()} {Total().Amount}";

    public void ReplaceLines(IEnumerable<OrderLine> newLines)
    {
        var copy = newLines.ToList();
        lines.Clear();
        lines.AddRange(copy);
    }

    public void MarkPaid() => Status = OrderStatus.Paid;

    /// <summary>Nested static class.</summary>
    public static class Meta
    {
        public const string Table = "orders";

        public static string Describe() => $"table {Table}";
    }
}
