using System.Collections.Generic;
using System.Linq;
using Shop.Domain;
using Shop.Ports;

namespace Shop.Adapters;

/// <summary>Repository with a `using` statement, a `using var` declaration and LINQ lambdas.</summary>
public class SqlOrderRepository : IOrderRepository
{
    private readonly string url;
    private readonly Dictionary<string, Order> cache = new();

    public SqlOrderRepository(string url)
    {
        this.url = url;
    }

    public string Save(Order order)
    {
        var orderId = $"{order.Customer}-{cache.Count + 1}";
        using (var session = OpenSession())
        {
            session.Add(orderId, order);
        }
        cache[orderId] = order;
        return orderId;
    }

    public Order? Get(string orderId)
    {
        using var session = OpenSession();
        return session.Find(orderId) as Order ?? cache.GetValueOrDefault(orderId);
    }

    public IReadOnlyList<Order> ListPending() =>
        cache.Values.Where(order => order.Status == OrderStatus.New && order.Total().Amount > 0).ToList();

    private Session OpenSession() => new Session(url).Begin();
}
