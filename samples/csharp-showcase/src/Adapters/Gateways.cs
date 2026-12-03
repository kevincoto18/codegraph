using System;
using System.Collections.Generic;
using Shop.Domain;
using Shop.Ports;

namespace Shop.Adapters;

/// <summary>Talks to Stripe; `Log` is inherited from the abstract base.</summary>
public class StripeGateway : PaymentGateway
{
    private readonly string apiKey;

    public StripeGateway(string apiKey)
    {
        this.apiKey = apiKey;
    }

    public override string Charge(string customer, Money amount)
    {
        var payload = Payload(customer, amount);
        return Request("/charges", payload);
    }

    private Dictionary<string, object> Payload(string customer, Money amount) =>
        new() { ["customer"] = customer, ["amount"] = amount.Scaled(100).Amount, ["key"] = apiKey };

    private string Request(string path, Dictionary<string, object> payload)
    {
        Log($"POST {path} {payload.Count}");
        return Guid.NewGuid().ToString();
    }
}

/// <summary>In-memory gateway; a test class with the same name lives in another namespace.</summary>
public class FakeGateway : PaymentGateway
{
    private readonly List<Money> charges = new();

    public override string Charge(string customer, Money amount)
    {
        charges.Add(amount);
        return $"fake-{charges.Count}";
    }
}
