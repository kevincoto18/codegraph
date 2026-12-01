using System;
using System.Collections.Generic;
using Shop.Services;

namespace Shop;

/// <summary>Routes registered with a method group and a lambda; `routes[...]` is the dictionary.</summary>
public class Api
{
    private readonly Dictionary<string, Func<IDictionary<string, object>, object>> routes = new();
    private readonly Application app;

    public Api(Application app)
    {
        this.app = app;
        Post("/orders", CreateOrder).Get("/orders/report", body => app.Report());
    }

    public Api Route(string method, string path, Func<IDictionary<string, object>, object> handler)
    {
        routes[$"{method} {path}"] = handler;
        return this;
    }

    public Api Get(string path, Func<IDictionary<string, object>, object> handler) => Route("GET", path, handler);

    public Api Post(string path, Func<IDictionary<string, object>, object> handler) => Route("POST", path, handler);

    private object CreateOrder(IDictionary<string, object> body)
    {
        var service = app.Service;
        var order = service.PlaceOrder(body["customer"].ToString() ?? "", Array.Empty<OrderService.Item>());
        return $"{order.Summary()} ({service.PendingCount} pending)";
    }
}
