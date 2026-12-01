using System.Collections.Generic;
using Shop.Services;
using Shop.Utils;

namespace Shop;

/// <summary>The application; the property `Container` has the same name as its type.</summary>
public class Application
{
    public Application(Container container)
    {
        Container = container;
        Service = container.BuildService();
    }

    public Container Container { get; }

    public OrderService Service { get; }

    public static Application Create() => new Application(Container.BuildDefault());

    public string Place(string customer, IReadOnlyCollection<OrderService.Item> items)
    {
        var order = Service.PlaceOrder(customer, items);
        return order.Summary();
    }

    public string Report() => Timing.Timed("report", () => Reporting.DailyReport(Container.Repo));
}
