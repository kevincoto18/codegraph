namespace Shop.Domain;

/// <summary>Lifecycle of an order.</summary>
public enum OrderStatus
{
    New,
    Paid,
    Shipped,
}

/// <summary>Extension methods on <see cref="OrderStatus"/>; `ToString()` is the enum method.</summary>
public static class OrderStatusExtensions
{
    public static string Label(this OrderStatus status) => status.ToString();

    public static bool IsFinal(this OrderStatus status) => status == OrderStatus.Shipped;
}
