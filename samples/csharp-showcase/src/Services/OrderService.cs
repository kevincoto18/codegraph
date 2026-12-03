using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Shop.Domain;
using Shop.Events;
using Shop.Ports;
using Shop.Utils;

namespace Shop.Services;

/// <summary>Coordinates repositories, payments and notifications (constructor injection).</summary>
public class OrderService
{
    private readonly IOrderRepository repo;
    private readonly INotifier notifier;
    private readonly PaymentGateway payments;
    private readonly IReadOnlyList<Func<OrderLine, OrderLine>> rules;

    public OrderService(
        IOrderRepository repo,
        INotifier notifier,
        PaymentGateway payments,
        IReadOnlyList<Func<OrderLine, OrderLine>> rules)
    {
        this.repo = repo;
        this.notifier = notifier;
        this.payments = payments;
        this.rules = rules;
    }

    public int PendingCount => repo.ListPending().Count;

    public static OrderService Create(Container container) =>
        new OrderService(container.Repo, container.Notifier, container.Payments, Array.Empty<Func<OrderLine, OrderLine>>());

    private static void Validate(string customer, IReadOnlyCollection<Item> items)
    {
        if (customer.Length == 0 || items.Count == 0)
        {
            throw new ArgumentException("an order needs a customer and items");
        }
    }

    public Order PlaceOrder(string customer, IReadOnlyCollection<Item> items)
    {
        Validate(customer, items);
        var order = new Order(customer);
        foreach (var item in items)
        {
            order.AddLine(item.Sku, item.Quantity, item.Price);
        }
        order.ReplaceLines(Pricing.ApplyDiscounts(order.Lines, rules));
        var orderId = repo.Save(order);
        Charge(order, orderId);
        notifier.Send(customer, order.Summary());
        EventBus.Publish(new OrderPlaced(orderId, order.Total().Amount));
        order.MarkPaid();
        return order;
    }

    public async Task<Order> PlaceOrderAsync(string customer, IReadOnlyCollection<Item> items)
    {
        await ReserveStockAsync(items);
        return await Timing.TimedAsync("place", () => Task.FromResult(PlaceOrder(customer, items)));
    }

    private string Charge(Order order, string orderId) =>
        Timing.Retry(2, () => $"{orderId}:{payments.Charge(order.Customer, order.Total())}");

    private static Task ReserveStockAsync(IReadOnlyCollection<Item> items) => Task.Delay(items.Count);

    /// <summary>One line of an order request (nested class).</summary>
    public sealed class Item
    {
        public Item(string sku, int quantity, decimal price)
        {
            Sku = sku;
            Quantity = quantity;
            Price = price;
        }

        public string Sku { get; }

        public int Quantity { get; }

        public decimal Price { get; }
    }
}
