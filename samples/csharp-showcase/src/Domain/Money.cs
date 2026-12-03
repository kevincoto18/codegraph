using System;

namespace Shop.Domain;

/// <summary>An amount in a currency (a struct with auto-properties).</summary>
public readonly struct Money
{
    public Money(decimal amount, string currency)
    {
        Amount = amount;
        Currency = currency;
    }

    public decimal Amount { get; }

    public string Currency { get; }

    public static Money Of(decimal amount) => new Money(amount, "USD");

    public Money Add(Money other)
    {
        CheckSameCurrency(this, other);
        return new Money(Amount + other.Amount, Currency);
    }

    public Money Scaled(decimal factor) => new Money(Math.Round(Amount * factor, 2), Currency);

    private static void CheckSameCurrency(Money left, Money right)
    {
        if (left.Currency != right.Currency)
        {
            throw new InvalidOperationException("currency mismatch");
        }
    }
}
