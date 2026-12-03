namespace Shop.Domain;

/// <summary>A positional record: its parameters are properties.</summary>
public sealed record OrderLine(string Sku, int Quantity, Money UnitPrice)
{
    public Money Subtotal() => UnitPrice.Scaled(Quantity);
}
