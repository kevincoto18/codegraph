using System;
using Shop.Domain;

namespace Shop.Ports;

/// <summary>Abstract payment gateway.</summary>
public abstract class PaymentGateway
{
    public abstract string Charge(string customer, Money amount);

    public void Refund(string paymentId) => Log($"refund {paymentId}");

    protected virtual void Log(string message) => Console.WriteLine(message);
}
