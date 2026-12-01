using System.Collections.Generic;
using Shop.Adapters;
using Shop.Config;
using Shop.Domain;
using Shop.Ports;
using Shop.Services;

namespace Shop;

/// <summary>Wires the application together (manual dependency injection).</summary>
public class Container
{
    private readonly Settings settings;
    private readonly Registry<PaymentGateway> gateways = new();

    public Container(Settings settings)
    {
        this.settings = settings;
        Repo = new SqlOrderRepository(settings.DatabaseUrl);
        Notifier = new CompositeNotifier(
            new List<INotifier> { new EmailNotifier(settings.SmtpHost), new SmsNotifier("sms-gateway", 160) });
    }

    public SqlOrderRepository Repo { get; }

    public INotifier Notifier { get; }

    public PaymentGateway Payments => gateways.Find("default") ?? gateways.Register("default", CreateGateway());

    public static Container BuildDefault() => new Container(Settings.Load());

    public OrderService BuildService() =>
        new OrderService(Repo, Notifier, Payments, new[] { Pricing.TenPercent, Pricing.BulkRule(10) });

    private PaymentGateway CreateGateway() =>
        settings.DatabaseUrl.StartsWith("memory") ? new FakeGateway() : new StripeGateway("sk_test");
}
