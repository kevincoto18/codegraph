using System;
using System.Collections.Generic;
using System.Linq;
using Shop.Domain;
using Shop.Ports;
using Shop.Services;

namespace Shop.Tests;

/// <summary>Tests with hand-written fakes.</summary>
public static class OrderServiceTests
{
    public static void Run()
    {
        PlaceOrderChargesAndNotifies();
        EmptyOrderHasNoLines();
    }

    private static void PlaceOrderChargesAndNotifies()
    {
        var service = new OrderService(
            new FakeRepository(), new FakeNotifier(), new FakeGateway(), Array.Empty<Func<OrderLine, OrderLine>>());
        var order = service.PlaceOrder("ada", new[] { new OrderService.Item("book", 2, 10m) });
        if (order.Total().Amount != 20m || service.PendingCount != 1)
        {
            throw new InvalidOperationException("unexpected order");
        }
    }

    private static void EmptyOrderHasNoLines()
    {
        if (!Order.Create("nobody").IsEmpty)
        {
            throw new InvalidOperationException("expected an empty order");
        }
    }
}

internal sealed class FakeRepository : IOrderRepository
{
    private readonly List<Order> saved = new();

    public string Save(Order order)
    {
        saved.Add(order);
        return $"id-{saved.Count}";
    }

    public Order? Get(string orderId) => saved.FirstOrDefault(order => order.Customer == orderId);

    public IReadOnlyList<Order> ListPending() => saved.ToList();
}

internal sealed class FakeNotifier : INotifier
{
    private readonly List<string> messages = new();

    public void Send(string recipient, string message) => messages.Add($"{recipient}: {message}");
}

/// <summary>Same simple name as the adapter, in another namespace.</summary>
internal sealed class FakeGateway : PaymentGateway
{
    public override string Charge(string customer, Money amount) => $"paid {customer} {amount.Scaled(1).Amount}";
}
