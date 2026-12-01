using System.Collections.Generic;
using Shop.Domain;

namespace Shop.Ports;

/// <summary>Persistence port.</summary>
public interface IOrderRepository
{
    string Save(Order order);

    Order? Get(string orderId);

    IReadOnlyList<Order> ListPending();
}
