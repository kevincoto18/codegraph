namespace Shop.Events;

/// <summary>Raised after an order is placed.</summary>
public sealed record OrderPlaced(string OrderId, decimal Total);
